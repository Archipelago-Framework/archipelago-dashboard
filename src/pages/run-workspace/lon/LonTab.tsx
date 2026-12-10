import { useMemo, useRef, useState, type ReactNode } from 'react';

import Icon from '@/components/Icon.tsx';
import Link from '@/components/Link.tsx';
import Segmented from '@/components/Segmented.tsx';
import { locationHref, rerunHref, runHref } from '@/route.ts';
import type { IslandLon, LonAlignment, LonAnalysis, LonComparison, LonNetwork, OperatorLon, Run, RunResult, TrajectoryLon } from '@/types.ts';

import { EmptyState, NoResult, type ResultQuery } from '../shared.tsx';
import { displayScore, number, targetStatus } from './analysis.ts';
import LonGraph, { LonGraphToolbar, type LonHeight, type TransferFocus } from './LonGraph.tsx';
import LonGraphHelp from './LonGraphHelp.tsx';
import { basinComponents, componentView } from './components.ts';
import MigrationEvidence from './MigrationEvidence.tsx';
import TransferExplorer from './TransferExplorer.tsx';
import { transferRecords } from './transferRecords.ts';
import '@/pages/run-workspace/viewer/graph/graph.css';
import './lon.css';

function Counts({ evidence, runId }: { evidence: LonAnalysis; runId: string }) {
  const { target, best_fitness, best_cluster, local_optima, local_checked, local_evaluations } = evidence;
  const bestScore = displayScore(best_fitness);
  const cards = [
    {
      title: 'Best score recorded',
      value:
        best_fitness !== null && best_cluster !== null ? (
          <Link
            className="lon-cluster-link"
            href={locationHref(runId, 'search', best_cluster)}
            title={`View in Network · cluster ${best_cluster}`}
            aria-label={`${bestScore} · View in Network, cluster ${best_cluster}`}
          >
            {bestScore}
          </Link>
        ) : (
          bestScore
        ),
      subtitle: best_fitness === null ? 'No score was recorded for this run.' : 'Best logged score, including migrant arrivals.',
    },
    {
      title: 'Known global optimum',
      value: target === null ? 'Unknown' : displayScore(target),
      subtitle: targetStatus(evidence),
    },
    {
      title: 'Distinct local optima found',
      value: local_checked ? number.format(local_optima) : '—',
      subtitle: local_checked
        ? `${number.format(local_evaluations)} of ${number.format(local_checked)} checks confirmed a local optimum.`
        : 'No local-optimum checks were recorded.',
    },
  ];
  return (
    <div className="lon-counts">
      {cards.map((item) => (
        <article className="card lon-count" key={item.title}>
          <h3>{item.title}</h3>
          <strong>{item.value}</strong>
          <p className="ink-2">{item.subtitle}</p>
        </article>
      ))}
    </div>
  );
}

