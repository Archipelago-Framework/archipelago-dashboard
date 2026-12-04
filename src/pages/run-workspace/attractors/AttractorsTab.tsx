import { useCallback, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';

import { numberFormat } from '@/format.ts';
import TourControls from '@/pages/run-workspace/network/TourControls.tsx';
import { EmptyState, IslandSwatch, NoResult, type ResultQuery } from '@/pages/run-workspace/shared.tsx';
import type { AttractorAnalysis, Run } from '@/types.ts';

import AttractorEmptyState, { AttractorSettingsList } from './AttractorEmptyState.tsx';
import AttractorPlot from './AttractorPlot.tsx';
import { finalStallStops, type StallTour, type TourPlayback } from './FinalStallTour.tsx';
import LocationDetails from './LocationDetails.tsx';
import { scopeOf } from './plot.ts';
import type { Settings } from './settings.ts';
import type { AttractorCamera } from './useAttractorCamera.ts';

import '@/pages/run-workspace/network/inspector.css';
import '@/pages/run-workspace/network/network.css';
import './attractors.css';

function StallOverview({
  analysis,
  tour,
  canTour,
  onTour,
  onPause,
}: {
  analysis: AttractorAnalysis;
  tour: StallTour | null;
  canTour: boolean;
  onTour: () => void;
  onPause: () => void;
}) {
  const { summary, island_summaries: islands, settings } = analysis;
  return (
    <section className="network-inspector-section">
      <h3>Stall episodes</h3>
      <div className="network-badges" role="group" aria-label="Run totals">
        <span className="tag attractor-total-badge">
          <span title="Stalls across all islands that met the minimum stall evaluations.">
            <strong>{numberFormat.format(summary.episode_count)}</strong> total
          </span>
          <span title="Stalls that ended when the island found a better candidate.">
            <strong>{numberFormat.format(summary.completed_count)}</strong> improved
          </span>
          <span title="Stalls that lasted through the island’s last logged evaluation.">
            <strong>{numberFormat.format(summary.censored_count)}</strong> final
          </span>
          <span title="Distinct locations shown as nodes in the plot.">
            <strong>{numberFormat.format(summary.location_count)}</strong> {summary.location_count === 1 ? 'location' : 'locations'}
          </span>
        </span>
      </div>
      <ul className="network-best-list attractor-island-list" role="list" aria-label="Island stall counts">
        {islands.map(({ island_id, episode_count, completed_count, censored_count }) =>
          island_id === null ? null : (
            <li className={`network-best${tour?.stop?.island_id === island_id ? ' network-best-touring' : ''}`} key={island_id}>
              <IslandSwatch island={island_id} />
              <span className="network-best-text">
                Island {island_id}
                <small>
                  {numberFormat.format(completed_count)} improved · {numberFormat.format(censored_count)} final
                </small>
              </span>
              <b>{numberFormat.format(episode_count)} total</b>
            </li>
          )
        )}
      </ul>
      <TourControls
        tour={tour && { paused: tour.paused, progress: tour.step / tour.total }}
        startLabel="Tour final stalls"
        startTitle={canTour ? 'Visit each visible island’s final stall' : 'No final stall locations on the visible islands'}
        disabled={!canTour}
        onToggle={onTour}
        onPause={onPause}
      />
      <div className="attractor-settings">
        <AttractorSettingsList settings={settings} />
      </div>
    </section>
  );
}

// The settings and camera live in the workspace, so they outlast a visit to another tab.
type ViewProps = {
  settings: Settings;
  onSettingsChange: Dispatch<SetStateAction<Settings>>;
  savedCamera: AttractorCamera | null;
  onSaveCamera: (camera: AttractorCamera) => void;
};

function Attractors({
  analysis,
  initialLocation,
  settings,
  onSettingsChange,
  savedCamera,
  onSaveCamera,
}: { analysis: AttractorAnalysis; initialLocation: string | null } & ViewProps) {
  const { hiddenIslands } = settings;
  const islands = useMemo(
    () => new Set(analysis.coverage.included_islands.filter((island) => !hiddenIslands.includes(island))),
    [analysis, hiddenIslands]
  );
  const [selected, setSelected] = useState(() => (analysis.nodes.some((node) => node.id === initialLocation) ? initialLocation : null));
  const [playback, setPlayback] = useState<TourPlayback | null>(null);
  const tourSession = useRef(0);
  const stopTour = useCallback(() => setPlayback(null), []);

  const scope = useMemo(() => scopeOf(analysis, islands), [analysis, islands]);
  const stops = useMemo(() => finalStallStops(analysis, scope, islands), [analysis, scope, islands]);
  const tour = playback && stops.length ? { ...playback, stop: stops[playback.step] ?? null, total: stops.length } : null;
  const location = scope.nodes.find(({ node }) => node.id === selected);
  const selectLocation = useCallback(
    (id: string | null) => {
      stopTour();
      setSelected(id);
    },
    [stopTour]
  );
  const chooseIsland = (island: number | null) => {
    const hidden = island === null ? [] : hiddenIslands.includes(island) ? hiddenIslands.filter((id) => id !== island) : [...hiddenIslands, island];
    stopTour();
    onSettingsChange((current) => ({ ...current, hiddenIslands: hidden }));
    if (selected && !analysis.node_usage.some((usage) => usage.node_id === selected && !hidden.includes(usage.island_id))) setSelected(null);
  };
  return (
    <section className="card network-workspace attractor-workspace" aria-label="Attractor analysis">
      <AttractorPlot
        analysis={analysis}
        scope={scope}
        islands={islands}
        onIslandChange={chooseIsland}
        selected={location?.node.id ?? null}
        onSelect={selectLocation}
        tour={tour}
        onTourStop={stopTour}
        onTourAdvance={() => setPlayback((current) => (current && current.step < stops.length ? { ...current, step: current.step + 1 } : null))}
        settings={settings}
        onSettingsChange={onSettingsChange}
        savedCamera={savedCamera}
        onSaveCamera={onSaveCamera}
      />
      <aside className="network-inspector" aria-label="Attractor inspector">
        {location ? (
          <LocationDetails key={location.node.id} location={location} analysis={analysis} onClose={() => setSelected(null)} />
        ) : (
          <StallOverview
            analysis={analysis}
            tour={tour}
            canTour={stops.length > 0}
            onTour={() => {
              if (tour) stopTour();
              else if (stops.length) setPlayback({ session: ++tourSession.current, step: 0, paused: false });
            }}
            onPause={() => setPlayback((current) => current && { ...current, paused: !current.paused })}
          />
        )}
      </aside>
    </section>
  );
}

export default function AttractorsTab({ run, result, location, ...view }: { run: Run; result: ResultQuery; location: string | null } & ViewProps) {
  if (!result.data) return <NoResult run={run} result={result} />;

  const { attractors } = result.data.explainability;
  if (attractors.status === 'unavailable')
    return (
      <EmptyState icon="alert" title="No attractor analysis for this run">
        <p>{attractors.detail}</p>
      </EmptyState>
    );

  if (attractors.summary.episode_count === 0) return <AttractorEmptyState settings={attractors.settings} />;

  return <Attractors analysis={attractors} initialLocation={location} {...view} />;
}
