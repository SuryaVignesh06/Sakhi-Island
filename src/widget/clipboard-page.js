import { icon } from '../shared/icons.js';
import { imagePayload } from '../shared/visual-input.js';
import { formatMarkdown } from './chat-markdown.js';

let items = [];
let selectedId = null;
let activeFilter = 'All';
let searchQuery = '';
let isPaused = false;
let menuOpen = false;
let askScope = 'Latest'; // Latest | Selected | Last 5 | Pinned
let askStreaming = false;
let askStream = null;
let askAnswer = '';
let askError = '';
let answerTitle = 'Sakhi';
let localReading = false;
let answerVersion = 0;
let unsubscribeClipboard = null;
let clipboardHost = null;

const SCOPES = ['Latest', 'Selected', 'Last 5', 'Pinned'];

function escHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch]));
}

function relativeTime(ts) {
  const diff = Math.max(0, Math.round((Date.now() - Number(ts || Date.now())) / 1000));
  if (diff < 10) return 'just now';
  if (diff < 60) return `${diff}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}

function typeVisual(type) {
  switch (type) {
    case 'link': return { iconName: 'link', bg: 'rgba(91,156,255,0.20)', fg: '#5B9CFF' };
    case 'code': return { iconName: 'code', bg: 'rgba(108,240,160,0.20)', fg: '#6CF0A0' };
    case 'image': return { iconName: 'image', bg: 'rgba(176,124,255,0.20)', fg: '#B07CFF' };
    case 'file': return { iconName: 'file', bg: 'rgba(245,185,74,0.20)', fg: '#F5B94A' };
    default: return { iconName: 'text', bg: 'rgba(255,255,255,0.14)', fg: '#E2E4EA' };
  }
}

function itemContent(it) {
  return String(it?.content ?? it?.text ?? it?.preview ?? '');
}

function filterItems(list) {
  const q = searchQuery.trim().toLowerCase();
  return list.filter(it => {
    if (activeFilter === 'Links' && it.type !== 'link') return false;
    if (activeFilter === 'Code' && it.type !== 'code') return false;
    if (activeFilter === 'Text' && it.type !== 'text') return false;
    if (activeFilter === 'Images' && it.type !== 'image') return false;
    if (activeFilter === 'Pinned' && !it.pinned) return false;
    if (q) {
      const hay = `${itemContent(it)} ${it.owner || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  }).sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || b.ts - a.ts);
}

function resolveAskContext() {
  if (askScope === 'Selected') {
    const sel = items.find(i => i.id === selectedId);
    return sel ? [sel] : [];
  }
  const recent = [...items].sort((a, b) => b.ts - a.ts);
  if (askScope === 'Last 5') return recent.slice(0, 5);
  if (askScope === 'Pinned') return recent.filter(i => i.pinned).slice(0, 8);
  return recent.slice(0, 1);
}

function renderRow(item) {
  const tv = typeVisual(item.type);
  const raw = itemContent(item).replace(/\s+/g, ' ').trim();
  const preview = raw || (item.type === 'image' ? 'Image snapshot' : 'Empty entry');
  const owner = item.owner || 'Windows';
  const rel = relativeTime(item.ts);
  const isSel = selectedId === item.id;
  const image = imagePayload(item.imageDataUrl) ? item.imageDataUrl : '';

  return `
    <div class="cb-row glass-inset ${item.pinned ? 'is-pinned' : ''} ${isSel ? 'is-selected' : ''}" data-id="${escHtml(item.id)}" role="listitem">
      <button class="cb-row-copy" data-action="copy" type="button" aria-label="Copy ${escHtml(preview.slice(0, 100))}">
      <span class="cb-type-circle">
        ${image
          ? `<img class="cb-thumb-img" src="${image}" alt="" />`
          : icon(tv.iconName, { size: 17, color: tv.fg })}
      </span>
      <span class="cb-row-main">
        <span class="cb-row-preview" title="${escHtml(preview.slice(0, 180))}">${escHtml(preview)}</span>
        <span class="cb-row-meta">${escHtml(owner)} · ${rel}${item.pinned ? ' · Pinned' : ''}</span>
      </span>
      </button>

      <div class="cb-row-actions">
        ${image ? `<button class="cb-ask-row-btn glass-inset" data-action="read-image" type="button">Read text</button>` : ''}
        <button class="cb-ask-row-btn glass-inset" data-action="ask-row" type="button" title="Ask Sakhi about this ${image ? 'image' : 'item'}">
          ${image ? 'Explain image' : 'Ask Sakhi'}
        </button>
        <button class="cb-icon-circle glass-inset ${item.pinned ? 'active' : ''}" data-action="pin" type="button" aria-label="${item.pinned ? 'Unpin' : 'Pin'}" aria-pressed="${Boolean(item.pinned)}" title="${item.pinned ? 'Unpin' : 'Pin'}">
          ${icon('pin', { size: 14 })}
        </button>
        <button class="cb-icon-circle glass-inset danger" data-action="delete" type="button" aria-label="Delete entry" title="Delete">
          ${icon('trash-2', { size: 14 })}
        </button>
      </div>
    </div>
  `;
}

