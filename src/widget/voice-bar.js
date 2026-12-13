// src/widget/voice-bar.js — Sakhi Dynamic Pill Voice & Caption Bar (Video-Matched Liquid Glass Shader)
import { icon } from '../shared/icons.js';
import { registry } from '../shared/registry.js';
import { mountAurora } from '../shared/aurora-gl.ts';
import { mountWidgetAsciiOrb, resolveWidgetPersona } from './ascii-orb';
import { API_BASE } from '../api';

let activeWave = null;
let widgetOrbCtrl = null;
let currentOrbAgent = 'sakhi';
let collapseTimer = null;
let voiceAuroraCtrl = null;
let voiceAuroraBaseOpts = null;
let voiceLevel = 0;
let auroraPhase = '';
const AGENT_AURORA_STOPS = {
  sakhi: ['#18bba4', '#39d7f1', '#628cff', '#b586ee', '#ffad80'],
  vision: ['#facc15', '#f59e0b', '#38bdf8', '#fde047', '#fbbf24'],
  friday: ['#fb7185', '#f472b6', '#fbbf24', '#f97316', '#fda4af'],
  edith: ['#22d3ee', '#3b82f6', '#0ea5e9', '#67e8f9', '#60a5fa'],
  ultron: ['#ef4444', '#f97316', '#dc2626', '#fb7185', '#b91c1c'],
  dume: ['#34d399', '#84cc16', '#facc15', '#10b981', '#a3e635'],
};
function auroraStopsFor(agent) {
  const key = String(agent || currentOrbAgent || 'sakhi').toLowerCase();
  return AGENT_AURORA_STOPS[key] || AGENT_AURORA_STOPS.sakhi;
}
const voiceAuroraStops = AGENT_AURORA_STOPS.sakhi;
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

function renderTypedWordsHtml(text) {
  const s = String(text || '');
  if (!s) return '';
  return s.split(/(\s+)/).map((tok) =>
    /^\s+$/.test(tok) ? escHtml(tok) : `<span class="vb-word">${escHtml(tok)}</span>`
  ).join('');
}

function escHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch]));
}

function chromeLogoSvg() {
  return `<svg class="vb-chrome-mark" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
    <circle cx="12" cy="12" r="9.5" fill="#1a1d24" stroke="rgba(255,255,255,0.22)" stroke-width="1"/>
    <path d="M12 3.2A8.8 8.8 0 0 1 19.6 7.6H12A4.4 4.4 0 0 0 7.6 12L4.2 6.1A8.8 8.8 0 0 1 12 3.2Z" fill="#EA4335"/>
    <path d="M4.2 6.1L8.1 12.8A4.4 4.4 0 0 0 12 16.4L8.6 22.3A8.8 8.8 0 0 1 4.2 6.1Z" fill="#34A853"/>
    <path d="M19.6 7.6A8.8 8.8 0 0 1 8.6 22.3L12 16.4A4.4 4.4 0 0 0 16.4 12H12V7.6Z" fill="#FBBC05"/>
    <circle cx="12" cy="12" r="4.1" fill="#ffffff"/>
    <circle cx="12" cy="12" r="2.9" fill="#4285F4"/>
  </svg>`;
}

function renderProfileChoices(clarification) {
  if (!clarification?.choices?.length) return '';
  const isProfileList = clarification.choices.some(c => c?.kind === 'profile');
  if (isProfileList) {
    const chips = clarification.choices.map((choice, index) => {
      const num = index + 1;
      const label = String(choice.label || `Profile ${num}`);
      const tip = choice.detail ? `${num}. ${label} (${choice.detail})` : `${num}. ${label}`;
      const picture = typeof choice.image === 'string' && choice.image.startsWith('/api/browser-profiles/') ? `${API_BASE}${choice.image}` : '';
      const initials = label.trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase() || String(num);
      return `<button type="button" class="vb-profile-chip" data-profile-number="${num}" aria-label="${escHtml(tip)}" title="${escHtml(tip)}">
        <span class="vb-profile-chip-num">${num}</span>
        <span class="vb-profile-chip-logo vb-profile-avatar" aria-hidden="true">
          <span class="vb-profile-chip-init"${picture ? ' hidden' : ''}>${escHtml(initials)}</span>
          ${picture ? `<img src="${escHtml(picture)}" alt="" draggable="false" />` : ''}
          <span class="vb-profile-chip-chrome">${chromeLogoSvg()}</span>
        </span>
      </button>`;
    }).join('');
    return `<div class="vb-profile-list vb-profile-list--horizontal" role="group" aria-label="${escHtml(clarification.question || 'Choose a Chrome profile')}">${chips}</div>`;
  }

  const choices = clarification.choices.map((choice, index) => {
    const num = index + 1;
    const label = String(choice.label || 'Choice');
    const detail = choice.detail ? String(choice.detail) : '';
    const badge = choice.badge ? String(choice.badge) : '';
    return `<button type="button" class="vb-profile glass-btn" data-profile-number="${num}" aria-label="${escHtml(`${num}. ${label}`)}" title="${escHtml(label)}">
      <span class="vb-profile-num">${num}</span>
      <span class="vb-profile-meta">
        <span class="vb-profile-name">${escHtml(label)}</span>
        ${detail ? `<span class="vb-profile-detail">${escHtml(detail)}</span>` : ''}
      </span>
      ${badge ? `<span class="vb-profile-badge">${escHtml(badge)}</span>` : ''}
    </button>`;
  }).join('');
  return `<div class="vb-profile-list vb-profile-list--linear" role="group" aria-label="${escHtml(clarification.question || 'Choose an option')}">${choices}</div>`;
}

