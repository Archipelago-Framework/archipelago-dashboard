import { describe, expect, it } from 'vitest';

import { makeAttractors } from '@/test/fixtures.ts';

import { drawMarks, locationAt, type MarksFrame } from './marks.ts';
import type { Placed } from './plot.ts';

const analysis = makeAttractors();
const [first, second] = analysis.nodes as [MarksFrame['circles'][number]['node'], MarksFrame['circles'][number]['node']];
const third = { ...second, id: 'attractor-node-2' };
const place = (node: Placed['node'], x: number, y: number, radius: number, islands: number[]): Placed => ({
  node,
  count: 1,
  islands,
  usage: [],
  x,
  y,
  radius,
});
const edge = (id: string, from: string, to: string, island: number) => ({
  ...analysis.edges[0]!,
  id,
  source_node_id: from,
  target_node_id: to,
  island_id: island,
});

const frame = (patch: Partial<MarksFrame> = {}): MarksFrame => ({
  circles: [place(first, 0, 0, 10, [0, 1]), place(second, 4, 0, 3, [0])],
  edges: [],
  lanes: new Map(),
  fitnessIndex: () => 0,
  camera: { scale: 1, x: 0, y: 0 },
  centre: { x: 100, y: 100 },
  clip: null,
  selected: null,
  toured: null,
  ringShown: false,
  hoveredIsland: null,
  highlighted: new Set(),
  showTransitions: true,
  showFinalStalls: true,
  ...patch,
});

// The opacity of each arrow as drawn, from the strokes in the arrows' grey.
function arrowOpacities(patch: Partial<MarksFrame>) {
  const strokes: number[] = [];
  const state: Record<string | symbol, unknown> = {};
  const ctx = new Proxy(state, {
    get: (_target, key) =>
      key in state ? state[key] : key === 'stroke' ? () => state.strokeStyle === '#a1a1a1' && strokes.push(state.globalAlpha as number) : () => {},
  }) as unknown as CanvasRenderingContext2D;
  const circles = [place(first, 0, 0, 5, [0, 1]), place(second, 40, 0, 5, [0, 1]), place(third, 0, 40, 5, [0])];
  const edges = [edge('a', first.id, second.id, 0), edge('b', second.id, first.id, 1), edge('c', first.id, third.id, 0)];
  drawMarks(ctx, 1, frame({ circles, edges, ...patch }));
  return strokes;
}

describe('Attractor marks', () => {
  it('hits the topmost location, and spreads positions but not sizes when zoomed in', () => {
    expect(locationAt(frame(), { x: 104, y: 100 })).toBe(second.id);
    expect(locationAt(frame(), { x: 95, y: 100 })).toBe(first.id);
    expect(locationAt(frame(), { x: 120, y: 100 })).toBeNull();

    const zoomed = frame({ camera: { scale: 2, x: 0, y: 0 } });
    expect(locationAt(zoomed, { x: 110.5, y: 100 })).toBe(second.id);
    expect(locationAt(zoomed, { x: 104, y: 100 })).toBe(first.id);
    expect(locationAt(frame({ clip: { left: 0, top: 0, width: 50, height: 50 } }), { x: 104, y: 100 })).toBeNull();
  });

  it('fades arrows by hovered island, selection and tour stop, in that order of strength', () => {
    expect(arrowOpacities({})).toEqual([0.46, 0.46, 0.46]);
    expect(arrowOpacities({ hoveredIsland: 1 })).toEqual([0.06, 0.46, 0.06]);
    expect(arrowOpacities({ selected: second.id })).toEqual([0.9, 0.9, 0.08]);
    expect(arrowOpacities({ selected: second.id, hoveredIsland: 1 })).toEqual([0.06, 0.9, 0.06]);
    expect(arrowOpacities({ toured: third.id })).toEqual([0.12, 0.12, 0.46]);
    expect(arrowOpacities({ showTransitions: false })).toEqual([]);
  });
});
