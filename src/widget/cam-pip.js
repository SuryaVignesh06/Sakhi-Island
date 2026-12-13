import '../shared/tokens.css';
import { CAMERA_SHAPES, CAMERA_FRAME_SIZES, cameraCornerRadius } from '../shared/camera-framing.ts';
import { icon } from '../shared/icons.js';

export { CAMERA_SHAPES };
const SHAPES = Object.keys(CAMERA_SHAPES);

const STORE_KEY = 'sakhi_cam_pip_prefs_v1';
const DEFAULT_PREFS = { shape: 'circle', zoom: 1, size: 1, panX: 0, panY: 0, mirror: true, rotation: 0 };
const PREVIEW_FRAME_MS = 1000 / 20;
const clamp = (value, min, max, fallback) => Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;

function loadPrefs() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY));
    if (saved) return {
      shape: SHAPES.includes(saved.shape) ? saved.shape : 'circle',
      zoom: clamp(saved.zoom, 1, 2.4, 1),
      size: clamp(saved.size, 0.75, 1.5, 1),
      panX: clamp(saved.panX, -500, 500, 0),
      panY: clamp(saved.panY, -500, 500, 0),
      mirror: saved.mirror !== false,
      rotation: [0, 90, 180, 270].includes(saved.rotation) ? saved.rotation : 0,
    };
  } catch {}
  return { ...DEFAULT_PREFS };
}

function savePrefs(prefs) {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(prefs)); } catch {}
}

