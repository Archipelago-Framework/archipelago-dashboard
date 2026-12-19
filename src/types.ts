export type RunStatusName = 'queued' | 'running' | 'clustering' | 'analysing' | 'done' | 'failed' | 'cancelling' | 'cancelled';

export type RunSettings = {
  num_islands: number;
  evaluation_budget: number;
  target_generations: number;
  'termination.stagnation_generations'?: number;
  'migration.enabled': boolean;
  'migration.topology': string;
  'migration.interval': number;
  'migration.num_migrants': number;
  seed?: number;
};

export type AttractorSettings = {
  min_stall_evaluations: number;
  coordinate_epsilon: number;
};

// Mirrors archipelago's clustering Config. A null distance means auto.
export type Clustering = {
  lsh: boolean;
  birch: boolean;
  denstream: boolean;
  detail: number;
  birch_threshold: number | null;
  denstream_epsilon: number | null;
  denstream_half_life: number | null;
  denstream_mu: number;
  denstream_beta: number;
  lsh_hashes: number;
  seed: number;
  attractors: AttractorSettings;
};

export type Run = {
  run_id: string;
  run_name: string;
  status: RunStatusName;
  stream: boolean;
  preset: string;
  run_settings: RunSettings;
  clustering: Clustering;
  error: { phase: 'runner' | 'clustering' | 'internal'; message: string } | null;
  created_at: string;
  search_started_at: string | null;
  clustering_started_at: string | null;
  analysis_started_at: string | null;
  run_ended_at: string | null;
};

export type NewRun = {
  run_name: string;
  preset: string;
  run_settings: RunSettings;
  stream: boolean;
  clustering: Partial<Clustering>;
};

export type RunPage = { runs: Run[]; next_cursor: string | null };

export type OverrideSpec = { type: 'int'; min?: number; max?: number; optional?: boolean } | { type: 'bool' } | { type: 'choice'; choices: string[] };

export type Preset = { preset: string; algorithm: string; benchmark: string; description: string; defaults: RunSettings };

export type Presets = { overrides: Partial<Record<keyof RunSettings, OverrideSpec>>; presets: Preset[] };

export type Health = { status: 'ok' | 'unavailable'; version: string; ready: boolean };

// archipelago's Result and streamed Update.
// Tables that grow with the run are columns: row i is position i in every list.

export type RunInfo = {
  run_id: string;
  algorithm: string;
  benchmark: string;
  migration_topology: string | null;
  islands: number[];
  maximising: boolean;
  // From the runner's run_start; null for logs that lack them. 0 stagnation generations means the rule was off.
  budget_per_island: number | null;
  stagnation_generations: number | null;
  // From the runner or the stock-instance catalogue; null when the problem has none.
  known_optimum: number | null;
  best_island: number | null;
};

// The first of the island's evaluations to reach its best fitness; evaluations is the island's count at the end of that generation.
export type IslandBest = { fitness: number; individual_id: string; generation: number; evaluations: number | null };

// The runner's TerminationReason values, which archipelago passes through as they are.
export type TerminationReason = 'stagnation' | 'max_evaluations' | 'max_generations' | 'target_fitness_reached' | 'time_limit' | 'error' | 'aborted';

export type IslandEnd = { reason: TerminationReason; generations: number; evaluations: number; since_improvement: number | null };

// best is null without a usable evaluation, end is null when the island crashed.
export type Island = { island: number; best: IslandBest | null; end: IslandEnd | null };

// The runner's generation_end statistics, one row per island and generation, sorted by both. Empty without them.
export type History = {
  island: number[];
  generation: number[];
  // Cumulative, at the end of the generation.
  evaluations: (number | null)[];
  best: (number | null)[];
  best_so_far: (number | null)[];
  mean: (number | null)[];
  std: (number | null)[];
  diversity: (number | null)[];
  diversity_sample_size: (number | null)[];
  // The runner's diversity definition, which depends on the genome representation.
  diversity_metric: string | null;
};

export type MigrationRoute = { source: number; target: number; migrants: number };

// One row per migration that brought migrants, sorted by generation.
// generation is the target's generation at arrival, source_generation the source's when it sent them.
type Deliveries = { generation: number[]; source: number[]; target: number[]; migrants: number[]; source_generation: number[] };

