import { TMP, DIRS } from './gateway-env.js';
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setKnownFolders } from '../gateway/gateway.js';
import { resetPolicyCache, updatePolicy } from '../gateway/policy.js';
import { canLoosen } from '../gateway/catalog.js';
import { queryAudit } from '../gateway/audit.js';
import { setDeviceLookup } from '../gateway/principal.js';
import { tools, repairCall } from '../tools/registry.js';
import { _internals, desktopFileTask, fastDesktopTask, parseFileRequest } from '../intents/tasks.js';
import { answerPermission, onApprovalEvent } from '../tools/permissions.js';
import { fakeHandle } from './helpers.js';

/* Finding and listing files by name, end to end with the real file tool —
   pointed at a throwaway "Desktop" and "Downloads" full of made-up files. */

const P = (...parts: string[]) => path.join(...parts);
const desktop = P(TMP, 'Desktop');
const lookup = (msg: string, h = fakeHandle()) => _internals.fileLookup(h, msg);
const parse = (s: string) => JSON.parse(s);

test('literal desktop search, ambiguous Chrome target and file-specific denial', async () => {
  const h = fakeHandle();
  const id = 'desktop-files-test';
  const list = await desktopFileTask(h, 'Give all the names of the files with resume on my desktop', id);
  assert.match(list!.text, /AI engineer Resume\.pdf/);
  assert.match(list!.text, /UI designer Resume\.pdf/);
  assert.doesNotMatch(list!.text, /Overall resume/);
  const choose = await desktopFileTask(h, 'Open that file in Chrome tab named Design', id);
  assert.ok((choose?.clarify?.choices.length ?? 0) >= 2);
  let reason = '';
  const off = onApprovalEvent(e => {
    if (e.status !== 'pending') return;
    reason = e.reason;
    queueMicrotask(() => answerPermission(e.id, false));
  });
  try {
    const denied = await desktopFileTask(h, 'Go for the first one.', id);
    assert.equal(denied!.intent, 'files.cancel');
    assert.match(reason, /Desktop.*resume.*Chrome \(Design tab\)/i);
  } finally { off(); }
  assert.deepEqual(parseFileRequest('Search for this file report.pdf and add it to Maya in WhatsApp'),
    { name: 'report.pdf', desktop: false, destination: { kind: 'whatsapp', to: 'Maya' } });
});

test('Explorer opens directly and generic file requests still accept spoken ordinals', async t => {
  const h = fakeHandle();
  const id = 'file-explorer-choices';
  const invoke = t.mock.method(tools, 'invoke', async () => JSON.stringify({ success: true, matches: [] }));
  const opened = await desktopFileTask(h, 'Could you open Explorer?', id);
  assert.match(opened?.text || '', /^Opened (?:File Explorer|Finder)\.$/);
  assert.equal(opened?.clarify, undefined);
  assert.deepEqual(invoke.mock.calls[0].arguments.slice(0, 2), ['desktop', { action: 'launch_app', app_name: 'explorer' }]);

  const ask = await desktopFileTask(h, 'Open files', id);
  assert.deepEqual(ask?.clarify?.choices.map(choice => choice.id), ['app', 'file']);
  const file = await desktopFileTask(h, 'Go for the second one.', id);
  assert.match(file?.clarify?.question || '', /file name or path/);
  await desktopFileTask(h, 'Resume.pdf', id);
  assert.equal((invoke.mock.calls.at(-1)?.arguments[1] as { name?: string })?.name, 'Resume.pdf');

  const explicit = await desktopFileTask(h, 'Open the File Explorer app.', id);
  assert.equal(explicit?.intent, 'app.launch');
});

