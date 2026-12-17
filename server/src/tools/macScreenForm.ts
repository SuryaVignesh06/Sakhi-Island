import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { FormDriver, FormSnapshot } from './screenTask.js';

export function macScreenForm(capture = false): FormDriver {
  const binary = fileURLToPath(new URL('./sakhi-accessibility', import.meta.url));
  const source = fileURLToPath(new URL('../../src/tools/macAccessibility.swift', import.meta.url));
  const packaged = existsSync(binary);
  async function run<T>(payload: Record<string, unknown>, signal: AbortSignal): Promise<T> {
    signal.throwIfAborted();
    return new Promise((resolve, reject) => {
      const child = execFile(packaged ? binary : '/usr/bin/xcrun', packaged ? [] : ['swift', source],
        { signal, timeout: packaged ? 6000 : 20000, maxBuffer: 2 * 1024 * 1024 }, (error, stdout) => {
          if (signal.aborted) return reject(signal.reason);
          if (error) return reject(new Error('The macOS accessibility helper did not respond.'));
          try { resolve(JSON.parse(stdout)); }
          catch { reject(new Error('The macOS accessibility helper returned an unreadable result.')); }
        });
      child.stdin?.on('error', reject);
      child.stdin?.end(JSON.stringify(payload));
    });
  }
  const snapshot = async (signal: AbortSignal) => {
    const observed = await run<FormSnapshot>({ op: 'snapshot', capture }, signal).catch(error => {
      signal.throwIfAborted();
      if (!capture) throw error;
      return run<FormSnapshot>({ op: 'snapshot', capture: false }, signal);
    });
    if (observed.ok === false) throw new Error(observed.error || 'The active Mac window could not be read.');
    return observed;
  };
  return {
    snapshot, ...(capture ? { liveSnapshot: snapshot } : {}),
    act(action, before, signal) {
      const expected = before.controls.find(control => control.id === action.id);
      if (!expected || !before.window || !before.documentId || !['click', 'fill'].includes(action.action))
        return Promise.resolve({ ok: false, error: 'Use a visible Mac button or editable field.' });
      return run({ op: action.action, window: before.window, documentId: before.documentId, id: action.id,
        label: expected.label, type: expected.type, bounds: expected.bounds, value: action.value,
        previousValue: expected.value }, signal);
    },
  };
}
