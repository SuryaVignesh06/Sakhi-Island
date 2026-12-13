import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { _electron } from 'playwright';

await mkdir('.test-temp', { recursive: true });
const profile = await mkdtemp(path.resolve('.test-temp/island-visibility-'));
let turnFeed;
const backend = http.createServer((req, res) => {
  if (req.url === '/api/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ uptime: process.uptime() }));
    return;
  }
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
      const turn = JSON.parse(body);
      res.writeHead(202, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ accepted: true, requestId: 'qa-chat' }));
      const emit = (type, payload) => turnFeed.write(`data: ${JSON.stringify({ type, channel: `island:${turn.islandRequestId}`, payload })}\n\n`);
      emit('conversation.started', { conversationId: 'qa-conversation' });
      emit('response.chunk', { text: 'Sakhi desktop stream received.' });
      emit('response.completed', {});
    });
    return;
  }
  if (req.method === 'POST' && req.url === '/api/tts/stream') {
    const pcm = Buffer.alloc(2400, 1).toString('base64');
    res.writeHead(200, { 'Content-Type': 'application/x-ndjson' });
    res.end(JSON.stringify({ pcm, rate: 24000, text: 'Sakhi desktop stream received.' }) + '\n{"done":true}\n');
    return;
  }
  if (req.url === '/api/screen/activity') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    res.end('data: {"mode":"idle"}\n\n');
    return;
  }
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end('{}');
});
backend.listen(0, '127.0.0.1');
await once(backend, 'listening');

