import { useCallback, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';

import { numberFormat } from '@/format.ts';
import { Sheet, useFullScreen } from '@/pages/run-workspace/viewer/controls.tsx';
import { TourControls } from '@/pages/run-workspace/viewer/tour.tsx';
import { AnalysisUnavailable, EmptyState, IslandSwatch, NoResult, type ResultQuery } from '@/pages/run-workspace/shared.tsx';
import { useCompactLayout } from '@/responsive.ts';
import type { Attractors as AttractorAnalysis, AttractorSettings, Run } from '@/types.ts';

import AttractorPlot from './AttractorPlot.tsx';
import { finalStallStops, type StallTour, type TourPlayback } from './FinalStallTour.tsx';
import LocationDetails from './LocationDetails.tsx';
import { locationLabel, scopeOf, type Settings } from './plot.ts';
import { attractorSummaries } from './summaries.ts';
import type { AttractorCamera } from './useAttractorCamera.ts';

import '@/pages/run-workspace/viewer/inspector.css';
import '@/pages/run-workspace/viewer/viewer.css';
import './attractors.css';

function AttractorSettingsList({ settings, layout }: { settings: AttractorSettings; layout?: AttractorAnalysis['layout'] }) {
  return (
    <dl className="key-value-list" aria-label="Attractor settings">
      <div title="How many evaluations an island’s best must hold to count as a stall">
        <dt>Minimum stall length</dt>
        <dd>{numberFormat.format(settings.min_stall_evaluations)} evaluations</dd>
      </div>
      <div title="Continuous solutions closer than this in every coordinate share a location">
        <dt>Location tolerance</dt>
        <dd>{settings.coordinate_epsilon}</dd>
      </div>
      {layout?.method === 'pca' && layout.variance_kept !== null && (
        <div title="How much of the locations’ variation the plot’s two axes keep; the rest is lost in projecting them to two dimensions">
          <dt className="attractor-variance">
            Variance kept in 2D<span className="tag">PCA</span>
          </dt>
          <dd>{Math.round(layout.variance_kept * 100)}%</dd>
        </div>
      )}
      {layout?.method === 'jaccard_mds' && layout.neighbours !== null && (
        <div title="Share of each location’s 10 nearest on the plot that are among its 10 most similar locations: higher is better">
          <dt className="attractor-variance">
            Neighbours kept<span className="tag">Jaccard MDS</span>
          </dt>
          <dd>{Math.round(layout.neighbours * 100)}%</dd>
        </div>
      )}
      {layout?.method === 'jaccard_mds' && (
        <div title="How far the plot’s distances are from the Jaccard distances between locations, after the best overall scaling: lower is better and 0 is exact">
          <dt className="attractor-variance">
            Stress<span className="tag">Jaccard MDS</span>
          </dt>
          <dd>{layout.stress.toFixed(2)}</dd>
        </div>
      )}
    </dl>
  );
}

export function AttractorEmptyState({ settings, unlocated = false }: { settings: AttractorSettings; unlocated?: boolean }) {
  return (
    <EmptyState icon="islands" title={unlocated ? 'No stall locations could be plotted' : 'No stalls met the selected threshold'}>
      <AttractorSettingsList settings={settings} />
    </EmptyState>
  );
}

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
  const { summary, islands } = attractorSummaries(analysis);
  return (
    <section className="network-inspector-section attractor-overview">
      <h3>Stall episodes</h3>
      <p className="attractor-summary">
        <b>{numberFormat.format(summary.episode_count)}</b> {summary.episode_count === 1 ? 'stall' : 'stalls'} at{' '}
        <b>{numberFormat.format(summary.location_count)}</b> {summary.location_count === 1 ? 'location' : 'locations'} ·{' '}
        <b>{numberFormat.format(summary.completed_count)}</b> improved ·{' '}
        <span title="Lasted to the island’s last logged evaluation">
          <b>{numberFormat.format(summary.censored_count)}</b> final
        </span>
      </p>
      <ul className="network-best-list attractor-island-list" role="list" aria-label="Island stall counts">
        {islands.map(({ island, episode_count, completed_count, censored_count }) =>
          island === null ? null : (
            <li className={`network-best${tour?.stop?.island === island ? ' network-best-touring' : ''}`} key={island}>
              <IslandSwatch island={island} />
              <span className="network-best-text">
                Island {island}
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
        tour={tour && { paused: tour.paused, progress: Math.max(0, tour.step) / tour.total }}
        startLabel="Tour final stalls"
        startTitle={canTour ? 'Visit each visible island’s final stall' : 'No final stall locations on the visible islands'}
        disabled={!canTour}
        onToggle={onTour}
        onPause={onPause}
      />
      <div className="attractor-settings">
        <AttractorSettingsList settings={analysis.settings} layout={analysis.layout} />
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
  run,
  analysis,
  maximising,
  initialLocation,
  settings,
  onSettingsChange,
  savedCamera,
  onSaveCamera,
}: { run: Run; analysis: AttractorAnalysis; maximising: boolean; initialLocation: string | null } & ViewProps) {
  const { hiddenIslands } = settings;
  const islands = useMemo(
    () => new Set(analysis.coverage.included_islands.filter((island) => !hiddenIslands.includes(island))),
    [analysis, hiddenIslands]
  );
  const [selected, setSelected] = useState(() => (analysis.nodes.some((node) => node.id === initialLocation) ? initialLocation : null));
  const [playback, setPlayback] = useState<TourPlayback | null>(null);
  const tourSession = useRef(0);
  const { workspace, fullScreen, toggleFullScreen } = useFullScreen<HTMLElement>();
  const stopTour = useCallback(() => setPlayback(null), []);

  const scope = useMemo(() => scopeOf(analysis, islands), [analysis, islands]);
  const stops = useMemo(() => finalStallStops(analysis, scope, islands), [analysis, scope, islands]);
  const tour = playback && stops.length ? { ...playback, stop: stops[playback.step] ?? null, total: stops.length } : null;
  const location = scope.nodes.find(({ node }) => node.id === selected);
  const detailsSheet = useCompactLayout() && location !== undefined;
  const selectLocation = useCallback(
    (id: string | null) => {
      stopTour();
      setSelected(id);
    },
    [stopTour]
  );
  const chooseIsland = (island: number | null) => {
    const next = island === null ? [] : hiddenIslands.includes(island) ? hiddenIslands.filter((id) => id !== island) : [...hiddenIslands, island];
    // Hiding the last shown island would leave an empty plot, so it shows them all, as on the Search tab.
    const hidden = analysis.coverage.included_islands.every((id) => next.includes(id)) ? [] : next;
    stopTour();
    onSettingsChange((current) => ({ ...current, hiddenIslands: hidden }));
    if (selected && !attractorSummaries(analysis).usage.some((usage) => usage.node_id === selected && !hidden.includes(usage.island)))
      setSelected(null);
  };
  return (
    <section
      ref={workspace}
      // Escape clears the selection from anywhere in the card; open menus handle their own Escape first.
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.defaultPrevented) selectLocation(null);
      }}
      className={`card network-workspace attractor-workspace${fullScreen ? ' network-workspace-full' : ''}`}
      aria-label="Attractor analysis"
    >
      <AttractorPlot
        run={run}
        analysis={analysis}
        maximising={maximising}
        scope={scope}
        islands={islands}
        onIslandChange={chooseIsland}
        selected={location?.node.id ?? null}
        onSelect={selectLocation}
        tour={tour}
        tourStops={stops}
        onTourStop={stopTour}
        onTourAdvance={() => setPlayback((current) => (current && current.step < stops.length ? { ...current, step: current.step + 1 } : null))}
        settings={settings}
        onSettingsChange={onSettingsChange}
        savedCamera={savedCamera}
        onSaveCamera={onSaveCamera}
        fullScreen={fullScreen}
        onFullScreen={() => void toggleFullScreen()}
      />
      <aside className="network-inspector" aria-label="Attractor inspector">
        {location && !detailsSheet ? (
          <LocationDetails key={location.node.id} location={location} analysis={analysis} maximising={maximising} onClose={() => setSelected(null)} />
        ) : (
          <StallOverview
            analysis={analysis}
            tour={tour}
            canTour={stops.length > 0}
            onTour={() => {
              if (tour) stopTour();
              else if (stops.length) setPlayback({ session: ++tourSession.current, step: -1, paused: false });
            }}
            onPause={() => setPlayback((current) => current && { ...current, paused: !current.paused })}
          />
        )}
      </aside>
      {detailsSheet && (
        <Sheet label={locationLabel(location.node.id)} className="network-details-sheet" onClose={() => setSelected(null)}>
          <div className="network-inspector">
            <LocationDetails
              key={location.node.id}
              location={location}
              analysis={analysis}
              maximising={maximising}
              onClose={() => setSelected(null)}
            />
          </div>
        </Sheet>
      )}
    </section>
  );
}

export default function AttractorsTab({ run, result, location, ...view }: { run: Run; result: ResultQuery; location: string | null } & ViewProps) {
  if (!result.data) return <NoResult run={run} result={result} />;

  const { attractors } = result.data.analyses;
  if (attractors.status === 'unavailable') return <AnalysisUnavailable name="attractor analysis" detail={attractors.detail} />;

  if (attractors.episodes.length === 0) return <AttractorEmptyState settings={attractors.settings} />;

  return <Attractors run={run} analysis={attractors} maximising={result.data.run.maximising} initialLocation={location} {...view} />;
}
