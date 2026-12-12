import { cleanup, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { LiveGraphState } from '@/api/events.ts';
import { makeResult, makeRun } from '@/test/fixtures.ts';
import { renderWorkspace } from '@/test/workspace.tsx';
import type { History } from '@/types.ts';

import { liveConvergence } from './live.tsx';

// What the stream has sent so far, as the live hook would hold it.
const stream = vi.hoisted(() => ({ progress: null as LiveGraphState['progress'] }));
vi.mock('@/api/events.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api/events.ts')>();
  return {
    ...actual,
    useLiveGraph: (id: string, enabled: boolean) => ({
      ...actual.useLiveGraph(id, false),
      progress: enabled ? stream.progress : null,
      connection: 'open' as const,
      updatedAt: Date.now(),
    }),
  };
});

// Generation summaries in the order they arrived: island 0 keeps improving, island 1 stops improving after generation 1.
function arrived(rows: [island: number, generation: number, bestSoFar: number][]): History {
  return {
    ...makeResult().history,
    island: rows.map(([island]) => island),
    generation: rows.map(([, generation]) => generation),
    evaluations: rows.map(([, generation]) => (generation + 1) * 10),
    best: rows.map(([, , value]) => value),
    best_so_far: rows.map(([, , value]) => value),
    mean: rows.map(([, , value]) => value),
    std: rows.map(() => 1),
    diversity: rows.map(() => 0.5),
    diversity_sample_size: rows.map(() => null),
  };
}

function progress(): NonNullable<LiveGraphState['progress']> {
  const result = makeResult();
  return {
    run: { ...result.run, islands: [0, 1], maximising: false, stagnation_generations: 4 },
    islands: [
      { island: 0, best: { fitness: 3.5, individual_id: 'ind-7', generation: 3, evaluations: 38 }, end: null },
      { island: 1, best: null, end: null },
    ],
    history: arrived([
      [0, 0, 9],
      [1, 0, 8],
      [0, 1, 7],
      [1, 1, 6],
      [0, 2, 5],
      [1, 2, 6],
      [0, 3, 4],
      [1, 3, 6],
      [1, 4, 6],
    ]),
  };
}

describe('live convergence', () => {
  it('takes an island’s best from its summaries until the graph has one, and counts its generations without improving', () => {
    const live = liveConvergence(progress())!;
    expect(live.data.islands.map((island) => island.best)).toEqual([
      { fitness: 3.5, individual_id: 'ind-7', generation: 3, evaluations: 38 },
      { fitness: 6, individual_id: '', generation: 1, evaluations: 20 },
    ]);
    expect([...live.since]).toEqual([
      [0, 0],
      [1, 3],
    ]);
    expect(live.data.analyses.convergence.status).toBe('unavailable');
    expect(liveConvergence({ ...progress(), history: arrived([]) })).toBeNull();
  });

  it('shows a streamed run’s convergence as it goes, flags an island near the stagnation limit, and dims the tabs with nothing live', async () => {
    stream.progress = progress();
    await renderWorkspace('convergence', { run: makeRun('run-1', { status: 'running', stream: true }) });
    expect(document.querySelector('.live-mark .network-live')?.textContent).toBe('Live');
    expect(screen.getByText('Best so far', { selector: 'th' })).toBeTruthy();
    expect(screen.getAllByText('Stagnating')).toHaveLength(1);
    const dimmed = [...document.querySelectorAll('.run-tab.run-tab-later')].map((tab) => tab.textContent);
    expect(dimmed).toContain('Overview');
    expect(dimmed).not.toContain('Search');
    expect(dimmed).not.toContain('Convergence');
    expect(document.querySelector<HTMLAnchorElement>('.run-tab.run-tab-later')?.getAttribute('href')).toBeTruthy();
  });

  it('waits for live data, and leaves a finished run’s tabs and chart as usual', async () => {
    stream.progress = null;
    await renderWorkspace('convergence', { run: makeRun('run-1', { status: 'running', stream: true }) });
    expect(screen.getByText('Waiting for live data')).toBeTruthy();

    cleanup();
    await renderWorkspace('convergence');
    expect(document.querySelector('.run-tab-later')).toBeNull();
    expect(document.querySelector('.live-mark')).toBeNull();
  });
});
