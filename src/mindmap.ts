import { clamp, seededRandom } from './utils.js';

export interface NodeDef {
  id: string;
  label: string;
  parentId?: string;
  type?: string;
  color?: string;
}

export interface ColorScheme {
  node: string;
  connection: string;
  label: string;
  glow: string;
}

export interface MindMapOptions {
  container: HTMLElement;
  nodes: NodeDef[];
  drawSpeed?: number;
  connectionStyle?: 'bezier' | 'straight' | 'stepped';
  colorScheme?: ColorScheme;
  onNodeDrawn?: (nodeId: string) => void;
  interactive?: boolean;
  glowIntensity?: number;
}

interface LayoutNode {
  id: string;
  label: string;
  parentId?: string;
  x: number;
  y: number;
  color: string;
  svgGroup?: SVGGElement;
}

const DEFAULT_COLORS: ColorScheme = {
  node: '#D97706',
  connection: '#92400E',
  label: '#FBBF24',
  glow: '#F59E0B',
};

export function createMindMapDrawer(options: MindMapOptions): () => void {
  const {
    container,
    nodes,
    drawSpeed = 600,
    connectionStyle = 'bezier',
    colorScheme = DEFAULT_COLORS,
    onNodeDrawn,
    interactive = false,
    glowIntensity = 0.4,
  } = options;

  let disposed = false;
  const timers: number[] = [];
  let animId = 0;

  // Create canvas layer (connections + glow)
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:absolute;top:0;left:0;width:100%;height:100%;pointer-events:none;';
  container.style.position = 'relative';
  container.appendChild(canvas);
  const ctx = canvas.getContext('2d')!;

  // Create SVG layer (nodes + labels)
  const svgNs = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNs, 'svg');
  svg.style.cssText = 'position:absolute;top:0;left:0;width:100%;height:100%;overflow:visible;';
  svg.setAttribute('width', '100%');
  svg.setAttribute('height', '100%');
  container.appendChild(svg);

  function resize(): void {
    const dpr = Math.min(window.devicePixelRatio, 2);
    const rect = container.getBoundingClientRect();
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  const ro = new ResizeObserver(resize);
  ro.observe(container);
  resize();

  // Layout: seeded force-directed positioning
  const rect = container.getBoundingClientRect();
  const cx = rect.width / 2;
  const cy = rect.height / 2;

  const layoutNodes: LayoutNode[] = [];
  const nodeMap = new Map<string, LayoutNode>();
  const rng = seededRandom(123);

  // BFS order
  const rootDefs = nodes.filter((n) => !n.parentId);
  const queue = [...rootDefs];
  const visited = new Set<string>();

  while (queue.length > 0) {
    const def = queue.shift()!;
    if (visited.has(def.id)) continue;
    visited.add(def.id);

    const parent = def.parentId ? nodeMap.get(def.parentId) : undefined;
    const angle = rng() * Math.PI * 2;
    const dist = parent ? 80 + rng() * 60 : 0;
    const lx = (parent?.x ?? cx) + Math.cos(angle) * dist;
    const ly = (parent?.y ?? cy) + Math.sin(angle) * dist;

    const node: LayoutNode = {
      id: def.id,
      label: def.label,
      parentId: def.parentId,
      x: lx,
      y: ly,
      color: def.color ?? colorScheme.node,
    };
    layoutNodes.push(node);
    nodeMap.set(def.id, node);

    const children = nodes.filter((n) => n.parentId === def.id);
    queue.push(...children);
  }

  // Simple force-directed relaxation (deterministic)
  for (let iter = 0; iter < 50; iter++) {
    for (let i = 0; i < layoutNodes.length; i++) {
      for (let j = i + 1; j < layoutNodes.length; j++) {
        const a = layoutNodes[i]!;
        const b = layoutNodes[j]!;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.sqrt(dx * dx + dy * dy) || 1;
        if (dist < 100) {
          const force = (100 - dist) * 0.05;
          const fx = (dx / dist) * force;
          const fy = (dy / dist) * force;
          a.x -= fx;
          a.y -= fy;
          b.x += fx;
          b.y += fy;
        }
      }
    }
  }

  const drawnNodes = new Set<string>();
  const drawnConnections: Array<{ from: LayoutNode; to: LayoutNode; progress: number }> = [];

  function drawCanvas(): void {
    if (disposed) return;
    const w = container.getBoundingClientRect().width;
    const h = container.getBoundingClientRect().height;
    ctx.clearRect(0, 0, w, h);

    // Draw glow behind drawn nodes
    if (glowIntensity > 0) {
      for (const id of drawnNodes) {
        const node = nodeMap.get(id)!;
        const grad = ctx.createRadialGradient(node.x, node.y, 0, node.x, node.y, 30);
        grad.addColorStop(0, colorScheme.glow + alphaHex(glowIntensity));
        grad.addColorStop(1, colorScheme.glow + '00');
        ctx.fillStyle = grad;
        ctx.fillRect(node.x - 30, node.y - 30, 60, 60);
      }
    }

    // Draw connections
    for (const conn of drawnConnections) {
      ctx.strokeStyle = colorScheme.connection;
      ctx.lineWidth = 2;
      ctx.globalAlpha = conn.progress;

      ctx.beginPath();
      if (connectionStyle === 'bezier') {
        const mx = (conn.from.x + conn.to.x) / 2;
        const my = (conn.from.y + conn.to.y) / 2 - 20;
        ctx.moveTo(conn.from.x, conn.from.y);
        ctx.quadraticCurveTo(mx, my, conn.to.x, conn.to.y);
      } else if (connectionStyle === 'stepped') {
        const mx = (conn.from.x + conn.to.x) / 2;
        ctx.moveTo(conn.from.x, conn.from.y);
        ctx.lineTo(mx, conn.from.y);
        ctx.lineTo(mx, conn.to.y);
        ctx.lineTo(conn.to.x, conn.to.y);
      } else {
        ctx.moveTo(conn.from.x, conn.from.y);
        ctx.lineTo(conn.to.x, conn.to.y);
      }
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // Root node ambient pulse after all drawn
    if (drawnNodes.size === layoutNodes.length && layoutNodes.length > 0) {
      const root = layoutNodes[0]!;
      const pulseT = (Math.sin(performance.now() / 2000) + 1) * 0.5;
      const pulseR = 25 + pulseT * 10;
      const grad = ctx.createRadialGradient(root.x, root.y, 0, root.x, root.y, pulseR);
      grad.addColorStop(0, colorScheme.glow + alphaHex(0.3 * glowIntensity));
      grad.addColorStop(1, colorScheme.glow + '00');
      ctx.fillStyle = grad;
      ctx.fillRect(root.x - pulseR, root.y - pulseR, pulseR * 2, pulseR * 2);
    }

    animId = requestAnimationFrame(drawCanvas);
  }

  function alphaHex(a: number): string {
    return Math.round(clamp(a, 0, 1) * 255)
      .toString(16)
      .padStart(2, '0');
  }

  function createSvgNode(node: LayoutNode): void {
    const g = document.createElementNS(svgNs, 'g');
    g.setAttribute('transform', `translate(${node.x}, ${node.y})`);
    g.style.opacity = '0';
    g.style.transform = `translate(${node.x}px, ${node.y}px) scale(0.6)`;
    g.style.transformOrigin = '0 0';
    g.style.transition = 'opacity 400ms ease-out, transform 400ms ease-out';

    const circle = document.createElementNS(svgNs, 'circle');
    circle.setAttribute('r', '18');
    circle.setAttribute('fill', node.color);
    circle.setAttribute('cx', '0');
    circle.setAttribute('cy', '0');
    g.appendChild(circle);

    const text = document.createElementNS(svgNs, 'text');
    text.setAttribute('text-anchor', 'middle');
    text.setAttribute('dy', '0.35em');
    text.setAttribute('fill', colorScheme.label);
    text.setAttribute('font-size', '11');
    text.setAttribute('font-family', 'system-ui, sans-serif');
    text.textContent = node.label;
    g.appendChild(text);

    if (interactive) {
      g.style.cursor = 'pointer';
      g.style.pointerEvents = 'all';
    }

    svg.appendChild(g);
    node.svgGroup = g;

    // Trigger entrance animation
    requestAnimationFrame(() => {
      g.style.opacity = '1';
      g.style.transform = `translate(${node.x}px, ${node.y}px) scale(1)`;
    });
  }

  // Sequentially draw nodes in BFS order
  layoutNodes.forEach((node, i) => {
    const delay = i * drawSpeed;
    const timer = window.setTimeout(() => {
      if (disposed) return;

      createSvgNode(node);
      drawnNodes.add(node.id);

      // Draw connection from parent
      if (node.parentId) {
        const parent = nodeMap.get(node.parentId);
        if (parent) {
          const conn = { from: parent, to: node, progress: 0 };
          drawnConnections.push(conn);
          // Animate connection progress over 300ms
          const connStart = performance.now();
          function animateConn(): void {
            if (disposed) return;
            const t = clamp((performance.now() - connStart) / 300, 0, 1);
            conn.progress = t;
            if (t < 1) requestAnimationFrame(animateConn);
          }
          requestAnimationFrame(animateConn);
        }
      }

      onNodeDrawn?.(node.id);
    }, delay);
    timers.push(timer);
  });

  animId = requestAnimationFrame(drawCanvas);

  return (): void => {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(animId);
    for (const t of timers) clearTimeout(t);
    ro.disconnect();
    canvas.remove();
    svg.remove();
  };
}
