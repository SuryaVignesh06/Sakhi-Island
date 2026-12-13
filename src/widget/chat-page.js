import { nextWakeGreeting } from '../voice/output';
import { describeAttachments } from '../attachments';
// src/widget/chat-page.js — Real AI Mini Chat & Bottom-Left Side Chat
import { icon } from '../shared/icons.js';
import sakhiLogoUrl from '../logo.png';
import { formatMarkdown } from './chat-markdown.js';
import '../components/ui/reply-orb.css';
import { attachRubberBand } from '../shared/motion.js';
import { setSettingsSection } from './settings-page.js';
import { openModelSelectionPopup } from './model-popup.js';
import { mountTranscriptPlayer } from '../shared/transcript-player.js';
import { API_BASE } from '../api';
import { asksAboutForeground, asksAboutScreen, imagePayload, isSupportedImage, prepareImage, readsImage, readsScreen } from '../shared/visual-input.js';

export function appendChatExchange({ userText = '', assistantText = '' } = {}) {
  const u = String(userText || '').trim();
  const a = String(assistantText || '').trim();
  if (u) messages.push({ role: 'user', text: u, usedScreen: false });
  if (a) messages.push({ role: 'assistant', text: a, streaming: false });
}

const CHAT_POS_KEY = 'sakhi_island_chat_pos';

