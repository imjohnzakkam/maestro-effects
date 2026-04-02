import { lerp, clamp, noise2D } from './utils.js';

export interface WaveformOptions {
  canvas: HTMLCanvasElement;
  mode?: 'idle' | 'active' | 'listening';
  colorFn?: (amplitude: number, x: number) => string;
  amplitude?: number;
  frequency?: number;
  noiseScale?: number;
  parallaxStrength?: number;
  reactToAudio?: MediaStream | null;
  barWidth?: number;
  barGap?: number;
  fadeEdges?: boolean;
}

const BASELINE = '#92400E';
const MID_PEAK = '#D97706';
const FULL_PEAK = '#F59E0B';

function defaultColorFn(amp: number, _x: number): string {
  if (amp < 0.5) {
    const t = amp / 0.5;
    return lerpColor(BASELINE, MID_PEAK, t);
  }
  const t = (amp - 0.5) / 0.5;
  return lerpColor(MID_PEAK, FULL_PEAK, t);
}

function hexToRgb(hex: string): [number, number, number] {
  const v = parseInt(hex.slice(1), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

function lerpColor(a: string, b: string, t: number): string {
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  const r = Math.round(lerp(r1, r2, t));
  const g = Math.round(lerp(g1, g2, t));
  const bl = Math.round(lerp(b1, b2, t));
  return `rgb(${r},${g},${bl})`;
}

export function createWaveformVisualizer(options: WaveformOptions): () => void {
  const {
    canvas,
    colorFn = defaultColorFn,
    amplitude: baseAmplitude = 0.6,
    frequency = 0.02,
    noiseScale = 1.0,
    parallaxStrength = 6,
    reactToAudio = null,
    barWidth = 3,
    barGap = 1,
    fadeEdges = true,
  } = options;

  let mode: 'idle' | 'active' | 'listening' = options.mode ?? 'idle';
  let animId = 0;
  let disposed = false;
  let mouseX = 0.5;

  const ctx = canvas.getContext('2d')!;
  let audioCtx: AudioContext | null = null;
  let analyser: AnalyserNode | null = null;
  let audioData: Uint8Array<ArrayBuffer> | null = null;

  if (reactToAudio) {
    audioCtx = new AudioContext();
    analyser = audioCtx.createAnalyser();
    analyser.fftSize = 256;
    const source = audioCtx.createMediaStreamSource(reactToAudio);
    source.connect(analyser);
    audioData = new Uint8Array(analyser.frequencyBinCount) as Uint8Array<ArrayBuffer>;
  }

  function handleMouseMove(e: MouseEvent): void {
    const rect = canvas.getBoundingClientRect();
    mouseX = clamp((e.clientX - rect.left) / rect.width, 0, 1);
  }
  canvas.addEventListener('mousemove', handleMouseMove);

  function resizeCanvas(): void {
    const dpr = Math.min(window.devicePixelRatio, 2);
    const rect = canvas.getBoundingClientRect();
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    ctx.scale(dpr, dpr);
  }

  const ro = new ResizeObserver(resizeCanvas);
  ro.observe(canvas);
  resizeCanvas();

  const startTime = performance.now();

  function render(): void {
    if (disposed) return;

    const elapsed = (performance.now() - startTime) / 1000;
    const rect = canvas.getBoundingClientRect();
    const w = rect.width;
    const h = rect.height;

    ctx.clearRect(0, 0, w, h);

    const modeMultiplier = mode === 'active' ? 2.5 : mode === 'listening' ? 0.3 : 1.0;
    const modeNoise = mode === 'active' ? noiseScale * 2 : noiseScale;

    // 4-second breathing cycle
    const breathe = Math.sin(elapsed * Math.PI * 0.5) * 0.3 + 0.7;
    const amp = baseAmplitude * modeMultiplier * breathe;

    const step = barWidth + barGap;
    const barCount = Math.ceil(w / step);
    const parallaxOffset = (mouseX - 0.5) * parallaxStrength;

    if (analyser && audioData) {
      analyser.getByteFrequencyData(audioData);
    }

    for (let i = 0; i < barCount; i++) {
      const x = i * step + parallaxOffset;
      const nx = i / barCount;

      let barAmp: number;

      if (audioData && analyser && mode === 'active') {
        const audioIndex = Math.floor(nx * audioData.length);
        barAmp = (audioData[audioIndex] ?? 0) / 255;
      } else {
        const sine = Math.sin(nx * Math.PI * 8 + elapsed * 2) * 0.5 + 0.5;
        const perlin = (noise2D(nx * 10 * frequency * 100, elapsed * 0.8) + 1) * 0.5;
        barAmp = lerp(sine, perlin, clamp(modeNoise, 0, 1));
      }

      barAmp *= amp;

      if (mode === 'listening') {
        const centerPull = 1 - Math.abs(nx - 0.5) * 2;
        barAmp *= centerPull;
      }

      let edgeFade = 1;
      if (fadeEdges) {
        const edgeDist = Math.min(nx, 1 - nx);
        edgeFade = clamp(edgeDist / 0.15, 0, 1);
      }

      const barHeight = barAmp * h * 0.4 * edgeFade;
      const cy = h / 2;

      const color = colorFn(barAmp, nx);
      ctx.fillStyle = color;
      ctx.globalAlpha = edgeFade;
      ctx.fillRect(x, cy - barHeight, barWidth, barHeight * 2);
      ctx.globalAlpha = 1;
    }

    animId = requestAnimationFrame(render);
  }

  animId = requestAnimationFrame(render);

  const cleanup = (): void => {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(animId);
    canvas.removeEventListener('mousemove', handleMouseMove);
    ro.disconnect();
    if (audioCtx) {
      audioCtx.close().catch(() => {});
    }
  };

  // Expose setMode on the cleanup function for runtime mode changes
  (cleanup as ReturnType<typeof createWaveformVisualizer> & { setMode: (m: typeof mode) => void }).setMode = (m: typeof mode) => {
    mode = m;
  };

  return cleanup;
}
