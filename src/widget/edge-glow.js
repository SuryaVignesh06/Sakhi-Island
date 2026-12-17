// src/widget/edge-glow.js — Gradient Perimeter Outline Glow (4 Screen Edges + Sakhi Notch Outline) & Circle-to-Ask Stylus Canvas

const PALETTES = {
  reading: ['#38bdf8', '#6366f1', '#a855f7', '#ec4899', '#fb923c', '#38bdf8'],
  acting: ['#34d399', '#38bdf8', '#818cf8', '#f59e0b', '#fb7185', '#34d399'],
  draw: ['#5eead4', '#60a5fa', '#c084fc', '#fbbf24', '#5eead4'],
};

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function buildRoundedRectPath(x, y, w, h, r) {
  const cr = clamp(r, 4, Math.min(w, h) * 0.5);
  return [
    `M ${x + cr} ${y}`,
    `H ${x + w - cr}`,
    `Q ${x + w} ${y} ${x + w} ${y + cr}`,
    `V ${y + h - cr}`,
    `Q ${x + w} ${y + h} ${x + w - cr} ${y + h}`,
    `H ${x + cr}`,
    `Q ${x} ${y + h} ${x} ${y + h - cr}`,
    `V ${y + cr}`,
    `Q ${x} ${y} ${x + cr} ${y}`,
    'Z',
  ].join(' ');
}

