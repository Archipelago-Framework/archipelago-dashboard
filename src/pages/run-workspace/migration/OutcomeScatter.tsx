import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react';

import { islandColor } from '@/colors.ts';
import { compactNumber, fitness, numberFormat } from '@/format.ts';
import { useSize } from '@/pages/run-workspace/charts/LineChart.tsx';
import { reducedMotion } from '@/style.ts';

import FloatingTip from '../FloatingTip.tsx';
import { IslandSwatch, TapDetails } from '../shared.tsx';
import { rootTicks, signedRoot, TRACE, type Gains } from './outcomes.ts';

type Placed = Gains & { arrival: number; descendant: number };

function signedGain(value: number | null) {
  if (value === null) return '—';
  if (value === 0) return 'same';
  const size = Math.abs(value);
  const text = size >= 1e15 ? Number(size.toPrecision(3)).toExponential() : size >= 10_000 ? compactNumber.format(size) : fitness(size);
  return `${value > 0 ? '+' : '−'}${text}`;
}

const tone = (value: number | null) => (value === null || value === 0 ? undefined : value > 0 ? 'tip-card-up' : 'tip-card-down');

// One migrant: its route and generation, its two gains against the leader, and what the leader looked like later.
function Tip({ gains }: { gains: Gains }) {
  const { item, arrival, descendant } = gains;
  return (
    <div className="tip-card">
      <div className="tip-card-head">
        <span className="tip-card-island">
          <IslandSwatch island={item.source} />
          Island {item.source}
          <span className="muted">→</span>
          <IslandSwatch island={item.target} />
          Island {item.target}
        </span>
        <span className="muted">Gen {numberFormat.format(item.generation)}</span>
      </div>
      <div className="tip-card-figures">
        <div>
          <b className={tone(arrival)}>{signedGain(arrival)}</b>
          <span className="muted">on arrival</span>
        </div>
        <div>
          <b className={tone(descendant)}>{signedGain(descendant)}</b>
          <span className="muted">best descendant</span>
        </div>
      </div>
      <div className="tip-card-line">
        <i style={{ background: TRACE[item.trace].color }} />
        <span>
          {TRACE[item.trace].label}
          <span className="muted"> a few generations later</span>
        </span>
      </div>
    </div>
  );
}

// A canvas sized to its box at the screen's pixel density, redrawn whenever the inputs change.
function usePlotCanvas(width: number, height: number, draw: (context: CanvasRenderingContext2D) => void) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const element = canvas.current;
    const context = element?.getContext('2d');
    if (!element || !context || !width) return;
    const ratio = window.devicePixelRatio || 1;
    element.width = width * ratio;
    element.height = height * ratio;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);
    draw(context);
  });
  return canvas;
}

// A signed square-root axis over all the data, zero always included, with room at each end so no point sits on the edge.
function axis(values: number[], start: number, end: number, gap: number) {
  const low = Math.min(0, ...values);
  const high = Math.max(0, ...values);
  const room = Math.max(1e-6, signedRoot(high) - signedRoot(low)) * 0.08;
  const from = signedRoot(low) - room;
  const to = signedRoot(high) + room;
  const at = (value: number) => start + ((signedRoot(value) - from) / (to - from)) * (end - start);
  const wanted = [...rootTicks(-low).filter((tick) => tick < 0), ...rootTicks(high).filter((tick) => tick > 0)];
  const kept = wanted
    .sort((a, b) => Math.abs(b) - Math.abs(a))
    .reduce((acc, tick) => (acc.every((other) => Math.abs(at(other) - at(tick)) >= gap) ? [...acc, tick] : acc), [0]);
  return { at, low, high, ticks: kept.sort((a, b) => a - b) };
}

// A mouse shows the point under it by the pointer; a tap pins it in a card under the plot.
function pointerHandlers<T>(
  find: (event: PointerEvent) => T | null,
  set: (hover: { found: T; x: number; y: number } | null) => void,
  pick: (found: T | null) => void
) {
  const show = (event: PointerEvent) => {
    if (event.pointerType === 'touch') return;
    const found = find(event);
    set(found === null ? null : { found, x: event.clientX, y: event.clientY });
  };
  return {
    onPointerMove: show,
    onPointerDown: (event: PointerEvent) => (event.pointerType === 'touch' ? pick(find(event)) : show(event)),
    onPointerLeave: () => set(null),
  };
}

type Quadrant = { label: string; key: string; count: number; on: boolean; toggle: () => void };

const QUADRANT_KEYS = ['false true', 'true true', 'false false', 'true false'];

const clamp = (t: number) => Math.min(1, Math.max(0, t));
// A steady 0-1 per dot, so scattered starts are the same on every replay.
const jitter = (i: number) => ((i * 2654435761) >>> 0) / 4294967296;

