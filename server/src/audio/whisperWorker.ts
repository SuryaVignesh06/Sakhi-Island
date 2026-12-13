import { spawn, type ChildProcess } from 'node:child_process';
import { createRequire } from 'node:module';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';

type Request =
  | { type: 'init'; model: string; vadModel?: string }
  | { type: 'decode'; id: number; samples: Float32Array }
  | { type: 'cancel'; id: number };
type Reply =
  | { type: 'ready' }
  | { type: 'result'; id: number; text?: string; error?: string };
type Job = {
  id: number;
  samples: Float32Array;
  signal?: AbortSignal;
  abort: () => void;
  resolve: (text: string) => void;
  reject: (error: unknown) => void;
};

const source = fileURLToPath(import.meta.url);
const marker = '--sakhi-whisper-worker';
const configuredThreads = Number(process.env.WHISPER_THREADS);
const threads = Number.isInteger(configuredThreads) && configuredThreads > 0
  ? Math.min(configuredThreads, availableParallelism())
  : Math.min(8, Math.max(1, availableParallelism() - 2));

export class WhisperWorker {
  private child: ChildProcess | null = null;
  private ready: Promise<void> | null = null;
  private waiting: Job[] = [];
  private active: Job | undefined;
  private deadline: ReturnType<typeof setTimeout> | undefined;
  private nextId = 0;
  loaded = false;

  constructor(private readonly model: string, private readonly vadModel?: string) {}

  warm(): Promise<void> {
    if (this.ready) return this.ready;
    const loader = source.endsWith('.ts') ? ['--import', 'tsx'] : [];
    const child = this.child = spawn(process.execPath, [...loader, source, marker], {
      serialization: 'advanced',
      stdio: ['ignore', 'ignore', 'inherit', 'ipc'],
      windowsHide: true,
    });
    this.ready = new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => child.kill(), 30_000);
      timer.unref();
      const fail = (error: Error) => {
        clearTimeout(timer);
        reject(error);
        if (this.child !== child) return;
        this.child = null;
        this.ready = null;
        this.loaded = false;
        clearTimeout(this.deadline);
        const jobs = this.active ? [this.active, ...this.waiting] : this.waiting;
        this.active = undefined;
        this.waiting = [];
        for (const job of jobs) {
          job.signal?.removeEventListener('abort', job.abort);
          job.reject(error);
        }
      };
      child.once('error', fail);
      child.once('exit', (code, signal) => fail(new Error(`Whisper worker exited (${signal ?? code}).`)));
      child.on('message', (reply: Reply) => {
        if (this.child !== child) return;
        if (reply.type === 'ready') {
          clearTimeout(timer);
          this.loaded = true;
          resolve();
          this.pump();
          return;
        }
        const job = this.active;
        if (!job || job.id !== reply.id) return;
        clearTimeout(this.deadline);
        this.active = undefined;
        job.signal?.removeEventListener('abort', job.abort);
        if (reply.error) job.reject(new Error(reply.error));
        else job.resolve(reply.text ?? '');
        this.pump();
      });
      child.send({ type: 'init', model: this.model, vadModel: this.vadModel } satisfies Request, error => {
        if (error) fail(error);
      });
    });
    return this.ready;
  }

  async decode(samples: Float32Array, signal?: AbortSignal): Promise<string> {
    signal?.throwIfAborted();
    if (this.waiting.length >= 8) throw new Error('Whisper worker queue is full.');
    const ready = this.warm();
    return new Promise<string>((resolve, reject) => {
      const job: Job = {
        samples, signal, resolve, reject, id: ++this.nextId,
        abort: () => {
          const index = this.waiting.indexOf(job);
          if (index >= 0) this.waiting.splice(index, 1);
          if (this.active === job && this.child?.connected) {
            this.child.send({ type: 'cancel', id: job.id } satisfies Request, () => {});
          }
          reject(signal?.reason);
        },
      };
      signal?.addEventListener('abort', job.abort, { once: true });
      this.waiting.push(job);
      void ready.catch(reject);
      this.pump();
    });
  }

  private pump() {
    if (this.active || !this.loaded || !this.child?.connected) return;
    const job = this.waiting.shift();
    const child = this.child;
    if (!job) {
      child.unref();
      child.channel?.unref();
      return;
    }
    child.ref();
    child.channel?.ref();
    this.active = job;
    this.deadline = setTimeout(() => child.kill(), 55_000);
    this.deadline.unref();
    child.send({ type: 'decode', id: job.id, samples: job.samples } satisfies Request, error => {
      if (error) child.kill();
    });
  }

  close() {
    this.child?.kill();
  }
}

