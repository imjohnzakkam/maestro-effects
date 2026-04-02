import { clamp, ease, seededRandom } from './utils.js';

export interface TransformState {
  x: number;
  y: number;
  rotation: number;
  opacity: number;
  scale: number;
}

export interface ScrollOrganizerOptions {
  elements: HTMLElement[];
  getScatteredState?: (el: HTMLElement, index: number) => TransformState;
  getOrganizedState?: (el: HTMLElement, index: number) => TransformState;
  progress?: number;
  staggerFactor?: number;
  easing?: (t: number) => number;
}

function defaultScatteredState(_el: HTMLElement, index: number): TransformState {
  const rng = seededRandom(index * 7 + 31);
  return {
    x: (rng() - 0.5) * 600,
    y: (rng() - 0.5) * 400,
    rotation: (rng() - 0.5) * 30, // −15° to +15°
    opacity: rng() * 0.4 + 0.3,   // 0.3 to 0.7
    scale: rng() * 0.3 + 0.8,     // 0.8 to 1.1
  };
}

function defaultOrganizedState(_el: HTMLElement, _index: number): TransformState {
  return { x: 0, y: 0, rotation: 0, opacity: 1, scale: 1 };
}

function lerpState(a: TransformState, b: TransformState, t: number): TransformState {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    rotation: a.rotation + (b.rotation - a.rotation) * t,
    opacity: a.opacity + (b.opacity - a.opacity) * t,
    scale: a.scale + (b.scale - a.scale) * t,
  };
}

export function createScrollOrganizer(options: ScrollOrganizerOptions): () => void {
  const {
    elements,
    getScatteredState = defaultScatteredState,
    getOrganizedState = defaultOrganizedState,
    staggerFactor = 0.05,
    easing = ease.outCubic,
  } = options;

  let currentProgress = options.progress ?? 0;
  let disposed = false;

  const scatteredStates = elements.map((el, i) => getScatteredState(el, i));
  const organizedStates = elements.map((el, i) => getOrganizedState(el, i));

  function applyTransforms(): void {
    if (disposed) return;

    const count = elements.length;
    for (let i = 0; i < count; i++) {
      const el = elements[i]!;
      const offset = i * staggerFactor;
      const maxRange = 1 - offset;
      const localT = clamp((currentProgress - offset) / maxRange, 0, 1);

      // Last 20% of local progress uses stronger ease-out for snap-into-place
      let easedT: number;
      if (localT > 0.8) {
        const snapT = (localT - 0.8) / 0.2;
        const baseEased = easing(0.8);
        easedT = baseEased + (1 - baseEased) * ease.outQuart(snapT);
      } else {
        easedT = easing(localT);
      }

      const state = lerpState(scatteredStates[i]!, organizedStates[i]!, easedT);

      el.style.transform = `translate(${state.x}px, ${state.y}px) rotate(${state.rotation}deg) scale(${state.scale})`;
      el.style.opacity = String(state.opacity);
    }
  }

  applyTransforms();

  const setProgress = (value: number): void => {
    currentProgress = clamp(value, 0, 1);
    applyTransforms();
  };

  const cleanup = (): void => {
    if (disposed) return;
    disposed = true;
    for (const el of elements) {
      el.style.transform = '';
      el.style.opacity = '';
    }
  };

  (cleanup as ReturnType<typeof createScrollOrganizer> & { setProgress: typeof setProgress }).setProgress = setProgress;

  return cleanup;
}
