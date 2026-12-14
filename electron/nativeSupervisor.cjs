// electron/nativeSupervisor.cjs — Supervises sakhi-native.exe with Zod protocol validation, backoff & command ACKs
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const EventEmitter = require('events');
const { z } = require('zod');
const logger = require('./logger.cjs');
const foregroundFields = {
  app: z.string(), title: z.string().optional(), pid: z.number().int().nonnegative().optional(),
  own: z.boolean().optional(), desktop: z.boolean().optional(), fullscreen: z.boolean().optional(),
  point: z.object({ x: z.number().int(), y: z.number().int() }).optional(),
};

// Strict Zod schemas for every helper JSON frame
const HelperMessageSchema = z.discriminatedUnion('t', [
  z.object({ t: z.literal('foreground'), ...foregroundFields }),
  z.object({ t: z.literal('foreground_reply'), reqId: z.string(), ...foregroundFields }),
  z.object({ t: z.literal('mouse_released') }),
  z.object({ t: z.literal('pointer_pressed'), point: foregroundFields.point.unwrap(), at: z.number().int().positive() }),
  z.object({
    t: z.literal('incoming_call'), app: z.string().min(1).max(128),
    id: z.string().uuid().or(z.string().regex(/^[a-f0-9]{32}$/)).optional(),
    caller: z.string().max(160).optional(), accept: z.boolean().optional(), decline: z.boolean().optional()
  }),
  z.object({ t: z.literal('call_ended'), id: z.string() }),
  z.object({ t: z.literal('call_result'), id: z.string(), ok: z.boolean() }),
  z.object({ t: z.literal('ready'), version: z.string().optional() }),
  z.object({ t: z.literal('vol'), v: z.number(), m: z.boolean(), dev: z.string().optional() }),
  z.object({ t: z.literal('bright'), v: z.number() }),
  z.object({
    t: z.literal('clip'),
    type: z.string(),
    len: z.number().optional(),
    owner: z.string().optional(),
    user: z.boolean().optional(),
    text: z.string().optional()
  }),
  z.object({
    t: z.literal('stats'),
    cpu: z.number(),
    ram: z.number(),
    ramUsed: z.number().optional(),
    ramTotal: z.number().optional(),
    disk: z.number(),
    diskUsed: z.number().optional(),
    diskTotal: z.number().optional(),
    battery: z.number().optional(),
    charging: z.boolean().optional()
  }),
  z.object({ t: z.literal('dev_change') }),
  z.object({
    t: z.literal('devices'),
    items: z.array(z.object({
      id: z.string(),
      name: z.string(),
      connected: z.boolean(),
      type: z.string(),
      battery: z.any().nullable().optional()
    }))
  }),
  z.object({
    t: z.literal('media'),
    active: z.boolean(),
    playing: z.boolean(),
    sessionId: z.string().optional(),
    title: z.string().optional(),
    artist: z.string().optional(),
    album: z.string().optional(),
    app: z.string().optional(),
    pos: z.number().optional(),
    duration: z.number().optional(),
    art: z.string().optional(),
    controls: z.object({
      play: z.boolean().optional(),
      pause: z.boolean().optional(),
      next: z.boolean().optional(),
      prev: z.boolean().optional(),
      seek: z.boolean().optional()
    }).optional()
  }),
  z.object({
    t: z.literal('media_tl'),
    sessionId: z.string().optional(),
    pos: z.number(),
    dur: z.number().optional(),
    playing: z.boolean().optional()
  }),
  z.object({
    t: z.literal('media_ack'),
    reqId: z.string().optional(),
    ok: z.boolean(),
    playing: z.boolean().optional(),
    method: z.string().optional(),
    sessionId: z.string().optional(),
    error: z.string().optional()
  }),
  z.object({ t: z.literal('audio_level'), v: z.number() }),
  z.object({ t: z.literal('fullscreen'), v: z.boolean() }),
  z.object({ t: z.literal('screen_drag'), x: z.number(), y: z.number(), dist: z.number().optional() }),
  z.object({ t: z.literal('circle_trigger') }),
  z.object({
    t: z.literal('ocr_res'),
    reqId: z.string().optional(),
    ok: z.boolean(),
    text: z.string().optional(),
    error: z.string().optional()
  }),
  z.object({ t: z.literal('pong'), ts: z.number() }),
  z.object({ t: z.literal('ptt_down') }),
  z.object({ t: z.literal('ptt_up') }),
  z.object({ t: z.literal('ptt_configured'), ok: z.boolean().optional(), vk: z.number().optional() }),
  z.object({ t: z.literal('action_trigger'), id: z.string() }),
  z.object({ t: z.literal('input_focus_res'), reqId: z.string().optional(), focused: z.boolean(), app: z.string().optional() }),
  z.object({ t: z.literal('paste_ack'), reqId: z.string().optional(), ok: z.boolean() }),
  z.object({ t: z.literal('shadow_disabled'), ok: z.boolean().optional() }),
  z.object({ t: z.literal('error'), module: z.string().optional(), cmd: z.string().optional(), msg: z.string() })
]);

