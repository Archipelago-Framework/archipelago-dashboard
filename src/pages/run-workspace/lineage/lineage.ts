import type { BestLineage, LineageFlow } from '@/types.ts';

// One decimal by default, so nearby shares don't print the same.
export const percent = (share: number, decimals = 1) => {
  const step = 10 ** -decimals;
  if (share > 0 && share * 100 < step) return `<${step}%`;
  if (share < 1 && share * 100 > 100 - step) return `>${(100 - step).toFixed(decimals)}%`;
  return `${share === 0 || share === 1 ? share * 100 : (share * 100).toFixed(decimals)}%`;
};

// Clamped, as the first frame can be stamped slightly before the animation starts.
export const easeOut = (t: number) => 1 - (1 - Math.max(0, t)) ** 3;

export const foreignShare = (lineage: BestLineage) => 1 - (lineage.founders.find((founder) => founder.island_id === lineage.island_id)?.share ?? 0);

type MigrantOrigin = { arrivedAt: number; from: number; foundOn: number; originId: string };

// Where a best that arrived by migration came from: the island it last left, and the island it was created on.
export function migrantOrigin(lineage: BestLineage): MigrantOrigin | null {
  const steps = lineage.dominant_lineage;
  const best = steps.at(-1);
  if (!best || best.operator !== 'migration_arrival' || steps.length < 2) return null;
  let created = steps.length - 2;
  while (created > 0 && steps[created]!.operator === 'migration_arrival') created--;
  return { arrivedAt: best.generation, from: steps.at(-2)!.island_id, foundOn: steps[created]!.island_id, originId: steps[created]!.individual_id };
}

// The best's share on each island at every column, read from the flows leaving it or, for the last, entering it.
export function presence(lineage: BestLineage): Map<number, number>[] {
  const columns = lineage.columns.map(() => new Map<number, number>());
  const add = (column: Map<number, number>, island: number, share: number) => column.set(island, (column.get(island) ?? 0) + share);
  for (const flow of lineage.flows) {
    add(columns[flow.step]!, flow.source, flow.share);
    if (flow.step === columns.length - 2) add(columns[flow.step + 1]!, flow.destination, flow.share);
  }
  if (columns.length === 1) columns[0]!.set(lineage.island_id, 1);
  return columns;
}

// A bar's share by founder island, with what arrived since the previous column and what leaves by the next.
export function barMix(lineage: BestLineage, column: number, island: number) {
  const last = lineage.columns.length - 1;
  const mix = new Map<number, number>();
  let [arrived, leaving] = [0, 0];
  for (const flow of lineage.flows) {
    const out = column < last && flow.step === column && flow.source === island;
    const into = column > 0 && flow.step === column - 1 && flow.destination === island;
    if (column < last ? out : into) mix.set(flow.founder, (mix.get(flow.founder) ?? 0) + flow.share);
    if (into && flow.source !== island) arrived += flow.share;
    if (out && flow.destination !== island) leaving += flow.share;
  }
  return { mix: [...mix].sort((a, b) => b[1] - a[1]), arrived, leaving };
}

export type SankeyNode = { column: number; island: number; share: number; y0: number; y1: number };
export type SankeyBand = { flow: LineageFlow; sourceY: number; targetY: number; thickness: number };

// All columns share one scale so a band keeps its thickness across the chart.
// Bands leave and enter nodes in island order, so bands between the same two islands stay together.
export function sankeyLayout(lineage: BestLineage, height: number, gap: number): { nodes: SankeyNode[]; bands: SankeyBand[] } {
  const columns = presence(lineage);
  const crowded = Math.max(...columns.map((column) => column.size));
  const scale = height - gap * (crowded - 1);
  const nodes: SankeyNode[] = [];
  const top = new Map<string, number>();
  columns.forEach((column, index) => {
    const islands = [...column.keys()].sort((a, b) => a - b);
    let y = (height - (scale + gap * (islands.length - 1))) / 2;
    for (const island of islands) {
      const share = column.get(island)!;
      nodes.push({ column: index, island, share, y0: y, y1: y + share * scale });
      top.set(`${index}-${island}`, y);
      y += share * scale + gap;
    }
  });

  const leaving = new Map(top);
  const entering = new Map(top);
  const take = (cursor: Map<string, number>, key: string, thickness: number) => {
    const y = cursor.get(key)!;
    cursor.set(key, y + thickness);
    return y;
  };
  const sourceY = new Map<LineageFlow, number>();
  for (const flow of [...lineage.flows].sort(
    (a, b) => a.step - b.step || a.source - b.source || a.destination - b.destination || a.founder - b.founder
  ))
    sourceY.set(flow, take(leaving, `${flow.step}-${flow.source}`, flow.share * scale));
  const bands: SankeyBand[] = [...lineage.flows]
    .sort((a, b) => a.step - b.step || a.destination - b.destination || a.source - b.source || a.founder - b.founder)
    .map((flow) => {
      const thickness = flow.share * scale;
      return { flow, sourceY: sourceY.get(flow)!, targetY: take(entering, `${flow.step + 1}-${flow.destination}`, thickness), thickness };
    });
  return { nodes, bands };
}

// Nudges labels wanting to sit at `centres` (top to bottom) at least `gap` apart, kept above `bottom`.
export function spreadLabels(centres: number[], gap: number, bottom: number) {
  const ys = [...centres];
  for (let i = 1; i < ys.length; i++) ys[i] = Math.max(ys[i]!, ys[i - 1]! + gap);
  for (let i = ys.length - 1; i >= 0; i--) ys[i] = Math.min(ys[i]!, i < ys.length - 1 ? ys[i + 1]! - gap : bottom);
  return ys;
}

// How many leading columns of flows every island's best shares, each flow within one percentage point.
export function sharedSteps(lineages: BestLineage[]) {
  if (lineages.length < 2) return 0;
  const steps = Math.min(...lineages.map((lineage) => lineage.columns.length - 1));
  const flowsAt = (lineage: BestLineage, step: number) =>
    new Map(lineage.flows.filter((flow) => flow.step === step).map((flow) => [`${flow.source}-${flow.destination}-${flow.founder}`, flow.share]));
  for (let step = 0; step < steps; step++) {
    const all = lineages.map((lineage) => flowsAt(lineage, step));
    const keys = new Set(all.flatMap((flows) => [...flows.keys()]));
    const differs = [...keys].some((key) => {
      const shares = all.map((flows) => flows.get(key) ?? 0);
      return Math.max(...shares) - Math.min(...shares) > 0.01;
    });
    if (differs) return step;
  }
  return steps;
}
