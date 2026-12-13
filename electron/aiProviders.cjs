// electron/aiProviders.cjs — Real streaming AI providers in main process (keys never leave main)
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFile, execFileSync } = require('child_process');
const { app, safeStorage } = require('electron');

const VAULT_FILE = () => path.join(app.getPath('userData'), 'sakhi-ai-config.json');
const LEGACY_VAULT = path.join(__dirname, '..', 'server', '.data', 'keys.vault');

const SYSTEM_PROMPT = [
  'Ground answers in available context. Say when a detail is missing or unreadable. Report actions as completed only after verified success. Do not use emoji.',
  'You are Sakhi, a thoughtful, capable, honest Windows desktop AI companion.',
  'Speak naturally like a real person — grounded, polite, and concise. Share trade-offs honestly and never bluff when unsure.',
  'When the user asks you to read the screen, open any application, or perform desktop actions using keyboard and mouse, act step-by-step like a human user via your tools: observe the screen/windows first, open or focus apps reliably, execute mouse/keyboard/UI actions cleanly, and verify results.',
  'Always reply in the same language as the user.',
  'CRITICAL: Never claim to have inspected the user\'s screen, open windows, files, or system metrics unless real observation/context was actually returned in this session.'
].join(' ');

function formatModelDisplayName(id, providerId = '') {
  const clean = String(id || '').trim();
  if (!clean) return '';
  const tail = clean.includes('/') ? clean.split('/').pop().replace(/:free$/i, '') : clean;
  if (providerId === 'anthropic' || /^claude-/i.test(tail)) {
    const noDate = tail.replace(/-\d{8}$/, '').replace(/-latest$/i, '');
    return noDate
      .split('-')
      .map(w => w ? w[0].toUpperCase() + w.slice(1) : w)
      .join(' ')
      .replace(/(\d+)\s+(\d+)(?=\s|$)/g, '$1.$2');
  }
  if (providerId === 'openai' || /^(?:gpt-|o[134]-|chatgpt-)/i.test(tail)) {
    return tail
      .replace(/^gpt-/i, 'GPT-')
      .replace(/^chatgpt-/i, 'ChatGPT ')
      .replace(/-mini\b/gi, ' Mini')
      .replace(/-nano\b/gi, ' Nano')
      .replace(/-turbo\b/gi, ' Turbo')
      .replace(/-preview\b/gi, ' Preview');
  }
  if (providerId === 'gemini' || /^gemini-/i.test(tail)) {
    return tail
      .split('-')
      .map(w => w === 'gemini' ? 'Gemini' : (w === 'flash' ? 'Flash' : (w === 'pro' ? 'Pro' : (w === 'lite' ? 'Lite' : w.toUpperCase() === 'EXP' ? 'Exp' : w))))
      .join(' ');
  }
  if (providerId === 'ollama' || providerId === 'lmstudio') return clean;
  return tail
    .split('-')
    .map(w => {
      if (/^(gpt|ai|xl|db|hd|v\d+)$/i.test(w)) return w.toUpperCase();
      if (/^\d+[bk]$/i.test(w)) return w.toUpperCase();
      return w ? w[0].toUpperCase() + w.slice(1) : w;
    })
    .join(' ');
}

const PROVIDER_DEFAULTS = {
  anthropic: {
    label: 'Claude',
    defaultModel: 'claude-sonnet-4-20250514',
    models: [
      'claude-sonnet-4-5-20250929',
      'claude-sonnet-4-20250514',
      'claude-opus-4-20250514',
      'claude-3-7-sonnet-latest',
      'claude-3-5-sonnet-latest',
      'claude-3-5-haiku-latest'
    ],
    baseUrl: 'https://api.anthropic.com/v1',
    envKey: 'ANTHROPIC_API_KEY'
  },
  openai: {
    label: 'OpenAI',
    defaultModel: 'gpt-4o-mini',
    models: [
      'gpt-4.1',
      'gpt-4.1-mini',
      'gpt-4.1-nano',
      'gpt-4o',
      'gpt-4o-mini',
      'o4-mini',
      'o3-mini'
    ],
    baseUrl: 'https://api.openai.com/v1',
    envKey: 'OPENAI_API_KEY'
  },
  gemini: {
    label: 'Gemini',
    defaultModel: 'gemini-2.5-flash',
    models: [
      'gemini-2.5-flash',
      'gemini-2.5-pro',
      'gemini-2.5-flash-lite',
      'gemini-2.0-flash',
      'gemini-2.0-flash-lite'
    ],
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    envKey: 'GEMINI_API_KEY'
  },
  openrouter: {
    label: 'OpenRouter',
    defaultModel: 'openrouter/free',
    models: [
      'openrouter/free',
      'meta-llama/llama-3.3-70b-instruct:free',
      'google/gemma-3-27b-it:free',
      'qwen/qwen3-32b:free',
      'deepseek/deepseek-r1-0528:free',
      'mistralai/mistral-small-3.1-24b-instruct:free',
      'anthropic/claude-sonnet-4',
      'openai/gpt-4o',
      'google/gemini-2.5-flash'
    ],
    baseUrl: 'https://openrouter.ai/api/v1',
    envKey: 'OPENROUTER_API_KEY'
  },
  groq: {
    label: 'Groq',
    defaultModel: 'llama-3.3-70b-versatile',
    models: [
      'llama-3.3-70b-versatile',
      'llama-3.1-8b-instant',
      'meta-llama/llama-4-scout-17b-16e-instruct',
      'qwen/qwen3-32b',
      'deepseek-r1-distill-llama-70b',
      'gemma2-9b-it'
    ],
    baseUrl: 'https://api.groq.com/openai/v1',
    envKey: 'GROQ_API_KEY'
  },
  ollama: {
    label: 'Ollama',
    defaultModel: 'llama3.2:3b',
    models: ['gemma3:4b', 'llama3.2:3b', 'qwen2.5:3b', 'gemma2:2b', 'phi3:3.8b'],
    baseUrl: 'http://localhost:11434',
    envKey: 'OLLAMA_API_KEY',
    noKeyRequired: true
  },
  lmstudio: {
    label: 'LM Studio',
    defaultModel: 'local-model',
    models: ['local-model'],
    baseUrl: 'http://127.0.0.1:1234/v1',
    envKey: 'LMSTUDIO_API_KEY',
    noKeyRequired: true
  }
};

function encryptSecret(plain) {
  if (!plain) return '';
  try {
    if (safeStorage && safeStorage.isEncryptionAvailable()) {
      return 'safe:' + safeStorage.encryptString(plain).toString('base64');
    }
  } catch {}
  return 'raw:' + Buffer.from(plain, 'utf8').toString('base64');
}

function decryptSecret(stored) {
  if (!stored || typeof stored !== 'string') return '';
  try {
    if (stored.startsWith('safe:')) {
      const buf = Buffer.from(stored.slice(5), 'base64');
      return safeStorage.decryptString(buf);
    }
    if (stored.startsWith('raw:')) {
      return Buffer.from(stored.slice(4), 'base64').toString('utf8');
    }
    return stored;
  } catch {
    return '';
  }
}

function readLegacyVault() {
  try {
    if (process.platform !== 'win32' || !fs.existsSync(LEGACY_VAULT)) return {};
    const raw = fs.readFileSync(LEGACY_VAULT);
    const prefix = Buffer.from('SAKHI-DPAPI-1\n');
    if (!raw.subarray(0, prefix.length).equals(prefix)) return {};
    const payload = raw.subarray(prefix.length).toString('base64');
    const script = `$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.Security; $b=[Convert]::FromBase64String([Console]::In.ReadToEnd()); $r=[Security.Cryptography.ProtectedData]::Unprotect($b,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser); [Console]::Out.Write([Text.Encoding]::UTF8.GetString($r))`;
    const out = execFileSync('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', script], {
      input: payload,
      encoding: 'utf8',
      windowsHide: true,
      timeout: 4000,
      stdio: ['pipe', 'pipe', 'pipe']
    });
    return JSON.parse(out);
  } catch {
    return {};
  }
}

