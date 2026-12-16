import { fitness, humanise, numberFormat } from '@/format.ts';
import type { Analyses, ConvergencePoint, History } from '@/types.ts';

// The worker's crossing point for a share of the improvement along the axis, if the run had one.
export function pointAt(convergence: Analyses['convergence'], share: number, axis: 'generation' | 'evaluations'): ConvergencePoint | null {
  if (convergence.status !== 'ready') return null;
  return convergence.levels.find((level) => level.share === share)?.[axis] ?? null;
}

// The runner names its diversity measure in snake case, e.g. mean_pairwise_hamming_normalised.
export function describeDiversity(history: History): string | null {
  return history.diversity_metric ? humanise(history.diversity_metric) : null;
}

// How many individuals the runner measured diversity on, when it sampled them rather than using the whole population.
export function diversitySample(history: History): string | null {
  const sizes = history.diversity_sample_size.filter((size) => size !== null);
  if (!sizes.length) return null;
  const [low, high] = [Math.min(...sizes), Math.max(...sizes)];
  return `sampled on ${low === high ? numberFormat.format(low) : `${numberFormat.format(low)}–${numberFormat.format(high)}`} individuals`;
}

// A band of one standard deviation either side of an island's mean fitness, with the deviation beside the mean in the tooltip while shown.
export function meanSpread(mean: (number | null)[], std: (number | null)[], shown: boolean) {
  const edge = (sign: number) => mean.map((value, i) => (value === null || std[i] == null ? null : value + sign * std[i]!));
  return {
    band: { low: edge(-1), high: edge(1), hidden: !shown },
    note: shown ? (i: number) => (std[i] == null ? null : `± ${fitness(std[i]!)}`) : undefined,
  };
}

// A level counts as convergence only if the improvement left came at most this fast against the run's average pace.
// At 0.1, the 99% point counts only if at least 10% of the run came after it.
const PLATEAU_PACE = 0.1;

// The ending is judged by the strictest level reached, the one nearest the end: if it counts, the run levelled off
// even if an earlier level did not (`spedUpAfter`); if not, it was still improving.
export function convergenceVerdict<T extends { remainingShare: number; after: number }>(levels: T[]) {
  const counts = (level: T) => level.remainingShare <= PLATEAU_PACE * level.after;
  const strictest = levels.at(-1);
  const levelledOff = strictest !== undefined && counts(strictest);
  return {
    converged: levels.filter(counts),
    spedUpAfter: levelledOff ? (levels.filter((level) => !counts(level)).at(-1) ?? null) : null,
    stillImproving: strictest !== undefined && !levelledOff ? strictest : null,
  };
}
