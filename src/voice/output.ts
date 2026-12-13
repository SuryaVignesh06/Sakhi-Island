import wakeReplies from '../../server/src/audio/wakeReplies.json';
import { getSettings } from '../settingsStore';
import { API_BASE } from '../api';
import { agentVoice, reviewedSpeech } from './agentVoices';
import { withoutSpeechAnnotations } from '../../server/src/audio/expressiveSpeech';

const wakeAudioUrl = new URL('./wake-replies.pcm', import.meta.url).href;
let lastWakeGreeting = '';

export function wakeTimeOfDay() {
  const hour = new Date().getHours();
  return hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening';
}

export function nextWakeGreeting() {
  const timed = wakeReplies.find(line => line.includes(wakeTimeOfDay()));
  const options = [...wakeReplies.slice(0, 2), ...(timed ? [timed] : [])].filter(line => line !== lastWakeGreeting);
  lastWakeGreeting = options[Math.floor(Math.random() * options.length)];
  return lastWakeGreeting;
}

let bundledWakeAudio: Promise<Map<string, Float32Array>> | undefined;
function loadBundledWakeAudio() {
  return bundledWakeAudio ??= fetch(wakeAudioUrl).then(async response => {
    const audio = new Map<string, Float32Array>();
    if (!response.ok) return audio;
    const view = new DataView(await response.arrayBuffer());
    let offset = 0;
    // The bank stores a little-endian byte count and signed 16-bit PCM for each reply.
    for (const reply of wakeReplies) {
      if (offset + 4 > view.byteLength) break;
      const size = view.getUint32(offset, true);
      offset += 4;
      if (!size || size % 2 || offset + size > view.byteLength) break;
      const samples = new Float32Array(size / 2);
      for (let i = 0; i < samples.length; i++) samples[i] = view.getInt16(offset + i * 2, true) / 32768;
      audio.set(reply, samples);
      offset += size;
    }
    return audio;
  }).catch(() => new Map<string, Float32Array>());
}

/**
 * Speech out, as a pipeline rather than a round trip.
 *
 * The old path was: wait for the whole answer → POST it → wait for the whole
 * WAV → play. Two full waits in series, both scaling with the length of the
 * answer, before a single sound. A four-sentence reply spent several seconds
 * silent and then said everything at once.
 *
 * Here text arrives in fragments as the model writes it, complete sentences
 * are peeled off the front and synthesised the moment they exist, and the
 * audio for sentence one plays while sentence three is still being generated.
 * The user hears something roughly a fixed few hundred milliseconds after the
 * model's first sentence lands, no matter how long the answer runs.
 *
 *   model tokens ──► push() ──► sentence split ──► /api/tts/stream
 *                                                        │
 *                                    scheduled, gapless ◄─┘
 *
 * `stop()` is barge-in: it cuts playback on the current sample, abandons
 * queued sentences and aborts the request in flight.
 */

/* Start a hair in the future so the first buffer is scheduled rather than
   raced against the audio clock, which clicks. */
const LEAD_S = 0.015;

/* A model that writes without punctuation would otherwise never emit a
   "complete" sentence and would stay silent to the end of the turn. Past this
   many characters the buffer is cut at the last sensible break instead. */
const FORCE_SPLIT_AT = 76;
const FIRST_PHRASE_LIMIT = 48;
const FIRST_AUDIO_WAIT_MS = 18_000;

function apiBase(): string {
  const runtime = (globalThis as { __SAKHI_API_BASE__?: string }).__SAKHI_API_BASE__;
  return (runtime ? String(runtime) : API_BASE).replace(/\/$/, '');
}

export function localSpeechVoice(): SpeechSynthesisVoice | undefined {
  const voices = window.speechSynthesis?.getVoices().filter(voice => voice.localService) ?? [];
  return voices.find(voice => /^en[-_]/i.test(voice.lang)) ?? voices[0];
}

export function savedSpeechEngine(): string {
  try {
    const saved = JSON.parse(localStorage.getItem('sakhi_island_settings_v5') || '{}');
    if (typeof saved.ttsDtype === 'string' && saved.ttsDtype) return saved.ttsDtype;
  } catch { /* storage unavailable */ }
  return 'system';
}

