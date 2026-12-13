// src/widget/settings-page.js — Two-pane Settings (760 x 500, r32)
import { icon } from '../shared/icons.js';
import { clearLyricsCache } from '../shared/lyrics.js';
import { setWisprHotkeyDisplay } from './wispr-flow.js';
import { API_BASE } from '../api';
import { builtInVoiceAgents, listVoiceAgents, removeVoiceAgent, saveVoiceAgent } from './voice-agents.js';
import { mountWidgetAsciiOrb } from './ascii-orb';
import { SAKHI_LEADER } from '../agentRoster';
import './phone-pairing.js';

const PROVIDER_MODELS = {
  gemini: ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.5-flash-lite'],
  openai: ['gpt-4o', 'gpt-4o-mini', 'o3-mini', 'gpt-4.1'],
  anthropic: ['claude-sonnet-4-20250514', 'claude-3-5-sonnet-latest', 'claude-3-5-haiku-latest'],
  openrouter: ['anthropic/claude-sonnet-4', 'openai/gpt-4o', 'google/gemini-2.5-flash'],
  ollama: ['gemma4:e2b', 'qwen2.5:latest', 'llama3.2:latest', 'phi4-mini:latest'],
  lmstudio: ['local-model'],
  groq: ['llama-3.3-70b-versatile', 'mixtral-8x7b-32768']
};

const DEFAULT_KOKORO_VOICES = [
  'af_heart', 'af_bella', 'af_nicole', 'af_sarah', 'af_nova', 'af_sky', 'af_alloy', 'af_aoede', 'af_jessica', 'af_kore', 'af_river',
  'am_adam', 'am_michael', 'am_fenrir', 'am_liam', 'am_onyx', 'am_puck', 'am_echo', 'am_eric', 'am_santa',
  'bf_emma', 'bf_isabella', 'bf_alice', 'bf_lily',
  'bm_george', 'bm_lewis', 'bm_daniel', 'bm_fable',
];
const VALID_KOKORO_VOICE_RE = /^[a-z]{2}_[a-z0-9_]+$/i;

function sanitizeKokoroVoice(v, list = DEFAULT_KOKORO_VOICES) {
  if (typeof v === 'string' && VALID_KOKORO_VOICE_RE.test(v.trim())) {
    const clean = v.trim();
    if (!list.length || list.includes(clean)) return clean;
    return clean;
  }
  return list[0] || 'af_heart';
}

function formatKokoroVoiceLabel(id) {
  const clean = sanitizeKokoroVoice(id);
  const short = clean.replace(/^[a-z]{2}_/i, '');
  const title = short.charAt(0).toUpperCase() + short.slice(1);
  return `Kokoro · ${title} (${clean})`;
}

function formatKokoroVoiceOption(id) {
  const clean = sanitizeKokoroVoice(id);
  const prefix = clean.slice(0, 2).toLowerCase();
  const short = clean.slice(3);
  const title = short.charAt(0).toUpperCase() + short.slice(1);
  const metaMap = {
    af: 'US Female',
    am: 'US Male',
    bf: 'UK Female',
    bm: 'UK Male',
  };
  return {
    value: clean,
    label: title,
    sub: `Kokoro 82M · ${metaMap[prefix] || 'Voice'}`,
  };
}

function renderSakhiSelect({ id, value, options, ariaLabel, wide = false }) {
  const list = Array.isArray(options) && options.length ? options : [{ value: value || '', label: value || 'Select…' }];
  const activeOpt = list.find(o => String(o.value) === String(value)) || list[0];
  return `
    <div class="sakhi-select ${wide ? 'is-wide' : ''}" id="${escapeAttr(id)}" data-value="${escapeAttr(activeOpt.value)}">
      <button type="button"
              class="sakhi-select-trigger"
              aria-haspopup="listbox"
              aria-expanded="false"
              aria-label="${escapeAttr(ariaLabel || activeOpt.label)}">
        <span class="sakhi-select-label">${escapeHtml(activeOpt.label)}</span>
        <span class="sakhi-select-chevron" aria-hidden="true">${icon('chevron-down', { size: 14 })}</span>
      </button>
      <div class="sakhi-select-menu scroll-clean" role="listbox" hidden>
        ${list.map(o => {
          const isSel = String(o.value) === String(activeOpt.value);
          return `
            <button type="button"
                    class="sakhi-select-opt ${isSel ? 'is-selected' : ''}"
                    role="option"
                    aria-selected="${isSel}"
                    data-value="${escapeAttr(o.value)}">
              <span class="sakhi-select-opt-text">
                <span class="sakhi-select-opt-label">${escapeHtml(o.label)}</span>
                ${o.sub ? `<span class="sakhi-select-opt-sub">${escapeHtml(o.sub)}</span>` : ''}
              </span>
              <span class="sakhi-select-check" aria-hidden="true">${isSel ? icon('check', { size: 13 }) : ''}</span>
            </button>
          `;
        }).join('')}
      </div>
    </div>
  `;
}

function resolveApiBase() {
  if (typeof window !== 'undefined' && window.__SAKHI_API_BASE__) {
    return String(window.__SAKHI_API_BASE__).replace(/\/$/, '');
  }
  return API_BASE || 'http://127.0.0.1:4123';
}

const SECTIONS = [
  { id: 'general',     label: 'General',     icon: 'sliders' },
  { id: 'ai',          label: 'Model',       icon: 'bot' },
  { id: 'voice',       label: 'Voices',      icon: 'mic' },
  { id: 'agents',      label: 'Agents',      icon: 'sparkles' },
  { id: 'phone',       label: 'Phone',       icon: 'phone' },
  { id: 'utilities',   label: 'Utilities',   icon: 'activity' },
  { id: 'appearance',  label: 'Appearance',  icon: 'palette' },
  { id: 'privacy',     label: 'Privacy',     icon: 'shield' }
];

let activeSection = 'general';
let modelPickerProvider = '';
let modelSearchQuery = '';
let cachedAiConfig = null;
let cachedLocalModels = null;
let scanningLocalModels = false;
let cachedAutoStart = false;
let cachedVoices = [...DEFAULT_KOKORO_VOICES];
let cachedBrowserProfiles = [];
let cachedDefaultChromeProfile = '';
let cachedOpenRouterModels = null;
let loadingOpenRouterModels = false;
let openRouterFilter = 'all'; // 'all' | 'free' | 'paid'
let cachedShortcutConfigs = null;
let preloadPromise = null;

async function ensureOpenRouterModels(force = false) {
  if (cachedOpenRouterModels?.length && !force) return cachedOpenRouterModels;
  if (loadingOpenRouterModels) return cachedOpenRouterModels || [];
  loadingOpenRouterModels = true;
  try {
    let list = null;
    if (window.sakhi?.ai?.listModels) {
      list = await window.sakhi.ai.listModels('openrouter').catch(() => null);
    }
    if (!Array.isArray(list) || !list.length) {
      const res = await fetch(`${resolveApiBase()}/api/providers/openrouter/models`).catch(() => null);
      if (res?.ok) {
        const j = await res.json().catch(() => null);
        if (Array.isArray(j?.models)) list = j.models;
      }
    }
    if (!Array.isArray(list) || !list.length) {
      const res = await fetch('https://openrouter.ai/api/v1/models').catch(() => null);
      if (res?.ok) {
        const j = await res.json().catch(() => null);
        if (Array.isArray(j?.data)) {
          list = j.data.map(m => {
            const p = m.pricing?.prompt != null ? Number(m.pricing.prompt) : NaN;
            const c = m.pricing?.completion != null ? Number(m.pricing.completion) : 0;
            const isFree = String(m.id || '').endsWith(':free') || m.id === 'openrouter/free' || (Number.isFinite(p) && p === 0 && c === 0);
            return {
              id: m.id,
              name: m.name || m.id,
              isFree,
              pricePer1M: Number.isFinite(p) ? +(p * 1_000_000).toFixed(4) : undefined,
            };
          });
        }
      }
    }
    cachedOpenRouterModels = Array.isArray(list) ? list : [];
  } finally {
    loadingOpenRouterModels = false;
  }
  return cachedOpenRouterModels || [];
}

export function preloadSettingsData({ refresh = false } = {}) {
  if (preloadPromise && !refresh) return preloadPromise;
  const tasks = [];
  tasks.push(
    fetch(`${resolveApiBase()}/api/speech/status`)
      .then(r => (r.ok ? r.json() : fetch(`${resolveApiBase()}/api/voices`).then(rv => (rv.ok ? rv.json() : null))))
      .then(data => {
        const list = Array.isArray(data?.tts?.voices) ? data.tts.voices
          : (Array.isArray(data?.voices) ? data.voices : (Array.isArray(data) ? data : null));
        if (list && list.length) {
          const kokoroOnly = list
            .map(v => typeof v === 'string' ? v : (v?.id || v?.name))
            .filter(v => typeof v === 'string' && VALID_KOKORO_VOICE_RE.test(v));
          if (kokoroOnly.length) cachedVoices = kokoroOnly;
        }
      })
      .catch(() => {})
  );
  tasks.push(
    fetch(`${resolveApiBase()}/api/browser-profiles`)
      .then(r => (r.ok ? r.json() : null))
      .then(data => {
        if (Array.isArray(data?.profiles)) cachedBrowserProfiles = data.profiles;
        if (typeof data?.defaultProfileId === 'string') cachedDefaultChromeProfile = data.defaultProfileId;
      })
      .catch(() => {})
  );
  if ((!cachedAiConfig || refresh) && window.sakhi?.ai?.getConfig) {
    tasks.push(
      window.sakhi.ai.getConfig().then(cfg => {
        if (cfg) cachedAiConfig = cfg;
      }).catch(() => {})
    );
  }
  if ((!cachedLocalModels || refresh) && !scanningLocalModels && window.sakhi?.ai?.detectLocal) {
    scanningLocalModels = true;
    tasks.push(
      window.sakhi.ai.detectLocal().then(res => {
        cachedLocalModels = res || { models: [] };
        scanningLocalModels = false;
      }).catch(() => { scanningLocalModels = false; })
    );
  }
  if (window.sakhi?.sys?.getAutoStart) {
    tasks.push(
      window.sakhi.sys.getAutoStart().then(v => { cachedAutoStart = Boolean(v); }).catch(() => {})
    );
  }
  if (window.sakhi?.sys?.shortcutConfigs) {
    tasks.push(
      window.sakhi.sys.shortcutConfigs().then(cfgs => { if (cfgs) cachedShortcutConfigs = cfgs; }).catch(() => {})
    );
  }
  preloadPromise = Promise.allSettled(tasks);
  return preloadPromise;
}

export function setSettingsSection(sec) {
  modelPickerProvider = '';
  modelSearchQuery = '';
  const mapped = sec === 'performance' ? 'general' : sec;
  if (SECTIONS.some(s => s.id === mapped)) activeSection = mapped;
}

function renderTriggerFilter(targetId, activeMode = 'normal') {
  const m = activeMode === 'double_tap' || activeMode === 'long_press' ? activeMode : 'normal';
  return `
    <div class="settings-trig-filter" data-trig-filter="${escapeAttr(targetId)}" role="group" aria-label="Trigger mode">
      <button type="button" class="trig-opt ${m === 'normal' ? 'active' : ''}" data-mode="normal">Normal</button>
      <button type="button" class="trig-opt ${m === 'double_tap' ? 'active' : ''}" data-mode="double_tap">Double</button>
      <button type="button" class="trig-opt ${m === 'long_press' ? 'active' : ''}" data-mode="long_press">Long</button>
    </div>
  `;
}

