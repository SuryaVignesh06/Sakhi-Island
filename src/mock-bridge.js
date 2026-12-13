// mock-bridge.js — Browser-safe mock implementing the complete window.sakhi IPC contract (SPEC B7 + v5 extensions)
import { mountGeminiEdgeGlow } from './widget/edge-glow.js';

if (typeof window !== 'undefined' && !window.sakhi) {
  const circleListeners = new Set();
  let updatePreviewGlow;
  let clipHistory = [
    { id: 'c1', type: 'link', content: 'https://github.com/sakhi-ai/sakhi-desktop', owner: 'Browser', pinned: true, ts: Date.now() - 3600000 },
    { id: 'c2', type: 'text', content: 'npm run dev:web', owner: 'Terminal', pinned: false, ts: Date.now() - 1800000 },
    { id: 'c3', type: 'code', content: 'export function spring({ stiffness = 180, damping = 24 })', owner: 'Editor', pinned: false, ts: Date.now() - 900000 },
    { id: 'c4', type: 'code', content: 'linear-gradient(160deg, #0b0b0d 0%, color-mix(in srgb, var(--hue) 55%, #000) 100%)', owner: 'Editor', pinned: false, ts: Date.now() - 300000 }
  ];
  let clipListeners = [];
  let clipPaused = false;
  const readVoiceAgents = () => JSON.parse(localStorage.getItem('sakhi-preview-voice-agents') || '[]');
  const writeVoiceAgents = (agents) => localStorage.setItem('sakhi-preview-voice-agents', JSON.stringify(agents));

  let phoneInvitation;
  window.sakhiPairingPreview = {
    async openPairing() {
      phoneInvitation = {
        id: 'preview', code: '000000', state: 'pending', secondsRemaining: 60,
        addresses: ['192.0.2.1'], url: null,
      };
      return { session: phoneInvitation };
    },
    async readPairing() { return { session: phoneInvitation }; },
    async cancelPairing() { phoneInvitation = null; },
  };

  const mockPlaylist = [
    {
      title: 'Syndrom',
      artist: 'Viktor Sheen',
      album: 'Planeta Opic',
      duration: 152,
      pos: 48,
      playing: true,
      art: ''
    },
    {
      title: 'Midnight City',
      artist: 'M83',
      album: 'Hurry Up, We\'re Dreaming',
      duration: 243,
      pos: 62,
      playing: true,
      art: ''
    },
    {
      title: 'Blinding Lights',
      artist: 'The Weeknd',
      album: 'After Hours',
      duration: 200,
      pos: 84,
      playing: true,
      art: ''
    }
  ];
  let mockTrackIdx = 0;
  let currentTrack = { ...mockPlaylist[0] };
  let trackListeners = [];
  let timelineListeners = [];

  let currentVolume = 72;
  let currentBrightness = 86;
  const volumeListeners = [];
  const brightnessListeners = [];
  const activityListeners = new Set();

  const deviceListeners = {
    connect: [],
    disconnect: [],
    battery: []
  };

  const voiceListeners = {
    transcript: [],
    responseToken: [],
    done: []
  };

  let awayMode = false;
  let securityMode = true;

  const configListeners = new Set();
  const boundsListeners = new Set();
  const modeListeners = new Set();
  const chatStateListeners = new Set();
  const modelOpenListeners = new Set();
  const dictationHotkeyListeners = new Set();
  let mockDictationHotkey = 'CapsLock';
  const recordingListeners = new Set();
  let mockRecording = { recording: false, phase: 'idle', startedAt: null };
  let mockActiveSince = null;
  function setMockRecording(recording, mic = false) {
    mockActiveSince = recording ? performance.now() : null;
    mockRecording = {
      recording,
      phase: recording ? 'recording' : 'idle',
      startedAt: recording ? Date.now() : null,
      elapsedMs: 0,
    };
    recordingListeners.forEach(listener => listener({ ...mockRecording, mic }));
    return { ok: true, ...mockRecording };
  }
  let mockPrivacyMode = 'ON';

  window.sakhi = {
    activity: {
      onEvent(fn) { activityListeners.add(fn); return () => activityListeners.delete(fn); },
      callAction: async () => ({ ok: true }),
      dismissCall() {},
    },
    win: {
      resize(w, h) {
        // Mock window resize
      },
      setInteractive(bool) {
        // Mock hit-test response
      },
      async getDisplay() {
        return {
          width: window.innerWidth || 1920,
          height: window.innerHeight || 1080,
          scaleFactor: window.devicePixelRatio || 1
        };
      },
      async getContentProtection() {
        return true;
      },
      setContentProtection() {},
      onBoundsSynced(fn) {
        boundsListeners.add(fn);
        return () => boundsListeners.delete(fn);
      },
      setPlacement(placement) {
        console.log('[sakhi.win.setPlacement]', placement);
      },
      setStageFullscreen(on) {
        console.log('[sakhi.win.setStageFullscreen]', on);
      },
      setFocusable(on) {
        console.log('[sakhi.win.setFocusable]', on);
      },
      focus() {
        console.log('[sakhi.win.focus]');
      },
      setWisprRegion(rects) {
        console.log('[sakhi.win.setWisprRegion]', rects);
      },
      setWisprFocusable(on) {
        console.log('[sakhi.win.setWisprFocusable]', on);
      },
      moveWispr(dx, dy) {
        console.log('[sakhi.win.moveWispr]', dx, dy);
      }
    },

    screen: {
      async capture(opts = {}) {
        return {
          png: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
          ocrText: 'Sakhi Desktop Assistant — OCR text extracted locally from screen buffer.'
        };
      }
    },

    readScreenOcr: () => window.sakhi.actions.run('read-screen'),
    foregroundApp: async () => 'You’re using ChatGPT.\n\nWindow: Browser preview',
    actions: {
      async run(id) {
        console.log('[sakhi.actions.run]', id);
        if (id === 'read-screen') return { ok: true, ocrText: 'Sakhi Desktop Assistant\nExample text from the browser fixture.' };
        if (id === 'record-screen' || id === 'screen-rec') {
          return { ...setMockRecording(!mockRecording.recording), action: 'screen-rec' };
        }
        if (id === 'away-mode') {
          window.__mockAway = !window.__mockAway;
          return { ok: true, action: 'away-mode', away: Boolean(window.__mockAway) };
        }
        if (id === 'watch-screen') {
          window.__mockWatch = !window.__mockWatch;
          return { ok: true, action: 'watch-screen', watching: Boolean(window.__mockWatch) };
        }
        if (id === 'laptop-health') {
          return { ok: true, action: 'system-info', stats: { cpu: 18, ram: 42, disk: 51, battery: 91 } };
        }
        return { ok: true, action: id };
      }
    },

    wake: {
      wakeListeners: [],
      start() { console.log('[sakhi.wake.start]'); },
      stop() { console.log('[sakhi.wake.stop]'); },
      onWake(cb) {
        this.wakeListeners.push(cb);
        return () => { this.wakeListeners = this.wakeListeners.filter(l => l !== cb); };
      },
      setSensitivity(n) { console.log('[sakhi.wake.setSensitivity]', n); }
    },

    glow: {
      async set(options) {
        if (!updatePreviewGlow && options.drawMode) updatePreviewGlow = mountGeminiEdgeGlow(document.body);
        updatePreviewGlow?.(options);
      },
      emitRegion({ bounds }) {
        updatePreviewGlow?.({ mode: 'idle', drawMode: false, clearCircle: true });
        if (!bounds) {
          for (const listener of circleListeners) listener({ cancelled: true });
          return;
        }
        const canvas = document.createElement('canvas');
        const context = canvas.getContext('2d');
        context.fillStyle = '#192231';
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.fillStyle = '#fff';
        context.font = '20px system-ui';
        context.fillText('Example screen selection', 20, 44);
        const preview = canvas.toDataURL('image/jpeg');
        for (const listener of circleListeners) listener({ bounds: { ...bounds, displayId: 'preview' }, preview });
      },
      onRegionCircled(listener) {
        circleListeners.add(listener);
        return () => circleListeners.delete(listener);
      },
    },
    voiceAgents: {
      async list() { return readVoiceAgents(); },
      async save(id, name, instructions) {
        if (!name || !instructions) throw new Error('Name and instructions are required.');
        const handle = 'custom-' + (name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'agent');
        const agents = readVoiceAgents();
        if (agents.some(agent => agent.handle === handle && agent.id !== id)) throw new Error('That agent name is already in use.');
        const agent = { id: id || crypto.randomUUID(), handle, name, instructions, status: 'active' };
        writeVoiceAgents([...agents.filter(item => item.id !== id), agent]);
        return agent;
      },
      async remove(id) { writeVoiceAgents(readVoiceAgents().filter(agent => agent.id !== id)); }
    },
    ai: {
      ask({ text, ocrText, context }) {
        const listeners = { phase: [], token: [], done: [], error: [], permission: [] };
        let cancelled = false;
        const emitter = {
          onPhase: (cb) => { listeners.phase.push(cb); return emitter; },
          onToken: (cb) => { listeners.token.push(cb); return emitter; },
          onPermission: (cb) => { listeners.permission.push(cb); return emitter; },
          onDone: (cb) => { listeners.done.push(cb); return emitter; },
          onError: (cb) => { listeners.error.push(cb); return emitter; },
          cancel: () => { cancelled = true; }
        };
        setTimeout(async () => {
          if (cancelled) return;
          try {
            const q = String(text || '');
            const mockAgent =
              /\b(ultron|debug|crash|code|refactor|stack|bug|api|architect)\b/i.test(q) ? 'ultron'
              : /\b(edith|screenshot|screen|organi[sz]e|find|search|download|file|browser)\b/i.test(q) ? 'edith'
              : /\b(dum-?e|dummy|folder|notepad|calculator)\b/i.test(q) ? 'dume'
              : /\b(friday|hey|hi|hello|talk|music|joke|relax)\b/i.test(q) ? 'friday'
              : 'vision';
            if (context?.cropBounds) {
              const reply = 'This is a simulated explanation of the selected area in the browser preview.';
              listeners.phase.forEach(cb => cb('responding', { agent: 'edith' }));
              listeners.token.forEach(cb => cb(reply));
              listeners.done.forEach(cb => cb(reply, {}));
              return;
            }
            listeners.phase.forEach(cb => cb('thinking', { agent: mockAgent }));
            await new Promise(r => setTimeout(r, 450));
            if (cancelled) return;
            listeners.phase.forEach(cb => cb('searching', { agent: mockAgent }));
            await new Promise(r => setTimeout(r, 450));
            if (cancelled) return;
            listeners.phase.forEach(cb => cb('planning', { agent: mockAgent }));
            await new Promise(r => setTimeout(r, 450));
            if (cancelled) return;
            listeners.phase.forEach(cb => cb('responding', { agent: mockAgent }));

            if (/\b(find|search|locate)\b.*\bfile/i.test(q)) {
              const mockFiles = [
                { name: 'Sakhi_Architecture_Notes.pdf', path: 'Documents\\Sakhi_Architecture_Notes.pdf', location: 'C:\\Users\\Demo\\Documents\\Sakhi_Architecture_Notes.pdf', bytes: 248120 },
                { name: 'Resume_2026.docx', path: 'Downloads\\Resume_2026.docx', location: 'C:\\Users\\Demo\\Downloads\\Resume_2026.docx', bytes: 92400 },
                { name: 'Project_Plan.md', path: 'Desktop\\Project_Plan.md', location: 'C:\\Users\\Demo\\Desktop\\Project_Plan.md', bytes: 14200 }
              ];
              const reply = 'I found 3 matching files across your folders.';
              listeners.phase.forEach(cb => cb('done'));
              listeners.done.forEach(cb => cb(reply, { files: mockFiles }));
              return;
            }

            const reply = `I'm right here with you. ${ocrText ? `I checked "${ocrText.slice(0, 60)}..."` : 'Ask me to open YouTube, search your files, or talk through anything.'}`;
            for (const word of reply.split(' ')) {
              if (cancelled) return;
              listeners.token.forEach(cb => cb(word + ' '));
              await new Promise(r => setTimeout(r, 30));
            }
            if (cancelled) return;
            listeners.phase.forEach(cb => cb('done'));
            listeners.done.forEach(cb => cb(reply, {}));
          } catch (e) {
            listeners.phase.forEach(cb => cb('error'));
            listeners.error.forEach(cb => cb(e));
          }
        }, 50);
        return emitter;
      },
      async answerPermission({ id, granted } = {}) {
        return { ok: true, id, granted: Boolean(granted) };
      },
      async getConfig() {
        window.__mockAiConfig ??= {
          selectedProvider: 'gemini',
          hasAnyProvider: true,
          providers: {
            gemini: { id: 'gemini', label: 'Gemini', configured: true, hasKey: true, maskedKey: '••••geXw', model: 'gemini-2.5-flash', models: ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash'], baseUrl: 'https://generativelanguage.googleapis.com/v1beta' },
            openai: { id: 'openai', label: 'OpenAI', configured: false, hasKey: false, maskedKey: '', model: 'gpt-4o-mini', models: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1'], baseUrl: 'https://api.openai.com/v1' },
            anthropic: { id: 'anthropic', label: 'Claude', configured: false, hasKey: false, maskedKey: '', model: 'claude-3-5-sonnet-latest', models: ['claude-3-5-sonnet-latest', 'claude-sonnet-4-20250514'], baseUrl: 'https://api.anthropic.com/v1' },
            openrouter: { id: 'openrouter', label: 'OpenRouter', configured: false, hasKey: false, maskedKey: '', model: 'anthropic/claude-sonnet-4', models: ['anthropic/claude-sonnet-4', 'openai/gpt-4o'], baseUrl: 'https://openrouter.ai/api/v1' },
            groq: { id: 'groq', label: 'Groq', configured: false, hasKey: false, maskedKey: '', model: 'llama-3.3-70b-versatile', models: ['llama-3.3-70b-versatile', 'mixtral-8x7b-32768'], baseUrl: 'https://api.groq.com/openai/v1' },
            ollama: { id: 'ollama', label: 'Ollama', configured: false, hasKey: false, maskedKey: '', model: 'llama3.2', models: ['llama3.2', 'qwen2.5'], baseUrl: 'http://localhost:11434' },
            lmstudio: { id: 'lmstudio', label: 'LM Studio', configured: false, hasKey: false, maskedKey: '', model: 'local-model', models: ['local-model'], baseUrl: 'http://127.0.0.1:1234/v1' }
          }
        };
        return window.__mockAiConfig;
      },
      async setConfig(patch = {}) {
        const cfg = await this.getConfig();
        const id = patch.provider || patch.selectedProvider || cfg.selectedProvider;
        if (patch.select !== false && cfg.providers[id]) cfg.selectedProvider = id;
        if (cfg.providers[id]) {
          if (patch.model) cfg.providers[id].model = patch.model;
          if (patch.baseUrl) cfg.providers[id].baseUrl = patch.baseUrl;
          if (patch.apiKey) {
            cfg.providers[id].hasKey = true;
            cfg.providers[id].configured = true;
            cfg.providers[id].maskedKey = `••••${String(patch.apiKey).slice(-4)}`;
          }
        }
        cfg.hasAnyProvider = Boolean(cfg.providers[cfg.selectedProvider]?.configured);
        configListeners.forEach(cb => { try { cb(cfg); } catch {} });
        return cfg;
      },
      onConfigChanged(cb) {
        configListeners.add(cb);
        return () => configListeners.delete(cb);
      },
      async testConnection(patch = {}) {
        await new Promise((r) => setTimeout(r, 140));
        const cfg = await this.getConfig();
        const p = cfg.providers[patch.provider || cfg.selectedProvider];
        if (!patch.apiKey && !p?.hasKey && patch.provider !== 'ollama' && patch.provider !== 'lmstudio') {
          return { ok: false, errorCode: 'NO_KEY', message: 'Enter an API key first.', latencyMs: 0 };
        }
        return { ok: true, latencyMs: 142, reply: 'OK' };
      },
      async detectLocal() {
        return {
          scannedAt: Date.now(),
          ollamaRunning: true,
          models: [
            { id: 'gemma3:4b', name: 'gemma3:4b', engine: 'Ollama', provider: 'ollama', baseUrl: 'http://localhost:11434', live: true, sizeGB: 3.1 },
            { id: 'qwen2.5:7b', name: 'qwen2.5:7b', engine: 'Ollama', provider: 'ollama', baseUrl: 'http://localhost:11434', live: true, sizeGB: 4.7 },
            { id: 'llama3.2:latest', name: 'llama3.2:latest', engine: 'Ollama', provider: 'ollama', baseUrl: 'http://localhost:11434', live: true, sizeGB: 2.0 },
            { id: 'qwen2.5-coder-14b-instruct', name: 'qwen2.5-coder-14b-instruct', engine: 'LM Studio', provider: 'lmstudio', baseUrl: 'http://127.0.0.1:1234/v1', live: true, sizeGB: 8.5 }
          ]
        };
      },
      async listModels(providerId) {
        if (providerId === 'openrouter') {
          return [
            { id: 'openrouter/free', name: 'OpenRouter Free Auto', isFree: true, accessible: true },
            { id: 'meta-llama/llama-3.3-70b-instruct:free', name: 'Llama 3.3 70B', isFree: true, accessible: true },
            { id: 'google/gemma-3-27b-it:free', name: 'Gemma 3 27B', isFree: true, accessible: true },
            { id: 'qwen/qwen3-32b:free', name: 'Qwen 3 32B', isFree: true, accessible: true },
            { id: 'anthropic/claude-sonnet-4', name: 'Claude Sonnet 4', isFree: false, accessible: false },
            { id: 'openai/gpt-4o', name: 'GPT-4o', isFree: false, accessible: false },
            { id: 'google/gemini-2.5-flash', name: 'Gemini 2.5 Flash', isFree: false, accessible: false }
          ];
        }
        if (providerId === 'gemini') {
          return [
            { id: 'gemini-2.5-flash', name: 'Gemini 2.5 Flash', isFree: true, pricePer1M: 0 },
            { id: 'gemini-2.5-pro', name: 'Gemini 2.5 Pro', isFree: false, pricePer1M: 1.25 },
            { id: 'gemini-2.5-flash-lite', name: 'Gemini 2.5 Flash Lite', isFree: true, pricePer1M: 0 },
            { id: 'gemini-2.0-flash', name: 'Gemini 2.0 Flash', isFree: true, pricePer1M: 0 }
          ];
        }
        if (providerId === 'anthropic') {
          return [
            { id: 'claude-sonnet-4-20250514', name: 'Claude Sonnet 4', isFree: false, pricePer1M: 3 },
            { id: 'claude-3-7-sonnet-latest', name: 'Claude 3.7 Sonnet', isFree: false, pricePer1M: 3 },
            { id: 'claude-3-5-sonnet-latest', name: 'Claude 3.5 Sonnet', isFree: false, pricePer1M: 3 },
            { id: 'claude-3-5-haiku-latest', name: 'Claude 3.5 Haiku', isFree: false, pricePer1M: 0.8 }
          ];
        }
        if (providerId === 'openai') {
          return [
            { id: 'gpt-4o-mini', name: 'GPT-4o Mini', isFree: false, pricePer1M: 0.15 },
            { id: 'gpt-4o', name: 'GPT-4o', isFree: false, pricePer1M: 2.5 },
            { id: 'gpt-4.1', name: 'GPT-4.1', isFree: false, pricePer1M: 2.0 },
            { id: 'gpt-4.1-mini', name: 'GPT-4.1 Mini', isFree: false, pricePer1M: 0.4 },
            { id: 'o4-mini', name: 'o4 Mini', isFree: false, pricePer1M: 1.1 }
          ];
        }
        if (providerId === 'groq') {
          return [
            { id: 'llama-3.3-70b-versatile', name: 'Llama 3.3 70B Versatile', isFree: true, pricePer1M: 0 },
            { id: 'llama-3.1-8b-instant', name: 'Llama 3.1 8B Instant', isFree: true, pricePer1M: 0 },
            { id: 'deepseek-r1-distill-llama-70b', name: 'DeepSeek R1 Distill Llama 70B', isFree: true, pricePer1M: 0 },
            { id: 'qwen-qwq-32b', name: 'Qwen QwQ 32B', isFree: true, pricePer1M: 0 },
            { id: 'mixtral-8x7b-32768', name: 'Mixtral 8x7B 32K', isFree: true, pricePer1M: 0 }
          ];
        }
        if (providerId === 'local' || providerId === 'ollama' || providerId === 'lmstudio') {
          const d = await this.detectLocal();
          return d.models
            .filter(m => providerId === 'local' || m.provider === providerId || providerId === 'lmstudio')
            .map(m => ({ id: m.name, name: m.name, provider: m.provider, engine: m.engine, baseUrl: m.baseUrl, sizeGB: m.sizeGB, live: m.live, isLocal: true, isFree: true }));
        }
        return [];
      }
    },

    capture: {
      async screen(opts = {}) {
        console.log('[sakhi.capture.screen]', opts);
        return {
          png: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
          width: 1920,
          height: 1080
        };
      }
    },

    ocr: {
      async image(png, langs = 'eng') {
        console.log('[sakhi.ocr.image]', langs);
        return {
          text: 'Sakhi Desktop Assistant — Extracted Text Preview.\nHigh accuracy OCR completed locally without cloud models.',
          lines: [
            { text: 'Sakhi Desktop Assistant', box: [100, 100, 400, 140] },
            { text: 'High accuracy OCR completed locally', box: [100, 150, 600, 190] }
          ],
          confidence: 96.5
        };
      }
    },

    file: {
      pathFor(file) {
        return file.name || 'mock-file.pdf';
      },
      async info(path) {
        const isPdf = path.endsWith('.pdf');
        const isImg = /\.(png|jpe?g|webp|gif)$/i.test(path);
        return {
          name: path.split(/[\\/]/).pop() || path,
          size: 1258291,
          kind: isPdf ? 'pdf' : isImg ? 'image' : 'docx',
          pages: isPdf ? 12 : undefined,
          mtime: Date.now() - 60000,
          thumb: undefined
        };
      },
      async extract(path, onProgress) {
        if (onProgress) onProgress(50);
        return {
          kind: 'pdf',
          text: 'Executive Summary: This document outlines the technical architecture for Sakhi Island v5. The system operates locally with zero cloud dependencies for text reading, OCR, and TTS.',
          truncated: false
        };
      },
      startDrag(path) {
        console.log('[sakhi.file.startDrag]', path);
      },
      async open(path) {
        console.log('[sakhi.file.open]', path);
        return { ok: true };
      },
      async reveal(path) {
        console.log('[sakhi.file.reveal]', path);
        return { ok: true };
      }
    },

    clipboard: {
      async list() {
        return { items: [...clipHistory], paused: clipPaused };
      },
      async copy(id) {
        const item = clipHistory.find(i => i.id === id);
        if (!item || !navigator.clipboard) return false;
        await navigator.clipboard.writeText(item.content);
        return true;
      },
      pin(id, on) {
        const item = clipHistory.find(i => i.id === id);
        if (item) item.pinned = on;
        clipListeners.forEach(cb => cb({ items: clipHistory, paused: clipPaused }));
      },
      remove(id) {
        clipHistory = clipHistory.filter(i => i.id !== id);
        clipListeners.forEach(cb => cb({ items: clipHistory, paused: clipPaused }));
      },
      clear() {
        clipHistory = clipHistory.filter(item => item.pinned);
        clipListeners.forEach(cb => cb({ items: clipHistory, paused: clipPaused }));
      },
      setPaused(on) {
        clipPaused = on;
        clipListeners.forEach(cb => cb({ items: clipHistory, paused: clipPaused }));
      },
      onChange(cb) {
        clipListeners.push(cb);
        return () => { clipListeners = clipListeners.filter(l => l !== cb); };
      }
    },

    sys: {
      async health() {
        return {
          battery: { percent: 92, charging: false, healthPct: 98 },
          cpu: 8,
          ram: 76,
          ramUsedGB: 11.8,
          ramTotalGB: 16.0,
          disk: 34,
          diskUsedGB: 164.2,
          diskTotalGB: 475.0,
          tempC: 41,
          net: { down: 4200, up: 1800 }
        };
      },
      showDesktop() {
        console.log('[sakhi.sys.showDesktop]');
      },
      lock() {
        console.log('[sakhi.sys.lock]');
      },
      playPause() {
        currentTrack.playing = !currentTrack.playing;
        trackListeners.forEach(cb => cb(currentTrack));
      },
      async getBrightness() {
        return currentBrightness;
      },
      async setBrightness(val) {
        currentBrightness = Math.max(0, Math.min(100, Math.round(val)));
        brightnessListeners.forEach(cb => cb(currentBrightness));
        return currentBrightness;
      },
      async getVolume() {
        return currentVolume;
      },
      async setVolume(val) {
        currentVolume = Math.max(0, Math.min(100, Math.round(val)));
        volumeListeners.forEach(cb => cb(currentVolume));
        return currentVolume;
      },
      volume: {
        async get() { return currentVolume; },
        async set(val) {
          currentVolume = Math.max(0, Math.min(100, Math.round(val)));
          volumeListeners.forEach(cb => cb(currentVolume));
          return currentVolume;
        },
        onChange(cb) {
          volumeListeners.push(cb);
          return () => {
            const idx = volumeListeners.indexOf(cb);
            if (idx >= 0) volumeListeners.splice(idx, 1);
          };
        }
      },
      brightness: {
        async get() { return currentBrightness; },
        async set(val) {
          currentBrightness = Math.max(0, Math.min(100, Math.round(val)));
          brightnessListeners.forEach(cb => cb(currentBrightness));
          return currentBrightness;
        },
        onChange(cb) {
          brightnessListeners.push(cb);
          return () => {
            const idx = brightnessListeners.indexOf(cb);
            if (idx >= 0) brightnessListeners.splice(idx, 1);
          };
        }
      },
      async getAppUsage() {
        return { key: 'chrome', name: 'Chrome', iconKey: 'chrome', seconds: 840, goalSeconds: 3600, progress: 0.233 };
      },
        onAppUsage(cb) {
        const started = Date.now();
        const t = setInterval(() => {
          const secs = 840 + Math.floor((Date.now() - started) / 1000);
          cb({ key: 'chrome', name: 'Chrome', iconKey: 'chrome', seconds: secs, goalSeconds: 3600, progress: Math.min(1, secs / 3600) });
        }, 5000);
        return () => clearInterval(t);
      },
      async copyText(text) {
        try { await navigator.clipboard?.writeText?.(String(text ?? '')); } catch {}
        return { ok: true };
      },
      async pasteText(text, opts = {}) {
        try { await navigator.clipboard?.writeText?.(String(text || '')); } catch {}
        const el = document.activeElement;
        const canPaste = Boolean(opts?.forcePaste || opts?.hadInputFocus || (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)));
        return { ok: true, pasted: canPaste, copied: true };
      },
      async actionShortcuts() {
        return { quickAsk: 'Ctrl+Shift+Space', voice: 'Ctrl+Space', island: 'Alt+Space', master: 'Ctrl+Alt+S', circle: 'Ctrl+Alt+C' };
      },
      async shortcutConfigs() {
        if (!window.__mockShortcutConfigs) {
          window.__mockShortcutConfigs = {
            quickAsk: { accelerator: 'Ctrl+Shift+Space', mode: 'normal' },
            voice: { accelerator: 'Ctrl+Space', mode: 'normal' },
            island: { accelerator: 'Alt+Space', mode: 'normal' },
            master: { accelerator: 'Ctrl+Alt+S', mode: 'normal' },
            circle: { accelerator: 'Ctrl+Alt+C', mode: 'normal' },
            chat: { accelerator: 'Ctrl+Alt+J', mode: 'normal' },
            dictation: { accelerator: mockDictationHotkey || 'CapsLock', mode: 'long_press' },
          };
        }
        return window.__mockShortcutConfigs;
      },
      async bindAction(id, key) {
        await window.sakhi.sys.shortcutConfigs();
        const cur = window.__mockShortcutConfigs[id] || { accelerator: '', mode: 'normal' };
        window.__mockShortcutConfigs[id] = { ...cur, accelerator: String(key || '') };
        return true;
      },
      async bindActionConfig(id, key, mode = 'normal') {
        await window.sakhi.sys.shortcutConfigs();
        window.__mockShortcutConfigs[id] = { accelerator: String(key || ''), mode };
        return { ok: true, accelerator: String(key || ''), mode };
      },
      async getChatShortcut() {
        const cfgs = await window.sakhi.sys.shortcutConfigs();
        return cfgs.chat?.accelerator ?? 'Ctrl+Alt+J';
      },
      async setChatShortcut(acc) {
        return await window.sakhi.sys.setChatShortcutConfig(acc, window.__mockShortcutConfigs?.chat?.mode || 'normal');
      },
      async setChatShortcutConfig(acc, mode = 'normal') {
        await window.sakhi.sys.shortcutConfigs();
        window.__mockShortcutConfigs.chat = { accelerator: String(acc || ''), mode };
        return { ok: true, accelerator: String(acc || ''), mode };
      },
      async setDictationHotkey(accelerator, mode = 'long_press') {
        mockDictationHotkey = String(accelerator || 'CapsLock').trim() || 'CapsLock';
        const cleanMode = mode === 'double_tap' || mode === 'long_press' ? mode : 'normal';
        await window.sakhi.sys.shortcutConfigs();
        window.__mockShortcutConfigs.dictation = { accelerator: mockDictationHotkey, mode: cleanMode };
        dictationHotkeyListeners.forEach(cb => { try { cb(mockDictationHotkey, cleanMode); } catch {} });
        return { ok: true, accelerator: mockDictationHotkey, mode: cleanMode };
      },
      async setDictationHotkeyConfig(accelerator, mode = 'normal') {
        return await window.sakhi.sys.setDictationHotkey(accelerator, mode);
      },
      async getDictationHotkey() {
        return mockDictationHotkey;
      },
      async checkInputFocus() {
        const el = document.activeElement;
        const focused = Boolean(el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable));
        return { focused, app: 'browser' };
      }
    },

    notes: {
      async save({ title = 'Sakhi Note', content = '' } = {}) {
        const clean = String(content || '').trim();
        if (!clean) return { ok: false, error: 'Nothing to save yet.' };
        try { await navigator.clipboard?.writeText?.(clean); } catch {}
        return { ok: true, fileName: `${String(title || 'note').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.md` };
      }
    },

    devices: {
      async list() {
        return [
          { id: 'dev-airpods', name: "Surya's AirPods", connected: true, type: 'audio', battery: { l: 81, r: 43, case: 67 } }
        ];
      },
      onConnect(cb) {
        deviceListeners.connect.push(cb);
        return () => {
          const idx = deviceListeners.connect.indexOf(cb);
          if (idx >= 0) deviceListeners.connect.splice(idx, 1);
        };
      },
      onDisconnect(cb) {
        deviceListeners.disconnect.push(cb);
        return () => {
          const idx = deviceListeners.disconnect.indexOf(cb);
          if (idx >= 0) deviceListeners.disconnect.splice(idx, 1);
        };
      },
      onBattery(cb) {
        deviceListeners.battery.push(cb);
        return () => {
          const idx = deviceListeners.battery.indexOf(cb);
          if (idx >= 0) deviceListeners.battery.splice(idx, 1);
        };
      }
    },

    voice: {
      async start(opts = {}) {
        console.log('[sakhi.voice.start]', opts);
      },
      async stop() {
        console.log('[sakhi.voice.stop]');
      },
      onTranscript(cb) {
        voiceListeners.transcript.push(cb);
        return () => {
          const idx = voiceListeners.transcript.indexOf(cb);
          if (idx >= 0) voiceListeners.transcript.splice(idx, 1);
        };
      },
      onResponseToken(cb) {
        voiceListeners.responseToken.push(cb);
        return () => {
          const idx = voiceListeners.responseToken.indexOf(cb);
          if (idx >= 0) voiceListeners.responseToken.splice(idx, 1);
        };
      },
      onDone(cb) {
        voiceListeners.done.push(cb);
        return () => {
          const idx = voiceListeners.done.indexOf(cb);
          if (idx >= 0) voiceListeners.done.splice(idx, 1);
        };
      }
    },

    async recordingState() { return { ...mockRecording }; },
    onRecordingState(listener) {
      recordingListeners.add(listener);
      return () => recordingListeners.delete(listener);
    },
    record: {
      async start(opts = {}) {
        return mockRecording.recording ? { ok: true, ...mockRecording } : setMockRecording(true, opts.mic);
      },
      async stop() {
        return setMockRecording(false);
      },
      async setPaused(paused) {
        if (!mockRecording.recording || typeof paused !== 'boolean') return { ok: false };
        if (paused !== (mockRecording.phase === 'paused')) {
          if (paused) mockRecording.elapsedMs += performance.now() - mockActiveSince;
          mockActiveSince = paused ? null : performance.now();
          mockRecording.phase = paused ? 'paused' : 'recording';
          recordingListeners.forEach(listener => listener({ ...mockRecording }));
        }
        return { ok: true, ...mockRecording };
      }
    },

    watch: {
      async start() { return { ok: true, watching: true, id: 'mock-screen-watch' }; },
      async stop() { return { ok: true, watching: false }; },
      cancelRead() {},
      onEvent(cb) {
        console.log('[sakhi.watch.onEvent registered]');
      }
    },

    chat: {
      async open(opts = {}) {
        chatStateListeners.forEach(cb => { try { cb({ hidden: false, ...opts }); } catch {} });
        if (window.__sakhiOpenSideChat) window.__sakhiOpenSideChat(opts);
        return true;
      },
      async hide() {
        chatStateListeners.forEach(cb => { try { cb({ hidden: true }); } catch {} });
        if (window.__sakhiHideSideChat) window.__sakhiHideSideChat();
        return true;
      },
      async toggle() {
        if (window.__sakhiToggleSideChat) return window.__sakhiToggleSideChat();
        return true;
      },
      ready() {},
      setShape() {},
      move() {},
      dragEnd() {},
      resize() {},
      setHidden() {},
      setFocusable() {},
      resizeQuickAsk() {},
      onState(cb) {
        chatStateListeners.add(cb);
        return () => chatStateListeners.delete(cb);
      },
      onBackdrop() { return () => {}; }
    },

    spotlight: {
      async search(q) {
        const needle = String(q || '').trim().toLowerCase();
        if (!needle) return { query: '', searchTerm: '', wantsAllFiles: false, looksLikeQuestion: false, apps: [], files: [] };
        const apps = [
          { kind: 'app', name: 'Google Chrome', subtitle: 'Application', path: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' },
          { kind: 'app', name: 'VS Code', subtitle: 'Application', path: 'C:\\Users\\User\\AppData\\Local\\Programs\\Microsoft VS Code\\Code.exe' },
          { kind: 'app', name: 'Spotify', subtitle: 'Application', path: 'spotify:' },
          { kind: 'app', name: 'Terminal', subtitle: 'Application', path: 'wt.exe' },
          { kind: 'app', name: 'WhatsApp', subtitle: 'Application', path: 'whatsapp:' },
          { kind: 'app', name: 'Microsoft Edge', subtitle: 'Application', path: 'msedge.exe' },
          { kind: 'app', name: 'File Explorer', subtitle: 'Application', path: 'explorer.exe' },
          { kind: 'app', name: 'Notepad', subtitle: 'Application', path: 'notepad.exe' },
        ].filter(a => a.name.toLowerCase().includes(needle));
        const files = [
          { kind: 'file', name: 'Project-Report-2026.pdf', subtitle: 'Documents', path: 'C:\\Users\\User\\Documents\\Project-Report-2026.pdf', ext: '.pdf' },
          { kind: 'file', name: 'Resume-Surya.pdf', subtitle: 'Desktop', path: 'C:\\Users\\User\\Desktop\\Resume-Surya.pdf', ext: '.pdf' },
          { kind: 'file', name: 'Notes-Meeting.md', subtitle: 'Documents/Notes', path: 'C:\\Users\\User\\Documents\\Notes\\Notes-Meeting.md', ext: '.md' },
          { kind: 'file', name: 'sakhi-budget.xlsx', subtitle: 'Downloads', path: 'C:\\Users\\User\\Downloads\\sakhi-budget.xlsx', ext: '.xlsx' },
        ].filter(f => f.name.toLowerCase().includes(needle) || needle.includes('all') || needle.includes('pdf'));
        const looksLikeQuestion = needle.endsWith('?') || /^(what|why|how|who|when|where|explain|tell me|can you)\b/i.test(needle);
        return { query: q, searchTerm: q, wantsAllFiles: /\ball\b.*\bfiles?\b/i.test(needle), looksLikeQuestion, apps, files };
      },
      async open(targetPath) {
        console.log('[mock spotlight open]', targetPath);
        return { ok: true };
      }
    },

    models: {
      async open(opts = {}) {
        modelOpenListeners.forEach(cb => { try { cb(opts); } catch {} });
        if (window.__sakhiOpenModelPopup) window.__sakhiOpenModelPopup(opts);
        return true;
      },
      async close() {
        if (window.__sakhiCloseModelPopup) window.__sakhiCloseModelPopup();
        return true;
      },
      ready() {},
      onOpen(cb) {
        modelOpenListeners.add(cb);
        return () => modelOpenListeners.delete(cb);
      }
    },

    mode: {
      get() { return Promise.resolve(mockPrivacyMode); },
      set(m) {
        mockPrivacyMode = String(m || 'ON');
        modeListeners.forEach(cb => { try { cb(mockPrivacyMode); } catch {} });
        console.log('[sakhi.mode.set]', m);
      },
      onChanged(cb) {
        modeListeners.add(cb);
        return () => modeListeners.delete(cb);
      },
      away(on) {
        awayMode = on;
        console.log('[sakhi.mode.away]', on);
      },
      security(on) {
        securityMode = on;
        console.log('[sakhi.mode.security]', on);
      }
    },

    app: {
      openMain() {
        console.log('[sakhi.app.openMain]');
      },
      collapseIsland() {
        if (window.__sakhiGo) window.__sakhiGo('idle');
      },
      async toggleWisprBar(open) {
        const next = window.__sakhiToggleWisprBar ? window.__sakhiToggleWisprBar(open) : Boolean(open);
        return { ok: true, open: next };
      },
      onDictationToggle(cb) {
        return () => {};
      },
      onDictationStart(cb) {
        return () => {};
      },
      onDictationStop(cb) {
        return () => {};
      },
      onDictationHotkeyChanged(cb) {
        dictationHotkeyListeners.add(cb);
        return () => dictationHotkeyListeners.delete(cb);
      },
      onWisprEnabledChanged(cb) {
        return () => {};
      },
      notifyWisprListening(listening) {},
      onWisprListening(cb) {
        return () => {};
      },
      onVideoSuggestion(cb) {
        return () => {};
      },
      dismissVideoSuggestion(title) {
        console.log('[sakhi.app.dismissVideoSuggestion]', title);
      }
    },

    cam: {
      async open() { return { ok: true, open: true }; },
      async close() { return { ok: true, open: false }; },
      async state() { return { open: false }; },
      resize() {},
      moveBy() {}
    },

    media: {
      setMockTrack(t) {
        Object.assign(currentTrack, t);
        trackListeners.forEach(cb => cb(currentTrack));
      },
      onTrack(cb) {
        trackListeners.push(cb);
        mockPlaylist.slice(1).forEach(t => cb({ ...t, playing: false }));
        cb(currentTrack);
        return () => { trackListeners = trackListeners.filter(l => l !== cb); };
      },
      onTimeline(cb) {
        timelineListeners.push(cb);
        cb({ position: 14, duration: 195 });
        return () => { timelineListeners = timelineListeners.filter(l => l !== cb); };
      },
      control(cmd) {
        console.log('[sakhi.media.control]', cmd);
        if (cmd === 'playPause') {
          currentTrack.playing = !currentTrack.playing;
          trackListeners.forEach(cb => cb(currentTrack));
        } else if (cmd === 'next' || cmd === 'previous') {
          mockTrackIdx = (mockTrackIdx + (cmd === 'next' ? 1 : -1) + mockPlaylist.length) % mockPlaylist.length;
          currentTrack = { ...mockPlaylist[mockTrackIdx], playing: true };
          trackListeners.forEach(cb => cb(currentTrack));
        }
      }
    },

    theme: {
      onUpdate(cb) {
        console.log('[sakhi.theme.onUpdate registered]');
      },
      set(tokens) {
        console.log('[sakhi.theme.set]', tokens);
      }
    },

    window: {
      setShape(rects) {
        console.log('[sakhi.window.setShape]', rects);
      },
      setFocusable(on) {
        console.log('[sakhi.window.setFocusable]', on);
      }
    },

    setWidgetInteractive(on) {
      console.log('[sakhi.setWidgetInteractive]', on);
    },

    widgetStateListeners: [],
    updateWidget(st) {
      this.widgetStateListeners.forEach(cb => cb(st));
    },
    onWidgetState(cb) {
      this.widgetStateListeners.push(cb);
      return () => { this.widgetStateListeners = this.widgetStateListeners.filter(l => l !== cb); };
    },
    mediaToggle() {
      currentTrack.playing = !currentTrack.playing;
      trackListeners.forEach(cb => cb(currentTrack));
    },
    mediaNext() {
      console.log('[sakhi.mediaNext]');
    },
    mediaPrev() {
      console.log('[sakhi.mediaPrev]');
    },
    mediaSeek(pos) {
      console.log('[sakhi.mediaSeek]', pos);
    },
    toggleMute() {
      console.log('[sakhi.toggleMute]');
    }
  };

  // Keyboard shortcut listener for browser development testing
  window.addEventListener('keydown', (e) => {
    // Arrow keys for volume & brightness HUD
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      const delta = e.key === 'ArrowUp' ? 5 : -5;
      if (e.shiftKey) {
        // Brightness HUD
        e.preventDefault();
        const next = Math.max(0, Math.min(100, currentBrightness + delta));
        window.sakhi.sys.brightness.set(next);
        if (window.__sakhiShowHUD) window.__sakhiShowHUD('brightness', next);
      } else if (!e.altKey && !e.ctrlKey && !['input', 'textarea'].includes(document.activeElement?.tagName?.toLowerCase())) {
        // Volume HUD
        e.preventDefault();
        const next = Math.max(0, Math.min(100, currentVolume + delta));
        window.sakhi.sys.volume.set(next);
        if (window.__sakhiShowHUD) window.__sakhiShowHUD('volume', next);
      }
    }
  });

  // Global Test Suite exposed as requested in Section 5 requirement 6
  window.__sakhiTest = {
    islandActivity(event) {
      activityListeners.forEach(listener => listener(event));
    },
    showVolumeHUD(val = 72) {
      window.sakhi.sys.volume.set(val);
      if (window.__sakhiShowHUD) window.__sakhiShowHUD('volume', val);
    },
    showBrightnessHUD(val = 86) {
      window.sakhi.sys.brightness.set(val);
      if (window.__sakhiShowHUD) window.__sakhiShowHUD('brightness', val);
    },
    connectAirPods(battery = { l: 81, r: 43, case: 67 }) {
      if (window.__sakhiTriggerDeviceConnect) {
        window.__sakhiTriggerDeviceConnect({
          name: "Surya's AirPods",
          battery,
          charging: { l: false, r: true, case: false }
        });
      }
    },
    disconnectAirPods() {
      if (window.__sakhiTriggerDeviceDisconnect) {
        window.__sakhiTriggerDeviceDisconnect("Surya's AirPods");
      }
    },
    startVoice(prompt = "Okay, so you just have to walk straight and turn left...") {
      if (window.__sakhiStartVoice) {
        window.__sakhiStartVoice(prompt);
      }
    },
    simulateVoiceResponse(prompt = "How is my battery and system health?", response = "Your MacBook battery is at 92% health. CPU usage is low at 8% with 41°C core temperature.") {
      if (window.__sakhiSimulateVoice) {
        window.__sakhiSimulateVoice(prompt, response);
      }
    },
    setLightBackground(on = true) {
      document.body.style.backgroundColor = on ? '#e6e7eb' : 'transparent';
      document.documentElement.setAttribute('data-light-bg', on ? 'true' : 'false');
      const shell = document.querySelector('.shell');
      if (shell) {
        if (on) shell.classList.add('nested-capsule-mode');
        else shell.classList.remove('nested-capsule-mode');
      }
    },
    setPage(pageName = 'idle') {
      if (window.__sakhiGo) window.__sakhiGo(pageName);
    },
    wake() {
      if (window.__sakhiTriggerWake) window.__sakhiTriggerWake();
      else if (window.sakhi?.wake?.wakeListeners) window.sakhi.wake.wakeListeners.forEach(cb => cb({ text: 'hey sakhi' }));
    },
    phase(name) {
      if (window.__sakhiSetSiriPhase) window.__sakhiSetSiriPhase(name);
    },
    say(text) {
      if (window.__sakhiSay) window.__sakhiSay(text);
    },
    level(val) {
      if (window.__sakhiSetAudioLevel) window.__sakhiSetAudioLevel(val);
    },
    connectDevice(name = "Surya's AirPods", battery = { l: 85, r: 80, case: 90 }) {
      if (window.__sakhiTriggerDeviceConnect) window.__sakhiTriggerDeviceConnect({ name, battery });
    },
    sys: {
      setVolume(val, muted = false) {
        currentVolume = Math.max(0, Math.min(100, Math.round(val)));
        volumeListeners.forEach(cb => cb({ value: currentVolume, muted: Boolean(muted) }));
      },
      setBrightness(val) {
        currentBrightness = Math.max(0, Math.min(100, Math.round(val)));
        brightnessListeners.forEach(cb => cb(currentBrightness));
      },
      fireKey(key) {
        if (key === 'VolumeUp') {
          currentVolume = Math.min(100, currentVolume + 6);
          volumeListeners.forEach(cb => cb({ value: currentVolume, muted: false }));
        } else if (key === 'VolumeDown') {
          currentVolume = Math.max(0, currentVolume - 6);
          volumeListeners.forEach(cb => cb({ value: currentVolume, muted: false }));
        } else if (key === 'VolumeMute') {
          volumeListeners.forEach(cb => cb({ value: currentVolume, muted: true }));
        }
      },
      switchDevice(name = "External Display") {
        console.log('[mock-bridge] switchDevice:', name);
      }
    }
  };
}
