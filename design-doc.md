# maestro-effects

**Design Document · v1.0 · April 2026**

*A zero-dependency TypeScript canvas & SVG effects library for the Maestro landing page.*

`npm i maestro-effects`

---

## 1. Philosophy

Every visual effect in Maestro exists to reinforce a single idea: AI that strengthens the human mind, not replaces it. The effects are warm, measured, and organic. Nothing flashes, pulses aggressively, or screams for attention. Animations breathe. Transitions feel like understanding forming. The visual language is late-night-study-session, not trading-floor-dashboard.

**Design principles that govern every effect:**

- **Warm over cold.** Amber/gold palette, no neon blues or cyans. Colors feel like lamplight, not screen glow.
- **Structured over chaotic.** Effects resolve toward order. Noise settles. Fragments organize. This is the visual metaphor for learning.
- **Measured rhythm.** No effect exceeds 1.2s duration. Easing is ease-out for entrances, ease-in for exits. Spring physics for organic motion.
- **Composable.** Every effect is driven by external progress values (0–1). They don't own scroll listeners or timers. You feed them state; they render. This makes them testable, debuggable, and framework-agnostic.
- **Cleanup-first.** Every `create` function returns a cleanup function. No leaked listeners, no orphaned animation frames.

---

## 2. Architecture

The library exports five effect constructors and one utility module. All are tree-shakeable ESM exports. The total bundle is targeted at under 8KB gzipped with zero external dependencies.

| Export | Type | Target | Purpose |
|---|---|---|---|
| `createWaveformVisualizer` | Canvas 2D | Hero, CTA panels | Signature voice/breathing animation |
| `createScrollOrganizer` | DOM transforms | Panels 2→3 | Chaos-to-structure transition |
| `createMindMapDrawer` | Canvas + SVG hybrid | Panel 4 (demo) | Real-time knowledge graph drawing |
| `createHorizontalScroll` | DOM + rAF | Page wrapper | Vertical-to-horizontal scroll engine |
| `createAnnotationHighlight` | SVG overlay | Text elements | Hand-drawn underline/circle effects |
| `lerp / clamp / ease` | Utility | Internal + public | Math helpers for interpolation |

### 2.1 Shared Contract

All constructors follow the same pattern:

```ts
const cleanup = createEffect(options: EffectOptions): () => void
```

Options objects are fully typed with sensible defaults. The cleanup function stops all `requestAnimationFrame` loops, removes all event listeners, and disposes any canvas contexts. Calling cleanup twice is a no-op.

---

## 3. Effect Specifications

### 3.1 createWaveformVisualizer

The signature Maestro effect. A canvas-based waveform that represents the AI tutor's voice. In idle state, it breathes with gentle sine oscillations. In active state, it responds dynamically to audio input or programmatic triggers. In listening state, it contracts to small, receptive ripples.

#### Options

| Option | Type | Default | Description |
|---|---|---|---|
| `canvas` | `HTMLCanvasElement` | required | Target canvas element |
| `mode` | `'idle' \| 'active' \| 'listening'` | `'idle'` | Current voice state |
| `colorFn` | `(amp, x) => string` | amber gradient | Per-bar color function. Receives amplitude (0–1) and normalized x position (0–1). |
| `amplitude` | `number` | `0.6` | Base wave amplitude multiplier |
| `frequency` | `number` | `0.02` | Noise frequency. Lower = smoother waves. |
| `noiseScale` | `number` | `1.0` | Perlin noise contribution. 0 = pure sine, 1 = fully organic. |
| `parallaxStrength` | `number` | `6` | Mouse parallax intensity in pixels |
| `reactToAudio` | `MediaStream \| null` | `null` | Live audio stream to drive visualization via AnalyserNode |
| `barWidth` | `number` | `3` | Width of each waveform bar in pixels |
| `barGap` | `number` | `1` | Gap between bars in pixels |
| `fadeEdges` | `boolean` | `true` | Fade bars to transparent at canvas edges |

