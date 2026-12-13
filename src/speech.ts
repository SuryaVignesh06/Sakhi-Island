import { API_BASE } from './api';
import { localSpeechVoice, savedSpeechEngine } from './voice/output';
import { getSettings } from './settingsStore';
import { withoutSpeechAnnotations } from '../server/src/audio/expressiveSpeech';

/**
 * Speech in and out, against the backend's ONNX engines.
 *
 * The wire format is deliberately dumb: 16 kHz mono float PCM, raw, no
 * container. The Web Audio graph already holds samples in exactly that shape,
 * so nothing has to encode on the way out or decode on the way in — which is
 * what keeps ffmpeg out of the server.
 */

export const SAMPLE_RATE = 16_000;

export async function openAssistantMicrophone() {
  const preferred = getSettings().micDevice;
  const audio = { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true };
  if (preferred && preferred !== 'default') {
    try {
      return await navigator.mediaDevices.getUserMedia({ audio: { ...audio, deviceId: { exact: preferred } } });
    } catch (error) {
      if (!(error instanceof DOMException) || !['NotFoundError', 'OverconstrainedError'].includes(error.name)) throw error;
    }
  }
  return navigator.mediaDevices.getUserMedia({ audio });
}

/**
 * `online` asks the backend for the best recogniser it has a key for —
 * Parakeet, else Gemini, else the local model. The client deliberately does
 * not choose between them: naming `parakeet` on a machine with no NVIDIA key
 * is what made every utterance fall back to the small local model in silence.
 */
export type SttEngine = 'moonshine' | 'whisper-local' | 'parakeet-local' | 'parakeet' | 'gemini' | 'deepgram' | 'online';

export interface Transcript {
  text: string;
  rawText?: string;
  engine: SttEngine;
  /** Set when the online engine failed and Moonshine answered instead. */
  fellBack?: string;
  /**
   * With Owner-only voice on: the backend's handle for what it concluded
   * about who was speaking. Sent back with the request; it is an id, not a
   * verdict — the verdict stays on the server.
   */
  utteranceId?: string;
  /** A hint for the island's label only. Nothing that decides reads it. */
  speaker?: 'owner' | 'unverified';
}

/**
 * The last spoken request, as the backend identified it.
 *
 * The voice call transcribes an utterance and, a few steps later, sends it
 * as a request (or as the answer to an approval card). Rather than thread the
 * id through every callback in between, it is parked here for the moment it
 * takes, and taken — once — by whoever sends those words.
 */
let lastUtterance: { id: string; text: string; at: number } | null = null;
export function takeUtterance(): { utteranceId?: string; said?: string } {
  const u = lastUtterance;
  lastUtterance = null;
  return u && Date.now() - u.at < 80_000 ? { utteranceId: u.id, said: u.text } : {};
}

/* ─── RECORDING ───────────────────────────────────────────────────── */

/**
 * Captures microphone audio as 16 kHz mono float PCM.
 *
 * An OfflineAudioContext would be the tidy way to resample, but it cannot run
 * on a live stream. Instead the graph is opened AT 16 kHz — browsers resample
 * the device input to the context rate for us, in native code, which is both
 * correct and free.
 */
export class PcmRecorder {
  private ctx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private node: AudioWorkletNode | null = null;
  private chunks: Float32Array[] = [];
  private buffered = 0;
  private generation = 0;
  private captured = 0;
  onFrame: ((pcm: Float32Array) => void) | null = null;
  get totalSamples(): number { return this.captured; }

  async start(): Promise<void> {
    const generation = ++this.generation;
    const stream = await openAssistantMicrophone();

    if (generation !== this.generation) {
      stream.getTracks().forEach(track => track.stop());
      throw new DOMException('Microphone start cancelled', 'AbortError');
    }
    this.stream = stream;
    const ctx = this.ctx = new AudioContext({ sampleRate: SAMPLE_RATE });
    try {
      await ctx.resume();
      await ctx.audioWorklet.addModule(new URL('./voice/pcm-worklet.js', import.meta.url).href);
      if (generation !== this.generation) throw new DOMException('Microphone start cancelled', 'AbortError');
      const node = this.node = new AudioWorkletNode(ctx, 'sakhi-capture');
      node.port.onmessage = ({ data }) => {
        if (generation !== this.generation) return;
        this.chunks.push(data);
        this.buffered += data.length;
        this.captured += data.length;
        this.onFrame?.(data);
      };
      ctx.createMediaStreamSource(stream).connect(node);
      const mute = ctx.createGain();
      mute.gain.value = 0;
      node.connect(mute);
      mute.connect(ctx.destination);
    } catch (error) {
      if (generation === this.generation) this.stop();
      throw error;
    }
  }