type Migration = { routes: MigrationRoute[]; deliveries: Deliveries };

// x and y place a cluster on the layout's ground plane and z is the layout's third axis.
export type GraphNodes = {
  id: number[];
  island: number[];
  x: number[];
  y: number[];
  z: number[];
  // Evaluations that landed in the cluster, and how many distinct genomes they were.
  visits: number[];
  members: number[];
  mean_fitness: (number | null)[];
  best_fitness: (number | null)[];
  fitness_percentile: number[];
  // The cluster's mean evaluation index as a share of its island's budget.
  progress: number[];
  first_eval: number[];
  last_eval: number[];
  islands_sharing: number[];
  faded: boolean[];
  genome_hash: string[];
  // DenStream's decaying weight; null without DenStream.
  weight: (number | null)[] | null;
};

// Parent -> child steps within an island; weight is how many times the step was taken.
export type GraphEdges = { id: number[]; source: number[]; target: number[]; weight: number[] };

// Migrant origin cluster -> arrival cluster; count is how many migrants took it.
export type GraphMigrations = { id: number[]; source: number[]; target: number[]; count: number[] };

export type Graph = {
  nodes: GraphNodes;
  edges: GraphEdges;
  migrations: GraphMigrations;
  island_best: number[];
  overall_best: number | null;
  // Mean number of islands per occupied cluster.
  overlap: number;
};

type LayoutInfo =
  | { method: 'pca'; variance_kept_2d: number; variance_kept_3d: number }
  | { method: 'jaccard_mds'; stress_2d: number; stress_3d: number; neighbours_2d: number | null }
  | { method: 'none' };

export type StageDiagnostic = number | string | boolean | number[] | null;

export type Pipeline = {
  stages: string[];
  counts: { evaluations: number; rows_clustered: number; nodes: number; faded_nodes: number | null };
  resolved: {
    birch_threshold: number | null;
    denstream_epsilon: number | null;
    denstream_half_life: number | null;
    lsh_bucket_width: number | null;
  };
  // Each stage reports its own values, which also differ between batch and streamed runs; resolved distances aren't repeated.
  diagnostics: Record<string, Record<string, StageDiagnostic>>;
  elapsed_seconds: number;
};

type Search = { graph: Graph; layout: LayoutInfo; pipeline: Pipeline };

type Unavailable = { status: 'unavailable'; detail: string };

// Where the run first had made a share of its improvement along one axis, and the share of the search after that.
export type ConvergencePoint = { island: number; x: number; fitness: number; after: number };

// From the best starting value to the run's best, on a fixed scale; levels are empty when the best never moved.
export type Convergence = {
  status: 'ready';
  scale: 'log' | 'linear';
  start_fitness: number;
  final_fitness: number;
  levels: { share: number; generation: ConvergencePoint; evaluations: ConvergencePoint | null }[];
};

// How far apart islands' populations sit in genome space, as MMD² between them (0 = the same).
export type Divergence = {
  status: 'ready';
  // The run's typical distance between two genomes, the scale the whole-run values are measured at.
  typical_distance: number | null;
  // Each island pair over the whole run; p is a generation-swap test, small meaning a real difference.
  pairs: { a: number[]; b: number[]; mmd2: number[]; p: number[] };
  // Windows of generations, each measured at its own typical distance.
  windows: { from_generation: number[]; typical_distance: number[] };
  // One entry per window and pair with both islands present; window indexes into windows.
  window_pairs: { window: number[]; a: number[]; b: number[]; mmd2: number[] };
};

// A Shapley player: an island, or a [source, target] migration route.
export type Player = number | [number, number];

// Players' values add up to full_value - empty_value: the improvement the players are needed for. A coalition's value
// is the best improvement reachable through lineages that stay inside it.
export type ShapleyGame = {
  empty_value: number;
  full_value: number;
  // Null when every player order was used (exact); otherwise how many orders were sampled.
  sampled_orders: number | null;
  // Highest value first. standard_error is null for exact games.
  players: { player: Player; value: number; standard_error: number | null }[];
  // Every coalition when exact; empty when sampled.
  coalitions: { players: Player[]; value: number }[];
  // A few example orders, each the steps of adding one player at a time.
  orders: { player: Player; before: number; after: number }[][];
};

