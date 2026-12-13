// src/widget/float-window.js — Float Window Controller: Orb, Toast, Compact Chat (Prompt v5 Section 4 & 5)
import { icon } from '../shared/icons.js';
import { renderPixelFace } from '../shared/pixel-face.js';

let currentMode = 'toast';
let toastData = null;
let dismissTimer = null;
let remainingMs = 6000;
let dismissStartTs = 0;
let isHovered = false;

export function initFloatWindow(rootEl) {
  if (!rootEl) return;

  if (window.sakhi?.floating) {
    window.sakhi.floating.onRender(({ mode, data }) => renderMode(rootEl, mode, data));
    window.sakhi.floating.ready();
    return;
  }

  // Handle mock / test initial query params
  const params = new URLSearchParams(window.location.search);
  const modeParam = params.get('type') || params.get('mode') || 'toast';
  renderMode(rootEl, modeParam, {
    text: 'Meeting notes: Reviewing liquid glass design system and Windows native helper integration.'
  });
}

export function renderMode(rootEl, mode, data) {
  currentMode = mode;
  toastData = data;
  clearTimeout(dismissTimer);

  if (mode === 'orb') {
    rootEl.innerHTML = renderOrb();
    attachOrbEvents(rootEl);
  } else if (mode === 'chat') {
    rootEl.innerHTML = renderDetachedChat(data?.prompt || '');
    attachDetachedChatEvents(rootEl);
  } else if (mode === 'notice') {
    rootEl.innerHTML = `<div class="float-toast-card" role="alert">
      <div class="toast-content">
        <div class="toast-top-row">
          <strong>${escapeHtml(data?.title || 'Sakhi')}</strong>
          <button type="button" class="toast-close-btn" aria-label="Dismiss notification">${icon('close', { size: 14 })}</button>
        </div>
        <div class="toast-snippet-text">${escapeHtml(data?.text || '')}</div>
      </div>
    </div>`;
    rootEl.querySelector('button').addEventListener('click', () => window.sakhi?.floating?.dismiss());
  } else {
    // 'toast'
    rootEl.innerHTML = renderToast(data);
    attachToastEvents(rootEl);
    startDismissTimer(rootEl);
  }
}

/**
 * Section 4: Top-Right Orb (44 x 44, r22)
 */
function renderOrb() {
  return `
    <div class="float-orb-wrap" id="float-orb" data-hit="true" role="button" tabindex="0" title="Open Sakhi Island" aria-label="Open Sakhi Island">
      <div class="float-orb-bead">
        <div class="float-orb-face">
          ${renderPixelFace(20, 'sleeping', 'pf-orb')}
        </div>
        <span class="float-orb-pill-text">Open Sakhi Island</span>
      </div>
    </div>
  `;
}

function attachOrbEvents(rootEl) {
  const orb = rootEl.querySelector('#float-orb');
  if (!orb) return;

  const openIsland = e => {
    e.preventDefault();
    e.stopPropagation();
    if (window.sakhi?.floating) {
      window.sakhi.floating.wake();
    } else if (window.ipcRenderer) {
      window.ipcRenderer.send('sakhi:app:wake');
    }
  };
  orb.addEventListener('click', openIsland);
  orb.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') openIsland(e);
  });
}

/**
 * Section 5: Ask Sakhi Copy Popup Toast (380 x 76, r28)
 */
function renderToast(data) {
  const rawText = data?.text || 'Copied text snippet';
  if (data?.cursorAsk) {
    return `
      <div class="float-cursor-ask" id="float-toast" data-hit="true" role="dialog" aria-label="Ask Sakhi about copied selection">
        <button type="button" class="cursor-ask-pill-btn" id="cursor-ask-btn" title="${escapeHtml(rawText.slice(0, 140))}">
          <span class="toast-sakhi-icon">${icon('sakhi', { size: 15, fill: 'currentColor' })}</span>
          <span class="cursor-ask-label">Ask Sakhi about that</span>
        </button>
        <button type="button" class="toast-close-btn cursor-ask-close" id="toast-close-btn" aria-label="Dismiss">
          ${icon('close', { size: 11 })}
        </button>
      </div>
    `;
  }
  const snippet = rawText.length > 42 ? rawText.slice(0, 40) + '…' : rawText;

  return `
    <div class="float-toast-card" id="float-toast" data-hit="true" role="alert">
      <!-- Ambient Wash underneath -->
      <canvas class="ambient-wash-canvas toast-ambient"></canvas>

      <div class="toast-content">
        <!-- Top Row: Snippet & Close -->
        <div class="toast-top-row">
          <div class="toast-snippet-wrap">
            <span class="toast-sakhi-icon">${icon('sakhi', { size: 14 })}</span>
            <span class="toast-snippet-text" title="${escapeHtml(rawText)}">"${escapeHtml(snippet)}"</span>
          </div>
          <button class="toast-close-btn" id="toast-close-btn" title="Dismiss">
            ${icon('close', { size: 12 })}
          </button>
        </div>

        <!-- Bottom Row: 4 Action Chips -->
        <div class="toast-actions-row">
          <button class="toast-chip" data-action="explain">
            <span>Explain</span>
          </button>
          <button class="toast-chip" data-action="summarize">
            <span>Summarize</span>
          </button>
          <button class="toast-chip" data-action="translate">
            <span>Translate</span>
          </button>
          <button class="toast-chip" data-action="reply">
            <span>Reply</span>
          </button>
        </div>
      </div>

      <!-- Bottom Rim Progress Bar (ticks down 6s) -->
      <div class="toast-progress-bar">
        <div class="toast-progress-fill" id="toast-progress-fill"></div>
      </div>
    </div>
  `;
}

