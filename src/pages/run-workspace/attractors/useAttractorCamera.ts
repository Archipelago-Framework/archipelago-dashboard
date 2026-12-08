import {
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type SetStateAction,
} from 'react';

import { reducedMotion } from '@/style.ts';

const HOME = { scale: 1, x: 0, y: 0 };
export const MIN_ZOOM = 0.5;
export const MAX_ZOOM = 8;
export const ZOOM_STEP = 1.3;

export type AttractorCamera = typeof HOME;
export type Motion = {
  path: (t: number) => AttractorCamera;
  to: AttractorCamera;
  duration: number;
  elapsed: number;
  begin: number;
  frame: number;
  onDone?: () => void;
};

function zoom(camera: AttractorCamera, factor: number, x = 0, y = 0): AttractorCamera {
  const scale = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, camera.scale * factor));
  if (scale === camera.scale) return camera;
  const ratio = scale / camera.scale;
  return { scale, x: x + (camera.x - x) * ratio, y: y + (camera.y - y) * ratio };
}

export function useAttractorCamera({
  cx,
  cy,
  height,
  wheelEnabled,
  onMove,
  start,
  onLeave,
  intro = false,
}: {
  cx: number;
  cy: number;
  height: number;
  wheelEnabled: boolean;
  onMove?: () => void;
  // A camera saved from an earlier visit, and where to save this one when the plot goes away.
  start?: AttractorCamera | null;
  onLeave?: (camera: AttractorCamera) => void;
  // On a first visit, the view settles in from slightly further out.
  intro?: boolean;
}) {
  const [opening] = useState(() => intro && !start && !reducedMotion());
  const [camera, setView] = useState(start ?? (opening ? { ...HOME, scale: 0.8 } : HOME));
  const leave = useEffectEvent(() => onLeave?.(camera));
  useEffect(() => () => leave(), []);
  const viewport = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  const latest = useRef(camera);
  useLayoutEffect(() => {
    latest.current = camera;
  });

  // A moving plot is its own layer so pans and zooms stay smooth, but that layer keeps the resolution it started at, so it
  // goes once the camera settles and the marks redraw sharp at the new zoom.
  useEffect(() => {
    const plot = viewport.current;
    if (!plot) return;
    plot.dataset.moving = '';
    const settle = setTimeout(() => delete plot.dataset.moving, 250);
    return () => clearTimeout(settle);
  }, [camera]);

  // Every animated camera move runs through here, one at a time.
  // A newer move, a drag or a wheel zoom replaces the one in flight.
  const motion = useRef<Motion | null>(null);
  const stopMotion = (only?: Motion | null) => {
    const current = motion.current;
    if (!current || (only !== undefined && only !== current)) return;
    cancelAnimationFrame(current.frame);
    motion.current = null;
  };
  useEffect(() => () => stopMotion(), []);
  const run = (move: Motion) => {
    const tick = (now: number) => {
      move.elapsed = now - move.begin;
      const t = Math.min(1, move.elapsed / move.duration);
      setView(move.path(t));
      if (t < 1) move.frame = requestAnimationFrame(tick);
      else {
        motion.current = null;
        move.onDone?.();
      }
    };
    move.begin = performance.now() - move.elapsed;
    move.frame = requestAnimationFrame(tick);
  };
  // Moves the camera along `path` (from t = 0 to 1) over `duration`, then calls onDone.
  const animate = (path: (t: number) => AttractorCamera, duration: number, onDone?: () => void): Motion => {
    stopMotion();
    const move: Motion = { path, to: path(1), duration, elapsed: 0, begin: 0, frame: 0, onDone };
    if (duration <= 0 || reducedMotion()) {
      setView(move.to);
      onDone?.();
      return move;
    }
    motion.current = move;
    run(move);
    return move;
  };
  const pauseMotion = (move: Motion | null, paused: boolean) => {
    if (!move || motion.current !== move) return;
    if (paused) cancelAnimationFrame(move.frame);
    else run(move);
  };
  // Buttons, keys and reset glide; a glide starts from where the one before was heading, so quick presses add up.
  const glideTo = (next: (from: AttractorCamera) => AttractorCamera, zooming: boolean, duration = 320) => {
    const from = latest.current;
    const to = next(motion.current?.to ?? from);
    animate((t) => {
      const eased = 1 - (1 - t) ** 3;
      const scale = from.scale * (to.scale / from.scale) ** eased;
      // A zoom keeps the stage centre fixed at every frame; other moves travel in a straight line.
      const along = zooming && from.scale !== to.scale ? (scale - from.scale) / (to.scale - from.scale) : eased;
      return { scale, x: from.x + (to.x - from.x) * along, y: from.y + (to.y - from.y) * along };
    }, duration);
  };
  const settle = useEffectEvent(() => glideTo(() => HOME, true, 1100));
  useEffect(() => {
    if (opening) settle();
  }, [opening]);
  const setCamera = (next: SetStateAction<AttractorCamera>) => {
    stopMotion();
    setView(next);
  };
  const queued = useRef<((view: AttractorCamera) => AttractorCamera)[]>([]);
  const queuedFrame = useRef(0);
  const follow = useCallback((change: (view: AttractorCamera) => AttractorCamera) => {
    queued.current.push(change);
    if (queuedFrame.current) return;
    queuedFrame.current = requestAnimationFrame(() => {
      queuedFrame.current = 0;
      const changes = queued.current;
      queued.current = [];
      setView((view) => changes.reduce((next, apply) => apply(next), view));
    });
  }, []);
  useEffect(() => {
    const frame = queuedFrame;
    return () => cancelAnimationFrame(frame.current);
  }, []);

  useEffect(() => {
    const plot = viewport.current;
    if (!plot || !wheelEnabled) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      onMove?.();
      stopMotion();
      const rect = plot.getBoundingClientRect();
      const distance = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? height : 1);
      const factor = Math.exp(-distance * 0.002);
      follow((view) => zoom(view, factor, event.clientX - rect.left - cx, event.clientY - rect.top - cy));
    };
    plot.addEventListener('wheel', onWheel, { passive: false });
    return () => plot.removeEventListener('wheel', onWheel);
  }, [wheelEnabled, cx, cy, height, onMove, follow]);

  const touches = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ x: number; y: number; distance: number } | null>(null);
  const gesture = () => {
    const [a, b] = touches.current.values();
    return a && b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, distance: Math.hypot(a.x - b.x, a.y - b.y) } : null;
  };
  const startPan = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'touch') {
      const rect = event.currentTarget.getBoundingClientRect();
      touches.current.set(event.pointerId, { x: event.clientX - rect.left, y: event.clientY - rect.top });
      pinch.current = gesture();
      if (pinch.current) {
        for (const id of touches.current.keys()) if (!event.currentTarget.hasPointerCapture(id)) event.currentTarget.setPointerCapture(id);
        drag.current = null;
        return;
      }
    }
    if (event.button !== 0 || drag.current) return;
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
  };
  const move = (event: PointerEvent<HTMLDivElement>) => {
    if (touches.current.has(event.pointerId)) {
      const rect = event.currentTarget.getBoundingClientRect();
      touches.current.set(event.pointerId, { x: event.clientX - rect.left, y: event.clientY - rect.top });
      const from = pinch.current;
      const to = gesture();
      pinch.current = to;
      if (from && to && from.distance > 0 && to.distance > 0) {
        onMove?.();
        stopMotion();
        follow((view) => zoom({ ...view, x: view.x + to.x - from.x, y: view.y + to.y - from.y }, to.distance / from.distance, to.x - cx, to.y - cy));
        return;
      }
    }
    const previous = drag.current;
    if (!previous || previous.id !== event.pointerId) return;
    const dx = event.clientX - previous.x;
    const dy = event.clientY - previous.y;
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) {
      if (Math.hypot(dx, dy) < 3) return;
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
    onMove?.();
    stopMotion();
    follow((view) => ({ ...view, x: view.x + dx, y: view.y + dy }));
  };
  const stopPan = (event: PointerEvent<HTMLDivElement>) => {
    if (touches.current.delete(event.pointerId)) pinch.current = gesture();
    if (event.pointerId === drag.current?.id) drag.current = null;
  };
  const zoomBy = (factor: number) => {
    onMove?.();
    glideTo((view) => zoom(view, factor), true);
  };
  const resetView = () => {
    onMove?.();
    glideTo(() => HOME, false);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey) return;
    const key = event.key.toLowerCase();
    const step = event.shiftKey ? 80 : 24;
    if (key === 'r') resetView();
    else if (key === 'arrowleft' || key === 'arrowright') setCamera((view) => ({ ...view, x: view.x + (key === 'arrowleft' ? step : -step) }));
    else if (key === 'arrowup' || key === 'arrowdown') setCamera((view) => ({ ...view, y: view.y + (key === 'arrowup' ? step : -step) }));
    else return;
    onMove?.();
    event.preventDefault();
  };

  return {
    camera,
    viewport,
    animate,
    pauseMotion,
    stopMotion,
    zoomBy,
    resetView,
    plotHandlers: {
      onPointerDown: startPan,
      onPointerMove: move,
      onPointerUp: stopPan,
      onPointerCancel: stopPan,
      // A touch starts captured by the mark under it, and moving that capture to the plot must not end the drag.
      onLostPointerCapture: (event: PointerEvent<HTMLDivElement>) => event.target === event.currentTarget && stopPan(event),
      onPointerLeave: (event: PointerEvent<HTMLDivElement>) => {
        if (drag.current && !event.currentTarget.hasPointerCapture(event.pointerId)) stopPan(event);
      },
      onKeyDown,
    },
  };
}
