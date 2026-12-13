import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { KokoroTTS as KokoroTTSInstance } from 'kokoro-js';
import wakeReplies from './wakeReplies.json' with { type: 'json' };
import { parseExpressiveSpeech, pronunciation, sentenceDelivery, shapeSpeechAudio } from './expressiveSpeech.js';

const requireCjs = createRequire(import.meta.url);
// Load transformers and kokoro-js through one CJS graph so Tensor instances and __dirname voice paths align.
const { AutoTokenizer, StyleTextToSpeech2Model, RawAudio, env: hfEnv } = requireCjs('@huggingface/transformers') as typeof import('@huggingface/transformers');
const { KokoroTTS, TextSplitterStream } = requireCjs('kokoro-js') as typeof import('kokoro-js');

/**
 * Kokoro-82M speech synthesis, in-process.
 *
 * Runs the ONNX weights through onnxruntime-node rather than shelling out to
 * Python, so there is no sidecar to supervise and no second runtime to
 * install. The same engine serves online and offline mode — TTS never needed
 * the network, so there was never a reason to have two of them.
 *
 * Load from the installed model or the existing local Transformers cache.
 */

export type KokoroDtype = 'fp32' | 'fp16' | 'q8' | 'q4';

export interface KokoroModelVariant {
  id: KokoroDtype;
  label: string;
  description: string;
}

export const KOKORO_MODEL_VARIANTS: readonly KokoroModelVariant[] = [
  { id: 'fp32', label: 'Kokoro 82M · fp32 (Balanced Fast)', description: 'Full precision, fast on CPU (~1.3s/sentence)' },
  { id: 'fp16', label: 'Kokoro 82M · fp16 (Light & Fast)', description: 'Half-size weights, fast CPU inference (~1.4s/sentence)' },
  { id: 'q4',   label: 'Kokoro 82M · q4 (Compact 4-bit)', description: '4-bit quantised weights' },
  { id: 'q8',   label: 'Kokoro 82M · q8 (8-bit CPU)', description: 'Small download, slower CPU dequantisation' },
];

const MODEL = process.env.KOKORO_MODEL ?? 'onnx-community/Kokoro-82M-v1.0-ONNX';
const INITIAL_HF_CACHE = hfEnv.cacheDir;
const bundledModel = fileURLToPath(new URL('../../models/kokoro/', import.meta.url));
const nodeModulesCache = fileURLToPath(new URL('../../node_modules/@huggingface/transformers/.cache/', import.meta.url));
const cwdModulesCache = path.resolve(process.cwd(), 'node_modules/@huggingface/transformers/.cache');
const serverModulesCache = path.resolve(process.cwd(), 'server', 'node_modules/@huggingface/transformers/.cache');
const modelFiles: Record<KokoroDtype, string> = {
  fp32: 'model.onnx',
  fp16: 'model_fp16.onnx',
  q8: 'model_quantized.onnx',
  q4: 'model_q4.onnx',
};

const KNOWN_KOKORO_VOICES = [
  'af_heart', 'af_alloy', 'af_aoede', 'af_bella', 'af_jessica', 'af_kore', 'af_nicole',
  'af_nova', 'af_river', 'af_sarah', 'af_sky',
  'am_adam', 'am_echo', 'am_eric', 'am_fenrir', 'am_liam', 'am_michael', 'am_onyx', 'am_puck', 'am_santa',
  'bf_emma', 'bf_isabella', 'bf_alice', 'bf_lily',
  'bm_george', 'bm_lewis', 'bm_daniel', 'bm_fable',
] as const;

function localModelDirs(): string[] {
  if (path.isAbsolute(MODEL)) return [MODEL];
  const dirs: string[] = process.env.KOKORO_MODEL_DIR ? [process.env.KOKORO_MODEL_DIR] : [];
  for (const root of [hfEnv.cacheDir, INITIAL_HF_CACHE, nodeModulesCache, cwdModulesCache, serverModulesCache]) {
    if (root) dirs.push(path.join(root, MODEL));
  }
  if (!process.env.KOKORO_MODEL) dirs.push(bundledModel);
  return Array.from(new Set(dirs.map(d => path.resolve(d))));
}

function findLocalModel(requested: KokoroDtype) {
  const cachedInHf = path.resolve(path.join(hfEnv.cacheDir, MODEL));
  const locations = localModelDirs();
  const variants = new Set<KokoroDtype>([requested, 'fp32', 'fp16', 'q8', 'q4']);
  for (const dtype of variants) {
    const location = locations.find(dir => ['config.json', 'tokenizer.json', 'tokenizer_config.json', path.join('onnx', modelFiles[dtype])]
      .every(file => fs.existsSync(path.join(dir, file))));
    if (location) return { dtype, modelPath: location === cachedInHf ? MODEL : location };
  }
  return { dtype: requested, modelPath: MODEL };
}