function buildOutlineGeometry(W, H, sakhiRect) {
  const pad = 2;
  const sr = 10;
  const right = Math.max(pad + 40, W - pad);
  const bottom = Math.max(pad + 40, H - pad);

  if (!sakhiRect || !Number.isFinite(sakhiRect.width) || sakhiRect.width <= 16) {
    return { screenPath: buildRoundedRectPath(pad, pad, right - pad, bottom - pad, sr), sakhiPath: '' };
  }
  const s = sakhiRect;
  const edge = String(s.edge || 'top');
  const isNotch = Boolean(s.notch) && !s.corner;

  // Outline hugs just outside Sakhi's rounded shell so it stays crisp around the notch/island even underneath/overtop
  const sx = clamp(s.x - 1, pad, right);
  const sw = Math.max(1, Math.min(right, s.x + s.width + 1) - sx);
  const sy = clamp(s.y - 1, pad, bottom);
  const sh = Math.max(1, Math.min(bottom, s.y + s.height + 1) - sy);
  const sRadius = Math.min((s.radius ?? 18) + 1, sh / 2, sw / 2);
  const ear = Math.min(18, Math.max(10, Math.round(sh * 0.34)));

  if (isNotch && edge === 'top' && s.y <= pad + 2 && sx - ear > pad + sr && sx + sw + ear < right - sr) {
    const nx1 = sx;
    const nx2 = sx + sw;
    const nBot = clamp(s.y + s.height + 2, pad + 26, bottom - 20);
    const nr = Math.min(sRadius, (nBot - pad) * 0.5, sw * 0.5);
    const screenPath = [
      `M ${pad + sr} ${pad}`,
      `H ${nx1 - ear}`,
      `Q ${nx1} ${pad} ${nx1} ${pad + ear}`,
      `V ${nBot - nr}`,
      `Q ${nx1} ${nBot} ${nx1 + nr} ${nBot}`,
      `H ${nx2 - nr}`,
      `Q ${nx2} ${nBot} ${nx2} ${nBot - nr}`,
      `V ${pad + ear}`,
      `Q ${nx2} ${pad} ${nx2 + ear} ${pad}`,
      `H ${right - sr}`,
      `Q ${right} ${pad} ${right} ${pad + sr}`,
      `V ${bottom - sr}`,
      `Q ${right} ${bottom} ${right - sr} ${bottom}`,
      `H ${pad + sr}`,
      `Q ${pad} ${bottom} ${pad} ${bottom - sr}`,
      `V ${pad + sr}`,
      `Q ${pad} ${pad} ${pad + sr} ${pad}`,
      'Z',
    ].join(' ');
    return { screenPath, sakhiPath: '' };
  }

  if (isNotch && edge === 'bottom' && s.y + s.height >= H - pad - 2 && sx - ear > pad + sr && sx + sw + ear < right - sr) {
    const nx1 = sx;
    const nx2 = sx + sw;
    const nTop = clamp(s.y - 2, pad + 20, bottom - 26);
    const nr = Math.min(sRadius, (bottom - nTop) * 0.5, sw * 0.5);
    const screenPath = [
      `M ${pad + sr} ${pad}`,
      `H ${right - sr}`,
      `Q ${right} ${pad} ${right} ${pad + sr}`,
      `V ${bottom - sr}`,
      `Q ${right} ${bottom} ${right - sr} ${bottom}`,
      `H ${nx2 + ear}`,
      `Q ${nx2} ${bottom} ${nx2} ${bottom - ear}`,
      `V ${nTop + nr}`,
      `Q ${nx2} ${nTop} ${nx2 - nr} ${nTop}`,
      `H ${nx1 + nr}`,
      `Q ${nx1} ${nTop} ${nx1} ${nTop + nr}`,
      `V ${bottom - ear}`,
      `Q ${nx1} ${bottom} ${nx1 - ear} ${bottom}`,
      `H ${pad + sr}`,
      `Q ${pad} ${bottom} ${pad} ${bottom - sr}`,
      `V ${pad + sr}`,
      `Q ${pad} ${pad} ${pad + sr} ${pad}`,
      'Z',
    ].join(' ');
    return { screenPath, sakhiPath: '' };
  }

  if (isNotch && edge === 'left' && s.x <= pad + 2 && sy - ear > pad + sr && sy + sh + ear < bottom - sr) {
    const nRight = clamp(s.x + s.width + 2, pad + 26, right - 20);
    const ny1 = sy;
    const ny2 = sy + sh;
    const nr = Math.min(22, (nRight - pad) * 0.46, sh * 0.24);
    const screenPath = [
      `M ${pad + sr} ${pad}`,
      `H ${right - sr}`,
      `Q ${right} ${pad} ${right} ${pad + sr}`,
      `V ${bottom - sr}`,
      `Q ${right} ${bottom} ${right - sr} ${bottom}`,
      `H ${pad + sr}`,
      `Q ${pad} ${bottom} ${pad} ${bottom - sr}`,
      `V ${ny2 + ear}`,
      `Q ${pad} ${ny2} ${pad + ear} ${ny2}`,
      `H ${nRight - nr}`,
      `Q ${nRight} ${ny2} ${nRight} ${ny2 - nr}`,
      `V ${ny1 + nr}`,
      `Q ${nRight} ${ny1} ${nRight - nr} ${ny1}`,
      `H ${pad + ear}`,
      `Q ${pad} ${ny1} ${pad} ${ny1 - ear}`,
      `V ${pad + sr}`,
      `Q ${pad} ${pad} ${pad + sr} ${pad}`,
      'Z',
    ].join(' ');
    return { screenPath, sakhiPath: '' };
  }

  if (isNotch && edge === 'right' && s.x + s.width >= W - pad - 2 && sy - ear > pad + sr && sy + sh + ear < bottom - sr) {
    const nLeft = clamp(s.x - 2, pad + 20, right - 26);
    const ny1 = sy;
    const ny2 = sy + sh;
    const nr = Math.min(22, (right - nLeft) * 0.46, sh * 0.24);
    const screenPath = [
      `M ${pad + sr} ${pad}`,
      `H ${right - sr}`,
      `Q ${right} ${pad} ${right} ${pad + sr}`,
      `V ${ny1 - ear}`,
      `Q ${right} ${ny1} ${right - ear} ${ny1}`,
      `H ${nLeft + nr}`,
      `Q ${nLeft} ${ny1} ${nLeft} ${ny1 + nr}`,
      `V ${ny2 - nr}`,
      `Q ${nLeft} ${ny2} ${nLeft + nr} ${ny2}`,
      `H ${right - ear}`,
      `Q ${right} ${ny2} ${right} ${ny2 + ear}`,
      `V ${bottom - sr}`,
      `Q ${right} ${bottom} ${right - sr} ${bottom}`,
      `H ${pad + sr}`,
      `Q ${pad} ${bottom} ${pad} ${bottom - sr}`,
      `V ${pad + sr}`,
      `Q ${pad} ${pad} ${pad + sr} ${pad}`,
      'Z',
    ].join(' ');
    return { screenPath, sakhiPath: '' };
  }

  // Corner-attached or floating Sakhi: 4 screen edges outline + matching rounded outline around Sakhi itself
  const screenPath = buildRoundedRectPath(pad, pad, right - pad, bottom - pad, sr);
  const sakhiPath = buildRoundedRectPath(sx, sy, sw, sh, sRadius);
  return { screenPath, sakhiPath };
}

