import type { AttractorAnalysis, Clustering, GenerationSummary, Presets, Run, RunResult, RunSettings } from '@/types.ts';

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
  started_at: null,
  finished_at: null,
  ...change,
});

// Five generations for one island; null best-so-far values are generations the runner logged without one.
function islandRows(island: number, bestSoFar: number[], mean: number[], diversity: number[]): GenerationSummary[] {
  return bestSoFar.map((value, generation) => ({
    island_id: island,
    generation,
    evaluations_total: (generation + 1) * 10,
    best_fitness: value,
    best_so_far_fitness: value,
    mean_fitness: mean[generation]!,
    std_fitness: 1,
    diversity: diversity[generation]!,
    diversity_metric: 'mean_pairwise_hamming_normalised',
    diversity_sample_size: null,
  }));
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
  },
  layout: { method: 'pca', variance_kept_2d: 0.5, variance_kept_3d: 0.6 },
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
      in_degree: [1, 1, 1, 1, 0],
      out_degree: [1, 1, 1, 1, 0],
      islands_sharing: [1, 1, 2, 2, 1],
      island_best: [true, false, true, false, true],
      overall_best: [false, false, true, false, false],
      faded: [false, false, false, false, false],
      migration_endpoint: [true, true, true, true, true],
      genome_hash: ['a10', 'a11', 'a12', 'a13', 'a20'],
      weight: null,
    },
    edges: { id: [1, 2, 3], source: [10, 11, 12], target: [11, 10, 13], weight: [3, 1, 2] },
    migrations: { id: [1, 2, 3, 4], source: [10, 12, 13, 11], target: [12, 10, 20, 99], count: [4, 2, 3, 1] },
    overlap: 1.5,
  },
  clustering: {
    stages: ['lsh', 'birch'],
    counts: { evaluations: 150, rows_clustered: 150, nodes: 8, faded_nodes: null },
    resolved: { birch_threshold: 0.354, denstream_epsilon: null, denstream_half_life: null, lsh_bucket_width: null },
    diagnostics: {
      lsh: { family: 'minhash', blocks: 10, clusters_after: 10 },
      birch: { threshold: 0.354, threshold_checkpoints: [0.7, 0.5, 0.354], subclusters: 9, clusters_after: 8 },
    },
    elapsed_seconds: 2.5,
  },
  separation: {
    typical_distance: 1,
    pairs: { a: [0, 0, 1], b: [1, 2, 2], mmd2: [0.5, 0.1, 0.2], p: [0.003, 0.3, 0.01] },
    windows: { from_generation: [0, 10], typical_distance: [2, 1] },
    window_pairs: { window: [0, 0, 1, 1], a: [0, 0, 0, 1], b: [1, 2, 1, 2], mmd2: [0.4, 0.2, 0.6, 0.15] },
  },
  migration_routes: [
    { source: 0, destination: 1, migrants: 6 },
    { source: 1, destination: 0, migrants: 2 },
    { source: 1, destination: 2, migrants: 4 },
    { source: 2, destination: 0, migrants: 0 },
  ],
  // The routes' migrants as they arrived, at generations 2 and 4, each in the round sent that generation.
  migration_arrivals: [
    { generation: 2, source: 0, destination: 1, migrants: 3, source_generation: 2 },
    { generation: 2, source: 1, destination: 0, migrants: 2, source_generation: 2 },
    { generation: 2, source: 1, destination: 2, migrants: 2, source_generation: 2 },
    { generation: 4, source: 0, destination: 1, migrants: 3, source_generation: 4 },
    { generation: 4, source: 1, destination: 2, migrants: 2, source_generation: 4 },
  ],
  generation_history: [
    ...islandRows(0, [100, 80, 80, 60, 60], [120, 100, 90, 80, 70], [0.5, 0.4, 0.3, 0.2, 0.1]),
    ...islandRows(1, [100, 90, 60, 60, 60], [130, 110, 95, 85, 75], [0.6, 0.5, 0.4, 0.3, 0.2]),
    ...islandRows(2, [100, 95, 90, 85, 70], [50, 10, -5, -10, -20], [0.7, 0.6, 0.5, 0.4, 0.3]),
  ],
  // Islands 0 and 1 stopped on the stagnation rule; island 2 used its 50 evaluations.
  island_ends: [
    { island_id: 0, termination_reason: 'stagnation', generations_completed: 5, evaluations_total: 50, generations_since_improvement: 1 },
    { island_id: 1, termination_reason: 'stagnation', generations_completed: 5, evaluations_total: 50, generations_since_improvement: 2 },
    { island_id: 2, termination_reason: 'max_evaluations', generations_completed: 5, evaluations_total: 50, generations_since_improvement: 0 },
  ],
  // The worker's picks for the history above: island 1 holds the run best, as it reached 60 first.
  island_bests: [
    { island_id: 0, fitness: 60, individual_id: 'i00-g000003', generation: 3, evaluations: 40, node: 10 },
    { island_id: 1, fitness: 60, individual_id: 'i01-g000002', generation: 2, evaluations: 30, node: 12 },
    { island_id: 2, fitness: 70, individual_id: 'i02-g000004', generation: 4, evaluations: 50, node: 20 },
  ],
  run_best_island: 1,
  // From 100 to 60 in orders of magnitude; island 1 reaching 60 at generation 2 crosses every level at once.
  convergence: {
    scale: 'log',
    start_fitness: 100,
    final_fitness: 60,
    levels: [
      { share: 0.5, generation: { island_id: 1, x: 2, fitness: 60, after: 0.5 }, evaluations: { island_id: 1, x: 30, fitness: 60, after: 0.5 } },
      { share: 0.9, generation: { island_id: 1, x: 2, fitness: 60, after: 0.5 }, evaluations: { island_id: 1, x: 30, fitness: 60, after: 0.5 } },
      { share: 0.99, generation: { island_id: 1, x: 2, fitness: 60, after: 0.5 }, evaluations: { island_id: 1, x: 30, fitness: 60, after: 0.5 } },
      { share: 0.999, generation: { island_id: 1, x: 2, fitness: 60, after: 0.5 }, evaluations: { island_id: 1, x: 30, fitness: 60, after: 0.5 } },
    ],
  },
  // The islands share an improvement of 40: island 0 earns 22, island 1 13, island 2 5. Migration lifts what the islands
  // reach on their own (20) to 40, credited 15 to route 0 -> 1, 5 to 1 -> 2 and nothing to 1 -> 0.
  explainability: {
    shapley: {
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
          island_id: 1,
          ancestry_size: 24,
          founders: [
            { island_id: 1, share: 0.75 },
            { island_id: 0, share: 0.25 },
          ],
          columns: [0, 1, 2],
          flows: [
            { step: 0, source: 0, destination: 0, founder: 0, share: 0.25 },
            { step: 0, source: 1, destination: 1, founder: 1, share: 0.75 },
            { step: 1, source: 0, destination: 1, founder: 0, share: 0.25 },
            { step: 1, source: 1, destination: 1, founder: 1, share: 0.75 },
          ],
          migration_count: 1,
          cohort_foreign_shares: [0, 0, 0.5],
          cohort_mean: 0.17,
          dominant_lineage: [
            { individual_id: 'b', island_id: 1, generation: 0, fitness: 8, operator: 'init', share: 0.75, others: [], moments: ['founder'] },
            {
              individual_id: 't',
              island_id: 1,
              generation: 2,
              fitness: 3,
              operator: 'crossover',
              share: 1,
              others: [{ island_id: 1, share: 0.25 }],
              moments: ['best'],
            },
          ],
        },
        2: {
          status: 'ready',
          island_id: 2,
          ancestry_size: 30,
          founders: [{ island_id: 2, share: 1 }],
          columns: [0, 1, 2, 3, 4],
          flows: [0, 1, 2, 3].map((step) => ({ step, source: 2, destination: 2, founder: 2, share: 1 })),
          migration_count: 0,
          cohort_foreign_shares: [],
          cohort_mean: null,
          dominant_lineage: [
            { individual_id: 'c', island_id: 2, generation: 0, fitness: 7, operator: 'init', share: 1, others: [], moments: ['founder'] },
          ],
        },
      },
    },
    lon: { status: 'unavailable', detail: 'LON analysis unavailable: no landscape in this fixture' },
    migration_outcomes: { status: 'ready', outcomes: [] },
  },
  malformed_rows: 0,
  warnings: [],
  ...change,
});