#### Visual Behavior

- **Idle:** Gentle sine wave modulated by Perlin noise. Amplitude oscillates on a 4-second breathing cycle. Color gradient: deep amber at baseline fading to warm gold at peaks. Subtle mouse parallax shifts the entire waveform.
- **Active:** Amplitude increases 2.5×. Noise contribution doubles for more organic movement. If `reactToAudio` is set, frequency data from the AnalyserNode drives bar heights directly. Color shifts toward brighter gold at high amplitude.
- **Listening:** Amplitude drops to 0.3×. Bars contract toward center. Color desaturates slightly. The visual impression is Maestro waiting, receptive, quiet.

#### Color Palette (Default)

| Component | Hex | Usage |
|---|---|---|
| Baseline | `#92400E` | Bar color at zero amplitude |
| Mid-peak | `#D97706` | Bar color at 50% amplitude |
| Full peak | `#F59E0B` | Bar color at 100% amplitude |
| Background | transparent | Canvas background (inherits page) |

---

### 3.2 createScrollOrganizer

The chaos-to-structure animation. Takes a set of DOM elements and interpolates between a scattered state and an organized state based on a progress value. This is the core visual metaphor for learning: fragments of knowledge settling into structure.

#### Options

| Option | Type | Default | Description |
|---|---|---|---|
| `elements` | `HTMLElement[]` | required | Array of elements to animate |
| `getScatteredState` | `(el, i) => TransformState` | viewport-random | Returns `{x, y, rotation, opacity, scale}` for chaotic state |
| `getOrganizedState` | `(el, i) => TransformState` | grid layout | Returns transform state for final clean position |
| `progress` | `number` | `0` | Animation progress: 0 (scattered) to 1 (organized) |
| `staggerFactor` | `number` | `0.05` | Per-element timing offset as fraction of total progress |
| `easing` | `(t: number) => number` | easeOutCubic | Easing function applied to progress |

#### Behavior Details

The effect does not own a scroll listener. You call `effect.setProgress(value)` on every frame, typically driven by `createHorizontalScroll`'s `onProgress` callback. This keeps the effect purely reactive and composable.

Stagger works by offsetting each element's effective progress. Element 0 starts moving at progress 0. Element N starts at progress `(N × staggerFactor)`. All elements have finished by progress 1.0. The last 20% of each element's local progress uses a stronger ease-out curve for a satisfying snap-into-place feel.

The scattered state defaults use viewport-relative randomization: elements are distributed randomly within the container bounds with rotations between −15° and +15°, opacity between 0.3 and 0.7, and scale between 0.8 and 1.1. Seeds are deterministic per element index so the scatter looks the same across page loads.

---

### 3.3 createMindMapDrawer

Programmatically draws a node graph on a canvas/SVG hybrid layer. Nodes appear sequentially with fade+scale entrance. Connections animate as bezier strokes. The layout uses a seeded force-directed algorithm for organic but deterministic positioning.

#### Options

| Option | Type | Default | Description |
|---|---|---|---|
| `container` | `HTMLElement` | required | Parent element for the hybrid canvas + SVG layer |
| `nodes` | `NodeDef[]` | required | `{id, label, parentId?, type?, color?}` |
| `drawSpeed` | `number` | `600` | Milliseconds per node appearance |
| `connectionStyle` | `'bezier' \| 'straight' \| 'stepped'` | `'bezier'` | How connections between nodes are drawn |
| `colorScheme` | `ColorScheme` | warm defaults | `{node, connection, label, glow}` |
| `onNodeDrawn` | `(nodeId) => void` | no-op | Callback fired when a node finishes drawing |
| `interactive` | `boolean` | `false` | Whether nodes respond to hover/click |
| `glowIntensity` | `number` | `0.4` | Canvas glow effect behind nodes (0 = none) |

#### Rendering Architecture

