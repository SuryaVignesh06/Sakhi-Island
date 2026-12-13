import { icon } from '../shared/icons.js';
import settingOptions from '../../electron/spotlight-settings.json';
import { API_BASE } from '../api';
import sakhiLogoUrl from '../logo.png';

function escapeHtml(str) {
  return String(str || '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[ch]));
}

function escapeAttr(str) {
  return escapeHtml(str);
}

function resolveApiBase() {
  return String(window.__sakhiApiBase || API_BASE || 'http://127.0.0.1:3007').replace(/\/$/, '');
}

const QUESTION_START_RE =
  /^(?:what|why|how|who|whom|whose|when|where|which|can|could|would|should|will|is|are|was|were|do|does|did|explain|tell\s+me|help\s+me|summarize|write|create|build|fix|debug|compare|define|difference|meaning)\b/i;

function looksLikeQuestionLocal(q) {
  const s = String(q || '').trim();
  if (!s) return false;
  if (/^(?:bring|show|list|find|get|all)\b.*\bfiles?\b/i.test(s)) return false;
  return s.endsWith('?') || QUESTION_START_RE.test(s) || (s.split(/\s+/).length >= 4 && !/\.[a-z0-9]{2,5}$/i.test(s));
}

function renderFallbackAppLogo(app) {
  if (app.iconDataUrl) {
    return `<img class="spotlight-app-img" src="${escapeAttr(app.iconDataUrl)}" alt="" draggable="false" />`;
  }
  const n = String(app.name || '').toLowerCase();
  if (n.includes('chrome')) return icon('chrome', { size: 40 });
  if (/^(?:visual studio code|vs ?code)(?:$|\s|-)/.test(n)) return icon('vscode', { size: 40 });
  if (n.includes('spotify')) return icon('spotify', { size: 40 });
  if (n.includes('terminal') || n.includes('powershell') || n.includes('cmd')) return icon('terminal', { size: 40 });
  if (n.includes('whatsapp')) return icon('whatsapp', { size: 40 });
  if (n.includes('edge') || n.includes('browser') || n.includes('firefox')) return icon('globe', { size: 40 });
  if (n.includes('explorer') || n.includes('files')) return renderColoredFolderSvg(40);
  return icon('app-window', { size: 40 });
}

function renderColoredFolderSvg(size = 26) {
  return `<svg class="spot-color-ico" width="${size}" height="${size}" viewBox="0 0 28 28" fill="none" aria-hidden="true">
    <path d="M2.5 7.2A2.7 2.7 0 0 1 5.2 4.5h5.1c.9 0 1.75.42 2.3 1.13l1.1 1.44c.28.36.71.58 1.17.58H22.8a2.7 2.7 0 0 1 2.7 2.7v1.15H2.5V7.2Z" fill="#f59e0b"/>
    <rect x="2.5" y="8.6" width="23" height="14.9" rx="3" fill="url(#spotFolderGrad)"/>
    <path d="M3 10.2c0-.9.72-1.6 1.6-1.6h18.8c.88 0 1.6.7 1.6 1.6v.4H3v-.4Z" fill="#fef08a" fill-opacity="0.45"/>
    <defs>
      <linearGradient id="spotFolderGrad" x1="14" y1="8.6" x2="14" y2="23.5" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#fde047"/>
        <stop offset="55%" stop-color="#facc15"/>
        <stop offset="100%" stop-color="#eab308"/>
      </linearGradient>
    </defs>
  </svg>`;
}

function renderBadgeSvg(bg, fg, label, size = 26, rx = 6) {
  const fontSize = label.length >= 4 ? 7.2 : label.length === 3 ? 8.6 : 11;
  return `<svg class="spot-color-ico" width="${size}" height="${size}" viewBox="0 0 28 28" fill="none" aria-hidden="true">
    <rect x="2" y="2" width="24" height="24" rx="${rx}" fill="${bg}"/>
    <rect x="2.5" y="2.5" width="23" height="23" rx="${Math.max(4, rx - 0.5)}" stroke="rgba(255,255,255,0.24)" stroke-width="1"/>
    <text x="14" y="14.5" fill="${fg}" font-family="system-ui, -apple-system, sans-serif" font-weight="800" font-size="${fontSize}" text-anchor="middle" dominant-baseline="central" letter-spacing="-0.3">${label}</text>
  </svg>`;
}

function renderColoredSpotlightIcon(item) {
  if (item.kind === 'setting') {
    return `<svg class="spot-color-ico" width="26" height="26" viewBox="0 0 28 28" fill="none" aria-hidden="true">
      <rect x="2" y="2" width="24" height="24" rx="7" fill="#334155"/>
      <rect x="2.5" y="2.5" width="23" height="23" rx="6.5" stroke="rgba(148,163,184,0.4)" stroke-width="1"/>
      <circle cx="14" cy="14" r="3.4" stroke="#e2e8f0" stroke-width="2"/>
      <path d="M14 7.2v1.6M14 19.2v1.6M7.2 14h1.6M19.2 14h1.6M9.2 9.2l1.15 1.15M17.65 17.65l1.15 1.15M18.8 9.2l-1.15 1.15M10.35 17.65l-1.15 1.15" stroke="#93c5fd" stroke-width="2" stroke-linecap="round"/>
    </svg>`;
  }
  if (item.kind === 'folder') {
    return renderColoredFolderSvg(26);
  }
  const ext = String(item.ext || '').toLowerCase();
  if (/^\.(?:ts|mts|cts)$/.test(ext)) return renderBadgeSvg('#3178c6', '#ffffff', 'TS');
  if (ext === '.tsx') return renderBadgeSvg('#0284c7', '#ffffff', 'TSX');
  if (/^\.(?:js|mjs|cjs)$/.test(ext)) return renderBadgeSvg('#f7df1e', '#111827', 'JS');
  if (ext === '.jsx') return renderBadgeSvg('#06b6d4', '#082f49', 'JSX');
  if (/^\.jsonc?$/.test(ext)) return renderBadgeSvg('#f59e0b', '#ffffff', '{ }');
  if (/^\.pyw?$/.test(ext)) return renderBadgeSvg('#3776ab', '#ffd43b', 'PY');
  if (/^\.html?$/.test(ext)) return renderBadgeSvg('#e34f26', '#ffffff', '</>');
  if (/^\.(?:css|scss|sass|less)$/.test(ext)) return renderBadgeSvg('#0ea5e9', '#ffffff', 'CSS');
  if (/^\.(?:md|mdx)$/.test(ext)) return renderBadgeSvg('#4f46e5', '#ffffff', 'MD');
  if (ext === '.pdf') return renderBadgeSvg('#dc2626', '#ffffff', 'PDF');
  if (/^\.(?:xlsx|xls|csv|tsv)$/.test(ext)) return renderBadgeSvg('#059669', '#ffffff', 'XLS');
  if (/^\.(?:docx|doc|rtf)$/.test(ext)) return renderBadgeSvg('#2563eb', '#ffffff', 'DOC');
  if (/^\.(?:png|jpe?g|svg|webp|gif|bmp|ico)$/.test(ext)) {
    return `<svg class="spot-color-ico" width="26" height="26" viewBox="0 0 28 28" fill="none" aria-hidden="true">
      <rect x="2" y="2" width="24" height="24" rx="6" fill="#0d9488"/>
      <circle cx="9.6" cy="9.8" r="2.2" fill="#fde047"/>
      <path d="M4.5 21.5 11 14l4.2 4.6 3-3.2 5.3 6.1H4.5Z" fill="#ccfbf1"/>
    </svg>`;
  }
  if (/^\.(?:mp3|wav|flac|m4a|ogg|aac)$/.test(ext)) return renderBadgeSvg('#9333ea', '#ffffff', '♪');
  if (/^\.(?:mp4|mov|webm|mkv|avi)$/.test(ext)) return renderBadgeSvg('#db2777', '#ffffff', '▶');
  if (/^\.(?:zip|rar|7z|tar|gz)$/.test(ext)) return renderBadgeSvg('#d97706', '#ffffff', 'ZIP');
  if (/^\.(?:ya?ml|toml|env|ini|conf|xml)$/.test(ext)) return renderBadgeSvg('#7c3aed', '#ffffff', 'CFG');
  return renderBadgeSvg('#475569', '#f8fafc', (ext.replace('.', '').toUpperCase() || 'FILE').slice(0, 4));
}

async function runSpotlightQuery(query, signal) {
  const clean = String(query || '').trim();
  if (!clean) {
    return { query: '', searchTerm: '', wantsAllFiles: false, looksLikeQuestion: false, apps: [], files: [] };
  }
  const launch = /^(?:open|launch)\s+(.+?)[.!]?$/i.exec(clean);
  const term = launch && !/\b(?:and|then)\b|\?/i.test(launch[1]) ? launch[1] : clean;
  const isMock = typeof __SAKHI_MOCK__ !== 'undefined' && __SAKHI_MOCK__ === true;
  if (isMock && window.sakhi?.spotlight?.search) {
    return { ...await window.sakhi.spotlight.search(term), query: clean };
  }
  if (window.sakhi?.spotlight?.search) {
    try {
      const res = await window.sakhi.spotlight.search(term);
      if (res && (res.apps?.length || res.files?.length || res.looksLikeQuestion !== undefined)) return { ...res, query: clean };
    } catch {}
  }
  const timeoutCtrl = new AbortController();
  const onAbort = () => timeoutCtrl.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  const t = setTimeout(() => timeoutCtrl.abort(), 900);
  try {
    const res = await fetch(`${resolveApiBase()}/api/spotlight/search?q=${encodeURIComponent(term)}`, {
      signal: timeoutCtrl.signal,
      credentials: 'include',
    });
    if (res.ok) return { ...await res.json(), query: clean };
  } catch (err) {
    if (signal?.aborted) throw err;
  } finally {
    clearTimeout(t);
    signal?.removeEventListener('abort', onAbort);
  }
  return {
    query: clean,
    searchTerm: clean,
    wantsAllFiles: false,
    looksLikeQuestion: looksLikeQuestionLocal(clean),
    apps: [],
    files: [],
  };
}

async function openSpotlightItem(item) {
  if (!item?.path) return { ok: false };
  if (window.sakhi?.spotlight?.open) {
    return await window.sakhi.spotlight.open(item.path).catch(() => ({ ok: false }));
  }
  if (window.sakhi?.file?.open && item.kind !== 'app') {
    const res = await window.sakhi.file.open(item.path).catch(() => null);
    if (res?.ok) return res;
  }
  try {
    const res = await fetch(`${resolveApiBase()}/api/spotlight/open`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ path: item.path, kind: item.kind }),
    });
    return await res.json();
  } catch {
    return { ok: false };
  }
}

