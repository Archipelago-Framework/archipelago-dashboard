import { adjectives, animals, colors, uniqueNamesGenerator } from 'unique-names-generator';

import { NAME_MAX } from '@/api/runs.ts';
import { CLUSTERING_STAGES, numberFormat, type ClusteringStage } from '@/format.ts';
import type {
  AttractorSettings,
  Clustering,
  NewRun,
  OverrideSpec,
  Preset,
  Presets,
  ReferenceSamplingSettings,
  RunSettings,
  TSPReferenceSettings,
} from '@/types.ts';

const STAGE_TEXT: Record<ClusteringStage, string> = {
  lsh: 'Hashes genomes into buckets of near-duplicates. Fast first pass.',
  birch: 'Builds compact sub-clusters inside each bucket.',
  denstream: 'Tracks density over time and fades stale regions.',
};

export const STAGES = CLUSTERING_STAGES.map((stage) => ({ ...stage, text: STAGE_TEXT[stage.key] }));

export type SettingKey =
  'evaluation_budget' | 'target_generations' | 'termination.stagnation_generations' | 'migration.interval' | 'migration.num_migrants' | 'seed';
export type ScheduleKey = 'migration.interval' | 'migration.num_migrants';
export type AdvancedKey = 'lsh_hashes' | 'birch_threshold' | 'denstream_epsilon' | 'denstream_half_life' | 'denstream_mu' | 'denstream_beta' | 'seed';
type AttractorKey = Exclude<keyof AttractorSettings, 'enabled'>;

export type ClusterForm = Record<ClusteringStage, boolean> & {
  detail: number;
  text: Record<AdvancedKey, string>;
  attractors: Record<AttractorKey, string>;
  tspReference: Record<keyof TSPReferenceSettings, string>;
  referenceSampling: Record<Exclude<keyof ReferenceSamplingSettings, 'schedule_version'>, string>;
  referenceScheduleVersion?: string;
};

export type Form = {
  preset: Preset;
  islands: number;
  migration: boolean;
  migrationDefaults: Pick<RunSettings, 'migration.topology' | ScheduleKey>;
  topology: string;
  text: Record<SettingKey, string>;
  clustering: ClusterForm;
  stream: boolean;
  name: string;
};

export type Patch = (change: Partial<Form>) => void;
export type SetText = (key: SettingKey) => (value: string) => void;

// The runner lays a torus out as rows x columns, the rows being the largest divisor of the island count up to its
// square root. Under 2 rows or 3 columns every island has just two neighbours, a ring, which the runner rejects.
export function torusGrid(islands: number): { rows: number; columns: number; valid: boolean } {
  let rows = 1;
  for (let candidate = 1; candidate * candidate <= islands; candidate++) if (islands % candidate === 0) rows = candidate;
  const columns = islands / rows;
  return { rows, columns, valid: rows >= 2 && columns >= 3 };
}

// The island counts the runner allows that make a torus, e.g. "6, 8 or 9 islands".
export function torusNeeds(overrides: Presets['overrides']): string {
  const spec = overrides.num_islands;
  const [min, max] = spec?.type === 'int' && spec.min !== undefined && spec.max !== undefined ? [spec.min, spec.max] : [6, 6];
  const counts = Array.from({ length: max - min + 1 }, (_, i) => min + i).filter((count) => torusGrid(count).valid);
  if (!counts.length) return 'a grid of at least 2 x 3 islands';
  return `${counts.length > 1 ? `${counts.slice(0, -1).join(', ')} or ` : ''}${counts.at(-1)} islands`;
}

// archipelago's clustering Config allows detail in this range.
export const DETAIL_MIN = 0.5;
export const DETAIL_MAX = 2;

export const randomName = () => uniqueNamesGenerator({ dictionaries: [adjectives, colors, animals], separator: '-', length: 3 });

type Rule = { int?: boolean; min?: number; max?: number; above?: number; optional?: boolean };

const AUTO_HINT = 'Blank measures it from the run';

