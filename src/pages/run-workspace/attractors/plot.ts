import { maxOf, minOf } from '@/math.ts';
import type { AttractorAnalysis } from '@/types.ts';

type Node = AttractorAnalysis['nodes'][number];
type Edge = AttractorAnalysis['edges'][number];

export const DEFAULT_NODE_SIZE = 1.5;
const MIN_RADIUS = 3.75;
const MAX_RADIUS = 14;
const NODE_PADDING = MAX_RADIUS * DEFAULT_NODE_SIZE + 8;

export function scopeOf(analysis: AttractorAnalysis, islands: ReadonlySet<number>) {
  const all = islands.size === analysis.coverage.included_islands.length;
  const usage = new Map<string, AttractorAnalysis['node_usage']>();
  for (const entry of analysis.node_usage) {
    if (!islands.has(entry.island_id)) continue;
    const entries = usage.get(entry.node_id);
    if (entries) entries.push(entry);
    else usage.set(entry.node_id, [entry]);
  }

  const nodes = analysis.nodes.flatMap((node) => {
    const entries = usage.get(node.id) ?? [];
    if (!all && !entries.length) return [];
    const count = all ? node.episode_count : entries.reduce((total, entry) => total + entry.episode_count, 0);
    return [{ node, count, islands: entries.map((entry) => entry.island_id), usage: entries }];
  });
  const hasStalls = all
    ? analysis.summary.episode_count > 0
    : analysis.island_summaries.some(({ island_id, episode_count }) => island_id !== null && islands.has(island_id) && episode_count > 0);

  return { hasStalls, nodes, edges: all ? analysis.edges : analysis.edges.filter((edge) => islands.has(edge.island_id)) };
}

export type PlotScope = ReturnType<typeof scopeOf>;

export const locationLabel = (id: string) => `Location #${id.replace(/^attractor-node-/, '')}`;

// A violet-to-yellow fitness ramp, with a lighter violet for visibility on the dark stage.
const FITNESS_STOPS = ['#644ad4', '#9634ba', '#cc477b', '#f5894b', '#f8db4d'];
export const FITNESS_GRADIENT = `linear-gradient(var(--attractor-fitness-ramp-direction, to top) in srgb, ${FITNESS_STOPS.join(', ')})`;
export const FITNESS_COLORS = Array.from({ length: 65 }, (_, index) => {
  const position = (index / 64) * (FITNESS_STOPS.length - 1);
  const stop = Math.min(FITNESS_STOPS.length - 2, Math.floor(position));
  const first = (1 - (position - stop)) * 100;
  return `color-mix(in srgb, ${FITNESS_STOPS[stop]} ${first}%, ${FITNESS_STOPS[stop + 1]})`;
});

export function fitnessBounds(nodes: Node[]) {
  const values = nodes.map((node) => node.representative_fitness);
  return { low: values.length ? minOf(values) : 0, high: values.length ? maxOf(values) : 0 };
}

export function fitnessScale({ low, high }: ReturnType<typeof fitnessBounds>, logarithmic: boolean) {
  const unit = Math.max(Math.abs(low), Math.abs(high)) || 1;
  // Symmetric log preserves order and is defined at zero and for negative fitness.
  const symmetric = logarithmic && low <= 0;
  const valueOf = symmetric
    ? (value: number) => Math.sign(value) * Math.log1p(Math.abs(value))
    : logarithmic
      ? Math.log
      : (value: number) => value / unit;
  const start = valueOf(low);
  const end = valueOf(high);
  const span = end - start;
  const centre = start / 2 + end / 2;
  const middle = span && logarithmic ? (symmetric ? Math.sign(centre) * Math.expm1(Math.abs(centre)) : Math.exp(centre)) : low / 2 + high / 2;
  return {
    low,
    high,
    middle,
    label: symmetric ? 'Symmetric log scale' : logarithmic ? 'Log scale' : 'Linear scale',
    index: (fitness: number) => Math.round((span ? (valueOf(fitness) - start) / span : 0.5) * (FITNESS_COLORS.length - 1)),
  };
}

