import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const run = promisify(execFile);
const fixturePath = process.argv[2];
const requireLiveScreen = process.argv.includes('--require-live-screen');
assert.ok(process.platform === 'darwin' && process.arch === 'arm64' && fixturePath);
const directory = await mkdtemp(path.join(tmpdir(), 'sakhi-mac-voice-action-'));
process.env.SAKHI_DATA_DIR = directory;
const { transcribe, localParakeetInstalled, closeWhisper } = await import('../server/src/audio/stt.ts');
const { routeByKeywords } = await import('../server/src/agents/router.ts');
const { runDesktop } = await import('../server/src/tools/desktop.ts');
const { macScreenForm } = await import('../server/src/tools/macScreenForm.ts');
assert.ok(localParakeetInstalled(), 'The Mac benchmark uses the same local Parakeet recognizer as Windows.');
const engine = 'parakeet-local';
const form = macScreenForm();
const title = 'Voice automation benchmark form';
const cases = [
  { spoken: 'Click the Music button', action: 'screen_click', label: 'Music' },
  { spoken: 'Type Hello World in the full name field', action: 'screen_type', label: 'Full name' },
];

async function audio(spoken) {
  const aiff = path.join(directory, `${spoken}.aiff`);
  const wave = path.join(directory, `${spoken}.wav`);
  await run('/usr/bin/say', ['-r', '210', '-o', aiff, spoken]);
  await run('/usr/bin/afconvert', ['-f', 'WAVE', '-d', 'LEI16@16000', '-c', '1', aiff, wave]);
  const wav = await readFile(wave);
  let hasPcmFormat = false;
  for (let offset = 12; offset + 8 <= wav.length;) {
    const size = wav.readUInt32LE(offset + 4);
    const chunk = wav.toString('ascii', offset, offset + 4);
    if (chunk === 'fmt ') {
      assert.equal(wav.readUInt16LE(offset + 8), 1, 'Audio is integer PCM');
      assert.equal(wav.readUInt16LE(offset + 10), 1, 'Audio is mono');
      assert.equal(wav.readUInt32LE(offset + 12), 16000, 'Audio is sampled at 16 kHz');
      assert.equal(wav.readUInt16LE(offset + 22), 16, 'Audio uses 16-bit samples');
      hasPcmFormat = true;
    }
    if (chunk === 'data') {
      assert.ok(hasPcmFormat);
      return Array.from({ length: size / 2 }, (_, i) => wav.readInt16LE(offset + 8 + i * 2) / 32768);
    }
    offset += 8 + size + (size % 2);
  }
  throw new Error('The speech fixture has no PCM.');
}

