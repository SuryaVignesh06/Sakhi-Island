// src/shared/pixel-face.js — Expressive Pixel Avatar with Pointer Tracking
export function renderPixelFace(size = 28, mood = 'idle', id = 'pf-widget') {
  return `
    <span class="pixel-face is-${mood}" id="${id}" style="width:${size}px;height:${size}px;" aria-hidden="true">
      <svg viewBox="0 0 100 84" class="pixel-face-svg">
        <defs>
          <clipPath id="${id}-clip">
            <path d="M20 4 90 24V34H100V80H0V34H10V24H20Z" />
          </clipPath>
          <clipPath id="${id}-shade">
            <path d="M30 34H70V44H80V70H70V86H30V70H20V44H30Z" />
          </clipPath>
        </defs>

        <!-- Outer shell — completely static in all modes and moods -->
        <path class="pixel-shell" d="M20 4 90 24V34H100V80H0V34H10V24H20Z" />

        <!-- Inner animated content clipped within the shell -->
        <g clip-path="url(#${id}-clip)">
          <g class="pixel-shade-wrap">
            <path class="pixel-shade" d="M30 34H70V44H80V70H70V86H30V70H20V44H30Z" />

            <!-- Thinking question mark above the visor -->
            <g class="pixel-qmark">
              <rect class="pixel-qdot pixel-qdot-1" x="50" y="27" width="3" height="3" rx="0.5" />
              <rect class="pixel-qdot pixel-qdot-2" x="55" y="27" width="3" height="3" rx="0.5" />
              <rect class="pixel-q-body" x="61" y="10" width="10" height="3" rx="0.5" />
              <rect class="pixel-q-body" x="68" y="13" width="3" height="5" rx="0.5" />
              <rect class="pixel-q-body" x="63" y="18" width="8" height="3" rx="0.5" />
              <rect class="pixel-q-body" x="63" y="21" width="3" height="4" rx="0.5" />
              <rect class="pixel-q-body" x="63" y="27" width="3.5" height="3.5" rx="0.5" />
            </g>

            <!-- Expressive pixel eyes — ONLY THE EYES follow the mouse cursor! -->
            <g class="pixel-face-gaze">
              <g class="pixel-eyes">
                <rect class="pixel-eye pixel-eye-left" x="32" y="50" width="13" height="13" rx="1.5" />
                <rect class="pixel-eye pixel-eye-right" x="55" y="50" width="13" height="13" rx="1.5" />
              </g>
            </g>
          </g>
        </g>
      </svg>
    </span>
  `;
}

// Global pointer tracker for all PixelFace instances
export function initPixelGaze() {
  let frame = 0;
  let pointer = null;
  let lastFrame = 0;
  const positions = new WeakMap();
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const queue = () => {
    if (!frame) frame = requestAnimationFrame(update);
  };

  function update(now) {
    frame = 0;
    const easing = reduced.matches ? 1 : 1 - Math.exp(-Math.min(34, now - (lastFrame || now - 16)) / 68);
    lastFrame = now;
    let moving = false;
    for (const node of document.querySelectorAll('.pixel-face')) {
      const previous = positions.get(node) || { x: 0, y: 0 };
      const rect = node.getBoundingClientRect();
      const dx = pointer && !reduced.matches ? pointer.x - (rect.left + rect.width / 2) : 0;
      const dy = pointer && !reduced.matches ? pointer.y - (rect.top + rect.height / 2) : 0;
      const distance = Math.max(1, Math.hypot(dx, dy));
      const strength = Math.min(1, distance / 140);
      const targetX = dx / distance * strength * 8;
      const targetY = dy / distance * strength * 5;
      const x = Math.abs(targetX - previous.x) < .04 ? targetX : previous.x + (targetX - previous.x) * easing;
      const y = Math.abs(targetY - previous.y) < .04 ? targetY : previous.y + (targetY - previous.y) * easing;
      positions.set(node, { x, y });
      node.style.setProperty('--gaze-x', `${x.toFixed(2)}px`);
      node.style.setProperty('--gaze-y', `${y.toFixed(2)}px`);
      node.classList.toggle('is-tracking', Boolean(pointer && !reduced.matches));
      moving ||= x !== targetX || y !== targetY;
    }
    if (moving) queue();
    else lastFrame = 0;
  }

  const track = point => { pointer = point; queue(); };
  const abort = new AbortController();
  const options = { passive: true, signal: abort.signal };
  const disconnectCursor = window.sakhi?.win?.onCursor?.(track);
  if (!disconnectCursor) {
    window.addEventListener('pointermove', event => track({ x: event.clientX, y: event.clientY }), options);
    document.documentElement.addEventListener('pointerleave', () => track(null), options);
    window.addEventListener('blur', () => track(null), options);
  }
  window.addEventListener('resize', queue, options);
  reduced.addEventListener('change', queue, options);
  const shell = document.getElementById('island-shell');
  const faceChanges = new MutationObserver(queue);
  const shellSize = new ResizeObserver(queue);
  if (shell) {
    faceChanges.observe(shell, { subtree: true, childList: true });
    shellSize.observe(shell);
  }
  window.addEventListener('pagehide', () => {
    abort.abort();
    disconnectCursor?.();
    faceChanges.disconnect();
    shellSize.disconnect();
    cancelAnimationFrame(frame);
  }, { once: true });
}
