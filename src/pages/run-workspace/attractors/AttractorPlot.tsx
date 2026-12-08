import { useMemo, useState, type Dispatch, type KeyboardEvent, type SetStateAction } from 'react';

import { fitness, numberFormat } from '@/format.ts';
import { niceTicks, useSize } from '@/pages/run-workspace/charts/LineChart.tsx';
import { IslandSwatch } from '@/pages/run-workspace/shared.tsx';
import { useCompactLayout } from '@/responsive.ts';
import type { AttractorAnalysis, Run } from '@/types.ts';

import AttractorMarks, { FitnessLegend } from './AttractorMarks.tsx';
import Toolbar, { PlotLayers, ZoomControl } from './Toolbar.tsx';
import { FinalStallAnnotation, useStallTourCamera, type StallTour } from './FinalStallTour.tsx';
import { saveAttractorImage } from './image.ts';
import { fitPlot, locationLabel, locationTotals, usePlotModel, type Placed, type PlotScope, type Settings } from './plot.ts';
import { MIN_ZOOM, useAttractorCamera, type AttractorCamera } from './useAttractorCamera.ts';

import '@/pages/run-workspace/viewer/legend.css';
import '@/pages/run-workspace/viewer/viewer.css';
import './plot.css';

const TOUR_ZOOM = 2.25;

// Anchored beside the hovered location rather than the pointer, so it never covers the node it describes.
function LocationTip({ location, x, y, flip }: { location: Placed; x: number; y: number; flip: boolean }) {
  const { node, count, islands, usage } = location;
  const { completed, censored, longest } = locationTotals(usage);
  return (
    <div className="hover-tip attractor-tip" style={{ left: x, top: y, translate: flip ? '-100% -50%' : '0 -50%' }}>
      <div className="hover-tip-title">{locationLabel(node.id)}</div>
      <div className="hover-tip-row">
        {islands.length === 1 ? 'Island' : 'Islands'}
        <b className="attractor-tip-islands">
          {islands.map((island) => (
            <span key={island}>
              <IslandSwatch island={island} />
              {island}
            </span>
          ))}
        </b>
      </div>
      <div className="hover-tip-row">
        Representative fitness<b>{fitness(node.representative_fitness)}</b>
      </div>
      <div className="hover-tip-row">
        Stalls<b>{numberFormat.format(count)}</b>
      </div>
      <div className="hover-tip-row">
        Improved<b>{numberFormat.format(completed)}</b>
      </div>
      <div className="hover-tip-row">
        Final<b>{numberFormat.format(censored)}</b>
      </div>
      <div className="hover-tip-row">
        Longest stall<b>{numberFormat.format(longest)} evals</b>
      </div>
    </div>
  );
}

type Layout = ReturnType<typeof fitPlot>;
type Margin = { left: number; right: number; top: number; bottom: number };

function ticks(low: number, high: number, count: number) {
  // A tiny tolerance can leave a span too small to step through at this magnitude, so it gets no ticks.
  if (Math.max(Math.abs(low), Math.abs(high)) / (high - low) > 1e10) return [];
  return niceTicks(low, high, count);
}