function pencilGlyphSvg() {
  return `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M12 20h9" />
    <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
  </svg>`;
}

export function renderMusicWaveSvg() {
  return `
    <svg class="vb-music-wave" viewBox="0 0 88 26" width="52" height="18" aria-hidden="true">
      <defs>
        <linearGradient id="vb-wave-grad-1" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="var(--home-gradient-color, #ff3b30)" />
          <stop offset="30%" stop-color="#ff9500" />
          <stop offset="58%" stop-color="#34c759" />
          <stop offset="82%" stop-color="var(--dock-grad-color-2, #00c7be)" />
          <stop offset="100%" stop-color="#af52de" />
        </linearGradient>
        <linearGradient id="vb-wave-grad-2" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="var(--dock-grad-color-2, #38bdf8)" stop-opacity="0.7" />
          <stop offset="50%" stop-color="#ffffff" stop-opacity="0.85" />
          <stop offset="100%" stop-color="var(--home-gradient-color, #ff3b30)" stop-opacity="0.7" />
        </linearGradient>
      </defs>
      <g class="vb-wave-shift">
        <path class="vb-wave-path vb-wave-path-1"
              d="M -22 13 C -16 3 -10 23 -4 13 C 2 3 8 23 14 13 C 20 3 26 23 32 13 C 38 3 44 23 50 13 C 56 3 62 23 68 13 C 74 3 80 23 86 13 C 92 3 98 23 104 13"
              fill="none" stroke="url(#vb-wave-grad-1)" stroke-width="2.2" stroke-linecap="round" />
        <path class="vb-wave-path vb-wave-path-2"
              d="M -22 13 C -17 20 -11 6 -5 13 C 1 20 7 6 13 13 C 19 20 25 6 31 13 C 37 20 43 6 49 13 C 55 20 61 6 67 13 C 73 20 79 6 85 13 C 91 20 97 6 103 13"
              fill="none" stroke="url(#vb-wave-grad-2)" stroke-width="1.5" stroke-linecap="round" />
      </g>
    </svg>
  `;
}