  /** Samples buffered right now. Cheap — no copy. */
  get length(): number {
    return this.buffered;
  }

  /**
   * The most recent `n` samples.
   *
   * The VAD reads a frame every few tens of milliseconds; doing that with
   * `peek()` would copy the entire utterance each time, so a 30-second turn
   * would spend most of its CPU memcpy-ing audio it had already looked at.
   * This walks back from the end and copies only the frame.
   */
  tail(n: number): Float32Array {
    if (n <= 0) return new Float32Array(0);
    const out = new Float32Array(Math.min(n, this.length));
    let at = out.length;
    for (let i = this.chunks.length - 1; i >= 0 && at > 0; i--) {
      const c = this.chunks[i];
      const take = Math.min(at, c.length);
      out.set(c.subarray(c.length - take), at - take);
      at -= take;
    }
    return out;
  }

  /** Everything captured so far, without stopping. */
  peek(): Float32Array {
    const out = new Float32Array(this.buffered);
    let at = 0;
    for (const c of this.chunks) {
      out.set(c, at);
      at += c.length;
    }
    return out;
  }

  /** Hands back everything captured and clears the buffer. */
  drain(): Float32Array {
    const out = this.peek();
    this.chunks = [];
    this.buffered = 0;
    return out;
  }

  /**
   * Drop everything except the most recent `keep` samples.
   *
   * Lets a sliding-window consumer bound memory while still leaving the
   * overlap in place for the next pass — `drain` would throw away the very
   * audio that makes overlapping windows work.
   */
  trimTo(keep: number): void {
    if (this.length > keep) {
      const tail = this.tail(keep);
      this.chunks = tail.length ? [tail] : [];
      this.buffered = tail.length;
    }
  }

  stop(): Float32Array {
    ++this.generation;
    const out = this.peek();
    this.onFrame = null;
    if (this.node) this.node.port.onmessage = null;
    this.node?.disconnect();
    this.node = null;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    void this.ctx?.close().catch(() => {});
    this.ctx = null;
    this.chunks = [];
    this.buffered = 0;
    return out;
  }

  get active() {
    return this.ctx !== null;
  }
}

/* ─── HANDING THE MICROPHONE OVER ─────────────────────────────────── */

/**
 * The wake word's live recorder, passed to the call that the wake word opens.
 *
 * "Hey Sakhi, open YouTube" is one breath. Stopping the wake word's
 * microphone and opening a new one for the call lost the words said in
 * between — the request — so the user had to say it twice. Instead the
 * recorder that heard the name keeps running, its buffer (the name and
 * whatever followed) intact, and the call adopts it.
 */
export interface MicHandoff {
  rec: PcmRecorder;
  /** What the wake word heard after the name, if anything ("open"). */
  rest: string;
}
let handed: MicHandoff | null = null;

export function handOffMic(h: MicHandoff): void {
  if (handed && handed.rec !== h.rec) handed.rec.stop();
  handed = h;
  /* Nobody took it (the call did not open): do not leave the mic on. */
  window.setTimeout(() => {
    if (handed === h) { h.rec.stop(); handed = null; }
  }, 4000);
}

export function takeHandedMic(): MicHandoff | null {
  const h = handed;
  handed = null;
  return h && h.rec.active ? h : null;
}

/* ─── RECOGNITION ─────────────────────────────────────────────────── */

/**
 * Rough loudness gate: silence is not worth a round trip to a model.
 *
 * Measured on the LOUDEST tenth of a second rather than on the mean. A mean
 * over the whole buffer is dragged down by the pre-roll and by the pauses
 * between words, so a short phrase inside a few seconds of quiet scored under
 * the threshold and was thrown away — which is what stopped live partials from
 * ever appearing for anyone who does not shout.
 */
export function hasSpeech(pcm: Float32Array): boolean {
  if (!pcm.length) return false;
  const win = Math.min(pcm.length, Math.round(SAMPLE_RATE * 0.1));
  let peak = 0;
  let strongFrames = 0;
  for (let start = 0; start + win <= pcm.length; start += win) {
    let sum = 0;
    for (let i = start; i < start + win; i++) sum += pcm[i] * pcm[i];
    const rms = Math.sqrt(sum / win);
    if (rms > peak) peak = rms;
    if (rms > 0.009) strongFrames++;
  }
  return peak > 0.015 || (peak > 0.011 && strongFrames >= 2);
}