// Advanced clustering settings; `stage` hides a field while its stage is off.
export const ADVANCED: { key: AdvancedKey; label: string; stage: ClusteringStage | null; rule: Rule; hint: string }[] = [
  { key: 'lsh_hashes', label: 'LSH hashes', stage: 'lsh', rule: { int: true, min: 1 }, hint: 'More hashes, finer blocks' },
  { key: 'birch_threshold', label: 'BIRCH threshold', stage: 'birch', rule: { above: 0, optional: true }, hint: AUTO_HINT },
  { key: 'denstream_epsilon', label: 'DenStream epsilon', stage: 'denstream', rule: { above: 0, optional: true }, hint: AUTO_HINT },
  { key: 'denstream_half_life', label: 'DenStream half-life (s)', stage: 'denstream', rule: { above: 0, optional: true }, hint: AUTO_HINT },
  { key: 'denstream_mu', label: 'DenStream μ', stage: 'denstream', rule: { above: 0 }, hint: 'Higher prunes more' },
  { key: 'denstream_beta', label: 'DenStream β', stage: 'denstream', rule: { above: 0, max: 1 }, hint: 'Higher prunes more, up to 1' },
  { key: 'seed', label: 'Clustering seed', stage: null, rule: { int: true, min: 0, max: 2 ** 32 - 1 }, hint: 'Same seed, same result' },
];

export const ATTRACTOR_FIELDS: { key: AttractorKey; label: string; rule: Rule; hint: string }[] = [
  {
    key: 'min_stall_evaluations',
    label: 'Minimum stall evaluations',
    rule: { int: true, min: 1, max: Number.MAX_SAFE_INTEGER },
    hint: 'The evaluation gap that makes a stall count on an island.',
  },
  {
    key: 'coordinate_epsilon',
    label: 'Coordinate precision',
    rule: { above: 0 },
    hint: 'Matching tolerance per continuous coordinate.',
  },
];

const DEFAULT_ATTRACTORS = { min_stall_evaluations: 100, coordinate_epsilon: 0.00001 };

const REFERENCE_SEARCH_DEFAULTS = { seed: 481, perturbations_per_trial: 1 };
const TSP_REFERENCE_DEFAULTS: TSPReferenceSettings = {
  random_starts: 24,
  nearest_neighbor_starts: 24,
  trials_per_start: 48,
  ...REFERENCE_SEARCH_DEFAULTS,
};

const REFERENCE_SEARCH_FIELDS = {
  seed: { label: 'Reference seed', rule: { int: true, min: 0, max: 2 ** 32 - 1 } },
  perturbations_per_trial: { label: 'Perturbations per trial', rule: { int: true, min: 1, max: 4 } },
};

export const TSP_REFERENCE_FIELDS = {
  random_starts: { label: 'Random starts', rule: { int: true, min: 0, max: 128 } },
  nearest_neighbor_starts: { label: 'Nearest-neighbor starts', rule: { int: true, min: 0, max: 128 } },
  trials_per_start: { label: 'Trials per start', rule: { int: true, min: 1, max: 128 } },
  ...REFERENCE_SEARCH_FIELDS,
} satisfies Record<keyof TSPReferenceSettings, { label: string; rule: Rule }>;

export const REFERENCE_SAMPLING_FIELDS = {
  starts: { label: 'Starting solutions', rule: { int: true, min: 1, max: 128, optional: true } },
  trials_per_start: { label: 'Trials per start', rule: { int: true, min: 1, max: 512, optional: true } },
  ...REFERENCE_SEARCH_FIELDS,
} satisfies Record<keyof ClusterForm['referenceSampling'], { label: string; rule: Rule }>;

const referenceBenchmarks = ['tsp', 'shifted_rotated', 'ackley', 'schwefel', 'sphere', 'knapsack', 'nguyen7', 'yacht'] as const;
export type ReferenceBenchmark = (typeof referenceBenchmarks)[number];
export function supportsReference(benchmark: string): benchmark is ReferenceBenchmark {
  return referenceBenchmarks.some((supported) => supported === benchmark);
}

