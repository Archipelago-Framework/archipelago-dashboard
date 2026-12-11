import { useMemo, useState, type PointerEvent, type ReactNode } from 'react';

import { numberFormat } from '@/format.ts';
import { useSize } from '@/pages/run-workspace/charts/LineChart.tsx';
import { usePhoneLayout } from '@/responsive.ts';
import type { RunResult } from '@/types.ts';

import AnalysisInfo from '../AnalysisInfo.tsx';

import FloatingTip from '../FloatingTip.tsx';
import { ScrollRegion, TapDetails } from '../shared.tsx';
import OutcomeScatter from './OutcomeScatter.tsx';
import { BEAT, BEAT_KEYS, classify, countBy, gainsOf, TRACE, TRACE_KEYS, type Beat, type Classified, type Trace } from './outcomes.ts';
import './migrant-outcomes.css';

const percent = new Intl.NumberFormat('en', { style: 'percent', maximumFractionDigits: 0 });
const share = (count: number, total: number) => percent.format(total ? count / total : 0);

// What the pointer is on: one band, or a block on either side and every band through it.
type Focus = { beat?: Beat; trace?: Trace };
type Tip = { x: number; y: number; title: string; color: string; count: number };

const Scroll = ({ phone, children }: { phone: boolean; children: ReactNode }) =>
  phone ? <ScrollRegion label="Migrant flow chart">{children}</ScrollRegion> : <>{children}</>;

function PartCard({ part, total }: { part: Tip; total: number }) {
  return (
    <div className="tip-card">
      <div className="tip-card-head tip-card-line">
        <i style={{ background: part.color }} />
        {part.title}
      </div>
      <div className="tip-card-figures">
        <div>
          <b>{numberFormat.format(part.count)}</b>
          <span className="muted">{part.count === 1 ? 'migrant' : 'migrants'}</span>
        </div>
        <div>
          <b>{share(part.count, total)}</b>
          <span className="muted">of all migrants</span>
        </div>
      </div>
    </div>
  );
}

