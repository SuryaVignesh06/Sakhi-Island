import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Electron handles repeat launches through its single-instance lock.

const args = process.argv.slice(2);
if (!args.length) {
  args.push('.', '--dev');
}

const electron = createRequire(import.meta.url)('electron');
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;

const child = spawn(electron, args, {
  cwd: root,
  stdio: 'inherit',
  env,
});

let stopping = false;
child.on('error', (error) => {
  console.error(`[Sakhi] Could not launch Electron: ${error.message}`);
  process.exitCode = 1;
});
child.on('exit', (code, signal) => {
  if (!stopping && code !== 0) {
    const reason = signal || (typeof code === 'number' ? `0x${(code >>> 0).toString(16)}` : 'unknown');
    console.error(`[Sakhi] Electron exited before normal shutdown (${reason}).`);
  }
  process.exitCode = stopping || code === 0 ? 0 : 1;
});
for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    stopping = true;
    try { child.kill(sig); } catch {}
  });
}