class NativeSupervisor extends EventEmitter {
  constructor() {
    super();
    this.proc = null;
    this.restarts = 0;
    this.isShuttingDown = false;
    this.pendingMediaAcks = new Map();
    this.pendingOcrAcks = new Map();
    this.pendingFocusAcks = new Map();
    this.pendingPasteAcks = new Map();
    this.pendingForeground = new Map();
    this.lastPttSpec = null;
    this.lastActionTriggers = [];
    this.state = {
      volume: 0.72,
      muted: false,
      device: 'Speakers',
      brightness: 86,
      stats: null,
      ready: false,
      fullscreen: false,
      devices: []
    };
    this.exePath = path.join(__dirname, '..', 'native', 'sakhi-native.exe');
  }

  start() {
    if (process.platform !== 'win32') return;
    if (!fs.existsSync(this.exePath)) {
      logger.setSubsystemStatus('helper', false, 'sakhi-native.exe missing');
      logger.recordError('helper', 'sakhi-native.exe not found at ' + this.exePath);
      return;
    }

    try {
      this.proc = spawn(this.exePath, ['--owner-pid', String(process.pid)], {
        stdio: ['pipe', 'pipe', 'inherit'],
        windowsHide: true
      });

      if (this.proc.stdin) {
        this.proc.stdin.on('error', (err) => {
          logger.recordError('helper', err, 'stdin pipe error');
        });
      }

      let buffer = '';
      this.proc.stdout.setEncoding('utf8');
      this.proc.stdout.on('data', (chunk) => {
        buffer += chunk;
        const lines = buffer.split('\n');
        buffer = lines.pop();

        for (const line of lines) {
          const trimmed = line.trim();
          if (trimmed) this._handleMessage(trimmed);
        }
      });

      this.proc.on('exit', (code, signal) => {
        this.proc = null;
        this.state.ready = false;
        logger.setSubsystemStatus('helper', false, `Exited (${code}, ${signal})`);
        for (const [reqId, entry] of this.pendingMediaAcks.entries()) {
          clearTimeout(entry.timer);
          entry.resolve({ ok: false, error: 'Helper exited' });
          this.pendingMediaAcks.delete(reqId);
        }
        for (const entry of this.pendingOcrAcks.values()) {
          clearTimeout(entry.timer);
          entry.resolve({ ok: false, error: 'The OCR helper stopped. Try again.' });
        }
        this.pendingOcrAcks.clear();
        this.drainForeground();
        this.state.fullscreen = false;
        this.emit('fullscreen', false);
        if (!this.isShuttingDown) {
          const delay = Math.min(1000 * Math.pow(2, this.restarts++), 15000);
          logger.recordInfo('helper', `Restarting helper in ${delay}ms`);
          setTimeout(() => this.start(), delay);
        }
      });

      this.proc.on('error', (err) => {
        logger.setSubsystemStatus('helper', false, err?.message || 'Spawn error');
        logger.recordError('helper', err);
      });
    } catch (err) {
      logger.setSubsystemStatus('helper', false, err?.message || 'Spawn failed');
      logger.recordError('helper', err);
    }
  }

