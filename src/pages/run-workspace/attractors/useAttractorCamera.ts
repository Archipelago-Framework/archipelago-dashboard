import { useEffect, useEffectEvent, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';

const HOME = { scale: 1, x: 0, y: 0 };
export const MIN_ZOOM = 0.5;
export const MAX_ZOOM = 8;
export const ZOOM_STEP = 1.3;

export type AttractorCamera = typeof HOME;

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
  onClear,
  start,
  onLeave,
}: {
  cx: number;
  cy: number;
  height: number;
  wheelEnabled: boolean;
  onMove?: () => void;
  onClear?: () => void;
  // A camera saved from an earlier visit, and where to save this one when the plot goes away.
  start?: AttractorCamera | null;
  onLeave?: (camera: AttractorCamera) => void;
}) {
  const [camera, setCamera] = useState(start ?? HOME);
  const leave = useEffectEvent(() => onLeave?.(camera));
  useEffect(() => () => leave(), []);
  const viewport = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);

  useEffect(() => {
    const plot = viewport.current;
    if (!plot || !wheelEnabled) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      onMove?.();
      const rect = plot.getBoundingClientRect();
      const distance = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? height : 1);
      const factor = Math.exp(-distance * 0.002);
      setCamera((view) => zoom(view, factor, event.clientX - rect.left - cx, event.clientY - rect.top - cy));
    };
    plot.addEventListener('wheel', onWheel, { passive: false });
    return () => plot.removeEventListener('wheel', onWheel);
  }, [wheelEnabled, cx, cy, height, onMove]);

  const startPan = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || drag.current) return;
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
  };
  const move = (event: PointerEvent<HTMLDivElement>) => {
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
    setCamera((view) => ({ ...view, x: view.x + dx, y: view.y + dy }));
  };
  const stopPan = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerId === drag.current?.id) drag.current = null;
  };
  const zoomBy = (factor: number) => {
    onMove?.();
    setCamera((view) => zoom(view, factor));
  };
  const resetView = () => {
    onMove?.();
    setCamera(HOME);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey) return;
    const key = event.key.toLowerCase();
    const step = event.shiftKey ? 80 : 24;
    if (key === '+' || key === '=') zoomBy(ZOOM_STEP);
    else if (key === '-') zoomBy(1 / ZOOM_STEP);
    else if (key === 'r') resetView();
    else if (key === 'escape' && onClear) onClear();
    else if (key === 'arrowleft' || key === 'arrowright') setCamera((view) => ({ ...view, x: view.x + (key === 'arrowleft' ? step : -step) }));
    else if (key === 'arrowup' || key === 'arrowdown') setCamera((view) => ({ ...view, y: view.y + (key === 'arrowup' ? step : -step) }));
    else return;
    onMove?.();
    event.preventDefault();
  };

  return {
    camera,
    setCamera,
    viewport,
    zoomBy,
    resetView,
    plotHandlers: {
      onPointerDown: startPan,
      onPointerMove: move,
      onPointerUp: stopPan,
      onPointerCancel: stopPan,
      onLostPointerCapture: stopPan,
      onPointerLeave: (event: PointerEvent<HTMLDivElement>) => {
        if (drag.current && !event.currentTarget.hasPointerCapture(event.pointerId)) stopPan(event);
      },
      onKeyDown,
    },
  };
}