test('explicit local app and file actions use the desktop and filesystem tools', async t => {
  const h = fakeHandle();
  const invoke = t.mock.method(tools, 'invoke', async () => JSON.stringify({ success: true, message: 'Done.' }));
  assert.equal((await fastDesktopTask(h, 'Close Notepad'))?.intent, 'app.close');
  assert.deepEqual(invoke.mock.calls[0].arguments.slice(0, 2), ['desktop', { action: 'close_window', app_name: 'notepad' }]);
  assert.equal((await fastDesktopTask(h, 'Write "Ready." to Documents/notes.txt'))?.intent, 'files.write');
  assert.deepEqual(invoke.mock.calls[1].arguments.slice(0, 2), ['filesystem', { action: 'write', path: 'Documents/notes.txt', content: 'Ready.' }]);
  assert.equal((await fastDesktopTask(h, 'Append "Next." to notes.txt'))?.intent, 'files.append');
  assert.equal((await fastDesktopTask(h, 'Replace "Ready." with "Done." in notes.txt'))?.intent, 'files.edit');
  assert.deepEqual(invoke.mock.calls[3].arguments.slice(0, 2), ['filesystem', { action: 'edit', path: 'Documents/notes.txt', oldText: 'Ready.', newText: 'Done.' }]);
  assert.equal((await fastDesktopTask(h, 'Write the text Ready to Documents slash notes dot txt.'))?.intent, 'files.write');
  assert.deepEqual(invoke.mock.calls[4].arguments.slice(0, 2), ['filesystem', { action: 'write', path: 'Documents/notes.txt', content: 'Ready' }]);
  assert.equal(await fastDesktopTask(h, 'How would I replace this?'), null);
});

test('literal write, append, replace and read work on a temporary file', async () => {
  const h = fakeHandle();
  const filename = 'desktop-automation-qa.txt';
  const approved = onApprovalEvent(event => {
    if (event.status === 'pending') queueMicrotask(() => answerPermission(event.id, true));
  });
  try {
    assert.match((await fastDesktopTask(h, `Write "Ready." to Documents/${filename}`))?.text || '', /^Wrote/);
    assert.match((await fastDesktopTask(h, `Append " Next." to Documents/${filename}`))?.text || '', /^Appended/);
    assert.match((await fastDesktopTask(h, `Replace "Ready." with "Done." in Documents/${filename}`))?.text || '', /^Updated/);
    const file = P(DIRS.docs, filename);
    assert.equal(fs.readFileSync(file, 'utf8'), 'Done. Next.');
    const read = await desktopFileTask(h, `Read file "${file}"`, 'local-literal-read');
    assert.match(read?.text || '', /Done\. Next\./);
  } finally { approved(); }
});

test('filename requests find a deep match and read it directly without a model', async () => {
  const location = P(desktop, 'Project', 'a', 'b', 'c', 'd', 'e', 'f', 'Hero Notes.txt');
  const h = fakeHandle();
  fs.mkdirSync(path.dirname(location), { recursive: true });
  fs.writeFileSync(location, 'Hero fixture text');
  const list = await desktopFileTask(h, 'Search for the file names with "hero"', 'hero-lookup');
  assert.ok(list?.text.includes(location), list?.text);
  const read = await desktopFileTask(h, 'Read that file', 'hero-lookup');
  assert.match(read?.text || '', /Hero fixture text/);
});

before(() => {
  for (const d of [P(desktop, 'Resume'), P(DIRS.downloads, 'PDFs', 'Resume'), P(desktop, 'Portfolio'), P(DIRS.vault, 'Resume')]) {
    fs.mkdirSync(d, { recursive: true });
  }
  fs.writeFileSync(P(desktop, 'Resume', 'AI engineer Resume.pdf'), 'x');
  fs.writeFileSync(P(desktop, 'Resume', 'UI designer Resume.pdf'), 'x');
  fs.writeFileSync(P(desktop, 'Resume', 'cover letter.docx'), 'x');
  fs.writeFileSync(P(DIRS.downloads, 'PDFs', 'Resume', 'Overall resume.pdf'), 'x');
  fs.writeFileSync(P(desktop, 'Portfolio', 'NAME.RESUME.pdf'), 'x');
  fs.writeFileSync(P(desktop, 'Portfolio', 'resume-notes.txt'), 'x');
  fs.writeFileSync(P(DIRS.vault, 'Resume', 'private resume.pdf'), 'x');
  setKnownFolders({ Desktop: desktop, Documents: DIRS.docs, Downloads: DIRS.downloads });
  resetPolicyCache();
  updatePolicy({ restrictedPaths: [DIRS.vault], outsideScope: 'deny' }, canLoosen);
});

