import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const server = await createServer({
  mode: 'browser-preview',
  server: { host: '127.0.0.1', port: 0 },
  logLevel: 'error',
});
await server.listen();
try {
  const browser = await chromium.launch({
    executablePath: process.env.SAKHI_TEST_BROWSER,
    args: ['--autoplay-policy=no-user-gesture-required'],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    await page.route('**/api/**', route => route.fulfill({ json: {} }));
    await page.goto(server.resolvedUrls.local[0] + 'widget.html');
    await page.waitForFunction(() => window.__sakhiOpenQuickAsk && window.sakhi.spotlight);
    await page.evaluate(() => {
      const search = window.sakhi.spotlight.search;
      window.sakhi.spotlight.search = async query => ({
        ...await search(query),
        apps: (await search('chrome')).apps,
        files: (await search('pdf')).files.slice(0, 2),
      });
      window.__sakhiOpenQuickAsk();
    });
    const search = page.getByRole('combobox', { name: 'Search apps and files or ask a question' });
    await search.fill('chrome');
    await page.getByRole('option', { name: 'Google Chrome' }).waitFor();
    const file = page.getByRole('option', { name: /Project-Report-2026/ });
    await file.waitFor();
    assert.equal(await file.locator('svg').count(), 1);
    for (const surface of [page.locator('.spotlight-bar-pill'), page.locator('.spotlight-results-frame')]) {
      assert.equal(await surface.evaluate(node => getComputedStyle(node).backgroundColor), 'rgb(0, 0, 0)');
    }
    assert.equal(await page.getByRole('option', { name: 'Google Chrome' }).evaluate(node => getComputedStyle(node).backgroundColor), 'rgba(0, 0, 0, 0)');
    await search.press('ArrowDown');
    assert.equal(await file.getAttribute('aria-selected'), 'true');
    const grip = page.locator('.spotlight-drag');
    const before = await grip.boundingBox();
    await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2);
    await page.mouse.down();
    await page.mouse.move(before.x + before.width / 2 + 140, before.y + before.height / 2 + 60, { steps: 8 });
    await page.mouse.up();
    assert.ok((await grip.boundingBox()).x > before.x + 100);
    await mkdir('.test-temp', { recursive: true });
    await page.screenshot({ path: '.test-temp/voice-runtime-spotlight-1920x1080.png' });
    await page.evaluate(() => {
      window.sakhi.spotlight.open = async path => {
        window.openedSpotlightPath = path;
        return { ok: true };
      };
    });
    await page.evaluate(() => {
      const original = window.sakhi.spotlight.search;
      window.sakhi.spotlight.search = query => query !== 'gallery' ? original(query) : Promise.resolve({
        query, apps: [], files: Array.from({ length: 35 }, (_, index) => ({
          kind: 'file', name: 'Gallery ' + index, path: 'gallery-' + index, ext: '.png'
        }))
      });
    });
    await search.fill('gallery');
    await page.getByRole('option', { name: 'Show more results (3 remaining)' }).click();
    await page.getByRole('option', { name: /Gallery 34/ }).waitFor();
    assert.equal(await page.locator('.spotlight-result-row .spotlight-row-ico svg circle').count(), 35);
    await search.fill('open google');
    await search.press('Enter');
    await page.waitForFunction(() => window.openedSpotlightPath?.endsWith('chrome.exe'));
    await page.evaluate(() => window.__sakhiOpenQuickAsk());
    await search.fill('bluetooth');
    await page.getByRole('option', { name: /Bluetooth & devices/ }).click();
    await page.waitForFunction(() => window.openedSpotlightPath === 'option:bluetooth');
    await page.evaluate(() => window.__sakhiOpenSideChat());
    const chatResize = page.getByRole('button', { name: 'Resize Sakhi Chat' });
    const chat = page.locator('.sakhi-side-host');
    const chatBefore = await chat.boundingBox();
    await chatResize.press('ArrowRight');
    await chatResize.press('ArrowDown');
    const chatAfter = await chat.boundingBox();
    assert.ok(chatAfter.width > chatBefore.width && chatAfter.height > chatBefore.height);
    console.log('PASS: moving Quick Ask, opening app/settings results, and resizing Chat');

    await page.evaluate(async () => {
      const { mountTranscriptPlayer } = await import('/src/shared/transcript-player.js');
      const nativeFetch = window.fetch;
      const nativeStart = AudioBufferSourceNode.prototype.start;
      const host = document.body.appendChild(document.createElement('div'));
      const player = mountTranscriptPlayer(host);
      const fixture = { started: 0, finished: false, aborted: false, player };
      window.transcriptQa = fixture;
      AudioBufferSourceNode.prototype.start = function (...args) {
        fixture.started++;
        return nativeStart.apply(this, args);
      };
      window.fetch = (url, init) => {
        if (!String(url).endsWith('/api/tts/stream')) return nativeFetch(url, init);
        const bytes = new Uint8Array(new Int16Array(24_000).fill(1000).buffer);
        let binary = '';
        for (const byte of bytes) binary += String.fromCharCode(byte);
        const line = new TextEncoder().encode(JSON.stringify({ i: 0, text: 'First sentence.', rate: 24_000, pcm: btoa(binary) }) + '\n');
        const body = new ReadableStream({
          start(controller) {
            controller.enqueue(line.subarray(0, 27));
            controller.enqueue(line.subarray(27));
            init.signal.addEventListener('abort', () => {
              fixture.aborted = true;
              controller.error(init.signal.reason);
            }, { once: true });
            fixture.finish = () => {
              fixture.finished = true;
              controller.enqueue(new TextEncoder().encode('{"done":true}\n'));
              controller.close();
            };
          },
        });
        return Promise.resolve(new Response(body));
      };
      void player.open('First sentence. Second sentence.');
    });
    await page.waitForFunction(() => window.transcriptQa.started === 1);
    assert.equal(await page.evaluate(() => window.transcriptQa.finished), false);
    await page.getByRole('button', { name: 'Close transcript' }).click();
    assert.equal(await page.evaluate(() => window.transcriptQa.aborted), true);
    assert.equal(await page.getByRole('region', { name: 'Transcript playback' }).count(), 0);
    console.log('PASS: Chat Speak schedules the first split NDJSON chunk before completion, and Close cancels synthesis');

    await page.evaluate(async () => {
      const { attachSakhiChatEvents, renderSakhiChat, stopChatTurn } = await import('/src/widget/chat-page.js');
      stopChatTurn();
      const host = document.body.appendChild(document.createElement('div'));
      host.innerHTML = renderSakhiChat();
      const fixture = { turns: [], spoken: [], stopped: false, fastCalls: 0 };
      window.bargeQa = fixture;
      window.sakhi.ai.ask = args => {
        const turn = { args };
        fixture.turns.push(turn);
        return {
          onPhase(fn) { turn.phase = fn; return this; },
          onPermission(fn) { turn.permission = fn; return this; },
          onToken(fn) { turn.token = fn; return this; },
          onDone(fn) { turn.done = fn; return this; },
          onError(fn) { turn.error = fn; return this; },
          cancel() { turn.cancelled = true; },
        };
      };
      attachSakhiChatEvents(host, {
        voiceAgent: {
          setHandlers(handlers) { fixture.handlers = handlers; },
          stopSpeech() { fixture.stopped = true; },
          pushSpeechDelta(text) { fixture.spoken.push(text); },
          tryFastIntent() { fixture.fastCalls++; return { handled: true, reply: 'Direct shortcut' }; },
        },
      });
      fixture.handlers.onFinalTranscript('Explain how my current project works.');
    });
    await page.waitForFunction(() => window.bargeQa.turns[0]?.done);
    assert.deepEqual(await page.evaluate(() => ({
      fastCalls: window.bargeQa.fastCalls, mode: window.bargeQa.turns[0].args.mode,
    })), { fastCalls: 0, mode: 'voice' });
    const interrupted = await page.evaluate(() => {
      const { turns, handlers, spoken } = window.bargeQa;
      turns[0].token('The first part.');
      handlers.onBargeIn();
      handlers.onFinalTranscript('Tell me what changed in the project today.');
      turns[0].token('Old reply after interruption.');
      const result = { cancelled: Boolean(turns[0].cancelled), stopped: window.bargeQa.stopped, spoken: [...spoken], count: turns.length };
      turns[0].done('The project explanation is complete.');
      return result;
    });
    assert.deepEqual(interrupted, { cancelled: false, stopped: true, spoken: ['The first part.'], count: 1 });
    await page.waitForFunction(() => window.bargeQa.turns.length === 2);
    console.log('PASS: barge-in cuts stale speech and submits the new request after the active turn finishes');
  } finally {
    await browser.close();
  }
} finally {
  await server.close();
}