function renderList(list) {
  return list.length ? list.map(renderRow).join('') : `<div class="cb-empty-state">
    <strong>${searchQuery || activeFilter !== 'All' ? 'No matching entries' : 'Clipboard history is empty'}</strong>
    <span>${searchQuery || activeFilter !== 'All' ? 'Change the search or filter.' : 'Copy text or an image to get started.'}</span>
  </div>`;
}

export function renderClipboardPage() {
  const filtered = filterItems(items);
  const filters = ['All', 'Links', 'Code', 'Text', 'Images', 'Pinned'];

  return `
    <div class="clipboard-page" id="clipboard-page" data-hit="true" role="region" aria-label="Clipboard History">
      <!-- Header -->
      <header class="cb-header">
        <div class="cb-header-left">
          <button class="cb-hdr-circle glass-inset" id="cb-back-btn" type="button" aria-label="Back to Home" title="Home">
            ${icon('chevron-left', { size: 16 })}
          </button>
          <h2 class="cb-title">Clipboard</h2>
          <span class="cb-count-chip" id="cb-count-chip" aria-label="${items.length} saved entries">${items.length}</span>
        </div>

        <div class="cb-header-right">
          <button class="cb-pause-pill glass-inset ${isPaused ? 'is-paused' : ''}" id="cb-pause-btn" type="button" aria-label="Pause clipboard history" aria-pressed="${isPaused}">
            <span class="cb-pause-dot"></span>
            <span>${isPaused ? 'Paused' : 'Live'}</span>
          </button>

          <div class="cb-menu-wrap">
            <button class="cb-hdr-circle glass-inset" id="cb-menu-btn" type="button" aria-label="Clipboard options" aria-expanded="${menuOpen}" aria-controls="cb-popover-menu" title="More">
              ${icon('more-horizontal', { size: 16 })}
            </button>
            <div class="cb-popover-menu glass-surface" id="cb-popover-menu" ${menuOpen ? '' : 'hidden'}>
              <button class="cb-menu-item danger" id="cb-clear-all-btn" type="button">
                ${icon('trash-2', { size: 14 })}
                <span>Clear unpinned history</span>
              </button>
            </div>
          </div>

          <button class="cb-hdr-circle glass-inset" id="cb-close-btn" type="button" aria-label="Close clipboard" title="Close">
            ${icon('x', { size: 14 })}
          </button>
        </div>
      </header>

      <!-- Glass Search + Filter Chips -->
      <div class="cb-toolbar">
        <div class="cb-search-glass glass-inset">
          ${icon('search', { size: 14, color: 'rgba(255,255,255,0.55)' })}
          <input type="search" class="cb-search-input" id="cb-search-input" aria-label="Search clipboard" placeholder="Search clipboard"
                 value="${escHtml(searchQuery)}" />
          <button class="cb-search-clear" id="cb-search-clear" type="button" aria-label="Clear search" ${searchQuery ? '' : 'hidden'}>${icon('x', { size: 12 })}</button>
        </div>

        <select class="cb-filter glass-inset" id="cb-filter" aria-label="Filter clipboard items">
          ${filters.map(filter => `<option ${activeFilter === filter ? 'selected' : ''}>${filter}</option>`).join('')}
        </select>
      </div>

      <!-- Scrollable List (64px r20 rows) -->
      <div class="cb-list-scroll" id="cb-list-scroll" role="list" aria-label="Copied items">
        ${renderList(filtered)}
      </div>

      <!-- Inline AI Answer Panel (when active or error) -->
      <div class="cb-ai-drawer glass-inset" id="cb-ai-drawer" ${(askAnswer || askStreaming || askError) ? '' : 'hidden'}>
        <div class="cb-ai-drawer-hdr">
          <strong class="cb-ai-drawer-badge" id="cb-answer-title">${escHtml(answerTitle)}</strong>
          <div class="cb-ai-drawer-tools">
            <button class="cb-mini-btn glass-inset" id="cb-ai-copy" type="button" aria-label="Copy answer" ${askAnswer ? '' : 'disabled'}>${icon('copy', { size: 12 })}</button>
            <button class="cb-mini-btn" id="cb-ai-dismiss" type="button" aria-label="Dismiss answer">${icon('x', { size: 12 })}</button>
          </div>
        </div>
        <div class="cb-ai-drawer-body" id="cb-ai-drawer-body" role="status" tabindex="0"></div>
      </div>

      <!-- Bottom Glass Ask Pill -->
      <form class="cb-ask-pill glass-inset" id="cb-ask-form">
        <select class="cb-scope-chip glass-inset" id="cb-scope-btn" aria-label="Items to share with selected model">
          ${SCOPES.map(scope => `<option ${askScope === scope ? 'selected' : ''}>${scope}</option>`).join('')}
        </select>
        <input type="text" class="cb-ask-input" id="cb-ask-input" aria-label="Ask Sakhi about clipboard" placeholder="Ask Sakhi about clipboard…" />
        <button class="cb-ask-send action-primary-white" id="cb-ask-send" type="submit"
                aria-label="${askStreaming ? 'Stop' : 'Send'}">
          ${askStreaming ? icon('square', { size: 13, color: '#0a0a0c' }) : icon('arrow-up', { size: 15, color: '#0a0a0c', strokeWidth: 2.2 })}
        </button>
      </form>
    </div>
  `;
}

