import './recording-ink.css';

export const INK_COLORS = ['#ffffff', '#ff453a', '#ffd60a', '#30d158', '#64d2ff'];

export function mountRecordingInk({ host = document.body, onDismiss } = {}) {
  const canvas = document.createElement('canvas');
  canvas.className = 'recording-ink-canvas';
  canvas.setAttribute('aria-label', 'Screen drawing surface');
  canvas.tabIndex = 0;
  host.appendChild(canvas);

  const paint = canvas.getContext('2d');
  const layer = document.createElement('canvas');
  const base = layer.getContext('2d');
  let tool = { kind: 'pen', color: INK_COLORS[0] };
  let stroke;
  let drawFrame = 0;

  function trace(ctx, points) {
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let index = 1; index < points.length - 1; index++) {
      const point = points[index];
      const next = points[index + 1];
      ctx.quadraticCurveTo(point.x, point.y, (point.x + next.x) / 2, (point.y + next.y) / 2);
    }
    const end = points.at(-1);
    ctx.lineTo(end.x + (points.length === 1 ? 0.01 : 0), end.y);
    ctx.stroke();
  }

  function paintStroke(ctx, points, style) {
    ctx.save();
    ctx.globalCompositeOperation = style.kind === 'eraser' ? 'destination-out' : 'source-over';
    ctx.globalAlpha = style.kind === 'highlighter' ? 0.42 : 1;
    ctx.strokeStyle = style.color;
    ctx.lineWidth = style.kind === 'eraser' ? 30 : style.kind === 'highlighter' ? 20 : 4;
    ctx.lineCap = ctx.lineJoin = 'round';
    if (style.kind === 'pen' && points[0].pressure !== null) {
      if (points.length === 1) {
        ctx.lineWidth = 1.6 + points[0].pressure * 5;
        trace(ctx, points);
      } else {
        for (let index = 1; index < points.length; index++) {
          const from = points[index - 1];
          const to = points[index];
          ctx.lineWidth = 1.6 + ((from.pressure + to.pressure) / 2) * 5;
          trace(ctx, [from, to]);
        }
      }
    } else trace(ctx, points);
    ctx.restore();
  }

  function render() {
    drawFrame = 0;
    paint.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight);
    paint.drawImage(layer, 0, 0, canvas.clientWidth, canvas.clientHeight);
    if (stroke) paintStroke(paint, stroke.points, stroke.style);
  }

  function queueRender() {
    if (!drawFrame) drawFrame = requestAnimationFrame(render);
  }

  function resize() {
    const scale = window.devicePixelRatio || 1;
    const width = Math.max(1, Math.round(canvas.clientWidth * scale));
    const height = Math.max(1, Math.round(canvas.clientHeight * scale));
    if (canvas.width === width && canvas.height === height && layer.width === width && layer.height === height) return;
    const previous = document.createElement('canvas');
    previous.width = layer.width;
    previous.height = layer.height;
    previous.getContext('2d').drawImage(layer, 0, 0);
    canvas.width = layer.width = width;
    canvas.height = layer.height = height;
    base.drawImage(previous, 0, 0, width, height);
    base.scale(scale, scale);
    paint.scale(scale, scale);
    queueRender();
  }

  const point = event => ({
    x: event.clientX,
    y: event.clientY,
    pressure: event.pointerType === 'pen' ? Math.min(1, Math.max(0.1, event.pressure)) : null,
  });
  canvas.addEventListener('pointerdown', event => {
    if (event.button !== 0 || stroke) return;
    canvas.setPointerCapture(event.pointerId);
    stroke = { id: event.pointerId, style: tool, points: [point(event)] };
    queueRender();
  });
  canvas.addEventListener('pointermove', event => {
    if (event.pointerId !== stroke?.id) return;
    const samples = event.getCoalescedEvents?.() ?? [];
    for (const sample of samples.length ? samples : [event]) stroke.points.push(point(sample));
    if (stroke.points.length >= 1024) {
      paintStroke(base, stroke.points, stroke.style);
      stroke.points = stroke.points.slice(-1);
    }
    queueRender();
  });
  const finish = event => {
    if (event.pointerId !== stroke?.id) return;
    paintStroke(base, stroke.points, stroke.style);
    stroke = undefined;
    queueRender();
  };
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(type, finish);
  const handleKey = event => {
    if (event.key === 'Escape') {
      event.stopImmediatePropagation();
      onDismiss?.();
    }
  };
  window.addEventListener('keydown', handleKey, true);
  window.addEventListener('resize', resize);
  resize();

  return {
    setTool(next) {
      tool = next;
      canvas.dataset.tool = tool.kind;
    },
    clear() {
      base.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight);
      queueRender();
    },
    close() {
      cancelAnimationFrame(drawFrame);
      window.removeEventListener('keydown', handleKey, true);
      window.removeEventListener('resize', resize);
      canvas.remove();
    },
  };
}