export const resultWithAttractors = (attractors: RunResult['explainability']['attractors']): RunResult => {
  const result = makeResult();
  return { ...result, explainability: { ...result.explainability, attractors } };
};

type AttractorSummary = AttractorAnalysis['summary'];

const attractorSummary = (island_id: number | null, counts: Partial<AttractorSummary> = {}): AttractorSummary => ({
  island_id,
  island_count: 1,
  episode_count: 0,
  completed_count: 0,
  censored_count: 0,
  location_count: 0,
  transition_count: 0,
  completed_gap_median: null,
  max_observed_gap: null,
  ...counts,
});

// A stall from evaluation `start` to `end`, ending in an improvement to `escape` or, without one, at the island's end.
const attractorEpisode = (
  island: number,
  ordinal: number,
  fitness: number,
  node: number,
  [start, end]: [number, number],
  [startGeneration, endGeneration]: [number, number],
  escape: { id: string; fitness: number } | null
): AttractorAnalysis['episodes'][number] => ({
  id: `attractor-episode-${island}-${ordinal}`,
  island_id: island,
  improvement_ordinal: ordinal,
  incumbent_id: `candidate-${island}-${start}`,
  incumbent_genome_hash: `hash-${node}`,
  incumbent_fitness: fitness,
  node_id: `attractor-node-${node}`,
  location_status: 'located',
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
export const makeAttractors = (): AttractorAnalysis => ({
  status: 'ready',
  settings: { min_stall_evaluations: 100, coordinate_epsilon: 0.00001 },
  maximising: false,
  matching_rule: 'representative-linf',
  layout: {
    method: 'original',
    x_axis: 'x1',
    y_axis: 'x2',
    representation: 'real_vector',
    original_dimension: 2,
    feature_metric: 'l2',
    normalisation: 'raw-units',
    variance_kept: null,
    seed: 0,
  },
  coverage: { included_islands: [0, 1], excluded_islands: [], tail_warnings: [], unlocated_episodes: 0, complete: true },
  summary: attractorSummary(null, {
    island_count: 2,
    episode_count: 3,
    completed_count: 1,
    censored_count: 2,
    location_count: 2,
    transition_count: 1,
    completed_gap_median: 100,
    max_observed_gap: 150,
  }),
  island_summaries: [
    attractorSummary(0, {
      episode_count: 2,
      completed_count: 1,
      censored_count: 1,
      location_count: 2,
      transition_count: 1,
      completed_gap_median: 100,
      max_observed_gap: 150,
    }),
    attractorSummary(1, { episode_count: 1, censored_count: 1, location_count: 1, max_observed_gap: 120 }),
  ],
  nodes: [
    {
      id: 'attractor-node-0',
      representative_episode_id: 'attractor-episode-0-0',
      representative_location: [1, 2],
      encoding: 'real_vector',
      x: 1,
      y: 2,
      representative_fitness: 5,
      min_fitness: 5,
      max_fitness: 6,
      episode_count: 2,
      completed_count: 1,
      censored_count: 1,
      island_count: 2,
    },
    {
      id: 'attractor-node-1',
      representative_episode_id: 'attractor-episode-0-1',
      representative_location: [0, 2],
      encoding: 'real_vector',
      x: 0,
      y: 2,
      representative_fitness: 4,
      min_fitness: 4,
      max_fitness: 4,
      episode_count: 1,
      completed_count: 0,
      censored_count: 1,
      island_count: 1,
    },
  ],
  node_usage: [
    {
      node_id: 'attractor-node-0',
      island_id: 0,
      episode_count: 1,
      completed_count: 1,
      censored_count: 0,
      completed_gap_median: 100,
      max_observed_gap: 100,
    },
    {
      node_id: 'attractor-node-0',
      island_id: 1,
      episode_count: 1,
      completed_count: 0,
      censored_count: 1,
      completed_gap_median: null,
      max_observed_gap: 120,
    },
    {
      node_id: 'attractor-node-1',
      island_id: 0,
      episode_count: 1,
      completed_count: 0,
      censored_count: 1,
      completed_gap_median: null,
      max_observed_gap: 150,
    },
  ],
  episodes: [
    attractorEpisode(0, 0, 5, 0, [1, 101], [0, 10], { id: 'candidate-0-101', fitness: 4 }),
    attractorEpisode(0, 1, 4, 1, [101, 251], [10, 25], null),
    attractorEpisode(1, 0, 6, 0, [1, 121], [0, 12], null),
  ],
  transitions: [
    {
      id: 'attractor-transition-0',
      island_id: 0,
      source_episode_id: 'attractor-episode-0-0',
      target_episode_id: 'attractor-episode-0-1',
      source_node_id: 'attractor-node-0',
      target_node_id: 'attractor-node-1',
      establishment_gap_evaluations: 100,
      skipped_improvements: 0,
    },
  ],
  edges: [
    {
      id: 'attractor-edge-0',
      island_id: 0,
      source_node_id: 'attractor-node-0',
      target_node_id: 'attractor-node-1',
      transition_ids: ['attractor-transition-0'],
      transition_count: 1,
      establishment_gap_min: 100,
      establishment_gap_median: 100,
      establishment_gap_max: 100,
    },
  ],
  warnings: [],
  elapsed_seconds: 0.01,
});

// A one-island run where no island held its best long enough to count as a stall.
export const makeEmptyAttractors = (): AttractorAnalysis => ({
  ...makeAttractors(),
  coverage: { included_islands: [0], excluded_islands: [], tail_warnings: [], unlocated_episodes: 0, complete: true },
  summary: attractorSummary(null),
  island_summaries: [attractorSummary(0)],
  nodes: [],
  node_usage: [],
  episodes: [],
  transitions: [],
  edges: [],
});
