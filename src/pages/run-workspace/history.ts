import type { History } from '@/types.ts';

// One island's generation history as columns, one entry per logged generation.
export type IslandHistory = {
  island: number;
  generation: number[];
  evaluations: (number | null)[];
  best: (number | null)[];
  bestSoFar: (number | null)[];
  mean: (number | null)[];
  std: (number | null)[];
  diversity: (number | null)[];
};

export function historyByIsland(history: History): IslandHistory[] {
  const islands = new Map<number, IslandHistory>();
  const order = history.island
    .map((_, i) => i)
    .sort((a, b) => history.island[a]! - history.island[b]! || history.generation[a]! - history.generation[b]!);
  for (const i of order) {
    const island = history.island[i]!;
    let rows = islands.get(island);
    if (!rows) {
      rows = { island, generation: [], evaluations: [], best: [], bestSoFar: [], mean: [], std: [], diversity: [] };
      islands.set(island, rows);
    }
    rows.generation.push(history.generation[i]!);
    rows.evaluations.push(history.evaluations[i]!);
    rows.best.push(history.best[i]!);
    rows.bestSoFar.push(history.best_so_far[i]!);
    rows.mean.push(history.mean[i]!);
    rows.std.push(history.std[i]!);
    rows.diversity.push(history.diversity[i]!);
  }
  return [...islands.values()];
}
