import type { LonEdge } from '@/types.ts';

import type { Scene } from '@/pages/run-workspace/viewer/graph/scene.ts';

export type GraphNode = { id: string; fitness: number; x: number; y: number; weight: number; slot: number };

// The global optimum's ring and marks on both graphs and the depth scale.
export const GLOBAL_COLOR = '#ff786e';
// Migration links on the island paths.
export const MIGRATION_COLOR = '#d39358';
// The global optimum's funnel, the three biggest others, then the rest.
export const FUNNEL_COLORS = [GLOBAL_COLOR, '#76d9fc', '#b39dff', '#f5c26b', '#4b5563'];

// Each funnel's colour slot, the funnels named in the legend and how many share the last colour.
export function funnelSlots(optima: { id: string; funnel: string; kind: string }[]) {
  const sizes = new Map<string, number>();
  for (const optimum of optima) sizes.set(optimum.funnel, (sizes.get(optimum.funnel) ?? 0) + 1);
  const global = optima.find((optimum) => optimum.kind === 'global')?.id;
  const ranked = [...sizes.keys()].filter((funnel) => funnel !== global).sort((a, b) => sizes.get(b)! - sizes.get(a)!);
  const named = ranked.slice(0, 3);
  const slots = new Map([...(global ? [[global, 0] as const] : []), ...named.map((funnel, i) => [funnel, i + 1] as const)]);
  return { slotOf: (funnel: string) => slots.get(funnel) ?? 4, global, named, rest: ranked.length - named.length };
}

// Better fitness sits lower, on one scale for both graphs so their depths compare.
function heights(scores: number[], maximising: boolean, domain: number[]) {
  const values = [...scores, ...domain].filter(Number.isFinite);
  const min = Math.min(...values);
  const max = Math.max(...values);
  if (!(max > min)) return new Float32Array(scores.length);
  const direction = maximising ? -1 : 1;
  return Float32Array.from(scores, (score) => direction * (1.8 * ((score - min) / (max - min)) - 0.9));
}

export type GraphLinks = { edges: LonEdge[]; color: string };

// Links are drawn in their own colour over the muted path edges, as migrations are on the island paths.
export function optimaScene(
  nodes: GraphNode[],
  edges: LonEdge[],
  palette: string[],
  maximising: boolean,
  domain: number[],
  links?: GraphLinks
): Scene {
  const count = nodes.length;
  const index = new Map(nodes.map((node, i) => [node.id, i]));
  const ids = nodes.map((_, i) => i);
  const slot = Uint8Array.from(nodes, (node) => node.slot);
  const clusters = palette.map(() => 0);
  for (const value of slot) clusters[value]!++;
  const empty = new Float32Array(count);
  const scores = nodes.map((node) => node.fitness);
  const height = heights(scores, maximising, domain);
  const all = [...edges.map((edge) => [edge, undefined] as const), ...(links ? links.edges.map((edge) => [edge, links.color] as const) : [])];
  const lines = all.flatMap(([[source, target, weight], color]) => {
    const a = index.get(source);
    const b = index.get(target);
    return a === undefined || b === undefined ? [] : [[a, b, weight, color] as const];
  });
  const linked = new Set(lines.flatMap(([a, b, , color]) => (color === undefined ? [] : [`${a} ${b}`])));
  return {
    count,
    ids,
    index: new Map(ids.map((id) => [id, id])),
    islands: palette.map((_, i) => i),
    clusters,
    slot,
    x: Float32Array.from(nodes, (node) => node.x),
    y: Float32Array.from(nodes, (node) => node.y),
    heights: { fitness: height, mean: height, time: empty, genome: empty, flat: empty },
    bestFitness: scores,
    meanFitness: scores,
    visits: nodes.map((node) => node.weight),
    firstEval: ids,
    size: Float32Array.from(nodes, (node) => 4 + 2 * Math.log2(1 + node.weight)),
    shared: empty,
    faded: empty,
    reveal: empty,
    edges: {
      a: Int32Array.from(lines, ([a]) => a),
      b: Int32Array.from(lines, ([, b]) => b),
      weight: Float32Array.from(lines, ([, , weight]) => weight),
      reveal: new Float32Array(lines.length),
    },
    migrations: { a: new Int32Array(0), b: new Int32Array(0), count: new Float32Array(0), route: [] },
    routes: [],
    islandBest: palette.map(() => -1),
    runBest: -1,
    maxTraversals: lines.reduce((max, [, , weight]) => Math.max(max, weight), 1),
    directed: {
      palette,
      edgeColours: lines.map(([, , , color]) => color),
      covered: lines.map(([a, b, , color]) => color === undefined && linked.has(`${a} ${b}`)),
      edgeStyle: 'muted',
    },
  };
}