if (process.argv[2] === marker) {
  const require = createRequire(import.meta.url);
  const { initWhisper, initWhisperVad } = require('@fugood/whisper.node') as typeof import('@fugood/whisper.node');
  let context: Awaited<ReturnType<typeof initWhisper>>;
  let vad: Awaited<ReturnType<typeof initWhisperVad>> | undefined;
  let active: { id: number; stop: () => Promise<unknown> } | undefined;
  let padded = new Float32Array(0);
  const pad = 2400;
  const send = (reply: Reply) => { if (process.connected) process.send?.(reply); };
  process.once('disconnect', () => process.exit(0));

  process.on('message', async (message: Request) => {
    if (message.type === 'cancel') {
      if (active?.id === message.id) await active.stop().catch(() => {});
      return;
    }
    if (message.type === 'init') {
      try {
        context = await initWhisper({ filePath: message.model, useGpu: false });
        if (message.vadModel) {
          try {
            vad = await initWhisperVad({ filePath: message.vadModel, nThreads: 1 });
          } catch (error) {
            console.error('[voice] Silero initialization failed:', (error as Error).message);
          }
        }
        send({ type: 'ready' });
      } catch (error) {
        console.error('[voice] Whisper initialization failed:', (error as Error).message);
        process.exit(1);
      }
      return;
    }
    const { id, samples } = message;
    const started = performance.now();
    const cpu = process.cpuUsage();
    try {
      const size = samples.length + pad * 2;
      if (padded.length < size) padded = new Float32Array(size);
      padded.set(samples, pad);
      padded.fill(0, pad + samples.length, size);
      const input = padded.subarray(0, size);
      const cancellation = new AbortController();
      active = { id, stop: async () => cancellation.abort() };
      if (vad) {
        const threshold = Number(process.env.SAKHI_SILERO_THRESHOLD ?? 0.5);
        const regions = await vad.detectSpeechData(input, {
          threshold: Number.isFinite(threshold) ? Math.max(0.05, Math.min(0.95, threshold)) : 0.5,
          minSpeechDurationMs: 140,
        });
        if (cancellation.signal.aborted || !regions.length) {
          send({ type: 'result', id, text: '' });
          return;
        }
      }
      const task = context.transcribeData(input, {
        language: 'auto',
        maxThreads: threads,
        audioCtx: 'auto',
        beamSize: 1,
        bestOf: 1,
        suppressBlank: true,
        suppressNst: true,
      });
      active = { id, stop: task.stop };
      const result = await task.promise;
      const text = result.segments?.map(segment => segment.text).join(' ').trim() || result.result?.trim() || '';
      send({ type: 'result', id, text });
    } catch (error) {
      send({ type: 'result', id, error: (error as Error).message });
    } finally {
      active = undefined;
      if (process.env.SAKHI_VOICE_DIAGNOSTICS === '1') {
        const usage = process.cpuUsage(cpu);
        console.error(JSON.stringify({
          event: 'voice.stt.inference', id, ms: Math.round(performance.now() - started),
          audioMs: samples.length / 16, cpuMs: Math.round((usage.user + usage.system) / 1000),
          rssBytes: process.memoryUsage().rss,
        }));
      }
    }
  });
}
