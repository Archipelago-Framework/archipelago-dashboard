import { useCallback, useMemo, useState } from 'react';

import Icon from '@/components/Icon.tsx';
import { numberFormat } from '@/format.ts';
import AttractorEmptyState from '@/pages/run-workspace/attractors/AttractorEmptyState.tsx';
import AttractorMarks, { FitnessLegend } from '@/pages/run-workspace/attractors/AttractorMarks.tsx';
import { DEFAULT_NODE_SIZE, edgeLanes, fitnessBounds, fitnessScale, fitPlot, nodeRadius, scopeOf } from '@/pages/run-workspace/attractors/plot.ts';
import { useAttractorCamera } from '@/pages/run-workspace/attractors/useAttractorCamera.ts';
import { useSize } from '@/pages/run-workspace/charts/LineChart.tsx';
import { locationHref, navigate } from '@/route.ts';
import type { AttractorAnalysis } from '@/types.ts';

import OverviewCard from './OverviewCard.tsx';
import { plural } from './overview.ts';

import './network-preview.css';

function PreviewPlot({ analysis, runId }: { analysis: AttractorAnalysis; runId: string }) {
  const [engaged, setEngaged] = useState(false);
  const [box, size] = useSize();
  const width = size.width || 320;
  const height = size.height || 240;
  const { camera, viewport, resetView, plotHandlers } = useAttractorCamera({ cx: width / 2, cy: height / 2, height, wheelEnabled: engaged });
  const original = analysis.layout.method === 'original';
  const scope = useMemo(() => scopeOf(analysis, new Set(analysis.coverage.included_islands)), [analysis]);
  const layout = useMemo(() => fitPlot(analysis.nodes, width, height, original), [analysis.nodes, width, height, original]);
  const lanes = useMemo(() => edgeLanes(analysis.edges), [analysis.edges]);
  const scale = useMemo(() => fitnessScale(fitnessBounds(analysis.nodes), true), [analysis.nodes]);
  const radiusFor = useMemo(() => {
    const radius = nodeRadius(analysis.nodes);
    return (count: number) => radius(count) * DEFAULT_NODE_SIZE;
  }, [analysis.nodes]);
  const openLocation = useCallback((location: string) => navigate(locationHref(runId, 'attractors', location)), [runId]);

  return (
    <div
      className="preview-stage network-stage overview-attractor-preview"
      onPointerDown={() => setEngaged(true)}
      onPointerLeave={() => setEngaged(false)}
    >
      <div className="overview-attractor-plot" ref={box}>
        <div
          ref={viewport}
          className="attractor-plot"
          tabIndex={0}
          role="group"
          aria-label="Attractor network preview"
          aria-description="Drag or use the arrow keys to pan. Click to enable scroll zoom, or press plus or minus. Press R to reset."
          {...plotHandlers}
        >
          <svg
            viewBox={`${-width / 2} ${-height / 2} ${width} ${height}`}
            style={{ transform: `translate(${camera.x}px, ${camera.y}px) scale(${camera.scale})` }}
          >
            <AttractorMarks {...scope} layout={layout} radiusFor={radiusFor} lanes={lanes} fitnessIndex={scale.index} onSelect={openLocation} />
          </svg>
        </div>
      </div>
      <FitnessLegend {...scale} maximising={analysis.maximising} />
      <button type="button" className="preview-reset" aria-label="Reset attractor preview" title="Reset view" onClick={resetView}>
        <Icon name="reset" size={15} />
      </button>
      <span className="preview-hint">{engaged ? 'Scroll to zoom · click a location to open it' : 'Drag to pan · click to enable zoom'}</span>
    </div>
  );
}

export default function AttractorPreview({ analysis, runId }: { analysis: AttractorAnalysis; runId: string }) {
  const { episode_count, location_count, censored_count } = analysis.summary;
  return (
    <OverviewCard
      title="Attractors"
      subtitle={`${plural(episode_count, 'stall')} · ${plural(location_count, 'location')} · ${numberFormat.format(censored_count)} final`}
      runId={runId}
      tab="attractors"
      className="preview-card"
    >
      {analysis.nodes.length > 0 ? (
        <PreviewPlot analysis={analysis} runId={runId} />
      ) : (
        <div className="preview-stage overview-attractor-empty">
          <AttractorEmptyState settings={analysis.settings} unlocated={episode_count > 0} />
        </div>
      )}
    </OverviewCard>
  );
}
