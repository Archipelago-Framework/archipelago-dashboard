import { useRef, type PointerEvent } from 'react';

import type { AttractorKey, ClusterForm } from '@/pages/new-run/form.ts';
import { arrowStep } from '@/pages/new-run/shared.ts';

import { InlineNumber } from './fields.tsx';

import './attractors.css';

const WIDTH = 360;
const HEIGHT = 122;
// The ruler runs under the plot, as wide as it, so its length can be held against anything drawn above.
const RULER_Y = 110;
const LEFT = 14;
const RIGHT = WIDTH - 14;

// A sample island's best fitness: how many evaluations each best held before the next improvement.
const PLATEAUS = [30, 70, 125, 45, 210, 160];
const TOTAL = PLATEAUS.reduce((sum, length) => sum + length, 0);
const EVALUATION_PX = (RIGHT - LEFT) / TOTAL;
const STEPS = PLATEAUS.map((length, i) => {
  const start = PLATEAUS.slice(0, i).reduce((sum, each) => sum + each, 0);
  return { length, from: LEFT + start * EVALUATION_PX, to: LEFT + (start + length) * EVALUATION_PX, y: 20 + i * 10 };
});
const TRACE = `M${STEPS.map(({ from, to, y }) => `${from},${y}H${to}`).join('L')}`;
const BASELINE = 82;

// Sample continuous solutions, one pixel for each millionth of a coordinate unit, so the ruler is drawn to the figure's scale.
const POINTS: [number, number][] = [
  [26, 26],
  [30, 32],
  [66, 48],
  [74, 42],
  [88, 54],
  [134, 22],
  [172, 36],
  [214, 56],
  [217, 52],
  [256, 28],
  [284, 50],
  [314, 38],
  [342, 24],
];

// Points join the first location whose representative is within the tolerance in every coordinate, as the analysis does.
function locations(tolerance: number) {
  const groups: number[][] = [];
  POINTS.forEach(([x, y], i) => {
    const group = groups.find((members) => {
      const [gx, gy] = POINTS[members[0]!]!;
      return Math.max(Math.abs(x - gx), Math.abs(y - gy)) < tolerance;
    });
    if (group) group.push(i);
    else groups.push([i]);
  });
  return groups;
}

// A bar as long as the setting, on the figure's own scale.
// Dragging its end sets the value.
function Ruler({
  length,
  max,
  label,
  valueText,
  onLength,
  onStep,
}: {
  length: number;
  max: number;
  label: string;
  // Null while the typed value is invalid, so the ruler shows no label.
  valueText: string | null;
  onLength: (length: number) => void;
  onStep: (delta: number) => void;
}) {
  const dragging = useRef(false);
  const lengthAt = (event: PointerEvent<SVGElement>) => {
    const svg = event.currentTarget.ownerSVGElement!.getBoundingClientRect();
    return Math.min(max, Math.max(0, ((event.clientX - svg.left) * WIDTH) / svg.width - LEFT));
  };
  const end = LEFT + Math.min(length, max);
  const drag = {
    onPointerDown: (event: PointerEvent<SVGElement>) => {
      event.currentTarget.setPointerCapture(event.pointerId);
      dragging.current = true;
    },
    onPointerMove: (event: PointerEvent<SVGElement>) => dragging.current && onLength(lengthAt(event)),
    onPointerUp: () => (dragging.current = false),
    onPointerCancel: () => (dragging.current = false),
    onLostPointerCapture: () => (dragging.current = false),
  };
  return (
    <g className="attractor-setup-ruler">
      <line className="attractor-setup-ruler-track" x1={LEFT} x2={LEFT + max} y1={RULER_Y} y2={RULER_Y} />
      <line className="attractor-setup-ruler-bar" x1={LEFT} x2={end} y1={RULER_Y} y2={RULER_Y} />
      <line className="attractor-setup-ruler-tick" x1={LEFT} x2={LEFT} y1={RULER_Y - 5} y2={RULER_Y + 5} />
      <text x={Math.min(Math.max(end, LEFT + 34), RIGHT - 34)} y={RULER_Y - 13}>
        {valueText}
      </text>
      <circle className="attractor-setup-ruler-grip" cx={end} cy={RULER_Y} r={6} aria-hidden="true" {...drag} />
      <circle
        className="attractor-setup-ruler-handle"
        cx={end}
        cy={RULER_Y}
        r={6}
        tabIndex={0}
        role="slider"
        aria-label={label}
        aria-valuetext={valueText ?? 'Not set'}
        {...drag}
        onKeyDown={(event) => {
          const delta = arrowStep(event, true);
          if (!delta) return;
          event.preventDefault();
          onStep(delta);
        }}
      />
    </g>
  );
}

