import { useMemo } from 'react';

import { maxOf, minOf } from '@/math.ts';
import type { AttractorAnalysis } from '@/types.ts';

type Node = AttractorAnalysis['nodes'][number];
type Edge = AttractorAnalysis['edges'][number];

export const DEFAULT_NODE_SIZE = 1.5;
const MIN_RADIUS = 3.75;
const MAX_RADIUS = 14;

// What the reader sets. The tab adds the hovered island, the selection and the tour to make the view.
export type Settings = {
  nodeSize: number;
  colourScale: 'linear' | 'log';
  showTransitions: boolean;
  showFinalStalls: boolean;
  hiddenIslands: number[];
};

export const DEFAULT_SETTINGS: Settings = {
  nodeSize: DEFAULT_NODE_SIZE,
  colourScale: 'log',
  showTransitions: true,
  showFinalStalls: true,
  hiddenIslands: [],
};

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

// A location's stalls on the visible islands: how many improved, how many lasted to the end, and the longest.
export function locationTotals(usage: AttractorAnalysis['node_usage']) {
  return {
    completed: usage.reduce((total, entry) => total + entry.completed_count, 0),
    censored: usage.reduce((total, entry) => total + entry.censored_count, 0),
    longest: maxOf(
      usage.map((entry) => entry.max_observed_gap),
      0
    ),
  };
}

export const locationLabel = (id: string) => `Location #${id.replace(/^attractor-node-/, '')}`;

// A violet-to-yellow fitness ramp, with a lighter violet for visibility on the dark stage.
export const FITNESS_STOPS = ['#644ad4', '#9634ba', '#cc477b', '#f5894b', '#f8db4d'];
export const FITNESS_GRADIENT = `linear-gradient(var(--ramp-direction, to top) in srgb, ${FITNESS_STOPS.join(', ')})`;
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
  // Symmetric log preserves order and is defined at zero and for negative fitness.
  const symmetric = logarithmic && low <= 0;
  const symmetricLog = (value: number) => Math.sign(value) * Math.log1p(Math.abs(value));
  const valueOf = symmetric ? symmetricLog : logarithmic ? Math.log : (value: number) => value;
  const start = valueOf(low);
  const end = valueOf(high);
  const span = end - start;
  const centre = (start + end) / 2;
  const middle = span && logarithmic ? (symmetric ? Math.sign(centre) * Math.expm1(Math.abs(centre)) : Math.exp(centre)) : (low + high) / 2;
  return {
    low,
    high,
    middle,
    label: symmetric ? 'Symmetric log scale' : logarithmic ? 'Log scale' : 'Linear scale',
    index: (fitness: number) => Math.round((span ? (valueOf(fitness) - start) / span : 0.5) * (FITNESS_COLORS.length - 1)),
  };
}

export type Placed = PlotScope['nodes'][number] & { x: number; y: number; radius: number };
type Point = { x: number; y: number };

// Every location's spot and size in one fixed frame, where the run's longest side is 500 units.
// Each plot scales this same picture to fit, so locations keep their places among each other at any size.
// A projected layout's positions are only approximate, so overlapping locations there are nudged apart.
function drawLocations(nodes: Node[], every: PlotScope['nodes'], radiusFor: (count: number) => number, separate: boolean) {
  const xs = nodes.map((node) => node.x);
  const ys = nodes.map((node) => node.y);
  const [minX, maxX, minY, maxY] = nodes.length ? [minOf(xs), maxOf(xs), minOf(ys), maxOf(ys)] : [0, 0, 0, 0];
  const scale = 500 / (Math.max(maxX - minX, maxY - minY) || 1);
  const centreX = (minX + maxX) / 2;
  const centreY = (minY + maxY) / 2;
  const circles = every.map(({ node, count }) => ({ x: (node.x - centreX) * scale, y: (centreY - node.y) * scale, radius: radiusFor(count) }));
  if (separate) separateCircles(circles);
  const [left, right, top, bottom] = circles.length
    ? [minOf(circles.map(({ x }) => x)), maxOf(circles.map(({ x }) => x)), minOf(circles.map(({ y }) => y)), maxOf(circles.map(({ y }) => y))]
    : [0, 0, 0, 0];
  // Room around the outermost centres for the largest location at the default size.
  const pad = MAX_RADIUS * DEFAULT_NODE_SIZE;
  return {
    positions: new Map<string, Point>(every.map(({ node }, i) => [node.id, circles[i]!])),
    radiusFor,
    toFrame: { centreX, centreY, scale },
    bounds: { x: (left + right) / 2, y: (top + bottom) / 2, width: right - left + 2 * pad, height: bottom - top + 2 * pad },
  };
}