function ensureWritableHfCache(): void {
  const explicit = process.env.SAKHI_HF_CACHE || process.env.HF_HOME || process.env.TRANSFORMERS_CACHE;
  if (explicit) {
    try {
      fs.mkdirSync(explicit, { recursive: true });
      hfEnv.cacheDir = explicit;
      return;
    } catch { /* fallback below */ }
  }
  const current = hfEnv.cacheDir;
  let currentWritable = false;
  if (current && !current.includes('.asar')) {
    try {
      fs.mkdirSync(current, { recursive: true });
      fs.accessSync(current, fs.constants.W_OK);
      currentWritable = true;
    } catch {
      currentWritable = false;
    }
  }
  if (!currentWritable) {
    const base = process.env.SAKHI_DATA_DIR
      ? path.join(process.env.SAKHI_DATA_DIR, 'hf-cache')
      : path.join(process.env.LOCALAPPDATA ?? path.join(os.homedir(), 'AppData', 'Local'), 'Sakhi', 'hf-cache');
    try {
      fs.mkdirSync(base, { recursive: true });
      hfEnv.cacheDir = base;
    } catch { /* ignore */ }
  }
}
ensureWritableHfCache();

const VALID_DTYPES = new Set<KokoroDtype>(['fp32', 'fp16', 'q8', 'q4']);
function normalizeDtype(raw?: string): KokoroDtype {
  const clean = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  return VALID_DTYPES.has(clean as KokoroDtype) ? (clean as KokoroDtype) : 'fp32';
}

let activeDtype: KokoroDtype = normalizeDtype(process.env.KOKORO_DTYPE ?? 'q8');
let activeDefaultVoice: string = process.env.KOKORO_VOICE ?? 'af_heart';
export const DEFAULT_VOICE = activeDefaultVoice;
export const DEFAULT_SPEED = Number(process.env.KOKORO_SPEED ?? 1.15);
let activeSpeed: number = Number.isFinite(DEFAULT_SPEED) ? DEFAULT_SPEED : 1.15;

/**
 * Long replies are the slow case: synthesis time scales with text, so a
 * paragraph takes several seconds before ANY audio plays. Speaking only the
 * opening sentences keeps the response immediate — the full text is on screen
 * regardless, and a voice assistant reading four paragraphs aloud is not what
 * anyone wants anyway.
 */
const SPEAK_LIMIT = Number(process.env.KOKORO_SPEAK_LIMIT ?? 1200);

function trimForSpeech(text: string): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= SPEAK_LIMIT) return clean;
  // Cut at the last sentence end inside the budget, so it never stops mid-word.
  const head = clean.slice(0, SPEAK_LIMIT);
  const cut = Math.max(head.lastIndexOf('. '), head.lastIndexOf('! '), head.lastIndexOf('? '));
  return cut > 80 ? head.slice(0, cut + 1) : head + '…';
}

let loading: Promise<KokoroTTSInstance> | null = null;
let loaded = false;
let loadedDtype: KokoroDtype = activeDtype;
let loadedModelPath: string;
const wakeAudio = new Map<string, Promise<SpeechChunk>>();
const phraseAudioCache = new Map<string, SpeechChunk[]>();
const PHRASE_CACHE_MAX = 64;
const PHRASE_CACHE_MAX_LEN = 220;
let warmingReplies: Promise<void> | undefined;
let warmupGeneration = 0;
let foreground = 0;
let resumeWarmup: (() => void) | undefined;
let inferTail: Promise<void> = Promise.resolve();

/** Serialize ONNX session execution so concurrent generate calls never thrash the CPU threadpool. */
function runSerial<T>(fn: () => Promise<T>): Promise<T> {
  const prev = inferTail.catch(() => {});
  const next = prev.then(fn);
  inferTail = next.then(() => undefined, () => undefined);
  return next;
}

function getCachedPhrase(key: string): SpeechChunk[] | undefined {
  const hit = phraseAudioCache.get(key);
  if (!hit) return undefined;
  phraseAudioCache.delete(key);
  phraseAudioCache.set(key, hit);
  return hit;
}

function setCachedPhrase(key: string, chunks: SpeechChunk[]): void {
  if (!chunks.length) return;
  if (phraseAudioCache.has(key)) phraseAudioCache.delete(key);
  phraseAudioCache.set(key, chunks);
  if (phraseAudioCache.size > PHRASE_CACHE_MAX) {
    const oldest = phraseAudioCache.keys().next().value;
    if (oldest !== undefined) phraseAudioCache.delete(oldest);
  }
}

