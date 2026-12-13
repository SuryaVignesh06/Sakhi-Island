import { pipeline } from '@huggingface/transformers';
import { keepFullSpeed } from '../system/fullSpeed.js';
import { knownSpotifyNames } from '../intents/music.js';
import { existsSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fork, type ChildProcess } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/**
 * Speech recognition.
 *
 *   parakeet-local — NVIDIA Parakeet TDT 0.6B v2, run on this machine through
 *                    sherpa-onnx. The first choice whenever it is installed:
 *                    the most accurate, no key, no network.
 *   moonshine      — small local ONNX model; the fallback when Parakeet is not
 *                    installed.
 *   deepgram / parakeet (hosted) / gemini — remote engines, used only when
 *                    named or as fallbacks.
 *
 * Every engine takes the same input: 16 kHz mono float PCM. The client
 * resamples before sending, so the server needs no audio codec at all.
 */

export const SAMPLE_RATE = 16_000;

export type SttEngine = 'moonshine' | 'whisper-local' | 'parakeet' | 'gemini' | 'deepgram' | 'parakeet-local';

/* ─── OFFLINE: MOONSHINE ──────────────────────────────────────────── */

const MOONSHINE_MODEL = process.env.MOONSHINE_MODEL ?? 'onnx-community/moonshine-base-ONNX';
const installedModel = (name: string, fallback: string) => {
  const candidates = [
    fileURLToPath(new URL(`../../models/${name}/`, import.meta.url)),
    fileURLToPath(new URL(`../../node_modules/@huggingface/transformers/.cache/${fallback}/`, import.meta.url)),
    path.resolve(process.cwd(), 'node_modules', '@huggingface', 'transformers', '.cache', fallback),
  ];
  for (const dir of candidates) {
    if (existsSync(path.join(dir, 'onnx', 'encoder_model_quantized.onnx')) || existsSync(path.join(dir, 'onnx', 'encoder_model.onnx'))) {
      return dir;
    }
  }
  return fallback;
};

let moonshine: Promise<any> | null = null;

function moonshineEngine(): Promise<any> {
  if (!moonshine) {
    const model = process.env.MOONSHINE_MODEL ? MOONSHINE_MODEL : installedModel('moonshine', MOONSHINE_MODEL);
    moonshine = pipeline('automatic-speech-recognition', model, {
      dtype: (process.env.MOONSHINE_DTYPE ?? 'q8') as any,
      device: 'cpu',
      local_files_only: true,
    }).catch((e) => {
      moonshine = null;
      throw e;
    });
  }
  return moonshine;
}

export function localWhisperGgmlPath(): string | null {
  const candidates = [
    process.env.WHISPER_GGML_MODEL,
    path.join(MODELS_DIR, 'ggml-small-q5_1.bin'),
    path.join(os.homedir(), 'Downloads', 'ggml-small-q5_1.bin'),
    fileURLToPath(new URL('../../models/ggml-small-q5_1.bin', import.meta.url)),
  ].filter((p): p is string => Boolean(p && p.trim()));
  for (const p of candidates) {
    try {
      if (existsSync(p)) return p;
    } catch {}
  }
  return null;
}

export const localWhisperGgmlInstalled = (): boolean => localWhisperGgmlPath() !== null;

export async function warmWhisper(): Promise<boolean> {
  return warmParakeet();
}

async function transcribeMoonshine(pcm: Float32Array): Promise<string> {
  const asr = await moonshineEngine();
  const out = await asr(normalise(pcm));
  return String(Array.isArray(out) ? out[0]?.text ?? '' : out?.text ?? '').trim();
}

/* ─── LOCAL: PARAKEET TDT 0.6B (NVIDIA), THROUGH SHERPA-ONNX ─────────
   NVIDIA's Parakeet TDT 0.6B v2, exported to ONNX (int8) by the sherpa-onnx
   project and run in this process. It is the most accurate English model
   this app can reach, and running it locally means no API key, no network,
   and a transcript in a few hundred milliseconds — fast enough to re-run on
   the phrase in progress for a live preview.

   The model lives outside the project (it is ~600 MB and the project folder
   syncs to OneDrive): %LOCALAPPDATA%\Sakhi\models by default, or wherever
   SAKHI_MODELS_DIR points. When it is absent this engine reports itself
   unavailable and the chain below falls through exactly as before. */


