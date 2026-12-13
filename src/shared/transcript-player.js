import { AudioSink, streamTtsChunks } from '../voice/output';
import { WaveTimeline } from './wave-timeline.js';
import './transcript-player.css';

export function plainSpoken(text) {
  return String(text || '')
    .replace(/\x60{3}[\s\S]*?\x60{3}|<svg[\s\S]*?<\/svg>|!\[[^\]]*\]\([^)]*\)/gi, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s*(?:#{1,6}|[-*+]|>)\s*/gm, '')
    .replace(/^\s*\|?[\s:|-]+\|[\s:|-]*$/gm, ' ')
    .replace(/[|\x60*_~]/g, '')
    .replace(/\s+/g, ' ').trim();
}

function voiceSettings() {
  try {
    const { ttsVoice, ttsSpeed, ttsDtype } = JSON.parse(localStorage.getItem('sakhi_island_settings_v5') || '{}');
    return { voice: ttsVoice, speed: ttsSpeed, dtype: ttsDtype === 'system' ? undefined : ttsDtype };
  } catch { return {}; }
}

async function synthesize(text, signal, onChunk) {
  for (const piece of text.match(/.{1,3000}(?:\s|$)|.{1,3000}/g) || []) {
    await streamTtsChunks({ text: piece.trim(), ...voiceSettings(),
      signal: AbortSignal.any([signal, AbortSignal.timeout(90_000)]),
      onChunk: (pcm, rate, words) => onChunk({ pcm, rate, text: words }) });
  }
}

let activePlayer;

export function mountTranscriptPlayer(host, { onDismiss } = {}) {
  host.classList.add('sakhi-transcript');
  host.setAttribute('role', 'region');
  host.setAttribute('aria-label', 'Transcript playback');
  host.innerHTML = '<div class="transcript-heading"><span>Transcript</span><button type="button" aria-label="Close transcript">×</button></div>'
    + '<p class="transcript-status" role="status"></p><p class="transcript-words"></p>'
    + '<div class="transcript-timeline"><div class="wt-track" role="slider" tabindex="0" aria-label="Playback position" aria-valuemin="0" aria-valuemax="0" aria-valuenow="0"></div>'
    + '<div class="transcript-times"><span class="t0">0:00</span><span class="t1">0:00</span></div></div>'
    + '<button class="transcript-play" type="button">Play</button>';
  const audio = new AudioSink();
  const status = host.querySelector('.transcript-status');
  const textView = host.querySelector('.transcript-words');
  const control = host.querySelector('.transcript-play');
  const progress = host.querySelector('.transcript-timeline');
  const track = progress.querySelector('.wt-track');
  const timeline = new WaveTimeline(progress, { onSeek: seek });
  let request;
  let sourceText;
  let chunks = [];
  let words = [];
  let wordIndex = -1;
  let duration = 0;
  let time = 0;
  let scheduled = 0;
  let cursor = 0;
  let playing = false;
  let generating = false;
  let playbackGeneration = 0;
  let frame = 0;

  function playbackTime() {
    return Math.max(time, scheduled - audio.queuedSeconds);
  }

  function sync() {
    cancelAnimationFrame(frame);
    if (playing) {
      time = playbackTime();
      while (cursor < chunks.length && audio.queuedSeconds < 1.5) {
        const { pcm, start, end, rate } = chunks[cursor++];
        if (end <= time) continue;
        audio.push(pcm.subarray(Math.max(0, Math.floor((time - start) * rate))), rate);
        scheduled = end;
      }
      if (!generating && cursor === chunks.length && !audio.playing) playing = false;
    }
    timeline.set({ pos: time, dur: duration });
    track.setAttribute('aria-valuenow', String(Math.round(time)));
    track.setAttribute('aria-valuemax', String(Math.round(duration)));
    control.textContent = playing ? 'Pause' : duration ? 'Play' : generating ? 'Play' : 'Retry';
    let next = wordIndex;
    while (next >= 0 && words[next].at > time) next--;
    while (next + 1 < words.length && words[next + 1].at <= time) next++;
    if (next !== wordIndex) {
      for (let i = Math.max(0, Math.min(next, wordIndex)); i <= Math.max(next, wordIndex); i++) {
        words[i].node.dataset.spoken = String(i < next);
        words[i].node.dataset.current = String(i === next);
      }
      wordIndex = next;
      if (next >= 0) {
        const word = words[next].node.getBoundingClientRect();
        const view = textView.getBoundingClientRect();
        if (word.bottom > view.bottom) textView.scrollTop += word.bottom - view.bottom;
        else if (word.top < view.top) textView.scrollTop += word.top - view.top;
      }
    }
    if (playing && audio.playing) frame = requestAnimationFrame(sync);
  }

  function seek(next) {
    audio.stop();
    scheduled = time = Math.max(0, Math.min(duration, next));
    const index = chunks.findIndex(chunk => chunk.end > time);
    cursor = index === -1 ? chunks.length : index;
    sync();
  }

  function close() {
    if (activePlayer === dismiss) activePlayer = undefined;
    request?.abort();
    request = undefined;
    ++playbackGeneration;
    audio.close();
    playing = generating = false;
    time = duration = scheduled = cursor = 0;
    chunks = [];
    cancelAnimationFrame(frame);
    host.hidden = true;
    words = [];
    wordIndex = -1;
    textView.replaceChildren();
  }

  function dismiss() {
    close();
    onDismiss?.();
  }

  async function open(text) {
    close();
    activePlayer?.();
    activePlayer = dismiss;
    sourceText = plainSpoken(text);
    host.hidden = false;
    control.disabled = true;
    control.textContent = 'Play';
    progress.hidden = true;
    status.textContent = sourceText ? 'Preparing Kokoro audio…' : 'There is no text to read.';
    if (!sourceText) return;
    const controller = request = new AbortController();
    const outputReady = audio.resume();
    generating = playing = true;
    try {
      await outputReady;
      await synthesize(sourceText, controller.signal, chunk => {
        if (controller !== request) return;
        const start = duration;
        const seconds = chunk.pcm.length / chunk.rate;
        duration += seconds;
        chunks.push({ ...chunk, start, end: duration });
        const tokens = chunk.text.match(/\S+/g) || [];
        const total = tokens.reduce((sum, token) => sum + token.length + 1, 0) || 1;
        let offset = 0;
        for (const token of tokens) {
          const node = document.createElement('span');
          node.textContent = token + ' ';
          words.push({ node, at: start + seconds * offset / total });
          textView.append(node);
          offset += token.length + 1;
        }
        status.textContent = '';
        control.disabled = false;
        progress.hidden = false;
        sync();
      });
      if (!duration) throw new Error('Kokoro returned no audio.');
    } catch (error) {
      if (controller !== request) return;
      status.textContent = error.message;
      control.disabled = false;
    } finally {
      if (controller === request) {
        generating = false;
        sync();
      }
    }
  }

  audio.onDrained = sync;
  host.querySelector('.transcript-heading button').onclick = dismiss;
  control.onclick = () => {
    if (!duration) { void open(sourceText); return; }
    const generation = ++playbackGeneration;
    if (playing) {
      playing = false;
      seek(playbackTime());
    } else {
      void audio.resume().then(() => {
        if (generation !== playbackGeneration) return;
        playing = true;
        seek(time >= duration ? 0 : time);
      });
    }
  };
  track.onkeydown = event => {
    if (!duration || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    const target = event.key === 'Home' ? 0 : event.key === 'End' ? duration
      : time + (event.key === 'ArrowLeft' ? -5 : 5);
    seek(target);
  };
  return { open, close, destroy() { close(); timeline.destroy(); } };
}