  _handleMessage(line) {
    let raw;
    try {
      raw = JSON.parse(line);
    } catch (err) {
      if (line && line.includes('"audio_level"') && line.includes(':F3')) return;
      logger.recordError('helper', 'Invalid JSON from helper', line.slice(0, 120));
      return;
    }

    const parsed = HelperMessageSchema.safeParse(raw);
    if (!parsed.success) {
      logger.recordError('helper', 'Schema validation failed', `${raw?.t || 'unknown'}: ${parsed.error.issues[0]?.message || 'invalid'}`);
      return;
    }

    const msg = parsed.data;
    switch (msg.t) {
      case 'ready':
        this.state.ready = true;
        this.restarts = 0;
        logger.setSubsystemStatus('helper', true, `v${msg.version || '8.0.0'}`);
        if (this.lastPttSpec) {
          this.send({ cmd: 'set_ptt_key', ...this.lastPttSpec });
        }
        if (this.lastActionTriggers.length) {
          this.send({ cmd: 'clear_action_triggers' });
          for (const trig of this.lastActionTriggers) {
            this.send({ cmd: 'set_action_trigger', ...trig });
          }
        }
        this.emit('ready', msg);
        break;

      case 'vol':
        this.state.volume = msg.v;
        this.state.muted = msg.m;
        if (msg.dev) this.state.device = msg.dev;
        logger.setSubsystemStatus('audio', true, `${Math.round(msg.v * 100)}%`);
        this.emit('volume', { value: Math.round(msg.v * 100), muted: msg.m, device: msg.dev });
        break;

      case 'bright':
        this.state.brightness = msg.v;
        logger.setSubsystemStatus('brightness', true, `${msg.v}%`);
        this.emit('brightness', msg.v);
        break;

      case 'clip':
        this.emit('clipboard', msg);
        break;

      case 'stats':
        this.state.stats = msg;
        this.emit('stats', msg);
        break;

      case 'dev_change':
        this.emit('device_change');
        this.send({ cmd: 'get_devices' });
        break;

      case 'devices':
        this.state.devices = msg.items;
        this.emit('devices', this.state.devices);
        break;

      case 'media':
        logger.setSubsystemStatus('media', true, msg.active ? `${msg.app || 'Media'}: ${msg.title || ''}` : 'Idle');
        this.emit('media', msg);
        break;

      case 'media_tl':
        this.emit('media_tl', msg);
        break;

      case 'media_ack': {
        this.emit('media_ack', msg);
        if (msg.reqId && this.pendingMediaAcks.has(msg.reqId)) {
          const entry = this.pendingMediaAcks.get(msg.reqId);
          clearTimeout(entry.timer);
          this.pendingMediaAcks.delete(msg.reqId);
          entry.resolve({
            ok: msg.ok,
            playing: msg.playing,
            method: msg.method || 'smtc',
            sessionId: msg.sessionId,
            error: msg.error
          });
        }
        break;
      }

      case 'audio_level':
        this.emit('audio_level', msg.v);
        break;

      case 'fullscreen':
        this.state.fullscreen = msg.v;
        this.emit('fullscreen', msg.v);
        break;
      case 'foreground': {
        if (!msg.own && msg.app) this.emit('foreground', msg.app);
        const { t, ...current } = msg;
        this.emit('foregroundMeta', current);
        if (typeof current.fullscreen === 'boolean') {
          this.state.fullscreen = current.fullscreen;
          this.emit('fullscreen', current.fullscreen, current.point);
        }
        break;
      }
      case 'foreground_reply': {
        const entry = this.pendingForeground.get(msg.reqId);
        if (entry) {
          this.pendingForeground.delete(msg.reqId);
          clearTimeout(entry.timer);
          entry.resolve(msg);
        }
        break;
      }
      case 'mouse_released':
        this.emit('mouseReleased');
        break;
      case 'pointer_pressed':
        this.emit('pointerPressed', msg.point, msg.at);
        break;
      case 'incoming_call':
        this.emit('incomingCall', msg);
        break;
      case 'call_ended':
        this.emit('callEnded', msg.id);
        break;
      case 'call_result':
        this.emit('callResult', msg);
        break;

      case 'screen_drag':
        this.emit('screenDrag', msg);
        break;

      case 'circle_trigger':
        this.emit('circleTrigger');
        break;

      case 'ocr_res': {
        if (msg.reqId && this.pendingOcrAcks.has(msg.reqId)) {
          const entry = this.pendingOcrAcks.get(msg.reqId);
          clearTimeout(entry.timer);
          this.pendingOcrAcks.delete(msg.reqId);
          entry.resolve({ ok: msg.ok, text: msg.text || '', error: msg.error || '' });
        }
        break;
      }

      case 'pong':
        this.emit('pong', msg.ts);
        break;

      case 'ptt_down':
        this.emit('pttDown');
        break;

      case 'ptt_up':
        this.emit('pttUp');
        break;

      case 'action_trigger':
        this.emit('actionTrigger', msg.id);
        break;

      case 'input_focus_res': {
        if (msg.reqId && this.pendingFocusAcks.has(msg.reqId)) {
          const entry = this.pendingFocusAcks.get(msg.reqId);
          clearTimeout(entry.timer);
          this.pendingFocusAcks.delete(msg.reqId);
          entry.resolve({ focused: Boolean(msg.focused), app: msg.app || '' });
        }
        break;
      }

      case 'paste_ack': {
        if (msg.reqId && this.pendingPasteAcks.has(msg.reqId)) {
          const entry = this.pendingPasteAcks.get(msg.reqId);
          clearTimeout(entry.timer);
          this.pendingPasteAcks.delete(msg.reqId);
          entry.resolve({ ok: Boolean(msg.ok) });
        }
        break;
      }

      case 'error':
        if (msg.module) logger.setSubsystemStatus(msg.module, false, msg.msg);
        logger.recordError(`helper:${msg.module || msg.cmd || 'core'}`, msg.msg);
        break;
    }
  }