const MODELS_DIR =
  process.env.SAKHI_MODELS_DIR ??
  (process.platform === 'win32'
    ? path.join(process.env.LOCALAPPDATA ?? path.join(os.homedir(), 'AppData', 'Local'), 'Sakhi', 'models')
    : path.join(os.homedir(), '.sakhi', 'models'));

const PARAKEET_DIR = path.join(
  MODELS_DIR,
  process.env.PARAKEET_LOCAL_MODEL ?? 'sherpa-onnx-nemo-parakeet-tdt-0.6b-v2-int8'
);

/** The files the recognizer needs. */
function parakeetFiles() {
  const f = (n: string) => path.join(PARAKEET_DIR, n);
  return {
    encoder: f('encoder.int8.onnx'),
    decoder: f('decoder.int8.onnx'),
    joiner: f('joiner.int8.onnx'),
    tokens: f('tokens.txt'),
  };
}

export const localParakeetInstalled = () =>
  Object.values(parakeetFiles()).every((p) => existsSync(p));

/**
 * The words this app most needs to hear right, given to the decoder as
 * hotwords. A general model has never been told "Sakhi" is a word, and
 * without a nudge it writes "Saki", "Sucky" or "Socky". Biasing is applied
 * through modified beam search, which is also slightly more accurate than
 * greedy decoding on its own.
 *
 * Each phrase is spelt in the model's own sub-word pieces (see tokens.txt),
 * found by longest match so it does not depend on a tokenizer being present.
 */
const HOTWORDS = (
  process.env.SAKHI_HOTWORDS ??
  'Sakhi:3.5/Hey Sakhi:3.0/ChatGPT:3.0/Hey ChatGPT:3.5/Vision:3.2/Hey Vision:3.5/Friday:3.0/Hey Friday:3.2/Edith:3.0/Hey Edith:3.2/Ultron:3.2/Hey Ultron:3.5/DUM-E:2.8/YouTube:1.8/Chrome:1.8/Spotify:1.8/WhatsApp:1.8/Notepad:1.8/VS Code:1.6/Settings:1.6/Downloads:1.5/Documents:1.5/Terminal:1.5/Volume:1.5/Brightness:1.5/Screenshot:1.5'
)
  .split('/')
  .map((s) => s.trim())
  .filter(Boolean);

function spellWithPieces(phrase: string, pieces: Set<string>): string | null {
  const out: string[] = [];
  for (const word of phrase.split(/\s+/)) {
    let rest = word;
    let first = true;
    while (rest) {
      let hit = '';
      for (let n = rest.length; n > 0; n--) {
        const cand = (first ? '▁' : '') + rest.slice(0, n);
        if (pieces.has(cand)) { hit = cand; break; }
        if (first && pieces.has(rest.slice(0, n)) && n === rest.length) { hit = rest.slice(0, n); break; }
      }
      if (!hit) return null;
      out.push(hit);
      rest = rest.slice(hit.replace(/^▁/, '').length);
      first = false;
    }
  }
  return out.join(' ');
}

let hotwordSpec: string | undefined;
function hotwordsFor(tokensPath: string): string | undefined {
  if (hotwordSpec !== undefined) return hotwordSpec || undefined;
  try {
    const pieces = new Set(
      readFileSync(tokensPath, 'utf8')
        .split(/\r?\n/)
        .map((l) => l.split(/\s+/)[0])
        .filter(Boolean)
    );
    const spelled: string[] = [];
    for (const entry of HOTWORDS) {
      const [phrase, score] = entry.split(':');
      /* Try the phrase as written, then lowercased — the vocabulary is
         case-sensitive and a capitalised piece may not exist. */
      const s = spellWithPieces(phrase, pieces) ?? spellWithPieces(phrase.toLowerCase(), pieces);
      if (s) spelled.push(score ? `${s} :${score}` : s);
    }
    hotwordSpec = spelled.join('/');
  } catch {
    hotwordSpec = '';
  }
  return hotwordSpec || undefined;
}

