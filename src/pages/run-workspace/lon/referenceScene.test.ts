import { expect, it } from 'vitest';

import type { LonNetwork } from '@/types.ts';

import { drawOverlay, type OverlayFrame } from '@/pages/run-workspace/viewer/graph/overlay.ts';
import { DEFAULT_SETTINGS } from '@/pages/run-workspace/viewer/graph/settings.ts';
import { CATEGORIES, MIGRATION_EDGE, referenceScene } from './referenceScene.ts';

const graph: LonNetwork = {
  method: 'Two observed basins',
  nodes: [
    { id: 'low', category: 'observed', fitness: 1, x: 0, y: 0, strength: 0 },
    { id: 'high', category: 'observed', fitness: 9, x: 1, y: 1, strength: 1 },
  ],
  edges: [['low', 'high', 1]],
};

it.each([
  ['flat', 0],
  ['fitness', 100],
] as const)('draws a muted but distinct orange migration stroke in %s view', (height, separation) => {
  const { scene } = referenceScene(graph, true, [], [['low', 'high', 1]]);
  const strokes: { color: string; alpha: number; width: number }[] = [];
  const curves: number[][] = [];
  const canvas = {
    canvas: { width: 150, height: 150 },
    strokeStyle: '',
    globalAlpha: 1,
    lineWidth: 1,
    setTransform() {},
    clearRect() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo(...points: number[]) {
      curves.push(points);
    },
    closePath() {},
    fill() {},
    stroke() {
      strokes.push({ color: this.strokeStyle, alpha: this.globalAlpha, width: this.lineWidth });
    },
  };
  const frame: OverlayFrame = {
    scene,
    view: { ...DEFAULT_SETTINGS, height, focusIsland: null, reveal: 1, selected: -1 },
    width: 150,
    height: 150,
    at: (node) => (node < 0 ? null : [20 + node * separation, 20]),
    grow: () => 0,
    radius: () => 5,
    tour: null,
    focus: new Float32Array(0),
    hover: -1,
    islandLabels: [],
    labelAlpha: 0,
  };
  drawOverlay(canvas as unknown as CanvasRenderingContext2D, 1, frame);
  expect(strokes).toHaveLength(separation ? 3 : 2);
  expect(curves).toHaveLength(separation ? 0 : 1);
  const [halo, migration] = strokes.slice(-2);
  const ordinary = separation ? strokes[0]! : { width: 1, alpha: 0.44 };
  expect(migration!.color).toBe(MIGRATION_EDGE);
  expect(migration!.color).not.toBe(CATEGORIES.observed.color);
  expect(migration!.width).toBeGreaterThan(ordinary!.width);
  expect(migration!.alpha).toBeGreaterThan(ordinary!.alpha);
  expect(migration!.alpha).toBeLessThan(0.8);
  expect(halo!.alpha).toBeLessThan(0.12);
  expect(halo!.width).toBeGreaterThan(migration!.width);
});

it('puts better fitness lower for both optimization directions', () => {
  const [minLow, minHigh] = referenceScene(graph, false).scene.heights.fitness;
  const [maxLow, maxHigh] = referenceScene(graph, true).scene.heights.fitness;
  expect(minLow).toBeLessThan(minHigh!);
  expect(maxHigh).toBeLessThan(maxLow!);
});
