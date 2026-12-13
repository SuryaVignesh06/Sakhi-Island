// src/widget/placement.js — Long-press & drag notch/pill to any corner, edge, or free position
const KEY = 'sakhi.placement';
const isElectron = () => Boolean(window.sakhi?.isElectron);
const POINTS = [
  [0, 0, 'Top left', 'top-left'],
  [0.5, 0, 'Top', 'top'],
  [1, 0, 'Top right', 'top-right'],
  [0, 0.5, 'Left', 'left'],
  [1, 0.5, 'Right', 'right'],
  [0, 1, 'Bottom left', 'bottom-left'],
  [0.5, 1, 'Bottom', 'bottom'],
  [1, 1, 'Bottom right', 'bottom-right']
];
const clamp = (value) => Math.max(0, Math.min(1, value));

export function resolveEdgeAndCorner(pos, isFloatingPref = false) {
  const x = clamp(pos?.x ?? 0.5);
  const y = clamp(pos?.y ?? 0);
  const atLeft = x <= 0.02;
  const atRight = x >= 0.98;
  const atTop = y <= 0.02;
  const atBottom = y >= 0.98;
  const atCenterX = Math.abs(x - 0.5) <= 0.03;
  const atCenterY = Math.abs(y - 0.5) <= 0.04;

  if (atTop && atLeft) return { edge: 'top-left', corner: true, docked: !isFloatingPref };
  if (atTop && atRight) return { edge: 'top-right', corner: true, docked: !isFloatingPref };
  if (atBottom && atLeft) return { edge: 'bottom-left', corner: true, docked: !isFloatingPref };
  if (atBottom && atRight) return { edge: 'bottom-right', corner: true, docked: !isFloatingPref };
  if (atTop && atCenterX) return { edge: 'top', corner: false, docked: !isFloatingPref };
  if (atBottom && atCenterX) return { edge: 'bottom', corner: false, docked: !isFloatingPref };
  if (atLeft && atCenterY) return { edge: 'left', corner: false, docked: !isFloatingPref };
  if (atRight && atCenterY) return { edge: 'right', corner: false, docked: !isFloatingPref };
  if (atTop) return { edge: 'top', corner: false, docked: !isFloatingPref };
  if (atBottom) return { edge: 'bottom', corner: false, docked: !isFloatingPref };
  if (atLeft) return { edge: 'left', corner: false, docked: !isFloatingPref };
  if (atRight) return { edge: 'right', corner: false, docked: !isFloatingPref };
  return { edge: 'floating', corner: false, docked: false };
}

