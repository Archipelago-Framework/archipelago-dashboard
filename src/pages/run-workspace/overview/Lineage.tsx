import { IslandSwatch } from '@/pages/run-workspace/shared.tsx';
import { foreignShare, percent } from '@/pages/run-workspace/lineage/lineage.ts';
import { MixBar } from '@/pages/run-workspace/lineage/tips.tsx';
import type { RunResult } from '@/types.ts';

import OverviewCard from './OverviewCard.tsx';

import './lineage.css';

// Where the run best's material came from: how much from other islands, and the mix of founder islands.
export default function Lineage({ result, runId }: { result: RunResult; runId: string }) {
  const attribution = result.analyses.lineage;
  const island = result.run.best_island;
  const lineage = attribution.status === 'ready' && island !== null ? attribution.islands[island] : undefined;
  if (!lineage || lineage.status !== 'ready') return null;
  const foreign = foreignShare(lineage);

  return (
    <OverviewCard
      title="Lineage"
      info={<p>Follows the run best back through its parents to the founders each island started with, and shows each island’s share.</p>}
      runId={runId}
      tab="lineage"
    >
      <p className="overview-headline">
        {foreign > 0 ? (
          <>
            The run best inherited <b>{percent(foreign)}</b> of its material from other islands&apos; founders.
          </>
        ) : (
          <>
            The run best descends entirely from <b>Island {island}</b>&apos;s own founders.
          </>
        )}
      </p>
      <div className="overview-lineage-mix">
        <MixBar mix={lineage.founders.map((founder) => [founder.island, founder.share])} />
        <div className="overview-legend">
          {lineage.founders.map((founder) => (
            <span key={founder.island}>
              <IslandSwatch island={founder.island} />
              Island {founder.island} <b>{percent(founder.share)}</b>
            </span>
          ))}
        </div>
      </div>
    </OverviewCard>
  );
}
