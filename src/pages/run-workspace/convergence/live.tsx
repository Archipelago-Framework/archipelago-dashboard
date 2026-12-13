import { useMemo } from 'react';

import { type LiveGraphState, useLiveGraph } from '@/api/events.ts';
import { isStreamingRun } from '@/api/runs.ts';
import { useNow } from '@/clock.ts';
import { CONNECTION } from '@/pages/run-workspace/search/Timeline.tsx';
import type { ResultQuery } from '@/pages/run-workspace/shared.tsx';
import type { History, Run, RunResult } from '@/types.ts';

import '@/pages/run-workspace/search/timeline.css';

// The parts of a result the tab reads, so a live run's progress can stand in for one.
export type ConvergenceData = Pick<RunResult, 'run' | 'islands' | 'history'> & { analyses: Pick<RunResult['analyses'], 'convergence'> };

type IslandSoFar = { best: number | null; generation: number; improvedAt: number; improvedEvaluations: number | null };

// Each island's best so far and when it last improved, from its generation summaries.
function islandsSoFar(history: History, maximising: boolean) {
  const better = (a: number, b: number) => (maximising ? a > b : a < b);
  const islands = new Map<number, IslandSoFar>();
  history.island.forEach((island, i) => {
    const value = history.best_so_far[i] ?? null;
    const before = islands.get(island);
    const improved = !before || (value !== null && (before.best === null || better(value, before.best)));
    islands.set(island, {
      best: improved ? value : before.best,
      generation: history.generation[i]!,
      improvedAt: improved ? history.generation[i]! : before.improvedAt,
      improvedEvaluations: improved ? (history.evaluations[i] ?? null) : before.improvedEvaluations,
    });
  });
  return islands;
}

type LiveConvergence = { data: ConvergenceData; since: Map<number, number> };
type LiveStatus = Pick<LiveGraphState, 'connection' | 'updatedAt'>;
// What the tab shows of a streamed run: its data so far, and the stream's state for the live mark.
export type LiveView = LiveConvergence & LiveStatus;

// The tab's data from a live run's progress, and each island's generations without improving so far.
// Until the graph has an island's best it comes from the generation summaries, and the convergence estimate waits for the end.
export function liveConvergence(progress: LiveGraphState['progress']): LiveConvergence | null {
  if (!progress?.run || !progress.history.island.length) return null;
  const soFar = islandsSoFar(progress.history, progress.run.maximising);
  const since = new Map<number, number>();
  for (const [island, state] of soFar) since.set(island, state.generation - state.improvedAt);
  const data: ConvergenceData = {
    run: progress.run,
    islands: progress.islands.map((entry) => {
      const state = soFar.get(entry.island);
      if (entry.best || state?.best == null) return entry;
      return { ...entry, best: { fitness: state.best, individual_id: '', generation: state.improvedAt, evaluations: state.improvedEvaluations } };
    }),
    history: progress.history,
    analyses: { convergence: { status: 'unavailable', detail: 'Estimated once the run ends.' } },
  };
  return { data, since };
}

// While a streamed run is going, its progress so far: null when the run isn't streaming, 'waiting' before its first generation.
export function useLiveConvergence(run: Run, result: ResultQuery): LiveView | 'waiting' | null {
  const streaming = isStreamingRun(run) && !result.data;
  const { progress, connection, updatedAt } = useLiveGraph(run.run_id, streaming);
  const live = useMemo(() => liveConvergence(progress), [progress]);
  if (!streaming) return null;
  return live ? { ...live, connection, updatedAt } : 'waiting';
}

// After the metric picker: the live dot and word, worded and coloured like the live status under the Search tab's network.
export function LiveMark({ connection, updatedAt }: LiveStatus) {
  const now = useNow(true);
  return (
    <span className="live-mark" title="Grows as each generation finishes; convergence is estimated once the run ends">
      <span className="network-live">
        <span className={`network-live-dot network-live-dot-${CONNECTION[connection].dot}`} />
        {CONNECTION[connection].label}
      </span>
      {updatedAt !== null && <span className="muted">updated {Math.max(0, Math.round((now - updatedAt) / 1000))}s ago</span>}
    </span>
  );
}