export type Attribution = {
  status: 'ready';
  // Gains in orders of magnitude (log) or in fitness
  scale: 'log' | 'linear';
  // Best fitness among the founders, the observed best, and the best whose whole ancestry was logged.
  baseline_fitness: number;
  observed_best_fitness: number;
  supported_best_fitness: number;
  coverage: { evaluations: number; supported: number };
  warnings: string[];
  islands: ShapleyGame;
  routes: ShapleyGame;
};

export type LineageFlow = { step: number; source: number; target: number; founder: number; share: number };

export type LineageMoment = 'founder' | 'migration' | 'improvement' | 'best';

export type LineageStep = {
  individual_id: string;
  island: number;
  generation: number;
  fitness: number;
  operator: string | null;
  share: number;
  others: { island: number; share: number }[];
  moments: LineageMoment[];
};

// Where an island best's inheritance came from, splitting each child between its parents by pedigree.
export type BestLineage = {
  status: 'ready';
  island: number;
  // Evaluations in the best's ancestry, the best included.
  ancestry_size: number;
  // Largest share first; the shares sum to one.
  founders: { island: number; share: number }[];
  // The generations the flows are sampled at, from 0 to the best's generation.
  columns: number[];
  flows: LineageFlow[];
  // Migrants in the best's ancestry.
  migration_count: number;
  // Foreign shares of the other individuals the best's island evaluated in the best's generation, ascending.
  cohort_foreign_shares: number[];
  // Their exact average, taken before the shares are thinned; null when the best had no generation-mates.
  cohort_mean: number | null;
  // From a founder to the best, each step the parent that carries the most of the one after it.
  dominant_lineage: LineageStep[];
};

type Lineage = { status: 'ready'; islands: Record<number, BestLineage | Unavailable> };

// A best-so-far interval on one island. Evaluation counts are one-based and a censored end is the last observation.
// Consecutive episodes on an island are its transitions.
// A transition's gap is the difference of their start_evals, and its skipped improvements the difference of their improvement_ordinals minus one.
export type AttractorEpisode = {
  id: string;
  island: number;
  improvement_ordinal: number;
  incumbent_id: string;
  incumbent_genome_hash: string;
  incumbent_fitness: number;
  // Null when the incumbent's genome gave no usable location.
  node_id: string | null;
  start_eval: number;
  end_eval: number;
  gap_evaluations: number;
  start_generation: number;
  end_generation: number;
  status: 'completed' | 'censored';
  escape_id: string | null;
  escape_fitness: number | null;
  termination_reason: string | null;
};

// A location stalls were found at, represented by the first stall found there; min and max are over its stalls' fitness.
export type AttractorNode = {
  id: string;
  representative_episode_id: string;
  representative_location: number[] | string;
  x: number;
  y: number;
  representative_fitness: number;
  min_fitness: number;
  max_fitness: number;
};

// Transitions between two located nodes on one island, with their establishment gaps.
export type AttractorEdge = {
  id: string;
  island: number;
  source: string;
  target: string;
  transition_count: number;
  establishment_gap_min: number;
  establishment_gap_median: number;
  establishment_gap_max: number;
};

type AttractorAxes = {
  x_axis: string;
  y_axis: string;
  original_dimension: number | null;
  normalisation: 'benchmark-bounds' | 'raw-units' | 'feature-adapter' | 'none';
};

type AttractorLayout = AttractorAxes &
  (
    | { method: 'original' | 'none' }
    | { method: 'pca'; variance_kept: number | null }
    | { method: 'jaccard_mds'; stress: number; neighbours: number | null }
  );

type AttractorIslandIssue = { island: number; reason: string };

type AttractorCoverage = {
  included_islands: number[];
  excluded_islands: AttractorIslandIssue[];
  tail_warnings: AttractorIslandIssue[];
  unlocated_episodes: number;
  complete: boolean;
};

export type Attractors = {
  status: 'ready';
  settings: AttractorSettings;
  layout: AttractorLayout;
  coverage: AttractorCoverage;
  nodes: AttractorNode[];
  episodes: AttractorEpisode[];
  edges: AttractorEdge[];
};

export type LonEdge = [string, string, number];

