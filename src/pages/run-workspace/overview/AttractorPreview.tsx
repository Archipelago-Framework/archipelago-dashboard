import { useCallback, useState } from 'react';

import Icon from '@/components/Icon.tsx';
import { numberFormat } from '@/format.ts';
import { AttractorEmptyState } from '@/pages/run-workspace/attractors/AttractorsTab.tsx';
import AttractorMarks, { FitnessLegend } from '@/pages/run-workspace/attractors/AttractorMarks.tsx';
import { DEFAULT_NODE_SIZE, usePlotModel } from '@/pages/run-workspace/attractors/plot.ts';
import { useAttractorCamera } from '@/pages/run-workspace/attractors/useAttractorCamera.ts';
import { useSize } from '@/pages/run-workspace/charts/LineChart.tsx';
import { locationHref, navigate } from '@/route.ts';
import type { AttractorAnalysis } from '@/types.ts';

import OverviewCard from './OverviewCard.tsx';
import { plural } from './overview.ts';

import '@/pages/run-workspace/viewer/viewer.css';
import './network-preview.css';

function PreviewPlot({ analysis, runId }: { analysis: AttractorAnalysis; runId: string }) {
  const [engaged, setEngaged] = useState(false);
  const [box, size] = useSize();
  const width = size.width || 320;
  const height = size.height || 240;
  // The graph fits in the space left of the floating fitness key, so the reset view never puts it underneath.
  const [legendBox, legend] = useSize();
  const inset = legend.width ? legend.width + 24 : 0;
  const { camera, viewport, resetView, plotHandlers } = useAttractorCamera({
    cx: width / 2,
    cy: height / 2,
    height,
    wheelEnabled: engaged,
  });
  const { marks, spread, scale, lanes } = usePlotModel(analysis, {
    width: width - inset,
    height,
    nodeSize: DEFAULT_NODE_SIZE,
    logarithmic: true,
    cameraZoom: camera.scale,
  });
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
          aria-description="Drag or use the arrow keys to pan. Click to enable scroll zoom. Press R to reset."
          {...plotHandlers}
        >
          <svg
            className="attractor-marks"
            viewBox={`${(inset - width) / 2} ${-height / 2} ${width} ${height}`}
            style={{ transform: `translate(${camera.x}px, ${camera.y}px) scale(${camera.scale / spread})` }}
          >
            <AttractorMarks circles={marks} edges={analysis.edges} lanes={lanes} fitnessIndex={scale.index} onSelect={openLocation} />
          </svg>
        </div>
      </div>
      <div ref={legendBox} className="network-glass overview-attractor-legend">
        <FitnessLegend {...scale} maximising={analysis.maximising} />
      </div>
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