export function mountCameraPip({ hostEl = null, shape = new URLSearchParams(location.search).get('shape'), onShapeChange } = {}) {
  const isDedicated = !hostEl;
  if (isDedicated) {
    document.documentElement.setAttribute('data-sakhi-cam-pip', 'true');
    document.documentElement.dataset.glassTheme = 'dark';
  }

  const target = hostEl || document.getElementById('app') || document.body;
  if (isDedicated) target.innerHTML = '';

  const prefs = loadPrefs();
  prefs.shape = SHAPES.includes(shape) ? shape : prefs.shape;
  let reframing = false;
  let activeStream = null;

  const root = document.createElement('div');
  root.className = isDedicated ? 'cam-pip-root' : 'cam-pip-root cam-pip-browser-portal';
  root.innerHTML = `
    <div class="cam-pip-panel" role="group" aria-label="Camera controls">
      <div class="cam-pip-controls">
        <button type="button" class="cam-pip-btn" id="cam-pip-reframe-btn" aria-expanded="false" aria-controls="cam-pip-reframe-bar">Reframe</button>
        <button type="button" class="cam-pip-btn" id="cam-pip-reset" title="Reset camera framing">Reset</button>
        <button type="button" class="cam-pip-btn" id="cam-pip-rotate" aria-label="Rotate camera clockwise" title="Rotate camera clockwise">${icon('rotate-cw', { size: 16 })}</button>
        <span class="cam-pip-mirror" data-switch-label="Mirror"><button type="button" class="cam-pip-btn" id="cam-pip-flip" aria-label="Mirror camera" aria-pressed="${prefs.mirror}">${icon('flip-horizontal', { size: 16 })}</button></span>
        <button type="button" class="cam-pip-btn" id="cam-pip-close-btn" aria-label="Dock camera on the left">${icon('chevron-left', { size: 15 })}</button>
      </div>
      <div class="cam-pip-reframe-bar" id="cam-pip-reframe-bar" hidden>
        <div class="cam-pip-shapes" role="group" aria-label="Camera shape">
          ${SHAPES.map(key => `<button type="button" class="cam-pip-btn" data-camera-shape="${key}" aria-label="${CAMERA_SHAPES[key]}"><span class="camera-shape-mark" data-outline="${key}" aria-hidden="true"></span></button>`).join('')}
        </div>
        <div class="cam-pip-range-row"><label for="cam-pip-size">Frame size</label><output aria-hidden="true"></output><input type="range" id="cam-pip-size" min="0.75" max="1.5" step="0.05" /></div>
        <div class="cam-pip-range-row"><label for="cam-pip-zoom">Zoom</label><output aria-hidden="true"></output><input type="range" id="cam-pip-zoom" min="1" max="2.4" step="0.05" /></div>
        <span>Drag the video to reframe</span>
      </div>
    </div>
    <div class="cam-pip-frame" id="cam-pip-frame" data-shape="${prefs.shape}">
      <video class="cam-pip-video" id="cam-pip-video" autoplay playsinline muted aria-hidden="true"></video>
      <canvas class="cam-pip-preview" id="cam-pip-preview" aria-label="Front camera preview"></canvas>
      <div class="cam-pip-fallback" id="cam-pip-fallback">
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
          <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/>
          <circle cx="12" cy="13" r="3"/>
        </svg>
        <span id="cam-pip-fallback-lbl">Front Camera</span>
      </div>
    </div>
    <button type="button" class="cam-pip-btn cam-pip-reveal" aria-label="Show camera preview" hidden>${icon('chevron-right', { size: 15 })}</button>
  `;
  target.appendChild(root);

  const frame = root.querySelector('#cam-pip-frame');
  const video = root.querySelector('#cam-pip-video');
  const fallback = root.querySelector('#cam-pip-fallback');
  const fallbackLbl = root.querySelector('#cam-pip-fallback-lbl');
  const shapeButtons = root.querySelectorAll('[data-camera-shape]');
  const reframeBtn = root.querySelector('#cam-pip-reframe-btn');
  const zoomInput = root.querySelector('#cam-pip-zoom');
  const sizeInput = root.querySelector('#cam-pip-size');
  const reframeBar = root.querySelector('#cam-pip-reframe-bar');
  const flipBtn = root.querySelector('#cam-pip-flip');
  const flipHost = flipBtn.parentElement;
  const resetBtn = root.querySelector('#cam-pip-reset');
  const rotateBtn = root.querySelector('#cam-pip-rotate');
  const closeBtn = root.querySelector('#cam-pip-close-btn');
  const preview = root.querySelector('#cam-pip-preview');
  const previewPixels = preview.getContext('2d');
  let disposed = false;
  let ready = false;
  let docked = false;
  let frameTimer;
  let captureFps = 0;
  let frameWidth = 0;
  let frameHeight = 0;
  let previewAt = 0;
  let captureAt = 0;
  let encodedFrame;
  let renderMirrorSwitch;
  let frameMotion;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const animateFrame = () => {
    frameMotion?.cancel();
    frameMotion = frame.animate(
      reducedMotion.matches ? [{ opacity: 0.85 }, { opacity: 1 }] : [{ transform: 'scale(.97)' }, { transform: 'scale(1)' }],
      { duration: 180, easing: 'cubic-bezier(.2,.8,.2,1)' },
    );
  };
  const rotatedSource = () => prefs.rotation % 180
    ? { width: video.videoHeight, height: video.videoWidth }
    : { width: video.videoWidth, height: video.videoHeight };
  const updateRange = (input, value) => {
    input.value = String(value);
    const percent = (value - Number(input.min)) / (Number(input.max) - Number(input.min)) * 100;
    input.style.setProperty('--range-progress', `${percent}%`);
    input.previousElementSibling.value = `${Math.round(value * 100)}%`;
  };

  const applyTransform = () => {
    if (video.videoWidth && frameWidth && frameHeight) {
      const source = rotatedSource();
      const cover = Math.max(frameWidth / source.width, frameHeight / source.height) * prefs.zoom;
      const maxX = Math.max(0, (source.width * cover - frameWidth) / 2);
      const maxY = Math.max(0, (source.height * cover - frameHeight) / 2);
      prefs.panX = clamp(prefs.panX, -maxX, maxX, 0);
      prefs.panY = clamp(prefs.panY, -maxY, maxY, 0);
    }
    flipBtn.setAttribute('aria-pressed', String(prefs.mirror));
    renderMirrorSwitch?.(flipBtn, flipHost);
    root.dataset.rotation = String(prefs.rotation);
    updateRange(zoomInput, prefs.zoom);
    previewAt = 0;
    scheduleFrames();
  };

  const applySize = () => {
    const dims = CAMERA_FRAME_SIZES[prefs.shape];
    updateRange(sizeInput, prefs.size);
    const width = Math.round(dims.w * prefs.size);
    const height = Math.round(dims.h * prefs.size);
    frameWidth = width;
    frameHeight = height;
    frame.style.width = `${width}px`;
    frame.style.height = `${height}px`;
    frame.style.setProperty('--cam-frame-corner', `${cameraCornerRadius(width, height)}px`);
    applyTransform();
  };

  const applyShape = (shape) => {
    prefs.shape = SHAPES.includes(shape) ? shape : 'circle';
    frame.setAttribute('data-shape', prefs.shape);
    for (const button of shapeButtons) button.setAttribute('aria-pressed', String(button.dataset.cameraShape === prefs.shape));
    applySize();
    savePrefs(prefs);
  };

  applyShape(prefs.shape);
  const offShape = isDedicated ? window.sakhi?.cam?.onShape?.(applyShape) : null;
  const sizeObserver = isDedicated ? new ResizeObserver(() => {
    window.sakhi?.cam?.resize?.(root.offsetWidth, root.offsetHeight);
  }) : null;
  sizeObserver?.observe(root);

  function drawCrop(canvas, ctx, scale, clipped) {
    const width = Math.max(1, Math.round(frameWidth * scale));
    const height = Math.max(1, Math.round(frameHeight * scale));
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    ctx.clearRect(0, 0, width, height);
    ctx.save();
    if (clipped) {
      ctx.beginPath();
      if (prefs.shape === 'circle') ctx.ellipse(width / 2, height / 2, width / 2, height / 2, 0, 0, 2 * Math.PI);
      else ctx.roundRect(0, 0, width, height, cameraCornerRadius(width, height));
      ctx.clip();
    }
    const source = rotatedSource();
    const cover = Math.max(width / source.width, height / source.height) * prefs.zoom;
    const vw = video.videoWidth * cover;
    const vh = video.videoHeight * cover;
    ctx.translate(width / 2 + prefs.panX * scale, height / 2 + prefs.panY * scale);
    if (prefs.mirror) ctx.scale(-1, 1);
    ctx.rotate(prefs.rotation * Math.PI / 180);
    ctx.drawImage(video, -vw / 2, -vh / 2, vw, vh);
    ctx.restore();
  }

  function scheduleFrames() {
    clearTimeout(frameTimer);
    if (disposed || !ready) return;
    const previewDue = docked || document.hidden ? Infinity : previewAt + PREVIEW_FRAME_MS;
    const captureDue = captureFps ? captureAt + 1000 / captureFps : Infinity;
    const next = Math.min(previewDue, captureDue);
    if (Number.isFinite(next)) frameTimer = setTimeout(paintFrames, Math.max(1, next - performance.now()));
  }

  function paintFrames() {
    const now = performance.now();
    if (video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
      previewAt = captureAt = now;
      scheduleFrames();
      return;
    }
    if (!docked && !document.hidden && now - previewAt >= PREVIEW_FRAME_MS) {
      previewAt = now;
      if (previewPixels) {
        // Render transparent corners in the bitmap, so the native video surface never reaches the desktop.
        drawCrop(preview, previewPixels, Math.min(2, window.devicePixelRatio || 1), true);
      }
    }
    if (captureFps && now - captureAt >= 1000 / captureFps) {
      captureAt = now;
      encodedFrame ??= document.createElement('canvas');
      const pixels = encodedFrame.getContext('2d', { alpha: false });
      if (pixels) {
        const { offsetLeft: x, offsetTop: y, offsetWidth: width, offsetHeight: height } = frame;
        const scale = Math.min(960 / frameWidth, video.videoWidth / frameWidth, Math.max(1, window.devicePixelRatio) * 2);
        drawCrop(encodedFrame, pixels, scale, false);
        window.sakhi.cam.recordFrame({ jpeg: encodedFrame.toDataURL('image/jpeg', 0.88), rect: { x, y, width, height }, shape: prefs.shape });
      }
    }
    scheduleFrames();
  }

  let receivedRecordState = false;
  function syncRecordingState(state) {
    captureFps = isDedicated && state.phase === 'recording' ? ([8, 15, 30].includes(state.frameRate) ? state.frameRate : 15) : 0;
    if (!captureFps) encodedFrame = null;
    scheduleFrames();
  }
  const offRecord = window.sakhi?.onRecordingState?.(state => {
    receivedRecordState = true;
    syncRecordingState(state);
  });
  if (isDedicated) window.sakhi?.recordingState?.().then(state => {
    if (!disposed && !receivedRecordState) syncRecordingState(state);
  }).catch(() => {});
  document.addEventListener('visibilitychange', scheduleFrames);

  // Start front/user-facing camera
  (async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 3840 }, height: { ideal: 2160 }, frameRate: { ideal: 30, max: 30 } },
        audio: false,
      });
      if (disposed) { stream.getTracks().forEach(track => track.stop()); return; }
      activeStream = stream;
      video.addEventListener('loadeddata', () => {
        ready = true;
        fallback.hidden = true;
        applyTransform();
      }, { once: true });
      video.srcObject = stream;
      await video.play();
      stream.getVideoTracks()[0]?.addEventListener('ended', () => {
        ready = false;
        scheduleFrames();
        previewPixels?.clearRect(0, 0, preview.width, preview.height);
        fallbackLbl.textContent = 'Camera disconnected';
        fallback.hidden = false;
      }, { once: true });
    } catch (err) {
      if (disposed) return;
      ready = false;
      scheduleFrames();
      activeStream?.getTracks().forEach(track => track.stop());
      activeStream = null;
      video.srcObject = null;
      fallback.hidden = false;
      fallbackLbl.textContent = err?.name === 'NotAllowedError' ? 'Camera denied' : 'No camera found';
    }
  })();

  function selectShape(shape) {
    const changed = shape !== prefs.shape;
    applyShape(shape);
    if (!changed) return;
    animateFrame();
    if (isDedicated) window.sakhi?.cam?.shapeChanged?.(prefs.shape);
    else onShapeChange?.(prefs.shape);
  }

  for (const button of shapeButtons) {
    button.onclick = () => {
      selectShape(button.dataset.cameraShape);
    };
  }

  reframeBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    reframing = !reframing;
    root.classList.toggle('is-reframing', reframing);
    frame.classList.toggle('is-reframing', reframing);
    reframeBtn.setAttribute('aria-expanded', String(reframing));
    reframeBar.hidden = !reframing;
    animateFrame();
  });

  sizeInput.addEventListener('input', () => {
    prefs.size = clamp(Number(sizeInput.value), 0.75, 1.5, 1);
    applySize();
  });
  sizeInput.addEventListener('change', () => savePrefs(prefs));

  zoomInput.addEventListener('input', (e) => {
    e.stopPropagation();
    prefs.zoom = Math.max(1, Math.min(2.4, Number(zoomInput.value) || 1));
    applyTransform();
  });
  zoomInput.addEventListener('change', () => savePrefs(prefs));

  flipBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    prefs.mirror = !prefs.mirror;
    applyTransform();
    savePrefs(prefs);
  });
  void import('./recording-switches.tsx').then(({ renderRecordingSwitch }) => {
    if (disposed) return;
    renderMirrorSwitch = renderRecordingSwitch;
    renderMirrorSwitch(flipBtn, flipHost);
  });

  rotateBtn.addEventListener('click', () => {
    prefs.rotation = (prefs.rotation + 90) % 360;
    prefs.panX = prefs.panY = 0;
    applyTransform();
    animateFrame();
    savePrefs(prefs);
  });

  resetBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const { shape: nextShape, ...framing } = DEFAULT_PREFS;
    Object.assign(prefs, framing);
    selectShape(nextShape);
  });

  const reveal = root.querySelector('.cam-pip-reveal');
  closeBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    docked = true;
    scheduleFrames();
    root.classList.add('is-preview-hidden');
    reveal.hidden = false;
    if (isDedicated) {
      const { x, y, width, height } = reveal.getBoundingClientRect();
      window.sakhi?.cam?.previewShape?.({ x: Math.floor(x), y: Math.floor(y), width: Math.ceil(width), height: Math.ceil(height) });
    }
    reveal.focus({ preventScroll: true });
  });
  reveal.addEventListener('click', () => {
    docked = false;
    scheduleFrames();
    reveal.hidden = true;
    root.classList.remove('is-preview-hidden');
    if (isDedicated) window.sakhi?.cam?.previewShape?.(null);
    closeBtn.focus({ preventScroll: true });
  });

  // Dragging: in Reframe mode pans inside video crop; normally repositions camera window anywhere on screen
  let dragStart = null;
  let moveFrame = 0;
  let pendingPoint = null;
  frame.addEventListener('pointerdown', (e) => {
    if (!e.isPrimary || e.button !== 0 || dragStart) return;
    e.preventDefault();
    e.stopPropagation();
    try { frame.setPointerCapture(e.pointerId); } catch {}
    if (reframing) {
      dragStart = { mode: 'pan', x: e.clientX, y: e.clientY, panX: prefs.panX, panY: prefs.panY };
    } else if (isDedicated) {
      dragStart = { mode: 'move-win', lastScreenX: e.screenX, lastScreenY: e.screenY };
    } else {
      const r = root.getBoundingClientRect();
      root.style.left = `${Math.round(r.left)}px`;
      root.style.top = `${Math.round(r.top)}px`;
      root.style.bottom = 'auto';
      root.style.right = 'auto';
      dragStart = { mode: 'move-dom', x: e.clientX, y: e.clientY, left: r.left, top: r.top, width: r.width, height: r.height };
    }
    dragStart.id = e.pointerId;
  });

  function moveCamera(e) {
    if (dragStart.mode === 'pan') {
      prefs.panX = dragStart.panX + (e.clientX - dragStart.x);
      prefs.panY = dragStart.panY + (e.clientY - dragStart.y);
      applyTransform();
    } else if (dragStart.mode === 'move-win') {
      const dx = Math.round(e.screenX - dragStart.lastScreenX);
      const dy = Math.round(e.screenY - dragStart.lastScreenY);
      if (dx || dy) {
        dragStart.lastScreenX += dx;
        dragStart.lastScreenY += dy;
        window.sakhi?.cam?.moveBy?.(dx, dy);
      }
    } else if (dragStart.mode === 'move-dom') {
      const nx = Math.max(0, Math.min(window.innerWidth - dragStart.width, dragStart.left + e.clientX - dragStart.x));
      const ny = Math.max(0, Math.min(window.innerHeight - dragStart.height, dragStart.top + e.clientY - dragStart.y));
      root.style.left = `${Math.round(nx)}px`;
      root.style.top = `${Math.round(ny)}px`;
    }
  }

  frame.addEventListener('pointermove', (e) => {
    if (e.pointerId !== dragStart?.id) return;
    pendingPoint = e;
    if (!moveFrame) moveFrame = requestAnimationFrame(() => {
      moveFrame = 0;
      if (dragStart && pendingPoint) moveCamera(pendingPoint);
      pendingPoint = null;
    });
  });

  const endDrag = (e) => {
    if (e.pointerId !== dragStart?.id) return;
    cancelAnimationFrame(moveFrame);
    moveFrame = 0;
    if (e.type === 'pointerup') moveCamera(e);
    pendingPoint = null;
    if (dragStart?.mode === 'pan') savePrefs(prefs);
    dragStart = null;
  };
  frame.addEventListener('pointerup', endDrag);
  frame.addEventListener('pointercancel', endDrag);
  frame.addEventListener('lostpointercapture', endDrag);

  function cleanup() {
    disposed = true;
    frameMotion?.cancel();
    clearTimeout(frameTimer);
    document.removeEventListener('visibilitychange', scheduleFrames);
    sizeObserver?.disconnect();
    cancelAnimationFrame(moveFrame);
    offShape?.();
    offRecord?.();
    try { activeStream?.getTracks().forEach(t => t.stop()); } catch {}
    activeStream = null;
    video.srcObject = null;
    encodedFrame = null;
    try { root.remove(); } catch {}
  }

  if (isDedicated) window.addEventListener('pagehide', cleanup, { once: true });
  return { close: cleanup, setShape: applyShape };
}
