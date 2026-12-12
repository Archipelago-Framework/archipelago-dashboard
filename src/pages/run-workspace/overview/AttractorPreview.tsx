import { useCallback, useState } from 'react';

import Icon from '@/components/Icon.tsx';
import { numberFormat, plural } from '@/format.ts';
import { AttractorEmptyState } from '@/pages/run-workspace/attractors/AttractorsTab.tsx';
import AttractorCanvas, { FitnessLegend } from '@/pages/run-workspace/attractors/AttractorCanvas.tsx';
import { DEFAULT_NODE_SIZE, usePlotModel } from '@/pages/run-workspace/attractors/plot.ts';
import { attractorSummaries } from '@/pages/run-workspace/attractors/summaries.ts';
import { useAttractorCamera } from '@/pages/run-workspace/attractors/useAttractorCamera.ts';
import { useSize } from '@/pages/run-workspace/charts/LineChart.tsx';
import { locationHref, navigate } from '@/route.ts';
import type { Attractors } from '@/types.ts';

import OverviewCard from './OverviewCard.tsx';

import '@/pages/run-workspace/viewer/viewer.css';
import './preview.css';

function PreviewPlot({ analysis, maximising, runId }: { analysis: Attractors; maximising: boolean; runId: string }) {
  const [engaged, setEngaged] = useState(false);
  const [box, size] = useSize();
  const width = size.width || 320;
  const height = size.height || 240;
  // The graph fits in the space left of the floating fitness key, so the reset view never puts it underneath.
  const [legendBox, legend] = useSize();
  const inset = legend.width ? legend.width + 24 : 0;
  const centre = { x: (width - inset) / 2, y: height / 2 };
  const { camera, viewport, resetView, plotHandlers } = useAttractorCamera({
    cx: centre.x,
    cy: centre.y,
    height,
    wheelEnabled: engaged,
  });
  const { circles, scale, lanes } = usePlotModel(analysis, { width: width - inset, height, nodeSize: DEFAULT_NODE_SIZE, logarithmic: true });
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
          <AttractorCanvas
            width={width}
            height={height}
            frame={{
              circles,
              edges: analysis.edges,
              lanes,
              fitnessIndex: scale.index,
              camera,
              centre,
              clip: null,
              selected: null,
              toured: null,
              ringShown: false,
              hoveredIsland: null,
              showTransitions: true,
              showFinalStalls: true,
            }}
            onSelect={openLocation}
          />
        </div>
      </div>
      <div ref={legendBox} className="network-glass overview-attractor-legend">
        <FitnessLegend {...scale} maximising={maximising} />
      </div>
      <button type="button" className="preview-reset" aria-label="Reset attractor preview" title="Reset view" onClick={resetView}>
        <Icon name="reset" size={15} />
      </button>
      <span className="preview-hint">{engaged ? 'Scroll to zoom · click a location to open it' : 'Drag to pan · click to enable zoom'}</span>
    </div>
  );
}

export default function AttractorPreview({ analysis, maximising, runId }: { analysis: Attractors; maximising: boolean; runId: string }) {
  const { episode_count, location_count, censored_count } = attractorSummaries(analysis).summary;
  return (
    <OverviewCard
      title="Attractors"
      subtitle={`${plural(episode_count, 'stall')} · ${plural(location_count, 'location')} · ${numberFormat.format(censored_count)} final`}
      runId={runId}
      tab="attractors"
      className="preview-card"
    >
      {analysis.nodes.length > 0 ? (
        <PreviewPlot analysis={analysis} maximising={maximising} runId={runId} />
      ) : (
        <div className="preview-stage overview-attractor-empty">
          <AttractorEmptyState settings={analysis.settings} unlocated={episode_count > 0} />
        </div>
      )}
    </OverviewCard>
  );
}
