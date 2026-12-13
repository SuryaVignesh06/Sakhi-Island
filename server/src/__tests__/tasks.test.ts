import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { tryTask, pickChoice, _internals } from '../intents/tasks.js';
import { listBrowserProfiles } from '../remote/browserProfiles.js';
import { fakeHandle, stubTools } from './helpers.js';

/**
 * The task runner: asking back, taking the answer, and letting go of a
 * question when the user moves on. Tool execution is stubbed throughout.
 */

let restore: (() => void) | null = null;
let n = 0;
const convo = () => `test-${++n}`;
afterEach(() => { restore?.(); restore = null; });

/* ── Matching an answer to the choices offered ────────────────────── */

const CHOICES = [
  { id: 'chrome:Default', label: 'Surya', detail: 'surya@example.com' },
  { id: 'chrome:Profile 1', label: 'Work', detail: 'work@example.com' },
  { id: 'chrome:Profile 2', label: 'College 2024' },
  { id: 'chrome:Profile 3', label: 'vishnu.edu.in (24pa1a12g4)', detail: '24pa1a12g4@vishnu.edu.in' },
  { id: 'chrome:Profile 4', label: 'vishnu.edu.in (24pa1a0547)', detail: '24pa1a0547@vishnu.edu.in' },
  { id: 'sakhi', label: "Sakhi's browser" },
];

const PICKS: [string, string | null][] = [
  ['use the work profile', 'Work'],
  ['the second one', 'Work'],
  ['Surya', 'Surya'],
  ['college', 'College 2024'],
  ['number 3', 'College 2024'],
  ['open it in surya', 'Surya'],
  ['work@example.com', 'Work'],
  ["sakhi's browser", "Sakhi's browser"],
  ['the last one', "Sakhi's browser"],
  ['vishnu.edu.in (24pa1a12g4)', 'vishnu.edu.in (24pa1a12g4)'],
  ['hmm', null],
];
for (const [said, want] of PICKS) {
  test(`pick "${said}" → ${want ?? 'nothing'}`, () => assert.equal(pickChoice(said, CHOICES).hit?.label ?? null, want));
}
/* A long list, like fourteen Chrome profiles and Sakhi's browser. */
const MANY = [
  ...Array.from({ length: 14 }, (_, i) => ({ id: `chrome:Profile ${i}`, label: `Person ${i + 1}`, badge: i === 4 ? 'Last used' : undefined })),
  { id: 'sakhi', label: "Sakhi's browser", badge: 'Automated' },
];
MANY[2] = { ...MANY[2], label: 'First Year' };
const MANY_PICKS: [string, string][] = [
  ['the third one', 'First Year'],
  ['First Year', 'First Year'],
  ['the 12th one', 'Person 12'],
  ['go with the twelfth', 'Person 12'],
  ['number twelve', 'Person 12'],
  ['14', 'Person 14'],
  ['the fifteenth one', "Sakhi's browser"],
  ['the last one', "Sakhi's browser"],
  ['the second to last one', 'Person 14'],
  ['the last used one', 'Person 5'],
];
for (const [said, want] of MANY_PICKS) {
  test(`pick "${said}" from fifteen → ${want}`, () => assert.equal(pickChoice(said, MANY).hit?.label ?? null, want));
}
test('a position past the end picks nothing', () => assert.equal(pickChoice('the twentieth one', MANY).hit, undefined));

test('two profiles with the same name are offered back, not guessed', () => {
  const r = pickChoice('vishnu', CHOICES);
  assert.equal(r.hit, undefined);
  assert.equal(r.ambiguous?.length, 2);
});

/* ── Parsing the multi-step app request ───────────────────────────── */

test('"open notepad and type … and save it as …" splits into app, text and name', () => {
  const m = 'open notepad and type hello world and save it as greetings'.match(_internals.WORKFLOW);
  assert.deepEqual([m?.[1], m?.[2], m?.[3]], ['notepad', 'hello world', 'greetings']);
});
test('without "save" the name group is absent', () => {
  const m = 'open notepad and type hello world'.match(_internals.WORKFLOW);
  assert.equal(m?.[3], undefined);
});

/* ── Folder questions ─────────────────────────────────────────────── */

