import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const require = createRequire(import.meta.url);
const server = await createServer({ server: { host: '127.0.0.1', port: 4212 }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.SAKHI_TEST_BROWSER,
  args: ['--autoplay-policy=no-user-gesture-required'],
});
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    window.ocrQa = { requests: 0, usageSubscriptions: 0, audio: [], ai: 0, copied: '', played: 0 };
    const startAudio = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (this.buffer?.getChannelData(0).some(sample => sample !== 0)) window.ocrQa.played++;
      return startAudio.apply(this, args);
    };
    Object.defineProperty(navigator, 'clipboard', { value: {
      writeText: async text => { window.ocrQa.copied = text; },
    } });
    window.sakhi = {
      app: { onUsage(fn) { window.ocrQa.usageSubscriptions++; fn({ active: 'ChatGPT', apps: { ChatGPT: 5000 } }); } },
      glow: { onRegionCircled(fn) { window.ocrQa.circle = fn; }, set() {} },
      watch: {
        start: async () => {
          window.ocrQa.watchStarts = (window.ocrQa.watchStarts || 0) + 1;
          return { watching: true, id: 'test-watch' };
        },
        onEvent(fn) { window.ocrQa.change = fn; },
        stop: async () => { window.ocrQa.stopped = true; },
        cancelRead() { window.ocrQa.cancelled = true; },
      },
      actions: { run() { throw new Error('Test action not installed'); } },
      ai: { getConfig: async () => ({ hasAnyProvider: true }), ask() { window.ocrQa.ai++; throw new Error('Screen reading must stay local'); } },
    };
    window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
    Object.defineProperty(window, 'speechSynthesis', { value: {
      getVoices: () => [{ lang: 'en-US', localService: true }],
      speak(utterance) { window.ocrQa.audio.push(utterance.text); utterance.onstart(); utterance.onend(); },
      cancel() {},
    } });
  });
  await page.route('**/api/**', route => route.fulfill({ json: {} }));
  await page.goto('http://127.0.0.1:4212/widget.html');
  await page.waitForFunction(() => window.__sakhiHandleVoiceTranscript);

  await page.evaluate(async () => {
    const { triggerAction } = await import('/src/widget/widget.js');
    window.sakhi.actions.run = () => {
      window.ocrQa.requests++;
      return new Promise(resolve => { window.ocrQa.resolve = resolve; });
    };
    void triggerAction('read-screen');
    void triggerAction('read-screen');
  });
  assert.equal(await page.evaluate(() => window.ocrQa.requests), 1);
  await page.evaluate(() => window.ocrQa.resolve({ ok: true, ocrText: 'Project status\nBuild complete\n<img src=x>' }));
  const result = page.locator('#vb-reply-body');
  await result.filter({ hasText: 'Build complete' }).waitFor();
  assert.equal(await result.locator('img').count(), 0);
  assert.equal(await page.locator('#island-app-usage').count(), 0);
  assert.equal(await page.evaluate(() => window.ocrQa.usageSubscriptions), 0);
  await page.getByRole('button', { name: 'Speak', exact: true }).click();
  await page.waitForFunction(() => window.ocrQa.audio.includes('Build complete'));
  await page.getByRole('button', { name: 'Copy', exact: true }).click();
  assert.equal(await page.evaluate(() => window.ocrQa.copied), 'Project status\nBuild complete\n<img src=x>');
  await page.locator('#sakhi-inline-toast').evaluate(el => el.remove());
  await page.waitForFunction(() => {
    const shell = document.querySelector('#island-shell')?.getBoundingClientRect();
    const text = document.querySelector('#vb-sakhi-scroll')?.getBoundingClientRect();
    const firstLine = document.createRange();
    firstLine.selectNodeContents(document.querySelector('#vb-reply-body'));
    const line = firstLine.getClientRects()[0];
    return shell?.height === 136 && text && line && line.top >= text.top && line.bottom <= text.bottom && line.bottom <= shell.bottom;
  });
  await mkdir('.test-temp', { recursive: true });
  await page.screenshot({ path: '.test-temp/sakhi-screen-read-1920x1080.png', animations: 'disabled' });

  await page.evaluate(async () => {
    window.ocrQa.audio.length = 0;
    window.sakhi.actions.run = async () => ({ ok: true, ocrText: 'The screen says build complete.' });
    await window.__sakhiHandleVoiceTranscript('Read my screen');
  });
  await page.waitForFunction(() => window.ocrQa.audio.includes('The screen says build complete.'));
  await page.evaluate(async () => {
    window.sakhi.actions.run = async () => ({ ok: false, error: 'The screen could not be captured.' });
    await window.__sakhiHandleVoiceTranscript('Read my screen');
  });
  await result.filter({ hasText: 'The screen could not be captured.' }).waitFor();
  const bounds = { selectionId: 1, displayId: 77, x: 0.2, y: 0.3, width: 0.04, height: 0.07 };
  const watchStarts = await page.evaluate(() => window.ocrQa.watchStarts);
  await page.evaluate(bounds => {
    window.sakhi.actions.run = async (_id, selection) => {
      window.ocrQa.readSelection = selection;
      return { ok: true, ocrText: 'Only the selected text.' };
    };
    window.ocrQa.circle({ bounds });
  }, bounds);
  await page.getByRole('button', { name: /^(?:Extract|Copy) text$/ }).click();
  await page.waitForFunction(() => window.ocrQa.copied === 'Only the selected text.');
  assert.deepEqual(await page.evaluate(() => window.ocrQa.readSelection), bounds);
  assert.equal(await page.evaluate(() => window.ocrQa.watchStarts), watchStarts);

  const pcm = Buffer.alloc(4800);
  for (let offset = 0; offset < pcm.length; offset += 2) pcm.writeInt16LE(Math.round(3000 * Math.sin(offset / 20)), offset);
  const finalAnswer = 'The selection shows the build report.';
  const isAnswerSpeech = request => request.url().endsWith('/tts/stream') && request.postDataJSON().text === finalAnswer;
  await page.route('**/api/tts/stream', route => {
    if (!isAnswerSpeech(route.request())) return route.fulfill({ json: {} });
    return route.fulfill({
      contentType: 'application/x-ndjson',
      body: JSON.stringify({ pcm: pcm.toString('base64'), rate: 24000, text: finalAnswer }) + '\n{"done":true}\n',
    });
  });
  await page.evaluate(bounds => {
    window.sakhi.actions.run = () => new Promise(resolve => { window.ocrQa.finishSelectionOcr = resolve; });
    window.sakhi.ai.ask = payload => {
      window.ocrQa.ai++;
      window.ocrQa.context = payload.context;
      const stream = {
        onPhase: () => stream,
        onToken(cb) { queueMicrotask(() => cb('A different draft.')); return stream; },
        onDone(cb) { window.ocrQa.finishAnswer = cb; return stream; },
        onError: () => stream,
      };
      return stream;
    };
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    context.fillStyle = '#151927';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.font = '24px Arial';
    context.fillStyle = '#fff';
    context.fillText('Build complete', 24, 52);
    window.ocrQa.circle({ bounds, preview: canvas.toDataURL('image/jpeg') });
  }, bounds);
  const selectionQuestion = page.getByRole('textbox', { name: 'Ask about the circled area' });
  await selectionQuestion.fill('What is this?');
  await page.evaluate(() => window.ocrQa.finishSelectionOcr({ ok: true, ocrText: 'Build complete' }));
  await page.locator('.vb-circled-text').filter({ hasText: 'Build complete' }).waitFor();
  assert.equal(await selectionQuestion.inputValue(), 'What is this?');
  await page.getByRole('button', { name: 'Ask', exact: true }).click();
  await page.getByRole('img', { name: 'Circled screen', exact: true }).waitFor();
  assert.equal(await page.getByLabel('Your message').textContent().then(text => text.trim()), 'What is this?');
  const chat = page.getByRole('dialog', { name: 'Sakhi Chat' });
  await chat.getByText('A different draft.').waitFor();
  await page.evaluate(answer => window.ocrQa.finishAnswer(answer), finalAnswer);
  await chat.getByText(finalAnswer, { exact: true }).waitFor();
  assert.deepEqual(await page.evaluate(() => window.ocrQa.context), { attachScreen: false, cropBounds: bounds, ocrText: 'Build complete' });
  const [speech] = await Promise.all([
    page.waitForRequest(isAnswerSpeech),
    chat.getByRole('button', { name: 'Speak response', exact: true }).click(),
  ]);
  assert.equal(speech.postDataJSON().text, finalAnswer);
  const playback = chat.getByRole('region', { name: 'Transcript playback' });
  await playback.getByText('selection', { exact: true }).waitFor();
  await page.screenshot({ path: '.test-temp/sakhi-circled-response-1920x1080.png', animations: 'disabled' });
  await playback.getByRole('button', { name: 'Close transcript' }).click();
  await chat.getByRole('button', { name: 'Close chat' }).click();

  for (const phrase of ['Watch my screen.', 'Sakhi, could you monitor my display, please?', 'Read my screen']) {
    await page.evaluate(async text => {
      window.sakhi.actions.run = async () => ({ ok: true, ocrText: 'Original screen text.' });
      await window.__sakhiHandleVoiceTranscript(text);
    }, phrase);
    await page.getByRole('button', { name: 'Stop', exact: true }).waitFor();
    await page.evaluate(() => window.ocrQa.change({ id: 'test-watch', text: 'Updated screen text.' }));
    await result.filter({ hasText: 'Updated screen text.' }).waitFor();
  }
  await page.screenshot({ path: '.test-temp/sakhi-screen-watch-1920x1080.png', animations: 'disabled' });
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await page.evaluate(() => window.ocrQa.change({ id: 'test-watch', text: 'Unexpected late update.' }));
  assert.equal(await result.textContent(), 'Updated screen text.');
  await page.evaluate(async () => {
    window.sakhi.ai.ask = () => {
      const stream = {
        onPhase(cb) { cb('planning'); return stream; },
        onToken: () => stream,
        onDone: () => stream,
        onError: () => stream,
        cancel() { window.ocrQa.cancelledTurn = true; },
      };
      return stream;
    };
    await window.__sakhiHandleVoiceTranscript('Explain this chart');
  });
  await page.getByRole('button', { name: 'Close voice bar' }).click();
  await page.locator('#idle-pill-container').click();
  await page.locator('#island-shell[data-page^="home"]').waitFor();
  assert.ok(await page.evaluate(() => window.ocrQa.cancelledTurn));

  await page.clock.install();
  await page.evaluate(() => {
    window.sakhi.actions.run = () => new Promise(() => {});
    void window.__sakhiHandleVoiceTranscript('Read my screen');
  });
  await page.clock.fastForward(10600);
  await result.filter({ hasText: 'Screen reading timed out.' }).waitFor();
  assert.equal(await page.evaluate(() => window.ocrQa.ai), 1);
  assert.deepEqual(errors, []);
  console.log('PASS: whole-screen and circled OCR stay local, circled answers stream in chat and open transcript playback, and stalled reads time out');

  if (process.platform === 'win32') {
    const { NativeSupervisor } = require('../electron/nativeSupervisor.cjs');
    const { recognizeImage } = require('../electron/ocr.cjs');
    const fixture = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = 1000;
      canvas.height = 320;
      const context = canvas.getContext('2d');
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.fillStyle = '#000';
      context.font = '48px Arial';
      context.fillText('Sakhi screen reading test', 24, 66);
      context.fillText('Build complete', 24, 126);
      return canvas.toDataURL('image/png').split(',')[1];
    });
    const png = Buffer.from(fixture, 'base64');
    const helper = new NativeSupervisor();
    try {
      const ready = once(helper, 'ready', { signal: AbortSignal.timeout(5000) });
      helper.start();
      await ready;
      const started = performance.now();
      const ocr = await recognizeImage(png, helper);
      assert.match(ocr.text, /Sakhi screen reading test\r?\nBuild complete/i, ocr.error);
      console.log('PASS: real Windows OCR through the persistent helper in ' + Math.round(performance.now() - started) + ' ms');
    } finally { helper.stop(); }
  }
} finally {
  await browser.close();
  await server.close();
}
