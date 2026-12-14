// src/widget/wispr-flow.js — Normal Wispr Flow Dictation Bar & Live Meeting/Video Note-Taking Panel
import { icon } from '../shared/icons.js';
import { PcmRecorder } from '../speech.ts';
import { transcribePcm16k, hasSpeechEnergy } from './wake-word.js';
import { CODE_LANGUAGES, checkDictatedCode, formatDictatedCode, formatDictatedText, formatFocusedNotes, formatNotesText } from './wispr-formatter.js';

const FORMAT_KEY = 'sakhi.dictation.format';
const FORMATS = ['english', 'code'];

let barRoot = null;
let draggingDock = false;
let dockAnchor = null;
let notesWindowExpanded = false;
let domRefs = null;
let wisprState = {
  open: false,
  hovered: false,
  listening: false,
  paused: false,
  transcribing: false,
  text: '',
  continueFrom: '',
  statusBadge: '',
  insertedIntoApp: false,
  showPopup: false,
  activeTab: 'text', // 'text' | 'notes'
  notesEnabled: false,
  notesListening: false,
  notesFinishing: false,
  notesText: '',
  keyPoints: '',
  notesView: 'transcript',
  notesRaw: '',
  notesStatus: '',
  notesTitle: 'Meeting & Video Notes',
  notesStartedAt: 0,
  hotkey: 'CapsLock',
  triggerMode: 'long_press',
  dictationMode: 'flow',
  format: 'english',
  language: 'java',
  error: '',
  hadInputFocus: false,
  startedAt: 0
};

let onStateChangeCb = null;
let recorder = null;
let pausedChunks = [];
let pausedElapsedMs = 0;
let captureId = 0;
let statusClearTimer = null;
let hoverLeaveTimer = null;
let meterRafId = 0;
let lastMeterTick = 0;
let smoothRms = 0;
let finalAbort = null;
let isWisprWin = false;
let lastRegion = '';
let wisprHitRects = [];
let lastWisprMouseInput;
let lastBarKey = '';
let wisprBackdrop = null;
let glassPanelOpen = false;

// System / video loopback capture state for meeting & YouTube note-taking
let notesSession = null;
let notesGeneration = 0;
let notesTimerId = null;

function speechText(text) {
  return String(text || '')
    .replace(/[\[(]\s*(?:drum\s*roll|music(?:\s+playing)?|applause|laughter|silence|(?:background\s+)?noise|inaudible|no\s+speech|blank_audio)\s*[\])]/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function resolveApiBase() {
  if (typeof window !== 'undefined') {
    if (window.__SAKHI_API_BASE__) return String(window.__SAKHI_API_BASE__).replace(/\/$/, '');
    const host = window.location.hostname;
    if (host && host !== 'localhost' && host !== '127.0.0.1') return `http://${host}:3007`;
  }
  return 'http://127.0.0.1:3007';
}

function formatHotkeyLabel(hotkey) {
  return String(hotkey || 'CapsLock')
    .split('+')
    .map(p => ({
      capslock: 'Caps Lock',
      control: 'Ctrl',
      ctrl: 'Ctrl',
      super: 'Win',
      meta: 'Win',
      command: 'Win',
      option: 'Alt',
      backquote: '`',
      space: 'Space',
    })[p.trim().toLowerCase()] || p.trim())
    .filter(Boolean)
    .join(' + ');
}

function formatTriggerModeLabel(mode) {
  if (mode === 'long_press') return 'Long press';
  if (mode === 'double_tap') return 'Double press';
  return '';
}

function formatElapsed(ms) {
  const sec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(sec / 60);
  const s = String(sec % 60).padStart(2, '0');
  return `${m}:${s}`;
}

function normalizePcm16k(pcm, targetPeak = 0.45, maxGain = 14) {
  if (!pcm || !pcm.length) return pcm;
  let peak = 0;
  for (let i = 0; i < pcm.length; i++) {
    const a = Math.abs(pcm[i]);
    if (a > peak) peak = a;
  }
  if (peak < 0.0005 || peak >= targetPeak) return pcm;
  const gain = Math.min(maxGain, targetPeak / peak);
  const out = new Float32Array(pcm.length);
  for (let i = 0; i < pcm.length; i++) {
    const v = pcm[i] * gain;
    out[i] = v > 1 ? 1 : (v < -1 ? -1 : v);
  }
  return out;
}

function trimSilence16k(pcm, threshold = 0.0015) {
  if (!pcm || pcm.length < 3200) return pcm;
  const frame = 320; // 20ms at 16k
  let first = -1;
  let last = -1;
  for (let i = 0; i < pcm.length; i += frame) {
    const end = Math.min(pcm.length, i + frame);
    let sum = 0;
    for (let j = i; j < end; j++) sum += pcm[j] * pcm[j];
    if (Math.sqrt(sum / Math.max(1, end - i)) > threshold) {
      if (first < 0) first = i;
      last = end;
    }
  }
  if (first < 0) return pcm;
  const start = Math.max(0, first - 2240); // 140ms lead
  const end = Math.min(pcm.length, Math.max(last + 2560, start + 4800));
  return pcm.slice(start, end);
}

function syncWisprRegion() {
  if (!isWisprWin || !domRefs) return;
  const rects = [];
  const hits = [];
  const pushRect = (list, r, pad) => {
    if (!r || r.right <= r.left || r.bottom <= r.top) return;
    const x = Math.max(0, Math.floor(r.left - pad));
    const y = Math.max(0, Math.floor(r.top - pad));
    const right = Math.min(innerWidth, Math.ceil(r.right + pad));
    const bottom = Math.min(innerHeight, Math.ceil(r.bottom + pad));
    const width = right - x;
    const height = bottom - y;
    if (width > 0 && height > 0) list.push({ x, y, width, height });
  };
  const addRect = (bounds, hitPad, paintPad) => {
    pushRect(hits, bounds, hitPad);
    pushRect(rects, bounds, paintPad);
  };

  if (draggingDock) {
    rects.push({ x: 0, y: 0, width: innerWidth, height: innerHeight });
    hits.push(rects[0]);
  } else if (wisprState.open) {
    const sidebarRect = domRefs.sidebar.getBoundingClientRect();
    const expanded = domRefs.sidebar.classList.contains('is-expanded');
    const trayVisible = domRefs.tray.classList.contains('is-visible');
    const eqVisible = expanded && !wisprState.listening && !wisprState.transcribing && domRefs.eqWrap;
    const eqRect = eqVisible ? domRefs.eqWrap.getBoundingClientRect() : null;

    if (trayVisible) {
      const trayRect = domRefs.tray.getBoundingClientRect();
      const hasSidebar = sidebarRect.width > 0 && sidebarRect.height > 0;
      addRect({
        left: hasSidebar ? Math.min(trayRect.left, sidebarRect.left) : trayRect.left,
        top: hasSidebar ? Math.min(trayRect.top, sidebarRect.top) : trayRect.top,
        right: hasSidebar ? Math.max(trayRect.right, sidebarRect.right) : trayRect.right,
        bottom: Math.max(trayRect.bottom, hasSidebar ? sidebarRect.bottom : 0, eqRect ? eqRect.bottom : 0)
      }, 7, 26);
    } else if (expanded) {
      addRect({
        left: sidebarRect.left,
        top: sidebarRect.top,
        right: sidebarRect.right,
        bottom: Math.max(sidebarRect.bottom, eqRect ? eqRect.bottom : sidebarRect.bottom)
      }, 6, 24);
    } else {
      // Idle collapsed vertical edge handle
      addRect({
        left: sidebarRect.left,
        top: sidebarRect.top,
        right: sidebarRect.right,
        bottom: sidebarRect.bottom
      }, 6, 16);
    }

    if (!domRefs.popup.hidden) {
      // Use getBoundingClientRect() so CSS `translate: 0 -50%` is respected and the top of the card is never clipped
      addRect(domRefs.popup.getBoundingClientRect(), 1, 48);
    }
  }

  const key = JSON.stringify([rects, hits]);
  if (key === lastRegion) return;
  lastRegion = key;
  wisprHitRects = hits;
  lastWisprMouseInput = undefined;
  window.sakhi?.win?.setWisprRegion?.(rects, hits);
}

function reportWisprMouseInput(event) {
  const hit = draggingDock || Boolean(event && wisprHitRects.some(({ x, y, width, height }) =>
    event.clientX >= x && event.clientX < x + width && event.clientY >= y && event.clientY < y + height));
  if (hit === lastWisprMouseInput) return;
  lastWisprMouseInput = hit;
  window.sakhi?.win?.setWisprMouseInput?.(hit);
}

export function getWisprState() {
  return { ...wisprState };
}

export function isWisprOpen() {
  return Boolean(wisprState.open);
}

export function setWisprHotkeyDisplay(hotkey, triggerMode) {
  wisprState.hotkey = String(hotkey || 'CapsLock');
  if (triggerMode === 'normal' || triggerMode === 'double_tap' || triggerMode === 'long_press') {
    wisprState.triggerMode = triggerMode;
  }
  syncDom();
}

export function setWisprDictationMode(mode) {
  wisprState.dictationMode = mode === 'pro' ? 'pro' : 'flow';
  syncDom();
}

function syncWisprShortcutFromStorage() {
  try {
    const raw = localStorage.getItem('sakhi_island_settings_v5');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.dictationHotkey) wisprState.hotkey = String(parsed.dictationHotkey);
      if (parsed?.dictationTriggerMode === 'normal' || parsed?.dictationTriggerMode === 'double_tap' || parsed?.dictationTriggerMode === 'long_press') {
        wisprState.triggerMode = parsed.dictationTriggerMode;
      }
    }
  } catch {}
}

