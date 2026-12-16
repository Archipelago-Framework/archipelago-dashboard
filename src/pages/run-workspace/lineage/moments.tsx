import type { CSSProperties, MouseEvent } from 'react';

import { fitness, numberFormat } from '@/format.ts';

import type { LineageMoment as Kind } from '@/types.ts';

import { MOVES_MARKED, type Moment } from './dominant.ts';
import { percent } from './lineage.ts';
import { IslandName, LineageTip, type TipRow } from './tips.tsx';

// Algorithm names kept in capitals inside operator names.
const ACRONYMS = new Set(['de', 'pso', 'ga', 'es', 'cma']);

// Each kind's symbol, drawn around (0, 0).
const SYMBOLS: Record<Kind, string> = {
  founder: 'M0,-2.5 a2.5,2.5 0 1,0 0.01,0 Z',
  migration: 'M-4,0 H3.5 M0.5,-3 L3.5,0 L0.5,3',
  improvement: 'M0,-4 L4,3 H-4 Z',
  best: 'M0,-4.5 L4.5,0 L0,4.5 L-4.5,0 Z',
};
const LABELS: Record<Kind, string> = {
  founder: 'Founder',
  migration: 'Moved to another island',
  improvement: 'Biggest improvements',
  best: 'The best',
};

// de_trial becomes DE Trial.
const operatorName = (key: string) =>
  key
    .split('_')
    .map((word) => (ACRONYMS.has(word) ? word.toUpperCase() : word.charAt(0).toUpperCase() + word.slice(1)))
    .join(' ');

function MomentSymbol({ kind }: { kind: Kind }) {
  return <path className={`moment-symbol ${kind}`} d={SYMBOLS[kind]} />;
}

function SymbolIcon({ kind }: { kind: Kind }) {
  return (
    <svg width={18} height={18} viewBox="-9 -9 18 18" aria-hidden>
      <circle r={8} className="moment-disc" />
      <MomentSymbol kind={kind} />
    </svg>
  );
}

type MarkProps = {
  moment: Moment;
  x: number;
  y: number;
  from: number;
  delay: string;
  onHover: (moment: Moment | null) => void;
  picked: boolean;
  onPick: (event: MouseEvent) => void;
};

export function MomentMark({ moment, x, y, from, delay, onHover, picked, onPick }: MarkProps) {
  return (
    <g
      className={`moment-mark${picked ? ' moment-mark-picked' : ''}`}
      style={{ '--delay': delay } as CSSProperties}
      onPointerEnter={(event) => event.pointerType !== 'touch' && onHover(moment)}
      onPointerLeave={(event) => event.pointerType !== 'touch' && onHover(null)}
      onClick={onPick}
    >
      <line className="moment-stem" x1={x} x2={x} y1={from} y2={y} pathLength={1} />
      <circle className="moment-ripple" cx={x} cy={y} r={8} />
      <g className="moment-head">
        <circle cx={x} cy={y} r={8} className="moment-disc" />
        <g transform={`translate(${x},${y})`}>
          <MomentSymbol kind={moment.kind} />
        </g>
      </g>
    </g>
  );
}

// `total` counts every move, drawn or not.
export function MomentKey({ moments, total }: { moments: Moment[]; total: number }) {
  const shown = new Set(moments.map((moment) => moment.kind));
  return (
    <p className="moment-key">
      <span>
        <i className="moment-key-line" />
        Dominant lineage
      </span>
      {(Object.keys(LABELS) as Kind[])
        .filter((kind) => shown.has(kind))
        .map((kind) => (
          <span key={kind}>
            <SymbolIcon kind={kind} />
            {kind === 'migration' && total > MOVES_MARKED ? `The ${MOVES_MARKED} of ${total} moves that carried the most of it` : LABELS[kind]}
          </span>
        ))}
    </p>
  );
}

export function MomentTip({ moment: { step, kind, before }, title, length }: { moment: Moment; title: string; length: number }) {
  const change = before && before.fitness !== 0 ? Math.abs((step.fitness - before.fitness) / before.fitness) : null;
  const head = (
    <>
      <SymbolIcon kind={kind} />
      {kind === 'best' ? title : kind === 'founder' ? 'Founder' : kind === 'migration' ? 'Moved to another island' : 'Improvement'}
    </>
  );
  const others: TipRow[] = step.others.map((other) => [`From its other parent, on Island ${other.island_id}`, percent(other.share)]);
  const share: TipRow = ['Share of the best through it', percent(step.share)];
  if (kind === 'migration' && before)
    return (
      <LineageTip
        head={head}
        hero={
          <>
            <IslandName island={before.island_id} />→<IslandName island={step.island_id} />
          </>
        }
        rows={[
          [`Left Island ${before.island_id} at its generation`, before.generation],
          [`Reached Island ${step.island_id} at its generation`, step.generation],
          ['Fitness it carried', fitness(step.fitness)],
          share,
        ]}
      />
    );
  const where: TipRow[] = [
    ['Island', <IslandName key="island" island={step.island_id} />],
    ['Generation', step.generation],
  ];
  if (kind === 'improvement' && before)
    return (
      <LineageTip
        head={head}
        hero={
          <>
            {fitness(before.fitness)} → {fitness(step.fitness)}
            {change !== null && <small>{percent(change)} better</small>}
          </>
        }
        rows={[...where, ['Made by', operatorName(step.operator ?? 'evaluation')], ...others, share]}
      />
    );
  return (
    <LineageTip
      head={head}
      hero={
        <>
          {fitness(step.fitness)}
          <small>fitness</small>
        </>
      }
      rows={[
        ...where,
        ...others,
        share,
        ...(kind === 'best' ? [['Ancestors on its dominant lineage', numberFormat.format(length - 1)] as TipRow] : []),
      ]}
    />
  );
}
