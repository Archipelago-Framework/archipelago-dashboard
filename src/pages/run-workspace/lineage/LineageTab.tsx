import { useLayoutEffect, useRef, useState } from 'react';

import { fitness } from '@/format.ts';
import AnalysisInfo from '@/pages/run-workspace/AnalysisInfo.tsx';
import { EmptyState, IslandSwatch, NoResult, type ResultQuery } from '@/pages/run-workspace/shared.tsx';
import { reducedMotion } from '@/style.ts';
import type { IslandBest, Run, RunResult } from '@/types.ts';

import { foreignShare, percent } from './lineage.ts';
import Sankey from './Sankey.tsx';
import Stats from './Stats.tsx';

import './lineage.css';

type Lineages = Extract<RunResult['explainability']['lineage'], { status: 'ready' }>['islands'];
type PickerProps = {
  bests: IslandBest[];
  lineages: Lineages;
  runBest: number | null;
  selected: number;
  onSelect: (island: number) => void;
};

// Scrolls sideways when the chips don't fit, keeping the selected one in view.
function IslandPicker({ bests, lineages, runBest, selected, onSelect }: PickerProps) {
  const row = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    row.current
      ?.querySelector('[aria-pressed="true"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' });
  }, [selected]);
  return (
    <div ref={row} className="island-picker" role="group" aria-label="Island bests">
      {bests.map((best) => {
        const lineage = lineages[best.island_id];
        return (
          <button
            key={best.island_id}
            className={selected === best.island_id ? 'on' : ''}
            aria-pressed={selected === best.island_id}
            onClick={() => onSelect(best.island_id)}
          >
            <IslandSwatch island={best.island_id} />
            Island {best.island_id}
            <b>{fitness(best.fitness)}</b>
            {lineage?.status === 'ready' && <small>{percent(foreignShare(lineage))} foreign</small>}
            {runBest === best.island_id && (
              <span className="tag island-picker-best">
                <svg width={8} height={8} viewBox="-4 -4 8 8" aria-hidden>
                  <path d="M0,-4 L4,0 L0,4 L-4,0 Z" />
                </svg>
                Run best
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

function Lineage({ result, lineages }: { result: RunResult; lineages: Lineages }) {
  const bests = result.island_bests;
  // Other tabs can link here with ?island=.
  const [island, setIsland] = useState(() => {
    const linked = new URLSearchParams(window.location.search).get('island');
    const fallback = result.run_best_island ?? bests[0]?.island_id ?? 0;
    return linked !== null && bests.some((best) => best.island_id === Number(linked)) ? Number(linked) : fallback;
  });
  const [dominantShown, setDominantShown] = useState(true);
  const select = (next: number) => {
    setIsland(next);
    window.history.replaceState(null, '', `${window.location.pathname}?island=${next}`);
  };
  const lineage = lineages[island];
  const best = bests.find((entry) => entry.island_id === island);
  const title = result.run_best_island === island ? 'Run best' : `Island ${island} best`;

  return (
    <>
      <IslandPicker bests={bests} lineages={lineages} runBest={result.run_best_island} selected={island} onSelect={select} />
      {!lineage || !best || lineage.status === 'unavailable' ? (
        <EmptyState
          icon="alert"
          title={`No lineage for Island ${island}'s best`}
          detail={lineage?.status === 'unavailable' ? lineage.detail : undefined}
        />
      ) : (
        <>
          <Stats key={island} lineage={lineage} best={best} />
          <section className="card lineage-card">
            <div className="card-header">
              <h3>Inheritance flow</h3>
              {lineage.columns.length > 1 && lineage.dominant_lineage.length > 1 && (
                <button className="lineage-toggle" aria-pressed={dominantShown} onClick={() => setDominantShown((shown) => !shown)}>
                  <i />
                  Dominant lineage
                </button>
              )}
              <AnalysisInfo title="Inheritance flow" className="card-header-end">
                <p>
                  Each bar is the share of the best sitting on an island at that generation. Each band is a slice of it between two columns, coloured
                  by the island whose founders it came from.
                </p>
                <p>
                  The white line is its dominant lineage: from the best back, each step goes to the parent that passed on the most. Generations are
                  each island&apos;s own count.
                </p>
              </AnalysisInfo>
            </div>
            {lineage.columns.length === 1 ? (
              <p className="lineage-founder-case">Island {island}&apos;s best is one of its founders, so it has no ancestry to trace.</p>
            ) : (
              <Sankey key={island} lineage={lineage} dominant={lineage.dominant_lineage.length > 1 ? { title, shown: dominantShown } : undefined} />
            )}
          </section>
        </>
      )}
    </>
  );
}

export default function LineageTab({ run, result }: { run: Run; result: ResultQuery }) {
  if (!result.data) return <NoResult run={run} result={result} />;
  const { lineage } = result.data.explainability;
  if (lineage.status === 'unavailable') return <EmptyState icon="alert" title="No lineage for this run" detail={lineage.detail} />;
  if (!run.run_settings['migration.enabled']) return <EmptyState icon="migrationOff" title="Migration was off" />;
  return <Lineage result={result.data} lineages={lineage.islands} />;
}