/* ─── GAPLESS PLAYBACK ────────────────────────────────────────────── */

/**
 * An ordered queue of PCM buffers played back to back on one clock.
 *
 * Scheduling each buffer at the exact end of the previous one is what makes
 * consecutive sentences sound like one utterance. Chaining `<audio>` elements
 * on their `ended` event instead leaves an audible seam of a frame or two
 * between every sentence.
 */
export class AudioSink {
  private ctx: AudioContext | null = null;
  private gain: GainNode | null = null;
  private live = new Set<AudioBufferSourceNode>();
  /** Audio-clock time the next buffer should begin at. */
  private nextAt = 0;

  /** Tapped by the visualiser so the orb moves to what is actually spoken. */
  analyser: AnalyserNode | null = null;
  /** Fires when the last scheduled buffer has finished. */
  onDrained: (() => void) | null = null;

  private ensure(): AudioContext {
    if (this.ctx) return this.ctx;
    const ctx = new AudioContext();
    const gain = ctx.createGain();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    analyser.smoothingTimeConstant = 0.75;
    gain.connect(analyser);
    analyser.connect(ctx.destination);
    this.ctx = ctx;
    this.gain = gain;
    this.analyser = analyser;
    return ctx;
  }

  /** Browsers suspend contexts created outside a gesture; this un-suspends. */
  async resume(): Promise<void> {
    const ctx = this.ensure();
    const output = ctx as AudioContext & { sinkId?: string; setSinkId?: (id: string) => Promise<void> };
    const preferred = getSettings().speakerDevice;
    const device = preferred && preferred !== 'default' ? preferred : '';
    if (output.setSinkId && output.sinkId !== device) {
      await Promise.race([
        output.setSinkId(device).catch(() => output.setSinkId?.('').catch(() => {})),
        new Promise<void>((r) => setTimeout(r, 200)),
      ]);
    }
    if (ctx.state !== 'running' && ctx.state !== 'closed') {
      await Promise.race([
        ctx.resume().catch(() => {}),
        new Promise<void>((r) => setTimeout(r, 400)),
      ]);
    }
  }

  /**
   * Queues samples right behind whatever is already scheduled. Returns when
   * they will be heard — as wall-clock milliseconds, so another window can
   * line captions up with the voice — and for how long.
   */
  push(pcm: Float32Array, rate: number): { at: number; ms: number } | null {
    if (!pcm.length) return null;
    const ctx = this.ensure();
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    const buf = ctx.createBuffer(1, pcm.length, rate);
    // `set` rather than copyToChannel: the latter's typing rejects a view over
    // an ArrayBufferLike, which is what the decoder hands back.
    buf.getChannelData(0).set(pcm);

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(this.gain!);

    /* Behind the clock means the queue ran dry and we are starting a fresh
       run; ahead means we are appending to one still playing. */
    const at = Math.max(ctx.currentTime + LEAD_S, this.nextAt);
    src.start(at);
    this.nextAt = at + buf.duration;

    this.live.add(src);
    src.onended = () => {
      this.live.delete(src);
      if (!this.live.size) this.onDrained?.();
    };
    return { at: Date.now() + (at - ctx.currentTime) * 1000, ms: buf.duration * 1000 };
  }

  /** Cuts everything immediately. The basis of barge-in. */
  stop(): void {
    for (const src of this.live) {
      src.onended = null;
      try { src.stop(); } catch { /* already finished */ }
      src.disconnect();
    }
    this.live.clear();
    this.nextAt = 0;
  }

  /** Seconds of audio still scheduled ahead of the clock. */
  get queuedSeconds(): number {
    if (!this.ctx) return 0;
    return Math.max(0, this.nextAt - this.ctx.currentTime);
  }

  get playing(): boolean {
    return this.live.size > 0;
  }

  close(): void {
    this.stop();
    void this.ctx?.close().catch(() => {});
    this.ctx = null;
    this.gain = null;
    this.analyser = null;
  }
}

