import { clamp, seededRandom } from './utils.js';

export interface AnnotationOptions {
  target: HTMLElement;
  style?: 'underline' | 'highlight' | 'circle' | 'bracket';
  color?: string;
  wobble?: number;
  strokeWidth?: number;
  duration?: number;
  delay?: number;
  trigger?: 'scroll' | 'hover' | 'immediate';
  scrollOffset?: number;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

export function createAnnotationHighlight(options: AnnotationOptions): () => void {
  const {
    target,
    style = 'underline',
    color = '#D97706',
    wobble = 0.3,
    strokeWidth = 2.5,
    duration = 600,
    delay = 0,
    trigger = 'scroll',
    scrollOffset = 0.3,
  } = options;

  let disposed = false;
  let observer: IntersectionObserver | null = null;
  let animated = false;

  // Seed based on element position in DOM for consistency
  const seed = hashString(target.textContent ?? '' + target.offsetLeft);
  const rng = seededRandom(seed);

  // Create SVG overlay
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.style.cssText = 'position:absolute;top:0;left:0;width:100%;height:100%;pointer-events:none;overflow:visible;z-index:1;';
  target.style.position = 'relative';
  target.appendChild(svg);

  function wobbleOffset(): number {
    return (rng() - 0.5) * wobble * 12;
  }

  function getRect(): DOMRect {
    return target.getBoundingClientRect();
  }

  function createPath(): SVGPathElement | SVGEllipseElement | SVGRectElement {
    const rect = getRect();
    const w = rect.width;
    const h = rect.height;

    if (style === 'underline') {
      const path = document.createElementNS(SVG_NS, 'path');
      const y = h + 4;
      const cp1y = y + wobbleOffset();
      const cp2y = y + wobbleOffset();
      const d = `M 0 ${y + wobbleOffset()} Q ${w * 0.3} ${cp1y}, ${w * 0.5} ${y + wobbleOffset()} Q ${w * 0.7} ${cp2y}, ${w} ${y + wobbleOffset()}`;
      path.setAttribute('d', d);
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', color);
      path.setAttribute('stroke-width', String(strokeWidth));
      path.setAttribute('stroke-linecap', 'round');
      return path;
    }

    if (style === 'highlight') {
      const rectEl = document.createElementNS(SVG_NS, 'rect');
      const pad = 2;
      rectEl.setAttribute('x', String(-pad + wobbleOffset() * 0.3));
      rectEl.setAttribute('y', String(-pad + wobbleOffset() * 0.3));
      rectEl.setAttribute('width', String(w + pad * 2 + wobbleOffset() * 0.2));
      rectEl.setAttribute('height', String(h + pad * 2 + wobbleOffset() * 0.2));
      rectEl.setAttribute('rx', String(3 + Math.abs(wobbleOffset() * 0.5)));
      rectEl.setAttribute('fill', color);
      rectEl.setAttribute('opacity', '0.2');
      return rectEl;
    }

    if (style === 'circle') {
      const pad = 12;
      const cx = w / 2;
      const cy = h / 2;
      const rx = w / 2 + pad;
      const ry = h / 2 + pad;

      // Hand-drawn ellipse using multiple strokes
      const path = document.createElementNS(SVG_NS, 'path');
      let d = '';
      for (let stroke = 0; stroke < 2; stroke++) {
        const segments = 8;
        for (let i = 0; i <= segments; i++) {
          const angle = (i / segments) * Math.PI * 2;
          const x = cx + (rx + wobbleOffset()) * Math.cos(angle);
          const y = cy + (ry + wobbleOffset()) * Math.sin(angle);
          d += i === 0 && stroke === 0 ? `M ${x} ${y}` : ` L ${x} ${y}`;
        }
      }
      path.setAttribute('d', d);
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', color);
      path.setAttribute('stroke-width', String(strokeWidth));
      path.setAttribute('stroke-linecap', 'round');
      path.setAttribute('stroke-linejoin', 'round');
      return path;
    }

    // bracket
    const path = document.createElementNS(SVG_NS, 'path');
    const bx = -10;
    const midY = h / 2;
    const d = `M ${bx + 6 + wobbleOffset()} ${wobbleOffset()} Q ${bx + wobbleOffset()} ${wobbleOffset()}, ${bx + wobbleOffset()} ${midY * 0.3} L ${bx + wobbleOffset()} ${midY - 5} Q ${bx - 4 + wobbleOffset()} ${midY}, ${bx + wobbleOffset()} ${midY + 5} L ${bx + wobbleOffset()} ${h * 0.7} Q ${bx + wobbleOffset()} ${h}, ${bx + 6 + wobbleOffset()} ${h + wobbleOffset()}`;
    path.setAttribute('d', d);
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', color);
    path.setAttribute('stroke-width', String(strokeWidth));
    path.setAttribute('stroke-linecap', 'round');
    return path;
  }

  function animate(): void {
    if (animated || disposed) return;
    animated = true;

    const el = createPath();
    svg.appendChild(el);

    if (style === 'highlight') {
      // Highlight: fade in
      (el as SVGElement).style.opacity = '0';
      (el as SVGElement).style.transition = `opacity ${duration}ms ease-out ${delay}ms`;
      requestAnimationFrame(() => {
        (el as SVGElement).style.opacity = '0.2';
      });
      return;
    }

    // Stroke-based animation via dashoffset
    if (el instanceof SVGGeometryElement) {
      const length = el.getTotalLength();
      el.setAttribute('stroke-dasharray', String(length));
      el.setAttribute('stroke-dashoffset', String(length));
      el.style.transition = `stroke-dashoffset ${duration}ms ease-out ${delay}ms`;
      requestAnimationFrame(() => {
        el.setAttribute('stroke-dashoffset', '0');
      });
    }
  }

  // Trigger setup
  if (trigger === 'immediate') {
    requestAnimationFrame(animate);
  } else if (trigger === 'hover') {
    const onEnter = (): void => {
      animate();
      target.removeEventListener('mouseenter', onEnter);
    };
    target.addEventListener('mouseenter', onEnter);
  } else {
    // scroll trigger
    observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            animate();
            observer?.disconnect();
          }
        }
      },
      { rootMargin: `0px 0px -${Math.round(scrollOffset * 100)}% 0px` },
    );
    observer.observe(target);
  }

  return (): void => {
    if (disposed) return;
    disposed = true;
    observer?.disconnect();
    svg.remove();
  };
}

function hashString(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    hash = ((hash << 5) - hash + ch) | 0;
  }
  return Math.abs(hash);
}
