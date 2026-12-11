import { useEffect, useEffectEvent, useRef, useState, type RefObject } from 'react';

import type { Camera } from './camera.ts';
import { createRenderer, type Renderer, type RendererEvents, type ViewSettings } from './renderer.ts';
import type { Scene } from './scene.ts';

export function useGraphRenderer(scene: Scene, view: ViewSettings, events: Partial<RendererEvents>, cameraRef?: RefObject<Camera | null>) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const overlay = useRef<HTMLCanvasElement>(null);
  const renderer = useRef<Renderer | null>(null);
  const [supported, setSupported] = useState(true);
  const onHover = useEffectEvent((...args: Parameters<RendererEvents['onHover']>) => events.onHover?.(...args));
  const onSelect = useEffectEvent((node: number) => events.onSelect?.(node));
  const onSelectDirectedEdge = useEffectEvent((edge: number) => events.onSelectDirectedEdge?.(edge));
  const onTour = useEffectEvent((tour: Parameters<RendererEvents['onTour']>[0]) => events.onTour?.(tour));
  const onZoom = useEffectEvent((percent: number) => events.onZoom?.(percent));

  useEffect(() => {
    const created = createRenderer(
      canvas.current!,
      overlay.current!,
      { onHover, onSelect, onSelectDirectedEdge, onTour, onZoom },
      cameraRef?.current ?? undefined
    );
    setSupported(!!created);
    if (!created) return;
    renderer.current = created;
    return () => {
      if (cameraRef) cameraRef.current = created.camera();
      created.destroy();
      renderer.current = null;
    };
  }, [cameraRef]);

  useEffect(() => renderer.current?.setSettings(view), [view]);
  useEffect(() => renderer.current?.setScene(scene), [scene]);
  return { canvas, overlay, renderer, supported };
}

// The wheel scrolls the page until the reader clicks in, then zooms until the pointer leaves.
// Capture phase, so the canvas never sees a blocked wheel.
export function useWheelGate() {
  const ref = useRef<HTMLDivElement>(null);
  const [engaged, setEngaged] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      if (!engaged) event.stopPropagation();
    };
    element.addEventListener('wheel', onWheel, { capture: true });
    return () => element.removeEventListener('wheel', onWheel, { capture: true });
  }, [engaged]);
  return { ref, engaged, onPointerDown: () => setEngaged(true), onPointerLeave: () => setEngaged(false) };
}