/* ─── TEXT PREPARATION ────────────────────────────────────────────── */

/**
 * Markdown as it should be heard.
 *
 * The chat pane renders `**bold**` and fenced code; a synthesiser reads them
 * out as punctuation. Code blocks are dropped rather than spelled — nobody
 * wants a URL or a shell command read character by character, and it is on
 * screen anyway.
 */
export function forSpeech(text: string): string {
  const cleaned = text
    .replace(/```(?:chartjs|svg|diagram|illustration)\b[\s\S]*?```/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/```[\s\S]*?```/g, ' — code on screen — ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[ \t]*\[(?:S\d+)(?:\s*,\s*S\d+)*\]/gi, '')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*\d+\.\s+/gm, '')
    .replace(/^\s*>\s?/gm, '')
    .replace(/\|/g, ' ')
    .replace(/(\*\*|__)(.*?)\1/g, '$2')
    .replace(/(\*|_)(.*?)\1/g, '$2')
    .replace(/~~(.*?)~~/g, '$2')
    .replace(/^\s*([-*_]\s*){3,}$/gm, '')
    .replace(/https?:\/\/\S+/g, 'the link')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{2,}/g, '\n')
    .trim();
  return /[\p{L}\p{N}]/u.test(cleaned) ? cleaned : '';
}

