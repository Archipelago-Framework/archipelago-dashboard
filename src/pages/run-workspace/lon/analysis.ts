import type { LonAnalysis, TrajectoryLon } from '@/types.ts';

export function better(value: number | null | undefined, before: number | null | undefined, maximising: boolean): boolean | null {
  if (value == null || before == null) return null;
  return maximising ? value > before : value < before;
}

export const number = new Intl.NumberFormat(undefined, { maximumSignificantDigits: 8 });
export const displayScore = (value: number | null | undefined) =>
  value == null ? '—' : value !== 0 && Math.abs(value) < 0.000001 ? value.toExponential(3) : number.format(value);

export function targetStatus(lon: LonAnalysis) {
  if (lon.target === null) return 'No certified optimum in the run data.';
  const hits = lon.target_evaluations + lon.target_copy_evaluations;
  if (hits > 0) return `This run recorded ${number.format(hits)} exact ${hits === 1 ? 'hit' : 'hits'}.`;
  const gap = lon.best_fitness === null ? 0 : Math.abs(lon.best_fitness - lon.target);
  return gap > 0 ? `The closest recorded score was ${displayScore(gap)} away.` : 'This run recorded no verified hit.';
}

type MigrationArrival = TrajectoryLon['migrations'][number];

const responseReasons = new Map([
  ['intervening_migration', 'had another migration at or before follow-up'],
  ['concurrent_deliveries', 'had overlapping transfers in the same generation'],
  ['response_checkpoint_unavailable', 'had no recorded follow-up leader'],
  ['basin_evidence_unavailable', 'had incomplete basin records'],
  ['lineage_unavailable', 'had incomplete ancestry records'],
  ['response_window_unavailable', 'had no usable follow-up window'],
]);

export function basinScores(trajectory?: TrajectoryLon | null) {
  const scores = new Map(Object.entries(trajectory?.receipt_only_basin_fitness ?? {}));
  for (const node of trajectory?.nodes ?? []) scores.set(node.id, node.fitness);
  return scores;
}

export function classifyLeaderResponse(event: MigrationArrival, scores: Map<string, number>, target: number | null, maximising: boolean) {
  const before = scores.get(event.pre_node ?? '');
  const after = scores.get(event.post_node ?? '');
  if (event.reason != null) {
    return { key: 'unavailable', reason: responseReasons.get(event.reason) ?? 'had an unspecified reason in the run data' } as const;
  }
  if (event.migrant_ancestry_retained == null || before == null || after == null) {
    return { key: 'unavailable', reason: 'had incomplete comparison records' } as const;
  }
  if (!event.migrant_ancestry_retained) return { key: 'noAncestry' } as const;
  if (target != null && after === target && before !== target) return { key: 'optimum' } as const;
  if (before === after) return { key: 'tied' } as const;
  const gain = maximising ? after - before : before - after;
  return { key: gain > 0 ? 'better' : 'worse' } as const;
}
