import { describe, expect, it } from 'vitest';

import type { MigrationOutcomes } from '@/types.ts';

import { classify } from './outcomes.ts';

type Outcome = { [K in Exclude<keyof MigrationOutcomes, 'status'>]: MigrationOutcomes[K][number] };

const outcome = (change: Partial<Outcome>): Outcome => ({
  generation: 10,
  source: 0,
  target: 1,
  migrant: 120,
  baseline: 100,
  baseline_kind: 'leader',
  descendant_before_next: null,
  reached_leader: null,
  unknown_reason: 'no_lineage',
  leader_after: null,
  ...change,
});

const columns = (rows: Outcome[]): MigrationOutcomes =>
  ({
    status: 'ready',
    ...Object.fromEntries(Object.keys(rows[0]!).map((key) => [key, rows.map((row) => row[key as keyof Outcome])])),
  }) as MigrationOutcomes;

describe('migrant outcomes', () => {
  it('reads better in the run’s direction', () => {
    const migrant = outcome({ migrant: 120, baseline: 100 });

    expect(classify(columns([migrant]), true)[0]!.beat).toBe('arrived');
    expect(classify(columns([migrant]), false)[0]!.beat).toBe('none');
  });

  it('separates a migrant missing from the leader from one it couldn’t check', () => {
    const [absent, reachedBetter, reachedWorse, unknown] = classify(
      columns([
        outcome({ reached_leader: false, unknown_reason: null }),
        outcome({ reached_leader: true, unknown_reason: null, leader_after: 95 }),
        outcome({ reached_leader: true, unknown_reason: null, leader_after: 101 }),
        outcome({}),
      ]),
      false
    );

    expect([absent!.trace, reachedBetter!.trace, reachedWorse!.trace, unknown!.trace]).toEqual(['none', 'better', 'notBetter', 'unknown']);
  });
});