function loadChatState() {
  try {
    const raw = localStorage.getItem(CHAT_POS_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return {
    x: 0,
    y: 0,
    docked: true,
    pinned: false,
    consentGiven: false,
    attachScreen: false
  };
}

export const chatState = loadChatState();

export function saveChatState(patch = {}) {
  Object.assign(chatState, patch);
  try {
    localStorage.setItem(CHAT_POS_KEY, JSON.stringify(chatState));
  } catch {}
}

let messages = [];
let branchOnNextRequest = false;
let activeStream = null;
let activeAssistant = null;
let queuedVoiceMessage = null;
let preparingTurn = null;
let pendingPermission = null;
let currentPhase = 'idle'; // 'idle' | 'reading' | 'thinking' | 'responding'

export function stopChatTurn() {
  closeChatTranscript();
  queuedVoiceMessage = null;
  const wasPreparing = Boolean(preparingTurn);
  preparingTurn = null;
  pendingPermission = null;
  const stream = activeStream;
  if (!stream && !wasPreparing) return;
  activeStream = null;
  currentPhase = 'idle';
  if (activeAssistant) {
    activeAssistant.streaming = false;
    if (!activeAssistant.text) messages = messages.filter(message => message !== activeAssistant);
    activeAssistant = null;
  }
  stream?.cancel?.();
}
let pendingCircleTurn = null;

export function setPendingCircleTurn(turn = null) {
  pendingCircleTurn = turn && turn.text ? turn : null;
}
let aiConfigSnapshot = null;
let unsubscribeConfig;
let userScrolledUp = false;
let modelMenuOpen = false;
let selectedChatModel = null; // null = default/auto; set only when user selects via header model button

let transcriptPlayer;
export function closeChatTranscript() {
  transcriptPlayer?.close();
}

function activeModelBadgeText() {
  if (selectedChatModel?.model) return selectedChatModel.model;
  const sel = aiConfigSnapshot?.selectedProvider;
  const p = sel ? aiConfigSnapshot?.providers?.[sel] : null;
  if (p?.model) return `${p.label || sel} · ${p.model}`;
  return 'Choose model';
}

export function renderSakhiChat({ bgPreset = 'sunset', sideWindow = false } = {}) {
  const attachScreen = Boolean(chatState.attachScreen);
  const isGenerating = currentPhase === 'reading' || currentPhase === 'thinking' || currentPhase === 'responding';
  const showConnectCard = aiConfigSnapshot && !aiConfigSnapshot.hasAnyProvider && messages.length === 0;
  const isEmpty = messages.length === 0 && !showConnectCard;
  const preset = bgPreset || 'sunset';
  const hasVisibleAssistantText = messages.some((m, i) => i === messages.length - 1 && m.role === 'assistant' && m.streaming && Boolean(m.text));

  return `
    <div class="sakhi-chat-panel preset-${preset} ${sideWindow ? 'sakhi-chat-panel--side' : ''} ${isEmpty ? 'is-empty' : ''}" data-chat-surface="solid"
         id="sakhi-chat-panel"
         data-hit="true"
         role="dialog"
         aria-label="Sakhi Chat">
      <div class="chat-hdr" id="chat-drag-handle">
        <button type="button" class="chat-hdr-orb-btn" id="chat-orb-wake-btn" data-vt="mascot"
                aria-label="Open Sakhi Dynamic Island" title="Open Sakhi Dynamic Island">
          <img class="sakhi-chat-real-logo" src="${sakhiLogoUrl}" alt="Sakhi" draggable="false" />
        </button>
          <button type="button"
                  class="chat-model-pill"
                  id="chat-model-toggle-btn"
                  title="Choose provider, API key & model"
                  aria-label="Open model selector">
            <span class="chat-model-pill-label" id="chat-model-pill-label">${escapeHtml(activeModelBadgeText())}</span>
            <span class="chat-model-pill-caret" aria-hidden="true">${icon('chevron-down', { size: 13 })}</span>
          </button>
        <button type="button" class="chat-tool-btn" id="chat-dismiss-btn" aria-label="Close chat">${icon('x', { size: 18 })}</button>
      </div>

      <!-- Thread (padding 16, invisible scrollbar, zero mask backdrop-root trap) -->
      <div class="chat-thread-container scroll-clean" id="chat-thread" role="region" aria-label="Conversation" tabindex="0">
        ${showConnectCard ? renderConnectCard() : (messages.length === 0 ? renderGreeting() : messages.map((m, idx) => renderMessage(m, idx)).join(''))}
        ${(isGenerating && !hasVisibleAssistantText) ? renderThinkingPill(currentPhase) : ''}
      </div>

      <button class="glass-btn chat-jump-btn ${userScrolledUp ? 'visible' : ''}" id="chat-jump-btn" aria-label="Jump to latest">
        Jump to latest
      </button>

      <div class="chat-transcript-host" id="chat-transcript" hidden></div>
      <div class="chat-ask-container">
        <div class="chat-visual-tools" role="group" aria-label="Screen and image tools">
          <button type="button" class="glass-inset chat-visual-tool" id="chat-read-screen">${icon('scan-text', { size: 14 })}<span>Read screen</span></button>
          <button type="button" class="glass-inset chat-visual-tool" id="chat-explain-screen">${icon('laptop', { size: 14 })}<span>Explain screen</span></button>
          <button type="button" class="glass-inset chat-visual-tool" id="chat-pick-image">${icon('image', { size: 14 })}<span>Add image</span></button>
        </div>
        <div class="chat-pending-attachments" id="chat-pending-attachments" hidden></div>
        <div class="chat-attachment-menu" id="chat-attachment-menu" hidden>
          <button type="button" class="chat-attach-menu-item is-stop" id="chat-stop-response" ${isGenerating ? '' : 'hidden'}>
            <span class="chat-attach-ico">${icon('square', { size: 14 })}</span>
            <span>Stop response</span>
          </button>
          <button type="button" class="chat-attach-menu-item" data-chat-pick="file">
            <span class="chat-attach-ico">${icon('file-text', { size: 15 })}</span>
            <span>Upload File</span>
          </button>
          <button type="button" class="chat-attach-menu-item" data-chat-pick="image">
            <span class="chat-attach-ico">${icon('image', { size: 15 })}</span>
            <span>Add Image</span>
          </button>
          <button type="button" class="chat-attach-menu-item" data-chat-pick="folder">
            <span class="chat-attach-ico">${icon('folder', { size: 15 })}</span>
            <span>Select Folder</span>
          </button>
          <button type="button" class="chat-attach-menu-item" id="chat-add-link">
            <span class="chat-attach-ico">${icon('link', { size: 15 })}</span>
            <span>Add Link</span>
          </button>
          <button type="button" class="chat-attach-menu-item" id="chip-circle-screen">
            <span class="chat-attach-ico">${icon('scan', { size: 15 })}</span>
            <span>Circle Screen</span>
          </button>
          <button type="button" class="chat-attach-menu-item" id="chip-screen-toggle" aria-pressed="${attachScreen}">
            <span class="chat-attach-ico">${icon('laptop', { size: 15 })}</span>
            <span>Include Screen</span>
          </button>

          <form id="chat-link-form" hidden>
            <input type="url" required aria-label="Link URL" placeholder="https://example.com" />
            <button type="submit">Add</button>
          </form>
        </div>
        <input type="file" id="chat-file-picker" hidden />
        <p class="chat-attachment-status" id="chat-attachment-status" role="status" hidden></p>
        <form class="chat-typing-row chat-composer-row glass-inset" id="chat-message-form">
          <button type="button" class="chat-tool-btn" id="chat-attach-btn" aria-label="Add attachment" aria-expanded="false" aria-controls="chat-attachment-menu">${icon('plus', { size: 18 })}</button>
          <input type="text" class="chat-ask-input" id="chat-ask-input" aria-label="Message" placeholder="Ask Sakhi anything…" autocomplete="off" />
          <button type="button" class="chat-tool-btn chat-mic-btn" id="chat-mic-btn" data-state="idle" aria-label="Voice input" aria-keyshortcuts="Alt+V">
            <span class="chat-mic-bars" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i><i></i></span>
            <span class="chat-mic-glyph" aria-hidden="true">${icon('mic', { size: 17 })}</span>
          </button>
          <button type="button" class="chat-tool-btn chat-live-btn" id="chat-live-btn" aria-pressed="false" aria-label="Live voice conversation" title="Sakhi Live Voice">
            <span class="chat-live-eq" aria-hidden="true"><i></i><i></i><i></i></span>
          </button>
          <button type="submit" class="chat-tool-btn chat-send-btn ${isGenerating ? 'is-stop' : ''}" id="chat-send-btn" aria-label="${isGenerating ? 'Stop generating' : 'Send message'}">
            ${isGenerating ? icon('square', { size: 13 }) : icon('arrow-up', { size: 16 })}
          </button>
        </form>
        <div class="chat-live-controls" id="chat-live-controls" role="group" aria-label="Live conversation controls" hidden>
          <button type="button" class="chat-live-dock-btn" id="chat-live-plus-btn" aria-label="Add context" aria-expanded="false" aria-controls="chat-attachment-menu">${icon('plus', { size: 18 })}</button>
          <button type="button" class="chat-live-dock-btn is-mic" id="chat-live-mic-btn" data-state="idle" aria-label="Toggle live microphone" title="Mute / Interrupt">
            <span class="chat-mic-bars" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i><i></i></span>
            <span class="chat-mic-glyph" aria-hidden="true">${icon('mic', { size: 20 })}</span>
          </button>
          <button type="button" class="chat-live-dock-btn is-close" id="chat-live-close-btn" aria-label="End live conversation" title="Exit Live">${icon('x', { size: 18 })}</button>
        </div>
      </div>
    </div>
  `;
}

function renderGreeting() {
  return `
    <div class="chat-greeting-wrap">
      <div class="chat-greeting-mascot">
        <img class="sakhi-chat-real-logo is-large" src="${sakhiLogoUrl}" alt="Sakhi" draggable="false" />
      </div>
      <div class="chat-greeting-title">Hi, what's on your mind?</div>
    </div>
  `;
}

function renderConnectCard() {
  return `
    <div class="chat-connect-card glass-surface" id="chat-connect-card">
      <div class="connect-title">Connect an AI to start Sakhi</div>
      <div class="connect-providers" id="connect-provider-chips">
        <button class="glass-btn connect-chip active" data-prov="anthropic">Claude</button>
        <button class="glass-btn connect-chip" data-prov="openai">OpenAI</button>
        <button class="glass-btn connect-chip" data-prov="gemini">Gemini</button>
        <button class="glass-btn connect-chip" data-prov="ollama">Ollama</button>
      </div>
      <input type="password" class="connect-key-input" id="connect-key-input" placeholder="Paste API key…" aria-label="API Key" />
      <div class="connect-status" id="connect-status"></div>
      <div class="connect-actions">
        <button class="action-primary-white connect-save-btn" id="connect-test-save-btn">Test &amp; save</button>
      </div>
    </div>
  `;
}

function renderChatModelPopover() {
  const providers = aiConfigSnapshot?.providers || {};
  const opts = [];
  for (const [provId, pInfo] of Object.entries(providers)) {
    if (!pInfo?.hasKey && provId !== 'ollama') continue;
    const list = Array.isArray(pInfo.models) && pInfo.models.length ? pInfo.models : [pInfo.model].filter(Boolean);
    for (const m of list.slice(0, 5)) {
      opts.push({ provider: provId, label: pInfo.label || provId, model: m });
    }
  }
  return `
    <div class="chat-model-popover glass-surface" id="chat-model-popover" role="menu" aria-label="Chat AI Model">
      <button type="button" class="chat-model-opt ${!selectedChatModel ? 'active' : ''}" data-prov="" data-model="">
        <span>Auto (Default)</span>
        ${!selectedChatModel ? icon('check', { size: 12 }) : ''}
      </button>
      ${opts.map(o => {
        const active = selectedChatModel && selectedChatModel.provider === o.provider && selectedChatModel.model === o.model;
        return `
          <button type="button" class="chat-model-opt ${active ? 'active' : ''}" data-prov="${escapeAttr(o.provider)}" data-model="${escapeAttr(o.model)}">
            <span>${escapeHtml(o.label)} · ${escapeHtml(o.model)}</span>
            ${active ? icon('check', { size: 12 }) : ''}
          </button>
        `;
      }).join('')}
      ${opts.length === 0 ? `<div class="chat-model-empty">Using configured provider default</div>` : ''}
    </div>
  `;
}

function normalizeThinkingStage(phase) {
  if (phase === 'reading') return 'reading';
  if (phase === 'analyzing' || phase === 'searching') return 'analyzing';
  if (phase === 'debugging' || phase === 'executing') return 'debugging';
  return 'thinking';
}

function renderThinkingPill(phase) {
  const stage = normalizeThinkingStage(phase);
  const labels = {
    thinking: 'Thinking',
    reading: 'Reading Docs',
    analyzing: 'Analysing',
    debugging: 'Debugging'
  };
  const label = labels[stage] || 'Thinking';

  let matrixHtml = '';
  if (stage === 'reading') {
    const dimCells = Array.from({ length: 25 }, (_, i) => `<i class="mx-cell" style="--i:${i};"></i>`).join('');
    matrixHtml = `
      <span class="think-matrix-box is-reading" aria-hidden="true">
        <span class="mx-grid">${dimCells}</span>
        <svg class="mx-tri-svg" viewBox="0 0 24 24" fill="none">
          <polygon class="mx-tri-line" points="14,4 5,15 17,19" stroke="#ff3b30" stroke-width="1.6" stroke-linejoin="round" />
          <circle class="mx-tri-node n1" cx="14" cy="4" r="2.1" fill="#ff5449" />
          <circle class="mx-tri-node n2" cx="5" cy="15" r="2.1" fill="#ff5449" />
          <circle class="mx-tri-node n3" cx="17" cy="19" r="2.1" fill="#ff5449" />
        </svg>
      </span>
    `;
  } else {
    // 5x5 LED pixel indices with phase-specific geometric masks
    // Thinking (green outer ring + center pulse), Analysing (ice-blue perimeter ring), Debugging (full cascading wave)
    const ringOrder = new Map([
      [1, 0], [2, 1], [3, 2],
      [9, 3], [14, 4], [19, 5],
      [23, 6], [22, 7], [21, 8],
      [15, 9], [10, 10], [5, 11],
      [6, 1.5], [8, 4.5], [18, 7.5], [16, 10.5]
    ]);
    const thinkActive = new Set([1, 2, 3, 5, 6, 8, 9, 10, 14, 15, 16, 18, 19, 21, 22, 23]);
    const analyzeActive = new Set([1, 2, 3, 5, 9, 10, 14, 15, 19, 21, 22, 23]);
    const cells = Array.from({ length: 25 }, (_, i) => {
      const r = Math.floor(i / 5);
      const c = i % 5;
      if (stage === 'thinking') {
        const on = thinkActive.has(i);
        const seq = ringOrder.get(i) ?? (r + c);
        return `<i class="mx-cell ${on ? 'is-on' : 'is-dim'}" style="--d:${(seq * 0.08).toFixed(2)}s;"></i>`;
      }
      if (stage === 'analyzing') {
        const on = analyzeActive.has(i);
        const seq = ringOrder.get(i) ?? 0;
        return `<i class="mx-cell ${on ? 'is-on' : 'is-dim'}" style="--d:${(seq * 0.085).toFixed(2)}s;"></i>`;
      }
      // debugging: crisp 5x5 cascading LED wave (offset diagonal skew)
      const waveDelay = (r * 0.09 + c * 0.11).toFixed(2);
      return `<i class="mx-cell is-on" style="--d:${waveDelay}s;"></i>`;
    }).join('');
    matrixHtml = `<span class="think-matrix-box is-${stage}" aria-hidden="true"><span class="mx-grid">${cells}</span></span>`;
  }

  return `
    <div class="chat-thinking-pill glass-surface is-${stage}" id="chat-thinking-pill" data-stage="${stage}">
      ${matrixHtml}
      <span class="shimmer-text think-stage-label">${label}</span>
    </div>
  `;
}

function messageAction(action, label, glyph, extra = '') {
  return `<button type="button" class="msg-action-btn ${action}-msg" aria-label="${label}" title="${label}" ${extra}>${icon(glyph, { size: 16 })}</button>`;
}

function safeImageSource(source) {
  return imagePayload(source) ? source : '';
}

function renderImageCard(source, label, idx, imageIdx, result) {
  const url = safeImageSource(source);
  if (!url) return '';
  return `
    <figure class="circle-used-row" data-chat-image>
      <img class="circle-chip-thumb" src="${url}" alt="${escapeAttr(label)}">
      <figcaption>
        <span>${escapeHtml(label)}</span>
        <div class="chat-image-actions">
          <button type="button" class="glass-inset msg-action-btn" data-read-image="${imageIdx}" data-image-msg="${idx}" ${result?.pending ? 'disabled' : ''}>${result?.pending ? 'Reading…' : 'Read image'}</button>
          <button type="button" class="glass-inset msg-action-btn" data-explain-image="${imageIdx}" data-image-msg="${idx}">Explain image</button>
          ${result?.text ? `<button type="button" class="glass-inset msg-action-btn" data-copy-image-text="${imageIdx}" data-image-msg="${idx}">Copy text</button>` : ''}
        </div>
      </figcaption>
      ${result?.text || result?.note ? `<p role="status">${escapeHtml(result.text || result.note)}</p>` : ''}
    </figure>`;
}

function renderMessage(msg, idx) {
  if (msg.role === 'user') {
    const circleThumb = safeImageSource(msg.circlePreview);
    const images = msg.imagePreviews || [];
    return `
      <div class="msg-row user" data-msg-idx="${idx}" ${circleThumb || images.length ? 'data-image-message' : ''}>
        ${circleThumb ? renderImageCard(circleThumb, 'Circled screen', idx, -1, msg.imageRead?.[-1]) : msg.usedCircle ? `
          <div class="circle-used-row">
            <div class="screen-used-chip">
              ${icon('crop', { size: 11 })}
              <span>Circled screen</span>
            </div>
            ${msg.circleOcrText ? `<button type="button" class="msg-action-btn copy-circle-ocr" data-ocr-idx="${idx}" title="Copy extracted text (no AI)">${icon('copy', { size: 10 })} Copy text</button>` : ''}
          </div>
        ` : msg.usedScreen ? `
          <div class="screen-used-chip">
            ${icon('eye', { size: 11 })}
            <span>Screen attached</span>
          </div>
        ` : ''}
        ${images.map((item, i) => renderImageCard(item.source, item.name, idx, i, msg.imageRead?.[i])).join('')}
        ${(msg.attachments || []).filter(item => item.kind !== 'image').map(item => `<span class="chat-attachment-chip">${escapeHtml(item.name)}</span>`).join('')}
        <div class="msg-bubble-user" aria-label="Your message">${escapeHtml(msg.text)}</div>
        <div class="msg-actions-row">
          ${messageAction('copy', 'Copy message', 'copy')}
          ${messageAction('edit', 'Edit message', 'edit', activeStream || preparingTurn ? 'disabled' : '')}
        </div>
      </div>
    `;
  }

  if (msg.error) {
    return `
      <div class="msg-row assistant" data-msg-idx="${idx}">
        <div class="msg-assistant-head">
          <span class="msg-avatar">${icon('sakhi', { size: 16, color: '#ffffff', fill: 'currentColor' })}</span>
        </div>
        <div class="chat-error-card glass-surface">
          <div class="chat-error-msg">${icon('alert-circle', { size: 14, color: '#FF453A' })} <span>${escapeHtml(msg.error.message)}</span></div>
          <div class="chat-error-actions">
            <button class="glass-btn chat-err-btn" data-retry-idx="${idx}">Retry</button>
            <button class="glass-btn chat-err-btn" data-open-settings="ai">Open settings</button>
          </div>
        </div>
      </div>
    `;
  }

  const isStreaming = Boolean(msg.streaming);
  // Suppress empty assistant placeholder with just "|" while waiting for first token
  if (isStreaming && !String(msg.text || '').trim()) {
    return '';
  }
  return `
    <div class="msg-row assistant ${isStreaming ? 'is-streaming' : ''}" data-msg-idx="${idx}">
      <div class="sakhi-reply-layout">
        <div class="msg-text-assistant">${msg.localReading ? `<div class="chat-local-reading"><strong>${escapeHtml(msg.localReading)}</strong><pre>${escapeHtml(msg.text)}</pre></div>` : formatMarkdown(msg.text)}${isStreaming ? '<span class="stream-caret"></span>' : ''}</div>
        <div class="sakhi-reply-orb" aria-hidden="true" ${isStreaming ? 'data-live-reply-orb' : ''}></div>
      </div>
      ${!isStreaming && msg.text ? `
        <div class="msg-actions-row">
          ${messageAction('speak', 'Speak response', 'volume-2')}
          ${messageAction('copy', 'Copy response', 'copy')}
          ${messageAction('share', 'Share response', 'share-2')}
          ${messageAction('retry', 'Retry response', 'refresh-cw', `data-retry-idx="${idx}"`)}
        </div>
      ` : ''}
    </div>
  `;
}

export function attachSakhiChatEvents(containerEl, { onClose, onOpenIsland, onOpenSettings, voiceAgent, bgPreset = 'sunset', lite = false, reveal = false, sideWindow = false } = {}) {
  const panel = containerEl.querySelector('#sakhi-chat-panel');
  const header = containerEl.querySelector('#chat-drag-handle');
  const inputEl = containerEl.querySelector('#chat-ask-input');
  const threadEl = containerEl.querySelector('#chat-thread');
  let renderLiveReplyOrb;
  let loadLiveReplyOrb;

  if (!panel || !header) return;
  transcriptPlayer?.destroy();
  transcriptPlayer = mountTranscriptPlayer(panel.querySelector('#chat-transcript'));
  const attachments = [];
  const menu = panel.querySelector('#chat-attachment-menu');
  const attachButton = panel.querySelector('#chat-attach-btn');
  const messageForm = panel.querySelector('#chat-message-form');
  const stopResponse = panel.querySelector('#chat-stop-response');
  const picker = panel.querySelector('#chat-file-picker');
  const linkForm = panel.querySelector('#chat-link-form');
  const attachmentList = panel.querySelector('#chat-pending-attachments');
  const status = panel.querySelector('#chat-attachment-status');

  const showStatus = message => {
    status.textContent = message;
    status.hidden = !message;
  };
  const toggleMenu = open => {
    menu.hidden = !open;
    attachButton.setAttribute('aria-expanded', String(open));
    livePlusBtn?.setAttribute('aria-expanded', String(open));
    if (!open) linkForm.hidden = true;
  };
  const openComposer = () => {
    toggleMenu(false);
    const isLive = Boolean(voiceAgent?.isLive?.() ?? voiceAgent?.isContinuous?.());
    messageForm.hidden = isLive;
    if (!isLive) {
      if (!sideWindow) window.sakhi?.win?.focus?.();
      inputEl?.focus({ preventScroll: true });
    }
  };
  stopResponse.onclick = () => {
    stopChatTurn();
    voiceAgent?.stopSpeech?.();
    updateSendButtonState(false);
    updateThreadDOM();
    toggleMenu(false);
    attachButton.focus();
  };
  let selectedCircle = null;
  const renderAttachments = () => {
    const hasScreen = Boolean(chatState.attachScreen);
    const hasCircle = Boolean(selectedCircle);
    attachmentList.hidden = !attachments.length && !hasScreen && !hasCircle;
    const chips = attachments.map((item, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'chat-attachment-chip';
      button.textContent = item.name;
      button.setAttribute('aria-label', 'Remove ' + item.name);
      button.onclick = () => { attachments.splice(index, 1); renderAttachments(); };
      return button;
    });
    if (hasCircle) {
      const circleBtn = document.createElement('button');
      circleBtn.type = 'button';
      circleBtn.className = 'chat-attachment-chip is-screen';
      circleBtn.textContent = 'Circled screen ×';
      circleBtn.setAttribute('aria-label', 'Remove circled screen selection');
      circleBtn.onclick = () => { selectedCircle = null; showStatus(''); renderAttachments(); };
      chips.unshift(circleBtn);
    }
    if (hasScreen) {
      const scrBtn = document.createElement('button');
      scrBtn.type = 'button';
      scrBtn.className = 'chat-attachment-chip is-screen';
      scrBtn.textContent = 'Screen included ×';
      scrBtn.setAttribute('aria-label', 'Remove screen attachment');
      scrBtn.onclick = () => {
        saveChatState({ attachScreen: false });
        if (eyeBtn) {
          eyeBtn.classList.remove('active');
          eyeBtn.setAttribute('aria-pressed', 'false');
        }
        renderAttachments();
      };
      chips.unshift(scrBtn);
    }
    attachmentList.replaceChildren(...chips);
  };
  const addAttachment = item => {
    if (attachments.length >= 4) return showStatus('Attach up to four items per message.');
    attachments.push(item);
    showStatus('');
    renderAttachments();
  };
  panel.querySelector('#chat-read-screen').onclick = () => void sendMessage('Read my screen', { screenTool: true });
  panel.querySelector('#chat-explain-screen').onclick = () => void sendMessage('Explain what is on my screen', { screenTool: true });
  panel.querySelector('#chat-pick-image').onclick = () => menu.querySelector('[data-chat-pick="image"]').click();
  if (sideWindow) window.sakhi?.glow?.onRegionCircled?.(selection => {
    if (selection?.cancelled) {
      showStatus('');
      return;
    }
    if (selection?.error || !selection?.bounds) {
      showStatus(selection?.error || 'Circle an area of the screen again.');
      return;
    }
    const ocr = String(selection?.ocrText || '').trim();
    selectedCircle = { cropBounds: selection.bounds, preview: selection.preview, ocrText: ocr };
    renderAttachments();
    if (ocr) {
      const shortOcr = ocr.length > 72 ? ocr.slice(0, 70) + '…' : ocr;
      showStatus(`Circled text: "${shortOcr}"`);
    } else {
      showStatus('Screen circled — ask anything about it.');
    }
    inputEl?.focus({ preventScroll: true });
  });
  panel.querySelector('#chip-circle-screen')?.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleMenu(false);
    showStatus('Circle anywhere on screen to ask about it…');
    void window.sakhi?.glow?.set?.({
      drawMode: true,
      keepCircle: true,
      mode: 'reading',
      intensity: 'normal',
    })?.catch?.(() => showStatus('Could not start Circle Screen. Try again.'));
  });
  const livePlusBtn = panel.querySelector('#chat-live-plus-btn');
  const liveMicBtn = panel.querySelector('#chat-live-mic-btn');
  const liveCloseBtn = panel.querySelector('#chat-live-close-btn');
  const liveControls = panel.querySelector('#chat-live-controls');

  attachButton.onclick = () => toggleMenu(menu.hidden);
  if (livePlusBtn) livePlusBtn.onclick = (e) => { e.stopPropagation(); toggleMenu(menu.hidden); };
  panel.querySelector('#chat-dismiss-btn').onclick = () => onClose?.();
  panel.addEventListener('pointerdown', event => {
    if (!menu.contains(event.target) && !attachButton.contains(event.target) && !livePlusBtn?.contains(event.target)) toggleMenu(false);
  });
  menu.querySelectorAll('[data-chat-pick]').forEach(button => {
    button.onclick = () => {
      picker.dataset.kind = button.dataset.chatPick;
      picker.accept = picker.dataset.kind === 'image' ? 'image/jpeg,image/png,image/webp,image/gif' : '';
      picker.toggleAttribute('webkitdirectory', picker.dataset.kind === 'folder');
      picker.dataset.open = 'true';
      toggleMenu(false);
      picker.click();
    };
  });
  picker.addEventListener('cancel', () => delete picker.dataset.open);
  picker.addEventListener('change', () => {
    delete picker.dataset.open;
    const files = picker.files;
    const file = files[0];
    if (!file) return;
    const path = window.sakhi?.pathForFile?.(file) || window.sakhi?.file?.pathFor?.(file) || '';
    if (picker.dataset.kind === 'folder') {
      const [name, ...below] = file.webkitRelativePath.split('/');
      const suffix = '/' + below.join('/');
      addAttachment({ kind: 'folder', name, count: files.length,
        path: path.replaceAll('\\', '/').endsWith(suffix) ? path.slice(0, -suffix.length) : '',
        size: [...files].reduce((total, entry) => total + entry.size, 0) });
    } else {
      const image = isSupportedImage(file.type);
      if (picker.dataset.kind === 'image' && !image) showStatus('Choose a JPEG, PNG, WebP or GIF image.');
      else if (image && file.size > 30_000_000) showStatus('Choose an image under 30 MB.');
      else addAttachment({ kind: image ? 'image' : 'file', name: file.name, file, path, size: file.size });
    }
    picker.value = '';
  });
  panel.querySelector('#chat-add-link').onclick = () => {
    linkForm.hidden = false;
    linkForm.querySelector('input').focus();
  };
  linkForm.onsubmit = event => {
    event.preventDefault();
    const input = linkForm.querySelector('input');
    let url;
    try { url = new URL(input.value); } catch {}
    if (!url || !['http:', 'https:'].includes(url.protocol)) return showStatus('Enter an HTTP or HTTPS link.');
    addAttachment({ kind: 'url', name: url.hostname, text: url.href });
    linkForm.reset();
    toggleMenu(false);
  };

  let pendingClarification = null;
  let pendingFiles = null;
  let chatVoiceStage = voiceAgent?.isListening?.() ? 'listening' : 'idle'; // 'idle' | 'listening' | 'transcribing' | 'speaking'
  let liveInterimText = '';

  if (threadEl) {
    attachRubberBand(threadEl);
    threadEl.addEventListener('scroll', () => {
      const nearBottom = threadEl.scrollHeight - threadEl.scrollTop - threadEl.clientHeight < 28;
      userScrolledUp = !nearBottom;
      const jumpBtn = containerEl.querySelector('#chat-jump-btn');
      if (jumpBtn) jumpBtn.classList.toggle('visible', userScrolledUp);
    });
  }

  containerEl.querySelector('#chat-jump-btn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    userScrolledUp = false;
    if (threadEl) threadEl.scrollTop = threadEl.scrollHeight;
    e.currentTarget.classList.remove('visible');
  });

  const refreshModelPillLabel = () => {
    const labelEl = panel.querySelector('#chat-model-pill-label');
    if (labelEl) labelEl.textContent = activeModelBadgeText();
  };

  // Fetch AI provider status & keep synchronized across windows
  if (window.sakhi?.ai?.getConfig) {
    window.sakhi.ai.getConfig().then(cfg => {
      aiConfigSnapshot = cfg;
      refreshModelPillLabel();
      if (!cfg?.hasAnyProvider && messages.length === 0) {
        updateThreadDOM();
      }
    }).catch(() => {});
  }
  unsubscribeConfig?.();
  unsubscribeConfig = window.sakhi?.ai?.onConfigChanged?.((cfg) => {
    if (!cfg) return;
    aiConfigSnapshot = cfg;
    selectedChatModel = null;
    refreshModelPillLabel();
    if (messages.length === 0) updateThreadDOM();
  });

  // Model selector pill opens the screen-wide provider & API-key popup
  panel.querySelector('#chat-model-toggle-btn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleMenu(false);
    openModelSelectionPopup({
      provider: selectedChatModel?.provider || aiConfigSnapshot?.selectedProvider || 'openrouter',
    });
  });

  // Top orb mascot wakes / opens Sakhi Dynamic Island
  panel.querySelector('#chat-orb-wake-btn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (onOpenIsland) onOpenIsland();
    else window.sakhi?.floating?.wake?.();
  });

  const micBtn = containerEl.querySelector('#chat-mic-btn');
  const liveBtn = containerEl.querySelector('#chat-live-btn');
  const composer = containerEl.querySelector('.chat-composer-row');
  const syncVoiceUI = (stage = chatVoiceStage, { interim = undefined, level = 0 } = {}) => {
    chatVoiceStage = stage;
    const isLive = Boolean(voiceAgent?.isLive?.() ?? voiceAgent?.isContinuous?.());
    if (typeof interim === 'string') liveInterimText = interim;
    else if (stage !== 'listening' && stage !== 'transcribing') liveInterimText = '';

    messageForm.hidden = isLive;
    if (liveControls) {
      liveControls.hidden = !isLive;
      liveControls.style.setProperty('--chat-voice-level', String(Math.max(0, Math.min(1, level || 0))));
    }
    if (liveBtn) {
      liveBtn.classList.toggle('is-active', isLive);
      liveBtn.setAttribute('aria-pressed', String(isLive));
    }
    for (const btn of [micBtn, liveMicBtn].filter(Boolean)) {
      btn.dataset.state = ({ listening: 'recording', transcribing: 'processing' })[stage] || stage;
      btn.disabled = stage === 'transcribing';
      btn.classList.toggle('is-listening', stage === 'listening');
      btn.classList.toggle('is-transcribing', stage === 'transcribing');
      btn.classList.toggle('is-speaking', stage === 'speaking');
      btn.classList.toggle('is-paused', isLive && stage === 'idle');
      btn.setAttribute('aria-pressed', String(stage !== 'idle'));
      btn.title =
        stage === 'listening' ? (isLive ? 'Listening… click to pause or speak' : 'Listening… click to send/stop')
        : stage === 'transcribing' ? 'Transcribing…'
        : stage === 'speaking' ? 'Speaking… click or speak to interrupt'
        : (isLive ? 'Paused — click mic to resume listening' : 'Voice (Alt+V)');
    }
    if (composer) {
      composer.classList.toggle('is-voice-active', stage !== 'idle' || isLive);
      composer.style.setProperty('--chat-voice-level', String(Math.max(0, Math.min(1, level || 0))));
    }
    if (inputEl && stage === 'listening') {
      inputEl.placeholder = liveInterimText ? `“${liveInterimText}”` : 'Listening…';
    } else if (inputEl && stage === 'transcribing') {
      inputEl.placeholder = 'Understanding…';
    } else if (inputEl && stage === 'speaking') {
      inputEl.placeholder = 'Speaking…';
    } else if (inputEl) {
      inputEl.placeholder = sideWindow ? 'Ask Sakhi…' : 'Ask Sakhi anything…';
    }
    // Live interactive right-hand user speech bubble in Live mode
    let previewRow = threadEl?.querySelector('#chat-live-user-preview');
    if (isLive && liveInterimText.trim()) {
      panel.classList.remove('is-empty');
      if (!previewRow && threadEl) {
        previewRow = document.createElement('div');
        previewRow.id = 'chat-live-user-preview';
        previewRow.className = 'msg-row user is-live-interim';
        previewRow.innerHTML = '<div class="msg-bubble-user" aria-live="polite"></div>';
        threadEl.appendChild(previewRow);
      }
      const bubble = previewRow?.querySelector('.msg-bubble-user');
      if (bubble) bubble.textContent = liveInterimText;
      if (threadEl && !userScrolledUp) threadEl.scrollTop = threadEl.scrollHeight;
    } else if (previewRow) {
      previewRow.remove();
    }
  };

  if (voiceAgent?.setHandlers) {
    voiceAgent.setHandlers({
      onError: message => {
        if (micBtn) micBtn.dataset.state = 'error';
        if (liveMicBtn) liveMicBtn.dataset.state = 'error';
        showStatus(message);
      },
      onState: (st) => syncVoiceUI(st || 'idle'),
      onInterim: (txt) => syncVoiceUI('listening', { interim: txt }),
      onLevel: (m) => syncVoiceUI(chatVoiceStage, { level: m?.rms || 0 }),
      onSpeaking: (speaking) => {
        if (speaking) syncVoiceUI('speaking');
        else if (voiceAgent?.isLive?.() && !voiceAgent?.isListening?.()) syncVoiceUI('listening');
        else if (!voiceAgent?.isListening?.()) syncVoiceUI('idle');
      },
      onBargeIn: () => {
        if (activeAssistant) activeAssistant.speechInterrupted = true;
        voiceAgent?.stopSpeech?.();
        syncVoiceUI('listening', { interim: '' });
      },
      onFinalTranscript: (transcript, meta = {}) => {
        liveInterimText = '';
        syncVoiceUI(voiceAgent?.isLive?.() ? 'listening' : 'idle');
        if (transcript) {
          if (micBtn) micBtn.dataset.state = 'success';
          const options = { fromVoice: true, utteranceId: meta.utteranceId || '' };
          if (activeStream) {
            if (/^(?:stop|cancel|never mind)[.!?\s]*$/i.test(transcript.trim())) {
              stopChatTurn();
              updateSendButtonState(false);
              updateThreadDOM();
            } else {
              queuedVoiceMessage = { transcript, options };
            }
            return;
          }
          void sendMessage(transcript, options);
        }
      }
    });
  }

  micBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (chatVoiceStage === 'transcribing') return;
    showStatus('');
    closeChatTranscript();
    voiceAgent?.toggle?.();
  });
  liveMicBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (chatVoiceStage === 'transcribing') return;
    showStatus('');
    closeChatTranscript();
    if (voiceAgent?.toggleLiveMic) voiceAgent.toggleLiveMic();
    else voiceAgent?.toggle?.();
    syncVoiceUI(chatVoiceStage);
  });
  liveCloseBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    showStatus('');
    toggleMenu(false);
    closeChatTranscript();
    liveInterimText = '';
    voiceAgent?.stopSpeech?.();
    voiceAgent?.disableContinuous?.();
    syncVoiceUI('idle', { interim: '' });
    if (messages.length === 0) updateThreadDOM();
  });
  liveBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    showStatus('');
    closeChatTranscript();
    if (voiceAgent?.toggleLive) {
      voiceAgent.toggleLive();
    } else {
      voiceAgent?.toggle?.();
    }
    syncVoiceUI(voiceAgent?.isListening?.() ? 'listening' : chatVoiceStage);
  });
  panel.addEventListener('keydown', event => {
    if (event.altKey && !event.ctrlKey && !event.shiftKey && !event.metaKey && event.code === 'KeyV') {
      event.preventDefault();
      if (!event.repeat) micBtn?.click();
    }
  });


  // Eye screen toggle (off by default)
  const eyeBtn = containerEl.querySelector('#chip-screen-toggle');
  if (eyeBtn) {
    eyeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      chatState.attachScreen = !chatState.attachScreen;
      saveChatState({ attachScreen: chatState.attachScreen });
      eyeBtn.classList.toggle('active', chatState.attachScreen);
      eyeBtn.setAttribute('aria-pressed', String(chatState.attachScreen));
      renderAttachments();
      toggleMenu(false);
      if (!messageForm.hidden) inputEl?.focus({ preventScroll: true });
    });
  }

  function updateSendButtonState(generating) {
    const btn = containerEl.querySelector('#chat-send-btn');
    if (!btn) return;
    stopResponse.hidden = !generating;
    btn.classList.toggle('is-stop', generating);
    btn.setAttribute('aria-label', generating ? 'Stop generating' : 'Send message');
    btn.innerHTML = generating ? icon('square', { size: 13 }) : icon('arrow-up', { size: 16 });
  }

  function syncLiveReplyOrb() {
    const host = threadEl?.querySelector('[data-live-reply-orb]');
    if (renderLiveReplyOrb) renderLiveReplyOrb(host);
    else if (host && !loadLiveReplyOrb) {
      loadLiveReplyOrb = import('./reply-orb.tsx').then(({ createWidgetReplyOrb }) => {
        renderLiveReplyOrb = createWidgetReplyOrb();
        renderLiveReplyOrb(threadEl?.querySelector('[data-live-reply-orb]'));
      }).catch(() => { loadLiveReplyOrb = null; });
    }
  }

  function updateThreadDOM() {
    if (!threadEl) return;
    const isGenerating = currentPhase === 'reading' || currentPhase === 'searching' || currentPhase === 'analyzing' || currentPhase === 'debugging' || currentPhase === 'executing' || currentPhase === 'thinking' || currentPhase === 'responding';
    const hasVisibleAssistantText = messages.some((m, i) => i === messages.length - 1 && m.role === 'assistant' && m.streaming && Boolean(String(m.text || '').trim()));
    const showConnectCard = aiConfigSnapshot && !aiConfigSnapshot.hasAnyProvider && messages.length === 0;
    panel.classList.toggle('is-empty', messages.length === 0 && !showConnectCard);
    const clarifyHtml = pendingClarification?.choices?.length ? `
      <div class="vb-profile-list vb-profile-list--linear chat-inline-card" role="group" aria-label="${escapeAttr(pendingClarification.question || 'Choose an option')}">
        ${pendingClarification.choices.map((ch, idx) => {
          const base = (window.__SAKHI_API_BASE__ || API_BASE || 'http://127.0.0.1:3007').replace(/\/$/, '');
          const pic = typeof ch.image === 'string' && ch.image.startsWith('/api/browser-profiles/') ? `${base}${ch.image}` : '';
          return `
          <button type="button" class="vb-profile glass-btn" data-chat-choice="${idx + 1}">
            <span class="vb-profile-num">${idx + 1}</span>
            ${pic ? `<img class="vb-profile-avatar" src="${escapeAttr(pic)}" alt="" />` : ''}
            <span class="vb-profile-meta">
              <span class="vb-profile-name">${escapeHtml(ch.label || 'Option')}</span>
              ${ch.detail ? `<span class="vb-profile-detail">${escapeHtml(ch.detail)}</span>` : ''}
            </span>
          </button>`;
        }).join('')}
      </div>` : '';
    const filesHtml = pendingFiles?.length ? `
      <div class="chat-files-card glass-surface">
        ${pendingFiles.slice(0, 6).map((f, idx) => `
          <div class="chat-file-row">
            <div class="chat-file-meta">
              <div class="chat-file-name">${escapeHtml(f.name || f.path || 'File')}</div>
              <div class="chat-file-path">${escapeHtml(f.location || f.path || '')}</div>
            </div>
            <div class="chat-file-btns">
              <button type="button" class="glass-btn chat-err-btn" data-open-file-idx="${idx}">Open</button>
              <button type="button" class="glass-btn chat-err-btn" data-show-file-idx="${idx}">Folder</button>
            </div>
          </div>`).join('')}
      </div>` : '';
    const permHtml = pendingPermission ? `
      <div class="vb-permission-card glass-inset" role="group" aria-label="Action approval" data-perm-id="${escapeAttr(pendingPermission.id)}">
        <div class="vb-perm-text">${escapeHtml(pendingPermission.detail || pendingPermission.title || 'Allow Sakhi to run this action?')}</div>
        <div class="vb-perm-btns">
          <button type="button" class="vb-perm-btn is-allow" data-perm-act="allow">Allow Once</button>
          ${pendingPermission.rememberable === false ? '' : '<button type="button" class="vb-perm-btn" data-perm-act="always">Always</button>'}
          <button type="button" class="vb-perm-btn is-deny" data-perm-act="deny">Deny</button>
        </div>
      </div>` : '';
    threadEl.innerHTML = showConnectCard
      ? renderConnectCard() + permHtml
      : (messages.length === 0 ? renderGreeting() : messages.map((m, i) => renderMessage(m, i)).join('')) +
        (Boolean(voiceAgent?.isLive?.() ?? voiceAgent?.isContinuous?.()) && liveInterimText.trim()
          ? `<div id="chat-live-user-preview" class="msg-row user is-live-interim"><div class="msg-bubble-user" aria-live="polite">${escapeHtml(liveInterimText)}</div></div>`
          : '') +
        (isGenerating && !hasVisibleAssistantText ? renderThinkingPill(currentPhase) : '') +
        clarifyHtml +
        filesHtml +
        permHtml;

    syncLiveReplyOrb();
    bindThreadInteractions();
    if (!userScrolledUp) {
      threadEl.scrollTop = threadEl.scrollHeight;
    }
  }

  function bindThreadInteractions() {
    threadEl?.querySelector('#chat-quote-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      quoteIndex = (quoteIndex + 1) % CHAT_QUOTES.length;
      updateThreadDOM();
    });

    threadEl?.querySelectorAll('[data-chat-choice]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const num = btn.getAttribute('data-chat-choice');
        if (num) void sendMessage(num, { fromVoice: Boolean(voiceAgent?.isContinuous?.()) });
      });
    });

    threadEl?.querySelectorAll('[data-open-file-idx]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const f = pendingFiles?.[Number(btn.getAttribute('data-open-file-idx'))];
        const p = f?.location || f?.path;
        if (p) void window.sakhi?.files?.openFile?.(p);
      });
    });

    threadEl?.querySelectorAll('[data-show-file-idx]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const f = pendingFiles?.[Number(btn.getAttribute('data-show-file-idx'))];
        const p = f?.location || f?.path;
        if (p) void window.sakhi?.files?.showInFolder?.(p);
      });
    });

    threadEl?.querySelectorAll('[data-perm-act]').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const act = btn.getAttribute('data-perm-act');
        const id = pendingPermission?.id || btn.closest('[data-perm-id]')?.getAttribute('data-perm-id') || '';
        btn.disabled = true;
        try {
          const result = await window.sakhi?.ai?.answerPermission?.({ id, granted: act !== 'deny', remember: act === 'always' });
          if (!result?.ok) throw new Error(result?.error || 'The approval could not be submitted.');
          if (pendingPermission?.id === id) {
            pendingPermission = null;
            updateThreadDOM();
          }
        } catch (err) {
          window.sakhiShowToast?.('Permission', err?.message || 'The approval could not be submitted.');
        } finally {
          btn.disabled = false;
        }
      });
    });

    threadEl?.querySelectorAll('.prompt-suggestion').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const prompt = btn.getAttribute('data-prompt');
        if (prompt) sendMessage(prompt);
      });
    });

    threadEl?.querySelectorAll('.copy-circle-ocr').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const idx = Number(btn.getAttribute('data-ocr-idx'));
        const txt = String(messages[idx]?.circleOcrText || '').trim();
        if (!txt) return;
        navigator.clipboard?.writeText?.(txt);
        btn.innerHTML = `${icon('check', { size: 10 })} Copied`;
      });
    });

    for (const button of threadEl.querySelectorAll('[data-read-image]')) {
      button.onclick = async () => {
        const message = messages[Number(button.dataset.imageMsg)];
        const index = Number(button.dataset.readImage);
        const source = safeImageSource(index === -1 ? message?.circlePreview : message?.imagePreviews?.[index]?.source);
        if (!source) return;
        const results = message.imageRead ??= {};
        if (results[index]?.pending) return;
        results[index] = { pending: true };
        updateThreadDOM();
        try {
          const result = index === -1 && message.circleOcrText
            ? { text: message.circleOcrText }
            : await window.sakhi.ocr.image(source);
          results[index] = result?.text?.trim() ? { text: result.text } : { note: result?.error || 'No readable text found.' };
        } catch {
          results[index] = { note: 'Could not read the image locally.' };
        }
        const keepFocus = threadEl.contains(document.activeElement) || document.activeElement === document.body;
        updateThreadDOM();
        if (keepFocus) threadEl.querySelector(`[data-image-msg="${Number(button.dataset.imageMsg)}"][data-read-image="${index}"]`)?.focus({ preventScroll: true });
      };
    }

    const rowOf = btn => btn.closest('[data-msg-idx]');
    const messageOf = btn => messages[Number(rowOf(btn).dataset.msgIdx)];
    const copyText = text => window.sakhi?.sys?.copyText
      ? window.sakhi.sys.copyText(text) : navigator.clipboard.writeText(text);
    for (const button of threadEl.querySelectorAll('[data-copy-image-text], [data-explain-image]')) {
      button.onclick = () => {
        const message = messages[Number(button.dataset.imageMsg)];
        const index = Number(button.dataset.copyImageText ?? button.dataset.explainImage);
        if (button.hasAttribute('data-copy-image-text')) {
          const text = message?.imageRead?.[index]?.text;
          if (text) void copyText(text).then(() => { button.textContent = 'Copied'; }).catch(() => showStatus('Could not copy the text.'));
          return;
        }
        const image = index === -1 ? { source: message?.circlePreview, name: 'Circled screen' } : message?.imagePreviews?.[index];
        if (image?.source) {
          void sendMessage('Explain this image', { sourceImages: [image] });
        }
      };
    }

    threadEl?.querySelectorAll('.copy-msg').forEach(btn => {
      btn.onclick = async () => {
        try {
          await copyText(messageOf(btn).text);
          btn.innerHTML = icon('check', { size: 16 });
          showStatus('Copied to clipboard');
        } catch { showStatus('Could not copy to the clipboard'); }
      };
    });
    threadEl?.querySelectorAll('.edit-msg').forEach(btn => {
      btn.onclick = () => {
        if (preparingTurn || activeStream) return;
        const row = rowOf(btn);
        const msg = messageOf(btn);
        const bubble = row.querySelector('.msg-bubble-user');
        const actions = row.querySelector('.msg-actions-row');
        actions.hidden = true;
        bubble.innerHTML = '<form class="msg-editor"><textarea class="glass-inset" aria-label="Edit your message" required></textarea><div><button type="button">Cancel</button><button type="submit">Save and resend</button></div></form>';
        const form = bubble.firstElementChild;
        const field = form.querySelector('textarea');
        field.value = msg.text;
        field.focus();
        const cancel = () => {
          bubble.textContent = msg.text;
          actions.hidden = false;
          btn.focus();
        };
        form.querySelector('button').onclick = cancel;
        field.onkeydown = e => {
          if (e.key === 'Escape') { e.stopPropagation(); cancel(); }
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) form.requestSubmit();
        };
        form.onsubmit = e => {
          e.preventDefault();
          if (!field.value.trim() || activeStream || preparingTurn) return;
          void sendMessage(field.value.trim(), { revision: msg, retryAttachments: msg.attachments || [], sourceImages: msg.sourceImages,
            documentText: msg.documentText, circle: msg.cropBounds
              ? { cropBounds: msg.cropBounds, preview: msg.circlePreview, ocrText: msg.circleOcrText } : null });
        };
      };
    });
    threadEl?.querySelectorAll('.speak-msg').forEach(btn => {
      btn.onclick = () => {
        voiceAgent?.stopSpeech?.();
        void transcriptPlayer.open(messageOf(btn).text);
      };
    });
    threadEl?.querySelectorAll('.share-msg').forEach(btn => {
      btn.onclick = async () => {
        const text = messageOf(btn).text;
        if (typeof navigator.share === 'function') {
          try {
            await navigator.share({ title: 'Sakhi', text });
            showStatus('Response shared');
            return;
          } catch (error) {
            if (error.name === 'AbortError') return;
          }
        }
        try {
          await copyText(text);
          showStatus('Response copied for sharing');
        } catch { showStatus('Could not share this response'); }
      };
    });

    threadEl?.querySelectorAll('[data-retry-idx]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const idx = Number(btn.getAttribute('data-retry-idx'));
        if (activeStream || preparingTurn) return;
        // Find preceding user message
        for (let i = idx - 1; i >= 0; i--) {
          if (messages[i]?.role === 'user') {
            const { text: retryText, attachments: retryAttachments, sourceImages, cropBounds, circlePreview, circleOcrText } = messages[i];
            const circle = cropBounds ? { cropBounds, preview: circlePreview, ocrText: circleOcrText } : null;
            void sendMessage(retryText, { retryAttachments, sourceImages, circle });
            return;
          }
        }
      });
    });

    threadEl?.querySelectorAll('[data-open-settings]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (sideWindow || !onOpenSettings) {
          openModelSelectionPopup({ provider: aiConfigSnapshot?.selectedProvider || 'openrouter' });
        } else {
          setSettingsSection('ai');
          onOpenSettings();
        }
      });
    });

    threadEl?.querySelectorAll('.code-copy-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const code = btn.closest('.code-block-wrap')?.querySelector('code')?.textContent || '';
        navigator.clipboard?.writeText?.(code);
        btn.textContent = 'Copied';
      });
    });

    // Connect card interactions
    let selectedConnectProv = 'anthropic';
    threadEl?.querySelectorAll('.connect-chip').forEach(chip => {
      chip.addEventListener('click', (e) => {
        e.stopPropagation();
        selectedConnectProv = chip.getAttribute('data-prov') || 'anthropic';
        threadEl.querySelectorAll('.connect-chip').forEach(c => c.classList.remove('active'));
        chip.classList.add('active');
        const keyInput = threadEl.querySelector('#connect-key-input');
        if (keyInput) {
          keyInput.style.display = selectedConnectProv === 'ollama' ? 'none' : 'block';
        }
      });
    });

    threadEl?.querySelector('#connect-test-save-btn')?.addEventListener('click', async (e) => {
      e.stopPropagation();
      const keyInput = threadEl.querySelector('#connect-key-input');
      const statusEl = threadEl.querySelector('#connect-status');
      const apiKey = keyInput?.value?.trim() || '';
      if (selectedConnectProv !== 'ollama' && !apiKey) {
        if (statusEl) statusEl.textContent = 'Please enter an API key.';
        return;
      }
      if (statusEl) statusEl.textContent = 'Testing connection…';
      try {
        const res = await window.sakhi?.ai?.testConnection?.({ provider: selectedConnectProv, apiKey });
        if (res?.ok) {
          aiConfigSnapshot = await window.sakhi.ai.setConfig({ provider: selectedConnectProv, apiKey, select: true });
          updateThreadDOM();
          openComposer();
        } else {
          if (statusEl) statusEl.textContent = res?.message || 'Connection failed.';
        }
      } catch (err) {
        if (statusEl) statusEl.textContent = err?.message || 'Connection failed.';
      }
    });
  }

  async function sendMessage(explicitText, { fromVoice = false, utteranceId = '', circle = null, retryAttachments, documentText = '', revision = null, screenTool = false, sourceImages } = {}) {
    if (preparingTurn || activeStream) return;
    closeChatTranscript();
    if (!revision && !screenTool && !sourceImages) circle ??= selectedCircle;
    const inputText = (explicitText ?? inputEl?.value ?? '').trim();
    if (!circle && !revision && !retryAttachments && !attachments.length &&
      /^(?:(?:please\s+)?(?:give|show|write|provide)\s+(?:me\s+)?(?:the\s+)?(?:code|solution|answer)\s+)?in\s+[\w+#.-]+[.!?]?$/i.test(inputText)) {
      const previous = messages.findLast(message => message.role === 'user');
      if (previous?.cropBounds) circle = { cropBounds: previous.cropBounds, preview: previous.circlePreview, ocrText: previous.circleOcrText };
    }
    const items = circle || screenTool || sourceImages ? [] : retryAttachments || [...attachments];
    const q = inputText || (circle ? 'What is in this circled part of my screen?' : items.length ? 'Tell me about the attachments.' : '');
    if (!q) return;
    const quickAsk = Boolean(containerEl.closest('.is-quick-ask'));
    if (quickAsk) containerEl.dispatchEvent(new Event('sakhi-quick-submit', { bubbles:true }));
    if (circle && circle === selectedCircle) { selectedCircle = null; showStatus(''); renderAttachments(); }
    const preparation = preparingTurn = {};
    updateSendButtonState(true);
    let attachmentContext = documentText ? { attachmentText: documentText } : {};
    let imagePreviews = sourceImages || [];
    if (items.length) {
      try {
        const attachmentText = await describeAttachments(items);
        imagePreviews = await Promise.all(items.filter(item => item.kind === 'image').map(async item => ({
          name: item.name, source: await prepareImage(item.file),
        })));
        attachmentContext = { attachmentText };
      } catch (error) {
        if (preparingTurn === preparation) {
          preparingTurn = null;
          updateSendButtonState(false);
          showStatus(error?.message || 'Could not read an attachment. Remove it and try again.');
        }
        return;
      }
      if (preparingTurn !== preparation) return;
      if (!retryAttachments) {
        for (const item of items) {
          const index = attachments.indexOf(item);
          if (index !== -1) attachments.splice(index, 1);
        }
        renderAttachments();
      }
    }
    if (revision) {
      const index = messages.indexOf(revision);
      if (index < 0) { preparingTurn = null; updateSendButtonState(false); return; }
      messages.splice(index);
      branchOnNextRequest = true;
    }
    if (inputEl && !explicitText) inputEl.value = '';
    if (!fromVoice) voiceAgent?.disableContinuous?.();

    let paintFrame = 0;
    const speakBack = Boolean(fromVoice || voiceAgent?.isContinuous?.());

    // Answer a bare wake without taking a model turn.
    if (!circle && !imagePreviews.length && !items.length && /^(?:(?:hey|ok|okay|hi|hello|yo)\s+)?sakh?i[,.!?\s]*$/i.test(q)) {
      preparingTurn = null;
      updateSendButtonState(false);
      const reply = nextWakeGreeting();
      messages.push({ role: 'user', text: q, usedScreen: false });
      messages.push({ role: 'assistant', text: reply, streaming: false });
      currentPhase = 'idle';
      updateThreadDOM();
      if (speakBack) {
        if (voiceAgent?.beginTurnSpeech) {
          voiceAgent.beginTurnSpeech(q, reply);
          voiceAgent.finishSpeech?.(reply, reply);
        } else {
          voiceAgent?.speak?.(reply);
        }
      }
      return;
    }

    const readImage = (imagePreviews.length || circle) && readsImage(q);
    const readScreen = !imagePreviews.length && readsScreen(q);
    const foregroundQuestion = !screenTool && !circle && !items.length && !imagePreviews.length && !pendingClarification && asksAboutForeground(q);
    const screenQuestion = !imagePreviews.length && !items.length && asksAboutScreen(q);
    if (!fromVoice && !circle && !items.length && !imagePreviews.length && !readScreen && !screenQuestion && !foregroundQuestion && voiceAgent?.tryFastIntent) {
      const fast = await voiceAgent.tryFastIntent(q).catch(() => null);
      if (preparingTurn !== preparation) return;
      if (fast?.handled) {
        preparingTurn = null;
        updateSendButtonState(false);
        messages.push({ role: 'user', text: q, usedScreen: false });
        messages.push({ role: 'assistant', text: fast.reply || 'Done.', streaming: false });
        currentPhase = 'idle';
        updateThreadDOM();
        if (speakBack && fast.reply) {
          voiceAgent.beginTurnSpeech?.(q);
          voiceAgent.pushSpeechDelta?.(fast.reply);
          voiceAgent.finishSpeech?.(fast.reply, fast.reply);
        }
        return;
      }
    }

    preparingTurn = null;
    const hasCircle = Boolean(circle?.cropBounds);
    const answeringQuestion = Boolean(pendingClarification);
    const folderAction = /\b(?:organi[sz]e|structure|restructure|sort|tidy|arrange|declutter|clean\s+up)\b/i.test(q) &&
      /\b(?:downloads?|desktop|documents?|pictures?|videos?|music|files?|folders?)\b/i.test(q);
    const fileCommand = /^(?:(?:please|could you|can you)\s+)*(?:read\s+(?:the\s+)?file\s+|read\s+.*(?:\.| dot )\w{1,10}[.!?]*$|(?:write|append|replace)\s+(?:["“]|the (?:text|words)\b))/i.test(q);
    const windowCommand = /^(?:(?:please|could you|can you)\s+)*(?:close|quit|exit)\s+\S/i.test(q);
    const requiresDesktop = folderAction || fileCommand || windowCommand || /\borgani[sz]e\b/i.test(pendingClarification?.question || '');
    const localOnly = !hasCircle && !items.length && /^(?:(?:open|delete|recycle)\s+(?:the\s+)?file\s+\S|(?:launch|start|open)\s+(?:the\s+)?(?:app\s+)?[a-z][a-z0-9+ -]{0,59}$)/i.test(q);
    const shouldAttachScreen = Boolean(!foregroundQuestion && !readScreen && !imagePreviews.length && !answeringQuestion && !requiresDesktop && !localOnly && !hasCircle && ((revision ? revision.usedScreen : chatState.attachScreen) || screenQuestion));

    messages.push({
      role: 'user',
      text: q,
      attachments: items,
      imagePreviews: sourceImages ? [] : imagePreviews,
      sourceImages,
      documentText,
      usedScreen: shouldAttachScreen,
      usedCircle: hasCircle,
      circlePreview: circle?.preview || '',
      circleOcrText: circle?.ocrText || '',
      cropBounds: circle?.cropBounds || null,
    });
    const assistantMsg = { role: 'assistant', text: '', streaming: true };
    messages.push(assistantMsg);

    if (foregroundQuestion || readImage || readScreen) {
      const readingImages = readImage && !hasCircle;
      currentPhase = 'reading';
      preparingTurn = preparation;
      activeAssistant = assistantMsg;
      updateSendButtonState(true);
      updateThreadDOM();
      const outcome = result => result?.error || result?.text?.trim() || result?.ocrText?.trim() || 'No readable text found.';
      let result;
      try {
        if (foregroundQuestion) {
          result = await window.sakhi?.foregroundApp?.() || 'I couldn’t identify an active desktop app.';
        } else if (readingImages) {
          const results = await Promise.all(imagePreviews.map(async image => outcome(await window.sakhi.ocr.image(image.source))));
          result = results.map((value, index) => results.length > 1 ? `${imagePreviews[index].name}\n${value}` : value).join('\n\n');
        } else {
          result = circle?.ocrText || outcome(await window.sakhi.actions.run('read-screen', circle?.cropBounds));
        }
      } catch (error) { result = error?.message || 'Local reading failed.'; }
      if (preparingTurn !== preparation) return;
      preparingTurn = null;
      activeAssistant = null;
      assistantMsg.text = result;
      assistantMsg.localReading = foregroundQuestion ? 'Active app' : readingImages ? 'Image text' : hasCircle ? 'Selected screen text' : 'Screen text';
      assistantMsg.streaming = false;
      currentPhase = 'idle';
      updateSendButtonState(false);
      updateThreadDOM();
      if (speakBack) voiceAgent?.speak?.(result, { preferLocalVoice: true });
      return;
    }

    currentPhase = (shouldAttachScreen || hasCircle) ? 'reading' : 'thinking';
    userScrolledUp = false;
    pendingPermission = null;
    pendingClarification = null;
    pendingFiles = null;
    updateSendButtonState(true);
    updateThreadDOM();

    if (speakBack) {
      voiceAgent?.beginTurnSpeech?.(q);
    }

    const history = messages
      .slice(0, -2)
      .filter(m => !m.error && m.text)
      .slice(-10)
      .map(m => ({ role: m.role, content: m.text }));

    if (!window.sakhi?.ai?.ask) {
      if (speakBack) voiceAgent?.stopSpeech?.();
      assistantMsg.streaming = false;
      assistantMsg.error = { code: 'NO_BRIDGE', message: 'AI bridge is unavailable in this environment.' };
      currentPhase = 'idle';
      updateSendButtonState(false);
      updateThreadDOM();
      return;
    }

    const sendQueuedVoice = () => {
      const queued = queuedVoiceMessage;
      queuedVoiceMessage = null;
      if (queued && containerEl.isConnected) void sendMessage(queued.transcript, queued.options);
    };
    const handleError = err => {
      if (!assistantMsg.streaming) return;
      pendingPermission = null;
      if (speakBack) voiceAgent?.stopSpeech?.();
      assistantMsg.streaming = false;
      if (err?.code !== 'CANCELLED') {
        assistantMsg.error = { code: err?.code || 'PROVIDER_ERROR', message: err?.message || 'Failed to respond.' };
      } else if (!assistantMsg.text) {
        messages = messages.filter(message => message !== assistantMsg);
      }
      currentPhase = 'idle';
      activeStream = null;
      activeAssistant = null;
      updateSendButtonState(false);
      updateThreadDOM();
      sendQueuedVoice();
    };
    try {
      const selProv = selectedChatModel?.provider || aiConfigSnapshot?.selectedProvider || '';
      const selMod = selectedChatModel?.model || (selProv ? aiConfigSnapshot?.providers?.[selProv]?.model : '') || '';
      activeStream = window.sakhi.ai.ask({
        text: q,
        history,
        mode: speakBack ? 'voice' : 'chat',
        ...(branchOnNextRequest ? { branchHistory: history } : {}),
        ...(utteranceId ? { utteranceId } : {}),
        context: hasCircle
          ? { attachScreen: false, cropBounds: circle.cropBounds, ocrText: circle.ocrText || '' }
          : { attachScreen: shouldAttachScreen, screenQuestion, localOnly, requiresDesktop, answeringQuestion, ...attachmentContext,
              ...(imagePreviews.length ? { visualExplanation: true, images: imagePreviews.map(image => imagePayload(image.source)) } : {}) },
        ...(selProv ? { provider: selProv, ...(selMod ? { model: selMod } : {}) } : {})
      });
      activeAssistant = assistantMsg;
    } catch (error) {
      handleError(error);
      return;
    }

    let streamedVoiceText = '';
    activeStream
      .onPhase((phase, detail) => {
        if (phase === 'fallback') showStatus('Using local model' + (detail?.model ? ' · ' + detail.model : ''));
        if (!assistantMsg.streaming) return;
        if (phase === 'reading' || phase === 'searching' || phase === 'analyzing' || phase === 'debugging' || phase === 'executing' || phase === 'thinking' || phase === 'responding') {
          currentPhase = phase;
          updateThreadDOM();
        }
      })
      .onPermission?.((perm) => {
        if (!assistantMsg.streaming) return;
        pendingPermission = perm;
        updateThreadDOM();
      });
    activeStream
      .onToken((token) => {
        if (!assistantMsg.streaming) return;
        currentPhase = 'responding';
        assistantMsg.text += token;
        if (speakBack && token && !assistantMsg.speechInterrupted) {
          streamedVoiceText += token;
          voiceAgent?.pushSpeechDelta?.(token);
        }
        if (paintFrame) return;
        paintFrame = requestAnimationFrame(() => {
          paintFrame = 0;
          if (!assistantMsg.streaming || !threadEl?.isConnected) return;
          const lastEl = threadEl.querySelector('.msg-row.is-streaming .msg-text-assistant');
          if (!lastEl) return updateThreadDOM();
          lastEl.innerHTML = formatMarkdown(assistantMsg.text) + '<span class="stream-caret"></span>';
          if (!userScrolledUp) threadEl.scrollTop = threadEl.scrollHeight;
        });
      })
      .onDone((finalText, meta) => {
        if (!assistantMsg.streaming) return;
        pendingPermission = null;
        if (meta?.clarification?.question) pendingClarification = meta.clarification;
        if (Array.isArray(meta?.files) && meta.files.length) pendingFiles = meta.files;
        branchOnNextRequest = branchOnNextRequest && Boolean(meta?.localIntent);
        assistantMsg.text = finalText || assistantMsg.text || pendingClarification?.spoken || pendingClarification?.question || '';
        assistantMsg.streaming = false;
        currentPhase = 'idle';
        activeStream = null;
        activeAssistant = null;
        if (speakBack && !assistantMsg.speechInterrupted) {
          voiceAgent?.finishSpeech?.(assistantMsg.text, streamedVoiceText);
        }
        updateSendButtonState(false);
        updateThreadDOM();
        sendQueuedVoice();
      })
      .onError(handleError);
  }

  messageForm.addEventListener('submit', e => {
    e.preventDefault();
    e.stopPropagation();
    voiceAgent?.stopSpeech?.();
    if (activeStream || preparingTurn) {
      stopChatTurn();
      updateSendButtonState(false);
      updateThreadDOM();
      return;
    }
    if (!inputEl?.value.trim() && !attachments.length && !selectedCircle) return;
    void sendMessage();
  });
  messageForm.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    toggleMenu(false);
    inputEl.blur();
  });

  inputEl?.addEventListener('pointerdown', event => {
    event.stopPropagation();
    if (!sideWindow) window.sakhi?.win?.focus?.();
  });

  containerEl.addEventListener('sakhi-document-question', e => {
    if (activeStream || preparingTurn) { showStatus('Finish the current reply before analyzing this file.'); return; }
    void sendMessage(e.detail.prompt, {documentText:e.detail.text});
  });
  containerEl.addEventListener('sakhi-chat-prefill', e => {
    const txt = String(e.detail?.text || '').trim();
    if (!txt) return;
    if (e.detail?.autoSubmit && !activeStream && !preparingTurn) {
      void sendMessage(txt);
    } else if (inputEl) {
      inputEl.value = txt;
      inputEl.focus({ preventScroll: true });
    }
  });
  if (inputEl && sideWindow) inputEl.placeholder = 'Ask Sakhi…';
  renderAttachments();
  bindThreadInteractions();

  if (pendingCircleTurn) {
    const circleTurn = pendingCircleTurn;
    pendingCircleTurn = null;
    void sendMessage(circleTurn.text, { circle: circleTurn, fromVoice: circleTurn.fromVoice });
  }
}

function escapeHtml(str) {
  return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
function escapeAttr(str) {
  return escapeHtml(str).replace(/"/g, '&quot;');
}