export function renderVoiceBarStackInner(vs = {}) {
  if (vs.circledBounds) {
    const ocrText = String(vs.circledOcrText || '').trim();
    const hasOcr = Boolean(ocrText);
    const thumb = /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(vs.screenThumbnail) ? vs.screenThumbnail : '';
    return `
      <form class="vb-selection-form" id="vb-selection-form">
        <div class="vb-circled-readout glass-inset" aria-live="polite">
          ${thumb ? `<img class="vb-circled-thumb" src="${thumb}" alt="Circled region" />` : ''}
          <div class="vb-circled-text${hasOcr ? '' : ' is-empty'}">${hasOcr ? escHtml(ocrText) : 'No text detected — click Read to scan again or Ask about image.'}</div>
        </div>
        <div class="vb-search-row">
          <input type="text" class="glass-inset vb-text-input" id="vb-text-input" aria-label="Ask about the circled area" placeholder="Ask about what you circled…" />
          <button type="button" class="glass-btn vb-copy-btn" id="vb-read-selection" aria-label="Read circled text aloud">${icon('volume-2', { size: 12 })} <span>Read</span></button>
          <button type="button" class="glass-btn vb-copy-btn" id="vb-extract-selection" aria-label="${hasOcr ? 'Copy text' : 'Extract text'}" title="Copy text from the circled area">${icon('copy', { size: 12 })} <span>${hasOcr ? 'Copy' : 'Extract'}</span></button>
          <button type="submit" class="vb-ask-btn">Ask</button>
        </div>
      </form>
    `;
  }
  const phase = vs.phase || 'ready';
  const confirmed = vs.confirmedText || vs.userPrompt || '';
  const liveSpeech = String(vs.confirmedText || vs.interimText || '').trim();
  const screenResult = Boolean(vs.screenText || vs.screenAnswer);
  const spokenCaption = screenResult ? '' : (vs.spokenCaption || '');
  const response = spokenCaption || vs.responseText || '';
  const localChip = vs.localConfirmChip || '';
  const phaseLabel = voicePhaseLabel(phase);
  const screenThumbnail = /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(vs.screenThumbnail) ? vs.screenThumbnail : '';
  const showListeningLine = !vs.screenAnalysis && !response && (Boolean(liveSpeech) || phase === 'listening' || phase === 'transcribing');

  return `
      ${vs.screenAnalysis ? `<div class="vb-screen-message glass-inset" aria-label="Your message">
        ${screenThumbnail ? `<img src="${screenThumbnail}" alt="Circled screen area" />` : ''}
        <span>${escHtml(confirmed)}</span>
      </div>` : ''}
      ${showListeningLine ? `
        <div class="vb-transcript-row${liveSpeech ? '' : ' is-placeholder'}" id="vb-transcript-live" aria-live="polite">${escHtml(liveSpeech || (phase === 'transcribing' ? 'Transcribing…' : 'Listening…'))}</div>
      ` : ''}
      ${(response || phaseLabel || localChip) ? `
        <div class="vb-reply-row" id="vb-sakhi-scroll"${screenResult ? ' tabindex="0" aria-label="Screen response"' : ''}>
          ${vs.screenAnalysis ? '<div class="vb-screen-reply-label">Sakhi</div>' : ''}
          ${localChip && !response ? `<span class="vb-confirm-chip">${icon('check', { size: 11 })} ${escHtml(localChip)}</span>` : ''}
          ${phaseLabel && !response && phase !== 'listening' ? `<span class="vb-phase-text" id="vb-phase-text" role="status">${escHtml(phaseLabel)}</span>` : ''}
          <span class="vb-reply-body" id="vb-reply-body">${renderTypedWordsHtml(response)}</span>
        </div>
      ` : ''}
    ${renderProfileChoices(vs.clarification)}
    ${vs.permission ? `
      <div class="vb-permission-card" data-perm-id="${escHtml(vs.permission.id)}">
        <div class="vb-perm-text">${escHtml(vs.permission.title || 'Allow Sakhi to run this action?')}</div>
        <div class="vb-perm-btns">
          <button type="button" class="vb-perm-btn is-allow" data-perm-act="allow">Allow Once</button>
          <button type="button" class="vb-perm-btn" data-perm-act="always">Always</button>
          <button type="button" class="vb-perm-btn is-deny" data-perm-act="deny">Deny</button>
        </div>
      </div>
    ` : ''}
    ${(phase === 'reading' || screenResult || vs.pencilActive || vs.circledBounds) ? `<div class="vb-screen-actions">
      <button type="button" class="glass-btn vb-pencil-btn ${vs.pencilActive ? 'is-active' : ''}" id="vb-pencil-btn" title="Circle an area on screen to ask about it" aria-label="${vs.pencilActive ? 'Cancel screen selection' : 'Circle an area on screen'}" aria-pressed="${vs.pencilActive ? 'true' : 'false'}">
        ${pencilGlyphSvg()}
        <span>${vs.pencilActive ? 'Cancel' : 'Circle'}</span>
      </button>
      ${screenResult && phase === 'done' && response ? `
        <button type="button" class="glass-btn" id="vb-copy-screen">Copy</button>
        <button type="button" class="glass-btn" id="vb-speak-screen">Speak</button>
        ${!vs.screenAnalysis && !vs.circledBounds ? '<button type="button" class="glass-btn" id="vb-explain-screen">Ask Sakhi about it</button>' : ''}
      ` : ''}
      ${vs.screenWatchId != null ? '<button type="button" class="glass-btn" id="vb-stop-watch">Stop</button>' : ''}
    </div>` : ''}
  `;
}

