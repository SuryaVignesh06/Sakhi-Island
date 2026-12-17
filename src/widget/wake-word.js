// Local wake detection, command capture, and active microphone metering.
import { registry } from '../shared/registry.js';
import { matchesWake, stripWake, fixName } from '../../server/src/audio/wakeWord.ts';
import { specialistWakeAddress } from '../../server/src/intelligence/agentAddress.ts';
import { wakeWindow } from '../../server/src/audio/wakeWindow.ts';
import { Vad } from '../voice/vad.ts';
import { voicePitch } from './aurora-wave.js';
import { openAssistantMicrophone } from '../speech';
import { MAX_UTTERANCE_MS, TranscriptPreview, VOICE_SPEECH_START_MS, voiceSilenceMs } from '../voice/transcriptPreview';

const SAMPLE_RATE = 16000;
const PRE_ROLL_SEC = 2.25;
const PRE_ROLL_SAMPLES = Math.round(SAMPLE_RATE * PRE_ROLL_SEC);
const WAKE_FOLLOW_UP_MS = 900;
const WAKE_CHECK_SAMPLES = Math.round(SAMPLE_RATE * 0.128);
const MANUAL_WAIT_MS = 7000;
const COMMAND_SILENCE_MS = voiceSilenceMs(560);
const EARLY_DECODE_MS = 256;

function resolveApiBase() {
  if (typeof window !== 'undefined') {
    if (window.__SAKHI_API_BASE__) return String(window.__SAKHI_API_BASE__).replace(/\/$/, '');
    const host = window.location.hostname;
    if (host && host !== 'localhost' && host !== '127.0.0.1') return `http://${host}:3007`;
  }
  return 'http://127.0.0.1:3007';
}

export function hasSpeechEnergy(pcm, minPeak = 0.009) {
  if (!pcm || !pcm.length) return false;
  const win = Math.min(pcm.length, Math.round(SAMPLE_RATE * 0.1));
  let peak = 0;
  let active = 0;
  for (let start = 0; start + win <= pcm.length; start += win) {
    let sum = 0;
    for (let i = start; i < start + win; i++) sum += pcm[i] * pcm[i];
    const rms = Math.sqrt(sum / win);
    if (rms > peak) peak = rms;
    if (rms > minPeak * 0.85) active++;
  }
  return peak > minPeak && (active >= 2 || peak > minPeak * 1.45);
}

