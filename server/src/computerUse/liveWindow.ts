import { setTimeout as delay } from 'node:timers/promises';
import type { FormSnapshot } from '../tools/screenTask.js';

export function sameWindowFrame(a: FormSnapshot, b: FormSnapshot) {
  return a.window === b.window && a.documentId === b.documentId && a.url === b.url &&
    a.title === b.title && a.image?.data === b.image?.data &&
    JSON.stringify(a.image?.bounds) === JSON.stringify(b.image?.bounds);
}

/** Sample one window while the model is deciding. Keep only the newest changed
 * frame and never leave a capture running when an action is sent. */
export function watchWindowFrames(initial: FormSnapshot, read: (signal: AbortSignal) => Promise<FormSnapshot>,
  taskSignal: AbortSignal, interval = 500) {
  const controller = new AbortController();
  const signal = AbortSignal.any([taskSignal, controller.signal]);
  let latest = initial;
  let capturedAt = 0;
  let invalidated = false;
  const worker = (async () => {
    while (!signal.aborted) {
      try {
        await delay(interval, undefined, { signal });
        const next = await read(signal);
        if (signal.aborted) return;
        if (!next.image || next.controls.some(control => control.password || control.type === 'password')) {
          invalidated = true;
          return;
        }
        if (!sameWindowFrame(latest, next)) {
          latest = next;
          capturedAt = performance.now();
        }
        if (next.window !== initial.window || next.documentId !== initial.documentId || next.url !== initial.url) {
          invalidated = true;
          return;
        }
      } catch {
        if (!signal.aborted) invalidated = true;
        return;
      }
    }
  })();
  return {
    async stop() {
      controller.abort();
      await worker;
      const changed = !sameWindowFrame(initial, latest);
      const fresh = changed && !invalidated && performance.now() - capturedAt <= 650
        ? { snapshot: latest, at: capturedAt } : undefined;
      return { changed: invalidated || changed, fresh };
    },
  };
}