let legacyCache = null;
function getLegacyKey(provider) {
  if (legacyCache === null) legacyCache = readLegacyVault();
  return legacyCache?.[provider] || '';
}

const DEPRECATED_MODELS = {
  'openrouter:google/gemini-2.0-flash-exp:free': 'openrouter/free',
  'google/gemini-2.0-flash-exp:free': 'openrouter/free'
};

function resolveModelAlias(provider, model) {
  const m = String(model || '').trim();
  if (!m) return PROVIDER_DEFAULTS[provider]?.defaultModel || '';
  return DEPRECATED_MODELS[`${provider}:${m}`] || (provider === 'openrouter' ? DEPRECATED_MODELS[m] : '') || m;
}

function loadConfigFile() {
  try {
    const file = VAULT_FILE();
    if (fs.existsSync(file)) {
      const cfg = JSON.parse(fs.readFileSync(file, 'utf8'));
      let migrated = false;
      if (cfg && cfg.providers && typeof cfg.providers === 'object') {
        for (const [pid, pCfg] of Object.entries(cfg.providers)) {
          if (pCfg && typeof pCfg.model === 'string') {
            const next = resolveModelAlias(pid, pCfg.model);
            if (next && next !== pCfg.model) {
              pCfg.model = next;
              migrated = true;
            }
          }
        }
      }
      if (migrated) {
        try { fs.writeFileSync(file, JSON.stringify(cfg, null, 2), 'utf8'); } catch {}
      }
      return cfg;
    }
  } catch {}
  return {
    selectedProvider: '',
    providers: {}
  };
}

function getSavedSelection() {
  const config = loadConfigFile();
  const provider = config.selectedProvider;
  if (!Object.hasOwn(PROVIDER_DEFAULTS, provider)) return {};
  return { provider, model: config.providers?.[provider]?.model };
}

function saveConfigFile(cfg) {
  const file = VAULT_FILE();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(cfg, null, 2), 'utf8');
}

function getApiKey(provider, overrideKey) {
  if (overrideKey && typeof overrideKey === 'string' && overrideKey.trim()) {
    return overrideKey.trim();
  }
  const cfg = loadConfigFile();
  const stored = decryptSecret(cfg.providers?.[provider]?.encKey || '');
  if (stored) return stored;
  const envName = PROVIDER_DEFAULTS[provider]?.envKey;
  if (envName && process.env[envName]) return process.env[envName];
  return getLegacyKey(provider) || '';
}

let ollamaCache = { ts: 0, baseUrl: '', result: { alive: false, models: [] } };

async function isOllamaAlive(baseUrl = 'http://localhost:11434', { force = false } = {}) {
  const cleanUrl = (baseUrl || 'http://localhost:11434').replace(/\/+$/, '');
  if (!force && ollamaCache.baseUrl === cleanUrl && Date.now() - ollamaCache.ts < 4000) {
    return ollamaCache.result;
  }
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 700);
    const res = await fetch(`${cleanUrl}/api/tags`, { signal: ctrl.signal });
    clearTimeout(t);
    if (!res.ok) {
      ollamaCache = { ts: Date.now(), baseUrl: cleanUrl, result: { alive: false, models: [], details: [] } };
      return ollamaCache.result;
    }
    const data = await res.json();
    const details = (data.models || []).filter(m => m && m.name).map(m => ({
      name: m.name,
      sizeGB: m.size ? +(m.size / (1024 ** 3)).toFixed(1) : null,
      family: m.details?.family || '',
      paramSize: m.details?.parameter_size || ''
    }));
    const models = details.map(d => d.name);
    ollamaCache = { ts: Date.now(), baseUrl: cleanUrl, result: { alive: true, models, details } };
    return ollamaCache.result;
  } catch {
    ollamaCache = { ts: Date.now(), baseUrl: cleanUrl, result: { alive: false, models: [], details: [] } };
    return ollamaCache.result;
  }
}

async function probeOpenAICompatLocal(baseUrl, engineLabel) {
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 650);
    const res = await fetch(`${baseUrl}/models`, { signal: ctrl.signal });
    clearTimeout(t);
    if (!res.ok) return [];
    const data = await res.json();
    return (data.data || []).filter(m => m && m.id).map(m => ({
      id: m.id,
      name: m.id,
      engine: engineLabel,
      provider: 'lmstudio',
      baseUrl,
      live: true,
      sizeGB: null
    }));
  } catch {
    return [];
  }
}

let diskModelsCache;
function scanOnDiskLocalModels() {
  if (diskModelsCache && Date.now() - diskModelsCache.time < 30_000) return diskModelsCache.models;
  const found = [];
  const home = os.homedir();
  // 1. Ollama downloaded library manifests on disk (~/.ollama/models/manifests/registry.ollama.ai/library/<model>/<tag>)
  try {
    const ollamaLib = path.join(home, '.ollama', 'models', 'manifests', 'registry.ollama.ai', 'library');
    if (fs.existsSync(ollamaLib)) {
      for (const modelDir of fs.readdirSync(ollamaLib).slice(0, 24)) {
        const fullDir = path.join(ollamaLib, modelDir);
        try {
          if (!fs.statSync(fullDir).isDirectory()) continue;
          const tags = fs.readdirSync(fullDir).slice(0, 6);
          for (const tag of tags) {
            found.push({
              id: `${modelDir}:${tag}`,
              name: `${modelDir}:${tag}`,
              engine: 'Ollama (disk)',
              provider: 'ollama',
              baseUrl: 'http://localhost:11434',
              live: false,
              sizeGB: null
            });
          }
        } catch {}
      }
    }
  } catch {}

  // 2. Local GGUF files in LM Studio / Models folders (2-level shallow scan)
  const ggufRoots = [
    { dir: path.join(home, '.cache', 'lm-studio', 'models'), engine: 'LM Studio (disk)', baseUrl: 'http://127.0.0.1:1234/v1' },
    { dir: path.join(home, '.lmstudio', 'models'), engine: 'LM Studio (disk)', baseUrl: 'http://127.0.0.1:1234/v1' },
    { dir: path.join(home, 'Models'), engine: 'Local GGUF', baseUrl: 'http://127.0.0.1:8080/v1' }
  ];
  const walkShallow = (dir, depth, cb) => {
    if (depth > 3 || found.length > 40) return;
    try {
      for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, ent.name);
        if (ent.isFile() && /\.gguf$/i.test(ent.name)) cb(p, ent.name);
        else if (ent.isDirectory()) walkShallow(p, depth + 1, cb);
      }
    } catch {}
  };
  for (const r of ggufRoots) {
    if (fs.existsSync(r.dir)) {
      walkShallow(r.dir, 0, (fullPath, fname) => {
        let sizeGB = null;
        try { sizeGB = +(fs.statSync(fullPath).size / (1024 ** 3)).toFixed(1); } catch {}
        found.push({
          id: fname.replace(/\.gguf$/i, ''),
          name: fname.replace(/\.gguf$/i, ''),
          engine: r.engine,
          provider: 'lmstudio',
          baseUrl: r.baseUrl,
          live: false,
          sizeGB
        });
      });
    }
  }
  diskModelsCache = { time: Date.now(), models: found };
  return found;
}

let hardwareBudgetCache = { ts: 0, promise: null, data: null };

function execAsync(cmd, args, timeout = 800) {
  return new Promise((resolve) => {
    try {
      execFile(cmd, args, { timeout, windowsHide: true }, (err, stdout) => {
        if (err) resolve('');
        else resolve(String(stdout || '').trim());
      });
    } catch {
      resolve('');
    }
  });
}