function endForeground(): void {
  if (--foreground === 0) {
    resumeWarmup?.();
    resumeWarmup = undefined;
  }
}

function warmWakeReplies(tts: KokoroTTSInstance): Promise<void> {
  const generation = warmupGeneration;
  const voice = resolveVoice(tts);
  const speed = activeSpeed;
  return warmingReplies ??= (async () => {
    // Warm up ONNX execution plan + phonemizer with the immediate wake acks only so boot never starves live TTS.
    await new Promise(resolve => setTimeout(resolve, 450));
    for (const text of wakeReplies.slice(0, 2)) {
      // After an in-flight warmup chunk finishes, give live requests the CPU.
      while (foreground && generation === warmupGeneration) {
        await new Promise<void>(resolve => { resumeWarmup = resolve; });
      }
      if (generation !== warmupGeneration) return;
      if (wakeAudio.has(text)) continue;
      const pending = runSerial(() =>
        tts.generate(text, { voice: voice as any, speed })
      ).then(audio => ({ index: 0, text, pcm: audio.audio, sampleRate: audio.sampling_rate }));
      wakeAudio.set(text, pending);
      try {
        await pending;
      } catch (error) {
        if (wakeAudio.get(text) === pending) wakeAudio.delete(text);
        throw error;
      }
      await new Promise(resolve => setTimeout(resolve, 40));
    }
  })().catch(() => { if (generation === warmupGeneration) warmingReplies = undefined; });
}

function clearWakeAudio(): void {
  warmupGeneration++;
  wakeAudio.clear();
  warmingReplies = undefined;
  resumeWarmup?.();
  resumeWarmup = undefined;
}

/**
 * One shared instance, loaded at most once.
 *
 * The promise itself is cached, not just the result — two requests arriving
 * during the first load must await the same download rather than starting a
 * second one.
 */
function engine(requestedDtype?: KokoroDtype): Promise<KokoroTTSInstance> {
  const { dtype: targetDtype, modelPath } = findLocalModel(requestedDtype ?? activeDtype);
  if (!loading || targetDtype !== loadedDtype || modelPath !== loadedModelPath) {
    if (loading) {
      loaded = false;
      clearWakeAudio();
      phraseAudioCache.clear();
    }
    loadedDtype = targetDtype;
    loadedModelPath = modelPath;
    const configuredThreads = Number(process.env.ORT_INTRA_OP_NUM_THREADS);
    // 2 intra-op threads avoids cross-core cache/OpenMP thrashing on hybrid desktop CPUs (1.3s vs 4.2s on 4t).
    const threads = Number.isInteger(configuredThreads) && configuredThreads > 0
      ? configuredThreads
      : Math.max(1, Math.min(2, os.availableParallelism()));
    const loadOfflineFromDir = () => Promise.all([
      StyleTextToSpeech2Model.from_pretrained(modelPath, {
        dtype: targetDtype,
        device: 'cpu',
        local_files_only: true,
        session_options: { intraOpNumThreads: threads, interOpNumThreads: 1 },
      }),
      AutoTokenizer.from_pretrained(modelPath, { local_files_only: true }),
    ]).then(([model, tokenizer]) => new KokoroTTS(model, tokenizer));

    const pending = loadOfflineFromDir()
      .catch(() => KokoroTTS.from_pretrained(MODEL, { dtype: targetDtype, device: 'cpu' }))
      .then((tts) => {
        if (loading === pending) loaded = true;
        return tts;
      })
      .catch((e) => {
        if (loading === pending) {
          loading = null;
          loaded = false;
        }
        throw e;
      });
    loading = pending;
  }
  return loading;
}

export const ttsReady = () => loaded;

/**
 * Which precision is actually loaded.
 *
 * Reported because the difference between fp32 and q8 here is a factor of
 * three in synthesis speed, and there is otherwise no way to tell from
 * outside the process which one a running server picked up.
 */
export const ttsDtype = () => loadedDtype;

export function getTtsConfig() {
  return {
    engine: 'kokoro-82m' as const,
    model: MODEL,
    dtype: activeDtype,
    loadedDtype,
    dtypes: KOKORO_MODEL_VARIANTS,
    defaultVoice: activeDefaultVoice,
    speed: activeSpeed,
    loaded,
  };
}

