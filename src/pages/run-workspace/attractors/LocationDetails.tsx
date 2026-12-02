import Icon from '@/components/Icon.tsx';
import { fitness, humanise, numberFormat } from '@/format.ts';
import { maxOf } from '@/math.ts';
import type { AttractorAnalysis } from '@/types.ts';

import { IslandSwatch } from '../shared.tsx';
import { locationLabel, type PlotScope } from './plot.ts';

function Episode({ episode }: { episode: AttractorAnalysis['episodes'][number] }) {
  const censored = episode.status === 'censored';
  const generations =
    episode.start_generation === episode.end_generation
      ? `Logged generation ${numberFormat.format(episode.start_generation)}`
      : `Logged generations ${numberFormat.format(episode.start_generation)}–${numberFormat.format(episode.end_generation)}`;
  return (
    <details className="attractor-disclosure attractor-episode">
      <summary>
        <IslandSwatch island={episode.island_id} />
        <span className="network-best-text">
          {numberFormat.format(episode.gap_evaluations)} evaluations{censored ? ' observed' : ' to improvement'}
          <small>
            Island {episode.island_id} · eval. {numberFormat.format(episode.start_eval)}–{numberFormat.format(episode.end_eval)}
          </small>
          <small>{generations}</small>
          {censored && <small title="No improvement before the final logged evaluation">Final stall</small>}
        </span>
        <b title={String(episode.incumbent_fitness)}>{fitness(episode.incumbent_fitness)}</b>
        <Icon name="chevR" size={13} />
      </summary>
      <dl className="key-value-list attractor-episode-data">
        <div title="The runner's ID for the candidate that became this island's best at the start of the stall">
          <dt>Incumbent</dt>
          <dd className="monospace">{episode.incumbent_id}</dd>
        </div>
        <div>
          <dt>Genome hash</dt>
          <dd className="monospace">{episode.incumbent_genome_hash}</dd>
        </div>
        <div>
          <dt>Fitness</dt>
          <dd className="monospace">{episode.incumbent_fitness}</dd>
        </div>
        {episode.escape_id !== null && (
          <div>
            <dt>Improving candidate</dt>
            <dd className="monospace">{episode.escape_id}</dd>
          </div>
        )}
        {episode.escape_fitness !== null && (
          <div>
            <dt>Improved fitness</dt>
            <dd className="monospace">{episode.escape_fitness}</dd>
          </div>
        )}
        {episode.termination_reason !== null && (
          <div>
            <dt>Island stop reason</dt>
            <dd>{humanise(episode.termination_reason)}</dd>
          </div>
        )}
        {episode.target_reached !== null && (
          <div>
            <dt>Target reached</dt>
            <dd>{episode.target_reached ? 'Yes' : 'No'}</dd>
          </div>
        )}
      </dl>
    </details>
  );
}

export default function LocationDetails({
  location,
  analysis,
  onClose,
}: {
  location: PlotScope['nodes'][number];
  analysis: AttractorAnalysis;
  onClose: () => void;
}) {
  const { node, islands, usage } = location;
  const contributing = new Set(islands);
  const episodes = analysis.episodes.filter((episode) => episode.node_id === node.id && contributing.has(episode.island_id));
  const completed = usage.reduce((total, entry) => total + entry.completed_count, 0);
  const censored = usage.reduce((total, entry) => total + entry.censored_count, 0);
  const longest = maxOf(
    usage.map((entry) => entry.max_observed_gap),
    0
  );
  return (
    <section className="network-inspector-section network-cluster">
      <div className="network-cluster-head">
        <h3>
          {islands.length === 1 && <IslandSwatch island={islands[0]!} />}
          {locationLabel(node.id)}
        </h3>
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
      <dl className="key-value-list">
        <div>
          <dt>Representative fitness</dt>
          <dd title={String(node.representative_fitness)}>{fitness(node.representative_fitness)}</dd>
        </div>
        {node.min_fitness !== node.max_fitness && (
          <div title="Range across all islands that reached this location">
            <dt>Location fitness range</dt>
            <dd>
              {fitness(node.min_fitness)}–{fitness(node.max_fitness)}
            </dd>
          </div>
        )}
        <div>
          <dt>Improved</dt>
          <dd>{numberFormat.format(completed)}</dd>
        </div>
        <div title="Stalls with no improvement before the final logged evaluation">
          <dt>Final stalls</dt>
          <dd>{numberFormat.format(censored)}</dd>
        </div>
        <div>
          <dt>Longest observed stall</dt>
          <dd>{numberFormat.format(longest)} evaluations</dd>
        </div>
      </dl>
      <div className="attractor-episode-list" aria-label="Stall episodes">
        {episodes.map((episode) => (
          <Episode key={episode.id} episode={episode} />
        ))}
      </div>
    </section>
  );
}
