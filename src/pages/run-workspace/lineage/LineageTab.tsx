import { useLayoutEffect, useRef, useState } from 'react';

import Icon from '@/components/Icon.tsx';
import { fitness } from '@/format.ts';
import AnalysisInfo from '@/pages/run-workspace/AnalysisInfo.tsx';
import { AnalysisUnavailable, EmptyState, IslandSwatch, NoResult, type ResultQuery } from '@/pages/run-workspace/shared.tsx';
import { Sheet } from '@/pages/run-workspace/viewer/controls.tsx';
import { usePhoneLayout } from '@/responsive.ts';
import { reducedMotion } from '@/style.ts';
import type { BestLineage, IslandBest, Run, RunResult } from '@/types.ts';

import { foreignShare, migrantOrigin, percent, sharedSteps } from './lineage.ts';
import Sankey from './Sankey.tsx';
import Stats from './Stats.tsx';

import './lineage.css';

type Lineages = Extract<RunResult['analyses']['lineage'], { status: 'ready' }>['islands'];
type Bests = { island: number; best: IslandBest }[];
type PickerProps = {
  bests: Bests;
  lineages: Lineages;
  runBest: number | null;
  selected: number;
  onSelect: (island: number) => void;
};

// A best that arrived by migration is marked as a migrant next to its foreign share.
function ChipNote({ lineage }: { lineage: BestLineage }) {
  if (migrantOrigin(lineage))
    return (
      <small className="lineage-migrant">
        <Icon name="arrowsAcross" size={12} />
        {percent(foreignShare(lineage))} foreign
      </small>
    );
  return <small>{percent(foreignShare(lineage))} foreign</small>;
}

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
      {bests.map(({ island, best }) => {
        const lineage = lineages[island];
        return (
          <button key={island} className={selected === island ? 'on' : ''} aria-pressed={selected === island} onClick={() => onSelect(island)}>
            <IslandSwatch island={island} />
            Island {island}
            <b>{fitness(best.fitness)}</b>
            {lineage?.status === 'ready' && <ChipNote lineage={lineage} />}
            {runBest === island && <RunBestTag />}
          </button>
        );
      })}
    </div>
  );
}

function RunBestTag() {
  return (
    <span className="tag island-picker-best">
      <svg width={8} height={8} viewBox="-4 -4 8 8" aria-hidden>
        <path d="M0,-4 L4,0 L0,4 L-4,0 Z" />
      </svg>
      Run best
    </span>
  );
}

function SheetNote({ lineages, island }: { lineages: Lineages; island: number }) {
  const lineage = lineages[island];
  return lineage?.status === 'ready' ? <ChipNote lineage={lineage} /> : <small />;
}

function SheetPicker({ bests, lineages, runBest, selected, onSelect }: PickerProps) {
  const [open, setOpen] = useState(false);
  const best = bests.find((entry) => entry.island === selected)?.best;
  return (
    <>
      <button className="island-sheet-button" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
        <IslandSwatch island={selected} />
        <span className="island-sheet-text">
          <span>Island {selected}</span>
          <SheetNote lineages={lineages} island={selected} />
        </span>
        <span className="island-sheet-value">
          {runBest === selected && <RunBestTag />}
          {best && <b>{fitness(best.fitness)}</b>}
        </span>
        <Icon name="chevD" size={16} />
      </button>
      {open && (
        <Sheet label="Island bests" onClose={() => setOpen(false)}>
          <ul className="island-sheet-list">
            {bests.map((entry) => (
              <li key={entry.island}>
                <button
                  className={entry.island === selected ? 'on' : undefined}
                  aria-pressed={entry.island === selected}
                  onClick={() => {
                    onSelect(entry.island);
                    setOpen(false);
                  }}
                >
                  <IslandSwatch island={entry.island} />
                  <span className="island-sheet-text">
                    <span>Island {entry.island}</span>
                    <SheetNote lineages={lineages} island={entry.island} />
                  </span>
                  <span className="island-sheet-value">
                    {runBest === entry.island && <RunBestTag />}
                    <b>{fitness(entry.best.fitness)}</b>
                  </span>
                  <span className="island-sheet-check">{entry.island === selected && <Icon name="check" size={16} />}</span>
                </button>
              </li>
            ))}
          </ul>
        </Sheet>
      )}
    </>
  );
}

