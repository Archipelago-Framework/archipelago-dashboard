import { useMemo } from 'react';

import { NoResult, type ResultQuery } from '@/pages/run-workspace/shared.tsx';
import type { Run, RunResult } from '@/types.ts';

import AttractorPreview from './AttractorPreview.tsx';
import Contributions from './Contributions.tsx';
import Diversity from './Diversity.tsx';
import Hero from './Hero.tsx';
import LonPreview, { hasLonPreview } from './LonPreview.tsx';
import Migration from './Migration.tsx';
import NetworkPreview from './NetworkPreview.tsx';
import { overviewData } from './overview.ts';
import RunTimeline from './RunTimeline.tsx';

import './overview.css';

function Overview({ run, result }: { run: Run; result: RunResult }) {
  const data = useMemo(() => overviewData(run, result), [run, result]);
  const migrated = run.run_settings['migration.enabled'] && result.migration_routes.some((route) => route.migrants > 0);
  const attractors = result.explainability.attractors;
  const attractorPreview = attractors?.status === 'ready' ? <AttractorPreview analysis={attractors} runId={run.run_id} /> : null;
  const lonPreview =
    result.lon && hasLonPreview(result.lon) ? <LonPreview evidence={result.lon} runId={run.run_id} maximising={result.run.maximising} /> : null;
  const diversity = <Diversity data={data} />;
  return (
    <div className="overview">
      <div className="hero-slot">
        <Hero data={data} />
      </div>
      <RunTimeline data={data} />
      <div className="overview-grid">
        <div className={`overview-network${migrated ? ' overview-network-tall' : ''}`}>
          <NetworkPreview data={data} />
        </div>
        <Contributions data={data} />
        {migrated && <Migration data={data} />}
      </div>
      {attractorPreview || lonPreview ? (
        <div className="overview-analysis-grid">
          {attractorPreview ?? diversity}
          {lonPreview ?? diversity}
        </div>
      ) : (
        diversity
      )}
      {attractorPreview && lonPreview && diversity}
    </div>
  );
}

export default function OverviewTab({ run, result }: { run: Run; result: ResultQuery }) {
  if (result.data) return <Overview run={run} result={result.data} />;
  return <NoResult run={run} result={result} />;
}
