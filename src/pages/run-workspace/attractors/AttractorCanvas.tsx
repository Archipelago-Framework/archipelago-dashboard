import { memo, useCallback, useLayoutEffect, useRef, type FocusEvent, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react';

import { fitness, numberFormat } from '@/format.ts';
import { reducedMotion } from '@/style.ts';

import { drawMarks, locationAt, transitionAt, type MarksFrame, type Opacity } from './marks.ts';
import { FITNESS_COLORS, FITNESS_GRADIENT, locationLabel, type fitnessScale, type Placed, type PlotScope } from './plot.ts';

import './marks.css';

type Fade = { from: number; to: number; start: number; duration: number; seen: number };

// Eases each mark's opacity toward what its state asks for.
// A mark seen for the first time starts there, and one that went away starts fresh when it comes back.
function createFades() {
  const fades = new Map<unknown, Fade>();
  let now = 0;
  let pass = 0;
  let busy = false;
  const opacity: Opacity = (mark, target, duration) => {
    const fade = fades.get(mark);
    if (!fade) {
      fades.set(mark, { from: target, to: target, start: 0, duration: 0, seen: pass });
      return target;
    }
    fade.seen = pass;
    if (target === fade.to && !fade.duration) return target;
    const progress = fade.duration ? Math.min(1, (now - fade.start) / fade.duration) : 1;
    // An exponential ease out, close to the --ease curve the SVG's transitions used.
    const value = fade.from + (fade.to - fade.from) * (progress === 1 ? 1 : 1 - 2 ** (-10 * progress));
    if (target !== fade.to) {
      Object.assign(fade, { from: value, to: target, start: now, duration: reducedMotion() ? 0 : duration });
      if (!fade.duration) return target;
      busy = true;
    } else if (progress < 1) busy = true;
    else fade.duration = 0;
    return value;
  };
  return {
    opacity,
    begin(time: number) {
      now = time;
      pass++;
      busy = false;
    },
    // Whether a fade is still under way.
    end() {
      for (const [mark, fade] of fades) if (fade.seen !== pass) fades.delete(mark);
      return busy;
    },
  };
}

// Draws the latest frame now, and again each animation frame while a fade is under way.
function createPainter(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d');
  const fades = createFades();
  let latest: { frame: MarksFrame; width: number; height: number } | null = null;
  let pending = 0;
  const draw = () => {
    cancelAnimationFrame(pending);
    pending = 0;
    if (!ctx || !latest) return;
    // Up to 2 device pixels per CSS pixel, as the network draws.
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.round(latest.width * dpr));
    const height = Math.max(1, Math.round(latest.height * dpr));
    if (canvas.width !== width || canvas.height !== height) [canvas.width, canvas.height] = [width, height];
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, width, height);
    fades.begin(performance.now());
    drawMarks(ctx, dpr, latest.frame, fades.opacity);
    if (fades.end()) pending = requestAnimationFrame(draw);
  };
  return {
    paint(frame: MarksFrame, width: number, height: number) {
      latest = { frame, width, height };
      draw();
    },
    stop: () => cancelAnimationFrame(pending),
  };
}

// The plot's marks on one canvas, redrawn at screen resolution whenever the frame changes or a fade is under way.
// Pointing and clicking hit-test the drawn circles; hidden buttons give keyboards and screen readers the same locations.
export default function AttractorCanvas({
  width,
  height,
  frame,
  onSelect,
  onHover,
}: {
  width: number;
  height: number;
  frame: Omit<MarksFrame, 'highlighted'>;
  onSelect: (id: string) => void;
  onHover?: (id: string | null) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const painter = useRef<ReturnType<typeof createPainter>>(null);
  const latest = useRef({ frame, width, height });
  const pointed = useRef<string | null>(null);
  const focused = useRef<string | null>(null);
  const current = (): MarksFrame => ({
    ...latest.current.frame,
    highlighted: new Set([pointed.current, focused.current].filter((id) => id !== null)),
  });
  const draw = () => painter.current?.paint(current(), latest.current.width, latest.current.height);

  useLayoutEffect(() => {
    const created = createPainter(canvas.current!);
    painter.current = created;
    return () => created.stop();
  }, []);
  useLayoutEffect(() => {
    latest.current = { frame, width, height };
    draw();
  });

  const pointAt = (event: MouseEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };
  const point = (id: string | null) => {
    if (id === pointed.current) return;
    pointed.current = id;
    if (canvas.current) canvas.current.style.cursor = id ? 'pointer' : '';
    draw();
    onHover?.(id);
  };
  const onPointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
    if (event.pointerType === 'touch') return;
    const at = pointAt(event);
    const id = locationAt(current(), at);
    event.currentTarget.title = id ? '' : (transitionAt(current(), at) ?? '');
    point(id);
  };
  // Stable, so the hidden buttons skip re-rendering while the camera moves.
  const hover = useRef(onHover);
  useLayoutEffect(() => {
    hover.current = onHover;
  });
  const focus = useCallback((id: string | null) => {
    focused.current = id;
    painter.current?.paint(
      { ...latest.current.frame, highlighted: new Set([pointed.current, id].filter((each) => each !== null)) },
      latest.current.width,
      latest.current.height
    );
    hover.current?.(id);
  }, []);

  return (
    <>
      <canvas
        ref={canvas}
        className="attractor-canvas"
        data-camera={`${frame.camera.scale} ${frame.camera.x} ${frame.camera.y}`}
        onPointerMove={onPointerMove}
        onPointerLeave={() => point(null)}
        onClick={(event) => {
          const id = locationAt(current(), pointAt(event));
          if (id) onSelect(id);
        }}
      />
      <LocationButtons
        circles={frame.circles}
        edges={frame.edges}
        selected={frame.selected}
        toured={frame.toured}
        hoveredIsland={frame.hoveredIsland}
        showFinalStalls={frame.showFinalStalls}
        onSelect={onSelect}
        onFocusLocation={focus}
      />
    </>
  );
}