function tspReferenceForm(settings = TSP_REFERENCE_DEFAULTS): ClusterForm['tspReference'] {
  return {
    random_starts: String(settings.random_starts),
    nearest_neighbor_starts: String(settings.nearest_neighbor_starts),
    trials_per_start: String(settings.trials_per_start),
    seed: String(settings.seed),
    perturbations_per_trial: String(settings.perturbations_per_trial ?? REFERENCE_SEARCH_DEFAULTS.perturbations_per_trial),
  };
}

function referenceSamplingForm(settings: ReferenceSamplingSettings = REFERENCE_SEARCH_DEFAULTS): ClusterForm['referenceSampling'] {
  return {
    starts: settings.starts == null ? '' : String(settings.starts),
    trials_per_start: settings.trials_per_start == null ? '' : String(settings.trials_per_start),
    seed: String(settings.seed),
    perturbations_per_trial: String(settings.perturbations_per_trial ?? REFERENCE_SEARCH_DEFAULTS.perturbations_per_trial),
  };
}

function attractorForm(settings = DEFAULT_ATTRACTORS): ClusterForm['attractors'] {
  return {
    min_stall_evaluations: String(settings.min_stall_evaluations),
    coordinate_epsilon: String(settings.coordinate_epsilon),
  };
}

// archipelago's clustering Config defaults, with every stage on.
export const DEFAULT_CLUSTERING: ClusterForm = {
  lsh: true,
  birch: true,
  denstream: true,
  detail: 1,
  attractors: attractorForm(),
  tspReference: tspReferenceForm(),
  referenceSampling: referenceSamplingForm(),
  text: {
    lsh_hashes: '6',
    birch_threshold: '',
    denstream_epsilon: '',
    denstream_half_life: '',
    denstream_mu: '10',
    denstream_beta: '0.5',
    seed: '0',
  },
};

function numberError(text: string, rule: Rule): string {
  const value = text.trim();
  if (!value) return rule.optional ? '' : 'Required';

  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return 'Must be a number';
  if (rule.int && !Number.isInteger(parsed)) return 'Must be a whole number';
  if (rule.min !== undefined && parsed < rule.min) return `At least ${numberFormat.format(rule.min)}`;
  if (rule.max !== undefined && parsed > rule.max) return `At most ${numberFormat.format(rule.max)}`;
  if (rule.above !== undefined && parsed <= rule.above) return `Must be above ${rule.above}`;
  return '';
}

// Python's round(), which the runner uses: halves go to the even neighbour.
const roundHalfEven = (value: number) => (value % 1 === 0.5 ? 2 * Math.round(value / 2) : Math.round(value));

// The per-island population the runner derives (dEA-runner's resolved_population_size): the island's share of the
// budget over (generations + 1), divided again by the 7 offspring per parent that evolution strategies spend, at
// least 4. Some presets' tournaments raise the runner's floor to 7, which only matters for very small budgets.
export function populationOf(form: Form): number | null {
  const budget = Number(form.text.evaluation_budget);
  const generations = Number(form.text.target_generations);
  if (!Number.isInteger(budget) || !Number.isInteger(generations) || budget < 1 || generations < 1) return null;

  const budgetPerIsland = Math.max(1, Math.floor(budget / form.islands));
  const offspring = form.preset.algorithm === 'es' ? 7 : 1;
  return Math.max(4, roundHalfEven(budgetPerIsland / ((generations + 1) * offspring)));
}

const intRule = (spec: OverrideSpec | undefined): Rule =>
  spec?.type === 'int' ? { int: true, min: spec.min, max: spec.max, optional: spec.optional } : { int: true };

