export type RunStatusName = 'queued' | 'running' | 'clustering' | 'done' | 'failed' | 'cancelling' | 'cancelled';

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

export type TSPReferenceSettings = {
  random_starts: number;
  nearest_neighbor_starts: number;
  trials_per_start: number;
  seed: number;
  perturbations_per_trial?: number;
};

export type ReferenceSamplingSettings = {
  schedule_version?: string;
  starts?: number | null;
  trials_per_start?: number | null;
  seed: number;
  perturbations_per_trial?: number;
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
  tsp_reference?: TSPReferenceSettings;
  reference_sampling?: ReferenceSamplingSettings;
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
  started_at: string | null;
  finished_at: string | null;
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

// One island's generation_end statistics as the runner logged them; archipelago passes them through unchanged.
export type GenerationSummary = {
  island_id: number;
  generation: number;
  evaluations_total: number | null;
  best_fitness: number | null;
  best_so_far_fitness: number | null;
  mean_fitness: number | null;
  std_fitness: number | null;
  diversity: number | null;
  // The runner's diversity definition, which depends on the genome representation.
  diversity_metric: string | null;
  diversity_sample_size: number | null;
};

export type StageDiagnostic = number | string | boolean | number[] | null;

// A Shapley player: an island, or a [source, destination] migration route.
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

export type ShapleyAttribution = {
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

type ExplainabilityAnalysisUnavailable = { status: 'unavailable'; detail: string };

export type LineageFlow = { step: number; source: number; destination: number; founder: number; share: number };

export type LineageMoment = 'founder' | 'migration' | 'improvement' | 'best';

export type LineageStep = {
  individual_id: string;
  island_id: number;
  generation: number;
  fitness: number;
  operator: string | null;
  share: number;
  others: { island_id: number; share: number }[];
  moments: LineageMoment[];
};

// Where an island best's inheritance came from, splitting each child between its parents by pedigree.
export type BestLineage = {
  status: 'ready';
  island_id: number;
  // Evaluations in the best's ancestry, the best included.
  ancestry_size: number;
  // Largest share first; the shares sum to one.
  founders: { island_id: number; share: number }[];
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

type LineageAttribution = { status: 'ready'; islands: Record<number, BestLineage | ExplainabilityAnalysisUnavailable> };

// A best-so-far interval on one island. Evaluation counts are one-based and a censored end is the last observation.
type AttractorEpisode = {
  id: string;
  island_id: number;
  improvement_ordinal: number;
  incumbent_id: string;
  incumbent_genome_hash: string;
  incumbent_fitness: number;
  node_id: string | null;
  location_status: 'located' | 'unavailable';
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

type AttractorNode = {
  id: string;
  representative_episode_id: string;
  representative_location: number[] | string;
  encoding: string;
  x: number;
  y: number;
  representative_fitness: number;
  min_fitness: number;
  max_fitness: number;
  episode_count: number;
  completed_count: number;
  censored_count: number;
  island_count: number;
};

type AttractorNodeUsage = {
  node_id: string;
  island_id: number;
  episode_count: number;
  completed_count: number;
  censored_count: number;
  completed_gap_median: number | null;
  max_observed_gap: number;
};

// Successive qualifying episodes on one island. Their locations may be unavailable.
type AttractorTransition = {
  id: string;
  island_id: number;
  source_episode_id: string;
  target_episode_id: string;
  source_node_id: string | null;
  target_node_id: string | null;
  establishment_gap_evaluations: number;
  skipped_improvements: number;
};

type AttractorEdge = {
  id: string;
  island_id: number;
  source_node_id: string;
  target_node_id: string;
  transition_ids: string[];
  transition_count: number;
  establishment_gap_min: number;
  establishment_gap_median: number;
  establishment_gap_max: number;
};

type AttractorLayout = {
  method: 'original' | 'pca' | 'mds' | 'none';
  x_axis: string;
  y_axis: string;
  representation: string;
  original_dimension: number | null;
  feature_metric: 'l2' | 'hamming' | 'jaccard' | null;
  normalisation: 'benchmark-bounds' | 'raw-units' | 'feature-adapter' | 'none';
  variance_kept: number | null;
  seed: number;
};

type AttractorIslandIssue = { island_id: number; reason: string };

type AttractorCoverage = {
  included_islands: number[];
  excluded_islands: AttractorIslandIssue[];
  tail_warnings: AttractorIslandIssue[];
  unlocated_episodes: number;
  complete: boolean;
};

type AttractorSummary = {
  island_id: number | null;
  island_count: number;
  episode_count: number;
  completed_count: number;
  censored_count: number;
  location_count: number;
  transition_count: number;
  completed_gap_median: number | null;
  max_observed_gap: number | null;
};

export type AttractorAnalysis = {
  status: 'ready';
  settings: AttractorSettings;
  maximising: boolean;
  matching_rule: 'representative-linf' | 'exact-decoded';
  layout: AttractorLayout;
  coverage: AttractorCoverage;
  summary: AttractorSummary;
  island_summaries: AttractorSummary[];
  nodes: AttractorNode[];
  node_usage: AttractorNodeUsage[];
  episodes: AttractorEpisode[];
  transitions: AttractorTransition[];
  edges: AttractorEdge[];
  warnings: string[];
  elapsed_seconds: number;
};

// How far apart islands' populations sit in genome space, as MMD² between them (0 = the same).
export type Separation = {
  // The run's typical distance between two genomes, the scale the whole-run values are measured at.
  typical_distance: number | null;
  // Each island pair over the whole run; p is a generation-swap test, small meaning a real difference.
  pairs: { a: number[]; b: number[]; mmd2: number[]; p: number[] };
  // Windows of generations, each measured at its own typical distance.
  windows: { from_generation: number[]; typical_distance: number[] };
  // One entry per window and pair with both islands present; window indexes into windows.
  window_pairs: { window: number[]; a: number[]; b: number[]; mmd2: number[] };
};

// The search clusters as columns: cluster i is position i in each list. x and y place a cluster on the layout's
// ground plane and z is the layout's third axis.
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
  in_degree: number[];
  out_degree: number[];
  islands_sharing: number[];
  island_best: boolean[];
  overall_best: boolean[];
  faded: boolean[];
  migration_endpoint: boolean[];
  genome_hash: string[];
  // DenStream's decaying weight; null without DenStream.
  weight: (number | null)[] | null;
};

// Parent -> child steps within an island; weight is how many times the step was taken.
export type GraphEdges = { id: number[]; source: number[]; target: number[]; weight: number[] };

// Migrants that went from one cluster (source id) to another (target id), and how many.
export type GraphMigrations = { id: number[]; source: number[]; target: number[]; count: number[] };

export type Graph = {
  nodes: GraphNodes;
  edges: GraphEdges;
  migrations: GraphMigrations;
  // Mean number of islands per occupied cluster.
  overlap: number;
};

type Columns<T extends string> = { id: number[] } & Record<T, unknown[]>;

// What changed since the previous streamed update, applied in field order; removed nodes take their edges and
// migrations with them before new ones are added.
export type GraphDelta = {
  new_nodes: GraphNodes;
  updated_nodes: Columns<
    | 'x'
    | 'y'
    | 'z'
    | 'visits'
    | 'members'
    | 'mean_fitness'
    | 'best_fitness'
    | 'progress'
    | 'first_eval'
    | 'last_eval'
    | 'in_degree'
    | 'out_degree'
    | 'islands_sharing'
    | 'migration_endpoint'
    | 'faded'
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

export type MigrationRoute = { source: number; destination: number; migrants: number };

// Migrants that arrived on an island in one migration, at the destination island's generation.
// source_generation is when they were sent, which names the migration round.
type MigrationArrival = { generation: number; source: number; destination: number; migrants: number; source_generation: number };

// One streamed update of a live run. maximising is null while warming up; migration_routes counts every migrant so far.
export type RunUpdate = { status: 'warming_up' | 'live'; maximising: boolean | null; migration_routes: MigrationRoute[]; graph: GraphDelta };

// An island's best evaluation as the worker picked it: the first to reach the island's best fitness.
// evaluations is the island's evaluations_total at the end of that generation, and node the cluster holding it.
export type IslandBest = {
  island_id: number;
  fitness: number;
  individual_id: string;
  generation: number;
  evaluations: number | null;
  node: number;
};

// Where the run first had made a share of its improvement along one axis, and the share of the search after that.
export type ConvergencePoint = { island_id: number; x: number; fitness: number; after: number };

// From the best starting value to the run's best, on a fixed scale; levels are empty when the best never moved.
export type Convergence = {
  scale: 'log' | 'linear';
  start_fitness: number;
  final_fitness: number;
  levels: { share: number; generation: ConvergencePoint; evaluations: ConvergencePoint | null }[];
};

// archipelago's Result, trimmed to the parts the run page reads so far.
export type RunResult = {
  run: {
    run_id: string;
    algorithm: string;
    benchmark: string;
    migration_topology: string | null;
    islands: number[];
    maximising: boolean;
    // From the runner's run_start; null for logs that lack them. 0 stagnation generations means the rule was off.
    budget_per_island: number | null;
    stagnation_generations: number | null;
  };
  layout: { method: 'pca' | 'mds' | 'none'; variance_kept_2d: number; variance_kept_3d: number };
  graph: Graph;
  separation: Separation;
  migration_routes: MigrationRoute[];
  // Every migration that brought migrants, sorted by generation.
  migration_arrivals: MigrationArrival[];
  clustering: {
    stages: string[];
    counts: { evaluations: number; rows_clustered: number; nodes: number; faded_nodes: number | null };
    resolved: {
      birch_threshold: number | null;
      denstream_epsilon: number | null;
      denstream_half_life: number | null;
      lsh_bucket_width: number | null;
    };
    // Keyed by stage; each stage reports its own set of values, which also differs between batch and streamed runs.
    diagnostics: Record<string, Record<string, StageDiagnostic>>;
    elapsed_seconds: number;
  };
  // Sorted by island, then generation. Empty when the logs had no generation summaries.
  generation_history: GenerationSummary[];
  explainability: {
    shapley: ShapleyAttribution | ExplainabilityAnalysisUnavailable;
    attractors: AttractorAnalysis | ExplainabilityAnalysisUnavailable;
    lineage: LineageAttribution | ExplainabilityAnalysisUnavailable;
  };
  lon?: LonAnalysis | null;
  malformed_rows: number;
  warnings: string[];
  // One per island that logged island_end, sorted by island; an island that crashed has none.
  island_ends: IslandEnd[];
  // One per island with an evaluation, sorted by island; run_best_island names the one holding the run best.
  island_bests: IslandBest[];
  run_best_island: number | null;
  convergence: Convergence | null;
};

// The runner's TerminationReason values, which archipelago passes through as they are.
export type TerminationReason = 'stagnation' | 'max_evaluations' | 'max_generations' | 'target_fitness_reached' | 'time_limit' | 'error' | 'aborted';

// Why and when an island stopped, from the runner's island_end event.
export type IslandEnd = {
  island_id: number;
  termination_reason: TerminationReason;
  generations_completed: number;
  evaluations_total: number;
  generations_since_improvement: number | null;
};

export type LonPoint = {
  id: string;
  island: number;
  evaluation: number;
  generation: number;
  fitness: number;
  cluster: number | null;
  basin: string | null;
  basin_fitness: number | null;
  target_hit?: boolean | null;
};
export type LonCopy = {
  id: string;
  transfer: string;
  source: LonPoint | null;
  arrival: LonPoint;
  before: LonPoint | null;
  before_source?: 'receiver_leader' | 'historical_best' | null;
  follow_up: LonPoint | null;
  path: LonPoint[];
  same_genome: boolean | null;
};
export type LonNode = {
  id: string;
  fitness: number;
  x: number;
  y: number;
  strength: number;
  category:
    'global' | 'global_funnel' | 'suboptimal_sink' | 'suboptimal_funnel' | 'sampled' | 'sampled_sink' | 'observed' | 'observed_sink' | 'untested';
};
export type LonEdge = [string, string, number];
export type LonNetwork = { method: string; nodes: LonNode[]; edges: LonEdge[]; neutral_edges?: LonEdge[] | null };
type TrajectoryLonNode = LonNode & {
  lo_vector: number[] | string;
  first_seen_gen: number;
  visiting_islands: number[];
  total_dwell_gens: number;
  dwell_by_island: Record<string, number>;
};
type TrajectoryLonEdge = {
  src_node: string;
  dst_node: string;
  edge_type: 'evo' | 'mig';
  weight: number;
  island_src: number;
  island_dst: number;
  migrant_lo: string | null;
  gen_timestamps: number[];
};
export type TrajectoryLon = Omit<LonNetwork, 'nodes'> & {
  mode: 'shadow_local_search' | 'native_local_search';
  nodes: TrajectoryLonNode[];
  migration_edges: LonEdge[];
  evolution_edges: TrajectoryLonEdge[];
  realized_migration_edges: TrajectoryLonEdge[];
  evolution_steps: number;
  checkpoint_self_loops?: number | null;
  unresolved_checkpoint_pairs?: number | null;
  receipt_only_basin_fitness?: Record<string, number> | null;
  expected_islands: number[];
  nominal_response_window: number;
  migration_interval: number | null;
  migration_size: number | null;
  checkpoints: { island: number; generation: number; node_id: string | null; cluster_id: number | null }[];
  migrations: {
    event_id: string;
    transfer_id: string;
    generation: number;
    source_island: number;
    target_island: number;
    pre_node: string | null;
    migrant_lo: string | null;
    post_node: string | null;
    response_window: number | null;
    migrant_ancestry_retained: boolean | null;
    migrant_recombination_observed?: boolean | null;
    post_individual_id?: string | null;
    reason: string | null;
  }[];
};
export type LonAlignment = {
  in_ref_lon: boolean;
  ref_node_id: string | null;
  funnel_ids: string[];
  is_global: boolean | null;
};
type LonMigrationOutcome = 'absorbed' | 'retained_same_basin' | 'exploitation' | 'exploration' | 'disruptive_or_neutral' | 'unresolved';
export type LonComparison = {
  reference: {
    node_count: number;
    funnel_count: number;
    global_funnel_incoming_strength: number;
    neutrality_ratio: number | null;
    identity_rule: string;
    neutral_compression: boolean;
    coordinate_epsilon?: number | null;
    neutral_nodes?: number | null;
    precompression_node_count: number;
    best_sampled_sink_ids: string[];
    method_version?: string;
  };
  reference_membership: Record<string, { is_sink: boolean; is_global: boolean | null; funnel_ids: string[] }>;
  alignment: Record<string, LonAlignment>;
  metrics: {
    reference_coverage: number | null;
    funnel_coverage: number | null;
    suboptimal_dwell_ratio: number | null;
    bridge_ratio: number | null;
    synchronization_generation: number | null;
    active_funnels: {
      generation: number;
      count: number | null;
      mapped_islands: number;
      total_islands: number;
      common_funnel_id: string | null;
      suboptimal_synchronization?: boolean | null;
    }[];
    migration_outcomes: Record<string, number>;
    comparable_dwell_steps: number;
    crossing_evolution_edges: number;
    crossing_migration_edges: number;
    unmapped_bridge_edges: number;
    suboptimal_dwell_checkpoints?: number | null;
    mapped_basin_share?: number | null;
    reference_comparable_edges?: number | null;
    observed_basin_change_responses?: number | null;
    ancestry_backed_basin_change_responses?: number | null;
  };
  migration_outcomes: Record<
    string,
    { outcome: LonMigrationOutcome; subtype: 'direct_takeover' | 'recombinant_discovery' | 'descendant_discovery' | null }
  >;
  cluster_funnels: Record<string, string[]>;
  window_sensitivity: Record<string, Record<string, number>>;
  reference_aliases?: Record<string, string> | null;
  reference_neutral_evidence?: LonEdge[] | null;
};
export type EscapeLon = LonNetwork & {
  observed_basins: number;
  tested_sources: string[];
  trials_per_source: number;
  returned_to_source: number;
  non_improving: number;
};
export type OperatorLon = LonNetwork & {
  sampling?: {
    recorded_offspring: number;
    ordinary_sample: number;
    arrivals_with_selected_child: number;
    eligible_offspring?: number | null;
    discovery?:
      | {
          percent: number;
          offspring: number;
          projected_offspring: number;
          basins: number;
          improving_transitions: number;
        }[]
      | null;
  } | null;
  selected_generations: number;
  total_generations: number;
  selected_offspring: number;
  projected_links: number;
  same_basin_links: number;
  non_improving_links: number;
  improving_links: number;
  migration_edges: LonEdge[];
};
export type IslandLon = LonNetwork & {
  operator?: OperatorLon | null;
  escape?: EscapeLon | null;
  observations?: {
    leader_steps: number;
    projected_leader_steps: number;
    same_basin_leader_steps: number;
    replacements: number;
    projected_replacements: number;
    same_basin_replacements: number;
  } | null;
  recorded_copies: number;
  projected_copies: number;
  same_basin_copies: number;
  migration_edges: LonEdge[];
};

export type LonAnalysis = {
  tsp_reference?: TSPReferenceSettings | null;
  target: number | null;
  best_fitness: number | null;
  best_cluster: number | null;
  target_evaluations: number;
  target_copy_evaluations: number;
  target_clusters: number[];
  local_checked: number;
  local_audit_sampled?: boolean;
  local_evaluations: number;
  local_optima: number;
  local_clusters: number[];
  reference: LonNetwork | null;
  island?: IslandLon | null;
  trajectory?: TrajectoryLon | null;
  comparison?: LonComparison | null;
  experiment?: {
    seed: number | null;
    search_config_id: string | null;
    migration_config_id: string | null;
    landscape_id?: string | null;
  } | null;
  reference_optima_reached: number | null;
  copies: LonCopy[];
  copy_count: number;
  instance: string | null;
};
