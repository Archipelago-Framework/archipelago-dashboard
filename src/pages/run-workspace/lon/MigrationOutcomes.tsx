import type { TrajectoryLon } from '@/types.ts';

import { basinScores, classifyLeaderResponse, number } from './analysis.ts';

const outcomes = {
  optimum: { label: 'Entered the global-optimum basin', color: '#95b5ee' },
  better: { label: 'Better basin', color: '#79bb95' },
  worse: { label: 'Worse basin', color: '#df9974' },
  tied: { label: 'Same basin score', color: '#9d99c8' },
  noAncestry: { label: 'No migrant ancestry in later leader', color: '#8c98a9' },
  unavailable: { label: 'Outcome uncertain', color: '#626c7b' },
} as const;

type Outcome = keyof typeof outcomes;
type Segment = (typeof outcomes)[Outcome] & { key: Outcome; count: number };
const percent = new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 1 });

function summarize(trajectory: TrajectoryLon, target: number | null, maximising: boolean) {
  const scores = basinScores(trajectory);
  const counts = new Map<Outcome, number>();
  for (const arrival of trajectory.migrations) {
    const outcome = classifyLeaderResponse(arrival, scores, target, maximising);
    counts.set(outcome.key, (counts.get(outcome.key) ?? 0) + 1);
  }
  return (Object.keys(outcomes) as Outcome[])
    .filter((key) => key !== 'optimum' || target != null)
    .map((key) => ({ key, ...outcomes[key], count: counts.get(key) ?? 0 }));
}

function share(count: number, total: number) {
  return count > 0 && count / total < 0.001 ? '<0.1%' : percent.format(count / total);
}

// Compress the range on a percentage scale so the flex columns fill the available width.
function tileWeight(count: number, total: number) {
  return Math.max(15, 100 * Math.sqrt(count / total));
}

function OutcomeTile({ segment, total }: { segment: Segment; total: number }) {
  return (
    <div className="lon-outcome-tile" data-outcome={segment.key} style={{ backgroundColor: segment.color }}>
      <dt>{segment.label}</dt>
      <dd className="lon-outcome-amount">
        <strong>{share(segment.count, total)}</strong>
      </dd>
    </div>
  );
}

export default function MigrationOutcomes({
  trajectory,
  target,
  maximising,
}: {
  trajectory?: TrajectoryLon | null;
  target: number | null;
  maximising: boolean;
}) {
  if (!trajectory?.migrations.length) {
    return <p className="lon-copy-note ink-2">No outcomes were recorded for the receiving islands’ leaders.</p>;
  }
  const total = trajectory.migrations.length;
  const segments = summarize(trajectory, target, maximising);
  segments.sort((a, b) => b.count - a.count);
  const featured = segments.slice(0, 2);
  const smaller = segments.slice(2);
  const rows = [smaller.slice(0, 2), smaller.slice(2)].filter((row) => row.length > 0);
  const smallerWeight = smaller.reduce((sum, segment) => sum + tileWeight(segment.count, total), 0);
  return (
    <figure className="lon-outcome-chart" aria-label="Migration outcomes by arrival">
      <figcaption className="ink-2">
        Share of {number.format(total)} {total === 1 ? 'arrival' : 'arrivals'} by outcome for the receiving island’s leader.
      </figcaption>
      <div className="lon-outcome-map">
        {featured.map((segment) => (
          <dl key={segment.key} className="lon-outcome-featured" style={{ flexGrow: tileWeight(segment.count, total) }}>
            <OutcomeTile segment={segment} total={total} />
          </dl>
        ))}
        {rows.length > 0 && (
          <div className="lon-outcome-compact" style={{ flexGrow: smallerWeight }}>
            {rows.map((row) => (
              <dl key={row[0]!.key} className="lon-outcome-row">
                {row.map((segment) => (
                  <OutcomeTile key={segment.key} segment={segment} total={total} />
                ))}
              </dl>
            ))}
          </div>
        )}
      </div>
      <p className="lon-outcome-size-note ink-2">Tile sizes are adjusted for readability.</p>
    </figure>
  );
}