export function presetSettings(
  preset: Preset,
  savedSettings?: Partial<RunSettings>
): Pick<Form, 'preset' | 'islands' | 'migration' | 'migrationDefaults' | 'topology' | 'text'> {
  const defaults = { ...preset.defaults, ...savedSettings };
  return {
    preset,
    islands: defaults.num_islands,
    migration: defaults['migration.enabled'],
    migrationDefaults: defaults,
    topology: defaults['migration.topology'],
    text: {
      evaluation_budget: String(defaults.evaluation_budget),
      target_generations: String(defaults.target_generations),
      'termination.stagnation_generations': String(defaults['termination.stagnation_generations'] ?? ''),
      'migration.interval': String(defaults['migration.interval']),
      'migration.num_migrants': String(defaults['migration.num_migrants']),
      seed: defaults.seed == null ? '' : String(defaults.seed),
    },
  };
}

export function clusteringSettings({
  lsh,
  birch,
  denstream,
  detail,
  attractors,
  tsp_reference,
  reference_sampling,
  ...settings
}: Clustering): ClusterForm {
  const text = { ...DEFAULT_CLUSTERING.text };
  for (const { key } of ADVANCED) {
    const value = settings[key];
    if (value !== undefined) text[key] = value === null ? '' : String(value);
  }
  return {
    lsh,
    birch,
    denstream,
    detail,
    text,
    attractors: attractorForm(attractors),
    tspReference: tspReferenceForm(tsp_reference),
    referenceSampling: referenceSamplingForm(reference_sampling),
    referenceScheduleVersion: reference_sampling?.schedule_version ?? 'v1',
  };
}

export function validate(form: Form, overrides: Presets['overrides']): Record<string, string> {
  const errors: Record<string, string> = {};
  const flag = (key: string, message: string) => {
    if (message) errors[key] = message;
  };

  const name = form.name.trim();
  flag('name', !name ? 'Give the run a name.' : name.length > NAME_MAX ? `At most ${NAME_MAX} characters.` : '');

  for (const key of ['evaluation_budget', 'target_generations', 'termination.stagnation_generations', 'seed'] as const)
    flag(key, numberError(form.text[key], intRule(overrides[key])));

  // A limit longer than target generations doesn't help
  const stagnationTooLong = Number(form.text['termination.stagnation_generations']) > Number(form.text.target_generations);
  if (!errors['termination.stagnation_generations'] && !errors.target_generations && stagnationTooLong)
    flag('termination.stagnation_generations', 'Must not exceed target generations');

  if (form.migration) {
    for (const key of ['migration.interval', 'migration.num_migrants'] as const) flag(key, numberError(form.text[key], intRule(overrides[key])));
    const intervalTooLong = Number(form.text['migration.interval']) > Number(form.text.target_generations);
    if (!errors['migration.interval'] && !errors.target_generations && intervalTooLong)
      flag('migration.interval', 'Must not exceed target generations');
    if (form.topology === 'torus' && !torusGrid(form.islands).valid) flag('topology', `A torus needs ${torusNeeds(overrides)}.`);
    // The runner refuses to send a whole population.
    const population = populationOf(form);
    if (!errors['migration.num_migrants'] && population !== null && Number(form.text['migration.num_migrants']) >= population)
      flag('migration.num_migrants', `Must be below the island's population of ${population}`);
  }

  const clustering = form.clustering;
  if (!STAGES.some((stage) => clustering[stage.key])) flag('stages', 'Enable at least one stage.');
  for (const field of ADVANCED)
    if (!field.stage || clustering[field.stage]) flag(`clustering.${field.key}`, numberError(clustering.text[field.key], field.rule));
  for (const { key, rule } of ATTRACTOR_FIELDS) flag(`clustering.attractors.${key}`, numberError(clustering.attractors[key], rule));
  if (form.preset.benchmark === 'tsp') {
    const reference = clustering.tspReference;
    for (const key of Object.keys(TSP_REFERENCE_FIELDS) as (keyof TSPReferenceSettings)[])
      flag(`tsp_reference.${key}`, numberError(reference[key], TSP_REFERENCE_FIELDS[key].rule));
    if (
      reference.random_starts.trim() &&
      reference.nearest_neighbor_starts.trim() &&
      Number(reference.random_starts) === 0 &&
      Number(reference.nearest_neighbor_starts) === 0
    )
      flag('tsp_reference.random_starts', 'Set at least one starting tour');
  } else if (supportsReference(form.preset.benchmark)) {
    for (const key of Object.keys(REFERENCE_SAMPLING_FIELDS) as (keyof ClusterForm['referenceSampling'])[]) {
      flag(`reference_sampling.${key}`, numberError(clustering.referenceSampling[key], REFERENCE_SAMPLING_FIELDS[key].rule));
    }
  }

  return errors;
}