export function renderSettingsPage({ state, islandSettings, chatState }) {
  const currentMeta = SECTIONS.find(s => s.id === activeSection) || SECTIONS[0];

  return `
    <div class="settings-v7-pane" id="settings-v7-root" data-hit="true" role="dialog" aria-label="Settings">
      <div class="home-gradient" aria-hidden="true"></div>
      <div class="settings-v7-sidebar glass glass--frosted dark-glass-rail">
        <div class="settings-v7-nav" id="settings-sidebar-nav">
          <div class="settings-nav-thumb" id="settings-nav-thumb"></div>
          ${SECTIONS.map(sec => `
            <button class="settings-nav-item ${sec.id === activeSection ? 'active' : ''}" data-section="${sec.id}" aria-label="${sec.label}">
              ${icon(sec.icon, { size: 16 })}
              <span>${sec.label}</span>
            </button>
          `).join('')}
        </div>
      </div>

      <div class="settings-v7-main">
        <div class="settings-v7-header">
          <button class="glass-btn settings-circle-btn" id="settings-back-btn" aria-label="Back to Home">
            ${icon('chevron-left', { size: 16 })}
          </button>
          <h2 class="settings-v7-hdr-label">${currentMeta.label}</h2>
          <button class="glass-btn settings-circle-btn" id="settings-close-btn" aria-label="Close Settings">
            ${icon('x', { size: 15 })}
          </button>
        </div>

        <div class="settings-v7-content scroll-clean" id="settings-v7-content">
          <div class="settings-v7-groups" id="settings-section-body">
            ${renderSectionBody(activeSection, { state, islandSettings, chatState })}
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderShortcutItem({ id, label, desc = '', acc = '', mode = 'normal', presets = [] }) {
  return `
    <div class="settings-item settings-shortcut-row" data-shortcut-id="${escapeAttr(id)}">
      <div class="settings-shortcut-top">
        <div class="settings-item-text">
          <div class="settings-item-label">${escapeHtml(label)}</div>
          ${desc ? `<div class="settings-item-desc">${escapeHtml(desc)}</div>` : ''}
        </div>
        ${renderTriggerFilter(id, mode)}
      </div>
      <div class="settings-shortcut-controls">
        <input type="text" readonly class="settings-glass-input settings-shortcut-input"
               data-shortcut-recorder="${escapeAttr(id)}"
               value="${escapeAttr(acc)}"
               placeholder="${mode === 'normal' ? 'Press keys (e.g. Alt+Ctrl, Ctrl+Left)' : 'Press a single button…'}"
               aria-label="${escapeAttr(label)}" />
        ${presets.map(p => `<button type="button" class="glass-btn settings-pill-btn" data-shortcut-preset="${escapeAttr(id)}" data-preset-val="${escapeAttr(p.val)}"${p.mode ? ` data-preset-mode="${escapeAttr(p.mode)}"` : ''}>${escapeHtml(p.label)}</button>`).join('')}
      </div>
    </div>
  `;
}

function renderSectionBody(sec, { state, islandSettings, chatState }) {
  if (sec === 'agents') {
    return `<section class="voice-agent-gallery" aria-label="Voice agents">
      <div id="set-voice-agent-roster" class="voice-agent-roster"></div>
      <button class="glass-btn voice-agent-add" type="button" id="set-voice-agent-new">${icon('plus', { size: 16 })} Add agent</button>
      <p id="set-voice-agent-load-status" role="status" hidden></p>
      <dialog class="voice-agent-dialog glass glass--frosted glass--r-lg" id="voice-agent-dialog" aria-labelledby="voice-agent-title">
        <form id="set-voice-agent-form">
          <header>
            <h2 id="voice-agent-title"></h2>
            <button class="glass-inset voice-agent-close" type="button" aria-label="Close agent editor">${icon('x', { size: 16 })}</button>
          </header>
          <label id="set-voice-agent-name-field">Agent name
            <input class="glass-inset" id="set-voice-agent-name" placeholder="Developer" maxlength="60">
          </label>
          <div id="set-voice-agent-profile" hidden>
            <div id="set-voice-agent-preview" aria-hidden="true"></div>
            <p id="set-voice-agent-role"></p>
          </div>
          <label id="set-voice-agent-brief-field">Instructions
            <textarea class="glass-inset" id="set-voice-agent-brief" rows="3" placeholder="Act like a practical software developer. Explain clearly and review edge cases."></textarea>
          </label>
          <details id="set-voice-helpers">
            <summary>Parallel advisers</summary>
            <div class="voice-agent-helper-list"></div>
          </details>
          <p id="set-voice-agent-status" role="status" hidden></p>
          <p id="set-voice-agent-sample-status" role="status" hidden></p>
          <footer>
            <button class="glass-inset" type="button" id="set-voice-agent-sample" hidden>Preview voice</button>
            <button class="glass-inset" type="button" id="set-voice-agent-delete" hidden>Delete</button>
            <button class="glass-inset voice-agent-primary" type="submit" id="set-voice-agent-save">Add agent</button>
            <button class="glass-inset" type="submit" id="set-voice-agent-use" value="use" hidden>Save &amp; use</button>
          </footer>
        </form>
      </dialog>
    </section>`;
  }
  if (sec === 'phone') return '<sakhi-phone-pairing></sakhi-phone-pairing>';
  if (sec === 'utilities') {
    const cpuVal = Math.max(0, Math.min(100, Math.round(state.systemStats?.cpu ?? 0)));
    const ramVal = Math.max(0, Math.min(100, Math.round(state.systemStats?.ram ?? 0)));
    const diskVal = Math.max(0, Math.min(100, Math.round(state.systemStats?.disk ?? 0)));
    return `
      <div class="settings-card-grid utilities-grid">
        <section class="settings-glass-card island-utility-card">
          <div class="utility-card-head">
            <div>
              <h3>System Telemetry</h3>
              <p class="settings-item-desc">Live hardware load across your PC</p>
            </div>
            <span class="utility-live-badge">Live</span>
          </div>
          <div class="utility-meters-stack">
            ${[['CPU', cpuVal], ['RAM', ramVal], ['Disk', diskVal]].map(([name, val]) => `
              <div class="utility-meter-row">
                <div class="utility-meter-top">
                  <span class="utility-meter-lbl">${name}</span>
                  <output class="utility-meter-val" id="island-reading-${name}">${val || '—'}%</output>
                </div>
                <div class="utility-meter-track">
                  <div class="utility-meter-fill" id="island-meter-${name}" style="width:${val}%;"></div>
                </div>
              </div>
            `).join('')}
          </div>
        </section>

        <section class="settings-glass-card island-utility-card">
          <div class="utility-card-head">
            <div>
              <h3>JSON Studio</h3>
              <p class="settings-item-desc">Format, minify, and validate JSON</p>
            </div>
            <small class="utility-status-pill" id="island-json-status" role="status"></small>
          </div>
          <div class="island-json-fields">
            <textarea id="island-json-input" aria-label="JSON input" placeholder="Paste raw JSON…" spellcheck="false"></textarea>
            <textarea id="island-json-output" aria-label="Formatted JSON" placeholder="Formatted output…" readonly></textarea>
          </div>
          <div class="island-utility-actions">
            <button type="button" class="glass-btn settings-pill-btn" id="island-json-format">Format</button>
            <button type="button" class="glass-btn settings-pill-btn" id="island-json-minify">Minify</button>
            <button type="button" class="glass-btn settings-pill-btn" id="island-json-copy" disabled>Copy</button>
          </div>
        </section>
      </div>
    `;
  }
  if (sec === 'profile') return `<form class="settings-profile-form settings-group glass-inset"><label>Display name<input name="profileName" maxlength="40" autocomplete="given-name" placeholder="Your name"></label><label>Weather city<input name="weatherCity" maxlength="80" placeholder="City or town"></label><button class="glass-btn settings-pill-btn" type="submit">Save profile</button></form>`;
  if (sec === 'general') {
    const isOn = (state.sakhiMasterMode || 'ON') !== 'OFF';
    const isNotch = Boolean(islandSettings.notchAttached);
    const radius = Number(islandSettings.cornerRadius || 24);
    const autoCollapse = Boolean(islandSettings.dismissOnOutsideClick);
    const showOrb = islandSettings.showOrb ?? true;
    const perfMode = Boolean(islandSettings.perfMode);
    const cfgs = cachedShortcutConfigs || {};
    const scVal = (k, fallback) => cfgs[k]?.accelerator ?? fallback;
    const scMode = (k) => cfgs[k]?.mode || 'normal';

    return `
      <div class="settings-group-heading">Keyboard Shortcuts</div>
      <div class="settings-group glass-surface">
        ${renderShortcutItem({
          id: 'quickAsk',
          label: 'Centered ask bar shortcut',
          desc: 'Open Spotlight search & quick ask. Use Double or Long for single-button triggers.',
          acc: scVal('quickAsk', 'Ctrl+Shift+Space'),
          mode: scMode('quickAsk'),
          presets: [{ label: 'Default', val: 'Ctrl+Shift+Space' }],
        })}
        ${renderShortcutItem({
          id: 'chat',
          label: 'Side chat shortcut',
          desc: 'Toggle Sakhi Side Chat from any app.',
          acc: scVal('chat', islandSettings.chatShortcut ?? 'Ctrl+Alt+J'),
          mode: scMode('chat'),
          presets: [{ label: 'Default', val: 'Ctrl+Alt+J' }, { label: 'Disable', val: '' }],
        })}
        ${renderShortcutItem({
          id: 'dictation',
          label: 'Dictation shortcut',
          desc: 'Click the field and press keys (e.g. CapsLock, Alt+Z, Alt+Ctrl, or single button in Double/Long).',
          acc: scVal('dictation', islandSettings.dictationHotkey || 'CapsLock'),
          mode: scMode('dictation') || 'long_press',
          presets: [
            { label: 'Caps Lock (Long)', val: 'CapsLock', mode: 'long_press' },
            { label: 'Alt+Z', val: 'Alt+Z', mode: 'normal' },
            { label: 'Ctrl+Win', val: 'Ctrl+Win', mode: 'normal' },
          ],
        })}
        ${[
          ['voice', 'Voice bar shortcut', 'Ctrl+Space'],
          ['island', 'Island shortcut', 'Alt+Space'],
          ['master', 'Turn Sakhi on/off shortcut', 'Ctrl+Alt+S'],
          ['circle', 'Circle to search shortcut', 'Ctrl+Alt+C'],
        ].map(([id, label, def]) => renderShortcutItem({
          id,
          label,
          acc: scVal(id, def),
          mode: scMode(id),
        })).join('')}
      </div>

      <div class="settings-group-heading">System &amp; Controls</div>
      <div class="settings-card-grid">
        <div class="settings-glass-card">
          <div class="settings-card-top">
            <div>
              <div class="settings-item-label">Sakhi Assistant</div>
              <div class="settings-item-desc">Keep island active at screen top</div>
            </div>
          </div>
          <div class="segmented-control" id="set-master-pill">
            <div class="segmented-thumb"></div>
            <button class="segmented-opt ${isOn ? 'active' : ''}" data-val="ON">On</button>
            <button class="segmented-opt ${!isOn ? 'active' : ''}" data-val="OFF">Off</button>
          </div>
        </div>

        <div class="settings-glass-card">
          <div class="settings-card-top">
            <div>
              <div class="settings-item-label">Placement</div>
              <div class="settings-item-desc">Notch or floating pill</div>
            </div>
          </div>
          <div class="segmented-control" id="set-notch-pill">
            <div class="segmented-thumb"></div>
            <button class="segmented-opt ${isNotch ? 'active' : ''}" data-val="notch">Notch</button>
            <button class="segmented-opt ${!isNotch ? 'active' : ''}" data-val="floating">Floating</button>
          </div>
        </div>

        <div class="settings-glass-card">
          <div class="settings-card-top">
            <div>
              <div class="settings-item-label">Corner Edge</div>
              <div class="settings-item-desc">Compact surface curvature</div>
            </div>
          </div>
          <div class="segmented-control" id="set-radius-pill">
            <div class="segmented-thumb"></div>
            <button class="segmented-opt ${radius === 18 ? 'active' : ''}" data-val="18">18</button>
            <button class="segmented-opt ${radius === 22 ? 'active' : ''}" data-val="22">22</button>
            <button class="segmented-opt ${radius === 24 ? 'active' : ''}" data-val="24">24</button>
            <button class="segmented-opt ${radius === 30 ? 'active' : ''}" data-val="30">30</button>
          </div>
        </div>

        <div class="settings-glass-card">
          <div class="settings-card-row">
            <div>
              <div class="settings-item-label">Performance Mode</div>
              <div class="settings-item-desc">Reduce canvas FPS &amp; heavy blur layers</div>
            </div>
            <button type="button" class="toggle-switch ${perfMode ? 'active' : ''}" id="set-perf-toggle" role="switch" aria-checked="${perfMode}" aria-label="Performance mode">
              <span class="toggle-thumb"></span>
            </button>
          </div>
        </div>

        <div class="settings-glass-card">
          <div class="settings-card-row">
            <div>
              <div class="settings-item-label">Auto-Collapse</div>
              <div class="settings-item-desc">Collapse on outside click</div>
            </div>
            <button type="button" class="toggle-switch ${autoCollapse ? 'active' : ''}" id="set-autocollapse-toggle" role="switch" aria-checked="${autoCollapse}" aria-label="Auto-collapse on outside click">
              <span class="toggle-thumb"></span>
            </button>
          </div>
        </div>

        <div class="settings-glass-card">
          <div class="settings-card-row">
            <div>
              <div class="settings-item-label">Start with Windows</div>
              <div class="settings-item-desc">Launch automatically on sign in</div>
            </div>
            <button type="button" class="toggle-switch ${cachedAutoStart ? 'active' : ''}" id="set-autostart-toggle" role="switch" aria-checked="${cachedAutoStart}" aria-label="Start with Windows">
              <span class="toggle-thumb"></span>
            </button>
          </div>
        </div>

        <div class="settings-glass-card">
          <div class="settings-card-row">
            <div>
              <div class="settings-item-label">Floating Orb</div>
              <div class="settings-item-desc">Sleeping orb at corner when off</div>
            </div>
            <button type="button" class="toggle-switch ${showOrb ? 'active' : ''}" id="set-orb-toggle" role="switch" aria-checked="${showOrb}" aria-label="Show orb at top-right">
              <span class="toggle-thumb"></span>
            </button>
          </div>
        </div>

        <div class="settings-glass-card">
          <div class="settings-card-top">
            <div>
              <div class="settings-item-label">Default Chrome Profile</div>
              <div class="settings-item-desc">Default profile for browser tasks</div>
            </div>
          </div>
          ${renderSakhiSelect({
            id: 'set-chrome-profile-select',
            value: cachedDefaultChromeProfile || cachedBrowserProfiles[0]?.id || 'chrome:Default',
            ariaLabel: 'Default Chrome Profile',
            wide: true,
            options: cachedBrowserProfiles.length
              ? cachedBrowserProfiles.map((p, idx) => ({
                  value: p.id,
                  label: p.directory === 'Default' ? `${p.name} (Main)` : p.name,
                  sub: p.email || `${p.browserName || 'Chrome'} · Profile ${idx + 1}`,
                }))
              : [{ value: 'chrome:Default', label: 'Main Profile (Default)', sub: 'Chrome Default' }],
          })}
        </div>
      </div>
    `;
  }

  if (sec === 'ai') {
    const cfg = cachedAiConfig || { selectedProvider: 'anthropic', providers: {} };
    const activeProvider = cfg.selectedProvider || 'anthropic';
    const sel = modelPickerProvider || activeProvider;
    const pInfo = cfg.providers?.[sel] || { model: '', baseUrl: '', maskedKey: '', hasKey: false };
    const consent = Boolean(chatState?.consentGiven);
    const copyPopup = Boolean(islandSettings.offerClipboardAsk);
    const askSwitchModel = islandSettings.askToChangeModels ?? true;

    const providerChoices = [
      { id: 'openrouter', label: 'OpenRouter' },
      { id: 'gemini', label: 'Gemini' },
      { id: 'anthropic', label: 'Claude' },
      { id: 'openai', label: 'OpenAI' },
      { id: 'ollama', label: 'Ollama (Local)' },
      { id: 'lmstudio', label: 'LM Studio (Local)' },
      { id: 'groq', label: 'Groq' }
    ];
    if (!providerChoices.some(p => p.id === sel)) {
      providerChoices.push({ id: sel, label: pInfo.label || sel });
    }
    const localItems = (cachedLocalModels?.models || []).filter(m => {
      const mp = String(m.provider || '').toLowerCase();
      const me = String(m.engine || '').toLowerCase();
      if (sel === 'ollama') return mp === 'ollama' || me.includes('ollama');
      if (sel === 'lmstudio') return mp === 'lmstudio' || me.includes('lm studio') || me.includes('llama.cpp') || me.includes('gpt4all') || me.includes('gguf') || (!me.includes('ollama') && mp !== 'ollama');
      return false;
    });
    const isLocalSel = sel === 'ollama' || sel === 'lmstudio';
    const localOptionMap = new Map();
    if (isLocalSel) {
      for (const m of localItems) {
        if (!m?.name) continue;
        const sizeLabel = m.sizeGB ? `${m.sizeGB} GB` : (m.paramSize || (m.live ? 'Live' : 'On disk'));
        localOptionMap.set(m.name, { value: m.name, label: m.name, sub: `${m.engine || 'Local'} · ${sizeLabel}` });
      }
      for (const m of [...(pInfo.models || []), ...(PROVIDER_MODELS[sel] || []), ...(pInfo.model ? [pInfo.model] : [])]) {
        if (m && !localOptionMap.has(m)) {
          localOptionMap.set(m, { value: m, label: m, sub: sel === 'ollama' ? 'Ollama preset' : 'Local endpoint' });
        }
      }
    }

    const openRouterPool = (cachedOpenRouterModels && cachedOpenRouterModels.length)
      ? cachedOpenRouterModels
      : [
          { id: 'openrouter/free', name: 'OpenRouter Free Auto', isFree: true },
          { id: 'meta-llama/llama-3.3-70b-instruct:free', name: 'Llama 3.3 70B (Free)', isFree: true },
          { id: 'google/gemma-3-27b-it:free', name: 'Gemma 3 27B (Free)', isFree: true },
          { id: 'qwen/qwen3-32b:free', name: 'Qwen 3 32B (Free)', isFree: true },
          { id: 'anthropic/claude-sonnet-4', name: 'Claude Sonnet 4', isFree: false },
          { id: 'openai/gpt-4o', name: 'GPT-4o', isFree: false },
          { id: 'google/gemini-2.5-flash', name: 'Gemini 2.5 Flash', isFree: false },
        ];
    const isOrFree = (m) => Boolean(m?.isFree || String(m?.id || '').endsWith(':free') || m?.id === 'openrouter/free' || m?.pricePer1M === 0);
    const filteredOr = openRouterPool.filter(m => {
      if (openRouterFilter === 'free') return isOrFree(m);
      if (openRouterFilter === 'paid') return !isOrFree(m);
      return true;
    });

    const modelOptions = sel === 'openrouter'
      ? filteredOr.map(m => ({
          value: m.id,
          label: m.id,
          sub: isOrFree(m) ? 'Free' : 'Paid',
        }))
      : (isLocalSel
          ? Array.from(localOptionMap.values())
          : Array.from(new Set([...(pInfo.models || []), ...(PROVIDER_MODELS[sel] || []), ...(pInfo.model ? [pInfo.model] : [])].filter(Boolean))).map(m => ({ value: m, label: m })));

    const modelList = modelOptions.map(o => o.value);
    const currentModel = pInfo.model || modelList[0] || '';

    const filteredModelOptions = modelOptions.filter(o => {
      const q = modelSearchQuery.trim().toLowerCase();
      if (!q) return true;
      return String(o.label || '').toLowerCase().includes(q)
        || String(o.value || '').toLowerCase().includes(q)
        || String(o.sub || '').toLowerCase().includes(q);
    });

    return `
      <div class="settings-ai-page">
        <div class="settings-item settings-provider-field">
          <div class="settings-item-text">
            <div class="settings-item-label">Provider</div>
            <div class="settings-item-desc">Choose AI backend or local runtime</div>
          </div>
          ${renderSakhiSelect({ id: 'settings-provider-select', value: sel, ariaLabel: 'Provider',
            options: providerChoices.map(p => ({ value: p.id, label: p.label })) })}
        </div>
            <div class="settings-model-body">

        ${sel === 'openrouter' ? `
          <div class="settings-item">
            <div class="settings-item-text">
              <div class="settings-item-label">OpenRouter Tier</div>
              <div class="settings-item-desc">${loadingOpenRouterModels ? 'Fetching OpenRouter catalog…' : `Showing ${filteredOr.length} ${openRouterFilter === 'all' ? '' : openRouterFilter + ' '}model(s)`}</div>
            </div>
            <div class="segmented-control" id="set-openrouter-filter-pill">
              <div class="segmented-thumb"></div>
              <button class="segmented-opt ${openRouterFilter === 'all' ? 'active' : ''}" data-val="all">All</button>
              <button class="segmented-opt ${openRouterFilter === 'free' ? 'active' : ''}" data-val="free">Free</button>
              <button class="segmented-opt ${openRouterFilter === 'paid' ? 'active' : ''}" data-val="paid">Paid</button>
            </div>
          </div>
        ` : ''}

        <div class="settings-item settings-model-list">
          <div class="settings-model-list-head">
            <div class="settings-item-text">
              <div class="settings-item-label">Model</div>
              <div class="settings-item-desc" id="set-model-match-count">Model for ${escapeHtml(pInfo.label || sel)}${isLocalSel ? ` (${localOptionMap.size} available)` : ` · ${filteredModelOptions.length} shown`}</div>
            </div>
            <input type="search"
                   class="settings-glass-input settings-model-search"
                   id="set-model-search"
                   value="${escapeAttr(modelSearchQuery)}"
                   placeholder="Search models…"
                   aria-label="Search provider models" />
          </div>
          <div class="settings-model-options" role="group" aria-label="Available models">
            ${[...filteredModelOptions, { value: '__custom__', label: 'Custom model ID…' }].map(o => `<label data-model-search="${escapeAttr(`${o.label} ${o.value} ${o.sub || ''}`.toLowerCase())}">
              <input type="radio" name="settings-ai-model" value="${escapeAttr(o.value)}" ${(modelList.includes(currentModel) ? currentModel : '__custom__') === o.value ? 'checked' : ''}>
              <span>${escapeHtml(o.label)}${o.sub ? `<small>${escapeHtml(o.sub)}</small>` : ''}</span>
            </label>`).join('')}
          </div>
        </div>

        <div class="settings-item" id="set-ai-custom-model-row" ${(!currentModel || modelList.includes(currentModel)) ? 'hidden' : ''}>
          <div class="settings-item-text">
            <div class="settings-item-label">Custom Model ID</div>
            <div class="settings-item-desc">Enter exact model identifier</div>
          </div>
          <input type="text" class="settings-glass-input" id="set-ai-model-input" value="${escapeAttr(currentModel)}" placeholder="Model ID" aria-label="Model identifier" />
        </div>

        <div class="settings-item">
          <div class="settings-item-text">
            <div class="settings-item-label">API Key</div>
            <div class="settings-item-desc" id="set-ai-key-desc">${(sel === 'ollama' || sel === 'lmstudio') ? 'Local server requires no key' : (pInfo.hasKey ? `Saved (${pInfo.maskedKey})` : 'Paste your API key to test the connection')}</div>
          </div>
          <div class="settings-key-bar" id="set-ai-key-bar">
            <div class="settings-key-row">
              <input type="password" class="settings-glass-input" id="set-ai-key-input" placeholder="${(sel === 'ollama' || sel === 'lmstudio') ? 'Optional' : (pInfo.hasKey ? pInfo.maskedKey : 'Paste API key…')}" aria-label="API Key" />
              <button class="glass-btn settings-pill-btn" id="set-ai-save-key-btn">Save key</button>
              <button class="glass-btn settings-pill-btn" id="set-ai-test-btn">Test connection</button>
            </div>
            <div class="settings-key-feedback" id="set-ai-key-feedback" role="status"></div>
          </div>
        </div>

        <div class="settings-item">
          <div class="settings-item-text">
            <div class="settings-item-label">Custom Base URL</div>
            <div class="settings-item-desc">Optional OpenAI-compatible or local endpoint</div>
          </div>
          <input type="text" class="settings-glass-input wide" id="set-ai-baseurl-input" value="${escapeAttr(pInfo.baseUrl || '')}" placeholder="https://..." aria-label="Custom base URL" />
        </div>

        <div class="settings-item">
          <div class="settings-item-text" style="width:100%;">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
              <div>
                <div class="settings-item-label">Local Models on Device (≤ 4B)</div>
                <div class="settings-item-desc">${scanningLocalModels ? 'Scanning GPU, RAM & compatible ≤ 4B models…' : (() => {
                  const hw = cachedLocalModels?.hardware;
                  const hwText = hw ? `${hw.gpuName}${hw.gpuVramGB ? ` (${hw.gpuVramGB} GB VRAM)` : ''} · ${hw.ramTotalGB} GB RAM · ≤ ${hw.maxParamsB}B supported` : 'RAM & GPU compatibility check';
                  const count = cachedLocalModels?.models?.length || 0;
                  return count ? `${count} supported model(s) · ${hwText}` : `No supported ≤ 4B local models found · ${hwText}`;
                })()}</div>
              </div>
              <button class="glass-btn settings-pill-btn" id="set-ai-detect-btn">${scanningLocalModels ? 'Scanning…' : 'Detect'}</button>
            </div>
            ${cachedLocalModels?.models?.length ? `
              <div class="settings-local-models-row" id="set-local-models-row">
                ${cachedLocalModels.models.slice(0, 24).map((m, idx) => {
                  const active = pInfo.model === m.name && cfg.selectedProvider === m.provider;
                  const meta = m.sizeGB ? ` · ${m.sizeGB} GB` : (m.paramSize ? ` · ${m.paramSize}` : '');
                  return `
                    <button class="settings-local-chip ${active ? 'active' : ''}" data-local-idx="${idx}" title="${escapeAttr(m.engine)} (${escapeAttr(m.baseUrl)})">
                      <span class="settings-local-dot ${m.live ? 'live' : ''}"></span>
                      <span>${escapeHtml(m.name)}${escapeHtml(meta)}</span>
                    </button>
                  `;
                }).join('')}
              </div>
            ` : ''}
          </div>
        </div>

            </div>
            <footer class="settings-model-footer">
              <button class="glass-btn settings-pill-btn" id="set-ai-save-btn">Save model</button>
            </footer>

        <div class="settings-card-grid">
          <div class="settings-glass-card">
            <div class="settings-card-row">
              <div>
                <div class="settings-item-label">Auto-Switch Models</div>
                <div class="settings-item-desc">Choose best model per task</div>
              </div>
              <button type="button" class="toggle-switch ${(islandSettings.autoSwitchModels ?? true) ? 'active' : ''}" id="set-auto-switch-models-toggle" role="switch" aria-checked="${islandSettings.autoSwitchModels ?? true}" aria-label="Auto-switch models by agent">
                <span class="toggle-thumb"></span>
              </button>
            </div>
          </div>

          <div class="settings-glass-card">
            <div class="settings-card-row">
              <div>
                <div class="settings-item-label">Prefer Local-Only</div>
                <div class="settings-item-desc">Run locally via Ollama/LM Studio</div>
              </div>
              <button type="button" class="toggle-switch ${Boolean(islandSettings.preferLocalOnly) ? 'active' : ''}" id="set-local-only-toggle" role="switch" aria-checked="${Boolean(islandSettings.preferLocalOnly)}" aria-label="Prefer local-only models">
                <span class="toggle-thumb"></span>
              </button>
            </div>
          </div>

          <div class="settings-glass-card">
            <div class="settings-card-row">
              <div>
                <div class="settings-item-label">Ask to Change Models</div>
                <div class="settings-item-desc">Confirm switches from the pill</div>
              </div>
              <button type="button" class="toggle-switch ${askSwitchModel ? 'active' : ''}" id="set-ask-switch-model-toggle" role="switch" aria-checked="${askSwitchModel}" aria-label="Ask to change models">
                <span class="toggle-thumb"></span>
              </button>
            </div>
          </div>

          <div class="settings-glass-card">
            <div class="settings-card-row">
              <div>
                <div class="settings-item-label">Ask Popup on Copy</div>
                <div class="settings-item-desc">Suggest Sakhi on text copy</div>
              </div>
              <button type="button" class="toggle-switch ${copyPopup ? 'active' : ''}" id="set-copypopup-toggle" role="switch" aria-checked="${copyPopup}" aria-label="Ask-Sakhi popup on copy">
                <span class="toggle-thumb"></span>
              </button>
            </div>
          </div>

          <div class="settings-glass-card is-span-2">
            <div class="settings-card-row">
              <div>
                <div class="settings-item-label">Screen-to-AI Consent</div>
                <div class="settings-item-desc">${consent ? 'Granted when Screen is toggled on' : 'Requires confirmation'}</div>
              </div>
              <button class="glass-btn settings-pill-btn" id="set-reset-consent-btn">${consent ? 'Reset' : 'Grant'}</button>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  if (sec === 'voice') {
    const heySakhi = islandSettings.heySakhi === true;
    const sens = islandSettings.sensitivity ?? 65;
    const speakReplies = islandSettings.speakReplies ?? true;
    const speechEngine = islandSettings.ttsDtype || 'system';
    const systemVoice = speechEngine === 'system';
    const porcupineKey = islandSettings.porcupineKey || '';
    const porcupineModelPath = islandSettings.porcupineModelPath || '';
    const sttEngine = islandSettings.sttEngine || 'fast';
    const whisperEndpoint = islandSettings.whisperEndpoint || '';
    const sttLanguage = islandSettings.sttLanguage || 'en-IN';
    const allVoices = Array.from(new Set(cachedVoices && cachedVoices.length ? cachedVoices : DEFAULT_KOKORO_VOICES)).filter(v => VALID_KOKORO_VOICE_RE.test(v));
    const curVoice = sanitizeKokoroVoice(islandSettings.ttsVoice, allVoices);
    const ttsSpeed = Number.isFinite(Number(islandSettings.ttsSpeed)) ? Number(islandSettings.ttsSpeed) : 1.16;

    return `
      <div class="settings-group-heading">Voice Output &amp; Speech</div>
      <div class="settings-card-grid">
        <div class="settings-glass-card">
          <div class="settings-card-row">
            <div>
              <div class="settings-item-label">Speak Replies</div>
              <div class="settings-item-desc">Read Sakhi replies aloud</div>
            </div>
            <button type="button" class="toggle-switch ${speakReplies ? 'active' : ''}" id="set-speak-toggle" role="switch" aria-checked="${speakReplies}" aria-label="Speak replies">
              <span class="toggle-thumb"></span>
            </button>
          </div>
          <div class="settings-card-divider"></div>
          <div class="settings-card-top">
            <div>
              <div class="settings-item-label">Voice Engine</div>
            </div>
          </div>
          ${renderSakhiSelect({
            id: 'set-tts-model-select',
            value: speechEngine,
            ariaLabel: 'Voice engine',
            wide: true,
            options: [
              { value: 'system', label: 'System voice', sub: 'Built-in offline voice' },
              { value: systemVoice ? 'q8' : speechEngine, label: 'Kokoro', sub: 'Local voice model' },
            ],
          })}
        </div>

        <div class="settings-glass-card">
          <div class="settings-card-top">
            <div>
              <div class="settings-item-label">Output Voice</div>
              <div class="settings-item-desc" id="set-voice-desc">${systemVoice ? 'Default system voice' : escapeHtml(formatKokoroVoiceLabel(curVoice))}</div>
            </div>
          </div>
          <div class="settings-voice-picker-row">
            ${systemVoice ? '' : renderSakhiSelect({
              id: 'set-voice-select',
              value: curVoice,
              ariaLabel: 'Kokoro Output Voice',
              options: allVoices.map(formatKokoroVoiceOption),
            })}
            <button class="glass-btn settings-pill-btn" id="set-voice-preview-btn" type="button" aria-pressed="false">Preview</button>
          </div>
          <p class="settings-voice-preview-status" id="set-voice-preview-status" role="status"></p>
          <div class="settings-card-divider"></div>
          <div class="settings-item-label">Speech Speed</div>
          <div class="segmented-control" id="set-tts-speed-pill">
            <div class="segmented-thumb"></div>
            <button class="segmented-opt ${Math.abs(ttsSpeed - 1.0) < 0.05 ? 'active' : ''}" data-val="1.0">1.0x</button>
            <button class="segmented-opt ${Math.abs(ttsSpeed - 1.16) < 0.05 ? 'active' : ''}" data-val="1.16">1.15x</button>
            <button class="segmented-opt ${Math.abs(ttsSpeed - 1.25) < 0.05 ? 'active' : ''}" data-val="1.25">1.25x</button>
            <button class="segmented-opt ${Math.abs(ttsSpeed - 1.35) < 0.05 ? 'active' : ''}" data-val="1.35">1.35x</button>
          </div>
        </div>

        <div class="settings-glass-card">
          <div class="settings-card-row">
            <div>
              <div class="settings-item-label">"Hey Sakhi" Wake Word</div>
              <div class="settings-item-desc">Hands-free offline voice activation</div>
            </div>
            <button type="button" class="toggle-switch ${heySakhi ? 'active' : ''}" id="set-wake-toggle" role="switch" aria-checked="${heySakhi}" aria-label="Hey Sakhi wake word">
              <span class="toggle-thumb"></span>
            </button>
          </div>
          <div class="settings-wake-status" id="wake-listener-status" role="status">${escapeAttr(window.__sakhiWakeStatus || (heySakhi ? 'Starting local wake listener…' : 'Wake listener off.'))}</div>
          <div class="settings-card-divider"></div>
          <div class="settings-card-top">
            <div class="settings-item-label">Mic Sensitivity</div>
            <span class="settings-num-val" id="set-sens-val">${sens}%</span>
          </div>
          <div class="settings-slider-wrap is-full">
            <div class="white-liquid-slider" id="set-sens-slider" data-val="${sens}" role="slider" aria-label="Mic Sensitivity" aria-valuenow="${sens}" tabindex="0">
              <div class="wl-fill" style="width:${sens}%;"></div>
              <div class="wl-bead" style="left:${sens}%;"></div>
            </div>
          </div>
        </div>

        <div class="settings-glass-card">
          <div class="settings-card-top">
            <div>
              <div class="settings-item-label">Recognition Engine</div>
              <div class="settings-item-desc">Local Whisper (ggml-small-q5_1) or custom server</div>
            </div>
          </div>
          <div class="segmented-control" id="set-stt-engine-pill">
            <div class="segmented-thumb"></div>
            <button class="segmented-opt ${sttEngine !== 'accurate' ? 'active' : ''}" data-val="fast">Fast</button>
            <button class="segmented-opt ${sttEngine === 'accurate' ? 'active' : ''}" data-val="accurate">Accurate</button>
          </div>
          ${sttEngine === 'accurate' ? `
            <input type="text" class="settings-glass-input" id="set-stt-url-input" value="${escapeAttr(whisperEndpoint)}" placeholder="http://127.0.0.1:8080/inference" aria-label="Whisper Endpoint URL" />
          ` : ''}
          <div class="settings-card-divider"></div>
          <div class="settings-item-label">Voice Language</div>
          <div class="segmented-control" id="set-stt-lang-pill">
            <div class="segmented-thumb"></div>
            <button class="segmented-opt ${sttLanguage === 'en-IN' ? 'active' : ''}" data-val="en-IN">en-IN</button>
            <button class="segmented-opt ${sttLanguage === 'en-US' ? 'active' : ''}" data-val="en-US">en-US</button>
            <button class="segmented-opt ${sttLanguage === 'hi-IN' ? 'active' : ''}" data-val="hi-IN">hi-IN</button>
            <button class="segmented-opt ${sttLanguage === 'te-IN' ? 'active' : ''}" data-val="te-IN">te-IN</button>
          </div>
        </div>

        <div class="settings-glass-card">
          <div class="settings-card-top">
            <div>
              <div class="settings-item-label">Lyrics Language</div>
              <div class="settings-item-desc">Prefer Telugu / Tamil / Hindi lyrics on bilingual songs</div>
            </div>
          </div>
          ${renderSakhiSelect({
            id: 'set-lyrics-lang-select',
            value: islandSettings.lyricsLanguage || 'auto',
            ariaLabel: 'Lyrics language',
            wide: true,
            options: ['auto', 'telugu', 'tamil', 'hindi', 'english'].map(l => ({
              value: l,
              label: l.charAt(0).toUpperCase() + l.slice(1),
            })),
          })}
        </div>

        <div class="settings-glass-card">
          <div class="settings-card-top">
            <div>
              <div class="settings-item-label">Custom Wake (Optional)</div>
              <div class="settings-item-desc">${porcupineKey ? 'Custom Porcupine active' : 'Optional Picovoice AccessKey & .ppn'}</div>
            </div>
          </div>
          <div class="settings-card-inputs">
            <input type="password" class="settings-glass-input" id="set-porc-key-input" value="${escapeAttr(porcupineKey)}" placeholder="Picovoice AccessKey" aria-label="Porcupine AccessKey" />
            <input type="text" class="settings-glass-input" id="set-porc-model-input" value="${escapeAttr(porcupineModelPath)}" placeholder="hey-sakhi_en.ppn" aria-label="Keyword model path" />
          </div>
        </div>
      </div>
    `;
  }

  if (sec === 'appearance') {
    const notch = Boolean(islandSettings.notchAttached);
    const radius = Number(islandSettings.cornerRadius || 24);
    const gradColor = /^#[0-9a-f]{6}$/i.test(islandSettings.homeGradientColor || '') ? islandSettings.homeGradientColor : '#168b9d';
    const gradStrength = Number.isFinite(Number(islandSettings.homeGradientStrength)) ? Math.max(0, Math.min(100, Number(islandSettings.homeGradientStrength))) : 42;
    const chatGradColor = /^#[0-9a-f]{6}$/i.test(islandSettings.chatGradientColor || '') ? islandSettings.chatGradientColor : '#4f46e5';
    const chatGradStrength = Number.isFinite(Number(islandSettings.chatGradientStrength)) ? Math.max(0, Math.min(100, Number(islandSettings.chatGradientStrength))) : 52;
    const chatGradAnim = islandSettings.chatGradientAnimated ?? true;
    const swatches = [
      { label: 'Ocean', val: '#168b9d' },
      { label: 'Indigo', val: '#4f46e5' },
      { label: 'Emerald', val: '#16a34a' },
      { label: 'Rose', val: '#be3e52' },
      { label: 'Amber', val: '#b4692e' },
      { label: 'Black', val: '#000000' }
    ];
    const reduceMotion = Boolean(islandSettings.reduceMotion);
    const appTheme = islandSettings.appTheme === 'glass' ? 'glass' : 'dark';

    const colorBadgeText = (hex) => {
      const m = swatches.find(s => s.val.toLowerCase() === String(hex || '').toLowerCase());
      if (m) return m.val === '#000000' ? 'Black · Off' : m.label;
      return String(hex || '').toUpperCase();
    };
    const isCustomHome = !swatches.some(s => s.val.toLowerCase() === gradColor.toLowerCase());
    const isCustomChat = !swatches.some(s => s.val.toLowerCase() === chatGradColor.toLowerCase());

    return `
      <div class="settings-card-grid">
        <div class="settings-glass-card is-span-2">
          <div class="settings-card-top">
            <div>
              <div class="settings-item-label">Themes</div>
              <div class="settings-item-desc">Choose Dark or blurred frosted Glass fade</div>
            </div>
          </div>
          <div class="segmented-control" id="set-app-theme-pills">
            <div class="segmented-thumb"></div>
            <button type="button" class="segmented-opt ${appTheme === 'dark' ? 'active' : ''}" data-val="dark">Dark Theme</button>
            <button type="button" class="segmented-opt ${appTheme === 'glass' ? 'active' : ''}" data-val="glass">Glass Theme</button>
          </div>
        </div>

        <div class="settings-glass-card">
          <div class="settings-card-top">
            <div>
              <div class="settings-item-label">Home Gradient</div>
              <div class="settings-item-desc">Bottom aura fading cleanly to black</div>
            </div>
            <span class="settings-color-readout" id="set-home-grad-readout">
              <i class="color-readout-dot" style="background:${gradColor};"></i>
              <span>${colorBadgeText(gradColor)}</span>
            </span>
          </div>
          <div class="settings-accent-row" id="set-home-grad-swatches">
            ${swatches.map(sw => `
              <button type="button" class="glass-sphere-swatch ${sw.val === '#000000' ? 'is-black-off' : ''} ${gradColor.toLowerCase() === sw.val ? 'active' : ''}" data-val="${sw.val}" style="--sw:${sw.val};" title="${sw.label}" aria-label="${sw.label} gradient"></button>
            `).join('')}
            <label class="custom-color-orb ${isCustomHome ? 'active' : ''}" id="set-home-custom-orb" title="Pick custom gradient color" style="--custom-sw:${gradColor};">
              <span class="custom-color-orb-core"></span>
              <input type="color" id="set-home-gradient-color" value="${gradColor}" aria-label="Custom gradient color" />
            </label>
          </div>
          <div class="settings-card-divider"></div>
          <div class="settings-card-top">
            <div class="settings-item-label">Gradient Intensity</div>
            <span class="settings-num-val" id="set-home-grad-val">${gradStrength}%</span>
          </div>
          <div class="settings-slider-wrap is-full">
            <div class="white-liquid-slider" id="set-home-grad-slider" data-val="${gradStrength}" role="slider" aria-label="Gradient Intensity" aria-valuenow="${gradStrength}" tabindex="0">
              <div class="wl-fill" style="width:${gradStrength}%;"></div>
              <div class="wl-bead" style="left:${gradStrength}%;"></div>
            </div>
          </div>
        </div>

        <div class="settings-glass-card">
          <div class="settings-card-top">
            <div>
              <div class="settings-item-label">Chat Gradient</div>
              <div class="settings-item-desc">Animated top aurora inside Sakhi Chat</div>
            </div>
            <span class="settings-color-readout" id="set-chat-grad-readout">
              <i class="color-readout-dot" style="background:${chatGradColor};"></i>
              <span>${colorBadgeText(chatGradColor)}</span>
            </span>
          </div>
          <div class="settings-accent-row" id="set-chat-grad-swatches">
            ${swatches.map(sw => `
              <button type="button" class="glass-sphere-swatch ${sw.val === '#000000' ? 'is-black-off' : ''} ${chatGradColor.toLowerCase() === sw.val ? 'active' : ''}" data-val="${sw.val}" style="--sw:${sw.val};" title="${sw.label}" aria-label="${sw.label} chat gradient"></button>
            `).join('')}
            <label class="custom-color-orb ${isCustomChat ? 'active' : ''}" id="set-chat-custom-orb" title="Pick custom chat gradient color" style="--custom-sw:${chatGradColor};">
              <span class="custom-color-orb-core"></span>
              <input type="color" id="set-chat-gradient-color" value="${chatGradColor}" aria-label="Custom chat gradient color" />
            </label>
          </div>
          <div class="settings-card-divider"></div>
          <div class="settings-card-top">
            <div class="settings-item-label">Chat Intensity &amp; Motion</div>
            <div style="display:flex;align-items:center;gap:8px;">
              <span class="settings-num-val" id="set-chat-grad-val">${chatGradStrength}%</span>
              <button type="button" class="toggle-switch ${chatGradAnim ? 'active' : ''}" id="set-chat-grad-anim-toggle" role="switch" aria-checked="${chatGradAnim}" aria-label="Animate chat top gradient">
                <span class="toggle-thumb"></span>
              </button>
            </div>
          </div>
          <div class="settings-slider-wrap is-full">
            <div class="white-liquid-slider" id="set-chat-grad-slider" data-val="${chatGradStrength}" role="slider" aria-label="Chat Gradient Intensity" aria-valuenow="${chatGradStrength}" tabindex="0">
              <div class="wl-fill" style="width:${chatGradStrength}%;"></div>
              <div class="wl-bead" style="left:${chatGradStrength}%;"></div>
            </div>
          </div>
        </div>

        <div class="settings-glass-card">
          <div class="settings-card-top">
            <div>
              <div class="settings-item-label">Island Placement</div>
              <div class="settings-item-desc">Attach to top notch or float as pill</div>
            </div>
          </div>
          <div class="segmented-control" id="set-app-notch-pill">
            <div class="segmented-thumb"></div>
            <button class="segmented-opt ${notch ? 'active' : ''}" data-val="notch">Notch</button>
            <button class="segmented-opt ${!notch ? 'active' : ''}" data-val="floating">Floating</button>
          </div>
        </div>

        <div class="settings-glass-card">
          <div class="settings-card-top">
            <div>
              <div class="settings-item-label">Corner Radius</div>
              <div class="settings-item-desc">Curvature of compact island pills</div>
            </div>
          </div>
          <div class="segmented-control" id="set-app-radius-pill">
            <div class="segmented-thumb"></div>
            <button class="segmented-opt ${radius === 18 ? 'active' : ''}" data-val="18">18</button>
            <button class="segmented-opt ${radius === 22 ? 'active' : ''}" data-val="22">22</button>
            <button class="segmented-opt ${radius === 24 ? 'active' : ''}" data-val="24">24</button>
            <button class="segmented-opt ${radius === 30 ? 'active' : ''}" data-val="30">30</button>
          </div>
        </div>

        <div class="settings-glass-card is-span-2">
          <div class="settings-card-row">
            <div>
              <div class="settings-item-label">Reduce Motion</div>
              <div class="settings-item-desc">Prefer soft crossfades over spring morphing animations</div>
            </div>
            <button type="button" class="toggle-switch ${reduceMotion ? 'active' : ''}" id="set-reducemotion-toggle" role="switch" aria-checked="${reduceMotion}" aria-label="Reduce motion">
              <span class="toggle-thumb"></span>
            </button>
          </div>
        </div>
      </div>
    `;
  }

  const clipHistoryOn = islandSettings.clipHistoryOn ?? true;
  const hideFullscreen = Boolean(islandSettings.hideInFullscreen);
  const securityGuard = islandSettings.securityGuard ?? true;

  return `
    <div class="settings-card-grid">
      <div class="settings-glass-card is-span-2 privacy-hero-card">
        <div class="settings-card-row">
          <div>
            <div class="settings-item-label">Screen capture protection</div>
            <div class="settings-item-desc">Sakhi stays visible on this display. Supported Windows screen sharing and recording omit its windows.</div>
          </div>
        </div>
        <div class="privacy-stealth-pill is-protected">
          ${icon('shield', { size: 13 })}
          <span>Always on</span>
        </div>
      </div>

      <div class="settings-glass-card">
        <div class="settings-card-row">
          <div>
            <div class="settings-item-label">Fullscreen Auto-Hide</div>
            <div class="settings-item-desc">Hide island during games or full-screen video</div>
          </div>
          <button type="button" class="toggle-switch ${hideFullscreen ? 'active' : ''}" id="set-fullscreen-toggle" role="switch" aria-checked="${hideFullscreen}" aria-label="Hide when a fullscreen app is active">
            <span class="toggle-thumb"></span>
          </button>
        </div>
      </div>

      <div class="settings-glass-card">
        <div class="settings-card-row">
          <div>
            <div class="settings-item-label">Action Confirmation Shield</div>
            <div class="settings-item-desc">Require approval before destructive or sensitive PC actions</div>
          </div>
          <button type="button" class="toggle-switch ${securityGuard ? 'active' : ''}" id="set-security-guard-toggle" role="switch" aria-checked="${securityGuard}" aria-label="Action security confirmation guard">
            <span class="toggle-thumb"></span>
          </button>
        </div>
      </div>

      <div class="settings-glass-card is-span-2">
        <div class="settings-card-row">
          <div>
            <div class="settings-item-label">Local Clipboard History</div>
            <div class="settings-item-desc">Store copied snippets privately on your PC only</div>
          </div>
          <div style="display:flex;align-items:center;gap:10px;">
            <button type="button" class="glass-btn settings-pill-btn" id="set-clear-clip-btn">Clear History</button>
            <button type="button" class="toggle-switch ${clipHistoryOn ? 'active' : ''}" id="set-clip-toggle" role="switch" aria-checked="${clipHistoryOn}" aria-label="Clipboard history">
              <span class="toggle-thumb"></span>
            </button>
          </div>
        </div>
      </div>
    </div>
  `;
}

