import { describe, expect, it } from 'vitest';

import type { BestLineage } from '@/types.ts';

import { barMix, presence, sankeyLayout, spreadLabels } from './lineage.ts';

// Island 0's founders move to island 1 and back; island 1's stay home until the best on island 0.
const lineage: BestLineage = {
  status: 'ready',
  island_id: 0,
  ancestry_size: 10,
  founders: [
    { island_id: 1, share: 0.6 },
    { island_id: 0, share: 0.4 },
  ],
  columns: [0, 5, 10],
  flows: [
    { step: 0, source: 0, destination: 1, founder: 0, share: 0.4 },
    { step: 0, source: 1, destination: 1, founder: 1, share: 0.6 },
    { step: 1, source: 1, destination: 0, founder: 1, share: 0.6 },
    { step: 1, source: 1, destination: 0, founder: 0, share: 0.4 },
  ],
  migration_count: 0,
  cohort_foreign_shares: [],
  cohort_mean: null,
  dominant_lineage: [],
};

describe('sankeyLayout', () => {
  it('stacks every band inside its nodes without gaps or overlaps', () => {
    const { nodes, bands } = sankeyLayout(lineage, 200, 10);
    for (const node of nodes) {
      const sides = [
        bands.filter((band) => band.flow.step === node.column && band.flow.source === node.island).map((band) => [band.sourceY, band.thickness]),
        bands
          .filter((band) => band.flow.step + 1 === node.column && band.flow.destination === node.island)
          .map((band) => [band.targetY, band.thickness]),
      ];
      for (const side of sides.filter((stack) => stack.length)) {
        const sorted = side.sort((a, b) => a[0]! - b[0]!);
        expect(sorted[0]![0]).toBeCloseTo(node.y0);
        sorted.slice(1).forEach(([y], i) => expect(y).toBeCloseTo(sorted[i]![0]! + sorted[i]![1]!));
        expect(sorted.at(-1)![0]! + sorted.at(-1)![1]!).toBeCloseTo(node.y1);
      }
    }
  });

  it('puts the whole best on its own island in the last column', () => {
    expect([...presence(lineage).at(-1)!]).toEqual([[0, 1]]);
    const { nodes } = sankeyLayout(lineage, 200, 10);
    const last = nodes.filter((node) => node.column === 2);
    expect(last).toHaveLength(1);
    expect(last[0]!.y1 - last[0]!.y0).toBeCloseTo(190);
  });
});

describe('barMix', () => {
  it('splits a bar by founder and counts what crossed islands on either side of it', () => {
    // Island 1 at generation 5 holds both founders' material: island 0's arrived since generation 0, and all of it leaves.
    expect(barMix(lineage, 1, 1)).toEqual({
      mix: [
        [1, 0.6],
        [0, 0.4],
      ],
      arrived: 0.4,
      leaving: 1,
    });
  });
});

describe('spreadLabels', () => {
  it('pushes crowded labels apart and keeps the last one above the bottom', () => {
    expect(spreadLabels([10, 12, 30], 15, 100)).toEqual([10, 25, 40]);
    expect(spreadLabels([90, 95], 15, 100)).toEqual([85, 100]);
  });
});