export function renderVoiceBar(vs = {}) {
  const active = Boolean(vs.active || (vs.phase && vs.phase !== 'ready'));
  const phase = vs.phase || 'ready';

  if (vs.pencilActive && !vs.permission) {
    return `<div class="circle-prompt" id="voice-bar" role="dialog" aria-label="Screen selection"><span>Circle an area</span><button type="button" id="vb-close-btn" aria-label="Cancel screen selection">Cancel</button></div>`;
  }
  if (!active) {
    return `
      <div class="voice-bar voice-bar-ready" id="voice-bar" data-hit="true" data-phase="ready" role="button" tabindex="0" aria-label="Voice Transcription — Click or say Hey Sakhi">
        <div class="vb-glass-rim" aria-hidden="true"></div>
        <div class="vb-standby-transcript" id="vb-standby-transcript">
          <span class="vb-placeholder">Say “Hey Sakhi” or click to speak</span>
        </div>
      </div>
    `;
  }

  return `
    <div class="voice-bar voice-bar-active${vs.screenText || vs.screenAnswer ? ' voice-bar-screen' : ''}" id="voice-bar" data-hit="true" data-phase="${phase}" role="dialog" aria-label="Voice Assistant">
      <div class="vb-aurora-fade" aria-hidden="true">
        <div class="aurora-container vb-aurora-host">
          <canvas class="aurora-canvas"></canvas>
        </div>
      </div>
      <div class="vb-glass-rim" aria-hidden="true"></div>
      <div class="vb-lead-orb" id="vb-lead-orb" data-agent="${resolveWidgetPersona(vs.agent)}" aria-hidden="true"></div>

      <div class="vb-stream-stack">
        ${renderVoiceBarStackInner(vs)}
      </div>

      <div class="vb-actions-col">
        <button type="button" class="vb-circle-btn glass-btn" id="vb-close-btn" aria-label="Close voice bar" title="Close">
          ${icon('x', { size: 12 })}
        </button>
      </div>
    </div>
  `;
}

export function voicePhaseLabel(phase) {
  return phase === 'error' ? 'Error' : '';
}

function orbStateForPhase(phase) {
  switch (phase) {
    case 'responding': return 'speaking';
    case 'transcribing': return 'processing';
    case 'planning': return 'thinking';
    case 'reading': return 'executing';
    case 'ready':
    case 'done': return 'idle';
    default: return phase;
  }
}

export function setVoiceBarAgent(agent, orbState) {
  if (agent) currentOrbAgent = agent;
  widgetOrbCtrl?.update({ agent: currentOrbAgent, orbState: orbStateForPhase(orbState) });
  const stops = auroraStopsFor(currentOrbAgent);
  if (voiceAuroraBaseOpts) voiceAuroraBaseOpts = { ...voiceAuroraBaseOpts, colorStops: stops };
  voiceAuroraCtrl?.update({ colorStops: stops });
}

export function setVoiceBarWaveState(phase) {
  if (!activeWave || auroraPhase === phase) return;
  auroraPhase = phase;
  activeWave.dataset.phase = phase;
  voiceLevel = 0;
  widgetOrbCtrl?.update({ agent: currentOrbAgent, orbState: orbStateForPhase(phase), level: 0 });
  updateVoiceAurora();
}

export function setVoiceBarWaveAudio(metrics) {
  if (!activeWave || document.documentElement.dataset.reduceMotion === 'true' || reducedMotion.matches) return;
  const target = Math.min(1, Math.max(0, (Number(metrics?.rms) || 0) * 1.5));
  voiceLevel += (target - voiceLevel) * 0.34;
  widgetOrbCtrl?.update({ level: voiceLevel });
  updateVoiceAurora();
}

function updateVoiceAurora() {
  const active = auroraPhase && !['ready', 'done', 'error'].includes(auroraPhase);
  if (voiceAuroraCtrl && voiceAuroraBaseOpts) {
    voiceAuroraCtrl.update({
      ...voiceAuroraBaseOpts,
      amplitude: voiceAuroraBaseOpts.amplitude + voiceLevel * 0.16,
      speed: voiceAuroraBaseOpts.speed + voiceLevel * 0.45,
      opacity: active ? 0.78 + voiceLevel * 0.12 : 0.53,
      paused: !active || document.documentElement.dataset.reduceMotion === 'true',
    });
  }
}

