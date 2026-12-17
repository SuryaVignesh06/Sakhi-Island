// src/widget/chat-window.js — Persistent bottom-left Side Chat with 1-click hide-to-edge arrow
import './chat-page.css';
import './chat-window.css';
import { icon } from '../shared/icons.js';
import { renderSakhiChat, attachSakhiChatEvents, closeChatTranscript } from './chat-page.js';
import { createSpotlightBar } from './spotlight-ask.js';
import { PcmRecorder } from '../speech.ts';
import { WakeWordEngine, finishCommandDecode, hasSpeechEnergy, transcribePcm16k } from './wake-word.js';
import { createKokoroSpeaker } from './kokoro-client.js';

let mountedHost = null;
let applyOpenOptions;
let setHiddenFn = null;
let hiddenState = false;

function buildStandaloneVoiceAdapter() {
  let handlers;
  let recorder;
  let transcription;
  let levelTimer = null;
  let liveMode = false;
  let liveListening = false;
  let liveTranscribing = false;
  let liveEngine = null;
  let liveCaptureGen = 0;
  let liveRelistenTimer = null;
  let speakerPlaying = false;
  const decodeLive = (pcm, _sampleRate, signal) => transcribePcm16k(pcm, liveEngine?.wakeSttEngine || 'parakeet-local', {
    signal, reportErrors: true,
  });

  const stopMeter = () => {
    if (levelTimer) {
      clearInterval(levelTimer);
      levelTimer = null;
    }
  };

  const stopManualRecorder = () => {
    stopMeter();
    recorder?.stop();
    recorder = null;
    transcription?.abort();
    transcription = null;
  };

  const beginLiveListen = async () => {
    if (!liveMode || liveTranscribing) return;
    const gen = ++liveCaptureGen;
    speaker.stop();
    speaker.unlock();
    if (!liveEngine) {
      liveEngine = new WakeWordEngine({
        prepareCommandAudio: decodeLive,
        shouldMeter: () => liveMode && liveListening,
        shouldWake: () => false,
        shouldInterrupt: () => liveMode && (speakerPlaying || liveTranscribing),
        onLevel: (metrics) => {
          if (liveMode && liveListening) handlers?.onLevel?.(metrics);
        },
        onInterim: (text) => {
          if (liveMode && liveListening) handlers?.onInterim?.(text);
        },
        onBargeIn: () => {
          if (!liveMode) return;
          liveTranscribing = false;
          transcription?.abort();
          speaker.stop();
          handlers?.onBargeIn?.();
          void beginLiveListen();
        },
        onCommandAudio: async (pcmBuffer, sampleRate = 16000, { heardSpeech = false, prepared } = {}) => {
          if (!liveMode || !liveListening) {
            prepared?.controller.abort();
            return;
          }
          const capGen = liveCaptureGen;
          liveListening = false;
          if (!pcmBuffer || (!heardSpeech && !hasSpeechEnergy(pcmBuffer, 0.0032))) {
            prepared?.controller.abort();
            void beginLiveListen();
            return;
          }
          const request = transcription = new AbortController();
          liveTranscribing = true;
          handlers?.onState?.('transcribing');
          try {
            const text = await finishCommandDecode(prepared, request.signal, () => decodeLive(pcmBuffer, sampleRate, request.signal));
            if (!liveMode || capGen !== liveCaptureGen) return;
            liveTranscribing = false;
            const clean = String(text || '').trim();
            if (clean) {
              handlers?.onState?.('idle');
              handlers?.onFinalTranscript?.(clean);
            } else {
              void beginLiveListen();
            }
          } catch (error) {
            if (!liveMode || capGen !== liveCaptureGen) return;
            liveTranscribing = false;
            handlers?.onError?.(error?.message || 'Transcription failed.');
            void beginLiveListen();
          } finally {
            if (transcription === request) transcription = null;
          }
        },
      });
    }
    liveListening = true;
    handlers?.onState?.('listening');
    try {
      if (!liveEngine.isRunning) await liveEngine.start();
      if (!liveMode || gen !== liveCaptureGen) return;
      liveEngine.setSelfSpeaking(false);
      liveEngine.beginManualCapture({ continuous: true, idleTimeoutMs: 60000, preRollMs: 0 });
    } catch {
      liveListening = false;
      handlers?.onState?.('idle');
      handlers?.onError?.('Microphone unavailable. Check Windows microphone permissions.');
    }
  };

  const stopAll = () => {
    clearTimeout(liveRelistenTimer);
    liveCaptureGen++;
    liveMode = false;
    liveListening = false;
    liveTranscribing = false;
    stopManualRecorder();
    if (liveEngine) {
      try { liveEngine.stop(); liveEngine.destroy(); } catch {}
      liveEngine = null;
    }
    speaker.stop();
    handlers?.onState?.('idle');
  };

  const speaker = createKokoroSpeaker({
    onStateChange: speaking => {
      speakerPlaying = Boolean(speaking);
      liveEngine?.setSelfSpeaking?.(speaking);
      handlers?.onSpeaking?.(speaking);
      clearTimeout(liveRelistenTimer);
      if (!speaking && liveMode && !liveListening && !liveTranscribing) {
        liveRelistenTimer = setTimeout(() => {
          if (liveMode && !liveListening && !liveTranscribing) {
            void beginLiveListen();
          }
        }, 160);
      }
    },
    onError: error => handlers?.onError?.(error.message),
  });

  return {
    setHandlers: value => { handlers = value; },
    isListening: () => Boolean(recorder || liveListening),
    isLive: () => liveMode,
    isContinuous: () => liveMode,
    disableContinuous: stopAll,
    toggleLive() {
      if (liveMode) {
        stopAll();
        return false;
      }
      stopManualRecorder();
      liveMode = true;
      void beginLiveListen();
      return true;
    },
    toggleLiveMic() {
      if (!liveMode) return;
      if (liveTranscribing) return;
      if (speakerPlaying) {
        speaker.stop();
        void beginLiveListen();
        return;
      }
      if (liveListening) {
        clearTimeout(liveRelistenTimer);
        liveCaptureGen++;
        liveListening = false;
        try { liveEngine?.cancelCommandCapture?.(); } catch {}
        handlers?.onState?.('idle');
      } else {
        void beginLiveListen();
      }
    },
    async toggle() {
      if (liveMode) {
        stopAll();
        return;
      }
      if (transcription) return;
      if (!recorder) {
        speaker.stop();
        speaker.unlock();
        const capture = recorder = new PcmRecorder();
        handlers?.onState?.('listening');
        try {
          await capture.start();
          stopMeter();
          levelTimer = setInterval(() => {
            if (recorder !== capture) { stopMeter(); return; }
            const tail = capture.tail?.(800);
            if (!tail?.length) return;
            let sum = 0;
            for (let i = 0; i < tail.length; i++) sum += tail[i] * tail[i];
            const rms = Math.min(1, Math.sqrt(sum / tail.length) * 6);
            handlers?.onLevel?.({ rms });
          }, 60);
        } catch {
          stopMeter();
          if (capture !== recorder) return;
          recorder = null;
          handlers?.onState?.('idle');
          handlers?.onError?.('Microphone unavailable. Check Windows microphone permissions.');
        }
        return;
      }
      stopMeter();
      const pcm = recorder.stop();
      recorder = null;
      if (!pcm || !hasSpeechEnergy(pcm, 0.0032)) {
        handlers?.onState?.('idle');
        handlers?.onError?.('No speech heard. Try again.');
        return;
      }

      const request = transcription = new AbortController();
      handlers?.onState?.('transcribing');
      try {
        const text = await transcribePcm16k(pcm, liveEngine?.wakeSttEngine || 'parakeet-local', { signal: request.signal, reportErrors: true });
        if (request.signal.aborted) return;
        handlers?.onState?.('idle');
        if (text?.trim()) handlers?.onFinalTranscript?.(text.trim());
        else handlers?.onError?.('No speech heard. Try again.');
      } catch (error) {
        if (!request.signal.aborted) {
          handlers?.onState?.('idle');
          handlers?.onError?.(error.message);
        }
      } finally {
        if (transcription === request) transcription = null;
      }
    },
    beginTurnSpeech: () => { speaker.begin(liveMode); return true; },
    pushSpeechDelta: chunk => speaker.push(chunk),
    finishSpeech: (fullText, streamedText) => {
      speaker.finish(fullText, streamedText);
      // Allow time for Kokoro TTS HTTP synthesis to arrive before assuming no speech will play;
      // normal live relisten triggers immediately in onStateChange when playback ends.
      if (liveMode && !liveListening && !liveTranscribing) {
        clearTimeout(liveRelistenTimer);
        liveRelistenTimer = setTimeout(() => {
          if (liveMode && !liveListening && !liveTranscribing && !speakerPlaying && !speaker.isSpeaking?.()) {
            void beginLiveListen();
          }
        }, 2800);
      }
    },
    stopSpeech: () => speaker.stop(),
    speak: text => speaker.speak(text),
  };
}