/* ─── The worker process ──────────────────────────────────────────────
   Parakeet runs in a child process (parakeet-worker.cjs), not here. The
   server also runs Kokoro and Moonshine on transformers.js, which loads ONNX
   Runtime 1.21; sherpa-onnx needs a newer one, and a Windows process gets a
   single onnxruntime.dll — sharing crashed the server outright. A separate
   process also keeps a half-second decode off the event loop that streams
   every chat reply. */

interface Pending { resolve: (t: string) => void; reject: (e: Error) => void }

let worker: ChildProcess | null = null;
let workerReady: Promise<void> | null = null;
let workerIdleTimer: ReturnType<typeof setTimeout> | null = null;
const WORKER_IDLE_MS = 10 * 60_000;
const inflight = new Map<number, Pending>();
let nextId = 1;

function bumpWorkerIdle(): void {
  if (workerIdleTimer) clearTimeout(workerIdleTimer);
  if (!worker) return;
  workerIdleTimer = setTimeout(() => {
    workerIdleTimer = null;
    if (inflight.size === 0) closeWhisper();
  }, WORKER_IDLE_MS);
  workerIdleTimer.unref?.();
}

function workerScript(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  /* Next to this file when run from source (tsx); from the source tree when
     run from a tsc build, which does not copy .cjs files. */
  for (const c of [path.join(here, 'parakeet-worker.cjs'), path.join(here, '..', '..', 'src', 'audio', 'parakeet-worker.cjs')]) {
    if (existsSync(c)) return c;
  }
  return path.join(here, 'parakeet-worker.cjs');
}

function recognizerConfig() {
  const files = parakeetFiles();
  // TDT greedy_search is ~3.8x faster than modified_beam_search on CPU (~900ms vs ~3.4s),
  // making live captions & commands crisp while keeping modified_beam_search as opt-in.
  const useBeam = process.env.SAKHI_PARAKEET_DECODING === 'modified_beam_search';
  return {
    featConfig: { sampleRate: SAMPLE_RATE, featureDim: 80 },
    modelConfig: {
      transducer: { encoder: files.encoder, decoder: files.decoder, joiner: files.joiner },
      tokens: files.tokens,
      numThreads: Math.max(1, Math.min(3, Math.floor((os.cpus()?.length ?? 4) / 2))),
      provider: 'cpu',
      debug: 0,
      modelType: 'nemo_transducer',
    },
    decodingMethod: useBeam ? 'modified_beam_search' : 'greedy_search',
    maxActivePaths: 4,
    hotwordsScore: 2.0,
  };
}

function startWorker(): Promise<void> {
  if (workerReady) return workerReady;
  workerReady = new Promise<void>((resolve, reject) => {
    const child = fork(workerScript(), [], {
      serialization: 'advanced',
      env: { ...process.env, PARAKEET_CONFIG: JSON.stringify(recognizerConfig()) },
      stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
    });
    worker = child;
    /* Recognition is on the critical path of every voice turn. */
    keepFullSpeed(child.pid);
    child.stderr?.on('data', () => { /* sherpa logs to stderr; not ours to surface */ });

    child.on('message', (m: any) => {
      if (m?.ready) {
        bumpWorkerIdle();
        return resolve();
      }
      if (m?.fatal) return reject(new Error(`Parakeet failed to load: ${m.fatal}`));
      const p = inflight.get(m?.id);
      if (!p) return;
      inflight.delete(m.id);
      bumpWorkerIdle();
      if (m.error) p.reject(new Error(m.error));
      else p.resolve(String(m.text ?? ''));
    });

    child.on('exit', (code) => {
      /* Everything waiting on this process fails, and the next request
         starts a fresh one — a crash costs one utterance, not the feature. */
      for (const p of inflight.values()) p.reject(new Error(`Parakeet stopped (exit ${code}).`));
      inflight.clear();
      worker = null;
      workerReady = null;
      reject(new Error(`Parakeet stopped while loading (exit ${code}).`));
    });
  });
  workerReady.catch(() => { workerReady = null; });
  return workerReady;
}