function StallFigure({ minimum, onChange }: { minimum: number | null; onChange: (value: string) => void }) {
  const counted = minimum === null ? 0 : PLATEAUS.filter((length) => length >= minimum).length;
  return (
    <figure className="attractor-setup-figure">
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`}>
        {STEPS.map(({ length, from, to, y }) => {
          const counts = minimum !== null && length >= minimum;
          return (
            <g key={from} className="attractor-setup-stall" data-counts={counts}>
              <rect x={from} y={y} width={to - from} height={BASELINE - y} />
              <text x={(from + to) / 2} y={y - 5}>
                {length}
              </text>
            </g>
          );
        })}
        <path className="attractor-setup-trace" d={TRACE} />
        {STEPS.map(({ length, from, to, y }) => (
          <line
            key={from}
            className="attractor-setup-trace-lit"
            data-counts={minimum !== null && length >= minimum}
            x1={from}
            x2={to}
            y1={y}
            y2={y}
            pathLength={1}
          />
        ))}
        <Ruler
          length={(minimum ?? 0) * EVALUATION_PX}
          max={RIGHT - LEFT}
          label="Minimum stall length"
          valueText={minimum === null ? null : `${minimum} evaluations`}
          onLength={(length) => onChange(String(Math.max(1, Math.round(length / EVALUATION_PX / 5) * 5)))}
          onStep={(delta) => onChange(String(Math.max(1, (minimum ?? 0) + delta * 5)))}
        />
      </svg>
      <figcaption>
        <span>Sample best fitness</span>
        {minimum !== null && (
          <strong key={counted}>
            {counted} of {PLATEAUS.length} count as stalls
          </strong>
        )}
      </figcaption>
    </figure>
  );
}

function ToleranceFigure({ tolerance, onChange }: { tolerance: number | null; onChange: (value: string) => void }) {
  const pixels = (tolerance ?? 0) * 1_000_000;
  const groups = locations(pixels);
  const set = (value: number) => onChange(String(Number(Math.min((RIGHT - LEFT) / 1_000_000, Math.max(1e-6, value)).toPrecision(2))));
  return (
    <figure className="attractor-setup-figure">
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`}>
        {groups.map((members) => {
          const xs = members.map((i) => POINTS[i]![0]);
          const ys = members.map((i) => POINTS[i]![1]);
          const x = Math.min(...xs) - 9;
          const y = Math.min(...ys) - 9;
          return (
            <rect
              key={members[0]}
              className="attractor-setup-location"
              data-shared={members.length > 1}
              x={x}
              y={y}
              width={Math.max(...xs) + 9 - x}
              height={Math.max(...ys) + 9 - y}
              rx={9}
            />
          );
        })}
        {POINTS.map(([x, y], i) => (
          <circle
            key={i}
            className="attractor-setup-point"
            data-shared={groups.some((members) => members.length > 1 && members.includes(i))}
            cx={x}
            cy={y}
            r={3.2}
          />
        ))}
        <Ruler
          length={pixels}
          max={RIGHT - LEFT}
          label="Location tolerance"
          valueText={tolerance === null ? null : `± ${tolerance}`}
          onLength={(length) => set(length / 1_000_000)}
          onStep={(delta) => set((tolerance ?? 1e-5) * 10 ** (delta / 10))}
        />
      </svg>
      <figcaption>
        <span>Sample solutions</span>
        {tolerance !== null && (
          <strong key={groups.length}>
            {groups.length} {groups.length === 1 ? 'location' : 'locations'}
          </strong>
        )}
      </figcaption>
    </figure>
  );
}

type Props = {
  attractors: ClusterForm['attractors'];
  errors: Record<string, string>;
  setAttractorText: (key: AttractorKey) => (value: string) => void;
};

// Each setting is a sentence with its number typed in, over a figure whose ruler is the same value drawn to scale.
export default function AttractorsSection({ attractors, errors, setAttractorText }: Props) {
  const stallError = errors['clustering.attractors.min_stall_evaluations'];
  const toleranceError = errors['clustering.attractors.coordinate_epsilon'];
  const minimum = stallError ? null : Number(attractors.min_stall_evaluations);
  const tolerance = toleranceError ? null : Number(attractors.coordinate_epsilon);
  const setMinimum = setAttractorText('min_stall_evaluations');
  const setTolerance = setAttractorText('coordinate_epsilon');
  return (
    <section className="new-run-step">
      <h2>Attractors</h2>
      <p className="new-run-step-description">After the run, find where each island’s best fitness got stuck and how long it stayed there.</p>
      <div className="attractor-setup">
        <div className="attractor-setup-setting">
          <h3>Minimum stall length</h3>
          <p className="attractor-setup-sentence">
            Count a stall when an island’s best holds for at least{' '}
            <InlineNumber
              label="Minimum stall length"
              value={attractors.min_stall_evaluations}
              onChange={setMinimum}
              onStep={(delta) => setMinimum(String(Math.max(1, (minimum ?? 0) + delta)))}
              invalid={Boolean(stallError)}
              minLength={String(TOTAL).length}
            />{' '}
            evaluations.
          </p>
          {stallError && <span className="field-error">{stallError}</span>}
          <StallFigure minimum={minimum} onChange={setMinimum} />
        </div>
        <div className="attractor-setup-setting">
          <h3>Location tolerance</h3>
          <p className="attractor-setup-sentence">
            Treat continuous solutions within{' '}
            <InlineNumber
              label="Location tolerance"
              value={attractors.coordinate_epsilon}
              onChange={setTolerance}
              onStep={(delta) => setTolerance(String(Number(((tolerance ?? 1e-5) * 10 ** (delta / 10)).toPrecision(2))))}
              invalid={Boolean(toleranceError)}
              minLength={'0.0000012'.length}
            />{' '}
            of each other in every coordinate as one location.
          </p>
          {toleranceError && <span className="field-error">{toleranceError}</span>}
          <ToleranceFigure tolerance={tolerance} onChange={setTolerance} />
        </div>
      </div>
    </section>
  );
}
