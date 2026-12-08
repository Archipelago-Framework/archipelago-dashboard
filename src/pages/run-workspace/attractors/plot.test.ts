import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { makeAttractors } from '@/test/fixtures.ts';

import { arrowCurve, DEFAULT_NODE_SIZE, fitnessScale, fitPlot, nodeRadius, scopeOf, usePlotModel } from './plot.ts';

const { nodes } = makeAttractors();

describe('Attractor plot geometry', () => {
  it('gives the plot an equal aspect ratio in a wide viewport', () => {
    const layout = fitPlot({ toFrame: { centreX: 1, centreY: 2, scale: 50 }, bounds: { x: 10, y: -5, width: 400, height: 300 } }, 800, 340);

    expect(layout.x(1) - layout.x(0)).toBeCloseTo(layout.y(2) - layout.y(3));
    expect(layout.xValue(layout.x(1))).toBeCloseTo(1);
    expect(layout.yValue(layout.y(2))).toBeCloseTo(2);
  });

  it('keeps every location in place when islands are hidden, sized by its stalls on the visible ones', () => {
    const analysis = makeAttractors();
    const { result, rerender } = renderHook(
      ({ islands }) =>
        usePlotModel(analysis, { visible: scopeOf(analysis, new Set(islands)).nodes, width: 400, height: 300, nodeSize: 1, logarithmic: true }),
      { initialProps: { islands: [0, 1] } }
    );
    const shared = () => result.current.circles.find(({ node }) => node.id === 'attractor-node-0')!;
    const before = shared();

    rerender({ islands: [1] });
    expect(result.current.circles).toHaveLength(1);
    expect([shared().x, shared().y]).toEqual([before.x, before.y]);
    expect(shared().radius).toBeLessThan(before.radius);
  });

  it('adds the same node area for each additional episode', () => {
    expect(nodeRadius(nodes)(1) * DEFAULT_NODE_SIZE).toBe(5.625);
    const area = (count: number) => Math.PI * nodeRadius(nodes)(count) ** 2;
    expect(area(2)).toBeGreaterThan(area(1));
    expect(area(3) - area(2)).toBeCloseTo(area(2) - area(1));
  });

  it('keeps a transition between nearby locations inside their short span', () => {
    const curve = arrowCurve({ x: 0, y: 0, radius: 6 }, { x: 10, y: 0, radius: 6 }, 0, 3);

    expect(curve).toEqual({ start: { x: 4, y: 0 }, controls: [{ x: 5, y: 0 }], end: { x: 6, y: 0 } });
  });

  it('leaves room for the arrowhead on a transition between coincident locations', () => {
    const curve = arrowCurve({ x: 0, y: 0, radius: 6 }, { x: 0, y: 0, radius: 3 }, 0, 3);

    expect(curve.end).toEqual({ x: 0, y: -9 });
  });

  it('places the geometric midpoint halfway through the logarithmic colour scale', () => {
    const bounds = { low: 10, high: 1_000 };
    const logarithmic = fitnessScale(bounds, true);

    expect(logarithmic.middle).toBeCloseTo(100);
    expect(logarithmic.index(10)).toBe(0);
    expect(logarithmic.index(100)).toBe(32);
    expect(logarithmic.index(1_000)).toBe(64);
    expect(fitnessScale(bounds, false).index(100)).toBeLessThan(32);
  });

  it.each([
    [-99, -9, 0],
    [-99, 0, 99],
    [0, 9, 99],
  ])('uses symmetric log for a fitness range from %s through %s to %s', (low, middle, high) => {
    const logarithmic = fitnessScale({ low, high }, true);

    expect(logarithmic.label).toBe('Symmetric log scale');
    expect(logarithmic.middle).toBeCloseTo(middle);
    expect([low, middle, high].map(logarithmic.index)).toEqual([0, 32, 64]);
  });

  it('centres a constant zero fitness on the logarithmic colour scale', () => {
    const logarithmic = fitnessScale({ low: 0, high: 0 }, true);

    expect(logarithmic.middle).toBe(0);
    expect(logarithmic.index(0)).toBe(32);
  });
});
