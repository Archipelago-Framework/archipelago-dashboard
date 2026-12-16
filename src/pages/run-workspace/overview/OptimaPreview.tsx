import { useMemo, useState } from 'react';

import Segmented from '@/components/Segmented.tsx';
import { numberFormat } from '@/format.ts';
import { locationHref, navigate } from '@/route.ts';
import { useCompactLayout } from '@/responsive.ts';
import type { Run, RunResult } from '@/types.ts';

import { networkDomain, PathsGraph, previewNetwork, ReferenceGraph } from '@/pages/run-workspace/optima/OptimaTab.tsx';
import { useWheelGate } from '@/pages/run-workspace/viewer/graph/useGraphRenderer.ts';

import OverviewCard from './OverviewCard.tsx';

import './preview.css';
import '@/pages/run-workspace/optima/optima.css';
import './optima-preview.css';

// Both graphs, live and small: rotate, zoom and hover them here, or click a node to open it on the Optima tab.
// Narrow screens show one graph at a time, larger, switched from the graph's corner.
export default function OptimaPreview({ network, run, maximising }: { network: RunResult['analyses']['optima']; run: Run; maximising: boolean }) {
  const ready = previewNetwork(network);
  const compact = useCompactLayout();
  const [shown, setShown] = useState<'reference' | 'paths'>('reference');
  const domain = useMemo(() => (ready ? networkDomain(ready) : []), [ready]);
  const { ref, engaged, onPointerDown, onPointerLeave } = useWheelGate();
  if (!ready) return null;
  const label = compact ? (
    <Segmented
      className="network-glass"
      label="Graph"
      value={shown}
      options={[
        { key: 'reference', label: 'Reference LON' },
        { key: 'paths', label: 'Island paths' },
      ]}
      onChange={setShown}
    />
  ) : undefined;
  const graph = {
    run,
    maximising,
    domain,
    compact: true,
    label,
    onOpen: (location: string) => navigate(locationHref(run.run_id, 'optima', location)),
  };
  const { reference, paths } = ready;
  return (
    <OverviewCard
      title="Optima"
      subtitle={`${numberFormat.format(reference.optima.length)} optima · ${numberFormat.format(paths.basins.length)} island basins`}
      runId={run.run_id}
      tab="optima"
      className="preview-card"
    >
      <div className="optima-preview" ref={ref} onPointerDown={onPointerDown} onPointerLeave={onPointerLeave}>
        {(!compact || shown === 'reference') && <ReferenceGraph network={ready} {...graph} />}
        {(!compact || shown === 'paths') && <PathsGraph network={ready} {...graph} />}
        <span className="preview-hint">{engaged ? 'Scroll to zoom · drag to rotate' : 'Drag to rotate · click to enable zoom'}</span>
      </div>
    </OverviewCard>
  );
}