Nodes and text labels are rendered as SVG elements for crispness, accessibility, and easy event handling. Connections and ambient effects (glow halos, particle trails along edges) are rendered on an underlying canvas for performance. The SVG layer is absolutely positioned over the canvas. Both layers resize responsively via a shared ResizeObserver.

#### Animation Sequence

1. Root node appears at center with `scale(0.6) → scale(1.0)` + `opacity(0) → opacity(1)` over 400ms.
2. After `drawSpeed` ms, the first child node appears. A bezier connection draws itself from root to child using stroke-dashoffset animation (300ms).
3. Subsequent nodes appear in breadth-first order, each staggered by `drawSpeed`. Canvas glow pulses briefly on each new node.
4. Once all nodes are drawn, connections settle and a subtle ambient pulse begins on the root node (breathing glow, 4s cycle).

---

### 3.4 createHorizontalScroll

The structural backbone of the landing page. Converts vertical scroll input into smooth horizontal translation. Handles lerped movement, panel snapping, per-panel progress callbacks, and mobile fallback.

#### Options

| Option | Type | Default | Description |
|---|---|---|---|
| `container` | `HTMLElement` | required | The horizontal scroll wrapper (overflow hidden, display flex) |
| `panels` | `string \| HTMLElement[]` | `'.panel'` | Selector or array identifying each panel |
| `lerp` | `number` | `0.08` | Smoothing factor. 0.05 = buttery, 0.15 = snappy. |
| `snap` | `boolean` | `true` | Snap to panel boundaries when scroll velocity drops below threshold |
| `snapThreshold` | `number` | `0.5` | Velocity threshold (px/frame) below which snap engages |
| `onProgress` | `(panel, localProgress) => void` | no-op | Fires each frame with current panel index and local scroll progress (0–1) |
| `mobileBreakpoint` | `number` | `768` | Below this width, fall back to vertical scroll |
| `keyboard` | `boolean` | `true` | Arrow key navigation between panels |

#### Scroll Mechanics

The container is set to `position: fixed` and translated horizontally via `transform: translateX()`. A hidden spacer div is injected into the DOM with height equal to `(number of panels × viewport width)`, creating a virtual vertical scroll area. The wheel/touch delta drives a target scroll position. Each rAF frame, the actual position lerps toward the target. This produces buttery smooth movement regardless of input device.

#### Fixed Header & Footer

The horizontal scroll container occupies the viewport between the fixed header and footer. The page structure is:

- A fixed header pinned to the top (`z-index: 100`)
- A fixed footer pinned to the bottom (`z-index: 100`)
- The scroll container filling the remaining space

The container's height is calculated as `100vh - header height - footer height` via CSS custom properties that the library sets on mount:

```css
/* Set automatically by createHorizontalScroll via ResizeObserver */
:root {
  --maestro-header-h: 60px;
  --maestro-footer-h: 44px;
}

.scroll-container {
  height: calc(100vh - var(--maestro-header-h) - var(--maestro-footer-h));
}
```

#### Mobile Behavior

Below `mobileBreakpoint`, the library removes the fixed positioning, the hidden spacer, and the transform-based scroll. Panels stack vertically with native scroll. The `onProgress` callback still fires using IntersectionObserver, so downstream effects work without code changes.

---

### 3.5 createAnnotationHighlight

Applies hand-drawn-style SVG annotations (underlines, highlights, circles, brackets) to text elements. Paths use slightly wobbly control points for an organic, human feel. The annotation draws itself with a stroke-dashoffset animation.

#### Options