/**
 * Microphones differ by 20 dB and laptop mics often carry a small DC bias or
 * sub-75Hz fan/desk rumble. Remove DC + low-frequency rumble first, then bring
 * quiet speech to a consistent level before decoding; loud audio is left alone.
 */
function normalise(pcm: Float32Array): Float32Array {
  if (!pcm.length) return pcm;
  let mean = 0;
  for (let i = 0; i < pcm.length; i++) mean += pcm[i];
  mean /= pcm.length;

  // 1-pole high-pass ~75Hz at 16kHz (alpha ≈ 0.97)
  const hp = new Float32Array(pcm.length);
  const alpha = 0.97;
  let prevX = pcm[0] - mean;
  let prevY = 0;
  let peak = 0;
  let sqSum = 0;
  for (let i = 0; i < pcm.length; i++) {
    const x = pcm[i] - mean;
    const y = alpha * (prevY + x - prevX);
    prevX = x;
    prevY = y;
    hp[i] = y;
    const a = Math.abs(y);
    if (a > peak) peak = a;
    sqSum += y * y;
  }
  const rms = Math.sqrt(sqSum / hp.length);
  // Do not amplify quiet room/fan hum into phantom speech for local ASR decoders
  if (peak < 0.008 && rms < 0.0022) return hp;
  // Target healthy RMS (~0.11) for Parakeet even if a single transient click exceeds 0.5 peak
  const desiredGain = rms > 0.0022 ? (0.11 / rms) : 1;
  const gain = Math.min(8, Math.max(1, desiredGain));
  if (gain <= 1.05 && peak <= 0.95) return hp;
  for (let i = 0; i < hp.length; i++) {
    const scaled = hp[i] * gain;
    hp[i] = scaled > 0.95 ? 0.95 : (scaled < -0.95 ? -0.95 : scaled);
  }
  return hp;
}

async function transcribeParakeetLocal(pcm: Float32Array): Promise<string> {
  await startWorker();
  /* A short lead-in of silence: the encoder clips the first syllable of audio
     that starts mid-word, which is exactly where the name sits. */
  const padded = new Float32Array(pcm.length + Math.floor(SAMPLE_RATE * 0.25));
  padded.set(normalise(pcm), Math.floor(SAMPLE_RATE * 0.15));
  const id = nextId++;
  const cfg = recognizerConfig();
  return new Promise<string>((resolve, reject) => {
    inflight.set(id, { resolve, reject });
    worker!.send({
      id,
      pcm: padded,
      hotwords: cfg.decodingMethod === 'modified_beam_search'
        ? hotwordsFor(parakeetFiles().tokens)
        : undefined
    });
  });
}

/** Load Parakeet ahead of first use, when it is installed. Never throws. */
export async function warmParakeet(): Promise<boolean> {
  if (!localParakeetInstalled()) return false;
  try {
    await startWorker();
    return true;
  } catch {
    return false;
  }
}

/* ─── ONLINE: PARAKEET TDT 0.6B ───────────────────────────────────── */

const NVIDIA_ASR_URL =
  process.env.NVIDIA_ASR_URL ??
  'https://integrate.api.nvidia.com/v1/audio/transcriptions';

const PARAKEET_MODEL = process.env.PARAKEET_MODEL ?? 'nvidia/parakeet-tdt-0.6b-v2';