function attachToastEvents(rootEl) {
  const toastCard = rootEl.querySelector('#float-toast');
  const closeBtn = rootEl.querySelector('#toast-close-btn');

  if (closeBtn) {
    closeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      dismissToast(rootEl);
    });
  }

  // Hover pauses dismiss timer
  if (toastCard) {
    toastCard.addEventListener('mouseenter', () => {
      isHovered = true;
      const fillEl = rootEl.querySelector('#toast-progress-fill');
      if (fillEl) fillEl.style.animationPlayState = 'paused';
    });
    toastCard.addEventListener('mouseleave', () => {
      isHovered = false;
      const fillEl = rootEl.querySelector('#toast-progress-fill');
      if (fillEl) fillEl.style.animationPlayState = 'running';
    });
  }

  const cursorAskBtn = rootEl.querySelector('#cursor-ask-btn');
  if (cursorAskBtn) {
    cursorAskBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const copied = String(toastData?.text || '').trim();
      const prompt = copied ? `Ask about what I just copied:\n\n"${copied}"` : '';
      if (window.sakhi?.chat?.open) {
        try {
          await window.sakhi.chat.open({ prefill: prompt, autoSubmit: false });
          window.sakhi?.floating?.dismiss?.();
          return;
        } catch {}
      }
      renderMode(rootEl, 'chat', { prompt });
      window.sakhi?.floating?.resize?.(440, 420);
    });
  }

  // Action chips
  rootEl.querySelectorAll('.toast-chip[data-action]').forEach(chip => {
    chip.addEventListener('click', (e) => {
      e.stopPropagation();
      const action = chip.getAttribute('data-action');
      const actionLabels = {
        explain: 'Explain this text in detail:',
        summarize: 'Summarize the key points of this:',
        translate: 'Translate this into English:',
        reply: 'Draft a professional reply to this:'
      };
      const prompt = `${actionLabels[action] || 'Regarding:'}\n\n"${toastData?.text || ''}"`;

      // Morph into compact chat
      renderMode(rootEl, 'chat', { prompt });
      if (window.sakhi?.floating) {
        window.sakhi.floating.resize(440, 420);
      } else if (window.ipcRenderer) {
        window.ipcRenderer.send('sakhi:float:resize', { w: 440, h: 420 });
      }
    });
  });
}

function startDismissTimer(rootEl) {
  const fillEl = rootEl.querySelector('#toast-progress-fill');
  if (fillEl) {
    fillEl.style.animation = 'none';
    void fillEl.offsetWidth; // re-trigger
    fillEl.style.animation = 'toast-progress 6s linear forwards';
  }

  clearTimeout(dismissTimer);
  dismissTimer = setTimeout(() => {
    if (!isHovered) dismissToast(rootEl);
  }, 6000);
}

function dismissToast(rootEl) {
  clearTimeout(dismissTimer);
  const card = rootEl.querySelector('#float-toast');
  if (card) {
    card.classList.add('is-dismissing');
    setTimeout(() => {
      if (window.sakhi?.floating) {
        window.sakhi.floating.dismiss();
      } else if (window.ipcRenderer) {
        window.ipcRenderer.send('sakhi:float:dismiss');
      } else {
        rootEl.innerHTML = '';
      }
    }, 250);
  }
}

/**
 * Detached Compact Chat (440 x 420 px)
 */
function renderDetachedChat(prompt = '') {
  return `
    <div class="detached-chat-card" id="detached-chat" data-hit="true" role="region">
      <!-- Top Bar -->
      <div class="detached-header">
        <span class="detached-tag">${icon('sakhi', { size: 14 })} Sakhi Assistant</span>
        <button class="toast-close-btn" id="detached-close-btn" title="Close">
          ${icon('close', { size: 12 })}
        </button>
      </div>

      <!-- Messages Body -->
      <div class="detached-messages" id="detached-messages">
        <div class="detached-msg user">
          <p>${escapeHtml(prompt)}</p>
        </div>
        <div class="detached-msg assistant" id="detached-reply">
          <p class="streaming-text">Analyzing text and preparing response…</p>
        </div>
      </div>

      <!-- Input Bar -->
      <div class="detached-input-bar">
        <input type="text" class="detached-input" id="detached-input" placeholder="Ask follow-up…" />
        <button class="clip-send-btn" id="detached-send-btn">${icon('arrow-up', { size: 16 })}</button>
      </div>
    </div>
  `;
}

function attachDetachedChatEvents(rootEl) {
  const closeBtn = rootEl.querySelector('#detached-close-btn');
  if (closeBtn) {
    closeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (window.ipcRenderer) window.ipcRenderer.send('sakhi:float:dismiss');
    });
  }

  // Simulate streaming response
  const replyEl = rootEl.querySelector('#detached-reply p');
  if (replyEl) {
    setTimeout(() => {
      const response = `Here is the analysis:\n• The text addresses key operational requirements.\n• Context and action items are well-structured.\n• All points align with current workspace guidelines.`;
      const words = response.split(' ');
      let idx = 0;
      replyEl.textContent = '';
      const interval = setInterval(() => {
        if (idx < words.length) {
          replyEl.textContent += (idx === 0 ? '' : ' ') + words[idx];
          idx++;
        } else {
          clearInterval(interval);
        }
      }, 40);
    }, 600);
  }
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
