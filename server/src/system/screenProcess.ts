import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { randomUUID } from 'node:crypto';

let worker: ChildProcessWithoutNullStreams | undefined;
let queue: Promise<unknown> = Promise.resolve();
let idle: NodeJS.Timeout | undefined;

function screenWorker() {
  if (worker) return worker;
  const child = spawn('powershell.exe',
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', '-'], { windowsHide: true, stdio: 'pipe' });
  child.stdout.setEncoding('utf8');
  child.stderr.resume();
  child.stdin.on('error', () => child.kill());
  child.once('error', () => { if (worker === child) worker = undefined; });
  child.once('close', () => { if (worker === child) worker = undefined; });
  return worker = child;
}

/** Reuse the process that loaded Windows UI Automation. Each request runs in
 * its own script scope. Failed or interrupted input is never replayed here. */
export function runScreenOperation(script: string, payload: string, signal: AbortSignal, timeout: number): Promise<string> {
  const turn = queue.then(async () => {
    signal.throwIfAborted();
    clearTimeout(idle);
    const child = screenWorker();
    const marker = `SAKHI_SCREEN_DONE_${randomUUID()}`;
    try {
      return await new Promise<string>((resolve, reject) => {
        let output = '';
        let stopped: Error | undefined;
        function terminate(error: Error) {
          if (stopped) return;
          stopped = error;
          child.kill();
        }
        const abort = () => terminate(new Error('The operation was aborted.', { cause: signal.reason }));
        const deadline = setTimeout(() => terminate(new Error('Windows accessibility timed out.')), timeout);
        function cleanup() {
          clearTimeout(deadline);
          signal.removeEventListener('abort', abort);
          child.stdout.off('data', read);
          child.off('close', closed);
          child.off('error', failed);
        }
        function closed() {
          cleanup();
          reject(stopped || new Error('Windows accessibility stopped responding.'));
        }
        function failed(error: Error) {
          cleanup();
          reject(stopped || error);
        }
        function read(chunk: string) {
          if (stopped) return;
          output += chunk;
          if (output.length > 16 * 1024 * 1024) {
            terminate(new Error('The Windows accessibility response was too large.'));
            return;
          }
          const end = output.indexOf(marker);
          if (end < 0) return;
          cleanup();
          resolve(output.slice(0, end));
        }
        child.stdout.on('data', read);
        child.once('close', closed);
        child.once('error', failed);
        signal.addEventListener('abort', abort, { once: true });
        if (signal.aborted) { abort(); return; }
        child.stdin.write(`try { & '${script.replaceAll("'", "''")}' '${payload}' } finally { [Console]::WriteLine('${marker}') }\n`);
      });
    } finally {
      idle = setTimeout(() => {
        if (worker === child) {
          worker = undefined;
          child.kill();
        }
      }, 30_000);
      idle.unref();
    }
  });
  queue = turn.catch(() => undefined);
  return turn;
}
