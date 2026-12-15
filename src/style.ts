import type { CSSProperties } from 'react';

// CSS custom properties such as --c need a cast to pass as a style.
export const vars = (values: Record<string, string | number>) => values as CSSProperties;

export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export const sidebarSliding = () => 'sidebarSlide' in document.documentElement.dataset;
export const SIDEBAR_SETTLED = 'sidebar-settled';

// Canvases draw at up to 2 device pixels per CSS pixel; more costs frames for little visible gain.
export const canvasPixelRatio = () => Math.min(window.devicePixelRatio || 1, 2);