function applyWisprTheme() {
  if (typeof document === 'undefined' || !isWisprWin) return;
  const html = document.documentElement;
  html.setAttribute('data-app-theme', 'dark');
  html.setAttribute('data-theme', 'dark');
  html.setAttribute('data-glass-theme', 'dark');
  html.style.colorScheme = 'dark';
}

function positionWisprPopup() {
  if (!domRefs?.popup || !domRefs?.dock || domRefs.popup.hidden) return;
  if (barRoot?.classList.contains('notes-open')) {
    domRefs.popup.style.removeProperty('--mode-left');
    domRefs.popup.style.removeProperty('--mode-top');
    return;
  }
  const dock = domRefs.dock.getBoundingClientRect();
  const box = domRefs.popup.getBoundingClientRect();
  if (!box.width || !box.height) return;
  const curDock = barRoot?.dataset?.dock || 'right';
  const margin = 12;
  const onLeft = curDock === 'left' || curDock === 'top-left' || curDock === 'bottom-left';
  const left = onLeft ? dock.right + margin : dock.left - box.width - margin;
  const clampedLeft = Math.max(margin, Math.min(innerWidth - box.width - margin, Math.round(left)));
  const rawTop = curDock.startsWith('bottom')
    ? dock.bottom - box.height
    : curDock.startsWith('top')
      ? dock.top
      : dock.top + (dock.height - box.height) / 2;

  domRefs.popup.style.setProperty('--mode-left', `${clampedLeft}px`);
  domRefs.popup.style.setProperty('--mode-top', `${Math.max(margin, Math.min(innerHeight - box.height - margin, Math.round(rawTop)))}px`);
}

function syncWisprGlass() {
  // Wispr Flow strictly uses full Dark Theme ONLY (zero glassmorphism / zero desktop blur)
  applyWisprTheme();
  if (domRefs?.popup) {
    domRefs.popup.classList.remove('has-desktop-glass');
    const stale = domRefs.popup.querySelector(':scope > .wispr-desktop-glass');
    if (stale) stale.remove();
  }
  wisprBackdrop = null;
  glassPanelOpen = false;
}

export function initWisprFlow({ onChange, hotkey = 'CapsLock', triggerMode = 'long_press', dictationMode = 'flow', dedicatedWindow = false } = {}) {
  onStateChangeCb = onChange || null;
  isWisprWin = Boolean(dedicatedWindow);
  applyWisprTheme();
  wisprState.hotkey = hotkey;
  if (triggerMode === 'normal' || triggerMode === 'double_tap' || triggerMode === 'long_press') {
    wisprState.triggerMode = triggerMode;
  }
  syncWisprShortcutFromStorage();
  wisprState.dictationMode = dictationMode === 'pro' ? 'pro' : 'flow';
  try {
    const saved = JSON.parse(localStorage.getItem(FORMAT_KEY));
    if (FORMATS.includes(saved?.format)) wisprState.format = saved.format;
    if (CODE_LANGUAGES.some(([id]) => id === saved?.language)) wisprState.language = saved.language;
  } catch {}

  if (typeof window !== 'undefined') {
    window.addEventListener('storage', (ev) => {
      if (ev.key === 'sakhi_island_settings_v5') {
        syncWisprShortcutFromStorage();
        syncDom();
      }
    });
    window.sakhi?.sys?.shortcutConfigs?.().then((cfgs) => {
      const d = cfgs?.dictation;
      let changed = false;
      if (d?.accelerator && d.accelerator !== wisprState.hotkey) {
        wisprState.hotkey = d.accelerator;
        changed = true;
      }
      if (d?.mode && ['normal', 'double_tap', 'long_press'].includes(d.mode) && d.mode !== wisprState.triggerMode) {
        wisprState.triggerMode = d.mode;
        changed = true;
      }
      if (changed) syncDom();
    }).catch(() => {});
    if (isWisprWin) {
      window.addEventListener('resize', () => {
        positionWisprPopup();
        syncWisprRegion();
      }, { passive: true });
      window.sakhi?.win?.onWisprAppearance?.(() => {
        applyWisprTheme();
      });
      window.sakhi?.app?.onWisprEnabledChanged?.(toggleWisprOpen);
      window.sakhi?.app?.onDictationModeChanged?.(setWisprDictationMode);
      window.sakhi?.sys?.getDictationHotkey?.().then((acc) => {
        if (acc) {
          wisprState.hotkey = acc;
          syncDom();
        }
      }).catch(() => {});
    }

    window.sakhi?.app?.onDictationHotkeyChanged?.((acc, trigMode) => {
      let changed = false;
      if (acc) {
        wisprState.hotkey = acc;
        changed = true;
      }
      if (trigMode === 'normal' || trigMode === 'double_tap' || trigMode === 'long_press') {
        wisprState.triggerMode = trigMode;
        changed = true;
      }
      if (changed) syncDom();
    });

    window.sakhi?.app?.onDictationStart?.((payload = {}) => {
      wisprState.hadInputFocus = Boolean(payload?.hadInputFocus);
      if (!wisprState.open) wisprState.open = true;
      if (!wisprState.listening && !wisprState.transcribing) {
        void startListeningInternal();
      }
    });

    window.sakhi?.app?.onDictationStop?.((cancel) => {
      if (wisprState.listening) {
        void stopListeningInternal({ submit: !cancel });
      }
    });

    window.sakhi?.app?.onDictationToggle?.(() => {
      void toggleWisprListening();
    });

    window.__sakhiToggleWisprBar = toggleWisprOpen;
    window.__sakhiToggleWisprListen = toggleWisprListening;
  }
}

export function toggleWisprOpen(forceOpen) {
  const next = typeof forceOpen === 'boolean' ? forceOpen : !wisprState.open;
  wisprState.open = next;
  if (!next) {
    void stopListeningInternal({ submit: false });
    if (wisprState.notesEnabled) {
      void stopNoteTaking({ autoSave: true });
    }
    wisprState.showPopup = false;
    clearTimeout(hoverLeaveTimer);
    wisprState.hovered = false;
    if (isWisprWin) window.sakhi?.win?.setWisprFocusable?.(false);
  }
  syncDom();
  onStateChangeCb?.(getWisprState());
  return next;
}

