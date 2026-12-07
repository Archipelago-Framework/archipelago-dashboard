import { useRef, type PointerEvent, type RefObject } from 'react';

function place(element: HTMLElement | null, offset: number, glide = true) {
  if (!element) return;
  element.style.transition = glide ? 'transform 0.22s var(--ease)' : 'none';
  element.style.transform = offset ? `translateY(${offset}px)` : '';
}

export function useSwipeDown(drawer: RefObject<HTMLDivElement | null>, onDismiss: () => void) {
  const drag = useRef<{ y: number; time: number; pointer: number } | null>(null);

  const grip = {
    onPointerDown(event: PointerEvent) {
      if (event.pointerType === 'mouse') return;
      drag.current = { y: event.clientY, time: performance.now(), pointer: event.pointerId };
      event.currentTarget.setPointerCapture(event.pointerId);
      place(drawer.current, 0, false);
    },
    onPointerMove(event: PointerEvent) {
      if (drag.current?.pointer !== event.pointerId) return;
      // Upward drags give a little, then stop.
      const dy = event.clientY - drag.current.y;
      place(drawer.current, dy > 0 ? dy : dy / 6, false);
    },
    onPointerUp(event: PointerEvent) {
      const start = drag.current;
      if (start?.pointer !== event.pointerId) return;
      drag.current = null;
      const dy = event.clientY - start.y;
      const flick = dy / Math.max(1, performance.now() - start.time) > 0.6;
      // Letting go more than 72px down, or flicking, closes the drawer.
      if (event.type !== 'pointerup' || (dy <= 72 && !(flick && dy > 16))) return place(drawer.current, 0);
      place(drawer.current, drawer.current?.offsetHeight ?? 400);
      window.setTimeout(() => {
        onDismiss();
        // A drawer that stays mounted, folded away, starts from its resting place again.
        place(drawer.current, 0, false);
      }, 180);
    },
  };
  return { ...grip, onPointerCancel: grip.onPointerUp };
}
