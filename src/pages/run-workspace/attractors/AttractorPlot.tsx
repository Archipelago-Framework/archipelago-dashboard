import { useMemo, useState, type Dispatch, type SetStateAction } from 'react';

import Icon from '@/components/Icon.tsx';
import { fitness } from '@/format.ts';
import { niceTicks, useSize } from '@/pages/run-workspace/charts/LineChart.tsx';
import NodeSize from '@/pages/run-workspace/network/NodeSize.tsx';
import type { AttractorAnalysis } from '@/types.ts';

import AttractorMarks, { FitnessLegend } from './AttractorMarks.tsx';
import { FitnessScaleControl, PlotLayers } from './DisplayOptions.tsx';
import { FinalStallAnnotation, useStallTourCamera, type StallTour } from './FinalStallTour.tsx';
import { DEFAULT_NODE_SIZE, edgeLanes, fitnessBounds, fitnessScale, fitPlot, nodeRadius, type PlotScope } from './plot.ts';
import { DEFAULT_SETTINGS, type Settings } from './settings.ts';
import { MAX_ZOOM, MIN_ZOOM, useAttractorCamera, ZOOM_STEP, type AttractorCamera } from './useAttractorCamera.ts';

import '@/pages/run-workspace/network/legend.css';
import '@/pages/run-workspace/network/network.css';
import './plot.css';

const ORIGINAL_MARGIN = { left: 66, right: 22, top: 16, bottom: 46 };
const PROJECTED_MARGIN = { left: 16, right: 16, top: 16, bottom: 16 };
const TOUR_ZOOM = 2.25;

type Layout = ReturnType<typeof fitPlot>;

function ticks(low: number, high: number, count: number) {
  // A tiny tolerance can leave a span too small to step through at this magnitude, so it gets no ticks.
  if (Math.max(Math.abs(low), Math.abs(high)) / (high - low) > 1e10) return [];
  return niceTicks(low, high, count);
}

function Axes({
  width,
  height,
  xAxis,
  yAxis,
  layout,
  camera,
}: {
  width: number;
  height: number;
  xAxis: string;
  yAxis: string;
  layout: Layout;
  camera: AttractorCamera;
}) {
  const left = ORIGINAL_MARGIN.left;
  const right = left + width;
  const top = ORIGINAL_MARGIN.top;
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
      <text className="attractor-axis-title" transform={`translate(17,${top + height / 2}) rotate(-90)`} textAnchor="middle">
        {yAxis}
      </text>
    </g>
  );
}