/** Minimal WAV container so the endpoint gets a file it can read. */
function toWav(pcm: Float32Array, rate = SAMPLE_RATE): Buffer {
  const header = Buffer.alloc(44);
  const bytes = pcm.length * 2;

  header.write('RIFF', 0);
  header.writeUInt32LE(36 + bytes, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);       // PCM chunk size
  header.writeUInt16LE(1, 20);        // format: PCM
  header.writeUInt16LE(1, 22);        // channels: mono
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * 2, 28); // byte rate
  header.writeUInt16LE(2, 32);        // block align
  header.writeUInt16LE(16, 34);       // bits per sample
  header.write('data', 36);
  header.writeUInt32LE(bytes, 40);

  const body = Buffer.alloc(bytes);
  for (let i = 0; i < pcm.length; i++) {
    // Clamp before scaling: values outside [-1, 1] wrap and produce clicks.
    const s = Math.max(-1, Math.min(1, pcm[i]));
    body.writeInt16LE(Math.round(s * 32767), i * 2);
  }
  return Buffer.concat([header, body]);
}

async function transcribeParakeet(pcm: Float32Array, signal?: AbortSignal): Promise<string> {
  const key = process.env.NVIDIA_API_KEY;
  if (!key) {
    throw new Error(
      'Online speech recognition needs NVIDIA_API_KEY. Set it, or switch to offline mode to use Moonshine.'
    );
  }

  const form = new FormData();
  form.append('file', new Blob([new Uint8Array(toWav(pcm))], { type: 'audio/wav' }), 'audio.wav');
  form.append('model', PARAKEET_MODEL);
  form.append('language', 'en');

  const r = await fetch(NVIDIA_ASR_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}` },
    body: form,
    signal,
  });

  if (!r.ok) {
    throw new Error(`Parakeet returned ${r.status}: ${await r.text().catch(() => '')}`.trim());
  }

  const j: any = await r.json();
  return String(j.text ?? j.transcript ?? '').trim();
}

/* ─── ONLINE: GEMINI ──────────────────────────────────────────────────
   Parakeet needs an NVIDIA key most people do not have, and without one every
   utterance silently fell back to Moonshine base — a small model that hears
   "Sakhi" as "key" and drops the ends of sentences. Gemini already holds a key
   in this app for chat, transcribes far better than Moonshine, and needs no
   extra setup, so it is the online engine when it is configured. */

const GEMINI_ROOT = 'https://generativelanguage.googleapis.com/v1beta';
const GEMINI_STT_MODEL = process.env.GEMINI_STT_MODEL ?? 'gemini-2.5-flash';

/**
 * Transcribe with Gemini.
 *
 * The prompt matters: asked to "transcribe", the model reliably adds a preamble
 * or offers to help. It is told to return the words alone and nothing else, and
 * to return an empty string rather than inventing content for silence — a
 * hallucinated sentence is worse than a missed one, because it gets ACTED ON.
 */
async function transcribeGemini(
  pcm: Float32Array,
  getGeminiKey: () => string | undefined,
  signal?: AbortSignal
): Promise<string> {
  const key = getGeminiKey();
  if (!key) throw new Error('Gemini is not configured.');

  const wav = toWav(pcm);
  const res = await fetch(
    `${GEMINI_ROOT}/models/${encodeURIComponent(GEMINI_STT_MODEL)}:generateContent`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      signal,
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [
              {
                text:
                  'Transcribe this audio verbatim. Reply with the spoken words only — ' +
                  'no quotes, no preamble, no commentary, no translation. ' +
                  'The speaker is talking to their Windows desktop AI assistant "Sakhi" ' +
                  '(common commands involve apps like YouTube, Chrome, Spotify, WhatsApp, VS Code, Notepad, Settings, files, volume, brightness, battery, or screen). ' +
                  'Preserve exact app names, numbers, and file extensions. ' +
                  'If there is no intelligible speech, reply with nothing at all.',
              },
              { inline_data: { mime_type: 'audio/wav', data: wav.toString('base64') } },
            ],
          },
        ],
        /* Deterministic: this is transcription, not writing. */
        generationConfig: { temperature: 0, maxOutputTokens: 512 },
      }),
    }
  );

  if (!res.ok) {
    throw new Error(`Gemini transcription returned ${res.status}: ${await res.text().catch(() => '')}`.trim());
  }

  const j: any = await res.json();
  const text = (j.candidates?.[0]?.content?.parts ?? [])
    .map((p: any) => p.text ?? '')
    .join('')
    .trim();

  /* Models answer a silent clip with an apology rather than an empty string.
     Anything shaped like a refusal is treated as "nothing was said". */
  if (/^(i (?:am|'m) sorry|i cannot|i can't|there is no|no (?:audible|intelligible|speech))/i.test(text)) {
    return '';
  }
  return text.replace(/^["'`]+|["'`]+$/g, '').trim();
}