function redrawList(containerEl) {
  const scrollEl = containerEl.querySelector('#cb-list-scroll');
  const countChip = containerEl.querySelector('#cb-count-chip');
  if (countChip) {
    countChip.textContent = String(items.length);
    countChip.setAttribute('aria-label', `${items.length} saved entries`);
  }
  if (!scrollEl) return;
  const focused = scrollEl.contains(document.activeElement) ? document.activeElement : null;
  const row = focused?.closest('.cb-row');
  scrollEl.innerHTML = renderList(filterItems(items));
  if (row && focused.dataset.action) {
    const selector = `.cb-row[data-id="${CSS.escape(row.dataset.id)}"] [data-action="${focused.dataset.action}"]`;
    (scrollEl.querySelector(selector) || containerEl.querySelector('#cb-search-input'))?.focus({ preventScroll: true });
  }
}

function updateDrawerDOM(containerEl) {
  const drawer = containerEl.querySelector('#cb-ai-drawer');
  const body = containerEl.querySelector('#cb-ai-drawer-body');
  const sendBtn = containerEl.querySelector('#cb-ask-send');
  if (!drawer || !body) return;

  drawer.hidden = !(askAnswer || askStreaming || askError);
  drawer.querySelector('#cb-answer-title').textContent = answerTitle;
  drawer.querySelector('#cb-ai-copy').disabled = !askAnswer;
  if (askError) {
    body.textContent = askError;
  } else if (askAnswer) {
    if (localReading) body.textContent = askAnswer;
    else body.innerHTML = formatMarkdown(askAnswer);
  } else if (askStreaming) {
    body.textContent = localReading ? 'Reading image…' : 'Thinking…';
  }
  if (sendBtn) {
    sendBtn.setAttribute('aria-label', askStreaming ? 'Stop' : 'Send');
    sendBtn.innerHTML = askStreaming
      ? icon('square', { size: 13, color: '#0a0a0c' })
      : icon('arrow-up', { size: 15, color: '#0a0a0c', strokeWidth: 2.2 });
  }
}