export default function AttractorPlot({
  analysis,
  scope,
  islands,
  onIslandChange,
  selected,
  onSelect,
  tour,
  onTourStop,
  onTourAdvance,
  settings,
  onSettingsChange,
  savedCamera,
  onSaveCamera,
}: {
  analysis: AttractorAnalysis;
  scope: PlotScope;
  islands: ReadonlySet<number>;
  onIslandChange: (island: number | null) => void;
  selected: string | null;
  onSelect: (id: string | null) => void;
  tour: StallTour | null;
  onTourStop: () => void;
  onTourAdvance: () => void;
  settings: Settings;
  onSettingsChange: Dispatch<SetStateAction<Settings>>;
  savedCamera: AttractorCamera | null;
  onSaveCamera: (camera: AttractorCamera) => void;
}) {
  const [hoveredIsland, setHoveredIsland] = useState<number | null>(null);
  const bounds = useMemo(() => fitnessBounds(analysis.nodes), [analysis.nodes]);
  const [box, measured] = useSize();
  const original = analysis.layout.method === 'original';
  const margin = original ? ORIGINAL_MARGIN : PROJECTED_MARGIN;
  const width = Math.max(1, (measured.width || 640) - margin.left - margin.right);
  const height = Math.max(1, (measured.height || 340) - margin.top - margin.bottom);
  const cx = margin.left + width / 2;
  const cy = margin.top + height / 2;
  const layout = useMemo(() => fitPlot(analysis.nodes, width, height, original), [analysis.nodes, width, height, original]);
  const radiusFor = useMemo(() => {
    const intrinsicRadius = nodeRadius(analysis.nodes);
    return (count: number) => settings.nodeSize * intrinsicRadius(count);
  }, [analysis.nodes, settings.nodeSize]);
  const logarithmic = settings.colourScale === 'log';
  const scale = useMemo(() => fitnessScale(bounds, logarithmic), [bounds, logarithmic]);
  const lanes = useMemo(() => edgeLanes(analysis.edges), [analysis.edges]);
  const hasLocations = scope.nodes.length > 0;
  const { camera, setCamera, viewport, zoomBy, resetView, plotHandlers } = useAttractorCamera({
    cx,
    cy,
    height,
    wheelEnabled: hasLocations,
    onMove: onTourStop,
    onClear: () => onSelect(null),
    start: savedCamera,
    onLeave: onSaveCamera,
  });
  const stopId = tour?.stop?.node_id;
  const toured = useMemo(() => (stopId ? scope.nodes.find(({ node }) => node.id === stopId) : undefined), [scope.nodes, stopId]);
  const plotWidth = width + margin.left + margin.right;
  const beside = width >= 460;
  const tourDestination = useMemo(() => {
    if (!toured) return null;
    const x = beside ? cx - 100 : plotWidth / 2;
    const y = beside ? cy : Math.max(48, cy - 82);
    return { scale: TOUR_ZOOM, x: x - cx - layout.x(toured.node.x) * TOUR_ZOOM, y: y - cy - layout.y(toured.node.y) * TOUR_ZOOM };
  }, [beside, toured, cx, cy, plotWidth, layout]);
  const arrived = useStallTourCamera({ tour, destination: tourDestination, camera, setCamera, onAdvance: onTourAdvance });

  const change = (patch: Partial<Settings>) => onSettingsChange((current) => ({ ...current, ...patch }));

  return (
    <div className="network-stage attractor-stage">
      <div className="network-toolbar attractor-toolbar">
        <FitnessScaleControl value={settings.colourScale} onChange={(colourScale) => change({ colourScale })} />
        <NodeSize value={settings.nodeSize} resetValue={DEFAULT_NODE_SIZE} onChange={(nodeSize) => change({ nodeSize })} />
        <div className="network-view-controls attractor-view-tools">
          <div className="network-glass network-zoom-group" role="group" aria-label="Zoom">
            <button
              className="network-tool"
              aria-label="Zoom out"
              title="Zoom out (−)"
              disabled={!hasLocations || camera.scale <= MIN_ZOOM}
              onClick={() => zoomBy(1 / ZOOM_STEP)}
            >
              <Icon name="minus" size={16} />
            </button>
            <span className="network-zoom-level" title="Zoom, against the view a reset frames">
              {Math.round(camera.scale * 100)}%
            </span>
            <button
              className="network-tool"
              aria-label="Zoom in"
              title="Zoom in (+)"
              disabled={!hasLocations || camera.scale >= MAX_ZOOM}
              onClick={() => zoomBy(ZOOM_STEP)}
            >
              <Icon name="plus" size={16} />
            </button>
          </div>
          <div className="network-tools network-glass" role="group" aria-label="Plot controls">
            <button className="network-tool" aria-label="Reset view" title="Reset view (R)" disabled={!hasLocations} onClick={resetView}>
              <Icon name="reset" size={16} />
            </button>
          </div>
        </div>
      </div>
      <div className="attractor-chart">
        <div ref={box} className="attractor-viewport">
          {hasLocations ? (
            <div
              ref={viewport}
              className="attractor-plot"
              tabIndex={0}
              role="group"
              aria-label={original ? `Attractor network plotted by ${analysis.layout.x_axis} and ${analysis.layout.y_axis}` : 'Attractor network'}
              aria-description="Drag or use the arrow keys to pan. Scroll or press plus or minus to zoom. Press R to reset."
              {...plotHandlers}
            >
              {original && (
                <svg className="attractor-grid" viewBox={`0 0 ${margin.left + width + margin.right} ${margin.top + height + margin.bottom}`}>
                  <Axes width={width} height={height} xAxis={analysis.layout.x_axis} yAxis={analysis.layout.y_axis} layout={layout} camera={camera} />
                </svg>
              )}
              <div className="attractor-clip" style={margin}>
                <svg
                  className="attractor-marks"
                  viewBox={`${-width / 2} ${-height / 2} ${width} ${height}`}
                  style={{ transform: `translate(${camera.x}px, ${camera.y}px) scale(${camera.scale})` }}
                >
                  <AttractorMarks
                    nodes={scope.nodes}
                    edges={scope.edges}
                    layout={layout}
                    radiusFor={radiusFor}
                    fitnessIndex={scale.index}
                    lanes={lanes}
                    selected={selected}
                    toured={toured?.node.id ?? null}
                    hoveredIsland={tour ? null : hoveredIsland}
                    onSelect={onSelect}
                    showTransitions={settings.showTransitions}
                    showFinalStalls={settings.showFinalStalls}
                  />
                </svg>
              </div>
              {arrived && tour?.stop && toured && (
                <FinalStallAnnotation
                  key={tour.step}
                  stop={tour.stop}
                  step={tour.step}
                  total={tour.total}
                  beside={beside}
                  x={cx + camera.x + layout.x(toured.node.x) * camera.scale}
                  y={cy + camera.y + layout.y(toured.node.y) * camera.scale}
                  gap={radiusFor(toured.count) * camera.scale + 20}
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
        </div>
        {analysis.nodes.length > 0 && <FitnessLegend {...scale} maximising={analysis.maximising} />}
      </div>
      <PlotLayers
        summaries={analysis.island_summaries}
        islands={islands}
        showTransitions={settings.showTransitions}
        showFinalStalls={settings.showFinalStalls}
        onIslandChange={onIslandChange}
        onIslandHover={setHoveredIsland}
        onToggleTransitions={() => change({ showTransitions: !settings.showTransitions })}
        onToggleFinalStalls={() => change({ showFinalStalls: !settings.showFinalStalls })}
        onReset={() => {
          change(DEFAULT_SETTINGS);
          setHoveredIsland(null);
          onIslandChange(null);
        }}
      />
    </div>
  );
}