export function setVoiceBarCaption(text) {
  const reply = document.getElementById('vb-reply-body');
  if (!reply) return;
  const status = document.getElementById('vb-phase-text');
  if (status) status.hidden = true;
  reply.innerHTML = renderTypedWordsHtml(text);
  const scroller = document.getElementById('vb-sakhi-scroll');
  if (scroller) {
    scroller.scrollLeft = scroller.scrollWidth;
    scroller.scrollTop = scroller.scrollHeight;
  }
}

export function appendVoiceBarToken(delta) {
  const reply = document.getElementById('vb-reply-body');
  if (!reply) return;
  const status = document.getElementById('vb-phase-text');
  if (status) status.hidden = true;
  const chunk = String(delta || '');
  if (!chunk) return;
  const frag = document.createDocumentFragment();
  for (const tok of chunk.split(/(\s+)/)) {
    if (!tok) continue;
    if (/^\s+$/.test(tok)) {
      frag.append(document.createTextNode(tok));
    } else {
      const span = document.createElement('span');
      span.className = 'vb-word';
      span.textContent = tok;
      frag.append(span);
    }
  }
  reply.append(frag);
  const scroller = document.getElementById('vb-sakhi-scroll');
  if (scroller) {
    scroller.scrollLeft = scroller.scrollWidth;
    scroller.scrollTop = scroller.scrollHeight;
  }
}

export function destroyVoiceBarWave() {
  if (collapseTimer) {
    registry.clearTimeout(collapseTimer);
    collapseTimer = null;
  }
  try { widgetOrbCtrl?.destroy?.(); } catch {}
  widgetOrbCtrl = null;
  try { voiceAuroraCtrl?.destroy?.(); } catch {}
  voiceAuroraCtrl = null;
  voiceAuroraBaseOpts = null;
  activeWave = null;
  voiceLevel = 0;
  auroraPhase = '';
}

