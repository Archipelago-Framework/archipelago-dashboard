import { numberFormat } from '@/format.ts';
import type { AttractorSettings, Run } from '@/types.ts';

import { EmptyState, NoResult, type ResultQuery } from '../shared.tsx';

// The unavailable result uses the same status for legacy data, disabled analysis and analysis failures.
const NOT_RECORDED = 'Attractor analysis was not recorded for this result';
const DISABLED = 'Attractor analysis is disabled';

function Settings({ settings }: { settings?: AttractorSettings }) {
  if (!settings) return null;
  return (
    <dl className="key-value-list" aria-label="Attractor settings">
      <div>
        <dt>Minimum stall evaluations</dt>
        <dd>{numberFormat.format(settings.min_stall_evaluations)}</dd>
      </div>
      <div>
        <dt>Coordinate precision (ε)</dt>
        <dd>{settings.coordinate_epsilon}</dd>
      </div>
    </dl>
  );
}

export default function AttractorsTab({ run, result }: { run: Run; result: ResultQuery }) {
  if (!result.data) return <NoResult run={run} result={result} waitingMessage="Available when the run finishes." />;

  const { attractors } = result.data.explainability;
  if (!attractors || (attractors.status === 'unavailable' && attractors.detail === NOT_RECORDED)) {
    return <EmptyState icon="islands" title="Attractor analysis was not recorded" />;
  }
  if (attractors.status === 'unavailable') {
    const disabled = attractors.detail === DISABLED;
    return (
      <EmptyState icon={disabled ? 'islands' : 'alert'} title={disabled ? DISABLED : 'No attractor analysis for this run'}>
        {!disabled && <p>{attractors.detail}</p>}
        <Settings settings={run.clustering.attractors} />
      </EmptyState>
    );
  }

  const count = attractors.summary.episode_count;
  const settings = <Settings settings={attractors.settings} />;
  if (count === 0)
    return (
      <EmptyState icon="islands" title="No stalls met the selected threshold">
        {settings}
      </EmptyState>
    );

  return (
    <section className="card">
      <div className="card-header">
        <h3>Stall episodes</h3>
        <span className="muted">
          {numberFormat.format(count)} qualifying {count === 1 ? 'stall' : 'stalls'}
        </span>
      </div>
      {settings}
    </section>
  );
}