const ink = () => getComputedStyle(document.documentElement).getPropertyValue('--ink').trim() || '#fff';

// Each migrant by how far it, and then its best descendant, got past the receiving island's leader.
export default function OutcomeScatter({ gains }: { gains: Gains[] }) {
  const [box, size] = useSize();
  const width = size.width || 640;
  const narrow = width < 560;
  // Tall enough on phones for the upright y-axis name.
  const height = narrow ? 330 : 360;
  const base = { left: narrow ? 70 : 80, right: narrow ? 6 : 14, top: 14, bottom: 54 };
  const points = useMemo(() => gains.filter((g): g is Placed => g.arrival !== null && g.descendant !== null), [gains]);
  // The quadrants switched off in the key, as "<arrival better> <descendant better>"; their points are not drawn.
  const [off, setOff] = useState<string[]>([]);
  const side = (point: Placed) => `${point.arrival > 0} ${point.descendant > 0}`;
  const shown = off.length ? points.filter((point) => !off.includes(side(point))) : points;
  // When each quadrant last switched and which way; its dots then settle in, or fade out.
  // The whole plot settles in the first time it scrolls into view.
  // Without IntersectionObserver there is nothing to wait for, so the plot starts drawn.
  const [switches, setSwitches] = useState<Record<string, { on: boolean; at: number }> | null>(() =>
    typeof IntersectionObserver === 'undefined' ? Object.fromEntries(QUADRANT_KEYS.map((key) => [key, { on: true, at: -Infinity }])) : null
  );
  const [now, setNow] = useState(0);
  const flip = (keys: string[], on: boolean) => {
    const at = reducedMotion() ? -Infinity : performance.now();
    setSwitches((old) => ({ ...old, ...Object.fromEntries(keys.map((key) => [key, { on, at }])) }));
    setNow(at);
  };
  useEffect(() => {
    const element = box.current;
    if (switches || !element) return;
    const observer = new IntersectionObserver(([entry]) => entry?.isIntersecting && flip(QUADRANT_KEYS, true), { threshold: 0.3 });
    observer.observe(element);
    return () => observer.disconnect();
  }, [box, switches]);
  useEffect(() => {
    const last = Math.max(...Object.values(switches ?? {}).map(({ at }) => at));
    // Every dot has settled 640 ms after the last switch.
    if (!(now < last + 640)) return;
    const frame = requestAnimationFrame(setNow);
    return () => cancelAnimationFrame(frame);
  }, [switches, now]);
  const y = axis(
    points.map((p) => p.descendant),
    height - base.bottom,
    base.top,
    16
  );
  const widest = Math.max(...y.ticks.map((tick) => signedGain(tick).length));
  const pad = { ...base, left: Math.max(base.left, widest * 6.5 + 30) };
  const x = axis(
    points.map((p) => p.arrival),
    pad.left,
    width - pad.right,
    30
  );
  const [hover, setHover] = useState<{ found: Placed; x: number; y: number } | null>(null);
  const [picked, setPicked] = useState<Placed | null>(null);
  const radius = narrow ? 2.6 : 3.2;
  // Where a dot is drawn right now, how big and how opaque, or null while it isn't drawn.
  const frame = (point: Placed, i: number) => {
    const change = switches?.[side(point)];
    if (!change) return null;
    const elapsed = now - change.at;
    const [px, py] = [x.at(point.arrival), y.at(point.descendant)];
    // Switched off, the dots fade out over 180 ms.
    if (!change.on) return { px, py, r: radius, alpha: 1 - clamp(elapsed / 180) };
    // Switched on, each dot pops in at its own moment within 300 ms, springing to size over 340 ms.
    const t = clamp((elapsed - jitter(i) * 300) / 340);
    const spring = 1 - Math.exp(-5 * t) * Math.cos(9 * t);
    return t ? { px, py, r: radius * Math.max(0, spring), alpha: clamp(t * 3) } : null;
  };
  const canvas = usePlotCanvas(width, height, (context) => {
    points.forEach((point, i) => {
      const shape = frame(point, i);
      if (!shape || shape.alpha <= 0) return;
      const chosen = hover?.found ?? picked;
      context.globalAlpha = (chosen && chosen !== point ? 0.45 : 0.85) * shape.alpha;
      context.fillStyle = islandColor(point.item.target);
      context.beginPath();
      context.arc(shape.px, shape.py, shape.r, 0, Math.PI * 2);
      context.fill();
    });
    const ringed = hover?.found ?? picked;
    if (ringed) {
      context.globalAlpha = 1;
      context.strokeStyle = ink();
      context.lineWidth = 2;
      context.beginPath();
      context.arc(x.at(ringed.arrival), y.at(ringed.descendant), 6, 0, Math.PI * 2);
      context.stroke();
    }
  });
  const nearest = (event: PointerEvent) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const px = event.clientX - rect.left;
    const py = event.clientY - rect.top;
    let best: Placed | null = null;
    let distance = 144;
    for (const point of shown) {
      const d = (x.at(point.arrival) - px) ** 2 + (y.at(point.descendant) - py) ** 2;
      if (d < distance) [best, distance] = [point, d];
    }
    return best;
  };
  // y = x, across the whole range both axes share.
  const diagonal = [Math.max(x.low, y.low), Math.min(x.high, y.high)] as const;
  // The quadrants in the plot's own layout: up is a better descendant, right a better arrival.
  const quadrants: Quadrant[] = [
    { label: 'Only a descendant better', key: 'false true' },
    { label: 'Both better', key: 'true true' },
    { label: 'Neither', key: 'false false' },
    { label: 'Only the arrival better', key: 'true false' },
  ].map(({ label, key }) => ({
    label,
    key,
    count: points.filter((point) => side(point) === key).length,
    on: !off.includes(key),
    toggle: () => {
      flip([key], off.includes(key));
      setOff((old) => (old.includes(key) ? old.filter((item) => item !== key) : [...old, key]));
      setPicked(null);
    },
  }));
  return (
    <div className="scatter-plot">
      <div className="scatter-body">
        <div ref={box} className="scatter-stage">
          <svg className="scatter-axes" viewBox={`0 0 ${width} ${height}`} height={height} aria-hidden="true">
            {x.ticks.map((tick) => (
              <g key={`x${tick}`} className={tick === 0 ? 'scatter-zero' : undefined}>
                <line x1={x.at(tick)} x2={x.at(tick)} y1={pad.top} y2={height - pad.bottom} />
                {(!narrow || tick === 0 || tick === x.ticks[0] || tick === x.ticks.at(-1)) && (
                  <text x={x.at(tick)} y={height - pad.bottom + 16} textAnchor="middle">
                    {signedGain(tick)}
                  </text>
                )}
              </g>
            ))}
            {y.ticks.map((tick) => (
              <g key={`y${tick}`} className={tick === 0 ? 'scatter-zero' : undefined}>
                <line x1={pad.left} x2={width - pad.right} y1={y.at(tick)} y2={y.at(tick)} />
                <text x={pad.left - 6} y={y.at(tick) + 4} textAnchor="end">
                  {signedGain(tick)}
                </text>
              </g>
            ))}
            {diagonal[1] > diagonal[0] && (
              <line className="scatter-diagonal" x1={x.at(diagonal[0])} y1={y.at(diagonal[0])} x2={x.at(diagonal[1])} y2={y.at(diagonal[1])} />
            )}
            <text className="scatter-title" x={(pad.left + width - pad.right) / 2} y={height - 8} textAnchor="middle">
              On arrival, against the island’s leader →
            </text>
            <text className="scatter-title" x={-(pad.top + height - pad.bottom) / 2} y={14} transform="rotate(-90)" textAnchor="middle">
              Best descendant, against the leader →
            </text>
          </svg>
          <canvas
            ref={canvas}
            className="scatter-canvas"
            style={{ height }}
            role="img"
            aria-label="Each migrant by how it arrived and how its best descendant did, against the island's leader"
            {...pointerHandlers(nearest, setHover, setPicked)}
          />
          {hover && (
            <FloatingTip x={hover.x} y={hover.y}>
              <Tip gains={hover.found} />
            </FloatingTip>
          )}
        </div>
        {picked && (
          <TapDetails label="Picked migrant" onClose={() => setPicked(null)}>
            <Tip gains={picked} />
          </TapDetails>
        )}
        <div className="scatter-key" role="group" aria-label="Migrants in each quadrant: switch each quadrant's points on or off">
          {quadrants.map(({ label, key, count, on, toggle }) => (
            <button
              key={key}
              type="button"
              className={on ? undefined : 'scatter-key-off'}
              aria-pressed={on}
              title={`${on ? 'Hide' : 'Show'} ${label.toLowerCase()}`}
              onClick={toggle}
            >
              <b>{numberFormat.format(count)}</b>
              <span className="muted">{label}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="scatter-legend">
        <div className="scatter-legend-islands">
          <span className="muted">Receiving island</span>
          {[...new Set(points.map((point) => point.item.target))]
            .sort((a, b) => a - b)
            .map((island) => (
              <span key={island}>
                <i className="scatter-island-dot" style={{ background: islandColor(island) }} />
                {island}
              </span>
            ))}
        </div>
        <span className="scatter-legend-line">
          <i />
          Descendant better than the migrant
        </span>
      </div>
    </div>
  );
}
