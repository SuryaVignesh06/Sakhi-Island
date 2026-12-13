const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const path = require('node:path');
const { test } = require('node:test');
const { pathToFileURL } = require('node:url');
const { applyDesktopSession, createRendererTrust, createTrustedIpc, isBackendUrl } = require('../electron/rendererTrust.cjs');

const entryFiles = ['index.html', 'widget.html'].map(file => path.resolve('dist', file));
const [indexUrl, widgetUrl] = entryFiles.map(file => pathToFileURL(file).href);

test('renderer policy checks exact app documents and the current dev port', () => {
  let port = null;
  const { isAppPage } = createRendererTrust({ entryFiles, getDevPort: () => port });
  assert.equal(isAppPage(widgetUrl + '?cam=1#preview'), true);
  assert.equal(isAppPage(indexUrl + '.bak'), false);
  assert.equal(isAppPage('http://localhost:5173/'), false);

  port = 5173;
  assert.equal(isAppPage('http://localhost:5173/?lock=1'), true);
  assert.equal(isAppPage('http://127.0.0.1:5173/widget.html'), true);
  assert.equal(isAppPage('http://localhost:51730/widget.html'), false);
  assert.equal(isAppPage('http://localhost:5173/unrelated.html'), false);
  assert.equal(isAppPage('https://localhost:5173/widget.html'), false);
  port = 5174;
  assert.equal(isAppPage('http://localhost:5174/index.html'), true);
  assert.equal(isAppPage('http://localhost:5173/'), false);
});

test('backend credentials are scoped to the configured loopback HTTP and WebSocket endpoint', () => {
  assert.equal(isBackendUrl('http://127.0.0.1:3007/api', 3007), true);
  assert.equal(isBackendUrl('ws://localhost:3007/ws', 3007), true);
  assert.equal(isBackendUrl('http://localhost:30070/api', 3007), false);
  assert.equal(isBackendUrl('http://localhost.example:3007/api', 3007), false);
  assert.equal(isBackendUrl('http://user@localhost:3007/api', 3007), false);
  assert.equal(isBackendUrl('invalid', 3007), false);
});

test('outbound requests discard carried session headers and only use credentials supplied by main', () => {
  const headers = { 'x-Sakhi-Session': 'carried', Accept: 'application/json' };
  assert.deepEqual(applyDesktopSession(headers), { Accept: 'application/json' });
  assert.deepEqual(applyDesktopSession(headers, { 'X-Sakhi-Session': 'current' }), {
    Accept: 'application/json',
    'X-Sakhi-Session': 'current',
  });
  assert.equal(headers['x-Sakhi-Session'], 'carried');
});

test('IPC is limited to the current app main frame for invokes, events and sync calls', () => {
  const { isAppFrame } = createRendererTrust({ entryFiles, getDevPort: () => null });
  const transport = new EventEmitter();
  const handles = new Map();
  transport.handle = (channel, handler) => handles.set(channel, handler);
  const ipc = createTrustedIpc(transport, isAppFrame);
  const mainFrame = { parent: null, url: widgetUrl };
  const trusted = { senderFrame: mainFrame, sender: { mainFrame } };
  const child = { ...trusted, senderFrame: { parent: mainFrame, url: indexUrl } };
  const staleFrame = { ...trusted, senderFrame: { parent: null, url: widgetUrl } };
  const missingFrame = { ...trusted, senderFrame: null };
  const externalFrame = { parent: null, url: 'https://example.com' };
  const external = { senderFrame: externalFrame, sender: { mainFrame: externalFrame } };
  const calls = [];

  ipc.handle('read', (event, value) => { calls.push(event); return value; });
  const removeListener = ipc.on('update', (event, value) => calls.push(event, value));
  ipc.onSync('lookup', (_event, key) => key);
  const read = handles.get('read');

  for (const sender of [child, staleFrame, missingFrame, external]) {
    assert.throws(() => read(sender, 42), /Untrusted Sakhi IPC sender/);
    transport.emit('update', sender, 42);
    transport.emit('lookup', sender, 42);
    assert.equal(sender.returnValue, null);
  }
  assert.deepEqual(calls, []);
  assert.equal(read(trusted, 42), 42);
  transport.emit('update', trusted, 10);
  transport.emit('lookup', trusted, 'backend');
  assert.equal(trusted.returnValue, 'backend');
  removeListener();
  transport.emit('update', trusted, 20);
  assert.deepEqual(calls, [trusted, trusted, 10]);
});
