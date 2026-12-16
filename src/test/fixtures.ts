import type { AuthSession } from '@/api/auth.ts';
import type { AttractorEpisode, Attractors, Clustering, History, Presets, Run, RunResult, RunSettings } from '@/types.ts';

// Shaped like the runner's real /presets answer, trimmed to three presets.
export const PRESETS: Presets = {
  overrides: {
    num_islands: { type: 'int', min: 4, max: 6 },
    evaluation_budget: { type: 'int', min: 1000, max: 250000 },
    target_generations: { type: 'int', min: 2 },
    'termination.stagnation_generations': { type: 'int', min: 0 },
    'migration.enabled': { type: 'bool' },
    'migration.topology': { type: 'choice', choices: ['bidirectional_ring', 'fully_connected', 'lattice', 'random', 'ring', 'star', 'torus'] },
    'migration.interval': { type: 'int', min: 1 },
    'migration.num_migrants': { type: 'int', min: 1 },
    seed: { type: 'int', min: 0, max: 4294967295, optional: true },
  },
  presets: [
    {
      preset: 'DE_Rastrigin',
      algorithm: 'de',
      benchmark: 'shifted_rotated',
      description: 'DE/rand/1/bin on CEC-shifted Rastrigin 10D.',
      defaults: {
        num_islands: 5,
        evaluation_budget: 100000,
        target_generations: 200,
        'termination.stagnation_generations': 40,
        'migration.enabled': true,
        'migration.topology': 'ring',
        'migration.interval': 20,
        'migration.num_migrants': 5,
      },
    },
    {
      preset: 'GA_Knapsack',
      algorithm: 'ga',
      benchmark: 'knapsack',
      description: 'GA on a 0/1 knapsack.',
      defaults: {
        num_islands: 4,
        evaluation_budget: 50000,
        target_generations: 100,
        'termination.stagnation_generations': 50,
        'migration.enabled': false,
        'migration.topology': 'star',
        'migration.interval': 10,
        'migration.num_migrants': 2,
        seed: 7,
      },
    },
    {
      preset: 'GA_TSP_Berlin52',
      algorithm: 'ga',
      benchmark: 'tsp',
      description: 'GA on Berlin52.',
      defaults: {
        num_islands: 6,
        evaluation_budget: 100000,
        target_generations: 300,
        'termination.stagnation_generations': 60,
        'migration.enabled': true,
        'migration.topology': 'fully_connected',
        'migration.interval': 16,
        'migration.num_migrants': 10,
      },
    },
  ],
};

const SETTINGS: RunSettings = {
  num_islands: 5,
  evaluation_budget: 100000,
  target_generations: 300,
  'termination.stagnation_generations': 60,
  'migration.enabled': true,
  'migration.topology': 'ring',
  'migration.interval': 16,
  'migration.num_migrants': 10,
};

const CLUSTERING: Clustering = {
  lsh: true,
  birch: true,
  denstream: true,
  detail: 1,
  birch_threshold: null,
  denstream_epsilon: null,
  denstream_half_life: null,
  denstream_mu: 10,
  denstream_beta: 0.5,
  lsh_hashes: 6,
  seed: 0,
  attractors: { min_stall_evaluations: 100, coordinate_epsilon: 0.00001 },
};

export const SESSION: AuthSession = {
  user: { id: 'user-1', email: 'ada@example.com', full_name: 'Ada Lovelace', institution: 'Team 21', created_at: '2026-12-01T00:00:00Z' },
  csrf_token: 'csrf-1',
  access_expires_at: '2026-12-15T04:00:00Z',
  refresh_expires_at: '2027-01-14T00:00:00Z',
};

export const makeRun = (id: string, change: Partial<Run> = {}): Run => ({
  run_id: id,
  run_name: `name-${id}`,
  status: 'done',
  stream: true,
  preset: 'GA_TSP_Berlin52',
  run_settings: SETTINGS,
  clustering: CLUSTERING,
  error: null,
  created_at: new Date().toISOString(),
  search_started_at: null,
  clustering_started_at: null,
  analysis_started_at: null,
  run_ended_at: null,
  ...change,
});