function Axes({
  margin,
  width,
  height,
  xAxis,
  yAxis,
  layout,
  camera,
}: {
  margin: Margin;
  width: number;
  height: number;
  xAxis: string;
  yAxis: string;
  layout: Layout;
  camera: AttractorCamera;
}) {
  const left = margin.left;
  const right = left + width;
  const top = margin.top;
  const bottom = top + height;
  const cx = left + width / 2 + camera.x;
  const cy = top + height / 2 + camera.y;
  const xTicks = ticks(layout.xValue((left - cx) / camera.scale), layout.xValue((right - cx) / camera.scale), Math.max(2, Math.floor(width / 85)));
  const yTicks = ticks(layout.yValue((bottom - cy) / camera.scale), layout.yValue((top - cy) / camera.scale), Math.max(2, Math.floor(height / 52)));
  return (
    <g className="attractor-axes" aria-hidden="true">
      {xTicks.map((tick, i) => {
        const x = cx + layout.x(tick) * camera.scale;
        return (
          <g key={i}>
            <line x1={x} x2={x} y1={top} y2={bottom + 4} />
            <text x={x} y={bottom + 17} textAnchor="middle">
              {fitness(tick)}
            </text>
          </g>
        );
      })}
      {yTicks.map((tick, i) => {
        const y = cy + layout.y(tick) * camera.scale;
        return (
          <g key={i}>
            <line x1={left - 4} x2={right} y1={y} y2={y} />
            <text x={left - 8} y={y} textAnchor="end" dominantBaseline="central">
              {fitness(tick)}
            </text>
          </g>
        );
      })}
      <path className="attractor-axis-line" d={`M${left},${top} V${bottom} H${right}`} />
      <text className="attractor-axis-title" x={left + width / 2} y={bottom + 36} textAnchor="middle">
        {xAxis}
      </text>
      <text className="attractor-axis-title" transform={`translate(${left - 49},${top + height / 2}) rotate(-90)`} textAnchor="middle">
        {yAxis}
      </text>
    </g>
  );
}

