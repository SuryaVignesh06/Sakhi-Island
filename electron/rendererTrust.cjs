const { pathToFileURL } = require('node:url');

const DEV_PAGES = new Set(['/', '/index.html', '/widget.html']);
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1']);

function parseUrl(url) {
  if (typeof url !== 'string' || !URL.canParse(url)) return null;
  const address = new URL(url);
  return address.username || address.password ? null : address;
}

function isBackendUrl(url, port) {
  const address = parseUrl(url);
  if (!address || !LOOPBACK_HOSTS.has(address.hostname)) return false;
  return ['http:', 'ws:'].includes(address.protocol) &&
    Number(address.port || 80) === port;
}

function applyDesktopSession(requestHeaders, sessionHeaders = {}) {
  const headers = { ...requestHeaders };
  // Chromium can carry custom headers over to a redirect destination.
  for (const name of Object.keys(headers)) {
    if (name.toLowerCase() === 'x-sakhi-session') delete headers[name];
  }
  return { ...headers, ...sessionHeaders };
}

function createRendererTrust({ entryFiles, getDevPort }) {
  const normalizePath = process.platform === 'win32'
    ? pathname => pathname.toLowerCase()
    : pathname => pathname;
  const entryPaths = new Set(entryFiles.map(file => normalizePath(pathToFileURL(file).pathname)));

  function isAppPage(url) {
    const address = parseUrl(url);
    if (!address) return false;
    if (address.protocol === 'file:') {
      return !address.host && entryPaths.has(normalizePath(address.pathname));
    }
    const port = getDevPort();
    return port != null && address.protocol === 'http:' &&
      LOOPBACK_HOSTS.has(address.hostname) && Number(address.port || 80) === port &&
      DEV_PAGES.has(address.pathname);
  }

  function isAppFrame(frame) {
    return Boolean(frame && frame.parent === null && isAppPage(frame.url));
  }

  return { isAppPage, isAppFrame };
}

function createTrustedIpc(ipc, isAppFrame) {
  function isTrusted(event) {
    const frame = event.senderFrame;
    return Boolean(frame && frame === event.sender.mainFrame && isAppFrame(frame));
  }

  return {
    handle(channel, handler) {
      ipc.handle(channel, (event, ...args) => {
        if (!isTrusted(event)) throw new Error('Untrusted Sakhi IPC sender');
        return handler(event, ...args);
      });
    },
    on(channel, listener) {
      const guardedListener = (event, ...args) => {
        if (isTrusted(event)) listener(event, ...args);
      };
      ipc.on(channel, guardedListener);
      return () => ipc.removeListener(channel, guardedListener);
    },
    onSync(channel, respond) {
      ipc.on(channel, (event, ...args) => {
        event.returnValue = isTrusted(event) ? respond(event, ...args) : null;
      });
    },
  };
}

module.exports = { applyDesktopSession, createRendererTrust, createTrustedIpc, isBackendUrl };