test('a bulk organize waits for approval and leaves files untouched on denial', async () => {
  const folder = P(DIRS.downloads, 'Approval fixture');
  fs.mkdirSync(folder, { recursive: true });
  const file = P(folder, 'notes.txt');
  fs.writeFileSync(file, 'fixture');
  const old = new Date(Date.now() - 300000);
  fs.utimesSync(file, old, old);
  const h = fakeHandle();
  let asked = 0;
  let allow = false;
  const off = onApprovalEvent(event => {
    if (event.status !== 'pending') return;
    asked++;
    assert.ok(fs.existsSync(file));
    assert.match(event.reason, /Move loose files/);
    queueMicrotask(() => answerPermission(event.id, allow));
  });
  try {
    const denied = parse(await tools.invoke('filesystem', { action: 'organize', path: folder }, h));
    assert.equal(denied.denied, true);
    assert.ok(fs.existsSync(file));
    allow = true;
    const result = parse(await tools.invoke('filesystem', { action: 'organize', path: folder }, h));
    assert.equal(result.success, true);
    assert.equal(result.folders[0].moved, 1);
    assert.equal(asked, 2);
    assert.equal(fs.existsSync(file), false);
  } finally { off(); }
});

test('"give file locations of the file in the resume folder" lists the folder with full paths', async () => {
  const h = fakeHandle();
  const r = await lookup('give file locations of the file in the resume folder', h);
  assert.ok(r, 'the request was not recognised');
  assert.equal(r.intent, 'files.lookup');
  for (const f of ['AI engineer Resume.pdf', 'UI designer Resume.pdf', 'cover letter.docx']) {
    assert.ok(r.text.includes(P(desktop, 'Resume', f)), `missing ${f}`);
  }
  /* Both folders of that name are shown, nearest the top first. */
  assert.ok(r.text.includes(P(DIRS.downloads, 'PDFs', 'Resume', 'Overall resume.pdf')));
  assert.ok(r.text.indexOf(P(desktop, 'Resume')) < r.text.indexOf(P(DIRS.downloads, 'PDFs', 'Resume')));
  /* It went through the gateway as ordinary reads, with no approval card. */
  assert.equal(h.events.some((e) => e.type === 'security.decision' && e.payload.decision !== 'ALLOW'), false);
  assert.ok(h.events.some((e) => e.type === 'security.decision' && e.payload.tool === 'filesystem' && e.payload.operation === 'find'));
});

test('"which are in resume folder" and "what is in my downloads folder" work the same way', async () => {
  const a = await lookup('which are in resume folder');
  assert.ok(a?.text.includes(P(desktop, 'Resume', 'AI engineer Resume.pdf')));
  const b = await lookup('what is in my downloads folder?');
  assert.ok(b?.text.includes(P(DIRS.downloads, 'PDFs')), b?.text);
  const c = await lookup('list the pdfs in the resume folder');
  assert.ok(c?.text.includes('AI engineer Resume.pdf'));
  assert.equal(c?.text.includes('cover letter.docx'), false, 'a non-PDF was listed');
});

test('"list the resume pdf in the device" finds PDFs by name everywhere it may look', async () => {
  const r = await lookup('list the resume pdf in the device');
  assert.ok(r);
  for (const f of [
    P(desktop, 'Resume', 'AI engineer Resume.pdf'), P(desktop, 'Portfolio', 'NAME.RESUME.pdf'),
    P(DIRS.downloads, 'PDFs', 'Resume', 'Overall resume.pdf'),
  ]) assert.ok(r.text.includes(f), `missing ${f}`);
  assert.equal(r.text.includes('resume-notes.txt'), false, 'a non-PDF was listed');
  assert.equal(r.text.includes('cover letter'), false);
  assert.ok((await lookup('find my resume pdf'))?.text.includes('NAME.RESUME.pdf'));
});

test('a protected folder is neither listed nor searched, whatever it is called', async () => {
  for (const msg of ['give file locations of the file in the resume folder', 'list the resume pdf in the device', 'find my private resume pdf']) {
    const r = await lookup(msg);
    assert.equal(r?.text.includes('private resume.pdf'), false, msg);
    assert.equal(r?.text.includes(DIRS.vault), false, msg);
  }
});