// One button per drawn location, in drawing order, carrying the state the canvas shows.
// They share a single tab stop, and the arrow keys move between them.
const LocationButtons = memo(function LocationButtons({
  circles,
  edges,
  selected,
  toured,
  hoveredIsland,
  showFinalStalls,
  onSelect,
  onFocusLocation,
}: {
  circles: Placed[];
  edges: PlotScope['edges'];
  selected: string | null;
  toured: string | null;
  hoveredIsland: number | null;
  showFinalStalls: boolean;
  onSelect: (id: string) => void;
  onFocusLocation: (id: string | null) => void;
}) {
  const related = new Set<string>();
  if (selected !== null) {
    related.add(selected);
    for (const edge of edges) {
      if (edge.source_node_id === selected) related.add(edge.target_node_id);
      if (edge.target_node_id === selected) related.add(edge.source_node_id);
    }
  }
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, node: string) => {
    if (event.key === 'Enter' || event.key === ' ') onSelect(node);
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      const sibling = event.key === 'ArrowLeft' ? event.currentTarget.previousElementSibling : event.currentTarget.nextElementSibling;
      if (sibling instanceof HTMLElement) sibling.focus();
    } else return;
    event.preventDefault();
  };
  const onFocus = (event: FocusEvent<HTMLButtonElement>, node: string) => {
    if (event.currentTarget.matches(':focus-visible')) onFocusLocation(node);
  };

  return (
    <div className="attractor-locations">
      {circles.map(({ node, count, islands, usage }, index) => {
        const finalStall = showFinalStalls && usage.some((entry) => entry.censored_count > 0);
        return (
          <button
            key={node.id}
            type="button"
            tabIndex={selected === node.id || (!selected && index === 0) ? 0 : -1}
            aria-label={`${locationLabel(node.id)} · ${numberFormat.format(count)} ${count === 1 ? 'episode' : 'episodes'} · fitness ${fitness(node.representative_fitness)}${finalStall ? ' · final stall' : ''}`}
            aria-pressed={selected === node.id}
            data-location={node.id}
            data-dimmed={hoveredIsland !== null && !islands.includes(hoveredIsland) ? true : undefined}
            data-related={selected === null ? undefined : related.has(node.id)}
            data-toured={toured === node.id || undefined}
            data-tour-muted={toured !== null && toured !== node.id ? true : undefined}
            data-final-stall={finalStall || undefined}
            onClick={() => onSelect(node.id)}
            onKeyDown={(event) => onKeyDown(event, node.id)}
            onFocus={(event) => onFocus(event, node.id)}
            onBlur={() => onFocusLocation(null)}
          />
        );
      })}
    </div>
  );
});

export function FitnessLegend({ low, high, middle, index, maximising }: ReturnType<typeof fitnessScale> & { maximising: boolean }) {
  const constant = low === high;
  const exact = !constant && fitness(low) === fitness(high);
  const middleLabel = fitness(middle);
  const showMidpoint = middleLabel !== fitness(low) && middleLabel !== fitness(high);
  const values = [high, ...(showMidpoint ? [middle] : []), low];
  return (
    <div className="attractor-fitness" role="group" aria-label="Representative fitness scale">
      <div className="attractor-fitness-heading">
        <strong>Fitness</strong>
      </div>
      {constant ? (
        <span className="attractor-fitness-constant" title={String(low)}>
          <i style={{ background: FITNESS_COLORS[index(low)] }} /> {fitness(low)}
        </span>
      ) : (
        <div className="attractor-fitness-key">
          <div className="attractor-fitness-ramp" style={{ background: FITNESS_GRADIENT }} />
          <div className="attractor-fitness-values">
            {values.map((value) => (
              <span key={value} title={String(value)}>
                {exact ? String(value) : fitness(value)}
              </span>
            ))}
          </div>
        </div>
      )}
      {!constant && <small>{maximising ? 'Higher' : 'Lower'} is better</small>}
    </div>
  );
}