type ReferenceOptimum = {
  id: string;
  fitness: number;
  x: number;
  y: number;
  reached: number;
  kind: 'global' | 'sink' | 'optimum';
  funnel: string;
};
type IslandBasin = {
  id: string;
  fitness: number;
  x: number;
  y: number;
  island: number;
  islands: number[];
  generations: number;
  is_global: boolean;
};
// A migrant whose genes reached the receiving island's leader while that leader's basin changed.
type PathMigration = {
  source: string;
  target: string;
  source_island: number;
  target_island: number;
  generation: number;
  improved: boolean;
};
// The Optima tab's analysis: a reference LON of the problem and the basins the island leaders sat in.
// The reference is a monotonic ILS sample: `starts` chains, each stopping after `patience` failed kicks in a row or at `kick_cap` kicks.
export type Optima = {
  status: 'ready';
  problem: string;
  target: number | null;
  reference: {
    method: string;
    starts: number;
    patience: number;
    kick_cap: number;
    // Chains stopped by the kick cap before the patience ran out.
    capped: number;
    optima: ReferenceOptimum[];
    edges: LonEdge[];
    funnels: number;
  };
  paths: { basins: IslandBasin[]; edges: LonEdge[]; migrations: PathMigration[] };
  depths: { island: number; fitness: number; deeper_than: number }[];
};

type UnknownReason = 'no_window' | 'several_deliveries' | 'another_migration' | 'no_leader' | 'no_lineage';

// One row per migrant, sorted by generation, target and source.
export type MigrationOutcomes = {
  status: 'ready';
  generation: number[];
  source: number[];
  target: number[];
  migrant: number[];
  // The receiving population's leader just before the delivery, or the island's best so far when the runner didn't log the leader.
  baseline: (number | null)[];
  baseline_kind: ('leader' | 'best_so_far')[];
  // The best score among the migrant's descendants on the receiving island until the next delivery there.
  descendant_before_next: (number | null)[];
  // Whether the island's leader a few generations later descends from the migrant; null when that can't be settled.
  reached_leader: (boolean | null)[];
  unknown_reason: (UnknownReason | null)[];
  leader_after: (number | null)[];
};

export type Analyses = {
  convergence: Convergence | Unavailable;
  divergence: Divergence | Unavailable;
  attribution: Attribution | Unavailable;
  lineage: Lineage | Unavailable;
  attractors: Attractors | Unavailable;
  optima: Optima | Unavailable;
  migration_outcomes: MigrationOutcomes | Unavailable;
};

type Issues = { malformed_rows: number; warnings: string[] };

export type RunResult = {
  run: RunInfo;
  islands: Island[];
  history: History;
  migration: Migration;
  search: Search;
  analyses: Analyses;
  issues: Issues;
};

type Columns<T extends string> = { id: number[] } & Record<T, unknown[]>;

// Applied in field order; removed nodes take their edges and migrations with them before new ones are added.
export type GraphDelta = {
  new_nodes: GraphNodes;
  updated_nodes: Columns<
    'x' | 'y' | 'z' | 'visits' | 'members' | 'mean_fitness' | 'best_fitness' | 'progress' | 'first_eval' | 'last_eval' | 'islands_sharing' | 'faded'
  >;
  percentiles: Columns<'fitness_percentile'>;
  weights: Columns<'weight'> | null;
  removed_nodes: number[];
  // Every node's position, sent when the layout was refitted.
  positions: Columns<'x' | 'y' | 'z'> | null;
  new_edges: GraphEdges;
  edge_updates: Columns<'weight'>;
  new_migrations: GraphMigrations;
  migration_updates: Columns<'count'>;
  island_best: number[];
  overall_best: number | null;
  overlap: number;
};

// maximising is null while warming up, layout is sent only when it was refitted, and migration.routes counts every migrant so far.
export type RunUpdate = {
  status: 'warming_up' | 'live';
  maximising: boolean | null;
  // From the runner's events, so they arrive while clustering warms up; history holds only the generations new since the last update.
  run: RunInfo | null;
  islands: Island[];
  history: History;
  search: { graph: GraphDelta; layout: LayoutInfo | null; pipeline: Pipeline };
  migration: { routes: MigrationRoute[] };
  issues: Issues;
};