export function initSideChatWindow({ standalone = false, container = null, voiceAgent = null, onOpenIsland = null, onOpenSettings = null } = {}) {
  if (mountedHost && document.body.contains(mountedHost)) {
    setHiddenFn?.(false);
    return {
      host: mountedHost,
      open: opts => applyOpenOptions?.(opts),
      hide: () => setHiddenFn?.(true),
      toggle: () => setHiddenFn?.(!hiddenState),
    };
  }

  const host = document.createElement('div');
  host.id = 'sakhi-side-host';
  host.className = `sakhi-side-host ${standalone ? 'is-standalone' : ''}`;
  host.innerHTML = `
    <div class="sakhi-side-shell" id="sakhi-side-shell">
      ${renderSakhiChat({ bgPreset: 'dark', sideWindow: true })}
      <div class="sakhi-chat-edge-resize" data-dir="n" aria-hidden="true"></div>
      <div class="sakhi-chat-edge-resize" data-dir="s" aria-hidden="true"></div>
      <div class="sakhi-chat-edge-resize" data-dir="e" aria-hidden="true"></div>
      <div class="sakhi-chat-edge-resize" data-dir="w" aria-hidden="true"></div>
      <div class="sakhi-chat-edge-resize" data-dir="nw" aria-hidden="true"></div>
      <div class="sakhi-chat-edge-resize" data-dir="ne" aria-hidden="true"></div>
      <div class="sakhi-chat-edge-resize" data-dir="sw" aria-hidden="true"></div>
      <button type="button" class="sakhi-chat-resize" data-dir="se" aria-label="Resize Sakhi Chat" title="Drag edges or corners to resize Sakhi Chat">${icon('maximize-2', { size: 15 })}</button>
    </div>
    <button type="button"
            class="sakhi-edge-arrow-tab"
            id="sakhi-edge-arrow-tab"
            aria-label="Open Sakhi Chat from left edge"
            title="Show Sakhi Chat">
      ${icon('chevron-right', { size: 13 })}
    </button>
  `;

  (container || document.body).appendChild(host);
  mountedHost = host;

  const shell = host.querySelector('#sakhi-side-shell');
  const arrowTab = host.querySelector('#sakhi-edge-arrow-tab');
  const chatVoice = voiceAgent || buildStandaloneVoiceAdapter();
  const spotlight = createSpotlightBar({
    onClose: () => {
      if (standalone) void window.sakhi?.chat?.hide?.();
      else {
        host.classList.remove('is-quick-ask');
        setHidden(true);
      }
    },
    onRedirectToChat: (query) => {
      if (standalone && window.sakhi?.chat?.open) {
        void window.sakhi.chat.open({ prefill: query, autoSubmit: true });
      } else {
        host.classList.remove('is-quick-ask');
        setHidden(false);
        shell.dispatchEvent(new CustomEvent('sakhi-chat-prefill', { detail: { text: query, autoSubmit: true } }));
      }
    },
    onHeightChange: (heightPx) => {
      if (standalone && host.classList.contains('is-quick-ask')) {
        window.sakhi?.chat?.resizeQuickAsk?.(heightPx);
      }
    },
  });
  shell?.prepend(spotlight.el);

  const resizeHandle = shell.querySelector('.sakhi-chat-resize');
  let browserFloatingSize = { width: 340, height: 380 };
  let browserSnapMode = '';
  let browserSnapPreviewEl = null;

  const ensureBrowserSnapPreview = () => {
    if (standalone) return null;
    if (browserSnapPreviewEl && document.body.contains(browserSnapPreviewEl)) return browserSnapPreviewEl;
    browserSnapPreviewEl = document.createElement('div');
    browserSnapPreviewEl.className = 'chat-snap-preview';
    browserSnapPreviewEl.hidden = true;
    browserSnapPreviewEl.innerHTML = '<span class="chat-snap-preview-label">Side Panel</span>';
    document.body.appendChild(browserSnapPreviewEl);
    return browserSnapPreviewEl;
  };

  const detectBrowserSnap = (left, top, winW, cursorX, cursorY) => {
    const EDGE = 28;
    const nearLeft = left <= EDGE || cursorX <= 20;
    const nearRight = left + winW >= innerWidth - EDGE || cursorX >= innerWidth - 20;
    const nearTop = top <= EDGE || cursorY <= 20;
    const sideW = Math.round(Math.min(540, Math.max(360, browserFloatingSize.width || winW || 380)));
    if ((nearTop && cursorX < innerWidth * 0.25) || nearLeft) {
      return {
        zone: 'left',
        edge: 'left',
        label: 'Left Side Panel',
        rect: { left: 8, top: 8, width: Math.min(sideW, innerWidth - 16), height: innerHeight - 16 },
      };
    }
    if ((nearTop && cursorX > innerWidth * 0.75) || nearRight) {
      const w = Math.min(sideW, innerWidth - 16);
      return {
        zone: 'right',
        edge: 'right',
        label: 'Right Side Panel',
        rect: { left: innerWidth - w - 8, top: 8, width: w, height: innerHeight - 16 },
      };
    }
    if (nearTop) {
      const topW = Math.round(Math.min(720, Math.max(460, innerWidth * 0.48), innerWidth - 32));
      const topH = Math.round(Math.min(620, Math.max(400, innerHeight * 0.56), innerHeight - 56));
      return {
        zone: 'top',
        edge: 'left',
        label: 'Top Auto-Layout Panel',
        rect: { left: Math.round((innerWidth - topW) / 2), top: 44, width: topW, height: topH },
      };
    }
    return null;
  };

  const resize = (width, height, nextX, nextY) => {
    if (standalone) {
      window.sakhi?.chat?.resize?.(width, height, nextX, nextY);
      return;
    }
    const rect = host.getBoundingClientRect();
    const maxW = Math.max(320, innerWidth - 16);
    const maxH = Math.max(360, innerHeight - 16);
    width = Math.round(Math.min(maxW, Math.max(320, width)));
    height = Math.round(Math.min(maxH, Math.max(360, height)));
    const rawX = Number.isFinite(nextX) ? Math.round(nextX) : rect.left;
    const rawY = Number.isFinite(nextY) ? Math.round(nextY) : rect.top;
    const left = Math.max(0, Math.min(rawX, innerWidth - width));
    const top = Math.max(0, Math.min(rawY, innerHeight - height));
    if (!browserSnapMode) browserFloatingSize = { width, height };
    else if (browserSnapMode === 'left' || browserSnapMode === 'right') browserFloatingSize.width = width;
    Object.assign(host.style, {
      width: width + 'px',
      height: height + 'px',
      bottom: 'auto',
      right: 'auto',
      left: left + 'px',
      top: top + 'px',
    });
  };

  const bindResizeHandle = (el) => {
    const dir = el.dataset.dir || 'se';
    el.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || host.classList.contains('is-quick-ask')) return;
      event.preventDefault();
      event.stopPropagation();
      const startScreenX = event.screenX;
      const startScreenY = event.screenY;
      const startBounds = standalone
        ? { left: window.screenX, top: window.screenY, width: window.outerWidth || host.getBoundingClientRect().width, height: window.outerHeight || host.getBoundingClientRect().height }
        : host.getBoundingClientRect();
      const minW = 320;
      const minH = 360;
      el.setPointerCapture(event.pointerId);
      const move = (e) => {
        const dx = e.screenX - startScreenX;
        const dy = e.screenY - startScreenY;
        let nextW = startBounds.width;
        let nextH = startBounds.height;
        let nextX = startBounds.left;
        let nextY = startBounds.top;
        if (dir.includes('e')) nextW = Math.max(minW, startBounds.width + dx);
        if (dir.includes('s')) nextH = Math.max(minH, startBounds.height + dy);
        if (dir.includes('w')) {
          const unclampedW = startBounds.width - dx;
          nextW = Math.max(minW, unclampedW);
          nextX = startBounds.left + (startBounds.width - nextW);
        }
        if (dir.includes('n')) {
          const unclampedH = startBounds.height - dy;
          nextH = Math.max(minH, unclampedH);
          nextY = startBounds.top + (startBounds.height - nextH);
        }
        resize(nextW, nextH, nextX, nextY);
      };
      const done = () => {
        el.removeEventListener('pointermove', move);
        el.removeEventListener('lostpointercapture', done);
      };
      el.addEventListener('pointermove', move);
      el.addEventListener('lostpointercapture', done);
    });
  };
  shell.querySelectorAll('.sakhi-chat-edge-resize, .sakhi-chat-resize').forEach(bindResizeHandle);
  resizeHandle.addEventListener('keydown', event => {
    const direction = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[event.key];
    if (!direction) return;
    event.preventDefault();
    const rect = standalone
      ? { width: window.outerWidth || host.getBoundingClientRect().width, height: window.outerHeight || host.getBoundingClientRect().height }
      : host.getBoundingClientRect();
    resize(rect.width + direction[0] * 24, rect.height + direction[1] * 24);
  });

  function syncChatVisibility(hidden) {
    if (!standalone) return;
    window.sakhi?.chat?.setShape?.([]);
    window.sakhi?.chat?.setHidden?.(hidden);
  }

  function setHidden(hidden, announce = true) {
    hiddenState = Boolean(hidden);
    if (shell) shell.inert = hiddenState;
    shell?.classList.toggle('is-edge-hidden', hiddenState);
    arrowTab?.classList.toggle('is-visible', hiddenState);
    if (hiddenState) {
      closeChatTranscript();
      chatVoice.disableContinuous?.();
      if (announce) syncChatVisibility(true);
    } else {
      if (announce) syncChatVisibility(false);
      requestAnimationFrame(() => {
        if (!hiddenState) {
          if (host.classList.contains('is-quick-ask')) spotlight.focus();
          else host.querySelector('#chat-ask-input')?.focus({ preventScroll: true });
        }
      });
    }
  }
  setHiddenFn = setHidden;

  let suppressArrowClick = false;
  const quickGrip = spotlight.el.querySelector('.spotlight-drag');
  for (const handle of [arrowTab, shell.querySelector('#chat-drag-handle'), quickGrip]) {
    if (!handle) continue;
    handle.addEventListener('pointerdown', event => {
      if (event.button !== 0 || (handle !== arrowTab && handle !== quickGrip && event.target.closest('button,input,select'))) return;
      const x = event.screenX, y = event.screenY;
      const origin = standalone ? { left: window.screenX, top: window.screenY, width: window.outerWidth || host.getBoundingClientRect().width } : host.getBoundingClientRect();
      let dragged = false;
      let moveFrame = 0;
      let pendingMove;
      const flushMove = () => {
        moveFrame = 0;
        if (!pendingMove) return;
        window.sakhi?.chat?.move?.(...pendingMove);
        pendingMove = null;
      };
      let activeBrowserSnap = null;
      suppressArrowClick = false;
      handle.setPointerCapture(event.pointerId);
      const move = e => {
        const dx = e.screenX - x, dy = e.screenY - y;
        if (!dragged && Math.hypot(dx, dy) < 4) return;
        dragged = true;
        if (handle === arrowTab) suppressArrowClick = true;
        if (standalone) {
          pendingMove = [origin.left + dx, origin.top + dy, { dragging: handle !== arrowTab }];
          if (!moveFrame) moveFrame = requestAnimationFrame(flushMove);
        } else if (handle === quickGrip) {
          host.style.setProperty('--quick-left', Math.max(10, Math.min(innerWidth - origin.width - 10, origin.left + dx)) + 'px');
          host.style.setProperty('--quick-top', Math.max(10, Math.min(innerHeight - 100, origin.top + dy)) + 'px');
        } else {
          let nextLeft = origin.left + dx;
          let nextTop = origin.top + dy;
          if (browserSnapMode) {
            const curRect = host.getBoundingClientRect();
            const movedAway =
              (browserSnapMode === 'left' && nextLeft > 44) ||
              (browserSnapMode === 'right' && nextLeft + curRect.width < innerWidth - 44) ||
              (browserSnapMode === 'top' && nextTop > 72);
            if (movedAway) {
              browserSnapMode = '';
              delete host.dataset.snap;
              const fw = Math.round(Math.min(innerWidth - 24, Math.max(340, browserFloatingSize.width || 380)));
              const fh = Math.round(Math.min(innerHeight - 24, Math.max(380, browserFloatingSize.height || 500)));
              nextLeft = Math.max(0, Math.min(Math.round(e.clientX - fw / 2), innerWidth - fw));
              nextTop = Math.max(0, Math.min(Math.round(nextTop), innerHeight - fh));
              Object.assign(host.style, { width: fw + 'px', height: fh + 'px' });
            }
          }
          const curW = host.getBoundingClientRect().width;
          const curH = host.getBoundingClientRect().height;
          nextLeft = Math.max(0, Math.min(nextLeft, innerWidth - curW));
          nextTop = Math.max(0, Math.min(nextTop, innerHeight - curH));
          Object.assign(host.style, { left: nextLeft + 'px', top: nextTop + 'px', bottom: 'auto', right: 'auto' });
          const snap = detectBrowserSnap(nextLeft, nextTop, curW, e.clientX, e.clientY);
          const preview = ensureBrowserSnapPreview();
          if (snap && preview) {
            activeBrowserSnap = snap;
            Object.assign(preview.style, {
              left: snap.rect.left + 'px',
              top: snap.rect.top + 'px',
              width: snap.rect.width + 'px',
              height: snap.rect.height + 'px',
            });
            const lbl = preview.querySelector('.chat-snap-preview-label');
            if (lbl) lbl.textContent = snap.label;
            preview.hidden = false;
          } else if (preview) {
            activeBrowserSnap = null;
            preview.hidden = true;
          }
        }
      };
      const end = () => {
        suppressArrowClick = dragged && handle === arrowTab;
        if (standalone && dragged) {
          cancelAnimationFrame(moveFrame);
          flushMove();
          window.sakhi?.chat?.dragEnd?.();
        } else if (!standalone) {
          if (browserSnapPreviewEl) browserSnapPreviewEl.hidden = true;
          if (activeBrowserSnap) {
            browserSnapMode = activeBrowserSnap.zone;
            host.dataset.snap = browserSnapMode;
            arrowTab.dataset.edge = activeBrowserSnap.edge;
            Object.assign(host.style, {
              left: activeBrowserSnap.rect.left + 'px',
              top: activeBrowserSnap.rect.top + 'px',
              width: activeBrowserSnap.rect.width + 'px',
              height: activeBrowserSnap.rect.height + 'px',
              bottom: 'auto',
              right: 'auto',
            });
          } else if (dragged && handle !== arrowTab && !browserSnapMode) {
            const r = host.getBoundingClientRect();
            browserFloatingSize = { width: Math.round(r.width), height: Math.round(r.height) };
          }
        }
        handle.removeEventListener('pointermove', move);
        handle.removeEventListener('lostpointercapture', end);
      };
      handle.addEventListener('pointermove', move);
      handle.addEventListener('lostpointercapture', end);
    });
  }
  arrowTab?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (suppressArrowClick) { suppressArrowClick=false; return; }
    if (standalone) void window.sakhi?.chat?.open?.({});
    else setHidden(false);
  });

  attachSakhiChatEvents(shell, {
    sideWindow: true,
    voiceAgent: chatVoice,
    onHideEdge: () => setHidden(true),
    onMinimize: () => setHidden(true),
    onClose: () => setHidden(true),
    onOpenIsland: () => {
      if (onOpenIsland) onOpenIsland();
      else window.sakhi?.floating?.wake?.();
    },
    onOpenSettings: () => {
      if (onOpenSettings) onOpenSettings();
      else window.sakhi?.floating?.wake?.();
    },
  });

  applyOpenOptions = (opts = {}) => {
    const isQuick = Boolean(opts.quickAsk);
    host.classList.toggle('is-quick-ask', isQuick);
    if (!isQuick) spotlight.reset();
    setHidden(false, !standalone);
    if (isQuick) {
      spotlight.playEnter();
      spotlight.focus();
    }
    if (!isQuick && opts.documentQuestion?.text) shell.dispatchEvent(new CustomEvent('sakhi-document-question', {detail:opts.documentQuestion}));
    if (!isQuick && opts.prefill) shell.dispatchEvent(new CustomEvent('sakhi-chat-prefill', { detail: { text: opts.prefill, autoSubmit: Boolean(opts.autoSubmit) } }));
  };
  host.addEventListener('sakhi-quick-submit', () => {
    if (standalone) void window.sakhi?.chat?.open?.({});
    else host.classList.remove('is-quick-ask');
  });
  host.addEventListener('keydown', e => {
    if (e.key === 'Escape' && host.classList.contains('is-quick-ask')) {
      e.stopPropagation();
      spotlight.reset();
      if (standalone) void window.sakhi?.chat?.hide?.();
      else {
        host.classList.remove('is-quick-ask');
        setHidden(true);
      }
    }
  });
  if (standalone) {
    window.sakhi?.chat?.onState?.((st = {}) => {
      if (st.edge) {
        arrowTab.dataset.edge = st.edge;
        arrowTab.setAttribute('aria-label', 'Open Sakhi Chat from ' + st.edge + ' edge');
      }
      if ('snap' in st) {
        if (st.snap) host.dataset.snap = st.snap;
        else delete host.dataset.snap;
      }
      if (st.hidden === false) {
        applyOpenOptions(st);
        if (Number.isInteger(st.presentationId)) window.sakhi?.chat?.presented?.(st.presentationId);
      } else if (st.hidden) {
        setHidden(true, false);
      }
    });
    window.sakhi?.chat?.ready?.();
  } else {
    window.__sakhiOpenSideChat = (opts = {}) => applyOpenOptions(opts);
    window.__sakhiHideSideChat = () => setHidden(true);
    window.__sakhiToggleSideChat = () => {
      setHidden(!hiddenState);
      return !hiddenState;
    };
  }

  return {
    host,
    open: opts => applyOpenOptions(opts),
    hide: () => setHidden(true),
    toggle: () => setHidden(!hiddenState),
  };
}