export async function transcribe(
  pcm: Float32Array,
  engine: SttEngine,
  signal?: AbortSignal,
  /** `speaker`: this is a request about to be sent — ask the backend whose voice it is. */
  opts?: { speaker?: boolean; purpose?: 'wake' | 'partial' }
): Promise<Transcript | null> {
  if (pcm.length < SAMPLE_RATE * 0.25 || !hasSpeech(pcm)) return null;

  const params = new URLSearchParams({ engine });
  if (opts?.speaker) params.set('speaker', '1');
  if (opts?.purpose) params.set('purpose', opts.purpose);
  const r = await fetch(`${API_BASE}/api/stt?${params}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream' },
    // A copy, because the view may not span its whole backing buffer.
    body: new Uint8Array(pcm.buffer as ArrayBuffer, pcm.byteOffset, pcm.byteLength),
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(60_000)]) : AbortSignal.timeout(60_000),
  });

  if (!r.ok) {
    const j = await r.json().catch(() => ({}));
    throw new Error(j.error ?? `Transcription failed (${r.status}).`);
  }
  const out = (await r.json()) as Transcript;
  if (opts?.speaker) lastUtterance = out.utteranceId ? { id: out.utteranceId, text: out.text ?? '', at: Date.now() } : null;
  return out;
}

/* ─── SYNTHESIS ───────────────────────────────────────────────────── */

let current: HTMLAudioElement | null = null;
/* ─── What is being read aloud, for the transcript player ──────────── */

export interface SpeechSnapshot {
  /** The words being read. Empty when nothing is. */
  text: string;
  /** The playing audio once synthesis is done: seekable, pausable. */
  el: HTMLAudioElement | null;
  /** Synthesis is still running. */
  loading: boolean;
  /** Char index in text being spoken right now. */
  charIndex?: number;
  /** Word index in text being spoken right now. */
  wordIndex?: number;
}
let snapshot: SpeechSnapshot = { text: '', el: null, loading: false };
const speechListeners = new Set<(s: SpeechSnapshot) => void>();
function publishSpeech(next: SpeechSnapshot) {
  snapshot = next;
  speechListeners.forEach((fn) => { try { fn(next); } catch { /* a listener's problem */ } });
}
export const currentSpeech = () => snapshot;
export function onSpeech(fn: (s: SpeechSnapshot) => void): () => void {
  speechListeners.add(fn);
  return () => { speechListeners.delete(fn); };
}

let synthesis: AbortController | null = null;
let speechGeneration = 0;
let finishSpeech: (() => void) | null = null;

// Pre-warm voices
if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  window.speechSynthesis.onvoiceschanged = () => {
    try { window.speechSynthesis.getVoices(); } catch {}
  };
  try { window.speechSynthesis.getVoices(); } catch {}
}

/** Stops whatever is being spoken right now. */
export function stopSpeaking() {
  ++speechGeneration;
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try { window.speechSynthesis.cancel(); } catch {}
  }
  synthesis?.abort();
  synthesis = null;
  if (current) {
    current.pause();
    URL.revokeObjectURL(current.src);
    current = null;
  }
  finishSpeech?.();
  finishSpeech = null;
  if (snapshot.text || snapshot.el || snapshot.loading) {
    publishSpeech({ text: '', el: null, loading: false, charIndex: -1, wordIndex: -1 });
  }
}

/**
 * Speaks `text` using the selected local speech engine.
 */
export async function speak(
  text: string,
  opts: {
    voice?: string;
    speed?: number;
    preferLocalVoice?: boolean;
    onProgress?: (info: { charIndex: number; wordIndex: number }) => void;
  } = {}
): Promise<void> {
  stopSpeaking();
  if (!text.trim()) return;
  const generation = ++speechGeneration;

  const speakSystemFallback = () => {
    const systemVoice = localSpeechVoice();
    if (!systemVoice) return Promise.resolve();
    return new Promise<void>((resolve) => {
      const plain = withoutSpeechAnnotations(text
        .replace(/```[\s\S]*?```/g, ' ')
        .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
        .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
        .replace(/^\s{0,3}#{1,6}\s+/gm, '')
        .replace(/^\s*[-*+]\s+/gm, '')
        .replace(/^\s*>\s?/gm, '')
        .replace(/(\*\*|__|\*|_|~~|`)/g, '')
        .replace(/\s+/g, ' ')
        .trim()).replace(/\s+/g, ' ').trim();

      if (!plain) { resolve(); return; }

      const utterance = new SpeechSynthesisUtterance(plain);
      utterance.rate = opts.speed || 1.0;

      utterance.voice = systemVoice;
      utterance.lang = systemVoice.lang;

      const words = plain.split(/\s+/).filter(Boolean);
      let wordIdx = 0;
      let cadenceTimer: number | null = null;

      publishSpeech({ text, el: null, loading: false, charIndex: 0, wordIndex: 0 });
      opts.onProgress?.({ charIndex: 0, wordIndex: 0 });

      utterance.onboundary = (e) => {
        if (generation !== speechGeneration) return;
        const char = e.charIndex;
        let sum = 0;
        let w = 0;
        for (let i = 0; i < words.length; i++) {
          sum += words[i].length + 1;
          if (char < sum) { w = i; break; }
        }
        wordIdx = w;
        opts.onProgress?.({ charIndex: char, wordIndex: w });
        publishSpeech({ text, el: null, loading: false, charIndex: char, wordIndex: w });
      };

      const wpm = 160 * (opts.speed || 1.0);
      const intervalMs = Math.round((60 / wpm) * 1000);
      let estWord = 0;
      cadenceTimer = window.setInterval(() => {
        if (generation !== speechGeneration) {
          if (cadenceTimer) clearInterval(cadenceTimer);
          return;
        }
        if (estWord < words.length - 1) {
          estWord++;
          if (wordIdx === 0 || estWord > wordIdx) {
            wordIdx = estWord;
            opts.onProgress?.({ charIndex: -1, wordIndex: estWord });
            publishSpeech({ text, el: null, loading: false, charIndex: -1, wordIndex: estWord });
          }
        }
      }, intervalMs);

      const done = () => {
        if (cadenceTimer) clearInterval(cadenceTimer);
        if (generation === speechGeneration) {
          publishSpeech({ text: '', el: null, loading: false, charIndex: -1, wordIndex: -1 });
        }
        resolve();
      };

      finishSpeech = done;
      utterance.onend = done;
      utterance.onerror = done;

      window.speechSynthesis.speak(utterance);
    });
  };

  const dtype = savedSpeechEngine();
  if (opts.preferLocalVoice || (dtype === 'system' && localSpeechVoice())) {
    return speakSystemFallback();
  }

  const controller = synthesis = new AbortController();
  publishSpeech({ text, el: null, loading: true });

  let r: Response;
  try {
    r = await fetch(`${API_BASE}/api/tts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, voice: opts.voice, speed: opts.speed, dtype: dtype === 'system' ? undefined : dtype }),
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(45_000)]),
    });
  } catch (err) {
    if (generation !== speechGeneration || controller.signal.aborted) return;
    return speakSystemFallback();
  }
  if (generation !== speechGeneration) return;
  if (!r.ok) {
    if (localSpeechVoice()) return speakSystemFallback();
    const j = await r.json().catch(() => ({}));
    throw new Error(j.error ?? `Speech synthesis failed (${r.status}).`);
  }

  const blob = await r.blob();
  if (generation !== speechGeneration) return;
  const url = URL.createObjectURL(blob);
  const el = new Audio(url);
  current = el;
  publishSpeech({ text, el, loading: false });

  await new Promise<void>((resolve) => {
    const done = () => {
      if (current === el) {
        URL.revokeObjectURL(url);
        current = null;
      }
      if (finishSpeech === done) finishSpeech = null;
      if (snapshot.el === el) publishSpeech({ text: '', el: null, loading: false });
      resolve();
    };
    finishSpeech = done;
    el.onended = done;
    el.onerror = done;
    void el.play().catch(done);
  });
}

/* ─── STATUS / WARM-UP ────────────────────────────────────────────── */

export interface SpeechStatus {
  tts: { engine: string; loaded: boolean; voices: string[] };
  stt: {
    offline: { engine: string; loaded: boolean };
    online: { engine: string; configured: boolean };
  };
}

export async function speechStatus(): Promise<SpeechStatus | null> {
  try {
    const r = await fetch(`${API_BASE}/api/speech/status`, { signal: AbortSignal.timeout(3000) });
    return r.ok ? await r.json() : null;
  } catch {
    return null;
  }
}

/** Pull the weights into memory before anyone is waiting on them. */
export async function preloadSpeech(): Promise<void> {
  try {
    await fetch(`${API_BASE}/api/speech/preload`, { method: 'POST' });
  } catch {
    /* Backend down — the first utterance will just be slower. */
  }
}
