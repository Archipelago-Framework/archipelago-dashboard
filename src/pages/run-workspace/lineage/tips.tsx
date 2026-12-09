import type { ReactNode } from 'react';

import { islandColor } from '@/colors.ts';
import { IslandSwatch } from '@/pages/run-workspace/shared.tsx';
import type { BestLineage, LineageFlow } from '@/types.ts';

import { barMix, percent, type SankeyNode } from './lineage.ts';

// A label and value, or a string heading the rows after it.
export type TipRow = [ReactNode, ReactNode] | string;

// The shape every popup on the tab takes: a head, its main figure, then label and value rows.
export function LineageTip({ head, hero, aside, rows }: { head: ReactNode; hero: ReactNode; aside?: ReactNode; rows: TipRow[] }) {
  return (
    <>
      <div className="lineage-tip-head">{head}</div>
      <div className="lineage-tip-hero">{hero}</div>
      {aside}
      {rows.map((row, i) =>
        typeof row === 'string' ? (
          <div key={i} className="lineage-tip-section">
            {row}
          </div>
        ) : (
          <div key={i} className="hover-tip-row">
            <span>{row[0]}</span>
            <b>{row[1]}</b>
          </div>
        )
      )}
    </>
  );
}

export function IslandName({ island }: { island: number }) {
  return (
    <span className="lineage-tip-island">
      <IslandSwatch island={island} />
      Island {island}
    </span>
  );
}

// Shares are scaled to their sum, as flex-grow values summing to under one leave the bar short.
export function MixBar({ mix }: { mix: [number, number][] }) {
  const total = mix.reduce((sum, [, share]) => sum + share, 0) || 1;
  return (
    <span className="lineage-mix" aria-hidden>
      {mix.map(([island, share]) => (
        <i key={island} style={{ flexGrow: share / total, background: islandColor(island) }} />
      ))}
    </span>
  );
}

const ofTheBest = (share: number) => (
  <>
    {percent(share)}
    <small>of the best</small>
  </>
);

export function BandTip({ flow, columns }: { flow: LineageFlow; columns: number[] }) {
  const stayed = flow.source === flow.destination;
  return (
    <LineageTip
      head={
        <>
          <IslandSwatch island={flow.founder} />
          From Island {flow.founder}&apos;s founders
        </>
      }
      hero={ofTheBest(flow.share)}
      rows={[
        [
          stayed ? 'Stayed on' : 'Moved',
          stayed ? (
            <IslandName island={flow.source} />
          ) : (
            <>
              <IslandName island={flow.source} /> → <IslandName island={flow.destination} />
            </>
          ),
        ],
        ['Generations', `${columns[flow.step]} to ${columns[flow.step + 1]}`],
      ]}
    />
  );
}

export function BarTip({ lineage, node }: { lineage: BestLineage; node: SankeyNode }) {
  const { mix, arrived, leaving } = barMix(lineage, node.column, node.island);
  const rest = mix.slice(6).reduce((sum, [, share]) => sum + share, 0);
  const [before, after] = [lineage.columns[node.column - 1], lineage.columns[node.column + 1]];
  return (
    <LineageTip
      head={
        <span className="lineage-tip-island">
          <IslandSwatch island={node.island} />
          Island {node.island} at generation {lineage.columns[node.column]}
        </span>
      }
      hero={ofTheBest(node.share)}
      aside={<MixBar mix={mix} />}
      rows={[
        'Founder islands it came from',
        ...mix.slice(0, 6).map(([founder, share]): TipRow => [<IslandName key={founder} island={founder} />, percent(share)]),
        ...(rest > 0 ? [['Other islands', percent(rest)] as TipRow] : []),
        ...(arrived > 0 || leaving > 0 ? ['Crossing islands'] : []),
        ...(arrived > 0 ? [[`Arrived since generation ${before}`, percent(arrived)] as TipRow] : []),
        ...(leaving > 0 ? [[`Leaves by generation ${after}`, percent(leaving)] as TipRow] : []),
      ]}
    />
  );
}