export function attachClipboardPageEvents(containerEl, { onBackHome, onClose } = {}) {
  if (!containerEl) return;
  clipboardHost = containerEl;
  updateDrawerDOM(containerEl);

  const updatePause = () => {
    const button = containerEl.querySelector('#cb-pause-btn');
    button.classList.toggle('is-paused', isPaused);
    button.setAttribute('aria-pressed', String(isPaused));
    button.lastElementChild.textContent = isPaused ? 'Paused' : 'Live';
  };

  const refreshFromBridge = async () => {
    try {
      const res = await window.sakhi?.clipboard?.list?.();
      if (res && Array.isArray(res.items)) {
        items = res.items;
        isPaused = Boolean(res.paused);
      } else if (Array.isArray(res)) {
        items = res;
      }
      if (!containerEl.isConnected) return;
      redrawList(containerEl);
      updatePause();
    } catch (error) { window.sakhiShowToast?.('Clipboard unavailable', error.message); }
  };

  refreshFromBridge();

  try { unsubscribeClipboard?.(); } catch {}
  unsubscribeClipboard = window.sakhi?.clipboard?.onChange?.(payload => {
    if (!containerEl.isConnected) return;
    const arr = Array.isArray(payload) ? payload : (Array.isArray(payload?.items) ? payload.items : null);
    if (arr) {
      items = arr;
      if (typeof payload?.paused === 'boolean') isPaused = payload.paused;
      redrawList(containerEl);
      updatePause();
    }
  });

  // Navigation
  containerEl.querySelector('#cb-back-btn')?.addEventListener('click', e => {
    e.stopPropagation();
    onBackHome?.();
  });
  containerEl.querySelector('#cb-close-btn')?.addEventListener('click', e => {
    e.stopPropagation();
    if (onClose) onClose();
    else onBackHome?.();
  });

  // Pause live tracking
  containerEl.querySelector('#cb-pause-btn')?.addEventListener('click', async e => {
    e.stopPropagation();
    const button = e.currentTarget;
    button.disabled = true;
    try {
      await window.sakhi.clipboard.setPaused(!isPaused);
      await refreshFromBridge();
    } catch (error) {
      window.sakhiShowToast?.('Clipboard', error.message);
    } finally {
      button.disabled = false;
    }
  });

  // Overflow Clear menu
  const menuBtn = containerEl.querySelector('#cb-menu-btn');
  const menuPop = containerEl.querySelector('#cb-popover-menu');
  const setMenu = open => {
    menuOpen = open;
    menuPop.hidden = !open;
    menuBtn.setAttribute('aria-expanded', String(open));
  };
  menuBtn?.addEventListener('click', e => {
    e.stopPropagation();
    setMenu(!menuOpen);
  });
  containerEl.addEventListener('pointerdown', e => {
    if (menuOpen && !e.target.closest('.cb-menu-wrap')) setMenu(false);
  });

  containerEl.querySelector('#cb-clear-all-btn')?.addEventListener('click', async e => {
    e.stopPropagation();
    setMenu(false);
    await window.sakhi?.clipboard?.clear?.();
    await refreshFromBridge();
  });

  // Search & Filter chips
  const searchInput = containerEl.querySelector('#cb-search-input');
  const clearSearch = containerEl.querySelector('#cb-search-clear');
  searchInput?.addEventListener('input', () => {
    searchQuery = searchInput.value;
    clearSearch.hidden = !searchQuery;
    redrawList(containerEl);
  });
  clearSearch?.addEventListener('click', () => {
    searchQuery = '';
    if (searchInput) searchInput.value = '';
    clearSearch.hidden = true;
    searchInput?.focus();
    redrawList(containerEl);
  });

  containerEl.querySelector('#cb-filter')?.addEventListener('change', e => {
    activeFilter = e.currentTarget.value;
    redrawList(containerEl);
  });

  // Delegated Row Click & Row Action Buttons
  const listEl = containerEl.querySelector('#cb-list-scroll');
  listEl?.addEventListener('click', async e => {
    const actionBtn = e.target.closest('[data-action]');
    const row = e.target.closest('.cb-row');
    if (!row || !actionBtn) return;
    const id = row.dataset.id;
    e.stopPropagation();
    const act = actionBtn.dataset.action;
    try {
      if (act === 'copy') {
        selectedId = id;
        if (await window.sakhi?.clipboard?.copy?.(id) === false) throw new Error('This entry could not be copied.');
        window.sakhiShowToast?.('Copied to clipboard');
        redrawList(containerEl);
      } else if (act === 'pin') {
        await window.sakhi?.clipboard?.pin?.(id, !row.classList.contains('is-pinned'));
        await refreshFromBridge();
      } else if (act === 'delete') {
        await window.sakhi?.clipboard?.remove?.(id);
        await refreshFromBridge();
      } else if (act === 'ask-row' || act === 'read-image') {
        const item = items.find(entry => entry.id === id);
        if (!item) return;
        selectedId = id;
        askScope = 'Selected';
        containerEl.querySelector('#cb-scope-btn').value = askScope;
        redrawList(containerEl);
        if (act === 'read-image') void readClipboardImage(containerEl, item);
        else {
          const draft = containerEl.querySelector('#cb-ask-input');
          runClipboardAsk(containerEl, draft.value.trim() || (item.type === 'image' ? 'Explain this copied image.' : 'Summarize and explain this copied item concisely.'));
          draft.value = '';
        }
      }
    } catch (error) { window.sakhiShowToast?.('Clipboard', error.message); }
  });

  // Scope cycler
  containerEl.querySelector('#cb-scope-btn')?.addEventListener('change', e => {
    askScope = e.currentTarget.value;
  });

  // AI Drawer Copy / Dismiss
  containerEl.querySelector('#cb-ai-copy')?.addEventListener('click', async () => {
    if (!askAnswer) return;
    try {
      if (window.sakhi?.sys?.copyText) {
        const copied = await window.sakhi.sys.copyText(askAnswer);
        if (copied?.ok === false) throw new Error(copied.error || 'Clipboard unavailable');
      } else await navigator.clipboard.writeText(askAnswer);
      window.sakhiShowToast?.('Answer copied');
    } catch { window.sakhiShowToast?.('Could not copy answer'); }
  });
  containerEl.querySelector('#cb-ai-dismiss')?.addEventListener('click', () => {
    cancelAnswer();
    askAnswer = askError = '';
    updateDrawerDOM(containerEl);
  });

  // Bottom Ask form
  containerEl.querySelector('#cb-ask-form')?.addEventListener('submit', e => {
    e.preventDefault();
    if (askStreaming) {
      cancelAnswer();
      updateDrawerDOM(containerEl);
      return;
    }
    const input = containerEl.querySelector('#cb-ask-input');
    const prompt = input?.value?.trim() || 'Summarize or help with this clipboard content.';
    if (input) input.value = '';
    runClipboardAsk(containerEl, prompt);
  });
}

