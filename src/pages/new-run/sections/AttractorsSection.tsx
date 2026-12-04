import type { Point } from '@/drawing.ts';
import { ATTRACTOR_FIELDS, type AttractorKey, type ClusterForm } from '@/pages/new-run/form.ts';
import { vars } from '@/style.ts';

import { NumberField } from './fields.tsx';

import './attractor-setup.css';

const SAMPLE_EVALUATIONS = [0, 40, 125, 225, 495];
const SAMPLE_X_SCALE = 232 / SAMPLE_EVALUATIONS.at(-1)!;
const SAMPLE_TRACE = SAMPLE_EVALUATIONS.slice(1).map((end, index) => {
  const start = SAMPLE_EVALUATIONS[index]!;
  return { gap: end - start, from: 14 + start * SAMPLE_X_SCALE, to: 14 + end * SAMPLE_X_SCALE, y: 23 + index * 13 };
});
const TRACE_PATH = `M${SAMPLE_TRACE.map(({ from, to, y }) => `${from},${y}H${to}`).join('L')}`;

function GapPreview({ minimum, onChange }: { minimum: number | null; onChange: (value: string) => void }) {
  const qualifying = minimum === null ? 0 : SAMPLE_TRACE.filter(({ gap }) => gap >= minimum).length;
  return (
    <figure className="attractor-setup-preview">
      <svg viewBox="0 0 260 80" aria-hidden="true">
        <path className="attractor-setup-trace" d={TRACE_PATH} />
        {SAMPLE_TRACE.map(({ gap, from, to, y }) => {
          const qualifies = minimum !== null && gap >= minimum;
          const middle = (from + to) / 2;
          const hitWidth = Math.max(28, to - from);
          return (
            <g
              key={gap}
              className="attractor-setup-interval"
              data-qualifies={qualifies}
              data-selected={minimum === gap}
              onClick={() => onChange(String(gap))}
            >
              <rect className="attractor-setup-interval-hit" x={middle - hitWidth / 2} y={y - 17} width={hitWidth} height={24} rx={4} />
              <line x1={from} x2={to} y1={y} y2={y} />
            </g>
          );
        })}
      </svg>
      <div className="attractor-setup-preview-controls" role="group" aria-label="Sample stall gaps">
        {SAMPLE_TRACE.map(({ gap }) => (
          <button
            key={gap}
            type="button"
            aria-label={`Set minimum stall evaluations to ${gap}`}
            aria-pressed={minimum === gap}
            onClick={() => onChange(String(gap))}
          >
            {gap}
          </button>
        ))}
      </div>
      <figcaption>
        <span>Sample fitness trace</span>
        {minimum !== null && (
          <strong>
            {qualifying} of {SAMPLE_TRACE.length} gaps qualify
          </strong>
        )}
      </figcaption>
    </figure>
  );
}

// Sample coordinates are drawn in millionths of an original coordinate unit.
const SAMPLE_POINTS: Point[] = [
  [27, 43],
  [34, 36],
  [43, 48],
  [110, 31],
  [118, 37],
  [213, 43],
  [219, 36],
  [229, 50],
];

function sampleLocations(precision: number) {
  const groups: Point[][] = [];
  for (const point of SAMPLE_POINTS) {
    let nearest: Point[] | undefined;
    let closest = precision * 1_000_000;
    for (const group of groups) {
      const [x, y] = group[0]!;
      const distance = Math.max(Math.abs(point[0] - x), Math.abs(point[1] - y));
      if (distance < closest) {
        nearest = group;
        closest = distance;
      }
    }
    if (nearest) nearest.push(point);
    else groups.push([point]);
  }
  return groups;
}

// The slider spans 1e-6 to 1e-4 on a log scale, in 100 steps per decade.
function PrecisionPreview({ precision, onChange }: { precision: number | null; onChange: (value: string) => void }) {
  const groups = sampleLocations(precision ?? 0);
  const clusters = groups.filter((points) => points.length > 1);
  const byRepresentative = new Map(clusters.map((points) => [points[0], points]));
  const grouped = new Set(clusters.flat());
  const step = precision === null ? 100 : Math.min(200, Math.max(0, Math.round((Math.log10(precision) + 6) * 100)));
  return (
    <figure className="attractor-setup-preview">
      <svg viewBox="0 0 260 80" aria-hidden="true">
        {SAMPLE_POINTS.map((point) => {
          const cluster = byRepresentative.get(point);
          const points = cluster ?? [point];
          const xs = points.map(([x]) => x);
          const ys = points.map(([, y]) => y);
          const x = Math.min(...xs) - 6;
          const y = Math.min(...ys) - 6;
          return (
            <rect
              key={point[0]}
              className="attractor-setup-group"
              data-grouped={Boolean(cluster)}
              x={x}
              y={y}
              width={Math.max(...xs) - x + 6}
              height={Math.max(...ys) - y + 6}
              rx={5}
            />
          );
        })}
        {SAMPLE_POINTS.map((point) => (
          <circle key={point[0]} className="attractor-setup-point" data-grouped={grouped.has(point)} cx={point[0]} cy={point[1]} r={2.6} />
        ))}
      </svg>
      <div className="attractor-setup-preview-controls attractor-setup-precision-slider">
        <span aria-hidden="true">Tighter</span>
        <input
          type="range"
          min={0}
          max={200}
          value={step}
          aria-label="Adjust coordinate precision"
          aria-valuetext={precision === null ? 'Choose a coordinate precision' : String(precision)}
          style={vars({ '--fill': `${step / 2}%` })}
          onChange={(event) => {
            const next = 10 ** (-6 + Number(event.target.value) / 100);
            onChange(String(Number(next.toPrecision(3))));
          }}
        />
        <span aria-hidden="true">Looser</span>
      </div>
      <figcaption>
        <span>Sample continuous points</span>
        {precision !== null && (
          <strong>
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

export default function AttractorsSection({ attractors, errors, setAttractorText }: Props) {
  return (
    <section className="new-run-step">
      <h2>Attractors</h2>
      <p className="new-run-step-description">Find stalls in each island’s best fitness after the run finishes.</p>
      <div className="attractor-setup-grid">
        {ATTRACTOR_FIELDS.map(({ key, label, rule, hint }) => {
          const error = errors[`clustering.attractors.${key}`];
          const value = error ? null : Number(attractors[key]);
          return (
            <div className="attractor-setup-tile" key={key}>
              <NumberField
                id={`f-attractors-${key}`}
                label={label}
                value={attractors[key]}
                onChange={setAttractorText(key)}
                error={error}
                hint={hint}
                decimal={!rule.int}
              />
              {key === 'min_stall_evaluations' ? (
                <GapPreview minimum={value} onChange={setAttractorText(key)} />
              ) : (
                <PrecisionPreview precision={value} onChange={setAttractorText(key)} />
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
