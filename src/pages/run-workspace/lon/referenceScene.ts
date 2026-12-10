import type { LonEdge, LonNetwork, LonNode } from '@/types.ts';

import type { Scene } from '@/pages/run-workspace/viewer/graph/scene.ts';

export const CATEGORIES: Record<LonNode['category'], { color: string; label: string }> = {
  global: { color: '#ff786e', label: 'Global optimum' },
  global_funnel: { color: '#ffb2cd', label: 'Global funnel' },
  suboptimal_sink: { color: '#8097ff', label: 'Suboptimal sampled sink' },
  suboptimal_funnel: { color: '#76d9fc', label: 'Suboptimal funnel' },
  sampled: { color: '#bac6d5', label: 'Sampled optimum' },
  sampled_sink: { color: '#919fff', label: 'Sampled sink' },
  observed: { color: '#76d9fc', label: 'Observed basin' },
  observed_sink: { color: '#919fff', label: 'No recorded exit' },
  untested: { color: '#8494ad', label: 'Destination only' },
};
const categories = Object.keys(CATEGORIES) as LonNode['category'][];

export const MIGRATION_EDGE = '#d39358';
export const basinPairKey = (from: string, to: string) => JSON.stringify([from, to]);

function fitnessHeights(scores: number[], maximising: boolean, domain: number[]) {
  let min = Infinity;
  let max = -Infinity;
  for (const values of [scores, domain]) {
    for (const score of values) {
      if (!Number.isFinite(score)) continue;
      min = Math.min(min, score);
      max = Math.max(max, score);
    }
  }
  if (max <= min) return new Float32Array(scores.length);
  const direction = maximising ? -1 : 1;
  return Float32Array.from(scores, (score) => {
    if (!Number.isFinite(score)) return 0;
    return direction * (1.8 * ((score - min) / (max - min)) - 0.9);
  });
}

export function referenceScene(reference: LonNetwork, maximising: boolean, fitnessDomain: number[] = [], migrationEdges?: LonEdge[]) {
  const { nodes } = reference;
  const count = nodes.length;
  const basinIndex = new Map(nodes.map((node, i) => [node.id, i]));
  const ids = nodes.map((_, i) => i);
  const slots = Uint8Array.from(nodes, (node) => categories.indexOf(node.category));
  const counts = categories.map(() => 0);
  for (const slot of slots) counts[slot]!++;
  const empty = new Float32Array(count);
  const scores = nodes.map((node) => node.fitness);
  const height = fitnessHeights(scores, maximising, fitnessDomain);
  const edges = [...reference.edges, ...(migrationEdges ?? [])].flatMap(([source, target, weight], index) => {
    const a = basinIndex.get(source);
    const b = basinIndex.get(target);
    if (a === undefined || b === undefined) return [];
    const replacement = index >= reference.edges.length;
    const color = replacement ? MIGRATION_EDGE : undefined;
    return [[a, b, weight, color, replacement ? basinPairKey(source, target) : undefined] as const];
  });
  const baseSize = migrationEdges ? 4.5 : 6;
  const weightScale = migrationEdges ? 2 : 3.2;
  const scene: Scene = {
    count,
    ids,
    index: new Map(ids.map((id) => [id, id])),
    islands: categories.map((_, i) => i),
    clusters: counts,
    slot: slots,
    x: Float32Array.from(nodes, (node) => node.x),
    y: Float32Array.from(nodes, (node) => node.y),
    heights: { fitness: height, mean: height, time: empty, genome: empty, flat: empty },
    bestFitness: scores,
    meanFitness: scores,
    visits: nodes.map((node) => node.strength),
    firstEval: ids,
    size: Float32Array.from(nodes, (node) => baseSize + weightScale * Math.log2(1 + node.strength)),
    shared: empty,
    faded: empty,
    reveal: empty,
    edges: {
      a: Int32Array.from(edges, ([a]) => a),
      b: Int32Array.from(edges, ([, b]) => b),
      weight: Float32Array.from(edges, ([, , weight]) => weight),
      reveal: new Float32Array(edges.length),
    },
    migrations: { a: new Int32Array(0), b: new Int32Array(0), count: new Float32Array(0), route: [] },
    routes: [],
    islandBest: categories.map(() => -1),
    runBest: -1,
    maxTraversals: edges.reduce((max, [, , weight]) => Math.max(max, weight), 1),
    directed: {
      palette: categories.map((category) => CATEGORIES[category].color),
      edgeColours: edges.map((edge) => edge[3]),
      edgeStyle: migrationEdges ? 'muted' : undefined,
    },
  };
  return { scene, basinIndex, edgePairs: edges.map((edge) => edge[4]) };
}