// Five generations for each island in turn, as history columns.
function islandHistory(islands: { bestSoFar: number[]; mean: number[]; diversity: number[] }[]): History {
  const rows = islands.flatMap(({ bestSoFar, mean, diversity }, island) =>
    bestSoFar.map((value, generation) => ({ island, generation, value, mean: mean[generation]!, diversity: diversity[generation]! }))
  );
  return {
    island: rows.map((row) => row.island),
    generation: rows.map((row) => row.generation),
    evaluations: rows.map((row) => (row.generation + 1) * 10),
    best: rows.map((row) => row.value),
    best_so_far: rows.map((row) => row.value),
    mean: rows.map((row) => row.mean),
    std: rows.map(() => 1),
    diversity: rows.map((row) => row.diversity),
    diversity_sample_size: rows.map(() => null),
    diversity_metric: 'mean_pairwise_hamming_normalised',
  };
}

// A minimising three-island result. Islands 0 and 1 both end on 60: island 1 gets there first (generation 2,
// 30 evaluations), island 0 a generation later. Island 2's mean goes negative, which a log scale cannot show.
export const makeResult = (change: Partial<RunResult> = {}): RunResult => ({
  run: {
    run_id: 'run-1',
    algorithm: 'ga',
    benchmark: 'tsp',
    migration_topology: 'ring',
    islands: [0, 1, 2],
    maximising: false,
    budget_per_island: 50,
    stagnation_generations: 2,
    known_optimum: null,
    // Island 1 holds the run best, as it reached 60 first.
    best_island: 1,
  },
  // The worker's picks for the history below. Islands 0 and 1 stopped on the stagnation rule; island 2 used its 50 evaluations.
  islands: [
    {
      island: 0,
      best: { fitness: 60, individual_id: 'i00-g000003', generation: 3, evaluations: 40 },
      end: { reason: 'stagnation', generations: 5, evaluations: 50, since_improvement: 1 },
    },
    {
      island: 1,
      best: { fitness: 60, individual_id: 'i01-g000002', generation: 2, evaluations: 30 },
      end: { reason: 'stagnation', generations: 5, evaluations: 50, since_improvement: 2 },
    },
    {
      island: 2,
      best: { fitness: 70, individual_id: 'i02-g000004', generation: 4, evaluations: 50 },
      end: { reason: 'max_evaluations', generations: 5, evaluations: 50, since_improvement: 0 },
    },
  ],
  history: islandHistory([
    { bestSoFar: [100, 80, 80, 60, 60], mean: [120, 100, 90, 80, 70], diversity: [0.5, 0.4, 0.3, 0.2, 0.1] },
    { bestSoFar: [100, 90, 60, 60, 60], mean: [130, 110, 95, 85, 75], diversity: [0.6, 0.5, 0.4, 0.3, 0.2] },
    { bestSoFar: [100, 95, 90, 85, 70], mean: [50, 10, -5, -10, -20], diversity: [0.7, 0.6, 0.5, 0.4, 0.3] },
  ]),
  migration: {
    routes: [
      { source: 0, target: 1, migrants: 6 },
      { source: 1, target: 0, migrants: 2 },
      { source: 1, target: 2, migrants: 4 },
      { source: 2, target: 0, migrants: 0 },
    ],
    // The routes' migrants as they arrived, at generations 2 and 4, each in the round sent that generation.
    deliveries: {
      generation: [2, 2, 2, 4, 4],
      source: [0, 1, 1, 0, 1],
      target: [1, 0, 2, 1, 2],
      migrants: [3, 2, 2, 3, 2],
      source_generation: [2, 2, 2, 4, 4],
    },
  },
  search: {
    // Migrants went 10 -> 12 into a better cluster, back 12 -> 10 into a worse one, 13 -> 20 into an equal one, and
    // 11 -> 99 into a cluster that has since faded out of the graph.
    graph: {
      nodes: {
        id: [10, 11, 12, 13, 20],
        island: [0, 0, 1, 1, 2],
        x: [-0.5, -0.3, 0.2, 0.4, 0.1],
        y: [0.1, -0.2, 0.3, -0.4, 0.5],
        z: [0, 0.1, -0.1, 0.2, -0.2],
        visits: [20, 10, 30, 15, 25],
        members: [18, 9, 25, 15, 20],
        mean_fitness: [95, 100, 70, 75, 72],
        best_fitness: [80, 90, 60, 60, 60],
        fitness_percentile: [0.8, 0.9, 0.3, 0.4, 0.35],
        progress: [0.2, 0.5, 0.4, 0.8, 0.6],
        first_eval: [0, 12, 0, 20, 0],
        last_eval: [40, 30, 45, 48, 50],
        islands_sharing: [1, 1, 2, 2, 1],
        faded: [false, false, false, false, false],
        genome_hash: ['a10', 'a11', 'a12', 'a13', 'a20'],
        weight: null,
      },
      edges: { id: [1, 2, 3], source: [10, 11, 12], target: [11, 10, 13], weight: [3, 1, 2] },
      migrations: { id: [1, 2, 3, 4], source: [10, 12, 13, 11], target: [12, 10, 20, 99], count: [4, 2, 3, 1] },
      island_best: [10, 12, 20],
      overall_best: 12,
      overlap: 1.5,
    },
    layout: { method: 'pca', variance_kept_2d: 0.5, variance_kept_3d: 0.6 },
    pipeline: {
      stages: ['lsh', 'birch'],
      counts: { evaluations: 150, rows_clustered: 150, nodes: 8, faded_nodes: null },
      resolved: { birch_threshold: 0.354, denstream_epsilon: null, denstream_half_life: null, lsh_bucket_width: null },
      diagnostics: {
        lsh: { family: 'minhash', blocks: 10, clusters_after: 10 },
        birch: { threshold_checkpoints: [0.7, 0.5, 0.354], subclusters: 9, clusters_after: 8 },
      },
      elapsed_seconds: 2.5,
    },
  },
  analyses: {
    // From 100 to 60 in orders of magnitude; island 1 reaching 60 at generation 2 crosses every level at once.
    convergence: {
      status: 'ready',
      scale: 'log',
      start_fitness: 100,
      final_fitness: 60,
      levels: [
        { share: 0.5, generation: { island: 1, x: 2, fitness: 60, after: 0.5 }, evaluations: { island: 1, x: 30, fitness: 60, after: 0.5 } },
        { share: 0.9, generation: { island: 1, x: 2, fitness: 60, after: 0.5 }, evaluations: { island: 1, x: 30, fitness: 60, after: 0.5 } },
        { share: 0.99, generation: { island: 1, x: 2, fitness: 60, after: 0.5 }, evaluations: { island: 1, x: 30, fitness: 60, after: 0.5 } },
        { share: 0.999, generation: { island: 1, x: 2, fitness: 60, after: 0.5 }, evaluations: { island: 1, x: 30, fitness: 60, after: 0.5 } },
      ],
    },
    divergence: {
      status: 'ready',
      typical_distance: 1,
      pairs: { a: [0, 0, 1], b: [1, 2, 2], mmd2: [0.5, 0.1, 0.2], p: [0.003, 0.3, 0.01] },
      windows: { from_generation: [0, 10], typical_distance: [2, 1] },
      window_pairs: { window: [0, 0, 1, 1], a: [0, 0, 0, 1], b: [1, 2, 1, 2], mmd2: [0.4, 0.2, 0.6, 0.15] },
    },
    // The islands share an improvement of 40: island 0 earns 22, island 1 13, island 2 5. Migration lifts what the islands
    // reach on their own (20) to 40, credited 15 to route 0 -> 1, 5 to 1 -> 2 and nothing to 1 -> 0.
    attribution: {
      status: 'ready',
      scale: 'linear',
      baseline_fitness: 100,
      observed_best_fitness: 60,
      supported_best_fitness: 60,
      coverage: { evaluations: 150, supported: 120 },
      warnings: [],
      islands: {
        empty_value: 0,
        full_value: 40,
        sampled_orders: null,
        players: [
          { player: 0, value: 22, standard_error: null },
          { player: 1, value: 13, standard_error: null },
          { player: 2, value: 5, standard_error: null },
        ],
        coalitions: [
          { players: [], value: 0 },
          { players: [0], value: 20 },
          { players: [1], value: 10 },
          { players: [2], value: 2 },
          { players: [0, 1], value: 34 },
          { players: [0, 2], value: 26 },
          { players: [1, 2], value: 14 },
          { players: [0, 1, 2], value: 40 },
        ],
        orders: [
          [
            { player: 0, before: 0, after: 20 },
            { player: 1, before: 20, after: 34 },
            { player: 2, before: 34, after: 40 },
          ],
          [
            { player: 2, before: 0, after: 2 },
            { player: 1, before: 2, after: 14 },
            { player: 0, before: 14, after: 40 },
          ],
        ],
      },
      routes: {
        empty_value: 20,
        full_value: 40,
        sampled_orders: null,
        players: [
          { player: [0, 1], value: 15, standard_error: null },
          { player: [1, 2], value: 5, standard_error: null },
          { player: [1, 0], value: 0, standard_error: null },
        ],
        coalitions: [
          { players: [], value: 20 },
          { players: [[0, 1]], value: 35 },
          { players: [[1, 2]], value: 25 },
          { players: [[1, 0]], value: 20 },
          {
            players: [
              [0, 1],
              [1, 2],
            ],
            value: 40,
          },
          {
            players: [
              [0, 1],
              [1, 0],
            ],
            value: 35,
          },
          {
            players: [
              [1, 2],
              [1, 0],
            ],
            value: 25,
          },
          {
            players: [
              [0, 1],
              [1, 2],
              [1, 0],
            ],
            value: 40,
          },
        ],
        orders: [
          [
            { player: [0, 1], before: 20, after: 35 },
            { player: [1, 2], before: 35, after: 40 },
            { player: [1, 0], before: 40, after: 40 },
          ],
        ],
      },
    },
    attractors: { status: 'unavailable', detail: 'Attractor analysis unavailable: no island has an analysable evaluation history' },
    // Island 1's best took a quarter of island 0's founders through the generation 2 migration; island 2's best never got any.
    lineage: {
      status: 'ready',
      islands: {
        0: { status: 'unavailable', detail: "Island 0: the best's ancestry is incomplete or cyclic." },
        1: {
          status: 'ready',
          island: 1,
          ancestry_size: 24,
          founders: [
            { island: 1, share: 0.75 },
            { island: 0, share: 0.25 },
          ],
          columns: [0, 1, 2],
          flows: [
            { step: 0, source: 0, target: 0, founder: 0, share: 0.25 },
            { step: 0, source: 1, target: 1, founder: 1, share: 0.75 },
            { step: 1, source: 0, target: 1, founder: 0, share: 0.25 },
            { step: 1, source: 1, target: 1, founder: 1, share: 0.75 },
          ],
          migration_count: 1,
          cohort_foreign_shares: [0, 0, 0.5],
          cohort_mean: 0.17,
          dominant_lineage: [
            { individual_id: 'b', island: 1, generation: 0, fitness: 8, operator: 'init', share: 0.75, others: [], moments: ['founder'] },
            {
              individual_id: 't',
              island: 1,
              generation: 2,
              fitness: 3,
              operator: 'crossover',
              share: 1,
              others: [{ island: 1, share: 0.25 }],
              moments: ['best'],
            },
          ],
        },
        2: {
          status: 'ready',
          island: 2,
          ancestry_size: 30,
          founders: [{ island: 2, share: 1 }],
          columns: [0, 1, 2, 3, 4],
          flows: [0, 1, 2, 3].map((step) => ({ step, source: 2, target: 2, founder: 2, share: 1 })),
          migration_count: 0,
          cohort_foreign_shares: [],
          cohort_mean: null,
          dominant_lineage: [
            { individual_id: 'c', island: 2, generation: 0, fitness: 7, operator: 'init', share: 1, others: [], moments: ['founder'] },
          ],
        },
      },
    },
    optima: { status: 'unavailable', detail: 'Optima network unavailable: none in this fixture' },
    migration_outcomes: {
      status: 'ready',
      generation: [],
      source: [],
      target: [],
      migrant: [],
      baseline: [],
      baseline_kind: [],
      descendant_before_next: [],
      reached_leader: [],
      unknown_reason: [],
      leader_after: [],
    },
  },
  issues: { malformed_rows: 0, warnings: [] },
  ...change,
});