  send(cmdObj) {
    if (this.proc && this.proc.stdin && !this.proc.stdin.destroyed && this.proc.stdin.writable) {
      try {
        this.proc.stdin.write(JSON.stringify(cmdObj) + '\n', (err) => {
          if (err) logger.recordError('helper', err, 'stdin write cb');
        });
        return true;
      } catch (err) {
        logger.recordError('helper', err, 'stdin write');
      }
    }
    return false;
  }

  setVolume(pct, muted = null) {
    const v = Math.max(0, Math.min(1, pct / 100));
    this.send({ cmd: 'set_vol', v, m: muted });
  }

  setBrightness(val) {
    const b = Math.max(0, Math.min(100, Math.round(val)));
    this.send({ cmd: 'set_bright', v: b });
  }

  subscribeStats(on = true) {
    this.send({ cmd: on ? 'stats_sub' : 'stats_unsub' });
  }

  toggleDesktop() {
    this.send({ cmd: 'toggle_desktop' });
  }

  lockPc() {
    this.send({ cmd: 'lock_pc' });
  }

  disableWindowShadow(hwnd) {
    if (!hwnd) return;
    try {
      const hwndStr = Buffer.isBuffer(hwnd)
        ? (process.arch === 'x64' ? hwnd.readBigInt64LE().toString() : hwnd.readInt32LE().toString())
        : String(hwnd);
      this.send({ cmd: 'disable_shadow', hwnd: hwndStr });
    } catch (err) {
      logger.recordError('helper', err, 'disableWindowShadow');
    }
  }

  /**
   * Routed media command with sessionId + confirmation ack (up to 900ms wait)
   */
  mediaCmd({ sessionId = '', action, position = -1 } = {}) {
    return new Promise((resolve) => {
      if (!this.proc || this.proc.killed || !action) {
        resolve({ ok: false, error: 'Native helper unavailable' });
        return;
      }
      const reqId = `m_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const timer = setTimeout(() => {
        this.pendingMediaAcks.delete(reqId);
        resolve({ ok: false, error: 'Media confirmation timed out (700ms)' });
      }, 950);

      this.pendingMediaAcks.set(reqId, { resolve, timer });
      const sent = this.send({
        cmd: 'media_ctrl',
        reqId,
        sessionId: String(sessionId || ''),
        action: String(action),
        pos: Number.isFinite(position) ? position : -1
      });
      if (!sent) {
        clearTimeout(timer);
        this.pendingMediaAcks.delete(reqId);
        resolve({ ok: false, error: 'Failed to send command to helper' });
      }
    });
  }

  mediaCtrl(action, pos = -1, sessionId = '') {
    return this.mediaCmd({ sessionId, action, position: pos });
  }

  ocrPng(pngBuffer, timeoutMs = 4500) {
    return new Promise((resolve) => {
      if (!this.proc || this.proc.killed || !pngBuffer) {
        resolve({ ok: false, text: '', error: 'Native helper unavailable' });
        return;
      }
      const reqId = `ocr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const timer = setTimeout(() => {
        this.pendingOcrAcks.delete(reqId);
        resolve({ ok: false, text: '', error: 'OCR timed out' });
      }, timeoutMs);
      this.pendingOcrAcks.set(reqId, { resolve, timer });
      const b64 = Buffer.isBuffer(pngBuffer) ? pngBuffer.toString('base64') : String(pngBuffer);
      if (!this.send({ cmd: 'ocr_b64', reqId, b64 })) {
        clearTimeout(timer);
        this.pendingOcrAcks.delete(reqId);
        resolve({ ok: false, text: '', error: 'Failed to send OCR command' });
      }
    });
  }

  refreshMedia() {
    this.send({ cmd: 'get_media' });
  }