function LandscapePanel({
  title,
  description,
  graph,
  visibleGraph = graph,
  island,
  operator,
  trajectory,
  alignment,
  referenceMembership,
  run,
  empty,
  emptyAction,
  height,
  maximising,
  fitnessDomain,
  sharedBasins,
  transferFocus,
  interactiveEdges,
  onMigrationSelect,
}: {
  title: 'Reference LON' | 'Island LON';
  description?: string;
  graph: LonNetwork | null | undefined;
  visibleGraph?: LonNetwork | null;
  island?: IslandLon | null;
  operator?: OperatorLon | null;
  trajectory?: TrajectoryLon | null;
  alignment?: Record<string, LonAlignment>;
  referenceMembership?: LonComparison['reference_membership'];
  run?: Run;
  empty: string;
  emptyAction?: ReactNode;
  height: LonHeight;
  maximising: boolean;
  fitnessDomain: number[];
  sharedBasins?: number;
  transferFocus?: TransferFocus;
  interactiveEdges?: ReadonlySet<string>;
  onMigrationSelect?: (pair: string) => void;
}) {
  const discovery = operator?.sampling?.discovery;
  const help = (
    <LonGraphHelp title={title} mode={trajectory?.mode ?? (operator ? 'operator' : undefined)} selectableMigration={!!interactiveEdges?.size} />
  );
  return (
    <article className="lon-panel" aria-label={title}>
      <header className="lon-panel-head">
        <div>
          <h3>{title}</h3>
          {graph && description && <span className="ink-2">{description}</span>}
          {graph && (
            <p className="monospace ink-2">
              {number.format(graph.nodes.length)}{' '}
              {trajectory?.mode === 'native_local_search'
                ? 'optima'
                : operator || trajectory
                  ? graph.nodes.length === 1
                    ? 'projected basin'
                    : 'projected basins'
                  : 'optima'}{' '}
              · {number.format(graph.edges.length)}{' '}
              {operator ? (graph.edges.length === 1 ? 'distinct improving transition' : 'distinct improving transitions') : 'directed transitions'}
              {trajectory &&
                ` · ${number.format(trajectory.migration_edges.length)} migration ${trajectory.migration_edges.length === 1 ? 'link' : 'links'}`}
            </p>
          )}
          {graph && visibleGraph && visibleGraph !== graph && (
            <p className="ink-2">
              Showing {number.format(visibleGraph.nodes.length)} of {number.format(graph.nodes.length)} basins in this component
            </p>
          )}
        </div>
        {run && (
          <Link href={runHref(run.run_id, 'search')} title="Open the clustered STN in Network">
            <Icon name="arrowR" size={15} />
            <span>Network</span>
          </Link>
        )}
      </header>
      {graph && (graph.nodes.length > 0 || operator || trajectory) ? (
        <>
          {visibleGraph?.nodes.length ? (
            <LonGraph
              key={run?.run_id ?? 'reference'}
              reference={visibleGraph}
              operator={operator ?? undefined}
              trajectory={trajectory ?? undefined}
              alignment={alignment}
              referenceMembership={referenceMembership}
              runId={run?.run_id}
              maximising={maximising}
              height={height}
              label={title}
              fitnessDomain={fitnessDomain}
              transferFocus={transferFocus}
              interactiveEdges={interactiveEdges}
              onMigrationSelect={onMigrationSelect}
              help={help}
            />
          ) : (
            <div className="lon-panel-empty">
              <LonGraphToolbar>{help}</LonGraphToolbar>
              <EmptyState
                icon="islands"
                title={
                  visibleGraph !== graph
                    ? 'This run has no basins in the selected component'
                    : trajectory
                      ? 'No verified checkpoint basins recorded'
                      : 'No improving transitions or cross-basin replacements recorded'
                }
              />
            </div>
          )}
          {operator && (
            <div className="lon-graph-caption ink-2">
              {!!discovery?.length && (
                <details>
                  <summary>What the sample found</summary>
                  <p>
                    {number.format(operator.sampling?.ordinary_sample ?? 0)} of {number.format(operator.sampling?.eligible_offspring ?? 0)} eligible
                    offspring were drawn across five-generation windows on each island. This comparison uses the random draw alone.
                  </p>
                  {discovery.map((point) => (
                    <p key={point.percent}>
                      {point.percent}% target · {number.format(point.projected_offspring)} of {number.format(point.offspring)} offspring projected ·{' '}
                      {number.format(point.basins)} basins · {number.format(point.improving_transitions)} distinct improving transitions
                    </p>
                  ))}
                  <p>
                    A basin or link represented by 11 distinct eligible offspring has over a 95% chance of appearing in the 25% draw. Rare basins and
                    links can still be missed.
                  </p>
                </details>
              )}
              <p>
                {operator.sampling
                  ? `${number.format(operator.selected_offspring)} of ${number.format(operator.sampling.recorded_offspring)} selected evaluations included`
                  : `${number.format(operator.selected_offspring)} selected evaluations`}{' '}
                · evidence from {number.format(operator.selected_generations)} of {number.format(operator.total_generations)} recorded island
                generations.
              </p>
              <p>
                {number.format(operator.projected_links)} projected parent links · {number.format(operator.improving_links)} improved ·{' '}
                {number.format(operator.same_basin_links)} stayed in one basin · {number.format(operator.non_improving_links)} were worse or tied.
              </p>
              {operator.sampling && !!island?.recorded_copies && (
                <p>
                  {number.format(island.projected_copies)} of {number.format(island.recorded_copies)} migrant arrivals projected. The first linked
                  selected child was included for {number.format(operator.sampling.arrivals_with_selected_child)} arrivals.
                </p>
              )}
              <p>{number.format(sharedBasins ?? 0)} projected basins also appear in the reference sample.</p>
            </div>
          )}
        </>
      ) : (
        <div className="lon-panel-empty">
          <LonGraphToolbar>{help}</LonGraphToolbar>
          <EmptyState icon="islands" title={empty}>
            {emptyAction}
          </EmptyState>
        </div>
      )}
    </article>
  );
}