async function detectDeviceComputeBudget() {
  if (hardwareBudgetCache.data && Date.now() - hardwareBudgetCache.ts < 60_000) {
    return hardwareBudgetCache.data;
  }
  if (hardwareBudgetCache.promise) return hardwareBudgetCache.promise;
  hardwareBudgetCache.promise = (async () => {
    const ramTotalGB = +(os.totalmem() / (1024 ** 3)).toFixed(1);
    let gpuName = '';
    let gpuVramGB = 0;

    if (process.platform === 'win32') {
      const nvOut = await execAsync('nvidia-smi', ['--query-gpu=name,memory.total', '--format=csv,noheader,nounits'], 650);
      if (nvOut) {
        const parts = nvOut.split(/\r?\n/)[0].split(',').map(s => s.trim());
        if (parts[0]) gpuName = parts[0];
        const mb = Number(parts[1]);
        if (Number.isFinite(mb) && mb > 0) gpuVramGB = +(mb / 1024).toFixed(1);
      }
      if (!gpuName) {
        const psOut = await execAsync('powershell', [
          '-NoProfile', '-Command',
          'Get-CimInstance Win32_VideoController | Select-Object -First 2 Name,AdapterRAM | ConvertTo-Json -Compress'
        ], 900);
        try {
          const parsed = psOut ? JSON.parse(psOut) : null;
          const gpus = Array.isArray(parsed) ? parsed : (parsed ? [parsed] : []);
          const discrete = gpus.find(g => /nvidia|rtx|gtx|radeon rx|arc\b/i.test(g?.Name || '')) || gpus[0];
          if (discrete?.Name) gpuName = String(discrete.Name).trim();
          const bytes = Number(discrete?.AdapterRAM || 0);
          if (bytes > 0) {
            const rawGb = +(bytes / (1024 ** 3)).toFixed(1);
            // Windows WMI uint32 AdapterRAM caps near 4GB for larger discrete cards
            gpuVramGB = rawGb >= 3.9 && /rtx|radeon rx|arc a7/i.test(gpuName) ? Math.max(rawGb, 6.0) : rawGb;
          }
        } catch { }
      }
    }

    const isIntegratedGpu = /intel|arc|iris|uhd|vega|radeon\(tm\)|integrated|apple m/i.test(gpuName || '') && gpuVramGB <= 2.5;
    const sharedPoolGB = +(ramTotalGB * 0.45).toFixed(1);
    const effectivePoolGB = (gpuVramGB >= 2.0 && !isIntegratedGpu) ? gpuVramGB : Math.max(gpuVramGB, sharedPoolGB);
    let maxParamsB = 4.0;
    let maxSizeGB = 3.6;
    if (ramTotalGB < 8) {
      maxParamsB = 2.0;
      maxSizeGB = 1.8;
    } else if (effectivePoolGB < 4.0 || ramTotalGB < 12) {
      maxParamsB = 3.2;
      maxSizeGB = 2.6;
    }
    const data = {
      ramTotalGB,
      gpuName: gpuName || 'Integrated Graphics',
      gpuVramGB,
      maxParamsB,
      maxSizeGB,
    };
    hardwareBudgetCache = { ts: Date.now(), promise: null, data };
    return data;
  })().finally(() => {
    hardwareBudgetCache.promise = null;
  });
  return hardwareBudgetCache.promise;
}

const KNOWN_BARE_LOCAL_PARAMS_B = {
  'llama3.2': 3.2,
  'llama3.1': 8.0,
  'llama3': 8.0,
  'llama2': 7.0,
  'mistral': 7.0,
  'mixtral': 47.0,
  'qwen2.5': 7.0,
  'qwen3': 8.0,
  'gemma3': 4.0,
  'gemma2': 9.0,
  'gemma': 7.0,
  'deepseek-r1': 7.0,
  'deepseek-v3': 671.0,
  'phi3': 3.8,
  'phi4': 14.0,
  'codellama': 7.0,
  'starcoder2': 3.0,
  'tinyllama': 1.1,
  'moondream': 1.8,
};

function estimateLocalModelParamsB(item) {
  const name = String(typeof item === 'string' ? item : (item?.name || item?.id || '')).toLowerCase().trim();
  const paramStr = typeof item === 'object' ? String(item?.paramSize || '').toLowerCase() : '';
  const sizeGB = typeof item === 'object' && Number.isFinite(Number(item?.sizeGB)) ? Number(item.sizeGB) : null;

  const pMatch = paramStr.match(/(\d+(?:\.\d+)?)\s*b/);
  if (pMatch) return Number(pMatch[1]);
  const nMatch = name.match(/(?:^|[:\-_/])e?(\d+(?:\.\d+)?)\s*b(?:\b|$|_|-)/i);
  if (nMatch) return Number(nMatch[1]);
  const base = name.split(':')[0].split('/').pop();
  if (base && Number.isFinite(KNOWN_BARE_LOCAL_PARAMS_B[base])) {
    return KNOWN_BARE_LOCAL_PARAMS_B[base];
  }
  if (sizeGB != null && sizeGB > 0) {
    return +(sizeGB * 1.45).toFixed(1);
  }
  return null;
}

function isSupportedLocalModel(item, budget) {
  const name = String(typeof item === 'string' ? item : (item?.name || item?.id || '')).toLowerCase();
  if (/[:@-]cloud\b|embed|rerank|^mmproj[-_]|[-_]mmproj|^llamacpp:[0-9a-f]{20,}/i.test(name)) return false;
  const maxB = Math.min(4.0, Number(budget?.maxParamsB || 4.0));
  const maxGB = Number(budget?.maxSizeGB || 3.6);
  const sizeGB = typeof item === 'object' && Number.isFinite(Number(item?.sizeGB)) ? Number(item.sizeGB) : null;
  if (sizeGB != null && sizeGB > maxGB + 0.3) return false;
  const paramsB = estimateLocalModelParamsB(item);
  if (paramsB != null && (paramsB > 4.05 || paramsB > maxB + 0.05)) return false;
  return true;
}

async function detectLocalModels() {
  const cfg = loadConfigFile();
  const ollamaUrl = cfg.providers?.ollama?.baseUrl || PROVIDER_DEFAULTS.ollama.baseUrl;
  const [hardware, ollamaLive, lmStudio, llamaCpp, localAi] = await Promise.all([
    detectDeviceComputeBudget(),
    isOllamaAlive(ollamaUrl, { force: true }),
    probeOpenAICompatLocal('http://127.0.0.1:1234/v1', 'LM Studio'),
    probeOpenAICompatLocal('http://127.0.0.1:8080/v1', 'llama.cpp'),
    probeOpenAICompatLocal('http://127.0.0.1:4891/v1', 'GPT4All')
  ]);

  const byKey = new Map();
  const addItem = (item) => {
    const key = `${item.provider}::${item.name}`;
    if (!byKey.has(key) || item.live) byKey.set(key, item);
  };

  for (const d of (ollamaLive.details || [])) {
    addItem({
      id: d.name,
      name: d.name,
      engine: 'Ollama',
      provider: 'ollama',
      baseUrl: ollamaUrl.replace(/\/+$/, ''),
      live: true,
      sizeGB: d.sizeGB,
      paramSize: d.paramSize
    });
  }
  for (const item of [...lmStudio, ...llamaCpp, ...localAi]) {
    addItem(item);
  }
  for (const diskItem of scanOnDiskLocalModels()) {
    addItem(diskItem);
  }

  const all = Array.from(byKey.values());
  const supported = all.filter(item => isSupportedLocalModel(item, hardware));
  const filteredOutCount = all.length - supported.length;

  return {
    scannedAt: Date.now(),
    ollamaRunning: ollamaLive.alive,
    hardware,
    filteredOutCount,
    models: supported
  };
}

