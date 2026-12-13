// Model and API key selection
import './model-popup.css';

const PROVIDER_ORDER = [
  { id: 'openrouter', label: 'OpenRouter', keyPlaceholder: 'Enter OpenRouter API key (sk-or-...)' },
  { id: 'gemini', label: 'Gemini', keyPlaceholder: 'Enter Google Gemini API key (AIza...)' },
  { id: 'anthropic', label: 'Claude', keyPlaceholder: 'Enter Anthropic Claude API key (sk-ant-...)' },
  { id: 'openai', label: 'OpenAI', keyPlaceholder: 'Enter OpenAI API key (sk-...)' },
  { id: 'groq', label: 'Groq', keyPlaceholder: 'Enter Groq API key (gsk_...)' },
  { id: 'local', label: 'Local Models' },
];

let overlayRoot = null;

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function toViewTab(providerId) {
  return providerId === 'ollama' || providerId === 'lmstudio' ? 'local' : (providerId || 'openrouter');
}

function fmtContextShort(n) {
  if (!n || !Number.isFinite(Number(n))) return '';
  const num = Number(n);
  return num >= 1_000_000 ? `${(num / 1_000_000).toFixed(num % 1_000_000 ? 1 : 0)}M ctx` : `${Math.round(num / 1000)}K ctx`;
}

function formatModelTitle(id, rawName) {
  const name = String(rawName || '').trim();
  if (name && name !== id) return name.replace(/\s*\(free\)\s*$/i, '').trim();
  const s = String(id || '');
  const tail = s.includes('/') ? s.split('/').pop().replace(/:free$/i, '') : s;
  return tail || s;
}