const fixtures = [];
for (const test of cases) {
  const pcm = await audio(test.spoken);
  const reference = await transcribe(Float32Array.from(pcm), engine);
  assert.equal(reference.engine, engine);
  console.log(`Recognized complete fixture audio: ${reference.text}`);
  fixtures.push({ ...test, pcm });
}
console.log('Prepared offline speech and generated test audio.');
const server = await createServer({ mode: 'browser-preview', server: { host: '127.0.0.1', port: 0, hmr: false, watch: null } });
await server.listen();
let browser;
let fixturePid;
try {
  browser = await chromium.launch({ args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding'] });
  const page = await browser.newPage();
  const readiness = path.join(directory, 'fixture-pid');
  await run('/usr/bin/open', ['-n', '-a', fixturePath, '--args', readiness]);
  for (let attempt = 0; attempt < 30 && !fixturePid; attempt++) {
    const value = await readFile(readiness, 'utf8').catch(() => '');
    if (/^[1-9][0-9]+$/.test(value)) fixturePid = value;
    else await delay(250);
  }
  assert.ok(fixturePid, 'The bundled Mac test app did not report its PID.');
  console.log('Native test window opened.');
  const snapshot = async () => {
    const result = await form.snapshot(AbortSignal.timeout(8000));
    assert.equal(result.window, fixturePid, 'The desktop target must be the test app.');
    assert.equal(result.title, title);
    return result;
  };
  for (let attempt = 0;; attempt++) {
    try { await snapshot(); break; }
    catch (error) {
      if (attempt === 10) throw error;
      await delay(200);
    }
  }
  console.log('Verified the fixture is the active accessibility target.');
  const visual = await macScreenForm(true).snapshot(AbortSignal.timeout(10000));
  assert.equal(visual.window, fixturePid);
  console.log(`Test window screen frame ${visual.image ? 'available' : 'unavailable'}`);
  if (requireLiveScreen) assert.ok(visual.image?.data,
    'Grant Screen Recording to the helper or its responsible app, relaunch it, and run the check again.');
  await page.exposeFunction('decodeVoiceFixture', async pcm => {
    const result = await transcribe(Float32Array.from(pcm), engine);
    assert.equal(result.engine, engine);
    return result;
  });
  await page.exposeFunction('runVoiceFixture', async (test, text) => {
    const plan = (await routeByKeywords(text))?.fallback;
    assert.equal(plan?.tool, 'desktop', text);
    assert.equal(plan.args.action, test.action, text);
    assert.match(plan.args.target, test.action === 'screen_click' ? /^music(?: button)?$/i : /full name/i);
    if (test.action === 'screen_type') assert.match(plan.args.text, /^hello world[.!]?$/i);
    await snapshot();
    const result = JSON.parse(await runDesktop(plan.args, { progress() {}, signal: AbortSignal.timeout(15000) }));
    assert.equal(result.complete, true, JSON.stringify(result));
    return result.message;
  });
  await page.goto(`${server.resolvedUrls.local[0]}widget.html`);
  for (const test of fixtures) {
    const beforeFrame = requireLiveScreen ? (await macScreenForm(true).snapshot(AbortSignal.timeout(10000))).image : undefined;
    if (requireLiveScreen) assert.ok(beforeFrame?.data);
    const result = await page.evaluate(async ({ pcm, action }) => {
      const { WakeWordEngine, finishCommandDecode } = await import('/src/widget/wake-word.js');
      const decode = samples => window.decodeVoiceFixture(Array.from(samples));
      let resolve, reject;
      const completion = new Promise((ok, fail) => { resolve = ok; reject = fail; });
      const wake = new WakeWordEngine({ duckMedia: false, prepareCommandAudio: decode,
        onCommandAudio(samples, _sampleRate, { prepared }) {
          const lastVoice = wake.lastSpeechMs;
          (async () => {
            const transcript = await finishCommandDecode(prepared, undefined, () => decode(samples));
            const outcome = await window.runVoiceFixture({ action }, transcript.text);
            return { text: transcript.text, outcome, lastVoiceToVerifiedActionMs: Date.now() - lastVoice };
          })().then(resolve, reject);
        },
      });
      wake.beginManualCapture({ preRollMs: 0 });
      for (let at = 0; at < pcm.length + 16 * 1024 && wake.capturingCommand; at += 1024) {
        const frame = new Float32Array(1024);
        frame.set(pcm.slice(at, at + 1024));
        wake._appendCommandAudio(frame, Date.now());
        if (wake.capturingCommand) await new Promise(resolve => setTimeout(resolve, 64));
      }
      if (wake.capturingCommand) throw new Error('Speech did not end.');
      return completion;
    }, test);
    const actual = (await snapshot()).controls.find(control => control.label === test.label);
    if (test.action === 'screen_click') assert.equal(actual?.checked, true);
    else assert.match(actual?.value, /^hello world[.!]?$/i);
    if (requireLiveScreen) {
      const changed = await macScreenForm(true).snapshot(AbortSignal.timeout(10000));
      assert.equal(changed.window, fixturePid);
      assert.ok(changed.image?.data);
      assert.notEqual(changed.image.data, beforeFrame.data, 'The verified action must also change the live window frame');
    }
    console.log(JSON.stringify({ platform: 'macos-arm64', action: test.action, ...result }));
  }
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  closeWhisper();
  if (fixturePid) {
    try { process.kill(Number(fixturePid), 'SIGTERM'); } catch (error) { if (error.code !== 'ESRCH') throw error; }
  }
  await Promise.race([browser?.close(), delay(1000)]);
  await Promise.race([server.close(), delay(1000)]);
}