/* ─── ONLINE: DEEPGRAM ────────────────────────────────────────────── */

const DEEPGRAM_API_URL = process.env.DEEPGRAM_API_URL ?? 'https://api.deepgram.com/v1/listen?model=nova-3&smart_format=true&language=en';

/**
 * Words the recogniser should expect: the assistant's name, the apps people
 * ask for, and every Spotify name Sakhi has seen on screen — so "Feel" is not
 * heard as "field" and "open Spotify and play" not as "open Spot fan play".
 * Nova-3 keyterm prompting; ignored by other models.
 */
function keyterms(): string[] {
  const base = [
    'Sakhi', 'Spotify', 'YouTube', 'WhatsApp', 'VS Code', 'Chrome', 'Notepad',
    'Settings', 'Downloads', 'Documents', 'Terminal', 'Gmail', 'volume',
    'brightness', 'screenshot', 'playlist', 'Telegram', 'Instagram'
  ];
  let mine: string[] = [];
  try { mine = knownSpotifyNames().filter((n) => /^[\p{L}\p{N} '&.-]{2,40}$/u.test(n)).slice(-60); } catch { /* none yet */ }
  return [...new Set([...base, ...mine])].slice(0, 80);
}

/** A slow round trip must never hold a voice turn: local Parakeet answers instead. */
const DEEPGRAM_TIMEOUT_MS = Number(process.env.DEEPGRAM_TIMEOUT_MS ?? 2500);

async function transcribeDeepgram(pcm: Float32Array, signal?: AbortSignal): Promise<string> {
  const key = process.env.DEEPGRAM_API_KEY;
  if (!key) {
    throw new Error('Deepgram needs DEEPGRAM_API_KEY.');
  }

  const wav = toWav(pcm);
  const url = DEEPGRAM_API_URL.includes('nova-3')
    ? DEEPGRAM_API_URL + keyterms().map((k) => `&keyterm=${encodeURIComponent(k)}`).join('')
    : DEEPGRAM_API_URL;
  const timeout = AbortSignal.timeout(DEEPGRAM_TIMEOUT_MS);
  const r = await fetch(url, {
    method: 'POST',
    headers: {
      'Authorization': `Token ${key}`,
      'Content-Type': 'audio/wav',
    },
    body: new Blob([new Uint8Array(wav)], { type: 'audio/wav' }),
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });

  if (!r.ok) {
    throw new Error(`Deepgram returned ${r.status}: ${await r.text().catch(() => '')}`.trim());
  }

  const j: any = await r.json();
  const transcript = j.results?.channels?.[0]?.alternatives?.[0]?.transcript ?? '';
  return String(transcript).trim();
}

/* ─── ENTRY ───────────────────────────────────────────────────────── */

/**
 * Transcribe one chunk of speech.
 *
 * Falls back to Moonshine when the online engine cannot run, because a local
 * transcript is better than an error — the user still gets their words.
 */
/**
 * The key for the online engine, injected so this module never reads the
 * keystore directly — it is wired up in routes/index.ts.
 */
let geminiKey: () => string | undefined = () => process.env.GEMINI_API_KEY;
export function useGeminiKey(fn: () => string | undefined) {
  geminiKey = fn;
}

export const geminiSttReady = () => Boolean(geminiKey());
export const parakeetReady = () => Boolean(process.env.NVIDIA_API_KEY);
export const deepgramSttReady = () => Boolean(process.env.DEEPGRAM_API_KEY);

/**
 * The best engine actually available, for callers that ask for `online`.
 *
 * Parakeet first when its key exists, then Gemini, then local. Ordering is by
 * measured accuracy on this task, not by preference.
 */
export function bestOnlineEngine(): SttEngine {
  if (localParakeetInstalled()) return 'parakeet-local';
  if (parakeetReady()) return 'parakeet';
  if (deepgramSttReady()) return 'deepgram';
  if (geminiSttReady()) return 'gemini';
  return 'moonshine';
}

/**
 * Transcribe one chunk of speech.
 *
 * Falls back down the chain rather than failing, because a worse transcript is
 * better than an error — the user still gets their words. Every fallback is
 * reported in `fellBack` so the UI can say which engine actually answered
 * instead of quietly pretending the requested one did.
 */
import { fixName } from './wakeWord.js';

/**
 * The assistant's name, spelt right.
 *
 * No recogniser has "Sakhi" in its vocabulary. Measured on this machine,
 * Parakeet writes it "Sakai" every time, and others produce "Saki", "Sakhee"
 * or "Sokhi". Hotword biasing does not fix it: Parakeet's vocabulary is
 * case-sensitive and has no capitalised piece to bias toward. So the forms
 * that actually come back are mapped to the name after recognition — which
 * is also what lets the wake word match the name itself rather than a loose
 * sound-alike pattern that fired on "set" and "sake".
 */
/* The spellings live in wake-word.json, shared with the desktop wake word. */
export { fixName };

/** Rejects near-silent fan hum before spending model decode time or hallucinating random words. */
function hasSpeechSignal(pcm: Float32Array): boolean {
  if (!pcm || pcm.length < SAMPLE_RATE * 0.16) return false;
  const win = Math.min(pcm.length, Math.round(SAMPLE_RATE * 0.08));
  let maxRms = 0;
  let maxPeak = 0;
  for (let at = 0; at + win <= pcm.length; at += win) {
    let sq = 0;
    for (let i = at; i < at + win; i++) {
      const s = pcm[i];
      const a = s < 0 ? -s : s;
      if (a > maxPeak) maxPeak = a;
      sq += s * s;
    }
    const r = Math.sqrt(sq / win);
    if (r > maxRms) maxRms = r;
  }
  return maxRms >= 0.0042 && maxPeak >= 0.011;
}

const HALLUCINATION_ONLY = /^(?:\s*(?:\[.*?\]|\(.*?\)|\.+|thank(?:s|\s+you)(?:\s+for\s+watching)?|you|bye|mbc|subtitles?\s+by.*)\s*[.!?]*)+$/i;

function sanitizeTranscript(raw: string): string {
  const stripped = String(raw || '')
    .replace(/\[(?:blank_audio|music|applause|laughter|silence|noise|inaudible|no\s+speech| foreign)\]/gi, ' ')
    .replace(/\((?:music|applause|laughter|silence|noise|inaudible|background\s+noise)\)/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!stripped || HALLUCINATION_ONLY.test(stripped)) return '';
  return fixName(stripped);
}

export async function transcribe(
  pcm: Float32Array,
  engine: SttEngine,
  signal?: AbortSignal,
  purpose?: 'wake' | 'partial',
): Promise<{ text: string; rawText?: string; engine: SttEngine; fellBack?: string }> {
  signal?.throwIfAborted();
  if (!hasSpeechSignal(pcm)) {
    return { text: '', engine };
  }
  const out = purpose === 'wake' || purpose === 'partial'
    ? await transcribeWake(pcm, purpose === 'wake')
    : await transcribeRaw(pcm, engine, signal);
  signal?.throwIfAborted();
  // Moonshine transcribed the supplied wake recording as "Hey sake".
  // Accept that exact greeting in the wake probe only.
  const text = purpose === 'wake' && /^hey[\s,]+sake[.!?\s]*$/i.test(out.text)
    ? 'Hey Sakhi'
    : sanitizeTranscript(out.text);
  return { ...out, rawText: out.text, text };
}

export async function warmWake(): Promise<boolean> {
  if (localParakeetInstalled() && await warmParakeet()) return true;
  return moonshineEngine().then(() => true, () => false);
}

async function transcribeWake(pcm: Float32Array, detectAddress: boolean): Promise<{ text: string; engine: SttEngine }> {
  if (localParakeetInstalled()) {
    try {
      const text = await transcribeParakeetLocal(pcm);
      if (!detectAddress || (text && !/^(?:hey|hi|hello)[.!?]*$/i.test(text.trim()))) {
        return { text, engine: 'parakeet-local' };
      }
    } catch { /* Try the other installed wake recognizer. */ }
  }
  let input = pcm;
  if (detectAddress && pcm.length < SAMPLE_RATE * 1.3) {
    // A short, tightly trimmed sample can lose the name on Moonshine.
    const silence = Math.round(SAMPLE_RATE * 0.2);
    input = new Float32Array(pcm.length + silence * 2);
    input.set(pcm, silence);
  }
  return { text: await transcribeMoonshine(input), engine: 'moonshine' };
}

async function transcribeRaw(
  pcm: Float32Array,
  engine: SttEngine,
  signal?: AbortSignal
): Promise<{ text: string; engine: SttEngine; fellBack?: string }> {
  /* A local engine selection stays on the device through fallback. */
  if (localParakeetInstalled() && (engine === 'parakeet-local' || engine === 'parakeet' || engine === 'moonshine' || engine === 'whisper-local')) {
    try {
      return { text: await transcribeParakeetLocal(pcm), engine: 'parakeet-local' };
    } catch (e) {
      if (engine === 'moonshine') {
        return { text: await transcribeMoonshine(pcm), engine: 'moonshine', fellBack: (e as Error).message };
      }
    }
  }
  if (engine === 'whisper-local') {
    return { text: await transcribeMoonshine(pcm), engine: 'moonshine' };
  }

  if (engine === 'deepgram') {
    try {
      return { text: await transcribeDeepgram(normalise(pcm), signal), engine: 'deepgram' };
    } catch (e) {
      const why = (e as Error).message;
      if (localParakeetInstalled()) {
        try {
          return { text: await transcribeParakeetLocal(pcm), engine: 'parakeet-local', fellBack: why };
        } catch {}
      }
      if (parakeetReady()) {
        try {
          return { text: await transcribeParakeet(pcm, signal), engine: 'parakeet', fellBack: why };
        } catch {}
      }
      if (geminiSttReady()) {
        try {
          return { text: await transcribeGemini(pcm, geminiKey, signal), engine: 'gemini', fellBack: why };
        } catch {}
      }
      return { text: await transcribeMoonshine(pcm), engine: 'moonshine', fellBack: why };
    }
  }

  if (engine === 'parakeet') {
    try {
      return { text: await transcribeParakeet(pcm, signal), engine: 'parakeet' };
    } catch (e) {
      const why = (e as Error).message;
      // Prefer the other online engine before dropping to the small local one.
      if (geminiSttReady()) {
        try {
          return { text: await transcribeGemini(pcm, geminiKey, signal), engine: 'gemini', fellBack: why };
        } catch { /* fall through to local */ }
      }
      return { text: await transcribeMoonshine(pcm), engine: 'moonshine', fellBack: why };
    }
  }

  if (engine === 'gemini') {
    try {
      return { text: await transcribeGemini(normalise(pcm), geminiKey, signal), engine: 'gemini' };
    } catch (e) {
      return {
        text: await transcribeMoonshine(pcm),
        engine: 'moonshine',
        fellBack: (e as Error).message,
      };
    }
  }

  return { text: await transcribeMoonshine(pcm), engine: 'moonshine' };
}

export const sttReady = () => worker !== null || moonshine !== null;
export const closeWhisper = () => {
  if (workerIdleTimer) { clearTimeout(workerIdleTimer); workerIdleTimer = null; }
  try { worker?.kill(); } catch {}
  worker = null;
  workerReady = null;
};

/** Load configured local STT ahead of first use. Never throws. */
export async function warmStt(): Promise<boolean> {
  if (localParakeetInstalled() && await warmParakeet()) return true;
  if (parakeetReady()) return true;
  try {
    await moonshineEngine();
    return true;
  } catch {
    return false;
  }
}
