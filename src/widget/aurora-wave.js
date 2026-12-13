const palettes = {
  ready: ['#4652b3', '#2a87aa', '#6652ab'],
  listening: ['#3e69ff', '#42ebdb', '#ac5df7'],
  transcribing: ['#3768ff', '#83c7f4', '#896bfc'],
  thinking: ['#d88e38', '#55cca7', '#a252e3'],
  searching: ['#52739b', '#b8c9e5', '#6971b3'],
  planning: ['#247aff', '#26cad8', '#ee496a'],
  reading: ['#217dc7', '#43cbb3', '#5667e5'],
  executing: ['#625ae9', '#ce73ed', '#f19d6c'],
  responding: ['#4762de', '#39c9d1', '#a66bec'],
  done: ['#246e77', '#5ccbb7', '#43599c'],
  error: ['#713c61', '#bd5767', '#723d56'],
};

const workPhases = new Set(['transcribing', 'thinking', 'searching', 'planning', 'reading', 'executing']);
const clamp = (value) => Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;

/** Estimate voiced pitch on a decimated time-domain window. Noise returns no pitch. */
export function voicePitch(samples, sampleRate) {
  const stride = Math.max(1, Math.floor(sampleRate / 4000));
  const rate = sampleRate / stride;
  const min = Math.floor(rate / 400);
  const max = Math.ceil(rate / 72);
  const windowSize = Math.floor(samples.length / stride) - max;
  if (windowSize < max) return null;
  let previous = 0;
  let before = 0;
  for (let lag = min; lag <= max; lag++) {
    let xy = 0, xx = 0, yy = 0;
    for (let i = 0; i < windowSize; i++) {
      const x = samples[i * stride], y = samples[(i + lag) * stride];
      xy += x * y;
      xx += x * x;
      yy += y * y;
    }
    const current = xx > 0 && yy > 0 ? xy / Math.sqrt(xx * yy) : 0;
    if (previous > 0.75 && previous > before && previous >= current) {
      return clamp(Math.log2(rate / ((lag - 1) * 72)) / Math.log2(400 / 72));
    }
    before = previous;
    previous = current;
  }
  return null;
}

export class AuroraWave {
  constructor(canvas) {
    this.canvas = canvas;
    this.context = canvas.getContext('2d');
    this.phase = 'ready';
    this.energy = 0;
    this.pitch = 0.45;
    this.sampleAt = -Infinity;
    this.frame = null;
    this.drawnAt = -Infinity;
    this.offset = 0;
    this.motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.onDraw = this.onDraw.bind(this);
    this.refresh = this.refresh.bind(this);
    this.motion.addEventListener('change', this.refresh);
    document.addEventListener('visibilitychange', this.refresh);
    this.refresh();
  }

  setPhase(phase) {
    if (phase === this.phase) return;
    this.phase = phase;
    this.energy = 0;
    this.refresh();
  }

  setAudio({ rms = 0, pitch } = {}) {
    if (this.phase !== 'listening' && this.phase !== 'responding') return;
    this.energy = clamp(rms);
    if (pitch != null) this.pitch = clamp(pitch);
    this.sampleAt = performance.now();
    if (this.energy > 0.025) this.schedule();
  }

  get reduced() {
    return this.motion.matches || document.documentElement.dataset.reduceMotion === 'true';
  }

  schedule() {
    if (this.context && this.frame === null && !this.reduced && !document.hidden) {
      this.frame = requestAnimationFrame(this.onDraw);
    }
  }

  refresh() {
    if (this.frame !== null) cancelAnimationFrame(this.frame);
    this.frame = null;
    this.draw(0);
    if (workPhases.has(this.phase)) this.schedule();
  }

  onDraw(now) {
    this.frame = null;
    if (this.reduced || document.hidden || !this.canvas.isConnected) return;
    const energy = this.energy * clamp(1 - Math.max(0, now - this.sampleAt - 65) / 220);
    const working = workPhases.has(this.phase);
    if (now - this.drawnAt >= 40 || (!working && energy < 0.025)) {
      this.drawnAt = now;
      this.offset += 0.045 + energy * (0.08 + this.pitch * 0.12);
      this.draw(energy);
    }
    if (working || energy >= 0.025) this.schedule();
  }

  draw(energy) {
    const ctx = this.context;
    if (!ctx) return;
    const { width, height } = this.canvas;
    if (this.phase !== this.gradientPhase) {
      const [left, center, right] = palettes[this.phase] ?? palettes.thinking;
      const gradient = ctx.createLinearGradient(0, 0, width, 0);
      gradient.addColorStop(0, left + '00');
      gradient.addColorStop(0.22, left + 'c0');
      gradient.addColorStop(0.5, center + 'd8');
      gradient.addColorStop(0.78, right + 'c0');
      gradient.addColorStop(1, right + '00');
      this.gradient = gradient;
      this.gradientPhase = this.phase;
    }
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = this.gradient;
    ctx.strokeStyle = this.gradient;
    const amplitude = height * (0.105 + energy * 0.34);
    const frequency = 1.2 + this.pitch * 3.2;
    for (let layer = 0; layer < 2; layer++) {
      ctx.beginPath();
      for (let point = 0; point <= 48; point++) {
        const t = point / 48;
        const wave = Math.sin(t * Math.PI * frequency * 2 - this.offset + layer * 1.6);
        const y = height * (0.64 + layer * 0.13) + wave * Math.sin(Math.PI * t) * amplitude * (1 - layer * 0.34);
        if (point === 0) ctx.moveTo(0, y);
        else ctx.lineTo(width * t, y);
      }
      ctx.globalAlpha = layer === 0 ? 0.56 : 0.36;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.lineTo(width, height);
      ctx.lineTo(0, height);
      ctx.closePath();
      ctx.globalAlpha = layer === 0 ? 0.32 : 0.18;
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  destroy() {
    if (this.frame !== null) cancelAnimationFrame(this.frame);
    this.frame = null;
    this.motion.removeEventListener('change', this.refresh);
    document.removeEventListener('visibilitychange', this.refresh);
  }
}