test('nothing found is said plainly, with where it looked', async () => {
  const r = await lookup('what is in the unicorn folder');
  assert.match(r!.text, /find a folder or a file with “unicorn”/);
  assert.match(r!.text, /Approved folders/);
  assert.match((await lookup('find my zebra pdf'))!.text, /find any “zebra” PDFs/);
});

test('requests that are not a file lookup are left for the agents', async () => {
  for (const msg of [
    'what is a pdf file', 'give me a pdf of this report', 'find a pdf about transformers online',
    'list pdf tools', 'open the resume folder', 'delete the files in the resume folder',
    'summarize the pdf in the resume folder', 'what files are in this repo', 'list my files',
    'how are you', 'where is my phone', 'write a resume for me', 'what is in the folder',
  ]) {
    assert.equal(await lookup(msg), null, `"${msg}" was treated as a file lookup`);
  }
});

test('a phone without the files permission gets a refusal, not a listing', async () => {
  setDeviceLookup(async () => ({ id: 'phone', name: 'Pixel', revokedAt: null, permissions: JSON.stringify({ files: false, remote: true }) }));
  const h = fakeHandle();
  (h as any).channel = 'mobile:phone:t1';
  const r = await lookup('which are in resume folder', h);
  assert.match(r!.text, /does not have the "files" permission/);
  assert.equal(r!.text.includes('AI engineer'), false);
});

test('a model that calls an action as a tool is understood, and still judged', async () => {
  /* Exactly what the local model sent. */
  const h = fakeHandle();
  const out = parse(await tools.invoke('find', { contains: 'resume', path: '.', recursive: 'true' }, h));
  assert.equal(out.success, true, JSON.stringify(out).slice(0, 200));
  const names = (out.matches as { name: string; location: string; folder?: boolean }[]).map((m) => m.name);
  assert.ok(names.includes('AI engineer Resume.pdf'));
  assert.ok(out.matches.some((m: any) => m.folder && m.location === P(desktop, 'Resume')), 'the folder itself was not found');
  assert.ok(out.matches.every((m: any) => path.isAbsolute(m.location)));
  assert.equal(names.some((n) => n.includes('private')), false);

  /* Logged as the real tool and operation, not as an unknown one. */
  const d = h.events.find((e) => e.type === 'security.decision')!;
  assert.equal(d.payload.tool, 'filesystem');
  assert.equal(d.payload.operation, 'find');
  assert.equal(queryAudit({ limit: 50 }).entries.find((e) => e.requestId === d.payload.requestId)?.decision, 'ALLOW');

  assert.deepEqual(repairCall('read_file', { file_path: 'a.txt' }, (n) => n === 'filesystem'),
    { name: 'filesystem', args: { file_path: 'a.txt', action: 'read', path: 'a.txt' } });
  assert.deepEqual(repairCall('list_dir', { directory: 'Downloads' }, (n) => n === 'filesystem').args,
    { directory: 'Downloads', action: 'list', path: 'Downloads' });
  /* A real tool is never rewritten, and an unknown name stays unknown. */
  assert.equal(repairCall('filesystem', { action: 'delete' }, () => true).name, 'filesystem');
  assert.equal(repairCall('rm_rf', {}, (n) => n === 'filesystem').name, 'rm_rf');

  /* The repair gives no way round the gateway: the rewritten call is refused like any other. */
  const blocked = parse(await tools.invoke('read_file', { path: P(DIRS.vault, 'secret.txt') }, fakeHandle()));
  assert.equal(blocked.reasonCode, 'RESTRICTED_RESOURCE');
  const outside = parse(await tools.invoke('find', { name: 'other', path: DIRS.outside }, fakeHandle()));
  assert.equal(outside.reasonCode, 'RESOURCE_SCOPE_VIOLATION');
});

test('a standard folder name means where that folder really is', async () => {
  const listed = parse(await tools.invoke('filesystem', { action: 'list', path: 'Desktop/Resume' }, fakeHandle()));
  assert.equal(listed.success, true);
  assert.equal(listed.location, P(desktop, 'Resume'));
  assert.equal(listed.entries.length, 3);
  const byGlob = parse(await tools.invoke('filesystem', { action: 'find', pattern: '*.docx' }, fakeHandle()));
  assert.deepEqual(byGlob.matches.map((m: any) => m.name), ['cover letter.docx']);
});
