// widget.js — Complete Sakhi Dynamic Island Controller (v7)
import { applySprings, SP, getMotionPreset } from '../shared/spring.js';
import { initPlacement } from './placement.js';
import { registry } from '../shared/registry.js';
import { icon } from '../shared/icons.js';
import { glass, refreshAllGlassLuminance, startGlassObserver, enableGlassRefractIfChromium } from '../shared/glass.js';
import { syncDesktopGlassLayer } from '../shared/backdrop-glass.js';
import { asksAboutForeground, asksAboutScreen } from '../shared/visual-input.js';

if (typeof window !== 'undefined') {
  window.addEventListener('error', (ev) => {
    window.sakhi?.sys?.logError?.('renderer:error', ev?.message || 'Unhandled script error', `${ev?.filename || ''}:${ev?.lineno || 0}`);
  });
  window.addEventListener('unhandledrejection', (ev) => {
    const r = ev?.reason;
    window.sakhi?.sys?.logError?.('renderer:rejection', r instanceof Error ? r.message : String(r || 'Unhandled rejection'));
  });
}
import { WaveTimeline } from '../shared/wave-timeline.js';
import { flip, peek, roll } from '../shared/dynamics.js';
import { eased, sourceSkin } from '../shared/gradient.js';
import { renderPixelFace, initPixelGaze } from '../shared/pixel-face.js';
import { runViewTransition } from '../shared/motion.js';
import { initAmbientWash } from '../shared/ambient-wash.js';
import { renderGlassBubble, attachGlassBubbleEvents, syncGlassBubbleDOM } from './glass-bubble.js';
import { renderNowPlayingPill, attachNowPlayingEvents, renderCoverflowMusic, attachCoverflowEvents, setMusicAudioLevel, updateMusicLiveDOM, dispatchMediaCommand, applyTrackGradientTheme, renderSongWaveHtml, loadRealLyricsForTrack, syncLyricFocus, getLiveLyricLineOnly, destroyAllMusicAuroras } from './music-widget.js';
import { renderClipboardPage, attachClipboardPageEvents } from './clipboard-page.js';
import { renderSettingsPage, setSettingsSection, attachSettingsEvents as attachTwoPaneSettingsEvents } from './settings-page.js';
import { mountPlannerOverlay, hasOpenPlannerModal, closePlannerModal, getTodayTasksForHome, toggleHomeTask } from './planner-overlay.js';
import { renderVoiceBar, renderVoiceBarStackInner, attachVoiceBarEvents, setVoiceBarWaveState, setVoiceBarWaveAudio, setVoiceBarAgent, setVoiceBarCaption, voicePhaseLabel, appendVoiceBarToken, destroyVoiceBarWave } from './voice-bar.js';
import { SttProvider } from './stt-provider.js';
import { renderSakhiChat, attachSakhiChatEvents, chatState, saveChatState, appendChatExchange, setPendingCircleTurn, stopChatTurn } from './chat-page.js';
import { initSideChatWindow } from './chat-window.js';
import { openModelSelectionPopup } from './model-popup.js';
import { WakeWordEngine, finishCommandDecode, hasSpeechEnergy } from './wake-word.js';
import { voicePitch } from './aurora-wave.js';
import { nextWakeGreeting, VoiceOutput, wakeTimeOfDay } from '../voice/output.ts';
import { normalizeSpokenEnglish } from '../../server/src/audio/transcriptNorm.ts';
import { agentCheckIn, agentCheckInReply, parseExplicitAgentCall, PRESENCE_CHECK } from '../../server/src/intelligence/agentAddress.ts';
import { finalAssistantUtterance } from '../voice/assistantUtterance';
import { agentVoice } from '../voice/agentVoices';
import { developmentVoiceCommand, developmentVoiceReply } from '../../server/src/agents/voiceMode';
import { ROSTER_BY_NAME } from '../agentRoster';
import { findVoiceMode, listVoiceAgents, voiceAgentForMode } from './voice-agents.js';
import wakeGreetings from '../../server/src/audio/wakeReplies.json';
import { sysState, subscribeVolume, subscribeBrightness, onSystemHudTrigger, setUserVolume, setUserBrightness, initSysStateSync } from './sys-state.js';
import { initWisprFlow, toggleWisprOpen, toggleWisprListening, setWisprHotkeyDisplay } from './wispr-flow.js';
import { installScreenRecorder } from '../screenRecorder.ts';
import { CAMERA_SHAPES, mountCameraPip } from './cam-pip.js';
import { INK_COLORS, mountRecordingInk } from './recording-ink.js';
import { closeActivityCard, initActivityCards, isPowerActivity, renderActivityCard } from './activity-card.js';

// Prompt v8/v9 Fixed Size Table
const SCREEN_EXPLANATION_SIZE = { w: 640, h: 268 };

export const SIZES = {
  idle:               { w: 240, h: 36,  r: 18 },
  'now-playing':      { w: 296, h: 44,  r: 22 },
  dropzone:           { w: 300, h: 64,  r: 32 },
  'ask-banner':       { w: 376, h: 52,  r: 26 },
  compact:            { w: 380, h: 52,  r: 26 },
  recorder:           { w: 340, h: 48,  r: 24 },
  'recorder-settings': { w: 340, h: 196, r: 24 },
  'voice-bar':        { w: 248, h: 40,  r: 20 },
  'voice-bar-active': { w: 336, h: 48,  r: 24 },
  'siri-pill':        { w: 336, h: 48,  r: 24 },
  'hud-orb':          { w: 280, h: 56,  r: 28 },
  'device-card':      { w: 420, h: 200, r: 36 },
  'device-connect':   { w: 420, h: 200, r: 36 },
  voice:              { w: 440, h: 180, r: 28 },
  home:               { w: 960, h: 180, r: 38 },
  'home-wide':        { w: 960, h: 180, r: 38 },
  'home-grid':        { w: 740, h: 420, r: 24 },
  settings:           { w: 760, h: 500, r: 32 },
  'mini-music':       { w: 296, h: 44, r: 22 },
  music:              { w: 460, h: 296, r: 28 },
  'lyrics-view':      { w: 460, h: 296, r: 28 },
  chat:             { w: 660, h: 270, r: 30 },
  sakhi:            { w: 660, h: 270, r: 30 },
  clipboard:        { w: 560, h: 300, r: 36 },
  'video-notes':    { w: 580, h: 420, r: 30 },
  calendar:         { w: 636, h: 368, r: 28 },
  drop:             { w: 560, h: 264, r: 36 },
  tray:             { w: 560, h: 200, r: 36 },
  'file-results':   { w: 580, h: 320, r: 28 },
  focus:            { w: 480, h: 260, r: 26 },
  quick:            { w: 420, h: 200, r: 20 },
  toast:            { w: 380, h: 76,  r: 28 },
  activity:         { w: 380, h: 76,  r: 28 },
  orb:              { w: 44,  h: 44,  r: 22 }
};

// Island Preferences & Settings Persistence
const SAVED_SETTINGS_KEY = 'sakhi_island_settings_v5';
function loadSavedSettings() {
  const defaults = {
    notchAttached: true,
    cornerRadius: 22,
    homeLayout: 'wide',
    dismissOnOutsideClick: true,
    hideInFullscreen: false,
    heySakhi: true,
    brightness: 86,
    volume: 100,
    micActive: true,
    recordNoiseFilter: true,
    speakReplies: true,
    offerClipboardAsk: true,
    homeGradientColor: '#168b9d',
    homeGradientStrength: 42,
    theme: 'mono',
    appTheme: (() => {
      try {
        const t = localStorage.getItem('eva.theme.v1');
        return t === 'glass' ? 'glass' : 'dark';
      } catch { return 'dark'; }
    })(),
    chatBgPreset: 'mono',
    dictationHotkey: 'CapsLock',
    dictationTriggerMode: 'long_press',
    dictationMode: 'flow',
    wisprEnabled: false,
    lyricsLanguage: 'auto',
    askToChangeModels: true,
    ttsVoice: 'af_heart',
    ttsDtype: 'system'
  };
  try {
    const raw = localStorage.getItem(SAVED_SETTINGS_KEY);
    if (raw) {
      const stored = JSON.parse(raw);
      return { ...defaults, ...stored, hideInFullscreen: stored.fullscreenVisibilityCustomized === true && stored.hideInFullscreen === true };
    }
  } catch {}
  return defaults;
}

export const islandSettings = loadSavedSettings();

export function saveIslandSettings(patch = {}) {
  const placementChanged = 'notchAttached' in patch && patch.notchAttached !== islandSettings.notchAttached;
  if ('hideInFullscreen' in patch) islandSettings.fullscreenVisibilityCustomized = true;
  if ('voiceAgent' in patch && !('developmentVoiceMode' in patch)) islandSettings.developmentVoiceMode = '';
  Object.assign(islandSettings, patch);
  try {
    localStorage.setItem(SAVED_SETTINGS_KEY, JSON.stringify(islandSettings));
  } catch {}
  applyIslandSettingsDOM({ skipPlacement: !placementChanged });

}

function isSideEdge(edge) {
  return edge === 'left' || edge === 'right';
}

function isCornerEdge(edge) {
  return edge === 'top-left' || edge === 'top-right' || edge === 'bottom-left' || edge === 'bottom-right';
}

function resolveIdleDimensions(edge) {
  if (isSideEdge(edge)) return { w: 54, h: 164, r: 26 };
  if (isCornerEdge(edge)) return { w: 240, h: 36, r: 26 };
  return { ...SIZES.idle };
}

function resolveIslandRadius(page, height, edgeOverride) {
  const edge = edgeOverride || shellEl?.dataset?.edge || (islandSettings.notchAttached ? 'top' : 'floating');
  const specR = (page === 'idle' ? resolveIdleDimensions(edge).r : SIZES[page]?.r) || 24;
  const pref = Number(islandSettings.cornerRadius);
  if (isCornerEdge(edge) && islandSettings.notchAttached) {
    return page === 'idle' ? 26 : Math.max(26, Math.min(34, (Number.isFinite(pref) && pref > 0 ? pref + 6 : 28)));
  }
  if (!Number.isFinite(pref) || pref <= 0) return specR;
  if (page === 'home' || page === 'home-wide' || page === 'home-grid' || page === 'settings') {
    return islandSettings.notchAttached ? specR : Math.min(38, pref + 6);
  }
  if (page === 'idle' && isSideEdge(edge)) {
    return Math.max(18, Math.min(27, pref + 2));
  }
  const h = Number(height) || SIZES[page]?.h || 56;
  return Math.max(12, Math.min(Math.floor(h / 2), pref));
}

function resolveCornerRadiusCss(edge, r, notchOn) {
  if (!notchOn || edge === 'floating') return `${r}px`;
  switch (edge) {
    case 'top-left':     return `0 0 ${r}px 0`;
    case 'top-right':    return `0 0 0 ${r}px`;
    case 'bottom-left':  return `0 ${r}px 0 0`;
    case 'bottom-right': return `${r}px 0 0 0`;
    case 'left':         return `0 ${r}px ${r}px 0`;
    case 'right':        return `${r}px 0 0 ${r}px`;
    case 'bottom':       return `${r}px ${r}px 0 0`;
    case 'top':
    default:             return `0 0 ${r}px ${r}px`;
  }
}

let widgetBackdropState = { url: '', displayBounds: null, winBounds: null, lum: 0.35, lumGrid: null };
let lastSyncedAppTheme = null;

function syncIslandDesktopGlass(forceRefresh = false) {
  if (!shellEl) return;
  const page = state?.currentPage || 'idle';
  const active = islandSettings.appTheme === 'glass' && !['idle', 'now-playing', 'hud-orb', 'recorder', 'recorder-settings'].includes(page);
  if (!active) {
    syncDesktopGlassLayer(shellEl, {}, {
      layerClass: 'island-desktop-glass',
      imgClass: 'island-desktop-img',
      lumVar: '--island-lum',
    });
    return;
  }
  const rect = shellEl.getBoundingClientRect();
  const dispBounds = widgetBackdropState.displayBounds || (
    Number.isFinite(Number(widgetBackdropState.width)) && Number.isFinite(Number(widgetBackdropState.height))
      ? { x: Number(widgetBackdropState.x) || 0, y: Number(widgetBackdropState.y) || 0, width: Number(widgetBackdropState.width), height: Number(widgetBackdropState.height) }
      : { x: 0, y: 0, width: window.screen?.width || 1920, height: window.screen?.height || 1080 }
  );
  const liveWinBounds = (Number.isFinite(window.screenX) && Number.isFinite(window.screenY) && window.innerWidth > 0 && window.innerHeight > 0)
    ? { x: Math.round(window.screenX), y: Math.round(window.screenY), width: window.innerWidth, height: window.innerHeight }
    : (widgetBackdropState.winBounds || null);
  syncDesktopGlassLayer(shellEl, {
    ...widgetBackdropState,
    displayBounds: dispBounds,
    winBounds: liveWinBounds,
  }, {
    layerClass: 'island-desktop-glass',
    imgClass: 'island-desktop-img',
    lumVar: '--island-lum',
    box: rect.width > 0 && rect.height > 0 ? { left: rect.left, top: rect.top, width: rect.width, height: rect.height } : null,
  });
  if (forceRefresh || !widgetBackdropState.url) {
    try { window.sakhi?.refreshWidgetBackdrop?.(); } catch {}
  }
}

export function applyIslandSettingsDOM({ skipPlacement = false } = {}) {
  if (!shellEl) return;
  const wrapper = document.getElementById('shell-wrapper');
  const notchOn = Boolean(islandSettings.notchAttached);
  if (notchOn) {
    shellEl.classList.add('notch-attached');
    shellEl.classList.remove('island-floating');
    if (wrapper) {
      wrapper.classList.add('notch-attached');
      wrapper.classList.remove('island-floating');
    }
  } else {
    shellEl.classList.remove('notch-attached');
    shellEl.classList.add('island-floating');
    if (wrapper) {
      wrapper.classList.remove('notch-attached');
      wrapper.classList.add('island-floating');
    }
  }
  const page = state?.currentPage || 'idle';
  const curH = SIZES[page]?.h || 36;
  const r = resolveIslandRadius(page, curH);
  const edge = shellEl.dataset.edge || (notchOn ? 'top' : 'floating');
  shellEl.style.setProperty('--island-radius', `${r}px`);
  shellEl.style.borderRadius = resolveCornerRadiusCss(edge, r, notchOn);
  document.documentElement.style.setProperty('--island-radius', `${r}px`);
  document.documentElement.style.setProperty('--accent', '#ffffff');
  document.documentElement.style.setProperty('--accent-tint', 'rgba(255, 255, 255, 0.16)');
  const rawGradColor = /^#[0-9a-f]{6}$/i.test(islandSettings.homeGradientColor || '') ? islandSettings.homeGradientColor : '#168b9d';
  const rawGradStrength = Number.isFinite(Number(islandSettings.homeGradientStrength)) ? Math.max(0, Math.min(100, Number(islandSettings.homeGradientStrength))) : 42;
  const effStrength = rawGradColor.toLowerCase() === '#000000' ? 0 : rawGradStrength;
  const hasHomeGrad = effStrength > 0;
  document.documentElement.style.setProperty('--home-gradient-color', rawGradColor);
  document.documentElement.style.setProperty('--home-gradient-strength', `${effStrength}%`);
  document.documentElement.style.setProperty('--home-gradient-wash', eased(rawGradColor, '180deg', 8, effStrength / 200));
  document.documentElement.setAttribute('data-home-has-gradient', hasHomeGrad ? 'true' : 'false');
  document.documentElement.style.setProperty('--dock-grad-color', hasHomeGrad ? rawGradColor : '#000000');
  document.documentElement.style.setProperty('--dock-grad-color-2', hasHomeGrad ? `color-mix(in oklab, ${rawGradColor} 62%, #38bdf8)` : '#000000');
  document.documentElement.style.setProperty('--voice-outline-c1', rawGradColor.toLowerCase() === '#000000' ? '#ffffff' : rawGradColor);
  document.documentElement.style.setProperty('--voice-outline-c2', rawGradColor.toLowerCase() === '#000000' ? '#38bdf8' : `color-mix(in oklab, ${rawGradColor} 62%, #38bdf8)`);
  const rawChatColor = /^#[0-9a-f]{6}$/i.test(islandSettings.chatGradientColor || '') ? islandSettings.chatGradientColor : '#4f46e5';
  const rawChatStrength = Number.isFinite(Number(islandSettings.chatGradientStrength)) ? Math.max(0, Math.min(100, Number(islandSettings.chatGradientStrength))) : 52;
  const effChatStrength = rawChatColor.toLowerCase() === '#000000' ? 0 : rawChatStrength;
  document.documentElement.style.setProperty('--chat-grad-color', rawChatColor);
  document.documentElement.style.setProperty('--chat-grad-strength', `${effChatStrength}`);
  document.documentElement.setAttribute('data-chat-grad-anim', islandSettings.chatGradientAnimated === false ? 'false' : 'true');
  const appTheme = islandSettings.appTheme === 'glass' ? 'glass' : 'dark';
  document.documentElement.setAttribute('data-app-theme', appTheme);
  document.documentElement.setAttribute('data-theme', appTheme);
  document.documentElement.style.colorScheme = 'dark';
  document.documentElement.setAttribute('data-glass-theme', appTheme === 'glass' ? 'liquid' : 'dark');
  document.documentElement.removeAttribute('data-glass-finish');
  document.documentElement.removeAttribute('data-glass-quality');
  document.documentElement.setAttribute('data-reduce-motion', islandSettings.reduceMotion ? 'true' : 'false');
  document.documentElement.setAttribute('data-perf-mode', islandSettings.perfMode ? 'true' : 'false');
  document.documentElement.setAttribute('data-aura-theme', 'mono');
  document.documentElement.setAttribute('data-theme-accent', 'mono');
  if (lastSyncedAppTheme !== appTheme) {
    lastSyncedAppTheme = appTheme;
    try { window.sakhi?.setWindowTheme?.(appTheme); } catch {}
  }
  if (typeof syncIslandDesktopGlass === 'function') syncIslandDesktopGlass(appTheme === 'glass');
  if (!skipPlacement) {
    try { window.sakhi?.app?.setNotchAttached?.(notchOn); } catch {}
    try { window.__sakhiPlaceIsland?.(); } catch {}
  }
}

if (typeof window !== 'undefined') {
  window.__sakhiRefreshCorners = () => {
    if (!shellEl) return;
    const page = state?.currentPage || 'idle';
    const r = resolveIslandRadius(page, SIZES[page]?.h || 36);
    const edge = shellEl.dataset.edge || (islandSettings.notchAttached ? 'top' : 'floating');
    shellEl.style.borderRadius = resolveCornerRadiusCss(edge, r, Boolean(islandSettings.notchAttached));
  };
}

// Drawer heights D (SPEC B2)
export const DRAWER_HEIGHTS = {
  text: 180,
  list: 220,
  stats: 150,
  watch: 170,
  shot: 120
};

// Unified Island State (Zero placeholder track/device defaults)
let isCurrentlyInteractive = null;
let goTransitionId = 0;
let goSettleTimer = null;
let lastExpandedAt = 0;
let islandWorkArea;
let widgetBootAt = Date.now();
function setWidgetInteractiveSynced(interactive, force = false) {
  const on = Boolean(interactive);
  if (force || isCurrentlyInteractive !== on) {
    isCurrentlyInteractive = on;
    try {
      if (window.sakhi?.win?.setInteractive) window.sakhi.win.setInteractive(on);
      else window.sakhi?.setWidgetInteractive?.(on);
    } catch {}
  }
}

const PLAYBACK_HIST_KEY = 'sakhi_playback_history_v1';
function loadPlaybackHistory() {
  try {
    const raw = localStorage.getItem(PLAYBACK_HIST_KEY);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) return arr.filter(t => t && t.title).slice(0, 10);
    }
  } catch {}
  return [];
}

export const state = {
  currentPage: 'idle',
  prevPage: 'idle',
  pinned: false,
  mascotState: 'idle', // 'idle' | 'listening' | 'thinking' | 'done'
  activeDrawer: null,
  awayMode: false,
  securityMode: true,
  mediaPlaying: false,
  pillShowLyrics: false,
  musicLyricsOpen: true,
  beatStyle: 'waves',
  recording: false,
  recordPhase: 'idle',
  recordSeconds: 0,
  recordTimer: null,
  recordMic: false,
  recordResolution: '',
  recordCam: false,
  recordCamShape: 'circle',
  recordCamBusy: false,
  recordMicBusy: false,
  recordRequestPending: false,
  recordPausePending: false,
  recordInkActive: false,
  recordInkPanel: false,
  recordInkTool: { kind: 'pen', color: INK_COLORS[0] },
  activeFile: null,
  latestText: '',
  openTimer: null,
  closeTimer: null,
  mediaPauseIdleTimer: null,
  currentAnim: null,
  currentTrack: null,
  playbackHistory: loadPlaybackHistory(),
  clipHistoryCount: 0,
  systemStats: {
    cpu: 0,
    ram: 0,
    ramUsedGB: 0,
    ramTotalGB: 0,
    disk: 0,
    diskUsedGB: 0,
    diskTotalGB: 0,
    tempC: 0,
    battery: null
  },
  brightness: islandSettings.brightness ?? 86,
  volume: islandSettings.volume ?? 100,
  micActive: islandSettings.micActive ?? true,
  tempC: 0,
  lyricsTimeline: null,
  trayFiles: [],
  lyricsRow: null,
  focus: {
    duration: 1500,
    remaining: 1500,
    running: false,
    timer: null,
    preset: 25,
    streak: 0
  },
  tasks: [],
  voiceActive: false,
  liveTranscript: '',
  audioLevel: 0,

  // HUD & Device States
  hud: {
    type: 'volume',
    val: 72,
    timer: null,
    isMuted: false,
    lastDir: 'up',
    isDragging: false
  },
  device: {
    name: 'Bluetooth Audio',
    kind: 'buds',
    phase: 'connected',
    battery: { l: null, r: null, case: null },
    charging: { l: false, r: false, case: false },
    timer: null,
    dismissTimer: null
  },
  voiceSession: {
    phase: 'idle',
    userPrompt: '',
    interimText: '',
    confirmedText: '',
    responseText: '',
    fullResponse: '',
    tokenTimer: null,
    autoCloseTimer: null,
    audioLevel: 0,
    heightOffset: 0
  },
  voiceBar: {
    active: false,
    phase: 'ready', // 'ready' | 'listening' | 'reading' | 'searching' | 'thinking' | 'responding' | 'done' | 'error'
    confirmedText: '',
    interimText: '',
    responseText: '',
    spokenCaption: '',
    clarification: null,
    screenRequest: null,
    screenReadCrop: null,
    screenText: '',
    screenAnswer: false,
    screenWatchId: null,
    pencilActive: false,
    circledBounds: null,
    localConfirmChip: '',
    audioLevel: 0,
    agent: 'sakhi',
    orbState: 'idle',
    height: 60,
    basicAccuracy: false
  },
  appUsage: null,
  fileResults: { query: '', files: [] },
  chatRevealBloom: false,
  musicVisualizerOnly: false,
  connectedDevice: null
};

let shellEl = null;
let contentEl = null;
let activePlannerCtrl = null;

// Intent Router (SPEC B5)
const SCREEN_TARGET = String.raw`(?:(?:my|the|this|current)\s+)?(?:screen|display|desktop)`;
const READ_SCREEN = new RegExp(String.raw`^(?:(?:read|scan|watch|monitor|check|look at|keep (?:an eye on|watching|monitoring|reading))(?: aloud)?\s+(?:(?:the )?text\s+(?:on|from)\s+)?${SCREEN_TARGET}(?: aloud)?|ocr)$`, 'i');
const STOP_SCREEN = new RegExp(String.raw`^(?:stop|quit|end|turn off)\s+(?:(?:reading|watching|monitoring|scanning)\s+${SCREEN_TARGET}|${SCREEN_TARGET}\s+(?:watch|monitor(?:ing)?|reading))$`, 'i');

const READ_DROPPED_FILE = /^(?:read|extract)(?: aloud)? (?:this|the|my) (?:dropped )?(?:file|document|pdf|image)(?: aloud)?$/i;

const INTENTS = [
  [READ_SCREEN, 'read-screen'],
  [READ_DROPPED_FILE, 'read-file'],
  [/^(?:(?:take|capture|grab|save) (?:a )?)?screen ?shot$|^(?:take a picture of|capture) (?:my |the )?(?:screen|display)$/i, 'screenshot'],
  [/^(?:start )?record(?:ing)?(?: (?:my|the))? (?:screen|display|desktop)$|^start screen recording$/i, 'record-screen'],
  [/^(?:(?:show|open|view) )?(?:my |the )?clipboard(?: history)?$/i, 'clipboard'],
  [/^(?:(?:show|check|view) )?(?:laptop|system|battery) health$/i, 'laptop-health'],
  [/^(?:show|reveal|go to) (?:my |the )?desktop$/i, 'show-desktop'],
  [/^(?:pause|play|resume|unpause|hold on)(?:\s+(?:(?:the|my|this|that)\s+)?(?:video|music|song|track|media|playback|youtube|spotify|something|screen|it|this|that))?(?:\s+(?:on|in)\s+(?:the\s+|my\s+)?screen)?$|^stop\s+(?:music|media|playback|video)$/i, 'play-pause'],
  [/^lock(?: (?:my |the )?(?:pc|computer|screen))?$/i, 'lock-pc'],
  [/^(?:toggle )?away mode$/i, 'away-mode'],
  [/^(?:open|show) (?:sakhi|(?:the )?(?:sakhi )?chat)$/i, 'open-sakhi'],
];

function localCommand(text) {
  return text.trim().replace(/^(?:(?:hey\s+)?(?:sakhi|saki)[,\s]+|please[,\s]+|(?:can|could|would|will) you\s+)+/i, '')
    .replace(/[.!?]+$/, '').replace(/,?\s+please$/i, '').replace(/\s+/g, ' ').trim();
}

applySprings();

export function initWidget(container = document.body) {
  enableGlassRefractIfChromium();
  container.innerHTML = `
    <svg width="0" height="0" style="position:absolute;pointer-events:none" aria-hidden="true">
      <filter id="glass-liquid" x="-10%" y="-10%" width="120%" height="120%" color-interpolation-filters="sRGB">
        <feTurbulence type="fractalNoise" baseFrequency="0.008 0.012" numOctaves="2" seed="7" result="n"/>
        <feGaussianBlur in="n" stdDeviation="2" result="nb"/>
        <feDisplacementMap in="SourceGraphic" in2="nb" scale="38" xChannelSelector="R" yChannelSelector="G"/>
      </filter>
    </svg>
    <div id="viewport">
      <div class="hotzone" id="hotzone" data-hit="true"></div>
      <div class="shell-wrapper notch-attached" id="shell-wrapper">
        <div class="shell-notch-ear left" id="ear-left"></div>
        <div class="shell notch-attached" id="island-shell" data-page="idle" data-hit="true" role="region" aria-label="Sakhi Island">
          <div class="shell-content" id="shell-content" data-hit="true"></div>
        </div>
        <div class="shell-notch-ear right" id="ear-right"></div>
      </div>
      <div class="planner-screen-overlay" id="planner-screen-overlay" data-hit="true" hidden></div>
    </div>
  `;

  shellEl = document.getElementById('island-shell');
  contentEl = document.getElementById('shell-content');
  state.tasks = getTodayTasksForHome();
  try { installScreenRecorder(); } catch {}
  window.sakhi?.onRecordingState?.(syncRecordingControls);
  window.sakhi?.cam?.onShapeChanged?.(syncRecordingCameraShape);
  void window.sakhi?.recordingState?.().then(syncRecordingControls).catch(() => {});
  startGlassObserver(shellEl);
  window.__sakhiGlass = glass;
  window.__sakhiRefreshGlass = () => refreshAllGlassLuminance(shellEl);
  window.__sakhiRefreshBackdrop = () => syncIslandDesktopGlass(true);
  const hotzoneEl = document.getElementById('hotzone');

  try {
    window.sakhi?.onWidgetBackdrop?.((b = {}) => {
      if (!b || typeof b !== 'object') return;
      widgetBackdropState = { ...widgetBackdropState, ...b };
      syncIslandDesktopGlass(false);
    });
  } catch {}
  try {
    hotzoneEl?.addEventListener('pointerenter', () => {
      if (islandSettings.appTheme === 'glass') window.sakhi?.refreshWidgetBackdrop?.();
    });
    window.addEventListener('focus', () => {
      if (islandSettings.appTheme === 'glass' && !['idle', 'now-playing', 'hud-orb'].includes(state.currentPage)) {
        window.sakhi?.refreshWidgetBackdrop?.();
      }
    });
  } catch {}

  let renderedPlacementEdge;
  window.__sakhiOnPlacementEdge = (nextEdge) => {
    if (!shellEl) return;
    if (nextEdge === renderedPlacementEdge) return;
    renderedPlacementEdge = nextEdge;
    const curPage = state?.currentPage || 'idle';
    if (curPage === 'idle' || curPage === 'home' || curPage === 'home-wide') {
      if (nextEdge && shellEl.dataset.edge !== nextEdge) {
        shellEl.dataset.edge = nextEdge;
      }
      go(curPage, { immediate: true });
    }
  };

  const init = SIZES.idle;
  shellEl.style.width = `${init.w}px`;
  shellEl.style.height = `${init.h}px`;
  shellEl.style.borderRadius = `${init.r}px`;

  applyIslandSettingsDOM();
  initPlacement(shellEl);
  {
    const bootEdge = shellEl.dataset.edge || (islandSettings.notchAttached ? 'top' : 'floating');
    const bootIdle = resolveIdleDimensions(bootEdge);
    shellEl.style.width = `${bootIdle.w}px`;
    shellEl.style.height = `${bootIdle.h}px`;
    shellEl.style.setProperty('--island-radius', `${bootIdle.r}px`);
    shellEl.style.borderRadius = resolveCornerRadiusCss(bootEdge, bootIdle.r, Boolean(islandSettings.notchAttached));
    try { window.sakhi?.win?.resize?.(bootIdle.w, bootIdle.h, { fullscreen: false }); } catch {}
    try { window.__sakhiPlaceIsland?.(true); } catch {}
  }
  renderCurrentPage();
  requestAnimationFrame(() => {
    try { window.__sakhiPlaceIsland?.(true); } catch {}
  });

  const isElectronRuntime = Boolean(window.sakhi?.isElectron) || /electron/i.test(navigator.userAgent || '');

  // In Electron, Wispr Flow runs strictly in its own dedicated floating window (?mode=wispr)
  // so it never duplicates or clips inside the Sakhi Island shell.
  if (isElectronRuntime) {
    window.sakhi?.sys?.getDictationHotkey?.().then((acc) => {
      if (acc && acc !== islandSettings.dictationHotkey) {
        saveIslandSettings({ dictationHotkey: acc });
      }
    }).catch(() => {});
    window.sakhi?.app?.onDictationHotkeyChanged?.((acc, triggerMode) => {
      const patch = {};
      if (acc) patch.dictationHotkey = acc;
      if (triggerMode === 'normal' || triggerMode === 'double_tap' || triggerMode === 'long_press') {
        patch.dictationTriggerMode = triggerMode;
      }
      if (Object.keys(patch).length) saveIslandSettings(patch);
    });
    const syncMode = (mode) => {
      if (mode !== 'flow' && mode !== 'pro') return;
      saveIslandSettings({ dictationMode: mode });
      const select = document.getElementById('set-wispr-mode');
      if (select) select.value = mode;
    };
    window.sakhi?.sys?.getDictationMode?.().then(syncMode).catch(() => {});
    window.sakhi?.app?.onDictationModeChanged?.(syncMode);
    window.sakhi?.app?.onWisprEnabledChanged?.((on) => {
      saveIslandSettings({ wisprEnabled: Boolean(on) });
      state.wispr = { ...(state.wispr || {}), open: Boolean(on) };
      if (state.currentPage === 'home' || state.currentPage === 'home-wide') {
        const btn = document.getElementById('home-wispr-btn');
        if (btn) btn.classList.toggle('is-active', Boolean(on));
      }
    });
    window.sakhi?.app?.onWisprListening?.((active) => {
      wakeEngine?.setExternalDictationActive?.(Boolean(active));
      if (!active) wakeEngine?.ensureHealthy?.();
    });
  } else {
    initWisprFlow({
      hotkey: islandSettings.dictationHotkey || 'CapsLock',
      triggerMode: islandSettings.dictationTriggerMode || 'long_press',
      dictationMode: islandSettings.dictationMode,
      onChange: (ws) => {
        state.wispr = ws;
        if (state.currentPage === 'home' || state.currentPage === 'home-wide') {
          const btn = document.getElementById('home-wispr-btn');
          if (btn) btn.classList.toggle('is-active', Boolean(ws.open));
        }
      }
    });
    if (islandSettings.wisprEnabled) {
      toggleWisprOpen(true);
    }
    window.addEventListener('keydown', (e) => {
      if (!islandSettings.wisprEnabled) return;
      const targetAcc = String(islandSettings.dictationHotkey || 'Alt+Z').toLowerCase();
      const parts = targetAcc.split('+').map(p => p.trim()).filter(Boolean);
      const keyPart = parts.pop() || '';
      const needCtrl = parts.includes('ctrl') || parts.includes('commandorcontrol');
      const needAlt = parts.includes('alt');
      const needShift = parts.includes('shift');
      const evKey = e.key === ' ' ? 'space' : e.key.toLowerCase();
      if (keyPart && evKey === keyPart && e.ctrlKey === needCtrl && e.altKey === needAlt && e.shiftKey === needShift) {
        if (document.activeElement?.id === 'set-wispr-hotkey-input') return;
        e.preventDefault();
        toggleWisprListening();
      }
    });
  }

  window.sakhi?.glow?.onStartCircle?.(() => {
    window.__sakhiCancelVoiceCapture?.();
    Object.assign(state.voiceBar, {
      active: true,
      remoteSource: false,
      phase: 'reading',
      pencilActive: true,
      circledBounds: null,
      circledOcrText: '',
      screenThumbnail: '',
      screenText: '',
      localConfirmChip: '',
      confirmedText: 'Circle anything on screen',
      interimText: '',
      spokenCaption: '',
      responseText: '',
    });
    go('voice-bar-active');
  });

  window.sakhi?.glow?.onRegionCircled?.((payload = {}) => {
    if (payload.cancelled && state.voiceBar.pencilActive) {
      state.voiceBar.pencilActive = false;
      if (['voice-bar', 'voice-bar-active'].includes(state.currentPage)) go(state.currentPage);
      return;
    }
    if (payload.error) {
      state.voiceBar.pencilActive = false;
      state.voiceBar.circledBounds = null;
      state.voiceBar.phase = 'error';
      state.voiceBar.responseText = payload.error;
      go('voice-bar-active');
      return;
    }
    if (!payload?.bounds) return;
    window.__sakhiCancelVoiceCapture?.();
    Object.assign(state.voiceBar, {
      active: true,
      remoteSource: false,
      phase: 'done',
      pencilActive: false,
      circledBounds: payload.bounds,
      circledOcrText: payload.ocrText || '',
      screenThumbnail: payload.preview || '',
      screenText: '',
      localConfirmChip: '',
      confirmedText: '',
      interimText: '',
      spokenCaption: '',
      responseText: '',
    });
    go('voice-bar-active');
    window.sakhi?.win?.setFocusable?.(true);
    window.sakhi?.win?.focus?.();
    requestAnimationFrame(() => document.getElementById('vb-text-input')?.focus());
    if (!String(payload.ocrText || '').trim()) {
      void window.sakhi?.actions?.run?.('ocr-read', payload.bounds)?.then?.((res) => {
        const text = String(res?.ocrText || res?.text || '').trim();
        if (text && state.voiceBar.circledBounds === payload.bounds) {
          state.voiceBar.circledOcrText = text;
          state.latestText = text;
          const form = document.getElementById('vb-selection-form');
          const preview = form?.querySelector('.vb-circled-text');
          if (preview) {
            preview.textContent = text;
            preview.classList.remove('is-empty');
          }
          const copyButton = form?.querySelector('#vb-extract-selection');
          copyButton?.setAttribute('aria-label', 'Copy text');
          const copyLabel = copyButton?.querySelector('span');
          if (copyLabel) copyLabel.textContent = 'Copy';
        }
      })?.catch?.(() => {});
    }
  });

  const connectBackendServices = async (attempt = 0) => {
    try {
      const apiBase = (typeof window !== 'undefined' && window.__SAKHI_API_BASE__)
        ? String(window.__SAKHI_API_BASE__).replace(/\/$/, '')
        : (typeof API_BASE === 'string' && API_BASE ? API_BASE : 'http://127.0.0.1:3007');
      const health = await fetch(`${apiBase}/api/health`, { signal: AbortSignal.timeout(1500) }).catch(() => null);
      if (!health || !health.ok) {
        if (attempt < 12) setTimeout(() => void connectBackendServices(attempt + 1), 1200);
        return;
      }
      startMobileCommandEventBridge(apiBase);
      if (islandSettings.ttsDtype !== 'system') {
        void window.__sakhiSyncTtsBackend?.({
          dtype: islandSettings.ttsDtype,
          voice: normalizeKokoroVoice(islandSettings.ttsVoice),
          speed: Number.isFinite(Number(islandSettings.ttsSpeed)) ? Number(islandSettings.ttsSpeed) : 1.16,
        });
      }
    } catch {
      if (attempt < 10) setTimeout(() => void connectBackendServices(attempt + 1), 1500);
    }
  };
  setTimeout(() => { void connectBackendServices(); }, 1400);

  let mobileEventsSource = null;
  let mobileEventsReconnect = null;
  let mobileAutoHideTimer = null;
  const activeMobileTurns = new Map();

  function cancelMobileAutoHide() {
    if (mobileAutoHideTimer) {
      clearTimeout(mobileAutoHideTimer);
      mobileAutoHideTimer = null;
    }
  }

  function scheduleMobileAutoHide(delayMs = 5500) {
    cancelMobileAutoHide();
    mobileAutoHideTimer = setTimeout(() => {
      mobileAutoHideTimer = null;
      if (state.currentPage === 'voice-bar-active' && state.voiceBar.remoteSource && ['done', 'error'].includes(state.voiceBar.phase)) {
        go('idle');
      }
    }, delayMs);
  }

  function startMobileCommandEventBridge(apiBase) {
    if (mobileEventsSource || typeof EventSource !== 'function') return;
    const open = () => {
      if (mobileEventsSource) return;
      const es = new EventSource(`${apiBase}/api/events?replay=0`);
      mobileEventsSource = es;
      es.onmessage = (ev) => {
        let frame;
        try { frame = JSON.parse(ev.data); } catch { return; }
        if (!frame || typeof frame.type !== 'string') return;

        if (frame.type === 'agent.selected' && frame.payload?.agent) {
          state.voiceBar.agent = frame.payload.agent;
          setVoiceBarAgent(frame.payload.agent, state.voiceBar.orbState);
          return;
        }
        if (frame.type === 'agent.handoff' && frame.payload?.to) {
          state.voiceBar.agent = frame.payload.to;
          state.voiceBar.orbState = 'transition';
          setVoiceBarAgent(frame.payload.to, 'transition');
          return;
        }
        if (frame.type === 'orb.state' && frame.payload?.state) {
          if (frame.payload.agent) state.voiceBar.agent = frame.payload.agent;
          state.voiceBar.orbState = frame.payload.state;
          setVoiceBarAgent(state.voiceBar.agent, frame.payload.state);
          return;
        }
        if (frame.type === 'mobile.command') {
          const p = frame.payload || {};
          const devName = String(p.deviceName || 'Phone');
          const msg = String(p.message || '').trim();
          const phase = String(p.phase || 'thinking');
          const ch = p.id && p.deviceId ? `mobile:${p.deviceId}:${p.id}` : '';
          if (ch && msg) activeMobileTurns.set(ch, { deviceName: devName, message: msg });

          const localVoiceBusy = state.currentPage === 'voice-bar-active' && !state.voiceBar.remoteSource &&
            ['listening', 'thinking', 'planning', 'executing', 'responding'].includes(state.voiceBar.phase);
          if (localVoiceBusy) return;

          if (phase === 'idle') {
            if (state.currentPage === 'voice-bar-active' && state.voiceBar.remoteSource && state.voiceBar.phase === 'listening') {
              go('idle');
            }
            return;
          }

          cancelMobileAutoHide();
          Object.assign(state.voiceBar, {
            active: true,
            remoteSource: true,
            phase: phase === 'done' || phase === 'error' || phase === 'listening' ? phase : 'thinking',
            confirmedText: msg ? `${devName}: ${msg}` : `${devName}: Listening…`,
            interimText: '',
            localConfirmChip: p.source === 'voice' ? 'From Mobile Voice' : 'From Mobile',
            responseText: (phase === 'done' || phase === 'error') ? String(p.reply || '') : '',
            spokenCaption: '',
            clarification: null,
            permission: null,
          });
          if (!syncVoiceBarTranscriptInPlace()) go('voice-bar-active');
          if (phase === 'done' || phase === 'error') scheduleMobileAutoHide(5500);
          return;
        }

        if (typeof frame.channel === 'string' && frame.channel.startsWith('mobile:')) {
          const meta = activeMobileTurns.get(frame.channel) || { deviceName: 'Phone', message: '' };
          const p = frame.payload || {};
          const localVoiceBusy = state.currentPage === 'voice-bar-active' && !state.voiceBar.remoteSource &&
            ['listening', 'thinking', 'planning', 'executing', 'responding'].includes(state.voiceBar.phase);
          if (localVoiceBusy) return;

          if (frame.type === 'planner.stage') {
            cancelMobileAutoHide();
            Object.assign(state.voiceBar, {
              active: true,
              remoteSource: true,
              phase: 'planning',
              confirmedText: meta.message ? `${meta.deviceName}: ${meta.message}` : meta.deviceName,
              localConfirmChip: String(p.description || p.stage || 'Planning…'),
            });
            if (!syncVoiceBarTranscriptInPlace()) go('voice-bar-active');
          } else if (frame.type === 'tool.started') {
            cancelMobileAutoHide();
            Object.assign(state.voiceBar, {
              active: true,
              remoteSource: true,
              phase: 'executing',
              localConfirmChip: String(p.title || p.tool || 'Working…'),
            });
            if (!syncVoiceBarTranscriptInPlace()) go('voice-bar-active');
          } else if (frame.type === 'response.chunk' && typeof p.text === 'string') {
            cancelMobileAutoHide();
            state.voiceBar.active = true;
            state.voiceBar.remoteSource = true;
            state.voiceBar.phase = 'responding';
            state.voiceBar.responseText = (state.voiceBar.responseText || '') + p.text;
            if (!syncVoiceBarTranscriptInPlace()) go('voice-bar-active');
          } else if (frame.type === 'response.completed') {
            state.voiceBar.phase = 'done';
            state.voiceBar.remoteSource = true;
            if (!syncVoiceBarTranscriptInPlace()) go('voice-bar-active');
            scheduleMobileAutoHide(6000);
            activeMobileTurns.delete(frame.channel);
          } else if (frame.type === 'notification' && p.level === 'error') {
            state.voiceBar.phase = 'error';
            state.voiceBar.remoteSource = true;
            state.voiceBar.responseText = String(p.message || 'Mobile command failed.');
            if (!syncVoiceBarTranscriptInPlace()) go('voice-bar-active');
            scheduleMobileAutoHide(5500);
            activeMobileTurns.delete(frame.channel);
          }
        }
      };
      es.onerror = () => {
        try { es.close(); } catch {}
        if (mobileEventsSource === es) mobileEventsSource = null;
        if (!mobileEventsReconnect) {
          mobileEventsReconnect = setTimeout(() => {
            mobileEventsReconnect = null;
            open();
          }, 3000);
        }
      };
    };
    open();
  }

  // Synchronize OS-level window hit-test with current island geometry
  // Use #island-shell bounding rect directly so WAAPI / layout transitions never
  // cause elementFromPoint() to misreport HTML and lock the homepage as click-through.
  let isPointerDown = false;
  let pointerDownAt = 0;
  let pointerDownTimer = null;

  const setPointerDown = (down) => {
    isPointerDown = down;
    pointerDownAt = down ? Date.now() : 0;
    clearTimeout(pointerDownTimer);
    if (down) {
      pointerDownTimer = setTimeout(() => {
        if (!document.documentElement.classList.contains('island-positioning')) {
          isPointerDown = false;
          pointerDownAt = 0;
        }
      }, 900);
    }
  };
  window.__sakhiResetPointerDown = () => setPointerDown(false);

  const updateInteractive = (interactive, force = false) => {
    setWidgetInteractiveSynced(interactive, force);
  };

  let hitRaf = 0;
  let pendingHitX = 0;
  let pendingHitY = 0;
  const checkHit = (clientX, clientY, buttons = undefined, forceSync = false) => {
    window.__sakhiLastPtr = { x: clientX, y: clientY };
    if (document.documentElement.classList.contains('island-positioning')) return;
    if (buttons !== undefined && (buttons & 1) === 0 && !document.documentElement.classList.contains('island-positioning')) {
      setPointerDown(false);
    }
    if (isPointerDown && pointerDownAt && Date.now() - pointerDownAt > (buttons === undefined ? 250 : 900) && !document.documentElement.classList.contains('island-positioning')) {
      setPointerDown(false);
    }
    if (isPointerDown) return;
    const r = shellEl?.getBoundingClientRect();
    const insideShell = Boolean(
      r && r.width > 0 && r.height > 0 &&
      clientX >= r.left && clientX <= r.right &&
      clientY >= r.top && clientY <= r.bottom
    );
    if (state.currentPage === 'idle' || state.currentPage === 'now-playing') {
      const margin = 6;
      const inPillArea = Boolean(
        r && r.width > 0 && r.height > 0 &&
        clientX >= r.left - margin && clientX <= r.right + margin &&
        clientY >= r.top - margin && clientY <= r.bottom + margin
      );
      updateInteractive(inPillArea, forceSync);
      return;
    }
    if (insideShell || shellEl?.dataset.morphing === '1') {
      updateInteractive(true, forceSync);
      return;
    }
    const target = document.elementFromPoint(clientX, clientY);
    const isHit = Boolean(
      target && (
        target.closest('[data-hit="true"], [data-hit], .shell, #island-shell, .idle-pane, .sakhi-chat-panel') ||
        target.id === 'island-shell' ||
        (target.classList && target.classList.contains('shell'))
      )
    );
    updateInteractive(isHit, forceSync);
  };

  // Keep master mode & bounds synced cleanly across child windows (e.g. waking from orb or resizing)
  window.sakhi?.mode?.onChanged?.((mode) => {
    state.sakhiMasterMode = mode || 'ON';
    if (state.currentPage === 'settings') renderCurrentPage();
  });
  window.sakhi?.win?.onBoundsSynced?.((bounds) => {
    if (bounds?.placementStage) return;
    const oldArea = islandWorkArea;
    islandWorkArea = bounds.workArea;
    const resizedDisplay = oldArea && islandWorkArea &&
      (oldArea.width !== islandWorkArea.width || oldArea.height !== islandWorkArea.height);
    setPointerDown(false);
    isCurrentlyInteractive = null;
    try {
      window.__sakhiPlaceIsland?.(true);
      window.__sakhiShapeIsland?.();
      syncIslandDesktopGlass(false);
    } catch {}
    requestAnimationFrame(() => {
      try {
        if (resizedDisplay && ['home-wide', 'home-grid'].includes(state.currentPage)) {
          go('home', { immediate: true });
        }
        window.__sakhiPlaceIsland?.(true);
        window.__sakhiShapeIsland?.();
        syncIslandDesktopGlass(false);
        const lp = window.__sakhiLastPtr;
        if (state.currentPage !== 'idle' && state.currentPage !== 'now-playing') {
          updateInteractive(true, true);
        } else if (lp && Number.isFinite(lp.x) && Number.isFinite(lp.y)) {
          checkHit(lp.x, lp.y, 0, true);
        } else {
          updateInteractive(false, true);
        }
      } catch {}
    });
  });

  // Initialize System Volume & Brightness State Machine (Prompt v4 Section 5)
  try {
    initSysStateSync();
    subscribeVolume((vol) => {
      state.volume = vol.value;
      state.isMuted = vol.muted;
      updateLiveSlidersDOM();
    });
    subscribeBrightness((b) => {
      state.brightness = b.value;
      updateLiveSlidersDOM();
    });
    onSystemHudTrigger(({ type, value, muted }) => {
      if (!['idle', 'now-playing', 'hud-orb'].includes(state.currentPage)) return;
      if (Date.now() - widgetBootAt > 2600) showHud(type, value);
      if (type === 'volume' && typeof muted === 'boolean') {
        state.hud.isMuted = muted;
        if (typeof updateHudOrbDOM === 'function') updateHudOrbDOM();
      }
    });
  } catch (err) {
    console.warn('[initWidget] sysState initialization error:', err);
  }

  // Fallback to OS cursor polling so Windows Chromium { forward: true } never leaves the pill click-through.
  let wasCursorInShell = false;
  window.sakhi?.win?.onCursor?.((pt) => {
    if (document.documentElement.classList.contains('island-positioning')) return;
    if (!pt || !Number.isFinite(pt.x) || !Number.isFinite(pt.y)) {
      wasCursorInShell = false;
      window.__sakhiLastPtr = null;
      if (isPointerDown && pointerDownAt && Date.now() - pointerDownAt > 250) setPointerDown(false);
      if (state.currentPage === 'idle' || state.currentPage === 'now-playing') {
        updateInteractive(false);
      }
      return;
    }
    const r = shellEl?.getBoundingClientRect();
    const inShellNow = Boolean(r && r.width > 0 && r.height > 0 && pt.x >= r.left && pt.x <= r.right && pt.y >= r.top && pt.y <= r.bottom);
    const forceRecover = inShellNow && (!wasCursorInShell || isCurrentlyInteractive === null);
    wasCursorInShell = inShellNow;
    checkHit(pt.x, pt.y, undefined, forceRecover);
  });

  window.addEventListener('blur', () => {
    wasCursorInShell = false;
    isCurrentlyInteractive = null;
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      wasCursorInShell = false;
      isCurrentlyInteractive = null;
      return;
    }
    isCurrentlyInteractive = null;
    setPointerDown(false);
    requestAnimationFrame(() => {
      try {
        window.__sakhiPlaceIsland?.(true);
        window.__sakhiShapeIsland?.();
      } catch {}
    });
  });

  window.addEventListener('pointermove', (e) => {
    pendingHitX = e.clientX;
    pendingHitY = e.clientY;
    const btns = e.buttons;
    if (!hitRaf) {
      hitRaf = requestAnimationFrame(() => {
        hitRaf = 0;
        checkHit(pendingHitX, pendingHitY, btns);
      });
    }
  }, { capture: true, passive: true });

  window.addEventListener('pointerdown', (e) => {
    setPointerDown(true);
    updateInteractive(true, true);
    if (e.target?.closest?.('input, textarea, select, [contenteditable="true"]')) {
      try {
        window.sakhi?.win?.setFocusable?.(true);
        window.sakhi?.win?.focus?.();
      } catch {}
    }
  }, true);

  window.addEventListener('mousedown', () => {
    setPointerDown(true);
    updateInteractive(true, true);
  }, true);

  window.addEventListener('pointerup', (e) => {
    setPointerDown(false);
    checkHit(e.clientX, e.clientY, 0);
  }, true);

  window.addEventListener('mouseup', (e) => {
    setPointerDown(false);
    checkHit(e.clientX, e.clientY, 0);
  }, true);

  window.addEventListener('pointercancel', () => {
    setPointerDown(false);
  }, true);

  window.addEventListener('blur', () => {
    if (document.documentElement.classList.contains('island-positioning')) return;
    setPointerDown(false);
  });

  shellEl.addEventListener('mouseenter', () => updateInteractive(true, true));
  shellEl.addEventListener('pointerenter', () => updateInteractive(true, true));

  // Hotzone only intercepts drops/hover when not idle-passthrough
  if (hotzoneEl && state.currentPage !== 'idle') {
    hotzoneEl.addEventListener('mouseenter', () => updateInteractive(true));
  }

  shellEl.addEventListener('click', (e) => {
    if (state.currentPage === 'idle' || state.currentPage === 'now-playing') {
      if (e.target.closest('button')) return;
      e.stopPropagation();
      lastExpandedAt = Date.now();
      setWidgetInteractiveSynced(true, true);
      go('home');
      try { window.sakhi?.win?.focus?.(); } catch {}
    } else if (state.currentPage === 'compact' && !e.target.closest('button')) {
      e.stopPropagation();
      lastExpandedAt = Date.now();
      setWidgetInteractiveSynced(true, true);
      go('home');
      try { window.sakhi?.win?.focus?.(); } catch {}
    }
  });

  function dismissIslandFromOutside() {
    if (!islandSettings.dismissOnOutsideClick) return;
    if (document.documentElement.classList.contains('island-positioning')) return;
    if (isRecorderPage() || ['idle', 'now-playing', 'calendar'].includes(state.currentPage) || state.pinned) return;
    if (state.voiceBar.pencilActive || state.voiceBar.circledBounds) return;
    go('idle');
  }

  const islandAuxiliary = '#planner-screen-overlay, #eg-root, #wispr-flow-root, .mp-root';
  window.addEventListener('pointerdown', event => {
    if (event.composedPath().includes(shellEl) || event.target?.closest?.(islandAuxiliary)) return;
    dismissIslandFromOutside();
  }, true);
  // A click-through window never receives the desktop's pointerdown event.
  window.sakhi?.win?.onDesktopPress?.(({ x, y, at }) => {
    if (at < lastExpandedAt) return;
    const { left, top, right, bottom } = shellEl.getBoundingClientRect();
    if (x >= left && x <= right && y >= top && y <= bottom) return;
    if (document.elementFromPoint(x, y)?.closest(islandAuxiliary)) return;
    dismissIslandFromOutside();
  });

  window.sakhi?.app?.onCollapse?.((toggle) => {
    if (toggle === false) {
      state.pinned = false;
      if (state.currentPage !== 'idle' && state.currentPage !== 'now-playing') go('idle');
      return;
    }
    if (toggle && ['idle', 'now-playing'].includes(state.currentPage)) {
      go('home');
      return;
    }
    if (state.currentPage === 'calendar') return;
    if (state.currentPage !== 'idle' && !state.pinned) {
      go('idle');
    }
  });
  window.sakhi?.app?.onOpenHome?.(() => {
    go('home');
    try { window.sakhi?.win?.focus?.(); } catch {}
  });
  initActivityCards(go, () => state.currentPage);
  window.sakhi?.app?.setHiddenInFullscreen?.(Boolean(islandSettings.hideInFullscreen));
  window.sakhi?.watch?.onEvent?.(({ id, text, error }) => {
    const voice = state.voiceBar;
    if (voice.screenWatchId !== id || state.currentPage !== 'voice-bar-active' || !['done', 'error'].includes(voice.phase) || voice.pencilActive || voice.circledBounds) return;
    const reply = error || text || 'No readable text found. Still watching for changes.';
    if (reply === voice.responseText) return;
    voice.screenText = error ? '' : text;
    const body = document.getElementById('vb-reply-body');
    if (!error && voice.phase === 'done' && body) {
      voice.responseText = reply;
      body.textContent = reply;
      return;
    }
    setSiriPhase(error ? 'error' : 'done', 'Watching screen', reply);
  });

  // Global Hotkeys: Ctrl+Alt+Space = Voice/Siri Pill, Esc = Close
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.altKey && e.code === 'Space') {
      e.preventDefault();
      window.__sakhiTriggerWake?.();
      return;
    }

    if (state.currentPage === 'calendar') {
      const inInput = ['input', 'textarea', 'select'].includes(document.activeElement?.tagName?.toLowerCase());
      if (e.key === 'Escape') {
        e.preventDefault();
        if (calViewState.modal) {
          if (typeof window.__sakhiCloseCalModal === 'function') window.__sakhiCloseCalModal();
          else {
            calViewState.modal = null;
            renderCurrentPage();
          }
        } else {
          go('home');
        }
        return;
      }
      if (!inInput && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (e.key.toLowerCase() === 'n' || e.key === '/') {
          e.preventDefault();
          document.getElementById('cal-quick-add-input')?.focus();
          return;
        }
      }
    }

    if (e.key === 'Escape') {
      if (document.getElementById('voice-agent-dialog')?.open) return;
      if (state.recordInkActive) {
        void updateRecordingInk(null);
        return;
      }
      state.pinned = false;
      if (isRecorderPage()) {
        if (state.currentPage === 'recorder-settings') go('recorder');
        else closeRecordingControls();
      } else if (state.currentPage === 'activity') {
        closeActivityCard();
      } else if (state.activeDrawer) {
        closeDrawer();
      } else if (['hud-orb', 'device-connect', 'voice', 'voice-bar', 'voice-bar-active', 'siri-pill', 'sakhi', 'chat', 'settings'].includes(state.currentPage)) {
        go('home');
      } else if (state.currentPage !== 'idle') {
        go('idle');
      }
    }
  });

  // Local Wake Word Spotter ("Hey Sakhi") + STT + Kokoro TTS Voice Bar pipeline
  let wakeEngine = null;
  let activeSttStop = null;
  let activeVoiceStream = null;
  let interruptedVoiceStream = null;
  let heldVoiceUtterance = null;
  let voiceSttAbort = null;
  let localWaitReplyIndex = 0;
  let handledCurrentUtterance = false;
  let ttsMeterTimer = null;
  const sttProvider = new SttProvider({
    engine: islandSettings.sttEngine || 'fast',
    language: islandSettings.sttLanguage || 'en-IN',
    whisperEndpoint: islandSettings.whisperEndpoint || ''
  });

  const stopTtsMeter = () => {
    if (ttsMeterTimer) {
      registry.clearInterval(ttsMeterTimer);
      ttsMeterTimer = null;
    }
  };

  const startTtsMeter = () => {
    stopTtsMeter();
    const samples = new Float32Array(2048);
    ttsMeterTimer = registry.setInterval(() => {
      const analyser = voiceOutput.analyser;
      if (!analyser || document.hidden || state.currentPage !== 'voice-bar-active') return;
      if (analyser.fftSize !== samples.length) analyser.fftSize = samples.length;
      analyser.getFloatTimeDomainData(samples);
      let energy = 0;
      for (const sample of samples) energy += sample * sample;
      const rms = Math.min(1, Math.sqrt(energy / samples.length) * 5);
      if (rms > 0.025) setVoiceBarWaveState('responding');
      setVoiceBarWaveAudio({ rms, pitch: rms > 0.05 ? voicePitch(samples, analyser.context.sampleRate) : null });
    }, 50);
  };

  const VALID_KOKORO_VOICE_RE = /^[a-z]{2}_[a-z0-9_]+$/i;
  const normalizeKokoroVoice = (voiceName) => {
    const clean = typeof voiceName === 'string' ? voiceName.trim() : '';
    return VALID_KOKORO_VOICE_RE.test(clean) ? clean : 'af_heart';
  };
  if (islandSettings.ttsVoice && !VALID_KOKORO_VOICE_RE.test(String(islandSettings.ttsVoice).trim())) {
    saveIslandSettings({ ttsVoice: 'af_heart' });
  }

  let captionTimers = [];
  let captionTurn = -1;
  const clearCaptionTimers = () => {
    captionTimers.forEach(id => clearTimeout(id));
    captionTimers = [];
  };

  let previewActive = false;
  function updateVoicePreview(message, active = false) {
    const status = document.getElementById('set-voice-preview-status') || document.getElementById('set-voice-agent-sample-status');
    const button = document.getElementById('set-voice-preview-btn') || document.getElementById('set-voice-agent-sample');
    if (status) {
      status.textContent = message;
      status.hidden = !message;
    }
    if (button) {
      button.textContent = active ? 'Stop preview' : button.id === 'set-voice-agent-sample' ? 'Preview voice' : 'Preview';
      button.setAttribute('aria-pressed', String(active));
    }
  }

  let chatLiveRelistenTimer = null;
  let liveRelistenGuardTimer = null;
  let voiceErrorRelistenTimer = null;
  const scheduleLiveRelistenGuard = (delayMs = 450) => {
    clearTimeout(liveRelistenGuardTimer);
    liveRelistenGuardTimer = setTimeout(() => {
      if (state.currentPage !== 'voice-bar-active') return;
      if (!state.voiceBar.autoListenAfterReply) return;
      if (activeVoiceStream || voiceOutput.busy) {
        scheduleLiveRelistenGuard();
        return;
      }
      state.voiceBar.autoListenAfterReply = false;
      startVoiceBarCapture('', false, Boolean(state.voiceBar.clarification || state.voiceBar.permission));
    }, delayMs);
  };
  const voiceOutput = new VoiceOutput({
    voice: normalizeKokoroVoice(islandSettings.ttsVoice),
    dtype: islandSettings.ttsDtype || 'system',
    preferSystemVoice: islandSettings.ttsDtype === 'system',
    speed: Number.isFinite(Number(islandSettings.ttsSpeed)) ? Number(islandSettings.ttsSpeed) : 1.16,
    onCaption: ({ turn, n, text, at, ms, agent }) => {
      if (!text || state.voiceBar.screenText || state.voiceBar.screenAnswer) return;
      if (turn !== captionTurn) {
        captionTurn = turn;
        clearCaptionTimers();
      }
      const delay = Math.max(0, (at || Date.now()) - Date.now());
      const words = text.trim().split(/\s+/).filter(Boolean);
      const tId = setTimeout(() => {
        if (state.currentPage !== 'voice-bar-active' || state.voiceBar.screenText || state.voiceBar.screenAnswer) return;
        if (agent) {
          state.voiceBar.agent = agent;
          setVoiceBarAgent(agent, 'speaking');
        }
        state.voiceBar.spokenCaption = words.slice(0, Math.max(3, Math.ceil(words.length / 2))).join(' ');
        setVoiceBarCaption(state.voiceBar.spokenCaption);
        if (words.length > 4) {
          const midId = setTimeout(() => {
            if (state.currentPage !== 'voice-bar-active' || state.voiceBar.screenText || state.voiceBar.screenAnswer) return;
            state.voiceBar.spokenCaption = text.trim();
            setVoiceBarCaption(state.voiceBar.spokenCaption);
          }, Math.max(180, Math.round((ms || 1200) * 0.42)));
          captionTimers.push(midId);
        } else {
          state.voiceBar.spokenCaption = text.trim();
          setVoiceBarCaption(state.voiceBar.spokenCaption);
        }
      }, delay);
      captionTimers.push(tId);
    },
    onSentence: () => {
      if (previewActive) updateVoicePreview('Playing voice preview…', true);
    },
    onSpeakingChange: (speaking) => {
      clearTimeout(chatLiveRelistenTimer);
      if (!speaking && previewActive) {
        previewActive = false;
        updateVoicePreview("Preview finished.");
      }
      chatVoiceHandlers?.onSpeaking?.(speaking);
      state.voiceBar.audioPlaying = speaking;
      wakeEngine?.setSelfSpeaking?.(speaking);
      if (speaking) {
        clearTimeout(liveRelistenGuardTimer);
        startTtsMeter();
      } else {
        clearTimeout(liveRelistenGuardTimer);
        stopTtsMeter();
        if (state.currentPage === 'voice-bar-active' && !activeVoiceStream &&
            (state.voiceBar.phase === 'responding' || state.voiceBar.phase === 'done')) {
          if (state.voiceBar.responseText) {
            state.voiceBar.spokenCaption = '';
          }
          state.voiceBar.phase = 'done';
          setVoiceBarWaveState('done');
          document.getElementById('voice-bar')?.setAttribute('data-phase', 'done');
          if (!state.voiceBar.permission && !document.activeElement?.closest?.('#voice-bar')) {
            const vbReply = document.getElementById('vb-reply-body');
            if (vbReply && state.voiceBar.responseText) vbReply.textContent = state.voiceBar.responseText;
          }
          if (state.voiceBar.autoListenAfterReply) {
            state.voiceBar.autoListenAfterReply = false;
            startVoiceBarCapture('', false, Boolean(state.voiceBar.clarification || state.voiceBar.permission), { preserveReply: true, preRollMs: 0 });
          } else {
            handledCurrentUtterance = false;
          }
        } else if (chatVoiceContinuous && !chatVoiceListening && ['chat', 'sakhi'].includes(state.currentPage)) {
          chatLiveRelistenTimer = setTimeout(() => {
            if (chatVoiceContinuous && !chatVoiceListening && ['chat', 'sakhi'].includes(state.currentPage)) {
              chatVoiceAgentBridge?.startCapture?.();
            }
          }, 160);
        }
      }
    },
    onFallback: (reason) => {
      if (previewActive) updateVoicePreview(reason, true);
      else showToast('Voice playback', reason);
    },
    onError: (err) => {
      const msg = err?.message || String(err || 'TTS error');
      console.warn('[Sakhi TTS]', msg);
      if (previewActive) {
        previewActive = false;
        updateVoicePreview(msg);
        voiceOutput.stop();
      } else {
        showToast('Voice playback unavailable', 'The reply is still on screen. ' + msg);
        if (state.currentPage === 'voice-bar-active' && state.voiceBar.autoListenAfterReply && !voiceOutput.speaking) {
          scheduleLiveRelistenGuard(180);
        }
      }
    }
  });

  window.addEventListener('storage', event => {
    if (event.key !== SAVED_SETTINGS_KEY || !event.newValue) return;
    const saved = loadSavedSettings();
    islandSettings.ttsVoice = normalizeKokoroVoice(saved.ttsVoice);
    islandSettings.ttsDtype = saved.ttsDtype || 'system';
    voiceOutput.setVoice(islandSettings.ttsVoice);
    voiceOutput.setDtype(islandSettings.ttsDtype);
    if (state.currentPage === 'settings') renderCurrentPage();
  });

  let wakeConversation = false;
  let addressedVoiceAgent = null;
  let lastSpokenReply = { norm: '', at: 0 };
  const normVoiceEcho = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
  const ECHO_GREETING_RE = /^(?:yes\s+)?(?:i\s+can\s+hear\s+you|i\s+hear\s+you|you\s+are\s+ready|i\s*m\s*(?:ready|here|listening)|ready|good\s+(?:morning|afternoon|evening))(?:\s+(?:yes\s+)?(?:i\s+can\s+hear\s+you|i\s+hear\s+you|you\s+are\s+ready|i\s*m\s*(?:ready|here|listening)))*$/;
  const isSelfEchoUtterance = (text) => {
    const n = normVoiceEcho(text);
    if (!n) return false;
    const withinWindow = Date.now() - lastSpokenReply.at < 5500;
    if (!withinWindow) return false;
    if (lastSpokenReply.norm && (n === lastSpokenReply.norm || lastSpokenReply.norm.includes(n) || n.includes(lastSpokenReply.norm))) {
      return true;
    }
    return ECHO_GREETING_RE.test(n);
  };

  function pickPredefinedAckPhrase(text) {
    const q = String(text || '').toLowerCase();
    if (/\b(screen|screenshot|display|what is on|look at|this error|fix this|read screen)\b/.test(q)) {
      return 'Hold on, let me look at your screen.';
    }
    if (/\b(find|search|where is|file|folder|document|pdf|download|desktop|have|read|edit|write|modify|update)\b/.test(q)) {
      return 'Let me see what I have.';
    }
    if (/\b(open|launch|start|run|play|youtube|spotify|chrome|browser|set|create|remind|note|type|click|volume|brightness)\b/.test(q)) {
      return 'Okay, let me set that up for you right now.';
    }
    if (/\b(analy[sz]e|compare|debug|check|review|code|error|bug|audit|summar[iy]ze)\b/.test(q)) {
      return 'Let me analyze that for you.';
    }
    return 'Okay, yeah, I got that. Let me think for a second.';
  }

  let prewarmPromise = null;
  window.__sakhiPrewarmSpeech = () => {
    if (prewarmPromise) return prewarmPromise;
    prewarmPromise = (async () => {
      try {
        if (islandSettings.ttsDtype === 'system') return;
        const list = wakeGreetings;
        const count = await voiceOutput.prewarmAcks?.(list);
        if (!count) {
          setTimeout(() => { void voiceOutput.prewarmAcks?.(list); }, 3500);
        }
      } catch {}
    })().finally(() => { prewarmPromise = null; });
    return prewarmPromise;
  };
  window.__sakhiSetTtsVoice = (voiceName) => {
    try {
      voiceOutput.setVoice(normalizeKokoroVoice(voiceName));
    } catch {}
  };
  window.__sakhiSetTtsDtype = (dtype) => {
    try {
      voiceOutput.setDtype(dtype || 'fp32');
    } catch {}
  };
  window.__sakhiSyncTtsBackend = async (patch = {}) => {
    try {
      const apiBase = (typeof window !== 'undefined' && window.__SAKHI_API_BASE__)
        ? String(window.__SAKHI_API_BASE__).replace(/\/$/, '')
        : (typeof API_BASE === 'string' && API_BASE ? API_BASE : 'http://127.0.0.1:3007');
      const res = await fetch(`${apiBase}/api/tts/config`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  };
  window.__sakhiSetTtsSpeed = (spd) => {
    try {
      voiceOutput.setSpeed(Number(spd) || 1.16);
    } catch {}
  };
  window.__sakhiStopVoicePreview = () => {
    if (!previewActive) return;
    previewActive = false;
    voiceOutput.stop();
    updateVoicePreview('');
  };
  window.__sakhiPreviewTtsVoice = (text = 'Hello. This is your selected voice.', agent) => {
    voiceOutput.setDtype(islandSettings.ttsDtype || 'system');
    voiceOutput.setVoice(agentVoice(agent, normalizeKokoroVoice(islandSettings.ttsVoice)));
    voiceOutput.setSpeed(Number(islandSettings.ttsSpeed) || 1.16);
    void voiceOutput.unlock().catch(() => {});
    voiceOutput.begin();
    previewActive = true;
    updateVoicePreview('Preparing audio…', true);
    voiceOutput.push(text);
    voiceOutput.finish();
  };

  const speakText = (text, { force = false, preferLocalVoice = false, cachedGreeting = false, agent = undefined } = {}) => {
    if ((!force && islandSettings.speakReplies === false) || !text) return;
    lastSpokenReply = { norm: normVoiceEcho(text), at: Date.now() };
    try {
      voiceOutput.setDtype(islandSettings.ttsDtype || 'system');
      voiceOutput.setVoice(agentVoice(agent, normalizeKokoroVoice(islandSettings.ttsVoice)));
      voiceOutput.setSpeed(Number(islandSettings.ttsSpeed) || 1.16);
      void voiceOutput.unlock().catch(() => {});
      voiceOutput.begin({ preferLocalVoice });
      if (!cachedGreeting || !voiceOutput.playPredefinedAck(text, { bundledFallback: true })) {
        voiceOutput.push(text);
      }
      voiceOutput.finish();
    } catch {}
  };
  window.__sakhiSpeakText = speakText;
  window.__sakhiStopSpeech = () => {
    try { voiceOutput.stop(); } catch {}
  };

  function escVb(s) {
    return String(s ?? '').replace(/[&<>"']/g, ch => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[ch]));
  }

  function syncVoiceBarTranscriptInPlace() {
    const bar = document.getElementById('voice-bar');
    if (!bar) return false;
    const vs = state.voiceBar || {};
    const phase = vs.phase || 'listening';
    bar.setAttribute('data-phase', phase);
    setVoiceBarWaveState(phase);

    const stack = bar.querySelector('.vb-stream-stack');
    const liveSpeech = String(vs.confirmedText || vs.interimText || '').trim();
    const showLive = !vs.screenAnalysis && !vs.responseText && (Boolean(liveSpeech) || phase === 'listening' || phase === 'transcribing');
    let liveRow = document.getElementById('vb-transcript-live');
    if (showLive) {
      if (!liveRow && stack) {
        liveRow = document.createElement('div');
        liveRow.className = 'vb-transcript-row';
        liveRow.id = 'vb-transcript-live';
        liveRow.setAttribute('aria-live', 'polite');
        stack.prepend(liveRow);
      }
      if (liveRow) {
        liveRow.classList.toggle('is-placeholder', !liveSpeech);
        liveRow.textContent = liveSpeech || (phase === 'transcribing' ? 'Transcribing…' : 'Listening…');
        liveRow.scrollLeft = liveRow.scrollWidth;
      }
    } else if (liveRow) {
      liveRow.remove();
    }

    let replyRow = document.getElementById('vb-sakhi-scroll');
    const phaseLabel = phase === 'listening' ? '' : voicePhaseLabel(phase);
    const hasReplyContent = Boolean(vs.responseText || phaseLabel || vs.localConfirmChip);
    if (hasReplyContent) {
      if (!replyRow && stack) {
        replyRow = document.createElement('div');
        replyRow.className = 'vb-reply-row scroll-masked';
        replyRow.id = 'vb-sakhi-scroll';
        stack.appendChild(replyRow);
      }
      if (replyRow) {
        replyRow.innerHTML = `
          ${vs.localConfirmChip && !vs.responseText ? `<span class="vb-confirm-chip">✓ ${escVb(vs.localConfirmChip)}</span>` : ''}
          ${phaseLabel && !vs.responseText ? `<span class="vb-phase-text" id="vb-phase-text" role="status">${phaseLabel}</span>` : ''}
          <span class="vb-reply-body" id="vb-reply-body">${escVb(vs.responseText || '')}</span>
        `;
        replyRow.scrollLeft = replyRow.scrollWidth;
        replyRow.scrollTop = replyRow.scrollHeight;
      }
    } else if (replyRow) {
      replyRow.remove();
    }

    const needed = vs.screenText ? 136 : 48;
    if (Math.abs(needed - (vs.height || 48)) > 2 && shellEl) {
      state.voiceBar.height = needed;
      shellEl.style.height = `${needed}px`;
      window.sakhi?.win?.resize?.(vs.screenText ? 380 : 336, needed);
    }
    return true;
  }

  async function handleVoiceTranscript(transcriptText, { utteranceId = '', via = 'voice' } = {}) {
    const clean = normalizeSpokenEnglish(String(transcriptText || '')).trim();
    if (!clean) {
      state.voiceBar.phase = 'error';
      state.voiceBar.responseText = 'Did not catch that. Try again.';
      go('voice-bar-active');
      return;
    }

    const answeringPermission = Boolean(state.voiceBar.permission);
    const previousQuestion = state.voiceBar.clarification;
    const answeringProfile = Boolean(previousQuestion);
    handledCurrentUtterance = true;
    if (activeSttStop) { try { activeSttStop(); } catch {} activeSttStop = null; }
    wakeEngine?.cancelCommandCapture?.();

    const lower = clean.toLowerCase();
    const command = localCommand(clean);
    if (answeringPermission && /^(allow|yes|approve|okay|ok|sure|go ahead|always|deny|no|cancel|stop)\b/i.test(lower)) {
      const permId = state.voiceBar.permission?.id || '';
      const granted = !/^(deny|no|cancel|stop)\b/i.test(lower);
      const remember = /\balways\b/i.test(lower);
      await answerVoicePermission({ id: permId, granted, remember, via, utteranceId, said: clean });
      return;
    }
    if (via === 'voice' && activeVoiceStream && interruptedVoiceStream === activeVoiceStream
        && !/^(?:stop|cancel|never mind)[.!?\s]*$/i.test(clean)) {
      heldVoiceUtterance = { transcriptText, utteranceId, via };
      state.voiceBar.confirmedText = clean;
      state.voiceBar.phase = 'thinking';
      state.voiceBar.localConfirmChip = 'Waiting for the current turn';
      syncVoiceBarTranscriptInPlace();
      return;
    }

    state.voiceBar.active = true;
    state.voiceBar.autoListenAfterReply = false;
    state.voiceBar.confirmedText = clean;
    state.voiceBar.interimText = '';
    state.voiceBar.localConfirmChip = '';
    state.voiceBar.responseText = '';
    state.voiceBar.spokenCaption = '';
    state.voiceBar.clarification = null;
    state.voiceBar.permission = null;
    state.voiceBar.screenRequest = null;
    state.voiceBar.screenText = '';
    state.voiceBar.screenAnswer = false;
    const activeCrop = state.voiceBar.circledBounds || null;
    const wasWatching = state.voiceBar.screenWatchId != null;
    stopScreenWatching();
    if (activeVoiceStream) {
      const previous = activeVoiceStream;
      activeVoiceStream = null;
      try { previous.cancel(); } catch {}
    }
    interruptedVoiceStream = null;
    heldVoiceUtterance = null;
    voiceOutput.stop();
    if (STOP_SCREEN.test(command) || (wasWatching && /^(?:stop|end|cancel)(?: watching| monitoring)?$/i.test(command))) {
      stopScreenWatching();
      go('idle');
      return;
    }
    if (activeCrop && READ_SCREEN.test(command)) {
      await executeAction('read-screen', { speak: true, cropBounds: activeCrop });
      return;
    }
    if (activeCrop) {
      const ocrText = String(state.voiceBar.circledOcrText || '').trim();
      const preview = state.voiceBar.screenThumbnail || '';
      state.voiceBar.pencilActive = false;
      state.voiceBar.circledBounds = null;
      state.voiceBar.circledOcrText = '';
      state.voiceBar.screenText = '';
      state.voiceBar.screenThumbnail = '';
      setPendingCircleTurn({ text: clean, cropBounds: activeCrop, ocrText, preview, fromVoice: via !== 'click' });
      go('sakhi', { source: 'circle' });
      return;
    }

    const presentReply = (chipText, responseText, cachedGreeting = false, agent = 'sakhi') => {
      state.voiceBar.agent = agent;
      setVoiceBarAgent(agent);
      state.voiceBar.phase = islandSettings.speakReplies === false ? 'done' : 'responding';
      state.voiceBar.autoListenAfterReply = wakeConversation && islandSettings.speakReplies !== false;
      state.voiceBar.localConfirmChip = chipText;
      state.voiceBar.responseText = responseText;
      go('voice-bar-active');
      speakText(responseText, { cachedGreeting, agent });
      if (state.voiceBar.autoListenAfterReply) scheduleLiveRelistenGuard(650);
      else if (wakeConversation) startVoiceBarCapture('', false, false, { preserveReply: true });
    };

    // Ultra-accurate deterministic local responses — NEVER depend on an LLM
    const bareNorm = lower.replace(/[.,!?]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!answeringProfile && !activeCrop && /^(?:stop(?: listening| talking| speaking)?|that['’]s enough|bye(?:\s+sakhi)?|goodbye(?:\s+sakhi)?|go\s+idle|close(?:\s+sakhi)?|never\s*mind|cancel|exit)$/.test(bareNorm)) {
      wakeConversation = false;
      state.voiceBar.autoListenAfterReply = false;
      try { voiceOutput.stop(); } catch {}
      go('idle');
      return;
    }
    const developmentMode = !answeringProfile && !activeCrop && developmentVoiceCommand(clean);
    if (developmentMode) {
      addressedVoiceAgent = null;
      const agent = developmentMode === 'default' ? 'sakhi' : 'ultron';
      saveIslandSettings({ voiceAgent: '', developmentVoiceMode: developmentMode === 'default' ? '' : developmentMode });
      const title = developmentMode === 'default' ? 'Sakhi mode' : developmentMode === 'developer' ? 'Developer mode' : 'Deep Development mode';
      presentReply(title, developmentVoiceReply[developmentMode], false, agent);
      return;
    }
    const modeName = !answeringProfile && !activeCrop && findVoiceMode(clean);
    if (modeName) {
      if (['default', 'normal', 'sakhi'].includes(modeName)) {
        addressedVoiceAgent = null;
        saveIslandSettings({ voiceAgent: '', developmentVoiceMode: '' });
        presentReply('Default mode', 'I’m back in Sakhi mode.');
        return;
      }
      const captureId = voiceCaptureId;
      state.voiceBar.phase = 'thinking';
      go('voice-bar-active');
      const builtIn = voiceAgentForMode([], modeName);
      const roster = builtIn ? [] : await listVoiceAgents().catch(() => null);
      if (captureId !== voiceCaptureId || state.currentPage !== 'voice-bar-active') return;
      const agent = voiceAgentForMode(roster || [], modeName);
      if (agent) {
        addressedVoiceAgent = null;
        saveIslandSettings({ voiceAgent: agent.handle, developmentVoiceMode: '' });
        presentReply(agent.name, `${agent.name} mode is on.`, false, agent.handle);
        return;
      }
      if (/\bmode[.!?]*$/i.test(clean)) {
        presentReply('Agent mode', roster ? 'I couldn’t find an active agent with that name.' : 'I couldn’t load your agents.');
        return;
      }
    }
    const checkedIn = !answeringProfile && !activeCrop && agentCheckIn(clean);
    if (checkedIn) {
      if (via !== 'click') addressedVoiceAgent = checkedIn;
      if (via !== 'click') wakeConversation = true;
      presentReply(ROSTER_BY_NAME.get(checkedIn)?.title ?? 'Sakhi',
        agentCheckInReply(checkedIn),
        false, checkedIn);
      return;
    }
    if (!answeringProfile && !activeCrop && /^(?:(?:hey|ok|okay|hi|hello|yo)\s+)?(?:sakh?i|chatgpt)$/.test(bareNorm)) {
      addressedVoiceAgent = 'sakhi';
      state.voiceBar.autoListenAfterReply = islandSettings.speakReplies !== false;
      wakeConversation = true;
      presentReply('Sakhi', nextWakeGreeting(), true, 'sakhi');
      return;
    }
    if (!answeringProfile && !activeCrop && PRESENCE_CHECK.test(bareNorm)) {
      const agent = addressedVoiceAgent ?? (islandSettings.voiceAgent || 'sakhi');
      presentReply(ROSTER_BY_NAME.get(agent)?.title ?? 'Sakhi', 'I’m here and listening.', false, agent);
      return;
    }
    if (!answeringProfile && !activeCrop && /^(?:thank\s*you|thanks|thx|tysm)(?:\s+sakhi)?$/.test(bareNorm)) {
      presentReply('Thanks', 'You’re welcome.');
      return;
    }
    if (!answeringProfile && !activeCrop && /^(?:what(?:'s| is)? (?:the )?(?:current )?time|what time is it(?:\s+now|\s+right now)?|tell me the time)$/.test(bareNorm)) {
      const t = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: true });
      presentReply('Current time', `It is ${t}.`);
      return;
    }
    if (!answeringProfile && !activeCrop && /^(?:what(?:'s| is)? (?:today'?s )?(?:date|day)(?:\s+today)?|what day is (?:it|today))$/.test(bareNorm)) {
      const d = new Date().toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
      presentReply('Today', `Today is ${d}.`);
      return;
    }

    // Fast-path local intents (Volume/Brightness/Media/Desktop/Clipboard/Lock)
    // Fast-path conversational Model Switching / "Ask to change models"
    if (!answeringProfile && !activeCrop && (/\b(?:ask to |want to |let me )?(?:change|switch)\s+(?:the\s+)?(?:ai\s+)?(?:model|provider)\b/i.test(lower) || /\bswitch\s+to\s+(?:gemini|claude|openai|gpt|ollama|openrouter|groq|gemma|qwen|llama)\b/i.test(lower))) {
      const modelPresets = [
        { provider: 'gemini', model: 'gemini-2.5-flash', label: 'Gemini · gemini-2.5-flash' },
        { provider: 'gemini', model: 'gemini-2.5-pro', label: 'Gemini · gemini-2.5-pro' },
        { provider: 'anthropic', model: 'claude-sonnet-4-20250514', label: 'Claude · claude-sonnet-4' },
        { provider: 'openai', model: 'gpt-4o', label: 'OpenAI · gpt-4o' },
        { provider: 'ollama', model: 'gemma4:e2b', label: 'Ollama (Local) · gemma4:e2b' },
        { provider: 'ollama', model: 'qwen2.5:latest', label: 'Ollama (Local) · qwen2.5' }
      ];
      const directMatch = modelPresets.find(m => lower.includes(m.provider) || lower.includes(m.model.split(':')[0]) || (m.provider === 'anthropic' && lower.includes('claude')) || (m.provider === 'openai' && lower.includes('gpt')));
      if (directMatch && islandSettings.askToChangeModels === false) {
        await window.sakhi?.ai?.setConfig?.({ provider: directMatch.provider, model: directMatch.model, select: true });
        presentReply(`Switched to ${directMatch.label}`, `Done — I switched to ${directMatch.label}.`);
        return;
      }
      const choices = modelPresets.map((m, idx) => ({ id: `${m.provider}::${m.model}`, label: m.label, detail: directMatch?.model === m.model ? 'Suggested match' : m.provider }));
      state.voiceBar.clarification = {
        kind: 'model',
        question: directMatch ? `Switch to ${directMatch.label}?` : 'Which AI model should I switch to?',
        choices,
        modelPresets
      };
      state.voiceBar.phase = 'done';
      state.voiceBar.responseText = state.voiceBar.clarification.question;
      go('voice-bar-active');
      speakText(state.voiceBar.responseText);
      return;
    }

    if (previousQuestion?.kind === 'model') {
      const presets = previousQuestion.modelPresets || [];
      const numMatch = lower.match(/\b(\d+)\b/);
      const ordinalWords = { first: 1, one: 1, second: 2, two: 2, third: 3, three: 3, fourth: 4, four: 4, fifth: 5, five: 5, sixth: 6, six: 6 };
      let idx = numMatch ? Number(numMatch[1]) - 1 : -1;
      if (idx < 0) {
        for (const [w, n] of Object.entries(ordinalWords)) {
          if (lower.includes(w)) { idx = n - 1; break; }
        }
      }
      const picked = presets[idx] || presets.find(m => lower.includes(m.provider) || lower.includes(m.model.toLowerCase()));
      state.voiceBar.clarification = null;
      if (picked) {
        await window.sakhi?.ai?.setConfig?.({ provider: picked.provider, model: picked.model, select: true });
        presentReply(`Switched to ${picked.label}`, `Switched cleanly to ${picked.label}.`);
      } else {
        presentReply('Model kept', 'Okay, keeping the current model active.');
      }
      return;
    }

    const volMatch = !answeringProfile && !activeCrop && localCommand(lower).match(/^(?:set )?volume\s*(?:to|at)?\s*(\d{1,3})\s*%?$/);
    if (volMatch && via !== 'voice') {
      const v = Math.max(0, Math.min(100, Number(volMatch[1])));
      setUserVolume(v, v === 0);
      presentReply(`Volume ${v}%`, `Volume set to ${v}%.`);
      return;
    }
    const brightMatch = !answeringProfile && !activeCrop && localCommand(lower).match(/^(?:set )?brightness\s*(?:to|at)?\s*(\d{1,3})\s*%?$/);
    if (brightMatch && via !== 'voice') {
      const b = Math.max(0, Math.min(100, Number(brightMatch[1])));
      setUserBrightness(b);
      presentReply(`Brightness ${b}%`, `Brightness set to ${b}%.`);
      return;
    }

    let onDeviceCommand = via === 'voice' && Boolean(volMatch || brightMatch);
    for (const [regex, actionId] of answeringProfile || activeCrop ? [] : INTENTS) {
      const normalizedIntentText = localCommand(clean);
      if (regex.test(normalizedIntentText)) {
        if (via === 'voice' && !['read-screen', 'read-file', 'open-sakhi'].includes(actionId)) {
          onDeviceCommand ||= actionId === 'play-pause' || actionId === 'lock-pc';
          break;
        }
        if (actionId === 'play-pause') {
          const target = /^(?:pause|stop|hold\s+on)\b/i.test(normalizedIntentText) ? 'pause' : 'play';
          await dispatchMediaCommand(target, null, state);
          const msg = target === 'pause' ? 'Paused on screen, boss.' : 'Resumed playback, boss.';
          presentReply(msg, msg);
          return;
        }
        if (actionId === 'read-file') {
          presentReply('File text', await readDroppedFile().catch(err => err.message));
          return;
        }
        await executeAction(actionId, { speak: true });
        if (actionId !== 'read-screen' && actionId !== 'open-sakhi' && actionId !== 'clipboard') {
          presentReply(`Done: ${actionId}`, `Executed ${actionId}.`);
        }
        return;
      }
    }

    const foregroundQuestion = !answeringProfile && !activeCrop && asksAboutForeground(command);
    const wantsScreenContext = !foregroundQuestion && !answeringProfile && asksAboutScreen(clean);
    state.voiceBar.screenAnswer = Boolean(activeCrop || wantsScreenContext);
    state.voiceBar.screenAnalysis = Boolean(activeCrop || wantsScreenContext);
    if (!activeCrop) state.voiceBar.screenThumbnail = '';
    state.voiceBar.circledBounds = null;
    state.voiceBar.pencilActive = false;
    state.voiceBar.phase = 'thinking';
    go('voice-bar-active');

    const explicitAgentReq = !answeringProfile && !activeCrop ? parseExplicitAgentCall(clean) : null;
    if (explicitAgentReq) {
      addressedVoiceAgent = explicitAgentReq.agent;
      state.voiceBar.agent = explicitAgentReq.agent;
      setVoiceBarAgent(explicitAgentReq.agent, 'thinking');
    }
    const activeDevelopmentMode = !islandSettings.voiceAgent ? islandSettings.developmentVoiceMode : undefined;
    const targetVoiceAgent = explicitAgentReq?.agent ?? addressedVoiceAgent ?? (islandSettings.voiceAgent || (activeDevelopmentMode ? 'ultron' : 'sakhi'));
    state.voiceBar.agent = targetVoiceAgent;

    const canSpeak = islandSettings.speakReplies !== false;
    if (canSpeak && !activeCrop) {
      try {
        void voiceOutput.unlock().catch(() => {});
        voiceOutput.setVoice(agentVoice(targetVoiceAgent, normalizeKokoroVoice(islandSettings.ttsVoice)));
        voiceOutput.begin();
      } catch {}
    } else voiceOutput.stop();

    let firstToken = true;
    let toldLocalWait = false;
    activeVoiceStream = window.sakhi?.ai?.ask?.({
      text: clean,
      history: [],
      mode: via === 'click' ? 'chat' : 'voice',
      ...(utteranceId ? { utteranceId } : {}),
      context: {
        answeringQuestion: answeringProfile,
        foregroundQuestion,
        ...(onDeviceCommand ? { localOnly: true } : {}),
        ...(activeCrop ? { attachScreen: true, cropBounds: activeCrop } : { attachScreen: wantsScreenContext, screenQuestion: wantsScreenContext }),
        voiceProfile: {
          developmentMode: addressedVoiceAgent ? undefined : activeDevelopmentMode,
          instructions: islandSettings.voiceInstructions || '',
          agent: addressedVoiceAgent ?? islandSettings.voiceAgent ?? '',
          helpers: islandSettings.voiceHelpers?.[addressedVoiceAgent ?? (islandSettings.voiceAgent || 'default')] || [],
          timeOfDay: wakeTimeOfDay()
        }
      }
    });
    if (!activeVoiceStream) {
      voiceOutput.stop();
      state.voiceBar.phase = 'error';
      state.voiceBar.responseText = 'AI service unavailable.';
      go('voice-bar-active');
      return;
    }

    const stream = activeVoiceStream;
    const finishInterrupted = () => {
      activeVoiceStream = null;
      interruptedVoiceStream = null;
      state.voiceBar.permission = null;
      const held = heldVoiceUtterance;
      heldVoiceUtterance = null;
      if (held) void handleVoiceTranscript(held.transcriptText, held);
    };
    stream
      .onPhase((p, details) => {
        if (activeVoiceStream !== stream || interruptedVoiceStream === stream) return;
        if (details?.agent) {
          state.voiceBar.agent = details.agent;
          voiceOutput.setVoice(agentVoice(details.agent, normalizeKokoroVoice(islandSettings.ttsVoice)));
          setVoiceBarAgent(details.agent, p === 'done' ? 'idle' : p || 'thinking');
        }
        if (p === 'done') return;
        if (p === 'fallback') state.voiceBar.localConfirmChip = ['Using local model', details?.model].filter(Boolean).join(' · ');
        if (details?.localWait && firstToken && !toldLocalWait) {
          toldLocalWait = true;
          const phrases = [
            'Give me a moment to load the local model.',
            'I’m getting the on-device model ready.',
            'One moment. I’m working on it locally.',
          ];
          const line = phrases[localWaitReplyIndex++ % phrases.length];
          state.voiceBar.spokenCaption = line;
          if (canSpeak) voiceOutput.push(line + '\n');
        }
        state.voiceBar.phase = p || 'thinking';
        go('voice-bar-active');
      })
      .onPermission?.((perm) => {
        if (activeVoiceStream !== stream) return;
        state.voiceBar.permission = perm;
        state.voiceBar.phase = 'planning';
        go('voice-bar-active');
      });
    stream
      .onToken((delta) => {
        if (activeVoiceStream !== stream || interruptedVoiceStream === stream) return;
        if (activeCrop) state.voiceBar.responseText += delta;
        if (firstToken) {
          firstToken = false;
          state.voiceBar.spokenCaption = '';
          state.voiceBar.phase = 'responding';
          go('voice-bar-active');
          if (activeCrop) return;
        }
        if (!activeCrop) state.voiceBar.responseText += delta;
        if (canSpeak && delta && !activeCrop) {
          try { voiceOutput.push(delta); } catch {}
        }
        if (!state.voiceBar.spokenCaption) appendVoiceBarToken(delta);
        if (activeCrop) return;
        const bar = document.getElementById('voice-bar');
        if (bar && shellEl && state.voiceBar.permission) {
          const stack = bar.querySelector('.vb-stream-stack');
          const contentH = Math.max(42, stack ? stack.scrollHeight : 42);
          const needed = Math.max(150, Math.min(200, contentH + 18));
          if (Math.abs(needed - (state.voiceBar.height || 60)) > 6) {
            state.voiceBar.height = needed;
            shellEl.style.height = `${needed}px`;
            window.sakhi?.win?.resize?.(380, needed);
          }
        }
      })
      .onDone((fullText, meta) => {
        if (activeVoiceStream !== stream) return;
        if (interruptedVoiceStream === stream) { finishInterrupted(); return; }
        const streamedText = state.voiceBar.responseText;
        const clarification = meta?.clarification;
        const foundFiles = Array.isArray(meta?.files) ? meta.files : null;
        if (clarification?.question) state.voiceBar.clarification = clarification;
        state.voiceBar.permission = null;
        if (!fullText && !streamedText && !clarification) {
          fullText = 'I did not receive a response from the model. Check your active model or API key and try again.';
        }
        state.voiceBar.phase = 'done';
        state.voiceBar.responseText = fullText || streamedText || clarification?.spoken || clarification?.question || '';
        activeVoiceStream = null;
        const keepListening = Boolean(wakeConversation || state.voiceBar.clarification);
        if (keepListening && canSpeak && state.voiceBar.responseText) state.voiceBar.autoListenAfterReply = true;
        if (canSpeak) {
          try {
            if (!state.voiceBar.responseText) voiceOutput.stop();
            else if (activeCrop || !state.voiceBar.responseText.startsWith(streamedText)) {
              speakText(state.voiceBar.responseText, { agent: state.voiceBar.agent });
            } else {
              voiceOutput.push(state.voiceBar.responseText.slice(streamedText.length));
              voiceOutput.finish();
            }
          } catch {}
        }
        if (foundFiles?.length && !clarification) {
          state.fileResults = { query: clean, files: foundFiles };
          go('file-results');
          return;
        }
        go('voice-bar-active');
        if (keepListening && (!canSpeak || !state.voiceBar.responseText)) {
          state.voiceBar.autoListenAfterReply = false;
          startVoiceBarCapture('', false, Boolean(state.voiceBar.clarification), { preserveReply: true });
        } else if (state.voiceBar.autoListenAfterReply) {
          scheduleLiveRelistenGuard(700);
        }
      })
      .onError((err) => {
        if (activeVoiceStream !== stream) return;
        if (interruptedVoiceStream === stream) { finishInterrupted(); return; }
        voiceOutput.stop();
        activeVoiceStream = null;
        state.voiceBar.phase = canSpeak ? 'responding' : 'error';
        state.voiceBar.responseText = err?.message || 'I couldn’t get a reply. Please try again.';
        state.voiceBar.autoListenAfterReply = wakeConversation && canSpeak;
        go('voice-bar-active');
        if (canSpeak) {
          speakText(state.voiceBar.responseText, { agent: state.voiceBar.agent });
          if (wakeConversation) scheduleLiveRelistenGuard(700);
        } else if (wakeConversation) {
          clearTimeout(voiceErrorRelistenTimer);
          voiceErrorRelistenTimer = setTimeout(() => {
            if (wakeConversation && state.currentPage === 'voice-bar-active' && state.voiceBar.phase === 'error') {
              startVoiceBarCapture('', false);
            }
          }, 2200);
        }
      });
  }

  function startVoiceBarCapture(_initialTail = '', fromWake = false, keepProfiles = false, { interrupt = false, preserveReply = false, preRollMs = 350 } = {}) {
    const captureId = ++voiceCaptureId;
    voiceSttAbort?.abort();
    clearTimeout(voiceErrorRelistenTimer);
    clearTimeout(liveRelistenGuardTimer);
    handledCurrentUtterance = false;
    clearCaptionTimers();
    state.voiceBar.autoListenAfterReply = false;
    state.voiceBar.screenRequest = null;
    state.voiceBar.screenText = '';
    state.voiceBar.screenAnswer = false;
    state.voiceBar.screenAnalysis = false;
    state.voiceBar.spokenCaption = '';
    try {
      voiceOutput.stop();
      void voiceOutput.unlock().catch(() => {});
    } catch {}
    sttProvider.configure({
      engine: 'parakeet-local',
      language: islandSettings.sttLanguage || 'en-IN',
      whisperEndpoint: ''
    });
    state.voiceBar.active = true;
    state.voiceBar.remoteSource = false;
    state.voiceBar.phase = 'listening';
    state.voiceBar.confirmedText = '';
    state.voiceBar.interimText = '';
    if (!keepProfiles) {
      if (!preserveReply) state.voiceBar.responseText = '';
      state.voiceBar.clarification = null;
    }
    state.voiceBar.localConfirmChip = '';
    state.voiceBar.height = 48;
    go('voice-bar-active');

    // Keep microphone capture and its endpoint detector active.
    const continuousListen = Boolean(wakeConversation || keepProfiles || state.voiceBar.clarification || state.voiceBar.permission);
    const eng = ensureWakeEngine();
    if (!fromWake) {
      window.sakhi?.app?.cancelDictation?.();
      eng.setExternalDictationActive(false);
    }
    eng.ensureHealthy?.();
    const effectivePreRoll = preserveReply ? 0 : preRollMs;
    const captureOptions = { continuous: continuousListen, idleTimeoutMs: continuousListen ? 30000 : 7000, interrupt, preRollMs: interrupt ? 400 : effectivePreRoll };
    if (!eng.isRunning) {
      eng.start().then(() => {
        if (captureId === voiceCaptureId && !fromWake && state.currentPage === 'voice-bar-active' && state.voiceBar.phase === 'listening') {
          if (eng.isRunning) eng.beginManualCapture(captureOptions);
          else {
            state.voiceBar.phase = 'error';
            state.voiceBar.responseText = 'Microphone unavailable. Check Windows microphone access and try again.';
            go('voice-bar-active');
          }
        }
      }).catch(() => {});
    } else if (!fromWake) {
      eng.beginManualCapture(captureOptions);
    }

    if (activeSttStop) { try { activeSttStop(); } catch {} }
    activeSttStop = null;
  }

  const transcribeCommand = async (pcm, _sampleRate, signal) => {
    const engine = wakeEngine?.wakeSttEngine === 'moonshine' ? 'moonshine' : 'parakeet-local';
    return sttProvider.transcribeBackendPcmFull(pcm, engine, { speaker: true, signal }).catch(() => null);
  };
  let chatCaptureId = 0;
  let voiceCaptureId = 0;

  const isChatSurfaceActive = () =>
    ['chat', 'sakhi'].includes(state.currentPage) ||
    Boolean(sideChatCtrl && document.querySelector('#sakhi-side-shell:not(.is-edge-hidden) #sakhi-chat-panel'));

  const ensureWakeEngine = () => {
    if (wakeEngine) return wakeEngine;
    wakeEngine = new WakeWordEngine({
      sensitivity: islandSettings.sensitivity || 65,
      prepareCommandAudio: transcribeCommand,
      porcupineKey: islandSettings.porcupineKey || '',
      porcupineModelPath: islandSettings.porcupineModelPath || '',
      shouldMeter: () => state.currentPage === 'voice-bar-active' && state.voiceBar.phase === 'listening',
      shouldWake: () => islandSettings.heySakhi === true &&
        !(state.currentPage === 'voice-bar-active' && state.voiceBar.remoteSource && state.voiceBar.active),
      shouldInterrupt: () => (state.currentPage === 'voice-bar-active' && wakeConversation &&
        ((Boolean(activeVoiceStream) && activeVoiceStream !== interruptedVoiceStream) || voiceOutput.busy)) ||
        (Boolean(chatVoiceHandlers) && isChatSurfaceActive() && voiceOutput.speaking),
      onStatus: (status) => {
        window.__sakhiWakeStatus = status;
        const label = document.getElementById('wake-listener-status');
        if (label) label.textContent = status;
      },
      onLevel: (metrics) => setVoiceBarWaveAudio(metrics),
      onInterim: (text) => {
        if (chatVoiceListening && isChatSurfaceActive()) {
          chatVoiceHandlers?.onInterim?.(text);
        } else if (state.currentPage === 'voice-bar-active' && state.voiceBar.phase === 'listening') {
          state.voiceBar.interimText = text;
          syncVoiceBarTranscriptInPlace();
        }
      },
      onWake: ({ text = '', basicAccuracy = false } = {}) => {
        if (chatVoiceHandlers && chatVoiceContinuous && isChatSurfaceActive()) {
          if (text) chatVoiceHandlers.onFinalTranscript?.(text);
          else chatVoiceAgentBridge?.startCapture();
          return;
        }
        handledCurrentUtterance = false;
        state.voiceBar.basicAccuracy = Boolean(basicAccuracy);
        wakeConversation = true;
        startVoiceBarCapture(text, true);
      },
      onBargeIn: () => {
        if (chatVoiceHandlers && isChatSurfaceActive()) {
          chatVoiceHandlers.onBargeIn?.();
          chatVoiceAgentBridge?.startCapture();
          return;
        }
        clearCaptionTimers();
        interruptedVoiceStream = activeVoiceStream;
        heldVoiceUtterance = null;
        startVoiceBarCapture('', false, Boolean(state.voiceBar.clarification || state.voiceBar.permission), { interrupt: true });
      },
      onCommandAudio: async (pcmBuffer, sampleRate = 16000, { heardSpeech = false, fromWake = false, wakeTail = '', prepared } = {}) => {
        if (chatVoiceListening && isChatSurfaceActive()) {
          const captureId = chatCaptureId;
          if (activeSttStop) { try { activeSttStop(); } catch {} activeSttStop = null; }
          chatVoiceHandlers?.onState?.('transcribing');
          const result = await finishCommandDecode(prepared, undefined, () => transcribeCommand(pcmBuffer, sampleRate));
          if (captureId !== chatCaptureId || !chatVoiceListening || !isChatSurfaceActive()) return;
          chatVoiceListening = false;
          const text = String(result?.text || '').trim();
          chatVoiceHandlers?.onState?.('idle');
          if (text) chatVoiceHandlers?.onFinalTranscript?.(text, { utteranceId: result?.utteranceId });
          else if (chatVoiceContinuous) {
            chatVoiceAgentBridge?.startCapture?.();
          } else {
            showToast('Voice input', 'Did not catch that. Tap the mic to try again.');
          }
          return;
        }
        if (handledCurrentUtterance || state.currentPage !== 'voice-bar-active') {
          prepared?.controller.abort();
          return;
        }
        if (activeSttStop) { try { activeSttStop(); } catch {} activeSttStop = null; }

        const hasPcm = Boolean(pcmBuffer && pcmBuffer.length >= 3200 &&
          (heardSpeech || (!fromWake && hasSpeechEnergy(pcmBuffer, 0.0032))));
        const wakeAddress = /^@[a-z]+\b/i.exec(wakeTail)?.[0] || '';

        if (hasPcm) {
          try {
            state.voiceBar.phase = 'transcribing';
            go('voice-bar-active');
            const captureId = voiceCaptureId;
            voiceSttAbort?.abort();
            const transcription = new AbortController();
            voiceSttAbort = transcription;
            const result = await finishCommandDecode(prepared, transcription.signal,
              () => transcribeCommand(pcmBuffer, sampleRate, transcription.signal));
            if (voiceSttAbort === transcription) voiceSttAbort = null;
            if (captureId !== voiceCaptureId || handledCurrentUtterance || state.currentPage !== 'voice-bar-active') return;
            const utteranceId = result?.utteranceId || '';
            const candidate = finalAssistantUtterance(result?.text || '', wakeAddress);
            if (candidate && isSelfEchoUtterance(candidate)) {
              if (wakeConversation) startVoiceBarCapture('', false, Boolean(state.voiceBar.clarification || state.voiceBar.permission), { preserveReply: true, preRollMs: 0 });
              else go('idle');
              return;
            }
            if (candidate) {
              void handleVoiceTranscript(candidate, { utteranceId });
              return;
            }
            if (result?.text && !wakeTail && /\b(?:sakhi|saki|chatgpt)\b/i.test(result.text)) {
              const greet = nextWakeGreeting();
              state.voiceBar.confirmedText = String(result.text).trim();
              state.voiceBar.responseText = greet;
              state.voiceBar.phase = islandSettings.speakReplies !== false ? 'responding' : 'done';
              state.voiceBar.autoListenAfterReply = islandSettings.speakReplies !== false;
              wakeConversation = true;
              speakText(greet, { cachedGreeting: true });
              go('voice-bar-active');
              if (state.voiceBar.autoListenAfterReply) scheduleLiveRelistenGuard(650);
              return;
            }
          } catch {}
        } else prepared?.controller.abort();

        if (fromWake && wakeAddress && agentCheckIn(wakeTail)) {
          void handleVoiceTranscript(wakeAddress);
        } else if (state.voiceBar.clarification || state.voiceBar.permission) {
          state.voiceBar.phase = 'done';
          go('voice-bar-active');
        } else if (fromWake && wakeTail) {
          void handleVoiceTranscript(wakeTail);
        } else if (hasPcm || wakeTail) {
          state.voiceBar.phase = 'error';
          state.voiceBar.responseText = 'I couldn’t make that out. Please say it again.';
          go('voice-bar-active');
          speakText(state.voiceBar.responseText, { agent: addressedVoiceAgent ?? state.voiceBar.agent });
        } else if (fromWake) {
          const speakGreeting = islandSettings.speakReplies !== false;
          state.voiceBar.phase = speakGreeting ? 'responding' : 'done';
          state.voiceBar.confirmedText = 'Sakhi';
          state.voiceBar.responseText = nextWakeGreeting();
          state.voiceBar.autoListenAfterReply = speakGreeting;
          speakText(state.voiceBar.responseText, { cachedGreeting: true });
          if (!syncVoiceBarTranscriptInPlace()) go('voice-bar-active');
          if (speakGreeting) scheduleLiveRelistenGuard(650);
          if (!speakGreeting) {
            startVoiceBarCapture('', false, false, { preserveReply: true, preRollMs: 0 });
          }
        } else {
          // 7s idle elapsed with nothing spoken and no open question -> go idle cleanly so "Hey Sakhi" can wake again
          state.voiceBar.active = false;
          state.voiceBar.phase = 'ready';
          state.voiceBar.interimText = '';
          state.voiceBar.confirmedText = '';
          state.voiceBar.responseText = '';
          go('idle');
        }
      }
    });
    return wakeEngine;
  };
  chatVoiceAgentBridge = {
    isListening: () => chatVoiceListening,
    isContinuous: () => chatVoiceContinuous,
    isLive: () => chatVoiceContinuous,
    setHandlers: (h) => { chatVoiceHandlers = h; },
    startCapture: () => {
      const captureId = ++chatCaptureId;
      chatVoiceContinuous = true;
      chatVoiceListening = true;
      if (activeSttStop) { try { activeSttStop(); } catch {} activeSttStop = null; }
      try {
        voiceOutput.stop();
        void voiceOutput.unlock().catch(() => {});
      } catch {}
      sttProvider.configure({
        engine: islandSettings.sttEngine || 'fast',
        language: islandSettings.sttLanguage || 'en-IN',
        whisperEndpoint: islandSettings.whisperEndpoint || ''
      });
      const eng = ensureWakeEngine();
      if (!eng.isRunning) {
        eng.start().then(() => {
          if (captureId === chatCaptureId && chatVoiceListening && isChatSurfaceActive()) {
            eng.beginManualCapture({ continuous: true });
          }
        }).catch(() => {
          if (captureId !== chatCaptureId) return;
          chatVoiceListening = false;
          chatVoiceHandlers?.onState?.('idle');
          chatVoiceHandlers?.onError?.('Microphone unavailable. Check Windows microphone permissions.');
        });
      } else {
        eng.beginManualCapture({ continuous: true });
      }
      chatVoiceHandlers?.onState?.('listening');
    },
    stopCapture: () => {
      if (activeSttStop) { try { activeSttStop(); } catch {} activeSttStop = null; }
      const submitted = Boolean(wakeEngine?.finishManualCapture?.());
      if (!submitted) {
        chatCaptureId++;
        chatVoiceListening = false;
        chatVoiceContinuous = false;
        chatVoiceHandlers?.onState?.('idle');
      }
    },
    disableContinuous: () => {
      clearTimeout(chatLiveRelistenTimer);
      chatCaptureId++;
      chatVoiceContinuous = false;
      chatVoiceListening = false;
      if (activeSttStop) { try { activeSttStop(); } catch {} activeSttStop = null; }
      try { wakeEngine?.cancelCommandCapture?.(); } catch {}
      chatVoiceHandlers?.onState?.('idle');
    },
    toggleLive: () => {
      if (chatVoiceContinuous) {
        chatVoiceAgentBridge.disableContinuous();
        return false;
      }
      chatVoiceAgentBridge.startCapture();
      return true;
    },
    toggleLiveMic: () => {
      if (voiceOutput.speaking) {
        try { voiceOutput.stop(); } catch {}
        chatVoiceAgentBridge.startCapture();
        return;
      }
      if (chatVoiceListening) {
        if (activeSttStop) { try { activeSttStop(); } catch {} activeSttStop = null; }
        chatCaptureId++;
        chatVoiceListening = false;
        try { wakeEngine?.cancelCommandCapture?.(); } catch {}
        chatVoiceHandlers?.onState?.('idle');
      } else {
        chatVoiceAgentBridge.startCapture();
      }
    },
    toggle: () => {
      if (voiceOutput.speaking) {
        try { voiceOutput.stop(); } catch {}
        chatVoiceAgentBridge.startCapture();
        return;
      }
      if (chatVoiceListening) {
        chatVoiceAgentBridge.stopCapture();
      } else {
        chatVoiceAgentBridge.startCapture();
      }
    },
    beginTurnSpeech: (queryText, greeting) => {
      if (islandSettings.speakReplies === false) return false;
      try {
        void voiceOutput.unlock().catch(() => {});
        voiceOutput.begin();
        const cached = voiceOutput.playPredefinedAck(greeting || pickPredefinedAckPhrase(queryText));
        if (greeting && !cached) voiceOutput.push(greeting);
        voiceOutput.carryOn();
        return true;
      } catch {
        return false;
      }
    },
    pushSpeechDelta: (delta) => {
      if (islandSettings.speakReplies === false || !delta) return;
      try { voiceOutput.push(delta); } catch {}
    },
    finishSpeech: (fullText, streamedText = '') => {
      const rearmIfSilent = () => {
        if (!chatVoiceContinuous || chatVoiceListening || !isChatSurfaceActive()) return;
        if (!voiceOutput.busy) {
          chatLiveRelistenTimer = setTimeout(() => {
            if (chatVoiceContinuous && !chatVoiceListening && !voiceOutput.busy && isChatSurfaceActive()) {
              chatVoiceAgentBridge?.startCapture?.();
            }
          }, 220);
        }
      };
      if (islandSettings.speakReplies === false) {
        rearmIfSilent();
        return;
      }
      try {
        if (!fullText) voiceOutput.stop();
        else {
          if (fullText.startsWith(streamedText)) {
            voiceOutput.push(fullText.slice(streamedText.length));
          } else {
            voiceOutput.begin();
            voiceOutput.push(fullText);
          }
          voiceOutput.finish();
        }
      } catch {}
      setTimeout(rearmIfSilent, 450);
    },
    stopSpeech: () => {
      try { voiceOutput.stop(); } catch {}
    },
    tryFastIntent: async (rawText) => {
      const clean = String(rawText || '').trim();
      const lower = clean.toLowerCase();
      if (READ_SCREEN.test(localCommand(clean))) {
        try {
          const { text } = await readScreenText();
          return { handled: true, reply: text || 'No readable text found on this display.' };
        } catch (err) {
          return { handled: true, reply: err.message };
        }
      }
      if (READ_DROPPED_FILE.test(localCommand(clean))) {
        const reply = await readDroppedFile().catch(err => err.message);
        return { handled: true, reply };
      }
      const volMatch = lower.match(/^(?:please\s+)?(?:set\s+)?volume\s*(?:to|at)?\s*(\d{1,3})\s*%?$/);
      if (volMatch) {
        const v = Math.max(0, Math.min(100, Number(volMatch[1])));
        setUserVolume(v, v === 0);
        return { handled: true, reply: `Volume set to ${v}%.` };
      }
      const brightMatch = lower.match(/^(?:please\s+)?(?:set\s+)?brightness\s*(?:to|at)?\s*(\d{1,3})\s*%?$/);
      if (brightMatch) {
        const b = Math.max(0, Math.min(100, Number(brightMatch[1])));
        setUserBrightness(b);
        return { handled: true, reply: `Brightness set to ${b}%.` };
      }
      for (const [regex, actionId] of INTENTS) {
        if (regex.test(localCommand(clean)) && !['open-sakhi', 'ask-sakhi'].includes(actionId)) {
          if (actionId === 'play-pause') {
            await dispatchMediaCommand(state.mediaPlaying ? 'pause' : 'play', null, state);
            return { handled: true, reply: state.mediaPlaying ? 'Paused media.' : 'Playing media.' };
          }
          if (['lock', 'screenshot', 'mute', 'vol-up', 'vol-down', 'bright-up', 'bright-down', 'open-home', 'open-music'].includes(actionId)) {
            const result = await executeAction(actionId, { speak: false });
            return { handled: true, reply: result?.ok === false ? result.error : `Done (${actionId}).` };
          }
        }
      }
      return { handled: false };
    }
  };
  window.__sakhiSetWakeSensitivity = (n) => {
    try { wakeEngine?.setSensitivity?.(n); } catch {}
  };
  window.__sakhiConfigureVoice = (patch = {}) => {
    try { sttProvider?.configure?.(patch); } catch {}
    try { wakeEngine?.configure?.(patch); } catch {}
  };
  window.__sakhiSetWakeEnabled = (enabled) => {
    try {
      if (enabled) {
        ensureWakeEngine().start();
      } else if (wakeEngine) {
        wakeEngine.stop?.();
        wakeEngine.destroy?.();
        wakeEngine = null;
        window.__sakhiWakeStatus = 'Wake listener off.';
        const label = document.getElementById('wake-listener-status');
        if (label) label.textContent = window.__sakhiWakeStatus;
      }
    } catch {}
  };
  if (islandSettings.heySakhi === true) {
    try { ensureWakeEngine().start(); } catch {}
  }

  // Global Voice & Intelligence Trigger
  window.triggerSiriPill = triggerSiriPill;
  window.__sakhiHandleVoiceTranscript = handleVoiceTranscript;
  window.__sakhiCancelVoiceCapture = () => {
    wakeConversation = false;
    addressedVoiceAgent = null;
    voiceCaptureId++;
    voiceSttAbort?.abort();
    clearTimeout(voiceErrorRelistenTimer);
    clearTimeout(liveRelistenGuardTimer);
    chatVoiceAgentBridge?.disableContinuous?.();
    handledCurrentUtterance = true;
    state.voiceBar.autoListenAfterReply = false;
    state.voiceBar.clarification = null;
    state.voiceBar.screenRequest = null;
    state.voiceBar.screenText = '';
    state.voiceBar.screenAnswer = false;
    state.voiceBar.screenAnalysis = false;
    state.voiceBar.screenThumbnail = '';
    stopScreenWatching();
    window.sakhi?.watch?.cancelRead?.();
    pendingScreenText = null;
    clearCaptionTimers();
    voiceOutput.stop();
    stopTtsMeter();
    if (activeSttStop) { try { activeSttStop(); } catch {} activeSttStop = null; }
    const cancelled = activeVoiceStream;
    activeVoiceStream = null;
    interruptedVoiceStream = null;
    heldVoiceUtterance = null;
    try { cancelled?.cancel(); } catch {}
    wakeEngine?.cancelCommandCapture?.();
  };

  // Exposed test helpers (SPEC Section 2.6 & v8 Section 11)
  window.__sakhiSetVoiceAgent = (agent, orbState) => {
    if (agent) state.voiceBar.agent = agent;
    if (orbState) state.voiceBar.orbState = orbState;
    setVoiceBarAgent(state.voiceBar.agent, state.voiceBar.orbState);
  };
  window.__sakhiSetVoiceBar = (vsPatch = {}) => {
    Object.assign(state.voiceBar, vsPatch);
    go(state.voiceBar.active ? 'voice-bar-active' : 'voice-bar');
  };
  window.__sakhiSetSiriPhase = (phase, caption = '', response = '') => {
    const active = phase !== 'ready';
    Object.assign(state.voiceBar, {
      active,
      phase,
      confirmedText: caption || state.voiceBar.confirmedText,
      responseText: response ?? '',
      spokenCaption: response ?? '',
      height: 48
    });
    go(active ? 'voice-bar-active' : 'voice-bar');
  };
  window.__sakhiSetAudioLevel = (lvl) => {
    state.voiceBar.audioLevel = typeof lvl === 'number' ? lvl : (lvl?.rms ?? 0);
    if (['voice-bar', 'voice-bar-active', 'siri-pill'].includes(state.currentPage)) {
      setVoiceBarWaveAudio(lvl);
    }
  };
  window.__sakhiSetAudioMetrics = (metrics) => {
    state.voiceBar.audioMetrics = metrics;
    state.voiceBar.audioLevel = metrics?.rms ?? 0;
    if (['voice-bar', 'voice-bar-active', 'siri-pill'].includes(state.currentPage)) {
      setVoiceBarWaveAudio(metrics);
    }
  };
  window.__sakhiTriggerWake = () => {
    try { activeVoiceStream?.cancel?.(); } catch {}
    activeVoiceStream = null;
    interruptedVoiceStream = null;
    heldVoiceUtterance = null;
    wakeConversation = true;
    startVoiceBarCapture('', false, Boolean(state.voiceBar.clarification));
  };
  window.__sakhiRunAction = (actionId) => {
    return executeAction(actionId);
  };

  // Dev font check
  if (typeof document !== 'undefined' && document.fonts) {
    document.fonts.ready.then(() => {
      const sfRoundedLoaded = document.fonts.check('16px "SF Pro Rounded"');
      if (!sfRoundedLoaded) {
        console.warn('[Sakhi Typography] SF Pro Rounded font check reported unready; bundled font active.');
      }
    });
  }

  // Sync initial native OS brightness and volume (live events handled by initSysStateSync above)
  try {
    window.sakhi?.sys?.getBrightness?.().then(b => {
      if (typeof b === 'number' && !isNaN(b)) {
        state.brightness = b;
        updateLiveSlidersDOM();
      }
    });
    window.sakhi?.sys?.getVolume?.().then(v => {
      if (typeof v === 'number' && !isNaN(v)) {
        state.volume = v;
        updateLiveSlidersDOM();
      }
    });
  } catch {}

  // Real-time SMTC Media Monitor updates live Home music zone in-place without tearing down DOM
  const syncHomeMusicZoneInPlace = () => {
    const musicZone = document.getElementById('wide-music-trigger');
    const titleEl = document.querySelector('.wide-track-title');
    const artistEl = document.querySelector('.wide-track-artist');
    const playBtn = document.getElementById('wide-play-btn');
    const hasTrack = Boolean(state.currentTrack?.title);
    const isPlaying = Boolean(state.mediaPlaying && hasTrack);
    if (titleEl) titleEl.textContent = hasTrack ? state.currentTrack.title : 'Nothing playing';
    if (artistEl) artistEl.textContent = hasTrack ? (state.currentTrack.artist || state.currentTrack.source || 'Media') : 'Play music to sync';
    if (playBtn) {
      playBtn.setAttribute('aria-label', isPlaying ? 'Pause' : 'Play');
      playBtn.innerHTML = icon(isPlaying ? 'pause' : 'play', { size: 16, fill: 'currentColor' });
    }
    if (musicZone) {
      applyTrackGradientTheme(musicZone, state.currentTrack, isPlaying);
      loadRealLyricsForTrack(musicZone, state);
    }
  };
  // Keep the drop target active while a native file drag crosses replaced children.
  let fileDragLeaveTimer;
  const isFileDrag = event => event.dataTransfer?.types.includes('Files');
  const isDropTarget = target => target instanceof Node &&
    (shellEl.contains(target) || hotzoneEl?.contains(target));
  const acceptFileDrag = event => {
    if (!isFileDrag(event) || ['chat', 'sakhi'].includes(state.currentPage) ||
        document.documentElement.classList.contains('island-positioning')) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    clearTimeout(fileDragLeaveTimer);
    if (state.currentPage !== 'dropzone' && state.currentPage !== 'drop') {
      state.prevPage = state.currentPage;
      go('dropzone');
    }
  };
  const leaveFileDropTarget = event => {
    if (!isFileDrag(event) || isDropTarget(event.relatedTarget) || state.currentPage !== 'dropzone') return;
    clearTimeout(fileDragLeaveTimer);
    fileDragLeaveTimer = setTimeout(() => {
      if (state.currentPage === 'dropzone') go(state.prevPage || 'idle');
    }, 120);
  };
  const dropFiles = event => {
    if (['chat', 'sakhi'].includes(state.currentPage) || !isFileDrag(event)) return;
    event.preventDefault();
    clearTimeout(fileDragLeaveTimer);
    const returnPage = state.currentPage === 'dropzone' ? state.prevPage || 'idle' : state.currentPage;
    const dropped = Array.from(event.dataTransfer.files, file => ({
      name: file.name, size: file.size, path: window.sakhi?.file?.pathFor?.(file), file, text: '',
    })).filter(file => file.path);
    if (!dropped.length) {
      if (state.currentPage === 'dropzone') go(returnPage);
      showToast('Read file', 'The file path is unavailable.');
      return;
    }
    const [first] = dropped;
    state.activeFile = first;
    if (dropped.length > 1 || returnPage === 'tray') dropped.forEach(addTrayFile);
    go(returnPage === 'tray' ? 'tray' : 'drop');
    void window.sakhi.file.info?.(first.path)?.then(info => {
      if (!info) return;
      Object.assign(first, { kind: info.kind, thumb: info.thumb });
      if (state.activeFile !== first || state.currentPage !== 'drop') return;
      const badge = shellEl.querySelector('.drop-mini-badge');
      const type = shellEl.querySelector('.drop-card-type');
      if (!badge || !type) return;
      const kind = getFileKindInfo(first.name, first.kind);
      badge.dataset.kind = kind.kind;
      badge.textContent = kind.label;
      type.textContent = kind.label;
    }).catch(() => {});
  };
  for (const target of [hotzoneEl, shellEl]) {
    target?.addEventListener('dragenter', acceptFileDrag);
    target?.addEventListener('dragover', acceptFileDrag);
    target?.addEventListener('dragleave', leaveFileDropTarget);
    target?.addEventListener('drop', dropFiles);
  }
  window.addEventListener('drop', event => {
    if (isFileDrag(event)) event.preventDefault();
  });
  window.addEventListener('pagehide', () => clearTimeout(fileDragLeaveTimer), { once: true });

  shellEl.addEventListener('dblclick', () => {
    state.pinned = !state.pinned;
    console.log(`[Sakhi] Island ${state.pinned ? 'Pinned' : 'Unpinned'}`);
  });

  if (typeof __SAKHI_MOCK__ !== 'undefined' && __SAKHI_MOCK__) window.addEventListener('keydown', e => {
    if (e.ctrlKey && e.shiftKey && e.code === 'Space') { e.preventDefault(); openSideChatPanel({quickAsk:true}); }
  });
  window.__sakhiGo = go;
  window.__sakhiOpenDrawer = openDrawer;
  setInterval(updateClocks, 10000);
  initPixelGaze();

  if (window.sakhi?.onWidgetState) {
    window.sakhi.onWidgetState((s) => {
      if (!s) return;
      if (s.state === 'listening' || s.state === 'speaking' || s.state === 'thinking' || s.active) {
        state.voiceActive = true;
        state.mascotState = s.state || 'listening';
        state.liveTranscript = s.partial || s.you || s.sakhi || (s.state === 'listening' ? 'Listening…' : '');
        state.audioLevel = s.level || 0;
        if (state.currentPage === 'idle') {
          go('compact');
        } else if (state.currentPage === 'compact') {
          const tx = document.getElementById('voice-transcript-display');
          if (tx) {
            tx.textContent = state.liveTranscript;
          } else {
            renderCurrentPage();
          }
          const meter = document.getElementById('voice-meter');
          if (meter) {
            const meterBars = [4, 8, 14, 10, 6].map((h) => {
              const activeH = Math.max(4, Math.round(h * (state.audioLevel > 0 ? (0.5 + state.audioLevel * 1.5) : 0.6)));
              return `<span class="voice-meter-bar" style="height:${activeH}px;background:${state.mascotState === 'listening' ? '#6d5df0' : '#34c759'};"></span>`;
            }).join('');
            meter.innerHTML = meterBars;
          }
        } else if (state.currentPage === 'voice') {
          renderCurrentPage();
        }
      } else if (s.state === 'idle' && !s.active) {
        state.voiceActive = false;
        state.mascotState = 'idle';
        state.liveTranscript = '';
        state.audioLevel = 0;
        if (state.currentPage === 'compact') {
          go('idle');
        } else if (state.currentPage === 'voice') {
          renderCurrentPage();
        }
      }
    });
  }

  // Real-time Windows / Spotify / YouTube SMTC Media Session Sync (Prompt v7 R9: <=400ms play->pill)
  const pushTrackHistory = (trackObj) => {
    if (!trackObj?.title) return;
    const key = `${trackObj.title}::${trackObj.artist || ''}`;
    const existingIdx = state.playbackHistory.findIndex(t => `${t.title}::${t.artist || ''}` === key);
    if (existingIdx !== -1) state.playbackHistory.splice(existingIdx, 1);
    state.playbackHistory.unshift({ ...trackObj });
    if (state.playbackHistory.length > 10) state.playbackHistory.length = 10;
    try { localStorage.setItem(PLAYBACK_HIST_KEY, JSON.stringify(state.playbackHistory)); } catch {}
  };

  if (window.sakhi?.media?.onTrack) {
    window.sakhi.media.onTrack((track) => {
      if (!track || track.active === false || !track.title) {
        clearTimeout(state.mediaPauseIdleTimer);
        state.mediaPlaying = false;
        state.currentTrack = null;
        if (['now-playing', 'mini-music'].includes(state.currentPage)) {
          go('idle');
        } else if (state.currentPage === 'home' || state.currentPage === 'home-wide') {
          syncHomeMusicZoneInPlace();
        } else if (state.currentPage === 'music') {
          renderCurrentPage();
        }
        return;
      }

      const previousTrack = state.currentTrack;
      const prevKey = state.currentTrack ? `${state.currentTrack.title}::${state.currentTrack.artist || ''}` : '';
      const nextTrack = {
        sessionId: track.sessionId || state.currentTrack?.sessionId || '',
        title: track.title || '',
        artist: track.artist || '',
        album: track.album || '',
        source: track.app || track.source || 'Media',
        app: track.app || track.source || 'Media',
        art: track.art || track.artwork || track.thumbnail || '',
        albumArt: track.art || track.artwork || track.thumbnail || '',
        duration: Math.max(0, Math.round(track.duration || 0)),
        pos: Math.max(0, Math.round(track.pos ?? track.position ?? 0)),
        playing: typeof track.playing === 'boolean' ? track.playing : Boolean(state.mediaPlaying),
        controls: track.controls || state.currentTrack?.controls || { play: true, pause: true, next: true, prev: true, seek: false }
      };

      state.currentTrack = nextTrack;
      if (typeof track.playing === 'boolean') {
        state.mediaPlaying = track.playing;
      }

      const newKey = `${nextTrack.title}::${nextTrack.artist || ''}`;
      if (newKey !== prevKey) {
        pushTrackHistory(nextTrack);
      }

      if (state.mediaPlaying) {
        clearTimeout(state.mediaPauseIdleTimer);
        state.mediaPauseIdleTimer = null;
        if (state.currentPage === 'idle' && !state.recording) {
          go('now-playing');
          return;
        }
      } else if (state.currentPage === 'now-playing') {
        clearTimeout(state.mediaPauseIdleTimer);
        state.mediaPauseIdleTimer = setTimeout(() => {
          if (!state.mediaPlaying && state.currentPage === 'now-playing') {
            go('idle');
          }
        }, 20000);
      }

      if (['now-playing', 'mini-music', 'music', 'lyrics-view'].includes(state.currentPage)) {
        const metadataChanged = !previousTrack || ['title', 'artist', 'album', 'art', 'sessionId'].some(key => previousTrack[key] !== nextTrack[key]);
        if (metadataChanged) renderCurrentPage();
        else updateMusicLiveDOM(document.getElementById('now-playing-pill') || document.getElementById('coverflow-widget'), state);
      } else if (state.currentPage === 'home' || state.currentPage === 'home-wide') {
        syncHomeMusicZoneInPlace();
      }
    });
  }

  if (window.sakhi?.media?.onTimeline) {
    window.sakhi.media.onTimeline((tl) => {
      if (!tl || !state.currentTrack) return;
      if (typeof tl.position === 'number') state.currentTrack.pos = Math.round(tl.position);
      if (typeof tl.duration === 'number' && tl.duration > 0) state.currentTrack.duration = Math.round(tl.duration);
      if (typeof tl.playing === 'boolean') {
        state.mediaPlaying = tl.playing;
        state.currentTrack.playing = tl.playing;
      }
      if (['music', 'lyrics-view'].includes(state.currentPage)) {
        updateMusicLiveDOM(document.getElementById('coverflow-widget'), state);
      } else if (state.currentPage === 'now-playing' || state.currentPage === 'idle') {
        updateMusicLiveDOM(document.getElementById('now-playing-pill'), state);
      } else if (state.currentPage === 'home' || state.currentPage === 'home-wide') {
        const tm = document.getElementById('wide-music-time-display');
        if (tm) {
          const p = Math.max(0, state.currentTrack.pos || 0);
          tm.textContent = `${Math.floor(p / 60)}:${String(p % 60).padStart(2, '0')}`;
        }
        syncLyricFocus(document, state);
      }
    });
  }

  // Smooth 250ms interpolated lyric ticker so synced lyrics fade in/out accurately between SMTC updates
  setInterval(() => {
    if (document.hidden || !state.mediaPlaying || !state.currentTrack?.title) return;
    if (['music', 'lyrics-view', 'now-playing', 'idle', 'home', 'home-wide'].includes(state.currentPage)) {
      syncLyricFocus(document, state);
    }
  }, 250);

  window.sakhi?.media?.onAudioLevel?.((level) => {
    state.audioLevel = Number(level) || 0;
    setMusicAudioLevel(state.audioLevel);
  });

  window.sakhi?.clipboard?.list?.().then(res => {
    const arr = Array.isArray(res?.items) ? res.items : Array.isArray(res) ? res : [];
    state.clipHistoryCount = arr.length;
  }).catch(() => {});

  window.sakhi?.clipboard?.onChange?.((payload) => {
    if (Array.isArray(payload?.items)) {
      state.clipHistoryCount = payload.items.length;
      const badge = document.querySelector('[data-action="clipboard"] .action-live-badge');
      if (badge) badge.textContent = String(state.clipHistoryCount);
    }
  });

  window.sakhi?.app?.onNavGo?.((target) => {
    if (typeof target === 'string' && target.startsWith('settings:')) {
      setSettingsSection(target.slice(9));
      go('settings');
    } else if (target) go(target);
  });

  window.sakhi?.app?.onWake?.(() => {
    startVoiceBarCapture();
  });

  // The offer stays local until the user clicks Ask Sakhi.
  let askBannerTimer = null;
  let askReturnPage = 'idle';
  const triggerAskBanner = (ctx = { kind: 'screen', text: '' }) => {
    state.pendingAskContext = ctx;
    if (['idle', 'now-playing', 'home', 'home-wide', 'home-grid', 'ask-banner'].includes(state.currentPage)) {
      if (state.currentPage === 'ask-banner') renderCurrentPage();
      else {
        askReturnPage = state.currentPage;
        go('ask-banner');
      }
    }
    clearTimeout(askBannerTimer);
    askBannerTimer = setTimeout(() => {
      if (state.currentPage === 'ask-banner') {
        state.pendingAskContext = null;
        go(askReturnPage);
      }
    }, 5500);
  };
  window.__sakhiTriggerAskBanner = triggerAskBanner;

  window.sakhi?.clipboard?.onEvent?.((clip) => {
    if (clip?.user && islandSettings.offerClipboardAsk && (clip.text || '').trim()) {
      const value = clip.text.trim();
      triggerAskBanner({ kind: 'clipboard', text: value });
    }
  });

  // Active App Usage Circular Timer Subscription
  const applyAppUsageUpdate = (usage) => {
    if (!usage || !usage.key) return;
    state.appUsage = usage;
    // Keep the pointer target mounted when Windows reports an app switch.
    const slot = document.getElementById('idle-app-usage-slot');
    if (!slot) return;
    slot.innerHTML = renderIdleAppUsageHtml();
    document.getElementById('idle-device-trigger')?.remove();
    document.getElementById('idle-date-display')?.remove();
  };
  try {
    window.sakhi?.sys?.getAppUsage?.().then(applyAppUsageUpdate).catch(() => {});
    window.sakhi?.sys?.onAppUsage?.(applyAppUsageUpdate);
  } catch {}

  // Export functions to global scope for testing and native interop
  window.__sakhiShowHUD = showHud;
  window.__sakhiTriggerDeviceConnect = triggerDeviceConnect;
  window.__sakhiTriggerDeviceDisconnect = triggerDeviceDisconnect;
  window.__sakhiStartVoice = triggerVoiceCard;
  window.__sakhiSimulateVoice = simulateVoiceTurn;
  if (typeof __SAKHI_MOCK__ !== 'undefined' && __SAKHI_MOCK__) window.addEventListener('keydown', e => {
    if (e.ctrlKey && e.shiftKey && e.code === 'Space') { e.preventDefault(); openSideChatPanel({quickAsk:true}); }
  });
  window.__sakhiGo = go;
  window.__sakhiState = state;
}

let chatVoiceAgentBridge = null;
let chatVoiceContinuous = false;
let chatVoiceListening = false;
let chatVoiceHandlers = null;
let sideChatCtrl = null;

export function openSideChatPanel(opts = {}) {
  const isMockEnv = typeof __SAKHI_MOCK__ !== 'undefined' && __SAKHI_MOCK__ === true;
  if (!isMockEnv && window.sakhi?.chat?.open) {
    if (opts.toggle) void window.sakhi.chat.toggle();
    else void window.sakhi.chat.open(opts);
    return;
  }
  if (sideChatCtrl && opts.toggle) {
    sideChatCtrl.toggle();
    return;
  }
  sideChatCtrl = initSideChatWindow({
    standalone: false,
    voiceAgent: chatVoiceAgentBridge,
    onOpenIsland: () => go('home'),
    onOpenSettings: () => { setSettingsSection('ai'); go('settings'); },
  });
  sideChatCtrl.open(opts);
}
if (typeof window !== 'undefined') window.__sakhiOpenQuickAsk = (opts = {}) => openSideChatPanel({ quickAsk: true, ...opts });

// ── Apple-Smooth Interruptible Morph & Shared View Transition (Section 4.2) ──
export function go(page, { source, immediate = false, openRecordingHome = false } = {}) {
  if (state.recording && !openRecordingHome && ['home', 'home-wide', 'home-grid'].includes(page)) page = 'idle';
  let effectivePage = page;
  if (state.currentPage === 'settings' && page !== 'settings') window.__sakhiStopVoicePreview?.();
  if ((effectivePage === 'chat' || effectivePage === 'sakhi') && source !== 'inline-chat' && source !== 'circle') {
    openSideChatPanel({ toggle: true });
    return;
  } else if (effectivePage === 'chat' || effectivePage === 'sakhi') {
    sideChatCtrl?.hide?.();
  }
  if (page === 'home') {
    effectivePage = (islandSettings.homeLayout === 'grid') ? 'home-grid' : 'home-wide';
    const curRect = shellEl?.getBoundingClientRect();
    const alreadyExpanded = curRect && curRect.width >= (SIZES[effectivePage]?.w || 600) - 24 && curRect.height >= (SIZES[effectivePage]?.h || 180) - 20;
    if (state.currentPage === effectivePage && !immediate && alreadyExpanded) {
      setWidgetInteractiveSynced(true, true);
      try { window.sakhi?.win?.setFocusable?.(true); window.sakhi?.win?.focus?.(); } catch {}
      return;
    }
  } else if (page === 'idle' && !state.recording && state.mediaPlaying && state.currentTrack?.title) {
    effectivePage = 'now-playing';
  }
  if (!SIZES[effectivePage] || !shellEl) return;
  const recordingSurface = ['recorder', 'recorder-settings'].includes(effectivePage) || (effectivePage === 'idle' && state.recording);
  if (isRecorderPage() && !['recorder', 'recorder-settings'].includes(effectivePage) && !state.recording && state.recordCam) {
    void setRecordingCamera(false);
  }
  if (!['idle', 'now-playing', 'hud-orb'].includes(effectivePage)) {
    lastExpandedAt = Date.now();
  }
  window.__sakhiCancelPlacementPress?.();
  window.__sakhiResetPointerDown?.();
  if (['voice-bar', 'voice-bar-active', 'siri-pill'].includes(state.currentPage) && !['voice-bar', 'voice-bar-active', 'siri-pill'].includes(effectivePage)) {
    if (state.voiceBar.pencilActive || state.voiceBar.circledBounds) {
      state.voiceBar.pencilActive = false;
      state.voiceBar.circledBounds = null;
      void window.sakhi?.glow?.set?.({ mode: 'idle', drawMode: false, clearCircle: true })?.catch?.(() => {});
    }
    if (effectivePage !== 'file-results') window.__sakhiCancelVoiceCapture?.();
    destroyVoiceBarWave();
  }
  if (['chat', 'sakhi'].includes(state.currentPage) && !['chat', 'sakhi'].includes(effectivePage)) {
    stopChatTurn();
    chatVoiceAgentBridge?.disableContinuous?.();
    chatVoiceHandlers = null;
  }
  if (!['idle', 'now-playing', 'mini-music', 'music', 'lyrics-view', 'home', 'home-wide'].includes(effectivePage) || (effectivePage === 'idle' && !state.mediaPlaying)) {
    destroyAllMusicAuroras();
  }

  const expandedScreenAnswer = Boolean(state.voiceBar.screenAnalysis && state.voiceBar.responseText &&
    ['responding', 'done'].includes(state.voiceBar.phase));
  const wasExpandedScreenAnswer = shellEl.dataset.screenAnswerExpanded === 'true';
  const screenW = islandWorkArea?.width || Number(window.screen?.availWidth) || 1440;
  const explanationWidth = Math.min(SCREEN_EXPLANATION_SIZE.w, screenW - 48);

  // Keep the wave canvas mounted while the voice bar changes phase.
  if (effectivePage === 'voice-bar-active' && state.currentPage === 'voice-bar-active' &&
      !state.voiceBar.pencilActive && expandedScreenAnswer === wasExpandedScreenAnswer &&
      document.getElementById('voice-bar')?.classList.contains('voice-bar-active') &&
      Boolean(state.voiceBar.clarification?.choices?.length) === Boolean(document.querySelector('.vb-profile-list')) &&
      Boolean(state.voiceBar.permission) === Boolean(document.querySelector('.vb-permission-card')) &&
      Boolean(state.voiceBar.circledBounds) === Boolean(document.getElementById('vb-selection-form')) &&
      (Boolean(state.voiceBar.screenText || state.voiceBar.screenAnswer || state.voiceBar.pencilActive) || state.voiceBar.phase === 'reading') === Boolean(document.querySelector('.vb-screen-actions'))) {
    const bar = document.getElementById('voice-bar');
    const vs = state.voiceBar || {};
    const phase = vs.phase || 'listening';
    bar.setAttribute('data-phase', phase);
    bar.classList.toggle('voice-bar-screen', Boolean(vs.screenText || vs.screenAnswer));
    setVoiceBarWaveState(phase);

    const stack = bar.querySelector('.vb-stream-stack');
    if (stack) {
      stack.innerHTML = renderVoiceBarStackInner(vs);
      bar.__sakhiRewireControls?.();
    }
    const contentH = Math.max(42, stack ? stack.scrollHeight : 42);
    const needed = expandedScreenAnswer ? SCREEN_EXPLANATION_SIZE.h : vs.permission
      ? Math.max(150, Math.min(200, contentH + 18))
      : (vs.circledBounds ? 84 : (vs.pencilActive ? SIZES['voice-bar'].h : (vs.screenText || vs.screenAnswer || phase === 'reading' ? 136 : 48)));
    state.voiceBar.height = needed;
    const profileChoices = state.voiceBar?.clarification?.choices || [];
    const profileCount = profileChoices.length;
    let baseW = expandedScreenAnswer ? explanationWidth : (vs.circledBounds ? 440 : vs.pencilActive ? SIZES['voice-bar'].w : (vs.screenText || vs.screenAnswer || phase === 'reading' ? 380 : 336));
    if (profileCount > 0) {
      const isProfileBar = profileChoices.some(c => c?.kind === 'profile');
      baseW = isProfileBar ? Math.min(820, Math.max(460, 150 + profileCount * 82)) : 500;
    }
    shellEl.style.width = `${baseW}px`;
    shellEl.style.height = `${needed}px`;
    window.sakhi?.win?.resize?.(baseW, needed);
    return;
  }

  const rect = shellEl.getBoundingClientRect();
  const style = getComputedStyle(shellEl);
  const fromR = [style.borderTopLeftRadius, style.borderTopRightRadius,
    style.borderBottomRightRadius, style.borderBottomLeftRadius].join(' ');
  const sourceRect = source?.getBoundingClientRect?.();
  state.prevPage = state.currentPage;
  state.currentPage = effectivePage;
  shellEl.setAttribute('data-page', effectivePage);
  shellEl.setAttribute('data-vt', 'shell');

  const overlayEl = document.getElementById('planner-screen-overlay');
  const shellWrapper = document.getElementById('shell-wrapper');

  if (overlayEl && !overlayEl.hidden) {
    window.sakhi?.win?.resize?.(SIZES[effectivePage].w, SIZES[effectivePage].h, { fullscreen: false });
    overlayEl.hidden = true;
    overlayEl.innerHTML = '';
    activePlannerCtrl = null;
  }
  if (shellWrapper) shellWrapper.classList.remove('is-hidden-for-overlay');

  if (effectivePage !== 'idle' && effectivePage !== 'now-playing') {
    setWidgetInteractiveSynced(true, true);
    const needsKeyboardFocus = isRecorderPage() || ['voice-bar', 'voice-bar-active', 'siri-pill', 'chat', 'sakhi', 'settings', 'home', 'home-wide', 'home-grid', 'file-results', 'calendar', 'mini-music', 'music', 'lyrics-view'].includes(effectivePage);
    if (needsKeyboardFocus) {
      try { window.sakhi?.win?.setFocusable?.(true); } catch {}
    }
  }

  const curEdge = shellEl.dataset.edge || (islandSettings.notchAttached ? 'top' : 'floating');
  let targetW = SIZES[effectivePage].w;
  let targetH = SIZES[effectivePage].h;
  let targetR = SIZES[effectivePage]?.r || 24;
  const powerActivity = effectivePage === 'activity' && isPowerActivity();
  if (powerActivity) {
    targetW = 340;
    targetH = 48;
  }
  if (effectivePage === 'idle') {
    const idleDims = resolveIdleDimensions(curEdge);
    targetW = idleDims.w;
    targetH = idleDims.h;
    targetR = idleDims.r;
  }
  if (effectivePage === 'hud-orb') {
    if (state.hud?.type === 'brightness') {
      targetW = 276;
      targetH = 112;
      targetR = 32;
    } else {
      targetW = 280;
      targetH = 56;
      targetR = 28;
    }
  }
  if (effectivePage === 'home' || effectivePage === 'home-wide') {
    const compactDock = isSideEdge(curEdge) || isCornerEdge(curEdge);
    if (compactDock) {
      targetW = Math.min(600, Math.max(460, screenW - 48));
      targetH = 264;
    } else {
      targetW = Math.min(targetW, Math.max(460, screenW - 48));
      targetH = targetW < 920 ? 276 : 180;
    }
  }

  if (effectivePage === 'voice-bar-active' || effectivePage === 'siri-pill') {
    const profileChoices = state.voiceBar?.clarification?.choices || [];
    const profileCount = profileChoices.length;
    const isProfileBar = profileChoices.some((c) => c?.kind === 'profile');
    targetW = profileCount > 0
      ? (isProfileBar ? Math.min(820, Math.max(460, 150 + profileCount * 82)) : 500)
      : (state.voiceBar?.circledBounds ? 468 : state.voiceBar?.pencilActive ? SIZES['voice-bar'].w : (state.voiceBar.screenText || state.voiceBar.screenAnswer || state.voiceBar.phase === 'reading' ? 380 : 336));
    targetH = profileCount > 0
      ? (isProfileBar ? 114 : Math.min(340, 108 + profileCount * 44))
      : (state.voiceBar?.permission ? Math.max(150, Math.min(200, state.voiceBar.height || 162)) : (state.voiceBar?.circledBounds ? (state.voiceBar?.circledOcrText ? 176 : 136) : (state.voiceBar.pencilActive ? SIZES['voice-bar'].h : (state.voiceBar.screenText || state.voiceBar.screenAnswer || state.voiceBar.phase === 'reading' ? 136 : 48))));
    targetR = profileCount > 0 ? 26 : 24;
    if (expandedScreenAnswer) {
      targetW = explanationWidth;
      targetH = SCREEN_EXPLANATION_SIZE.h;
    }
  }
  shellEl.dataset.screenAnswerExpanded = String(effectivePage === 'voice-bar-active' && expandedScreenAnswer);
  if (effectivePage === 'settings') {
    const screenH = Math.min(islandWorkArea?.height || Number(window.screen?.availHeight) || 1080, innerHeight);
    targetW = Math.min(760, Math.max(540, screenW - 36));
    targetH = Math.min(500, Math.max(400, screenH - 48));
    shellEl.style.setProperty('--settings-w', `${Math.round(targetW)}px`);
    shellEl.style.setProperty('--settings-h', `${Math.round(targetH)}px`);
  }

  const rightPanel = effectivePage === 'chat' || effectivePage === 'sakhi';
  if (rightPanel) {
    targetW = Math.min(360, innerWidth - 48);
    targetH = Math.min(460, innerHeight - 48);
  }
  targetR = rightPanel ? 32 : powerActivity ? 24 : resolveIslandRadius(effectivePage, targetH);

  shellEl.style.setProperty('--H', `${targetH}px`);
  shellEl.style.setProperty('--island-radius', `${targetR}px`);
  document.documentElement.style.setProperty('--H', `${targetH}px`);
  document.documentElement.style.setProperty('--island-radius', `${targetR}px`);

  targetW = Math.min(innerWidth, targetW);
  targetH = Math.min(innerHeight, targetH);
  const currentW = rect.width || targetW;
  const currentH = rect.height || targetH;
  window.sakhi?.win?.resize?.(targetW, targetH, { fullscreen: false, rightPanel });
  if (rightPanel) window.sakhi?.win?.focus?.();

  const myTransitionId = ++goTransitionId;
  clearTimeout(goSettleTimer);
  if (state.currentAnim) {
    state.currentAnim.onfinish = null;
    state.currentAnim.cancel();
    state.currentAnim = null;
  }

  try {
    const existingToast = document.getElementById('sakhi-inline-toast');
    if (existingToast) existingToast.classList.remove('is-visible');
  } catch {}
  try {
    renderCurrentPage();
  } catch (renderErr) {
    console.error('[Sakhi] renderCurrentPage failed on', effectivePage, renderErr);
    if (contentEl) {
      contentEl.innerHTML = `<div style="padding:14px 18px;color:#fff;font-size:12.5px;display:flex;align-items:center;justify-content:space-between;gap:10px;">
        <span>View recovered from an error</span>
        <button class="glass-btn" onclick="window.__sakhiGo?.('idle')" style="height:28px;padding:0 10px;border-radius:999px;">Close</button>
      </div>`;
    }
  }

  const edge = rightPanel ? 'floating' : shellEl.dataset.edge || (islandSettings.notchAttached ? 'top' : 'floating');
  const notchOn = !rightPanel && Boolean(islandSettings.notchAttached);
  const toR = resolveCornerRadiusCss(edge, targetR, notchOn);
  const isReducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || islandSettings.reduceMotion;

  // Match concave notch ears to the shell surface gradient/shade so ears fuse with zero sharp seam
  if (shellWrapper) {
    if (effectivePage === 'chat' || effectivePage === 'sakhi') {
      const chatEarGrad =
        'linear-gradient(180deg, color-mix(in srgb, var(--chat-grad-color, #4f46e5) calc(var(--chat-grad-strength, 52) * 0.44%), #000000) 0%, color-mix(in srgb, var(--chat-grad-color, #4f46e5) calc(var(--chat-grad-strength, 52) * 0.28%), #000000) 100%)';
      shellWrapper.style.setProperty('--notch-ear-fill', '#000000');
      shellWrapper.style.setProperty('--notch-ear-bg', chatEarGrad);
      shellWrapper.style.setProperty('--notch-ear-left-bg', chatEarGrad);
      shellWrapper.style.setProperty('--notch-ear-right-bg', chatEarGrad);
    } else if (effectivePage === 'settings') {
      shellWrapper.style.setProperty('--notch-ear-fill', '#06070c');
      shellWrapper.style.setProperty('--notch-ear-bg', '#06070c');
      shellWrapper.style.setProperty('--notch-ear-left-bg', '#06070c');
      shellWrapper.style.setProperty('--notch-ear-right-bg', '#06070c');
    } else if (effectivePage === 'voice-bar-active') {
      // SiriFluidShader syncs live ear gradients dynamically; provide crisp phase match immediately
      shellWrapper.style.setProperty('--notch-ear-fill', '#04040a');
      shellWrapper.style.setProperty('--notch-ear-bg', '#04040a');
    } else {
      const isObsidianTop = ['idle', 'now-playing', 'voice-bar', 'voice-bar-active', 'siri-pill', 'hud-orb', 'home', 'home-wide', 'home-grid'].includes(effectivePage);
      let earCol = '#000000';
      if (!isObsidianTop) {
        const bg = getComputedStyle(shellEl).backgroundColor;
        const isClear = !bg || bg === 'transparent' || bg === 'rgba(0, 0, 0, 0)';
        earCol = isClear ? '#000000' : bg;
      }
      shellWrapper.style.setProperty('--notch-ear-fill', earCol);
      shellWrapper.style.setProperty('--notch-ear-bg', earCol);
      shellWrapper.style.setProperty('--notch-ear-left-bg', earCol);
      shellWrapper.style.setProperty('--notch-ear-right-bg', earCol);
    }
  }

  {
    shellEl.classList.add('is-morphing');
    shellEl.dataset.morphing = '1';
    shellEl.style.width = `${targetW}px`;
    shellEl.style.height = `${targetH}px`;
    shellEl.style.borderRadius = toR;
    window.__sakhiPlaceIsland?.(true);
    if (!rightPanel && !immediate) window.__sakhiShapeIsland?.(rect);
    if (immediate || rightPanel) {
      shellEl.classList.remove('is-morphing');
      delete shellEl.dataset.morphing;
      window.__sakhiPlaceIsland?.(true);
      requestAnimationFrame(() => {
        try {
          if (!recordingSurface) refreshAllGlassLuminance(shellEl);
          window.__sakhiPlaceIsland?.(true);
          window.__sakhiShapeIsland?.();
          if (!recordingSurface) syncIslandDesktopGlass(islandSettings.appTheme === 'glass');
        } catch {}
      });
      if (effectivePage === 'idle' || effectivePage === 'now-playing') {
        const rFin = shellEl?.getBoundingClientRect();
        const lp = window.__sakhiLastPtr;
        const ptrInside = Boolean(rFin && lp && lp.x >= rFin.left && lp.x <= rFin.right && lp.y >= rFin.top && lp.y <= rFin.bottom);
        setWidgetInteractiveSynced(ptrInside, true);
      } else {
        lastExpandedAt = Date.now();
        setWidgetInteractiveSynced(true, true);
      }
      return;
    }

    const sizeChanged = currentW !== targetW || currentH !== targetH;
    const isExpanding = targetW > currentW || targetH > currentH;
    const springPreset = getMotionPreset(recordingSurface ? 'snappy' : isExpanding ? 'bouncy' : 'snappy');
    const dur = isReducedMotion ? 110 : springPreset.duration;
    const easing = isReducedMotion ? 'ease-out' : sizeChanged ? 'cubic-bezier(0.22, 1, 0.36, 1)' : springPreset.easing;

    const anim = shellEl.animate(
      isReducedMotion
        ? [{ opacity: 0.88 }, { opacity: 1 }]
        : sizeChanged
          ? [
              { width: `${currentW}px`, height: `${currentH}px`, borderRadius: fromR },
              { width: `${targetW}px`, height: `${targetH}px`, borderRadius: toR }
            ]
          : [
              { opacity: 0.92, transform: 'scale(0.985)' },
              { opacity: 1, transform: 'none' }
            ],
      { duration: dur, easing }
    );

    if (contentEl && sizeChanged) {
      contentEl.getAnimations().forEach(animation => animation.cancel());
      const origin = sourceRect && effectivePage === 'settings'
        ? `${sourceRect.left + sourceRect.width / 2 - rect.left}px ${sourceRect.top + sourceRect.height / 2 - rect.top}px`
        : '';
      const revealDelay = isReducedMotion ? 0 : Math.min(48, Math.round(dur * 0.08));
      contentEl.animate(
        isReducedMotion
          ? [{ opacity: 0 }, { opacity: 1 }]
          : [
              { opacity: 0.08, transform: recordingSurface ? 'scale(0.78)' : origin ? 'scale(0.92)' : 'translateY(6px) scale(0.97)', ...(origin && { transformOrigin: origin }) },
              { opacity: 1, transform: 'none', ...(origin && { transformOrigin: origin }) }
            ],
        { duration: Math.max(150, dur - revealDelay), delay: revealDelay, fill: 'backwards', easing: getMotionPreset(recordingSurface ? 'bouncy' : 'smooth').easing }
      );
    }

    let settled = false;
    const finalizeGo = () => {
      if (settled || myTransitionId !== goTransitionId) return;
      settled = true;
      anim.cancel();
      shellEl.classList.remove('is-morphing');
      delete shellEl.dataset.morphing;
      if (state.currentAnim === anim) state.currentAnim = null;
      try {
        window.__sakhiPlaceIsland?.(true);
        window.__sakhiShapeIsland?.();
        if (!recordingSurface) syncIslandDesktopGlass(islandSettings.appTheme === 'glass');
      } catch {}
      requestAnimationFrame(() => {
        try {
          if (!recordingSurface) refreshAllGlassLuminance(shellEl);
          window.__sakhiPlaceIsland?.(true);
          window.__sakhiShapeIsland?.();
          if (!recordingSurface) syncIslandDesktopGlass(false);
        } catch {}
      });
      if (effectivePage === 'idle' || effectivePage === 'now-playing') {
        const rFin = shellEl?.getBoundingClientRect();
        const ptrInside = Boolean(
          rFin && window.__sakhiLastPtr &&
          window.__sakhiLastPtr.x >= rFin.left && window.__sakhiLastPtr.x <= rFin.right &&
          window.__sakhiLastPtr.y >= rFin.top && window.__sakhiLastPtr.y <= rFin.bottom
        );
        setWidgetInteractiveSynced(ptrInside, true);
        requestAnimationFrame(() => {
          if (state.currentPage !== 'idle' && state.currentPage !== 'now-playing') return;
          const rNext = shellEl?.getBoundingClientRect();
          const lp = window.__sakhiLastPtr;
          const insideNext = Boolean(rNext && lp && lp.x >= rNext.left && lp.x <= rNext.right && lp.y >= rNext.top && lp.y <= rNext.bottom);
          setWidgetInteractiveSynced(insideNext, true);
        });
      } else {
        lastExpandedAt = Date.now();
        setWidgetInteractiveSynced(true, true);
      }
    };

    state.currentAnim = anim;
    anim.onfinish = finalizeGo;
    goSettleTimer = setTimeout(finalizeGo, dur + 40);
  }
}

export function openDrawer(type, contentHtml = '') {
  state.activeDrawer = type;
  if (state.currentPage !== 'sakhi') {
    state.currentPage = 'sakhi';
  }
  go('sakhi');
  const drawerContainer = document.getElementById('sakhi-drawer');
  if (drawerContainer) {
    drawerContainer.classList.add('open');
    if (contentHtml) {
      const body = drawerContainer.querySelector('.drawer-body');
      if (body) body.innerHTML = contentHtml;
    }
  }
}

export function closeDrawer() {
  state.activeDrawer = null;
  const drawerContainer = document.getElementById('sakhi-drawer');
  if (drawerContainer) drawerContainer.classList.remove('open');
  go('sakhi');
}

// ── Rendering Engine ──
async function answerVoicePermission(payload) {
  try {
    const result = await window.sakhi?.ai?.answerPermission?.(payload);
    if (!result?.ok) throw new Error(result?.error || 'The approval could not be submitted.');
    if (state.voiceBar.permission?.id !== payload?.id) return;
    state.voiceBar.permission = null;
    state.voiceBar.phase = 'executing';
    if (state.currentPage === 'voice-bar-active') go('voice-bar-active');
  } catch (err) {
    showToast('Permission', err?.message || 'The approval could not be submitted.');
  }
}

function renderCurrentPage() {
  if (!contentEl) return;
  clearInterval(dashboardTimer);
  const page = state.currentPage;
  shellEl?.toggleAttribute('data-recording-surface', isRecorderPage() || (page === 'idle' && state.recording));
  state.lyricsTimeline?.destroy();
  state.lyricsTimeline = null;

  if (page === 'idle') {
    if (!state.recording && state.mediaPlaying && state.currentTrack?.title) {
      contentEl.innerHTML = renderNowPlayingPill(state);
      attachNowPlayingEvents(contentEl.querySelector('#now-playing-pill'), state, {
        onOpenCoverflow: () => go('music'),
        onOpenHome: () => {
          go('home');
          try { window.sakhi?.win?.focus?.(); } catch {}
        },
        onOpenChat: () => go('chat')
      });
    } else {
      contentEl.innerHTML = renderIdle();
      attachIdleEvents();
    }
  } else if (page === 'now-playing' || page === 'mini-music') {
    contentEl.innerHTML = renderNowPlayingPill(state);
    attachNowPlayingEvents(contentEl.querySelector('#now-playing-pill'), state, {
      onOpenCoverflow: () => go('music'),
      onOpenHome: () => {
        go('home');
        try { window.sakhi?.win?.focus?.(); } catch {}
      },
      onOpenChat: () => go('chat')
    });
  } else if (page === 'dropzone') {
    contentEl.innerHTML = renderDropzone();
  } else if (page === 'ask-banner') {
    contentEl.innerHTML = renderAskBanner();
    attachAskBannerEvents();
  } else if (page === 'compact') {
    contentEl.innerHTML = renderCompact();
    attachCompactEvents();
  } else if (isRecorderPage()) {
    contentEl.innerHTML = renderRecordingControls();
    attachRecordingControls();
  } else if (page === 'voice-bar' || page === 'voice-bar-active' || page === 'siri-pill') {
    const isActive = page !== 'voice-bar' && (state.voiceBar?.active !== false);
    const vs = { ...(state.voiceBar || {}), active: isActive };
    contentEl.innerHTML = renderVoiceBar(vs);
    attachVoiceBarEvents(contentEl, vs, {
      onActivate: () => window.__sakhiTriggerWake?.(),
      onReListen: () => window.__sakhiTriggerWake?.(),
      isSpeaking: () => Boolean(state.voiceBar.audioPlaying),
      onChoose: (number) => { void window.__sakhiHandleVoiceTranscript?.(number); },
      onTextSubmit: (typed) => { void window.__sakhiHandleVoiceTranscript?.(typed, { via: 'click' }); },
      onReadSelection: async (btnEl) => {
        const cropBounds = state.voiceBar.circledBounds;
        if (!cropBounds) return;
        const labelEl = btnEl?.querySelector?.('span');
        let text = String(state.voiceBar.circledOcrText || '').trim();
        if (!text) {
          if (labelEl) labelEl.textContent = 'Reading…';
          try {
            const res = await window.sakhi?.actions?.run?.('ocr-read', cropBounds);
            text = String(res?.ocrText || res?.text || '').trim();
            if (text) {
              state.voiceBar.circledOcrText = text;
              state.latestText = text;
              go('voice-bar-active');
            }
          } catch {}
        }
        if (text) {
          if (labelEl) labelEl.textContent = 'Reading';
          window.__sakhiSpeakText?.(text, { force: true, preferLocalVoice: true });
          setTimeout(() => { if (labelEl?.isConnected) labelEl.textContent = 'Read'; }, 1600);
        } else {
          if (labelEl) labelEl.textContent = 'Read';
          showToast('OCR', 'No readable text found inside the circled area');
        }
      },
      onExtractSelection: async (btnEl) => {
        const cropBounds = state.voiceBar.circledBounds;
        if (!cropBounds) return;
        const labelEl = btnEl?.querySelector?.('span');
        let text = String(state.voiceBar.circledOcrText || '').trim();
        if (!text) {
          if (labelEl) labelEl.textContent = 'Reading…';
          try {
            const res = await window.sakhi?.actions?.run?.('ocr-read', cropBounds);
            text = String(res?.ocrText || res?.text || '').trim();
            if (text) state.voiceBar.circledOcrText = text;
          } catch {}
        }
        if (text) {
          state.latestText = text;
          try { await navigator.clipboard.writeText(text); } catch {}
          if (labelEl) labelEl.textContent = 'Copied!';
          showToast('Text copied', 'Circled text copied to clipboard (no AI)');
          setTimeout(() => { if (labelEl?.isConnected) labelEl.textContent = 'Copy text'; }, 1600);
        } else {
          if (labelEl) labelEl.textContent = 'No text';
          showToast('OCR', 'No readable text found inside the circled area');
          setTimeout(() => { if (labelEl?.isConnected) labelEl.textContent = 'Extract text'; }, 1600);
        }
      },
      onPermission: answerVoicePermission,
      onCopyScreen: async () => {
        try {
          await navigator.clipboard.writeText(state.voiceBar.screenText || state.voiceBar.responseText);
          showToast('Copied');
        } catch { showToast('Clipboard unavailable'); }
      },
      onSpeakScreen: () => window.__sakhiSpeakText?.(state.voiceBar.screenText || state.voiceBar.responseText, {
        force: true,
        preferLocalVoice: !state.voiceBar.screenAnalysis
      }),
      onExplainScreen: () => {
        state.voiceBar.circledBounds = state.voiceBar.screenReadCrop || null;
        const prompt = state.voiceBar.circledBounds ? 'Explain this selected area' : 'Explain what is on my screen';
        void window.__sakhiHandleVoiceTranscript?.(prompt, { via: 'click' });
      },
      onStopWatch: () => {
        stopScreenWatching();
        setSiriPhase('done', 'Screen text', state.voiceBar.responseText);
      },
      onTogglePencil: () => {
        const next = !state.voiceBar.pencilActive;
        if (next) window.__sakhiCancelVoiceCapture?.();
        state.voiceBar.pencilActive = next;
        state.voiceBar.circledBounds = null;
        try {
          const rect = shellEl?.getBoundingClientRect();
          const ox = rect ? (rect.left + rect.width / 2) / Math.max(1, window.innerWidth) : 0.5;
          const oy = rect ? (rect.top + rect.height / 2) / Math.max(1, window.innerHeight) : 0;
          window.sakhi?.glow?.set?.({
            enabled: true,
            mode: next ? 'reading' : 'idle',
            drawMode: next,
            keepCircle: false,
            clearCircle: !next,
            originX: ox,
            originY: oy,
          });
        } catch {}
        go('voice-bar-active');
      },
      onClose: () => {
        window.__sakhiCancelVoiceCapture?.();
        state.voiceBar.pencilActive = false;
        state.voiceBar.circledBounds = null;
        try { window.sakhi?.glow?.set?.({ enabled: true, mode: 'idle', drawMode: false, keepCircle: false, clearCircle: true }); } catch {}
        go('idle');
      },
      onHeightNeed: (h) => {
        if (vs.screenText || vs.screenAnswer || vs.pencilActive || vs.circledBounds || vs.phase === 'reading') return;
        const clChoices = vs.clarification?.choices || [];
        const isProf = clChoices.some(c => c?.kind === 'profile');
        const w = clChoices.length ? (isProf ? Math.min(820, Math.max(460, 150 + clChoices.length * 82)) : 500) : (vs.permission ? 380 : 336);
        state.voiceBar.height = h;
        if (shellEl) {
          shellEl.style.width = `${w}px`;
          shellEl.style.height = `${h}px`;
          window.sakhi?.win?.resize?.(w, h);
        }
      }
    });
  } else if (page === 'sakhi' || page === 'chat') {
    const bgPreset = 'solid';
    const reveal = Boolean(state.chatRevealBloom);
    state.chatRevealBloom = false;
    contentEl.innerHTML = renderSakhiChat({
      ocrText: state.latestText,
      bgPreset,
      onBack: () => go('home')
    });
    attachSakhiChatEvents(contentEl, {
      onClose: () => {
        window.__sakhiCancelVoiceCapture?.();
        go('idle');
      },
      onMinimize: () => go('idle'),
      onOpenSettings: (sec) => {
        if (sec) setSettingsSection(sec);
        go('settings');
      },
      voiceAgent: chatVoiceAgentBridge,
      bgPreset,
      lite: islandSettings.perfMode || islandSettings.reduceMotion,
      reveal
    });
  } else if (page === 'activity') {
    renderActivityCard(contentEl);
  } else if (page === 'drop') {
    contentEl.innerHTML = `
      ${renderHeader('drop')}
      <div class="body">${renderDropPage()}</div>
    `;
    attachDropEvents();
  } else if (page === 'file-results') {
    contentEl.innerHTML = renderFileResults();
    attachFileResultsEvents();
  } else if (page === 'home' || page === 'home-wide') {
    contentEl.innerHTML = (islandSettings.homeLayout === 'grid') ? renderHomeGrid() : renderHomeWide();
    if (islandSettings.homeLayout === 'grid') attachHomeGridEvents();
    else attachHomeWideEvents();
  } else if (page === 'home-grid') {
    contentEl.innerHTML = renderHomeGrid();
    attachHomeGridEvents();
  } else if (page === 'settings') {
    try {
      contentEl.innerHTML = renderSettingsPage({ state, islandSettings, chatState });
      attachTwoPaneSettingsEvents({
        state,
        islandSettings,
        chatState,
        saveIslandSettings,
        saveChatState,
        go,
        showToast,
        updateSegmentedThumbs,
        renderCurrentPage
      });
    } catch (err) {
      console.error('[Settings render failed]', err);
      contentEl.innerHTML = `<div class="settings-v7-pane" id="settings-v7-root" data-hit="true" style="padding:24px;flex-direction:column;gap:12px;">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <b>Settings</b>
          <button type="button" class="glass-btn settings-circle-btn" id="settings-fallback-close" onclick="window.__sakhiGo?.('home')">Back</button>
        </div>
        <div style="opacity:0.78;font-size:12.5px;">Settings recovered from a render issue: ${String(err?.message || err)}</div>
      </div>`;
    }
  } else if (page === 'music' || page === 'lyrics-view') {
    state.lensWavePalette = islandSettings.lensWavePalette || 'reference';
    contentEl.innerHTML = renderCoverflowMusic(state);
    state.lyricsTimeline = attachCoverflowEvents(contentEl.querySelector('#coverflow-widget'), state, {
      onBackHome: () => go('home'),
      onClose: () => {
        window.__sakhiCancelVoiceCapture?.();
        go('idle');
      },
      onOpenVolumeHud: () => showHud('volume', state.volume),
    });
  } else if (page === 'hud-orb') {
    contentEl.innerHTML = renderHudOrb();
    attachHudOrbEvents();
  } else if (page === 'device-connect' || page === 'device-card') {
    contentEl.innerHTML = renderDeviceConnect();
    attachDeviceConnectEvents();
  } else if (page === 'clipboard') {
    contentEl.innerHTML = renderClipboardPage();
    attachClipboardPageEvents(contentEl.querySelector('#clipboard-page'), {
      onBackHome: () => go('home'),
      onClose: () => go('idle')
    });
  } else if (page === 'calendar') {
    contentEl.innerHTML = renderCalendarPage();
    attachCalendarPageEvents();
  } else if (page === 'voice') {
    contentEl.innerHTML = renderVoiceCard();
    attachVoiceCardEvents();
  } else if (page === 'focus') {
    contentEl.innerHTML = renderFocusPage();
    attachFocusEvents();
  } else {
    contentEl.innerHTML = `
      ${renderHeader(page)}
      <div class="body" id="page-body">
        ${renderBodyContent(page)}
      </div>
      ${renderNav(page)}
    `;
    attachNavEvents();
    if (page === 'tray') attachFileTray();
    if (page === 'sakhi') attachSakhiEvents();
    if (page === 'clipboard') attachClipboardEvents();
    if (page === 'video-notes') {
      const notesHost = document.getElementById('island-video-notes');
      if (notesHost) {
        void import('./settings-video-notes.tsx').then(({ mountSettingsVideoNotes }) => {
          if (notesHost.isConnected) mountSettingsVideoNotes(notesHost);
        }).catch(() => {
          if (notesHost.isConnected) notesHost.textContent = 'Video Notes could not load.';
        });
      }
    }
    if (page === 'quick') attachQuickEvents();
  }
}

function renderBodyContent(page) {
  switch (page) {
    case 'home':
    case 'home-wide': return (islandSettings.homeLayout === 'grid') ? renderHomeGrid() : renderHomeWide();
    case 'home-grid': return renderHomeGrid();
    case 'settings': return renderSettingsPage({ state, islandSettings, chatState });
    case 'chat':
    case 'sakhi': return renderSakhiChat({ ocrText: state.latestText, onBack: () => go('home') });
    case 'music':
    case 'lyrics-view': return renderCoverflowMusic(state);
    case 'now-playing':
    case 'mini-music': return renderNowPlayingPill(state);
    case 'hud-orb': return renderHudOrb();
    case 'device-card':
    case 'device-connect': return renderDeviceConnect();
    case 'voice': return renderVoiceCard();
    case 'clipboard': return renderClipboardPage();
    case 'video-notes': return '<div id="island-video-notes" style="height:100%;display:flex;flex-direction:column;"></div>';
    case 'calendar': return renderCalendarPage();
    case 'focus': return renderFocus();
    case 'tray': return '<section class="file-tray" aria-label="File tray"></section>';
    case 'quick': return renderQuick();
    default: return `<div style="padding:16px;">${page}</div>`;
  }
}

function formatAppUsageTime(secs = 0) {
  const s = Math.max(0, Math.round(secs));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return rem ? `${h}h${rem}` : `${h}h`;
}

function renderIdleAppUsageHtml() {
  const u = state.appUsage;
  if (!u || !u.key) return '';
  const circ = 2 * Math.PI * 10; // r=10
  const pct = Math.max(0.05, Math.min(1, Number(u.progress ?? ((u.seconds || 0) / 3600))));
  const offset = circ * (1 - pct);
  const allowedIcons = new Set(['chrome', 'vscode', 'spotify', 'whatsapp', 'stremio', 'terminal', 'folder']);
  const ic = allowedIcons.has(u.iconKey) ? u.iconKey : 'laptop';
  return `
    <div class="idle-app-usage" title="${u.name || 'Active app'} · ${formatAppUsageTime(u.seconds)}">
      <div class="usage-ring-wrap">
        <svg class="usage-ring-svg" viewBox="0 0 24 24" aria-hidden="true">
          <defs>
            <linearGradient id="sakhi-usage-fade" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stop-color="#ffffff" stop-opacity="0.95" />
              <stop offset="65%" stop-color="#38bdf8" stop-opacity="0.72" />
              <stop offset="100%" stop-color="#ffffff" stop-opacity="0.08" />
            </linearGradient>
          </defs>
          <circle class="usage-ring-track" cx="12" cy="12" r="10"></circle>
          <circle class="usage-ring-arc" cx="12" cy="12" r="10" stroke-dasharray="${circ.toFixed(2)}" stroke-dashoffset="${offset.toFixed(2)}"></circle>
        </svg>
        <div class="usage-app-circle">${icon(ic, { size: 10 })}</div>
      </div>
      <span class="usage-time-lbl">${formatAppUsageTime(u.seconds)}</span>
    </div>
  `;
}

// ── IDLE Template (240 x 36) ──
function renderVerticalTimeHtml() {
  const parts = getFormattedTime().split(' ');
  const [hh, mm] = (parts[0] || '12:00').split(':');
  const ap = parts[1] || '';
  return `<span class="idle-time-hh">${hh}</span><span class="idle-time-mm">${mm || '00'}</span>${ap ? `<span class="idle-time-ap">${ap}</span>` : ''}`;
}

function renderIdle() {
  if (state.recording) {
    const side = isSideEdge(shellEl?.dataset.edge);
    return `
      <div id="idle-pill-container" class="idle-recording-strip${side ? ' is-vertical' : ''}" data-hit="true" aria-label="${state.recordPhase === 'paused' ? 'Recording paused' : 'Recording'}">
        <button id="idle-rec-pill" class="recording-flat-button" type="button" aria-label="Open recording panel">
          <i class="recording-light" data-paused="${state.recordPhase === 'paused'}" aria-hidden="true"></i><span id="idle-rec-timer">${recordingTime()}</span>
        </button>
        <button id="idle-rec-sakhi" class="recording-flat-button" type="button" aria-label="Open Sakhi Home">
          ${renderPixelFace(22, state.mascotState, 'pf-idle-rec')}
        </button>
        <div class="idle-recording-actions">
          ${renderRecordingPause('idle-rec-pause')}
          <button id="idle-rec-settings" class="recording-flat-button" type="button" aria-label="Recording settings">${icon('settings', { size: 16 })}</button>
        </div>
      </div>`;
  }
  const timeStr = getFormattedTime();
  const dateStr = getFormattedDateIdle();
  const dev = state.connectedDevice;
  const isNotch = Boolean(islandSettings.notchAttached);
  const usageHtml = renderIdleAppUsageHtml();
  const curEdge = shellEl?.dataset?.edge || (isNotch ? 'top' : 'floating');
  const sideVert = isSideEdge(curEdge);

  return `
    <div class="idle-pane ${isNotch ? 'notch-attached-pill' : 'floating-pill'} ${sideVert ? 'is-vertical-side' : ''}" id="idle-pill-container" data-hit="true" role="button" tabindex="0" title="Click to open Sakhi Home">
      <div class="idle-left" data-hit="true">
        <span class="idle-time ${sideVert ? 'idle-time--vertical' : ''}" id="idle-time-display">${sideVert ? renderVerticalTimeHtml() : timeStr}</span>
      </div>
      <div class="idle-center" id="mascot-trigger" data-hit="true" role="button" tabindex="0" title="Sakhi (Click to expand)">
        <div class="idle-mascot-wrap" data-hit="true">
          <div class="idle-mascot" data-hit="true">
            ${renderPixelFace(22, state.mascotState, 'pf-idle')}
          </div>
          <span class="mascot-status-dot ${state.mascotState}"></span>
        </div>
      </div>
      <div class="idle-right" data-hit="true">
        <span id="idle-app-usage-slot">${usageHtml}</span>
        ${!usageHtml ? (dev ? `
          <div class="idle-device-badge" id="idle-device-trigger" data-hit="true" role="button" tabindex="0" title="${dev.name}: ${dev.battery?.case ?? 82}% (Click to open)">
            ${icon('airpods', { size: 12, color: 'var(--accent, #6CF0A0)' })}
            <span class="idle-dev-val">${dev.battery?.case ?? 82}%</span>
          </div>
        ` : `<span class="idle-date" id="idle-date-display">${dateStr}</span>`) : ''}
      </div>
    </div>
  `;
}

function formatFileSize(bytes) {
  if (!Number.isFinite(Number(bytes))) return '';
  const b = Number(bytes);
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(1)} MB`;
}

function renderFileResults() {
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const files = Array.isArray(state.fileResults?.files) ? state.fileResults.files : [];
  const query = state.fileResults?.query || 'Found Files';
  return `
    <div class="file-results-pane" id="file-results-pane" data-hit="true" role="dialog" aria-label="Found files">
      <div class="fr-head">
        <div class="fr-title-wrap">
          ${icon('folder', { size: 16 })}
          <span class="fr-title">${esc(query)}</span>
          <span class="fr-count">${files.length}</span>
        </div>
        <div class="fr-actions-top">
          <button type="button" class="fr-btn" id="fr-back-btn" aria-label="Back to Voice">Voice</button>
          <button type="button" class="fr-btn" id="fr-close-btn" aria-label="Close">${icon('x', { size: 13 })}</button>
        </div>
      </div>
      <div class="fr-list scroll-clean">
        ${files.length ? files.slice(0, 20).map((f, idx) => `
          <div class="fr-item" data-idx="${idx}">
            <div class="fr-file-icon">${icon(f.folder ? 'folder' : 'file-text', { size: 16 })}</div>
            <div class="fr-meta">
              <div class="fr-name" title="${esc(f.name)}">${esc(f.name)}</div>
              <div class="fr-path" title="${esc(f.location || f.path)}">${esc(f.path || f.location)}${f.bytes ? ` · ${formatFileSize(f.bytes)}` : ''}</div>
            </div>
            <div class="fr-btns">
              <button type="button" class="fr-btn fr-btn--primary" data-fr-open="${idx}">Open</button>
              <button type="button" class="fr-btn" data-fr-reveal="${idx}">Show</button>
            </div>
          </div>
        `).join('') : `<div class="fr-path" style="padding:18px;text-align:center;">No matching files found.</div>`}
      </div>
    </div>
  `;
}

function attachFileResultsEvents() {
  const files = Array.isArray(state.fileResults?.files) ? state.fileResults.files : [];
  document.getElementById('fr-back-btn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    go('voice-bar-active');
  });
  document.getElementById('fr-close-btn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    go('idle');
  });
  document.querySelectorAll('[data-fr-open]').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const f = files[Number(btn.getAttribute('data-fr-open'))];
      const target = f?.location || f?.path;
      if (target) {
        const res = await window.sakhi?.file?.open?.(target);
        if (res?.ok === false) showToast(res.error || 'Could not open file', 'error');
      }
    });
  });
  document.querySelectorAll('[data-fr-reveal]').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const f = files[Number(btn.getAttribute('data-fr-reveal'))];
      const target = f?.location || f?.path;
      if (target) {
        await window.sakhi?.file?.reveal?.(target);
      }
    });
  });
}

let browserCamera = null;
let browserRecordingInk = null;

function attachIdleEvents() {
  document.getElementById('idle-rec-pill')?.addEventListener('click', event => {
    event.stopPropagation();
    go('recorder');
  });
  document.getElementById('idle-rec-sakhi')?.addEventListener('click', () => go('home', { openRecordingHome: true }));
  document.getElementById('idle-rec-pause')?.addEventListener('click', () => void requestRecordingPause());
  document.getElementById('idle-rec-settings')?.addEventListener('click', () => {
    state.recordInkPanel = false;
    go('recorder-settings');
  });
  if (state.recording) return;
  let lastOpen = 0;
  const openAll = (e) => {
    const now = Date.now();
    if (now - lastOpen < 220) return;
    lastOpen = now;
    if (e) {
      e.stopPropagation();
      e.preventDefault();
    }
    lastExpandedAt = now;
    setWidgetInteractiveSynced(true, true);
    go('home');
    try { window.sakhi?.win?.focus?.(); } catch {}
  };

  const devTrigger = document.getElementById('idle-device-trigger');
  if (devTrigger) {
    devTrigger.addEventListener('click', (e) => {
      e.stopPropagation();
      lastExpandedAt = Date.now();
      go('device-connect');
    });
  }

  const trigger = document.getElementById('mascot-trigger');
  if (trigger) {
    trigger.addEventListener('click', openAll);
    trigger.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openAll(e);
      }
    });
  }

  const idlePane = document.getElementById('idle-pill-container') || document.querySelector('.idle-pane');
  if (idlePane) {
    let idleDownPt = null;
    idlePane.addEventListener('pointerdown', (e) => {
      setWidgetInteractiveSynced(true, true);
      if (e.button === 0 && !e.target.closest('button, a')) {
        idleDownPt = { x: e.clientX, y: e.clientY, t: Date.now() };
      } else {
        idleDownPt = null;
      }
    });
    idlePane.addEventListener('pointerup', (e) => {
      if (!idleDownPt || e.button !== 0 || e.target.closest('button, a')) {
        idleDownPt = null;
        return;
      }
      const dist = Math.hypot(e.clientX - idleDownPt.x, e.clientY - idleDownPt.y);
      idleDownPt = null;
      if (dist < 8 && !document.documentElement.classList.contains('island-positioning')) {
        openAll(e);
      }
    });
    idlePane.addEventListener('click', openAll);
    idlePane.addEventListener('keydown', (e) => {
      if (e.target.closest('button')) return;
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openAll(e);
      }
    });
  }
}

// ── DROPZONE Template (300 x 64) ──
function renderDropzone() {
  return `
    <div class="dropzone-pane" data-hit="true">
      <div class="dropzone-inner glass-surface">
        <div class="dropzone-mascot">
          ${icon('sakhi', { size: 18, color: '#ffffff', fill: 'currentColor' })}
        </div>
        <span>Drop files here</span>
      </div>
    </div>
  `;
}

// ── PROACTIVE ASK BANNER (376 x 52, r26) — Drag / Select on Screen Reaction ──
function renderAskBanner() {
  return `
    <div class="ask-banner-pane glass-surface" id="ask-banner-pane" data-hit="true" role="dialog" aria-label="Ask Sakhi about this">
      <span class="ab-icon">${icon('sakhi', { size: 17, color: '#ffffff', fill: 'currentColor' })}</span>
      <span class="ab-label">${state.pendingAskContext?.kind === 'clipboard' ? 'Text copied' : 'Want to know about this?'}</span>
      <button type="button" class="action-primary-white ab-ask-btn" id="ab-ask-sakhi-btn">Ask Sakhi</button>
      <button type="button" class="glass-btn ab-close-btn" id="ab-close-btn" aria-label="Dismiss">${icon('x', { size: 13 })}</button>
    </div>
  `;
}

async function openAskFromContext() {
  const ctx = state.pendingAskContext || { kind: 'screen', text: '' };
  state.pendingAskContext = null;
  if (ctx.kind === 'clipboard' && ctx.text) {
    const prompt = `Explain what I just selected: "${ctx.text.slice(0, 320)}"`;
    appendChatExchange({
      userText: `Explain / help with:\n${ctx.text.slice(0, 600)}`,
      assistantText: ''
    });
    state.chatRevealBloom = true;
    openSideChatPanel({ toggle: false, prefill: prompt, autoSubmit: true });
    go('idle');
  } else {
    saveChatState({ attachScreen: true });
    state.chatRevealBloom = true;
    openSideChatPanel({ toggle: false, prefill: 'Look at what I pointed to on my screen and explain or help with it.', autoSubmit: true });
    go('idle');
  }
}

function attachAskBannerEvents() {
  document.getElementById('ab-ask-sakhi-btn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    openAskFromContext();
  });
  document.getElementById('ab-close-btn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    state.pendingAskContext = null;
    go('idle');
  });
}

// ── COMPACT LIVE ACTIVITY ──
function renderCompact() {
  if (state.watchingScreen) {
    return `
      <div class="compact-pane" id="compact-activity-pane" data-hit="true" role="button" tabindex="0" title="Watching screen">
        <div class="compact-left">
          <span style="color:var(--accent);display:flex;align-items:center;">
            ${icon('eye', { size: 16, color: 'var(--accent)' })}
          </span>
          <span style="font:700 12px/1 var(--font-mono);letter-spacing:0.06em;color:var(--accent);">WATCHING</span>
        </div>
        <div class="compact-mid">
          <span class="sensor-dot" style="background:var(--accent);"></span>
        </div>
        <div class="compact-right">
          <span style="font:600 13px/1 var(--font-display);color:#ffffff;">Monitoring 1fps</span>
        </div>
      </div>
    `;
  }

  if (state.awayMode) {
    return `
      <div class="compact-pane" id="compact-activity-pane" data-hit="true" role="button" tabindex="0" title="Away Mode Enabled">
        <div class="compact-left">
          <span style="color:#A78BFA;display:flex;align-items:center;">
            ${icon('moon', { size: 16, color: '#A78BFA' })}
          </span>
          <span style="font:700 12px/1 var(--font-mono);letter-spacing:0.06em;color:#A78BFA;">AWAY</span>
        </div>
        <div class="compact-mid">
          <span class="sensor-dot" style="background:#A78BFA;"></span>
        </div>
        <div class="compact-right">
          <span style="font:700 15px/1 var(--font-display);color:#ffffff;font-variant-numeric:tabular-nums;">12m</span>
        </div>
      </div>
    `;
  }

  if (state.focus.running) {
    const timeStr = formatFocusTime(state.focus.remaining);
    return `
      <div class="compact-pane" id="compact-activity-pane" data-hit="true" role="button" tabindex="0" title="Focus Timer Running">
        <div class="compact-left">
          <span style="color:var(--accent-purple,#8B5CF6);display:flex;align-items:center;">
            ${icon('focus', { size: 16, color: '#8B5CF6' })}
          </span>
          <span style="font:700 12px/1 var(--font-mono);letter-spacing:0.06em;color:var(--accent-purple,#8B5CF6);">FOCUS</span>
        </div>
        <div class="compact-mid">
          <span class="sensor-dot" style="background:var(--accent-purple,#8B5CF6);"></span>
        </div>
        <div class="compact-right">
          <span style="font:700 15px/1 var(--font-display);color:var(--accent-purple,#8B5CF6);font-variant-numeric:tabular-nums;">${timeStr}</span>
        </div>
      </div>
    `;
  }

  if (state.screenshotToast) {
    return `
      <div class="compact-pane" id="compact-activity-pane" data-hit="true" role="button" tabindex="0">
        <div class="compact-left">
          <span style="color:#6CF0A0;display:flex;align-items:center;">${icon('camera', { size: 15 })}</span>
          <span style="font:600 13px/1 var(--font-display);color:#ffffff;">Screenshot saved</span>
        </div>
        <div class="compact-right">
          <span style="font:600 11px/1 var(--font-mono);color:rgba(255,255,255,0.6);">COPIED</span>
        </div>
      </div>
    `;
  }

  if (state.connectedDevice) {
    const dev = state.connectedDevice;
    const battVal = dev.battery?.case ?? dev.battery?.l ?? 82;
    return `
      <div class="compact-pane" id="compact-device-activity" data-hit="true" role="button" tabindex="0" title="Manage ${dev.name}">
        <div class="compact-left">
          <span style="color:var(--accent-mint,#6CF0A0);display:flex;align-items:center;">
            ${icon('airpods', { size: 16, color: '#6CF0A0' })}
          </span>
          <span style="font:600 13px/1 var(--font-display);color:#ffffff;">${dev.name}</span>
        </div>
        <div class="compact-mid">
          <span class="sensor-dot" style="background:var(--accent-mint,#6CF0A0);"></span>
        </div>
        <div class="compact-right" style="gap:8px;">
          <span style="font:700 15px/1 var(--font-display);color:var(--accent-mint,#6CF0A0);font-variant-numeric:tabular-nums;">${battVal}%</span>
          <button class="chip-btn" id="compact-device-close" style="height:22px;padding:0 6px;" aria-label="Dismiss">✕</button>
        </div>
      </div>
    `;
  }

  if (state.mediaPlaying && state.currentTrack?.title) {
    const track = state.currentTrack;
    return `
      <div class="compact-pane" id="compact-activity-pane" data-hit="true" role="button" tabindex="0" title="Now Playing">
        <div class="compact-left">
          <span style="color:#1DB954;display:flex;align-items:center;">${icon('spotify', { size: 16 })}</span>
          <span style="font:600 13px/1 var(--font-display);color:#ffffff;max-width:140px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${track.title}</span>
        </div>
        <div class="compact-right">
          <div class="voice-level-meter" style="height:12px;">
            <span class="voice-meter-bar" style="height:6px;background:#1DB954;"></span>
            <span class="voice-meter-bar" style="height:12px;background:#1DB954;"></span>
            <span class="voice-meter-bar" style="height:8px;background:#1DB954;"></span>
          </div>
        </div>
      </div>
    `;
  }

  if (state.ocrActive) {
    return `
      <div class="compact-pane" data-hit="true">
        <div class="compact-left">
          ${icon('scan-text', { size: 16 })}
          <span>Reading…</span>
        </div>
        <div class="compact-mid">
          <span class="sensor-dot"></span>
        </div>
        <div class="compact-right">
          <span>OCR Active</span>
        </div>
      </div>
    `;
  }

  return `
    <div class="compact-pane" data-hit="true" role="button" tabindex="0">
      <div class="compact-left">
        <span style="display:flex;align-items:center;">${icon('sakhi', { size: 16 })}</span>
        <span style="font:600 13px/1 var(--font-display);color:#ffffff;">Sakhi</span>
      </div>
      <div class="compact-right">
        <span style="font:600 11px/1 var(--font-mono);color:rgba(255,255,255,0.6);">READY</span>
      </div>
    </div>
  `;
}

function attachCompactEvents() {
  const deviceTrigger = document.getElementById('compact-device-activity');
  if (deviceTrigger) {
    deviceTrigger.addEventListener('click', (e) => {
      if (e.target.closest('#compact-device-close')) return;
      go('device-connect');
    });
  }

  const deviceClose = document.getElementById('compact-device-close');
  if (deviceClose) {
    deviceClose.addEventListener('click', (e) => {
      e.stopPropagation();
      state.connectedDevice = null;
      go('idle');
    });
  }

  const focusTrigger = document.getElementById('compact-focus-activity');
  if (focusTrigger) {
    focusTrigger.addEventListener('click', () => {
      go('focus');
    });
  }

  const voiceStop = document.getElementById('voice-stop-btn');
  if (voiceStop) {
    voiceStop.addEventListener('click', (e) => {
      e.stopPropagation();
      state.voiceActive = false;
      state.mascotState = 'idle';
      state.liveTranscript = '';
      go('idle');
    });
  }

}

function isRecorderPage() {
  return ['recorder', 'recorder-settings'].includes(state.currentPage);
}

let recordingSwitches;

function enhanceRecordingSwitches() {
  const buttons = [...contentEl.querySelectorAll('[data-record-switch] > button')];
  if (!buttons.length) return;
  const mount = () => {
    for (const button of buttons) {
      if (button.isConnected) recordingSwitches.renderRecordingSwitch(button);
    }
  };
  if (recordingSwitches) mount();
  else void import('./recording-switches.tsx').then(module => { recordingSwitches = module; mount(); });
}

function recordingTime() {
  const mins = String(Math.floor(state.recordSeconds / 60)).padStart(2, '0');
  const secs = String(state.recordSeconds % 60).padStart(2, '0');
  return `${mins}:${secs}`;
}

function refreshRecordingControls() {
  if (!isRecorderPage() && !(state.currentPage === 'idle' && state.recording)) return;
  const focusedId = document.activeElement?.id;
  renderCurrentPage();
  if (focusedId) document.getElementById(focusedId)?.focus({ preventScroll: true });
}

function syncRecordingControls(event) {
  if (!event) return;
  const wasRecording = state.recording;
  state.recording = Boolean(event.recording);
  state.recordPhase = event.phase || (state.recording ? 'recording' : 'idle');
  state.recordPausePending = Boolean(event.pausePending);
  if (state.recordPhase === 'paused') state.recordInkPanel = false;
  clearInterval(state.recordTimer);
  state.recordTimer = null;
  const running = state.recordPhase === 'recording';
  const received = performance.now();
  const elapsed = Number.isFinite(event.elapsedMs) ? event.elapsedMs : event.startedAt ? Date.now() - event.startedAt : 0;
  const tick = () => {
    state.recordSeconds = Math.max(0, Math.floor((elapsed + (running ? performance.now() - received : 0)) / 1000));
    for (const id of ['compact-rec-timer', 'idle-rec-timer']) {
      const clock = document.getElementById(id);
      if (clock) clock.textContent = recordingTime();
    }
  };
  tick();
  if (running) state.recordTimer = setInterval(tick, 250);
  if (typeof event.mic === 'boolean') state.recordMic = event.mic;
  if (typeof event.inkActive === 'boolean') state.recordInkActive = event.inkActive;
  if (typeof event.resolution === 'string') state.recordResolution = event.resolution;
  if (wasRecording && !state.recording) {
    state.recordResolution = '';
    state.recordInkActive = false;
    state.recordInkPanel = false;
    browserRecordingInk?.close();
    browserRecordingInk = null;
    state.recordCam = false;
    browserCamera?.close();
    browserCamera = null;
  }
  if (event.error) showToast('Screen recorder', event.error);
  else if (event.file) showToast('Recording saved', 'Saved to Videos/Sakhi Recordings');
  if (state.recording && !wasRecording && !isRecorderPage()) go('recorder');
  else if (isRecorderPage() || state.recording) refreshRecordingControls();
  else if (wasRecording && !state.recording && state.currentPage === 'idle') go('idle');
}

async function requestRecordingPause() {
  if (state.recordPausePending || !['recording', 'paused'].includes(state.recordPhase)) return;
  const paused = state.recordPhase === 'recording';
  state.recordPausePending = true;
  refreshRecordingControls();
  try {
    const result = await window.sakhi.record.setPaused(paused);
    if (!result?.ok) throw new Error(result?.error || 'The pause change was not accepted.');
    if (!result.pausePending && result.phase) syncRecordingControls(result);
  } catch (error) {
    state.recordPausePending = false;
    showToast('Screen recorder', error.message);
    refreshRecordingControls();
  }
}

function renderRecordingPause(id) {
  if (!['recording', 'paused'].includes(state.recordPhase)) return '';
  const paused = state.recordPhase === 'paused';
  const label = paused ? 'Resume recording' : 'Pause recording';
  return `<button id="${id}" class="recording-flat-button" type="button" aria-label="${label}" title="${label}" aria-disabled="${state.recordPausePending}">${icon(paused ? 'play' : 'pause', { size: 16, fill: 'currentColor' })}</button>`;
}

async function requestRecording(start) {
  if (state.recordRequestPending) return;
  state.recordRequestPending = true;
  refreshRecordingControls();
  try {
    const result = start
      ? await window.sakhi.record.start({ mic: state.recordMic, noiseSuppression: islandSettings.recordNoiseFilter !== false })
      : await window.sakhi.record.stop();
    if (!result?.ok) throw new Error(result?.error || 'The recorder did not respond.');
  } catch (error) {
    showToast('Screen recorder', error.message);
  } finally {
    state.recordRequestPending = false;
    refreshRecordingControls();
  }
}

function syncRecordingCameraShape(shape) {
  if (!Object.hasOwn(CAMERA_SHAPES, shape)) return;
  state.recordCamShape = shape;
  refreshRecordingControls();
}

async function setRecordingCamera(on, shape = state.recordCamShape) {
  if (state.recordCamBusy) return;
  state.recordCamBusy = true;
  const wasRecording = state.recording;
  refreshRecordingControls();
  try {
    if (window.sakhi?.isElectron) {
      const result = on ? await window.sakhi.cam.open(shape) : await window.sakhi.cam.close();
      if (!result?.ok) throw new Error(result?.error || 'The camera preview could not be changed.');
      if (on && ((wasRecording && !state.recording) || (!state.recording && !isRecorderPage()))) {
        await window.sakhi.cam.close();
        return;
      }
    } else if (on) {
      if (browserCamera) browserCamera.setShape(shape);
      else browserCamera = mountCameraPip({ hostEl: document.body, shape, onShapeChange: syncRecordingCameraShape });
    } else {
      browserCamera?.close();
      browserCamera = null;
    }
    state.recordCam = on;
    state.recordCamShape = shape;
  } catch (error) {
    showToast('Front camera', error.message);
  } finally {
    state.recordCamBusy = false;
    refreshRecordingControls();
  }
}

function closeRecordingControls() {
  go('idle');
}

async function updateRecordingInk(tool) {
  try {
    if (window.sakhi?.isElectron) {
      if (!(await window.sakhi.record.ink.set(tool))) throw new Error('A running recording is required.');
    } else if (tool === null) {
      browserRecordingInk?.close();
      browserRecordingInk = null;
    } else if (tool === 'clear') {
      browserRecordingInk?.clear();
    } else {
      browserRecordingInk ??= mountRecordingInk({ onDismiss: () => void updateRecordingInk(null) });
      browserRecordingInk.setTool(tool);
    }
    if (tool !== 'clear') {
      state.recordInkActive = tool !== null;
      if (tool) state.recordInkTool = tool;
    }
  } catch (error) {
    showToast('Screen drawing', error.message);
  } finally {
    refreshRecordingControls();
  }
}

function renderRecordingInkTools() {
  const { kind, color } = state.recordInkTool;
  const recordingNow = state.recordPhase === 'recording';
  return `
    <div class="recording-options recording-pencil-kit" role="group" aria-label="Screen drawing">
      <div class="recording-markers" role="group" aria-label="Drawing tool">
        ${Object.entries({ pen: 'Pen', highlighter: 'Highlighter', eraser: 'Eraser' }).map(([key, label]) =>
          `<button type="button" id="rec-ink-${key}" class="recording-marker" data-ink-kind="${key}" aria-pressed="${key === kind}"><span class="recording-marker-tip" style="--tip-color:${color}" aria-hidden="true"></span><span>${label}</span></button>`).join('')}
      </div>
      <div class="recording-ink-colors" role="group" aria-label="Ink color">
        ${['White', 'Red', 'Yellow', 'Green', 'Blue'].map((label, index) =>
          `<button type="button" id="rec-ink-color-${index}" class="recording-flat-button recording-ink-swatch" data-ink-color="${INK_COLORS[index]}" style="--ink-swatch:${INK_COLORS[index]}" aria-label="${label}" aria-pressed="${color === INK_COLORS[index]}" ${kind === 'eraser' ? 'disabled' : ''}></button>`).join('')}
      </div>
      ${recordingNow ? `<div class="recording-option-row">
        <button type="button" id="rec-ink-clear" class="recording-flat-button" ${state.recordInkActive ? '' : 'disabled'}>Clear all</button>
        <button type="button" id="rec-ink-toggle" class="recording-flat-button">${state.recordInkActive ? 'Stop drawing' : 'Draw on screen'}</button>
      </div>` : '<p class="recording-ink-hint">Choose a tool now. Draw once recording starts.</p>'}
    </div>`;
}

function renderRecordingControls() {
  const settings = state.currentPage === 'recorder-settings';
  const inkSettings = settings && state.recordInkPanel && ['idle', 'recording'].includes(state.recordPhase);
  const { recordPhase, recordCam, recordMic, recordCamShape, recordRequestPending } = state;
  const busy = recordPhase === 'saving' || recordRequestPending;
  const command = { idle: 'Start', starting: 'Cancel', recording: 'Stop', paused: 'Stop', saving: 'Saving…' }[recordPhase];
  const status = { idle: 'Screen recorder', starting: 'Starting…', recording: 'Recording', paused: 'Paused', saving: 'Saving recording' }[recordPhase];
  const statusLabel = status + (state.recordResolution ? ` · ${state.recordResolution}` : '');
  return `
    <section class="recording-controls" aria-label="Screen recording controls">
      <div class="recording-toolbar">
        <button id="rec-close-btn" class="recording-flat-button" type="button" aria-label="Close recording controls" title="${state.recording ? 'Hide controls and keep recording' : 'Close recording controls'}">${icon('close', { size: 16 })}</button>
        <span id="compact-rec-timer" class="recording-clock" aria-label="Elapsed time">${recordingTime()}</span>
        <span class="recording-status" role="status" title="${statusLabel}">${['recording', 'paused'].includes(recordPhase) ? `<i class="recording-light" data-paused="${recordPhase === 'paused'}"></i>` : ''}<span>${statusLabel}</span></span>
        ${renderRecordingPause('rec-pause-btn')}
        <button id="record-toggle-btn" class="recording-flat-button record-command" type="button" ${busy ? 'disabled' : ''}>
          ${icon(recordPhase === 'idle' ? 'video' : 'square', { size: 15 })} ${command}
        </button>
        ${['idle', 'recording'].includes(recordPhase) ? `<button id="rec-pencil-btn" class="recording-flat-button" type="button" aria-label="Drawing tools" aria-expanded="${inkSettings}">${icon('pencil', { size: 16 })}</button>` : ''}
        <button id="rec-settings-btn" class="recording-flat-button" type="button" aria-label="Recording settings" aria-expanded="${settings && !inkSettings}">${icon('settings', { size: 16 })}</button>
      </div>
      ${inkSettings ? renderRecordingInkTools() : settings ? `
        <div class="recording-options" role="group" aria-label="Recording settings">
          <div class="recording-option-row">
            <span>Front camera</span>
            <span data-record-switch><button id="rec-cam-btn" class="recording-flat-button recording-option" type="button" role="switch" aria-label="Front camera" aria-checked="${recordCam}" ${busy || state.recordCamBusy ? 'disabled' : ''}>${recordCam ? 'On' : 'Off'}</button></span>
          </div>
          <div class="recording-shapes" role="group" aria-label="Camera shape">
            ${Object.entries(CAMERA_SHAPES).map(([key, label]) => `
              <button id="rec-shape-${key}" class="recording-flat-button recording-option" type="button" data-record-shape="${key}" aria-pressed="${recordCamShape === key}" ${busy || state.recordCamBusy ? 'disabled' : ''}><span class="camera-shape-mark" data-outline="${key}" aria-hidden="true"></span>${label}</button>
            `).join('')}
          </div>
          <div class="recording-option-row recording-audio-options">
            <div class="recording-switch-row"><span>Microphone</span><span data-record-switch><button id="rec-mic-btn" class="recording-flat-button recording-option" type="button" role="switch" aria-label="Microphone" aria-checked="${recordMic}" ${busy || state.recordMicBusy || state.recordPausePending || ['starting', 'paused'].includes(recordPhase) ? 'disabled' : ''}>${recordMic ? 'On' : 'Off'}</button></span></div>
            <div class="recording-switch-row"><span>Noise filter</span><span data-record-switch><button id="rec-noise-btn" class="recording-flat-button recording-option" type="button" role="switch" aria-label="Noise filter" aria-checked="${islandSettings.recordNoiseFilter !== false}" ${busy || state.recordMicBusy || state.recording ? 'disabled' : ''}>${islandSettings.recordNoiseFilter !== false ? 'On' : 'Off'}</button></span></div>
          </div>
        </div>
      ` : ''}
    </section>`;
}

function attachRecordingControls() {
  const closeBtn = document.getElementById('rec-close-btn');
  const toggleBtn = document.getElementById('record-toggle-btn');
  const settingsBtn = document.getElementById('rec-settings-btn');
  if (closeBtn) closeBtn.onclick = closeRecordingControls;
  if (toggleBtn) toggleBtn.onclick = () => void requestRecording(!state.recording);
  document.getElementById('rec-pause-btn')?.addEventListener('click', () => void requestRecordingPause());
  if (settingsBtn) settingsBtn.onclick = () => {
    const wasSettings = state.currentPage === 'recorder-settings' && !state.recordInkPanel;
    state.recordInkPanel = false;
    go(wasSettings ? 'recorder' : 'recorder-settings');
    document.getElementById('rec-settings-btn')?.focus({ preventScroll: true });
  };
  const pencil = document.getElementById('rec-pencil-btn');
  if (pencil) pencil.onclick = () => {
    const opening = state.currentPage !== 'recorder-settings' || !state.recordInkPanel;
    state.recordInkPanel = opening;
    go(opening ? 'recorder-settings' : 'recorder');
    document.getElementById('rec-pencil-btn')?.focus({ preventScroll: true });
  };
  const inkToggle = document.getElementById('rec-ink-toggle');
  if (inkToggle) inkToggle.onclick = () => void updateRecordingInk(state.recordInkActive ? null : state.recordInkTool);
  const inkClear = document.getElementById('rec-ink-clear');
  if (inkClear) inkClear.onclick = () => void updateRecordingInk('clear');
  for (const button of contentEl.querySelectorAll('[data-ink-kind], [data-ink-color]')) {
    button.onclick = () => {
      const tool = {
        kind: button.dataset.inkKind ?? state.recordInkTool.kind,
        color: button.dataset.inkColor ?? state.recordInkTool.color,
      };
      if (state.recordInkActive) void updateRecordingInk(tool).then(() => document.getElementById(button.id)?.focus({ preventScroll: true }));
      else {
        state.recordInkTool = tool;
        refreshRecordingControls();
        document.getElementById(button.id)?.focus({ preventScroll: true });
      }
    };
  }
  const camera = document.getElementById('rec-cam-btn');
  if (!camera) return;
  camera.onclick = () => void setRecordingCamera(!state.recordCam);
  contentEl.querySelectorAll('[data-record-shape]').forEach(button => {
    button.onclick = () => {
      const shape = button.dataset.recordShape;
      if (state.recordCam) void setRecordingCamera(true, shape);
      else {
        state.recordCamShape = shape;
        refreshRecordingControls();
      }
    };
  });
  const micBtn = document.getElementById('rec-mic-btn');
  document.getElementById('rec-noise-btn').onclick = () => {
    saveIslandSettings({ recordNoiseFilter: islandSettings.recordNoiseFilter === false });
    refreshRecordingControls();
    document.getElementById('rec-noise-btn')?.focus({ preventScroll: true });
  };
  if (micBtn) micBtn.onclick = async () => {
    const on = !state.recordMic;
    if (state.recordPhase !== 'recording' || !window.__sakhiRecSetMic) {
      state.recordMic = on;
      refreshRecordingControls();
      return;
    }
    state.recordMicBusy = true;
    refreshRecordingControls();
    state.recordMic = await window.__sakhiRecSetMic(on);
    state.recordMicBusy = false;
    if (on && !state.recordMic && state.recording) showToast('Microphone', 'The microphone could not be enabled.');
    refreshRecordingControls();
  };
  enhanceRecordingSwitches();
}

// ── HEADER (34px) ──
function renderHeader(page) {
  const dateStr = getFormattedDate();
  const titleMap = {
    home: '',
    sakhi: 'Sakhi <b>AI</b>',
    music: 'Music <b>Player</b>',
    clipboard: 'Clipboard <b>History</b>',
    'video-notes': 'Video <b>Notes</b>',
    focus: 'Focus <b>Timer</b>',
    quick: 'Quick <b>Settings</b>',
    drop: 'File <b>Reader</b>'
  };
  return `
    <header class="header">
      <div class="hdr-left">${titleMap[page] || ''}</div>
      <div class="hdr-mid">
        <div class="sensor-dots">
          <span class="dot"></span>
          <span class="dot"></span>
        </div>
        <span class="hdr-datetime" id="hdr-time-display">${dateStr}</span>
      </div>
      <div class="hdr-right">
        <button class="glass-btn hdr-btn" id="hdr-collapse-btn" aria-label="Collapse island">
          ${icon('close', { size: 12 })}
        </button>
      </div>
    </header>
  `;
}

// ── DOCK ROW v5 (SPEC-v5 3.3) ──
function renderDockRowV5(activeTab) {
  const navTabs = [
    { id: 'home', label: 'HOME', icon: 'home' },
    { id: 'sakhi', label: 'SAKHI', icon: 'sakhi' },
    { id: 'music', label: 'MUSIC', icon: 'music' },
    { id: 'focus', label: 'FOCUS', icon: 'focus' },
    { id: 'clipboard', label: 'CLIPBOARD', icon: 'clipboard' },
    { id: 'settings', label: 'SETTINGS', icon: 'gear' }
  ];

  const buttonsHtml = navTabs.map(tab => {
    const isActive = activeTab === tab.id || (tab.id === 'music' && (activeTab === 'mini-music' || activeTab === 'lyrics-view'));
    return `
      <button class="dock-v5-btn ${isActive ? 'active' : ''}" data-nav="${tab.id}" aria-label="${tab.label}">
        ${icon(tab.icon, { size: 18 })}
      </button>
    `;
  }).join('');

  if (activeTab === 'home') {
    return `
      <div class="dock-row-v5">
        <!-- Pinned Real Desktop App Launchers -->
        <div class="launchers-group">
          <button class="launcher-icon" data-app="chrome" title="Google Chrome" aria-label="Google Chrome">
            ${icon('chrome', { size: 21 })}
            <span class="launcher-dot"></span>
          </button>
          <button class="launcher-icon" data-app="vscode" title="Visual Studio Code" aria-label="Visual Studio Code">
            ${icon('vscode', { size: 21 })}
            <span class="launcher-dot"></span>
          </button>
          <button class="launcher-icon" data-app="stremio" title="Stremio" aria-label="Stremio">
            ${icon('stremio', { size: 21 })}
            <span class="launcher-dot"></span>
          </button>
          <button class="launcher-icon" data-app="whatsapp" title="WhatsApp" aria-label="WhatsApp">
            ${icon('whatsapp', { size: 21 })}
            <span class="launcher-dot"></span>
          </button>
          <button class="launcher-icon" data-app="spotify" title="Spotify" aria-label="Spotify">
            ${icon('spotify', { size: 21 })}
            <span class="launcher-dot"></span>
          </button>
          <button class="launcher-icon" data-app="folder" title="File Explorer" aria-label="File Explorer">
            ${icon('folder', { size: 21 })}
          </button>
        </div>

        <div class="dock-v5-divider"></div>

        <!-- Dock Nav: Active Pill + Monochrome Icons -->
        <div class="dock-v5-nav">
          ${buttonsHtml}
        </div>

        <div class="dock-v5-divider"></div>

        <!-- Action Quick Tools -->
        <div class="dock-actions-group">
          <button class="dock-action-btn" data-action="record-screen" title="Record Screen" aria-label="Record Screen">
            ${icon('video', { size: 16 })}
          </button>
          <button class="dock-action-btn" data-action="screenshot" title="Take Screenshot" aria-label="Take Screenshot">
            ${icon('camera', { size: 16 })}
          </button>
          <button class="dock-action-btn" data-action="read-screen" title="Scan Text (OCR)" aria-label="Scan Text">
            ${icon('scan-text', { size: 16 })}
          </button>
        </div>

        <!-- Right End: Volume -->
        <button class="dock-v5-btn" id="dock-v5-vol" aria-label="Volume">
          ${icon('volume', { size: 18 })}
        </button>
      </div>
    `;
  }

  // On non-home pages (Focus, Sakhi, Quick, Clipboard, Settings, etc.):
  return `
    <div class="dock-row-v5 dock-row-v5--subpage">
      <div class="dock-v5-nav dock-v5-nav--centered">
        ${buttonsHtml}
      </div>
      <div class="dock-v5-divider"></div>
      <div class="dock-actions-group">
        <button class="dock-action-btn" data-action="record-screen" title="Record Screen" aria-label="Record Screen">
          ${icon('video', { size: 16 })}
        </button>
        <button class="dock-action-btn" data-action="screenshot" title="Take Screenshot" aria-label="Take Screenshot">
          ${icon('camera', { size: 16 })}
        </button>
        <button class="dock-action-btn" data-action="read-screen" title="Scan Text (OCR)" aria-label="Scan Text">
          ${icon('scan-text', { size: 16 })}
        </button>
      </div>
      <button class="dock-v5-btn" id="dock-v5-vol" aria-label="Volume">
        ${icon('volume', { size: 18 })}
      </button>
    </div>
  `;
}

function attachDockRowEvents() {
  document.querySelectorAll('.dock-v5-btn[data-nav]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const p = btn.getAttribute('data-nav');
      if (p) {
        if (p === 'music') go('music');
        else if (p === 'settings') go('settings');
        else if (p === 'mobile') openPhoneSettings();
        else go(p);
      }
    });
  });

  document.querySelectorAll('.dock-action-btn[data-action]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const action = btn.getAttribute('data-action');
      if (action) triggerAction(action, btn);
    });
  });

  document.querySelectorAll('.launcher-icon[data-app]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const app = btn.getAttribute('data-app');
      if (app === 'spotify') go('lyrics-view');
      else if (app === 'folder') go('clipboard');
      else if (app === 'add') {
        go('chat');
      } else if (app) {
        void executeAction(`launch-app:${app}`);
      }
    });
  });

  const volBtn = document.getElementById('dock-v5-vol');
  if (volBtn) {
    volBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (window.sakhi?.toggleMute) window.sakhi.toggleMute();
    });
  }

  const collapseBtn = document.getElementById('hdr-collapse-btn');
  if (collapseBtn) {
    collapseBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      go('idle');
    });
  }
}

// ── NAV (replaces v4 nav with v5 dock row) ──
function renderNav(activeTab) {
  return renderDockRowV5(activeTab);
}

function attachNavEvents() {
  attachDockRowEvents();
}

// ── HOME Template (SPEC-v5 3.2: 700 x 316, r: 38) ──
function renderHome() {
  const { dateStr, timeStr } = getFormattedDateV5();
  const isPlaying = state.mediaPlaying;
  const track = state.currentTrack;

  const todoTasks = state.tasks.filter(t => !t.done);
  const doneTasks = state.tasks.filter(t => t.done);
  const totalTasks = state.tasks.length || 1;
  const progPct = `${Math.round((doneTasks.length / totalTasks) * 100)}%`;

  return `
    <div class="home-v5-pane">
      <!-- Header (34px) with Center Interactive Mascot -->
      <div class="hdr-v5">
        <span class="hdr-v5-left">${dateStr}</span>
        <div class="hdr-v5-center" id="home-mascot-trigger" title="Sakhi Assistant (Click to open)">
          ${renderPixelFace(24, state.mascotState, 'pf-home')}
        </div>
        <div class="hdr-v5-right">
          <span>${timeStr}</span>
        </div>
      </div>

      <!-- Card Strip (h210, 1fr 2.8fr 1fr, gap 6px) -->
      <div class="card-strip-v5">
        <!-- Card 1: NOW PLAYING (Orange gradient from bottom) -->
        <div class="card-v5 card-v5--left" id="card-music-home" role="button" tabindex="0" aria-label="Now Playing: ${track.title} by ${track.artist} (Click to expand lyrics)">
          <div style="display:flex;align-items:center;justify-content:space-between;width:100%;">
            <span class="card-v5-label" style="font:700 11px/1 var(--font-mono);letter-spacing:0.08em;text-transform:uppercase;color:rgba(255,255,255,0.95);">NOW PLAYING</span>
            <div style="display:flex;align-items:center;gap:5px;font:700 11px/1 var(--font-mono);color:rgba(255,255,255,0.85);">
              <span style="width:7px;height:7px;border-radius:50%;background:#1DB954;box-shadow:0 0 6px #1DB954;"></span>
              <span>Spotify</span>
            </div>
          </div>
          <div style="display:flex;flex-direction:column;gap:6px;width:100%;">
            <div style="display:flex;align-items:center;gap:10px;">
              <img src="${track.albumArt}" alt="Album Art" style="width:38px;height:38px;border-radius:8px;object-fit:cover;box-shadow:0 4px 10px rgba(0,0,0,0.5);flex-shrink:0;" />
              <div style="display:flex;flex-direction:column;gap:2px;min-width:0;">
                <span style="font:700 17px/1.15 var(--font-display);color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${track.title}</span>
                <span style="font:500 11.5px/1 var(--font-display);color:rgba(255,255,255,0.7);">${track.artist}</span>
              </div>
            </div>
            <div style="font:500 11px/1.3 var(--font-display);color:rgba(255,255,255,0.85);font-style:italic;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:4px 8px;border-radius:6px;background:rgba(0,0,0,0.3);">
              "Paper boats, carry what I couldn't say…"
            </div>
          </div>
          <div style="display:flex;align-items:center;justify-content:space-between;width:100%;">
            <span style="font:600 11px/1 var(--font-mono);color:rgba(255,255,255,0.65);">Click for music player</span>
            <button class="focus-play-btn-v5" id="home-play-btn" aria-label="${isPlaying ? 'Pause' : 'Play'}">
              ${isPlaying ? icon('pause', { size: 14 }) : icon('play', { size: 14, fill: '#ffffff' })}
            </button>
          </div>
        </div>

        <!-- Card 2: HERO TASKS (Green gradient from bottom) -->
        <div class="card-v5 card-v5--hero" id="card-tasks-home" role="button" tabindex="0" aria-label="Today's Tasks: ${todoTasks.length} to do, ${doneTasks.length} completed">
          <div class="tasks-v5-board">
            <div class="tasks-v5-hdr">
              <span class="card-v5-label" style="font:600 11px/1 var(--font-mono);letter-spacing:0.08em;text-transform:uppercase;color:rgba(255,255,255,0.85);">TODAY'S TASKS</span>
              <div class="tasks-v5-badge">
                <span>${todoTasks.length} TO DO • ${doneTasks.length} DONE</span>
                <div class="tasks-v5-prog-track">
                  <div class="tasks-v5-prog-fill" style="width:${progPct};"></div>
                </div>
              </div>
            </div>

            <div class="tasks-v5-cols">
              <!-- To-Do Column -->
              <div class="task-col">
                <span class="task-col-label">TO DO (${todoTasks.length})</span>
                ${todoTasks.slice(0, 3).map(t => `
                  <div class="task-item" data-task-id="${t.id}" title="Click to complete">
                    <span class="task-check-circle"></span>
                    <span class="task-text">${t.text}</span>
                  </div>
                `).join('')}
              </div>

              <!-- Completed Column -->
              <div class="task-col">
                <span class="task-col-label">COMPLETED (${doneTasks.length})</span>
                ${doneTasks.slice(0, 3).map(t => `
                  <div class="task-item done" data-task-id="${t.id}" title="Click to undo">
                    <span class="task-check-circle">
                      ${icon('check', { size: 10, strokeWidth: 3, color: '#fff' })}
                    </span>
                    <span class="task-text">${t.text}</span>
                  </div>
                `).join('')}
              </div>
            </div>
          </div>
        </div>

        <button type="button" class="card-v5 card-v5--right focus-home-card" id="card-focus-home">
          ${icon('clock', { size: 22 })}
          <span>Focus timer</span>
        </button>
      </div>

      <!-- Dock Row (44px) -->
      ${renderDockRowV5('home')}
    </div>
  `;
}

function attachHomeEvents() {
  attachDockRowEvents();

  const cardMusic = document.getElementById('card-music-home');
  if (cardMusic) {
    cardMusic.addEventListener('click', (e) => {
      if (e.target.closest('#home-play-btn')) return;
      go('music');
    });
  }

  const homeMascot = document.getElementById('home-mascot-trigger');
  if (homeMascot) {
    homeMascot.addEventListener('click', (e) => {
      e.stopPropagation();
      go('sakhi');
    });
  }

  const playBtn = document.getElementById('home-play-btn');
  if (playBtn) {
    playBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      state.mediaPlaying = !state.mediaPlaying;
      if (window.sakhi?.mediaToggle) window.sakhi.mediaToggle();
      playBtn.innerHTML = state.mediaPlaying ? icon('pause', { size: 14 }) : icon('play', { size: 14, fill: '#ea580c' });
      playBtn.setAttribute('aria-label', state.mediaPlaying ? 'Pause' : 'Play');
    });
  }

  // Interactive Task checking (synced across Home + Calendar)
  document.querySelectorAll('#card-tasks-home .task-item[data-task-id]').forEach(item => {
    item.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = item.getAttribute('data-task-id');
      const task = state.tasks.find(t => t.id === id);
      if (task) {
        task.done = !task.done;
        const idx = calTodos.findIndex(t => t.id === id);
        if (idx >= 0) {
          calTodos[idx] = { ...calTodos[idx], done: task.done };
          saveCalTodos(calTodos);
        }
        renderCurrentPage();
      }
    });
  });

  document.getElementById('card-focus-home')?.addEventListener('click', () => go('focus'));
}

function renderHomeWide() {
  const track = state.currentTrack || {};
  const hasTrack = Boolean(track.title);
  const isPlaying = Boolean(state.mediaPlaying && hasTrack);
  const isYouTube = (track.source || '').toLowerCase().includes('youtube') || (track.app || '').toLowerCase().includes('youtube');
  const pos = track.pos || 0;
  const formatMss = (s) => {
    const mins = Math.floor(s / 60);
    const secs = String(Math.floor(s % 60)).padStart(2, '0');
    return `${mins}:${secs}`;
  };
  const elapsedStr = hasTrack ? formatMss(pos) : '0:00';

  // Calendar & Clock calculations
  const now = new Date();
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const monthStr = monthNames[now.getMonth()];
  const timeFormatted = now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const timeParts = timeFormatted.split(' ');
  const timeDigits = timeParts[0];
  const ampm = timeParts[1] || '';

  // Weekday row: single letters for all seven (M T W T F S S), 10px label font
  const currentDayOfWeek = (now.getDay() + 6) % 7; // 0 = Mon, ..., 6 = Sun
  const dayLabels = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
  
  const weekDates = [];
  const monday = new Date(now);
  monday.setDate(now.getDate() - currentDayOfWeek);
  for (let i = 0; i < 7; i++) {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    weekDates.push(d.getDate());
  }

  // Controls state
  const isMic = Boolean(state.micActive);
  const isRecording = Boolean(state.recording);
  const isWatching = Boolean(state.watchingScreen);
  const isAway = Boolean(state.awayMode);

  return `
    <div class="home-wide-container" data-hit="true" id="home-wide-root">
      <div class="home-gradient" aria-hidden="true"></div>
      <div class="home-wide-aura" aria-hidden="true"></div>
      <div class="home-wide-bar">
        <!-- 1. Zone 1: Split Music Card (Left: Art+Title & Controls below | Right: Live Lyrics) -->
        <div class="wide-music-zone ${isPlaying ? 'is-playing' : ''}" id="wide-music-trigger" title="Click to open Music Player & Lyrics">
          ${renderSongWaveHtml()}
          <div class="wide-music-left">
            <div class="wide-music-head">
              <div class="wide-art-container">
                <div class="wide-art-wrap">
                  ${(track.art || track.albumArt)
                    ? `<img class="wide-art-img" id="wide-art-display" src="${track.art || track.albumArt}" alt="" />`
                    : `<div class="wide-art-empty">${icon('music', { size: 18, color: 'rgba(255,255,255,0.65)' })}</div>`}
                </div>
                ${hasTrack ? `
                  <div class="wide-app-badge ${isYouTube ? 'badge--youtube' : 'badge--spotify'}">
                    ${isYouTube ? icon('youtube', { size: 10, fill: '#fff' }) : icon('spotify', { size: 10, fill: '#fff' })}
                  </div>` : ''}
              </div>
              <div class="wide-music-details">
                <span class="wide-track-title">${hasTrack ? track.title : 'Nothing playing'}</span>
                <span class="wide-track-artist">${hasTrack ? (track.artist || track.source || 'Media') : 'Play music to sync'}</span>
              </div>
            </div>
            <div class="wide-ctrls-row">
              <button class="wide-ctrl-btn" id="wide-prev-btn" title="Previous Track" aria-label="Previous">
                ${icon('prev', { size: 13, fill: '#ffffff' })}
              </button>
              <button class="wide-play-circle" id="wide-play-btn" title="${isPlaying ? 'Pause' : 'Play'}" aria-label="${isPlaying ? 'Pause' : 'Play'}">
                ${icon(isPlaying ? 'pause' : 'play', { size: 16, fill: 'currentColor' })}
              </button>
              <button class="wide-ctrl-btn" id="wide-next-btn" title="Next Track" aria-label="Next">
                ${icon('next', { size: 13, fill: '#ffffff' })}
              </button>
              <span class="wide-music-time" id="wide-music-time-display">${elapsedStr}</span>
            </div>
          </div>
          <div class="wide-music-lyrics" id="wide-music-lyrics">
            <span class="wide-music-lyric-text" id="wide-music-lyric-text">${getLiveLyricLineOnly(state) || (hasTrack ? '♪ Synced audio' : 'Play music to sync')}</span>
          </div>
        </div>

        <!-- 2. Zone 2: Centre — Calendar + [Sakhi & Settings Icons] + Time (Row 1) & 8 Actions (Row 2) -->
        <div class="wide-centre-zone">
          <div class="wide-centre-row-1">
            <div class="wide-date-streak-block" id="wide-calendar-trigger" title="Click to open Calendar" role="button" tabindex="0" style="cursor: pointer;">
              <span class="wide-month-title">${monthStr}</span>
              <div class="wide-streak-chips">
                ${dayLabels.map((lbl, idx) => `
                  <div class="streak-day-chip ${idx === currentDayOfWeek ? 'active' : ''}">
                    <span class="streak-day-lbl">${lbl}</span>
                    <span class="streak-day-num">${weekDates[idx]}</span>
                  </div>
                `).join('')}
              </div>
            </div>
            <div class="wide-mid-actions">
              <button class="wide-mid-icon-btn" id="wide-sakhi-primary-btn" title="Open Sakhi Assistant & Chat (Ctrl+Alt+Space)" aria-label="Open Sakhi">
                ${icon('sakhi', { size: 17 })}
              </button>
              <button class="wide-mid-icon-btn ${state.wispr?.open ? 'is-active' : ''}" id="home-wispr-btn" data-action="wispr-dictation" title="Toggle Wispr Flow Dictation Bar (${islandSettings.dictationHotkey || 'Alt+Z'})" aria-label="Toggle Wispr Flow Dictation">
                ${icon('type-t', { size: 15 })}
              </button>
              <button class="wide-mid-icon-btn" id="wide-settings-btn" title="Open Island Settings" aria-label="Settings">
                ${icon('gear', { size: 16 })}
              </button>
            </div>
            <div class="wide-clock-block" id="wide-clock-trigger" title="Click to open Clock & Focus Timer" role="button" tabindex="0" style="cursor: pointer;">
              <span class="wide-clock-digits" id="wide-clock-digits">${timeDigits}</span>
              ${ampm ? `<span class="wide-clock-ampm" id="wide-clock-ampm">${ampm}</span>` : ''}
            </div>
          </div>

          <!-- Row 2: Action Buttons Dock (Scrollable if >8) -->
          <div class="wide-centre-row-2">
            <button class="wide-action-btn" data-action="read-screen" title="Read screen (OCR)" aria-label="Read screen">
              ${icon('scan-text', { size: 17 })}
            </button>
            <button class="wide-action-btn" data-action="screenshot" title="Screenshot" aria-label="Screenshot">
              ${icon('camera', { size: 17 })}
            </button>
            <button class="wide-action-btn ${isRecording ? 'is-active' : ''}" data-action="record-screen" title="Record screen" aria-label="Record screen">
              ${icon('video', { size: 17 })}
            </button>
            <button class="wide-action-btn" data-action="clipboard" title="Clipboard History" aria-label="Clipboard">
              ${icon('clipboard-list', { size: 17 })}
              ${state.clipHistoryCount > 0 ? `<span class="action-live-badge">${state.clipHistoryCount}</span>` : ''}
            </button>
            <button class="wide-action-btn ${document.documentElement.hasAttribute('data-island-video-notes-listening') ? 'is-active' : ''}" data-action="video-notes" title="Video &amp; Voice Notes (Transcribe audio)" aria-label="Video Notes">
              ${icon('video-notes', { size: 17 })}
            </button>
            <button class="wide-action-btn" data-action="show-desktop" title="Show desktop" aria-label="Show desktop">
              ${icon('monitor-down', { size: 17 })}
            </button>
            <button class="wide-action-btn ${isAway ? 'is-active' : ''}" data-action="away-mode" title="Away mode" aria-label="Away mode">
              ${icon('eye-off', { size: 17 })}
            </button>
            <button class="wide-action-btn" id="wide-phone-btn" title="Connect a phone" aria-label="Connect a phone">
              ${icon('smartphone', { size: 17 })}
            </button>
          </div>
        </div>

        <!-- 3. Zone 3: Vertical Glass Bubbles (Brightness & Volume Capsules) -->
        <div class="wide-bubbles-zone">
          ${renderGlassBubble({
            id: 'home-bright-capsule',
            type: 'brightness',
            value: state.brightness ?? 86
          })}
          ${renderGlassBubble({
            id: 'home-vol-capsule',
            type: 'volume',
            value: state.volume ?? 100,
            isMuted: (state.volume ?? 100) === 0
          })}
        </div>
      </div>
    </div>
  `;
}

function openPhoneSettings() {
  setSettingsSection('phone');
  go('settings');
}

function attachHomeWideEvents() {
  document.getElementById('wide-phone-btn')?.addEventListener('click', openPhoneSettings);
  const dock = document.querySelector('.wide-centre-row-2');
  if (dock) {
    dock.setAttribute('role', 'region');
    dock.setAttribute('aria-label', 'Features. Scroll sideways for more.');
    dock.tabIndex = 0;
    dock.addEventListener('wheel', event => {
      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
      event.preventDefault();
      dock.scrollLeft += event.deltaY;
    }, { passive: false });
    dock.addEventListener('keydown', event => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      dock.scrollBy({ left: event.key === 'ArrowRight' ? 84 : -84, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    });
  }
  const musicTrigger = document.getElementById('wide-music-trigger');
  if (musicTrigger) {
    const isPlaying = Boolean(state.mediaPlaying && state.currentTrack?.title);
    applyTrackGradientTheme(musicTrigger, state.currentTrack, isPlaying);
    loadRealLyricsForTrack(musicTrigger, state);
    musicTrigger.addEventListener('click', (e) => {
      if (e.target.closest('button')) return;
      go('music');
    });
  }

  const prevBtn = document.getElementById('wide-prev-btn');
  if (prevBtn) {
    prevBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      dispatchMediaCommand('previous', prevBtn, state);
    });
  }

  const playBtn = document.getElementById('wide-play-btn');
  if (playBtn) {
    playBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      dispatchMediaCommand('playPause', playBtn, state);
    });
  }

  const nextBtn = document.getElementById('wide-next-btn');
  if (nextBtn) {
    nextBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      dispatchMediaCommand('next', nextBtn, state);
    });
  }

  // Calendar & Clock triggers (User feedback: calendar and focus open on click)
  const calTrigger = document.getElementById('wide-calendar-trigger');
  if (calTrigger) {
    calTrigger.addEventListener('click', (e) => {
      e.stopPropagation();
      go('calendar');
    });
  }

  const clockTrigger = document.getElementById('wide-clock-trigger');
  if (clockTrigger) {
    clockTrigger.addEventListener('click', (e) => {
      e.stopPropagation();
      go('focus');
    });
  }

  // Primary Sakhi button opens the Sakhi Chat page
  const sakhiBtn = document.getElementById('wide-sakhi-primary-btn');
  if (sakhiBtn) {
    sakhiBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      go('sakhi');
    });
  }

  // Settings button
  const settingsBtn = document.getElementById('wide-settings-btn');
  if (settingsBtn) {
    settingsBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      go('settings', { source: e.currentTarget });
    });
  }

  // Wire Glass Bubbles (using sys-state with optimistic UI & echo suppression)
  const brightCapsule = document.getElementById('home-bright-capsule');
  if (brightCapsule) {
    attachGlassBubbleEvents(brightCapsule, {
      onChange: (val) => {
        state.brightness = val;
        setUserBrightness(val);
      }
    });
  }

  const volCapsule = document.getElementById('home-vol-capsule');
  if (volCapsule) {
    attachGlassBubbleEvents(volCapsule, {
      onChange: (val) => {
        state.volume = val;
        setUserVolume(val, false);
      },
      onToggleMute: (isMuted) => setUserVolume(state.volume, isMuted)
    });
  }

  // Compact mid-action buttons (e.g. Wispr Flow dictation toggle)
  document.querySelectorAll('.wide-mid-icon-btn[data-action], .wide-quick-btn[data-action]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const action = btn.getAttribute('data-action');
      executeAction(action);
    });
  });

  // Row 2: Eight Action Buttons Delegation (Prompt v4 Section 3)
  document.querySelectorAll('.wide-action-btn[data-action]').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const action = btn.getAttribute('data-action');
      btn.style.transform = 'scale(0.94)';
      setTimeout(() => { btn.style.transform = ''; }, 140);
      executeAction(action);
    });
  });

  // Music App Chips
  document.querySelectorAll('.wide-app-chip[data-app]').forEach(chip => {
    chip.addEventListener('click', (e) => {
      e.stopPropagation();
      const app = chip.getAttribute('data-app');
      chip.style.transform = 'scale(0.92)';
      setTimeout(() => { chip.style.transform = ''; }, 140);
      if (app === 'spotify') {
        void executeAction('launch-app:spotify');
      } else if (app === 'browser') {
        void executeAction('launch-app:browser');
      } else if (app === 'terminal') {
        void executeAction('launch-app:terminal');
      }
    });
  });
}

// Voice bar entry point shared by the Island actions.
export function triggerSiriPill(phase = 'listening', transcript = '', response = '') {
  const active = phase !== 'ready';
  Object.assign(state.voiceBar, {
    active,
    phase,
    confirmedText: transcript || '',
    interimText: '',
    responseText: response || '',
    localConfirmChip: '',
    height: 60
  });
  go(active ? 'voice-bar-active' : 'voice-bar');
}

function setSiriPhase(phase, caption = '', response = '') {
  const active = phase !== 'ready';
  Object.assign(state.voiceBar, {
    active,
    phase,
    confirmedText: caption || state.voiceBar.confirmedText,
    responseText: response ?? state.voiceBar.responseText
  });
  go(active ? 'voice-bar-active' : 'voice-bar');
}

export function showToast(title, detail = '') {
  try {
    if (['idle', 'compact', 'now-playing'].includes(state.currentPage)) return;
    const host = shellEl || document.body;
    let el = document.getElementById('sakhi-inline-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'sakhi-inline-toast';
      el.className = 'sakhi-inline-toast';
    }
    if (el.parentElement !== host) host.appendChild(el);
    const heading = document.createElement('span');
    heading.className = 'sit-title';
    heading.textContent = title;
    el.replaceChildren(heading);
    if (detail) {
      const message = document.createElement('span');
      message.className = 'sit-detail';
      message.textContent = detail;
      el.append(message);
    }
    el.classList.add('is-visible');
    clearTimeout(el._hideTimer);
    el._hideTimer = setTimeout(() => el.classList.remove('is-visible'), 2400);
  } catch {}
}
if (typeof window !== 'undefined') window.sakhiShowToast = showToast;

let pendingScreenText;
function stopScreenWatching() {
  if (state.voiceBar.screenWatchId == null) return;
  const id = state.voiceBar.screenWatchId;
  state.voiceBar.screenWatchId = null;
  state.watchingScreen = false;
  void window.sakhi?.watch?.stop?.(id)?.catch?.(() => {});
}

function readScreenText(cropBounds = null) {
  if (!cropBounds && pendingScreenText) return pendingScreenText;
  let timer;
  const request = Promise.race([
    (async () => window.sakhi?.actions?.run?.('read-screen', cropBounds))(),
    new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Screen reading timed out.')), 10500); }),
  ]).then(res => {
    if (!res?.ok) throw new Error(res?.error || 'Screen reading is unavailable.');
    return { text: String(res.ocrText ?? res.text ?? '').trim(), displayId: res.displayId };
  }).finally(() => {
    clearTimeout(timer);
    if (pendingScreenText === request) pendingScreenText = null;
  });
  if (!cropBounds) pendingScreenText = request;
  return request;
}

// Global action runner for the 8 features
export async function executeAction(actionId, { speak = false, cropBounds = null } = {}) {
  try {
  switch (actionId) {
    case 'open-sakhi':
    case 'chat': {
      go('chat');
      break;
    }
    case 'video-notes': {
      go('video-notes');
      break;
    }
    case 'laptop-health':
    case 'health': {
      let stats = await window.sakhi?.sys?.health?.().catch(() => null);
      if (!stats) {
        const res = await window.sakhi?.actions?.run?.('laptop-health').catch(() => null);
        stats = res?.stats || null;
      }
      if (!stats) {
        showToast('Laptop health', 'System readings are unavailable.');
        break;
      }
      state.systemStats = stats;
      const battVal = stats.battery?.percent ?? stats.battery;
      const batt = Number.isFinite(Number(battVal)) && Number(battVal) >= 0 ? ` · Batt ${Math.round(Number(battVal))}%` : '';
      showToast('Laptop health', `CPU ${Math.round(stats.cpu ?? 0)}% · RAM ${Math.round(stats.ram ?? 0)}% · Disk ${Math.round(stats.disk ?? 0)}%${batt}`);
      break;
    }
    case 'read-screen':
    case 'watch-screen': {
      if (state.voiceBar.screenRequest) return;
      window.__sakhiCancelVoiceCapture?.();
      const request = Symbol();
      state.voiceBar.screenRequest = request;
      state.voiceBar.pencilActive = false;
      state.voiceBar.circledBounds = null;
      state.voiceBar.screenReadCrop = cropBounds;
      state.voiceBar.screenAnalysis = false;
      triggerSiriPill('reading', 'Screen', '');
      state.voiceBar.screenAnswer = true;
      let text = '';
      let displayId;
      try {
        ({ text, displayId } = await readScreenText(cropBounds));
        if (state.voiceBar.screenRequest !== request || state.currentPage !== 'voice-bar-active') return;
        if (text) {
          state.latestText = text;
          state.voiceBar.screenText = text;
          setSiriPhase('done', cropBounds ? 'Selected text' : 'Screen text', text);
          if (speak) window.__sakhiSpeakText?.(text, { preferLocalVoice: true });
        } else {
          setSiriPhase('done', cropBounds ? 'Selected area' : 'Screen', 'No readable text found.');
        }
      } catch (err) {
        if (state.voiceBar.screenRequest === request && state.currentPage === 'voice-bar-active') {
          setSiriPhase('error', 'Screen reading failed', err?.message || 'Could not capture screen');
        }
      }
      if (state.voiceBar.screenRequest !== request || state.currentPage !== 'voice-bar-active') return;
      if (cropBounds || state.voiceBar.phase === 'error') {
        state.voiceBar.screenRequest = null;
        break;
      }
      try {
        const watcher = await window.sakhi?.watch?.start?.({ cropBounds, displayId, text });
        if (state.voiceBar.screenRequest !== request || state.currentPage !== 'voice-bar-active') {
          if (watcher?.watching) void window.sakhi?.watch?.stop?.(watcher.id)?.catch?.(() => {});
          return;
        }
        if (watcher?.watching) {
          state.voiceBar.screenWatchId = watcher.id;
          state.watchingScreen = true;
          setSiriPhase(state.voiceBar.phase, 'Watching screen', state.voiceBar.responseText);
        }
      } catch (err) {
        if (state.voiceBar.screenRequest === request && state.currentPage === 'voice-bar-active') {
          showToast('Screen watch unavailable', err?.message || 'Could not start screen watch');
        }
      } finally {
        if (state.voiceBar.screenRequest === request) state.voiceBar.screenRequest = null;
      }
      break;
    }
    case 'screenshot': {
      try {
        const result = await window.sakhi?.actions?.run?.('screenshot');
        if (!result?.ok) throw new Error(result?.error || 'Could not capture the screen.');
        showToast('Screenshot saved', 'Copied to clipboard and saved to Pictures/Screenshots');
        return result;
      } catch (err) {
        const error = err?.message || 'Could not capture the screen.';
        showToast('Screenshot failed', error);
        return { ok: false, error };
      }
    }
    case 'record-screen': {
      if (!isRecorderPage()) go('recorder');
      break;
    }
    case 'clipboard': {
      go('clipboard');
      break;
    }
    case 'toggle-desktop':
    case 'show-desktop': {
      if (window.sakhi?.actions?.run) await window.sakhi.actions.run('show-desktop').catch(() => {});
      else window.sakhi?.sys?.showDesktop?.() || window.sakhi?.sys?.toggleDesktop?.();
      showToast('Desktop', 'Toggled desktop');
      break;
    }
    case 'live-trace': {
      go('focus');
      break;
    }
    case 'away-mode': {
      try {
        const res = await window.sakhi?.actions?.run?.('away-mode');
        state.awayMode = typeof res?.away === 'boolean' ? res.away : !state.awayMode;
      } catch {
        state.awayMode = !state.awayMode;
        window.sakhi?.mode?.away?.(state.awayMode);
      }
      document.querySelectorAll('[data-action="away-mode"]').forEach(el => el.classList.toggle('is-active', state.awayMode));
      showToast(state.awayMode ? 'Away mode enabled' : 'Away mode disabled', state.awayMode ? 'Muted & media paused' : 'Normal mode restored');
      break;
    }
    case 'color-pick': {
      try {
        const res = await window.sakhi?.actions?.run?.('color-pick');
        if (res?.hex) {
          showToast('Color picked', `Copied ${res.hex} to clipboard`);
        }
      } catch (err) {
        showToast('Color Pick', err?.message || 'Color pick error');
      }
      break;
    }
    case 'mute-all': {
      try {
        const res = await window.sakhi?.actions?.run?.('mute-all');
        showToast('Volume', res?.muted ? 'System muted' : 'System unmuted');
      } catch (err) {
        showToast('Mute', err?.message || 'Mute toggle error');
      }
      break;
    }
    case 'lock-pc': {
      window.sakhi?.actions?.run?.('lock-pc');
      break;
    }
    case 'wispr-dictation': {
      const next = !islandSettings.wisprEnabled;
      const isElec = Boolean(window.sakhi?.isElectron) || /electron/i.test(navigator.userAgent || '');
      if (isElec) {
        try {
          const result = await window.sakhi.app.toggleWisprBar(next);
          if (!result?.ok) throw new Error(result?.error || 'Dictation window could not open.');
        } catch (error) {
          showToast('Wispr Flow', error.message);
          break;
        }
      } else {
        saveIslandSettings({ wisprEnabled: next });
        toggleWisprOpen(next);
      }
      document.querySelectorAll('[data-action="wispr-dictation"]').forEach(el => el.classList.toggle('is-active', next));
      showToast('Wispr Flow Dictation', next ? `Active (Hold ${islandSettings.dictationHotkey || 'Alt+Z'})` : 'Hidden');
      break;
    }
    default: {
      if (String(actionId || '').startsWith('launch-app:')) {
        const target = String(actionId).slice('launch-app:'.length);
        const res = await window.sakhi?.actions?.run?.(actionId).catch(() => null);
        if (res?.ok !== false) {
          showToast(`Opening ${target}`);
        } else {
          showToast(`Could not open ${target}`, res?.error || 'App not found');
        }
        break;
      }
      console.log('Action triggered:', actionId);
    }
  }
  } catch (err) {
    console.error('[Sakhi] executeAction failed for', actionId, err);
    showToast('Action error', err?.message || 'Feature encountered an unexpected error');
  }
}

// ── IMAGE 1 INSPIRATION: 2x2 GRID DASHBOARD (740 x 340) ──
function renderDashboard() {
  const now = new Date();
  const year = now.getFullYear(), month = now.getMonth();
  const first = (new Date(year, month, 1).getDay() + 6) % 7;
  const count = new Date(year, month + 1, 0).getDate();
  const track = state.currentTrack || {};
  const tasks = getTodayTasksForHome();
  const name = islandSettings.profileName?.trim();
  const rail = [['home-grid','home','Home'],['chat','sakhi','Side chat'],['music','music','Music'],['calendar','calendar','Planner'],['clipboard','clipboard','Clipboard'],['tray','folder','Files'],['settings','gear','Settings']];
  return `<main class="dash" data-hit="true"><nav aria-label="Home navigation">${rail.map(([page,glyph,label]) => `<button data-dest="${page}" title="${label}" aria-label="${label}">${icon(glyph,{size:18})}</button>`).join('')}<button class="dash-avatar" data-profile title="Edit profile" aria-label="Edit profile">${escCal(name?.slice(0,1).toUpperCase() || 'S')}</button></nav>
  <div class="dash-body"><header><button class="dash-metrics" data-system>${['CPU','RAM','Disk'].map(k=>`<span>${k} <b data-stat="${k}">—</b></span>`).join('')}</button><div class="dash-status"><button data-profile id="dash-weather">Weather</button><time>${now.toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'})}</time></div></header>
  <h1>${name ? 'Hi, '+escCal(name) : 'Welcome home'}<span>${now.toLocaleDateString(undefined,{weekday:'long',month:'long',day:'numeric'})}</span></h1>
  <div class="dash-grid"><section class="dash-card dash-music glass-inset"><small>Now playing</small><div class="dash-track">${track.art || track.albumArt ? `<img alt="" src="${escCal(track.art || track.albumArt)}">` : icon('music',{size:30})}<button data-dest="music"><strong>${escCal(track.title || 'No music playing')}</strong><span>${escCal(track.artist || 'Music player')}</span></button></div><div class="dash-play">${[['prev','prev','Previous track'],['play',state.mediaPlaying?'pause':'play','Play or pause'],['next','next','Next track']].map(([id,g,l])=>`<button data-media="${id}" aria-label="${l}">${icon(g,{size:15})}</button>`).join('')}</div></section>
  <section class="dash-card glass-inset"><small>Device controls</small>${[['brightness','Brightness',state.brightness],['volume','Volume',state.volume]].map(([id,label,v])=>`<label class="dash-slider">${label}<output>${v}%</output><input style="--fill:${v}%" data-control="${id}" type="range" min="0" max="100" value="${v}"></label>`).join('')}</section>
  <section class="dash-card glass-inset"><button class="dash-heading" data-dest="calendar">${now.toLocaleDateString(undefined,{month:'long',year:'numeric'})}${icon('chevron-right',{size:14})}</button><div class="dash-month">${['M','T','W','T','F','S','S'].map(v=>`<small>${v}</small>`).join('')}${'<i></i>'.repeat(first)}${Array.from({length:count},(_,i)=>`<span class="${i+1===now.getDate()?'today':''}">${i+1}</span>`).join('')}</div></section>
  <section class="dash-card glass-inset"><button class="dash-heading" data-dest="calendar">Today’s to-do list ${icon('chevron-right',{size:14})}</button><div class="dash-tasks">${tasks.length?tasks.map(t=>`<button data-task="${escCal(t.id)}" aria-pressed="${t.done}" class="${t.done?'done':''}"><i aria-hidden="true">${t.done?'✓':''}</i>${escCal(t.text)}</button>`).join(''):'<span>No tasks due today.</span>'}</div></section></div></div></main>`;
}

let dashboardTimer;
let forecastCache;
async function dashboardWeather(el) {
  const city = islandSettings.weatherCity?.trim();
  if (!city) { el.textContent = 'Set city'; return; }
  el.textContent = city;
  try {
    if (!forecastCache || forecastCache.city !== city || Date.now()-forecastCache.at > 900000) {
      const signal = AbortSignal.timeout(8000);
      const places = await fetch('https://geocoding-api.open-meteo.com/v1/search?count=1&name='+encodeURIComponent(city), {signal});
      const place = (await places.json()).results?.[0];
      if (!place) throw Error();
      const res = await fetch('https://api.open-meteo.com/v1/forecast?current=temperature_2m&latitude='+place.latitude+'&longitude='+place.longitude,{signal});
      const value = (await res.json()).current?.temperature_2m;
      if (!Number.isFinite(value)) throw Error();
      forecastCache = {city, at:Date.now(), label:place.name+' · '+Math.round(value)+'°C'};
    }
    el.textContent = forecastCache.label;
  } catch { el.textContent = city+' · —'; }
}
function attachDashboard() {
  const root = contentEl.querySelector('.dash');
  root.addEventListener('click', e => {
    const b=e.target.closest('button');
    if (!b) return;
    if (b.hasAttribute('data-profile') || b.hasAttribute('data-system')) {
      setSettingsSection(b.hasAttribute('data-system')?'utilities':'profile'); go('settings'); return;
    }
    if (b.dataset.task) {
      toggleHomeTask(b.dataset.task);
      state.tasks = getTodayTasksForHome();
      const done = state.tasks.find(task => task.id === b.dataset.task)?.done;
      b.classList.toggle('done', done);
      b.setAttribute('aria-pressed', String(done));
      b.querySelector('i').textContent = done ? '✓' : '';
    }
    if (b.dataset.dest) go(b.dataset.dest);
    if (b.dataset.media) dispatchMediaCommand(({prev:'previous',next:'next',play:'playPause'})[b.dataset.media],null,state);
  });
  root.addEventListener('input', e=>{
    const id=e.target.dataset.control;
    if (!id) return;
    const v=Number(e.target.value);
    e.target.previousElementSibling.value=v+'%';
    if(id==='volume') setUserVolume(v,false); else setUserBrightness(v);
  });
  const refresh = async () => {
    if (!root?.isConnected) return;
    const timeEl = root.querySelector('time');
    if (timeEl) timeEl.textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const stats = await window.sakhi?.sys?.health?.().catch(() => null);
    if (!root?.isConnected) return;
    for (const [label, key] of [['CPU', 'cpu'], ['RAM', 'ram'], ['Disk', 'disk']]) {
      const statEl = root.querySelector('[data-stat="' + label + '"]');
      if (statEl && Number.isFinite(stats?.[key])) statEl.textContent = Math.round(stats[key]) + '%';
    }
  };
  void dashboardWeather(root.querySelector('#dash-weather'));
  void refresh();
  dashboardTimer=setInterval(refresh,15000);
}

function renderHomeGrid() {
  const track = state.currentTrack || {};
  const isPlaying = state.mediaPlaying;
  const isYouTube = (track.source || '').toLowerCase().includes('youtube') || (track.app || '').toLowerCase().includes('youtube');
  const dur = track.duration || 0;
  const pos = track.pos || 0;
  const formatMss = (s) => {
    const mins = Math.floor(s / 60);
    const secs = String(Math.floor(s % 60)).padStart(2, '0');
    return `${mins}:${secs}`;
  };
  const elapsedStr = formatMss(pos);
  const totalStr = formatMss(dur);
  const pct = dur ? Math.min(100, Math.max(0, (pos / dur) * 100)) : 0;

  const now = new Date();
  const monthYearStr = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' }).format(now);
  const todayDate = now.getDate();

  return `
    <div class="home-grid-pane">
      <!-- 2x2 Grid Section -->
      <div class="grid-2x2-wrap">
        <!-- Card 1: Music Player Card (Image 1: Album + Title + Artist + Seek Bar + Controls) -->
        <div class="grid-card grid-music-card" id="grid-music-card">
          <div class="grid-card-top-badge">
            <span class="wide-app-badge ${isYouTube ? 'badge--youtube' : 'badge--spotify'}">
              ${isYouTube ? icon('youtube', { size: 10, fill: '#fff' }) : icon('spotify', { size: 10, fill: '#fff' })}
            </span>
          </div>
          <div class="grid-music-top">
            <img class="grid-music-art" src="${track.art || track.albumArt || ''}" alt="Cover" />
            <div class="grid-music-info">
              <span class="grid-music-title">${track.title || 'Nothing playing'}</span>
              <span class="grid-music-artist">${track.artist || ''}</span>
            </div>
          </div>
          <div class="grid-seek-row">
            <span class="grid-seek-time">${elapsedStr}</span>
            <div class="grid-seek-bar">
              <div class="grid-seek-fill" style="width:${pct}%;"></div>
            </div>
            <span class="grid-seek-time">${totalStr}</span>
          </div>
          <div class="grid-music-ctrls">
            <button class="grid-ctrl-btn" id="grid-prev-btn" title="Previous" aria-label="Previous">
              ${icon('prev', { size: 14 })}
            </button>
            <button class="grid-ctrl-btn grid-play-circle" id="grid-play-btn" title="${isPlaying ? 'Pause' : 'Play'}" aria-label="${isPlaying ? 'Pause' : 'Play'}">
              ${isPlaying ? icon('pause', { size: 14 }) : icon('play', { size: 14, fill: '#fff' })}
            </button>
            <button class="grid-ctrl-btn" id="grid-next-btn" title="Next" aria-label="Next">
              ${icon('next', { size: 14 })}
            </button>
          </div>
        </div>

        <!-- Card 2: App Shortcuts Grid (Image 1: Rarely Used, Stremio, Kingpindev, WhatsApp) -->
        <div class="grid-card grid-apps-card">
          <div class="apps-grid-4">
            <div class="app-shortcut-item" data-app="folder" role="button" tabindex="0" title="File Explorer">
              <div class="app-icon-box">${icon('folder', { size: 28 })}</div>
              <span class="app-name">Rarely Used</span>
              <span class="app-sub">911 B</span>
            </div>
            <div class="app-shortcut-item" data-app="stremio" role="button" tabindex="0" title="Stremio">
              <div class="app-icon-box">${icon('stremio', { size: 28 })}</div>
              <span class="app-name">Stremio</span>
              <span class="app-sub">1.3 KB</span>
            </div>
            <div class="app-shortcut-item" data-app="kingpindev" role="button" tabindex="0" title="Kingpindev / VS Code">
              <div class="app-icon-box">${icon('kingpindev', { size: 28 })}</div>
              <span class="app-name">Kingpindev</span>
              <span class="app-sub">63.8 KB</span>
            </div>
            <div class="app-shortcut-item" data-app="whatsapp" role="button" tabindex="0" title="WhatsApp">
              <div class="app-icon-box">${icon('whatsapp', { size: 28 })}</div>
              <span class="app-name">WhatsApp</span>
              <span class="app-sub">1.3 KB</span>
            </div>
          </div>
        </div>

        <!-- Card 3: Calendar Month Card (Image 1: Month Year, Week Header, Days Grid) -->
        <div class="grid-card grid-cal-card">
          <div class="cal-mini-header">${monthYearStr}</div>
          <div class="cal-mini-grid">
            <div class="cal-mini-row cal-days-head">
              <span>P</span><span>S</span><span>Ç</span><span>P</span><span>C</span><span>C</span><span>P</span>
            </div>
            <div class="cal-mini-row">
              <span style="opacity:0.3;">28</span><span style="opacity:0.3;">29</span><span style="opacity:0.3;">30</span><span style="opacity:0.3;">31</span><span>1</span><span>2</span><span>3</span>
            </div>
            <div class="cal-mini-row">
              <span>4</span><span class="${todayDate === 5 ? 'active-pill' : ''}">5</span><span>6</span><span>7</span><span>8</span><span>9</span><span>10</span>
            </div>
            <div class="cal-mini-row">
              <span>11</span><span class="${todayDate === 12 ? 'active-pill' : ''}">12</span><span>13</span><span>14</span><span>15</span><span>16</span><span>17</span>
            </div>
            <div class="cal-mini-row">
              <span>18</span><span>19</span><span>20</span><span>21</span><span>22</span><span>23</span><span>24</span>
            </div>
            <div class="cal-mini-row">
              <span>25</span><span>26</span><span>27</span><span>28</span><span>29</span><span>30</span><span>31</span>
            </div>
          </div>
        </div>

        <button type="button" class="grid-card grid-system-card" id="grid-system-card">
          <strong>System activity</strong>
          <span id="grid-cpu">CPU —</span>
          <span id="grid-memory">RAM —</span>
        </button>
      </div>

      <!-- Bottom activities -->
      <div class="grid-activities-row">
        <button type="button" class="activity-pill" id="grid-focus-btn" aria-label="Focus timer">
          ${icon('clock', { size: 14 })}
          <span>Focus timer</span>
        </button>

        <button type="button" class="activity-pill" id="grid-calendar-btn" aria-label="Open calendar">
          ${icon('calendar', { size: 14 })}
          <span>${getTodayTasksForHome().filter(task => !task.done).length} due today</span>
        </button>

        <div class="activity-pill">
          <span style="color:#22c55e;">${icon('battery', { size: 14 })}</span>
          <span id="grid-battery">Battery —</span>
        </div>

        <button class="activity-pill act-btn-switch" id="grid-switch-wide-btn" title="Switch to Image 3 Wide Bar">
          <span>Wide Bar ➔</span>
        </button>

        ${renderGlassBubble({ id: 'home-vol-capsule', type: 'volume', value: state.volume, isMuted: state.isMuted, layout: 'horizontal' })}
        <button class="activity-pill" id="grid-sakhi-btn" type="button" aria-label="Open Sakhi">
          ${icon('sakhi', { size: 16 })}
        </button>
        <button class="activity-pill" id="grid-settings-btn" title="Settings" aria-label="Settings" style="cursor:pointer;">
          ${icon('gear', { size: 14 })}
        </button>
        <button class="activity-pill" id="grid-phone-btn" title="Connect a phone" aria-label="Connect a phone">
          ${icon('phone', { size: 14 })}
        </button>
      </div>
    </div>
  `;
}

function attachHomeGridEvents() {
  document.getElementById('grid-focus-btn')?.addEventListener('click', () => go('focus'));
  document.getElementById('grid-calendar-btn')?.addEventListener('click', () => go('calendar'));
  const systemCard = document.getElementById('grid-system-card');
  if (systemCard) {
    systemCard.addEventListener('click', () => {
      setSettingsSection('utilities');
      go('settings', { source: systemCard });
    });
    void window.sakhi?.sys?.health?.().then(stats => {
      if (!systemCard.isConnected || !stats) return;
      if (Number.isFinite(stats.cpu)) systemCard.querySelector('#grid-cpu').textContent = `CPU ${Math.round(stats.cpu)}%`;
      if (Number.isFinite(stats.ram)) systemCard.querySelector('#grid-memory').textContent = `RAM ${Math.round(stats.ram)}%`;
      document.getElementById('grid-battery').textContent = Number.isFinite(stats.battery?.percent)
        ? `${stats.battery.charging ? 'Plugged in' : 'Battery'} ${Math.round(stats.battery.percent)}%` : 'No battery';
    }).catch(() => {});
  }
  document.getElementById('grid-phone-btn')?.addEventListener('click', openPhoneSettings);
  const musicCard = document.getElementById('grid-music-card');
  if (musicCard) {
    musicCard.addEventListener('click', (e) => {
      e.stopPropagation();
      if (e.target.closest('button')) return;
      go('music');
    });
  }

  const prevBtn = document.getElementById('grid-prev-btn');
  if (prevBtn) {
    prevBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      window.sakhi?.mediaPrev?.();
    });
  }

  const playBtn = document.getElementById('grid-play-btn');
  if (playBtn) {
    playBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      state.mediaPlaying = !state.mediaPlaying;
      window.sakhi?.mediaToggle?.();
      playBtn.innerHTML = state.mediaPlaying ? icon('pause', { size: 14 }) : icon('play', { size: 14, fill: '#fff' });
    });
  }

  const nextBtn = document.getElementById('grid-next-btn');
  if (nextBtn) {
    nextBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      window.sakhi?.mediaNext?.();
    });
  }

  // App shortcuts
  document.querySelectorAll('.app-shortcut-item[data-app]').forEach(item => {
    item.addEventListener('click', (e) => {
      e.stopPropagation();
      const app = item.getAttribute('data-app');
      if (app) void executeAction(`launch-app:${app}`);
    });
  });

  const switchBtn = document.getElementById('grid-switch-wide-btn');
  if (switchBtn) {
    switchBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      islandSettings.homeLayout = 'wide';
      saveIslandSettings({ homeLayout: 'wide' });
      go('home');
    });
  }

  document.getElementById('grid-sakhi-btn')?.addEventListener('click', () => go('sakhi'));
  attachGlassBubbleEvents(document.getElementById('home-vol-capsule'), {
    onChange: (value) => setUserVolume(value, false),
    onToggleMute: (muted) => setUserVolume(state.volume, muted),
  });

  const settingsBtn = document.getElementById('grid-settings-btn');
  if (settingsBtn) {
    settingsBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      go('settings', { source: e.currentTarget });
    });
  }
}

export function updateSegmentedThumbs(root = document) {
  const ctrls = root?.classList?.contains?.('segmented-control')
    ? [root]
    : Array.from(root.querySelectorAll('.segmented-control'));
  ctrls.forEach(ctrl => {
    const options = Array.from(ctrl.querySelectorAll('.segmented-opt'));
    const active = options.find(option => option.classList.contains('active'));
    options.forEach(option => option.setAttribute('aria-pressed', String(option === active)));
    const thumb = ctrl.querySelector('.segmented-thumb');
    if (!thumb) return;
    thumb.hidden = !active;
    if (active) {
      thumb.style.transform = `translateX(${active.offsetLeft}px)`;
      thumb.style.width = `${active.offsetWidth}px`;
    }
  });
}

// ── APPLE-GRADE SETTINGS PANEL (620 x 410, r: 28, ZERO SCROLLBAR) (SPEC Section 9) ──
function renderSettings() {
  const isNotch = Boolean(islandSettings.notchAttached);
  const r = islandSettings.cornerRadius || 28;
  const layout = islandSettings.homeLayout || 'wide';
  const autoCollapse = Boolean(islandSettings.dismissOnOutsideClick);
  const heySakhi = islandSettings.heySakhi === true;
  const sensitivity = islandSettings.sensitivity ?? 65;
  const detachChat = Boolean(islandSettings.detachChat);
  const reduceMotion = Boolean(islandSettings.reduceMotion);
  const consentGiven = Boolean(chatState.consentGiven);
  const theme = islandSettings.theme || 'blossom';

  return `
    <div class="settings-pane" data-hit="true">
      <div class="settings-header">
        <button class="btn-neutral settings-back-btn" id="settings-back-btn" title="Back to Home">
          ${icon('arrow-left', { size: 13 })}
          <span>Home</span>
        </button>
        <span class="settings-title">Settings</span>
        <button class="btn-neutral settings-close-btn" id="settings-close-btn" title="Close Settings" aria-label="Close Settings">
          ${icon('close', { size: 13 })}
        </button>
      </div>

      <div class="settings-grid">
        <!-- Card 1: Sakhi Master State & Placement -->
        <div class="surface-card settings-card">
          <span class="settings-card-title">Sakhi Assistant & Window</span>

          <div class="settings-row">
            <div>
              <div class="settings-label">Sakhi Master Switch</div>
              <div class="settings-sublabel">ON (Active) · OFF (Orb) · SLEEP</div>
            </div>
            <div class="segmented-control" id="sakhi-master-mode-pill">
              <div class="segmented-thumb"></div>
              <button class="segmented-opt active" data-val="ON">ON</button>
              <button class="segmented-opt" data-val="OFF">OFF</button>
              <button class="segmented-opt" data-val="SLEEP">SLEEP</button>
            </div>
          </div>
          
          <div class="settings-row">
            <div>
              <div class="settings-label">Notch Mode</div>
              <div class="settings-sublabel">Flush top vs Floating</div>
            </div>
            <div class="segmented-control" id="notch-mode-pill">
              <div class="segmented-thumb"></div>
              <button class="segmented-opt ${isNotch ? 'active' : ''}" data-val="notch">Notch</button>
              <button class="segmented-opt ${!isNotch ? 'active' : ''}" data-val="floating">Floating</button>
            </div>
          </div>

          <div class="settings-row">
            <div>
              <div class="settings-label">Detach Chat</div>
              <div class="settings-sublabel">Float chat panel by default</div>
            </div>
            <div class="toggle-switch ${detachChat ? 'active' : ''}" id="settings-detach-toggle">
              <div class="toggle-thumb"></div>
            </div>
          </div>
        </div>

        <!-- Card 2: Voice & Intelligence -->
        <div class="surface-card settings-card">
          <span class="settings-card-title">Voice & Intelligence</span>

          <div class="settings-row">
            <div>
              <div class="settings-label">"Hey Sakhi" Wake Word</div>
              <div class="settings-sublabel">Local offline spotter</div>
            </div>
            <div class="toggle-switch ${heySakhi ? 'active' : ''}" id="settings-wake-toggle">
              <div class="toggle-thumb"></div>
            </div>
          </div>

          <div class="settings-row" style="flex-direction:column;align-items:flex-start;gap:4px;">
            <div style="display:flex;justify-content:space-between;width:100%;">
              <div class="settings-label">Mic Sensitivity</div>
              <span class="settings-val-display" id="settings-sens-val">${sensitivity}%</span>
            </div>
            <div class="h-slider-row" style="width:100%;">
              <input type="range" class="h-slider" id="settings-sens-slider" min="10" max="100" value="${sensitivity}" />
            </div>
          </div>

          <div class="settings-row">
            <div>
              <div class="settings-label">Screen to AI Consent</div>
              <div class="settings-sublabel">${consentGiven ? 'Granted' : 'Pending'}</div>
            </div>
            <button class="chip-btn" id="settings-reset-consent-btn" style="height:22px;padding:0 8px;font-size:11px;">Reset</button>
          </div>
        </div>

        <!-- Card 3: Privacy & Motion -->
        <div class="surface-card settings-card">
          <span class="settings-card-title">Privacy & Motion</span>

          <div class="settings-row">
            <div>
              <div class="settings-label">Screen Capture Protection</div>
              <div class="settings-sublabel">Always on for supported Windows capture</div>
            </div>
          </div>

          <div class="settings-row">
            <div>
              <div class="settings-label">Auto-Collapse</div>
              <div class="settings-sublabel">Close to pill on blur</div>
            </div>
            <div class="toggle-switch ${autoCollapse ? 'active' : ''}" id="settings-collapse-toggle">
              <div class="toggle-thumb"></div>
            </div>
          </div>

          <div class="settings-row">
            <div>
              <div class="settings-label">Reduce Motion</div>
              <div class="settings-sublabel">Disable fluid shader</div>
            </div>
            <div class="toggle-switch ${reduceMotion ? 'active' : ''}" id="settings-reduce-motion-toggle">
              <div class="toggle-thumb"></div>
            </div>
          </div>

          <div class="settings-row">
            <div>
              <div class="settings-label">Glass Quality</div>
              <div class="settings-sublabel">Liquid shaders & blur</div>
            </div>
            <div class="segmented-control" id="glass-quality-pill">
              <div class="segmented-thumb"></div>
              <button class="segmented-opt active" data-val="full">Full</button>
              <button class="segmented-opt" data-val="lite">Lite</button>
              <button class="segmented-opt" data-val="off">Off</button>
            </div>
          </div>

          <div class="settings-row">
            <div>
              <div class="settings-label">Performance Mode</div>
              <div class="settings-sublabel">Low memory & CPU limits</div>
            </div>
            <div class="toggle-switch" id="settings-perf-toggle">
              <div class="toggle-thumb"></div>
            </div>
          </div>
        </div>

        <!-- Card 4: Accent Theme -->
        <div class="surface-card settings-card">
          <span class="settings-card-title">Accent Theme</span>
          <div class="settings-row" style="flex-direction:column;align-items:flex-start;gap:4px;">
            <div class="settings-label">Color Spectrum & Presets</div>
            <div class="settings-sublabel">Drag across the 360° spectrum or select a preset</div>
          </div>
          <div class="color-spectrum-wrapper">
            <div class="color-spectrum-track" id="settings-spectrum-track" title="Drag to choose any color from 360° spectrum">
              <div class="color-spectrum-thumb" id="settings-spectrum-thumb" style="left: ${islandSettings.customHue ? (islandSettings.customHue / 360 * 100).toFixed(1) : '92'}%;"></div>
            </div>
            <div class="color-spectrum-meta">
              <span class="color-spectrum-preview" id="settings-spectrum-preview" style="background: ${islandSettings.customColor || '#FF7AB6'};"></span>
              <span class="color-spectrum-val" id="settings-spectrum-val">${islandSettings.customHue ? `${islandSettings.customHue}° Spectrum` : '360° Spectrum'}</span>
            </div>
          </div>

          <div class="swatch-group" style="margin-top:6px;">
            <button class="swatch-btn ${theme === 'blossom' ? 'active' : ''}" data-theme="blossom" title="Blossom (#FF7AB6)" style="background:#FF7AB6;"></button>
            <button class="swatch-btn ${theme === 'neon' ? 'active' : ''}" data-theme="neon" title="Neon (#6CF0A0)" style="background:#6CF0A0;"></button>
            <button class="swatch-btn ${theme === 'sunset' ? 'active' : ''}" data-theme="sunset" title="Sunset (#FF9A3C)" style="background:#FF9A3C;"></button>
            <button class="swatch-btn ${theme === 'cyan' ? 'active' : ''}" data-theme="cyan" title="Cyan (#38BDF8)" style="background:#38BDF8;"></button>
            <button class="swatch-btn ${theme === 'purple' ? 'active' : ''}" data-theme="purple" title="Purple (#A855F7)" style="background:#A855F7;"></button>
            <button class="swatch-btn ${theme === 'crimson' ? 'active' : ''}" data-theme="crimson" title="Crimson (#FF453A)" style="background:#FF453A;"></button>
          </div>

          <!-- Hardware Volume & Display Brightness Controls -->
          <div class="settings-hardware-section" style="margin-top:3px;padding-top:3px;border-top:1px solid rgba(255,255,255,0.08);display:flex;flex-direction:column;gap:3px;">
            <div class="settings-card-title" style="margin:0;font-size:11px;color:rgba(255,255,255,0.65);">Hardware Controls</div>
            
            <div class="settings-row" style="flex-direction:column;align-items:flex-start;gap:4px;">
              <div style="display:flex;justify-content:space-between;width:100%;align-items:center;">
                <div style="display:flex;align-items:center;gap:6px;">
                  <button class="chip-btn" id="settings-mute-btn" style="height:20px;padding:0 6px;font-size:11px;">
                    ${state.isMuted ? 'UNMUTE' : 'MUTE'}
                  </button>
                  <span class="settings-label">Master Volume</span>
                </div>
                <span class="settings-val-display" id="settings-vol-val">${state.isMuted ? 'Muted' : `${Math.round(state.volume || 72)}%`}</span>
              </div>
              <div class="h-slider-row" style="width:100%;">
                <input type="range" class="h-slider" id="settings-vol-slider" min="0" max="100" value="${Math.round(state.volume || 72)}" />
              </div>
            </div>

            <div class="settings-row" style="flex-direction:column;align-items:flex-start;gap:4px;">
              <div style="display:flex;justify-content:space-between;width:100%;align-items:center;">
                <span class="settings-label">Display Brightness</span>
                <span class="settings-val-display" id="settings-bright-val">${Math.round(state.brightness ?? 86)}%</span>
              </div>
              <div class="h-slider-row" style="width:100%;">
                <input type="range" class="h-slider" id="settings-bright-slider" min="0" max="100" value="${Math.round(state.brightness ?? 86)}" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;
}

function attachSettingsEvents() {
  requestAnimationFrame(() => updateSegmentedThumbs());

  const backBtn = document.getElementById('settings-back-btn');
  if (backBtn) {
    backBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      go('home-wide');
    });
  }

  const closeBtn = document.getElementById('settings-close-btn');
  if (closeBtn) {
    closeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      go('idle');
    });
  }

  // Hardware Volume & Brightness sliders in Settings
  const volSlider = document.getElementById('settings-vol-slider');
  const volVal = document.getElementById('settings-vol-val');
  const muteBtn = document.getElementById('settings-mute-btn');
  if (volSlider) {
    volSlider.addEventListener('input', (e) => {
      const v = Number(e.target.value);
      state.volume = v;
      if (volVal) volVal.textContent = state.isMuted ? 'Muted' : `${v}%`;
      setUserVolume(v, false);
    });
  }
  if (muteBtn) {
    muteBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      state.isMuted = !state.isMuted;
      muteBtn.textContent = state.isMuted ? 'UNMUTE' : 'MUTE';
      if (volVal) volVal.textContent = state.isMuted ? 'Muted' : `${Math.round(state.volume || 72)}%`;
      setUserVolume(state.volume, state.isMuted);
    });
  }

  const brightSlider = document.getElementById('settings-bright-slider');
  const brightVal = document.getElementById('settings-bright-val');
  if (brightSlider) {
    brightSlider.addEventListener('input', (e) => {
      const b = Number(e.target.value);
      state.brightness = b;
      if (brightVal) brightVal.textContent = `${b}%`;
      setUserBrightness(b);
    });
  }

  // Segmented: Sakhi Master State
  const masterPill = document.getElementById('sakhi-master-mode-pill');
  if (masterPill) {
    masterPill.querySelectorAll('.segmented-opt').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const mode = btn.getAttribute('data-val');
        masterPill.querySelectorAll('.segmented-opt').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        updateSegmentedThumbs(masterPill);
        if (window.sakhi?.mode?.set) {
          window.sakhi.mode.set(mode);
        }
      });
    });
  }

  // Segmented: Notch Mode
  const notchPill = document.getElementById('notch-mode-pill');
  if (notchPill) {
    notchPill.querySelectorAll('.segmented-opt').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const val = btn.getAttribute('data-val') === 'notch';
        saveIslandSettings({ notchAttached: val });
        notchPill.querySelectorAll('.segmented-opt').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        updateSegmentedThumbs(notchPill);
      });
    });
  }

  // 360° Color Spectrum Slider
  const spectrumTrack = document.getElementById('settings-spectrum-track');
  const spectrumThumb = document.getElementById('settings-spectrum-thumb');
  const spectrumPreview = document.getElementById('settings-spectrum-preview');
  const spectrumVal = document.getElementById('settings-spectrum-val');

  if (spectrumTrack) {
    const handleSpectrum = (clientX) => {
      const rect = spectrumTrack.getBoundingClientRect();
      const pct = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const hue = Math.round(pct * 360);
      const color = `hsl(${hue}, 100%, 65%)`;
      if (spectrumThumb) spectrumThumb.style.left = `${(pct * 100).toFixed(1)}%`;
      if (spectrumPreview) spectrumPreview.style.background = color;
      if (spectrumVal) spectrumVal.textContent = `${hue}° Spectrum`;
      document.documentElement.style.setProperty('--accent', color);
      document.documentElement.style.setProperty('--theme-accent', color);
      document.documentElement.style.setProperty('--siri-glow', `hsla(${hue}, 100%, 65%, 0.45)`);
      saveIslandSettings({ customColor: color, customHue: hue, theme: 'custom' });
    };

    let isDraggingSpectrum = false;
    spectrumTrack.addEventListener('pointerdown', (e) => {
      isDraggingSpectrum = true;
      spectrumTrack.setPointerCapture(e.pointerId);
      handleSpectrum(e.clientX);
    });
    spectrumTrack.addEventListener('pointermove', (e) => {
      if (isDraggingSpectrum) handleSpectrum(e.clientX);
    });
    spectrumTrack.addEventListener('pointerup', () => { isDraggingSpectrum = false; });
    spectrumTrack.addEventListener('pointercancel', () => { isDraggingSpectrum = false; });
  }

  // Toggles
  const wakeToggle = document.getElementById('settings-wake-toggle');
  if (wakeToggle) {
    wakeToggle.addEventListener('click', () => {
      islandSettings.heySakhi = !islandSettings.heySakhi;
      wakeToggle.classList.toggle('active', islandSettings.heySakhi);
      saveIslandSettings({ heySakhi: islandSettings.heySakhi });
    });
  }

  const sensSlider = document.getElementById('settings-sens-slider');
  const sensVal = document.getElementById('settings-sens-val');
  if (sensSlider) {
    sensSlider.addEventListener('input', (e) => {
      const v = Number(e.target.value);
      if (sensVal) sensVal.textContent = `${v}%`;
      saveIslandSettings({ sensitivity: v });
      window.sakhi?.wake?.setSensitivity?.(v);
    });
  }

  const consentReset = document.getElementById('settings-reset-consent-btn');
  if (consentReset) {
    consentReset.addEventListener('click', () => {
      saveChatState({ consentGiven: false });
      showToast('Consent reset', 'Screen-to-AI consent reset to pending');
      renderCurrentPage();
    });
  }

  const detachToggle = document.getElementById('settings-detach-toggle');
  if (detachToggle) {
    detachToggle.addEventListener('click', () => {
      islandSettings.detachChat = !islandSettings.detachChat;
      detachToggle.classList.toggle('active', islandSettings.detachChat);
      saveIslandSettings({ detachChat: islandSettings.detachChat });
    });
  }

  const collapseToggle = document.getElementById('settings-collapse-toggle');
  if (collapseToggle) {
    collapseToggle.addEventListener('click', () => {
      const enabled = !islandSettings.dismissOnOutsideClick;
      collapseToggle.classList.toggle('active', enabled);
      saveIslandSettings({ dismissOnOutsideClick: enabled });
    });
  }

  const reduceMotionToggle = document.getElementById('settings-reduce-motion-toggle');
  if (reduceMotionToggle) {
    reduceMotionToggle.addEventListener('click', () => {
      islandSettings.reduceMotion = !islandSettings.reduceMotion;
      reduceMotionToggle.classList.toggle('active', islandSettings.reduceMotion);
      saveIslandSettings({ reduceMotion: islandSettings.reduceMotion });
      document.documentElement.setAttribute('data-reduce-motion', islandSettings.reduceMotion ? 'true' : 'false');
    });
  }

  // Theme Swatches
  const swatchButtons = document.querySelectorAll('.swatch-btn');
  swatchButtons.forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const themeName = btn.getAttribute('data-theme');
      swatchButtons.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      saveIslandSettings({ theme: themeName });
      document.documentElement.setAttribute('data-aura-theme', themeName);
      document.documentElement.setAttribute('data-theme-accent', themeName);
    });
  });

  // Custom Color Picker
  const customPicker = document.getElementById('settings-custom-color-picker');
  if (customPicker) {
    customPicker.addEventListener('input', (e) => {
      const hex = e.target.value;
      document.documentElement.style.setProperty('--accent', hex);
      document.documentElement.style.setProperty('--accent-glow', `${hex}55`);
      document.documentElement.style.setProperty('--accent-tint', `${hex}28`);
      saveIslandSettings({ customAccent: hex, theme: 'custom' });
    });
  }
}

// ── Live Monitors and Slider Sync Handlers ──
function updateLiveSlidersDOM() {
  for (const slider of document.querySelectorAll('.dash-slider input')) {
    const value = state[slider.dataset.control];
    slider.value = value;
    slider.previousElementSibling.value = value + '%';
    slider.style.setProperty('--fill', value + '%');
  }
  const v = Math.max(0, Math.min(100, Math.round(state.volume ?? 72)));
  const b = Math.max(0, Math.min(100, Math.round(state.brightness ?? 86)));
  const isMuted = Boolean(state.isMuted || v === 0);

  syncGlassBubbleDOM(document.getElementById('home-vol-capsule'), v, isMuted);
  syncGlassBubbleDOM(document.getElementById('home-bright-capsule'), b, false);
}

// ── SAKHI Template (640 x 268) ──
function renderSakhi() {
  const isListening = state.mascotState === 'listening' || state.voiceActive;

  return `
    <div class="sakhi-pane">
      <!-- Mascot Block (46px) -->
      <div class="sakhi-mascot-block">
        <div class="sakhi-hero-mascot mascot-state--${state.mascotState}">
          ${renderPixelFace(42, state.mascotState, 'pf-hero')}
        </div>
      </div>

      <!-- Mini Chat Conversation Area / Live Voice Agent Area -->
      <div class="sakhi-chat-area" id="sakhi-chat-area">
        ${isListening ? `
          <div class="sakhi-voice-agent-pane">
            <div class="voice-wave-container">
              <span class="voice-bar voice-bar--1"></span>
              <span class="voice-bar voice-bar--2"></span>
              <span class="voice-bar voice-bar--3"></span>
              <span class="voice-bar voice-bar--4"></span>
              <span class="voice-bar voice-bar--5"></span>
              <span class="voice-bar voice-bar--6"></span>
              <span class="voice-bar voice-bar--7"></span>
            </div>
            <div class="voice-status-tag">
              <span class="voice-pulse-dot"></span>
              <span>LIVE VOICE AGENT</span>
            </div>
            <p class="voice-transcript-text" id="sakhi-voice-transcript">
              ${state.liveTranscript || "Listening... Speak naturally to Sakhi"}
            </p>
          </div>
        ` : `
          <div class="sakhi-chat-bubble">
            <div class="sakhi-chat-bubble-top">
              <span class="sakhi-chat-badge">SAKHI AI</span>
              <span class="sakhi-chat-indicator"></span>
            </div>
            <p class="sakhi-chat-text" id="sakhi-chat-msg">
              ${state.latestText || "How can I help you today? Ask me anything, or type a request to control your PC."}
            </p>
          </div>
        `}
      </div>

      <!-- Ask Bar (44px) -->
      <div class="ask-bar-wrap">
        <div class="ask-bar">
          <button class="ask-bar-btn" id="ask-attach-btn" aria-label="Attach file or screenshot" title="Attach file or screenshot">
            ${icon('plus', { size: 16 })}
          </button>
          <input type="text" class="ask-bar-input" id="ask-input" placeholder="Ask Sakhi or type a command…" autocomplete="off" />
          <button class="ask-bar-btn ${isListening ? 'active-voice' : ''}" id="ask-mic-btn" aria-label="Voice input" title="Voice input">
            ${icon('mic', { size: 16 })}
          </button>
          <button class="ask-bar-btn" id="ask-wave-btn" aria-label="Audio waveform" title="Voice Waveform">
            ${icon('waveform', { size: 16 })}
          </button>
          <button class="ask-bar-btn ask-bar-close" id="ask-close-btn" aria-label="Clear input">
            ${icon('close', { size: 14 })}
          </button>
        </div>

        <!-- Attach Dropdown -->
        <div class="attach-menu" id="attach-menu">
          <div class="attach-menu-item" data-attach="screen">${icon('camera', { size: 16 })} Screenshot</div>
          <div class="attach-menu-item" data-attach="clipboard">${icon('clipboard', { size: 16 })} Clipboard Text</div>
        </div>
      </div>

      <!-- Drawer Panel -->
      <div class="drawer-container ${state.activeDrawer ? 'open' : ''}" id="sakhi-drawer">
        <div class="drawer-header">
          <span id="drawer-title">Results</span>
          <button class="chip-btn" id="drawer-close-btn" style="height:22px;padding:0 6px;">✕</button>
        </div>
        <div class="drawer-body" id="drawer-body"></div>
        <div class="drawer-actions" id="drawer-actions"></div>
      </div>
    </div>
  `;
}

function attachSakhiEvents() {
  const askInput = document.getElementById('ask-input');
  const closeBtn = document.getElementById('ask-close-btn');
  const attachBtn = document.getElementById('ask-attach-btn');
  const attachMenu = document.getElementById('attach-menu');
  const micBtn = document.getElementById('ask-mic-btn');
  const waveBtn = document.getElementById('ask-wave-btn');

  if (askInput) {
    askInput.addEventListener('input', () => {
      if (askInput.value.length > 0) {
        closeBtn?.classList.add('visible');
      } else {
        closeBtn?.classList.remove('visible');
      }
    });

    askInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && askInput.value.trim()) {
        const query = askInput.value.trim();
        askInput.value = '';
        closeBtn?.classList.remove('visible');
        handleAskQuery(query);
      }
    });
  }

  if (closeBtn) {
    closeBtn.addEventListener('click', () => {
      if (askInput) {
        askInput.value = '';
        closeBtn.classList.remove('visible');
        askInput.focus();
      }
    });
  }

  if (attachBtn && attachMenu) {
    attachBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      attachMenu.classList.toggle('open');
    });

    document.querySelectorAll('.attach-menu-item').forEach(item => {
      item.addEventListener('click', () => {
        const type = item.getAttribute('data-attach');
        attachMenu.classList.remove('open');
        if (type === 'file') {
          state.activeFile = { name: 'annual_report.pdf', size: 1450000, kind: 'pdf' };
          go('drop');
        } else if (type === 'screen') {
          triggerAction('read-screen');
        } else if (type === 'clipboard') {
          go('clipboard');
        }
      });
    });
  }

  const toggleVoiceMode = () => {
    state.mascotState = state.mascotState === 'listening' ? 'idle' : 'listening';
    state.voiceActive = state.mascotState === 'listening';
    if (state.voiceActive) {
      state.liveTranscript = 'Listening... Speak your command to Sakhi';
    }
    renderCurrentPage();
  };

  if (micBtn) {
    micBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleVoiceMode();
    });
  }

  if (waveBtn) {
    waveBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleVoiceMode();
    });
  }

  const drawerCloseBtn = document.getElementById('drawer-close-btn');
  if (drawerCloseBtn) {
    drawerCloseBtn.addEventListener('click', () => closeDrawer());
  }
}

// ── The 12 Action Handlers (SPEC B5) ──
export async function triggerAction(actionId, btnEl = null) {
  console.log(`[Action Triggered] ${actionId}`);
  if (btnEl) triggerSuccessMorph(btnEl);

  switch (actionId) {
    case 'read-screen':
    case 'watch-screen': {
      await executeAction('read-screen');
      break;
    }

    case 'screenshot': {
      await executeAction('screenshot');
      break;
    }

    case 'record-screen': {
      await executeAction('record-screen');
      break;
    }

    case 'clipboard': {
      go('clipboard');
      break;
    }

    case 'laptop-health': {
      const stats = await window.sakhi?.sys?.health() || { battery: { percent: 88 }, cpu: 18, ram: 44, disk: 52 };
      openDrawer('stats', `
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;font-family:var(--font-display);">
          <div>Battery: <b>${stats.battery?.percent}%</b> (Healthy)</div>
          <div>CPU Load: <b>${stats.cpu}%</b></div>
          <div>RAM Usage: <b>${stats.ram}%</b></div>
          <div>Disk: <b>${stats.disk}%</b></div>
        </div>
      `);
      setupDrawerActions([
        { label: 'Refresh', icon: 'activity', fn: () => triggerAction('laptop-health') },
        { label: 'Close', icon: 'close', fn: closeDrawer }
      ]);
      break;
    }

    case 'show-desktop': {
      await executeAction('show-desktop');
      break;
    }

    case 'play-pause': {
      state.mediaPlaying = !state.mediaPlaying;
      window.sakhi?.sys?.playPause();
      renderCurrentPage();
      break;
    }

    case 'lock-pc': {
      await executeAction('lock-pc');
      break;
    }

    case 'away-mode': {
      await executeAction('away-mode');
      break;
    }

    case 'security': {
      state.securityMode = !state.securityMode;
      window.sakhi?.mode?.security(state.securityMode);
      renderCurrentPage();
      break;
    }

    case 'open-sakhi': {
      go('sakhi');
      break;
    }
  }
}

function triggerSuccessMorph(btn) {
  const orig = btn.innerHTML;
  btn.classList.add('is-success');
  btn.innerHTML = icon('check', { size: 18 });
  setTimeout(() => {
    btn.classList.remove('is-success');
    btn.innerHTML = orig;
  }, 1000);
}

function setupDrawerActions(actions = []) {
  const actionsEl = document.getElementById('drawer-actions');
  if (!actionsEl) return;
  actionsEl.innerHTML = actions.map((act, i) => `
    <button class="chip-btn" data-act-idx="${i}">
      ${icon(act.icon, { size: 14 })} ${act.label}
    </button>
  `).join('');

  actions.forEach((act, i) => {
    const btn = actionsEl.querySelector(`[data-act-idx="${i}"]`);
    if (btn) btn.addEventListener('click', act.fn);
  });
}

function handleAskQuery(query) {
  for (const [regex, actionId] of INTENTS) {
    if (regex.test(query)) {
      if (actionId === 'read-file') {
        if (!state.activeFile) {
          state.activeFile = { name: 'document.pdf', size: 1200000, kind: 'pdf' };
        }
        go('drop');
        return;
      }
      triggerAction(actionId);
      return;
    }
  }

  // Cloud chat fallback
  state.mascotState = 'thinking';
  renderCurrentPage();
  setTimeout(() => {
    state.mascotState = 'idle';
    openDrawer('text', `<div><b>Sakhi:</b> I processed your request "${query}".</div>`);
  }, 800);
}

// File Helper for Drop & Tray Icons
function getFileKindInfo(fileName = '', kind = '') {
  const ext = (fileName.split('.').pop() || kind || '').toLowerCase();
  if (ext === 'pdf') {
    return { kind: 'pdf', label: 'PDF', icon: 'file-text' };
  }
  if (['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp', 'bmp'].includes(ext) || kind === 'image') {
    return { kind: 'image', label: ext.toUpperCase().slice(0, 4), icon: 'camera' };
  }
  if (['mp3', 'wav', 'flac', 'aac', 'm4a', 'ogg'].includes(ext) || kind === 'audio') {
    return { kind: 'audio', label: ext.toUpperCase().slice(0, 4), icon: 'music' };
  }
  if (['doc', 'docx', 'txt', 'md', 'json', 'csv', 'js', 'ts'].includes(ext) || kind === 'doc') {
    return { kind: 'doc', label: ext.toUpperCase().slice(0, 4), icon: 'notes' };
  }
  return { kind: 'doc', label: ext.toUpperCase().slice(0, 4) || 'FILE', icon: 'tray' };
}

// ── DROP Page Template (560 x 264) ──
function renderFilePreview(file) {
  if (!file.text) return 'Select Extract to preview the file.';
  if (!/\.pdf$/i.test(file.name)) return escCal(file.text);
  return file.text.split(/\n(?=\[Page \d+ of \d+)/).map(page => {
    const lines = page.trim().split('\n');
    const label = /^\[Page \d+ of \d+[^\]]*\]$/.test(lines[0]) ? lines.shift().slice(1, -1) : '';
    return `<section class="reader-page">${label ? `<h3>${escCal(label)}</h3>` : ''}${lines.join('\n').split(/\n\s*\n/).map(block => `<p>${escCal(block)}</p>`).join('')}</section>`;
  }).join('');
}

function renderDropPage() {
  const f = state.activeFile || { name: 'annual_report.pdf', size: 1258291, kind: 'pdf' };
  const sizeKb = Math.round(f.size / 1024);
  const sizeStr = sizeKb > 1024 ? `${(sizeKb / 1024).toFixed(1)} MB` : `${sizeKb} KB`;
  const kindInfo = getFileKindInfo(f.name, f.kind);
  const name = escCal(f.name);

  return `
    <div class="drop-compact-container">
      <!-- Small, Sleek File Card -->
      <div class="drop-card-compact" title="${escCal(f.path || f.name)}">
        <div class="drop-card-compact-left">
          <div class="drop-mini-badge" data-kind="${kindInfo.kind}">
            ${kindInfo.label}
          </div>
          <div class="drop-card-meta">
            <div class="drop-card-title" title="${name}">${name}</div>
            <div class="drop-card-sub"><span class="drop-card-type">${kindInfo.label}</span> • ${sizeStr}</div>
          </div>
        </div>
        <div class="drop-card-actions">
          <button class="chip-btn" id="chip-extract">Extract text</button><button class="chip-btn" id="chip-analyze">Analyze with Sakhi</button>
          <button class="chip-btn" id="chip-speak" aria-label="Read aloud">${icon('volume-2', { size: 12 })}</button>
          <button class="chip-btn" id="chip-copy" aria-label="Copy extracted text">${icon('copy', { size: 12 })}</button>
          <button class="chip-btn" id="chip-tray" aria-label="Add to file tray">${icon('folder', { size: 12 })}</button>
        </div>
      </div>

      <!-- Modern Document Paper Reader -->
      <div class="drop-doc-paper">
        <div class="drop-doc-header">
          <span>Document preview</span>

        </div>
        <div class="drop-doc-text" id="drop-preview-text">${renderFilePreview(f)}</div>
        <div class="drop-doc-footer">
          <span>Read locally</span>
          <span>Esc to exit</span>
        </div>
      </div>
    </div>
  `;
}

async function readDroppedFile(file = state.activeFile) {
  if (!file?.path) throw new Error('Drop a file on the Island so I can read it.');
  if (file.text) return file.text;
  const result = await window.sakhi?.file?.extract?.(file.path);
  const text = String(result?.text || '').trim();
  if (!text) throw new Error(result?.error || 'No readable text found in this file.');
  file.extractionNotice = result.notice;
  file.text = text;
  return text;
}

function attachDropEvents() {
  const file = state.activeFile;
  const preview = document.getElementById('drop-preview-text');
  const processFile = async analyze => {
    if (!preview) return;
    preview.innerHTML = `<div class="doc-processing" role="status"><span class="doc-sparks" aria-hidden="true">${Array.from({length:12},(_,i)=>`<i style="--i:${i}"></i>`).join('')}</span><strong>Processing</strong><small>Extracting document text locally…</small></div>`;
    const actions = preview.closest('.drop-compact-container').querySelectorAll('.chip-btn');
    actions.forEach(b => b.disabled = true);
    try {
      const text = await readDroppedFile(file);
      if (file !== state.activeFile || !preview.isConnected) return;
      if (analyze) openSideChatPanel({documentQuestion:{prompt:'Analyze '+file.name+' and summarize its key points.',text:text.slice(0,64000)}});
      preview.innerHTML = renderFilePreview(file);
      if (file.extractionNotice) preview.append(document.createTextNode(file.extractionNotice));
    } catch (err) {
      preview.textContent = err.message;
    } finally { actions.forEach(b => b.disabled = false); }
  };
  document.getElementById('chip-extract')?.addEventListener('click', () => processFile(false));
  document.getElementById('chip-analyze')?.addEventListener('click', () => processFile(true));
  document.getElementById('chip-speak')?.addEventListener('click', async () => {
    try {
      const text = await readDroppedFile(file);
      window.__sakhiSpeakText?.(text, { force: true, preferLocalVoice: true });
    } catch (err) {
      showToast('Read file', err.message);
    }
  });
  document.getElementById('chip-copy')?.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(await readDroppedFile(file));
      showToast('File text copied');
    } catch (err) {
      showToast('Copy file text', err.message);
    }
  });
  document.getElementById('chip-tray')?.addEventListener('click', () => {
    addTrayFile(file);
    go('tray');
  });
}

function addTrayFile(file) {
  if (file?.path && !state.trayFiles.some(entry => entry.path === file.path)) {
    state.trayFiles.push({ path: file.path, name: file.name });
  }
}

function attachFileTray() {
  const tray = contentEl.querySelector('.file-tray');
  if (!state.trayFiles.length) {
    tray.textContent = 'Drop files here';
    return;
  }
  for (const file of state.trayFiles) {
    const entry = document.createElement('div');
    entry.className = 'file-tray-entry glass-inset';
    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'file-tray-file';
    open.textContent = file.name;
    open.title = file.name;
    open.draggable = true;
    open.onclick = () => { void window.sakhi?.file?.open?.(file.path); };
    open.ondragstart = event => {
      if (!window.sakhi?.isElectron) return;
      event.preventDefault();
      window.sakhi.file.startDrag(file.path);
    };
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'file-tray-remove';
    remove.setAttribute('aria-label', `Remove ${file.name}`);
    remove.innerHTML = icon('x', { size: 14 });
    remove.onclick = () => {
      state.trayFiles = state.trayFiles.filter(entry => entry !== file);
      renderCurrentPage();
    };
    entry.append(open, remove);
    tray.append(entry);
  }
}

function getTrackLyric(pos) {
  const lyrics = Array.isArray(state.activeLyrics) ? state.activeLyrics : [];
  if (!lyrics.length) return '';
  let line = lyrics[0]?.s || '';
  for (const item of lyrics) {
    if (pos >= item.t) line = item.s;
    else break;
  }
  return line;
}

// ── MINI MUSIC Template (Prompt v4 Section 6 & 8: 460 x 232, r: 32) ──
function renderMiniMusic() {
  const track = state.currentTrack;
  const isPlaying = state.mediaPlaying;
  const isYouTube = (track.source || '').toLowerCase().includes('youtube') || (track.app || '').toLowerCase().includes('youtube');
  const duration = track.duration || 152;
  const pos = track.pos || 48;
  const pct = Math.min(100, Math.max(0, (pos / duration) * 100));

  const formatMss = (s) => {
    const mins = Math.floor(s / 60);
    const secs = String(Math.floor(s % 60)).padStart(2, '0');
    return `${mins}:${secs}`;
  };

  const elapsedStr = formatMss(pos);
  const totalStr = formatMss(duration);
  const currentLyric = getTrackLyric(pos);
  const nextLyric = getTrackLyric(pos + 5);

  return `
    <div class="mini-music-page" data-hit="true">
      <!-- Top Row: 32px back button, Centre source pill, 32px heart toggle + 32px close -->
      <div class="mini-m-nav">
        <button class="mini-m-nav-btn" id="mini-music-back-btn" title="Back to Home" aria-label="Back">
          ${icon('chevron-left', { size: 16 })}
        </button>
        <div class="mini-m-source-pill">
          <span class="mini-m-source-dot ${isYouTube ? 'youtube' : 'spotify'}">●</span>
          <span>${isYouTube ? 'YouTube Music' : 'Spotify'}</span>
        </div>
        <div class="mini-m-nav-right">
          <button class="mini-m-nav-btn ${state.trackLiked ? 'liked' : ''}" id="mini-music-heart-btn" title="Favorite" aria-label="Favorite">
            ${icon('heart', { size: 15, fill: state.trackLiked ? 'var(--accent)' : 'none' })}
          </button>
          <button class="mini-m-nav-btn" id="mini-music-close-btn" title="Close" aria-label="Close">
            ${icon('x', { size: 16 })}
          </button>
        </div>
      </div>

      <!-- Info Row: 72px art (r18) + Track Title (20/600) / Artist (14/500) + 5-bar EQ -->
      <div class="mini-m-hero">
        <div class="mini-m-art-wrap" id="mini-art-trigger" title="Click to view full lyrics">
          <img class="mini-m-art-img" src="${track.art || track.albumArt || ''}" alt="${track.title} Cover" />
        </div>
        <div class="mini-m-meta">
          <span class="mini-m-title-text">${track.title}</span>
          <span class="mini-m-artist-text">${track.artist}</span>
        </div>
        <div class="mini-m-eq" title="Visualizer" aria-label="Visualizer">
          <span class="eq-bar ${isPlaying ? 'anim' : ''}"></span>
          <span class="eq-bar ${isPlaying ? 'anim' : ''}"></span>
          <span class="eq-bar ${isPlaying ? 'anim' : ''}"></span>
          <span class="eq-bar ${isPlaying ? 'anim' : ''}"></span>
          <span class="eq-bar ${isPlaying ? 'anim' : ''}"></span>
        </div>
      </div>

      <!-- Lyric Strip: Plain active line with ♪ in accent, next line in secondary -->
      <div class="mini-m-lyric-strip" id="mini-lyric-display" title="Lyrics (Click to expand)">
        <div class="mini-lyric-active">
          <span class="lyric-note">♪</span>
          <span class="lyric-current">${currentLyric || 'Playing music'}</span>
        </div>
        ${nextLyric && nextLyric !== currentLyric ? `<div class="mini-lyric-next">${nextLyric}</div>` : ''}
      </div>

      <!-- Seek Row: WaveTimeline ribbon track (3px) + 14px thumb + 12px tabular times -->
      <div class="mini-m-seek-row">
        <span class="mini-seek-time">${elapsedStr}</span>
        <div class="mini-seek-track-wrap" id="mini-track-slider" role="slider" aria-label="Seek track" aria-valuemin="0" aria-valuemax="${duration}" aria-valuenow="${pos}">
          <div class="mini-seek-bg"></div>
          <div class="mini-seek-fill" style="width: ${pct.toFixed(2)}%;"></div>
          <div class="mini-seek-thumb" style="left: ${pct.toFixed(2)}%;"></div>
        </div>
        <span class="mini-seek-time right">${totalStr}</span>
      </div>

      <!-- Controls Row: shuffle (36px) · prev (40px) · Play/Pause (56px white) · next (40px) · repeat (36px) -->
      <div class="mini-m-controls-row">
        <button class="mini-ctrl-neutral sm ${state.shuffle ? 'active' : ''}" id="mini-shuffle-btn" title="Shuffle" aria-label="Shuffle">
          ${icon('shuffle', { size: 16 })}
        </button>
        <button class="mini-ctrl-neutral md" id="mini-prev-btn" title="Previous track" aria-label="Previous">
          ${icon('prev', { size: 18 })}
        </button>
        <button class="mini-play-hero-btn" id="mini-play-btn" title="${isPlaying ? 'Pause' : 'Play'}" aria-label="${isPlaying ? 'Pause' : 'Play'}">
          ${isPlaying ? icon('pause', { size: 22, fill: '#000000' }) : icon('play', { size: 22, fill: '#000000' })}
        </button>
        <button class="mini-ctrl-neutral md" id="mini-next-btn" title="Next track" aria-label="Next">
          ${icon('next', { size: 18 })}
        </button>
        <button class="mini-ctrl-neutral sm ${state.repeat ? 'active' : ''}" id="mini-repeat-btn" title="Repeat" aria-label="Repeat">
          ${icon('repeat', { size: 16 })}
        </button>
      </div>
    </div>
  `;
}

function attachMiniMusicEvents() {
  const backBtn = document.getElementById('mini-music-back-btn');
  if (backBtn) {
    backBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      go('home');
    });
  }

  const closeBtn = document.getElementById('mini-music-close-btn');
  if (closeBtn) {
    closeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      go('idle');
    });
  }

  const heartBtn = document.getElementById('mini-music-heart-btn');
  if (heartBtn) {
    heartBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      state.trackLiked = !state.trackLiked;
      heartBtn.classList.toggle('liked', state.trackLiked);
      heartBtn.innerHTML = icon('heart', { size: 15, fill: state.trackLiked ? 'var(--accent)' : 'none' });
    });
  }

  const shuffleBtn = document.getElementById('mini-shuffle-btn');
  if (shuffleBtn) {
    shuffleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      state.shuffle = !state.shuffle;
      shuffleBtn.classList.toggle('active', state.shuffle);
    });
  }

  const repeatBtn = document.getElementById('mini-repeat-btn');
  if (repeatBtn) {
    repeatBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      state.repeat = !state.repeat;
      repeatBtn.classList.toggle('active', state.repeat);
    });
  }

  const artTrigger = document.getElementById('mini-art-trigger');
  if (artTrigger) {
    artTrigger.addEventListener('click', (e) => {
      e.stopPropagation();
      go('lyrics-view');
    });
  }

  const lyricTrigger = document.getElementById('mini-lyric-display');
  if (lyricTrigger) {
    lyricTrigger.addEventListener('click', (e) => {
      e.stopPropagation();
      go('lyrics-view');
    });
  }

  const prevBtn = document.getElementById('mini-prev-btn');
  if (prevBtn) {
    prevBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      window.sakhi?.mediaPrev?.();
    });
  }

  const nextBtn = document.getElementById('mini-next-btn');
  if (nextBtn) {
    nextBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      window.sakhi?.mediaNext?.();
    });
  }

  const playBtn = document.getElementById('mini-play-btn');
  if (playBtn) {
    playBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      state.mediaPlaying = !state.mediaPlaying;
      window.sakhi?.mediaToggle?.();
      playBtn.innerHTML = state.mediaPlaying
        ? icon('pause', { size: 22, fill: '#000000' })
        : icon('play', { size: 22, fill: '#000000' });
      playBtn.setAttribute('aria-label', state.mediaPlaying ? 'Pause' : 'Play');
      document.querySelectorAll('.eq-bar').forEach(bar => {
        bar.classList.toggle('anim', state.mediaPlaying);
      });
    });
  }

  // Seek scrub slider
  const slider = document.getElementById('mini-track-slider');
  if (slider) {
    slider.addEventListener('click', (e) => {
      e.stopPropagation();
      const rect = slider.getBoundingClientRect();
      const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      const newPos = Math.round(pct * (state.currentTrack.duration || 152));
      state.currentTrack.pos = newPos;
      window.sakhi?.mediaSeek?.(newPos);
      renderCurrentPage();
    });
  }
}

function updateMiniTrackUI() {
  const duration = state.currentTrack.duration || 152;
  const pos = state.currentTrack.pos || 0;
  const pct = Math.min(100, Math.max(0, (pos / duration) * 100));

  const formatMss = (s) => {
    const mins = Math.floor(s / 60);
    const secs = String(Math.floor(s % 60)).padStart(2, '0');
    return `${mins}:${secs}`;
  };

  const elapsedEl = document.getElementById('mini-time-elapsed');
  if (elapsedEl) elapsedEl.textContent = formatMss(pos);

  const fillEl = document.getElementById('mini-track-fill');
  if (fillEl) fillEl.style.width = `${pct.toFixed(2)}%`;

  const thumbEl = document.getElementById('mini-track-thumb');
  if (thumbEl) thumbEl.style.left = `${pct.toFixed(2)}%`;

  const lyricTextEl = document.getElementById('mini-lyric-text');
  if (lyricTextEl) {
    lyricTextEl.textContent = getTrackLyric(pos);
  }
}

// ── LYRICS VIEW Template (SPEC-v5 3.5: 520 x 236, r: 32) ──
function renderLyricsView() {
  const track = state.currentTrack;
  const isPlaying = state.mediaPlaying;
  const { timeStr } = getFormattedDateV5();

  return `
    <div class="lyrics-view-pane">
      <!-- Tabs (34px) -->
      <div class="lyrics-view-tabs">
        <button class="music-back-btn" id="lyrics-back-home-btn" title="Back to Home" style="margin-right:8px;">
          ${icon('arrow-left', { size: 14 })}
          <span>Home</span>
        </button>
        <div class="dock-v5-nav">
          <button class="dock-v5-btn active" data-nav="music" aria-label="Music">${icon('music', { size: 18 })}</button>
          <button class="dock-v5-btn" data-nav="settings" aria-label="Settings">${icon('gear', { size: 18 })}</button>
          <button class="dock-v5-btn" data-nav="focus" aria-label="Focus">${icon('focus', { size: 18 })}</button>
          <button class="dock-v5-btn" data-nav="clipboard" aria-label="Clipboard">${icon('clipboard', { size: 18 })}</button>
          <button class="dock-v5-btn" data-nav="sakhi" aria-label="Sakhi">${icon('sakhi', { size: 18 })}</button>
        </div>
        <div class="hdr-right" style="gap:10px;">
          <button class="music-close-btn" id="lyrics-close-idle-btn" title="Close Island">
            ${icon('close', { size: 12 })}
          </button>
        </div>
      </div>

      <!-- Body: 2 Columns (h170) -->
      <div class="lyrics-view-body">
        <!-- Left Column -->
        <div class="lyrics-column-left">
          <div class="lyrics-top-meta">
            <img class="lyrics-art-84" id="lyrics-art-back" src="${track.art || ''}" alt="Cover" title="Click to collapse" />
            <div class="mini-track-info">
              <span class="mini-track-title" style="font-size:15px;">${track.title}</span>
              <span class="mini-track-artist" style="font-size:12px;">${track.artist}</span>
              <div class="hero-source-badge" style="position:static;margin-top:4px;">
                <span class="hero-dot"></span>
                <span>${track.source}</span>
              </div>
            </div>
          </div>

          <!-- Wave Ribbon & Seek -->
          <div id="lyrics-wave-container" style="height:28px;"></div>

          <!-- Controls -->
          <div style="display:flex;align-items:center;justify-content:center;gap:20px;">
            <button class="mini-ctrl-btn" id="lyrics-prev-btn" aria-label="Previous">${icon('prev', { size: 16 })}</button>
            <button class="play-btn-circle" id="lyrics-play-btn" style="width:32px;height:32px;" aria-label="${isPlaying ? 'Pause' : 'Play'}">
              ${isPlaying ? icon('pause', { size: 16 }) : icon('play', { size: 16, fill: '#000' })}
            </button>
            <button class="mini-ctrl-btn" id="lyrics-next-btn" aria-label="Next">${icon('next', { size: 16 })}</button>
          </div>

          <!-- Search -->
          <input type="text" class="lyrics-search-input" id="lyrics-search-input" placeholder="Search in ${track.source}…" />
        </div>

        <!-- Right Column: Synced Lyrics with Mask -->
        <div class="lyrics-column-right" id="lyrics-scroll-col">
          ${renderLyricsColumnLines(track.pos || 48)}
        </div>
      </div>
    </div>
  `;
}

function renderLyricsColumnLines(pos) {
  const lyrics = (state.activeLyrics && state.activeLyrics.length) ? state.activeLyrics : [
    { t: 0, s: "Watched it find the current," },
    { t: 14, s: "watched it go" },
    { t: 28, s: "Paper boats, carry what" },
    { t: 48, s: "I couldn't say" },
    { t: 65, s: "Over the grey and out" },
    { t: 80, s: "across the bay" }
  ];
  let activeIdx = 0;
  for (let i = 0; i < lyrics.length; i++) {
    if (pos >= lyrics[i].t) activeIdx = i;
    else break;
  }
  return lyrics.map((line, idx) => {
    const isAct = idx === activeIdx;
    return `<div class="${isAct ? 'lyric-line-active' : 'lyric-line-dim'}">${line.s}</div>`;
  }).join('');
}

function attachLyricsViewEvents() {
  const backBtn = document.getElementById('lyrics-back-home-btn');
  if (backBtn) {
    backBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      go('home');
    });
  }

  const closeBtn = document.getElementById('lyrics-close-idle-btn');
  if (closeBtn) {
    closeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      go('idle');
    });
  }

  const artBack = document.getElementById('lyrics-art-back');
  if (artBack) artBack.addEventListener('click', () => go('music'));

  document.querySelectorAll('.lyrics-view-tabs .dock-v5-btn[data-nav]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const p = btn.getAttribute('data-nav');
      if (p) {
        if (p === 'notes') go('clipboard');
        else if (p === 'mirror') go('quick');
        else if (p === 'mobile') openPhoneSettings();
        else if (p === 'music') go('music');
        else go(p);
      }
    });
  });

  const playBtn = document.getElementById('lyrics-play-btn');
  if (playBtn) {
    playBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      state.mediaPlaying = !state.mediaPlaying;
      if (window.sakhi?.mediaToggle) window.sakhi.mediaToggle();
      playBtn.innerHTML = state.mediaPlaying ? icon('pause', { size: 16 }) : icon('play', { size: 16, fill: '#000' });
      playBtn.setAttribute('aria-label', state.mediaPlaying ? 'Pause' : 'Play');
      if (state.lyricsTimeline) {
        state.lyricsTimeline.set({
          pos: state.currentTrack.pos,
          dur: state.currentTrack.duration,
          playing: state.mediaPlaying
        });
      }
    });
  }

  const prevBtn = document.getElementById('lyrics-prev-btn');
  if (prevBtn) {
    prevBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (window.sakhi?.mediaPrev) window.sakhi.mediaPrev();
    });
  }

  const nextBtn = document.getElementById('lyrics-next-btn');
  if (nextBtn) {
    nextBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (window.sakhi?.mediaNext) window.sakhi.mediaNext();
    });
  }

  const waveContainer = document.getElementById('lyrics-wave-container');
  if (waveContainer) {
    waveContainer.innerHTML = `
      <div class="wt" id="lyrics-wt" data-playing="${state.mediaPlaying}">
        <div class="wt-ribbon">
          <div class="wave w1"><svg></svg></div>
          <div class="wave w2"><svg></svg></div>
        </div>
        <div class="wt-row">
          <span class="t0">1:04</span>
          <div class="wt-track">
            <div class="wt-fill"></div>
            <div class="wt-thumb"></div>
          </div>
          <span class="t1">-2:11</span>
        </div>
      </div>
    `;
    const wtEl = document.getElementById('lyrics-wt');
    if (wtEl) {
      state.lyricsTimeline = new WaveTimeline(wtEl, {
        onSeek: (pos) => {
          state.currentTrack.pos = pos;
          if (window.sakhi?.mediaSeek) window.sakhi.mediaSeek(pos);
        }
      });
      state.lyricsTimeline.set({
        pos: state.currentTrack.pos,
        dur: state.currentTrack.duration,
        playing: state.mediaPlaying
      });
    }
  }

  const searchInput = document.getElementById('lyrics-search-input');
  if (searchInput) {
    searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const q = searchInput.value.trim();
        if (q && window.sakhi?.openExternal) {
          window.sakhi.openExternal(`spotify:search:${encodeURIComponent(q)}`);
        }
      }
    });
  }
}

// Fallback renderMusic to renderMiniMusic
function renderMusic() {
  return renderMiniMusic();
}

function attachMusicEvents() {
  attachMiniMusicEvents();
}

// ── CLIPBOARD Template (560 x 300) ──
function renderClipboard() {
  return `
    <div class="clip-pane">
      <div class="clip-search">
        ${icon('search', { size: 16 })}
        <input type="text" id="clip-search-input" placeholder="Search clipboard history…" />
      </div>

      <div class="clip-list" id="clip-list">
        <div class="clip-row">
          <span class="clip-row-text">https://github.com/sakhi-ai/sakhi-desktop</span>
          <div style="display:flex;gap:4px;">
            <button class="chip-btn" style="height:24px;padding:0 6px;">${icon('pin', { size: 12 })}</button>
            <button class="chip-btn" style="height:24px;padding:0 6px;">${icon('copy', { size: 12 })}</button>
          </div>
        </div>
        <div class="clip-row">
          <span class="clip-row-text">npm run dev:web</span>
          <div style="display:flex;gap:4px;">
            <button class="chip-btn" style="height:24px;padding:0 6px;">${icon('pin', { size: 12 })}</button>
            <button class="chip-btn" style="height:24px;padding:0 6px;">${icon('copy', { size: 12 })}</button>
          </div>
        </div>
        <div class="clip-row">
          <span class="clip-row-text">export function spring({ stiffness = 180, damping = 24 })</span>
          <div style="display:flex;gap:4px;">
            <button class="chip-btn" style="height:24px;padding:0 6px;">${icon('pin', { size: 12 })}</button>
            <button class="chip-btn" style="height:24px;padding:0 6px;">${icon('copy', { size: 12 })}</button>
          </div>
        </div>
      </div>

      <div class="clip-footer">
        <button class="chip-btn" style="background:transparent;border:none;">Clear all</button>
        <span>50 items cached locally</span>
        <button class="chip-btn" style="background:transparent;border:none;">Pause</button>
      </div>
    </div>
  `;
}

function attachClipboardEvents() {
  const searchInput = document.getElementById('clip-search-input');
  searchInput?.addEventListener('input', () => {
    const q = searchInput.value.toLowerCase();
    document.querySelectorAll('.clip-row').forEach(row => {
      const t = row.querySelector('.clip-row-text')?.textContent?.toLowerCase() || '';
      row.style.display = t.includes(q) ? 'flex' : 'none';
    });
  });
}

// ── Focus Timer Controller & Functions ──
export function formatFocusTime(sec) {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

export function toggleFocusTimer() {
  if (state.focus.running) {
    if (state.focus.timer) {
      clearInterval(state.focus.timer);
      state.focus.timer = null;
    }
    state.focus.running = false;
  } else {
    state.focus.running = true;
    if (state.focus.remaining <= 0) {
      state.focus.remaining = state.focus.duration;
    }
    state.focus.timer = setInterval(() => {
      state.focus.remaining--;
      if (state.focus.remaining <= 0) {
        state.focus.remaining = 0;
        state.focus.running = false;
        clearInterval(state.focus.timer);
        state.focus.timer = null;
        try {
          if (window.sakhi?.widgetChat) window.sakhi.widgetChat('Focus session completed! Great job.');
        } catch {}
      }
      updateFocusUI();
    }, 1000);
  }
  updateFocusUI();
}

export function resetFocusTimer() {
  if (state.focus.timer) {
    clearInterval(state.focus.timer);
    state.focus.timer = null;
  }
  state.focus.running = false;
  state.focus.remaining = state.focus.duration;
  updateFocusUI();
}

export function setFocusPreset(mins) {
  if (state.focus.timer) {
    clearInterval(state.focus.timer);
    state.focus.timer = null;
  }
  state.focus.running = false;
  state.focus.preset = mins;
  state.focus.duration = mins * 60;
  state.focus.remaining = mins * 60;
  updateFocusUI();
}

function updateFocusUI() {
  const timeStr = formatFocusTime(state.focus.remaining);
  const statusStr = state.focus.running ? 'In progress' : (state.focus.remaining === 0 ? 'Cycle Complete' : 'Deep Work');
  const progressRatio = state.focus.duration > 0 ? (1 - state.focus.remaining / state.focus.duration) : 0;
  const strokeOffset = (301.6 * (1 - progressRatio)).toFixed(1);

  const bigClock = document.getElementById('focus-time-display');
  if (bigClock) bigClock.textContent = timeStr;

  const statusBadge = document.getElementById('focus-status-label');
  if (statusBadge) statusBadge.textContent = statusStr;

  const dialCircle = document.getElementById('focus-dial-circle');
  if (dialCircle) dialCircle.style.strokeDashoffset = strokeOffset;

  // Liquid bubble circle animation (grows when time increases, shrinks to zero as time depletes)
  const bubble = document.getElementById('focus-bubble-liquid');
  if (bubble) {
    const bubbleRatio = state.focus.duration > 0 ? (state.focus.remaining / state.focus.duration) : 0;
    const bubbleScale = Math.max(0, Math.min(1, bubbleRatio));
    bubble.style.transform = `scale(${bubbleScale.toFixed(3)})`;
    bubble.style.opacity = (0.2 + 0.8 * bubbleScale).toFixed(2);
  }

  // Update segmented meter bars
  const meter = document.getElementById('focus-segmented-meter');
  if (meter) {
    const remainingBars = Math.round((1 - progressRatio) * 24);
    meter.querySelectorAll('.focus-seg-bar').forEach((bar, i) => {
      const isFilled = i < remainingBars;
      bar.style.background = isFilled ? 'var(--accent-purple, #8B5CF6)' : 'rgba(255,255,255,0.12)';
      bar.style.opacity = isFilled ? (i === remainingBars - 1 ? '0.6' : '1') : '0.35';
    });
  }

  const toggleBtn = document.getElementById('focus-toggle-btn');
  if (toggleBtn) {
    toggleBtn.innerHTML = state.focus.running
      ? `${icon('pause', { size: 14, fill: '#1e1b4b' })} Pause`
      : `${icon('play', { size: 14, fill: '#1e1b4b' })} Start`;
    toggleBtn.setAttribute('aria-label', state.focus.running ? 'Pause' : 'Start');
  }
}

// ── CALENDAR SCHEDULE PAGE (580 x 420 px, r28) ──
const CAL_TODOS_KEY = 'sakhi_calendar_todos_v1';
const CAL_COLORS = {
  emerald: '#34d399',
  blue: '#38bdf8',
  purple: '#a855f7',
  amber: '#fbbf24',
  rose: '#fb7185'
};

function calDateKey(y, m, d) {
  return `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function loadCalTodos() {
  try {
    const raw = localStorage.getItem(CAL_TODOS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}
  const now = new Date();
  const todayKey = calDateKey(now.getFullYear(), now.getMonth(), now.getDate());
  return [
    { id: 't1', date: todayKey, title: 'Morning Focus Block', startTime: '09:00', endTime: '11:00', color: 'emerald', done: false },
    { id: 't2', date: todayKey, title: 'Design & Code Sync', startTime: '14:00', endTime: '14:45', color: 'blue', done: false },
    { id: 't3', date: todayKey, title: 'Evening Planning', startTime: '18:00', endTime: '18:30', color: 'purple', done: false }
  ];
}

function saveCalTodos(list) {
  try { localStorage.setItem(CAL_TODOS_KEY, JSON.stringify(list)); } catch {}
  try { state.tasks = getTodayTasksForHome(); } catch {}
}

let calTodos = loadCalTodos();
const calNowInit = new Date();
let calViewState = {
  year: calNowInit.getFullYear(),
  month: calNowInit.getMonth(),
  selectedDate: calDateKey(calNowInit.getFullYear(), calNowInit.getMonth(), calNowInit.getDate()),
  modal: null, // null | { id, title, date, startTime, endTime, color }
  modalJustOpened: false
};

function fmtTime12(hhmm) {
  if (!hhmm || !hhmm.includes(':')) return hhmm || '';
  const [hh, mm] = hhmm.split(':').map(Number);
  const ap = hh >= 12 ? 'PM' : 'AM';
  const h12 = ((hh + 11) % 12) + 1;
  return `${String(h12).padStart(2, '0')}:${String(mm).padStart(2, '0')} ${ap}`;
}

function escCal(s) {
  return String(s ?? '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch]));
}

function renderCalendarPage() {
  const now = new Date();
  const todayKey = calDateKey(now.getFullYear(), now.getMonth(), now.getDate());
  const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const monthStr = monthNames[calViewState.month];
  const yearStr = calViewState.year;
  const dayNames = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

  const firstDay = new Date(calViewState.year, calViewState.month, 1);
  const startDay = (firstDay.getDay() + 6) % 7;
  const lastDate = new Date(calViewState.year, calViewState.month + 1, 0).getDate();
  const prevLastDate = new Date(calViewState.year, calViewState.month, 0).getDate();
  const prevYear = calViewState.month === 0 ? calViewState.year - 1 : calViewState.year;
  const prevMonth = calViewState.month === 0 ? 11 : calViewState.month - 1;
  const nextYear = calViewState.month === 11 ? calViewState.year + 1 : calViewState.year;
  const nextMonth = calViewState.month === 11 ? 0 : calViewState.month + 1;

  const dayHasTasks = new Map();
  for (const t of calTodos) {
    if (!t?.date) continue;
    if (!dayHasTasks.has(t.date)) dayHasTasks.set(t.date, t.color || 'blue');
  }

  const cells = [];
  for (let i = startDay - 1; i >= 0; i--) {
    const d = prevLastDate - i;
    const dk = calDateKey(prevYear, prevMonth, d);
    cells.push(`<button type="button" class="cal-day-btn is-dim ${dk === calViewState.selectedDate ? 'is-selected' : ''}" data-date="${dk}">${d}</button>`);
  }
  for (let d = 1; d <= lastDate; d++) {
    const dk = calDateKey(calViewState.year, calViewState.month, d);
    const isToday = dk === todayKey;
    const isSel = dk === calViewState.selectedDate;
    const dotCol = dayHasTasks.get(dk);
    cells.push(`
      <button type="button" class="cal-day-btn ${isToday ? 'is-today' : ''} ${isSel ? 'is-selected' : ''}" data-date="${dk}">
        <span>${d}</span>
        ${dotCol ? `<span class="cal-day-dot" style="background:${CAL_COLORS[dotCol] || '#38bdf8'};"></span>` : ''}
      </button>
    `);
  }
  const totalSlots = cells.length > 35 ? 42 : 35;
  for (let t = 1; cells.length < totalSlots; t++) {
    const dk = calDateKey(nextYear, nextMonth, t);
    cells.push(`<button type="button" class="cal-day-btn is-dim ${dk === calViewState.selectedDate ? 'is-selected' : ''}" data-date="${dk}">${t}</button>`);
  }

  const selDateObj = new Date(calViewState.selectedDate + 'T12:00:00');
  const selLabel = isNaN(selDateObj.getTime())
    ? calViewState.selectedDate
    : selDateObj.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
  const dayTasks = calTodos
    .filter(t => t.date === calViewState.selectedDate)
    .sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));
  const doneCount = dayTasks.filter(t => t.done).length;
  const pendingCount = dayTasks.length - doneCount;
  const totalCount = dayTasks.length;
  const pctDone = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;

  const m = calViewState.modal;
  let modalHtml = '';
  if (m) {
    const mDate = m.date || calViewState.selectedDate;
    const mParts = mDate.split('-').map(Number);
    const mY = Number.isFinite(m.calYear) ? m.calYear : (mParts[0] || calViewState.year);
    const mMo = Number.isFinite(m.calMonth) ? m.calMonth : ((mParts[1] ? mParts[1] - 1 : calViewState.month));
    const mMonthStr = monthNames[mMo]?.slice(0, 3) || 'Month';
    const mFirst = new Date(mY, mMo, 1);
    const mStart = (mFirst.getDay() + 6) % 7;
    const mLast = new Date(mY, mMo + 1, 0).getDate();
    const mPrevLast = new Date(mY, mMo, 0).getDate();
    const mPrevY = mMo === 0 ? mY - 1 : mY;
    const mPrevM = mMo === 0 ? 11 : mMo - 1;
    const mNextY = mMo === 11 ? mY + 1 : mY;
    const mNextM = mMo === 11 ? 0 : mMo + 1;

    const mCells = [];
    for (let i = mStart - 1; i >= 0; i--) {
      const d = mPrevLast - i;
      const dk = calDateKey(mPrevY, mPrevM, d);
      mCells.push(`<button type="button" class="cal-mini-day is-dim ${dk === mDate ? 'is-selected' : ''}" data-modal-date="${dk}">${d}</button>`);
    }
    for (let d = 1; d <= mLast; d++) {
      const dk = calDateKey(mY, mMo, d);
      const isT = dk === todayKey;
      const isS = dk === mDate;
      const hasDot = dayHasTasks.get(dk);
      mCells.push(`
        <button type="button" class="cal-mini-day ${isT ? 'is-today' : ''} ${isS ? 'is-selected' : ''}" data-modal-date="${dk}">
          <span>${d}</span>
          ${hasDot ? `<i style="background:${CAL_COLORS[hasDot] || '#34d399'};"></i>` : ''}
        </button>
      `);
    }
    const mSlots = mCells.length > 35 ? 42 : 35;
    for (let t = 1; mCells.length < mSlots; t++) {
      const dk = calDateKey(mNextY, mNextM, t);
      mCells.push(`<button type="button" class="cal-mini-day is-dim ${dk === mDate ? 'is-selected' : ''}" data-modal-date="${dk}">${t}</button>`);
    }

    const modalDayTasks = calTodos
      .filter(t => t.date === mDate)
      .sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));

    modalHtml = `
      <div class="cal-modal-backdrop ${calViewState.modalJustOpened ? 'is-entering' : ''}" id="cal-edit-modal" role="dialog" aria-modal="true" aria-label="${m.id ? 'Edit To-Do Task' : 'Manage To-Do List'}">
        <div class="cal-modal-dialog cal-modal-wide glass-surface">
          <div class="cal-modal-cal-col">
            <div class="cal-mini-nav">
              <button type="button" class="cal-nav-btn" id="cal-modal-prev-m" aria-label="Previous month">${icon('chevron-left', { size: 11 })}</button>
              <span class="cal-mini-title">${mMonthStr} ${mY}</span>
              <button type="button" class="cal-nav-btn" id="cal-modal-next-m" aria-label="Next month">${icon('chevron-right', { size: 11 })}</button>
            </div>
            <div class="cal-mini-weekdays">
              ${dayNames.map(d => `<span>${d}</span>`).join('')}
            </div>
            <div class="cal-mini-grid">
              ${mCells.join('')}
            </div>
          </div>

          <div class="cal-modal-form-col">
            <div class="cal-modal-hdr">
              <span class="cal-modal-title-txt">${m.id ? 'Edit Task' : 'New To-Do Task'}</span>
              <span class="cal-modal-picked-date">${escCal(mDate)}</span>
              <button type="button" class="cal-row-btn" id="cal-modal-close-x" aria-label="Close modal">${icon('x', { size: 13 })}</button>
            </div>
            <input type="text" class="cal-modal-input" id="cal-modal-title" value="${escCal(m.title)}" aria-label="Task title" placeholder="What needs to get done?" />
            <div class="cal-modal-row">
              <label class="cal-modal-field">Date<input type="date" class="cal-modal-input" id="cal-modal-date" value="${escCal(mDate)}" /></label>
              <label class="cal-modal-field">Start time<input type="time" class="cal-modal-input" id="cal-modal-start" value="${escCal(m.startTime)}" /></label>
              <label class="cal-modal-field">End time<input type="time" class="cal-modal-input" id="cal-modal-end" value="${escCal(m.endTime)}" /></label>
            </div>
            <div class="cal-modal-colors-row">
              <div class="cal-modal-colors" id="cal-modal-colors">
                ${Object.entries(CAL_COLORS).map(([ck, hex]) => `
                  <button type="button" class="cal-color-chip ${m.color === ck ? 'active' : ''}" data-color="${ck}" style="background:${hex};" aria-label="${ck} tag"></button>
                `).join('')}
              </div>
              <div class="cal-modal-day-pills">
                ${modalDayTasks.slice(0, 2).map(item => `
                  <button type="button" class="cal-modal-quick-chip ${m.id === item.id ? 'active' : ''}" data-modal-pick-id="${escCal(item.id)}" title="${escCal(item.title)}">${escCal(item.title)}</button>
                `).join('')}
              </div>
            </div>
            <div class="cal-modal-footer">
              ${m.id ? `<button type="button" class="cal-modal-btn del" id="cal-modal-delete">Delete</button>` : ''}
              <button type="button" class="cal-modal-btn cancel" id="cal-modal-cancel">Cancel</button>
              <button type="button" class="cal-modal-btn save" id="cal-modal-save">${m.id ? 'Save changes' : 'Add task'}</button>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  return `
    <div class="calendar-page-container" id="calendar-page-root" data-hit="true" role="region" aria-label="Calendar and To-Do List">
      <div class="home-gradient" aria-hidden="true"></div>
      <div class="cal-hdr">
        <button class="cal-back-home-btn" id="cal-back-home-btn" title="Back to Home (Esc)">
          ${icon('chevron-left', { size: 14 })}
          <span>Home</span>
        </button>
        <span class="cal-hdr-title">${monthStr} ${yearStr}</span>
        <button class="cal-close-btn" id="cal-close-btn" title="Close to Island" aria-label="Close Calendar">
          ${icon('close', { size: 12 })}
        </button>
      </div>

      <div class="cal-split-stage">
        <div class="cal-month-card glass-surface">
          <div class="cal-month-nav">
            <button type="button" class="cal-nav-btn" id="cal-prev-month" aria-label="Previous month">${icon('chevron-left', { size: 12 })}</button>
            <span class="cal-month-label">${monthStr.slice(0, 3)} ${yearStr}</span>
            <button type="button" class="cal-nav-btn" id="cal-next-month" aria-label="Next month">${icon('chevron-right', { size: 12 })}</button>
          </div>
          <div class="cal-weekdays-row">
            ${dayNames.map(d => `<span class="cal-weekday-name">${d}</span>`).join('')}
          </div>
          <div class="cal-days-grid">
            ${cells.join('')}
          </div>
        </div>

        <div class="cal-agenda-card cal-todo-card glass-surface">
          <div class="cal-todo-hdr">
            <div class="cal-todo-hdr-left">
              <span class="cal-todo-badge-ico" aria-hidden="true">${icon('check', { size: 11 })}</span>
              <div class="cal-todo-title-group">
                <h3 class="cal-agenda-title">To-do list</h3>
                <span class="cal-todo-date-sub">${escCal(selLabel)}</span>
              </div>
            </div>
            <div class="cal-todo-hdr-right">
              <span class="cal-count-pill" title="Remaining">
                <i class="cal-count-ring"></i>
                <span>${pendingCount}</span>
              </span>
              <span class="cal-count-pill is-done" title="Completed">
                <i class="cal-count-check">${icon('check', { size: 8 })}</i>
                <span>${doneCount}</span>
              </span>
              <button type="button" class="cal-edit-open-btn" id="cal-open-add-btn">
                ${icon('plus', { size: 14 })}
                <span>Add task</span>
              </button>
            </div>
          </div>
          <div class="cal-agenda-list">
            ${dayTasks.length ? dayTasks.map(item => `
              <div class="cal-todo-row glass-inset ${item.done ? 'is-done' : ''}" data-id="${escCal(item.id)}" style="--ev-c:${CAL_COLORS[item.color] || '#22c55e'};">
                <button type="button" class="cal-todo-check" data-toggle-id="${escCal(item.id)}" aria-label="Toggle ${escCal(item.title)}">
                  ${item.done ? icon('check', { size: 11 }) : ''}
                </button>
                <div class="cal-agenda-info">
                  <span class="cal-agenda-name">${escCal(item.title)}</span>
                </div>
                <span class="cal-agenda-time">${fmtTime12(item.startTime)}</span>
                <div class="cal-row-actions">
                  <button type="button" class="cal-row-btn" data-edit-id="${escCal(item.id)}" aria-label="Edit task">${icon('edit', { size: 11 })}</button>
                  <button type="button" class="cal-row-btn" data-del-id="${escCal(item.id)}" aria-label="Delete task">${icon('x', { size: 11 })}</button>
                </div>
              </div>
            `).join('') : `
              <div class="cal-empty-state">
                <span>No tasks for ${escCal(selLabel)}</span>
                <button type="button" class="cal-edit-open-btn" id="cal-empty-add-btn">+ Add task</button>
              </div>
            `}
          </div>
          <form class="cal-todo-quick-row" id="cal-quick-add-form">
            <input type="text" class="cal-todo-quick-input" id="cal-quick-add-input" placeholder="Quick add task..." autocomplete="off" />
            <button type="submit" class="cal-todo-quick-btn" aria-label="Quick add task">${icon('plus', { size: 12 })}</button>
          </form>
          <div class="cal-todo-footer">
            <div class="cal-todo-progress-meta">
              <span>${doneCount} OF ${totalCount} COMPLETED</span>
              <span>${pctDone}%</span>
            </div>
            <div class="cal-todo-progress-track">
              <div class="cal-todo-progress-fill" style="width:${pctDone}%;"></div>
            </div>
          </div>
        </div>
      </div>
      ${modalHtml}
    </div>
  `;
}

function attachCalendarPageEvents() {
  document.getElementById('cal-back-home-btn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    go('home');
  });
  document.getElementById('cal-close-btn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    go('idle');
  });

  document.getElementById('cal-prev-month')?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (calViewState.month === 0) { calViewState.month = 11; calViewState.year--; }
    else calViewState.month--;
    renderCurrentPage();
  });
  document.getElementById('cal-next-month')?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (calViewState.month === 11) { calViewState.month = 0; calViewState.year++; }
    else calViewState.month++;
    renderCurrentPage();
  });

  document.querySelectorAll('.cal-day-btn[data-date]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const dk = btn.getAttribute('data-date');
      if (!dk) return;
      calViewState.selectedDate = dk;
      const parts = dk.split('-').map(Number);
      if (parts.length === 3) {
        calViewState.year = parts[0];
        calViewState.month = parts[1] - 1;
      }
      renderCurrentPage();
    });
  });

  const openModalFor = (existing = null) => {
    calViewState.modalJustOpened = true;
    calViewState.modal = existing
      ? { ...existing }
      : { id: '', title: '', date: calViewState.selectedDate, startTime: '10:00', endTime: '11:00', color: 'emerald' };
    renderCurrentPage();
    calViewState.modalJustOpened = false;
    setTimeout(() => document.getElementById('cal-modal-title')?.focus(), 40);
  };

  document.getElementById('cal-quick-add-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    e.stopPropagation();
    const inp = document.getElementById('cal-quick-add-input');
    const title = (inp?.value || '').trim();
    if (!title) return;
    calTodos.push({
      id: 't_' + Date.now().toString(36),
      title,
      date: calViewState.selectedDate,
      startTime: '10:00',
      endTime: '10:30',
      color: 'emerald',
      done: false
    });
    saveCalTodos(calTodos);
    renderCurrentPage();
  });

  document.getElementById('cal-open-add-btn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    openModalFor(null);
  });
  document.getElementById('cal-empty-add-btn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    openModalFor(null);
  });

  document.querySelectorAll('.cal-todo-check[data-toggle-id]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = btn.getAttribute('data-toggle-id');
      calTodos = calTodos.map(t => t.id === id ? { ...t, done: !t.done } : t);
      saveCalTodos(calTodos);
      renderCurrentPage();
    });
  });

  document.querySelectorAll('[data-edit-id]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = btn.getAttribute('data-edit-id');
      const found = calTodos.find(t => t.id === id);
      if (found) openModalFor(found);
    });
  });

  document.querySelectorAll('[data-del-id]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = btn.getAttribute('data-del-id');
      calTodos = calTodos.filter(t => t.id !== id);
      saveCalTodos(calTodos);
      renderCurrentPage();
    });
  });

  if (calViewState.modal) {
    calViewState.modalJustOpened = false;
    let isClosingModal = false;
    const closeModal = () => {
      if (isClosingModal) return;
      isClosingModal = true;
      const modalEl = document.getElementById('cal-edit-modal');
      const isReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || islandSettings.reduceMotion;
      if (modalEl && !isReduced) {
        modalEl.classList.remove('is-entering');
        modalEl.classList.add('is-closing');
        setTimeout(() => {
          calViewState.modal = null;
          window.__sakhiCloseCalModal = null;
          renderCurrentPage();
        }, 165);
      } else {
        calViewState.modal = null;
        window.__sakhiCloseCalModal = null;
        renderCurrentPage();
      }
    };
    window.__sakhiCloseCalModal = closeModal;
    const syncModalDraftFromInputs = () => {
      const m = calViewState.modal;
      if (!m) return;
      const tEl = document.getElementById('cal-modal-title');
      const dEl = document.getElementById('cal-modal-date');
      const sEl = document.getElementById('cal-modal-start');
      const eEl = document.getElementById('cal-modal-end');
      if (tEl) m.title = tEl.value;
      if (dEl && dEl.value) m.date = dEl.value;
      if (sEl && sEl.value) m.startTime = sEl.value;
      if (eEl) m.endTime = eEl.value;
    };
    document.getElementById('cal-modal-close-x')?.addEventListener('click', (e) => { e.stopPropagation(); closeModal(); });
    document.getElementById('cal-modal-cancel')?.addEventListener('click', (e) => { e.stopPropagation(); closeModal(); });
    document.getElementById('cal-edit-modal')?.addEventListener('click', (e) => {
      if (e.target.id === 'cal-edit-modal') closeModal();
    });
    document.getElementById('cal-modal-prev-m')?.addEventListener('click', (e) => {
      e.stopPropagation();
      syncModalDraftFromInputs();
      const baseY = Number.isFinite(calViewState.modal.calYear) ? calViewState.modal.calYear : calViewState.year;
      const baseM = Number.isFinite(calViewState.modal.calMonth) ? calViewState.modal.calMonth : calViewState.month;
      if (baseM === 0) { calViewState.modal.calMonth = 11; calViewState.modal.calYear = baseY - 1; }
      else { calViewState.modal.calMonth = baseM - 1; calViewState.modal.calYear = baseY; }
      renderCurrentPage();
    });
    document.getElementById('cal-modal-next-m')?.addEventListener('click', (e) => {
      e.stopPropagation();
      syncModalDraftFromInputs();
      const baseY = Number.isFinite(calViewState.modal.calYear) ? calViewState.modal.calYear : calViewState.year;
      const baseM = Number.isFinite(calViewState.modal.calMonth) ? calViewState.modal.calMonth : calViewState.month;
      if (baseM === 11) { calViewState.modal.calMonth = 0; calViewState.modal.calYear = baseY + 1; }
      else { calViewState.modal.calMonth = baseM + 1; calViewState.modal.calYear = baseY; }
      renderCurrentPage();
    });
    document.querySelectorAll('.cal-mini-day[data-modal-date]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        syncModalDraftFromInputs();
        const dk = btn.getAttribute('data-modal-date');
        if (!dk) return;
        calViewState.modal.date = dk;
        const pts = dk.split('-').map(Number);
        if (pts.length === 3) {
          calViewState.modal.calYear = pts[0];
          calViewState.modal.calMonth = pts[1] - 1;
        }
        renderCurrentPage();
      });
    });
    document.querySelectorAll('[data-modal-pick-id]').forEach(chip => {
      chip.addEventListener('click', (e) => {
        e.stopPropagation();
        const pid = chip.getAttribute('data-modal-pick-id');
        const picked = calTodos.find(t => t.id === pid);
        if (picked) {
          const pts = (picked.date || calViewState.selectedDate).split('-').map(Number);
          calViewState.modal = {
            ...picked,
            calYear: pts[0] || calViewState.year,
            calMonth: pts[1] ? pts[1] - 1 : calViewState.month
          };
          renderCurrentPage();
        }
      });
    });
    document.getElementById('cal-modal-date')?.addEventListener('change', (e) => {
      const dk = e.target.value;
      if (!dk) return;
      syncModalDraftFromInputs();
      const pts = dk.split('-').map(Number);
      if (pts.length === 3) {
        calViewState.modal.calYear = pts[0];
        calViewState.modal.calMonth = pts[1] - 1;
      }
      renderCurrentPage();
    });
    document.querySelectorAll('#cal-modal-colors .cal-color-chip').forEach(ch => {
      ch.addEventListener('click', (e) => {
        e.stopPropagation();
        calViewState.modal.color = ch.getAttribute('data-color') || 'emerald';
        document.querySelectorAll('#cal-modal-colors .cal-color-chip').forEach(x => x.classList.remove('active'));
        ch.classList.add('active');
      });
    });
    document.getElementById('cal-modal-delete')?.addEventListener('click', (e) => {
      e.stopPropagation();
      const targetId = calViewState.modal?.id;
      if (targetId) calTodos = calTodos.filter(t => t.id !== targetId);
      saveCalTodos(calTodos);
      closeModal();
    });
    document.getElementById('cal-modal-save')?.addEventListener('click', (e) => {
      e.stopPropagation();
      const modalState = calViewState.modal || {};
      const title = (document.getElementById('cal-modal-title')?.value || '').trim();
      const date = document.getElementById('cal-modal-date')?.value || calViewState.selectedDate;
      const startTime = document.getElementById('cal-modal-start')?.value || '10:00';
      const endTime = document.getElementById('cal-modal-end')?.value || '';
      if (!title) {
        document.getElementById('cal-modal-title')?.focus();
        return;
      }
      if (modalState.id) {
        calTodos = calTodos.map(t => t.id === modalState.id
          ? { ...t, title, date, startTime, endTime, color: modalState.color }
          : t);
      } else {
        calTodos.push({
          id: 't_' + Date.now().toString(36),
          title,
          date,
          startTime,
          endTime,
          color: modalState.color || 'emerald',
          done: false
        });
      }
      calViewState.selectedDate = date;
      saveCalTodos(calTodos);
      closeModal();
    });
  }
}

// ── FOCUS PAGE (480 x 260) — Standalone View, Circular Dial with Liquid Bubble + Segmented Meter ──
function renderFocusPage() {
  const timeStr = formatFocusTime(state.focus.remaining);
  const statusStr = state.focus.running ? 'In progress' : (state.focus.remaining === 0 ? 'Cycle Complete' : 'Deep Work');
  const progressRatio = state.focus.duration > 0 ? (1 - state.focus.remaining / state.focus.duration) : 0;
  const strokeOffset = (301.6 * (1 - progressRatio)).toFixed(1);

  // Bubble ratio: 1.0 when full, shrinking to 0.0 when countdown reaches 0
  const bubbleRatio = state.focus.duration > 0 ? (state.focus.remaining / state.focus.duration) : 0;
  const bubbleScale = Math.max(0, Math.min(1, bubbleRatio)).toFixed(3);
  const bubbleOpacity = (0.2 + 0.8 * bubbleRatio).toFixed(2);

  // Header timestamp
  const now = new Date();
  const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const dateStr = `${dayNames[now.getDay()]} ${now.getDate()} ${monthNames[now.getMonth()]} ${now.getFullYear()}`;
  const timeFormatted = now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

  // 24 Segmented Bar Countdown (IPL 16s Style)
  const remainingBars = Math.round((1 - progressRatio) * 24);
  const segBarsHtml = Array.from({ length: 24 }).map((_, i) => {
    const isFilled = i < remainingBars;
    const opacityRamp = (i === remainingBars - 1) ? 0.6 : 1;
    return `<span class="focus-seg-bar" style="width:5.5px;height:${10 + (i % 4) * 3}px;background:${isFilled ? 'var(--accent-purple, #8B5CF6)' : 'rgba(255,255,255,0.12)'};opacity:${isFilled ? opacityRamp : 0.35};"></span>`;
  }).join('');

  return `
    <div class="focus-pro-container" id="focus-pro-container" data-hit="true" role="region" aria-label="Focus Timer">
      <!-- Clean Top Header (Standalone page, zero nav bar dock collisions!) -->
      <div class="focus-top-header">
        <button class="focus-back-btn" id="focus-back-home-btn" title="Back to Home (Esc)">
          ${icon('chevron-left', { size: 13 })}
          <span>Home</span>
        </button>
        <div class="focus-header-center">
          <span class="focus-title-bold">Focus</span>
          <span class="focus-title-sub">Timer</span>
          <span class="focus-time-stamp">● ${dateStr} ${timeFormatted}</span>
        </div>
        <button class="focus-close-btn" id="focus-close-btn" title="Close" aria-label="Close">
          ${icon('x', { size: 13 })}
        </button>
      </div>

      <!-- Centerpiece Circular Dial with Dynamic Liquid Bubble Animation -->
      <div class="focus-pro-center">
        <div class="focus-dial-wrap">
          <!-- Dynamic Liquid Bubble Sphere (Full circle on high duration, depletes/shrinks until gone) -->
          <div class="focus-bubble-container" aria-hidden="true">
            <div class="focus-bubble-liquid" id="focus-bubble-liquid" style="transform: scale(${bubbleScale}); opacity: ${bubbleOpacity};">
              <div class="focus-bubble-glow"></div>
              <div class="focus-bubble-highlight"></div>
            </div>
          </div>

          <svg class="focus-dial-svg" viewBox="0 0 110 110">
            <defs>
              <linearGradient id="focus-grad-v5" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stop-color="#c084fc" />
                <stop offset="50%" stop-color="#818cf8" />
                <stop offset="100%" stop-color="#38bdf8" />
              </linearGradient>
            </defs>
            <circle class="focus-dial-bg" cx="55" cy="55" r="48" />
            <circle class="focus-dial-stroke" id="focus-dial-circle" cx="55" cy="55" r="48" stroke-dasharray="301.6" stroke-dashoffset="${strokeOffset}" />
          </svg>
          <div class="focus-dial-inner">
            <div class="focus-dial-digits" id="focus-time-display">${timeStr}</div>
            <div class="focus-dial-status" id="focus-status-label">${statusStr}</div>
          </div>
        </div>
      </div>

      <!-- Segmented Bar Countdown (IPL 16s Style) -->
      <div class="focus-segmented-meter" id="focus-segmented-meter">
        ${segBarsHtml}
      </div>

      <!-- Bottom Controls & Presets (Clean, unobstructed, no dock overlap) -->
      <div class="focus-pro-bottom">
        <div class="focus-pills-row">
          ${[15, 25, 45, 60].map(mins => `
            <button class="focus-pill-btn ${state.focus.preset === mins ? 'active' : ''}" data-mins="${mins}">
              ${mins}m
            </button>
          `).join('')}
        </div>

        <div class="focus-ctrls-row">
          <button class="focus-ctrl-circle" id="focus-reset-btn" title="Reset Timer" aria-label="Reset Timer">
            ${icon('rotate-ccw', { size: 14 })}
          </button>
          <button class="focus-ctrl-play" id="focus-toggle-btn" aria-label="${state.focus.running ? 'Pause' : 'Start'}">
            ${state.focus.running ? `${icon('pause', { size: 14, fill: '#1e1b4b' })} Pause` : `${icon('play', { size: 14, fill: '#1e1b4b' })} Start`}
          </button>
          <button class="voice-stop-btn" id="focus-stop-btn" title="Stop Focus Session" aria-label="Stop Focus Session" style="width:34px;height:34px;">
            <div class="stop-glyph" style="width:10px;height:10px;"></div>
          </button>
        </div>
      </div>
    </div>
  `;
}

function renderFocus() {
  return renderFocusPage();
}

function attachFocusEvents() {
  const backBtn = document.getElementById('focus-back-home-btn');
  if (backBtn) {
    backBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      go('home');
    });
  }

  const closeBtn = document.getElementById('focus-close-btn');
  if (closeBtn) {
    closeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      go('idle');
    });
  }

  document.querySelectorAll('.focus-pill-btn[data-mins]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const mins = parseInt(btn.getAttribute('data-mins'), 10);
      if (mins) {
        setFocusPreset(mins);
        document.querySelectorAll('.focus-pill-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
      }
    });
  });

  const toggleBtn = document.getElementById('focus-toggle-btn');
  if (toggleBtn) {
    toggleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleFocusTimer();
    });
  }

  const resetBtn = document.getElementById('focus-reset-btn');
  if (resetBtn) {
    resetBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      resetFocusTimer();
    });
  }

  const stopBtn = document.getElementById('focus-stop-btn');
  if (stopBtn) {
    stopBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      resetFocusTimer();
    });
  }
}

// ── QUICK SETTINGS Template (420 x 200) ──
function renderQuick() {
  return `
    <div class="quick-pane">
      <div class="quick-controls-compact">
        <!-- Brightness Slider -->
        <div class="quick-slider-row">
          <div class="quick-slider-label">
            ${icon('sun', { size: 16 })}
            <span>Brightness</span>
          </div>
          <div class="quick-slider-track-wrap">
            <input type="range" class="quick-range" id="quick-bright-range" min="0" max="100" value="75" />
            <span class="quick-slider-val" id="quick-bright-val">75%</span>
          </div>
        </div>

        <!-- Sound / Volume Slider -->
        <div class="quick-slider-row">
          <div class="quick-slider-label">
            ${icon('volume', { size: 16 })}
            <span>Sound</span>
          </div>
          <div class="quick-slider-track-wrap">
            <input type="range" class="quick-range" id="quick-sound-range" min="0" max="100" value="80" />
            <span class="quick-slider-val" id="quick-sound-val">80%</span>
          </div>
        </div>

        <!-- Extra Dim / Night Light Slider -->
        <div class="quick-slider-row">
          <div class="quick-slider-label">
            ${icon('moon', { size: 16 })}
            <span>Extra Dim</span>
          </div>
          <div class="quick-slider-track-wrap">
            <input type="range" class="quick-range" id="quick-dim-range" min="0" max="100" value="20" />
            <span class="quick-slider-val" id="quick-dim-val">20%</span>
          </div>
        </div>
      </div>
    </div>
  `;
}

function attachQuickEvents() {
  const bRange = document.getElementById('quick-bright-range');
  const bVal = document.getElementById('quick-bright-val');
  if (bRange && bVal) {
    bRange.addEventListener('input', (e) => {
      bVal.textContent = `${e.target.value}%`;
    });
  }

  const sRange = document.getElementById('quick-sound-range');
  const sVal = document.getElementById('quick-sound-val');
  if (sRange && sVal) {
    sRange.addEventListener('input', (e) => {
      sVal.textContent = `${e.target.value}%`;
    });
  }

  const dRange = document.getElementById('quick-dim-range');
  const dVal = document.getElementById('quick-dim-val');
  if (dRange && dVal) {
    dRange.addEventListener('input', (e) => {
      dVal.textContent = `${e.target.value}%`;
    });
  }
}

// Time Formatting
function getFormattedTime() {
  return new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

function getFormattedDate() {
  const d = new Date();
  const dayName = d.toLocaleDateString([], { weekday: 'short' });
  const dayNum = d.getDate();
  const monthName = d.toLocaleDateString([], { month: 'short' });
  const year = d.getFullYear();
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return `${dayName} ${dayNum} ${monthName} ${year}  ${time}`;
}

function getFormattedDateV5() {
  const d = new Date();
  const day = d.toLocaleDateString('en-US', { weekday: 'short' }).toUpperCase();
  const dateNum = String(d.getDate()).padStart(2, '0');
  const month = d.toLocaleDateString('en-US', { month: 'short' }).toUpperCase();
  const temp = `${state.tempC ?? 24}°`;
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  return {
    dateStr: `${day} ${dateNum} ${month} / ${temp}`,
    timeStr: time
  };
}

function getFormattedDateIdle() {
  const d = new Date();
  const dayNum = d.getDate();
  const month = d.toLocaleDateString('en-US', { month: 'short' }).toUpperCase();
  return `${dayNum} ${month}`;
}

function updateClocks() {
  if (document.hidden) return;
  const idleClock = document.getElementById('idle-time-display');
  if (idleClock) {
    if (idleClock.classList.contains('idle-time--vertical')) {
      idleClock.innerHTML = renderVerticalTimeHtml();
    } else {
      idleClock.textContent = getFormattedTime();
    }
  }

  const idleDate = document.getElementById('idle-date-display');
  if (idleDate) idleDate.textContent = getFormattedDateIdle();

  const hdrClock = document.getElementById('hdr-time-display');
  if (hdrClock) hdrClock.textContent = getFormattedDate();

  const wideDigits = document.getElementById('wide-clock-digits');
  if (wideDigits) {
    const parts = getFormattedTime().split(' ');
    wideDigits.textContent = parts[0] || '';
    const wideAmpm = document.getElementById('wide-clock-ampm');
    if (wideAmpm) wideAmpm.textContent = parts[1] || '';
  }
}

// ═══════════════════════════════════════════════════════════════════
// NEW FEATURES IMPLEMENTATION (SECTION 3)
// ═══════════════════════════════════════════════════════════════════

// ── 6.5 Compact Volume HUD (280 x 56, r28) & Brightness Orb Arc HUD (276 x 112, r32) ──
const HUD_BAR_COUNT = 22;
const HUD_BEAD_COUNT = 9;
let brightOrbRaf = null;
let brightOrbAnimVal = null;

function buildRampBarsHtml(val) {
  const filledBars = Math.round((val / 100) * HUD_BAR_COUNT);
  return Array.from({ length: HUD_BAR_COUNT }, (_, idx) => {
    const h = 6 + Math.round((idx / (HUD_BAR_COUNT - 1)) * 20); // compact ascending ramp 6px -> 26px
    const isFilled = idx < filledBars;
    const distFromTip = filledBars - 1 - idx;
    const fadeClass = isFilled && distFromTip === 0 ? 'is-fade-3'
      : isFilled && distFromTip === 1 ? 'is-fade-2'
      : isFilled && distFromTip === 2 ? 'is-fade-1' : '';
    return `<span class="hud-ramp-bar ${isFilled ? 'is-filled' : ''} ${fadeClass}" style="height:${h}px"></span>`;
  }).join('');
}

function applyBrightnessBeadsFrame(posVal) {
  const ratio = Math.max(0, Math.min(1, Number(posVal) / 100));
  const stage = document.getElementById('hud-arc-container');
  if (stage) stage.style.setProperty('--bright-ratio', ratio.toFixed(3));
  const sunCore = document.getElementById('hud-bright-sun-core');
  if (sunCore) sunCore.style.setProperty('--bright-ratio', ratio.toFixed(3));

  const track = document.getElementById('hud-bright-orbs-track');
  if (!track) return false;
  const beads = track.children;
  const pos = posVal / 10;
  const baseIdx = Math.round(pos);
  const sunPower = (0.35 + ratio * 0.65).toFixed(2);
  const half = Math.floor(HUD_BEAD_COUNT / 2);

  for (let i = 0; i < beads.length; i++) {
    const bead = beads[i];
    const worldIdx = baseIdx + (i - half);
    const d = worldIdx - pos;
    const absD = Math.abs(d);
    const x = d * 34;
    const y = (d * d) * 1.9;
    const scale = Math.max(0.54, 1 - absD * 0.125);
    const opacity = Math.max(0, 1 - absD * 0.24);
    const glow = Math.max(0, 1 - absD * 0.92);

    bead.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) scale(${scale.toFixed(3)})`;
    bead.style.opacity = opacity.toFixed(3);
    bead.style.setProperty('--bead-glow', glow.toFixed(3));
    bead.style.setProperty('--sun-power', sunPower);
  }
  return true;
}

function kickBrightnessOrbAnimation(targetVal) {
  if (brightOrbAnimVal === null || Number.isNaN(brightOrbAnimVal)) {
    brightOrbAnimVal = targetVal;
  }
  if (brightOrbRaf) return;

  const step = () => {
    const curTarget = Math.max(0, Math.min(100, Number(state.hud.val ?? state.brightness ?? 86)));
    const diff = curTarget - brightOrbAnimVal;
    if (Math.abs(diff) < 0.08) {
      brightOrbAnimVal = curTarget;
      applyBrightnessBeadsFrame(brightOrbAnimVal);
      brightOrbRaf = null;
      return;
    }
    brightOrbAnimVal += diff * 0.24;
    if (!applyBrightnessBeadsFrame(brightOrbAnimVal)) {
      brightOrbRaf = null;
      return;
    }
    brightOrbRaf = requestAnimationFrame(step);
  };
  applyBrightnessBeadsFrame(brightOrbAnimVal);
  brightOrbRaf = requestAnimationFrame(step);
}

function renderHudOrb() {
  const isVol = state.hud.type === 'volume';
  const val = Math.max(0, Math.min(100, Math.round(state.hud.val ?? (isVol ? (state.volume ?? 72) : (state.brightness ?? 86)))));
  const isMuted = isVol && (state.hud.isMuted || val === 0);

  if (isVol) {
    const iconName = isMuted ? 'volume-mute' : 'volume-2';
    const glowOpacity = (0.06 + (val / 100) * 0.14).toFixed(2);
    return `
      <div class="hud-orb-stage ${isMuted ? 'is-muted' : ''}" id="hud-arc-container" data-hit="true"
           role="slider" aria-label="Volume: ${val}%" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${val}"
           style="--hud-glow:${glowOpacity};">
        <div class="hud-white-wash" aria-hidden="true"></div>
        <button type="button" class="hud-icon-circle" id="hud-icon-btn" aria-label="Toggle mute">
          ${icon(iconName, { size: 16, color: '#ffffff', strokeWidth: 2 })}
        </button>
        <div class="hud-center-meter" id="hud-meter-stage">
          <div class="hud-ramp-bars" id="hud-ramp-bars">${buildRampBarsHtml(isMuted ? 0 : val)}</div>
        </div>
        <div class="hud-hero-val">
          <span class="hud-hero-num" id="hud-hero-num">${isMuted ? 0 : val}</span>
          <span class="hud-hero-pct">%</span>
        </div>
      </div>
    `;
  }

  const circ = 31.42; // 2 * pi * 5
  const dashOff = (circ * (1 - val / 100)).toFixed(2);
  const beadsHtml = Array.from({ length: HUD_BEAD_COUNT }, () => `<span class="hud-arc-bead"></span>`).join('');
  return `
    <div class="hud-bright-orb-stage" id="hud-arc-container" data-hit="true"
         role="slider" aria-label="Brightness: ${val}%" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${val}">
      <div class="hud-bright-top">
        <button type="button" class="hud-bright-label-btn" id="hud-icon-btn" aria-label="Toggle brightness preset">
          ${icon('sun', { size: 13, color: '#ffffff', strokeWidth: 2 })}
          <span>Brightness</span>
        </button>
        <svg class="hud-bright-ring" viewBox="0 0 14 14" aria-hidden="true">
          <circle class="hud-bright-ring-bg" cx="7" cy="7" r="5"></circle>
          <circle class="hud-bright-ring-arc" id="hud-bright-ring-arc" cx="7" cy="7" r="5"
                  stroke-dasharray="${circ}" stroke-dashoffset="${dashOff}"></circle>
        </svg>
      </div>
      <div class="hud-bright-hero-row">
        <span class="hud-bright-num" id="hud-hero-num">${val}</span>
        <span class="hud-bright-pct">%</span>
      </div>
      <div class="hud-bright-arc-stage" id="hud-meter-stage" style="--bright-ratio:${(val / 100).toFixed(3)};">
        <div class="hud-bright-orbs-track" id="hud-bright-orbs-track">${beadsHtml}</div>
        <div class="hud-bright-lens" aria-hidden="true">
          <span class="hud-bright-sun-core" id="hud-bright-sun-core"></span>
        </div>
      </div>
    </div>
  `;
}

function updateHudOrbDOM() {
  const isVol = state.hud.type === 'volume';
  const val = Math.max(0, Math.min(100, Math.round(state.hud.val ?? (isVol ? (state.volume ?? 72) : (state.brightness ?? 86)))));
  const isMuted = isVol && (state.hud.isMuted || val === 0);

  const container = document.getElementById('hud-arc-container');
  if (container) {
    container.setAttribute('aria-valuenow', String(val));
    container.classList.toggle('is-muted', isMuted);
    if (isVol) container.style.setProperty('--hud-glow', (0.06 + (val / 100) * 0.14).toFixed(2));
  }

  const numEl = document.getElementById('hud-hero-num');
  if (numEl) numEl.textContent = String(isMuted ? 0 : val);

  if (isVol) {
    const iconBtn = document.getElementById('hud-icon-btn');
    if (iconBtn) {
      iconBtn.innerHTML = icon(isMuted ? 'volume-mute' : 'volume-2', { size: 16, color: '#ffffff', strokeWidth: 2 });
    }
    const barsWrap = document.getElementById('hud-ramp-bars');
    if (barsWrap) barsWrap.innerHTML = buildRampBarsHtml(isMuted ? 0 : val);
  } else {
    const ringArc = document.getElementById('hud-bright-ring-arc');
    if (ringArc) {
      const circ = 31.42;
      ringArc.setAttribute('stroke-dashoffset', (circ * (1 - val / 100)).toFixed(2));
    }
    kickBrightnessOrbAnimation(val);
  }
}

function attachHudOrbEvents() {
  const isVol = state.hud.type === 'volume';
  const stage = document.getElementById('hud-meter-stage');

  if (!isVol) {
    const val = Math.max(0, Math.min(100, Math.round(state.hud.val ?? state.brightness ?? 86)));
    if (brightOrbAnimVal === null) brightOrbAnimVal = Math.max(0, val - 6);
    kickBrightnessOrbAnimation(val);
  }

  const scheduleDismiss = () => {
    clearTimeout(state.hud.timer);
    if (state.hud.isDragging) return;
    state.hud.timer = setTimeout(() => {
      if (state.currentPage === 'hud-orb') {
        const ret = state.hud.returnPage && state.hud.returnPage !== 'hud-orb'
          ? state.hud.returnPage
          : (state.mediaPlaying ? 'now-playing' : 'idle');
        state.hud.returnPage = null;
        go(ret);
      }
    }, 1550);
  };

  document.getElementById('hud-icon-btn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (isVol) {
      const nextMute = !state.hud.isMuted;
      state.hud.isMuted = nextMute;
      setUserVolume(nextMute ? 0 : (state.volume || 50), nextMute);
    } else {
      const nextB = state.brightness > 50 ? 35 : 85;
      state.hud.val = nextB;
      state.brightness = nextB;
      setUserBrightness(nextB);
    }
    updateHudOrbDOM();
    scheduleDismiss();
  });

  if (stage) {
    const applyPct = (pct) => {
      const clamped = Math.max(0, Math.min(100, Math.round(pct)));
      state.hud.val = clamped;
      if (isVol) {
        state.volume = clamped;
        state.hud.isMuted = clamped === 0;
        setUserVolume(clamped, clamped === 0);
      } else {
        state.brightness = clamped;
        setUserBrightness(clamped);
      }
      updateHudOrbDOM();
      scheduleDismiss();
    };

    const handleDrag = (e) => {
      const rect = stage.getBoundingClientRect();
      const pct = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100;
      applyPct(pct);
    };

    stage.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      try { stage.setPointerCapture(e.pointerId); } catch {}
      state.hud.isDragging = true;
      clearTimeout(state.hud.timer);
      handleDrag(e);
    });
    stage.addEventListener('pointermove', (e) => { if (state.hud.isDragging) handleDrag(e); });
    stage.addEventListener('pointerup', () => { state.hud.isDragging = false; scheduleDismiss(); });
    stage.addEventListener('pointercancel', () => { state.hud.isDragging = false; scheduleDismiss(); });
    stage.addEventListener('wheel', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const cur = Number(state.hud.val ?? (isVol ? state.volume : state.brightness) ?? 50);
      applyPct(cur + (e.deltaY < 0 ? 4 : -4));
    }, { passive: false });
  }
}

export function showHud(type = 'volume', val = null) {
  const isVol = type === 'volume';
  const curVal = (val !== null && !isNaN(val)) ? Math.max(0, Math.min(100, Math.round(val))) : (isVol ? (state.volume ?? 72) : (state.brightness ?? 86));
  const prevVal = state.hud.val ?? 50;
  const prevType = state.hud.type;

  state.hud.lastDir = curVal >= prevVal ? 'up' : 'down';
  state.hud.type = type;
  state.hud.val = curVal;
  state.hud.isMuted = isVol && curVal === 0;

  if (isVol) state.volume = curVal;
  else state.brightness = curVal;

  updateLiveSlidersDOM();

  if (state.currentPage !== 'hud-orb') {
    state.hud.returnPage = (state.currentPage === 'home' || state.currentPage === 'home-wide' || state.currentPage === 'home-grid')
      ? 'idle'
      : state.currentPage;
    if (!isVol) brightOrbAnimVal = prevVal;
    go('hud-orb');
  } else if (prevType !== type) {
    if (!isVol) brightOrbAnimVal = Math.max(0, curVal - 8);
    go('hud-orb');
  } else {
    updateHudOrbDOM();
  }

  clearTimeout(state.hud.timer);
  if (!state.hud.isDragging) {
    state.hud.timer = setTimeout(() => {
      if (state.currentPage === 'hud-orb') {
        const ret = state.hud.returnPage && state.hud.returnPage !== 'hud-orb'
          ? state.hud.returnPage
          : (state.mediaPlaying ? 'now-playing' : 'idle');
        state.hud.returnPage = null;
        go(ret);
      }
    }, 1550);
  }
}

// ── 6.8 REF-B Device Connected Card (420 x 200, r36) ──
function batteryLevelColor(pct) {
  if (typeof pct !== 'number' || Number.isNaN(pct)) return '#34C759';
  if (pct < 20) return '#FF453A';
  if (pct < 50) return '#F5D547';
  return '#34C759';
}

function renderSymmetricArcSvg(idPrefix, pct, side = 'left') {
  const cx = 66, cy = 62, r = 46;
  // 150-degree outer sweep: left spans 105 deg -> 255 deg, right spans 75 deg -> -75 deg
  const startDeg = side === 'left' ? 115 : 65;
  const sweepDeg = side === 'left' ? 150 : -150;
  const ptAt = (deg) => {
    const rad = (deg * Math.PI) / 180;
    return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)];
  };
  const [sx, sy] = ptAt(startDeg);
  const [ex, ey] = ptAt(startDeg + sweepDeg);
  const fullD = `M ${sx.toFixed(1)} ${sy.toFixed(1)} A ${r} ${r} 0 0 ${side === 'left' ? 1 : 0} ${ex.toFixed(1)} ${ey.toFixed(1)}`;
  const validPct = typeof pct === 'number' && !Number.isNaN(pct) ? Math.max(0, Math.min(100, pct)) : null;
  const col = batteryLevelColor(validPct);
  const tipDeg = startDeg + sweepDeg * ((validPct ?? 0) / 100);
  const [kx, ky] = ptAt(tipDeg);
  const arcLen = (Math.abs(sweepDeg) / 360) * 2 * Math.PI * r;
  const dashOffset = arcLen * (1 - ((validPct ?? 0) / 100));

  return `
    <svg class="dc-arc-svg" viewBox="0 0 132 124" aria-hidden="true">
      <defs>
        <linearGradient id="${idPrefix}-grad" x1="0%" y1="100%" x2="0%" y2="0%">
          <stop offset="0%" stop-color="${col}" stop-opacity="0.08" />
          <stop offset="100%" stop-color="${col}" stop-opacity="1" />
        </linearGradient>
      </defs>
      <path d="${fullD}" fill="none" stroke="rgba(255,255,255,0.10)" stroke-width="5" stroke-linecap="round" />
      ${validPct !== null ? `
        <path d="${fullD}" fill="none" stroke="url(#${idPrefix}-grad)" stroke-width="5" stroke-linecap="round"
              stroke-dasharray="${arcLen.toFixed(1)}" stroke-dashoffset="${dashOffset.toFixed(1)}" />
        <circle cx="${kx.toFixed(1)}" cy="${ky.toFixed(1)}" r="3.5" fill="#ffffff" />
      ` : ''}
    </svg>
  `;
}

function renderBudSvg(isRight = false) {
  return `
    <svg class="dc-bud-art ${isRight ? 'is-right' : ''}" viewBox="0 0 64 82" aria-hidden="true">
      <defs>
        <linearGradient id="dc-bud-body" x1="15%" y1="0%" x2="85%" y2="100%">
          <stop offset="0%" stop-color="#FFFFFF" />
          <stop offset="55%" stop-color="#E5E8EE" />
          <stop offset="100%" stop-color="#B9C0CC" />
        </linearGradient>
        <linearGradient id="dc-bud-stem" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="#FFFFFF" />
          <stop offset="100%" stop-color="#AEB6C4" />
        </linearGradient>
      </defs>
      <!-- Earpiece bulb -->
      <path d="M 16 14 C 24 6, 40 8, 42 22 C 44 33, 35 38, 25 36 C 17 34, 11 22, 16 14 Z" fill="url(#dc-bud-body)" />
      <!-- Inner acoustic mesh -->
      <ellipse cx="22" cy="21" rx="3.4" ry="5.5" transform="rotate(-12 22 21)" fill="#22262E" />
      <rect x="30" y="16" width="3" height="8" rx="1.5" fill="#4B5260" opacity="0.65" />
      <!-- Stem -->
      <path d="M 27 33 L 36 33 L 33 70 C 32.8 73, 28.5 73, 28.2 70 Z" fill="url(#dc-bud-stem)" />
      <!-- Metal charge ring -->
      <rect x="28.3" y="68" width="4.6" height="3.2" rx="1.6" fill="#94A3B8" />
    </svg>
  `;
}

function renderDeviceConnect() {
  const dev = state.device || {};
  const name = dev.name || 'Bluetooth Audio';
  const statusText = dev.phase === 'connecting' ? 'Connecting...'
    : dev.phase === 'error' ? 'Unavailable'
    : dev.phase === 'disconnected' ? 'Disconnected'
    : 'Connected';
  const batt = dev.battery || {};
  const lVal = typeof batt.l === 'number' ? Math.round(batt.l) : null;
  const rVal = typeof batt.r === 'number' ? Math.round(batt.r) : null;
  const singleVal = typeof batt.case === 'number' ? Math.round(batt.case) : (typeof batt.level === 'number' ? Math.round(batt.level) : null);
  const isSingle = dev.kind === 'headphones' || dev.kind === 'speaker' || (lVal === null && rVal === null && singleVal !== null);
  const col = batteryLevelColor(singleVal ?? lVal ?? rVal);

  return `
    <div class="device-card-stage" id="device-card-stage" data-hit="true" role="region" aria-label="${name} ${statusText}">
      <div class="dc-ambient-glow" style="--dc-glow: color-mix(in oklab, ${col} 14%, transparent);"></div>

      <button type="button" class="dc-close-btn" id="device-close-btn" aria-label="Close device card">
        ${icon('x', { size: 15 })}
      </button>

      <div class="dc-header">
        <div class="dc-device-name">${name}</div>
        <div class="dc-status-line" style="color:${dev.phase === 'error' ? '#FF453A' : '#34C759'}">${statusText}</div>
      </div>

      ${isSingle ? `
        <div class="dc-single-stage">
          <div class="dc-single-gauge">
            ${renderSymmetricArcSvg('dc-single', singleVal ?? 0, 'left')}
            ${icon('headphones', { size: 36, color: '#ffffff' })}
          </div>
          <div class="dc-center-hero">
            <div class="dc-hero-pct">${singleVal !== null ? `${singleVal}%` : '-'}</div>
            <div class="dc-hero-sub">${icon('battery', { size: 13 })}<span>battery</span></div>
          </div>
        </div>
      ` : `
        <div class="dc-buds-stage">
          <div class="dc-bud-unit">
            ${renderSymmetricArcSvg('dc-left', lVal, 'left')}
            ${renderBudSvg(false)}
            <span class="dc-side-pill">L ${lVal !== null ? `${lVal}%` : '-'}</span>
          </div>

          <div class="dc-center-hero">
            <div class="dc-hero-pct">${singleVal !== null ? `${singleVal}%` : '-'}</div>
            <div class="dc-hero-sub">${icon('battery', { size: 13 })}<span>${batt.case !== null ? 'Case' : 'battery'}</span></div>
          </div>

          <div class="dc-bud-unit">
            ${renderSymmetricArcSvg('dc-right', rVal, 'right')}
            ${renderBudSvg(true)}
            <span class="dc-side-pill">R ${rVal !== null ? `${rVal}%` : '-'}</span>
          </div>
        </div>
      `}
    </div>
  `;
}

function attachDeviceConnectEvents() {
  const closeBtn = document.getElementById('device-close-btn');
  closeBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    clearTimeout(state.device.timer);
    clearTimeout(state.device.dismissTimer);
    go(state.prevPage || 'idle');
  });
}

export function triggerDeviceConnect(dev = {}) {
  clearTimeout(state.device.timer);
  clearTimeout(state.device.dismissTimer);

  state.device.name = dev.name || 'Bluetooth Audio';
  state.device.kind = dev.kind || 'buds';
  state.device.battery = dev.battery || { l: null, r: null, case: typeof dev.batteryPct === 'number' ? dev.batteryPct : null };
  state.device.charging = dev.charging || {};
  state.device.phase = 'connected';
  state.connectedDevice = { ...state.device };

  if (state.currentPage !== 'device-connect' && state.currentPage !== 'device-card') {
    state.prevPage = state.currentPage;
    go('device-card');
  } else {
    renderCurrentPage();
  }

  state.device.dismissTimer = setTimeout(() => {
    if (state.currentPage === 'device-card' || state.currentPage === 'device-connect') {
      go(state.mediaPlaying ? 'now-playing' : 'idle');
    }
  }, 4500);
}

export function triggerDeviceDisconnect(devName = 'Device') {
  clearTimeout(state.device.timer);
  clearTimeout(state.device.dismissTimer);
  state.device.name = devName;
  state.device.phase = 'disconnected';
  state.connectedDevice = null;
  renderCurrentPage();
  state.device.dismissTimer = setTimeout(() => {
    go(state.mediaPlaying ? 'now-playing' : 'idle');
  }, 1400);
}

// ── 3.3 VOICE CONVERSATION CARD (TRANSCRIPT + STREAMING RESPONSE) ──
function renderVoiceCard() {
  const sess = state.voiceSession;
  const phase = sess.phase || 'listening';

  return `
    <div class="voice-card-pane" data-phase="${phase}">
      <div class="voice-top-header">
        <div class="voice-eyebrow-tag">
          <span class="voice-mic-indicator"></span>
          <span>${phase.toUpperCase()}</span>
        </div>

        <!-- 5-bar Waveform Glyph at Top Center (Indigo #7C83FF) -->
        <div class="voice-waveform-glyph ${phase}">
          <span class="vw-bar"></span>
          <span class="vw-bar"></span>
          <span class="vw-bar"></span>
          <span class="vw-bar"></span>
          <span class="vw-bar"></span>
        </div>

        <button class="glass-btn" id="voice-card-close-btn" style="width:26px;height:26px;" aria-label="Close">
          ${icon('close', { size: 12 })}
        </button>
      </div>

      <div class="voice-content-body">
        ${sess.userPrompt ? `
          <div class="voice-user-line">
            <span class="voice-user-tag">YOU SAID</span>
            <span>${sess.userPrompt}</span>
          </div>
        ` : ''}

        <div class="voice-text-stream" id="voice-stream-text">
          ${phase === 'listening' ? `
            <span class="text-token-confirmed">${sess.confirmedText}</span>
            <span class="text-token-interim">${sess.interimText}</span>
            <span class="text-caret-pulse"></span>
          ` : phase === 'thinking' ? `
            <span style="color:var(--text-2);font-style:italic;">Sakhi is thinking…</span>
            <span class="text-caret-pulse"></span>
          ` : `
            <span class="text-token-confirmed">${sess.responseText}</span>
            ${phase === 'responding' ? `<span class="text-caret-pulse"></span>` : ''}
          `}
        </div>
      </div>

      <div class="voice-footer-row">
        <div class="voice-chips-group ${phase === 'done' ? 'visible' : ''}">
          <button class="voice-action-chip" data-chip="repeat">Please repeat</button>
          <button class="voice-action-chip" data-chip="thanks">Got it, Thanks!</button>
        </div>

        <button class="voice-stop-btn" id="voice-stop-circle" title="Stop" aria-label="Stop Voice">
          <div class="stop-glyph"></div>
        </button>
      </div>
    </div>
  `;
}

function attachVoiceCardEvents() {
  const closeBtn = document.getElementById('voice-card-close-btn');
  if (closeBtn) {
    closeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      clearTimeout(state.voiceSession.tokenTimer);
      clearTimeout(state.voiceSession.autoCloseTimer);
      go(state.prevPage || 'idle');
    });
  }

  const stopBtn = document.getElementById('voice-stop-circle');
  if (stopBtn) {
    stopBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      clearTimeout(state.voiceSession.tokenTimer);
      state.voiceSession.phase = 'done';
      renderCurrentPage();
    });
  }

  document.querySelectorAll('.voice-action-chip').forEach(chip => {
    chip.addEventListener('click', (e) => {
      e.stopPropagation();
      const action = chip.getAttribute('data-chip');
      if (action === 'repeat') {
        simulateVoiceTurn(state.voiceSession.userPrompt, state.voiceSession.fullResponse);
      } else {
        go('idle');
      }
    });
  });
}

export function triggerVoiceCard(initialPrompt = '') {
  clearTimeout(state.voiceSession.tokenTimer);
  clearTimeout(state.voiceSession.autoCloseTimer);

  state.voiceSession.phase = 'listening';
  state.voiceSession.userPrompt = '';
  state.voiceSession.confirmedText = initialPrompt || 'Okay, so you just have to walk straight';
  state.voiceSession.interimText = ' and turn left...';
  state.voiceSession.responseText = '';
  state.voiceSession.fullResponse = 'Got it! Turn left at the crossroads and the destination is on your right.';

  if (state.currentPage !== 'voice') {
    state.prevPage = state.currentPage;
    go('voice');
  } else {
    renderCurrentPage();
  }

  state.voiceSession.tokenTimer = setTimeout(() => {
    state.voiceSession.phase = 'thinking';
    state.voiceSession.userPrompt = (state.voiceSession.confirmedText + state.voiceSession.interimText).trim();
    renderCurrentPage();

    state.voiceSession.tokenTimer = setTimeout(() => {
      state.voiceSession.phase = 'responding';
      streamVoiceResponse(state.voiceSession.fullResponse);
    }, 900);
  }, 1600);
}

export function simulateVoiceTurn(prompt, response) {
  clearTimeout(state.voiceSession.tokenTimer);
  clearTimeout(state.voiceSession.autoCloseTimer);

  state.voiceSession.phase = 'thinking';
  state.voiceSession.userPrompt = prompt || 'What is my schedule today?';
  state.voiceSession.fullResponse = response || 'You have a design review at 2:00 PM and focus block at 4:30 PM.';
  state.voiceSession.responseText = '';

  if (state.currentPage !== 'voice') {
    state.prevPage = state.currentPage;
    go('voice');
  } else {
    renderCurrentPage();
  }

  setTimeout(() => {
    state.voiceSession.phase = 'responding';
    streamVoiceResponse(state.voiceSession.fullResponse);
  }, 750);
}

function streamVoiceResponse(fullText) {
  const words = fullText.split(' ');
  let idx = 0;
  state.voiceSession.responseText = '';

  const interval = setInterval(() => {
    if (idx < words.length) {
      state.voiceSession.responseText += (idx === 0 ? '' : ' ') + words[idx];
      idx++;
      const textEl = document.getElementById('voice-stream-text');
      if (textEl) {
        textEl.innerHTML = `<span class="text-token-confirmed">${state.voiceSession.responseText}</span><span class="text-caret-pulse"></span>`;
      }
    } else {
      clearInterval(interval);
      state.voiceSession.phase = 'done';
      renderCurrentPage();

      state.voiceSession.autoCloseTimer = setTimeout(() => {
        const pane = document.querySelector('.voice-card-pane');
        if (pane && !pane.matches(':hover') && state.currentPage === 'voice') {
          go(state.prevPage || 'idle');
        }
      }, 8000);
    }
  }, 65);
}