export default function AttractorPlot({
  run,
  analysis,
  scope,
  islands,
  onIslandChange,
  selected,
  onSelect,
  tour,
  tourStops,
  onTourStop,
  onTourAdvance,
  settings,
  onSettingsChange,
  savedCamera,
  onSaveCamera,
  fullScreen,
  onFullScreen,
}: {
  run: Run;
  analysis: AttractorAnalysis;
  scope: PlotScope;
  islands: ReadonlySet<number>;
  onIslandChange: (island: number | null) => void;
  selected: string | null;
  onSelect: (id: string | null) => void;
  tour: StallTour | null;
  tourStops: { node_id: string }[];
  onTourStop: () => void;
  onTourAdvance: () => void;
  settings: Settings;
  onSettingsChange: Dispatch<SetStateAction<Settings>>;
  savedCamera: AttractorCamera | null;
  onSaveCamera: (camera: AttractorCamera) => void;
  fullScreen: boolean;
  onFullScreen: () => void;
}) {
  const [hoveredIsland, setHoveredIsland] = useState<number | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const [box, measured] = useSize();
  const [toolbar, toolbarSize] = useSize();
  const [legend, legendSize] = useSize();
  const [layers, layersSize] = useSize();
  const original = analysis.layout.method === 'original';
  const stacked = useCompactLayout();
  // The plot fits in the room the floating controls leave, 14px from each, plus the axes' labels when it has axes.
  const top = stacked ? 52 : toolbarSize.height + 28;
  const bottom = stacked ? 16 : layersSize.height + 28;
  const right = stacked ? 16 : legendSize.width ? legendSize.width + 32 : 24;
  const margin = original ? { left: 80, right, top, bottom: bottom + 46 } : { left: stacked ? 16 : 24, right, top, bottom };
  const width = Math.max(1, (measured.width || 640) - margin.left - margin.right);
  const height = Math.max(1, (measured.height || 340) - margin.top - margin.bottom);
  const cx = margin.left + width / 2;
  const cy = margin.top + height / 2;
  const hasLocations = scope.nodes.length > 0;
  const { camera, viewport, animate, pauseMotion, stopMotion, zoomBy, resetView, plotHandlers } = useAttractorCamera({
    cx,
    cy,
    height,
    wheelEnabled: hasLocations,
    onMove: onTourStop,
    start: savedCamera,
    onLeave: onSaveCamera,
    intro: true,
  });
  const { layout, circles, marks, spread, scale, lanes } = usePlotModel(analysis, {
    visible: scope.nodes,
    width,
    height,
    nodeSize: settings.nodeSize,
    logarithmic: settings.colourScale === 'log',
    cameraZoom: camera.scale,
  });
  // Zoomed in, the marks already sit apart by the zoom, so the transform only shrinks them when zoomed out.
  const magnify = camera.scale / spread;
  const stopId = tour?.stop?.node_id;
  const toured = useMemo(() => (stopId ? circles.find(({ node }) => node.id === stopId) : undefined), [circles, stopId]);
  const plotWidth = width + margin.left + margin.right;
  const beside = width >= 460;
  const stopIds = useMemo(() => new Set(tourStops.map(({ node_id }) => node_id)), [tourStops]);
  // The tour opens on every stop at once, framed with room for the controls and never closer than the home view.
  const overviewDestination = useMemo(() => {
    const framed = circles.filter(({ node }) => stopIds.has(node.id));
    if (!framed.length) return null;
    const left = Math.min(...framed.map(({ x, radius }) => x - radius));
    const right = Math.max(...framed.map(({ x, radius }) => x + radius));
    const top = Math.min(...framed.map(({ y, radius }) => y - radius));
    const bottom = Math.max(...framed.map(({ y, radius }) => y + radius));
    const scale = Math.max(MIN_ZOOM, Math.min(1, width / (right - left + 120), height / (bottom - top + 120)));
    return { scale, x: (-(left + right) / 2) * scale, y: (-(top + bottom) / 2) * scale };
  }, [circles, stopIds, width, height]);
  const tourDestination = useMemo(() => {
    if (tour?.step === -1) return overviewDestination;
    if (!toured) return null;
    const x = beside ? cx - 100 : plotWidth / 2;
    const y = beside ? cy : Math.max(48, cy - 82);
    return { scale: TOUR_ZOOM, x: x - cx - toured.x * TOUR_ZOOM, y: y - cy - toured.y * TOUR_ZOOM };
  }, [beside, toured, cx, cy, plotWidth, tour?.step, overviewDestination]);
  const { arrived, leaving } = useStallTourCamera({
    tour,
    destination: tourDestination,
    // As in the network's tour, it holds 2.6 s at each stall and 0.9 s at the overview of them all.
    hold: tour?.step === -1 ? 900 : tour?.stop ? 2600 : 0,
    width: plotWidth,
    motion: { camera, animate, pauseMotion, stopMotion },
    onAdvance: onTourAdvance,
  });
  // The note for the last stop reached stays while the camera leaves it, so it can fade out with its old content.
  // A stop at the same location as the next one keeps its note and ring, so the content changes without a blink.
  const nextAtSameLocation = tour?.stop ? tourStops[tour.step + 1]?.node_id === tour.stop.node_id : false;
  const fadingOut = leaving && !nextAtSameLocation;
  const [shown, setShown] = useState<{ step: number; stop: NonNullable<StallTour['stop']>; total: number } | null>(null);
  if (arrived && tour?.stop && shown?.step !== tour.step) setShown({ step: tour.step, stop: tour.stop, total: tour.total });
  if (!tour && shown) setShown(null);
  const shownCircle = shown ? marks.find(({ node }) => node.id === shown.stop.node_id) : undefined;
  const atStop = arrived || (shown !== null && tour?.stop?.node_id === shown.stop.node_id);
  const onScreen = ({ x, y }: { x: number; y: number }) => ({ x: cx + camera.x + x * magnify, y: cy + camera.y + y * magnify });
  const hoveredCircle = hovered === null || tour ? undefined : marks.find(({ node }) => node.id === hovered);

  const change = (patch: Partial<Settings>) => onSettingsChange((current) => ({ ...current, ...patch }));
  const save = () => {
    if (viewport.current) void saveAttractorImage(viewport.current, run, scale, analysis.maximising);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.metaKey || event.ctrlKey || event.altKey || (event.target as HTMLElement).closest('input, .network-panel')) return;
    if (event.key.toLowerCase() !== 'f' || stacked) return;
    onFullScreen();
    event.preventDefault();
  };

  return (
    <div className="network-stage attractor-stage" onKeyDown={onKeyDown}>
      <Toolbar
        ref={toolbar}
        settings={settings}
        change={change}
        zoom={stacked ? null : camera.scale}
        hasLocations={hasLocations}
        onZoom={zoomBy}
        onReset={resetView}
        onSave={save}
        fullScreen={fullScreen}
        onFullScreen={stacked ? null : onFullScreen}
        original={original}
      />
      <div ref={box} className="attractor-viewport">
        {hasLocations ? (
          <div
            ref={viewport}
            className="attractor-plot"
            tabIndex={0}
            role="group"
            aria-label={original ? `Attractor network plotted by ${analysis.layout.x_axis} and ${analysis.layout.y_axis}` : 'Attractor network'}
            aria-description="Drag or use the arrow keys to pan. Scroll to zoom. Press R to reset."
            {...plotHandlers}
          >
            {original && (
              <svg className="attractor-grid" viewBox={`0 0 ${margin.left + width + margin.right} ${margin.top + height + margin.bottom}`}>
                <Axes
                  margin={margin}
                  width={width}
                  height={height}
                  xAxis={analysis.layout.x_axis}
                  yAxis={analysis.layout.y_axis}
                  layout={layout}
                  camera={camera}
                />
              </svg>
            )}
            {/* Axes clip the marks to the plot area; without them, marks pan out under the controls to the stage's edges. */}
            <div className="attractor-clip" style={original ? margin : { inset: 0 }}>
              <svg
                className="attractor-marks"
                viewBox={`${-width / 2} ${-height / 2} ${width} ${height}`}
                style={{
                  ...(!original && { left: margin.left, top: margin.top, width, height }),
                  transform: `translate(${camera.x}px, ${camera.y}px) scale(${magnify})`,
                }}
              >
                <AttractorMarks
                  circles={marks}
                  edges={scope.edges}
                  fitnessIndex={scale.index}
                  lanes={lanes}
                  selected={selected}
                  toured={toured?.node.id ?? null}
                  ringShown={atStop && !fadingOut}
                  hoveredIsland={tour ? null : hoveredIsland}
                  onSelect={onSelect}
                  onHover={setHovered}
                  showTransitions={settings.showTransitions}
                  showFinalStalls={settings.showFinalStalls}
                />
              </svg>
            </div>
            {hoveredCircle &&
              (() => {
                const { x, y } = onScreen(hoveredCircle);
                const gap = hoveredCircle.radius * magnify + 10;
                const flip = x > plotWidth * 0.62;
                return <LocationTip location={hoveredCircle} x={flip ? x - gap : x + gap} y={y} flip={flip} />;
              })()}
            {shown && shownCircle && (
              <FinalStallAnnotation
                key={shown.stop.node_id}
                stop={shown.stop}
                step={shown.step}
                total={shown.total}
                beside={beside}
                leaving={fadingOut || !atStop}
                {...onScreen(shownCircle)}
                gap={shownCircle.radius * magnify + 20}
              />
            )}
          </div>
        ) : (
          <p className="attractor-plot-empty">
            {!islands.size
              ? 'Select islands to show their stalls'
              : scope.hasStalls
                ? 'No stall locations could be plotted'
                : 'No stalls met the threshold on the selected islands'}
          </p>
        )}
        {stacked && <ZoomControl zoom={camera.scale} hasLocations={hasLocations} onZoom={zoomBy} corner />}
      </div>
      <div ref={legend} className={`attractor-legend-slot${analysis.nodes.length ? ' network-glass' : ''}`}>
        {analysis.nodes.length > 0 && <FitnessLegend {...scale} maximising={analysis.maximising} />}
      </div>
      <div ref={layers} className="attractor-layers-slot">
        <PlotLayers
          summaries={analysis.island_summaries}
          islands={islands}
          showTransitions={settings.showTransitions}
          showFinalStalls={settings.showFinalStalls}
          onIslandChange={onIslandChange}
          onIslandHover={setHoveredIsland}
          onToggleTransitions={() => change({ showTransitions: !settings.showTransitions })}
          onToggleFinalStalls={() => change({ showFinalStalls: !settings.showFinalStalls })}
        />
      </div>
    </div>
  );
}