export async function setTtsConfig(patch: { dtype?: string; voice?: string; speed?: number } = {}) {
  if (typeof patch.dtype === 'string' && VALID_DTYPES.has(patch.dtype.trim().toLowerCase() as KokoroDtype)) {
    const nextDtype = normalizeDtype(patch.dtype);
    if (nextDtype !== activeDtype) {
      activeDtype = nextDtype;
      loading = null;
      loaded = false;
      clearWakeAudio();
      phraseAudioCache.clear();
    }
  }
  if (typeof patch.voice === 'string' && patch.voice.trim()) {
    const nextVoice = patch.voice.trim();
    if (nextVoice !== activeDefaultVoice) {
      activeDefaultVoice = nextVoice;
      clearWakeAudio();
    }
  }
  if (typeof patch.speed === 'number' && Number.isFinite(patch.speed)) {
    const speed = Math.max(0.7, Math.min(1.6, patch.speed));
    if (speed !== activeSpeed) {
      activeSpeed = speed;
      clearWakeAudio();
    }
  }
  return getTtsConfig();
}

/** Load the weights ahead of first use; warm wake phrases asynchronously without stalling boot or live requests. */
export async function warmTts(): Promise<boolean> {
  try {
    const pending = engine();
    const tts = await pending;
    if (loading !== pending) return false;
    void warmWakeReplies(tts);
    return true;
  } catch (err) {
    console.error('[tts] Kokoro warmup failed:', (err as Error)?.message || err);
    return false;
  }
}

export interface SpeakOptions {
  voice?: string;
  /** 1 is natural pace; the model accepts a multiplier either side of it. */
  speed?: number;
  dtype?: string;
}

export function resolveVoice(tts: KokoroTTSInstance, requested?: string): string {
  const voiceMap = (tts as any).voices as Record<string, unknown> | undefined;
  const candidate = typeof requested === 'string' ? requested.trim() : '';
  if (candidate && (!voiceMap || Object.prototype.hasOwnProperty.call(voiceMap, candidate))) {
    return candidate;
  }
  if (!voiceMap || Object.prototype.hasOwnProperty.call(voiceMap, activeDefaultVoice)) {
    return activeDefaultVoice;
  }
  return 'af_heart';
}

/** Synthesises `text` and returns a WAV buffer. */
export async function speak(text: string, opts: SpeakOptions = {}, signal?: AbortSignal): Promise<Buffer> {
  signal?.throwIfAborted();
  const chunks: SpeechChunk[] = [];
  for await (const chunk of speakStream(trimForSpeech(text), opts, signal)) chunks.push(chunk);
  signal?.throwIfAborted();
  if (!chunks.length) throw new Error('No speakable text.');
  const pcm = new Float32Array(chunks.reduce((length, chunk) => length + chunk.pcm.length, 0));
  let offset = 0;
  for (const { pcm: part } of chunks) { pcm.set(part, offset); offset += part.length; }
  return Buffer.from(new RawAudio(pcm, chunks[0].sampleRate).toWav());
}

/* ─── STREAMING SYNTHESIS ─────────────────────────────────────────────
   The whole-buffer `speak` above has to finish the LAST sentence before the
   FIRST one can be heard: synthesis time scales with text, so a four-sentence
   answer is several seconds of silence and then a wall of speech. That is the
   single largest source of perceived latency in a voice turn.

   Kokoro can emit sentence by sentence. Streaming those out as they are
   produced means audio starts after the first sentence — roughly a fixed
   ~200-400ms regardless of how long the answer turns out to be — and the rest
   arrives while the earlier part is still playing.

   `trimForSpeech`'s 320-character cap does not apply here. It existed to stop
   a long answer costing a long silence; streaming removes that cost, and the
   caller can now cut playback off mid-sentence, so truncating the text before
   it is ever spoken would be discarding an answer for no gain. */

/** The generous ceiling that stops a runaway generation reading for minutes. */
const STREAM_LIMIT = Number(process.env.KOKORO_STREAM_LIMIT ?? 4000);
const speechIntensity = Number(process.env.KOKORO_EXPRESSION_INTENSITY ?? 0.65);
const speechLocale = process.env.KOKORO_SPEECH_LOCALE || 'en-IN';
const pronunciationDictionary: Record<string, string> = (() => {
  try {
    return Object.fromEntries(Object.entries(JSON.parse(process.env.KOKORO_PRONUNCIATIONS ?? '{}'))
      .filter((entry): entry is [string, string] => typeof entry[1] === 'string'));
  } catch { return {}; }
})();

export interface SpeechChunk {
  index: number;
  /** The sentence this audio says, for captions. */
  text: string;
  /** Mono float samples at `sampleRate`. */
  pcm: Float32Array;
  sampleRate: number;
}