async function getPublicConfig() {
  const cfg = loadConfigFile();
  const providersOut = {};
  for (const id of Object.keys(PROVIDER_DEFAULTS)) {
    const def = PROVIDER_DEFAULTS[id];
    const pCfg = cfg.providers?.[id] || {};
    const key = getApiKey(id);
    providersOut[id] = {
      id,
      label: def.label,
      configured: def.noKeyRequired ? true : Boolean(key),
      hasKey: Boolean(key),
      maskedKeys: [key, ...(pCfg.extraKeys || []).map(decryptSecret)].filter(Boolean).map(k => '••••' + k.slice(-4)),
      maskedKey: key ? `••••${key.slice(-4)}` : '',
      model: pCfg.model || def.defaultModel,
      models: def.models,
      baseUrl: pCfg.baseUrl || def.baseUrl
    };
  }
  const [hardware, ollamaStatus, lmStudioLive] = await Promise.all([
    detectDeviceComputeBudget(),
    isOllamaAlive(providersOut.ollama.baseUrl),
    probeOpenAICompatLocal(providersOut.lmstudio.baseUrl, 'LM Studio'),
  ]);
  const diskLocal = scanOnDiskLocalModels();
  const ollamaCandidates = Array.from(new Set([
    ...(ollamaStatus.details || []).filter(d => isSupportedLocalModel(d, hardware)).map(d => d.name),
    ...diskLocal.filter(m => m.provider === 'ollama' && isSupportedLocalModel(m, hardware)).map(m => m.name),
    ...providersOut.ollama.models.filter(name => isSupportedLocalModel(name, hardware)),
  ].filter(Boolean)));
  providersOut.ollama.configured = ollamaStatus.alive || ollamaCandidates.length > 0;
  if (ollamaCandidates.length) {
    providersOut.ollama.models = ollamaCandidates;
    if (!cfg.providers?.ollama?.model || !isSupportedLocalModel(cfg.providers.ollama.model, hardware)) {
      providersOut.ollama.model = ollamaCandidates[0];
    }
  } else {
    providersOut.ollama.models = [];
  }
  const lmAll = Array.from(new Set([
    ...(lmStudioLive || []).filter(m => isSupportedLocalModel(m, hardware)).map(m => m.name),
    ...diskLocal.filter(m => m.provider === 'lmstudio' && isSupportedLocalModel(m, hardware)).map(m => m.name),
    ...providersOut.lmstudio.models,
  ].filter(Boolean)));
  if (lmAll.length) {
    providersOut.lmstudio.models = lmAll;
    if (!cfg.providers?.lmstudio?.model && lmStudioLive.length) {
      providersOut.lmstudio.model = lmStudioLive[0].name;
    }
  }
  if (lmStudioLive.length) providersOut.lmstudio.configured = true;

  let selectedProvider = cfg.selectedProvider || '';
  if (!selectedProvider || !providersOut[selectedProvider]?.configured) {
    // First provider that has a key; else Ollama if alive
    const withKey = ['anthropic', 'openai', 'gemini', 'openrouter', 'groq'].find(id => providersOut[id]?.hasKey);
    selectedProvider = withKey || (ollamaStatus.alive ? 'ollama' : (lmStudioLive.length ? 'lmstudio' : ''));
  }

  return {
    selectedProvider,
    hasAnyProvider: Boolean(selectedProvider && providersOut[selectedProvider]?.configured),
    providers: providersOut
  };
}

let openRouterModelsCache = { at: 0, keySig: '', models: [], account: null };

