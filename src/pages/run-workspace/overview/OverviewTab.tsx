import { useMemo } from 'react';

import { NoResult, type ResultQuery } from '@/pages/run-workspace/shared.tsx';
import type { Run, RunResult } from '@/types.ts';

import AttractorPreview from './AttractorPreview.tsx';
import Contributions from './Contributions.tsx';
import Diversity from './Diversity.tsx';
import Hero from './Hero.tsx';
import Lineage from './Lineage.tsx';
import LonPreview, { hasLonPreview } from './LonPreview.tsx';
import Migration from './Migration.tsx';
import NetworkPreview from './NetworkPreview.tsx';
import { overviewData } from './overview.ts';
import RunTimeline from './RunTimeline.tsx';

import './overview.css';

// The story and timeline span the page, then the network stands beside the attractors and migration.
// Below, the credit sits beside a wider diversity, and lineage closes across the page.
function Overview({ run, result }: { run: Run; result: RunResult }) {
  const data = useMemo(() => overviewData(run, result), [run, result]);
  const migrated = run.run_settings['migration.enabled'] && result.migration_routes.some((route) => route.migrants > 0);
  const attractors = result.explainability.attractors;
  const beside = attractors.status === 'ready' || migrated;
  const lonPreview =
    result.lon && hasLonPreview(result.lon) ? <LonPreview evidence={result.lon} runId={run.run_id} maximising={result.run.maximising} /> : null;
  return (
    <div className="overview">
      <div className="hero-slot">
        <Hero data={data} />
      </div>
      <RunTimeline data={data} />
      <div className={`overview-maps${beside ? '' : ' overview-maps-alone'}`}>
        <div className="overview-network">
          <NetworkPreview data={data} />
        </div>
        {beside && (
          <div className="overview-stack">
            {attractors.status === 'ready' && <AttractorPreview analysis={attractors} runId={run.run_id} />}
            {migrated && <Migration data={data} />}
          </div>
        )}
      </div>
      <div className="overview-rest">
        <Contributions data={data} />
        <Diversity data={data} />
      </div>
      {lonPreview}
      {migrated && <Lineage result={result} runId={run.run_id} />}
    </div>
  );
}

export default function OverviewTab({ run, result }: { run: Run; result: ResultQuery }) {
  if (result.data) return <Overview run={run} result={result.data} />;
  return <NoResult run={run} result={result} />;
}