/**
 * Synthesise `text` one sentence at a time.
 *
 * Yields as soon as each sentence is ready rather than accumulating. Aborting
 * the signal stops the generator at the next sentence boundary — in-flight
 * ONNX work cannot be cancelled mid-inference, but a sentence is short enough
 * that the difference is not audible.
 */
export async function* speakStream(
  text: string,
  opts: SpeakOptions = {},
  signal?: AbortSignal
): AsyncGenerator<SpeechChunk> {
  const clean = text.replace(/\s+/g, ' ').trim().slice(0, STREAM_LIMIT);
  if (!clean || !/[\p{L}\p{N}]/u.test(clean) || signal?.aborted) return;

  foreground++;
  try {
    const reqDtype = opts.dtype ? normalizeDtype(opts.dtype) : undefined;
    const tts = await engine(reqDtype);
    if (signal?.aborted) return;

    const voice = resolveVoice(tts, opts.voice);
    const speed = typeof opts.speed === 'number' && Number.isFinite(opts.speed) ? Math.max(0.7, Math.min(1.6, opts.speed)) : activeSpeed;
    if (voice === activeDefaultVoice && Math.abs(speed - activeSpeed) <= 0.08) {
      const cached = await wakeAudio.get(clean)?.catch(() => undefined);
      if (signal?.aborted) return;
      if (cached) { yield cached; return; }
    }

    const cacheable = clean.length <= PHRASE_CACHE_MAX_LEN;
    const cacheKey = `${loadedDtype}|${voice}|${speed.toFixed(2)}|${clean}`;
    if (cacheable) {
      const hit = getCachedPhrase(cacheKey);
      if (hit) {
        for (const chunk of hit) {
          if (signal?.aborted) return;
          yield chunk;
        }
        return;
      }
    }

    let index = 0;
    const collected: SpeechChunk[] = [];
    for (const phrase of parseExpressiveSpeech(clean, speechIntensity)) {
      const splitter = new TextSplitterStream();
      splitter.push(phrase.text);
      splitter.close();
      let pauseMs = phrase.pauseMs;
      for (const sentence of splitter) {
        if (signal?.aborted) return;
        if (!sentence || !/[\p{L}\p{N}]/u.test(sentence)) continue;
        const style = sentenceDelivery(phrase, sentence, speechIntensity);
        const spoken = pronunciation(sentence, pronunciationDictionary, speechLocale);
        const pieceAudio = await runSerial(() =>
          signal?.aborted ? Promise.resolve(null) : tts.generate(spoken, {
            voice: voice as any, speed: Math.max(0.7, Math.min(1.6, speed * style.rate)),
          })
        );
        if (!pieceAudio || signal?.aborted) return;
        if (!pieceAudio.audio?.length) throw new Error('Kokoro returned no audio for a phrase.');
        const chunk: SpeechChunk = {
          index: index++,
          text: sentence,
          pcm: shapeSpeechAudio(pieceAudio.audio, pieceAudio.sampling_rate, { ...style, pauseMs }, speechIntensity),
          sampleRate: pieceAudio.sampling_rate,
        };
        if (cacheable) collected.push(chunk);
        pauseMs = 0;
        yield chunk;
      }
    }
    if (cacheable && collected.length && !signal?.aborted) {
      setCachedPhrase(cacheKey, collected);
    }
  } finally {
    endForeground();
  }
}

/**
 * Float samples to little-endian 16-bit PCM.
 *
 * Halves the bytes on the wire against float32 and costs nothing audible —
 * speech has nowhere near 96dB of dynamic range. Clamping before scaling
 * matters: values outside [-1, 1] wrap to the opposite sign and click.
 */
export function toInt16(pcm: Float32Array): Buffer {
  const out = Buffer.alloc(pcm.length * 2);
  for (let i = 0; i < pcm.length; i++) {
    const s = Math.max(-1, Math.min(1, pcm[i]));
    out.writeInt16LE(Math.round(s * 32767), i * 2);
  }
  return out;
}

/** Voice ids this build can speak with, for the settings UI. */
export async function voices(): Promise<string[]> {
  if (loaded && loading) {
    try {
      const tts = await loading;
      const list = Object.keys((tts as any).voices ?? {});
      if (list.length) return list;
    } catch { /* fall through to disk scan */ }
  }
  for (const dir of localModelDirs()) {
    try {
      const voicesDir = path.join(dir, 'voices');
      if (fs.existsSync(voicesDir)) {
        const files = fs.readdirSync(voicesDir)
          .filter(f => f.endsWith('.bin'))
          .map(f => f.replace(/\.bin$/i, ''));
        if (files.length) return files;
      }
    } catch { /* ignore */ }
  }
  return [...KNOWN_KOKORO_VOICES];
}
