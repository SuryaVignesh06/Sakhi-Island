import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { _electron } from 'playwright';

await mkdir('.test-temp', { recursive: true });
const profile = await mkdtemp(path.resolve('.test-temp/island-desktop-'));
let speechPreloads = 0;
let turnFeed;
let approvalFeed;
const backend = http.createServer((req, res) => {
  if (req.url?.startsWith('/api/speech/preload')) speechPreloads += 1;
  if (req.url === '/api/events?replay=0') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    res.flushHeaders();
    turnFeed = res;
    return;
  }
  if (req.method === 'POST' && req.url === '/api/chat') {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      const request = JSON.parse(body);
      const feed = turnFeed;
      const emit = (type, payload) => feed.write('data: ' + JSON.stringify({
        type, channel: 'island:' + request.islandRequestId, payload,
      }) + '\n\n');
      res.writeHead(202, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ accepted: true, requestId: 'qa-chat' }));
      emit('conversation.started', { conversationId: 'qa-downloads' });
      if (request.message === '1') {
        approvalFeed = emit;
        emit('permission.required', { id: 'test-downloads', reason: 'Move loose files into category folders in Downloads.', rememberable: false });
      } else {
        emit('response.chunk', { text: 'I found 7 files. Documents 4 · Images 3.' });
        emit('clarify.required', { question: 'Organize Downloads?', choices: [{ id: 'yes', label: 'Yes, organize Downloads' }, { id: 'no', label: 'Not now' }] });
        emit('response.completed', {});
      }
    });
    return;
  }
  if (req.method === 'POST' && req.url === '/api/chat/permission') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end('{"ok":true}');
    approvalFeed('response.chunk', { text: 'No files moved.' });
    approvalFeed('response.completed', {});
    return;
  }
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(req.url === '/api/health' ? JSON.stringify({ uptime: process.uptime() }) : '{}');
});
backend.listen(0, '127.0.0.1');
await once(backend, 'listening');
const env = { ...process.env, FF_DEV: '0', PORT: String(backend.address().port), SAKHI_DATA_DIR: profile };
delete env.ELECTRON_RUN_AS_NODE;
const executablePath = path.resolve('node_modules/electron/dist/electron.exe');
const args = [path.resolve('.'), `--user-data-dir=${profile}`];
let app;
try {
  app = await _electron.launch({ executablePath, args, env, timeout: 30000 });
  const island = await app.firstWindow();
  const errors = [];
  island.on('pageerror', error => errors.push(error.message));
  const shell = island.locator('#island-shell');
  const home = island.locator('#island-shell[data-page^="home"]');
  await island.locator('#mascot-trigger').click();
  await home.waitFor();
  await island.waitForFunction(() => !document.querySelector('#island-shell').dataset.morphing);

  await island.evaluate(async () => {
    const previous = document.hasFocus;
    document.hasFocus = () => false;
    window.dispatchEvent(new Event('blur'));
    await new Promise(resolve => setTimeout(resolve, 200));
    document.hasFocus = previous;
  });
  assert.equal(await home.count(), 1, 'Losing focus alone keeps the Island page open');
  await app.evaluate(({ BrowserWindow }) => {
    const widget = BrowserWindow.getAllWindows().find(window => window.webContents.getURL().endsWith('/dist/widget.html'));
    widget.webContents.send('sakhi:win:pointerPressed', { x: -60, y: 240, at: Date.now() });
  });
  await island.locator('#mascot-trigger').waitFor();
  await island.waitForFunction(() => document.querySelector('#island-shell').dataset.page === 'idle' && !document.querySelector('#island-shell').dataset.morphing);

  const beforeDrag = await island.evaluate(() => {
    const shell = document.querySelector('#island-shell');
    const rect = shell.getBoundingClientRect();
    const original = { x: screenX + rect.left, y: screenY + rect.top };
    const point = { clientX: rect.left + 16, clientY: rect.top + 12 };
    shell.dispatchEvent(new PointerEvent('pointerdown', {
      ...point, screenX: screenX + point.clientX, screenY: screenY + point.clientY,
      button: 0, buttons: 1, pointerId: 1, pointerType: 'mouse', isPrimary: true, bubbles: true,
    }));
    window.dispatchEvent(new PointerEvent('pointermove', {
      clientX: point.clientX + 12, clientY: point.clientY, screenX: screenX + point.clientX + 12, screenY: screenY + point.clientY,
      buttons: 1, pointerId: 1, pointerType: 'mouse', isPrimary: true, bubbles: true,
    }));
    return original;
  });
  await island.waitForFunction(() => document.documentElement.classList.contains('island-positioning'));
  const afterDrag = await island.evaluate(() => {
    const rect = document.querySelector('#island-shell').getBoundingClientRect();
    return { x: screenX + rect.left, y: screenY + rect.top };
  });
  assert.ok(Math.abs(afterDrag.x - beforeDrag.x - 12) <= 2 && Math.abs(afterDrag.y - beforeDrag.y) <= 2,
    `The Island stays under the initial grab point: ${JSON.stringify({ beforeDrag, afterDrag })}`);
  await island.keyboard.press('Escape');
  await island.waitForFunction(() => !document.documentElement.classList.contains('island-positioning'));
  await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find(window => window.webContents.getURL().endsWith('/dist/widget.html'));
    win.webContents.send('sakhi:clipboard:event', { user: true, text: '<b>Copied text</b>' });
  });
  await island.getByRole('button', { name: 'Ask Sakhi', exact: true }).waitFor();
  assert.equal(await island.locator('#ask-banner-pane b').count(), 0);
  await island.getByRole('button', { name: 'Dismiss', exact: true }).click();
  await island.locator('#mascot-trigger').click();
  await home.waitFor();

  for (let cycle = 0; cycle < 5; cycle += 1) {
    await island.keyboard.press('Escape');
    await island.locator('#mascot-trigger').click();
    await home.waitFor();
  }
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows().find(win => win.webContents.getURL().endsWith('/dist/widget.html')).close();
  });
  await island.locator('#mascot-trigger').click();
  await home.waitFor();
  const wakeDeadline = Date.now() + 5000;
  while (!speechPreloads && Date.now() < wakeDeadline) await new Promise(resolve => setTimeout(resolve, 75));
  assert.ok(speechPreloads, 'A fresh profile should warm the on-device wake recognizer');

  await app.evaluate(({ screen }) => {
    const before = screen.getPrimaryDisplay();
    const smaller = { ...before, workArea: { ...before.workArea, x: before.workArea.x + 30, width: 800 } };
    const displays = screen.getAllDisplays();
    screen.getPrimaryDisplay = () => smaller;
    screen.getAllDisplays = () => displays.map(display => display.id === before.id ? smaller : display);
    screen.emit('display-metrics-changed', {}, smaller, ['bounds', 'workArea']);
  });
  await island.waitForFunction(() => innerWidth === 800 && document.querySelector('#island-shell').offsetWidth < 800);
  const desktop = await app.evaluate(({ BrowserWindow, screen }) => {
    const win = BrowserWindow.getAllWindows().find(window => window.webContents.getURL().endsWith('/dist/widget.html'));
    const handle = win.getNativeWindowHandle();
    return {
      visible: win.isVisible(),
      bounds: win.getBounds(),
      workArea: screen.getPrimaryDisplay().workArea,
      hwnd: handle.readBigUInt64LE().toString(),
    };
  });
  assert.equal(desktop.visible, true);
  assert.equal(desktop.bounds.x, desktop.workArea.x);
  assert.equal(await home.count(), 1, 'Display changes leave Home expanded');
  assert.equal(await island.evaluate(() => window.sakhi.win.getContentProtection()), true);

  const affinity = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `
    Add-Type @'
    using System;
    using System.Runtime.InteropServices;
    public static class SakhiCapture {
      [DllImport("user32.dll", SetLastError=true)]
      public static extern bool GetWindowDisplayAffinity(IntPtr handle, out uint affinity);
    }
'@
    [uint32]$affinity = 0
    if (![SakhiCapture]::GetWindowDisplayAffinity([IntPtr]${desktop.hwnd}, [ref]$affinity)) {
      throw "GetWindowDisplayAffinity failed"
    }
    $affinity
  `], { encoding: 'utf8', windowsHide: true }).trim();
  assert.equal(Number(affinity), 17, 'Windows applies WDA_EXCLUDEFROMCAPTURE to the visible Island');

  await island.evaluate(() => window.sakhi.hideWidget());
  const waitForVisibility = expected => app.evaluate(async ({ BrowserWindow }, visible) => {
    for (let attempt = 0; attempt < 60; attempt += 1) {
      const win = BrowserWindow.getAllWindows().find(window => window.webContents.getURL().endsWith('/dist/widget.html'));
      if (win?.isVisible() === visible) return true;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    return false;
  }, expected);
  assert.equal(await waitForVisibility(false), true);
  const repeat = spawn(executablePath, [...args, '--open-island'], { env, stdio: 'ignore' });
  assert.equal((await once(repeat, 'exit'))[0], 0);
  assert.equal(await waitForVisibility(true), true);
  await home.waitFor();
  assert.deepEqual(errors, []);
  assert.ok(await shell.isVisible());
  const chatOpening = app.waitForEvent('window');
  await island.evaluate(() => window.sakhi.chat.open());
  const chat = await chatOpening;
  await chat.getByRole('textbox', { name: 'Message' }).waitFor();
  assert.deepEqual(await chat.evaluate(() => [outerWidth, outerHeight]), [340, 380]);
  const dragHeader = await chat.locator('#chat-drag-handle').boundingBox();
  const oldChatPosition = await chat.evaluate(() => [screenX, screenY]);
  await chat.mouse.move(dragHeader.x + dragHeader.width * 0.65, dragHeader.y + dragHeader.height / 2);
  await chat.mouse.down();
  await chat.mouse.move(dragHeader.x + dragHeader.width * 0.65 + 90, dragHeader.y + dragHeader.height / 2 - 55, { steps: 12 });
  await chat.mouse.up();
  await chat.waitForFunction(oldX => screenX > oldX, oldChatPosition[0], { timeout: 3000 });

  const composer = chat.getByRole('textbox', { name: 'Message' });
  await composer.fill('Structure Downloads');
  await composer.press('Enter');
  await chat.getByText('I found 7 files. Documents 4 · Images 3.').waitFor();
  await chat.getByRole('button', { name: /Yes, organize Downloads/ }).click();
  const approval = chat.getByRole('group', { name: 'Action approval' });
  await approval.waitFor();
  await approval.getByRole('button', { name: 'Deny' }).click();
  await chat.getByText('No files moved.').waitFor();
  const fixture = await chat.evaluate(() => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 480, height: 300 });
    const context = canvas.getContext('2d');
    context.fillStyle = 'white';
    context.fillRect(0, 0, 480, 300);
    context.fillStyle = 'black';
    context.font = '24px sans-serif';
    context.fillText('Circle fixture', 50, 50);
    return canvas.toDataURL();
  });
  await app.evaluate(({ desktopCapturer, nativeImage, screen }, png) => {
    desktopCapturer.getSources = async () => [{ display_id: String(screen.getPrimaryDisplay().id), thumbnail: nativeImage.createFromDataURL(png) }];
  }, fixture);
  const sidePanel = chat.locator('.sakhi-chat-panel--side');
  assert.equal(await sidePanel.evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(0, 0, 0)');
  assert.equal(await sidePanel.locator('.chat-desktop-img').count(), 0);
  await chat.getByRole('button', { name: 'Add attachment' }).click();
  const overlayOpening = app.waitForEvent('window');
  await chat.getByRole('button', { name: 'Circle Screen' }).click();
  const overlay = await overlayOpening;
  await overlay.locator('#eg-draw-canvas').waitFor();
  const outline = await overlay.evaluate(() => new Promise(resolve => {
    const stop = window.sakhi.onGlowState(state => {
      if (state.drawMode) { stop(); resolve(state.sakhiRect); }
    });
  }));
  const visibleIsland = await shell.boundingBox();
  assert.ok(outline && Math.abs(outline.width - visibleIsland.width) <= 2, 'Outline follows the visible shell, excluding native hit padding');
  await overlay.mouse.move(80, 70);
  await overlay.mouse.down();
  await overlay.mouse.move(270, 70, { steps: 5 });
  await overlay.mouse.move(270, 220, { steps: 5 });
  await overlay.mouse.move(80, 220, { steps: 5 });
  await overlay.mouse.move(80, 70, { steps: 5 });
  await overlay.mouse.up();
  await chat.getByRole('button', { name: 'Remove circled screen selection' }).waitFor();
  await chat.getByRole('button', { name: 'Close chat' }).click();
  const tab = chat.getByRole('button', { name: /Open Sakhi Chat from/ });
  await tab.waitFor();
  assert.deepEqual(await tab.evaluate(el => [el.offsetWidth, el.offsetHeight]), [34, 34]);
  await tab.click();
  await chat.getByRole('textbox', { name: 'Message' }).waitFor();
  await chat.getByRole('button', { name: 'Close chat' }).click();

  const flowOpening = app.waitForEvent('window');
  await island.evaluate(() => window.sakhi.app.toggleWisprBar(true));
  const flow = await flowOpening;
  const sidebar = flow.locator('#wispr-sidebar');
  await sidebar.waitFor();
  await flow.evaluate(() => {
    window.dragTrace = [];
    for (const name of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) {
      window.addEventListener(name, event => window.dragTrace.push([name, event.target.id, event.buttons]), true);
    }
  });
  // Start on the collapsed grip and move past its narrow native hit region in one step.
  const before = await sidebar.boundingBox();
  await flow.mouse.move(before.x + before.width / 2, before.y + before.height / 2);
  await flow.mouse.down();
  await flow.mouse.move(24, before.y + 110, { steps: 2 });
  await flow.mouse.up();
  await flow.waitForFunction(() => document.querySelector('#wispr-flow-root').classList.contains('is-custom-pos'), null, { timeout: 3000 })
    .catch(async () => assert.fail(JSON.stringify(await flow.evaluate(() => window.dragTrace))));
  assert.ok((await sidebar.boundingBox()).x < before.x - 50);
  console.log('PASS: Island reopening, display resize, capture affinity, compact chat tab, and Wispr drag');
} finally {
  await app?.close();
  backend.closeAllConnections();
  backend.close();
}