// Two columns of stacked blocks, with a band for every (against the leader, the leader later) pair.
function Flow({ items }: { items: Classified[] }) {
  const [box, size] = useSize();
  const phone = usePhoneLayout();
  // A phone scrolls a wider chart sideways, as the Lineage sankey does, so the bands keep room between the labels.
  const width = phone && size.width > 0 ? Math.max(size.width, 640) : size.width || 640;
  const height = phone ? 300 : 240;
  const left = 150;
  const right = width - 210;
  const middle = (left + 8 + right) / 2;
  const gap = 10;
  const total = items.length;
  const [focus, setFocus] = useState<Focus | null>(null);
  const [tip, setTip] = useState<Tip | null>(null);
  const [picked, setPicked] = useState<Tip | null>(null);
  const beatCounts = countBy(items, (item) => item.beat, BEAT_KEYS);
  const traceCounts = countBy(items, (item) => item.trace, TRACE_KEYS);
  // Blocks stack top to bottom with a gap between them, so each column has its own scale.
  function column<K extends string>(keys: readonly K[], counts: Record<K, number>) {
    const used = keys.filter((key) => counts[key]);
    const scale = (height - gap * (used.length - 1)) / total;
    let y = 0;
    const blocks = used.map((key) => {
      const block = { key, top: y, size: counts[key] * scale };
      y += block.size + gap;
      return block;
    });
    // Each label pair sits by its block, at least 36px from the next where blocks are thin.
    // The first stays 12px down so it never reaches into the column heading.
    const labels: number[] = [];
    for (const { top, size: tall } of blocks) labels.push(Math.max(top + tall / 2, (labels.at(-1) ?? -24) + 36));
    const spill = (labels.at(-1) ?? 0) - (height - 10);
    if (spill > 0) for (let i = labels.length - 1, floor = height - 10; i >= 0; i--, floor -= 36) labels[i] = Math.min(labels[i]!, floor);
    return {
      blocks: blocks.map((block, i) => ({ ...block, label: labels[i]! })),
      scale,
      next: new Map(blocks.map((block) => [block.key, block.top])),
    };
  }
  const from = column(BEAT_KEYS, beatCounts);
  const to = column(TRACE_KEYS, traceCounts);
  const bands = BEAT_KEYS.flatMap((beat) =>
    TRACE_KEYS.flatMap((trace) => {
      const count = items.filter((item) => item.beat === beat && item.trace === trace).length;
      if (!count) return [];
      const y0 = from.next.get(beat)!;
      const y1 = to.next.get(trace)!;
      const t0 = count * from.scale;
      const t1 = count * to.scale;
      from.next.set(beat, y0 + t0);
      to.next.set(trace, y1 + t1);
      const d = `M${left + 8} ${y0}C${middle} ${y0} ${middle} ${y1} ${right} ${y1}L${right} ${y1 + t1}C${middle} ${y1 + t1} ${middle} ${y0 + t0} ${left + 8} ${y0 + t0}Z`;
      return [{ beat, trace, count, d }];
    })
  );
  const on = (beat: Beat, trace: Trace) => !focus || ((!focus.beat || focus.beat === beat) && (!focus.trace || focus.trace === trace));
  // A mouse gets a tip by the pointer; a tap pins the part in a card under the chart, as the Lineage sankey does.
  const show = (event: PointerEvent, next: Focus, title: string, color: string, count: number) => {
    setFocus(next);
    if (event.pointerType === 'touch') setPicked({ x: 0, y: 0, title, color, count });
    else setTip({ x: event.clientX, y: event.clientY, title, color, count });
  };
  const clear = () => {
    if (!picked) setFocus(null);
    setTip(null);
  };
  return (
    <div className="outcome-flow">
      <div ref={box}>
        <Scroll phone={phone}>
          <div style={{ width }}>
            <div className="outcome-flow-heads muted">
              <span style={{ right: width - left - 8 }}>Against the island’s leader</span>
              <span style={{ left: right + 18 }}>The leader a few generations later</span>
            </div>
            <svg
              viewBox={`0 0 ${width} ${height}`}
              width={width}
              height={height}
              className={focus ? 'outcome-flow-focused' : undefined}
              role="img"
              aria-label="Migrants against the island's leader, and that leader a few generations later"
              onPointerLeave={clear}
            >
              <g className="outcome-flow-bands">
                {bands.map(({ beat, trace, count, d }) => {
                  const title = `${BEAT[beat].label} → ${TRACE[trace].label}`;
                  return (
                    <path
                      key={`${beat}-${trace}`}
                      d={d}
                      fill={BEAT[beat].color}
                      className={on(beat, trace) ? 'on' : undefined}
                      onPointerMove={(event) => show(event, { beat, trace }, title, BEAT[beat].color, count)}
                      onPointerDown={(event) => show(event, { beat, trace }, title, BEAT[beat].color, count)}
                    />
                  );
                })}
              </g>
              {from.blocks.map(({ key, top, size: tall, label }) => (
                <g
                  key={key}
                  className={`outcome-flow-block${!focus || focus.beat === key ? '' : ' off'}`}
                  onPointerMove={(event) => show(event, { beat: key }, BEAT[key].label, BEAT[key].color, beatCounts[key])}
                  onPointerDown={(event) => show(event, { beat: key }, BEAT[key].label, BEAT[key].color, beatCounts[key])}
                >
                  <rect x={0} y={top - 2} width={left + 8} height={Math.max(14, tall) + 4} fill="transparent" />
                  <rect x={left} y={top} width="8" height={Math.max(2, tall)} rx="2" fill={BEAT[key].color} />
                  <text x={left - 10} y={label - 3} textAnchor="end">
                    {BEAT[key].label}
                  </text>
                  <text className="outcome-flow-count" x={left - 10} y={label + 12} textAnchor="end">
                    {share(beatCounts[key], total)}
                  </text>
                </g>
              ))}
              {to.blocks.map(({ key, top, size: tall, label }) => (
                <g
                  key={key}
                  className={`outcome-flow-block${!focus || focus.trace === key ? '' : ' off'}`}
                  onPointerMove={(event) => show(event, { trace: key }, TRACE[key].label, TRACE[key].color, traceCounts[key])}
                  onPointerDown={(event) => show(event, { trace: key }, TRACE[key].label, TRACE[key].color, traceCounts[key])}
                >
                  <rect x={right} y={top - 2} width={width - right} height={Math.max(14, tall) + 4} fill="transparent" />
                  <rect x={right} y={top} width="8" height={Math.max(2, tall)} rx="2" fill={TRACE[key].color} />
                  <text x={right + 18} y={label - 3}>
                    {TRACE[key].label}
                  </text>
                  <text className="outcome-flow-count" x={right + 18} y={label + 12}>
                    {share(traceCounts[key], total)}
                  </text>
                </g>
              ))}
            </svg>
          </div>
        </Scroll>
      </div>
      {tip && (
        <FloatingTip x={tip.x} y={tip.y}>
          <PartCard part={tip} total={total} />
        </FloatingTip>
      )}
      {picked && (
        <TapDetails
          label="Picked part of the flow"
          onClose={() => {
            setPicked(null);
            setFocus(null);
          }}
        >
          <PartCard part={picked} total={total} />
        </TapDetails>
      )}
    </div>
  );
}