export const resultWithAttractors = (attractors: RunResult['analyses']['attractors']): RunResult => {
  const result = makeResult();
  return { ...result, analyses: { ...result.analyses, attractors } };
};

// A stall from evaluation `start` to `end`, ending in an improvement to `escape` or, without one, at the island's end.
const attractorEpisode = (
  island: number,
  ordinal: number,
  fitness: number,
  node: number,
  [start, end]: [number, number],
  [startGeneration, endGeneration]: [number, number],
  escape: { id: string; fitness: number } | null
): AttractorEpisode => ({
  id: `attractor-episode-${island}-${ordinal}`,
  island,
  improvement_ordinal: ordinal,
  incumbent_id: `candidate-${island}-${start}`,
  incumbent_genome_hash: `hash-${node}`,
  incumbent_fitness: fitness,
  node_id: `attractor-node-${node}`,
  start_eval: start,
  end_eval: end,
  gap_evaluations: end - start,
  start_generation: startGeneration,
  end_generation: endGeneration,
  status: escape ? 'completed' : 'censored',
  escape_id: escape?.id ?? null,
  escape_fitness: escape?.fitness ?? null,
  termination_reason: escape ? null : 'max_evaluations',
});

// Island 0 holds fitness 5 for 100 evaluations, improves to 4 and holds that to its end. Island 1 holds 6 at island 0's
// first location to its end. So 3 stalls at 2 locations, 2 of them final, joined by 1 transition on island 0.
export const makeAttractors = (): Attractors => ({
  status: 'ready',
  settings: { min_stall_evaluations: 100, coordinate_epsilon: 0.00001 },
  layout: {
    method: 'original',
    x_axis: 'x1',
    y_axis: 'x2',
    original_dimension: 2,
    normalisation: 'raw-units',
    variance_kept: null,
  },
  coverage: { included_islands: [0, 1], excluded_islands: [], tail_warnings: [], unlocated_episodes: 0, complete: true },
  nodes: [
    {
      id: 'attractor-node-0',
      representative_episode_id: 'attractor-episode-0-0',
      representative_location: [1, 2],
      x: 1,
      y: 2,
      representative_fitness: 5,
      min_fitness: 5,
      max_fitness: 6,
    },
    {
      id: 'attractor-node-1',
      representative_episode_id: 'attractor-episode-0-1',
      representative_location: [0, 2],
      x: 0,
      y: 2,
      representative_fitness: 4,
      min_fitness: 4,
      max_fitness: 4,
    },
  ],
  episodes: [
    attractorEpisode(0, 0, 5, 0, [1, 101], [0, 10], { id: 'candidate-0-101', fitness: 4 }),
    attractorEpisode(0, 1, 4, 1, [101, 251], [10, 25], null),
    attractorEpisode(1, 0, 6, 0, [1, 121], [0, 12], null),
  ],
  edges: [
    {
      id: 'attractor-edge-0',
      island: 0,
      source: 'attractor-node-0',
      target: 'attractor-node-1',
      transition_count: 1,
      establishment_gap_min: 100,
      establishment_gap_median: 100,
      establishment_gap_max: 100,
    },
  ],
});

// A one-island run where no island held its best long enough to count as a stall.
export const makeEmptyAttractors = (): Attractors => ({
  ...makeAttractors(),
  coverage: { included_islands: [0], excluded_islands: [], tail_warnings: [], unlocated_episodes: 0, complete: true },
  nodes: [],
  episodes: [],
  edges: [],
});