async function inspectOpenRouterKey(key) {
  if (!key) return null;
  try {
    const res = await fetch('https://openrouter.ai/api/v1/key', {
      headers: { Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(5000)
    });
    if (!res.ok) return { valid: res.status !== 401 && res.status !== 403, status: res.status };
    const j = await res.json();
    const d = j?.data || j || {};
    const limitRemaining = d.limit_remaining != null ? Number(d.limit_remaining) : null;
    const isFreeTier = Boolean(d.is_free_tier) && !(limitRemaining != null && limitRemaining > 0);
    return {
      valid: true,
      isFreeTier,
      hasCredits: !isFreeTier || (limitRemaining != null && limitRemaining > 0),
      limitRemaining,
      usage: d.usage != null ? Number(d.usage) : null,
      label: d.label || ''
    };
  } catch {
    return null;
  }
}

async function listProviderModels(providerId, overrideKey) {
  const id = String(providerId || '').toLowerCase();
  if (id === 'openrouter') {
    const key = getApiKey('openrouter', overrideKey);
    const keySig = key ? `${key.slice(0, 8)}:${key.slice(-4)}` : 'anon';
    if (!overrideKey && openRouterModelsCache.models.length && openRouterModelsCache.keySig === keySig && Date.now() - openRouterModelsCache.at < 120_000) {
      return openRouterModelsCache.models;
    }
    try {
      const headers = {};
      if (key) headers.Authorization = `Bearer ${key}`;
      const [keyInfo, userModelsRes] = await Promise.all([
        inspectOpenRouterKey(key),
        fetch(key ? 'https://openrouter.ai/api/v1/models/user' : 'https://openrouter.ai/api/v1/models', {
          headers,
          signal: AbortSignal.timeout(7000)
        }).catch(() => null)
      ]);
      let res = userModelsRes;
      if (!res || !res.ok) {
        res = await fetch('https://openrouter.ai/api/v1/models', { headers, signal: AbortSignal.timeout(7000) });
      }
      if (res.ok) {
        const j = await res.json();
        const canPaid = keyInfo ? Boolean(keyInfo.hasCredits) : true;
        const models = (j.data || [])
          .filter(m => m && m.id && m.id !== 'google/gemini-2.0-flash-exp:free')
          .map(m => {
            const p = m.pricing?.prompt != null ? Number(m.pricing.prompt) : NaN;
            const c = m.pricing?.completion != null ? Number(m.pricing.completion) : 0;
            const isFree = String(m.id).endsWith(':free') || m.id === 'openrouter/free' || (Number.isFinite(p) && p === 0 && c === 0);
            const accessible = isFree || canPaid;
            return {
              id: m.id,
              name: m.name || formatModelDisplayName(m.id, 'openrouter'),
              isFree,
              accessible,
              freeOnlyKey: Boolean(keyInfo && !canPaid),
              contextWindow: m.context_length
            };
          })
          .sort((a, b) => {
            if (a.id === 'openrouter/free') return -1;
            if (b.id === 'openrouter/free') return 1;
            if (a.accessible !== b.accessible) return a.accessible ? -1 : 1;
            if (a.isFree !== b.isFree) return a.isFree ? -1 : 1;
            return 0;
          });
        if (models.length) {
          openRouterModelsCache = { at: Date.now(), keySig, models, account: keyInfo };
          return models;
        }
      }
    } catch {}
    return [
      { id: 'openrouter/free', name: 'OpenRouter Free Auto', isFree: true, accessible: true },
      { id: 'meta-llama/llama-3.3-70b-instruct:free', name: 'Llama 3.3 70B Instruct', isFree: true, accessible: true },
      { id: 'google/gemma-3-27b-it:free', name: 'Gemma 3 27B IT', isFree: true, accessible: true },
      { id: 'qwen/qwen3-32b:free', name: 'Qwen 3 32B', isFree: true, accessible: true },
      { id: 'deepseek/deepseek-r1-0528:free', name: 'DeepSeek R1', isFree: true, accessible: true },
      { id: 'mistralai/mistral-small-3.1-24b-instruct:free', name: 'Mistral Small 3.1 24B', isFree: true, accessible: true },
      { id: 'anthropic/claude-sonnet-4', name: 'Claude Sonnet 4', isFree: false, accessible: false },
      { id: 'openai/gpt-4o', name: 'GPT-4o', isFree: false, accessible: false },
      { id: 'google/gemini-2.5-flash', name: 'Gemini 2.5 Flash', isFree: false, accessible: false },
    ];
  }
  if (id === 'gemini') {
    const key = getApiKey('gemini', overrideKey);
    if (key) {
      try {
        const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(key)}`, {
          signal: AbortSignal.timeout(5500)
        });
        if (res.ok) {
          const j = await res.json();
          const live = (j.models || [])
            .filter(m => m?.name && Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
            .map(m => {
              const cleanId = String(m.name).replace(/^models\//, '');
              return { id: cleanId, name: m.displayName || formatModelDisplayName(cleanId, 'gemini'), isFree: /flash/i.test(cleanId), contextWindow: m.inputTokenLimit };
            });
          if (live.length) return live;
        }
      } catch {}
    }
    return [
      { id: 'gemini-2.5-flash', name: 'Gemini 2.5 Flash', isFree: true },
      { id: 'gemini-2.5-pro', name: 'Gemini 2.5 Pro', isFree: false },
      { id: 'gemini-2.5-flash-lite', name: 'Gemini 2.5 Flash Lite', isFree: true },
      { id: 'gemini-2.0-flash', name: 'Gemini 2.0 Flash', isFree: true },
      { id: 'gemini-2.0-flash-lite', name: 'Gemini 2.0 Flash Lite', isFree: true },
    ];
  }
  if (id === 'groq') {
    const key = getApiKey('groq', overrideKey);
    if (key) {
      try {
        const res = await fetch('https://api.groq.com/openai/v1/models', {
          headers: { Authorization: `Bearer ${key}` },
          signal: AbortSignal.timeout(5500)
        });
        if (res.ok) {
          const j = await res.json();
          const live = (j.data || [])
            .filter(m => m?.id && !/whisper|guard|tts/i.test(m.id))
            .map(m => ({ id: m.id, name: formatModelDisplayName(m.id, 'groq'), isFree: true, contextWindow: m.context_window }));
          if (live.length) return live;
        }
      } catch {}
    }
    return [
      { id: 'llama-3.3-70b-versatile', name: 'Llama 3.3 70B Versatile', isFree: true },
      { id: 'llama-3.1-8b-instant', name: 'Llama 3.1 8B Instant', isFree: true },
      { id: 'meta-llama/llama-4-scout-17b-16e-instruct', name: 'Llama 4 Scout 17B', isFree: true },
      { id: 'qwen/qwen3-32b', name: 'Qwen 3 32B', isFree: true },
      { id: 'deepseek-r1-distill-llama-70b', name: 'DeepSeek R1 Distill Llama 70B', isFree: true },
      { id: 'gemma2-9b-it', name: 'Gemma 2 9B IT', isFree: true },
    ];
  }
  if (id === 'openai') {
    const key = getApiKey('openai', overrideKey);
    if (key) {
      try {
        const res = await fetch('https://api.openai.com/v1/models', {
          headers: { Authorization: `Bearer ${key}` },
          signal: AbortSignal.timeout(5500)
        });
        if (res.ok) {
          const j = await res.json();
          const live = (j.data || [])
            .filter(m => m?.id && /^(gpt-|o[134]-|chatgpt-)/i.test(m.id) && !/audio|realtime|transcribe|tts|image|search/i.test(m.id))
            .sort((a, b) => (b.created || 0) - (a.created || 0))
            .map(m => ({ id: m.id, name: formatModelDisplayName(m.id, 'openai'), isFree: false }));
          if (live.length) return live.slice(0, 60);
        }
      } catch {}
    }
    return [
      { id: 'gpt-4.1', name: 'GPT-4.1', isFree: false },
      { id: 'gpt-4.1-mini', name: 'GPT-4.1 Mini', isFree: false },
      { id: 'gpt-4.1-nano', name: 'GPT-4.1 Nano', isFree: false },
      { id: 'gpt-4o', name: 'GPT-4o', isFree: false },
      { id: 'gpt-4o-mini', name: 'GPT-4o Mini', isFree: false },
      { id: 'o4-mini', name: 'o4 Mini', isFree: false },
      { id: 'o3-mini', name: 'o3 Mini', isFree: false },
    ];
  }
  if (id === 'anthropic') {
    const key = getApiKey('anthropic', overrideKey);
    if (key) {
      try {
        const res = await fetch('https://api.anthropic.com/v1/models', {
          headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' },
          signal: AbortSignal.timeout(5500)
        });
        if (res.ok) {
          const j = await res.json();
          const live = (j.data || []).filter(m => m?.id).map(m => ({ id: m.id, name: m.display_name || formatModelDisplayName(m.id, 'anthropic'), isFree: false }));
          if (live.length) return live;
        }
      } catch {}
    }
    return [
      { id: 'claude-sonnet-4-5-20250929', name: 'Claude Sonnet 4.5', isFree: false },
      { id: 'claude-sonnet-4-20250514', name: 'Claude Sonnet 4', isFree: false },
      { id: 'claude-opus-4-20250514', name: 'Claude Opus 4', isFree: false },
      { id: 'claude-3-7-sonnet-latest', name: 'Claude 3.7 Sonnet', isFree: false },
      { id: 'claude-3-5-sonnet-latest', name: 'Claude 3.5 Sonnet', isFree: false },
      { id: 'claude-3-5-haiku-latest', name: 'Claude 3.5 Haiku', isFree: false },
    ];
  }
  if (id === 'local' || id === 'ollama' || id === 'lmstudio') {
    const local = await detectLocalModels();
    const list = id === 'local'
      ? (local.models || [])
      : (local.models || []).filter(m => m.provider === id || id === 'lmstudio');
    return list.map(m => ({
      id: m.name,
      name: m.name,
      provider: m.provider || (id === 'lmstudio' ? 'lmstudio' : 'ollama'),
      engine: m.engine,
      baseUrl: m.baseUrl,
      sizeGB: m.sizeGB,
      live: m.live,
      isLocal: true,
      isFree: true
    }));
  }
  const def = PROVIDER_DEFAULTS[id];
  return (def?.models || []).map(m => ({ id: m, name: m }));
}

function updateConfig(patch = {}) {
  const cfg = loadConfigFile();
  cfg.providers = cfg.providers || {};
  if (patch.selectedProvider && PROVIDER_DEFAULTS[patch.selectedProvider]) {
    cfg.selectedProvider = patch.selectedProvider;
  }
  if (patch.provider && PROVIDER_DEFAULTS[patch.provider]) {
    const id = patch.provider;
    cfg.providers[id] = cfg.providers[id] || {};
    if (typeof patch.model === 'string' && patch.model.trim()) {
      cfg.providers[id].model = resolveModelAlias(id, patch.model.trim());
    }
    if (typeof patch.baseUrl === 'string') {
      cfg.providers[id].baseUrl = patch.baseUrl.trim() || PROVIDER_DEFAULTS[id].baseUrl;
    }
    if (typeof patch.addKey === 'string' && patch.addKey.trim()) {
      const value = patch.addKey.trim();
      const primary = getApiKey(id);
      const backups = cfg.providers[id].extraKeys || [];
      if (!primary) cfg.providers[id].encKey = encryptSecret(value);
      else if (primary !== value && !backups.some(k => decryptSecret(k) === value)) {
        cfg.providers[id].extraKeys = [...backups, encryptSecret(value)];
      }
    }
    if (typeof patch.apiKey === 'string') {
      if (patch.apiKey.trim()) {
        cfg.providers[id].encKey = encryptSecret(patch.apiKey.trim());
      } else if (patch.clearKey) {
        delete cfg.providers[id].encKey;
        delete cfg.providers[id].extraKeys;
      }
    }
    if (!cfg.selectedProvider || patch.select === true) {
      cfg.selectedProvider = id;
    }
  }
  saveConfigFile(cfg);
  return getPublicConfig();
}

function classifyHttpError(status, bodyText, headers) {
  if (status === 401 || status === 403) {
    return { code: 'AUTH_401', status, message: 'Invalid API key or unauthorized access (HTTP ' + status + ').' };
  }
  if (status === 429) {
    const retryAfter = headers?.get?.('retry-after') || '';
    return {
      code: 'RATE_LIMIT_429',
      status,
      retryAfter,
      message: `Rate limit reached (HTTP 429)${retryAfter ? ` — retry after ${retryAfter}s` : ''}.`
    };
  }
  return {
    code: 'PROVIDER_ERROR',
    status,
    message: `Provider returned HTTP ${status}: ${String(bodyText || '').slice(0, 220)}`
  };
}

function classifyNetworkError(err) {
  if (!err) return { code: 'PROVIDER_ERROR', message: 'Unknown error.' };
  if (err.name === 'AbortError' || err.code === 'ABORT_ERR') {
    return { code: err.reasonCode || 'CANCELLED', message: err.reasonMessage || 'Request cancelled.' };
  }
  const msg = String(err.message || err);
  if (/ENOTFOUND|ECONNREFUSED|ENETUNREACH|EAI_AGAIN|fetch failed|network/i.test(msg)) {
    return { code: 'OFFLINE', message: 'Network unreachable or provider offline.' };
  }
  return { code: 'PROVIDER_ERROR', message: msg };
}

async function* parseSseStream(res, signal) {
  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  while (true) {
    if (signal?.aborted) throw signal.reason || new Error('Aborted');
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let idx;
    while ((idx = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, idx).trim();
      buffer = buffer.slice(idx + 1);
      if (line.startsWith('data:')) {
        const data = line.slice(5).trim();
        if (data) yield data;
      }
    }
  }
}

async function* parseNdjsonStream(res, signal) {
  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  while (true) {
    if (signal?.aborted) throw signal.reason || new Error('Aborted');
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let idx;
    while ((idx = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, idx).trim();
      buffer = buffer.slice(idx + 1);
      if (line) yield line;
    }
  }
}

async function streamAnthropic({ apiKey, model, baseUrl, messages, system, signal }) {
  const root = (baseUrl || PROVIDER_DEFAULTS.anthropic.baseUrl).replace(/\/+$/, '');
  const formatted = messages.map(m => {
    if (m.role === 'user' && m.images?.length) {
      return {
        role: 'user',
        content: [
          ...m.images.map(img => ({
            type: 'image',
            source: { type: 'base64', media_type: img.mimeType || 'image/jpeg', data: img.data }
          })),
          { type: 'text', text: m.content || ' ' }
        ]
      };
    }
    return { role: m.role === 'assistant' ? 'assistant' : 'user', content: m.content || ' ' };
  });

  const res = await fetch(`${root}/messages`, {
    method: 'POST',
    signal,
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01'
    },
    body: JSON.stringify({
      model,
      system,
      messages: formatted,
      max_tokens: 2048,
      temperature: 0.6,
      stream: true
    })
  });
  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    throw classifyHttpError(res.status, errBody, res.headers);
  }
  return async function* () {
    for await (const data of parseSseStream(res, signal)) {
      if (data === '[DONE]') break;
      let j;
      try { j = JSON.parse(data); } catch { continue; }
      if (j.type === 'content_block_delta' && j.delta?.type === 'text_delta' && j.delta.text) {
        yield j.delta.text;
      }
    }
  };
}

async function streamOpenAI({ apiKey, model, baseUrl, messages, system, signal }) {
  const root = (baseUrl || PROVIDER_DEFAULTS.openai.baseUrl).replace(/\/+$/, '');
  const formatted = [
    ...(system ? [{ role: 'system', content: system }] : []),
    ...messages.map(m => {
      if (m.role === 'user' && m.images?.length) {
        return {
          role: 'user',
          content: [
            { type: 'text', text: m.content || ' ' },
            ...m.images.map(img => ({
              type: 'image_url',
              image_url: { url: `data:${img.mimeType || 'image/jpeg'};base64,${img.data}` }
            }))
          ]
        };
      }
      return { role: m.role === 'assistant' ? 'assistant' : 'user', content: m.content || ' ' };
    })
  ];

  const headers = { 'Content-Type': 'application/json' };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

  const res = await fetch(`${root}/chat/completions`, {
    method: 'POST',
    signal,
    headers,
    body: JSON.stringify({
      model,
      messages: formatted,
      temperature: 0.6,
      stream: true
    })
  });
  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    throw classifyHttpError(res.status, errBody, res.headers);
  }
  return async function* () {
    for await (const data of parseSseStream(res, signal)) {
      if (data === '[DONE]') break;
      let j;
      try { j = JSON.parse(data); } catch { continue; }
      if (j.error) {
        throw { code: 'PROVIDER_ERROR', message: j.error.message || 'Streaming error' };
      }
      const delta = j.choices?.[0]?.delta?.content;
      if (delta) yield delta;
    }
  };
}

async function streamGemini({ apiKey, model, baseUrl, messages, system, signal }) {
  const root = (baseUrl || PROVIDER_DEFAULTS.gemini.baseUrl).replace(/\/+$/, '');
  const contents = messages.map(m => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [
      { text: m.content || ' ' },
      ...(m.role === 'user' && m.images?.length
        ? m.images.map(img => ({ inlineData: { mimeType: img.mimeType || 'image/jpeg', data: img.data } }))
        : [])
    ]
  }));

  const res = await fetch(`${root}/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`, {
    method: 'POST',
    signal,
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey
    },
    body: JSON.stringify({
      contents,
      ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
      generationConfig: { temperature: 0.6, maxOutputTokens: 2048 }
    })
  });
  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    throw classifyHttpError(res.status, errBody, res.headers);
  }
  return async function* () {
    for await (const data of parseSseStream(res, signal)) {
      let j;
      try { j = JSON.parse(data); } catch { continue; }
      const parts = j.candidates?.[0]?.content?.parts || [];
      for (const p of parts) {
        if (p.text) yield p.text;
      }
    }
  };
}

async function streamOllama({ model, baseUrl, messages, system, signal }) {
  const root = (baseUrl || PROVIDER_DEFAULTS.ollama.baseUrl).replace(/\/+$/, '');
  const formatted = [
    ...(system ? [{ role: 'system', content: system }] : []),
    ...messages.map(m => ({
      role: m.role === 'assistant' ? 'assistant' : 'user',
      content: m.content || ' ',
      ...(m.role === 'user' && m.images?.length ? { images: m.images.map(i => i.data) } : {})
    }))
  ];

  const res = await fetch(`${root}/api/chat`, {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      messages: formatted,
      stream: true,
      think: process.env.OLLAMA_THINK === 'true',
      keep_alive: process.env.OLLAMA_KEEP_ALIVE || '3m',
      options: {
        num_ctx: 8192,
        num_thread: Math.max(4, Math.min(8, Math.floor((os.cpus()?.length || 8) * 0.45))),
      },
    })
  });
  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    throw classifyHttpError(res.status, errBody, res.headers);
  }
  return async function* () {
    for await (const line of parseNdjsonStream(res, signal)) {
      let j;
      try { j = JSON.parse(line); } catch { continue; }
      if (j.error) throw { code: 'PROVIDER_ERROR', message: j.error };
      if (j.message?.content) yield j.message.content;
      if (j.done) break;
    }
  };
}

async function runStreamAttempt({ resolvedProvider, resolvedModel, resolvedBaseUrl, resolvedKey, messages, system, externalSignal, onPhase, onToken }) {
  const ctrl = new AbortController();
  let timeoutReason = null;
  let gotFirstToken = false;

  const onExternalAbort = () => {
    timeoutReason = { code: 'CANCELLED', message: 'Generation stopped.' };
    ctrl.abort();
  };
  if (externalSignal) {
    if (externalSignal.aborted) {
      throw { code: 'CANCELLED', message: 'Generation stopped.' };
    }
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  // The local runtime can load model weights and encode an image before returning headers.
  const localRuntime = resolvedProvider === 'ollama' || resolvedProvider === 'lmstudio';
  const headerSeconds = localRuntime ? 60 : 8;
  const firstTokenSeconds = localRuntime ? 90 : 20;
  const connectTimer = setTimeout(() => {
    timeoutReason = { code: 'TIMEOUT', message: localRuntime
      ? `The local model did not start responding within ${headerSeconds}s.`
      : `Connection timed out after ${headerSeconds}s.` };
    ctrl.abort();
  }, headerSeconds * 1000);

  const firstTokenTimer = setTimeout(() => {
    if (!gotFirstToken) {
      timeoutReason = { code: 'TIMEOUT', message: `No response within ${firstTokenSeconds}s.` };
      ctrl.abort();
    }
  }, firstTokenSeconds * 1000);

  const totalTimer = setTimeout(() => {
    timeoutReason = { code: 'TIMEOUT', message: 'Request timed out after 120s.' };
    ctrl.abort();
  }, 120000);

  try {
    onPhase?.('thinking');
    const args = { apiKey: resolvedKey, model: resolvedModel, baseUrl: resolvedBaseUrl, messages, system, signal: ctrl.signal };
    let iterFactory;
    if (resolvedProvider === 'anthropic') iterFactory = await streamAnthropic(args);
    else if (resolvedProvider === 'openai' || resolvedProvider === 'openrouter' || resolvedProvider === 'lmstudio' || resolvedProvider === 'groq') iterFactory = await streamOpenAI(args);
    else if (resolvedProvider === 'gemini') iterFactory = await streamGemini(args);
    else if (resolvedProvider === 'ollama') iterFactory = await streamOllama(args);
    else throw { code: 'PROVIDER_ERROR', message: `Unsupported provider: ${resolvedProvider}` };

    clearTimeout(connectTimer);
    let fullText = '';

    for await (const chunk of iterFactory()) {
      if (!gotFirstToken) {
        gotFirstToken = true;
        clearTimeout(firstTokenTimer);
        onPhase?.('responding');
      }
      fullText += chunk;
      onToken?.(chunk);
    }

    clearTimeout(firstTokenTimer);
    clearTimeout(totalTimer);
    onPhase?.('done');
    return fullText;
  } catch (err) {
    clearTimeout(connectTimer);
    clearTimeout(firstTokenTimer);
    clearTimeout(totalTimer);
    if (timeoutReason) throw timeoutReason;
    if (err && err.code) throw err;
    throw classifyNetworkError(err);
  } finally {
    if (externalSignal) externalSignal.removeEventListener('abort', onExternalAbort);
  }
}

async function pickOfflineLocalTarget(pub) {
  try {
    const locals = await detectLocalModels();
    const candidates = locals.models.filter((m) =>
      m.live &&
      m.id &&
      !/[:@-]cloud\b|embed|rerank/i.test(m.id) &&
      (m.provider === 'ollama' || m.provider === 'lmstudio')
    );
    const configuredOllama = pub?.providers?.ollama?.model;
    const preferred =
      candidates.find((m) => m.provider === 'ollama' && m.id === configuredOllama) ||
      candidates.find((m) => m.provider === 'ollama') ||
      candidates[0];
    if (preferred) {
      return {
        provider: preferred.provider,
        model: preferred.id,
        baseUrl: preferred.baseUrl || pub?.providers?.[preferred.provider]?.baseUrl || PROVIDER_DEFAULTS[preferred.provider].baseUrl
      };
    }
  } catch {}
  return null;
}

async function runStream({ provider, model, baseUrl, apiKey, messages, system = SYSTEM_PROMPT, externalSignal, allowOfflineFallback = true, onPhase, onToken }) {
  const pub = await getPublicConfig();
  const resolvedProvider = provider || pub.selectedProvider;
  if (!resolvedProvider) {
    throw { code: 'NO_KEY', message: 'No AI provider is configured yet.' };
  }

  const pInfo = pub.providers[resolvedProvider];
  const resolvedModel = resolveModelAlias(resolvedProvider, model || pInfo?.model || PROVIDER_DEFAULTS[resolvedProvider].defaultModel);
  const resolvedBaseUrl = baseUrl || pInfo?.baseUrl || PROVIDER_DEFAULTS[resolvedProvider].baseUrl;
  const resolvedKey = getApiKey(resolvedProvider, apiKey);

  if (resolvedProvider !== 'ollama' && resolvedProvider !== 'lmstudio' && !resolvedKey) {
    throw { code: 'NO_KEY', message: `No API key configured for ${PROVIDER_DEFAULTS[resolvedProvider]?.label || resolvedProvider}.` };
  }

  const backups = apiKey ? [] : (loadConfigFile().providers?.[resolvedProvider]?.extraKeys || []).map(decryptSecret).filter(Boolean);
  let emitted = false;
  try {
    const keys = [resolvedKey, ...backups];
    for (const [index, key] of keys.entries()) {
      let attemptModel = resolvedModel;
      try {
        return await runStreamAttempt({ resolvedProvider, resolvedModel: attemptModel, resolvedBaseUrl, resolvedKey: key,
          messages, system, externalSignal, onPhase,
          onToken: token => { emitted = true; onToken?.(token); } });
      } catch (err) {
        const msg = String(err?.message || '');
        if (!emitted && resolvedProvider === 'openrouter' && attemptModel !== 'openrouter/free' &&
            (err?.status === 404 || /no longer available|no provider serves|no endpoints found/i.test(msg))) {
          attemptModel = 'openrouter/free';
          return await runStreamAttempt({ resolvedProvider, resolvedModel: attemptModel, resolvedBaseUrl, resolvedKey: key,
            messages, system, externalSignal, onPhase,
            onToken: token => { emitted = true; onToken?.(token); } });
        }
        if (emitted || externalSignal?.aborted || ![402, 429].includes(err?.status) || index === keys.length-1) throw err;
      }
    }
  } catch (err) {
    const isLocal = resolvedProvider === 'ollama' || resolvedProvider === 'lmstudio';
    const isConnFailure = err && (err.code === 'OFFLINE' || err.code === 'TIMEOUT');
    if (!isLocal && allowOfflineFallback && !emitted && (isConnFailure || err?.status === 429 || err?.status === 402) && !externalSignal?.aborted) {
      const localTarget = await pickOfflineLocalTarget(pub);
      if (localTarget) {
        onPhase?.('fallback', { provider: localTarget.provider, model: localTarget.model });
        return await runStreamAttempt({
          resolvedProvider: localTarget.provider,
          resolvedModel: localTarget.model,
          resolvedBaseUrl: localTarget.baseUrl,
          resolvedKey: getApiKey(localTarget.provider),
          messages,
          system,
          externalSignal,
          onPhase,
          onToken
        });
      }
    }
    throw err;
  }
}

async function testConnection({ provider, model, apiKey, baseUrl }) {
  const t0 = Date.now();
  try {
    const defaults = PROVIDER_DEFAULTS[provider];
    if (!defaults) return { ok: false, errorCode: 'PROVIDER_ERROR', message: 'Choose a supported provider.' };
    const saved = loadConfigFile().providers?.[provider];
    const endpoint = baseUrl === undefined ? saved?.baseUrl || defaults.baseUrl : baseUrl.trim() || defaults.baseUrl;
    const resolvedKey = getApiKey(provider, apiKey);
    if (provider !== 'ollama' && provider !== 'lmstudio' && !resolvedKey) {
      return { ok: false, errorCode: 'NO_KEY', message: 'Enter an API key first.', latencyMs: 0 };
    }
    if (provider === 'ollama') {
      const alive = await isOllamaAlive(endpoint);
      if (!alive.alive) {
        return { ok: false, errorCode: 'OFFLINE', message: 'Ollama is not running on ' + (endpoint), latencyMs: Date.now() - t0 };
      }
    }
    let models = await listProviderModels(provider, resolvedKey).catch(() => []);
    let requestedModel = resolveModelAlias(provider, model || saved?.model || defaults.defaultModel);
    if (provider === 'openrouter') {
      const acct = openRouterModelsCache.account;
      const inCatalog = models.find(m => m.id === requestedModel);
      if ((inCatalog && inCatalog.accessible === false) || (!inCatalog && models.length > 0 && requestedModel !== 'openrouter/free')) {
        const accessibleFree = models.find(m => m.isFree && m.accessible !== false);
        if (accessibleFree && acct && !acct.hasCredits) {
          requestedModel = accessibleFree.id;
        } else if (!inCatalog && requestedModel.endsWith(':free')) {
          requestedModel = 'openrouter/free';
        }
      }
    }
    let testModel = requestedModel;
    let reply;
    try {
      reply = await runStream({
        provider,
        model: testModel,
        baseUrl: endpoint,
        apiKey: resolvedKey,
        allowOfflineFallback: false,
        messages: [{ role: 'user', content: 'Reply with OK' }],
        system: 'Reply only with OK.'
      });
    } catch (err) {
      if ((err?.status === 404 || err?.status === 400 || err?.status === 402) && testModel !== defaults.defaultModel) {
        testModel = defaults.defaultModel;
        reply = await runStream({
          provider,
          model: testModel,
          baseUrl: endpoint,
          apiKey: resolvedKey,
          allowOfflineFallback: false,
          messages: [{ role: 'user', content: 'Reply with OK' }],
          system: 'Reply only with OK.'
        });
      } else {
        throw err;
      }
    }
    if (!String(reply || '').trim()) {
      return { ok: false, errorCode: 'EMPTY_REPLY', message: 'The model responded without any text.', latencyMs: Date.now() - t0 };
    }
    // Persist verified key & heal deprecated saved model immediately so future turns work cleanly
    const patch = {
      provider,
      ...(apiKey && typeof apiKey === 'string' && apiKey.trim() ? { apiKey: apiKey.trim() } : {}),
      ...(baseUrl !== undefined ? { baseUrl: endpoint } : {}),
    };
    if (saved?.model && (resolveModelAlias(provider, saved.model) !== saved.model || testModel !== saved.model)) {
      patch.model = testModel;
    }
    if (patch.apiKey || patch.baseUrl !== undefined || patch.model) {
      await updateConfig(patch);
    }
    if (!models.length) {
      models = await listProviderModels(provider, resolvedKey).catch(() => []);
    }
    const freeCount = models.filter(m => m.isFree).length;
    const paidCount = models.filter(m => !m.isFree && !m.isLocal).length;
    const accessibleCount = models.filter(m => m.accessible !== false).length;
    const acct = provider === 'openrouter' ? openRouterModelsCache.account : null;
    let summary = `${models.length} models (${freeCount} Free · ${paidCount} Paid)`;
    if (provider === 'openrouter' && acct) {
      summary = acct.hasCredits
        ? `Credits active · ${accessibleCount} usable (${freeCount} Free · ${paidCount} Paid)`
        : `Free-tier key · ${freeCount} Free models ready (Paid requires credits)`;
    }
    return {
      ok: true,
      latencyMs: Date.now() - t0,
      modelUsed: testModel,
      reply: String(reply).trim().slice(0, 60),
      modelsCount: models.length,
      freeCount,
      paidCount,
      accessibleCount,
      account: acct,
      summary,
      models,
    };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - t0,
      errorCode: err.code || 'PROVIDER_ERROR',
      message: err.message || 'Connection test failed.'
    };
  }
}

function getKeySyncEntries() {
  const out = [];
  for (const id of Object.keys(PROVIDER_DEFAULTS)) {
    const k = getApiKey(id);
    if (k) out.push({ provider: id, apiKey: k, backups: (loadConfigFile().providers?.[id]?.extraKeys || []).map(decryptSecret).filter(Boolean) });
  }
  return out;
}

function normalizeSpokenCommand(text) {
  return String(text || '')
    .replace(/\bwhat['’]?s\s+app\b/gi, 'WhatsApp')
    .replace(/\bwhats\s+app\b/gi, 'WhatsApp')
    .replace(/\bwhat\s+app\b/gi, 'WhatsApp')
    .replace(/\byou\s+tube\b/gi, 'YouTube')
    .replace(/\b(?:v\s*s|vc)\s+code\b/gi, 'VS Code')
    .replace(/\b(?:chart|charted|chad|chap|shot|chat)\s+g\s*p\s*t\b/gi, 'ChatGPT')
    .replace(/\b(?:chart|charted|chad|chap|shot)\s*gpt\b/gi, 'ChatGPT')
    .replace(/\bchat\s+gpt\b/gi, 'ChatGPT')
    .replace(/\bg\s+mail\b/gi, 'Gmail')
    .replace(/\bdis\s+cord\b/gi, 'Discord')
    .replace(/\btele\s+gram\b/gi, 'Telegram')
    .trim();
}

function matchLocalIntent(text) {
  const t = normalizeSpokenCommand(text);
  if (!t) return null;
  if (/^(?:(?:hey|ok|okay|hi|hello|yo)\s+)?sakhi[,.!?\s]*$/i.test(t)) {
    return { type: 'answer', reply: 'Yes, boss.' };
  }
  if (/^(?:good\s+)?(morning|afternoon|evening)(?:\s+sakhi)?[,.!?\s]*$/i.test(t)) {
    const part = t.match(/\b(morning|afternoon|evening)\b/i)[1].toLowerCase();
    return { type: 'answer', reply: `Good ${part}, boss. How can I help?` };
  }
  if (/^(?:(?:hey|hi|hello)\s+)?sakhi[, ]+(?:are you (?:there|online|ready|listening)|you there)\??$/i.test(t) || /^(?:are you (?:there|online|ready|listening)|you there)\??$/i.test(t)) {
    return { type: 'answer', reply: 'Yes, boss. Listening and ready.' };
  }
  if (/^(?:thank\s*you|thanks|thx|tysm)(?:\s+sakhi)?[.!?\s]*$/i.test(t)) {
    return { type: 'answer', reply: 'Anytime, boss.' };
  }
  if (/^(?:take a |capture )?screenshot$/i.test(t)) return { type: 'action', action: 'screenshot', reply: 'Screenshot captured and copied to clipboard.' };
  if (/^(?:please\s+)?(?:extract|copy|grab|ocr)\s+(?:all\s+)?(?:the\s+)?text\s+(?:from|on|in)\s+(?:my\s+|the\s+)?(?:screen|display|image)$/i.test(t)
    || /^(?:please\s+)?ocr(?:\s+(?:my|the))?\s+screen$/i.test(t)) {
    return { type: 'action', action: 'ocr-copy', reply: 'Extracted text from screen and copied to clipboard.' };
  }
  if (/^(?:please\s+)?(?:show|reveal|go to|open)\s+(?:(?:my|the)\s+)?desktop[.!?]*$/i.test(t)) {
    return { type: 'action', action: 'show-desktop', reply: 'Desktop shown.' };
  }
  if (/^(?:show |open )?clipboard$/i.test(t)) return { type: 'nav', page: 'clipboard', reply: 'Opened Clipboard history.' };
  const volMatch = t.match(/^volume\s+(?:to\s+)?(\d{1,3})%?$/i);
  if (volMatch) {
    const val = Math.max(0, Math.min(100, parseInt(volMatch[1], 10)));
    return { type: 'volume', value: val, reply: `Volume set to ${val}%.` };
  }
  const brightMatch = t.match(/^brightness\s+(?:to\s+)?(\d{1,3})%?$/i);
  if (brightMatch) {
    const val = Math.max(0, Math.min(100, parseInt(brightMatch[1], 10)));
    return { type: 'brightness', value: val, reply: `Brightness set to ${val}%.` };
  }
  const awayMatch = t.match(/^away mode\s+(on|off)$/i);
  if (awayMatch) {
    const on = awayMatch[1].toLowerCase() === 'on';
    return { type: 'away', value: on, reply: `Away mode turned ${on ? 'on' : 'off'}.` };
  }
  if (/^(?:pause|play|resume|unpause)(?:\s+(?:(?:the|my|this)\s+)?(?:video|music|song|media|playback|screen|it|that))?(?:\s+(?:on|in)\s+(?:the\s+|my\s+)?screen)?$/i.test(t)) {
    return { type: 'media', cmd: 'playPause', reply: /^pause\b/i.test(t) ? 'Paused.' : 'Resumed playback.' };
  }
  if (/^(?:hey\s+|sakhi[,\s]+|please\s+)?(?:what(?:'s|\s+is)\s+(?:the\s+)?(?:current\s+)?time(?:\s+right\s+now|\s+now)?|tell\s+me\s+(?:the\s+)?time|what\s+time\s+is\s+it(?:\s+right\s+now|\s+now)?)\??$/i.test(t)) {
    const now = new Date();
    const formatted = now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: true });
    return { type: 'answer', reply: `It is ${formatted}.` };
  }
  if (/^(?:hey\s+|sakhi[,\s]+|please\s+)?(?:what(?:'s|\s+is)\s+(?:today'?s\s+)?(?:date|day)(?:\s+today)?|what\s+day\s+is\s+(?:it|today))\??$/i.test(t)) {
    const now = new Date();
    const formatted = now.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
    return { type: 'answer', reply: `Today is ${formatted}.` };
  }
  return null;
}

module.exports = {
  PROVIDER_DEFAULTS,
  getPublicConfig,
  getSavedSelection,
  updateConfig,
  detectLocalModels,
  listProviderModels,
  runStream,
  testConnection,
  matchLocalIntent,
  getKeySyncEntries
};
