import { islandColor } from '@/colors.ts';
import Icon from '@/components/Icon.tsx';
import { fitness, humanise, numberFormat } from '@/format.ts';
import { CopyHash } from '@/pages/run-workspace/viewer/controls.tsx';
import { IslandSwatch } from '@/pages/run-workspace/shared.tsx';
import type { AttractorEpisode, Attractors } from '@/types.ts';

import { locationLabel, locationTotals, type PlotScope } from './plot.ts';

type Location = PlotScope['nodes'][number];

const range = (from: number, to: number) => (from === to ? numberFormat.format(from) : `${numberFormat.format(from)}–${numberFormat.format(to)}`);

// How much the improvement gained against the stalled value, as a share of it, whichever way the run optimises.
const gain = (from: number, to: number, maximising: boolean) => {
  const percent = (Math.abs(to - from) / Math.abs(from)) * 100;
  const better = maximising ? to > from : to < from;
  return `${percent < 0.1 ? percent.toPrecision(1) : percent.toFixed(1)}% ${better ? 'better' : 'worse'}`;
};

// The improvements the island made between its previous stall and this one, each beaten before it lasted long enough to count as a stall.
function skippedSince(analysis: Attractors, episode: AttractorEpisode) {
  const before = analysis.episodes
    .filter((other) => other.island === episode.island && other.improvement_ordinal < episode.improvement_ordinal)
    .at(-1);
  if (!before) return 'The island’s first stall';
  const skipped = episode.improvement_ordinal - before.improvement_ordinal - 1;
  if (!skipped) return 'Immediately after the island’s previous stall';
  return `${numberFormat.format(skipped)} ${skipped === 1 ? 'improvement' : 'improvements'} since the island’s previous stall, each beaten before it could stall`;
}

// The stall as two steps: the best it was stuck on, then the candidate that got it out, with the runner's ids in full.
function EpisodeRow({
  analysis,
  episode,
  longest,
  maximising,
}: {
  analysis: Attractors;
  episode: AttractorEpisode;
  longest: number;
  maximising: boolean;
}) {
  const censored = episode.status === 'censored';
  return (
    <details className="attractor-episode">
      <summary>
        <span className="attractor-episode-head">
          <IslandSwatch island={episode.island} />
          Island {episode.island}
          <b>{numberFormat.format(episode.gap_evaluations)} evals</b>
          <Icon name="chevR" size={13} />
        </span>
        <span className="attractor-episode-bar">
          <i style={{ width: `${(episode.gap_evaluations / (longest || 1)) * 100}%`, background: islandColor(episode.island) }} />
        </span>
        <span className="attractor-episode-meta">
          <span>
            Eval {range(episode.start_eval, episode.end_eval)} · gen {range(episode.start_generation, episode.end_generation)}
          </span>
          {censored ? (
            <span className="tag" title="Lasted to the island’s last logged evaluation">
              Final
            </span>
          ) : (
            episode.escape_fitness !== null && <span title={`Improved to ${episode.escape_fitness}`}>→ {fitness(episode.escape_fitness)}</span>
          )}
        </span>
      </summary>
      <ol className="attractor-steps">
        <li title="The candidate that became the island’s best when the stall began">
          <span className="attractor-step-label">Stalled on</span>
          <b title={String(episode.incumbent_fitness)}>{fitness(episode.incumbent_fitness)}</b>
          <span className="monospace">{episode.incumbent_id}</span>
        </li>
        <li className="attractor-step-gap">
          {numberFormat.format(episode.gap_evaluations)} evaluations without improving{censored ? ', to the island’s end' : ''}
          <span className="attractor-step-note">{skippedSince(analysis, episode)}</span>
        </li>
        {episode.escape_id !== null ? (
          <li title="The candidate that ended the stall with a better fitness">
            <span className="attractor-step-label">
              Improved by
              {episode.escape_fitness !== null && episode.incumbent_fitness !== 0 && (
                <small>{gain(episode.incumbent_fitness, episode.escape_fitness, maximising)}</small>
              )}
            </span>
            {episode.escape_fitness !== null && <b title={String(episode.escape_fitness)}>{fitness(episode.escape_fitness)}</b>}
            <span className="monospace">{episode.escape_id}</span>
          </li>
        ) : (
          <li className="attractor-step-end">
            <span className="attractor-step-label">
              {episode.termination_reason === null ? 'Still stalled' : `Island stopped · ${humanise(episode.termination_reason)}`}
            </span>
          </li>
        )}
      </ol>
      <div className="attractor-episode-hash">
        <span>Genome</span>
        <CopyHash hash={episode.incumbent_genome_hash} />
      </div>
    </details>
  );
}

