import { numberFormat } from '@/format.ts';
import type { Run } from '@/types.ts';

import { EmptyState, NoResult, type ResultQuery } from '../shared.tsx';

// The unavailable result uses the same status for legacy data, disabled analysis and analysis failures.
const NOT_RECORDED = 'Attractor analysis was not recorded for this result';
const DISABLED = 'Attractor analysis is disabled';

export default function AttractorsTab({ run, result }: { run: Run; result: ResultQuery }) {
  if (!result.data) return <NoResult run={run} result={result} waitingMessage="Available when the run finishes." />;

  const { attractors } = result.data.explainability;
  if (!attractors || (attractors.status === 'unavailable' && attractors.detail === NOT_RECORDED)) {
    return <EmptyState icon="islands" title="Attractor analysis was not recorded" />;
  }
  if (attractors.status === 'unavailable') {
    if (attractors.detail === DISABLED) return <EmptyState icon="islands" title={DISABLED} />;
    return (
      <EmptyState icon="alert" title="No attractor analysis for this run">
        <p>{attractors.detail}</p>
      </EmptyState>
    );
  }

  const count = attractors.summary.episode_count;
  if (count === 0) return <EmptyState icon="islands" title="No stalls met the selected threshold" />;

  return (
    <section className="card">
      <div className="card-header">
        <h3>Stall episodes</h3>
        <span className="muted">
          {numberFormat.format(count)} qualifying {count === 1 ? 'stall' : 'stalls'}
        </span>
      </div>
    </section>
  );
}