export function attachVoiceBarEvents(containerEl, vs = {}, { onActivate, onReListen, isSpeaking, onChoose, onPermission, onTextSubmit, onReadSelection, onExtractSelection, onTogglePencil, onCopyScreen, onSpeakScreen, onExplainScreen, onStopWatch, onClose, onHeightNeed } = {}) {
  if (!containerEl) return;
  const bar = containerEl.querySelector('#voice-bar');
  if (!bar) return;

  destroyVoiceBarWave();

  if (bar.classList.contains('voice-bar-active')) {
    activeWave = bar;
    const host = bar.querySelector('.vb-aurora-host');
    const canvas = bar.querySelector('.aurora-canvas');
    if (host && canvas) {
      voiceAuroraBaseOpts = {
        colorStops: voiceAuroraStops,
        amplitude: 0.46,
        blend: 0.36,
        height: 0.44,
        speed: 1.25,
        scale: 1.04,
        glow: 0.42,
        brightness: 0.92,
        layers: 2,
        direction: 'bottom',
        mouseInteraction: false,
        intro: false,
        opacity: 0.72,
        paused: document.documentElement.dataset.reduceMotion === 'true',
        nativeFrameRate: true,
        dpr: 1.25,
      };
      voiceAuroraBaseOpts.colorStops = auroraStopsFor(vs.agent || currentOrbAgent);
      try { voiceAuroraCtrl = mountAurora(host, canvas, voiceAuroraBaseOpts); } catch {}
    }
    const leadOrbHost = bar.querySelector('#vb-lead-orb');
    if (leadOrbHost) {
      if (vs.agent) currentOrbAgent = vs.agent;
      widgetOrbCtrl = mountWidgetAsciiOrb(leadOrbHost, {
        agent: vs.agent || currentOrbAgent,
        orbState: orbStateForPhase(vs.orbState || (vs.active ? vs.phase : 'idle')),
        level: vs.audioLevel || 0,
      });
    }
    setVoiceBarWaveState(vs.active ? vs.phase : 'ready');
    updateVoiceAurora();
  }

  if (bar.classList.contains('voice-bar-ready')) {
    bar.addEventListener('click', (e) => {
      e.stopPropagation();
      onActivate?.();
    });
    return;
  }

  bar.querySelector('#vb-listen-btn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    onReListen?.();
  });

  const wireDynamicControls = () => {
    for (const button of bar.querySelectorAll('[data-profile-number]')) {
      button.addEventListener('click', (e) => { e.stopPropagation(); onChoose?.(button.dataset.profileNumber); });
      const img = button.querySelector('img');
      if (!img) continue;
      const showInitials = () => {
        img.remove();
        button.querySelector('.vb-profile-chip-init')?.removeAttribute('hidden');
      };
      if (img.complete && !img.naturalWidth) showInitials();
      else img.addEventListener('error', showInitials, { once: true });
    }
    bar.querySelectorAll('[data-perm-act]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const act = btn.getAttribute('data-perm-act');
        const id = btn.closest('[data-perm-id]')?.getAttribute('data-perm-id') || vs.permission?.id || '';
        onPermission?.({ id, granted: act !== 'deny', remember: act === 'always' });
      });
    });
    const textInp = bar.querySelector('#vb-text-input');
    if (textInp) {
      textInp.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        try { window.sakhi?.win?.setFocusable?.(true); window.sakhi?.win?.focus?.(); } catch {}
      });
      textInp.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') e.stopPropagation();
      });
    }
    bar.querySelector('#vb-selection-form')?.addEventListener('submit', (event) => {
      event.preventDefault();
      onTextSubmit?.(textInp.value.trim() || 'Explain what is visible in the circled area.');
    });
    bar.querySelector('#vb-read-selection')?.addEventListener('click', (e) => {
      e.stopPropagation();
      onReadSelection?.(e.currentTarget);
    });
    bar.querySelector('#vb-extract-selection')?.addEventListener('click', (e) => {
      e.stopPropagation();
      onExtractSelection?.(e.currentTarget);
    });
    bar.querySelector('#vb-copy-screen')?.addEventListener('click', onCopyScreen);
    bar.querySelector('#vb-speak-screen')?.addEventListener('click', onSpeakScreen);
    bar.querySelector('#vb-explain-screen')?.addEventListener('click', onExplainScreen);
    bar.querySelector('#vb-stop-watch')?.addEventListener('click', onStopWatch);
    bar.querySelector('#vb-pencil-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      onTogglePencil?.();
    });
  };
  wireDynamicControls();
  bar.__sakhiRewireControls = wireDynamicControls;

  bar.querySelector('#vb-close-btn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    destroyVoiceBarWave();
    onClose?.();
  });

  const scheduleAutoCollapse = () => {
    registry.clearTimeout(collapseTimer);
    if (!vs.clarification && !vs.permission && !vs.screenText && !vs.screenAnswer && !vs.pencilActive && !vs.circledBounds && (vs.phase === 'done' || vs.phase === 'error')) {
      collapseTimer = registry.setTimeout(() => {
        if (isSpeaking?.() || bar.matches(':hover') || bar.contains(document.activeElement)) {
          scheduleAutoCollapse();
          return;
        }
        destroyVoiceBarWave();
        onClose?.();
      }, 7000);
    }
  };
  scheduleAutoCollapse();

  bar.addEventListener('mouseenter', () => registry.clearTimeout(collapseTimer));
  bar.addEventListener('mouseleave', () => {
    if (vs.phase === 'done' || vs.phase === 'error') scheduleAutoCollapse();
  });

  if (onHeightNeed) {
    if (vs.clarification?.choices?.length) {
      const isProfileBar = vs.clarification.choices.some(c => c?.kind === 'profile');
      const needed = isProfileBar ? 114 : Math.min(340, 108 + vs.clarification.choices.length * 44);
      onHeightNeed(needed);
      return;
    }
    if (vs.permission) {
      if (vs.circledBounds) {
      onHeightNeed(84);
      return;
    }
    if (vs.pencilActive) {
      const stack = bar.querySelector('.vb-stream-stack');
      const contentH = Math.max(140, stack ? stack.scrollHeight : 140);
      onHeightNeed(Math.max(156, Math.min(220, contentH + 22)));
      return;
    }
    const stack = bar.querySelector('.vb-stream-stack');
      const contentH = Math.max(120, stack ? stack.scrollHeight : 120);
      onHeightNeed(Math.max(150, Math.min(200, contentH + 18)));
      return;
    }
    if (vs.circledBounds) {
      onHeightNeed(84);
      return;
    }
    if (vs.pencilActive) {
      const stack = bar.querySelector('.vb-stream-stack');
      const contentH = Math.max(140, stack ? stack.scrollHeight : 140);
      onHeightNeed(Math.max(156, Math.min(220, contentH + 22)));
      return;
    }
    const needed = 48;
    if (Math.abs(needed - (vs.height || 48)) > 2 || Math.abs(needed - bar.clientHeight) > 2) {
      onHeightNeed(needed);
    }
  }
}
