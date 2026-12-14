const { contextBridge, ipcRenderer, webUtils } = require('electron');

// Active AI & TTS stream listeners keyed by requestId
const activeAiStreams = new Map();
const activeTtsStreams = new Map();

ipcRenderer.on('sakhi:tts:event', (_e, payload) => {
  if (!payload || !payload.requestId) return;
  const entry = activeTtsStreams.get(payload.requestId);
  if (!entry) return;
  if (payload.type === 'chunk') {
    entry.onChunk?.({ pcm: payload.pcm, rate: payload.rate, text: payload.text });
  } else if (payload.type === 'done') {
    activeTtsStreams.delete(payload.requestId);
    entry.onDone?.();
  } else if (payload.type === 'error') {
    activeTtsStreams.delete(payload.requestId);
    entry.onError?.(payload.error || 'TTS stream failed');
  }
});

ipcRenderer.on('sakhi:ai:event', (_e, payload) => {
  if (!payload || !payload.requestId) return;
  const entry = activeAiStreams.get(payload.requestId);
  if (!entry) return;
  const { listeners } = entry;
  if (payload.type === 'phase') {
    listeners.phase.forEach(cb => cb(payload.phase, { localWait: payload.localWait === true, model: payload.model, agent: payload.agent }));
  } else if (payload.type === 'token') {
    listeners.token.forEach(cb => cb(payload.token));
  } else if (payload.type === 'permission') {
    listeners.permission.forEach(cb => cb(payload.permission));
  } else if (payload.type === 'done') {
    listeners.phase.forEach(cb => cb('done'));
    listeners.done.forEach(cb => cb(payload.text, payload.meta || {}));
    activeAiStreams.delete(payload.requestId);
  } else if (payload.type === 'error') {
    listeners.phase.forEach(cb => cb('error'));
    listeners.error.forEach(cb => cb(payload.error));
    activeAiStreams.delete(payload.requestId);
  }
});

