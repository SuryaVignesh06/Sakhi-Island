import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const server = await createServer({ mode: 'browser-preview', server: { host: '127.0.0.1', port: 0 }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  await page.route('**/api/**', route => route.fulfill({ json: {} }));
  await page.goto(server.resolvedUrls.local[0] + 'widget.html');
  await page.waitForFunction(() => window.__sakhiGo);
  await page.evaluate(async () => {
    const { appendChatExchange } = await import('/src/widget/chat-page.js');
    appendChatExchange({ userText: 'Draft message', assistantText: 'First reply.' });
    window.sakhi.ai.ask = args => {
      window.lastRequest = args;
      return {
        onPhase() { return this; }, onPermission() { return this; }, onToken() { return this; },
        onDone(fn) { queueMicrotask(() => fn('The revised reply.')); return this; }, onError() { return this; }
      };
    };
    window.__sakhiGo('chat', { source: 'inline-chat', immediate: true });
  });
  const chat = page.getByRole('dialog', { name: 'Sakhi Chat' });
  await chat.getByRole('button', { name: 'Edit message' }).click();
  await chat.getByRole('textbox', { name: 'Edit your message' }).fill('Revised question');
  await chat.getByRole('button', { name: 'Save and resend' }).click();
  await chat.getByText('The revised reply.').waitFor();
  assert.deepEqual(await page.evaluate(() => window.lastRequest.history), []);
  assert.equal(await chat.getByText('Draft message').count(), 0);
  for (const label of ['Copy message', 'Speak response', 'Share response', 'Copy response']) {
    const button = chat.getByRole('button', { name: label, exact: true });
    assert.deepEqual(await button.evaluate(el => [el.textContent.trim(), getComputedStyle(el).backgroundColor]), ['', 'rgba(0, 0, 0, 0)']);
  }
  const folder = 'docs/evidence/ui';
  await mkdir(folder, { recursive: true });
  await page.screenshot({ path: folder + '/chat-message-controls-1920x1080.png' });
  await page.evaluate(() => {
    window.sakhi.tts = { stream(options, handlers) {
      window.spoken = options.text;
      const pcm = btoa(String.fromCharCode(...new Uint8Array(new Int16Array(4096).fill(240).buffer)));
      queueMicrotask(() => { handlers.onChunk({ pcm, rate: 24000, text: options.text }); handlers.onDone(); });
      return () => {};
    } };
  });
  await chat.getByRole('button', { name: 'Speak response' }).click();
  await page.locator('.transcript-words span').first().waitFor();
  assert.equal(await page.evaluate(() => window.spoken), 'The revised reply.');
  await page.getByRole('button', { name: 'Close transcript' }).click();
  await page.evaluate(() => {
    window.__sakhiGo('idle', { immediate: true });
    window.__sakhiTest.islandActivity({ kind: 'plugged', percent: 73 });
  });
  await page.getByText('Charger plugged in').waitFor();
  await page.waitForFunction(() => !document.querySelector('#island-shell').dataset.morphing);
  const rect = await page.locator('#island-shell').boundingBox();
  assert.deepEqual([rect.width, rect.height], [340, 48]);
  assert.equal(await page.locator('.island-activity-level').textContent(), '73%');
  await page.screenshot({ path: folder + '/charger-peek-1920x1080.png' });
  await page.getByRole('button', { name: 'Dismiss', exact: true }).click();
  assert.equal(await page.evaluate(async () => {
    const { setUserBrightness, sysState } = await import('/src/widget/sys-state.js');
    setUserBrightness(0);
    return sysState.brightness.value;
  }), 0);
  await page.evaluate(async () => {
    const { setUserBrightness } = await import('/src/widget/sys-state.js');
    setUserBrightness(1);
  });
  await page.waitForFunction(async () => await window.sakhi.sys.brightness.get() === 1);
  await page.evaluate(async () => (await import('/src/widget/wispr-flow.js')).toggleWisprOpen(true));
  const mic = page.locator('#wispr-mic-btn');
  const desktopMic = await mic.evaluate(el => ({ width: el.offsetWidth, height: el.offsetHeight }));
  assert.equal(await mic.evaluate(el => getComputedStyle(el, '::before').content), 'none');
  const before = await mic.boundingBox();
  await page.mouse.move(before.x + 14, before.y + 12);
  await page.mouse.down();
  await page.mouse.move(450, 430, { steps: 12 });
  await page.mouse.up();
  const after = await mic.boundingBox();
  assert.ok(Math.abs(after.x + 14 - 450) < 6 && Math.abs(after.y + 12 - 430) < 6);
  const notes = await page.getByRole('switch', { name: 'Take video notes' }).boundingBox();
  assert.ok(after.height > after.width && Math.abs(after.x - notes.x) <= 2 && notes.y > after.y + after.height);
  assert.ok(notes.y + notes.height - after.y <= 90);
  const dictate = page.getByRole('button', { name: /^Dictate \(/ });
  assert.match(await dictate.textContent(), /Dictate .+ \+ .+/);
  const shortcut = await dictate.boundingBox();
  assert.ok(Math.abs(shortcut.y + shortcut.height / 2 - after.y - after.height / 2) < 4);
  await page.addStyleTag({ content: '#app, html, body { background: #191919 !important; }' });
  await page.screenshot({ path: folder + '/whisperflow-controls-1920x1080.png' });
  const mode = page.getByRole('button', { name: 'Mode', exact: true });
  assert.equal(await mode.evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(0, 0, 0)');
  await mode.click();
  const panel = page.getByRole('dialog', { name: 'Dictated text and notes' });
  assert.equal(await panel.evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(0, 0, 0)');
  await page.screenshot({ path: folder + '/whisperflow-mode-dark-1920x1080.png', animations: 'disabled' });
  await page.evaluate(() => { document.documentElement.dataset.appTheme = 'glass'; });
  assert.match(await panel.evaluate(el => getComputedStyle(el).backdropFilter), /blur\(/);
  assert.match(await panel.evaluate(el => getComputedStyle(el).backgroundImage), /radial-gradient/);
  await page.addStyleTag({
    content: '#app { position: fixed; inset: 0; background: repeating-linear-gradient(128deg, #514e57 0 17px, #264257 17px 40px, #3f283c 40px 55px) !important; }'
  });
  await page.screenshot({ path: folder + '/whisperflow-mode-glass-1920x1080.png', animations: 'disabled' });
  await panel.getByRole('button', { name: 'Close panel' }).click();
  await page.setViewportSize({ width: 768, height: 432 });
  await page.waitForFunction(() => {
    const dock = document.querySelector('.wispr-sidebar-dock').getBoundingClientRect();
    return dock.left >= 0 && dock.top >= 0 && dock.right <= innerWidth && dock.bottom <= innerHeight;
  });
  const smallMic = await mic.evaluate(el => ({ width: el.offsetWidth, height: el.offsetHeight }));
  assert.ok(smallMic.width >= 34 && smallMic.width < desktopMic.width && smallMic.height < desktopMic.height,
    JSON.stringify({ desktopMic, smallMic }));
  await mode.click();
  await page.getByRole('button', { name: 'Code', exact: true }).click();
  assert.equal(await page.locator('#wispr-language').isVisible(), true);
  console.log('Passed chat revision, icons, PCM playback, charging geometry, brightness adjustments, WhisperFlow dragging and mode selection.');
} finally {
  await browser.close();
  await server.close();
}
