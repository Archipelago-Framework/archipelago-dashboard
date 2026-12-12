import { describe, expect, it } from 'vitest';

import { makeAttractors } from '@/test/fixtures.ts';

import { attractorSummaries } from './summaries.ts';

const counts = { completed_gap_median: null, transition_count: 0, island_count: 1 };

describe('attractorSummaries', () => {
  it('counts stalls, locations and transitions for the run, each island and each location', () => {
    const { summary, islands, usage, nodes } = attractorSummaries(makeAttractors());

    expect(summary).toEqual({
      island: null,
      island_count: 2,
      episode_count: 3,
      completed_count: 1,
      censored_count: 2,
      location_count: 2,
      transition_count: 1,
      completed_gap_median: 100,
      max_observed_gap: 150,
    });
    expect(islands).toEqual([
      {
        ...counts,
        island: 0,
        episode_count: 2,
        completed_count: 1,
        censored_count: 1,
        location_count: 2,
        transition_count: 1,
        completed_gap_median: 100,
        max_observed_gap: 150,
      },
      { ...counts, island: 1, episode_count: 1, completed_count: 0, censored_count: 1, location_count: 1, max_observed_gap: 120 },
    ]);
    expect(usage).toEqual([
      {
        node_id: 'attractor-node-0',
        island: 0,
        episode_count: 1,
        completed_count: 1,
        censored_count: 0,
        completed_gap_median: 100,
        max_observed_gap: 100,
      },
      {
        node_id: 'attractor-node-0',
        island: 1,
        episode_count: 1,
        completed_count: 0,
        censored_count: 1,
        completed_gap_median: null,
        max_observed_gap: 120,
      },
      {
        node_id: 'attractor-node-1',
        island: 0,
        episode_count: 1,
        completed_count: 0,
        censored_count: 1,
        completed_gap_median: null,
        max_observed_gap: 150,
      },
    ]);
    expect(nodes.get('attractor-node-0')).toEqual({ episode_count: 2, completed_count: 1, censored_count: 1, island_count: 2 });
    expect(nodes.get('attractor-node-1')).toEqual({ episode_count: 1, completed_count: 0, censored_count: 1, island_count: 1 });
  });

  it('takes the mean of the middle two gaps for an even count, and has no gaps without stalls', () => {
    const analysis = makeAttractors();
    const escaped = { ...analysis.episodes[0]!, id: 'attractor-episode-0-2', gap_evaluations: 300 };
    expect(attractorSummaries({ ...analysis, episodes: [...analysis.episodes, escaped] }).summary.completed_gap_median).toBe(200);

    const empty = attractorSummaries({ ...analysis, episodes: [] });
    expect(empty.summary).toMatchObject({ episode_count: 0, transition_count: 0, completed_gap_median: null, max_observed_gap: null });
  });
});
