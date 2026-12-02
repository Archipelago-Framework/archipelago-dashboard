import { useMemo, useState } from 'react';

import { numberFormat } from '@/format.ts';
import type { AttractorAnalysis, AttractorSettings, Run } from '@/types.ts';

import { EmptyState, IslandSwatch, NoResult, type ResultQuery } from '../shared.tsx';
import AttractorPlot from './AttractorPlot.tsx';
import LocationDetails from './LocationDetails.tsx';
import { scopeOf } from './plot.ts';

import '../network/network.css';
import '../network/inspector.css';
import './attractors.css';

// The unavailable result uses the same status for legacy data, disabled analysis and analysis failures.
const NOT_RECORDED = 'Attractor analysis was not recorded for this result';
const DISABLED = 'Attractor analysis is disabled';

function Settings({ settings }: { settings?: AttractorSettings }) {
  if (!settings) return null;
  return (
    <dl className="key-value-list" aria-label="Attractor settings">
      <div title="The minimum evaluation gap from an island’s new best to its next improvement or last logged evaluation for a stall to count.">
        <dt>Minimum stall gap</dt>
        <dd>{numberFormat.format(settings.min_stall_evaluations)} evaluations</dd>
      </div>
      <div title="A continuous location matches a node if every original coordinate differs by less than this value.">
        <dt>Coordinate precision</dt>
        <dd>{settings.coordinate_epsilon}</dd>
      </div>
    </dl>
  );
}

function StallOverview({ analysis }: { analysis: AttractorAnalysis }) {
  const { summary, island_summaries: islands, settings } = analysis;
  return (
    <section className="network-inspector-section">
      <h3>Stall episodes</h3>
      <div className="network-badges" role="group" aria-label="Run totals">
        <span className="tag attractor-total-badge">
          <span title="Stalls across all islands that met the minimum stall gap.">
            <strong>{numberFormat.format(summary.episode_count)}</strong> total
          </span>
          <span title="Stalls that ended when the island found a better candidate.">
            <strong>{numberFormat.format(summary.completed_count)}</strong> improved
          </span>
          <span title="Stalls that lasted through the island’s last logged evaluation.">
            <strong>{numberFormat.format(summary.censored_count)}</strong> final
          </span>
          <span title="Distinct locations shown as nodes in the plot.">
            <strong>{numberFormat.format(summary.location_count)}</strong> {summary.location_count === 1 ? 'location' : 'locations'}
          </span>
        </span>
      </div>
      <ul className="network-best-list attractor-island-list" role="list" aria-label="Island stall counts">
        {islands.map(({ island_id, episode_count, completed_count, censored_count }) =>
          island_id === null ? null : (
            <li className="network-best" key={island_id}>
              <IslandSwatch island={island_id} />
              <span className="network-best-text">
                Island {island_id}
                <small>
                  {numberFormat.format(completed_count)} improved · {numberFormat.format(censored_count)} final
                </small>
              </span>
              <b>{numberFormat.format(episode_count)} total</b>
            </li>
          )
        )}
      </ul>
      <div className="attractor-settings">
        <Settings settings={settings} />
      </div>
    </section>
  );
}

function Attractors({ analysis }: { analysis: AttractorAnalysis }) {
  const [islands, setIslands] = useState(() => new Set(analysis.coverage.included_islands));
  const [selected, setSelected] = useState<string | null>(null);
  const scope = useMemo(() => scopeOf(analysis, islands), [analysis, islands]);
  const location = scope.nodes.find(({ node }) => node.id === selected);
  const chooseIsland = (island: number | null) => {
    const next = new Set(island === null ? analysis.coverage.included_islands : islands);
    if (island !== null && !next.delete(island)) next.add(island);
    setIslands(next);
    if (selected && !analysis.node_usage.some((usage) => usage.node_id === selected && next.has(usage.island_id))) setSelected(null);
  };
  return (
    <section className="card network-workspace attractor-workspace" aria-label="Attractor analysis">
      <AttractorPlot
        analysis={analysis}
        scope={scope}
        islands={islands}
        onIslandChange={chooseIsland}
        selected={location?.node.id ?? null}
        onSelect={setSelected}
      />
      <aside className="network-inspector" aria-label="Attractor inspector">
        {location ? (
          <LocationDetails key={location.node.id} location={location} analysis={analysis} onClose={() => setSelected(null)} />
        ) : (
          <StallOverview analysis={analysis} />
        )}
      </aside>
    </section>
  );
}

export default function AttractorsTab({ run, result }: { run: Run; result: ResultQuery }) {
  if (!result.data) return <NoResult run={run} result={result} waitingMessage="Available when the run finishes." />;

  const { attractors } = result.data.explainability;
  if (!attractors || (attractors.status === 'unavailable' && attractors.detail === NOT_RECORDED)) {
    return <EmptyState icon="islands" title="Attractor analysis was not recorded" />;
  }
  if (attractors.status === 'unavailable') {
    const disabled = attractors.detail === DISABLED;
    return (
      <EmptyState icon={disabled ? 'islands' : 'alert'} title={disabled ? DISABLED : 'No attractor analysis for this run'}>
        {!disabled && <p>{attractors.detail}</p>}
        <Settings settings={run.clustering.attractors} />
      </EmptyState>
    );
  }

  if (attractors.summary.episode_count === 0)
    return (
      <EmptyState icon="islands" title="No stalls met the selected threshold">
        <Settings settings={attractors.settings} />
      </EmptyState>
    );

  return <Attractors analysis={attractors} />;
}
