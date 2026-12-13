// src/widget/kokoro-client.js — Shared Kokoro streaming TTS wrapper for Island & Side Chat
import { VoiceOutput } from '../voice/output';

let sharedTts = null;
let sharedStateHandler = null;
let warmDone = false;

export function getSavedTtsSettings() {
  try {
    const raw = JSON.parse(localStorage.getItem('sakhi_island_settings_v5') || '{}');
    return {
      voice: raw.ttsVoice || 'af_heart',
      speed: Number(raw.ttsSpeed) || 1.05,
      dtype: raw.ttsDtype || 'system',
      muted: raw.speakReplies === false,
    };
  } catch {
    return { voice: 'af_heart', speed: 1.05, dtype: 'system', muted: false };
  }
}

export function createKokoroSpeaker({ onStateChange, onError } = {}) {
  if (!sharedTts) {
    const cfg = getSavedTtsSettings();
    sharedTts = new VoiceOutput({
      voice: cfg.voice,
      speed: cfg.speed,
      dtype: cfg.dtype,
      preferSystemVoice: cfg.dtype === 'system',
      onSpeakingChange: (speaking) => {
        try { sharedStateHandler?.(speaking); } catch {}
      },
      onError,
    });
  }
  if (onStateChange) sharedStateHandler = onStateChange;

  const syncSettings = () => {
    const cfg = getSavedTtsSettings();
    sharedTts.setVoice(cfg.voice);
    sharedTts.setSpeed(cfg.speed);
    sharedTts.setDtype(cfg.dtype);
    return cfg;
  };

  const warmup = async (acks = ['Yes, boss.', 'Right on it, boss.', 'On it, boss.', 'Got it, boss.', 'Done, boss.']) => {
    const cfg = syncSettings();
    if (cfg.dtype !== 'system' && !warmDone) {
      warmDone = true;
      void sharedTts.prewarmAcks(acks).then(count => { warmDone = count > 0; }).catch(() => { warmDone = false; });
    }
    return cfg;
  };

  const unlock = () => { void sharedTts.unlock().catch(() => {}); };
  let speakingTurn = false;
  const begin = (force = false) => {
    const cfg = syncSettings();
    speakingTurn = force || !cfg.muted;
    if (!speakingTurn) return;
    unlock();
    sharedTts.begin();
  };
  const push = chunk => { if (speakingTurn) sharedTts.push(chunk); };
  const finish = (text, streamed = '') => {
    if (!speakingTurn) return;
    if (text?.startsWith(streamed)) push(text.slice(streamed.length));
    sharedTts.finish();
  };
  const speak = text => {
    if (!String(text || '').trim()) return false;
    begin(true);
    finish(text);
    return true;
  };

  const stop = () => {
    speakingTurn = false;
    sharedTts?.stop();
  };

  const isSpeaking = () => Boolean(sharedTts?.speaking);

  return { instance: sharedTts, syncSettings, warmup, unlock, begin, push, finish, speak, stop, isSpeaking };
}