function mergePcmArrays(chunks) {
  const valid = chunks.filter(c => c && c.length > 0);
  if (!valid.length) return new Float32Array();
  if (valid.length === 1) return valid[0];
  let total = 0;
  for (const c of valid) total += c.length;
  const out = new Float32Array(total);
  let offset = 0;
  for (const c of valid) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

export async function toggleWisprPause() {
  if (!wisprState.listening) return false;
  if (!wisprState.paused) {
    const chunk = recorder?.stop?.();
    recorder = null;
    if (chunk && chunk.length) pausedChunks.push(chunk);
    pausedElapsedMs += Math.max(0, Date.now() - wisprState.startedAt);
    wisprState.paused = true;
    stopMeterLoop();
    syncDom();
    onStateChangeCb?.(getWisprState());
    return true;
  }

  const nextRec = recorder = new PcmRecorder();
  try {
    await nextRec.start();
    wisprState.paused = false;
    wisprState.startedAt = Date.now();
    syncDom();
    startMeterLoop();
    onStateChangeCb?.(getWisprState());
    return false;
  } catch {
    recorder = null;
    wisprState.paused = true;
    wisprState.error = 'Could not resume microphone.';
    syncDom();
    return true;
  }
}

export async function toggleWisprListening(opts = {}) {
  if (wisprState.transcribing) return;
  if (!wisprState.open) {
    wisprState.open = true;
  }
  if (wisprState.listening) {
    await stopListeningInternal({ submit: true });
  } else {
    wisprState.continueFrom = opts.continueExisting ? String(wisprState.text || '').trimEnd() : '';
    if (typeof opts.hadInputFocus === 'boolean') {
      wisprState.hadInputFocus = opts.hadInputFocus;
    } else if (window.sakhi?.sys?.checkInputFocus) {
      try {
        const foc = await window.sakhi.sys.checkInputFocus();
        wisprState.hadInputFocus = Boolean(foc?.focused);
      } catch {
        wisprState.hadInputFocus = false;
      }
    }
    await startListeningInternal();
  }
  syncDom();
  onStateChangeCb?.(getWisprState());
}

function stopMeterLoop() {
  if (meterRafId) {
    cancelAnimationFrame(meterRafId);
    meterRafId = 0;
  }
  smoothRms = 0;
  if (domRefs?.eqBars) {
    domRefs.eqBars.forEach(bar => bar.style.removeProperty('transform'));
  }
}

function startMeterLoop() {
  if (meterRafId) return;
  const weights = [0.34, 0.54, 0.78, 0.94, 1, 0.94, 0.78, 0.54, 0.34];
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const tick = (now) => {
    meterRafId = 0;
    if (!wisprState.listening || wisprState.paused) {
      stopMeterLoop();
      return;
    }
    if (now - lastMeterTick >= 48) {
      lastMeterTick = now;
      const samples = recorder?.tail(512);
      let energy = 0;
      for (const sample of samples ?? []) energy += sample * sample;
      const rms = samples?.length ? Math.sqrt(energy / samples.length) : 0;
      smoothRms += (rms - smoothRms) * 0.42;
      const lvl = Math.min(1, Math.max(0, smoothRms * 7.5));
      if (!motion.matches && domRefs?.eqBars) {
        const t = now * 0.008;
        domRefs.eqBars.forEach((b, idx) => {
          const w = weights[idx % weights.length];
          const wave = 0.72 + 0.28 * Math.sin(t + idx * 1.15);
          b.style.transform = `scaleY(${0.18 + lvl * 0.82 * w * wave})`;
        });
      }
      if (domRefs?.trayTitle && wisprState.listening) {
        const totalMs = pausedElapsedMs + Math.max(0, Date.now() - wisprState.startedAt);
        domRefs.trayTitle.textContent = formatElapsed(totalMs);
      }
    }
    meterRafId = requestAnimationFrame(tick);
  };
  meterRafId = requestAnimationFrame(tick);
}

async function startListeningInternal() {
  if (!wisprState.open || wisprState.listening || wisprState.transcribing) return;
  const id = ++captureId;
  if (wisprState.dictationMode === 'pro') {
    void fetch(`${resolveApiBase()}/api/speech/preload?engine=parakeet-local`, {
      method: 'POST', signal: AbortSignal.timeout(5_000),
    }).catch(() => {});
  }
  clearTimeout(statusClearTimer);

  wisprState.listening = true;
  wisprState.paused = false;
  pausedChunks = [];
  pausedElapsedMs = 0;
  wisprState.transcribing = false;
  wisprState.statusBadge = '';
  wisprState.error = '';
  wisprState.startedAt = Date.now();
  syncDom();
  startMeterLoop();
  const capture = recorder = new PcmRecorder();
  try {
    await capture.start();
    if (id === captureId) {
      window.sakhi?.app?.notifyWisprListening?.(true);
    }
  } catch {
    if (id !== captureId) return;
    await stopListeningInternal({ submit: false });
    if (id + 1 !== captureId || !wisprState.open) return;
    wisprState.error = 'Microphone unavailable. Check Windows mic permission.';
    wisprState.activeTab = 'text';
    wisprState.showPopup = true;
    syncDom();
  }
}

async function stopListeningInternal({ submit = true } = {}) {
  const { format, language, continueFrom } = wisprState;
  const id = ++captureId;
  wisprState.listening = false;
  wisprState.paused = false;
  wisprState.transcribing = submit;
  finalAbort?.abort();
  finalAbort = null;
  stopMeterLoop();
  try { window.sakhi?.app?.notifyWisprListening?.(false); } catch {}

  const finalChunk = recorder?.stop();
  recorder = null;
  const pcm = mergePcmArrays([...pausedChunks, finalChunk]);
  pausedChunks = [];
  pausedElapsedMs = 0;
  if (!submit) {
    wisprState.transcribing = false;
    wisprState.continueFrom = '';
    syncDom();
    return;
  }

  let transcript = '';
  const trimmed16k = pcm && pcm.length ? trimSilence16k(pcm, 0.0014) : new Float32Array();
  const merged16k = normalizePcm16k(trimmed16k);
  if (merged16k.length >= 2400 && hasSpeechEnergy(merged16k, 0.0014)) {
    const controller = finalAbort = new AbortController();
    const engine = 'parakeet-local';
    syncDom();
    try {
      const options = { reportErrors: true, signal: controller.signal, timeout: 60_000 };
      try {
        transcript = await transcribePcm16k(merged16k, engine, options);
      } catch (error) {
        if (controller.signal.aborted || /session expired/i.test(error.message)) throw error;
        transcript = await transcribePcm16k(merged16k, 'parakeet', options);
      }
    } catch (error) {
      if (id !== captureId) return;
      wisprState.error = error instanceof Error && /session expired/i.test(error.message)
        ? error.message : 'Local transcription failed. Check the Sakhi backend and speech models.';
      wisprState.activeTab = 'text';
      wisprState.showPopup = true;
    } finally {
      if (finalAbort === controller) finalAbort = null;
    }
  }
  if (id !== captureId) return;
  wisprState.transcribing = false;
  wisprState.continueFrom = '';

  const clean = speechText(transcript);
  let formatted = format === 'code'
    ? formatDictatedCode(clean, language, { existingCode: continueFrom })
    : formatDictatedText(clean);
  if (formatted && format === 'english' && continueFrom) {
    formatted = `${continueFrom.trimEnd()} ${formatted}`.trim();
  }
  if (!formatted) {
    wisprState.statusBadge = wisprState.error ? '' : 'No speech';
    syncDom();
    clearTimeout(statusClearTimer);
    statusClearTimer = setTimeout(() => {
      wisprState.statusBadge = '';
      syncDom();
    }, 1200);
    onStateChangeCb?.(getWisprState());
    return;
  }

  if (format === 'code' && !await checkDictatedCode(formatted, language).catch(() => false)) {
    if (id !== captureId) return;
    wisprState.text = formatted;
    wisprState.insertedIntoApp = false;
    wisprState.activeTab = 'text';
    wisprState.showPopup = true;
    wisprState.error = 'Review the code before inserting. Check the punctuation and indentation.';
    syncDom();
    onStateChangeCb?.(getWisprState());
    return;
  }
  if (id !== captureId) return;
  await deliverDictatedText(formatted, {
    hadInputFocus: wisprState.hadInputFocus,
    forcePaste: Boolean(isWisprWin && wisprState.hovered && !wisprState.hadInputFocus),
  });
  onStateChangeCb?.(getWisprState());
}

// ── Live Meeting & YouTube Video Audio Note-Taking (Loopback Capture -> Transcribe -> Save) ──
function flushNotesChunk(session) {
  if (!session || !session.samples) return;
  const pcm = new Float32Array(session.samples);
  let offset = 0;
  for (const pkt of session.pending) {
    pcm.set(pkt, offset);
    offset += pkt.length;
  }
  session.pending = [];
  session.samples = 0;

  const trimmed = trimSilence16k(pcm, 0.0022);
  if (!trimmed || trimmed.length < 3200 || !hasSpeechEnergy(trimmed, 0.0025)) return;

  const engine = 'parakeet-local';
  session.queue = session.queue.then(async () => {
    if (session.abort.signal.aborted) return;
    let raw = '';
    try {
      raw = await transcribePcm16k(trimmed, engine, {
        reportErrors: true,
        signal: session.abort.signal,
        timeout: 45_000,
      });
    } catch (err) {
      if (session.abort.signal.aborted) return;
      try {
        raw = await transcribePcm16k(trimmed, 'parakeet', {
          reportErrors: true,
          signal: session.abort.signal,
          timeout: 45_000,
        });
      } catch (fallbackErr) {
        wisprState.notesStatus = fallbackErr?.message || err?.message || 'Could not transcribe audio chunk.';
        syncDom();
        return;
      }
    }

    if (session.abort.signal.aborted) return;
    const cleaned = speechText(raw);
    if (!cleaned) return;
    wisprState.notesRaw = [wisprState.notesRaw, cleaned].filter(Boolean).join('\n');
    const formatted = formatNotesText(wisprState.notesRaw);
    wisprState.notesText = formatted || wisprState.notesRaw;
    if (wisprState.notesListening) {
      wisprState.notesStatus = 'Capturing & converting audio…';
    }
    syncDom();
    onStateChangeCb?.(getWisprState());
  }).catch(() => {});
}

export async function startNoteTaking() {
  if (wisprState.notesEnabled || wisprState.notesFinishing) return;
  const attempt = ++notesGeneration;
  wisprState.open = true;
  wisprState.notesEnabled = true;
  wisprState.activeTab = 'notes';
  wisprState.showPopup = true;
  wisprState.error = '';
  wisprState.notesStatus = 'Connecting to system/video audio…';
  syncDom();

  let stream = null;
  try {
    stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
    if (notesGeneration !== attempt) {
      stream.getTracks().forEach(t => t.stop());
      return;
    }
    // Disable video frames immediately; we only need the loopback audio track
    stream.getVideoTracks().forEach(t => { t.enabled = false; });
    const audioTracks = stream.getAudioTracks();
    if (!audioTracks.length) {
      throw new Error('No system/video audio track available. Share screen or tab with audio enabled.');
    }

    const media = await window.sakhi?.media?.getCurrent?.().catch(() => null);
    if (notesGeneration !== attempt) {
      stream.getTracks().forEach(track => track.stop());
      return;
    }
    wisprState.notesTitle = media?.playing && media.title ? media.title : 'Meeting & Video Notes';
    const context = new AudioContext({ sampleRate: 16000 });
    const session = {
      stream,
      context,
      node: null,
      pending: [],
      samples: 0,
      queue: Promise.resolve(),
      abort: new AbortController(),
    };
    notesSession = session;

    await context.resume();
    await context.audioWorklet.addModule(new URL('../voice/pcm-worklet.js', import.meta.url).href);
    if (notesSession !== session || notesGeneration !== attempt) {
      stream.getTracks().forEach(t => t.stop());
      void context.close().catch(() => {});
      return;
    }

    const node = session.node = new AudioWorkletNode(context, 'sakhi-capture');
    const silent = context.createGain();
    silent.gain.value = 0;
    context.createMediaStreamSource(new MediaStream(audioTracks)).connect(node);
    node.connect(silent).connect(context.destination);

    node.port.onmessage = ({ data }) => {
      if (notesSession !== session) return;
      session.pending.push(data);
      session.samples += data.length;
      // Flush every ~12s or at ~5s pauses for responsive live notes
      if (session.samples >= 16000 * 12 || (session.samples >= 16000 * 5 && !hasSpeechEnergy(data, 0.0028))) {
        flushNotesChunk(session);
      }
    };

    audioTracks.forEach(track => {
      track.addEventListener('ended', () => {
        if (notesSession === session) void stopNoteTaking({ autoSave: true });
      }, { once: true });
    });

    wisprState.notesText = '';
    wisprState.notesRaw = '';
    wisprState.keyPoints = '';
    wisprState.notesView = 'transcript';
    wisprState.notesListening = true;
    wisprState.notesStartedAt = Date.now();
    wisprState.notesStatus = 'Listening to video / meeting audio…';
    clearInterval(notesTimerId);
    notesTimerId = setInterval(() => {
      if (!wisprState.notesListening) {
        clearInterval(notesTimerId);
        notesTimerId = null;
        return;
      }
      if (domRefs?.notesTimer) {
        domRefs.notesTimer.textContent = formatElapsed(Date.now() - wisprState.notesStartedAt);
      }
    }, 500);
    syncDom();
    onStateChangeCb?.(getWisprState());
  } catch (err) {
    stream?.getTracks().forEach(t => t.stop());
    if (notesGeneration !== attempt) return;
    if (notesSession) {
      void notesSession.context?.close?.().catch(() => {});
      notesSession = null;
    }
    wisprState.notesEnabled = false;
    wisprState.notesListening = false;
    wisprState.notesStatus = err?.message || 'Could not capture video/meeting audio.';
    syncDom();
    onStateChangeCb?.(getWisprState());
  }
}

export async function stopNoteTaking({ autoSave = true } = {}) {
  if (wisprState.notesFinishing) return;
  ++notesGeneration;
  clearInterval(notesTimerId);
  notesTimerId = null;
  const session = notesSession;
  wisprState.notesEnabled = false;
  wisprState.notesListening = false;

  if (!session) {
    wisprState.notesStatus = '';
    syncDom();
    onStateChangeCb?.(getWisprState());
    return;
  }

  wisprState.notesFinishing = true;
  wisprState.notesStatus = 'Finishing notes…';
  syncDom();

  if (session.node) session.node.port.onmessage = null;
  flushNotesChunk(session);
  try { session.node?.disconnect?.(); } catch {}
  session.stream.getTracks().forEach(t => t.stop());
  void session.context.close().catch(() => {});

  await session.queue;
  if (notesSession === session) notesSession = null;

  const content = (wisprState.notesText || '').trim();
  if (content) {
    wisprState.notesText = content;
    if (autoSave) {
      await saveNotesContent(content);
    } else {
      wisprState.notesStatus = 'Notes ready';
    }
  } else {
    wisprState.notesStatus = 'No spoken audio captured from video/meeting.';
  }
  wisprState.notesFinishing = false;
  syncDom();
  onStateChangeCb?.(getWisprState());
}

async function saveNotesContent(content, { copy = false } = {}) {
  const clean = String(content || '').trim();
  if (!clean) {
    wisprState.notesStatus = 'Nothing to save yet.';
    syncDom();
    return false;
  }
  try {
    if (window.sakhi?.notes?.save) {
      const res = await window.sakhi.notes.save({
        title: wisprState.notesTitle,
        content: clean,
        copy,
      });
      if (res?.ok) {
        wisprState.notesStatus = `Saved ${res.fileName || 'note'}`;
        window.sakhiShowToast?.('Notes Saved', res.fileName || 'Saved to Documents/Sakhi Notes');
        syncDom();
        return true;
      }
      wisprState.notesStatus = res?.error || 'Could not save notes.';
    } else {
      const blob = new Blob([clean], { type: 'text/markdown' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `sakhi-notes-${new Date().toISOString().slice(0, 10)}.md`;
      a.click();
      URL.revokeObjectURL(url);
      wisprState.notesStatus = 'Downloaded notes.';
    }
  } catch (err) {
    wisprState.notesStatus = err?.message || 'Could not save notes.';
  }
  syncDom();
  return false;
}

export async function toggleNoteTaking(forceEnable) {
  const next = typeof forceEnable === 'boolean' ? forceEnable : !(wisprState.notesEnabled || wisprState.notesListening);
  if (next) {
    await startNoteTaking();
  } else {
    await stopNoteTaking({ autoSave: true });
  }
  return wisprState.notesListening;
}

function tryInsertIntoFocusedDomInput(text) {
  const el = document.activeElement;
  if (!el || el.closest?.('#wispr-flow-root')) return false;
  const tag = el.tagName?.toLowerCase();
  if (tag === 'input' || tag === 'textarea') {
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? el.value.length;
    el.value = el.value.slice(0, start) + text + el.value.slice(end);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  }
  if (el.isContentEditable) {
    document.execCommand?.('insertText', false, text);
    return true;
  }
  return false;
}

export async function deliverDictatedText(text, { hadInputFocus = false, forcePaste = false, keepPopupOpen = false } = {}) {
  const clean = String(text || '');
  if (!clean.trim()) return;
  wisprState.text = clean;
  wisprState.error = '';

  let copied = false;
  if (window.sakhi?.sys?.copyText) {
    try {
      const res = await window.sakhi.sys.copyText(clean);
      copied = Boolean(res?.ok);
    } catch {}
  }
  if (!copied) {
    try {
      await navigator.clipboard?.writeText?.(clean);
      copied = true;
    } catch {}
  }

  let pasted = tryInsertIntoFocusedDomInput(clean);
  if (!pasted && window.sakhi?.sys?.pasteText) {
    try {
      const res = await window.sakhi.sys.pasteText(clean, { hadInputFocus, forcePaste });
      pasted = Boolean(res?.pasted);
    } catch {}
  }

  wisprState.insertedIntoApp = pasted;
  if (pasted) {
    wisprState.showPopup = keepPopupOpen ? true : false;
    wisprState.statusBadge = 'Inserted';
    clearTimeout(statusClearTimer);
    statusClearTimer = setTimeout(() => {
      wisprState.statusBadge = '';
      syncDom();
    }, 1600);
  } else {
    wisprState.statusBadge = '';
    wisprState.showPopup = true;
  }
  syncDom();
}

const WISPR_SNAP_MARGIN = 14;

function queueWisprHover(hovered) {
  clearTimeout(hoverLeaveTimer);
  if (wisprState.hovered === hovered) return;
  hoverLeaveTimer = setTimeout(() => {
    wisprState.hovered = hovered;
    syncDom();
  }, hovered ? 80 : 320);
}

function pinWisprDock() {
  if (draggingDock || !dockAnchor || barRoot.hidden || barRoot.classList.contains('notes-open')) return;
  const { dock, y } = dockAnchor;
  barRoot.dataset.dock = dock;
  barRoot.classList.add('is-custom-pos');
  const bottom = Math.max(0, innerHeight - domRefs.dock.offsetHeight - WISPR_SNAP_MARGIN);
  const top = Math.min(bottom, Math.max(WISPR_SNAP_MARGIN, Math.round(y * innerHeight)));
  Object.assign(barRoot.style, {
    left: dock === 'left' ? `${WISPR_SNAP_MARGIN}px` : 'auto',
    right: dock === 'right' ? `${WISPR_SNAP_MARGIN}px` : 'auto',
    top: `${top}px`,
    bottom: 'auto',
  });
}

function attachDragAndClick(el, { onShortClick, dragButtons = false } = {}) {
  if (!el) return;
  el.style.touchAction = 'none';
  el.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !e.isPrimary || draggingDock) return;
    const button = e.target.closest('button');
    if (button && el !== button && !dragButtons) return;
    e.stopPropagation();
    const captureTarget = button || el;
    try { captureTarget.setPointerCapture(e.pointerId); } catch {}

    clearTimeout(hoverLeaveTimer);
    let dragging = false;
    const root = barRoot;
    const start = domRefs.sidebar.getBoundingClientRect();
    const startX = e.clientX;
    const startY = e.clientY;
    const place = (left, top, dock) => {
      root.dataset.dock = dock;
      const rect = root.getBoundingClientRect();
      const sidebar = domRefs.sidebar.getBoundingClientRect();
      const x = Math.max(0, Math.min(innerWidth - rect.width, rect.left + left - sidebar.left));
      const y = Math.max(0, Math.min(innerHeight - rect.height, rect.top + top - sidebar.top));
      Object.assign(root.style, {
        left: `${x}px`,
        top: `${y}px`,
        right: 'auto',
        bottom: 'auto',
      });
      return { y: y / Math.max(1, innerHeight), dock };
    };
    const moveTo = (x, y) => {
      const dx = x - startX;
      const dy = y - startY;
      if (!dragging) {
        if (Math.hypot(dx, dy) < 4) return;
        dragging = true;
        el.classList.add('wispr-is-dragging');
        document.documentElement.classList.add('wispr-dragging-now');
        root.classList.add('is-custom-pos');
      }
      const left = start.left + dx;
      const top = start.top + dy;
      const dock = x < innerWidth / 2 ? 'left' : 'right';
      const anchor = place(left, top, dock);
      positionWisprPopup();
      return anchor;
    };
    const onMove = (event) => {
      if (event.pointerId === e.pointerId && (event.buttons & 1)) moveTo(event.clientX, event.clientY);
    };

    const cleanup = (event) => {
      if (event?.pointerId != null && event.pointerId !== e.pointerId) return;
      draggingDock = false;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', cleanup);
      window.removeEventListener('blur', cleanup);
      captureTarget.removeEventListener('lostpointercapture', cleanup);
      el.classList.remove('wispr-is-dragging');
      document.documentElement.classList.remove('wispr-dragging-now');
      try { if (captureTarget.hasPointerCapture(e.pointerId)) captureTarget.releasePointerCapture(e.pointerId); } catch {}
      requestAnimationFrame(() => {
        pinWisprDock();
        positionWisprPopup();
        syncWisprRegion();
        if (!draggingDock && wisprState.open) queueWisprHover(domRefs.dock.matches(':hover'));
      });
    };

    const onUp = (up) => {
      if (up.pointerId !== e.pointerId) return;
      const anchor = moveTo(up.clientX, up.clientY);
      if (anchor) {
        const swallowClick = event => {
          event.preventDefault();
          event.stopImmediatePropagation();
        };
        el.addEventListener('click', swallowClick, { capture: true, once: true });
        setTimeout(() => el.removeEventListener('click', swallowClick, true), 0);
        dockAnchor = anchor;
        try { localStorage.setItem('sakhi.wispr.anchor', JSON.stringify(anchor)); } catch {}
        cleanup();
        pinWisprDock();
        return;
      }
      cleanup();
      if ((!button || button === el) && typeof onShortClick === 'function') {
        onShortClick(up);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', cleanup);
    window.addEventListener('blur', cleanup);
    // Windows can release DOM capture when the native hit region expands.
    // The stage still owns mouse input, so finish on its pointerup or cancel.
    if (!isWisprWin) captureTarget.addEventListener('lostpointercapture', cleanup);
    // Reserve the stage before the pointer can leave the compact sidebar.
    draggingDock = true;
    syncWisprRegion();
  });
}

function renderWisprChoices(id, label, options) {
  return `<details class="wispr-choice" id="${id}">
    <summary class="glass-inset" aria-label="${label}"><span></span>${icon('chevron-down', { size: 14 })}</summary>
    <div class="wispr-choice-menu" role="group" aria-label="${label}">
      ${options.map(([value, name]) => `<button type="button" data-value="${value}">${name}</button>`).join('')}
    </div>
  </details>`;
}

function ensureDom() {
  if (barRoot && document.body.contains(barRoot) && domRefs) return domRefs;

  barRoot = document.getElementById('wispr-flow-root') || document.createElement('div');
  barRoot.id = 'wispr-flow-root';
  barRoot.className = 'wispr-flow-root';
  barRoot.dataset.hit = 'true';
  barRoot.innerHTML = `
    <div class="wispr-popup" id="wispr-popup" data-hit="true" role="dialog" aria-label="Dictated text and notes" hidden>
      <div class="wispr-popup-head">
        <div class="wispr-popup-tabs" role="tablist" aria-label="Wispr Flow views">
          <button type="button" class="wispr-tab-btn is-active" id="wispr-tab-text" data-tab="text" aria-controls="wispr-panel-text" role="tab" aria-selected="true">Dictation</button>
          <button type="button" class="wispr-tab-btn" id="wispr-tab-notes" data-tab="notes" aria-controls="wispr-panel-notes" role="tab" aria-selected="false">Notes</button>
        </div>
        <div class="wispr-popup-head-right">
          <button type="button" class="wispr-popup-close" id="wispr-popup-close" aria-label="Close panel">${icon('x', { size: 12 })}</button>
        </div>
      </div>

      <div class="wispr-popup-err" role="alert" id="wispr-popup-err" hidden></div>

      <div class="wispr-tab-panel" id="wispr-panel-text" role="tabpanel" aria-labelledby="wispr-tab-text">
        <div class="wispr-panel-meta" id="wispr-text-meta" hidden></div>

        <div class="wispr-format-controls">
          ${renderWisprChoices('wispr-format', 'Dictation mode', [['english', 'English'], ['code', 'Code']])}
          ${renderWisprChoices('wispr-language', 'Programming language', CODE_LANGUAGES)}
        </div>
        <label class="wispr-field-label" for="wispr-popup-textarea">Transcript</label>
        <textarea class="wispr-popup-text glass-inset" id="wispr-popup-textarea" rows="4" aria-label="Spoken text" placeholder="Start dictating or edit your text here"></textarea>
        <div class="wispr-popup-actions">
          <button type="button" class="wispr-act-btn wispr-act-btn--primary" id="wispr-copy-btn">${icon('copy', { size: 11 })} Copy</button>
        </div>
      </div>

      <div class="wispr-tab-panel" id="wispr-panel-notes" role="tabpanel" aria-labelledby="wispr-tab-notes" hidden>
        <div class="wispr-notes-top">
          <button type="button" id="wispr-notes-expand" class="wispr-act-btn" aria-pressed="false">Expand notes</button>
          <span class="wispr-notes-timer" id="wispr-notes-timer" hidden></span>
        </div>
        <div class="wispr-note-views" role="group" aria-label="Notes view">
          <button type="button" class="glass-inset" id="wispr-view-transcript" aria-pressed="true">Transcript</button>
          <button type="button" class="glass-inset" id="wispr-view-points" aria-pressed="false" disabled>Key points</button>
        </div>
        <textarea class="wispr-popup-text wispr-notes-text glass-inset" id="wispr-notes-textarea" rows="5" aria-label="Captured notes" placeholder="Capture audio or paste your notes here"></textarea>
        <textarea class="wispr-popup-text wispr-notes-text glass-inset" id="wispr-key-points" rows="5" aria-label="Key points" readonly hidden></textarea>
        <div class="wispr-notes-focus">
          <label class="wispr-field-label" for="wispr-focus-input">Focus your notes</label>
          <form class="wispr-notes-top" id="wispr-notes-focus">
            <input class="wispr-popup-text glass-inset" id="wispr-focus-input" name="focus" aria-label="Focus for key points" placeholder="Topic or action items">
            <button type="submit" class="wispr-act-btn">Make key points</button>
          </form>
        </div>
        <div class="wispr-panel-meta" id="wispr-notes-meta" role="status" hidden></div>
        <div class="wispr-popup-actions">
          <button type="button" class="wispr-act-btn wispr-act-btn--primary" id="wispr-notes-copy-btn">${icon('copy', { size: 12 })} Copy</button>
          <button type="button" class="wispr-act-btn" id="wispr-notes-save-btn">Save</button>
          <button type="button" class="wispr-act-btn" id="wispr-notes-clear-btn">Clear</button>
          <button type="button" class="wispr-act-btn" id="wispr-notes-hide-btn" title="Hide Wispr sidebar">Hide</button>
        </div>
      </div>
    </div>

    <div class="wispr-sidebar-dock" id="wispr-sidebar-dock" data-hit="true">
      <div class="wispr-side-tray" id="wispr-side-tray" data-hit="true">
        <button type="button" class="wispr-tray-btn is-primary" id="wispr-tray-action">Dictate</button>
        <button type="button" class="wispr-tray-icon-btn" id="wispr-tray-pause" aria-label="Pause dictation" title="Pause / Resume dictation" hidden>${icon('pause', { size: 12 })}</button>
        <div id="wispr-listening-wave" class="wispr-listening-wave" role="status" aria-label="Listening" hidden>${"<span aria-hidden='true'></span>".repeat(9)}</div>
        <div class="wispr-tray-meta">
          <span class="wispr-tray-title" id="wispr-tray-title">Dictate</span>
          <span class="wispr-tray-sub" id="wispr-tray-sub"></span>
        </div>
        <button type="button" class="wispr-tray-btn" id="wispr-tray-format" aria-label="Dictation mode">Mode</button>

        <button type="button" class="wispr-tray-icon-btn" id="wispr-tray-secondary" aria-label="Hide sidebar" title="Hide sidebar">
          ${icon('x', { size: 12 })}
        </button>
      </div>

      <div class="wispr-sidebar" id="wispr-sidebar" data-hit="true" title="Hover or drag WhisperFlow">
        <span class="wispr-status-led" aria-hidden="true"></span>
        <div class="wispr-sidebar-face">
          <div class="wispr-action-grid" role="group" aria-label="Dictation and Note-taking">
            <div class="wispr-grid-slot">
              <button type="button" class="wispr-mic-btn" id="wispr-mic-btn" aria-label="Toggle dictation">
                ${icon('mic', { size: 13 })}
              </button>
            </div>
            <div class="wispr-grid-slot">
              <button type="button" class="wispr-notes-dot-button" id="wispr-notes-toggle-btn" role="switch" aria-checked="false" aria-label="Take video notes" title="Can I take notes of this?"><span aria-hidden="true"></span></button>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;

  if (!barRoot.parentElement) document.body.appendChild(barRoot);

  domRefs = {
    popup: barRoot.querySelector('#wispr-popup'),
    popupErr: barRoot.querySelector('#wispr-popup-err'),
    tabText: barRoot.querySelector('#wispr-tab-text'),
    tabNotes: barRoot.querySelector('#wispr-tab-notes'),
    panelText: barRoot.querySelector('#wispr-panel-text'),
    panelNotes: barRoot.querySelector('#wispr-panel-notes'),
    textMeta: barRoot.querySelector('#wispr-text-meta'),
    notesMeta: barRoot.querySelector('#wispr-notes-meta'),
    notesToggleBtn: barRoot.querySelector('#wispr-notes-toggle-btn'),
    popupText: barRoot.querySelector('#wispr-popup-textarea'),
    notesText: barRoot.querySelector('#wispr-notes-textarea'),
    keyPoints: barRoot.querySelector('#wispr-key-points'),
    transcriptView: barRoot.querySelector('#wispr-view-transcript'),
    pointsView: barRoot.querySelector('#wispr-view-points'),
    copyBtn: barRoot.querySelector('#wispr-copy-btn'),
    format: barRoot.querySelector('#wispr-format'),
    language: barRoot.querySelector('#wispr-language'),
    notesCopyBtn: barRoot.querySelector('#wispr-notes-copy-btn'),
    notesTimer: barRoot.querySelector('#wispr-notes-timer'),
    notesSaveBtn: barRoot.querySelector('#wispr-notes-save-btn'),
    notesClearBtn: barRoot.querySelector('#wispr-notes-clear-btn'),
    dock: barRoot.querySelector('#wispr-sidebar-dock'),
    tray: barRoot.querySelector('#wispr-side-tray'),
    trayTitle: barRoot.querySelector('#wispr-tray-title'),
    traySub: barRoot.querySelector('#wispr-tray-sub'),
    trayAction: barRoot.querySelector('#wispr-tray-action'),
    trayPause: barRoot.querySelector('#wispr-tray-pause'),
    traySecondary: barRoot.querySelector('#wispr-tray-secondary'),
    sidebar: barRoot.querySelector('#wispr-sidebar'),
    micBtn: barRoot.querySelector('#wispr-mic-btn'),
    eqWrap: null,
    eqBars: [...barRoot.querySelectorAll('#wispr-listening-wave span')],
    listeningWave: barRoot.querySelector('#wispr-listening-wave')
  };

  if (isWisprWin) {
    const regions = new ResizeObserver(syncWisprRegion);
    regions.observe(domRefs.dock);
    regions.observe(domRefs.popup);
    domRefs.dock?.addEventListener('transitionend', syncWisprRegion);
    window.addEventListener('pagehide', () => regions.disconnect(), { once: true });
    window.addEventListener('mousemove', reportWisprMouseInput, { passive: true });

    // Allow selecting/editing inside Text & Notes textareas without stealing focus when idle
    [domRefs.popupText, domRefs.notesText, domRefs.keyPoints, ...barRoot.querySelectorAll('.wispr-choice summary, #wispr-notes-focus input')].forEach(area => {
      area?.addEventListener('pointerdown', () => {
        window.sakhi?.win?.setWisprFocusable?.(true);
      });
      area?.addEventListener('focus', () => {
        window.sakhi?.win?.setWisprFocusable?.(true);
      });
      area?.addEventListener('blur', event => {
        if (!domRefs.popup.contains(event.relatedTarget)) window.sakhi?.win?.setWisprFocusable?.(false);
      });
    });
  }

  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(syncWisprRegion).observe(domRefs.popup);
  }
  domRefs.popupText?.addEventListener('input', () => {
    wisprState.text = domRefs.popupText.value;
    syncDom();
  });
  for (const key of ['format', 'language']) {
    const picker = domRefs[key];
    const trigger = picker.querySelector('summary');
    picker.addEventListener('click', event => {
      if (trigger.contains(event.target)) {
        if (wisprState.listening || wisprState.transcribing) event.preventDefault();
        domRefs[key === 'format' ? 'language' : 'format'].open = false;
        return;
      }
      const option = event.target.closest('button[data-value]');
      if (!option) return;
      wisprState[key] = option.dataset.value;
      picker.open = false;
      trigger.focus({ preventScroll: true });
      try { localStorage.setItem(FORMAT_KEY, JSON.stringify({ format: wisprState.format, language: wisprState.language })); } catch {}
      syncDom();
    });
    picker.addEventListener('keydown', event => {
      if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key) && !wisprState.listening && !wisprState.transcribing) {
        event.preventDefault();
        picker.open = true;
        const options = [...picker.querySelectorAll('button[data-value]')];
        const current = options.indexOf(document.activeElement);
        const index = event.key === 'Home' ? 0 : event.key === 'End' ? options.length - 1
          : current < 0 ? Math.max(0, options.findIndex(option => option.getAttribute('aria-pressed') === 'true'))
          : (current + (event.key === 'ArrowUp' ? -1 : 1) + options.length) % options.length;
        options[index]?.focus();
        return;
      }
      if (event.key !== 'Escape' || !picker.open) return;
      event.preventDefault();
      event.stopPropagation();
      picker.open = false;
      trigger.focus({ preventScroll: true });
    });
  }
  barRoot.querySelector('#wispr-tray-format').addEventListener('click', () => {
    if (isWisprWin) window.sakhi?.win?.setWisprFocusable?.(true);
    wisprState.activeTab = 'text';
    wisprState.showPopup = true;
    domRefs.format.open = true;
    syncDom();
    domRefs.format.querySelector('summary').focus({ preventScroll: true });
    syncWisprRegion();
  });
  barRoot.querySelector('#wispr-notes-expand').addEventListener('click', event => {
    const expanded = barRoot.classList.toggle('notes-maximized');
    event.currentTarget.setAttribute('aria-pressed', String(expanded));
    event.currentTarget.textContent = expanded ? 'Restore size' : 'Expand notes';
  });
  domRefs.notesText?.addEventListener('input', () => {
    wisprState.notesText = domRefs.notesText.value;
    wisprState.keyPoints = '';
    wisprState.notesStatus = '';
    syncDom();
  });
  domRefs.transcriptView.addEventListener('click', () => { wisprState.notesView = 'transcript'; syncDom(); });
  domRefs.pointsView.addEventListener('click', () => { wisprState.notesView = 'points'; syncDom(); });
  barRoot.querySelector('#wispr-notes-focus')?.addEventListener('submit', event => {
    event.preventDefault();
    if (wisprState.notesListening || wisprState.notesFinishing) {
      wisprState.notesStatus = 'Finish capturing to make key points.';
    } else {
      const source = wisprState.notesText.trim() || wisprState.text.trim();
      const notes = formatFocusedNotes(source, event.currentTarget.elements.namedItem('focus').value);
      if (notes) {
        if (!wisprState.notesText.trim()) wisprState.notesText = source;
        wisprState.keyPoints = notes;
        wisprState.notesView = 'points';
        wisprState.notesStatus = 'Key points ready';
      } else {
        wisprState.notesStatus = source ? 'No notes match that focus.' : 'Dictate or paste notes first.';
      }
    }
    syncDom();
  });

  // Hover open / close lifecycle across dock
  domRefs.dock.addEventListener('pointerenter', () => {
    if (draggingDock) return;
    if (!wisprState.notesEnabled) {
      window.sakhi?.media?.getCurrent?.().then(media => {
        if (!wisprState.notesEnabled && domRefs.dock.matches(':hover')) {
          domRefs.notesToggleBtn.title = media?.playing && media.title
            ? `Can I take notes of this? — ${media.title}` : 'Can I take notes of this?';
        }
      }).catch(() => {});
    }
    queueWisprHover(true);
  });
  domRefs.dock.addEventListener('pointerleave', () => {
    if (draggingDock) return;
    queueWisprHover(false);
  });

  const restoreAnchor = () => {
    try {
      const pos = JSON.parse(localStorage.getItem('sakhi.wispr.anchor'));
      if (!Number.isFinite(pos?.y)) {
        barRoot.dataset.dock = 'right';
        return;
      }
      const legacy = Number.isFinite(pos.x);
      const dock = legacy && !['left', 'right'].includes(pos.dock)
        ? (pos.x < 0.5 ? 'left' : 'right') : (pos.dock === 'left' ? 'left' : 'right');
      const y = Math.max(0, Math.min(1, pos.y));
      dockAnchor = { dock, y: legacy ? y * Math.max(0, innerHeight - domRefs.dock.offsetHeight) / innerHeight : y };
      pinWisprDock();
      positionWisprPopup();
      syncWisprRegion();
    } catch {}
  };
  requestAnimationFrame(restoreAnchor);
  window.addEventListener('resize', restoreAnchor);
  attachDragAndClick(domRefs.tray, { dragButtons: true });
  attachDragAndClick(domRefs.popup.querySelector('.wispr-popup-head'));
  attachDragAndClick(domRefs.sidebar, {
    dragButtons: true,
    onShortClick: () => void toggleWisprListening()
  });
  attachDragAndClick(domRefs.micBtn, {
    onShortClick: () => void toggleWisprListening()
  });
  domRefs.micBtn.addEventListener('click', event => {
    if (event.detail === 0) void toggleWisprListening();
  });



  domRefs.trayAction.addEventListener('click', event => {
    event.stopPropagation();
    if (wisprState.listening) void stopListeningInternal({ submit: true });
    else void toggleWisprListening();
  });

  domRefs.trayPause?.addEventListener('click', event => {
    event.stopPropagation();
    if (wisprState.listening) void toggleWisprPause();
  });

  domRefs.traySecondary.addEventListener('click', (e) => {
    e.stopPropagation();
    if (wisprState.listening) {
      void stopListeningInternal({ submit: false });
      return;
    }
    if (isWisprWin && window.sakhi?.app?.toggleWisprBar) {
      wisprState.showPopup = false;
      void stopListeningInternal({ submit: false });
      if (wisprState.notesListening) void stopNoteTaking({ autoSave: true });
      void window.sakhi.app.toggleWisprBar(false);
    } else {
      toggleWisprOpen(false);
    }
  });

  // Panel tabs: Text | Notes
  domRefs.tabText?.addEventListener('click', (e) => {
    e.stopPropagation();
    wisprState.activeTab = 'text';
    syncDom();
  });
  domRefs.tabNotes?.addEventListener('click', (e) => {
    e.stopPropagation();
    wisprState.activeTab = 'notes';
    syncDom();
  });

  barRoot.querySelector('.wispr-popup-tabs').addEventListener('keydown', e => {
    const tabs = [domRefs.tabText, domRefs.tabNotes];
    let tab;
    if (e.key === 'Home') tab = tabs[0];
    if (e.key === 'End') tab = tabs[1];
    if (['ArrowLeft', 'ArrowRight'].includes(e.key)) tab = tabs.find(item => item !== e.target);
    if (!tab) return;
    e.preventDefault();
    tab.focus();
    tab.click();
  });

  // Note-taking switch in panel header
  domRefs.notesToggleBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    void toggleNoteTaking();
  });

  barRoot.querySelector('#wispr-popup-close')?.addEventListener('click', (e) => {
    e.stopPropagation();
    wisprState.showPopup = false;
    domRefs.format.open = domRefs.language.open = false;
    if (isWisprWin) window.sakhi?.win?.setWisprFocusable?.(false);
    syncDom();
  });

  domRefs.copyBtn?.addEventListener('click', async (e) => {
    e.stopPropagation();
    const val = domRefs.popupText.value;
    wisprState.text = val;
    if (!val.trim()) return;
    let copied = false;
    if (window.sakhi?.sys?.copyText) {
      try {
        const res = await window.sakhi.sys.copyText(val);
        copied = Boolean(res?.ok);
      } catch {}
    }
    if (!copied) {
      try {
        await navigator.clipboard.writeText(val);
        copied = true;
      } catch {}
    }
    if (!copied) {
      wisprState.error = 'Could not copy. Select the text and press Ctrl+C.';
      syncDom();
      return;
    }
    wisprState.error = '';
    wisprState.statusBadge = 'Copied';
    syncDom();
    clearTimeout(statusClearTimer);
    statusClearTimer = setTimeout(() => {
      wisprState.statusBadge = '';
      syncDom();
    }, 1500);
    window.sakhiShowToast?.('Copied', 'Spoken text copied to clipboard');
  });

  domRefs.notesCopyBtn?.addEventListener('click', async (e) => {
    e.stopPropagation();
    const val = (wisprState.notesView === 'points' ? wisprState.keyPoints : wisprState.notesText).trim();
    if (!val) return;
    let copied = false;
    if (window.sakhi?.sys?.copyText) {
      try {
        const res = await window.sakhi.sys.copyText(val);
        copied = Boolean(res?.ok);
      } catch {}
    }
    if (!copied) {
      try {
        await navigator.clipboard?.writeText?.(val);
        copied = true;
      } catch {}
    }
    wisprState.notesStatus = copied ? 'Notes copied to clipboard.' : 'Could not copy notes.';
    syncDom();
    if (copied) window.sakhiShowToast?.('Copied', 'Notes copied to clipboard');
  });

  domRefs.notesSaveBtn?.addEventListener('click', async (e) => {
    e.stopPropagation();
    const val = (wisprState.notesView === 'points' ? wisprState.keyPoints : wisprState.notesText).trim();
    await saveNotesContent(val, { copy: false });
  });

  domRefs.notesClearBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (wisprState.notesView === 'transcript') {
      wisprState.notesRaw = '';
      wisprState.notesText = '';
      domRefs.notesText.value = '';
    }
    wisprState.keyPoints = '';
    wisprState.notesView = 'transcript';
    wisprState.notesStatus = '';
    syncDom();
  });

  const hideAll = (e) => {
    e.stopPropagation();
    if (isWisprWin && window.sakhi?.app?.toggleWisprBar) {
      wisprState.showPopup = false;
      void stopListeningInternal({ submit: false });
      if (wisprState.notesListening) void stopNoteTaking({ autoSave: true });
      void window.sakhi.app.toggleWisprBar(false);
    } else {
      toggleWisprOpen(false);
    }
  };
  barRoot.querySelector('#wispr-notes-hide-btn')?.addEventListener('click', hideAll);

  return domRefs;
}

function syncDom() {
  if (typeof document === 'undefined') return;
  const refs = ensureDom();
  if (!wisprState.open) {
    if (notesWindowExpanded && isWisprWin) window.sakhi?.win?.expandWisprNotes?.(false);
    notesWindowExpanded = false;
    barRoot.hidden = true;
    syncWisprGlass();
    syncWisprRegion();
    return;
  }
  barRoot.hidden = false;

  const mode = wisprState.transcribing ? 'transcribing'
    : wisprState.listening ? 'listening'
    : wisprState.notesListening ? 'notes-listening'
    : wisprState.statusBadge ? 'status'
    : 'ready';
  barRoot.dataset.mode = mode;

  refs.popup.hidden = !wisprState.showPopup || wisprState.listening || wisprState.transcribing;
  const noteActive = wisprState.notesEnabled;
  refs.notesToggleBtn.setAttribute('aria-checked', String(noteActive));
  if (noteActive) refs.notesToggleBtn.title = 'Stop and save notes';
  else if (refs.notesToggleBtn.title === 'Stop and save notes') refs.notesToggleBtn.title = 'Can I take notes of this?';
  refs.notesToggleBtn.setAttribute('aria-label', noteActive ? 'Stop and save notes' : 'Take video notes');
  refs.notesToggleBtn.disabled = wisprState.notesFinishing;
  const notesOpen = !refs.popup.hidden && wisprState.activeTab === 'notes';
  barRoot.classList.toggle('notes-open', notesOpen);
  if (notesOpen !== notesWindowExpanded) {
    notesWindowExpanded = notesOpen;
    if (isWisprWin) window.sakhi?.win?.expandWisprNotes?.(notesOpen);
  }
  if (!refs.popup.hidden) {
    const isNotes = wisprState.activeTab === 'notes';
    refs.tabText.classList.toggle('is-active', !isNotes);
    refs.tabText.setAttribute('aria-selected', String(!isNotes));
    refs.tabNotes.classList.toggle('is-active', isNotes);
    refs.tabNotes.setAttribute('aria-selected', String(isNotes));
    refs.tabText.tabIndex = isNotes ? -1 : 0;
    refs.tabNotes.tabIndex = isNotes ? 0 : -1;
    refs.panelText.hidden = isNotes;
    refs.panelNotes.hidden = !isNotes;

    if (wisprState.error) {
      refs.popupErr.hidden = false;
      refs.popupErr.textContent = wisprState.error;
    } else {
      refs.popupErr.hidden = true;
    }

    // Text panel
    const hasSpoken = Boolean((wisprState.text || '').trim());
    if (wisprState.statusBadge && !isNotes) {
      refs.textMeta.hidden = false;
      refs.textMeta.textContent = wisprState.statusBadge === 'Inserted' ? 'Inserted into active app' : wisprState.statusBadge;
    } else {
      refs.textMeta.hidden = true;
    }
    if (document.activeElement !== refs.popupText) {
      refs.popupText.value = wisprState.text || '';
    }
    refs.copyBtn.disabled = !hasSpoken;
    for (const key of ['format', 'language']) {
      const picker = refs[key];
      const trigger = picker.querySelector('summary');
      const disabled = wisprState.listening || wisprState.transcribing;
      trigger.setAttribute('aria-disabled', String(disabled));
      for (const option of picker.querySelectorAll('button')) {
        const selected = option.dataset.value === wisprState[key];
        option.setAttribute('aria-pressed', String(selected));
        option.disabled = disabled;
        if (selected) trigger.querySelector('span').textContent = option.textContent;
      }
    }
    refs.language.hidden = wisprState.format !== 'code';
    // Notes panel
    const showPoints = wisprState.notesView === 'points';
    const hasNotes = Boolean((showPoints ? wisprState.keyPoints : wisprState.notesText).trim());
    refs.notesTimer.hidden = !wisprState.notesListening;
    refs.notesMeta.textContent = wisprState.notesStatus;
    refs.notesMeta.hidden = !wisprState.notesStatus;
    refs.transcriptView.setAttribute('aria-pressed', String(!showPoints));
    refs.pointsView.setAttribute('aria-pressed', String(showPoints));
    refs.pointsView.disabled = !wisprState.keyPoints;
    refs.notesText.hidden = showPoints;
    refs.keyPoints.hidden = !showPoints;
    if (showPoints && refs.keyPoints.value !== wisprState.keyPoints) refs.keyPoints.value = wisprState.keyPoints;
    refs.notesText.readOnly = wisprState.notesEnabled || wisprState.notesFinishing;
    if (refs.notesText.readOnly || document.activeElement !== refs.notesText) {
      refs.notesText.value = wisprState.notesText || '';
    }
    refs.notesCopyBtn.disabled = !hasNotes;
    refs.notesSaveBtn.disabled = !hasNotes || wisprState.notesFinishing;
    refs.notesClearBtn.disabled = !hasNotes || wisprState.notesListening || wisprState.notesFinishing;
    refs.notesClearBtn.title = showPoints ? 'Clear key points' : 'Clear notes';
  }

  // Mic button icon & tag
  const micKey = `${mode}|${wisprState.hotkey}`;
  if (micKey !== lastBarKey) {
    lastBarKey = micKey;
    if (mode === 'listening') {
      refs.micBtn.innerHTML = `<span class="wispr-stop-square" aria-hidden="true"></span>`;
      refs.micBtn.setAttribute('aria-label', 'Stop and paste dictation');
      refs.micBtn.title = 'Stop and show text';
    } else if (mode === 'transcribing') {
      refs.micBtn.innerHTML = '';
      refs.micBtn.setAttribute('aria-label', 'Processing dictation');
      refs.micBtn.title = '';
    } else {
      refs.micBtn.innerHTML = icon('mic', { size: 13 });
      refs.micBtn.setAttribute('aria-label', 'Start dictation');
      refs.micBtn.title = `Click to dictate (${formatHotkeyLabel(wisprState.hotkey)})`;
    }
  }

  // Side Tray & vertical sidebar expand ONLY on hover / active dictation / open popup
  const isExpanded = Boolean(
    wisprState.hovered ||
    wisprState.listening ||
    wisprState.transcribing ||
    wisprState.notesListening ||
    wisprState.showPopup ||
    wisprState.statusBadge
  );
  refs.sidebar.classList.toggle('is-expanded', isExpanded);
  const showControls = isExpanded && refs.popup.hidden;
  refs.tray.classList.toggle('is-visible', showControls);
  refs.tray.inert = !showControls;
  refs.listeningWave.hidden = !(wisprState.listening || wisprState.transcribing);

  if (wisprState.listening) {
    const elapsed = pausedElapsedMs + Math.max(0, Date.now() - wisprState.startedAt);
    refs.trayTitle.textContent = wisprState.paused ? 'Paused' : formatElapsed(elapsed);
    refs.traySub.textContent = '';
    refs.trayAction.hidden = false;
    refs.trayAction.innerHTML = icon('square', { size: 11, fill: 'currentColor' });
    refs.trayAction.setAttribute('aria-label', 'Stop dictation');
    if (refs.trayPause) {
      refs.trayPause.hidden = false;
      refs.trayPause.innerHTML = wisprState.paused ? icon('play', { size: 11, fill: 'currentColor' }) : icon('pause', { size: 11, fill: 'currentColor' });
      refs.trayPause.setAttribute('aria-label', wisprState.paused ? 'Resume dictation' : 'Pause dictation');
      refs.trayPause.title = wisprState.paused ? 'Resume' : 'Pause';
    }
    refs.traySecondary.hidden = false;
    refs.traySecondary.disabled = false;
    refs.traySecondary.innerHTML = icon('x', { size: 11 });
    refs.traySecondary.title = 'Cancel dictation';
    refs.traySecondary.setAttribute('aria-label', 'Cancel dictation');
  } else if (wisprState.transcribing) {
    refs.trayTitle.textContent = '';
    refs.traySub.textContent = '';
    refs.trayAction.hidden = true;
    if (refs.trayPause) refs.trayPause.hidden = true;
    refs.traySecondary.hidden = false;
    refs.traySecondary.disabled = true;
    refs.traySecondary.innerHTML = `<span class="wispr-proc-spinner" aria-hidden="true">${icon('refresh-cw', { size: 12 })}</span>`;
    refs.traySecondary.title = '';
    refs.traySecondary.setAttribute('aria-label', 'Processing dictation');
  } else if (wisprState.statusBadge) {
    refs.trayTitle.textContent = wisprState.statusBadge;
    refs.traySub.textContent = wisprState.statusBadge === 'No speech' ? '' : wisprState.text.slice(0, 48);
    refs.trayAction.hidden = true;
    if (refs.trayPause) refs.trayPause.hidden = true;
    refs.traySecondary.hidden = true;
    refs.traySecondary.disabled = false;
  } else {
    const keyLabel = formatHotkeyLabel(wisprState.hotkey);
    const trigLabel = formatTriggerModeLabel(wisprState.triggerMode);
    const hotkey = document.createElement('kbd');
    hotkey.className = 'wispr-hotkey-cap';
    hotkey.textContent = keyLabel;
    const actionNodes = ['Dictate ', hotkey];
    if (trigLabel) {
      const trig = document.createElement('span');
      trig.className = 'wispr-trigger-badge';
      trig.textContent = trigLabel;
      actionNodes.push(' ', trig);
    }
    refs.trayTitle.textContent = '';
    refs.traySub.textContent = '';
    refs.trayAction.hidden = false;
    refs.trayAction.replaceChildren(...actionNodes);
    const ariaFull = trigLabel ? `Dictate (${keyLabel}, ${trigLabel})` : `Dictate (${keyLabel})`;
    refs.trayAction.setAttribute('aria-label', ariaFull);
    refs.trayAction.title = ariaFull;
    const formatBtn = barRoot?.querySelector('#wispr-tray-format');
    if (formatBtn) {
      const curFormat = wisprState.format === 'code' ? 'Code' : 'English';
      formatBtn.innerHTML = `<span class="wispr-mode-lbl">Mode</span> <span class="wispr-mode-pill">${curFormat}</span>${icon('chevron-down', { size: 11 })}`;
      formatBtn.setAttribute('aria-label', `Mode (${curFormat})`);
    }
    if (refs.trayPause) refs.trayPause.hidden = true;
    refs.traySecondary.hidden = true;
    refs.traySecondary.disabled = false;
  }
  pinWisprDock();
  positionWisprPopup();
  requestAnimationFrame(() => {
    pinWisprDock();
    positionWisprPopup();
    syncWisprRegion();
  });
  syncWisprGlass();
  syncWisprRegion();
}

export function renderWisprBar() {
  syncDom();
}
