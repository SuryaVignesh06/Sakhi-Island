// src/shared/backdrop-glass.js — Shared desktop backdrop blur + luminance sampling helper

export function getUnscaledBox(el) {
  if (!el) return { left: 0, top: 0, width: 0, height: 0 };
  let left = 0;
  let top = 0;
  let cur = el;
  while (cur && cur !== document.body && cur !== document.documentElement) {
    left += cur.offsetLeft || 0;
    top += cur.offsetTop || 0;
    cur = cur.offsetParent;
  }
  const width = el.offsetWidth || el.getBoundingClientRect().width || 0;
  const height = el.offsetHeight || el.getBoundingClientRect().height || 0;
  if (!width || !height) {
    const r = el.getBoundingClientRect();
    return { left: r.left, top: r.top, width: r.width, height: r.height };
  }
  return { left, top, width, height };
}

export function sampleBackdropLum(backdropState, rect) {
  const { displayBounds, winBounds, lumGrid, lum } = backdropState || {};
  if (!lumGrid?.data?.length || !displayBounds || !winBounds) {
    return Number.isFinite(Number(lum)) ? Number(lum) : 0.35;
  }
  const { w, h, data } = lumGrid;
  const wx = winBounds.x + rect.left;
  const wy = winBounds.y + rect.top;
  const x0 = Math.max(0, Math.min(w - 1, Math.floor(((wx - displayBounds.x) / Math.max(1, displayBounds.width)) * w)));
  const x1 = Math.max(x0, Math.min(w - 1, Math.ceil(((wx + rect.width - displayBounds.x) / Math.max(1, displayBounds.width)) * w) - 1));
  const y0 = Math.max(0, Math.min(h - 1, Math.floor(((wy - displayBounds.y) / Math.max(1, displayBounds.height)) * h)));
  const y1 = Math.max(y0, Math.min(h - 1, Math.ceil(((wy + rect.height - displayBounds.y) / Math.max(1, displayBounds.height)) * h) - 1));
  let sum = 0;
  let count = 0;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      sum += data[y * w + x] ?? 0.35;
      count++;
    }
  }
  return count ? Math.max(0, Math.min(1, sum / count)) : 0.35;
}

export function syncDesktopGlassLayer(hostBox, backdropState, {
  layerClass = 'spotlight-desktop-glass',
  imgClass = 'spotlight-desktop-img',
  lumVar = '--spot-lum',
  box = null,
} = {}) {
  if (!hostBox) return;
  const { url, displayBounds, winBounds } = backdropState || {};
  let glassLayer = hostBox.querySelector(`:scope > .${layerClass}`);
  if (!glassLayer) {
    glassLayer = document.createElement('div');
    glassLayer.className = layerClass;
    glassLayer.setAttribute('aria-hidden', 'true');
    glassLayer.innerHTML = `<img class="${imgClass}" alt="" draggable="false" />`;
    hostBox.prepend(glassLayer);
  }
  const img = glassLayer.querySelector(`.${imgClass}`);
  if (!url || !displayBounds || !winBounds || hostBox.hidden) {
    glassLayer.hidden = true;
    hostBox.classList.remove('has-desktop-glass');
    return;
  }
  const r = box && box.width > 0 && box.height > 0 ? box : getUnscaledBox(hostBox);
  if (!r.width || !r.height) {
    glassLayer.hidden = true;
    hostBox.classList.remove('has-desktop-glass');
    return;
  }
  glassLayer.hidden = false;
  hostBox.classList.add('has-desktop-glass');
  if (img && img.getAttribute('src') !== url) img.setAttribute('src', url);
  if (img) {
    img.style.left = `${Math.round(displayBounds.x - (winBounds.x + r.left))}px`;
    img.style.top = `${Math.round(displayBounds.y - (winBounds.y + r.top))}px`;
    img.style.width = `${displayBounds.width}px`;
    img.style.height = `${displayBounds.height}px`;
  }
  const boxLum = sampleBackdropLum(backdropState, r);
  hostBox.style.setProperty(lumVar, boxLum.toFixed(3));
}