// Fits the drawing into the plot, 8px in from each side, centred at (0, 0) and at the same scale in both directions.
export function fitPlot({ toFrame, bounds }: Pick<ReturnType<typeof drawLocations>, 'toFrame' | 'bounds'>, width: number, height: number) {
  const zoom = Math.min(Math.max(1, width - 16) / bounds.width, Math.max(1, height - 16) / bounds.height);
  return {
    zoom,
    x: (value: number) => ((value - toFrame.centreX) * toFrame.scale - bounds.x) * zoom,
    y: (value: number) => ((toFrame.centreY - value) * toFrame.scale - bounds.y) * zoom,
    xValue: (pixels: number) => toFrame.centreX + (pixels / zoom + bounds.x) / toFrame.scale,
    yValue: (pixels: number) => toFrame.centreY - (pixels / zoom + bounds.y) / toFrame.scale,
  };
}

// The visible locations scaled into the plot, largest first so small ones stay on top.
function placeLocations(nodes: PlotScope['nodes'], drawing: ReturnType<typeof drawLocations>, zoom: number): Placed[] {
  return nodes
    .map((location) => {
      const { x, y } = drawing.positions.get(location.node.id)!;
      return { ...location, x: (x - drawing.bounds.x) * zoom, y: (y - drawing.bounds.y) * zoom, radius: drawing.radiusFor(location.count) * zoom };
    })
    .sort((a, b) => b.radius - a.radius);
}

const SEPARATION_GAP = 1.5;
const SEPARATION_ROUNDS = 80;