function Study({ run, result, evidence }: { run: Run; result: RunResult; evidence: LonAnalysis }) {
  const [height, setHeight] = useState<LonHeight>('fitness');
  const [componentChoice, setComponentChoice] = useState<string | null>(null);
  const graphSection = useRef<HTMLElement>(null);
  const transferSection = useRef<HTMLElement>(null);
  const [selection, setSelection] = useState<{ id: string; edge?: string } | null>(null);
  const { reference, island, trajectory } = evidence;
  const maximising = result.run.maximising;
  const transfers = useMemo(() => transferRecords(evidence, maximising), [evidence, maximising]);
  const maxGeneration = useMemo(() => {
    const lastCheckpoint = trajectory?.checkpoints.reduce((latest, { generation }) => Math.max(latest, generation), 0) ?? 0;
    return transfers.reduce((latest, { generation }) => Math.max(latest, generation), lastCheckpoint);
  }, [trajectory, transfers]);
  const byEdge = useMemo(() => {
    const mapped = new Map<string, string[]>();
    for (const transfer of transfers) {
      for (const link of transfer.links) {
        const matches = mapped.get(link.key) ?? [];
        matches.push(transfer.id);
        mapped.set(link.key, matches);
      }
    }
    return mapped;
  }, [transfers]);
  const interactiveEdges = useMemo(() => new Set(byEdge.keys()), [byEdge]);
  const transfer = transfers.find((item) => item.id === selection?.id);
  const chosenLinks = transfer?.links.filter((link) => selection?.edge == null || selection.edge === link.key) ?? [];
  const transferFocus = transfer
    ? {
        edgeKeys: chosenLinks.map((link) => link.key),
        basins: chosenLinks.length
          ? [...new Set(chosenLinks.flatMap((link) => [link.from, link.to]))]
          : [
              ...new Set(
                [transfer.copy?.before?.basin, transfer.copy?.arrival.basin, transfer.copy?.follow_up?.basin].filter((id): id is string => id != null)
              ),
            ],
      }
    : undefined;
  function focusGraph() {
    graphSection.current?.focus({ preventScroll: true });
    graphSection.current?.scrollIntoView?.({ block: 'start' });
  }
  function selectTransfer(id: string) {
    setSelection({ id, edge: selection?.edge && byEdge.get(selection.edge)?.includes(id) ? selection.edge : undefined });
    setComponentChoice(null);
  }
  function selectMigration(pair: string) {
    const candidates = byEdge.get(pair);
    if (!candidates?.length) return;
    const id = selection && candidates.includes(selection.id) ? selection.id : candidates[0]!;
    setSelection({ id, edge: pair });
    transferSection.current?.focus({ preventScroll: true });
    transferSection.current?.scrollIntoView?.({ block: 'start' });
  }
  const operator = trajectory ? undefined : island?.operator;
  const graph = trajectory ?? operator;
  const components = useMemo(() => basinComponents(graph), [graph]);
  const focus = components.find((item) => item.id === componentChoice);
  const visibleGraph = useMemo(() => componentView(graph, focus), [graph, focus]);
  const fitnessDomain = useMemo(() => [reference, graph].flatMap((item) => item?.nodes.map((node) => node.fitness) ?? []), [reference, graph]);
  const sharedBasins = useMemo(() => {
    if (!operator || !reference) return 0;
    const referenceIds = new Set(reference.nodes.map((node) => node.id));
    return operator.nodes.filter((node) => referenceIds.has(node.id)).length;
  }, [operator, reference]);

  return (
    <div className="lon-page">
      <section className="lon-network" ref={graphSection} aria-label="Landscape graphs" tabIndex={-1}>
        <div className="lon-comparison-head">
          <Segmented
            label="LON dimensions"
            value={height}
            options={[
              { key: 'flat', label: '2D' },
              { key: 'fitness', label: '3D' },
            ]}
            onChange={setHeight}
          />
          {transfer && (
            <button type="button" className="button" onClick={() => setSelection(null)}>
              Clear highlighted basins
            </button>
          )}
        </div>
        {components.length > 1 && (
          <div className="lon-component-picker">
            <label>
              Island graph component
              <select value={focus?.id ?? 'all'} onChange={(event) => setComponentChoice(event.currentTarget.value)}>
                <option value="all">All {number.format(components.length)} components</option>
                {components.map((component, index) => (
                  <option key={component.id} value={component.id}>
                    {index === 0 ? 'Largest component' : `Component ${number.format(index + 1)}`} · {number.format(component.basins.size)}{' '}
                    {component.basins.size === 1 ? 'basin' : 'basins'}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}
        <div className="lon-panel-grid">
          <LandscapePanel
            title="Reference LON"
            description="Built using iterated local search (ILS)"
            graph={reference}
            referenceMembership={evidence.comparison?.reference_membership}
            run={run}
            empty="Reference unavailable for this result"
            height={height}
            maximising={result.run.maximising}
            fitnessDomain={fitnessDomain}
          />
          <LandscapePanel
            title="Island LON"
            graph={graph}
            visibleGraph={visibleGraph}
            island={island}
            operator={operator}
            trajectory={trajectory}
            alignment={evidence.comparison?.alignment}
            sharedBasins={sharedBasins}
            transferFocus={transferFocus}
            interactiveEdges={interactiveEdges}
            onMigrationSelect={selectMigration}
            run={run}
            empty="Island LON is unavailable for this saved run"
            emptyAction={
              <Link className="button" href={rerunHref(run.run_id)}>
                Open rerun settings
              </Link>
            }
            height={height}
            maximising={result.run.maximising}
            fitnessDomain={fitnessDomain}
          />
        </div>
        {reference && !evidence.local_checked && (
          <p className="lon-graph-caption ink-2">This saved result contains no genome-to-basin verification.</p>
        )}
      </section>
      {transfers.length > 0 && (
        <TransferExplorer
          sectionRef={transferSection}
          records={transfers}
          selected={transfer}
          sharedIds={selection?.edge ? byEdge.get(selection.edge) : undefined}
          onSelect={selectTransfer}
          onShowGraph={focusGraph}
          maxGeneration={maxGeneration}
          islands={trajectory?.expected_islands ?? result.run.islands}
          maximising={maximising}
        />
      )}
      <Counts evidence={evidence} runId={run.run_id} />

      {(evidence.copy_count > 0 || !!trajectory?.migrations.length) && <MigrationEvidence evidence={evidence} maximising={maximising} />}
    </div>
  );
}

export default function LonTab({ run, result }: { run: Run; result: ResultQuery }) {
  if (!result.data) return <NoResult run={run} result={result} />;
  if (!result.data.lon)
    return (
      <EmptyState icon="islands" title="LON evidence is unavailable for this result">
        <p className="ink-2">New runs record the raw evaluations and migration membership needed by this tab.</p>
        <Link className="button" href={rerunHref(run.run_id)}>
          Open rerun settings
        </Link>
      </EmptyState>
    );
  return <Study key={run.run_id} run={run} result={result.data} evidence={result.data.lon} />;
}