// A card's title and subtitle, with its help in the top-right corner, or beside the title on phones where the subtitle wraps under it.
function CardHead({ title, subtitle, help }: { title: string; subtitle: string; help: ReactNode }) {
  const phone = usePhoneLayout();
  const info = (
    <AnalysisInfo title={title} className={phone ? undefined : 'card-header-end'}>
      {help}
    </AnalysisInfo>
  );
  return (
    <div className="card-header">
      <div className="card-heading">
        {phone ? (
          <div className="analysis-label">
            <h3>{title}</h3>
            {info}
          </div>
        ) : (
          <h3>{title}</h3>
        )}
        <span className="muted">{subtitle}</span>
      </div>
      {!phone && info}
    </div>
  );
}

export default function MigrantOutcomes({
  analysis,
  maximising,
}: {
  analysis: RunResult['explainability']['migration_outcomes'];
  maximising: boolean;
}) {
  const items = useMemo(() => (analysis.status === 'ready' ? classify(analysis.outcomes, maximising) : []), [analysis, maximising]);
  const gains = useMemo(() => gainsOf(items, maximising), [items, maximising]);
  if (!items.length) return null;
  const flowHelp = (
    <>
      <p>
        The left side holds each migrant up against the island it joined, at that island’s best just before the migrant arrived (or its best so far,
        if the run didn’t log it). <b>Arrived better</b> means the migrant itself was better; <b>descendant better</b> means one of its descendants
        there got past it before the next migration.
      </p>
      <p>
        The right side checks that island’s best a few generations later: does it come from the migrant, and if it is better than before.{' '}
        <b>Can’t be traced</b> means another migration came too soon, or the logs can’t link the lineage.
      </p>
      <p>It shows what happened, not why: islands improve without migrants too.</p>
    </>
  );
  const keys = (
    <div className="outcome-keys">
      {[
        { title: 'Against the leader', keys: BEAT_KEYS as string[], styles: BEAT as Record<string, { label: string; color: string }> },
        { title: 'Leader later', keys: TRACE_KEYS as string[], styles: TRACE as Record<string, { label: string; color: string }> },
      ].map(({ title, keys: shown, styles }) => (
        <div key={title} className="outcome-key">
          <b>{title}</b>
          <span className="outcome-key-items">
            {shown.map((key) => (
              <span key={key}>
                <i style={{ background: styles[key]!.color }} />
                {styles[key]!.label}
              </span>
            ))}
          </span>
        </div>
      ))}
    </div>
  );
  return (
    <>
      <section className="card outcome-card">
        <CardHead title="Migrant outcomes" subtitle="Against the island’s leader, and a few generations later" help={flowHelp} />
        <Flow items={items} />
        {keys}
      </section>
      <section className="card outcome-scatter">
        <CardHead
          title="Arrival vs descendants"
          subtitle="How far each migrant and its best descendant got past the island’s leader"
          help={
            <p>
              Each dot is a migrant. The further right, the more it beat the island’s best on arrival; the higher, the more its best descendant beat
              it before the next migration. Above the dashed line, a descendant did better than the migrant itself. Square-root axes keep small gains
              from crowding each other.
            </p>
          }
        />
        <OutcomeScatter gains={gains} />
      </section>
    </>
  );
}
