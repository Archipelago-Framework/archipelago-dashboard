import { useMemo } from 'react';

import { NoResult, type ResultQuery } from '@/pages/run-workspace/shared.tsx';
import type { Run, RunResult } from '@/types.ts';

import AttractorPreview from './AttractorPreview.tsx';
import Contributions from './Contributions.tsx';
import Diversity from './Diversity.tsx';
import Hero from './Hero.tsx';
import Lineage from './Lineage.tsx';
import Migration from './Migration.tsx';
import NetworkPreview from './NetworkPreview.tsx';
import { overviewData } from './overview.ts';
import RunTimeline from './RunTimeline.tsx';

import './overview.css';

function Overview({ run, result }: { run: Run; result: RunResult }) {
  const data = useMemo(() => overviewData(run, result), [run, result]);
  const migrated = run.run_settings['migration.enabled'] && result.migration_routes.some((route) => route.migrants > 0);
  const attractors = result.explainability.attractors;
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
        {migrated && <Lineage result={result} runId={run.run_id} />}
      </div>
      {attractors.status === 'ready' ? (
        <div className="overview-analysis-grid">
          <AttractorPreview analysis={attractors} runId={run.run_id} />
          <Diversity data={data} />
        </div>
      ) : (
        <Diversity data={data} />
      )}
    </div>
  );
}

export default function OverviewTab({ run, result }: { run: Run; result: ResultQuery }) {
  if (result.data) return <Overview run={run} result={result.data} />;
  return <NoResult run={run} result={result} />;
}