function cancelAnswer() {
  answerVersion += 1;
  askStreaming = false;
  const emitter = askStream;
  askStream = null;
  emitter?.cancel();
}

async function readClipboardImage(containerEl, item) {
  cancelAnswer();
  const version = answerVersion;
  localReading = true;
  askAnswer = askError = '';
  askStreaming = true;
  answerTitle = 'Image text';
  updateDrawerDOM(containerEl);
  try {
    const result = await window.sakhi.ocr.image(item.imageDataUrl);
    if (answerVersion !== version) return;
    askAnswer = result?.text || '';
    if (!askAnswer) askError = result?.error || 'No readable text found.';
  } catch (error) {
    if (answerVersion !== version) return;
    askError = error.message || 'Could not read the image.';
  }
  askStreaming = false;
  if (clipboardHost?.isConnected) updateDrawerDOM(clipboardHost);
}

function runClipboardAsk(containerEl, prompt) {
  cancelAnswer();
  localReading = false;
  answerTitle = `Sakhi · ${askScope}`;
  askAnswer = askError = '';
  const ctxItems = resolveAskContext();
  if (!ctxItems.length) {
    askError = askScope === 'Selected' ? 'Choose an item from the list first.' : 'There are no items in this scope.';
    updateDrawerDOM(containerEl);
    return;
  }

  const images = ctxItems.map(item => imagePayload(item.imageDataUrl)).filter(Boolean).slice(0, 4);
  const contextBlock = ctxItems.filter(item => item.type !== 'image')
    .map((c, idx) => `[${idx + 1}] (${c.type}): ${itemContent(c).slice(0, 2000)}`)
    .join('\n---\n');

  if (!window.sakhi?.ai?.ask) {
    askError = 'Sakhi AI bridge is unavailable.';
    askAnswer = '';
    updateDrawerDOM(containerEl);
    return;
  }

  askStreaming = true;
  updateDrawerDOM(containerEl);

  let emitter;
  try {
    emitter = window.sakhi.ai.ask({
      text: contextBlock ? `${prompt}\n\n[Copied text for reference]\n${contextBlock}` : prompt,
      history: [],
      context: { attachScreen: false, ...(images.length ? { visualExplanation: true, images } : {}) },
    });
  } catch (error) {
    askError = error.message;
    askStreaming = false;
    updateDrawerDOM(containerEl);
    return;
  }
  askStream = emitter;

  emitter
    .onToken(token => {
      if (askStream !== emitter) return;
      askAnswer += token || '';
      if (clipboardHost?.isConnected) updateDrawerDOM(clipboardHost);
    })
    .onDone(finalText => {
      if (askStream !== emitter) return;
      askStreaming = false;
      askStream = null;
      if (finalText && !askAnswer) askAnswer = finalText;
      if (clipboardHost?.isConnected) updateDrawerDOM(clipboardHost);
    })
    .onError(err => {
      if (askStream !== emitter) return;
      askStreaming = false;
      askStream = null;
      if (err?.code !== 'CANCELLED') {
        askError = err?.message || 'Unable to reach AI provider. Check Sakhi AI settings.';
      }
      if (clipboardHost?.isConnected) updateDrawerDOM(clipboardHost);
    });
}
