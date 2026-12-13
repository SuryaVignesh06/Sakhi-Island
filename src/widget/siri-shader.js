// src/widget/siri-shader.js — Video-Matched Optical Liquid Glass Pill Shader
// Implements the exact 3 visual states from the reference video:
//   - thinking / analyzing: Obsidian upper + billowing bottom iridescent aurora (amber -> mint/white -> violet)
//   - searching / reading: Vertical fluted/ribbed cylindrical glass columns refracting sweeping dark/warm light
//   - planning / executing: Dual-fluid cyan-cobalt & crimson-scarlet liquid plasma with organic S-curve interface
//   - listening / ready / responding: Deep refractive glass with audio-reactive liquid luminance
// Adapts seamlessly to both floating pill and notch-attached silhouettes.

const VERTEX_SRC = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = (a_pos + 1.0) * 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

const FRAGMENT_SRC = `
precision highp float;
varying vec2 v_uv;

uniform float u_time;
uniform float u_level;       // Mic / TTS RMS audio level (0.0 .. 1.0)
uniform float u_pitch;       // Normalized voice pitch (0.0 .. 1.0)
uniform int u_state;         // 0:ready, 1:listening, 2:thinking, 3:searching, 4:planning, 5:responding, 6:done, 7:error
uniform int u_prevState;
uniform float u_transition;  // 0.0 -> 1.0 smooth morph between states
uniform vec2 u_resolution;
uniform float u_notch;       // 1.0 if attached to notch (flat top), 0.0 if floating pill

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.8775, 0.4794, -0.4794, 0.8775);
  for (int i = 0; i < 4; ++i) {
    v += a * noise(p);
    p = rot * p * 2.02 + vec2(19.7, 37.3);
    a *= 0.5;
  }
  return v;
}

// Capsule SDF in normalized pixel-aware coordinates for optical glass rim & dispersion
float pillDist(vec2 uv, vec2 res, float notch) {
  vec2 aspect = vec2(res.x / max(res.y, 1.0), 1.0);
  vec2 p = (uv - 0.5) * aspect;
  float r = 0.48;
  vec2 halfSize = vec2(aspect.x * 0.5 - r, 0.5 - r);
  if (notch > 0.5 && uv.y > 0.5) {
    // Notch mode: top corners are sharp, bottom corners are capsule-rounded
    vec2 q = abs(vec2(p.x, 0.0)) - vec2(aspect.x * 0.5, 0.0);
    float edgeX = max(q.x, 0.0);
    return edgeX - 0.0;
  }
  vec2 d = abs(p) - halfSize;
  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - r;
}

// 1. THINKING — Obsidian upper half + billowing iridescent bottom aurora + frosted glass mist
vec3 evalThinking(vec2 uv, float t, float lvl) {
  vec3 topObsidian = vec3(0.020, 0.008, 0.078); // Deep indigo-black
  float drift = t * 0.65;

  // Organic undulating wave crest across lower 58%
  float n1 = fbm(vec2(uv.x * 2.4 + drift * 0.35, drift * 0.25));
  float wave = 0.46 + sin(uv.x * 5.2 + drift * 1.4) * 0.06 + (n1 - 0.5) * 0.16 + lvl * 0.08;
  float crest = smoothstep(wave + 0.16, wave - 0.18, uv.y);

  // Horizontal spectral sweep matching reference: amber left -> lime/mint center -> teal -> magenta/violet right
  float xShift = clamp(uv.x + sin(drift * 0.8 + uv.y * 2.5) * 0.06, 0.0, 1.0);
  vec3 cAmber   = vec3(0.95, 0.52, 0.08);
  vec3 cYellow  = vec3(0.84, 0.80, 0.18);
  vec3 cMint    = vec3(0.42, 0.82, 0.72);
  vec3 cCyan    = vec3(0.14, 0.72, 0.90);
  vec3 cViolet  = vec3(0.56, 0.16, 0.92);

  vec3 aurora = cAmber;
  if (xShift < 0.24) {
    aurora = mix(cAmber, cYellow, smoothstep(0.04, 0.24, xShift));
  } else if (xShift < 0.52) {
    aurora = mix(cYellow, cMint, smoothstep(0.24, 0.52, xShift));
  } else if (xShift < 0.74) {
    aurora = mix(cMint, cCyan, smoothstep(0.52, 0.74, xShift));
  } else {
    aurora = mix(cCyan, cViolet, smoothstep(0.74, 0.94, xShift));
  }

  // Luminous soft pearl/silver glass diffuser rising from the bottom
  float bottomFrost = smoothstep(0.46, 0.02, uv.y);
  vec3 frostTint = mix(aurora * 0.78, vec3(0.84, 0.86, 0.88), 0.62);

  vec3 col = mix(topObsidian, aurora, crest * 0.92);
  col = mix(col, frostTint, bottomFrost * 0.78);

  // Crisp subtle aurora ribbon highlight near the wave boundary
  float band = exp(-pow((uv.y - (wave - 0.02)) * 12.0, 2.0));
  col += aurora * band * 0.34;
  return col;
}

// 2. SEARCHING — Vertical fluted/ribbed cylindrical glass pillars refracting dark & warm-silver light
vec3 evalSearching(vec2 uv, float t) {
  float cols = 7.0;
  float cellX = uv.x * cols;
  float colIdx = floor(cellX);
  float localX = fract(cellX);

  // Cylindrical lens normal across each vertical glass pillar
  float cyl = (localX - 0.5) * 2.0;
  float refractOffset = cyl * 0.085;
  float ribBevel = smoothstep(0.0, 0.08, localX) * smoothstep(1.0, 0.90, localX);
  float ribEdgeHighlight = pow(1.0 - abs(cyl), 5.0) * 0.14 + pow(max(0.0, -cyl), 3.0) * 0.14;

  // Sweeping background light bands behind the fluted glass pillars (warm bronze + cool silver + deep obsidian)
  float sweep = t * 0.65;
  vec2 sampleUv = vec2(uv.x + refractOffset - colIdx * 0.025, uv.y);
  float beam1 = exp(-pow((sampleUv.x - fract(sweep * 0.36 + 0.12)) * 4.2, 2.0));
  float beam2 = exp(-pow((sampleUv.x - fract(sweep * 0.36 + 0.58)) * 3.6, 2.0));
  float diag = smoothstep(0.12, 0.88, sin(sampleUv.x * 5.4 + sampleUv.y * 2.6 - sweep * 1.55) * 0.5 + 0.5);

  vec3 darkGlass = vec3(0.045, 0.048, 0.060);
  vec3 midSilver = vec3(0.36, 0.38, 0.44);
  vec3 warmAmber = vec3(0.74, 0.48, 0.26);

  vec3 base = mix(darkGlass, midSilver, diag * 0.62 + beam2 * 0.36);
  // Warm amber/bronze crown refraction flare
  float topWarm = smoothstep(0.32, 1.0, sampleUv.y) * (beam1 * 0.90 + smoothstep(0.45, 0.02, sampleUv.x) * 0.55);
  base = mix(base, warmAmber, clamp(topWarm, 0.0, 0.76));

  // Distinct per-pillar brightness & vertical pulse wave
  float pillarPulse = sin(colIdx * 1.45 - sweep * 2.4) * 0.5 + 0.5;
  float stepTone = (hash(vec2(colIdx, 3.0)) - 0.5) * 0.09 + (pillarPulse - 0.45) * 0.14;
  base += vec3(stepTone);
  base *= (0.74 + 0.26 * ribBevel);
  base += vec3(ribEdgeHighlight);

  // Subtle chromatic dispersion near the horizontal ends
  float edgeDisp = smoothstep(0.22, 0.02, uv.x) + smoothstep(0.78, 0.98, uv.x);
  base.r += edgeDisp * 0.08 * max(0.0, cyl);
  base.b += edgeDisp * 0.08 * max(0.0, -cyl);

  return clamp(base, 0.0, 1.0);
}

// 3. PLANNING — Dual-fluid cobalt/cyan left & crimson/scarlet right liquid plasma
vec3 evalPlanning(vec2 uv, float t, float lvl) {
  float flow = t * 0.85;
  // Organic undulating S-curve plasma seam near center
  float wave = sin(uv.y * 5.2 - flow * 1.7) * 0.08
             + (fbm(vec2(uv.y * 3.0 + flow * 0.45, flow * 0.3)) - 0.5) * 0.14;
  float seam = 0.46 + wave + (lvl - 0.2) * 0.04;

  // Left: rich royal blue -> electric sky cyan
  vec3 royalBlue = vec3(0.07, 0.24, 0.88);
  vec3 skyCyan   = vec3(0.03, 0.72, 0.92);
  float leftGrad = smoothstep(0.0, 0.52, uv.x + sin(uv.y * 3.0 + flow) * 0.06);
  vec3 leftCol = mix(royalBlue, skyCyan, leftGrad);

  // Right: bright scarlet -> deep crimson
  vec3 scarlet = vec3(0.92, 0.20, 0.14);
  vec3 crimson = vec3(0.76, 0.08, 0.09);
  float rightGrad = smoothstep(0.45, 0.98, uv.x - cos(uv.y * 2.5 - flow) * 0.05);
  vec3 rightCol = mix(scarlet, crimson, rightGrad);

  // Soft lavender/coral mixing zone along the undulating boundary
  float mixMask = smoothstep(seam - 0.085, seam + 0.085, uv.x);
  float boundaryGlow = exp(-pow((uv.x - seam) * 14.0, 2.0));
  vec3 plasma = mix(leftCol, rightCol, mixMask);
  plasma += vec3(0.28, 0.12, 0.32) * boundaryGlow;

  // Fade top & side edges cleanly into deep obsidian so notch/corners stay #000 and text stays legible
  float bottomMask = smoothstep(0.94, 0.14, uv.y);
  float edgeX = smoothstep(0.0, 0.12, uv.x) * smoothstep(1.0, 0.88, uv.x);
  float strength = clamp((0.38 + bottomMask * 0.62) * (0.45 + 0.55 * edgeX), 0.0, 1.0);
  vec3 obsidian = vec3(0.015, 0.016, 0.028);
  return mix(obsidian, plasma, strength * 0.82);
}

// 4. LISTENING / READY / RESPONDING — Reactive obsidian-glass liquid aura
vec3 evalListening(vec2 uv, float t, float lvl, float pitch, bool responding) {
  vec3 bg = vec3(0.025, 0.028, 0.055);
  float amp = 0.22 + lvl * 0.52;
  float freq = 2.6 + pitch * 3.2;
  float crest = amp + sin(uv.x * freq * 2.2 - t * 2.6) * (0.04 + lvl * 0.09)
              + (fbm(vec2(uv.x * 3.0 + t * 0.6, t * 0.4)) - 0.5) * 0.08;
  float mask = smoothstep(crest + 0.18, crest - 0.16, uv.y);

  vec3 c1 = responding ? vec3(0.18, 0.62, 0.92) : vec3(0.16, 0.45, 0.98);
  vec3 c2 = responding ? vec3(0.38, 0.85, 0.78) : vec3(0.14, 0.84, 0.86);
  vec3 c3 = responding ? vec3(0.68, 0.38, 0.95) : vec3(0.62, 0.32, 0.95);

  float sx = clamp(uv.x + sin(t * 0.7) * 0.08, 0.0, 1.0);
  vec3 aura = sx < 0.5 ? mix(c1, c2, sx * 2.0) : mix(c2, c3, (sx - 0.5) * 2.0);
  vec3 col = mix(bg, aura, mask * (0.48 + lvl * 0.48));
  float bottomGlow = smoothstep(0.30, 0.0, uv.y) * (0.14 + lvl * 0.22);
  col += aura * bottomGlow;
  return col;
}

vec3 evalStateColor(int st, vec2 uv, float t, float lvl, float pitch) {
  if (st == 2) return evalThinking(uv, t, lvl);
  if (st == 3) return evalSearching(uv, t);
  if (st == 4) return evalPlanning(uv, t, lvl);
  if (st == 5) return evalListening(uv, t, max(lvl, 0.25), pitch, true);
  if (st == 6) {
    // Done: calm luminous silver-teal glass
    return mix(vec3(0.05, 0.07, 0.10), vec3(0.18, 0.36, 0.38), smoothstep(0.85, 0.0, uv.y));
  }
  if (st == 7) {
    // Error: muted warm crimson obsidian
    return mix(vec3(0.09, 0.03, 0.04), vec3(0.34, 0.10, 0.12), smoothstep(0.8, 0.0, uv.y));
  }
  // 0: ready, 1: listening
  return evalListening(uv, t, lvl, pitch, false);
}

void main() {
  vec2 uv = v_uv;
  float t = u_time;

  vec3 prevCol = evalStateColor(u_prevState, uv, t, u_level, u_pitch);
  vec3 curCol  = evalStateColor(u_state, uv, t, u_level, u_pitch);
  float mixT = smoothstep(0.0, 1.0, clamp(u_transition, 0.0, 1.0));
  vec3 col = mix(prevCol, curCol, mixT);

  // Optical 3D glass capsule shading (matching top & bottom curved specular highlights in video)
  float topArc = exp(-pow((1.0 - uv.y) * 16.0, 2.0)) * 0.44;
  float bottomRim = exp(-pow(uv.y * 14.0, 2.0)) * 0.36;
  float centerDepth = 1.0 - 0.10 * pow(abs(uv.y - 0.5) * 2.0, 2.0);
  col *= centerDepth;
  if (u_notch > 0.5) {
    // Full-pill animation matches rounded Dynamic Island identically while softly blending ear seam
    float topHairline = smoothstep(0.95, 1.0, uv.y) * 0.18;
    col = mix(col, vec3(0.02), topHairline);
    col += vec3(bottomRim);
    float sideGlow = (exp(-pow(uv.x * 26.0, 2.0)) + exp(-pow((1.0 - uv.x) * 26.0, 2.0))) * 0.16;
    col += vec3(sideGlow);
  } else {
    col += vec3(topArc + bottomRim);
    // Curved glass side edge Fresnel highlight (floating pill only)
    float sideGlow = (exp(-pow(uv.x * 26.0, 2.0)) + exp(-pow((1.0 - uv.x) * 26.0, 2.0))) * 0.20;
    col += vec3(sideGlow);
    // Subtle top glossy lens reflection strip
    float lensSheen = smoothstep(0.84, 0.96, uv.y) * (1.0 - smoothstep(0.96, 1.0, uv.y)) * 0.12;
    col += vec3(lensSheen);
  }

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

const STATE_MAP = {
  ready: 0,
  listening: 1,
  transcribing: 1,
  thinking: 2,
  searching: 3,
  reading: 3,
  planning: 4,
  executing: 4,
  responding: 5,
  done: 6,
  error: 7,
};

export class SiriFluidShader {
  constructor(canvas) {
    this.canvas = canvas;
    this.gl = canvas.getContext('webgl', { alpha: false, antialias: true, preserveDrawingBuffer: false });
    this.ctx2d = this.gl ? null : canvas.getContext('2d');
    this.program = null;
    this.state = 0;
    this.prevState = 0;
    this.transition = 1.0;
    this.transitionStart = 0;
    this.level = 0.0;
    this.targetLevel = 0.0;
    this.pitch = 0.45;
    this.notch = 0.0;
    this.startTime = performance.now();
    this.animId = null;
    this.isPaused = false;
    this.lastEarSyncMs = 0;
    this.lastDrawMs = 0;
    this.motionQuery = typeof window !== 'undefined' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    this.onMotionChange = () => {
      this.lastDrawMs = 0;
      this.startLoop();
    };
    this.motionQuery?.addEventListener('change', this.onMotionChange);
    this.resizeObserver = new ResizeObserver(() => this.startLoop());
    this.resizeObserver.observe(canvas);
    this._onVisibility = () => {
      if (document.hidden) {
        if (this.animId) {
          cancelAnimationFrame(this.animId);
          this.animId = null;
        }
      } else if (!this.isPaused && this.canvas?.isConnected) {
        this.startLoop();
      }
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this._onVisibility);
    }

    if (this.gl) {
      this.initGL();
    }
    this.startLoop();
  }

  initGL() {
    const gl = this.gl;
    const createShader = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        console.warn('[SiriFluidShader]', gl.getShaderInfoLog(s));
      }
      return s;
    };

    const vs = createShader(gl.VERTEX_SHADER, VERTEX_SRC);
    const fs = createShader(gl.FRAGMENT_SHADER, FRAGMENT_SRC);
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.useProgram(prog);
    this.program = prog;

    const buf = gl.createBuffer();
    this.buffer = buf;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
      -1, -1, 1, -1, -1, 1,
      -1, 1, 1, -1, 1, 1
    ]), gl.STATIC_DRAW);

    const aPos = gl.getAttribLocation(prog, 'a_pos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    this.uTime = gl.getUniformLocation(prog, 'u_time');
    this.uLevel = gl.getUniformLocation(prog, 'u_level');
    this.uPitch = gl.getUniformLocation(prog, 'u_pitch');
    this.uState = gl.getUniformLocation(prog, 'u_state');
    this.uPrevState = gl.getUniformLocation(prog, 'u_prevState');
    this.uTransition = gl.getUniformLocation(prog, 'u_transition');
    this.uResolution = gl.getUniformLocation(prog, 'u_resolution');
    this.uNotch = gl.getUniformLocation(prog, 'u_notch');
  }

  setState(stateName) {
    const next = STATE_MAP[stateName] ?? 0;
    if (next === this.state) return;
    this.prevState = this.state;
    this.state = next;
    this.transition = 0.0;
    this.transitionStart = performance.now();
    if (!this.isPaused && !this.animId && this.canvas?.isConnected) {
      this.startLoop();
    }
  }

  setPhase(phase) {
    this.setState(phase);
  }

  setNotch(attached) {
    this.notch = attached ? 1.0 : 0.0;
  }

  setAudio(metrics) {
    const rms = typeof metrics === 'number' ? metrics : (metrics?.rms ?? 0);
    this.targetLevel = Math.max(0.0, Math.min(1.0, Number(rms) || 0));
    if (metrics && typeof metrics === 'object' && metrics.pitch != null) {
      this.pitch = Math.max(0.0, Math.min(1.0, Number(metrics.pitch) || 0.45));
    }
    if (this.targetLevel > 0.01 && !this.motionQuery?.matches &&
        document.documentElement.dataset.reduceMotion !== 'true' &&
        !this.isPaused && !this.animId && this.canvas?.isConnected) {
      this.startLoop();
    }
  }

  setLevel(val) {
    this.setAudio(val);
  }

  draw2DFallback(nowSec) {
    const ctx = this.ctx2d;
    if (!ctx) return;
    const { width, height } = this.canvas;
    const grad = ctx.createLinearGradient(0, 0, width, height);
    if (this.state === 2) {
      grad.addColorStop(0, '#070216');
      grad.addColorStop(0.55, '#4c7278');
      grad.addColorStop(1, '#a834ec');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
    } else if (this.state === 3) {
      grad.addColorStop(0, '#101218');
      grad.addColorStop(0.5, '#3b3c46');
      grad.addColorStop(1, '#12131a');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
      const cols = 7;
      const colW = width / cols;
      for (let i = 0; i < cols; i++) {
        const wave = Math.sin(nowSec * 2.2 - i * 1.1) * 0.5 + 0.5;
        const pGrad = ctx.createLinearGradient(i * colW, 0, (i + 1) * colW, 0);
        pGrad.addColorStop(0, 'rgba(0,0,0,0.32)');
        pGrad.addColorStop(0.35, `rgba(210,165,120,${0.12 + wave * 0.20})`);
        pGrad.addColorStop(0.6, `rgba(220,230,248,${0.18 + wave * 0.24})`);
        pGrad.addColorStop(1, 'rgba(0,0,0,0.28)');
        ctx.fillStyle = pGrad;
        ctx.fillRect(i * colW, 0, colW, height);
      }
    } else if (this.state === 4) {
      grad.addColorStop(0, '#1242e0');
      grad.addColorStop(0.45, '#0eb6e6');
      grad.addColorStop(0.65, '#de2222');
      grad.addColorStop(1, '#b81216');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
    } else {
      grad.addColorStop(0, '#060818');
      grad.addColorStop(0.5, '#1954d6');
      grad.addColorStop(1, '#7c3aed');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
    }
    const pulse = 0.12 + Math.sin(nowSec * 2) * 0.04;
    ctx.fillStyle = `rgba(255,255,255,${pulse})`;
    ctx.fillRect(0, 0, width, 2);
  }

  startLoop() {
    if (this.animId) return;
    const render = () => {
      if (this.isPaused || !this.canvas.isConnected || (typeof document !== 'undefined' && document.hidden)) {
        this.animId = null;
        return;
      }
      const reduced = this.motionQuery?.matches || document.documentElement?.dataset?.reduceMotion === 'true';
      const nowMs = performance.now();
      const staticState = this.state === 0 || this.state === 6 || this.state === 7;
      const minInterval = reduced ? 120 : 33; // ~30fps cap keeps GPU light while fluid
      if (this.lastDrawMs && (nowMs - this.lastDrawMs) < minInterval) {
        this.animId = requestAnimationFrame(render);
        return;
      }
      this.lastDrawMs = nowMs;
      const nowSec = reduced ? 0.5 : (nowMs - this.startTime) * 0.001;

      this.level = reduced ? 0 : this.level + (this.targetLevel - this.level) * 0.28;
      if (this.transition < 1.0) {
        this.transition = reduced ? 1.0 : Math.min(1.0, (nowMs - this.transitionStart) / 360);
      }

      if (this.gl && this.program) {
        const gl = this.gl;
        const cw = this.canvas.clientWidth || this.canvas.width || 380;
        const ch = this.canvas.clientHeight || this.canvas.height || 60;
        const dpr = Math.min(window.devicePixelRatio || 1, 1.25);
        const tw = Math.max(1, Math.round(cw * dpr));
        const th = Math.max(1, Math.round(ch * dpr));
        if (this.canvas.width !== tw || this.canvas.height !== th) {
          this.canvas.width = tw;
          this.canvas.height = th;
          gl.viewport(0, 0, tw, th);
        }
        gl.uniform1f(this.uTime, nowSec);
        gl.uniform1f(this.uLevel, this.level);
        gl.uniform1f(this.uPitch, reduced ? 0.5 : this.pitch);
        gl.uniform1i(this.uState, this.state);
        gl.uniform1i(this.uPrevState, this.prevState);
        gl.uniform1f(this.uTransition, this.transition);
        gl.uniform2f(this.uResolution, tw, th);
        gl.uniform1f(this.uNotch, this.notch);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
      } else {
        this.draw2DFallback(nowSec);
      }

      if (this.notch > 0.5 && (nowMs - this.lastEarSyncMs) > 90) {
        this.lastEarSyncMs = nowMs;
        this.syncNotchEars(nowSec);
      }

      // Stop GPU loop completely when settled in static states (ready / done / error)
      if (reduced || (staticState && this.transition >= 1.0 && this.level < 0.01 && this.targetLevel < 0.01)) {
        this.animId = null;
        return;
      }
      this.animId = requestAnimationFrame(render);
    };
    this.animId = requestAnimationFrame(render);
  }

  syncNotchEars(nowSec) {
    const wrapper = typeof document !== 'undefined' ? document.getElementById('shell-wrapper') : null;
    if (!wrapper) return;
    let leftCol = '#060710';
    let rightCol = '#060710';
    if (this.state === 2) {
      // thinking: indigo-black upper-left transitioning smoothly with subtle warm/violet lower kiss
      leftCol = 'linear-gradient(180deg, #060314 0%, #3b260b 100%)';
      rightCol = 'linear-gradient(180deg, #060314 0%, #3a1268 100%)';
    } else if (this.state === 3) {
      // searching: syncs warm bronze & silver sweep with fluted vertical glass pillars
      const sweep = nowSec * 0.65;
      const pL = Math.round(32 + (Math.sin(sweep * 2.2) * 0.5 + 0.5) * 44);
      const pR = Math.round(28 + (Math.cos(sweep * 1.9) * 0.5 + 0.5) * 40);
      leftCol = `linear-gradient(180deg, rgb(${pL + 28}, ${pL + 10}, ${pL - 6}) 0%, rgb(${pL}, ${pL}, ${pL + 10}) 100%)`;
      rightCol = `linear-gradient(180deg, rgb(${pR}, ${pR + 2}, ${pR + 14}) 0%, rgb(${pR + 18}, ${pR + 18}, ${pR + 26}) 100%)`;
    } else if (this.state === 4) {
      // planning: royal cobalt left ear + crimson scarlet right ear
      leftCol = 'linear-gradient(180deg, #0b1852 0%, #1032b8 100%)';
      rightCol = 'linear-gradient(180deg, #4b0b0d 0%, #a51417 100%)';
    } else if (this.state === 1 || this.state === 5) {
      const pulse = Math.round(18 + (this.level * 30));
      leftCol = `rgb(${pulse}, ${pulse + 20}, ${pulse + 65})`;
      rightCol = `rgb(${pulse + 32}, ${pulse + 12}, ${pulse + 68})`;
    }
    wrapper.style.setProperty('--notch-ear-left-bg', leftCol);
    wrapper.style.setProperty('--notch-ear-right-bg', rightCol);
  }

  pause() {
    this.isPaused = true;
    if (this.animId) {
      cancelAnimationFrame(this.animId);
      this.animId = null;
    }
  }

  resume() {
    if (!this.isPaused) return;
    this.isPaused = false;
    this.startLoop();
  }

  destroy() {
    this.pause();
    this.motionQuery?.removeEventListener('change', this.onMotionChange);
    this.resizeObserver.disconnect();
    if (typeof document !== 'undefined' && this._onVisibility) {
      document.removeEventListener('visibilitychange', this._onVisibility);
      this._onVisibility = null;
    }
    if (this.gl) {
      try {
        if (this.program) this.gl.deleteProgram(this.program);
        if (this.buffer) this.gl.deleteBuffer(this.buffer);
        this.gl.getExtension('WEBGL_lose_context')?.loseContext();
      } catch {}
    }
    this.program = null;
    this.buffer = null;
    this.gl = null;
    if (this.canvas) {
      this.canvas.width = 1;
      this.canvas.height = 1;
    }
  }
}
