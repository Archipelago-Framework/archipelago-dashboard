import { useEffect, useState } from 'react';

import { numberFormat } from '@/format.ts';
import AnalysisInfo from '@/pages/run-workspace/AnalysisInfo.tsx';
import { reducedMotion } from '@/style.ts';
import type { BestLineage, IslandBest } from '@/types.ts';

import { easeOut, foreignShare, percent } from './lineage.ts';

import './stats.css';

function useCountUp(target: number) {
  const [value, setValue] = useState(reducedMotion() ? target : 0);
  useEffect(() => {
    if (reducedMotion()) return;
    const begun = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const t = Math.min(1, (now - begun) / 1100);
      setValue(target * easeOut(t));
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [target]);
  return value;
}

// Pads the values' range to at least a point wide, so bunched values still spread apart.
// It also returns the decimals that keep labels on that range distinct.
function zoom(values: number[]) {
  const [least, most] = [Math.min(...values), Math.max(...values)];
  const span = Math.max(most - least, 0.01) * 1.16;
  const middle = (least + most) / 2;
  const start = Math.max(0, Math.min(Math.max(0, middle - span / 2), 1 - span));
  const [low, high] = [start, Math.min(1, start + span)];
  const decimals = Math.min(3, Math.max(1, Math.ceil(-Math.log10((high - low) * 100)) + 1));
  return { low, high, decimals };
}

// The dots' key entry is left out when every dot hides under the best's mark.
function CohortStrip({ shares, foreign, mean }: { shares: number[]; foreign: number; mean: number }) {
  const { low, high, decimals } = zoom([...shares, foreign, mean]);
  const fraction = (share: number) => (share - low) / (high - low);
  const at = (share: number) => `${fraction(share) * 100}%`;
  // A dot peeks out from behind the best's mark once it sits over 0.8% of the scale away.
  const dotsShow = shares.some((share) => Math.abs(fraction(share) - fraction(foreign)) > 0.008);
  return (
    <>
      <div
        className="cohort-strip"
        role="img"
        aria-label={`Best ${percent(foreign, decimals)}, generation-mates' average ${percent(mean, decimals)}`}
      >
        <span>{percent(low, decimals)}</span>
        <div className="cohort-strip-track">
          {shares.map((share, i) => (
            <i key={i} style={{ left: at(share), top: `${50 + (((i * 37) % 7) - 3) * 11}%`, animationDelay: `${(i * 53) % 400}ms` }} />
          ))}
          <b className="cohort-mean" style={{ left: at(mean) }} />
          <b className="cohort-best" style={{ left: at(foreign) }} />
        </div>
        <span>{percent(high, decimals)}</span>
      </div>
      <span className="stat-note cohort-key">
        {dotsShow && (
          <span>
            <i className="cohort-key-dot" />
            One of them
          </span>
        )}
        <span>
          <i className="cohort-key-best" />
          Best {percent(foreign, decimals)}
        </span>
        <span>
          <i className="cohort-key-mean" />
          Their average {percent(mean, decimals)}
        </span>
      </span>
    </>
  );
}

export default function Stats({ lineage, best }: { lineage: BestLineage; best: IslandBest }) {
  const shares = lineage.cohort_foreign_shares;
  const foreign = foreignShare(lineage);
  const top = lineage.founders.find((founder) => founder.island_id !== lineage.island_id);
  const shownForeign = useCountUp(foreign);
  const shownAncestry = useCountUp(lineage.ancestry_size);
  return (
    <section className="card stat-strip lineage-summary">
      <div>
        <span className="muted">Inherited from other islands</span>
        <strong>{percent(shownForeign)}</strong>
        <span className="stat-note">
          {top ? `Most from Island ${top.island_id}'s founders (${percent(top.share)})` : `All from Island ${lineage.island_id}'s own founders`}
        </span>
      </div>
      <div>
        <span className="muted">Ancestry</span>
        <strong>
          {numberFormat.format(Math.round(shownAncestry))}
          <small>{lineage.ancestry_size === 1 ? 'evaluation' : 'evaluations'}</small>
        </strong>
        <span className="stat-note">
          {lineage.migration_count
            ? `${numberFormat.format(lineage.migration_count)} ${lineage.migration_count === 1 ? 'migrant' : 'migrants'} carried part of it`
            : 'No migrant in its ancestry'}
        </span>
      </div>
      {lineage.cohort_mean !== null && (
        <div>
          <span className="muted lineage-stat-heading">
            Against the {numberFormat.format(shares.length)} others in its generation
            <AnalysisInfo title="Against the others in its generation">
              <p>
                Each dot is another individual Island {lineage.island_id} evaluated in generation {best.generation}, placed by how much of it came
                from other islands. The solid mark is the best and the dashed one their average. The scale is zoomed, so read its two ends.
              </p>
            </AnalysisInfo>
          </span>
          <CohortStrip shares={shares} foreign={foreign} mean={lineage.cohort_mean} />
        </div>
      )}
    </section>
  );
}