export function mountGeminiEdgeGlow(previewRoot) {
  const rootEl = previewRoot || document.getElementById('app') || document.body;
  if (!previewRoot) {
    document.documentElement.setAttribute('data-sakhi-edge-glow', 'true');
    rootEl.innerHTML = '';
  }

  const wrap = document.createElement('div');
  wrap.className = 'eg-root';
  wrap.id = 'eg-root';
  wrap.innerHTML = `
    <svg class="eg-outline-svg" id="eg-outline-svg" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <defs>
        <linearGradient id="eg-outline-grad" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#38bdf8" />
          <stop offset="22%" stop-color="#6366f1" />
          <stop offset="44%" stop-color="#a855f7" />
          <stop offset="68%" stop-color="#ec4899" />
          <stop offset="86%" stop-color="#fb923c" />
          <stop offset="100%" stop-color="#38bdf8" />
        </linearGradient>
        <filter id="eg-outline-halo" x="-5%" y="-5%" width="110%" height="110%">
          <feGaussianBlur stdDeviation="3.2" />
        </filter>
      </defs>
      <path class="eg-outline-halo" id="eg-screen-halo" fill="none" stroke="url(#eg-outline-grad)" filter="url(#eg-outline-halo)" />
      <path class="eg-outline-halo" id="eg-sakhi-halo" fill="none" stroke="url(#eg-outline-grad)" filter="url(#eg-outline-halo)" />
      <path class="eg-outline-core" id="eg-screen-core" fill="none" stroke="url(#eg-outline-grad)" />
      <path class="eg-outline-core" id="eg-sakhi-core" fill="none" stroke="url(#eg-outline-grad)" />
    </svg>
    <canvas class="eg-draw-canvas" id="eg-draw-canvas"></canvas>
    <div class="eg-agent-pointer" aria-hidden="true" hidden>
      <span class="eg-agent-pointer-ring"></span>
      <span class="eg-agent-pointer-tip"></span>
    </div>
    <svg class="eg-pencil-cursor" id="eg-pencil-cursor" aria-hidden="true" viewBox="0 0 24 24" fill="none">
      <path d="M12 5v14M5 12h14" stroke="#171717" stroke-width="4" stroke-linecap="round" />
      <path d="M12 5v14M5 12h14" stroke="#fff" stroke-width="2" stroke-linecap="round" />
    </svg>
    <div class="eg-draw-hint" id="eg-draw-hint">Circle anywhere on screen to read or ask Sakhi · Esc or right-click cancels</div>
  `;
  rootEl.appendChild(wrap);

  const svgEl = wrap.querySelector('#eg-outline-svg');
  const gradEl = wrap.querySelector('#eg-outline-grad');
  const screenHalo = wrap.querySelector('#eg-screen-halo');
  const screenCore = wrap.querySelector('#eg-screen-core');
  const sakhiHalo = wrap.querySelector('#eg-sakhi-halo');
  const sakhiCore = wrap.querySelector('#eg-sakhi-core');
  const drawCanvas = wrap.querySelector('#eg-draw-canvas');
  const pencilCursor = wrap.querySelector('#eg-pencil-cursor');
  const agentPointer = wrap.querySelector('.eg-agent-pointer');
  let pointerId;
  let pointerAnimation;
  let pointerHide;
  const dCtx = drawCanvas.getContext('2d');

  let state = { mode: 'idle', intensity: 'normal', drawMode: false, keepCircle: false, originX: 0.5, originY: 0, sakhiRect: null };
  let drawing = false;
  let points = [];
  let savedCircle = null;
  let animRaf = 0;
  const reducedMotion = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)');

  function syncOutlineSvg() {
    const W = Math.max(120, previewRoot ? rootEl.clientWidth : window.innerWidth);
    const H = Math.max(120, previewRoot ? rootEl.clientHeight : window.innerHeight);
    svgEl.setAttribute('viewBox', `0 0 ${W} ${H}`);
    gradEl.setAttribute('x1', '0');
    gradEl.setAttribute('y1', '0');
    gradEl.setAttribute('x2', String(W));
    gradEl.setAttribute('y2', String(H));

    const { screenPath, sakhiPath } = buildOutlineGeometry(W, H, state.sakhiRect);
    screenHalo.setAttribute('d', screenPath);
    screenCore.setAttribute('d', screenPath);
    sakhiHalo.setAttribute('d', sakhiPath || '');
    sakhiCore.setAttribute('d', sakhiPath || '');
    sakhiHalo.style.display = sakhiPath ? '' : 'none';
    sakhiCore.style.display = sakhiPath ? '' : 'none';
  }

  function updatePaletteStops(modeKey) {
    const palette = PALETTES[modeKey] || PALETTES.reading;
    const stops = gradEl?.querySelectorAll('stop');
    if (!stops || stops.length < 5) return;
    stops.forEach((st, idx) => {
      st.setAttribute('stop-color', palette[idx % palette.length]);
    });
  }

  function tickGradient(ts) {
    const isMotionOff = Boolean(reducedMotion?.matches || document.documentElement.dataset.reduceMotion === 'true');


    const active = wrap.classList.contains('is-active');
    if (!active || isMotionOff) {
      animRaf = 0;
      return;
    }
    const W = Math.max(120, previewRoot ? rootEl.clientWidth : window.innerWidth);
    const H = Math.max(120, previewRoot ? rootEl.clientHeight : window.innerHeight);
    const cx = W * 0.5;
    const cy = H * 0.5;
    const speed = state.mode === 'acting' ? 0.055 : 0.036;
    const deg = (ts * speed) % 360;
    gradEl?.setAttribute('gradientTransform', `rotate(${deg.toFixed(1)} ${cx} ${cy})`);
    animRaf = requestAnimationFrame(tickGradient);
  }

  function syncCanvasSize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, previewRoot ? rootEl.clientWidth : window.innerWidth);
    const h = Math.max(1, previewRoot ? rootEl.clientHeight : window.innerHeight);
    if (drawCanvas.width !== Math.round(w * dpr) || drawCanvas.height !== Math.round(h * dpr)) {
      drawCanvas.width = Math.round(w * dpr);
      drawCanvas.height = Math.round(h * dpr);
      dCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (savedCircle) renderStroke(savedCircle);
    }
  }

  function releaseCanvasMemory() {
    points = [];
    savedCircle = null;
    dCtx.clearRect(0, 0, drawCanvas.width, drawCanvas.height);
    if (drawCanvas.width || drawCanvas.height) {
      drawCanvas.width = 0;
      drawCanvas.height = 0;
    }
  }

  function handleResize() {
    syncOutlineSvg();
    if (state.drawMode || savedCircle) syncCanvasSize();
  }
  window.addEventListener('resize', handleResize);

  let strokeFrame = 0;

  function cancelDrawing() {
    drawing = false;
    savedCircle = null;
    points = [];
    cancelAnimationFrame(strokeFrame);
    strokeFrame = 0;
    wrap.classList.remove('has-circle', 'is-drawing');
    renderStroke();
    window.sakhi?.glow?.emitRegion?.({});
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && state.drawMode) cancelDrawing();
  });

  function renderStroke(circleObj = null) {
    const W = drawCanvas.width;
    const H = drawCanvas.height;
    if (!W || !H) return;
    dCtx.clearRect(0, 0, W, H);
    const activePts = circleObj ? circleObj.points : points;
    if (!activePts || activePts.length < 2) return;

    dCtx.save();
    dCtx.shadowBlur = 0;
    dCtx.lineCap = 'round';
    dCtx.lineJoin = 'round';

    const first = activePts[0];
    let left = first.x, right = first.x, top = first.y, bottom = first.y;
    dCtx.beginPath();
    dCtx.moveTo(first.x, first.y);
    for (let i = 1; i < activePts.length; i++) {
      const point = activePts[i];
      left = Math.min(left, point.x);
      right = Math.max(right, point.x);
      top = Math.min(top, point.y);
      bottom = Math.max(bottom, point.y);
      const next = activePts[i + 1] || point;
      dCtx.quadraticCurveTo(point.x, point.y, (point.x + next.x) / 2, (point.y + next.y) / 2);
    }
    if (circleObj) dCtx.closePath();

    const halo = dCtx.createLinearGradient(left, top, right, bottom);
    halo.addColorStop(0, '#ff678e');
    halo.addColorStop(0.28, '#ffbd66');
    halo.addColorStop(0.48, '#8eeaa2');
    halo.addColorStop(0.72, '#63d8fd');
    halo.addColorStop(1, '#b883ff');
    dCtx.strokeStyle = halo;
    dCtx.globalAlpha = 0.2;
    dCtx.lineWidth = 13;
    dCtx.stroke();
    dCtx.globalAlpha = 0.55;
    dCtx.lineWidth = 7;
    dCtx.stroke();
    dCtx.globalAlpha = 1;
    dCtx.strokeStyle = '#fff';
    dCtx.lineWidth = 2.6;
    dCtx.stroke();
    dCtx.restore();
  }

  drawCanvas.addEventListener('pointerdown', (e) => {
    if (!state.drawMode || e.button !== 0 || drawing) return;
    syncCanvasSize();
    drawing = true;
    savedCircle = null;
    wrap.classList.remove('has-circle');
    wrap.classList.add('is-drawing');
    points = [{ x: e.clientX, y: e.clientY }];
    drawCanvas.setPointerCapture?.(e.pointerId);
    if (pencilCursor) pencilCursor.style.transform = `translate3d(${e.clientX}px, ${e.clientY}px, 0)`;
    renderStroke();
  });

  drawCanvas.addEventListener('pointermove', (e) => {
    if (state.drawMode && pencilCursor) {
      pencilCursor.classList.add('is-visible');
      pencilCursor.style.transform = `translate3d(${e.clientX}px, ${e.clientY}px, 0)`;
    }
    if (!drawing) return;
    const prev = points[points.length - 1];
    if (!prev || Math.hypot(e.clientX - prev.x, e.clientY - prev.y) >= 3) {
      points.push({ x: e.clientX, y: e.clientY });
      if (!strokeFrame) strokeFrame = requestAnimationFrame(() => {
        strokeFrame = 0;
        if (drawing) renderStroke();
      });
    }
  });

  function finishStroke(event) {
    if (!drawing) return;
    drawing = false;
    cancelAnimationFrame(strokeFrame);
    strokeFrame = 0;
    wrap.classList.remove('is-drawing');
    if (event.type === 'pointerup' && points.length >= 2) {
      points.push({ x: event.clientX, y: event.clientY });
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const p of points) {
        if (p.x < minX) minX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.x > maxX) maxX = p.x;
        if (p.y > maxY) maxY = p.y;
      }
      const pad = 16;
      const W = Math.max(1, window.innerWidth);
      const H = Math.max(1, window.innerHeight);
      const bx = Math.max(0, minX - pad);
      const by = Math.max(0, minY - pad);
      const bw = Math.min(W, maxX + pad) - bx;
      const bh = Math.min(H, maxY + pad) - by;
      if (maxX - minX >= 8 && maxY - minY >= 8) {
        const bounds = { x: bx / W, y: by / H, width: bw / W, height: bh / H };
        savedCircle = { points: points.slice() };
        wrap.classList.add('has-circle');
        renderStroke(savedCircle);
        window.sakhi?.glow?.emitRegion?.({ bounds });
        points = [];
        return;
      }
    }
    cancelDrawing();
  }

  drawCanvas.addEventListener('pointerup', finishStroke);
  drawCanvas.addEventListener('pointercancel', finishStroke);
  drawCanvas.addEventListener('lostpointercapture', finishStroke);
  drawCanvas.addEventListener('pointerleave', () => {
    if (!drawing) pencilCursor?.classList.remove('is-visible');
  });
  drawCanvas.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    cancelDrawing();
  });

  function applyState(next = {}) {
    state = { ...state, ...next };
    if (next.clearCircle) {
      savedCircle = null;
      wrap.classList.remove('has-circle');
    }
    const isDraw = Boolean(state.drawMode);
    const keepCircle = Boolean(state.keepCircle && savedCircle);
    const active = (state.mode && state.mode !== 'idle') || isDraw || keepCircle;
    const modeKey = isDraw ? 'draw' : (state.mode || 'reading');
    const isSubtle = state.intensity === 'subtle';
    const isMotionOff = Boolean(reducedMotion?.matches || document.documentElement.dataset.reduceMotion === 'true');

    if (isDraw || state.mode === 'idle') {
      clearTimeout(pointerHide);
      pointerAnimation?.cancel();
      agentPointer.hidden = true;
      pointerId = undefined;
    } else if (next.pointer && next.pointer.id !== pointerId &&
        Number.isFinite(next.pointer.x) && Number.isFinite(next.pointer.y)) {
      const { id, kind, x, y } = next.pointer;
      pointerId = id;
      clearTimeout(pointerHide);
      pointerAnimation?.cancel();
      agentPointer.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      agentPointer.dataset.kind = kind;
      agentPointer.hidden = false;
      pointerAnimation = agentPointer.firstElementChild.animate(
        isMotionOff
          ? [{ opacity: 1 }, { opacity: 0 }]
          : [{ opacity: 1, transform: 'scale(.65)' }, { opacity: .8, transform: 'scale(1)', offset: .3 }, { opacity: 0, transform: 'scale(1.55)' }],
        { duration: 440, easing: 'cubic-bezier(.2,.7,.25,1)', fill: 'forwards' },
      );
      pointerHide = setTimeout(() => { agentPointer.hidden = true; }, 440);
    }

    wrap.dataset.auroraMode = modeKey;
    wrap.classList.toggle('is-active', active);
    wrap.classList.toggle('is-draw', isDraw);
    wrap.classList.toggle('has-circle', keepCircle);
    wrap.classList.toggle('is-subtle', isSubtle);
    wrap.classList.toggle('is-pulse', state.mode === 'acting');
    if (!isDraw) pencilCursor?.classList.remove('is-visible');

    updatePaletteStops(modeKey);
    syncOutlineSvg();

    if (active && !isMotionOff) {
      if (!animRaf) animRaf = requestAnimationFrame(tickGradient);
    } else if (animRaf) {
      cancelAnimationFrame(animRaf);
      animRaf = 0;
    }

    if (isDraw || keepCircle) {
      syncCanvasSize();
      if (savedCircle) renderStroke(savedCircle);
    } else {
      drawing = false;
      points = [];
      wrap.classList.remove('is-drawing');
      cancelAnimationFrame(strokeFrame);
      strokeFrame = 0;
      releaseCanvasMemory();
    }
  }

  const params = new URLSearchParams(window.location.search);
  applyState({
    mode: previewRoot ? 'idle' : params.get('mode') || 'reading',
    intensity: params.get('intensity') || 'normal',
    drawMode: params.get('drawMode') === '1',
  });

  if (!previewRoot) window.sakhi?.onGlowState?.(applyState);
  return applyState;
}
