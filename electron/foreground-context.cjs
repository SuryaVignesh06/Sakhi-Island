const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const run = promisify(execFile);

const apps = {
  chatgpt: 'ChatGPT', chrome: 'Google Chrome', msedge: 'Microsoft Edge', firefox: 'Firefox',
  brave: 'Brave', opera: 'Opera', vivaldi: 'Vivaldi', explorer: 'File Explorer', notepad: 'Notepad',
  code: 'Visual Studio Code', windowsterminal: 'Windows Terminal', 'ms-teams': 'Microsoft Teams',
};
const browsers = new Set(['chrome', 'msedge', 'firefox', 'brave', 'opera', 'vivaldi']);

function foregroundReply(current) {
  if (!current || !current.pid) return 'I couldn’t identify an active desktop app.';
  const first = current.own ? 'Before you opened Sakhi, ' : '';
  if (current.desktop) {
    const desktop = process.platform === 'win32' ? 'Windows desktop' : 'desktop';
    return first ? `${first}the ${desktop} was in front.` : `The ${desktop} is in front.`;
  }
  const processName = String(current.app || '').trim().replace(/\.exe$/i, '');
  const key = processName.toLowerCase();
  const title = String(current.title || '').replace(/\s+/g, ' ').trim();
  const tab = title.replace(/\s+[-–—]\s+(?:Google Chrome|Microsoft Edge|Mozilla Firefox|Brave|Opera|Vivaldi)$/i, '');
  const chatGptTab = /^ChatGPT(?:\s*[-–—]\s*(?!.*\bGoogle Search\b).+)?$/i.test(tab) || /\s+[-–—]\s+ChatGPT$/i.test(tab);
  const genericLabel = processName && (processName[0].toUpperCase() + processName.slice(1));
  const knownName = Object.hasOwn(apps, key) ? apps[key] : genericLabel;
  const app = browsers.has(key) && chatGptTab ? `ChatGPT in ${knownName}` : knownName;
  if (!app) return title ? `The ${current.own ? 'previous' : 'active'} window is titled “${title}”.` : 'I couldn’t identify an active desktop app.';
  const detail = title && tab.toLowerCase() !== app.toLowerCase() && tab.toLowerCase() !== key && tab.toLowerCase() !== 'chatgpt';
  return `${first}${current.own ? 'you were' : 'You’re'} using ${app}.${detail ? `\n\nWindow: ${title}` : ''}`;
}

async function portableForeground() {
  try {
    if (process.platform === 'darwin') {
      const { stdout } = await run('/usr/bin/osascript', ['-l', 'JavaScript', '-e', `
        ObjC.import('AppKit');
        const front = $.NSWorkspace.sharedWorkspace.frontmostApplication;
        JSON.stringify({ pid: front.processIdentifier, app: ObjC.unwrap(front.localizedName) });
      `], { timeout: 1500 });
      return JSON.parse(stdout);
    }
    if (process.platform === 'linux' && process.env.DISPLAY) {
      const { stdout: win } = await run('xdotool', ['getactivewindow'], { timeout: 1000 });
      const id = win.trim();
      if (!/^\d+$/.test(id)) return null;
      const [{ stdout: rawPid }, { stdout: title }] = await Promise.all([
        run('xdotool', ['getwindowpid', id], { timeout: 1000 }),
        run('xdotool', ['getwindowname', id], { timeout: 1000 }),
      ]);
      const pid = Number(rawPid.trim());
      if (!Number.isSafeInteger(pid) || pid <= 0) return null;
      const { basename } = require('node:path');
      const executable = await require('node:fs/promises').readlink(`/proc/${pid}/exe`).catch(() => '');
      return { pid, app: basename(executable), title: title.trim() };
    }
  } catch { /* The desktop may restrict foreground metadata. */ }
  return null;
}

module.exports = { foregroundReply, portableForeground };