export async function mountModelPopup({ standalone = false, container = null, onClose = null, provider: initialProvider = null } = {}) {
  if (!standalone && overlayRoot) {
    overlayRoot.hidden = false;
    return overlayRoot;
  }

  const api = window.sakhi?.ai;
  if (!api) return null;

  const host = document.createElement('div');
  host.className = `mp-root mp-backdrop ${standalone ? 'mp-backdrop--standalone' : ''}`;
  host.innerHTML = `
    <section class="mp-card" role="dialog" aria-label="Models & API Providers">
      <header class="mp-topbar">
        <div class="mp-title-wrap">
          <div class="mp-title">
            <span>Models</span>
            <span class="mp-pill" id="mp-active-badge"></span>
          </div>
        </div>
        <button type="button" class="mp-icon-btn" id="mp-refresh-btn" aria-label="Refresh models" title="Refresh models">↻</button>
        <button type="button" class="mp-icon-btn" id="mp-close-btn" aria-label="Close model picker" title="Close">✕</button>
      </header>

      <nav class="mp-providers-row" id="mp-providers-row" aria-label="Providers"></nav>

      <div class="mp-body">
        <div class="mp-auth-card" id="mp-auth-card"></div>

        <div class="mp-models-section">
          <div class="mp-models-controls">
            <input type="search" class="mp-input" id="mp-search-input" placeholder="Filter models by name or ID..." aria-label="Filter models" autocomplete="off" />
            <div class="mp-filter-group" id="mp-filter-group" role="group" aria-label="Filter model tier">
              <button type="button" class="mp-filter-chip is-active" data-filter="all">All</button>
              <button type="button" class="mp-filter-chip" data-filter="free">Free</button>
              <button type="button" class="mp-filter-chip" data-filter="paid">Paid</button>
              <button type="button" class="mp-filter-chip" data-filter="local">Offline Local</button>
            </div>
          </div>

          <div class="mp-models-scroll">
            <div class="mp-models-grid" id="mp-models-grid"></div>
          </div>
        </div>
      </div>

      <footer class="mp-footer">
        <div class="mp-footer-status" id="mp-footer-status"></div>
        <div class="mp-footer-actions">
          <button type="button" class="mp-btn mp-btn--primary mp-save-btn" id="mp-save-btn">Save</button>
        </div>
      </footer>
    </section>
  `;

  (container || document.body).appendChild(host);
  if (!standalone) overlayRoot = host;

  const $ = (sel) => host.querySelector(sel);

  const state = {
    cfg: null,
    viewingTab: 'openrouter',
    localEngine: 'ollama',
    filter: 'all',
    search: '',
    keyDrafts: {},
    baseUrlDrafts: {},
    showKey: false,
    testingKey: false,
    saving: false,
    loadingModels: false,
    statusMessage: '',
    statusTone: '',
    modelsByProvider: {},
    localDetected: [],
    draftSelection: { provider: '', model: '' },
  };

  function getAuthTargetProvider() {
    return state.viewingTab === 'local' ? state.localEngine : state.viewingTab;
  }

  function renderHeader() {
    const badge = $('#mp-active-badge');
    if (!badge) return;
    const pid = state.cfg?.selectedProvider;
    const p = pid ? state.cfg?.providers?.[pid] : null;
    if (pid && p?.model) {
      const tabLabel = PROVIDER_ORDER.find(x => x.id === toViewTab(pid))?.label || p.label || pid;
      badge.textContent = `Active: ${tabLabel} · ${p.model}`;
    } else {
      badge.textContent = 'No model active';
    }
  }

  function renderProviders() {
    const row = $('#mp-providers-row');
    if (!row) return;
    const activeTab = toViewTab(state.cfg?.selectedProvider);
    row.innerHTML = PROVIDER_ORDER.map(p => {
      const isViewing = state.viewingTab === p.id;
      const isConfigured = p.id === 'local'
        ? Boolean(state.cfg?.providers?.ollama?.configured || state.cfg?.providers?.lmstudio?.configured || state.localDetected.length)
        : Boolean(state.cfg?.providers?.[p.id]?.hasKey);
      const isActive = activeTab === p.id;
      return `
        <button type="button"
                class="mp-provider-tab ${isViewing ? 'is-viewing' : ''} ${isConfigured ? 'is-configured' : ''} ${isActive ? 'is-active-selected' : ''}"
                data-provider="${p.id}"
                aria-pressed="${isViewing}">
          <span class="mp-provider-name">${esc(p.label)}</span>
        </button>
      `;
    }).join('');

    row.querySelectorAll('.mp-provider-tab').forEach(btn => {
      btn.addEventListener('click', () => {
        const nextTab = btn.dataset.provider;
        if (!nextTab || nextTab === state.viewingTab) return;
        state.viewingTab = nextTab;
        state.search = '';
        $('#mp-search-input').value = '';
        state.filter = 'all';
        for (const chip of host.querySelectorAll('.mp-filter-chip')) chip.classList.toggle('is-active', chip.dataset.filter === 'all');

        state.statusMessage = '';
        state.statusTone = '';
        state.showKey = false;
        renderProviders();
        renderAuthCard();
        void ensureModelsLoaded(getAuthTargetProvider()).then(() => renderModels());
      });
    });
  }

  function renderAuthCard() {
    const card = $('#mp-auth-card');
    if (!card) return;
    const pid = getAuthTargetProvider();
    const info = state.cfg?.providers?.[pid] || {};
    const tabMeta = PROVIDER_ORDER.find(p => p.id === state.viewingTab) || PROVIDER_ORDER[0];
    const isLocal = state.viewingTab === 'local';
    const selectedText = state.draftSelection?.model
      ? `Selected: <strong>${esc(state.draftSelection.model)}</strong>`
      : '';

    if (isLocal) {
      const baseVal = state.baseUrlDrafts[pid] ?? info.baseUrl ?? (pid === 'lmstudio' ? 'http://127.0.0.1:1234/v1' : 'http://localhost:11434');
      card.innerHTML = `
        <div class="mp-auth-head">
          <div class="mp-auth-title">
            <span>Local Runtime</span>
            <div class="mp-local-engines" role="group" aria-label="Local engine">
              <button type="button" class="mp-engine-chip ${state.localEngine === 'ollama' ? 'is-active' : ''}" data-engine="ollama">Ollama</button>
              <button type="button" class="mp-engine-chip ${state.localEngine === 'lmstudio' ? 'is-active' : ''}" data-engine="lmstudio">LM Studio</button>
            </div>
            <span class="mp-pill ${info.configured ? 'is-ok' : ''}">${info.configured ? 'Detected' : 'Offline endpoint'}</span>
          </div>
          <div class="mp-selected-hint">${selectedText}</div>
        </div>
        <div class="mp-auth-row">
          <input type="url" class="mp-input" id="mp-endpoint-input" value="${esc(baseVal)}" aria-label="Local endpoint URL" placeholder="http://localhost:11434" />
          <button type="button" class="mp-btn" id="mp-test-btn" ${state.testingKey ? 'disabled' : ''}>${state.testingKey ? 'Testing…' : 'Test'}</button>
        </div>
        <div class="mp-status-line ${state.statusTone}" id="mp-status-line" role="status">${esc(state.statusMessage)}</div>
      `;

      card.querySelectorAll('.mp-engine-chip').forEach(btn => {
        btn.addEventListener('click', () => {
          state.localEngine = btn.dataset.engine || 'ollama';
          state.statusMessage = '';
          state.statusTone = '';
          renderAuthCard();
          void ensureModelsLoaded(state.localEngine).then(() => renderModels());
        });
      });

      $('#mp-endpoint-input')?.addEventListener('input', (e) => {
        state.baseUrlDrafts[pid] = e.target.value;
      });
    } else {
      const keyVal = state.keyDrafts[pid] ?? '';
      const hasSaved = Boolean(info.hasKey);
      const placeholder = hasSaved
        ? `Saved (${info.maskedKey || '••••'}) — paste new key to replace`
        : (tabMeta.keyPlaceholder || 'Enter API key...');

      card.innerHTML = `
        <div class="mp-auth-head">
          <div class="mp-auth-title">
            <span>${esc(tabMeta.label)} API Key</span>
            <span class="mp-pill ${hasSaved ? 'is-ok' : 'is-warn'}">${hasSaved ? `Saved ${esc(info.maskedKey || '')}` : 'Not configured'}</span>
          </div>
          <div class="mp-selected-hint">${selectedText}</div>
        </div>
        <div class="mp-auth-row">
          <div class="mp-key-input-wrap">
            <input type="${state.showKey ? 'text' : 'password'}"
                   class="mp-input"
                   id="mp-apikey-input"
                   value="${esc(keyVal)}"
                   placeholder="${esc(placeholder)}"
                   aria-label="${esc(tabMeta.label)} API key"
                   autocomplete="off"
                   spellcheck="false" />
            <button type="button" class="mp-eye-btn" id="mp-eye-btn" aria-label="Toggle API key visibility">${state.showKey ? 'Hide' : 'Show'}</button>
          </div>
          <button type="button" class="mp-btn" id="mp-test-btn" ${state.testingKey ? 'disabled' : ''}>${state.testingKey ? 'Testing…' : 'Test'}</button>
        </div>
        <div class="mp-status-line ${state.statusTone}" id="mp-status-line" role="status">${esc(state.statusMessage)}</div>
      `;

      const inp = $('#mp-apikey-input');
      inp?.addEventListener('input', (e) => {
        state.keyDrafts[pid] = e.target.value;
      });
      inp?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          $('#mp-test-btn')?.click();
        }
      });
      $('#mp-eye-btn')?.addEventListener('click', () => {
        state.showKey = !state.showKey;
        renderAuthCard();
        $('#mp-apikey-input')?.focus();
      });
    }

    $('#mp-test-btn')?.addEventListener('click', async () => {
      const targetPid = getAuthTargetProvider();
      const draftKey = (state.keyDrafts[targetPid] || '').trim();
      const baseUrl = (state.baseUrlDrafts[targetPid] || '').trim() || undefined;
      const candidateModel = state.draftSelection?.provider === targetPid && state.draftSelection?.model
        ? state.draftSelection.model
        : state.cfg?.providers?.[targetPid]?.model;

      state.testingKey = true;
      state.statusTone = '';
      state.statusMessage = `Testing ${targetPid} connection…`;
      renderAuthCard();

      try {
        const res = await api.testConnection({
          provider: targetPid,
          ...(candidateModel ? { model: candidateModel } : {}),
          ...(draftKey ? { apiKey: draftKey } : {}),
          ...(baseUrl ? { baseUrl } : {}),
        });
        if (res?.ok) {
          state.cfg = await api.getConfig();
          if (draftKey) delete state.keyDrafts[targetPid];
          if (Array.isArray(res.models) && res.models.length) {
            state.modelsByProvider[targetPid] = res.models;
          } else {
            await ensureModelsLoaded(targetPid, { force: true, apiKey: draftKey });
          }
          if (res.modelUsed && (!state.draftSelection?.model || state.draftSelection.model === 'google/gemini-2.0-flash-exp:free' || state.draftSelection.provider === targetPid && state.cfg?.providers?.[targetPid]?.model === res.modelUsed)) {
            state.draftSelection = { provider: targetPid, model: res.modelUsed };
          }
          const loadedCount = (state.modelsByProvider[targetPid] || []).length;
          state.statusTone = 'is-ok';
          state.statusMessage = res.summary
            ? `Verified in ${res.latencyMs ?? 0}ms · ${res.summary}`
            : `Verified in ${res.latencyMs ?? 0}ms${loadedCount ? ` · ${loadedCount} models loaded` : ''}.`;
        } else {
          state.statusTone = 'is-error';
          state.statusMessage = res?.message || 'Connection test failed.';
        }
      } catch (err) {
        state.statusTone = 'is-error';
        state.statusMessage = err?.message || 'Connection test failed.';
      } finally {
        state.testingKey = false;
        renderHeader();
        renderProviders();
        renderAuthCard();
        renderModels();
      }
    });
  }

  function collectModelsForView() {
    const merged = new Map();
    const addModel = (m, defaultPid) => {
      if (!m?.id) return;
      const pid = m.provider || defaultPid;
      const key = `${pid}::${m.id}`;
      const existing = merged.get(key);
      merged.set(key, {
        ...existing,
        ...m,
        provider: pid,
        name: formatModelTitle(m.id, m.name || existing?.name),
        isLocal: Boolean(m.isLocal || pid === 'ollama' || pid === 'lmstudio'),
        isFree: Boolean(m.isFree || m.pricePer1M === 0 || pid === 'ollama' || pid === 'lmstudio' || /:free\b|openrouter\/free/i.test(m.id)),
      });
    };

    if (state.viewingTab === 'local' || state.filter === 'local') {
      for (const loc of state.localDetected) {
        addModel({
          id: loc.id || loc.name,
          name: loc.name || loc.id,
          provider: loc.provider || (loc.engine?.includes('LM') ? 'lmstudio' : 'ollama'),
          engine: loc.engine,
          baseUrl: loc.baseUrl,
          sizeGB: loc.sizeGB,
          live: loc.live,
          isLocal: true,
          isFree: true,
        }, 'ollama');
      }
      for (const eng of ['ollama', 'lmstudio']) {
        const fetched = Array.isArray(state.modelsByProvider[eng]) ? state.modelsByProvider[eng] : [];
        const fallback = (state.cfg?.providers?.[eng]?.models || []).map(id => ({ id, name: id, provider: eng, isLocal: true, isFree: true }));
        for (const m of [...fallback, ...fetched]) addModel(m, eng);
      }
    } else {
      const pid = state.viewingTab;
      const info = state.cfg?.providers?.[pid] || {};
      const fetched = Array.isArray(state.modelsByProvider[pid]) ? state.modelsByProvider[pid] : [];
      const fallback = (info.models || []).map(id => ({
        id,
        name: formatModelTitle(id),
        provider: pid,
        isFree: /:free\b|openrouter\/free/i.test(id) || (pid === 'gemini' && /flash/i.test(id)) || pid === 'groq',
      }));
      for (const m of [...fallback, ...fetched]) addModel(m, pid);
    }

    let list = Array.from(merged.values());
    if (state.filter === 'free') {
      list = list.filter(m => m.isFree);
    } else if (state.filter === 'paid') {
      list = list.filter(m => !m.isFree && !m.isLocal);
    } else if (state.filter === 'local') {
      list = list.filter(m => m.isLocal);
    }

    const q = state.search.trim().toLowerCase();
    if (q) {
      list = list.filter(m =>
        String(m.id).toLowerCase().includes(q) ||
        String(m.name || '').toLowerCase().includes(q) ||
        String(m.engine || '').toLowerCase().includes(q) ||
        String(m.provider || '').toLowerCase().includes(q)
      );
      if (!list.some(m => String(m.id).toLowerCase() === q)) {
        const targetPid = getAuthTargetProvider();
        list.unshift({
          id: state.search.trim(),
          name: `Use custom ID: ${state.search.trim()}`,
          provider: targetPid,
          isLocal: targetPid === 'ollama' || targetPid === 'lmstudio',
          isFree: targetPid === 'ollama' || targetPid === 'lmstudio',
          custom: true,
        });
      }
    }
    return list;
  }

  function renderFooter() {
    const footer = $('#mp-footer-status');
    const saveBtn = $('#mp-save-btn');
    const sel = state.draftSelection;
    if (footer) {
      if (sel?.model) {
        const lbl = PROVIDER_ORDER.find(p => p.id === toViewTab(sel.provider))?.label || sel.provider;
        footer.textContent = `Selected: ${lbl} · ${sel.model}`;
      } else {
        footer.textContent = 'Pick a model above and click Save to apply.';
      }
    }
    if (saveBtn) {
      saveBtn.disabled = state.saving || state.testingKey;
      saveBtn.textContent = state.saving ? 'Saving…' : 'Save';
    }
  }

  function renderModels() {
    const grid = $('#mp-models-grid');
    if (!grid) return;

    if (state.loadingModels) {
      grid.innerHTML = `<div class="mp-status-line" style="grid-column:1 / -1;padding:18px 4px;">Loading models…</div>`;
      return;
    }

    const list = collectModelsForView();
    if (!list.length) {
      grid.innerHTML = `<div class="mp-status-line" style="grid-column:1 / -1;padding:18px 4px;">No models matched this filter. Type a model ID above or switch filter.</div>`;
      return;
    }

    const activePid = state.cfg?.selectedProvider;
    const activeModel = state.cfg?.providers?.[activePid]?.model;
    const draftPid = state.draftSelection?.provider;
    const draftModel = state.draftSelection?.model;

    grid.innerHTML = list.map(m => {
      const targetPid = m.provider || getAuthTargetProvider();
      const isSelected = draftPid === targetPid && draftModel === m.id;
      const isActive = activePid === targetPid && activeModel === m.id;
      const tags = [];
      if (!m.custom && m.name !== m.id) tags.push(m.id);
      if (m.custom) tags.push('Custom model');
      else if (m.live) tags.push('Running locally');
      else if (m.engine) tags.push(m.engine);
      else if (m.isLocal) tags.push(targetPid === 'lmstudio' ? 'LM Studio' : 'Ollama');
      if (m.sizeGB) tags.push(`${m.sizeGB} GB`);
      const ctxLabel = fmtContextShort(m.contextWindow);
      if (ctxLabel) tags.push(ctxLabel);
      if (!m.custom && !m.isLocal) {
        if (m.isFree) tags.push('Free');
        else tags.push(m.accessible === false ? 'Paid · No credits' : 'Paid');
      }
      const sub = tags.join(' · ') || targetPid;

      let pillClass = '';
      let pillText = 'Select';
      if (isSelected && isActive) {
        pillClass = 'is-ok';
        pillText = 'Active';
      } else if (isSelected) {
        pillClass = 'is-picked';
        pillText = 'Selected';
      } else if (isActive) {
        pillClass = 'is-ok';
        pillText = 'Active';
      }

      return `
        <button type="button" class="mp-model-card ${isSelected ? 'is-selected' : ''} ${isActive ? 'is-active-live' : ''}" data-provider="${esc(targetPid)}" data-model="${esc(m.id)}" data-baseurl="${esc(m.baseUrl || '')}">
          <div class="mp-model-meta">
            <span class="mp-model-name">${esc(m.name || m.id)}</span>
            <span class="mp-model-sub">${esc(sub)}</span>
          </div>
          <span class="mp-pill ${pillClass}">${pillText}</span>
        </button>
      `;
    }).join('');

    grid.querySelectorAll('.mp-model-card').forEach(card => {
      card.addEventListener('click', () => {
        const provider = card.dataset.provider;
        const model = card.dataset.model;
        if (!provider || !model) return;
        state.draftSelection = { provider, model, baseUrl: card.dataset.baseurl || '' };
        renderAuthCard();
        renderModels();
        renderFooter();
      });
    });
  }

  async function ensureModelsLoaded(pid, { force = false, apiKey = '' } = {}) {
    if (!pid) return;
    if (!force && Array.isArray(state.modelsByProvider[pid]) && state.modelsByProvider[pid].length) return;
    state.loadingModels = true;
    renderModels();
    try {
      if (pid === 'ollama' || pid === 'lmstudio' || pid === 'local') {
        const [det, list] = await Promise.all([
          api.detectLocal?.().catch(() => null),
          api.listModels?.(pid).catch(() => []),
        ]);
        if (Array.isArray(det?.models)) state.localDetected = det.models;
        if (Array.isArray(list)) state.modelsByProvider[pid] = list;
      } else {
        const opts = apiKey ? { apiKey } : undefined;
        const list = await api.listModels?.(pid, opts).catch(() => []);
        if (Array.isArray(list)) state.modelsByProvider[pid] = list;
      }
    } finally {
      state.loadingModels = false;
    }
  }

  function closePopup() {
    if (standalone) {
      window.sakhi?.models?.close?.();
    } else {
      window.removeEventListener('keydown', onKeyDown);
      host.remove();
      overlayRoot = null;
    }
    onClose?.();
  }

  const onKeyDown = (e) => {
    if (e.key === 'Escape') closePopup();
  };
  window.addEventListener('keydown', onKeyDown);

  $('#mp-close-btn')?.addEventListener('click', closePopup);
  $('#mp-refresh-btn')?.addEventListener('click', async () => {
    const targetPid = getAuthTargetProvider();
    const typedKey = (state.keyDrafts[targetPid] || '').trim();
    state.cfg = await api.getConfig();
    await ensureModelsLoaded(targetPid, { force: true, apiKey: typedKey });
    renderHeader();
    renderProviders();
    renderAuthCard();
    renderModels();
  });

  $('#mp-search-input')?.addEventListener('input', (e) => {
    state.search = e.target.value;
    renderModels();
  });

  $('#mp-filter-group')?.querySelectorAll('.mp-filter-chip').forEach(btn => {
    btn.addEventListener('click', () => {
      state.filter = btn.dataset.filter || 'all';
      $('#mp-filter-group')?.querySelectorAll('.mp-filter-chip').forEach(c => c.classList.toggle('is-active', c === btn));
      if (state.filter === 'local') state.viewingTab = 'local';
      renderProviders();
      renderAuthCard();
      void ensureModelsLoaded(getAuthTargetProvider()).then(() => renderModels());
    });
  });

  $('#mp-save-btn')?.addEventListener('click', async () => {
    const selProvider = state.draftSelection?.provider || getAuthTargetProvider();
    const selModel = state.draftSelection?.model || state.cfg?.providers?.[selProvider]?.model;
    const draftKey = (state.keyDrafts[selProvider] || '').trim();
    const baseUrl = state.draftSelection?.baseUrl || (state.baseUrlDrafts[selProvider] || '').trim() || undefined;
    if (!selProvider) return;
    state.saving = true;
    renderFooter();
    try {
      state.cfg = await api.setConfig({
        provider: selProvider,
        ...(selModel ? { model: selModel } : {}),
        ...(draftKey ? { apiKey: draftKey } : {}),
        ...(baseUrl ? { baseUrl } : {}),
        select: true,
      });
      if (draftKey) delete state.keyDrafts[selProvider];
      closePopup();
    } catch (err) {
      state.statusTone = 'is-error';
      state.statusMessage = err?.message || 'Could not save settings.';
      renderAuthCard();
    } finally {
      state.saving = false;
      renderFooter();
    }
  });

  async function initData(requestedProvider) {
    state.cfg = await api.getConfig();
    const activePid = requestedProvider || state.cfg?.selectedProvider || 'openrouter';
    state.viewingTab = toViewTab(activePid);
    if (activePid === 'ollama' || activePid === 'lmstudio') state.localEngine = activePid;
    state.draftSelection = {
      provider: activePid,
      model: state.cfg?.providers?.[activePid]?.model || '',
    };
    renderHeader();
    renderProviders();
    renderAuthCard();
    renderModels();
    renderFooter();
    void ensureModelsLoaded(getAuthTargetProvider()).then(() => {
      if (!host.isConnected) return;
      renderProviders();
      renderModels();
    });
  }

  if (standalone) {
    window.sakhi?.models?.onOpen?.(opts => {
      void initData(opts?.provider);
    });
  }
  await initData(initialProvider);
  return host;
}

export function openModelSelectionPopup(opts = {}) {
  if (window.sakhi?.models?.open && !window.location.search.includes('mode=models')) {
    if (typeof __SAKHI_MOCK__ !== 'undefined' && __SAKHI_MOCK__) {
      void mountModelPopup({ standalone: false, provider: opts?.provider });
      return;
    }
    void window.sakhi.models.open(opts);
    return;
  }
  void mountModelPopup({ standalone: false, provider: opts?.provider });
}