| Option | Type | Default | Description |
|---|---|---|---|
| `target` | `HTMLElement` | required | The text element to annotate |
| `style` | `'underline' \| 'highlight' \| 'circle' \| 'bracket'` | `'underline'` | Annotation type |
| `color` | `string` | `#D97706` | Stroke/fill color |
| `wobble` | `number` | `0.3` | Path imperfection. 0 = geometric, 1 = very sketchy. |
| `strokeWidth` | `number` | `2.5` | Line thickness in pixels |
| `duration` | `number` | `600` | Draw animation duration in ms |
| `delay` | `number` | `0` | Delay before animation begins |
| `trigger` | `'scroll' \| 'hover' \| 'immediate'` | `'scroll'` | When the annotation draws itself |
| `scrollOffset` | `number` | `0.3` | For scroll trigger: fraction of viewport from bottom where animation fires |

#### Path Generation

Each style generates a different SVG path relative to the target element's bounding box:

- **Underline:** Extends 4px below the text baseline. A single bezier curve with wobble-randomized control points.
- **Highlight:** A filled rectangle at 20% opacity behind the text. Corners are slightly irregular.
- **Circle:** An ellipse with 12px padding around the element. The path has 2–3 visible "pen strokes" for a hand-drawn feel.
- **Bracket:** A curly brace drawn to the left of the text block.

Wobble parameter adds randomized offsets to bezier control points. Offsets are seeded per element so they remain consistent across renders.

---

## 4. Composition Map

This section describes how the five effects wire together on the Maestro landing page. The horizontal scroll engine is the conductor; all other effects are instruments.

| Panel | Effects Active | Trigger |
|---|---|---|
| Panel 1 (Hook) | WaveformVisualizer (idle mode) | Immediate on page load |
| Panel 2 (Problem) | ScrollOrganizer at progress 0 (scattered) | onProgress: panel 1→2 transition |
| Panel 3 (Shift) | ScrollOrganizer resolves to progress 1 (organized) | onProgress: panel 2→3 midpoint |
| Panel 4 (Demo) | MindMapDrawer + WaveformVisualizer (active) | onProgress: panel 4 entry |
| Panel 5 (Craft) | AnnotationHighlight on visual type labels | onProgress: staggered as panel scrolls |
| Panel 6 (Philosophy) | AnnotationHighlight on key phrases | onProgress: per-phrase stagger |
| Panel 7 (Proof) | None (clean, content-focused) | N/A |
| Panel 8 (CTA) | WaveformVisualizer (active, waiting) | onProgress: panel 8 entry |

The `onProgress` callback provides `(panelIndex, localProgress)`. Each effect maps `localProgress` to its own internal progress range. For example, the ScrollOrganizer spans panels 2–3, so it maps panel 2's localProgress 0–1 to effect progress 0–0.5, and panel 3's localProgress 0–1 to effect progress 0.5–1.

---

## 5. Performance Targets

| Metric | Target | Strategy |
|---|---|---|
| Bundle size (gzip) | < 8 KB | Zero dependencies, tree-shakeable ESM, no runtime polyfills |
| First paint | < 100 ms | WaveformVisualizer initializes in first rAF; no WASM or WebGL setup |
| Frame rate | Locked 60fps | All DOM mutations batched in rAF. Canvas operations use offscreen buffers where supported. |
| Memory | < 15 MB canvas | Single shared canvas context for waveform. MindMapDrawer reuses connection path objects. |
| Mobile | Graceful degrade | HorizontalScroll falls to vertical. Canvas effects reduce resolution via devicePixelRatio capping at 2. |

---

## 6. Development & Distribution

- **Language:** TypeScript, strict mode, no `any`.
- **Build:** tsup (ESM + CJS dual output). Type declarations via tsc.
- **Testing:** Vitest for unit tests. Playwright for visual regression (screenshot comparison of canvas output).
- **Package manager:** Bun (primary), npm-compatible.
- **Exports:** Named exports only. No default export. Each effect is independently importable.
- **Browser support:** Modern evergreen browsers. No IE11. ResizeObserver, IntersectionObserver, requestAnimationFrame required.

The library intentionally avoids WebGL, WASM, and heavy animation frameworks. Every effect uses Canvas 2D, SVG, and CSS transforms. This keeps the dependency graph clean and the bundle tiny.