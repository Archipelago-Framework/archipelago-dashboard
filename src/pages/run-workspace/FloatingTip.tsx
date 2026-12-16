import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

const GAP = 14;
const EDGE = 8;

// A hover card fixed to the viewport beside the pointer (x, y in viewport pixels), above every panel and bar.
// It flips to the pointer's other side near an edge, and joins a full-screen element so it stays visible there.
export default function FloatingTip({ x, y, children }: { x: number; y: number; children: ReactNode }) {
  const tip = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = tip.current;
    if (!element) return;
    const { width, height } = element.getBoundingClientRect();
    const left = x + GAP + width > window.innerWidth - EDGE ? x - GAP - width : x + GAP;
    const top = y + GAP + height > window.innerHeight - EDGE ? y - GAP - height : y + GAP;
    element.style.left = `${Math.max(EDGE, left)}px`;
    element.style.top = `${Math.max(EDGE, top)}px`;
  });
  return createPortal(
    <div ref={tip} className="hover-tip floating-tip" style={{ left: x + GAP, top: y + GAP }}>
      {children}
    </div>,
    document.fullscreenElement ?? document.body
  );
}