function settingMatches(query) {
  const clean = query.toLowerCase().replace(/\b(?:open|show|find|settings?|options?)\b/g, ' ').trim();
  if (!clean && !/settings?/i.test(query)) return [];
  const keywords = clean.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  return settingOptions.map(item => {
    const search = (item.name + ' ' + item.aliases).toLowerCase();
    const name = item.name.toLowerCase();
    const score = keywords.every(word => search.includes(word)) ? (name === clean ? 3 : name.includes(clean) ? 2 : 1) : 0;
    return { item, score };
  }).filter(result => result.score).sort((a,b) => b.score - a.score)
    .map(({ item }) => ({ kind: 'setting', name: item.name, subtitle: item.section, path: 'option:' + item.id }));
}

export function createSpotlightBar({ onClose, onRedirectToChat, onHeightChange } = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'spotlight-ask-root';
  wrap.id = 'sakhi-spotlight-root';
  wrap.innerHTML = `
    <div class="spotlight-ask-shell" id="sakhi-spotlight-shell">
      <button type="button"
              class="spotlight-outer-close"
              id="spotlight-close-btn"
              aria-label="Close Centered Ask Bar"
              title="Close (Esc)">
        ${icon('x', { size: 10 })}
      </button>

      <div class="spotlight-bar-pill" id="spotlight-bar-pill">
        <span class="spotlight-search-icon spotlight-drag" title="Drag Quick Ask" aria-hidden="true">${icon('search', { size: 18 })}</span>
        <input type="text"
               class="spotlight-ask-input"
               id="spotlight-ask-input"
               autocomplete="off"
               spellcheck="false"
               role="combobox"
               aria-controls="spotlight-results"
               aria-expanded="false"
               placeholder="Search apps, files, settings, or ask Sakhi…"
               aria-label="Search apps and files or ask a question" />
      </div>

      <div class="spotlight-results-frame" id="spotlight-results-frame" hidden>
        <div class="spotlight-results scroll-clean" id="spotlight-results" role="listbox" aria-label="Search results"></div>
      </div>
      <p class="spotlight-status" role="status" hidden></p>
    </div>
  `;

  const shell = wrap.querySelector('#sakhi-spotlight-shell');
  const input = wrap.querySelector('#spotlight-ask-input');
  const closeBtn = wrap.querySelector('#spotlight-close-btn');
  const resultsFrame = wrap.querySelector('#spotlight-results-frame');
  const resultsEl = wrap.querySelector('#spotlight-results');
  const statusEl = wrap.querySelector('.spotlight-status');

  let abortCtrl = null;
  let searchTimer = 0;
  let activeIndex = 0;
  let opening = false;
  let flatItems = [];
  let lastResult = { query: '', apps: [], files: [], looksLikeQuestion: false, wantsAllFiles: false };
  let heightFrame = 0;
  let enterAnimation;

  const selectResult = (index, scroll = false) => {
    activeIndex = index;
    resultsEl.querySelectorAll('[data-spot-idx]').forEach((item) => {
      const active = Number(item.dataset.spotIdx) === activeIndex;
      item.classList.toggle('is-active', active);
      item.setAttribute('aria-selected', String(active));
      if (active) {
        input?.setAttribute('aria-activedescendant', item.id);
        if (scroll) item.scrollIntoView({ block: 'nearest' });
      }
    });
  };

  const syncWindowHeight = () => {
    if (heightFrame) return;
    heightFrame = requestAnimationFrame(() => {
      heightFrame = 0;
      const contentH = Math.max(shell?.scrollHeight || 0, shell?.getBoundingClientRect().height || 58);
      const h = Math.ceil(contentH + 28);
      onHeightChange?.(h);
    });
  };

  const playEnter = () => {
    if (!shell) return;
    enterAnimation?.cancel();
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    enterAnimation = shell.animate(
      [{ opacity: 0, ...(reduced ? {} : { transform: 'translateY(-4px)' }) }, { opacity: 1, transform: 'none' }],
      { duration: 160, easing: 'ease-out' },
    );
  };

  const reset = () => {
    clearTimeout(searchTimer);
    abortCtrl?.abort();
    abortCtrl = null;
    if (input) input.value = '';
    statusEl.hidden = true;
    input?.setAttribute('aria-expanded', 'false');
    input?.removeAttribute('aria-activedescendant');
    if (resultsFrame) resultsFrame.hidden = true;
    if (resultsEl) resultsEl.innerHTML = '';
    flatItems = [];
    activeIndex = 0;
    lastResult = { query: '', apps: [], files: [], looksLikeQuestion: false, wantsAllFiles: false };
    syncWindowHeight();
  };

  const redirectQuestion = (rawText) => {
    const q = String(rawText ?? input?.value ?? '').trim();
    if (!q) return;
    reset();
    onRedirectToChat?.(q);
  };

  const activateItem = async (item) => {
    if (!item || opening) return;
    if (item.kind === 'more') { item.expand(); return; }
    if (item.kind === 'ask') {
      redirectQuestion(item.query);
      return;
    }
    opening = true;
    const query = input?.value;
    const result = await openSpotlightItem(item).finally(() => { opening = false; });
    if (input?.value !== query) return;
    if (!result?.ok) {
      statusEl.textContent = 'Could not open ' + item.name + '.';
      statusEl.hidden = false;
      syncWindowHeight();
      return;
    }
    reset();
    onClose?.();
  };

  const renderResults = (res, limit = 32) => {
    lastResult = res || { query: '', apps: [], files: [], looksLikeQuestion: false, wantsAllFiles: false };
    const q = String(res?.query || '').trim();
    if (!q) {
      if (resultsFrame) resultsFrame.hidden = true;
      resultsEl.innerHTML = '';
      input?.setAttribute('aria-expanded', 'false');
      input?.removeAttribute('aria-activedescendant');
      flatItems = [];
      syncWindowHeight();
      return;
    }

    const apps = Array.isArray(res.apps) ? res.apps.slice(0, limit) : [];
    const files = Array.isArray(res.files) ? res.files.slice(0, limit) : [];
    const settings = res.wantsAllFiles ? [] : settingMatches(q);
    const askEntry = {
      kind: 'ask',
      name: `Ask Sakhi: "${q}"`,
      subtitle: 'Open in Sakhi Side Chat',
      query: q,
    };

    const questionFirst = Boolean(res.looksLikeQuestion || (!apps.length && !files.length && !settings.length));
    const matches = [...apps, ...settings, ...files];
    flatItems = questionFirst ? [askEntry, ...matches] : [...matches, askEntry];
    activeIndex = 0;

    let html = '';
    let idx = 0;

    const renderAskSection = () => {
      const i = idx++;
      return `
        <div class="spotlight-group-label">Ask Sakhi</div>
        <button type="button"
                class="spotlight-result-row is-ask-row ${i === activeIndex ? 'is-active' : ''}"
                data-spot-idx="${i}"
                role="option"
                aria-selected="${i === activeIndex}">
          <span class="spotlight-row-ico" aria-hidden="true"><img class="spotlight-sakhi-real-logo" src="${sakhiLogoUrl}" alt="" draggable="false" /></span>
          <span class="spotlight-row-text">
            <span class="spotlight-row-name">${escapeHtml(askEntry.name)}</span>
            <span class="spotlight-row-sub">${escapeHtml(askEntry.subtitle)}</span>
          </span>
          <span class="spotlight-row-badge">Ask Sakhi</span>
        </button>
      `;
    };

    const renderAppsSection = () => {
      if (!apps.length) return '';
      let block = `<div class="spotlight-group-label">Apps</div><div class="spotlight-apps-grid">`;
      for (const app of apps) {
        const i = idx++;
        block += `
          <button type="button"
                  class="spotlight-app-tile ${i === activeIndex ? 'is-active' : ''}"
                  data-spot-idx="${i}"
                  role="option"
                  aria-selected="${i === activeIndex}"
                  title="${escapeAttr(app.name)}">
            <span class="spotlight-app-logo">${renderFallbackAppLogo(app)}</span>
            <span class="spotlight-app-name">${escapeHtml(app.name)}</span>
          </button>
        `;
      }
      block += `</div>`;
      return block;
    };

    const renderRows = (items, label) => {
      if (!items.length) return '';
      let block = `<div class="spotlight-group-label">${escapeHtml(label)}</div>`;
      for (const item of items) {
        const i = idx++;
        const badge = item.kind === 'setting' ? '' : item.kind === 'folder' ? 'Folder' : (item.ext ? item.ext.replace('.', '').toUpperCase() : 'File');
        block += `
          <button type="button"
                  class="spotlight-result-row ${i === activeIndex ? 'is-active' : ''}"
                  data-spot-idx="${i}"
                  title="${escapeAttr(item.path || item.name)}"
                  role="option"
                  aria-selected="${i === activeIndex}">
            <span class="spotlight-row-ico is-colored" aria-hidden="true">${renderColoredSpotlightIcon(item)}</span>
            <span class="spotlight-row-text">
              <span class="spotlight-row-name">${escapeHtml(item.name)}</span>
              <span class="spotlight-row-sub">${escapeHtml(item.subtitle || item.path || '')}</span>
            </span>
            ${badge ? `<span class="spotlight-row-badge">${escapeHtml(badge)}</span>` : ''}
          </button>
        `;
      }
      return block;
    };

    if (questionFirst) html += renderAskSection();
    html += renderAppsSection();
    html += renderRows(settings, 'Settings');
    html += renderRows(files, res.wantsAllFiles ? `All Matching Files (${files.length})` : 'Files & Folders');
    if (!questionFirst) html += renderAskSection();

    const moreIndex = flatItems.length;
    const remaining = (res.apps?.length || 0) - apps.length + (res.files?.length || 0) - files.length;
    if (remaining > 0) {
      flatItems.push({ kind: 'more', expand: () => {
        renderResults(res, limit + 32);
        const next = apps.length < (res.apps?.length || 0) ? res.apps[apps.length] : res.files[files.length];
        selectResult(flatItems.indexOf(next), true);
        input.focus();
      } });
      html += `<button type="button" class="spotlight-result-row" role="option" data-spot-idx="${moreIndex}" aria-selected="false">Show more results (${remaining} remaining)</button>`;
    }
    resultsEl.innerHTML = html;
    resultsEl.scrollTop = 0;
    if (resultsFrame) resultsFrame.hidden = false;
    input?.setAttribute('aria-expanded', 'true');

    resultsEl.querySelectorAll('[data-spot-idx]').forEach((btn) => {
      btn.id = `spotlight-option-${btn.dataset.spotIdx}`;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const i = Number(btn.getAttribute('data-spot-idx'));
        void activateItem(flatItems[i]);
      });
      btn.addEventListener('pointerenter', () => {
        const i = Number(btn.getAttribute('data-spot-idx'));
        if (i !== activeIndex) selectResult(i);
      });
    });
    selectResult(0);

    syncWindowHeight();
  };

  const scheduleSearch = (val) => {
    const q = String(val || '').trim();
    statusEl.hidden = true;
    clearTimeout(searchTimer);
    abortCtrl?.abort();
    renderResults({ query: '', apps: [], files: [] });
    if (q) searchTimer = setTimeout(() => { void search(q); }, 55);
  };

  async function search(q) {
    abortCtrl?.abort();
    const controller = abortCtrl = new AbortController();
    let result;
    try {
      result = await runSpotlightQuery(q, controller.signal);
    } catch {
      result = { query: q, apps: [], files: [], looksLikeQuestion: looksLikeQuestionLocal(q) };
    }
    if (controller.signal.aborted || input?.value.trim() !== q) return false;
    renderResults(result);
    return true;
  }

  input?.addEventListener('input', () => scheduleSearch(input.value));

  input?.addEventListener('keydown', async (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      reset();
      onClose?.();
      return;
    }
    if (['ArrowDown', 'ArrowUp'].includes(e.key) && flatItems.length) {
      e.preventDefault();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      selectResult((activeIndex + step + flatItems.length) % flatItems.length, true);
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      const q = input.value.trim();
      if (!q) return;
      if (e.shiftKey) {
        redirectQuestion(q);
        return;
      }
      if (lastResult.query !== q) {
        clearTimeout(searchTimer);
        if (!await search(q)) return;
      }
      if (!flatItems.length) {
        redirectQuestion(q);
        return;
      }
      void activateItem(flatItems[activeIndex] || { kind: 'ask', query: q });
    }
  });

  closeBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    reset();
    onClose?.();
  });

  return {
    el: wrap,
    playEnter,
    focus: () => {
      syncWindowHeight();
      input?.focus({ preventScroll: true });
    },
    reset,
    destroy: () => {
      clearTimeout(searchTimer);
      cancelAnimationFrame(heightFrame);
      enterAnimation?.cancel();
      abortCtrl?.abort();
    },
  };
}