export function initPlacement(shell) {
  const wrapper = shell.parentElement;
  let position = { x: 0.5, y: 0 };
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (Number.isFinite(saved?.x) && Number.isFinite(saved?.y)) {
      position = { x: clamp(saved.x), y: clamp(saved.y) };
    }
  } catch {}

  let press = null;
  let timer = 0;
  let suppressClick = false;
  let dragRafId = null;
  let settle = null;
  let restoringStage = false;
  let restoreSafetyTimer = 0;
  let restoredBounds = null;

  const guide = document.createElement('div');
  guide.className = 'placement-guide';
  guide.setAttribute('aria-hidden', 'true');
  const targetsLayer = document.createElement('div');
  targetsLayer.className = 'placement-targets';
  targetsLayer.innerHTML = '<div class="placement-hint glass">Release to place the Island · Esc to cancel</div>';
  guide.append(targetsLayer);
  const targets = POINTS.map(([x, y, label, edgeId]) => {
    const element = document.createElement('div');
    element.className = 'placement-target glass';
    element.textContent = label;
    element.style.left = `${x * 100}%`;
    element.style.top = `${y * 100}%`;
    element.style.setProperty('--tx', x);
    element.style.setProperty('--ty', y);
    element.style.borderRadius =
      edgeId === 'top-left' ? '0 0 32px 0'
      : edgeId === 'top-right' ? '0 0 0 32px'
      : edgeId === 'bottom-left' ? '0 32px 0 0'
      : edgeId === 'bottom-right' ? '32px 0 0 0'
      : edgeId === 'left' ? '0 32px 32px 0'
      : edgeId === 'right' ? '32px 0 0 32px'
      : edgeId === 'top' ? '0 0 32px 32px'
      : '32px 32px 0 0';
    targetsLayer.append(element);
    return { x, y, edgeId, element };
  });
  document.body.append(guide);

  const keyboard = document.createElement('button');
  keyboard.className = 'island-move-accessible';
  keyboard.type = 'button';
  keyboard.textContent = 'Move Island with arrow keys';
  wrapper.append(keyboard);
  const rightPanel = () => shell.dataset.page === 'chat' || shell.dataset.page === 'sakhi';

  function place(force = false) {
    if (press?.dragging) {
      queueDragFrame();
      return;
    }
    if (!force && shell.dataset.morphing === '1') return;
    keyboard.hidden = rightPanel();
    if (rightPanel()) {
      Object.assign(wrapper.style, {
        position: 'absolute', left: 'auto', right: '24px', top: '50%', bottom: 'auto',
        width: 'max-content', height: 'fit-content', transform: 'translateY(-50%)',
      });
      shell.dataset.edge = wrapper.dataset.edge = 'floating';
      shell.dataset.corner = wrapper.dataset.corner = 'false';
      shell.dataset.docked = 'false';
      shell.style.transformOrigin = 'right center';
      shape();
      return;
    }
    const isFloatingPref = wrapper.classList.contains('island-floating') || shell.classList.contains('island-floating');
    const { edge, corner, docked } = resolveEdgeAndCorner(position, isFloatingPref);
    const floatGap = isFloatingPref ? 10 : 0;

    const x = docked && edge.includes('left') ? 0 : docked && edge.includes('right') ? 1 : position.x;
    const y = docked && edge.includes('top') ? 0 : docked && edge.includes('bottom') ? 1 : position.y;
    Object.assign(wrapper.style, {
      position: 'absolute',
      left: `calc(${x * 100}% + ${floatGap * (1 - 2 * x)}px)`,
      right: 'auto',
      top: `calc(${y * 100}% + ${floatGap * (1 - 2 * y)}px)`,
      bottom: 'auto',
      width: 'max-content',
      height: 'fit-content',
      transform: `translate(${-x * 100}%, ${-y * 100}%)`
    });
    wrapper.style.setProperty('margin', '0', 'important');

    shell.dataset.edge = wrapper.dataset.edge = docked ? edge : 'floating';
    shell.dataset.corner = wrapper.dataset.corner = corner ? 'true' : 'false';
    shell.dataset.docked = docked ? 'true' : 'false';
    shell.style.transformOrigin =
      edge === 'top-left' ? 'top left'
      : edge === 'top-right' ? 'top right'
      : edge === 'bottom-left' ? 'bottom left'
      : edge === 'bottom-right' ? 'bottom right'
      : edge === 'left' ? 'left center'
      : edge === 'right' ? 'right center'
      : edge === 'bottom' ? 'bottom center'
      : edge === 'top' ? 'top center'
      : 'center center';
    if (shell.dataset.morphing !== '1') {
      shape();
    }
  }

  let morphBounds;
  function shape(from) {
    if (press?.dragging || restoringStage) return;
    if (restoredBounds) {
      if (Math.abs(innerWidth - restoredBounds.width) > 6 || Math.abs(innerHeight - restoredBounds.height) > 6) return;
      restoredBounds = null;
    }
    const rect = shell.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    if (from) {
      morphBounds = {
        left: Math.min(rect.left, from.left), top: Math.min(rect.top, from.top),
        right: Math.max(rect.right, from.right), bottom: Math.max(rect.bottom, from.bottom),
      };
    } else if (shell.dataset.morphing !== '1') {
      morphBounds = undefined;
    }
    const padding = shell.dataset.docked === 'true' ? 38 : 26;
    const x = Math.max(0, Math.floor(Math.min(rect.left, morphBounds?.left ?? rect.left) - padding));
    const y = Math.max(0, Math.floor(Math.min(rect.top, morphBounds?.top ?? rect.top) - padding));
    const width = Math.min(innerWidth, Math.ceil(Math.max(rect.right, morphBounds?.right ?? rect.right) + padding)) - x;
    const height = Math.min(innerHeight, Math.ceil(Math.max(rect.bottom, morphBounds?.bottom ?? rect.bottom) + padding)) - y;
    if (width > 0 && height > 0) {
      window.sakhi?.window?.setShape?.([{ x, y, width, height }], {
        x: rect.left, y: rect.top, width: rect.width, height: rect.height,
        radius: parseFloat(getComputedStyle(shell).borderBottomLeftRadius) || 0,
      });
    }
  }

  window.__sakhiPlaceIsland = place;
  window.__sakhiShapeIsland = shape;
  window.__sakhiGetPlacement = () => ({ ...position, ...resolveEdgeAndCorner(position, shell.classList.contains('island-floating')) });
  window.__sakhiSetPlacement = (nx, ny) => {
    const x = Number(nx ?? 0.5);
    const y = Number(ny ?? 0);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (press) finish(true);
    position = { x: clamp(x), y: clamp(y) };
    save();
  };

  function save(displayId, deferPlace = false) {
    settle?.cancel();
    try { localStorage.setItem(KEY, JSON.stringify(position)); } catch {}
    const info = resolveEdgeAndCorner(position, shell.classList.contains('island-floating'));
    const resolvedEdge = info.docked ? info.edge : 'floating';
    try {
      window.sakhi?.win?.setPlacement?.({
        x: position.x,
        y: position.y,
        edge: resolvedEdge,
        corner: info.corner,
        displayId,
      });
    } catch {}
    if (!deferPlace) place(true);
    try { window.__sakhiOnPlacementEdge?.(resolvedEdge, info); } catch {}
    try { window.__sakhiRefreshCorners?.(); } catch {}
  }

  // Sync initial placement with Electron main on boot
  try {
    const info = resolveEdgeAndCorner(position, shell.classList.contains('island-floating'));
    const resolvedEdge = info.docked ? info.edge : 'floating';
    window.sakhi?.win?.setPlacement?.({
      x: position.x,
      y: position.y,
      edge: resolvedEdge,
      corner: info.corner
    });
    window.__sakhiOnPlacementEdge?.(resolvedEdge, info);
  } catch {}

  function pointerPoint(event) {
    return isElectron()
      ? { x: event.screenX, y: event.screenY }
      : { x: event.clientX, y: event.clientY };
  }

  function beginDrag() {
    if (!press || press.dragging) return;
    const rect = shell.getBoundingClientRect();
    settle?.cancel();
    press.shellW = rect.width;
    press.shellH = rect.height;
    press.grabX = clampOffset(press.grabX, rect.width);
    press.grabY = clampOffset(press.grabY, rect.height);
    press.floatGap = wrapper.classList.contains('island-floating') ? 10 : 0;
    press.dragging = true;
    press.stage = isElectron() ? null : { x: 0, y: 0, width: innerWidth, height: innerHeight };
    press.winStage = press.stage;
    press.currPx = null;
    press.currPy = null;
    press.ignoreHoverUntil = isElectron() ? performance.now() + 180 : 0;
    try { shell.setPointerCapture(press.id); } catch {}
    document.documentElement.classList.remove('island-is-pressing');
    document.documentElement.classList.add('island-positioning');
    if (!isElectron()) {
      targetsLayer.style.inset = '0px';
      guide.classList.add('is-visible');
      queueDragFrame();
    } else {
      window.sakhi.win.setStageFullscreen(true);
    }
  }

  function clampOffset(val, max) {
    return Math.min(max, Math.max(0, Number.isFinite(val) ? val : max * 0.5));
  }

  function finish(cancelled = false) {
    clearTimeout(timer);
    if (dragRafId !== null) {
      cancelAnimationFrame(dragRafId);
      dragRafId = null;
    }
    document.documentElement.classList.remove('island-is-pressing');
    if (!press) return;
    const drag = press;
    const before = drag.dragging && !isElectron() ? wrapper.getBoundingClientRect() : null;
    const result = drag.dragging && !cancelled ? dragPosition(drag) : null;
    press = null;
    if (drag.dragging) {
      if (result && drag.moved) {
        const { target, x, y } = result;
        position = target ? { x: target.x, y: target.y } : { x, y };
      }
      restoringStage = isElectron();
      clearTimeout(restoreSafetyTimer);
      if (restoringStage) {
        restoreSafetyTimer = setTimeout(() => {
          restoringStage = false;
          restoredBounds = null;
          place(true);
          requestAnimationFrame(() => shape());
        }, 420);
      }
      if (result && drag.moved) save(drag.stage?.displayId, restoringStage);
      else {
        window.sakhi?.win?.setStageFullscreen?.(false);
        if (!restoringStage) place(true);
      }
      if (before && !matchMedia('(prefers-reduced-motion: reduce)').matches && document.documentElement.dataset.reduceMotion !== 'true') {
        const after = wrapper.getBoundingClientRect();
        const anchor = wrapper.style.transform;
        settle?.cancel();
        settle = wrapper.animate(
          [
            { transform: `translate3d(${before.x - after.x}px, ${before.y - after.y}px, 0) ${anchor}` },
            { transform: anchor }
          ],
          { duration: 240, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
        );
      }
    }
    for (const target of [shell, drag.captureTarget]) {
      try { if (target?.hasPointerCapture?.(drag.id)) target.releasePointerCapture(drag.id); } catch {}
    }
    suppressClick = Boolean(drag.dragging && drag.moved);
    guide.classList.remove('is-visible');
    targetsLayer.style.inset = '0px';
    targets.forEach((target) => target.element.classList.remove('is-selected'));
    document.documentElement.classList.remove('island-positioning');
  }

  shell.addEventListener('pointerdown', (event) => {
    if (press && !press.dragging && performance.now() - (press.downAt || 0) > 1000) finish(true);
    if (!event.isPrimary || event.button !== 0 || rightPanel() || restoringStage || press) return;
    suppressClick = false;
    const blockedSelector = 'input,textarea,select,[role="slider"],[contenteditable="true"],button:not(#np-title-btn),a,[draggable="true"],#idle-device-trigger';
    if (event.target.closest(blockedSelector)) return;
    settle?.cancel();
    const rect = shell.getBoundingClientRect();
    const start = pointerPoint(event);
    press = {
      start,
      point: start,
      downAt: performance.now(),
      grabX: event.clientX - rect.left,
      grabY: event.clientY - rect.top,
      id: event.pointerId,
      captureTarget: event.target,
      dragging: false,
      moved: false
    };
    document.documentElement.classList.add('island-is-pressing');
    // Only capture pointer once real drag starts in beginDrag() so normal clicks always fire cleanly.
    clearTimeout(timer);
    timer = setTimeout(() => {
      beginDrag();
    }, 500);
  });

  function dragPosition(drag) {
    if (!drag.stage) return null;
    const { stage, point, grabX, grabY, shellW, shellH, floatGap } = drag;
    const gapX = Math.min(floatGap, Math.max(0, (stage.width - shellW) / 2));
    const gapY = Math.min(floatGap, Math.max(0, (stage.height - shellH) / 2));
    const spanX = Math.max(0, stage.width - shellW - 2 * gapX);
    const spanY = Math.max(0, stage.height - shellH - 2 * gapY);
    const rawX = spanX ? clamp((point.x - stage.x - grabX - gapX) / spanX) : 0.5;
    const rawY = spanY ? clamp((point.y - stage.y - grabY - gapY) / spanY) : 0.5;
    let nearest = null;
    let bestScore = Infinity;
    for (const target of targets) {
      const boxW = 148;
      const boxH = 66;
      const boxLeft = stage.x + target.x * (stage.width - boxW);
      const boxTop = stage.y + target.y * (stage.height - boxH);
      const dxOut = point.x < boxLeft ? boxLeft - point.x : point.x > boxLeft + boxW ? point.x - (boxLeft + boxW) : 0;
      const dyOut = point.y < boxTop ? boxTop - point.y : point.y > boxTop + boxH ? point.y - (boxTop + boxH) : 0;
      const cursorOutDist = Math.hypot(dxOut, dyOut);
      const shellDist = Math.hypot((target.x - rawX) * spanX, (target.y - rawY) * spanY);
      if (cursorOutDist <= 22 || shellDist <= 34) {
        const score = cursorOutDist <= 22 ? cursorOutDist : shellDist + 100;
        if (score < bestScore) {
          bestScore = score;
          nearest = target;
        }
      }
    }
    let x = rawX;
    let y = rawY;
    if (!nearest && spanX && spanY) {
      const centerDist = Math.hypot((0.5 - rawX) * spanX, (0.5 - rawY) * spanY);
      if (centerDist <= 16) {
        x = 0.5;
        y = 0.5;
      }
    }
    return { x, y, px: Math.round(rawX * spanX + gapX), py: Math.round(rawY * spanY + gapY), target: nearest };
  }

  function applyDragFrame() {
    dragRafId = null;
    if (!press?.dragging) return;
    const result = dragPosition(press);
    if (!result) return;
    const winX = press.winStage?.x ?? window.screenX;
    const winY = press.winStage?.y ?? window.screenY;
    const stageOffX = isElectron() ? (press.stage.x - winX) : 0;
    const stageOffY = isElectron() ? (press.stage.y - winY) : 0;
    const targetX = result.px + stageOffX;
    const targetY = result.py + stageOffY;
    if (press.currPx === null || press.currPy === null) {
      press.currPx = targetX;
      press.currPy = targetY;
    } else {
      const dx = targetX - press.currPx;
      const dy = targetY - press.currPy;
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) {
        press.currPx = targetX;
        press.currPy = targetY;
      } else {
        press.currPx += dx * 0.58;
        press.currPy += dy * 0.58;
        queueDragFrame();
      }
    }
    wrapper.style.left = '0px';
    wrapper.style.top = '0px';
    wrapper.style.right = 'auto';
    wrapper.style.bottom = 'auto';
    wrapper.style.transform = `translate3d(${Math.round(press.currPx)}px, ${Math.round(press.currPy)}px, 0)`;
    if (result.target !== press.lastTarget) {
      press.lastTarget = result.target;
      targets.forEach((target) => target.element.classList.toggle('is-selected', target === result.target));
    }
  }

  function queueDragFrame() {
    if (dragRafId === null) dragRafId = requestAnimationFrame(applyDragFrame);
  }

  function syncDragDisplay() {
    if (!press) return false;
    if (!isElectron() || !press.stage?.displayBounds) return !press.stage;
    if (press.displayPending) return true;
    const { x, y } = press.point;
    const bounds = press.stage.displayBounds;
    if (x >= bounds.x && x < bounds.x + bounds.width && y >= bounds.y && y < bounds.y + bounds.height) return false;
    if (press.rejectedPoint?.x === x && press.rejectedPoint?.y === y) return false;
    press.displayPending = press.point;
    window.sakhi.win.setStageFullscreen(true, press.point);
    return true;
  }

  window.addEventListener('pointermove', (event) => {
    if (!press || press.released || event.pointerId !== press.id) return;
    if (!(event.buttons & 1)) {
      if (!press.dragging || performance.now() >= press.ignoreHoverUntil) release(event);
      return;
    }
    const point = pointerPoint(event);
    if (!press.dragging) {
      if (Math.hypot(point.x - press.start.x, point.y - press.start.y) >= 8) {
        clearTimeout(timer);
        beginDrag();
      } else {
        return;
      }
    }
    press.moved = true;
    if (isElectron() && !shell.hasPointerCapture(press.id)) {
      try { shell.setPointerCapture(press.id); } catch {}
    }
    press.point = point;
    syncDragDisplay();
    queueDragFrame();
  });

  function release(event) {
    if (!press || press.released) return;
    if (press.dragging && press.moved) press.point = pointerPoint(event);
    if (press.dragging && syncDragDisplay()) {
      press.released = true;
      suppressClick = true;
      return;
    }
    finish(false);
  }

  const stopStageSync = isElectron() ? window.sakhi.win.onBoundsSynced((bounds) => {
    if (bounds.placementStage && press?.dragging) {
      press.rejectedPoint = bounds.displayId === press.stage?.displayId ? press.displayPending : null;
      press.displayPending = null;
      press.currPx = press.currPy = null;
      press.winStage = bounds;
      const stageArea = bounds.workArea && bounds.workArea.width > 0 && bounds.workArea.height > 0
        ? { ...bounds.workArea, displayId: bounds.displayId, displayBounds: bounds.displayBounds }
        : bounds;
      press.stage = stageArea;
      const inL = Math.max(0, stageArea.x - bounds.x);
      const inT = Math.max(0, stageArea.y - bounds.y);
      const inR = Math.max(0, (bounds.x + bounds.width) - (stageArea.x + stageArea.width));
      const inB = Math.max(0, (bounds.y + bounds.height) - (stageArea.y + stageArea.height));
      targetsLayer.style.inset = `${inT}px ${inR}px ${inB}px ${inL}px`;
      if (syncDragDisplay()) return;
      if (press.released) finish(false);
      else {
        guide.classList.add('is-visible');
        applyDragFrame();
      }
    } else if (bounds.placementStage === false && restoringStage) {
      clearTimeout(restoreSafetyTimer);
      restoreSafetyTimer = 0;
      restoringStage = false;
      restoredBounds = null;
      place(true);
      requestAnimationFrame(() => shape());
    }
  }) : null;
  const stopCursorSync = isElectron() ? window.sakhi.win.onCursor?.((pt) => {
    if (!pt?.dragTick || !press?.dragging || press.released) return;
    if (pt.cancelDrag) {
      finish(true);
      return;
    }
    if (Number.isFinite(pt.screenX) && Number.isFinite(pt.screenY)) {
      press.point = { x: pt.screenX, y: pt.screenY };
      if (Math.hypot(press.point.x - press.start.x, press.point.y - press.start.y) >= 2) {
        press.moved = true;
      }
      syncDragDisplay();
      queueDragFrame();
    }
  }) : null;
  window.addEventListener('pointerup', (event) => { if (press && event.pointerId === press.id) release(event); });
  window.addEventListener('mouseup', (event) => { if (press && event.button === 0) release(event); });
  window.addEventListener('pointercancel', (event) => {
    if (event.pointerId !== press?.id) return;
    if (!isElectron() || !press?.dragging) finish(true);
  });
  shell.addEventListener('lostpointercapture', (event) => {
    if (event.target !== shell || !press?.dragging || press.released || event.pointerId !== press.id) return;
    if (!isElectron()) finish(true);
  });
  window.addEventListener('blur', () => {
    if (press && !press.displayPending && !press.dragging) finish(true);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && press) finish(true);
  });
  window.__sakhiCancelPlacementPress = () => {
    if (press) finish(true);
  };
  shell.addEventListener('dragstart', (event) => {
    if (press) event.preventDefault();
  });

  function blockDragClick(event) {
    if (!suppressClick || event.detail === 0) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }
  wrapper.addEventListener('click', blockDragClick, true);
  wrapper.addEventListener('dblclick', blockDragClick, true);

  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && press?.dragging) {
      event.preventDefault();
      event.stopImmediatePropagation();
      finish(true);
    }
  }, true);

  keyboard.addEventListener('keydown', (event) => {
    const delta = { ArrowLeft: [-0.05, 0], ArrowRight: [0.05, 0], ArrowUp: [0, -0.05], ArrowDown: [0, 0.05] }[event.key];
    if (!delta) return;
    event.preventDefault();
    position = { x: clamp(position.x + delta[0]), y: clamp(position.y + delta[1]) };
    save();
  });

  const resize = new ResizeObserver(() => {
    if (shell.dataset.morphing !== '1' && !shell.classList.contains('is-morphing')) place();
  });
  resize.observe(shell);

  const changes = new MutationObserver(() => {
    if (!press?.dragging && shell.dataset.morphing !== '1' && !shell.classList.contains('is-morphing')) place();
  });
  changes.observe(shell, { attributes: true, attributeFilter: ['data-page'] });

  window.addEventListener('resize', () => {
    if (press?.dragging && !isElectron()) {
      press.stage = { x: 0, y: 0, width: innerWidth, height: innerHeight };
    }
    place(true);
    if (shell.dataset.morphing === '1') shape();
  });

  window.addEventListener('pagehide', () => {
    clearTimeout(restoreSafetyTimer);
    finish(true);
    settle?.cancel();
    stopStageSync?.();
    stopCursorSync?.();
    resize.disconnect();
    changes.disconnect();
    guide.remove();
    if (window.__sakhiPlaceIsland === place) delete window.__sakhiPlaceIsland;
    if (window.__sakhiShapeIsland === shape) delete window.__sakhiShapeIsland;
    delete window.__sakhiCancelPlacementPress;
  }, { once: true });

  place();
}