  getForeground() {
    if (!this.state.ready) return Promise.resolve(null);
    const reqId = require('node:crypto').randomUUID();
    return new Promise(resolve => {
      const finish = () => { this.pendingForeground.delete(reqId); resolve(null); };
      const timer = setTimeout(finish, 800);
      this.pendingForeground.set(reqId, { resolve, timer });
      if (!this.send({ cmd: 'get_foreground', reqId })) { clearTimeout(timer); finish(); }
    });
  }

  drainForeground() {
    for (const entry of this.pendingForeground.values()) {
      clearTimeout(entry.timer);
      entry.resolve(null);
    }
    this.pendingForeground.clear();
  }

  setPttHotkey(spec = {}) {
    this.lastPttSpec = {
      vk: Number(spec.vk) || 0,
      ctrl: Boolean(spec.ctrl),
      alt: Boolean(spec.alt),
      shift: Boolean(spec.shift),
      win: Boolean(spec.win),
      enabled: spec.enabled !== false && (Number(spec.vk) || 0) > 0,
      swallow: Boolean(spec.swallow),
      mode: spec.mode === 'double_tap' || spec.mode === 'long_press' ? spec.mode : 'normal'
    };
    return this.send({ cmd: 'set_ptt_key', ...this.lastPttSpec });
  }

  setActionTriggers(triggers = []) {
    const clean = Array.isArray(triggers)
      ? triggers.filter(t => t && typeof t.id === 'string' && t.id).map(t => ({
          id: String(t.id),
          vk: Number(t.vk) || 0,
          ctrl: Boolean(t.ctrl),
          alt: Boolean(t.alt),
          shift: Boolean(t.shift),
          win: Boolean(t.win),
          enabled: t.enabled !== false,
          swallow: Boolean(t.swallow),
          mode: t.mode === 'double_tap' || t.mode === 'long_press' ? t.mode : 'normal'
        }))
      : [];
    this.lastActionTriggers = clean;
    this.send({ cmd: 'clear_action_triggers' });
    for (const trig of clean) {
      this.send({ cmd: 'set_action_trigger', ...trig });
    }
    return true;
  }

  checkInputFocus(timeoutMs = 550) {
    return new Promise((resolve) => {
      if (!this.proc || this.proc.killed) {
        resolve({ focused: false, app: '' });
        return;
      }
      const reqId = `foc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const timer = setTimeout(() => {
        this.pendingFocusAcks.delete(reqId);
        resolve({ focused: false, app: '' });
      }, timeoutMs);
      this.pendingFocusAcks.set(reqId, { resolve, timer });
      if (!this.send({ cmd: 'check_input_focus', reqId })) {
        clearTimeout(timer);
        this.pendingFocusAcks.delete(reqId);
        resolve({ focused: false, app: '' });
      }
    });
  }

  pasteActive(timeoutMs = 800) {
    return new Promise((resolve) => {
      if (!this.proc || this.proc.killed) {
        resolve({ ok: false });
        return;
      }
      const reqId = `pst_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const timer = setTimeout(() => {
        this.pendingPasteAcks.delete(reqId);
        resolve({ ok: false });
      }, timeoutMs);
      this.pendingPasteAcks.set(reqId, { resolve, timer });
      if (!this.send({ cmd: 'paste_active', reqId })) {
        clearTimeout(timer);
        this.pendingPasteAcks.delete(reqId);
        resolve({ ok: false });
      }
    });
  }

  getDevices(timeoutMs = 1200) {
    return new Promise((resolve) => {
      if (!this.proc || this.proc.killed) {
        resolve(this.state.devices || []);
        return;
      }
      const timer = setTimeout(() => {
        this.removeListener('devices', onDev);
        resolve(this.state.devices || []);
      }, timeoutMs);
      const onDev = (items) => {
        clearTimeout(timer);
        resolve(items);
      };
      this.once('devices', onDev);
      this.send({ cmd: 'get_devices' });
    });
  }

  stop() {
    this.isShuttingDown = true;
    this.drainForeground();
    for (const pendingMap of [this.pendingMediaAcks, this.pendingOcrAcks, this.pendingFocusAcks, this.pendingPasteAcks]) {
      if (!pendingMap) continue;
      for (const [, entry] of pendingMap.entries()) {
        clearTimeout(entry.timer);
        try { entry.resolve({ ok: false, error: 'Stopped' }); } catch {}
      }
      pendingMap.clear();
    }
    if (this.proc) {
      try { this.proc.kill('SIGKILL'); } catch {
        try { this.proc.kill(); } catch {}
      }
      this.proc = null;
    }
  }
}

module.exports = { NativeSupervisor, HelperMessageSchema };