test('"organize my files" asks which folder, shows the analysis, then waits for Yes', async () => {
  const stub = stubTools((name, args) =>
    name === 'filesystem' && args.action === 'organize'
      ? { success: true, summary: 'moved', folders: [{ moved: 7 }] }
      : { success: true, report: 'Documents 4 · Images 3', folders: [{ label: 'Downloads', score: 10, verdict: 'Tidy', loose: 7, files: 7 }] });
  restore = stub.restore;
  const id = convo();

  const ask = await tryTask(fakeHandle(), 'organize my files', { conversationId: id });
  assert.ok(ask?.clarify, 'a question comes back');
  assert.ok(ask!.clarify!.choices.some((c) => c.label === 'Downloads'));
  assert.equal(stub.calls.length, 0, 'nothing moves before the answer');

  const preview = await tryTask(fakeHandle(), 'Downloads', { conversationId: id });
  assert.equal(stub.calls[0]?.args.action, 'analyze');
  assert.match(String(stub.calls[0]?.args.path), /Downloads/i);
  assert.match(preview!.text, /Documents 4/);
  assert.ok(preview?.clarify?.choices.some(choice => choice.id === 'yes'));
  assert.equal(stub.calls.length, 1);
  const done = await tryTask(fakeHandle(), 'yes', { conversationId: id });
  assert.equal(stub.calls[1]?.args.action, 'organize');
  assert.match(done!.text, /sorted 7 files/);
});

test('a new request drops the parked question instead of being read as an answer', async () => {
  restore = stubTools().restore;
  const id = convo();
  await tryTask(fakeHandle(), 'organize my files', { conversationId: id });
  const next = await tryTask(fakeHandle(), 'what is the capital of japan?', { conversationId: id });
  assert.equal(next, null, 'handed on to the agents');
  assert.equal(_internals.pending.has(id), false);
});