/** Abbreviations whose full stop does not end a sentence. */
const ABBREV = /\b(?:mr|mrs|ms|dr|prof|sr|jr|st|vs|etc|e\.g|i\.e|approx|fig|no|vol|dept|inc|ltd|co|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\.$/i;

function phraseCut(text: string, limit: number): number {
  const head = text.slice(0, limit + 1);
  const clause = Math.max(head.lastIndexOf(', '), head.lastIndexOf('; '), head.lastIndexOf('— '));
  const cut = clause > 28 ? clause : text.length > limit ? head.lastIndexOf(' ') : -1;
  const prefix = text.slice(0, cut + 1);
  return prefix.lastIndexOf('[') > prefix.lastIndexOf(']') ? -1 : cut;
}

/**
 * Peel complete sentences off the front of a buffer.
 *
 * Returns the sentences that are safe to speak now and whatever tail must
 * wait for more text. A boundary is only real if the next character is
 * whitespace and the run before it is not an abbreviation or a decimal —
 * splitting "version 3.5" into two utterances is instantly noticeable.
 */
export function takeSentences(buffer: string, flush = false, firstPhrase = false): { ready: string[]; rest: string } {
  const ready: string[] = [];
  let start = 0;
  let annotation = false;

  for (let i = 0; i < buffer.length; i++) {
    const ch = buffer[i];
    if (ch === '[') annotation = true;
    if (ch === ']') annotation = false;
    if (annotation && ch !== '\n') continue;
    if (ch === '\n') annotation = false;
    const isBreak = ch === '.' || ch === '!' || ch === '?' || ch === '…' || ch === '\n';
    if (!isBreak) continue;

    // Consume a run of terminators, e.g. "?!" or "...".
    let end = i;
    while (end + 1 < buffer.length && '.!?…'.includes(buffer[end + 1])) end++;

    const next = buffer[end + 1];
    if (ch !== '\n') {
      // Needs whitespace after it, unless we are flushing the tail.
      if (next === undefined && !flush) break;
      if (next !== undefined && !/\s/.test(next)) { i = end; continue; }
    }

    const candidate = buffer.slice(start, end + 1).trim();
    if (candidate && ABBREV.test(candidate)) { i = end; continue; }

    if (candidate) {
      // A fast provider may deliver a long first sentence in a single chunk.
      const openingCut = firstPhrase && !ready.length && candidate.length > FIRST_PHRASE_LIMIT
        ? phraseCut(candidate, FIRST_PHRASE_LIMIT) : -1;
      if (openingCut > 28) ready.push(candidate.slice(0, openingCut + 1).trim(), candidate.slice(openingCut + 1).trim());
      else ready.push(candidate);
    }
    start = end + 1;
    i = end;
  }

  let rest = buffer.slice(start);

  /* No punctuation in sight and the buffer is getting long: cut at the last
     clause or space so first audio arrives immediately rather than waiting. */
  if (!flush) {
    let opening = firstPhrase && !ready.length;
    while (rest.length > 28) {
      const limit = opening ? FIRST_PHRASE_LIMIT : FORCE_SPLIT_AT;
      if (!opening && rest.length <= limit) break;
      const cut = phraseCut(rest, limit);
      if (cut <= 28) break;
      ready.push(rest.slice(0, cut + 1).trim());
      rest = rest.slice(cut + 1);
      opening = false;
    }
  }

  if (flush) {
    const tail = rest.trim();
    if (tail) ready.push(tail);
    rest = '';
  }

  return { ready, rest };
}

/* ─── THE PIPELINE ────────────────────────────────────────────────── */

/**
 * One spoken sentence and when it is heard, so its words can be typed out in
 * step with the voice. Sent when its audio is first queued (with a length
 * estimated from the text), and again with the real length once the whole
 * sentence has been synthesised.
 */
export interface SpokenCaption {
  /** Which reply this belongs to — a new one starts on every begin() or stop(). */
  turn: number;
  /** Its place in that reply, from 0. */
  n: number;
  text: string;
  agent?: string;
  /** Wall-clock ms at which its audio starts. */
  at: number;
  /** How long it plays, in ms. */
  ms: number;
}

/** Roughly how long a sentence takes to say, before its audio is all in. */
const estimateMs = (text: string, speed = 1) => (text.length / 15) * 1000 / Math.max(0.5, speed);

export interface VoiceOutputOptions {
  voice?: string;
  dtype?: string;
  speed?: number;
  preferSystemVoice?: boolean;
  allowSystemFallback?: boolean;
  /** Called with each sentence as its audio is queued, for captions. */
  onSentence?: (text: string) => void;
  /** Each sentence with its timing, for captions typed in step with the voice. */
  onCaption?: (caption: SpokenCaption) => void;
  /** True while audio is playing or synthesis is in flight. */
  onSpeakingChange?: (speaking: boolean) => void;
  onError?: (err: Error) => void;
  onFallback?: (reason: string) => void;
}

export class VoiceOutput {
  private sink = new AudioSink();
  private buffer = '';
  private queue: { text: string; voice?: string; agent?: string }[] = [];
  private bufferVoice?: string;
  private draining = false;
  private closed = true;
  private inflight: AbortController | null = null;
  private cancelSystemSpeech: (() => void) | null = null;
  /**
   * Bumped by `stop()`. Every async step checks it before touching state, so
   * audio decoded for an abandoned turn can never reach the speakers — the
   * classic barge-in bug where the old answer resumes a beat later.
   */
  private generation = 0;
  private speakingFlag = false;
  /** Sentences captioned so far in this generation. */
  private captioned = 0;
  private started = false;
  private preferLocalVoice = false;
  private ackCache = new Map<string, { pcm: Float32Array; rate: number }[]>();
  private ackInflight = new Map<string, Promise<void>>();

  constructor(private opts: VoiceOutputOptions = {}) {
    void loadBundledWakeAudio().then(audio => {
      for (const [text, pcm] of audio) this.ackCache.set(`fp32|af_heart|1.16|${text}`, [{ pcm, rate: 24000 }]);
    });

    this.sink.onDrained = () => {
      if (!this.draining && !this.queue.length) this.setSpeaking(false);
    };
  }

  get analyser() { return this.sink.analyser; }
  get speaking() { return this.speakingFlag; }
  get busy() { return this.draining || this.sink.playing || this.speakingFlag; }
  /** How much audio is still scheduled — lets a caller wait out the tail. */
  get queuedSeconds() { return this.sink.queuedSeconds; }

  setVoice(voice?: string): void {
    this.opts.voice = voice || undefined;
  }

  setDtype(dtype?: string): void {
    this.opts.dtype = dtype || undefined;
    if (dtype === 'system') {
      this.opts.preferSystemVoice = true;
    } else if (dtype) {
      this.opts.preferSystemVoice = false;
    }
  }

  setSpeed(speed?: number): void {
    if (typeof speed === 'number' && Number.isFinite(speed)) {
      this.opts.speed = Math.max(0.7, Math.min(1.6, speed));
    }
  }

  private setSpeaking(next: boolean) {
    if (this.speakingFlag === next) return;
    this.speakingFlag = next;
    this.opts.onSpeakingChange?.(next);
  }

  /** Must be called from a user gesture once, or playback stays suspended. */
  async unlock(): Promise<void> {
    await this.sink.resume();
  }

  /** Begin a fresh utterance. Anything still playing is abandoned. */
  begin({ preferLocalVoice = false } = {}): void {
    this.stop();
    this.preferLocalVoice = preferLocalVoice || this.opts.preferSystemVoice === true;
    this.closed = false;
  }

  /**
   * Keep talking after what is already queued, without cutting it: a reply
   * that follows a quick "On it, boss" carries on from it.
   */
  carryOn(): void {
    this.closed = false;
  }

  /** Pre-synthesise predefined acknowledgment phrases into local Float32 PCM cache for 0ms playback. */
  async prewarmAcks(phrases: string[]): Promise<number> {
    let cached = 0;
    const dtypeTag = this.opts.dtype && this.opts.dtype !== 'system' ? this.opts.dtype : 'default';
    for (const raw of phrases) {
      const text = raw.trim();
      if (!text) continue;
      const key = `${dtypeTag}|${this.opts.voice ?? ''}|${(this.opts.speed ?? 1.15).toFixed(2)}|${text}`;
      if (this.ackCache.has(key)) { cached++; continue; }
      const existing = this.ackInflight.get(key);
      if (existing) { await existing.catch(() => {}); if (this.ackCache.has(key)) cached++; continue; }

      const job = (async () => {
        try {
          const chunks: { pcm: Float32Array; rate: number }[] = [];
          await streamTtsChunks({
            text,
            voice: this.opts.voice,
            speed: this.opts.speed,
            dtype: this.opts.dtype,
            signal: AbortSignal.timeout(35_000),
            onChunk: (pcm, rate) => chunks.push({ pcm, rate }),
          });
          if (chunks.length) this.ackCache.set(key, chunks);
        } catch {
          // Server not ready yet or offline; skipped cleanly.
        } finally {
          this.ackInflight.delete(key);
        }
      })();
      this.ackInflight.set(key, job);
      await job.catch(() => {});
      if (this.ackCache.has(key)) cached++;
    }
    return cached;
  }

  /**
   * Immediately play a pre-warmed acknowledgment phrase from memory while
   * keeping playback open for `carryOn()` + the streamed answer. Returns true
   * when cached audio was scheduled.
   */
  playPredefinedAck(phrase: string, { bundledFallback = false } = {}): boolean {
    const text = phrase.trim();
    if (!text) return false;
    const dtypeTag = this.opts.dtype && this.opts.dtype !== 'system' ? this.opts.dtype : 'default';
    const key = `${dtypeTag}|${this.opts.voice ?? ''}|${(this.opts.speed ?? 1.15).toFixed(2)}|${text}`;
    const chunks = this.ackCache.get(key) ?? (bundledFallback ? this.ackCache.get(`fp32|af_heart|1.16|${text}`) : undefined);
    if (!chunks?.length) {
      // Skip uncached filler synthesis so the actual reply speaks immediately without CPU backlog
      return false;
    }
    void this.sink.resume();

    const mine = this.generation;
    const n = this.captioned++;
    this.started = true;
    this.setSpeaking(true);
    let startsAt = 0;
    let heardMs = 0;
    for (const chunk of chunks) {
      const placed = this.sink.push(chunk.pcm, chunk.rate);
      if (placed) {
        heardMs += placed.ms;
        if (!startsAt) startsAt = placed.at;
      }
    }
    if (startsAt) {
      this.opts.onCaption?.({
        turn: mine,
        n,
        text,
        at: startsAt,
        ms: Math.max(heardMs, estimateMs(text, this.opts.speed)),
      });
    }
    this.opts.onSentence?.(text);
    return true;
  }

  /** Feed each new text fragment once, in order. */
  push(fragment: string): void {
    if (this.closed || !fragment) return;
    const review = reviewedSpeech(fragment);
    if (review) {
      const { ready } = takeSentences(this.buffer, true);
      this.queue.push(...ready.map(text => ({ text, voice: this.bufferVoice })));
      this.buffer = '';
      for (const part of review) {
        if (!part) continue;
        const voice = agentVoice(part.agent, part.agent === 'sakhi' ? 'af_heart' : this.opts.voice);
        this.queue.push(...takeSentences(part.text, true).ready.map(text => ({ text, voice, agent: part.agent })));
      }
      this.started = true;
      void this.drain();
      return;
    }
    if (!this.buffer) this.bufferVoice = this.opts.voice;
    this.buffer += fragment;
    const { ready, rest } = takeSentences(this.buffer, false, !this.started);
    this.buffer = rest;
    if (ready.length) {
      this.started = true;
      this.queue.push(...ready.map(text => ({ text, voice: this.bufferVoice })));
      void this.drain();
    }
  }

  /** No more text is coming; speak whatever is left. */
  finish(): void {
    if (this.closed) return;
    this.closed = true;
    const { ready } = takeSentences(this.buffer, true);
    this.buffer = '';
    if (ready.length) {
      this.queue.push(...ready.map(text => ({ text, voice: this.bufferVoice })));
      void this.drain();
    } else if (!this.draining && !this.sink.playing) {
      this.setSpeaking(false);
    }
  }

  /**
   * Barge-in. Cuts audio on the current sample and forgets the rest.
   *
   * Ordering matters: the generation is bumped first so that any handler
   * already scheduled sees a stale generation and does nothing.
   */
  stop(): void {
    this.generation++;
    this.captioned = 0;
    this.started = false;
    this.preferLocalVoice = false;
    this.closed = true;
    this.buffer = '';
    this.queue = [];
    this.draining = false;
    this.inflight?.abort();
    this.inflight = null;
    this.cancelSystemSpeech?.();
    this.cancelSystemSpeech = null;
    this.sink.stop();
    this.setSpeaking(false);
  }

  close(): void {
    this.stop();
    this.sink.close();
  }

  /** One sentence at a time, in order. Ordering is the whole contract. */
  private async drain(): Promise<void> {
    if (this.draining) return;
    this.draining = true;
    const mine = this.generation;

    try {
      while (this.queue.length) {
        if (this.generation !== mine) return;
        const sentence = this.queue.shift()!;
        const spoken = forSpeech(sentence.text);
        if (!spoken) continue;

        await this.synthesise(spoken, sentence.text, mine, sentence.voice, sentence.agent);
      }
    } finally {
      if (this.generation === mine) {
        this.draining = false;
        /* Nothing left to synthesise and nothing left playing: the utterance
           is genuinely over. When audio is still scheduled the sink's drain
           callback reports it instead. */
        if (!this.queue.length && !this.sink.playing) this.setSpeaking(false);
      }
    }
  }

  private async synthesise(text: string, caption: string, mine: number, voice?: string, agent?: string): Promise<void> {
    const systemVoice = this.preferLocalVoice ? localSpeechVoice() : undefined;
    if (systemVoice) {
      if (await this.speakWithSystemVoice(text, caption, mine, systemVoice, agent)) return;
      if (this.generation !== mine) return;
      this.preferLocalVoice = false;
    }
    const ac = new AbortController();
    this.inflight = ac;
    const localVoice = this.opts.allowSystemFallback === false ? undefined : localSpeechVoice();
    let firstAudioTimer: ReturnType<typeof setTimeout> | undefined;
    let timedOut = false;
    let receivedAudio = false;

    try {
      await this.sink.resume();
      if (this.generation !== mine) return;
      if (this.sink.analyser?.context.state === 'closed') {
        throw new Error('The selected audio output is closed.');
      }
      if (localVoice) {
        firstAudioTimer = setTimeout(() => {
          timedOut = true;
          ac.abort();
        }, this.sink.queuedSeconds * 1000 + FIRST_AUDIO_WAIT_MS);
      }
      let announced = false;
      /* When this sentence starts being heard, and how much of it is queued. */
      let startsAt = 0;
      let heardMs = 0;
      const n = this.captioned++;

      await streamTtsChunks({
        text,
        voice,
        speed: this.opts.speed,
        dtype: this.opts.dtype === 'system' ? undefined : this.opts.dtype,
        signal: AbortSignal.any([ac.signal, AbortSignal.timeout(60_000)]),
        onChunk: (pcm, rate) => {
          if (this.generation !== mine) return;
          const placed = this.sink.push(pcm, rate);
          if (placed) {
            clearTimeout(firstAudioTimer);
            receivedAudio = true;
            this.setSpeaking(true);
            heardMs += placed.ms;
            if (!startsAt) {
              startsAt = placed.at;
              this.opts.onCaption?.({ turn: mine, n, text: caption, agent, at: startsAt, ms: Math.max(heardMs, estimateMs(caption, this.opts.speed)) });
            }
          }
          if (!announced) { announced = true; this.opts.onSentence?.(caption); }
        },
      });
      /* All of it is in: now the length is known, not guessed. */
      if (startsAt && this.generation === mine) {
        this.opts.onCaption?.({ turn: mine, n, text: caption, agent, at: startsAt, ms: heardMs });
      }
      if (!receivedAudio && this.generation === mine) throw new Error('The speech engine returned no audio.');
    } catch (e) {
      if (this.generation !== mine || (ac.signal.aborted && !timedOut)) return;
      const fallback = localVoice ?? (this.opts.allowSystemFallback === false ? undefined : localSpeechVoice());
      if (!receivedAudio && fallback) {
        const reason = timedOut ? 'slow to start' : (e as Error)?.message || 'unavailable';
        this.opts.onFallback?.(`Using the system voice. ${reason.endsWith('.') ? reason : reason + '.'}`);
        if (this.sink.queuedSeconds > 0) await new Promise<void>(resolve => {
          const finish = () => { clearTimeout(timer); ac.signal.removeEventListener('abort', finish); resolve(); };
          const timer = setTimeout(finish, this.sink.queuedSeconds * 1000);
          if (!ac.signal.addEventListener) resolve();
          else if (!ac.signal.aborted) ac.signal.addEventListener('abort', finish, { once: true });
        });
        if (!await this.speakWithSystemVoice(text, caption, mine, fallback, agent) && this.generation === mine) {
          this.opts.onError?.(e as Error);
        }
      } else this.opts.onError?.(e as Error);
    } finally {
      clearTimeout(firstAudioTimer);
      if (this.inflight === ac) this.inflight = null;
    }
  }

  private async speakWithSystemVoice(text: string, caption: string, mine: number, voice: SpeechSynthesisVoice, agent?: string): Promise<boolean> {
    if (this.generation !== mine) return false;
    const spoken = withoutSpeechAnnotations(text).trim();
    if (!spoken) return true;
    return new Promise<boolean>((resolve) => {
      const utterance = new SpeechSynthesisUtterance(spoken);
      utterance.rate = this.opts.speed || 1;
      utterance.voice = voice;
      utterance.lang = voice.lang;
      const n = this.captioned++;
      let started = 0;
      let timer: ReturnType<typeof setTimeout>;
      const finish = () => {
        clearTimeout(timer);
        utterance.onstart = utterance.onend = utterance.onerror = null;
        if (this.cancelSystemSpeech === cancel) this.cancelSystemSpeech = null;
        if (started && this.generation === mine)
          this.opts.onCaption?.({ turn: mine, n, text: caption, agent, at: started, ms: Date.now() - started });
        resolve(started !== 0);
      };
      const cancel = () => { window.speechSynthesis.cancel(); finish(); };
      this.cancelSystemSpeech = cancel;
      utterance.onstart = () => {
        if (this.generation !== mine) { cancel(); return; }
        clearTimeout(timer);
        timer = setTimeout(cancel, 60_000);
        this.setSpeaking(true);
        started = Date.now();
        this.opts.onSentence?.(caption);
        this.opts.onCaption?.({ turn: mine, n, text: caption, agent, at: started, ms: estimateMs(caption, this.opts.speed) });
      };
      utterance.onend = finish;
      utterance.onerror = finish;
      timer = setTimeout(cancel, 4_000);
      try { window.speechSynthesis.speak(utterance); } catch { finish(); }
    });
  }
}

/** Stream PCM chunks via Electron IPC first (bypasses CORS/Origin), falling back to direct HTTP fetch. */
export async function streamTtsChunks({
  text,
  voice,
  speed,
  dtype,
  signal,
  onChunk,
}: {
  text: string;
  voice?: string;
  speed?: number;
  dtype?: string;
  signal: AbortSignal;
  onChunk: (pcm: Float32Array, rate: number, text: string) => void;
}): Promise<void> {
  const sakhiTts = (globalThis as {
    sakhi?: {
      tts?: {
        stream?: (
          opts: { text: string; voice?: string; speed?: number; dtype?: string },
          handlers: {
            onChunk?: (msg: { pcm?: string; rate?: number; text?: string }) => void;
            onDone?: () => void;
            onError?: (err: string) => void;
          },
        ) => () => void;
      };
    };
  }).sakhi?.tts;

  if (sakhiTts?.stream) {
    let gotAny = false;
    try {
      await new Promise<void>((resolve, reject) => {
        if (signal.aborted) { reject(new DOMException('Aborted', 'AbortError')); return; }
        let settled = false;
        const onAbort = () => {
          if (settled) return;
          settled = true;
          try { cancel?.(); } catch {}
          reject(new DOMException('Aborted', 'AbortError'));
        };
        signal.addEventListener('abort', onAbort, { once: true });
        const cancel = sakhiTts.stream!(
          { text, voice, speed, ...(dtype && dtype !== 'system' ? { dtype } : {}) },
          {
            onChunk: (msg) => {
              if (settled || !msg?.pcm || !msg?.rate) return;
              gotAny = true;
              onChunk(decodeInt16(msg.pcm), msg.rate, msg.text || '');
            },
            onDone: () => {
              if (settled) return;
              settled = true;
              signal.removeEventListener('abort', onAbort);
              resolve();
            },
            onError: (err) => {
              if (settled) return;
              settled = true;
              signal.removeEventListener('abort', onAbort);
              reject(new Error(err || 'TTS stream failed.'));
            },
          },
        );
      });
      return;
    } catch (err) {
      if (signal.aborted || gotAny) throw err;
      // Fall through to fetch() in case IPC was unavailable in a test/preview runtime
    }
  }

  const res = await fetch(`${apiBase()}/api/tts/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text,
      voice,
      speed,
      ...(dtype && dtype !== 'system' ? { dtype } : {}),
    }),
    signal,
  });

  if (!res.ok || !res.body) {
    throw new Error(`Speech synthesis failed (${res.status}).`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let pending = '';

  const drain = (raw: string) => {
    for (const line of raw.split('\n')) {
      if (!line.trim()) continue;
      let msg: { pcm?: string; rate?: number; text?: string; done?: boolean; error?: string };
      try { msg = JSON.parse(line); } catch { continue; }
      if (msg.error) throw new Error(msg.error);
      if (msg.done || !msg.pcm || !msg.rate) continue;
      onChunk(decodeInt16(msg.pcm), msg.rate, msg.text || '');
    }
  };

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (signal.aborted) { void reader.cancel().catch(() => {}); return; }
    pending += decoder.decode(value, { stream: true });
    const cut = pending.lastIndexOf('\n');
    if (cut < 0) continue;
    drain(pending.slice(0, cut));
    pending = pending.slice(cut + 1);
  }
  pending += decoder.decode();
  if (pending.trim() && !signal.aborted) drain(pending);
}

/** base64 little-endian int16 back to the float samples Web Audio wants. */
function decodeInt16(b64: string): Float32Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);

  const view = new DataView(bytes.buffer);
  const out = new Float32Array(bytes.length >> 1);
  for (let i = 0; i < out.length; i++) out[i] = view.getInt16(i * 2, true) / 32768;
  return out;
}