export function attachSettingsEvents({ state, islandSettings, chatState, saveIslandSettings, saveChatState, go, showToast, updateSegmentedThumbs, renderCurrentPage }) {
  const root = document.getElementById('settings-v7-root');
  if (!root) return;

  // Preload silently and patch controls in-place without flashing or wiping the active Settings section
  const hadAiCfg = Boolean(cachedAiConfig);
  const hadLocal = Boolean(cachedLocalModels);
  const syncSelectInPlace = (selectEl, options, selectedVal) => {
    const menu = selectEl?.querySelector?.('.sakhi-select-menu');
    if (!menu || !Array.isArray(options) || !options.length) return;
    menu.innerHTML = options.map(o => {
      const isSel = String(o.value) === String(selectedVal);
      return `
        <button type="button" class="sakhi-select-opt ${isSel ? 'is-selected' : ''}" role="option" aria-selected="${isSel}" data-value="${escapeAttr(o.value)}">
          <span class="sakhi-select-opt-text">
            <span class="sakhi-select-opt-label">${escapeHtml(o.label)}</span>
            ${o.sub ? `<span class="sakhi-select-opt-sub">${escapeHtml(o.sub)}</span>` : ''}
          </span>
          <span class="sakhi-select-check" aria-hidden="true">${isSel ? icon('check', { size: 13 }) : ''}</span>
        </button>
      `;
    }).join('');
  };

  void preloadSettingsData().then(() => {
    if (!document.getElementById('settings-v7-root')) return;
    if (activeSection === 'general') {
      const t = document.getElementById('set-autostart-toggle');
      if (t) {
        t.classList.toggle('active', Boolean(cachedAutoStart));
        t.setAttribute('aria-checked', String(Boolean(cachedAutoStart)));
      }
      const cp = document.getElementById('set-chrome-profile-select');
      if (cp && cachedBrowserProfiles.length && cachedBrowserProfiles.length > cp.querySelectorAll('.sakhi-select-opt').length && !root.querySelector('.sakhi-select.is-open')) {
        syncSelectInPlace(cp, cachedBrowserProfiles.map(p => ({ value: p.id, label: p.label })), cachedDefaultChromeProfile || cachedBrowserProfiles[0]?.id);
      }
    } else if (activeSection === 'ai' && (!hadAiCfg || !hadLocal) && !root.querySelector('.sakhi-select.is-open')) {
      const body = document.getElementById('settings-section-body');
      if (body) {
        body.innerHTML = renderSectionBody(activeSection, { state, islandSettings, chatState });
        bindSectionControls();
      }
    } else if (activeSection === 'voice') {
      const cur = sanitizeKokoroVoice(islandSettings.ttsVoice, cachedVoices);
      if (islandSettings.ttsVoice && !VALID_KOKORO_VOICE_RE.test(islandSettings.ttsVoice)) {
        saveIslandSettings({ ttsVoice: cur });
        window.__sakhiSetTtsVoice?.(cur);
      }
      const selectEl = document.getElementById('set-voice-select');
      if (selectEl && cachedVoices.length > selectEl.querySelectorAll('.sakhi-select-opt').length) {
        syncSelectInPlace(selectEl, cachedVoices.map(formatKokoroVoiceOption), cur);
      }
    }
  });

  const updateNavThumb = () => {
    const nav = document.getElementById('settings-sidebar-nav');
    const thumb = document.getElementById('settings-nav-thumb');
    const active = nav?.querySelector('.settings-nav-item.active');
    if (nav && thumb && active) {
      thumb.style.transform = `translate3d(0, ${active.offsetTop}px, 0)`;
      thumb.style.height = `${active.offsetHeight}px`;
    }
  };
  requestAnimationFrame(() => {
    updateNavThumb();
    updateSegmentedThumbs(root);
  });

  const refreshSection = () => {
    root.querySelector(':scope > #set-ai-overlay')?.remove();
    const body = document.getElementById('settings-section-body');
    const titleEl = root.querySelector('.settings-v7-title');
    const hdrEl = root.querySelector('.settings-v7-hdr-label');
    const meta = SECTIONS.find(s => s.id === activeSection) || SECTIONS[0];
    if (titleEl) titleEl.textContent = meta.label;
    if (hdrEl) hdrEl.textContent = meta.label;
    if (body) {
      body.innerHTML = renderSectionBody(activeSection, { state, islandSettings, chatState });
      const reduced = islandSettings.reduceMotion || matchMedia('(prefers-reduced-motion: reduce)').matches;
      body.getAnimations().forEach(animation => animation.cancel());
      body.animate(reduced
        ? [{ opacity: 0 }, { opacity: 1 }]
        : [{ opacity: 0, transform: 'translateY(5px)' }, { opacity: 1, transform: 'none' }],
      { duration: reduced ? 120 : 240, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
      bindSectionControls();
      requestAnimationFrame(() => updateSegmentedThumbs(body));
    }
  };

  // Sidebar switching
  root.querySelectorAll('.settings-nav-item').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const sec = btn.getAttribute('data-section');
      if (!sec || sec === activeSection) return;
      if (activeSection === "voice" && sec !== "voice") window.__sakhiStopVoicePreview?.();
      activeSection = sec;
      root.querySelectorAll('.settings-nav-item').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      updateNavThumb();
      refreshSection();
    });
  });

  document.getElementById('settings-back-btn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    go('home');
  });
  document.getElementById('settings-close-btn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    go('idle');
  });

  const wireSeg = (id, cb) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.querySelectorAll('.segmented-opt').forEach(opt => {
      opt.addEventListener('click', (e) => {
        e.stopPropagation();
        el.querySelectorAll('.segmented-opt').forEach(o => o.classList.remove('active'));
        opt.classList.add('active');
        updateSegmentedThumbs(el);
        cb(opt.getAttribute('data-val'));
      });
    });
  };

  const wireToggle = (id, getVal, onToggle) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const next = !getVal();
      el.classList.toggle('active', next);
      el.setAttribute('aria-checked', String(next));
      onToggle(next);
    });
  };

  const wireLiquidSlider = (id, onChange) => {
    const slider = document.getElementById(id);
    if (!slider) return;
    const fill = slider.querySelector('.wl-fill');
    const bead = slider.querySelector('.wl-bead');
    const applyPct = (clientX) => {
      const rect = slider.getBoundingClientRect();
      const pct = Math.max(0, Math.min(100, Math.round(((clientX - rect.left) / (rect.width || 1)) * 100)));
      slider.setAttribute('data-val', String(pct));
      slider.setAttribute('aria-valuenow', String(pct));
      if (fill) fill.style.width = `${pct}%`;
      if (bead) bead.style.left = `${pct}%`;
      onChange(pct);
    };
    let dragging = false;
    slider.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      dragging = true;
      try { slider.setPointerCapture(e.pointerId); } catch {}
      applyPct(e.clientX);
    });
    slider.addEventListener('pointermove', (e) => { if (dragging) applyPct(e.clientX); });
    const stop = () => { dragging = false; };
    slider.addEventListener('pointerup', stop);
    slider.addEventListener('pointercancel', stop);
  };

  function bindSectionControls() {
    const gallery = root.querySelector('.voice-agent-gallery');
    if (gallery) bindVoiceAgentSettings(gallery, islandSettings, saveIslandSettings);
    const modelPage = root.querySelector('.settings-ai-page');
    const jsonInput = root.querySelector('#island-json-input');
    if (jsonInput) {
      const output = root.querySelector('#island-json-output');
      const status = root.querySelector('#island-json-status');
      const copy = root.querySelector('#island-json-copy');
      jsonInput.oninput = () => { output.value = ''; status.textContent = ''; copy.disabled = true; };
      root.querySelector('#island-json-format').onclick = () => {
        try {
          output.value = JSON.stringify(JSON.parse(jsonInput.value), null, 2);
          copy.disabled = false;
          status.textContent = 'Formatted';
        } catch {
          status.textContent = 'Enter valid JSON.';
        }
      };
      root.querySelector('#island-json-minify').onclick = () => {
        try {
          output.value = JSON.stringify(JSON.parse(jsonInput.value));
          copy.disabled = false;
          status.textContent = 'Minified';
        } catch {
          status.textContent = 'Enter valid JSON.';
        }
      };
      copy.onclick = async () => {
        try {
          await navigator.clipboard.writeText(output.value);
          status.textContent = 'Copied';
        } catch { status.textContent = 'Clipboard unavailable'; }
      };
      const updateSystem = async () => {
        if (!jsonInput.isConnected) return;
        const stats = await window.sakhi?.sys?.health?.().catch(() => null);
        if (!jsonInput.isConnected) return;
        for (const name of ['CPU', 'RAM', 'Disk']) {
          const value = stats?.[name.toLowerCase()];
          if (!Number.isFinite(value)) continue;
          const percent = Math.min(100, Math.max(0, Math.round(value)));
          const bar = root.querySelector(`#island-meter-${name}`);
          const lbl = root.querySelector(`#island-reading-${name}`);
          if (bar) bar.style.width = `${percent}%`;
          if (lbl) lbl.textContent = `${percent}%`;
        }
        setTimeout(updateSystem, 2000);
      };
      void updateSystem();
    }
    // General
    wireSeg('set-master-pill', (val) => {
      state.sakhiMasterMode = val;
      window.sakhi?.mode?.set?.(val);
    });
    // Make sure Settings -> General controls mirror updates made in Appearance too
    wireSeg('set-notch-pill', (val) => {
      saveIslandSettings({ notchAttached: val === 'notch' });
    });
    wireSeg('set-radius-pill', (val) => saveIslandSettings({ cornerRadius: Number(val) }));
    wireToggle('set-perf-toggle', () => Boolean(islandSettings.perfMode), (v) => {
      saveIslandSettings({ perfMode: v });
      document.documentElement.setAttribute('data-perf-mode', v ? 'true' : 'false');
    });
    wireToggle('set-autocollapse-toggle', () => Boolean(islandSettings.dismissOnOutsideClick), (v) => saveIslandSettings({ dismissOnOutsideClick: v }));
    wireToggle('set-autostart-toggle', () => cachedAutoStart, async (v) => {
      cachedAutoStart = await window.sakhi?.sys?.setAutoStart?.(v) ?? v;
    });
    wireToggle('set-orb-toggle', () => islandSettings.showOrb ?? true, (v) => saveIslandSettings({ showOrb: v }));

    // Custom frosted dropdown helper
    const getSelectValue = (id) => document.getElementById(id)?.getAttribute('data-value') || '';
    const closeAllSelects = (exceptEl = null) => {
      root.querySelectorAll('.sakhi-select.is-open').forEach(sel => {
        if (sel === exceptEl) return;
        sel.classList.remove('is-open', 'open-up');
        sel.closest('.settings-item')?.classList.remove('is-select-open');
        sel.closest('.settings-group')?.classList.remove('has-select-open');
        const trig = sel.querySelector('.sakhi-select-trigger');
        const menu = sel.querySelector('.sakhi-select-menu');
        trig?.setAttribute('aria-expanded', 'false');
        if (menu) menu.hidden = true;
      });
    };
    const wireSelect = (id, onSelect) => {
      const sel = document.getElementById(id);
      if (!sel) return;
      const trig = sel.querySelector('.sakhi-select-trigger');
      const menu = sel.querySelector('.sakhi-select-menu');
      if (!trig || !menu) return;
      trig.addEventListener('click', (e) => {
        e.stopPropagation();
        const willOpen = !sel.classList.contains('is-open');
        closeAllSelects(willOpen ? sel : null);
        if (!willOpen) {
          closeAllSelects();
          return;
        }
        sel.classList.add('is-open');
        sel.closest('.settings-item')?.classList.add('is-select-open');
        sel.closest('.settings-group')?.classList.add('has-select-open');
        trig.setAttribute('aria-expanded', 'true');
        menu.hidden = false;
        const trigRect = trig.getBoundingClientRect();
        const paneRect = root.querySelector('.settings-v7-content').getBoundingClientRect();
        const above = trigRect.top - paneRect.top - 8;
        const below = paneRect.bottom - trigRect.bottom - 8;
        const openUp = below < Math.min(272, menu.scrollHeight) && above > below;
        sel.classList.toggle('open-up', openUp);
        menu.style.maxHeight = `${Math.max(44, Math.min(272, openUp ? above : below))}px`;
        const activeOpt = menu.querySelector('.sakhi-select-opt.is-selected');
        if (activeOpt) menu.scrollTop = Math.max(0, activeOpt.offsetTop - menu.clientHeight + activeOpt.offsetHeight);

      });
      sel.addEventListener('keydown', event => {
        const options = Array.from(menu.querySelectorAll('.sakhi-select-opt'));
        if (!options.length || !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault();
        if (menu.hidden) trig.click();
        const current = options.indexOf(document.activeElement);
        const index = event.key === 'Home' ? 0 : event.key === 'End' ? options.length - 1
          : current < 0 ? (event.key === 'ArrowUp' ? options.length - 1 : 0)
          : (current + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length;
        options[index].focus();
      });
      menu.querySelectorAll('.sakhi-select-opt').forEach(opt => {
        opt.addEventListener('click', async (e) => {
          e.stopPropagation();
          const val = opt.getAttribute('data-value') || '';
          const lbl = opt.querySelector('.sakhi-select-opt-label')?.textContent || val;
          sel.setAttribute('data-value', val);
          const curLbl = sel.querySelector('.sakhi-select-label');
          if (curLbl) curLbl.textContent = lbl;
          menu.querySelectorAll('.sakhi-select-opt').forEach(o => {
            const matched = o === opt;
            o.classList.toggle('is-selected', matched);
            o.setAttribute('aria-selected', String(matched));
            const chk = o.querySelector('.sakhi-select-check');
            if (chk) chk.innerHTML = matched ? icon('check', { size: 13 }) : '';
          });
          closeAllSelects();
          trig.focus({ preventScroll: true });
          await onSelect(val, lbl);
        });
      });
    };
    if (!root.__sakhiSelectOutsideBound) {
      root.__sakhiSelectOutsideBound = true;
      root.addEventListener('click', () => {
        root.querySelectorAll('.sakhi-select.is-open').forEach(sel => {
          sel.classList.remove('is-open', 'open-up');
          sel.closest('.settings-item')?.classList.remove('is-select-open');
          sel.closest('.settings-group')?.classList.remove('has-select-open');
          sel.querySelector('.sakhi-select-trigger')?.setAttribute('aria-expanded', 'false');
          const m = sel.querySelector('.sakhi-select-menu');
          if (m) m.hidden = true;
        });
      });
      document.addEventListener('keydown', (ev) => {
        if (ev.key === 'Escape' && root.isConnected && root.querySelector('.sakhi-select.is-open')) {
          ev.preventDefault();
          ev.stopPropagation();
          ev.stopImmediatePropagation();
          const trigger = root.querySelector('.sakhi-select.is-open .sakhi-select-trigger');
          closeAllSelects();
          trigger?.focus({ preventScroll: true });
        }
      }, true);
    }

    wireSelect('set-chrome-profile-select', async (profileId) => {
      if (!profileId) return;
      cachedDefaultChromeProfile = profileId;
      try {
        const res = await fetch(`${resolveApiBase()}/api/browser-profiles/default`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ profileId }),
        });
        if (res.ok) {
          const hit = cachedBrowserProfiles.find(p => p.id === profileId);
          showToast('Default Chrome Profile', hit ? `Saved ${hit.name}` : 'Default profile saved');
          return;
        }
      } catch {}
      showToast('Default Chrome Profile', 'Updated default profile');
    });

    // Sakhi AI
    if (modelPage && (modelPickerProvider || cachedAiConfig?.selectedProvider) === 'openrouter' && !cachedOpenRouterModels && !loadingOpenRouterModels) {
      void ensureOpenRouterModels().then(() => {
        if ((modelPickerProvider || cachedAiConfig?.selectedProvider) === 'openrouter' && modelPage.isConnected && !root.querySelector('.sakhi-select.is-open')) refreshSection();
      });
    }
    wireSelect('settings-provider-select', value => {
      modelPickerProvider = value;
      modelSearchQuery = '';
      refreshSection();
      root.querySelector('#settings-provider-select .sakhi-select-trigger')?.focus({ preventScroll: true });
    });
    const modelSearchInput = document.getElementById('set-model-search');
    if (modelSearchInput && modelPage) {
      modelSearchInput.addEventListener('input', () => {
        modelSearchQuery = modelSearchInput.value;
        const q = modelSearchQuery.trim().toLowerCase();
        const tiles = Array.from(modelPage.querySelectorAll('.settings-model-options label'));
        let shown = 0;
        for (const tile of tiles) {
          const haystack = tile.getAttribute('data-model-search') || tile.textContent?.toLowerCase() || '';
          const isCustom = tile.querySelector('input')?.value === '__custom__';
          const visible = !q || isCustom || haystack.includes(q);
          tile.hidden = !visible;
          if (visible && !isCustom) shown++;
        }
        const countEl = document.getElementById('set-model-match-count');
        if (countEl) countEl.textContent = q ? `${shown} model(s) match "${modelSearchQuery.trim()}"` : `${shown} model(s) available`;
      });
    }
    wireSeg('set-openrouter-filter-pill', async (val) => {
      openRouterFilter = val === 'free' || val === 'paid' ? val : 'all';
      if (!cachedOpenRouterModels?.length) await ensureOpenRouterModels();
      refreshSection();
    });
    modelPage?.querySelector('.settings-model-options')?.addEventListener('change', event => {
      const customRow = document.getElementById('set-ai-custom-model-row');
      const custom = event.target.value === '__custom__';
      modelPage.querySelector('#set-ai-key-feedback').textContent = '';
      if (customRow) customRow.hidden = !custom;
      if (custom) document.getElementById('set-ai-model-input')?.focus();
    });
    wireToggle('set-ask-switch-model-toggle', () => islandSettings.askToChangeModels ?? true, (v) => saveIslandSettings({ askToChangeModels: v }));
    wireToggle('set-auto-switch-models-toggle', () => islandSettings.autoSwitchModels ?? true, (v) => {
      saveIslandSettings({ autoSwitchModels: v });
      fetch(`${API_BASE}/api/intelligence/preferences`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ autoSwitchModels: v }),
      }).catch(() => {});
    });
    wireToggle('set-local-only-toggle', () => Boolean(islandSettings.preferLocalOnly), (v) => {
      saveIslandSettings({ preferLocalOnly: v });
      fetch(`${API_BASE}/api/intelligence/preferences`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ preferLocalOnly: v }),
      }).catch(() => {});
    });
    const saveAiBtn = document.getElementById('set-ai-save-btn');
    const testAiBtn = document.getElementById('set-ai-test-btn');
    const gatherAiPatch = () => {
      const sel = modelPickerProvider || cachedAiConfig?.selectedProvider || 'anthropic';
      const selModelVal = modelPage?.querySelector('input[name="settings-ai-model"]:checked')?.value;
      const customModelVal = document.getElementById('set-ai-model-input')?.value?.trim();
      const model = (selModelVal && selModelVal !== '__custom__') ? selModelVal : customModelVal;
      const apiKey = document.getElementById('set-ai-key-input')?.value?.trim();
      const baseUrl = document.getElementById('set-ai-baseurl-input')?.value?.trim();
      return { provider: sel, model, ...(apiKey ? { apiKey } : {}), baseUrl, select: true };
    };
    if (modelPage) {
      const feedback = modelPage.querySelector('#set-ai-key-feedback');
      const saveKey = modelPage.querySelector('#set-ai-save-key-btn');
      const actions = [saveAiBtn, testAiBtn, saveKey].filter(Boolean);
      const report = (message, tone = '') => {
        feedback.textContent = message;
        feedback.dataset.tone = tone;
      };
      const bindProviderAction = (button, pendingLabel, execute) => {
        button?.addEventListener('click', async event => {
          event.stopPropagation();
          if (actions.some(action => action.disabled)) return;
          const label = button.textContent;
          actions.forEach(action => { action.disabled = true; });
          button.textContent = pendingLabel;
          report(pendingLabel);
          try {
            await execute(gatherAiPatch());
          } catch (error) {
            if (modelPage.isConnected) report(error?.message || 'Provider request failed.', 'error');
          } finally {
            actions.forEach(action => { action.disabled = false; });
            button.textContent = label;
          }
        });
      };
      bindProviderAction(saveAiBtn, 'Saving…', async patch => {
        if (!patch.model) throw Error('Choose a model or enter its ID.');
        if (!window.sakhi?.ai?.setConfig) throw Error('Provider settings are unavailable.');
        cachedAiConfig = await window.sakhi.ai.setConfig(patch);
        if (!modelPage.isConnected) return;
        refreshSection();
        root.querySelector('#set-ai-key-feedback')?.replaceChildren('Model saved. Test connection to verify it.');
      });
      bindProviderAction(saveKey, 'Saving key…', async ({ provider, apiKey, baseUrl }) => {
        if (!apiKey) throw Error('Enter an API key first.');
        if (!window.sakhi?.ai?.setConfig) throw Error('Provider settings are unavailable.');
        cachedAiConfig = await window.sakhi.ai.setConfig({ provider, apiKey, baseUrl, select: false });
        if (!modelPage.isConnected) return;
        modelPage.querySelector('#set-ai-key-input').value = '';
        modelPage.querySelector('#set-ai-key-desc').textContent = 'Key saved';
        report('Key saved. Test connection to verify it.', 'ok');
      });
      bindProviderAction(testAiBtn, 'Testing connection…', async patch => {
        if (!patch.model) throw Error('Choose a model or enter its ID.');
        if (!window.sakhi?.ai?.testConnection) throw Error('Connection test is unavailable.');
        const result = await window.sakhi.ai.testConnection(patch);
        if (!modelPage.isConnected) return;
        if (!result?.ok) throw Error(result?.message || 'Connection failed.');
        const timing = result.latencyMs ? ' · ' + result.latencyMs + ' ms' : '';
        report('Connected to ' + patch.model + timing, 'ok');
      });
      modelPage.querySelectorAll('#set-ai-key-input, #set-ai-baseurl-input, #set-ai-model-input').forEach(input => {
        input.addEventListener('input', () => report(''));
      });
    }
    document.getElementById('set-ai-detect-btn')?.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (!window.sakhi?.ai?.detectLocal || scanningLocalModels) return;
      scanningLocalModels = true;
      refreshSection();
      try {
        cachedLocalModels = await window.sakhi.ai.detectLocal();
        const cnt = cachedLocalModels?.models?.length || 0;
        showToast('Local Models', cnt ? `Found ${cnt} local model(s)` : 'No local models detected on device');
      } catch {}
      scanningLocalModels = false;
      refreshSection();
    });
    document.querySelectorAll('.settings-local-chip[data-local-idx]').forEach(chip => {
      chip.addEventListener('click', async (e) => {
        e.stopPropagation();
        const idx = Number(chip.getAttribute('data-local-idx'));
        const item = cachedLocalModels?.models?.[idx];
        if (!item) return;
        const patch = {
          provider: item.provider || 'ollama',
          model: item.name,
          baseUrl: item.baseUrl,
          select: true
        };
        if (window.sakhi?.ai?.setConfig) {
          cachedAiConfig = await window.sakhi.ai.setConfig(patch);
        }
        showToast('Local Model Selected', `${item.name} (${item.engine})`);
        refreshSection();
      });
    });
    document.getElementById('set-reset-consent-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      const next = !chatState.consentGiven;
      saveChatState({ consentGiven: next });
      refreshSection();
    });
    wireToggle('set-copypopup-toggle', () => Boolean(islandSettings.offerClipboardAsk), (v) => saveIslandSettings({ offerClipboardAsk: v }));

    // Unified Shortcut Recorder with Normal / Double Tap / Long Press support
    const formatModCode = (code) => ({
      AltRight: 'RightAlt',
      AltLeft: 'LeftAlt',
      ControlRight: 'RightCtrl',
      ControlLeft: 'LeftCtrl',
      ShiftRight: 'RightShift',
      ShiftLeft: 'LeftShift',
      MetaLeft: 'LeftWin',
      MetaRight: 'RightWin'
    }[code] || '');

    const buildModsPrefix = (e) => {
      const mods = [];
      if (e.ctrlKey) mods.push('Ctrl');
      if (e.altKey) mods.push('Alt');
      if (e.shiftKey) mods.push('Shift');
      if (e.metaKey) mods.push('Win');
      return mods;
    };

    const normalizeKeyToken = (e) => {
      if (e.key === ' ') return 'Space';
      if (e.key === '`') return 'Backquote';
      if (e.key === 'ArrowLeft') return 'Left';
      if (e.key === 'ArrowRight') return 'Right';
      if (e.key === 'ArrowUp') return 'Up';
      if (e.key === 'ArrowDown') return 'Down';
      if (e.key.length === 1) return e.key.toUpperCase();
      return e.key;
    };

    const commitShortcutFor = async (id, acc, mode) => {
      if (!cachedShortcutConfigs) cachedShortcutConfigs = {};
      if (id === 'dictation') {
        const nextAcc = String(acc || 'CapsLock').trim() || 'CapsLock';
        const res = await (window.sakhi?.sys?.setDictationHotkeyConfig?.(nextAcc, mode)
          ?? window.sakhi?.sys?.setDictationHotkey?.(nextAcc, mode));
        if (res && !res.ok) {
          showToast('Shortcut Unavailable', res.error || 'Try another key');
          return null;
        }
        const saved = res?.accelerator || nextAcc;
        const savedMode = res?.mode || mode || 'long_press';
        cachedShortcutConfigs.dictation = { accelerator: saved, mode: savedMode };
        saveIslandSettings({ dictationHotkey: saved, dictationTriggerMode: savedMode });
        if (!window.sakhi?.isElectron) setWisprHotkeyDisplay(saved, savedMode);
        showToast('Dictation shortcut', `${savedMode === 'double_tap' ? 'Double press' : savedMode === 'long_press' ? 'Long press' : 'Shortcut'}: ${saved}`);
        return saved;
      }
      if (id === 'chat') {
        const nextAcc = String(acc || '');
        const res = await (window.sakhi?.sys?.setChatShortcutConfig?.(nextAcc, mode)
          ?? window.sakhi?.sys?.setChatShortcut?.(nextAcc));
        if (res && res.ok === false) {
          showToast('Chat shortcut', 'Could not save that shortcut.');
          return null;
        }
        const saved = res?.accelerator ?? nextAcc;
        cachedShortcutConfigs.chat = { accelerator: saved, mode };
        saveIslandSettings({ chatShortcut: saved });
        showToast('Chat shortcut', saved ? `${saved} (${mode.replace('_', ' ')})` : 'Shortcut disabled.');
        return saved;
      }
      const res = await window.sakhi?.sys?.bindActionConfig?.(id, acc, mode);
      if (res && res.ok === false) {
        showToast('Shortcut', res.error || 'Windows could not register that combination.');
        return null;
      }
      if (!res) {
        const legacyOk = await window.sakhi?.sys?.bindAction?.(id, acc);
        if (!legacyOk) {
          showToast('Shortcut', 'Windows could not register that combination.');
          return null;
        }
      }
      const saved = res?.accelerator ?? acc;
      cachedShortcutConfigs[id] = { accelerator: saved, mode };
      showToast('Shortcut updated', `${saved || 'Cleared'} · ${mode.replace('_', ' ')}`);
      return saved;
    };

    const shortcutRows = [...root.querySelectorAll('.settings-shortcut-row')];
    if (shortcutRows.length) {
      const loadCfgs = window.sakhi?.sys?.shortcutConfigs?.()
        ?? window.sakhi?.sys?.actionShortcuts?.().then(v => Object.fromEntries(Object.entries(v || {}).map(([k, a]) => [k, { accelerator: a, mode: 'normal' }])));
      loadCfgs?.then(cfgs => {
        if (!cfgs) return;
        cachedShortcutConfigs = cfgs;
        for (const row of shortcutRows) {
          const id = row.getAttribute('data-shortcut-id');
          const cfg = cfgs[id];
          if (!cfg) continue;
          const inp = row.querySelector('[data-shortcut-recorder]');
          if (inp && document.activeElement !== inp && typeof cfg.accelerator === 'string') {
            inp.value = cfg.accelerator;
          }
          const m = cfg.mode || 'normal';
          row.querySelectorAll('.trig-opt').forEach(btn => {
            btn.classList.toggle('active', btn.getAttribute('data-mode') === m);
          });
        }
      }).catch(() => {});

      for (const row of shortcutRows) {
        const id = row.getAttribute('data-shortcut-id');
        const inputEl = row.querySelector('[data-shortcut-recorder]');
        if (!id || !inputEl) continue;

        let activeMode = row.querySelector('.trig-opt.active')?.getAttribute('data-mode') || 'normal';
        let savedVal = inputEl.value;
        let heldModCodes = new Set();
        let chordHasMultipleMods = false;
        let comboTriggered = false;
        let pendingChord = '';

        row.querySelectorAll('.trig-opt').forEach(btn => {
          btn.addEventListener('click', async (e) => {
            e.stopPropagation();
            const nextMode = btn.getAttribute('data-mode') || 'normal';
            if (nextMode === activeMode) return;
            activeMode = nextMode;
            row.querySelectorAll('.trig-opt').forEach(b => b.classList.toggle('active', b === btn));
            inputEl.placeholder = nextMode === 'normal'
              ? 'Press keys (e.g. Alt+Ctrl, Ctrl+Left)'
              : 'Press a single button…';
            if (savedVal) {
              const committed = await commitShortcutFor(id, savedVal, activeMode);
              if (committed !== null) {
                savedVal = committed;
                inputEl.value = committed;
              }
            }
          });
        });

        row.querySelectorAll('[data-shortcut-preset]').forEach(btn => {
          btn.addEventListener('click', async (e) => {
            e.stopPropagation();
            const val = btn.getAttribute('data-preset-val') ?? '';
            const presetMode = btn.getAttribute('data-preset-mode');
            if (presetMode && ['normal', 'double_tap', 'long_press'].includes(presetMode)) {
              activeMode = presetMode;
              row.querySelectorAll('.trig-opt').forEach(b => b.classList.toggle('active', b.getAttribute('data-trig-mode') === presetMode));
            }
            const committed = await commitShortcutFor(id, val, activeMode);
            if (committed !== null) {
              savedVal = committed;
              inputEl.value = committed;
            }
          });
        });

        inputEl.addEventListener('focus', () => {
          savedVal = inputEl.value;
          inputEl.value = '';
        });

        inputEl.addEventListener('blur', () => {
          pendingChord = '';
          heldModCodes.clear();
          comboTriggered = false;
          chordHasMultipleMods = false;
          if (!inputEl.value) inputEl.value = savedVal;
        });

        inputEl.addEventListener('keydown', async (e) => {
          if (e.key === 'Tab') return;
          e.preventDefault();
          e.stopPropagation();
          if (e.key === 'Escape') {
            inputEl.value = savedVal;
            inputEl.blur();
            return;
          }
          if ((e.key === 'Backspace' || e.key === 'Delete') && !e.ctrlKey && !e.altKey) {
            comboTriggered = true;
            const cleared = id === 'dictation' ? 'Alt+Z' : '';
            const committed = await commitShortcutFor(id, cleared, activeMode);
            if (committed !== null) {
              savedVal = committed;
              inputEl.value = committed;
            }
            return;
          }
          if (['Control', 'Alt', 'Shift', 'Meta'].includes(e.key)) {
            if (!e.repeat && e.code) {
              heldModCodes.add(e.code);
              comboTriggered = false;
              if (heldModCodes.size >= 2) {
                chordHasMultipleMods = true;
                const mods = [];
                if (e.ctrlKey && !e.code.startsWith('Control')) mods.push('Ctrl');
                if (e.altKey && !e.code.startsWith('Alt')) mods.push('Alt');
                if (e.shiftKey && !e.code.startsWith('Shift')) mods.push('Shift');
                if (e.metaKey && !e.code.startsWith('Meta')) mods.push('Win');
                const tail = formatModCode(e.code).replace(/^(Left|Right)/, '');
                if (mods.length && tail) pendingChord = [...mods, tail].join('+');
              }
            }
            return;
          }

          pendingChord = '';
          comboTriggered = true;
          heldModCodes.clear();
          chordHasMultipleMods = false;
          const mods = buildModsPrefix(e);
          const k = normalizeKeyToken(e);
          if (activeMode === 'normal' && !mods.length && !/^F\d+$/.test(k) && !['CapsLock', 'Backquote'].includes(k)) {
            showToast('Shortcut', 'Hold Ctrl/Alt/Shift/Win, press Alt+Ctrl, or switch filter to Double / Long.');
            return;
          }
          const acc = mods.length ? [...mods, k].join('+') : k;
          const committed = await commitShortcutFor(id, acc, activeMode);
          if (committed !== null) {
            savedVal = committed;
            inputEl.value = committed;
          } else {
            inputEl.value = savedVal;
          }
        });

        inputEl.addEventListener('keyup', async (e) => {
          if (!['Control', 'Alt', 'Shift', 'Meta'].includes(e.key)) return;
          e.preventDefault();
          e.stopPropagation();
          const code = e.code || '';
          const wasSingle = !chordHasMultipleMods && heldModCodes.size === 1 && heldModCodes.has(code);
          heldModCodes.delete(code);
          if (!comboTriggered && pendingChord) {
            comboTriggered = true;
            const committed = await commitShortcutFor(id, pendingChord, activeMode);
            if (committed !== null) {
              savedVal = committed;
              inputEl.value = committed;
            }
          } else if (!comboTriggered && wasSingle) {
            const modName = formatModCode(code);
            if (modName) {
              comboTriggered = true;
              const committed = await commitShortcutFor(id, modName, activeMode);
              if (committed !== null) {
                savedVal = committed;
                inputEl.value = committed;
              }
            }
          }
          if (heldModCodes.size === 0) chordHasMultipleMods = false;
        });
      }
    }
    wireSelect('set-lyrics-lang-select', (lang) => {
      const clean = lang || 'auto';
      saveIslandSettings({ lyricsLanguage: clean });
      clearLyricsCache();
      showToast('Lyrics Language', `Set preference to ${clean}`);
    });

    // Voice
    wireToggle('set-wake-toggle', () => islandSettings.heySakhi === true, (v) => {
      saveIslandSettings({ heySakhi: v });
      window.__sakhiSetWakeEnabled?.(v);
    });
    document.getElementById('set-porc-key-input')?.addEventListener('change', (e) => {
      saveIslandSettings({ porcupineKey: e.target.value.trim() });
    });
    document.getElementById('set-porc-model-input')?.addEventListener('change', (e) => {
      saveIslandSettings({ porcupineModelPath: e.target.value.trim() });
    });
    wireSeg('set-stt-engine-pill', (val) => {
      saveIslandSettings({ sttEngine: val });
      window.__sakhiConfigureVoice?.({ engine: val });
      refreshSection();
    });
    document.getElementById('set-stt-url-input')?.addEventListener('change', (e) => {
      const url = e.target.value.trim();
      saveIslandSettings({ whisperEndpoint: url });
      window.__sakhiConfigureVoice?.({ whisperEndpoint: url });
    });
    wireSeg('set-stt-lang-pill', (val) => {
      saveIslandSettings({ sttLanguage: val });
      window.__sakhiConfigureVoice?.({ language: val });
    });
    wireLiquidSlider('set-sens-slider', (v) => {
      const lbl = document.getElementById('set-sens-val');
      if (lbl) lbl.textContent = `${v}%`;
      saveIslandSettings({ sensitivity: v });
      window.__sakhiSetWakeSensitivity?.(v);
      window.sakhi?.wake?.setSensitivity?.(v);
    });
    wireToggle('set-speak-toggle', () => islandSettings.speakReplies !== false, (v) => saveIslandSettings({ speakReplies: v }));
    wireSelect('set-tts-model-select', async (val) => {
      window.__sakhiStopVoicePreview?.();
      const dtype = val || 'system';
      saveIslandSettings({ ttsDtype: dtype });
      window.__sakhiSetTtsDtype?.(dtype);
      refreshSection();
      if (dtype !== 'system') {
        showToast('Kokoro', 'Loading the local voice…');
        const config = await window.__sakhiSyncTtsBackend?.({ dtype });
        void window.__sakhiPrewarmSpeech?.();
        showToast('Kokoro', config?.tts?.loaded
          ? 'Local voice ready'
          : (config ? 'Loading the local voice model' : 'Could not connect to local speech'));
      } else {
        showToast('Voice engine', 'Using system voice');
      }
    });
    wireSelect('set-voice-select', async (next) => {
      if (!next) return;
      window.__sakhiStopVoicePreview?.();
      const dtype = islandSettings.ttsDtype === 'system' ? 'fp32' : islandSettings.ttsDtype || 'fp32';
      saveIslandSettings({ ttsVoice: next, ttsDtype: dtype });
      window.__sakhiSetTtsDtype?.(dtype);
      window.__sakhiSetTtsVoice?.(next);
      const descEl = document.getElementById('set-voice-desc');
      if (descEl) descEl.textContent = formatKokoroVoiceLabel(next);

      void window.__sakhiSyncTtsBackend?.({ voice: next, dtype, speed: Number(islandSettings.ttsSpeed) || 1.16 });
      refreshSection();
      showToast('Voice', `Selected ${formatKokoroVoiceLabel(next)}`);
    });
    document.getElementById('set-voice-preview-btn')?.addEventListener('click', event => {
      event.stopPropagation();
      if (event.currentTarget.getAttribute('aria-pressed') === 'true') {
        window.__sakhiStopVoicePreview?.();
        return;
      }
      window.__sakhiPreviewTtsVoice?.();
    });
    wireSeg('set-tts-speed-pill', (val) => {
      window.__sakhiStopVoicePreview?.();
      const spd = Number(val) || 1.16;
      saveIslandSettings({ ttsSpeed: spd });
      window.__sakhiSetTtsSpeed?.(spd);
      void window.__sakhiSyncTtsBackend?.({ speed: spd }).then(() => window.__sakhiPrewarmSpeech?.());
    });

    // Appearance
    wireSeg('set-app-theme-pills', (val) => {
      const next = val === 'glass' ? 'glass' : 'dark';
      saveIslandSettings({ appTheme: next });
      try { localStorage.setItem('eva.theme.v1', next); } catch {}
      try { window.sakhi?.setWindowTheme?.(next); } catch {}
    });
    const presetLabelMap = {
      '#168b9d': 'Ocean',
      '#4f46e5': 'Indigo',
      '#16a34a': 'Emerald',
      '#be3e52': 'Rose',
      '#b4692e': 'Amber',
      '#000000': 'Black · Off'
    };
    const updateColorReadout = (readoutId, hex) => {
      const el = document.getElementById(readoutId);
      if (!el) return;
      const dot = el.querySelector('.color-readout-dot');
      const txt = el.querySelector('span');
      if (dot) dot.style.background = hex;
      if (txt) txt.textContent = presetLabelMap[String(hex).toLowerCase()] || String(hex).toUpperCase();
    };
    document.querySelectorAll('#set-home-grad-swatches .glass-sphere-swatch').forEach(sw => {
      sw.addEventListener('click', (e) => {
        e.stopPropagation();
        const val = sw.getAttribute('data-val');
        if (!val) return;
        document.querySelectorAll('#set-home-grad-swatches .glass-sphere-swatch').forEach(b => b.classList.remove('active'));
        sw.classList.add('active');
        const orb = document.getElementById('set-home-custom-orb');
        orb?.classList.remove('active');
        orb?.style.setProperty('--custom-sw', val);
        const picker = document.getElementById('set-home-gradient-color');
        if (picker) picker.value = val;
        updateColorReadout('set-home-grad-readout', val);
        saveIslandSettings({ homeGradientColor: val });
      });
    });
    document.getElementById('set-home-gradient-color')?.addEventListener('input', (e) => {
      const val = e.target.value;
      document.querySelectorAll('#set-home-grad-swatches .glass-sphere-swatch').forEach(b => b.classList.remove('active'));
      const orb = document.getElementById('set-home-custom-orb');
      orb?.classList.add('active');
      orb?.style.setProperty('--custom-sw', val);
      updateColorReadout('set-home-grad-readout', val);
      saveIslandSettings({ homeGradientColor: val });
    });
    wireLiquidSlider('set-home-grad-slider', (v) => {
      const lbl = document.getElementById('set-home-grad-val');
      if (lbl) lbl.textContent = `${v}%`;
      saveIslandSettings({ homeGradientStrength: v });
    });
    document.querySelectorAll('#set-chat-grad-swatches .glass-sphere-swatch').forEach(sw => {
      sw.addEventListener('click', (e) => {
        e.stopPropagation();
        const val = sw.getAttribute('data-val');
        if (!val) return;
        document.querySelectorAll('#set-chat-grad-swatches .glass-sphere-swatch').forEach(b => b.classList.remove('active'));
        sw.classList.add('active');
        const orb = document.getElementById('set-chat-custom-orb');
        orb?.classList.remove('active');
        orb?.style.setProperty('--custom-sw', val);
        const picker = document.getElementById('set-chat-gradient-color');
        if (picker) picker.value = val;
        updateColorReadout('set-chat-grad-readout', val);
        saveIslandSettings({ chatGradientColor: val });
      });
    });
    document.getElementById('set-chat-gradient-color')?.addEventListener('input', (e) => {
      const val = e.target.value;
      document.querySelectorAll('#set-chat-grad-swatches .glass-sphere-swatch').forEach(b => b.classList.remove('active'));
      const orb = document.getElementById('set-chat-custom-orb');
      orb?.classList.add('active');
      orb?.style.setProperty('--custom-sw', val);
      updateColorReadout('set-chat-grad-readout', val);
      saveIslandSettings({ chatGradientColor: val });
    });
    wireLiquidSlider('set-chat-grad-slider', (v) => {
      const lbl = document.getElementById('set-chat-grad-val');
      if (lbl) lbl.textContent = `${v}%`;
      saveIslandSettings({ chatGradientStrength: v });
    });
    wireToggle('set-chat-grad-anim-toggle', () => islandSettings.chatGradientAnimated ?? true, (v) => {
      saveIslandSettings({ chatGradientAnimated: v });
    });
    wireSeg('set-app-notch-pill', (val) => {
      saveIslandSettings({ notchAttached: val === 'notch' });
    });
    wireSeg('set-app-radius-pill', (val) => {
      saveIslandSettings({ cornerRadius: Number(val) });
    });
    wireToggle('set-reducemotion-toggle', () => Boolean(islandSettings.reduceMotion), (v) => {
      saveIslandSettings({ reduceMotion: v });
      document.documentElement.setAttribute('data-reduce-motion', v ? 'true' : 'false');
    });

    // Privacy
    wireToggle('set-clip-toggle', () => islandSettings.clipHistoryOn ?? true, (v) => {
      saveIslandSettings({ clipHistoryOn: v });
      window.sakhi?.clipboard?.setPaused?.(!v);
    });
    document.getElementById('set-clear-clip-btn')?.addEventListener('click', async (e) => {
      e.stopPropagation();
      await window.sakhi?.clipboard?.clear?.();
      showToast('Clipboard', 'Unpinned clipboard history cleared');
    });
    wireToggle('set-fullscreen-toggle', () => Boolean(islandSettings.hideInFullscreen), (v) => {
      saveIslandSettings({ hideInFullscreen: v });
      window.sakhi?.app?.setHiddenInFullscreen?.(v);
    });
    wireToggle('set-security-guard-toggle', () => islandSettings.securityGuard ?? true, (v) => {
      saveIslandSettings({ securityGuard: v });
      window.sakhi?.mode?.security?.(v);
    });
  }

  bindSectionControls();
}