test('"never mind" cancels the question', async () => {
  const stub = stubTools();
  restore = stub.restore;
  const id = convo();
  await tryTask(fakeHandle(), 'organize my files', { conversationId: id });
  const r = await tryTask(fakeHandle(), 'never mind', { conversationId: id });
  assert.match(r!.text, /won't/);
  assert.equal(stub.calls.length, 0);
});

test('an analysis offers to organize, and "yes" does it', async () => {
  const stub = stubTools((_tool, args) =>
    args.action === 'analyze'
      ? { success: true, report: '### Downloads — Messy', folders: [{ label: 'Downloads', score: 60, verdict: 'Messy', loose: 80, files: 300 }] }
      : { success: true, summary: 'ok', folders: [{ moved: 80 }] });
  restore = stub.restore;
  const id = convo();

  const a = await tryTask(fakeHandle(), 'why is my downloads folder so messy?', { conversationId: id });
  assert.equal(stub.calls[0].args.action, 'analyze');
  assert.ok(a?.clarify);
  const b = await tryTask(fakeHandle(), 'yes', { conversationId: id });
  assert.equal(stub.calls[1].args.action, 'organize');
  assert.match(b!.text, /sorted 80 files/);
});

test('questions about structuring Downloads return a read-only preview', async () => {
  const stub = stubTools(() => ({ success: true, report: 'Images 3', folders: [{ label: 'Downloads', score: 10, verdict: 'Tidy', loose: 3, files: 3 }] }));
  restore = stub.restore;
  const preview = await tryTask(fakeHandle(), 'how should I structure my downloads folder?', { conversationId: convo() });
  assert.match(preview?.text || '', /Images 3/);
  assert.deepEqual(stub.calls.map(call => call.args.action), ['analyze']);
});

test('document analysis uses the requested file and does not expand to all folders', async () => {
  const stub = stubTools();
  restore = stub.restore;
  const vague = await tryTask(fakeHandle(), 'analyze my files', { conversationId: convo() });
  assert.match(vague?.text ?? '', /which file or folder/i);
  assert.ok(vague?.clarify?.choices.every(choice => choice.id !== 'all'));
  assert.equal(await tryTask(fakeHandle(), 'analyze report.pdf in Downloads', { conversationId: convo() }), null);
  assert.equal(await tryTask(fakeHandle(), 'review my files', { conversationId: convo(), hasAttachments: true }), null);
  assert.equal(stub.calls.length, 0);
});

/* ── Apps ─────────────────────────────────────────────────────────── */

test('"open X app" for an app that is not installed says so', async () => {
  const stub = stubTools(() => ({ success: false, notInstalled: true }));
  restore = stub.restore;
  const r = await tryTask(fakeHandle(), 'open zzqx imaginary app', { conversationId: convo() });
  assert.match(r!.text, /isn't installed/);
});

/* ── Browser profiles (depends on this machine having them) ───────── */

const chrome = listBrowserProfiles().filter((p) => p.browser === 'chrome');

test('opening YouTube uses the main default Chrome profile without asking', { skip: chrome.length < 2 && 'needs two or more Chrome profiles' }, async () => {
  const stub = stubTools(() => ({ success: true, browser: 'Chrome', profile: chrome[0].name }));
  restore = stub.restore;
  const r = await tryTask(fakeHandle(), 'open youtube', { conversationId: convo() });
  assert.equal(r?.clarify, undefined);
  assert.equal(stub.calls[0]?.args.action, 'open_in_profile');
  assert.equal(stub.calls[0]?.args.url, 'https://www.youtube.com');
});

test('asking to use another Chrome profile asks which profile, then opens the numbered one picked', { skip: chrome.length < 2 && 'needs two or more Chrome profiles' }, async () => {
  const stub = stubTools(() => ({ success: true, browser: 'Chrome', profile: chrome[1].name }));
  restore = stub.restore;
  const id = convo();

  const ask = await tryTask(fakeHandle(), 'open youtube using another Chrome profile', { conversationId: id });
  assert.match(ask!.text, /Which Chrome profile/);
  assert.equal(stub.calls.length, 0, 'nothing opens before the answer');

  await tryTask(fakeHandle(), 'the second one', { conversationId: id });
  assert.equal(stub.calls[0].args.action, 'open_in_profile');
  assert.equal(stub.calls[0].args.profile, chrome[1].id);
  assert.equal(stub.calls[0].args.url, 'https://www.youtube.com');
});

test('a profile named in the request is used without asking', { skip: chrome.length < 2 && 'needs two or more Chrome profiles' }, async () => {
  const stub = stubTools(() => ({ success: true }));
  restore = stub.restore;
  const unique = chrome.filter((p) => chrome.filter((q) => q.name.toLowerCase() === p.name.toLowerCase()).length === 1);
  const target = unique[unique.length - 1] ?? chrome[0];
  const r = await tryTask(fakeHandle(), `open gmail in my ${target.name} profile`, { conversationId: convo() });
  assert.equal(r?.clarify, undefined);
  assert.equal(stub.calls[0]?.args.action, 'open_in_profile');
});

test('using another Chrome profile on Gmail names Gmail in the question', { skip: chrome.length < 2 && 'needs two or more Chrome profiles' }, async () => {
  restore = stubTools().restore;
  const r = await tryTask(fakeHandle(), 'open gmail in another chrome profile', { conversationId: convo() });
  assert.match(r!.text, /open Gmail/);
});

test('opening second Chrome profile directly opens profile #2 without asking', { skip: chrome.length < 2 && 'needs two or more Chrome profiles' }, async () => {
  const stub = stubTools(() => ({ success: true, browser: 'Chrome', profile: chrome[1].name }));
  restore = stub.restore;
  const r = await tryTask(fakeHandle(), 'open second chrome profile again', { conversationId: convo() });
  assert.equal(r?.clarify, undefined);
  assert.equal(stub.calls[0]?.args.action, 'open_in_profile');
  assert.equal(stub.calls[0]?.args.profile, chrome[1].id);
});

test('STT normalization fixes Chart GPT -> ChatGPT and current-window patterns match cleanly', async () => {
  const { normalizeSpokenEnglish } = await import('../audio/transcriptNorm.js');
  assert.equal(normalizeSpokenEnglish('open Chart GPT please'), 'open ChatGPT please');
  assert.equal(normalizeSpokenEnglish('open chad gpt'), 'open ChatGPT');
  assert.match('scroll down on the current window', _internals.SCROLL_WINDOW_RE);
  assert.match('in the current window search for climate change', _internals.SEARCH_WINDOW_RE);
  assert.match('type hello world in the search box', _internals.TYPE_WINDOW_RE);
});

test('WhatsApp asks for missing details and confirms the complete draft', async () => {
  const opts = { conversationId: convo() };
  assert.match((await tryTask(fakeHandle(), 'open WhatsApp and send a message', opts))!.text, /who/i);
  assert.match((await tryTask(fakeHandle(), 'Ravi', opts))!.text, /what message.*Ravi/i);
  assert.match((await tryTask(fakeHandle(), 'See you at five', opts))!.text, /Send .*See you at five.* to Ravi/);
  assert.match((await tryTask(fakeHandle(), 'cancel', opts))!.intent, /cancel/);
});

test('live browser requests distinguish browser selection from the search words', async () => {
  const { liveBrowserRequest } = await import('../intents/tasks.js');
  const id = convo();
  assert.equal(liveBrowserRequest('Can you open the current Chrome page?', id)?.action, 'focus');
  assert.equal(liveBrowserRequest('Which Chrome pages are opened currently?', id)?.action, 'list');
  assert.equal(liveBrowserRequest('Open a new tab in that particular Chrome profile', id)?.action, 'tab');
  const search = liveBrowserRequest('Search for Chrome shortcuts in Firefox', id);
  assert.equal(search?.browser, 'firefox');
  assert.equal(search?.url, 'https://www.google.com/search?q=Chrome%20shortcuts');
  assert.equal(liveBrowserRequest('Open YouTube in Firefox', id)?.browser, 'firefox');
});
