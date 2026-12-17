import { SAMPLE_RATE, transcribe } from '../speech';

function duration(value: unknown, fallback: number, min: number, max: number) {
  const configured = Number(value);
  return Number.isFinite(configured) && configured >= min && configured <= max ? configured : fallback;
}

const env = import.meta.env as unknown as Record<string, string | undefined>;
export const MAX_UTTERANCE_MS = duration(env.VITE_VOICE_MAX_UTTERANCE_MS, 25_000, 5000, 30_000);
export const VOICE_SPEECH_START_MS = duration(env.VITE_VOICE_SPEECH_START_MS, 180, 64, 500);
export const voiceSilenceMs = (fallback: number) => duration(env.VITE_VOICE_SILENCE_MS, fallback, 300, 2000);
const windowMs = duration(env.VITE_VOICE_PREVIEW_WINDOW_MS, 6000, 2000, 12000);
const overlapMs = duration(env.VITE_VOICE_PREVIEW_OVERLAP_MS, 2000, 250, windowMs - 500);
const intervalMs = duration(env.VITE_VOICE_PREVIEW_INTERVAL_MS, 2400, 1000, 6000);
const samples = (ms: number) => Math.round(ms * SAMPLE_RATE / 1000);

function compare(word: string) {
  return word.toLowerCase().replace(/^\p{P}+|\p{P}+$/gu, '');
}

/** Preview captions never authorize or dispatch an action. The final decode owns that decision. */
export class TranscriptPreview {
  private request: AbortController | undefined;
  private lastEnd = 0;
  private previous: string[] = [];
  private previousStart = 0;
  private committed: string[] = [];
  private unavailable = false;

  constructor(private readonly show: (text: string) => void) {}

  push(total: number, getTail: (count: number) => Float32Array) {
    if (this.request || this.unavailable || total < samples(intervalMs)) return;
    const available = total - this.lastEnd;
    if (available < samples(intervalMs)) return;
    const count = Math.min(total, samples(windowMs));
    const start = Math.max(0, total - count);
    if (start && this.previous.length && available < samples(windowMs - overlapMs)) return;
    const request = this.request = new AbortController();
    this.lastEnd = total;
    void transcribe(getTail(count), 'whisper-local', request.signal, { purpose: 'partial' }).then(result => {
      if (this.request !== request || !result?.text) return;
      const words = result.text.split(/\s+/);
      if (start === this.previousStart) {
        let common = 0;
        while (common < words.length && common < this.previous.length
          && compare(words[common]) === compare(this.previous[common])) common++;
        this.show([...this.committed, ...(common ? words.slice(0, common) : words)].join(' '));
      } else {
        let overlap = Math.min(words.length, this.previous.length);
        while (overlap && !words.slice(0, overlap).every((word, index) =>
          compare(word) === compare(this.previous[this.previous.length - overlap + index]))) overlap--;
        // Without a shared boundary, show the fresh candidate and let the final decode settle it.
        this.committed = overlap ? [...this.committed, ...this.previous.slice(0, -overlap)] : [];
        this.show([...this.committed, ...words].join(' '));
      }
      this.previous = words;
      this.previousStart = start;
    }).catch(() => {
      if (this.request === request) this.unavailable = true;
    }).finally(() => {
      if (this.request === request) this.request = undefined;
    });
  }

  cancelPending() {
    this.request?.abort();
    this.request = undefined;
  }

  reset() {
    this.cancelPending();
    this.lastEnd = 0;
    this.previous = [];
    this.previousStart = 0;
    this.committed = [];
    this.show('');
  }
}
