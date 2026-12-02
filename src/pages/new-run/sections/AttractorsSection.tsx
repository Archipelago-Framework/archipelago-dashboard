import { useLayoutEffect, useRef, useState } from 'react';

import Icon from '@/components/Icon.tsx';
import type { Point } from '@/drawing.ts';
import { ATTRACTOR_FIELDS, type ClusterForm } from '@/pages/new-run/form.ts';
import { vars } from '@/style.ts';

import { Switch, type FieldProps } from './fields.tsx';

import './attractor-setup.css';

function EditableValue({ id, label, value, onChange, error, hint, decimal, disabled }: FieldProps) {
  const [editing, setEditing] = useState(false);
  const beforeEdit = useRef(value);
  const returnFocus = useRef(false);
  const button = useRef<HTMLButtonElement>(null);
  const help = `${id}-help`;

  useLayoutEffect(() => {
    if (!editing && returnFocus.current) {
      returnFocus.current = false;
      button.current?.focus();
    }
  }, [editing]);

  return (
    <div className="new-run-field">
      <label htmlFor={id}>{label}</label>
      {editing && !disabled ? (
        <input
          id={id}
          autoFocus
          className="attractor-setup-value-input numeric"
          inputMode={decimal ? 'decimal' : 'numeric'}
          value={value}
          aria-describedby={help}
          aria-invalid={Boolean(error)}
          spellCheck={false}
          onFocus={(event) => event.currentTarget.select()}
          onChange={(event) => onChange(event.target.value)}
          onBlur={() => setEditing(false)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' && event.key !== 'Escape') return;
            event.preventDefault();
            if (event.key === 'Escape') onChange(beforeEdit.current);
            returnFocus.current = true;
            setEditing(false);
          }}
        />
      ) : (
        <button
          ref={button}
          id={id}
          type="button"
          className="attractor-setup-value numeric"
          disabled={disabled}
          aria-label={`Edit ${label.toLowerCase()}`}
          aria-describedby={`${id}-value ${help}`}
          aria-invalid={Boolean(error)}
          onClick={() => {
            beforeEdit.current = value;
            setEditing(true);
          }}
        >
          <span id={`${id}-value`}>{value || '—'}</span>
          <Icon name="pencil" size={14} />
        </button>
      )}
      <small id={help} className={error ? 'field-error' : undefined}>
        {error ?? hint}
      </small>
    </div>
  );
}

const SAMPLE_EVALUATIONS = [0, 40, 125, 225, 495];
const SAMPLE_X_SCALE = 232 / SAMPLE_EVALUATIONS.at(-1)!;
const SAMPLE_TRACE = SAMPLE_EVALUATIONS.slice(1).map((end, index) => {
  const start = SAMPLE_EVALUATIONS[index]!;
  return { gap: end - start, from: 14 + start * SAMPLE_X_SCALE, to: 14 + end * SAMPLE_X_SCALE, y: 23 + index * 13 };
});
const TRACE_PATH = `M${SAMPLE_TRACE.map(({ from, to, y }) => `${from},${y}H${to}`).join('L')}`;

function GapPreview({ minimum, disabled, onChange }: { minimum: number | null; disabled: boolean; onChange: (value: string) => void }) {
  const qualifying = minimum === null ? 0 : SAMPLE_TRACE.filter(({ gap }) => gap >= minimum).length;
  return (
    <figure className="attractor-setup-preview">
      <svg viewBox="0 0 260 80" aria-hidden="true">
        <path className="attractor-setup-trace" d={TRACE_PATH} />
        {SAMPLE_TRACE.map(({ gap, from, to, y }) => {
          const qualifies = minimum !== null && gap >= minimum;
          const middle = (from + to) / 2;
          const hitWidth = Math.max(28, to - from);
          const choose = () => {
            if (!disabled) onChange(String(gap));
          };
          return (
            <g
              key={gap}
              className="attractor-setup-interval"
              data-qualifies={qualifies}
              data-selected={minimum === gap}
              data-disabled={disabled}
              onClick={choose}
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
            disabled={disabled}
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

const PRECISION_MIN_EXPONENT = -6;
const PRECISION_STEPS_PER_DECADE = 100;
const PRECISION_MAX_STEP = PRECISION_STEPS_PER_DECADE * 2;

function PrecisionPreview({ precision, disabled, onChange }: { precision: number | null; disabled: boolean; onChange: (value: string) => void }) {
  const groups = sampleLocations(precision ?? 0);
  const clusters = groups.filter((points) => points.length > 1);
  const byRepresentative = new Map(clusters.map((points) => [points[0], points]));
  const grouped = new Set(clusters.flat());
  const step =
    precision === null
      ? PRECISION_MAX_STEP / 2
      : Math.min(PRECISION_MAX_STEP, Math.max(0, Math.round((Math.log10(precision) - PRECISION_MIN_EXPONENT) * PRECISION_STEPS_PER_DECADE)));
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
          max={PRECISION_MAX_STEP}
          value={step}
          aria-label="Adjust coordinate precision"
          aria-valuetext={precision === null ? 'Choose a coordinate precision' : String(precision)}
          disabled={disabled}
          style={vars({ '--fill': `${(step / PRECISION_MAX_STEP) * 100}%` })}
          onChange={(event) => {
            const next = 10 ** (PRECISION_MIN_EXPONENT + Number(event.target.value) / PRECISION_STEPS_PER_DECADE);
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
  onChange: (update: (current: ClusterForm['attractors']) => ClusterForm['attractors']) => void;
};

export default function AttractorsSection({ attractors, errors, onChange }: Props) {
  const { enabled } = attractors;

  return (
    <section className="new-run-step" aria-labelledby="attractor-setup-heading">
      <div className="attractor-setup-heading">
        <h2 id="attractor-setup-heading">Attractors</h2>
        <button
          type="button"
          className="attractor-setup-switch"
          role="switch"
          aria-checked={enabled}
          onClick={() => onChange((current) => ({ ...current, enabled: !current.enabled }))}
        >
          <span>Enable attractor analysis</span>
          <Switch on={enabled} />
        </button>
      </div>
      <p className="new-run-step-description">Find stalls in each island’s best fitness after the run finishes.</p>
      <div className="attractor-setup-grid" data-disabled={!enabled}>
        {ATTRACTOR_FIELDS.map(({ key, label, rule, hint }) => {
          const error = errors[`clustering.attractors.${key}`];
          const value = enabled && !error ? Number(attractors[key]) : null;
          const setValue = (text: string) => onChange((current) => ({ ...current, [key]: text }));
          return (
            <div className="attractor-setup-tile" key={key}>
              <EditableValue
                id={`f-attractors-${key}`}
                label={label}
                value={attractors[key]}
                onChange={setValue}
                error={error}
                hint={hint}
                decimal={!rule.int}
                disabled={!enabled}
              />
              {key === 'min_stall_evaluations' ? (
                <GapPreview minimum={value} disabled={!enabled} onChange={setValue} />
              ) : (
                <PrecisionPreview precision={value} disabled={!enabled} onChange={setValue} />
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
