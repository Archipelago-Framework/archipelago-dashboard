import { useMemo, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';

import { islandColor } from '@/colors.ts';
import { fitness, numberFormat, plural } from '@/format.ts';
import { usePhoneLayout } from '@/responsive.ts';
import type { LonAnalysis } from '@/types.ts';

import AnalysisInfo from '../AnalysisInfo.tsx';
import FloatingTip from '../FloatingTip.tsx';
import { IslandSwatch, TapDetails } from '../shared.tsx';
import { FUNNEL_COLORS, funnelSlots } from './optimaScene.ts';

import './island-bests.css';

type Bottom = { value: number; color: string; size: number; global: boolean };
type Depth = LonAnalysis['depths'][number];

type BestsScale = {
  bottoms: Bottom[];
  depths: Depth[];
  // A value's place from the best (0) to the worst (100).
  at: (value: number) => number;
  best: number;
  worst: number;
  // What an island's value line says after its fitness.
  note: (depth: Depth) => string;
  picked: number | null;
  onPick: (index: number | null) => void;
};

// A funnel bottom on a track: a mouse hovers it for its card, a tap opens the card under the chart.
function BottomTick({
  bottom,
  index,
  at,
  tall,
  picked,
  onPick,
  onHover,
}: {
  bottom: Bottom;
  index: number;
  at: number;
  tall: boolean;
  picked: boolean;
  onPick: (index: number | null) => void;
  onHover?: (hover: { index: number; x: number; y: number } | null) => void;
}) {
  const show = (event: PointerEvent) => event.pointerType !== 'touch' && onHover?.({ index, x: event.clientX, y: event.clientY });
  return (
    <button
      type="button"
      className={`optima-depth-bottom${tall ? ' optima-depth-global' : ''}`}
      style={{ '--at': `${at}%`, '--delay': `${index * 20}ms`, '--funnel': bottom.color } as CSSProperties}
      aria-label={`${bottom.global ? 'Global optimum' : 'Funnel bottom'} ${fitness(bottom.value)}`}
      aria-pressed={picked}
      onPointerEnter={show}
      onPointerMove={show}
      onPointerLeave={() => onHover?.(null)}
      onPointerDown={(event) => event.pointerType === 'touch' && onPick(picked ? null : index)}
    >
      <i />
    </button>
  );
}

function IslandValue({ depth, note }: { depth: Depth; note: string }) {
  return (
    <span className="optima-value">
      <b>{fitness(depth.fitness)}</b>
      <span className="muted"> · {note}</span>
    </span>
  );
}

function Ends({ best, worst }: { best: number; worst: number }) {
  return (
    <div className="bests-ends muted">
      <span>{fitness(best)} · better</span>
      <span>worse · {fitness(worst)}</span>
    </div>
  );
}

// Phones draw one shared line: the bottoms above it, each island's best as a numbered dot below it on a stem up to the line.
// Dots that would touch drop to a row of their own.
// `details` is the picked bottom's card, shown under the line before the values.
function BestsLine({ bottoms, depths, at, best, worst, note, picked, onPick, details }: BestsScale & { details: ReactNode }) {
  const ends: number[] = [];
  const placed = [...depths]
    .sort((a, b) => at(a.fitness) - at(b.fitness))
    .map((depth) => {
      const x = at(depth.fitness);
      let level = ends.findIndex((end) => x - end >= 9);
      if (level < 0) level = ends.push(x) - 1;
      else ends[level] = x;
      return { depth, x, top: 32 + level * 24 };
    });
  return (
    <div className="bests-line">
      <div className="bests-line-plot" style={{ height: 34 + ends.length * 24 }}>
        <div className="optima-depth-track">
          {bottoms.map((bottom, i) => (
            <BottomTick key={i} bottom={bottom} index={i} at={at(bottom.value)} tall={bottom.global} picked={picked === i} onPick={onPick} />
          ))}
        </div>
        {/* The stems come first so every dot sits over them. */}
        {placed.map(({ depth, x, top }) => (
          <i key={depth.island} className="bests-line-stem" style={{ '--at': `${x}%`, height: top - 22 } as CSSProperties} />
        ))}
        {placed.map(({ depth, x, top }) => (
          <span
            key={depth.island}
            className="bests-line-marker"
            style={{ '--at': `${x}%`, top, background: islandColor(depth.island) } as CSSProperties}
          >
            {depth.island}
          </span>
        ))}
      </div>
      <Ends best={best} worst={worst} />
      {details}
      <ul className="bests-line-list">
        {depths.map((depth) => (
          <li key={depth.island}>
            <span className="optima-label">
              <IslandSwatch island={depth.island} />
              Island {depth.island}
            </span>
            <IslandValue depth={depth} note={note(depth)} />
          </li>
        ))}
      </ul>
    </div>
  );
}

// A funnel bottom's card: its fitness, how many optima drain to it, and how many islands got past it.
function BottomCard({ bottom, depths, maximising }: { bottom: Bottom; depths: LonAnalysis['depths']; maximising: boolean }) {
  const past = depths.filter((depth) => (maximising ? depth.fitness > bottom.value : depth.fitness < bottom.value)).length;
  const reached = depths.filter((depth) => depth.fitness === bottom.value).length;
  return (
    <div className="tip-card">
      <div className="tip-card-head tip-card-line">
        <i style={{ background: bottom.color }} />
        {bottom.global ? 'Global optimum' : 'Funnel bottom'}
      </div>
      <div className="tip-card-figures">
        <div>
          <b>{fitness(bottom.value)}</b>
          <span className="muted">fitness</span>
        </div>
        <div>
          <b>{numberFormat.format(bottom.size)}</b>
          <span className="muted">{bottom.size === 1 ? 'optimum drains to it' : 'optima drain to it'}</span>
        </div>
      </div>
      <div className="tip-card-line muted">
        {bottom.global
          ? `${numberFormat.format(reached)} of ${plural(depths.length, 'island')} reached it`
          : `${numberFormat.format(past)} of ${plural(depths.length, 'island')} got past it${reached ? `, ${numberFormat.format(reached)} stopped at it` : ''}`}
      </div>
    </div>
  );
}

// Each island's best basin against the reference LON's funnel bottoms: rows on laptops, one shared line on phones.
export default function IslandBests({ landscape, maximising }: { landscape: LonAnalysis; maximising: boolean }) {
  const { optima } = landscape.reference;
  // Each bottom in its funnel's colour from the Reference LON legend.
  const bottoms = useMemo(() => {
    const { slotOf } = funnelSlots(optima);
    const sizes = new Map<string, number>();
    for (const optimum of optima) sizes.set(optimum.funnel, (sizes.get(optimum.funnel) ?? 0) + 1);
    return optima
      .filter((optimum) => optimum.kind !== 'optimum')
      .map((optimum): Bottom => ({
        value: optimum.fitness,
        color: FUNNEL_COLORS[slotOf(optimum.id)]!,
        size: sizes.get(optimum.id) ?? 1,
        global: optimum.kind === 'global',
      }));
  }, [optima]);
  // A mouse shows a bottom's card by the pointer; a tap opens it under the chart.
  const [hover, setHover] = useState<{ index: number; x: number; y: number } | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const phone = usePhoneLayout();
  const values = [...bottoms.map((bottom) => bottom.value), ...landscape.depths.map((depth) => depth.fitness)];
  const best = maximising ? Math.max(...values) : Math.min(...values);
  const worst = maximising ? Math.min(...values) : Math.max(...values);
  // Better on the left, zoomed to the funnel bottoms and island bests.
  const at = (value: number) => (best === worst ? 50 : (100 * (value - best)) / (worst - best));
  const note = (depth: LonAnalysis['depths'][number]) =>
    landscape.target !== null && depth.fitness === landscape.target
      ? 'the global optimum'
      : `better than ${numberFormat.format(depth.deeper_than)} of ${numberFormat.format(bottoms.length)}`;
  // On phones the picked bottom's card sits under the line, before the values; on laptops under the rows.
  const details = picked !== null && bottoms[picked] && (
    <TapDetails label="Picked funnel bottom" onClose={() => setPicked(null)}>
      <BottomCard bottom={bottoms[picked]!} depths={landscape.depths} maximising={maximising} />
    </TapDetails>
  );
  return (
    <section className="card" aria-label="Island bests">
      <div className="card-header optima-bests-head">
        <div className="card-heading">
          <h3>Island bests</h3>
          <span className="muted">against {plural(bottoms.length, 'funnel bottom')}</span>
        </div>
        <AnalysisInfo title="Island bests" className="card-header-end">
          <p>
            Each island’s best basin over the run, on the same scale as the reference LON’s funnel bottoms: the optima its search chains couldn’t
            escape. Beating most bottoms means the island got past where a local search alone gets stuck.
          </p>
        </AnalysisInfo>
      </div>
      {!phone ? (
        <div className="optima-rows">
          {/* Each bottom's line runs down through every island's track, so an island's best reads against it. */}
          <div className="optima-depth-guides" style={{ gridRow: `1 / ${landscape.depths.length + 2}` }} aria-hidden="true">
            {bottoms.map(({ value, color }, i) => (
              <i
                key={i}
                className={landscape.target !== null && value === landscape.target ? 'optima-depth-global' : undefined}
                style={{ '--at': `${at(value)}%`, '--funnel': color } as CSSProperties}
              />
            ))}
          </div>
          <div className="optima-row" style={{ gridRow: 1 }}>
            <span className="optima-label muted">Funnel bottoms</span>
            <div className="optima-depth-track">
              {bottoms.map((bottom, i) => (
                <BottomTick
                  key={i}
                  bottom={bottom}
                  index={i}
                  at={at(bottom.value)}
                  tall={landscape.target !== null && bottom.value === landscape.target}
                  picked={picked === i}
                  onPick={setPicked}
                  onHover={setHover}
                />
              ))}
            </div>
            <span />
          </div>
          {landscape.depths.map((depth, row) => (
            <div className="optima-row" key={depth.island} style={{ gridRow: row + 2 }}>
              <span className="optima-label">
                <IslandSwatch island={depth.island} />
                Island {depth.island}
              </span>
              <div className="optima-depth-track">
                <b
                  style={
                    { '--at': `${at(depth.fitness)}%`, '--delay': `${250 + row * 90}ms`, background: islandColor(depth.island) } as CSSProperties
                  }
                />
              </div>
              <span className="optima-value">
                <b>{fitness(depth.fitness)}</b>
                <span className="muted"> · {note(depth)}</span>
              </span>
            </div>
          ))}
          <div className="optima-row optima-depth-ends muted" style={{ gridRow: landscape.depths.length + 2 }}>
            <div>
              <span>{fitness(best)} · better</span>
              <span>worse · {fitness(worst)}</span>
            </div>
          </div>
        </div>
      ) : (
        <BestsLine
          bottoms={bottoms}
          depths={landscape.depths}
          at={at}
          best={best}
          worst={worst}
          note={note}
          picked={picked}
          onPick={setPicked}
          details={details}
        />
      )}
      {hover && bottoms[hover.index] && (
        <FloatingTip x={hover.x} y={hover.y}>
          <BottomCard bottom={bottoms[hover.index]!} depths={landscape.depths} maximising={maximising} />
        </FloatingTip>
      )}
      {!phone && details}
      <div className="optima-depth-legend muted">
        <span>
          <i />
          Funnel bottom
        </span>
        <span>
          <i className="optima-depth-key-island" />
          An island’s best basin
        </span>
      </div>
    </section>
  );
}
