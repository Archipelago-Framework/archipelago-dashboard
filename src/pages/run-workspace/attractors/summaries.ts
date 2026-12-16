import { maxOf } from '@/math.ts';
import type { AttractorEpisode, Attractors } from '@/types.ts';

// Stall counts for the whole run (island null) or one island.
export type AttractorSummary = {
  island: number | null;
  island_count: number;
  episode_count: number;
  completed_count: number;
  censored_count: number;
  location_count: number;
  transition_count: number;
  completed_gap_median: number | null;
  max_observed_gap: number | null;
};

// One island's stalls at one location.
export type NodeUsage = {
  node_id: string;
  island: number;
  episode_count: number;
  completed_count: number;
  censored_count: number;
  completed_gap_median: number | null;
  max_observed_gap: number;
};

type NodeCounts = { episode_count: number; completed_count: number; censored_count: number; island_count: number };

type Summaries = {
  summary: AttractorSummary;
  // One per included island, in coverage order.
  islands: AttractorSummary[];
  // Per location in nodes order, then per island in ascending order.
  usage: NodeUsage[];
  nodes: Map<string, NodeCounts>;
};

function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

const completedGaps = (episodes: AttractorEpisode[]) =>
  episodes.flatMap((episode) => (episode.status === 'completed' ? [episode.gap_evaluations] : []));

function summarise(episodes: AttractorEpisode[], transitions: number, islandCount: number, island: number | null): AttractorSummary {
  const completed = completedGaps(episodes);
  return {
    island,
    island_count: islandCount,
    episode_count: episodes.length,
    completed_count: completed.length,
    censored_count: episodes.length - completed.length,
    location_count: new Set(episodes.flatMap((episode) => (episode.node_id === null ? [] : [episode.node_id]))).size,
    transition_count: transitions,
    completed_gap_median: median(completed),
    max_observed_gap: episodes.length ? maxOf(episodes.map((episode) => episode.gap_evaluations)) : null,
  };
}

const cache = new WeakMap<Attractors, Summaries>();

// The run's and each island's stall counts, and each location's per island, worked out once per analysis.
// Consecutive episodes on an island are one transition.
export function attractorSummaries(analysis: Attractors): Summaries {
  const cached = cache.get(analysis);
  if (cached) return cached;
  const included = analysis.coverage.included_islands;
  const byIsland = new Map(included.map((island) => [island, analysis.episodes.filter((episode) => episode.island === island)]));
  const islands = included.map((island) => {
    const episodes = byIsland.get(island)!;
    return summarise(episodes, Math.max(episodes.length - 1, 0), 1, island);
  });
  const transitions = islands.reduce((total, island) => total + island.transition_count, 0);

  const usage: NodeUsage[] = [];
  const nodes = new Map<string, NodeCounts>();
  for (const node of analysis.nodes) {
    const here = analysis.episodes.filter((episode) => episode.node_id === node.id);
    const rows = [...new Set(here.map((episode) => episode.island))]
      .sort((a, b) => a - b)
      .map((island): NodeUsage => {
        const episodes = here.filter((episode) => episode.island === island);
        const completed = completedGaps(episodes);
        return {
          node_id: node.id,
          island,
          episode_count: episodes.length,
          completed_count: completed.length,
          censored_count: episodes.length - completed.length,
          completed_gap_median: median(completed),
          max_observed_gap: maxOf(episodes.map((episode) => episode.gap_evaluations)),
        };
      });
    usage.push(...rows);
    const sum = (key: 'episode_count' | 'completed_count' | 'censored_count') => rows.reduce((total, row) => total + row[key], 0);
    nodes.set(node.id, {
      episode_count: sum('episode_count'),
      completed_count: sum('completed_count'),
      censored_count: sum('censored_count'),
      island_count: rows.length,
    });
  }

  const summaries = { summary: summarise(analysis.episodes, transitions, included.length, null), islands, usage, nodes };
  cache.set(analysis, summaries);
  return summaries;
}
