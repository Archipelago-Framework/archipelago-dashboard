import { describe, expect, it } from 'vitest';

import type { LineageMoment, LineageStep } from '@/types.ts';

import { markedMoments, momentsOf, placedGenerations } from './dominant.ts';

const step = (id: string, generation: number, moments: LineageMoment[] = [], share = 1): LineageStep => ({
  individual_id: id,
  island_id: 0,
  generation,
  fitness: 1,
  operator: null,
  share,
  others: [],
  moments,
});

describe('markedMoments', () => {
  it('keeps only the twelve moves that carried the most of the best', () => {
    const moves = Array.from({ length: 14 }, (_, i) => step(`m${i}`, i + 1, ['migration'], (i + 1) / 20));
    const { moments, migrations } = momentsOf([step('f', 0, ['founder']), ...moves, step('best', 20, ['best'])]);
    expect(migrations).toBe(14);
    const kept = markedMoments(moments).filter((moment) => moment.kind === 'migration');
    expect(kept.map((moment) => moment.step.individual_id)).toEqual(moves.slice(2).map((move) => move.individual_id));
  });
});

describe('placedGenerations', () => {
  it('never places a step before the one before it, whatever its own island counted', () => {
    const drifting = [step('f', 0), step('a', 30), step('m', 12), step('b', 40)];
    expect([...placedGenerations(drifting).values()]).toEqual([0, 30, 30, 40]);
  });

  it('never places a step after the best, even when a migrant counted further on its own island', () => {
    const ahead = [step('f', 0), step('m', 43), step('best', 40)];
    expect([...placedGenerations(ahead).values()]).toEqual([0, 40, 40]);
  });
});
