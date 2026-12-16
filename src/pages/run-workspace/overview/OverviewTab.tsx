import { useMemo } from 'react';

import { NoResult, type ResultQuery } from '@/pages/run-workspace/shared.tsx';
import type { Run, RunResult } from '@/types.ts';

import AttractorPreview from './AttractorPreview.tsx';
import Contributions from './Contributions.tsx';
import Diversity from './Diversity.tsx';
import Hero from './Hero.tsx';
import Lineage from './Lineage.tsx';
import Migration from './Migration.tsx';
import OptimaPreview from './OptimaPreview.tsx';
import SearchPreview from './SearchPreview.tsx';
import { overviewData } from './overview.ts';
import RunTimeline from './RunTimeline.tsx';

import './overview.css';

// The story and timeline span the page, then the network stands beside the attractors and migration.
// Below, the credit sits beside a wider diversity, and lineage closes across the page.
function Overview({ run, result }: { run: Run; result: RunResult }) {
  const data = useMemo(() => overviewData(run, result), [run, result]);
  const migrated = run.run_settings['migration.enabled'] && result.migration.routes.some((route) => route.migrants > 0);
  const { attractors, attribution, migration_outcomes } = result.analyses;
  const outcomes = migrated && migration_outcomes.status === 'ready';
  const beside = attractors.status === 'ready' || outcomes;
  return (
    <div className="overview">
      <div className="hero-slot">
        <Hero data={data} />
      </div>
      <RunTimeline data={data} />
      <div className={`overview-maps${beside ? '' : ' overview-maps-alone'}`}>
        <div className="overview-search">
          <SearchPreview data={data} />
        </div>
        {beside && (
          <div className="overview-stack">
            {attractors.status === 'ready' && <AttractorPreview analysis={attractors} maximising={result.run.maximising} runId={run.run_id} />}
            {outcomes && <Migration data={data} />}
          </div>
        )}
      </div>
      <div className={`overview-rest${attribution.status === 'ready' ? '' : ' overview-rest-alone'}`}>
        {attribution.status === 'ready' && <Contributions data={data} />}
        <Diversity data={data} />
      </div>
      <OptimaPreview network={result.analyses.optima} run={run} maximising={result.run.maximising} />
      {migrated && <Lineage result={result} runId={run.run_id} />}
    </div>
  );
}

export default function OverviewTab({ run, result }: { run: Run; result: ResultQuery }) {
  if (result.data) return <Overview run={run} result={result.data} />;
  return <NoResult run={run} result={result} />;
}