// Plain key and value rows, like the Network inspector's, so the two tabs read alike.
function FactList({ location, dimension }: { location: Location; dimension: number | null }) {
  const { node, count, usage } = location;
  const { completed, censored, longest } = locationTotals(usage);
  return (
    <dl className="key-value-list attractor-fact-list">
      <div title="The fitness of the first stall found at this location">
        <dt>Representative fitness</dt>
        <dd title={String(node.representative_fitness)}>{fitness(node.representative_fitness)}</dd>
      </div>
      {node.min_fitness !== node.max_fitness && (
        <div title="Range across every island that stalled here">
          <dt>Fitness range</dt>
          <dd>
            {fitness(node.min_fitness)}–{fitness(node.max_fitness)}
          </dd>
        </div>
      )}
      <div>
        <dt>Stalls</dt>
        <dd>{numberFormat.format(count)}</dd>
      </div>
      <div>
        <dt>Improved</dt>
        <dd>{numberFormat.format(completed)}</dd>
      </div>
      <div title="Lasted to the island’s last logged evaluation">
        <dt>Final</dt>
        <dd>{numberFormat.format(censored)}</dd>
      </div>
      <div>
        <dt>Longest stall</dt>
        <dd>{numberFormat.format(longest)} evals</dd>
      </div>
      <div>
        <dt>Solution</dt>
        <dd>
          <CopyHash
            hash={typeof node.representative_location === 'string' ? node.representative_location : `[${node.representative_location.join(', ')}]`}
          />
        </dd>
      </div>
      {dimension !== null && (
        <div>
          <dt>Dimensions</dt>
          <dd>{numberFormat.format(dimension)}</dd>
        </div>
      )}
    </dl>
  );
}

export default function LocationDetails({
  location,
  analysis,
  maximising,
  onClose,
}: {
  location: Location;
  analysis: Attractors;
  maximising: boolean;
  onClose: () => void;
}) {
  const { node, islands, usage } = location;
  const contributing = new Set(islands);
  const episodes = analysis.episodes.filter((episode) => episode.node_id === node.id && contributing.has(episode.island));
  const { longest } = locationTotals(usage);
  return (
    <section className="network-inspector-section network-cluster">
      <div className="network-cluster-head">
        <h3>{locationLabel(node.id)}</h3>
        <button className="network-icon-button" aria-label="Clear the selection" title="Clear the selection (Esc)" onClick={onClose}>
          <Icon name="x" size={15} />
        </button>
      </div>
      <div className="network-badges">
        {islands.map((island) => (
          <span key={island} className="tag network-badge-best">
            <IslandSwatch island={island} /> Island {island}
          </span>
        ))}
      </div>
      <FactList location={location} dimension={analysis.layout.original_dimension} />
      <div className="network-panel-title attractor-episode-title">
        {episodes.length === 1 ? 'Stall here' : `${numberFormat.format(episodes.length)} stalls here`}
      </div>
      <div className="attractor-episode-list" aria-label="Stall episodes">
        {episodes.map((episode) => (
          <EpisodeRow key={episode.id} analysis={analysis} episode={episode} longest={longest} maximising={maximising} />
        ))}
      </div>
    </section>
  );
}