function bindVoiceAgentSettings(gallery, settings, saveSettings) {
  const find = selector => gallery.querySelector(selector);
  const roster = find('#set-voice-agent-roster');
  const dialog = find('dialog');
  const form = find('form');
  const name = find('#set-voice-agent-name');
  const brief = find('#set-voice-agent-brief');
  const briefField = find('#set-voice-agent-brief-field');
  const profile = find('#set-voice-agent-profile');
  const preview = find('#set-voice-agent-preview');
  const role = find('#set-voice-agent-role');
  const helpers = find('#set-voice-helpers');
  const helperList = find('.voice-agent-helper-list');
  const save = find('#set-voice-agent-save');
  const use = find('#set-voice-agent-use');
  const sample = find('#set-voice-agent-sample');
  const remove = find('#set-voice-agent-delete');
  const add = find('#set-voice-agent-new');
  const close = find('.voice-agent-close');
  const status = find('#set-voice-agent-status');
  const sakhi = { name: SAKHI_LEADER.title, handle: '', status: 'active' };
  let agents = [];
  let editing;
  let busy = false;
  let opener;
  let rosterLoaded = false;
  let tileOrbs = [];
  let previewOrb;
  const shell = gallery.closest('.shell');
  const observer = new MutationObserver(() => {
    if (gallery.isConnected) return;
    observer.disconnect();
    tileOrbs.forEach(orb => orb.destroy());
    previewOrb?.destroy();
    window.__sakhiStopVoicePreview?.();
  });
  observer.observe(shell, { childList: true, subtree: true });

  function showStatus(element, message) {
    element.textContent = message;
    element.hidden = !message;
  }

  function renderRoster(focusHandle) {
    tileOrbs.forEach(orb => orb.destroy());
    tileOrbs = [];
    const tiles = [sakhi, ...builtInVoiceAgents, ...agents].map(agent => {
      const tile = document.createElement('button');
      tile.type = 'button';
      tile.className = 'voice-agent-tile';
      if (agent === sakhi) tile.classList.add('voice-agent-tile--leader');
      tile.dataset.agent = agent.handle;
      tile.setAttribute('aria-haspopup', 'dialog');
      const active = (settings.voiceAgent || '') === agent.handle;
      tile.setAttribute('aria-label', agent.name + (agent.status === 'paused' ? ', paused' : active ? ', active voice mode' : ''));
      const orb = document.createElement('span');
      orb.className = agent === sakhi ? 'voice-agent-orb voice-agent-orb--sakhi glass-inset' : 'voice-agent-orb';
      orb.setAttribute('aria-hidden', 'true');
      if (agent === sakhi) orb.innerHTML = icon('mascot', { size: 24 });
      else {
        const host = document.createElement('span');
        orb.append(host);
        tileOrbs.push(mountWidgetAsciiOrb(host, { agent: agent.handle, size: 64 }));
      }
      if (active) {
        const check = document.createElement('span');
        check.className = 'voice-agent-active';
        check.innerHTML = icon('check', { size: 12 });
        orb.append(check);
      }
      const label = document.createElement('span');
      label.textContent = agent === sakhi ? `${agent.name} · ${SAKHI_LEADER.role}` : agent.name;
      tile.append(orb, label);
      tile.onclick = () => openEditor(agent, tile);
      return tile;
    });
    roster.replaceChildren(...tiles);
    if (focusHandle !== undefined) (tiles.find(tile => tile.dataset.agent === focusHandle) || add).focus();
  }

  function openEditor(agent, trigger) {
    editing = agent;
    opener = trigger;
    const isSakhi = agent === sakhi;
    const builtIn = agent?.builtIn === true;
    find('h2').textContent = builtIn ? agent.name : isSakhi ? 'Sakhi instructions' : agent ? 'Edit agent' : 'Add agent';
    find('#set-voice-agent-name-field').hidden = isSakhi || builtIn;
    name.required = !isSakhi && !builtIn;
    name.value = agent?.id ? agent.name : '';
    brief.required = !isSakhi && !builtIn;
    briefField.hidden = builtIn;
    profile.hidden = !builtIn;
    role.textContent = builtIn ? `${agent.role}. ${agent.instructions}` : '';
    if (builtIn) previewOrb = mountWidgetAsciiOrb(preview, { agent: agent.handle, size: 104 });
    brief.maxLength = isSakhi ? 2000 : 4000;
    brief.value = isSakhi ? settings.voiceInstructions || '' : agent?.instructions || '';
    save.textContent = agent ? 'Save changes' : 'Add agent';
    save.hidden = builtIn;
    sample.hidden = !builtIn && !isSakhi;
    use.hidden = !agent || agent.status === 'paused' || (settings.voiceAgent || '') === agent.handle;
    use.textContent = builtIn ? 'Use for voice' : 'Save & use';
    remove.hidden = !agent?.id;
    remove.textContent = 'Delete';
    showStatus(status, '');

    const selected = agent ? settings.voiceHelpers?.[agent.handle || 'default'] || [] : [];
    helperList.replaceChildren(...agents.filter(other => other !== agent && other.status === 'active').map(other => {
      const label = document.createElement('label');
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.value = other.handle;
      checkbox.checked = selected.includes(other.handle);
      label.append(checkbox, other.name);
      return label;
    }));
    helpers.hidden = builtIn || !helperList.children.length;
    helpers.open = false;
    const rect = shell.getBoundingClientRect();
    dialog.style.setProperty('--agent-dialog-x', (rect.left + rect.width / 2) + 'px');
    dialog.style.setProperty('--agent-dialog-y', (rect.top + rect.height / 2) + 'px');
    dialog.style.setProperty('--agent-dialog-max-height', (rect.height - 48) + 'px');
    dialog.showModal();
    const reduced = settings.reduceMotion || matchMedia('(prefers-reduced-motion: reduce)').matches;
    dialog.animate(reduced ? [{ opacity: 0 }, { opacity: 1 }] : [
      { opacity: 0, transform: 'translate(-50%, calc(-50% + 8px)) scale(.98)' },
      { opacity: 1, transform: 'translate(-50%, -50%)' },
    ], { duration: reduced ? 120 : 200, easing: 'cubic-bezier(.22, 1, .36, 1)' });
    (builtIn ? (use.hidden ? close : use) : isSakhi ? brief : name).focus();
  }

  add.onclick = () => openEditor(null, add);
  sample.onclick = () => {
    if (sample.getAttribute('aria-pressed') === 'true') {
      window.__sakhiStopVoicePreview?.();
      return;
    }
    const profile = editing === sakhi ? SAKHI_LEADER : editing;
    window.__sakhiPreviewTtsVoice?.(`I’m ${profile.name === 'sakhi' ? SAKHI_LEADER.title : profile.name}. ${profile.role}.`, profile.handle);
  };
  close.onclick = () => { if (!busy) dialog.close(); };
  dialog.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
  dialog.addEventListener('close', () => {
    window.__sakhiStopVoicePreview?.();
    previewOrb?.destroy();
    previewOrb = undefined;
    if (opener?.isConnected) opener.focus();
    else roster.querySelector(`[data-agent="${CSS.escape(opener?.dataset.agent ?? '')}"]`)?.focus();
  });
  dialog.onclick = event => {
    if (busy || event.target !== dialog) return;
    const { left, right, top, bottom } = dialog.getBoundingClientRect();
    if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) dialog.close();
  };
  helperList.onchange = event => {
    if (helperList.querySelectorAll(':checked').length > 3) {
      event.target.checked = false;
      showStatus(status, 'Choose up to three advisers.');
    } else showStatus(status, '');
  };

  async function update(action) {
    if (busy) return;
    busy = true;
    form.setAttribute('aria-busy', 'true');
    for (const control of form.querySelectorAll('button, input, textarea')) control.disabled = true;
    try {
      const handle = await action();
      if (gallery.isConnected) {
        dialog.close();
        renderRoster(handle);
      }
    } catch (error) {
      showStatus(status, error.message);
    } finally {
      busy = false;
      form.removeAttribute('aria-busy');
      for (const control of form.querySelectorAll('button, input, textarea')) control.disabled = false;
    }
  }

  form.onsubmit = event => {
    event.preventDefault();
    const useMode = event.submitter === use;
    const selected = [...helperList.querySelectorAll(':checked')].map(input => input.value);
    void update(async () => {
      if (editing?.builtIn) {
        saveSettings({ voiceAgent: editing.handle });
        return editing.handle;
      }
      if (editing === sakhi) {
        saveSettings({ voiceInstructions: brief.value.trim(),
          ...(rosterLoaded ? { voiceHelpers: { ...settings.voiceHelpers, default: selected } } : {}),
          ...(useMode ? { voiceAgent: '' } : {}) });
        return '';
      }
      const saved = await saveVoiceAgent(editing?.id, name.value.trim(), brief.value.trim());
      if (!saved?.id) throw new Error('Could not save voice agent.');
      const oldHandle = editing?.handle;
      const voiceHelpers = Object.fromEntries(Object.entries(settings.voiceHelpers || {}).map(([key, values]) =>
        [key === oldHandle ? saved.handle : key, values.map(value => value === oldHandle ? saved.handle : value)]));
      voiceHelpers[saved.handle] = selected;
      saveSettings({ voiceHelpers, ...(useMode || (oldHandle && settings.voiceAgent === oldHandle) ? { voiceAgent: saved.handle } : {}) });
      agents = editing ? agents.map(agent => agent.id === saved.id ? saved : agent) : [saved, ...agents];
      return saved.handle;
    });
  };
  remove.onclick = () => {
    if (remove.textContent !== 'Confirm delete') {
      remove.textContent = 'Confirm delete';
      showStatus(status, 'Delete ' + editing.name + '?');
      return;
    }
    void update(async () => {
      const { id, handle } = editing;
      await removeVoiceAgent(id);
      const voiceHelpers = Object.fromEntries(Object.entries(settings.voiceHelpers || {})
        .filter(([key]) => key !== handle)
        .map(([key, values]) => [key, values.filter(value => value !== handle)]));
      saveSettings({ voiceHelpers, ...(settings.voiceAgent === handle ? { voiceAgent: '' } : {}) });
      agents = agents.filter(agent => agent.id !== id);
      return '';
    });
  };

  add.disabled = true;
  renderRoster();
  listVoiceAgents().then(result => {
    agents = result;
    rosterLoaded = true;
  }).catch(error => showStatus(find('#set-voice-agent-load-status'), error.message))
    .finally(() => {
      if (!gallery.isConnected) return;
      renderRoster();
      add.disabled = false;
    });
}

function escapeHtml(s) {
  return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
function escapeAttr(s) {
  return String(s || '').replace(/"/g, '&quot;');
}