let app;
try {
  const env = { ...process.env, PORT: String(backend.address().port), SAKHI_DATA_DIR: profile, FF_DEV: '0' };
  delete env.ELECTRON_RUN_AS_NODE;
  app = await _electron.launch({
    executablePath: path.resolve('node_modules/electron/dist/electron.exe'),
    args: [path.resolve('.'), `--user-data-dir=${profile}`, '--disable-webgl', '--open-island'],
    env,
    timeout: 30000,
  });
  await app.context().route('**/api/**', route => route.fulfill({ json: {} }));
  const widget = await app.firstWindow();
  const pageErrors = [];
  widget.on('pageerror', error => pageErrors.push(error.message));
  await widget.locator('#island-shell').waitFor();
  await widget.evaluate(() => window.sakhi.app.setHiddenInFullscreen(false));
  const getVisible = () => app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows().find(win => win.webContents.getURL().endsWith('/widget.html'))?.isVisible());
  const waitForVisible = async expected => {
    const deadline = Date.now() + 10000;
    while (await getVisible() !== expected && Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    assert.equal(await getVisible(), expected);
  };
  await waitForVisible(true);
  await widget.locator('#island-shell[data-page^="home"]').waitFor();
  await widget.evaluate(() => window.triggerSiriPill('listening'));
  await widget.getByRole('button', { name: 'Close voice bar' }).click();
  await widget.locator('#island-shell:is([data-page="idle"], [data-page="now-playing"])').waitFor();
  assert.deepEqual(pageErrors, [], 'Closing the voice bar must return to the idle Island without a renderer error');
  await widget.evaluate(() => window.__sakhiGo('home', { immediate: true }));
  await widget.evaluate(() => window.sakhi.hideWidget());
  await waitForVisible(false);
  const relaunch = spawn(path.resolve('node_modules/electron/dist/electron.exe'), [
    path.resolve('.'), `--user-data-dir=${profile}`, '--open-island'
  ], { env, stdio: 'ignore' });
  assert.equal((await once(relaunch, 'exit'))[0], 0);
  await waitForVisible(true);
  await widget.locator('#island-shell[data-page^="home"]').waitFor();
  const media = { active:true, title:'Click recovery', artist:'Fixture', app:'Test', playing:true, duration:180, position:10 };
  const sendMedia = async () => app.evaluate(({BrowserWindow}, track) => {
    BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().endsWith('/widget.html')).webContents.send('sakhi:media:track',track);
  }, media);
  await sendMedia();
  for (let cycle=0;cycle<4;cycle++) {
    await widget.evaluate(()=>window.__sakhiGo('idle',{immediate:true}));
    const title=widget.locator('#np-title-btn');
    await title.waitFor();
    const box=await title.boundingBox();
    await widget.mouse.move(box.x+box.width/2,box.y+box.height/2);
    await widget.mouse.down();
    await sendMedia();
    await widget.mouse.up();
    await widget.locator('#island-shell[data-page^="home"]').waitFor({timeout:3000});
    await widget.evaluate(()=>window.dispatchEvent(new Event('blur')));
  }
  console.log('PASS: media updates during a click preserve reopening across four close and blur cycles');
  const sideChatPromise = app.waitForEvent('window');
  await widget.evaluate(() => window.sakhi.chat.open());
  const sideChat = await sideChatPromise;
  const input = sideChat.getByRole('textbox', { name: 'Message' });
  await input.fill('Say hello');
  await input.press('Enter');
  await sideChat.getByText('Sakhi desktop stream received.').waitFor({ timeout: 12000 });
  await sideChat.getByRole('button', { name: 'Speak response' }).click();
  await sideChat.locator('.transcript-words span').first().waitFor();
  await sideChat.getByRole('button', { name: 'Close transcript' }).click();
  console.log('PASS: Chat Speak receives PCM and sentence text through Electron IPC');
  await sideChat.getByRole('button', { name: 'Open Sakhi Dynamic Island' }).click();
  const island = widget.locator('#island-shell');
  await island.getByRole('button', { name: 'Settings', exact: true }).click();
  await island.getByRole('button', { name: 'Back to Home', exact: true }).click();
  await island.getByRole('button', { name: 'Settings', exact: true }).click();
  await island.getByRole('button', { name: 'Close Settings', exact: true }).click();
  await widget.locator('#island-shell:is([data-page="idle"], [data-page="now-playing"])').waitFor();
  await sideChat.getByRole('button', { name: 'Close chat' }).click();
  await sideChat.getByRole('button', { name: 'Open Sakhi Chat from left edge' }).click();
  await sideChat.getByText('Sakhi desktop stream received.').waitFor();
  await sideChat.getByRole('button', { name: 'Close chat' }).click();
  await sideChat.evaluate(() => window.sakhi.chat.hide());
  const checkTab = () => app.evaluate(({ BrowserWindow, screen }) => {
    const chat = BrowserWindow.getAllWindows().find(win => win.webContents.getURL().includes('mode=chat'));
    return { bounds: chat.getBounds(), area: screen.getDisplayMatching(chat.getBounds()).workArea };
  });
  await sideChat.getByRole('button', { name: 'Open Sakhi Chat from left edge' }).waitFor();
  const { bounds, area } = await checkTab();
  assert.deepEqual([bounds.width, bounds.height], [34, 34]);
  await sideChat.evaluate(({ x, y }) => window.sakhi.chat.move(x, y), {
    x: area.x + Math.round(area.width * 0.7), y: bounds.y,
  });
  const rightTab = sideChat.getByRole('button', { name: 'Open Sakhi Chat from right edge' });
  await rightTab.waitFor();
  assert.deepEqual(await rightTab.evaluate(el => [el.offsetWidth, el.offsetHeight]), [34, 34]);
  await sideChat.evaluate(() => window.sakhi.chat.dragEnd());
  await rightTab.click();
  await sideChat.getByText('Sakhi desktop stream received.').waitFor();
  await sideChat.getByRole('button', { name: 'Close chat' }).click();
  console.log('PASS: Electron edge tab remains visible in transit, docks and reopens on the other side');

  const flowReady = app.waitForEvent('window');
  await widget.evaluate(() => window.sakhi.app.toggleWisprBar(true));
  const flow = await flowReady;
  await flow.locator('#wispr-sidebar').hover();
  await flow.locator('#wispr-sidebar.is-expanded').waitFor();
  const mic = flow.getByRole('button', { name: 'Start dictation' });
  await mic.waitFor();
  const before = await mic.boundingBox();
  await flow.evaluate(() => {
    window.flowDragEvents = [];
    for (const name of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'lostpointercapture']) {
      window.addEventListener(name, event => window.flowDragEvents.push([name, event.target.id, event.clientX, event.clientY, event.screenX, event.screenY]), true);
    }
  });
  const x = before.x + before.width / 2;
  const y = before.y + before.height / 2;
  await flow.mouse.move(x, y);
  await flow.mouse.down();
  const displayWidth = await flow.evaluate(() => innerWidth);
  await flow.mouse.move(displayWidth * 0.32, y + 65, { steps: 12 });
  await flow.mouse.up();
  await flow.waitForFunction(() => document.querySelector('#wispr-flow-root').dataset.dock === 'left');
  const moved = await mic.boundingBox();
  assert.ok(moved.x >= 0 && moved.x < 25 && Math.abs(moved.y - before.y - 65) < 12,
    JSON.stringify({ before, moved, events: await flow.evaluate(() => window.flowDragEvents) }));
  await flow.locator('#wispr-sidebar').hover();
  await flow.locator('#wispr-tray-format').click();
  await flow.getByRole('button', { name: 'Code', exact: true }).click();
  await flow.getByRole('button', { name: 'Close panel' }).click();
  await widget.evaluate(() => window.sakhi.app.toggleWisprBar(false));
  console.log('PASS: Electron WhisperFlow drag and Mode selection');
  await widget.evaluate(() => window.__sakhiSetPlacement(0.5, 1));
  const placement = await app.evaluate(({ BrowserWindow, screen }) => {
    const win = BrowserWindow.getAllWindows().find(win => win.webContents.getURL().endsWith('/widget.html'));
    const bounds = win.getBounds();
    const area = screen.getPrimaryDisplay().workArea;
    return { windowBottom: bounds.y + bounds.height, desktopBottom: area.y + area.height };
  });
  assert.equal(placement.windowBottom, placement.desktopBottom);
  const displayId = await app.evaluate(({ screen }) => screen.getPrimaryDisplay().id);

  await app.evaluate(({ desktopCapturer, screen }) => {
    globalThis.visibilityCapture = [];
    const display = screen.getPrimaryDisplay();
    const fullWidth = Math.round(display.size.width * display.scaleFactor);
    const original = desktopCapturer.getSources.bind(desktopCapturer);
    desktopCapturer.getSources = options => {
      if (options.thumbnailSize?.width !== fullWidth) return original(options);
      return new Promise((resolve, reject) => {
        globalThis.visibilityCapture.push({ resolve, reject });
      });
    };
  });
  await widget.evaluate(displayId => {
    window.visibilityRead = window.sakhi.actions.run('read-screen');
    window.visibilityRegion = window.sakhi.actions.run('read-screen', {
      displayId, x: 0, y: 0, width: 0.5, height: 0.5,
    });
  }, displayId);
  await waitForVisible(false);
  await app.evaluate(async () => {
    const started = Date.now();
    while (globalThis.visibilityCapture.length < 2 && Date.now() - started < 2000) {
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    if (globalThis.visibilityCapture.length < 2) throw new Error('The second capture did not start');
    globalThis.visibilityCapture[1].resolve([]);
  });
  const firstResult = await widget.evaluate(() => Promise.race([window.visibilityRead, window.visibilityRegion]));
  assert.match(firstResult.error, /could not be captured/);
  assert.equal(await getVisible(), false, 'A pending capture must keep the widget out of the picture');
  const reads = await widget.evaluate(() => Promise.all([window.visibilityRead, window.visibilityRegion]));
  assert.equal(reads.filter(result => /Screen capture timed out/.test(result.error)).length, 1);
  await waitForVisible(true);

  await widget.evaluate(() => { window.cancelledRead = window.sakhi.actions.run('read-screen'); });
  await waitForVisible(false);
  await widget.evaluate(() => window.sakhi.watch.cancelRead());
  assert.match((await widget.evaluate(() => window.cancelledRead)).error, /abort/i);
  await waitForVisible(true);

  const hiddenRead = widget.evaluate(() => window.sakhi.actions.run('read-screen'));
  await waitForVisible(false);
  await widget.evaluate(() => window.sakhi.mode.set('OFF'));
  assert.match((await hiddenRead).error, /Screen capture timed out/);
  assert.equal(await getVisible(), false, 'A capture must respect a later OFF command');
  await widget.evaluate(() => window.sakhi.app.openMain());
  await waitForVisible(true);
  await widget.locator('#island-shell[data-page^="home"]').waitFor();

  const fixtures = await widget.evaluate(() => ['Build started', 'Build complete'].map(text => {
    const canvas = document.createElement('canvas');
    canvas.width = 1000;
    canvas.height = 220;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#000';
    ctx.font = '56px Arial';
    ctx.fillText(text, 35, 100);
    return canvas.toDataURL();
  }));
  await app.evaluate(({ desktopCapturer, nativeImage, screen }, fixtures) => {
    const displayId = String(screen.getPrimaryDisplay().id);
    const images = fixtures.map(value => nativeImage.createFromDataURL(value));
    globalThis.watchFrame = 0;
    globalThis.watchPreviews = 0;
    globalThis.watchFullCaptures = 0;
    desktopCapturer.getSources = async options => {
      if (options.thumbnailSize.width <= 640) globalThis.watchPreviews++;
      else globalThis.watchFullCaptures++;
      return [{ display_id: displayId, thumbnail: images[globalThis.watchFrame] }];
    };
  }, fixtures);
  await widget.evaluate(async () => {
    window.watchEvents = [];
    window.sakhi.watch.onEvent(event => window.watchEvents.push(event));
    window.watchSession = await window.sakhi.watch.start({});
  });
  await widget.waitForFunction(() => window.watchEvents.some(event => /build started/i.test(event.text)), undefined, { timeout: 16000 });
  const startPreviews = await app.evaluate(() => globalThis.watchPreviews);
  await app.evaluate(async (_electron, start) => {
    const deadline = Date.now() + 5000;
    while (globalThis.watchPreviews === start && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 50));
    if (globalThis.watchPreviews === start) throw new Error('The watcher did not sample the unchanged screen');
  }, startPreviews);
  assert.equal(await app.evaluate(() => globalThis.watchFullCaptures), 1, 'An unchanged screen skips full-size capture and OCR');
  await app.evaluate(() => { globalThis.watchFrame = 1; });
  await widget.waitForFunction(() => window.watchEvents.some(event => /build complete/i.test(event.text)), undefined, { timeout: 16000 });
  assert.equal(await getVisible(), true, 'Continuous capture does not hide the Island');
  await widget.evaluate(() => window.sakhi.watch.stop(window.watchSession.id));

  // Deliver a fullscreen event without taking over the user's desktop.
  await app.evaluate(async (_electron, helperPath) => {
    const moduleApi = process.getBuiltinModule?.('module') ?? await import('node:module');
    const { NativeSupervisor } = moduleApi.createRequire(helperPath)(helperPath);
    const emit = NativeSupervisor.prototype.emit;
    NativeSupervisor.prototype.emit = function (...args) {
      globalThis.visibilitySupervisor = this;
      return emit.apply(this, args);
    };
  }, path.resolve('electron/nativeSupervisor.cjs'));
  await app.evaluate(async () => {
    const deadline = Date.now() + 5000;
    while (!globalThis.visibilitySupervisor && Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    if (!globalThis.visibilitySupervisor) throw new Error('The Windows helper did not report activity');
  });
  await widget.evaluate(() => window.sakhi.app.setHiddenInFullscreen(true));
  await app.evaluate(() => globalThis.visibilitySupervisor.emit('fullscreen', true));
  await waitForVisible(false);

  await widget.evaluate(() => window.__sakhiHandleVoiceTranscript('Sakhi'));
  await waitForVisible(true);
  assert.equal(await widget.evaluate(() => window.sakhi.win.getContentProtection()), true);
  await widget.evaluate(() => {
    window.__sakhiCancelVoiceCapture();
    window.__sakhiGo('idle', { immediate: true });
  });
  await waitForVisible(false);

  await app.evaluate(() => globalThis.visibilitySupervisor.emit('incomingCall', { app: 'Zoom', id: 'qa-call' }));
  await waitForVisible(true);
  await widget.locator('#island-shell').getByText('Zoom', { exact: true }).waitFor();
  await app.evaluate(() => globalThis.visibilitySupervisor.emit('callEnded', 'qa-call'));
  await waitForVisible(false);
  await app.evaluate(() => globalThis.visibilitySupervisor.emit('fullscreen', false));
  await waitForVisible(true);

  await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find(win => win.webContents.getURL().endsWith('/widget.html'));
    globalThis.crashedIslandId = win.id;
    win.webContents.forcefullyCrashRenderer();
  });
  await waitForVisible(false);
  const recoveredPage = await app.evaluate(async ({ BrowserWindow }) => {
    const deadline = Date.now() + 12000;
    while (Date.now() < deadline) {
      const win = BrowserWindow.getAllWindows().find(win => win.id !== globalThis.crashedIslandId &&
        win.webContents.getURL().endsWith('/widget.html') && !win.webContents.isLoading());
      if (win) {
        const page = await win.webContents.executeJavaScript(`(() => {
          const shell = document.getElementById('island-shell');
          if (!shell) return null;
          window.sakhi.app.setHiddenInFullscreen(false);
          return shell.dataset.page;
        })()`);
        if (page) return page;
      }
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    return null;
  });
  await waitForVisible(true);
  assert.ok(['idle', 'now-playing'].includes(recoveredPage), `Unexpected recovered page: ${recoveredPage}`);
  console.log('PASS: Electron Island visibility recovery, change-gated native OCR, and native call alert');
} finally {
  await app?.close();
  backend.closeAllConnections();
  backend.close();
}