function Lineage({ result, lineages }: { result: RunResult; lineages: Lineages }) {
  const bests: Bests = result.islands.flatMap(({ island, best }) => (best ? [{ island, best }] : []));
  // Other tabs can link here with ?island=.
  const [island, setIsland] = useState(() => {
    const linked = new URLSearchParams(window.location.search).get('island');
    const fallback = result.run.best_island ?? bests[0]?.island ?? 0;
    return linked !== null && bests.some((entry) => entry.island === Number(linked)) ? Number(linked) : fallback;
  });
  const [dominantShown, setDominantShown] = useState(true);
  const [dismissed, setDismissed] = useState<ReadonlySet<number>>(new Set());
  const select = (next: number) => {
    setIsland(next);
    window.history.replaceState(null, '', `${window.location.pathname}?island=${next}`);
  };
  const lineage = lineages[island];
  const best = bests.find((entry) => entry.island === island)?.best;
  const title = result.run.best_island === island ? 'Run best' : `Island ${island} best`;
  const Picker = usePhoneLayout() ? SheetPicker : IslandPicker;
  const ready = Object.values(lineages).filter((entry): entry is BestLineage => entry.status === 'ready');
  const origin = lineage?.status === 'ready' ? migrantOrigin(lineage) : null;
  const copiesBest = origin !== null && bests.find((entry) => entry.island === origin.foundOn)?.best.individual_id === origin.originId;
  const shared = sharedSteps(ready);

  return (
    <>
      <Picker bests={bests} lineages={lineages} runBest={result.run.best_island} selected={island} onSelect={select} />
      {origin && !dismissed.has(island) && (
        <p className="lineage-migrant-note">
          <Icon name="arrowsAcross" size={14} />
          {copiesBest ? (
            <span>
              <strong>Copy of Island {origin.foundOn}&apos;s best</strong>, arrived by migration in generation {origin.arrivedAt}. Island {island}{' '}
              never evolved anything better, so its ancestry is that best&apos;s and this move.
            </span>
          ) : (
            <span>
              <strong>Migrant from Island {origin.from}</strong>, arrived in generation {origin.arrivedAt}. Island {island} never evolved anything
              better, so everything before generation {origin.arrivedAt} is the migrant&apos;s ancestry.
            </span>
          )}
          <button
            type="button"
            className="lineage-migrant-note-close"
            aria-label="Dismiss"
            onClick={() => setDismissed(new Set(dismissed).add(island))}
          >
            <Icon name="x" size={12} />
          </button>
        </p>
      )}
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
                {result.run.algorithm === 'pso' && (
                  <p>
                    In PSO, a particle&apos;s only parent here is itself one move earlier. The best particle guiding it, which can be a migrant, is
                    not counted; Attribution counts both.
                  </p>
                )}
              </AnalysisInfo>
            </div>
            {lineage.columns.length === 1 ? (
              <p className="lineage-founder-case">Island {island}&apos;s best is one of its founders, so it has no ancestry to trace.</p>
            ) : (
              <Sankey
                key={island}
                lineage={lineage}
                dominant={lineage.dominant_lineage.length > 1 ? { title, shown: dominantShown } : undefined}
                shared={shared > 0 ? shared : undefined}
              />
            )}
          </section>
        </>
      )}
    </>
  );
}

export default function LineageTab({ run, result }: { run: Run; result: ResultQuery }) {
  if (!result.data) return <NoResult run={run} result={result} />;
  const { lineage } = result.data.analyses;
  if (lineage.status === 'unavailable') return <AnalysisUnavailable name="lineage" detail={lineage.detail} />;
  if (!run.run_settings['migration.enabled']) return <EmptyState icon="migrationOff" title="Migration was off" />;
  return <Lineage result={result.data} lineages={lineage.islands} />;
}