// Map the full run to a plot centred at (0, 0). Original coordinates share the same scale in both directions.
export function fitPlot(nodes: Node[], width: number, height: number, original: boolean) {
  const xs = nodes.map((node) => node.x);
  const ys = nodes.map((node) => node.y);
  const minX = minOf(xs, nodes.length ? Infinity : 0);
  const maxX = maxOf(xs, nodes.length ? -Infinity : 0);
  const minY = minOf(ys, nodes.length ? Infinity : 0);
  const maxY = maxOf(ys, nodes.length ? -Infinity : 0);
  // A common unit keeps the range and midpoint finite even when opposite endpoints are very large.
  const unit = Math.max(Math.abs(minX), Math.abs(maxX), Math.abs(minY), Math.abs(maxY)) || 1;
  const spanX = maxX / unit - minX / unit;
  const spanY = maxY / unit - minY / unit;
  const centreX = minX / unit + spanX / 2;
  const centreY = minY / unit + spanY / 2;
  const span = spanX || spanY ? Math.max(spanX, spanY, Number.EPSILON) : 1;
  const scaleX = Math.max(1, width - 2 * NODE_PADDING) / Math.max(spanX || span, span * Number.EPSILON);
  const scaleY = Math.max(1, height - 2 * NODE_PADDING) / Math.max(spanY || span, span * Number.EPSILON);
  const equalScale = spanX > 0 && spanY === 0 ? scaleX : spanY > 0 && spanX === 0 ? scaleY : Math.min(scaleX, scaleY);
  const horizontal = original ? equalScale : scaleX;
  const vertical = original ? horizontal : scaleY;
  return {
    x: (value: number) => (value / unit - centreX) * horizontal,
    y: (value: number) => (centreY - value / unit) * vertical,
    xValue: (pixels: number) => (centreX + pixels / horizontal) * unit,
    yValue: (pixels: number) => (centreY - pixels / vertical) * unit,
  };
}

export function nodeRadius(nodes: Node[]) {
  const maxCount = maxOf(
    nodes.map((node) => node.episode_count),
    1
  );
  // The baseline keeps single-episode nodes visible. Area above it increases linearly with the episode count.
  const step = Math.min(MIN_RADIUS ** 2, (MAX_RADIUS ** 2 - MIN_RADIUS ** 2) / Math.max(1, maxCount - 1));

  return (count: number) => Math.sqrt(MIN_RADIUS ** 2 + (count - 1) * step);
}

// Opposite directions and parallel island edges get stable lanes from the full run.
export function edgeLanes(edges: Edge[]) {
  const pairs = new Map<string, Edge[]>();
  for (const edge of edges) {
    const { source_node_id: from, target_node_id: to } = edge;
    if (from === to) continue;
    const key = JSON.stringify(from < to ? [from, to] : [to, from]);
    const group = pairs.get(key);
    if (group) group.push(edge);
    else pairs.set(key, [edge]);
  }
  const lanes = new Map<string, number>();
  for (const group of pairs.values()) {
    const middle = (group.length - 1) / 2;
    group.forEach((edge, i) => {
      const direction = edge.source_node_id < edge.target_node_id ? 1 : -1;
      lanes.set(edge.id, ((i - middle) * direction) / Math.max(1, middle / 3));
    });
  }
  return lanes;
}

type Circle = { x: number; y: number; radius: number };
const ARROW_END_PADDING = 3;

export function arrowPath(source: Circle, target: Circle, lane: number) {
  const dx = target.x - source.x;
  const dy = target.y - source.y;
  const distance = Math.hypot(dx, dy);
  if (distance === 0) {
    // A small loop keeps a transition drawable when distinct locations have identical projected positions.
    const side = lane < 0 ? -1 : 1;
    const core = Math.max(source.radius, target.radius);
    const reach = core + 7 + 2 * Math.abs(lane);
    const endY = target.y - core - ARROW_END_PADDING;
    return `M${source.x + side * core},${source.y} C${source.x + side * reach},${source.y - reach} ${target.x - side * reach},${target.y - reach} ${target.x},${endY}`;
  }
  const bend = Math.min(18, distance / 5) * lane;
  const qx = (source.x + target.x) / 2 - (dy / distance) * bend;
  const qy = (source.y + target.y) / 2 + (dx / distance) * bend;
  const toward = ({ x, y, radius }: Circle, padding: number) => {
    const portion = Math.min(0.8, (radius + padding) / Math.hypot(qx - x, qy - y));
    return `${x + portion * (qx - x)},${y + portion * (qy - y)}`;
  };
  return `M${toward(source, 1)} Q${qx},${qy} ${toward(target, ARROW_END_PADDING)}`;
}
