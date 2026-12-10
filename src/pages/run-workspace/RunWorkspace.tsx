import { useRef, useState } from 'react';

import { isNotFound } from '@/api/client.ts';
import { useRun, useRunResult } from '@/api/queries.ts';
import Icon from '@/components/Icon.tsx';
import Unavailable from '@/components/Unavailable.tsx';
import type { RunTab } from '@/route.ts';
import type { Run } from '@/types.ts';

import AttributionTab from './attribution/AttributionTab.tsx';
import AttractorsTab from './attractors/AttractorsTab.tsx';
import { DEFAULT_SETTINGS as DEFAULT_ATTRACTOR_SETTINGS } from './attractors/plot.ts';
import type { AttractorCamera } from './attractors/useAttractorCamera.ts';
import ConvergenceTab from './convergence/ConvergenceTab.tsx';
import DetailsTab from './details/DetailsTab.tsx';
import DivergenceTab from './divergence/DivergenceTab.tsx';
import Header from './Header.tsx';
import LineageTab from './lineage/LineageTab.tsx';
import MigrationTab from './migration/MigrationTab.tsx';
import type { Camera } from '@/pages/run-workspace/viewer/graph/camera.ts';
import SearchTab from './search/SearchTab.tsx';
import type { Dimensions } from './optima/OptimaGraph.tsx';
import OptimaTab, { type OptimaViews } from './optima/OptimaTab.tsx';
import OverviewTab from './overview/OverviewTab.tsx';
import { DEFAULT_SETTINGS as DEFAULT_SEARCH_SETTINGS } from '@/pages/run-workspace/viewer/graph/settings.ts';
import RunNotFound from './RunNotFound.tsx';

import './workspace.css';
import './shared.css';

const FAILED_IN: Record<NonNullable<Run['error']>['phase'], string> = {
  runner: 'The run failed in the runner',
  clustering: 'The run failed while clustering',
  internal: 'The run failed inside the backend',
};

export default function RunWorkspace({ id, tab, location }: { id: string; tab: RunTab; location: string | null }) {
  const run = useRun(id);
  const result = useRunResult(id, run.data?.status === 'done');
  const [showStagnationMarkers, setShowStagnationMarkers] = useState(false);
  const [searchSettings, setSearchSettings] = useState(DEFAULT_SEARCH_SETTINGS);
  const searchCameraRef = useRef<Camera | null>(null);
  const optimaReferenceCamera = useRef<Camera | null>(null);
  const optimaPathsCamera = useRef<Camera | null>(null);
  const [optimaDimensions, setOptimaDimensions] = useState<Record<'reference' | 'paths', Dimensions>>({ reference: 'fitness', paths: 'fitness' });
  const optimaViews: OptimaViews = {
    reference: {
      camera: optimaReferenceCamera,
      dimensions: optimaDimensions.reference,
      onDimensions: (reference) => setOptimaDimensions((current) => ({ ...current, reference })),
    },
    paths: {
      camera: optimaPathsCamera,
      dimensions: optimaDimensions.paths,
      onDimensions: (paths) => setOptimaDimensions((current) => ({ ...current, paths })),
    },
  };
  const [attractorSettings, setAttractorSettings] = useState(DEFAULT_ATTRACTOR_SETTINGS);
  const [attractorCamera, setAttractorCamera] = useState<AttractorCamera | null>(null);
  // A link to an attractor location opens it in a fresh view, so filters and zoom kept from earlier cannot hide it.
  const attractorLink = tab === 'attractors' ? location : null;
  const [seenAttractorLink, setSeenAttractorLink] = useState(attractorLink);
  if (attractorLink !== seenAttractorLink) {
    setSeenAttractorLink(attractorLink);
    if (attractorLink) {
      setAttractorSettings(DEFAULT_ATTRACTOR_SETTINGS);
      setAttractorCamera(null);
    }
  }

  if (!run.data)
    return (
      <div className="page">
        {run.isError && isNotFound(run.error) ? (
          <RunNotFound id={id} />
        ) : (
          <div className="page-state">{run.isError ? <Unavailable /> : <span className="page-spinner" aria-label="Loading the run" />}</div>
        )}
      </div>
    );

  const data = run.data;
  return (
    <>
      <Header run={data} tab={tab} />
      <div className="page run-page">
        {data.status === 'failed' && data.error && (
          <div className="run-banner run-banner-critical">
            <Icon name="alert" size={18} />
            <strong>{FAILED_IN[data.error.phase]}</strong>
            <span>{data.error.message}</span>
          </div>
        )}
        {tab === 'overview' && <OverviewTab run={data} result={result} />}
        {tab === 'search' && (
          <SearchTab
            run={data}
            result={result}
            location={location}
            settings={searchSettings}
            onSettingsChange={setSearchSettings}
            cameraRef={searchCameraRef}
          />
        )}
        {/* Keyed by location, so a link to another location opens it afresh. */}
        {tab === 'attractors' && (
          <AttractorsTab
            key={location}
            run={data}
            result={result}
            location={location}
            settings={attractorSettings}
            onSettingsChange={setAttractorSettings}
            savedCamera={attractorCamera}
            onSaveCamera={setAttractorCamera}
          />
        )}
        {tab === 'convergence' && (
          <ConvergenceTab
            run={data}
            result={result}
            showStagnationMarkers={showStagnationMarkers}
            onToggleStagnationMarkers={() => setShowStagnationMarkers((show) => !show)}
          />
        )}
        {tab === 'optima' && <OptimaTab key={location} run={data} result={result} location={location} views={optimaViews} />}
        {tab === 'migration' && <MigrationTab run={data} result={result} />}
        {tab === 'divergence' && <DivergenceTab run={data} result={result} />}
        {tab === 'attribution' && <AttributionTab run={data} result={result} />}
        {tab === 'lineage' && <LineageTab run={data} result={result} />}
        {tab === 'details' && <DetailsTab run={data} result={result} />}
      </div>
    </>
  );
}
