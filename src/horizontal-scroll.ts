import { lerp, clamp } from './utils.js';

export interface HorizontalScrollOptions {
  container: HTMLElement;
  panels?: string | HTMLElement[];
  lerp?: number;
  snap?: boolean;
  snapThreshold?: number;
  onProgress?: (panel: number, localProgress: number) => void;
  mobileBreakpoint?: number;
  keyboard?: boolean;
}

export function createHorizontalScroll(options: HorizontalScrollOptions): () => void {
  const {
    container,
    panels: panelsOpt = '.panel',
    lerp: lerpFactor = 0.08,
    snap = true,
    snapThreshold = 0.5,
    onProgress,
    mobileBreakpoint = 768,
    keyboard = true,
  } = options;

  let disposed = false;
  let animId = 0;
  let isMobile = false;

  const panels: HTMLElement[] =
    typeof panelsOpt === 'string'
      ? Array.from(container.querySelectorAll<HTMLElement>(panelsOpt))
      : panelsOpt;

  const panelCount = panels.length;
  if (panelCount === 0) return () => {};

  let targetScroll = 0;
  let currentScroll = 0;
  let velocity = 0;
  let prevScroll = 0;

  // Create spacer for virtual scroll area
  const spacer = document.createElement('div');
  spacer.style.cssText = 'width:1px;pointer-events:none;';

  // Detect header/footer and set CSS custom properties
  function measureLayout(): void {
    const header = document.querySelector('header, [data-maestro-header]');
    const footer = document.querySelector('footer, [data-maestro-footer]');
    const headerH = header ? header.getBoundingClientRect().height : 0;
    const footerH = footer ? footer.getBoundingClientRect().height : 0;
    document.documentElement.style.setProperty('--maestro-header-h', `${headerH}px`);
    document.documentElement.style.setProperty('--maestro-footer-h', `${footerH}px`);
  }

  function setupDesktop(): void {
    measureLayout();
    const vw = window.innerWidth;
    const totalWidth = panelCount * vw;

    spacer.style.height = `${totalWidth}px`;
    document.body.appendChild(spacer);

    container.style.position = 'fixed';
    container.style.top = 'var(--maestro-header-h, 0px)';
    container.style.left = '0';
    container.style.width = '100%';
    container.style.height = `calc(100vh - var(--maestro-header-h, 0px) - var(--maestro-footer-h, 0px))`;
    container.style.overflow = 'hidden';
    container.style.display = 'flex';
    container.style.flexWrap = 'nowrap';
  }

  function teardownDesktop(): void {
    spacer.remove();
    container.style.position = '';
    container.style.top = '';
    container.style.left = '';
    container.style.width = '';
    container.style.height = '';
    container.style.overflow = '';
    container.style.display = '';
    container.style.flexWrap = '';
    container.style.transform = '';
  }

  function setupMobile(): void {
    teardownDesktop();
    container.style.display = 'flex';
    container.style.flexDirection = 'column';
  }

  // IntersectionObserver for mobile progress
  let mobileObserver: IntersectionObserver | null = null;

  function setupMobileObserver(): void {
    mobileObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const idx = panels.indexOf(entry.target as HTMLElement);
          if (idx !== -1) {
            onProgress?.(idx, entry.intersectionRatio);
          }
        }
      },
      { threshold: Array.from({ length: 20 }, (_, i) => i / 19) },
    );
    for (const p of panels) mobileObserver.observe(p);
  }

  function handleResize(): void {
    const wasMobile = isMobile;
    isMobile = window.innerWidth < mobileBreakpoint;

    if (isMobile && !wasMobile) {
      cancelAnimationFrame(animId);
      setupMobile();
      setupMobileObserver();
    } else if (!isMobile && wasMobile) {
      mobileObserver?.disconnect();
      mobileObserver = null;
      setupDesktop();
      tick();
    } else if (!isMobile) {
      // Recalculate spacer height on resize
      const vw = window.innerWidth;
      spacer.style.height = `${panelCount * vw}px`;
      measureLayout();
    }
  }

  function handleScroll(): void {
    if (isMobile || disposed) return;
    targetScroll = window.scrollY;
  }

  function handleKeydown(e: KeyboardEvent): void {
    if (!keyboard || isMobile || disposed) return;
    const vw = window.innerWidth;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      targetScroll = Math.min(targetScroll + vw, (panelCount - 1) * vw);
      window.scrollTo(0, targetScroll);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      targetScroll = Math.max(targetScroll - vw, 0);
      window.scrollTo(0, targetScroll);
    }
  }

  function tick(): void {
    if (disposed || isMobile) return;

    prevScroll = currentScroll;
    currentScroll = lerp(currentScroll, targetScroll, lerpFactor);

    // Snap detection
    velocity = Math.abs(currentScroll - prevScroll);
    if (snap && velocity < snapThreshold && velocity > 0.01) {
      const vw = window.innerWidth;
      const nearestPanel = Math.round(currentScroll / vw);
      targetScroll = nearestPanel * vw;
    }

    container.style.transform = `translateX(${-currentScroll}px)`;

    // Fire progress callbacks
    if (onProgress) {
      const vw = window.innerWidth;
      const panelIndex = Math.floor(currentScroll / vw);
      const localProgress = clamp((currentScroll / vw) - panelIndex, 0, 1);
      onProgress(clamp(panelIndex, 0, panelCount - 1), localProgress);
    }

    animId = requestAnimationFrame(tick);
  }

  // Initialize
  isMobile = window.innerWidth < mobileBreakpoint;
  if (isMobile) {
    setupMobile();
    setupMobileObserver();
  } else {
    setupDesktop();
    animId = requestAnimationFrame(tick);
  }

  window.addEventListener('scroll', handleScroll, { passive: true });
  window.addEventListener('resize', handleResize);
  window.addEventListener('keydown', handleKeydown);

  return (): void => {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(animId);
    window.removeEventListener('scroll', handleScroll);
    window.removeEventListener('resize', handleResize);
    window.removeEventListener('keydown', handleKeydown);
    mobileObserver?.disconnect();
    teardownDesktop();
    document.documentElement.style.removeProperty('--maestro-header-h');
    document.documentElement.style.removeProperty('--maestro-footer-h');
  };
}