export function toNewRun(form: Form): NewRun {
  const numberOf = (key: SettingKey) => Number(form.text[key]);
  const defaults = form.migrationDefaults;
  const clustering = form.clustering;
  const reference = clustering.tspReference;
  const sampling = clustering.referenceSampling;
  const customSampling =
    clustering.referenceScheduleVersion !== undefined ||
    sampling.starts.trim() ||
    sampling.trials_per_start.trim() ||
    Number(sampling.seed) !== REFERENCE_SEARCH_DEFAULTS.seed ||
    Number(sampling.perturbations_per_trial) !== REFERENCE_SEARCH_DEFAULTS.perturbations_per_trial;

  const run_settings: RunSettings = {
    num_islands: form.islands,
    evaluation_budget: numberOf('evaluation_budget'),
    target_generations: numberOf('target_generations'),
    'termination.stagnation_generations': numberOf('termination.stagnation_generations'),
    'migration.enabled': form.migration,
    // With migration off, use the starting values and drop any half-edited values.
    'migration.topology': form.migration ? form.topology : defaults['migration.topology'],
    'migration.interval': form.migration ? numberOf('migration.interval') : defaults['migration.interval'],
    'migration.num_migrants': form.migration ? numberOf('migration.num_migrants') : defaults['migration.num_migrants'],
  };
  if (form.text.seed.trim()) run_settings.seed = numberOf('seed');

  // Only the enabled stages' settings are sent; a blank distance is sent as null, which means auto.
  const stageSettings: Partial<Clustering> = Object.fromEntries(
    ADVANCED.filter((field) => !field.stage || clustering[field.stage]).map((field) => {
      const text = clustering.text[field.key].trim();
      return [field.key, text ? Number(text) : null];
    })
  );
  return {
    run_name: form.name.trim(),
    preset: form.preset.preset,
    run_settings,
    stream: form.stream,
    clustering: {
      lsh: clustering.lsh,
      birch: clustering.birch,
      denstream: clustering.denstream,
      detail: clustering.detail,
      ...stageSettings,
      attractors: {
        enabled: true,
        min_stall_evaluations: Number(clustering.attractors.min_stall_evaluations),
        coordinate_epsilon: Number(clustering.attractors.coordinate_epsilon),
      },
      ...(form.preset.benchmark === 'tsp' && {
        tsp_reference: {
          random_starts: Number(reference.random_starts),
          nearest_neighbor_starts: Number(reference.nearest_neighbor_starts),
          trials_per_start: Number(reference.trials_per_start),
          seed: Number(reference.seed),
          perturbations_per_trial: Number(reference.perturbations_per_trial),
        },
      }),
      ...(form.preset.benchmark !== 'tsp' &&
        supportsReference(form.preset.benchmark) &&
        customSampling && {
          reference_sampling: {
            ...(clustering.referenceScheduleVersion !== undefined && { schedule_version: clustering.referenceScheduleVersion }),
            starts: sampling.starts.trim() ? Number(sampling.starts) : null,
            trials_per_start: sampling.trials_per_start.trim() ? Number(sampling.trials_per_start) : null,
            seed: Number(sampling.seed),
            perturbations_per_trial: Number(sampling.perturbations_per_trial),
          },
        }),
    },
  };
}