const sakhiBridge = {
  isElectron: true,
  capture: {
    screen: (opts) => ipcRenderer.invoke('sakhi:capture:screen', opts),
  },
  ocr: {
    image: (png, langs) => ipcRenderer.invoke('sakhi:ocr:image', png, langs),
  },
  file: {
    pathFor: (file) => {
      try { return webUtils.getPathForFile(file); } catch { return ''; }
    },
    info: (filePath) => ipcRenderer.invoke('sakhi:file:info', filePath),
    extract: (filePath) => ipcRenderer.invoke('sakhi:file:extract', filePath),
    startDrag: (filePath) => ipcRenderer.send('sakhi:file:startDrag', filePath),
    open: (filePath) => ipcRenderer.invoke('sakhi:file:open', filePath),
    reveal: (filePath) => ipcRenderer.invoke('sakhi:file:reveal', filePath),
  },
  clipboard: {
    list: () => ipcRenderer.invoke('sakhi:clipboard:list'),
    copy: (id) => ipcRenderer.invoke('sakhi:clipboard:copy', id),
    pin: (id, on) => ipcRenderer.invoke('sakhi:clipboard:pin', id, on),
    remove: (id) => ipcRenderer.invoke('sakhi:clipboard:remove', id),
    clear: () => ipcRenderer.invoke('sakhi:clipboard:clear'),
    setPaused: (on) => ipcRenderer.invoke('sakhi:clipboard:setPaused', on),
    onEvent: (fn) => {
      const listener = (_event, clip) => fn(clip);
      ipcRenderer.on('sakhi:clipboard:event', listener);
      return () => ipcRenderer.removeListener('sakhi:clipboard:event', listener);
    },
    onChange: (fn) => {
      const h = (_e, items) => fn(items);
      ipcRenderer.on('sakhi:clipboard:change', h);
      return () => ipcRenderer.removeListener('sakhi:clipboard:change', h);
    }
  },
  sys: {
    health: () => ipcRenderer.invoke('sakhi:sys:health'),
    showDesktop: () => ipcRenderer.invoke('sakhi:sys:showDesktop'),
    lock: () => ipcRenderer.invoke('sakhi:sys:lock'),
    playPause: () => ipcRenderer.invoke('sakhi:sys:playPause'),
    getBrightness: () => ipcRenderer.invoke('sakhi:sys:getBrightness'),
    setBrightness: (val) => ipcRenderer.invoke('sakhi:sys:setBrightness', Number(val)),
    getVolume: () => ipcRenderer.invoke('sakhi:sys:getVolume'),
    setVolume: (val) => ipcRenderer.invoke('sakhi:sys:setVolume', Number(val)),
    setAutoStart: (on) => ipcRenderer.invoke('sakhi:sys:setAutoStart', Boolean(on)),
    getAutoStart: () => ipcRenderer.invoke('sakhi:sys:getAutoStart'),
    diagnostics: () => ipcRenderer.invoke('sakhi:sys:diagnostics'),
    logError: (subsystem, message, detail) => ipcRenderer.send('sakhi:sys:logError', { subsystem, message, detail }),
    toggleMute: () => ipcRenderer.invoke('sakhi:sys:toggleMute'),
    openExternal: (url) => ipcRenderer.invoke('sakhi:sys:openExternal', String(url || '')),
    getAppUsage: () => ipcRenderer.invoke('sakhi:sys:getAppUsage'),
    onAppUsage: (fn) => {
      const h = (_e, data) => fn(data);
      ipcRenderer.on('sakhi:app:usage', h);
      return () => ipcRenderer.removeListener('sakhi:app:usage', h);
    },
    onVolumeChange: (fn) => {
      const h = (_e, val) => fn(val);
      ipcRenderer.on('sakhi:sys:volumeChange', h);
      return () => ipcRenderer.removeListener('sakhi:sys:volumeChange', h);
    },
    onBrightnessChange: (fn) => {
      const h = (_e, val) => fn(val);
      ipcRenderer.on('sakhi:sys:brightnessChange', h);
      return () => ipcRenderer.removeListener('sakhi:sys:brightnessChange', h);
    },
    volume: {
      get: () => ipcRenderer.invoke('sakhi:sys:getVolume'),
      set: (val, muted) => ipcRenderer.invoke('sakhi:sys:setVolume', Number(val), muted),
      onChange: (fn) => {
        const h = (_e, val) => fn(val);
        ipcRenderer.on('sakhi:sys:volumeChange', h);
        return () => ipcRenderer.removeListener('sakhi:sys:volumeChange', h);
      }
    },
    brightness: {
      get: () => ipcRenderer.invoke('sakhi:sys:getBrightness'),
      set: (val) => ipcRenderer.invoke('sakhi:sys:setBrightness', Number(val)),
      onChange: (fn) => {
        const h = (_e, val) => fn(val);
        ipcRenderer.on('sakhi:sys:brightnessChange', h);
        return () => ipcRenderer.removeListener('sakhi:sys:brightnessChange', h);
      }
    },
    copyText: (text) => ipcRenderer.invoke('sakhi:sys:copyText', String(text ?? '')),
    pasteText: (text, opts = {}) => ipcRenderer.invoke('sakhi:sys:pasteText', String(text || ''), opts || {}),
    actionShortcuts: () => ipcRenderer.invoke('sakhi:sys:actionShortcuts'),
    shortcutConfigs: () => ipcRenderer.invoke('sakhi:sys:shortcutConfigs'),
    bindAction: (id,key) => ipcRenderer.invoke('sakhi:sys:bindAction',id,key),
    bindActionConfig: (id, key, mode) => ipcRenderer.invoke('sakhi:sys:bindActionConfig', id, key, mode),
    getChatShortcut: () => ipcRenderer.invoke('sakhi:sys:getChatShortcut'),
    setChatShortcut: accelerator => ipcRenderer.invoke('sakhi:sys:setChatShortcut', accelerator),
    setChatShortcutConfig: (accelerator, mode) => ipcRenderer.invoke('sakhi:sys:setChatShortcutConfig', accelerator, mode),
    setDictationHotkey: (accelerator, mode) => ipcRenderer.invoke('sakhi:sys:setDictationHotkey', String(accelerator || ''), mode),
    setDictationHotkeyConfig: (accelerator, mode) => ipcRenderer.invoke('sakhi:sys:setDictationHotkeyConfig', String(accelerator || ''), mode),
    getDictationHotkey: () => ipcRenderer.invoke('sakhi:sys:getDictationHotkey'),
    getDictationMode: () => ipcRenderer.invoke('sakhi:sys:getDictationMode'),
    setDictationMode: (mode) => ipcRenderer.invoke('sakhi:sys:setDictationMode', mode),
    checkInputFocus: () => ipcRenderer.invoke('sakhi:sys:checkInputFocus')
  },
  activity: {
    onEvent: (fn) => {
      const listener = (_event, payload) => fn(payload);
      ipcRenderer.on('sakhi:activity:event', listener);
      return () => ipcRenderer.removeListener('sakhi:activity:event', listener);
    },
    callAction: (id, action) => ipcRenderer.invoke('sakhi:activity:callAction', id, action),
    dismissCall: (id) => ipcRenderer.send('sakhi:activity:dismissCall', id),
  },
  devices: {
    list: () => ipcRenderer.invoke('sakhi:devices:list')
  },
  win: {
    ready: () => ipcRenderer.send('sakhi:win:ready'),
    resize: (w, h, opts = {}) => ipcRenderer.send('sakhi:win:resize', { w, h, ...(opts && typeof opts === 'object' ? opts : {}) }),
    setInteractive: (bool) => ipcRenderer.send('sakhi:win:setInteractive', Boolean(bool)),
    getDisplay: () => ipcRenderer.invoke('sakhi:win:getDisplay'),
    getContentProtection: () => ipcRenderer.invoke('sakhi:win:getContentProtection'),
    setContentProtection: (bool) => ipcRenderer.send('sakhi:win:setContentProtection', Boolean(bool)),
    onBoundsSynced: (fn) => {
      const h = (_e, bounds) => fn(bounds);
      ipcRenderer.on('sakhi:win:boundsSynced', h);
      return () => ipcRenderer.removeListener('sakhi:win:boundsSynced', h);
    },
    setPlacement: (placement) => ipcRenderer.send('sakhi:win:setPlacement', placement || {}),
    setStageFullscreen: (bool, point) => ipcRenderer.sendSync('sakhi:win:setStageFullscreen', Boolean(bool), point),
    setFocusable: (bool) => ipcRenderer.send('sakhi:win:setFocusable', Boolean(bool)),
    focus: () => ipcRenderer.send('sakhi:win:focus'),
    expandWisprNotes: (open) => ipcRenderer.send('sakhi:win:expandWisprNotes', Boolean(open)),
    setWisprRegion: (rects, hits) => ipcRenderer.send('sakhi:win:setWisprRegion', rects, hits),
    setWisprMouseInput: (on) => ipcRenderer.send('sakhi:win:setWisprMouseInput', Boolean(on)),
    setWisprFocusable: (bool) => ipcRenderer.send('sakhi:win:setWisprFocusable', Boolean(bool)),
    refreshWisprBackdrop: () => ipcRenderer.send('sakhi:win:refreshWisprBackdrop'),
    onWisprAppearance: (fn) => {
      const listener = (_event, appearance) => fn(appearance);
      ipcRenderer.on('sakhi:win:wisprAppearance', listener);
      return () => ipcRenderer.removeListener('sakhi:win:wisprAppearance', listener);
    },
    onCursor: (fn) => {
      const listener = (_event, point) => fn(point);
      ipcRenderer.on('sakhi:win:cursor', listener);
      return () => ipcRenderer.removeListener('sakhi:win:cursor', listener);
    },
    onDesktopPress: (fn) => {
      const listener = (_event, point) => fn(point);
      ipcRenderer.on('sakhi:win:pointerPressed', listener);
      return () => ipcRenderer.removeListener('sakhi:win:pointerPressed', listener);
    },
    wisprReady: () => ipcRenderer.send('sakhi:win:wisprReady'),
    moveWispr: (dx, dy, persist = false) => ipcRenderer.send('sakhi:win:moveWispr', Number(dx) || 0, Number(dy) || 0, Boolean(persist))
  },
  screen: {
    capture: (opts) => ipcRenderer.invoke('sakhi:screen:capture', opts),
    onDrag: (fn) => {
      const h = (_e, data) => fn(data);
      ipcRenderer.on('sakhi:screen:drag', h);
      return () => ipcRenderer.removeListener('sakhi:screen:drag', h);
    }
  },
  actions: {
    run: (id, options) => ipcRenderer.invoke('sakhi:actions:run', id, options)
  },
  wake: {
    start: () => ipcRenderer.invoke('sakhi:wake:start'),
    stop: () => ipcRenderer.invoke('sakhi:wake:stop'),
    setSensitivity: (n) => ipcRenderer.send('sakhi:wake:sensitivity', n)
  },
  ai: {
    ask: ({ text, history = [], context = {}, provider, model, mode, conversationId, utteranceId } = {}) => {
      const requestId = 'req_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
      const listeners = { phase: [], token: [], done: [], error: [], permission: [] };
      activeAiStreams.set(requestId, { listeners });

      const emitter = {
        requestId,
        onPhase: (cb) => { listeners.phase.push(cb); return emitter; },
        onToken: (cb) => { listeners.token.push(cb); return emitter; },
        onPermission: (cb) => { listeners.permission.push(cb); return emitter; },
        onDone: (cb) => { listeners.done.push(cb); return emitter; },
        onError: (cb) => { listeners.error.push(cb); return emitter; },
        cancel: () => {
          activeAiStreams.delete(requestId);
          ipcRenderer.send('sakhi:ai:cancel', requestId);
        }
      };

      ipcRenderer.send('sakhi:ai:ask', { requestId, text, history, context, provider, model, mode, conversationId, utteranceId });
      return emitter;
    },
    cancel: (requestId) => ipcRenderer.send('sakhi:ai:cancel', requestId),
    answerPermission: (opts = {}) => ipcRenderer.invoke('sakhi:ai:answerPermission', opts),
    getConfig: () => ipcRenderer.invoke('sakhi:ai:getConfig'),
    setConfig: (patch) => ipcRenderer.invoke('sakhi:ai:setConfig', patch),
    testConnection: (opts) => ipcRenderer.invoke('sakhi:ai:testConnection', opts),
    detectLocal: () => ipcRenderer.invoke('sakhi:ai:detectLocal'),
    listModels: (providerId, opts) => ipcRenderer.invoke('sakhi:ai:listModels', providerId, opts),
    preload: (provider, model) => ipcRenderer.invoke('sakhi:ai:preload', { provider, model }),
    onConfigChanged: (fn) => {
      const h = (_e, cfg) => fn(cfg);
      ipcRenderer.on('sakhi:ai:configChanged', h);
      return () => ipcRenderer.removeListener('sakhi:ai:configChanged', h);
    }
  },
  chat: {
    open: (opts) => ipcRenderer.invoke('sakhi:chat:open', opts || {}),
    hide: () => ipcRenderer.invoke('sakhi:chat:hide'),
    toggle: () => ipcRenderer.invoke('sakhi:chat:toggle'),
    ready: () => ipcRenderer.send('sakhi:chat:ready'),
    presented: (id) => ipcRenderer.send('sakhi:chat:presented', id),
    setShape: (rects) => ipcRenderer.send('sakhi:chat:setShape', rects),
    move: (x, y, opts) => ipcRenderer.send('sakhi:chat:move', x, y, opts || {}),
    dragEnd: () => ipcRenderer.send('sakhi:chat:dragEnd'),
    resize: (width, height, x, y) => ipcRenderer.send('sakhi:chat:resize', width, height, x, y),
    setHidden: (hidden) => ipcRenderer.send('sakhi:chat:setHidden', Boolean(hidden)),
    setFocusable: (on) => ipcRenderer.send('sakhi:chat:setFocusable', Boolean(on)),
    resizeQuickAsk: (heightPx) => ipcRenderer.send('sakhi:chat:resizeQuickAsk', Number(heightPx) || 92),
    onState: (fn) => {
      const h = (_e, state) => fn(state || {});
      ipcRenderer.on('sakhi:chat:state', h);
      return () => ipcRenderer.removeListener('sakhi:chat:state', h);
    }
  },
  models: {
    open: (opts) => ipcRenderer.invoke('sakhi:models:open', opts || {}),
    close: () => ipcRenderer.invoke('sakhi:models:close'),
    ready: () => ipcRenderer.send('sakhi:models:ready'),
    onOpen: (fn) => {
      const h = (_e, opts) => fn(opts || {});
      ipcRenderer.on('sakhi:models:open', h);
      return () => ipcRenderer.removeListener('sakhi:models:open', h);
    }
  },
  voice: {
    start: (opts) => ipcRenderer.invoke('sakhi:voice:start', opts),
    stop: () => ipcRenderer.invoke('sakhi:voice:stop')
  },
  tts: {
    stream: ({ text, voice, speed, dtype } = {}, handlers = {}) => {
      const requestId = 'tts_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
      activeTtsStreams.set(requestId, handlers || {});
      ipcRenderer.send('sakhi:tts:stream', { requestId, text, voice, speed, dtype });
      return () => {
        activeTtsStreams.delete(requestId);
        ipcRenderer.send('sakhi:tts:cancel', requestId);
      };
    },
    cancel: (requestId) => ipcRenderer.send('sakhi:tts:cancel', requestId),
  },
  record: {
    ink: {
      set: (tool) => ipcRenderer.invoke('record:ink:set', tool),
      get: () => ipcRenderer.invoke('record:ink:get'),
      dismiss: () => ipcRenderer.send('record:ink:dismiss'),
      onChange: (fn) => {
        const listener = (_event, change) => fn(change);
        ipcRenderer.on('record:ink:change', listener);
        return () => ipcRenderer.removeListener('record:ink:change', listener);
      },
    },
    start: (opts) => ipcRenderer.invoke('sakhi:record:start', opts),
    stop: () => ipcRenderer.invoke('sakhi:record:stop'),
    setPaused: (paused) => ipcRenderer.invoke('sakhi:record:setPaused', paused),
  },
  floating: {
    ready: () => ipcRenderer.send('sakhi:float:ready'),
    dismiss: () => ipcRenderer.send('sakhi:float:dismiss'),
    wake: () => ipcRenderer.send('sakhi:app:wake'),
    resize: (w, h) => ipcRenderer.send('sakhi:float:resize', { w, h }),
    onRender: (fn) => ipcRenderer.on('sakhi:float:render', (_event, payload) => fn(payload)),
  },
  watch: {
    cancelRead: () => ipcRenderer.send('sakhi:watch:cancelRead'),
    start: (rule) => ipcRenderer.invoke('sakhi:watch:start', rule),
    stop: (id) => ipcRenderer.invoke('sakhi:watch:stop', id),
    onEvent: (fn) => {
      const h = (_e, ev) => fn(ev);
      ipcRenderer.on('sakhi:watch:event', h);
      return () => ipcRenderer.removeListener('sakhi:watch:event', h);
    }
  },
  mode: {
    get: () => ipcRenderer.invoke('sakhi:mode:get'),
    set: (m) => ipcRenderer.send('sakhi:mode:set', m),
    onChanged: (fn) => {
      const h = (_e, m) => fn(m);
      ipcRenderer.on('sakhi:mode:changed', h);
      return () => ipcRenderer.removeListener('sakhi:mode:changed', h);
    },
    away: (on) => ipcRenderer.send('sakhi:mode:away', Boolean(on)),
    security: (on) => ipcRenderer.send('sakhi:mode:security', Boolean(on)),
  },
  app: {
    openMain: () => ipcRenderer.invoke('sakhi:app:openMain'),
    onOpenHome: (fn) => {
      const listener = () => fn();
      ipcRenderer.on('sakhi:app:openHome', listener);
      return () => ipcRenderer.removeListener('sakhi:app:openHome', listener);
    },
    collapseIsland: () => ipcRenderer.send('sakhi:app:collapseIsland'),
    onCollapse: (fn) => {
      const h = (_e, toggle) => fn(toggle);
      ipcRenderer.on('sakhi:app:collapseIsland', h);
      return () => ipcRenderer.removeListener('sakhi:app:collapseIsland', h);
    },
    onNavGo: (fn) => {
      const h = (_e, page) => fn(page);
      ipcRenderer.on('sakhi:nav:go', h);
      return () => ipcRenderer.removeListener('sakhi:nav:go', h);
    },
    onWake: (fn) => {
      const h = () => fn();
      ipcRenderer.on('sakhi:app:wake', h);
      return () => ipcRenderer.removeListener('sakhi:app:wake', h);
    },
    onFullscreen: (fn) => {
      const h = (_e, fs) => fn(Boolean(fs));
      ipcRenderer.on('sakhi:app:fullscreen', h);
      return () => ipcRenderer.removeListener('sakhi:app:fullscreen', h);
    },
    setHiddenInFullscreen: (on) => ipcRenderer.send('sakhi:app:setHiddenInFullscreen', Boolean(on)),
    setNotchAttached: (on) => ipcRenderer.send('sakhi:app:setNotchAttached', Boolean(on)),
    toggleWisprBar: (open) => ipcRenderer.invoke('sakhi:app:toggleWisprBar', open),
    onDictationToggle: (fn) => {
      const h = () => fn();
      ipcRenderer.on('sakhi:app:dictationToggle', h);
      return () => ipcRenderer.removeListener('sakhi:app:dictationToggle', h);
    },
    onDictationStart: (fn) => {
      const h = (_e, payload) => fn(payload || {});
      ipcRenderer.on('sakhi:app:dictationStart', h);
      return () => ipcRenderer.removeListener('sakhi:app:dictationStart', h);
    },
    onDictationStop: (fn) => {
      const h = (_e, cancel) => fn(cancel === true);
      ipcRenderer.on('sakhi:app:dictationStop', h);
      return () => ipcRenderer.removeListener('sakhi:app:dictationStop', h);
    },
    onDictationHotkeyChanged: (fn) => {
      const h = (_e, acc, triggerMode) => fn(String(acc || ''), triggerMode);
      ipcRenderer.on('sakhi:app:dictationHotkeyChanged', h);
      return () => ipcRenderer.removeListener('sakhi:app:dictationHotkeyChanged', h);
    },
    onDictationModeChanged: (fn) => {
      const listener = (_event, mode) => fn(mode);
      ipcRenderer.on('sakhi:app:dictationModeChanged', listener);
      return () => ipcRenderer.removeListener('sakhi:app:dictationModeChanged', listener);
    },
    onWisprEnabledChanged: (fn) => {
      const h = (_e, on) => fn(Boolean(on));
      ipcRenderer.on('sakhi:app:wisprEnabledChanged', h);
      return () => ipcRenderer.removeListener('sakhi:app:wisprEnabledChanged', h);
    },
    notifyWisprListening: (listening) => ipcRenderer.send('sakhi:app:wisprListening', Boolean(listening)),
    cancelDictation: () => ipcRenderer.send('sakhi:app:cancelDictation'),
    onWisprListening: (fn) => {
      const h = (_e, listening) => fn(Boolean(listening));
      ipcRenderer.on('sakhi:app:wisprListening', h);
      return () => ipcRenderer.removeListener('sakhi:app:wisprListening', h);
    },
  },
  notes: {
    save: (opts = {}) => ipcRenderer.invoke('sakhi:notes:save', opts || {})
  },
  spotlight: {
    search: (q) => ipcRenderer.invoke('sakhi:spotlight:search', String(q || '')),
    open: (targetPath) => ipcRenderer.invoke('sakhi:spotlight:open', String(targetPath || ''))
  },
  media: {
    getCurrent: () => ipcRenderer.invoke('sakhi:media:current'),
    cmd: (opts = {}) => ipcRenderer.invoke('sakhi:media:cmd', opts),
    playPause: (sessionId = '') => ipcRenderer.invoke('sakhi:media:cmd', { sessionId, action: 'playPause' }),
    play: (sessionId = '') => ipcRenderer.invoke('sakhi:media:cmd', { sessionId, action: 'play' }),
    pause: (sessionId = '') => ipcRenderer.invoke('sakhi:media:cmd', { sessionId, action: 'pause' }),
    next: (sessionId = '') => ipcRenderer.invoke('sakhi:media:cmd', { sessionId, action: 'next' }),
    prev: (sessionId = '') => ipcRenderer.invoke('sakhi:media:cmd', { sessionId, action: 'previous' }),
    onTrack: (fn) => {
      const h = (_e, track) => fn(track);
      ipcRenderer.on('sakhi:media:track', h);
      return () => ipcRenderer.removeListener('sakhi:media:track', h);
    },
    onTimeline: (fn) => {
      const h = (_e, tl) => fn(tl);
      ipcRenderer.on('sakhi:media:timeline', h);
      return () => ipcRenderer.removeListener('sakhi:media:timeline', h);
    },
    onAudioLevel: (fn) => {
      const h = (_e, lvl) => fn(lvl);
      ipcRenderer.on('sakhi:media:audioLevel', h);
      return () => ipcRenderer.removeListener('sakhi:media:audioLevel', h);
    },
    onAck: (fn) => {
      const h = (_e, ack) => fn(ack);
      ipcRenderer.on('sakhi:media:ack', h);
      return () => ipcRenderer.removeListener('sakhi:media:ack', h);
    },
    control: (cmd) => ipcRenderer.send('sakhi:media:control', cmd),
    seek: (pos, sessionId = '') => ipcRenderer.invoke('sakhi:media:cmd', { sessionId, action: 'seek', position: Number(pos) || 0 })
  },
  glow: {
    set: (opts = {}) => ipcRenderer.invoke('sakhi:glow:set', opts),
    emitRegion: (payload = {}) => ipcRenderer.send('glow:regionCircled', payload),
    onRegionCircled: (fn) => {
      const h = (_e, payload) => fn(payload);
      ipcRenderer.on('glow:regionCircled', h);
      return () => ipcRenderer.removeListener('glow:regionCircled', h);
    },
    onStartCircle: (fn) => {
      const h = (_e, active) => fn(active);
      ipcRenderer.on('sakhi:circle:start', h);
      return () => ipcRenderer.removeListener('sakhi:circle:start', h);
    }
  },
  theme: {
    onUpdate: (fn) => {
      const h = (_e, tokens) => fn(tokens);
      ipcRenderer.on('sakhi:theme:update', h);
      return () => ipcRenderer.removeListener('sakhi:theme:update', h);
    },
    set: (tokens) => ipcRenderer.send('sakhi:theme:set', tokens)
  },
  window: {
    setShape: (rects, visualRect) => ipcRenderer.send('sakhi:window:setShape', rects, visualRect),
    setFocusable: (on) => ipcRenderer.send('sakhi:window:setFocusable', Boolean(on))
  },

  // Backward-compatible properties
  windowsAppearance: (request) => ipcRenderer.invoke('windows:appearance', request),
  refreshWindowBackdrop: () => ipcRenderer.send('window:refreshBackdrop'),
  onWindowBackdrop: (fn) => {
    const h = (_e, b) => fn(b);
    ipcRenderer.on('window:backdrop', h);
    return () => ipcRenderer.removeListener('window:backdrop', h);
  },
  openAppearanceSettings: (target) => ipcRenderer.invoke('windows:appearanceSettings', target),
  lockBackground: () => ipcRenderer.invoke('lock:background'),
  lockCheck: () => ipcRenderer.invoke('lock:check'),
  showWidget: () => ipcRenderer.invoke('widget:show'),
  hideWidget: () => ipcRenderer.invoke('widget:hide'),
  updateWidget: (state) => ipcRenderer.send('widget:update', state),
  onWidgetState: (fn) => {
    const h = (_e, s) => fn(s);
    ipcRenderer.on('widget:state', h);
    return () => ipcRenderer.removeListener('widget:state', h);
  },
  isWidget: () => ipcRenderer.invoke('widget:is'),
  setWidgetInteractive: (on) => ipcRenderer.send('widget:interactive', Boolean(on)),
  setWidgetFocusable: (on) => ipcRenderer.send('widget:focusable', Boolean(on)),
  captureInteractive: (on) => ipcRenderer.send('widget:interactive', Boolean(on)),
  focusable: (on) => ipcRenderer.send('widget:focusable', Boolean(on)),
  dragWidget: (dx, dy) => ipcRenderer.send('widget:drag', Number(dx) || 0, Number(dy) || 0),
  dragWidgetEnd: (rect) => ipcRenderer.send('widget:dragEnd', rect),
  onWidgetSide: (fn) => {
    const h = (_e, side) => fn(side);
    ipcRenderer.on('widget:side', h);
    return () => ipcRenderer.removeListener('widget:side', h);
  },
  widgetChat: (text, files) => ipcRenderer.send('widget:chat', String(text ?? ''), files),
  openBrowserHelperSetup: () => ipcRenderer.invoke('browser:helperSetup'),
  dismissWidget: () => ipcRenderer.send('widget:dismiss'),
  setWindowTheme: (theme) => ipcRenderer.invoke('window:theme', theme),
  refreshWidgetBackdrop: () => ipcRenderer.send('widget:refreshBackdrop'),
  onWidgetBackdrop: (fn) => {
    const h = (_e, b) => fn(b);
    ipcRenderer.on('widget:backdrop', h);
    return () => ipcRenderer.removeListener('widget:backdrop', h);
  },
  widgetTyping: () => ipcRenderer.send('widget:typing'),
  onWidgetTyping: (fn) => {
    const h = () => fn();
    ipcRenderer.on('widget:typing', h);
    return () => ipcRenderer.removeListener('widget:typing', h);
  },
  widgetFinish: () => ipcRenderer.send('widget:finish'),
  onWidgetFinish: (fn) => {
    const h = () => fn();
    ipcRenderer.on('widget:finish', h);
    return () => ipcRenderer.removeListener('widget:finish', h);
  },
  widgetStop: () => ipcRenderer.send('widget:stop'),
  onWidgetStop: (fn) => {
    const h = () => fn();
    ipcRenderer.on('widget:stop', h);
    return () => ipcRenderer.removeListener('widget:stop', h);
  },
  widgetVoice: () => ipcRenderer.send('widget:voice'),
  onWidgetVoice: (fn) => {
    const h = () => fn();
    ipcRenderer.on('widget:voice', h);
    return () => ipcRenderer.removeListener('widget:voice', h);
  },
  onWidgetChat: (fn) => {
    const h = (_e, text, files) => fn(text, files);
    ipcRenderer.on('widget:chat', h);
    return () => ipcRenderer.removeListener('widget:chat', h);
  },
  onWidgetDismiss: (fn) => {
    const h = () => fn();
    ipcRenderer.on('widget:dismiss', h);
    return () => ipcRenderer.removeListener('widget:dismiss', h);
  },
  onToggleVoice: (fn) => {
    const h = () => fn();
    ipcRenderer.on('shortcut:toggle-voice', h);
    return () => ipcRenderer.removeListener('shortcut:toggle-voice', h);
  },
  standDown: () => ipcRenderer.invoke('window:standDown'),
  restore: () => ipcRenderer.invoke('window:restore'),
  toggleApp: () => ipcRenderer.invoke('window:toggle'),
  setTitleBar: (colors) => ipcRenderer.send('window:titlebar', colors),
  windowControl: (action) => ipcRenderer.send('window:control', action),
  windowState: () => ipcRenderer.invoke('window:state'),
  onWindowState: (callback) => {
    const listener = (_event, maximized) => callback(maximized);
    ipcRenderer.on('window:state', listener);
    return () => ipcRenderer.removeListener('window:state', listener);
  },
  appIcon: (exePath) => ipcRenderer.invoke('app:icon', String(exePath ?? '')),
  screenshot: () => ipcRenderer.invoke('screen:shot'),
  readScreenOcr: () => ipcRenderer.invoke('screen:readOcr'),
  foregroundApp: () => ipcRenderer.invoke('sakhi:sys:foregroundApp'),
  toggleRecording: () => ipcRenderer.invoke('record:toggle'),
  recordingState: () => ipcRenderer.invoke('record:state'),
  onRecordingState: (fn) => { const h = (_e, s) => fn(s); ipcRenderer.on('record:state', h); return () => ipcRenderer.removeListener('record:state', h); },
  onRecordStart: (fn) => { const h = (_e, s) => fn(s); ipcRenderer.on('record:start', h); return () => ipcRenderer.removeListener('record:start', h); },
  onRecordStop: (fn) => { const h = () => fn(); ipcRenderer.on('record:stop', h); return () => ipcRenderer.removeListener('record:stop', h); },
  onRecordSetPaused: (fn) => { const h = (_e, paused) => fn(paused); ipcRenderer.on('record:setPaused', h); return () => ipcRenderer.removeListener('record:setPaused', h); },
  recordingPaused: (paused) => ipcRenderer.send('record:paused', paused),
  recordingStarted: (mic, dimensions) => ipcRenderer.send('record:started', Boolean(mic), dimensions),
  appendRecording: (bytes) => ipcRenderer.invoke('record:chunk', bytes),
  saveRecording: () => ipcRenderer.invoke('record:save'),
  recordingFailed: (message) => ipcRenderer.send('record:failed', String(message ?? '')),
  onGlowState: (fn) => {
    let received = false;
    let active = true;
    const h = (_e, s) => { received = true; if (active) fn(s); };
    ipcRenderer.on('glow:state', h);
    ipcRenderer.invoke('glow:getState').then(s => { if (active && !received) fn(s); }).catch(() => {});
    return () => { active = false; ipcRenderer.removeListener('glow:state', h); };
  },
  pathForFile: (file) => {
    try { return webUtils?.getPathForFile?.(file) || file?.path || ''; } catch { return ''; }
  },
  toggleMute: () => ipcRenderer.invoke('sakhi:sys:toggleMute'),
  openExternal: (url) => ipcRenderer.invoke('sakhi:sys:openExternal', String(url || '')),
  mediaToggle: () => ipcRenderer.send('sakhi:media:control', 'playPause'),
  mediaNext: () => ipcRenderer.send('sakhi:media:control', 'next'),
  mediaPrev: () => ipcRenderer.send('sakhi:media:control', 'previous'),
  mediaSeek: (pos) => ipcRenderer.send('sakhi:media:seek', Number(pos) || 0),
  cam: {
    open: (shape) => ipcRenderer.invoke('sakhi:cam:open', shape),
    close: () => ipcRenderer.invoke('sakhi:cam:close'),
    state: () => ipcRenderer.invoke('sakhi:cam:state'),
    resize: (w, h) => ipcRenderer.send('sakhi:cam:resize', Number(w) || 204, Number(h) || 204),
    moveBy: (dx, dy) => ipcRenderer.send('sakhi:cam:moveBy', Number(dx) || 0, Number(dy) || 0),
    recording: () => ipcRenderer.invoke('sakhi:cam:recording'),
    onShape: (fn) => {
      const listener = (_event, shape) => fn(shape);
      ipcRenderer.on('sakhi:cam:shape', listener);
      return () => ipcRenderer.removeListener('sakhi:cam:shape', listener);
    },
    shapeChanged: (shape) => ipcRenderer.send('sakhi:cam:shapeChanged', shape),
    onShapeChanged: (fn) => {
      const listener = (_event, shape) => fn(shape);
      ipcRenderer.on('sakhi:cam:shapeChanged', listener);
      return () => ipcRenderer.removeListener('sakhi:cam:shapeChanged', listener);
    },
    previewShape: (rect) => ipcRenderer.send('sakhi:cam:previewShape', rect),
    recordFrame: (frame) => ipcRenderer.send('sakhi:cam:frame', frame),
    onRecordFrame: (fn) => {
      const listener = (_event, frame) => fn(frame);
      ipcRenderer.on('sakhi:cam:recordFrame', listener);
      return () => ipcRenderer.removeListener('sakhi:cam:recordFrame', listener);
    },
  }
};
contextBridge.exposeInMainWorld('__SAKHI_API_BASE__', ipcRenderer.sendSync('sakhi:sys:backendUrl'));

contextBridge.exposeInMainWorld('sakhi', sakhiBridge);