// Pushes overlapping circles apart (the smaller one moves more) while a fading pull keeps each near its own spot.
function separateCircles(circles: (Point & { radius: number })[]) {
  const anchors = circles.map(({ x, y }) => ({ x, y }));
  const cell =
    2 *
      maxOf(
        circles.map((circle) => circle.radius),
        1
      ) +
    SEPARATION_GAP;
  for (let round = 0; round < SEPARATION_ROUNDS; round++) {
    const pull = 0.04 * (1 - round / SEPARATION_ROUNDS);
    circles.forEach((circle, i) => {
      circle.x += (anchors[i]!.x - circle.x) * pull;
      circle.y += (anchors[i]!.y - circle.y) * pull;
    });
    const grid = new Map<string, number[]>();
    circles.forEach((circle, i) => {
      const key = `${Math.floor(circle.x / cell)},${Math.floor(circle.y / cell)}`;
      const members = grid.get(key);
      if (members) members.push(i);
      else grid.set(key, [i]);
    });
    let overlapping = false;
    circles.forEach((a, i) => {
      const column = Math.floor(a.x / cell);
      const row = Math.floor(a.y / cell);
      for (let dx = -1; dx <= 1; dx++)
        for (let dy = -1; dy <= 1; dy++)
          for (const j of grid.get(`${column + dx},${row + dy}`) ?? []) {
            if (j <= i) continue;
            const b = circles[j]!;
            const least = a.radius + b.radius + SEPARATION_GAP;
            let ux = b.x - a.x;
            let uy = b.y - a.y;
            const distance = Math.hypot(ux, uy);
            if (distance >= least) continue;
            overlapping = true;
            // Locations at the same spot part along a golden-angle direction, which differs for each pair.
            const angle = distance > 1e-6 ? Math.atan2(uy, ux) : (i * 2.399963 + j) % (2 * Math.PI);
            ux = Math.cos(angle);
            uy = Math.sin(angle);
            const push = (least - distance) * 0.5;
            const share = b.radius ** 2 / (a.radius ** 2 + b.radius ** 2);
            a.x -= ux * push * 2 * share;
            a.y -= uy * push * 2 * share;
            b.x += ux * push * 2 * (1 - share);
            b.y += uy * push * 2 * (1 - share);
          }
    });
    if (!overlapping) break;
  }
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
function edgeLanes(edges: Edge[]) {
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

type Curve = { start: Point; control: Point; end: Point };

// The quadratic an edge follows from rim to rim, bent onto its lane; null when both locations sit at one spot.
function edgeCurve(source: Circle, target: Circle, lane: number, endPadding = ARROW_END_PADDING): Curve | null {
  const dx = target.x - source.x;
  const dy = target.y - source.y;
  const distance = Math.hypot(dx, dy);
  if (distance === 0) return null;
  const bend = Math.min(18, distance / 5) * lane;
  const control = { x: (source.x + target.x) / 2 - (dy / distance) * bend, y: (source.y + target.y) / 2 + (dx / distance) * bend };
  const toward = ({ x, y, radius }: Circle, padding: number) => {
    const portion = Math.min(0.8, (radius + padding) / Math.hypot(control.x - x, control.y - y));
    return { x: x + portion * (control.x - x), y: y + portion * (control.y - y) };
  };
  return { start: toward(source, 1), control, end: toward(target, endPadding) };
}

const curvePath = ({ start, control, end }: Curve) => `M${start.x},${start.y} Q${control.x},${control.y} ${end.x},${end.y}`;

export function arrowPath(source: Circle, target: Circle, lane: number, endPadding = ARROW_END_PADDING) {
  const curve = edgeCurve(source, target, lane, endPadding);
  if (curve) return curvePath(curve);
  // A small loop keeps a transition drawable when distinct locations have identical projected positions.
  const side = lane < 0 ? -1 : 1;
  const core = Math.max(source.radius, target.radius);
  const reach = core + 7 + 2 * Math.abs(lane);
  const endY = target.y - core - ARROW_END_PADDING;
  return `M${source.x + side * core},${source.y} C${source.x + side * reach},${source.y - reach} ${target.x - side * reach},${target.y - reach} ${target.x},${endY}`;
}

// What both attractor plots draw from: the fit, node sizes, positions, colour scale and edge lanes.
// Positions are worked out over every location, so hiding islands moves nothing.
export function usePlotModel(
  analysis: AttractorAnalysis,
  {
    visible,
    width,
    height,
    nodeSize,
    logarithmic,
  }: { visible?: PlotScope['nodes']; width: number; height: number; nodeSize: number; logarithmic: boolean }
) {
  const original = analysis.layout.method === 'original';
  const every = useMemo(() => scopeOf(analysis, new Set(analysis.coverage.included_islands)).nodes, [analysis]);
  const drawing = useMemo(() => {
    const radius = nodeRadius(analysis.nodes);
    return drawLocations(analysis.nodes, every, (count) => nodeSize * radius(count), !original);
  }, [analysis.nodes, every, nodeSize, original]);
  const layout = useMemo(() => fitPlot(drawing, width, height), [drawing, width, height]);
  const shown = visible ?? every;
  const circles = useMemo(() => placeLocations(shown, drawing, layout.zoom), [shown, drawing, layout.zoom]);
  const scale = useMemo(() => fitnessScale(fitnessBounds(analysis.nodes), logarithmic), [analysis.nodes, logarithmic]);
  const lanes = useMemo(() => edgeLanes(analysis.edges), [analysis.edges]);
  return { original, layout, circles, scale, lanes };
}