// Phonetic fallback strictly for direct greeting+name wake calls and unambiguous bare-Sakhi slips
// that small local models (Moonshine/Parakeet) emit (e.g. "hesaki", "hey sake", "shaki", "socky").
const DIRECT_WAKE_PHONETIC = /^\s*(?:hesaki|hesakhi|hisaki|hisakhi|heesaki|heisaki|heisakhi|esaki|isaki|heysaki|heysakhi)\b(.*)$|^\s*(?:hey|hay|hei|he|hi|hiya|hai|hello|ok|okay|ei|eh|a)\s+(?:sake|key|sucky|sak|saki|sakhi|saaki|sakai|sakhee|shaki|sachi|sachie|socky|sacky|rocky|shaggy|sukhi|saky|saqi)\b(.*)$|^\s*(?:socky|sacky|shaki|zaki|sakhee|sakhe|sakii|sarkhi|saakhi|sahki|sakey|sa\s*qi|sa\s*ki)\s*(?:[,.:;!?'"’-]*(.*))?$/i;

function matchWakeUtterance(text) {
  const raw = String(text || '').trim();
  if (!raw) return { matched: false, tail: '' };
  if (matchesWake(raw)) {
    return { matched: true, tail: stripWake(raw) };
  }
  const specialist = specialistWakeAddress(raw);
  if (specialist) {
    return { matched: true, tail: '@' + specialist.agent + (specialist.nameOnly ? '' : ' ' + specialist.strippedMessage) };
  }
  const normalized = raw.replace(/[,.;:!?'"’]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (matchesWake(normalized)) {
    return { matched: true, tail: stripWake(normalized) };
  }
  const m = normalized.match(DIRECT_WAKE_PHONETIC);
  if (m) {
    const tail = m[1] !== undefined ? m[1] : (m[2] !== undefined ? m[2] : m[3]);
    return { matched: true, tail: String(tail || '').replace(/^[\s,.:;!?'’"-]+/, '').trim() };
  }
  return { matched: false, tail: '' };
}

function sliceWakeSpeech(pcm, sampleRate = 16000, rmsThreshold = 0.0045) {
  const frame = Math.round(sampleRate * 0.02);
  let first = -1;
  let last = -1;
  for (let at = 0; at < pcm.length; at += frame) {
    const end = Math.min(pcm.length, at + frame);
    let sum = 0;
    for (let i = at; i < end; i++) sum += pcm[i] * pcm[i];
    if (Math.sqrt(sum / Math.max(1, end - at)) > rmsThreshold) {
      if (first < 0) first = at;
      last = end;
    }
  }
  if (first < 0) return wakeWindow(pcm, sampleRate);
  const lead = Math.round(sampleRate * 0.14);
  const start = Math.max(0, first - lead);
  const end = Math.min(pcm.length, Math.max(last + lead, start + Math.round(sampleRate * 0.45)));
  return pcm.slice(start, end);
}

function trimCommandPcm(pcm, sampleRate = 16000, rmsThreshold = 0.0036) {
  if (!pcm || pcm.length < Math.round(sampleRate * 0.35)) return pcm;
  const frame = Math.round(sampleRate * 0.02);
  let first = -1;
  let last = -1;
  for (let at = 0; at < pcm.length; at += frame) {
    const end = Math.min(pcm.length, at + frame);
    let sum = 0;
    for (let i = at; i < end; i++) sum += pcm[i] * pcm[i];
    if (Math.sqrt(sum / Math.max(1, end - at)) > rmsThreshold) {
      if (first < 0) first = at;
      last = end;
    }
  }
  if (first < 0) return pcm;
  const lead = Math.round(sampleRate * 0.14);
  const trail = Math.round(sampleRate * 0.18);
  const start = Math.max(0, first - lead);
  const end = Math.min(pcm.length, Math.max(last + trail, start + Math.round(sampleRate * 0.35)));
  return pcm.slice(start, end);
}

export async function transcribePcm16k(pcm, engine = 'parakeet', { reportErrors = false, signal, timeout = 30_000 } = {}) {
  if (!pcm || pcm.length < 800) return '';
  const apiBase = resolveApiBase();
  try {
    const res = await fetch(`${apiBase}/api/stt?engine=${encodeURIComponent(engine)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + pcm.byteLength),
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(timeout)]) : AbortSignal.timeout(timeout)
    });
    if (!res.ok) {
      const response = await res.json().catch(() => null);
      throw new Error(res.status === 401 ? 'The local speech session expired. Restart Sakhi and its backend.' : response?.error || `Transcription failed (${res.status}).`);
    }
    const out = await res.json();
    return String(out?.text || '').trim();
  } catch (error) {
    if (reportErrors) throw error;
    return '';
  }
}

export async function finishCommandDecode(prepared, signal, decode) {
  if (!prepared || signal?.aborted) {
    prepared?.controller.abort();
    if (signal?.aborted) return null;
    return decode();
  }
  const abort = () => prepared.controller.abort();
  signal?.addEventListener('abort', abort, { once: true });
  try {
    const result = await prepared.result;
    if (signal?.aborted) return null;
    return result || decode();
  } finally {
    signal?.removeEventListener('abort', abort);
  }
}

export class CircularPcmRing {
  constructor(capacity = PRE_ROLL_SAMPLES) {
    this.buf = new Float32Array(capacity);
    this.capacity = capacity;
    this.writeIdx = 0;
    this.filled = 0;
    this.totalSamples = 0;
  }

  push(chunk) {
    for (let i = 0; i < chunk.length; i++) {
      this.buf[this.writeIdx] = chunk[i];
      this.writeIdx = (this.writeIdx + 1) % this.capacity;
      if (this.filled < this.capacity) this.filled++;
    }
    this.totalSamples += chunk.length;
  }

  readAll() {
    const out = new Float32Array(this.filled);
    const start = (this.writeIdx - this.filled + this.capacity) % this.capacity;
    for (let i = 0; i < this.filled; i++) {
      out[i] = this.buf[(start + i) % this.capacity];
    }
    return out;
  }

  tail(n) {
    const take = Math.min(Math.max(0, n | 0), this.filled);
    const out = new Float32Array(take);
    const start = (this.writeIdx - take + this.capacity) % this.capacity;
    for (let i = 0; i < take; i++) {
      out[i] = this.buf[(start + i) % this.capacity];
    }
    return out;
  }
}

function downsampleTo16k(floatBuf, inRate) {
  if (!inRate || inRate === SAMPLE_RATE) return floatBuf;
  const ratio = inRate / SAMPLE_RATE;
  const outLen = Math.max(1, Math.floor(floatBuf.length / ratio));
  const out = new Float32Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const idx = Math.min(floatBuf.length - 1, Math.floor(i * ratio));
    out[i] = floatBuf[idx];
  }
  return out;
}

export class WakeWordEngine {
  constructor({
    onWake,
    onBargeIn,
    onLevel,
    onStatus,
    shouldWake = () => true,
    shouldMeter = () => this.capturingCommand,
    shouldInterrupt = () => this.selfSpeaking,
    onCommandAudio,
    prepareCommandAudio,
    onInterim,
    sensitivity = 65,
    porcupineKey = '',
    porcupineModelPath = '',
    duckMedia = true
  } = {}) {
    this.onWake = onWake;
    this.onBargeIn = onBargeIn;
    this.onLevel = onLevel;
    this.onStatus = onStatus;
    this.shouldWake = shouldWake;
    this.shouldMeter = shouldMeter;
    this.shouldInterrupt = shouldInterrupt;
    this.onCommandAudio = onCommandAudio;
    this.prepareCommandAudio = prepareCommandAudio;
    this.pendingDecode = null;
    this.preview = onInterim ? new TranscriptPreview(onInterim) : null;
    this.previewReady = false;
    this.sensitivity = sensitivity;
    this.porcupineKey = porcupineKey;
    this.porcupineModelPath = porcupineModelPath;
    this.duckMedia = duckMedia;

    this.mode = porcupineKey && porcupineModelPath ? 'porcupine' : 'local-stt';
    this.isRunning = false;
    this.startGeneration = 0;
    this.externalDictationActive = false;
    this.selfSpeaking = false;
    this.selfSpeakStartMs = 0;
    this.selfSpeakEndMs = 0;
    this.lastBargeAt = 0;
    this.lastWakeTime = 0;
    this.audioContext = null;
    this.mediaStream = null;
    this.processorNode = null;
    this.ring = new CircularPcmRing(PRE_ROLL_SAMPLES);
    this.noiseFloor = 0.006;

    // Adaptive speech-band VAD (bandRatio + ZCR + hysteresis) tuned for fast, accurate laptop capture
    this.vad = new Vad({
      sampleRate: SAMPLE_RATE,
      minSpeechMs: VOICE_SPEECH_START_MS,
      hangoverMs: Math.min(500, COMMAND_SILENCE_MS),
      enterFactor: 2.8,
      exitFactor: 1.75,
      absoluteFloor: 0.0085
    });
    // Stricter VAD used only while Sakhi is speaking to prevent speaker bleed from cancelling Kokoro TTS
    this.bargeVad = new Vad({
      sampleRate: SAMPLE_RATE,
      minSpeechMs: 220,
      hangoverMs: 180,
      enterFactor: 3.6,
      exitFactor: 2.0,
      absoluteFloor: 0.012
    });

    // Local backend wake spotter state
    this.apiBase = resolveApiBase();
    this.wakeSttEngine = 'parakeet-local';
    this.commandSttEngine = 'parakeet-local';
    this.backendAvailable = false;
    this.lastWarmAttemptMs = 0;
    this.warmAbort = null;
    this.wakeTimer = null;
    this.lastWakeCheckSamples = 0;
    this.submittedSamples = 0;
    this.wakeAbort = null;

    // Post-wake / manual command capture state
    this.capturingCommand = false;
    this.fromWake = false;
    this.wakeTail = '';
    this.heardCommandSpeech = false;
    this.commandChunks = [];
    this.commandSamples = 0;
    this.commandStartMs = 0;
    this.lastSpeechMs = 0;
    this.ducked = false;
    this.duckChange = Promise.resolve();
    this._resumeHandler = null;
  }

  setSensitivity(n) {
    this.sensitivity = Math.max(0, Math.min(100, Number(n) || 65));
    // Higher sensitivity lowers VAD multiplier slightly (100 -> 0.78x, 0 -> 1.35x)
    this.vad.sensitivity = Math.max(0.75, Math.min(1.4, 1.35 - (this.sensitivity / 170)));
  }

  configure(opts = {}) {
    if (opts.sensitivity !== undefined) this.setSensitivity(opts.sensitivity);
    if (opts.language) this.language = opts.language;
    if (opts.sttEngine) this.preferredCommandEngine = opts.sttEngine;

  }

  setSelfSpeaking(active) {
    const next = Boolean(active);
    if (this.selfSpeaking === next) return;
    this.selfSpeaking = next;
    this.bargeVad.reset();
    if (next) {
      this.selfSpeakStartMs = Date.now();
      this.selfSpeakEndMs = 0;
    } else {
      // Skip trailing speaker echo in the ring buffer so post-reply listening never re-hears Sakhi
      this.selfSpeakEndMs = Date.now() + 650;
      this.vad.reset();
      this.submittedSamples = this.ring.totalSamples;
    }
  }

  setSpeaking(active) {
    this.setSelfSpeaking(active);
  }

  setExternalDictationActive(active) {
    this.externalDictationActive = Boolean(active);
    if (!this.externalDictationActive) {
      this.submittedSamples = this.ring.totalSamples;
      void this.ensureHealthy();
    }
  }

  ensureHealthy() {
    if (!this.isRunning) return;
    if (this.audioContext?.state === 'suspended') {
      void this.audioContext.resume().catch(() => {});
    }
    const track = this.mediaStream?.getAudioTracks?.()[0];
    if (this.mediaStream && (!track || track.readyState === 'ended')) {
      this.stop();
      void this.start();
    }
  }

  getEngineLabel() {
    return this.mode === 'porcupine' ? 'Porcupine Custom' : (this.backendAvailable ? `Local STT (${this.wakeSttEngine})` : 'Basic accuracy');
  }

  _duckAudioIfNeeded(enable) {
    if (!this.duckMedia || this.ducked === enable || !window.sakhi?.sys?.volume) return;
    this.ducked = enable;
    // The native audio helper ducks other apps and leaves Sakhi's playback audible.
    this.duckChange = this.duckChange.then(async () => {
      if (this.ducked !== enable) return;
      await fetch(`${this.apiBase}/api/audio/duck`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ on: enable }),
        signal: AbortSignal.timeout(2500),
      });
    }).catch(() => {});
  }

  _canTriggerWake() {
    if (!this.shouldWake() || this.externalDictationActive || this.selfSpeaking || this.capturingCommand || this.shouldInterrupt()) return false;
    if (typeof speechSynthesis !== 'undefined' && speechSynthesis.speaking) return false;
    const now = Date.now();
    if (now - this.lastWakeTime < 1500) return false;
    this.lastWakeTime = now;
    return true;
  }

  beginManualCapture({ continuous = false, idleTimeoutMs = MANUAL_WAIT_MS, interrupt = false, preRollMs = 350 } = {}) {
    this._discardDecode();
    this.preview?.reset();
    this.capturingCommand = true;
    this.fromWake = false;
    this.continuousQuestion = Boolean(continuous);
    this.idleTimeoutMs = Number(idleTimeoutMs) > 0 ? Number(idleTimeoutMs) : MANUAL_WAIT_MS;
    this.wakeTail = '';
    this.heardCommandSpeech = interrupt;
    this.vad.reset();
    // Prepend pre-roll only when requested (skip after TTS playback to avoid speaker echo)
    const pre = preRollMs > 0 && !(this.selfSpeaking || (this.selfSpeakEndMs && Date.now() < this.selfSpeakEndMs))
      ? this.ring.tail(Math.round(SAMPLE_RATE * preRollMs / 1000))
      : new Float32Array(0);
    this.commandChunks = pre.length ? [pre] : [];
    this.commandSamples = pre.length;
    this.commandStartMs = Date.now();
    this.lastSpeechMs = Date.now();
    this._duckAudioIfNeeded(true);
  }

  cancelCommandCapture() {
    this._discardDecode();
    this.capturingCommand = false;
    this.fromWake = false;
    this.continuousQuestion = false;
    this.idleTimeoutMs = MANUAL_WAIT_MS;
    this.wakeTail = '';
    this.heardCommandSpeech = false;
    this.commandChunks = [];
    this.commandSamples = 0;
    this.preview?.reset();
    this.vad.reset();
    this._duckAudioIfNeeded(false);
  }

  finishManualCapture() {
    if (!this.capturingCommand) return false;
    if (this.heardCommandSpeech && this.commandChunks.length) {
      this._finishCommandCapture();
      return true;
    }
    this.cancelCommandCapture();
    return false;
  }

  _beginCommandCapture(transcriptTail = '', submittedAt = this.ring.totalSamples, wakePcm) {
    this._discardDecode();
    this.preview?.reset();
    this.capturingCommand = true;
    this.fromWake = true;
    this.continuousQuestion = false;
    this.idleTimeoutMs = MANUAL_WAIT_MS;
    this.wakeTail = String(transcriptTail || '').trim();
    this.vad.reset();
    // Keep speech recorded while the wake transcription was in flight, skipping the trailing 100ms
    // echo of the wake word itself unless sustained post-wake speech is present.
    const afterWake = Math.max(0, this.ring.totalSamples - submittedAt);
    const shortLead = this.ring.tail(afterWake + Math.round(SAMPLE_RATE * 0.35));
    const postEchoSamples = Math.max(0, afterWake - Math.round(SAMPLE_RATE * 0.12));
    this.heardCommandSpeech = Boolean(this.wakeTail) || (
      postEchoSamples >= Math.round(SAMPLE_RATE * 0.14) &&
      hasSpeechEnergy(this.ring.tail(postEchoSamples), Math.max(0.0085, this.noiseFloor * 1.9))
    );
    this.commandChunks = this.wakeTail && wakePcm?.length
      ? [wakePcm, this.ring.tail(afterWake)]
      : shortLead.length ? [shortLead] : [];
    this.commandSamples = this.commandChunks.reduce((total, chunk) => total + chunk.length, 0);
    this.commandStartMs = Date.now();
    this.lastSpeechMs = Date.now();
    this._duckAudioIfNeeded(true);
    this.onWake?.({
      text: this.wakeTail,
      engine: this.mode,
      preRollSamples: shortLead.length,
      basicAccuracy: !this.backendAvailable
    });
  }

  _getCommandPcm(count = this.commandSamples) {
    const merged = new Float32Array(Math.min(count, this.commandSamples));
    let offset = merged.length;
    for (let i = this.commandChunks.length - 1; i >= 0 && offset > 0; i--) {
      const chunk = this.commandChunks[i];
      const length = Math.min(chunk.length, offset);
      offset -= length;
      merged.set(chunk.subarray(chunk.length - length), offset);
    }
    return merged;
  }

  _finishCommandCapture() {
    if (!this.capturingCommand) return;
    this.capturingCommand = false;
    const heard = this.heardCommandSpeech;
    const fromWake = this.fromWake;
    const wakeTail = this.wakeTail;
    this.heardCommandSpeech = false;
    this.fromWake = false;
    this.wakeTail = '';
    this.vad.reset();
    this._duckAudioIfNeeded(false);

    const rawMerged = this._getCommandPcm();
    this.commandChunks = [];
    this.commandSamples = 0;
    this.preview?.reset();
    const merged = heard ? this._trimCommand(rawMerged) : rawMerged;
    const prepared = this.pendingDecode;
    const reusable = prepared?.pcm.length === merged.length && merged.every((sample, i) => sample === prepared.pcm[i]);
    if (reusable) this.pendingDecode = null;
    else this._discardDecode();
    this.onCommandAudio?.(merged, SAMPLE_RATE, { heardSpeech: heard, fromWake, wakeTail, prepared: reusable ? prepared : null });
  }

  _trimCommand(pcm) {
    return trimCommandPcm(pcm, SAMPLE_RATE, Math.max(0.0028, this.noiseFloor * 0.9));
  }

  _discardDecode() {
    this.pendingDecode?.controller.abort();
    this.pendingDecode = null;
  }

  async _warmBackendSpeech() {
    if (this.warmAbort) return;
    this.lastWarmAttemptMs = Date.now();
    const ac = this.warmAbort = new AbortController();
    const timer = setTimeout(() => ac.abort(), 6000);
    try {
      const res = await fetch(`${this.apiBase}/api/speech/preload`, {
        method: 'POST', headers: { 'X-Sakhi-Wake': '1' }, signal: ac.signal,
      });
      if (!res.ok) {
        this.onStatus?.(res.status === 401 ? 'Local speech session expired. Restart Sakhi and its backend.' : 'Waiting for the local speech backend.');
        return;
      }
      const data = await res.json();
      if (this.warmAbort !== ac || ac.signal.aborted) return;
      this.backendAvailable = true;
      this.wakeSttEngine = ['parakeet-local', 'whisper-local', 'moonshine'].find(engine => data?.warming?.includes(engine)) || 'moonshine';
      this.previewReady = data?.warming?.includes('parakeet-local') === true;
      this.onStatus?.('Local wake listener connected.');
    } catch {
      if (this.warmAbort === ac) {
        this.backendAvailable = false;
        this.onStatus?.('Waiting for the local speech backend.');
      }
    } finally {
      clearTimeout(timer);
      if (this.warmAbort === ac) this.warmAbort = null;
    }
  }

  async _pollWakeSpotter() {
    if (!this.isRunning || !this.shouldWake() || this.externalDictationActive || this.selfSpeaking || this.capturingCommand || this.shouldInterrupt() || this.wakeAbort) return;
    if (this.selfSpeakEndMs && Date.now() < this.selfSpeakEndMs) return;
    if (!this.backendAvailable) return;
    if (this.ring.filled < SAMPLE_RATE * 0.35) return;

    const fresh = this.ring.totalSamples - this.submittedSamples;
    if (fresh < SAMPLE_RATE * 0.24) return;

    const energyFloor = Math.max(0.0068, 0.0145 - (this.sensitivity / 100) * 0.007);
    const recent = this.ring.tail(Math.min(fresh, Math.round(SAMPLE_RATE * 1.45)));
    if (!hasSpeechEnergy(recent, energyFloor)) return;

    // Wait briefly for the word to finish so "Sakhi" isn't split mid-syllable at 0.28s,
    // unless continuous speech has exceeded 0.9s (e.g. "Sakhi, open YouTube").
    const tailStillSpeaking = hasSpeechEnergy(this.ring.tail(Math.round(SAMPLE_RATE * 0.16)), energyFloor * 0.85);
    if (tailStillSpeaking && fresh < SAMPLE_RATE * 0.9) return;

    const windowSamples = Math.min(Math.round(SAMPLE_RATE * 2.2), fresh + Math.round(SAMPLE_RATE * 0.12));
    const pcm = sliceWakeSpeech(this.ring.tail(windowSamples), SAMPLE_RATE, energyFloor);
    if (!hasSpeechEnergy(pcm, energyFloor) || pcm.length < SAMPLE_RATE * 0.25) return;

    const submittedAt = this.ring.totalSamples;
    // Keep a short overlap if still speaking so a trailing syllable is never skipped.
    this.submittedSamples = tailStillSpeaking
      ? Math.max(this.submittedSamples, submittedAt - Math.round(SAMPLE_RATE * 0.4))
      : submittedAt;
    const ac = this.wakeAbort = new AbortController();
    const timer = setTimeout(() => ac.abort(), 15_000);

    try {
      const res = await fetch(`${this.apiBase}/api/stt?engine=${encodeURIComponent(this.wakeSttEngine)}&purpose=wake`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + pcm.byteLength),
        signal: ac.signal
      });
      if (this.wakeAbort !== ac || ac.signal.aborted) return;
      if (!res.ok) {
        if (res.status === 401 || res.status === 403) this.backendAvailable = false;
        return;
      }
      const out = await res.json();
      const text = String(out?.text || '').trim();
      if (!text || ac.signal.aborted || this.wakeAbort !== ac || !this.isRunning || this.capturingCommand) return;
      const { matched, tail } = matchWakeUtterance(text);
      if (matched && this._canTriggerWake()) {
        this.submittedSamples = this.ring.totalSamples;
        this._beginCommandCapture(tail, submittedAt, pcm);
      }
    } catch {
      // Ignore abort or transient STT error during wake polling
    } finally {
      clearTimeout(timer);
      if (this.wakeAbort === ac) this.wakeAbort = null;
    }
  }

  _updateCommandEndpoint(now) {
    const elapsed = now - this.commandStartMs;
    const silence = now - this.lastSpeechMs;
    const waitBeforeSpeech = this.fromWake ? (this.wakeTail ? 550 : WAKE_FOLLOW_UP_MS) : (this.idleTimeoutMs || MANUAL_WAIT_MS);
    if ((this.heardCommandSpeech && this.commandSamples >= MAX_UTTERANCE_MS * SAMPLE_RATE / 1000) ||
        (!this.continuousQuestion && elapsed >= MAX_UTTERANCE_MS) ||
        (this.heardCommandSpeech && !this.vad.active && silence >= COMMAND_SILENCE_MS) ||
        (!this.heardCommandSpeech && !this.vad.active && elapsed >= waitBeforeSpeech)) {
      this._finishCommandCapture();
    }
  }

  _appendCommandAudio(pcm16k, now) {
    if (this.selfSpeakEndMs && now < this.selfSpeakEndMs) return;
    if (this.continuousQuestion && !this.heardCommandSpeech) {
      this.commandChunks = [this.ring.tail(Math.round(SAMPLE_RATE * 0.4))];
      this.commandSamples = this.commandChunks[0].length;
    } else {
      this.commandChunks.push(pcm16k);
      this.commandSamples += pcm16k.length;
    }
    const frame = this.vad.push(pcm16k, pcm16k.length * 1000 / SAMPLE_RATE);
    if (frame.speech) {
      this.heardCommandSpeech = true;
      // VAD keeps speech active briefly during silence. Start the turn-end
      // clock at the last voiced frame so the two silence windows overlap.
      if (this.vad.silenceMs === 0) {
        this._discardDecode();
        this.lastSpeechMs = now;
        if (this.previewReady) this.preview?.push(this.commandSamples, count => this._getCommandPcm(count));
      } else if (this.prepareCommandAudio && !this.pendingDecode && this.vad.silenceMs >= EARLY_DECODE_MS &&
          this.commandSamples >= SAMPLE_RATE * 0.6) {
        this.preview?.cancelPending();
        const controller = new AbortController();
        const pcm = this._trimCommand(this._getCommandPcm());
        this.pendingDecode = { pcm, controller, result: this.prepareCommandAudio(pcm, SAMPLE_RATE, controller.signal).catch(() => null) };
      }
    }
    this._updateCommandEndpoint(now);
  }

  async start() {
    if (this.isRunning) return;
    this.isRunning = true;
    const generation = ++this.startGeneration;
    this.onStatus?.('Starting local wake listener…');
    await Promise.resolve(window.sakhi?.wake?.start?.()).catch(() => {});
    if (this.startGeneration !== generation) return;

    void this._warmBackendSpeech();

    try {
      const stream = await openAssistantMicrophone();
      if (generation !== this.startGeneration) {
        stream.getTracks().forEach(t => t.stop());
        return;
      }
      this.mediaStream = stream;
      const ctx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: SAMPLE_RATE });
      this.audioContext = ctx;
      try { await ctx.resume(); } catch {}
      if (generation !== this.startGeneration) return;
      this._resumeHandler = () => {
        if (ctx.state === 'suspended') {
          ctx.resume().catch(() => {});
        }
      };
      window.addEventListener('pointerdown', this._resumeHandler, { passive: true });
      window.addEventListener('keydown', this._resumeHandler, { passive: true });

      const src = ctx.createMediaStreamSource(stream);
      let meterAt = 0;
      const silentGain = ctx.createGain();
      silentGain.gain.value = 0;

      const handleAudioSamples = (input) => {
        if (!this.isRunning) return;
        const pcm16k = downsampleTo16k(input, ctx.sampleRate);
        const selfEchoGuard = this.selfSpeaking || (this.selfSpeakEndMs && Date.now() < this.selfSpeakEndMs);
        if (!selfEchoGuard) this.ring.push(pcm16k);
        else this.ring.push(new Float32Array(pcm16k.length));

        const now = performance.now();
        if (now - meterAt >= 40 && this.shouldMeter()) {
          meterAt = now;
          const samples = this.ring.tail(640);
          let sum = 0;
          for (const sample of samples) sum += sample * sample;
          const rms = Math.sqrt(sum / Math.max(1, samples.length));
          const level = Math.max(0, Math.min(1, (rms - this.noiseFloor) * 9.5));
          this.onLevel?.({ rms: level, pitch: level > 0.05 ? voicePitch(samples, SAMPLE_RATE) : null });
        }

        if (this.capturingCommand) {
          this._appendCommandAudio(pcm16k, Date.now());
        } else if (this.shouldInterrupt() && !this.externalDictationActive && this.onBargeIn) {
          const nowMs = Date.now();
          if ((!this.selfSpeaking || nowMs - this.selfSpeakStartMs > 120) && nowMs - this.lastBargeAt > 500) {
            const frameMs = (pcm16k.length / SAMPLE_RATE) * 1000;
            if (this.bargeVad.push(pcm16k, frameMs).speech) {
              this.lastBargeAt = nowMs;
              this.bargeVad.reset();
              this.onBargeIn();
            }
          }
        } else {
          this.bargeVad.reset();
          if (this.ring.totalSamples - this.lastWakeCheckSamples >= WAKE_CHECK_SAMPLES) {
            this.lastWakeCheckSamples = this.ring.totalSamples;
            void this._pollWakeSpotter();
          }
        }
      };

      let node = null;
      if (ctx.audioWorklet) {
        try {
          await ctx.audioWorklet.addModule(new URL('../voice/pcm-worklet.js', import.meta.url).href);
          if (generation !== this.startGeneration) {
            stream.getTracks().forEach(t => t.stop());
            try { await ctx.close(); } catch {}
            return;
          }
          node = new AudioWorkletNode(ctx, 'sakhi-capture');
          node.port.onmessage = (ev) => {
            if (ev?.data) handleAudioSamples(ev.data);
          };
        } catch {
          if (generation !== this.startGeneration) return;
          node = null;
        }
      }
      if (!node) {
        const proc = ctx.createScriptProcessor(1024, 1, 1);
        proc.onaudioprocess = (ev) => handleAudioSamples(ev.inputBuffer.getChannelData(0));
        node = proc;
      }

      src.connect(node);
      node.connect(silentGain);
      silentGain.connect(ctx.destination);
      this.audioContext = ctx;
      this.processorNode = node;

      this.wakeTimer = registry.setInterval(() => {
        if (this.externalDictationActive) return;
        this.ensureHealthy();
        if (!this.backendAvailable && Date.now() - this.lastWarmAttemptMs >= 2500) {
          void this._warmBackendSpeech();
        }
      }, 220);
    } catch {
      if (generation === this.startGeneration) {
        this.stop();
        this.onStatus?.('Microphone unavailable. Check system microphone permissions.');
      }
    }
  }

  stop() {
    this.isRunning = false;
    this.startGeneration++;
    this.cancelCommandCapture();
    window.sakhi?.wake?.stop?.();
    if (this.wakeTimer) {
      registry.clearInterval(this.wakeTimer);
      this.wakeTimer = null;
    }
    try { this.wakeAbort?.abort(); } catch {}
    this.wakeAbort = null;
    this.warmAbort?.abort();
    this.warmAbort = null;
    if (this._resumeHandler) {
      window.removeEventListener('pointerdown', this._resumeHandler);
      window.removeEventListener('keydown', this._resumeHandler);
      this._resumeHandler = null;
    }
    if (this.processorNode) {
      try { this.processorNode.disconnect(); } catch {}
      this.processorNode = null;
    }
    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach(t => t.stop());
      this.mediaStream = null;
    }
    if (this.audioContext) {
      try { this.audioContext.close(); } catch {}
      this.audioContext = null;
    }
  }
}

export function detectWakePhrase(text) {
  return matchWakeUtterance(text).matched;
}
