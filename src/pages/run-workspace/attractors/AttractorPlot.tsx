import { memo, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';

import Icon from '@/components/Icon.tsx';
import { fitness, numberFormat } from '@/format.ts';
import type { AttractorAnalysis } from '@/types.ts';

import { niceTicks, useSize } from '../charts/LineChart.tsx';
import NodeSize from '../network/NodeSize.tsx';
import { FitnessScaleControl, PlotLayers, type Appearance } from './DisplayOptions.tsx';
import { FinalStallAnnotation, useStallTourCamera, type StallTour } from './FinalStallTour.tsx';
import {
  arrowPath,
  DEFAULT_NODE_SIZE,
  edgeLanes,
  FITNESS_COLORS,
  FITNESS_GRADIENT,
  fitnessBounds,
  fitnessScale,
  fitPlot,
  locationLabel,
  nodeRadius,
  type PlotScope,
} from './plot.ts';

import '../network/legend.css';

const ORIGINAL_MARGIN = { left: 66, right: 22, top: 16, bottom: 46 };
const PROJECTED_MARGIN = { left: 16, right: 16, top: 16, bottom: 16 };
const HOME = { scale: 1, x: 0, y: 0 };
const MIN_ZOOM = 0.5;
const MAX_ZOOM = 8;
const ZOOM_STEP = 1.3;
const TOUR_ZOOM = 2.25;
const DEFAULT_APPEARANCE: Appearance = {
  nodeSize: DEFAULT_NODE_SIZE,
  showTransitions: true,
  showFinalStalls: true,
  colourScale: 'log',
};

type Camera = typeof HOME;
type Layout = ReturnType<typeof fitPlot>;

function zoom(camera: Camera, factor: number, x = 0, y = 0): Camera {
  const scale = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, camera.scale * factor));
  if (scale === camera.scale) return camera;
  const ratio = scale / camera.scale;
  return { scale, x: x + (camera.x - x) * ratio, y: y + (camera.y - y) * ratio };
}

function ticks(low: number, high: number, count: number) {
  const span = high - low;
  const magnitude = Math.max(Math.abs(low), Math.abs(high));
  // At these ranges the tick step can fall below the precision of a floating-point addition.
  if (!Number.isFinite(span) || span < 1e-300 || magnitude > Number.MAX_VALUE / 2 || magnitude / span > 1e10) return [];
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
  camera: Camera;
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

// Panning and zooming transform this layer as a group, so thousands of marks can keep their geometry during a gesture.
const Marks = memo(function Marks({
  nodes,
  edges,
  layout,
  radiusFor,
  fitnessIndex,
  lanes,
  id,
  selected,
  toured,
  hoveredIsland,
  onSelect,
  showTransitions,
  showFinalStalls,
}: Pick<PlotScope, 'nodes' | 'edges'> & {
  layout: Layout;
  radiusFor: (count: number) => number;
  fitnessIndex: (fitness: number) => number;
  lanes: Map<string, number>;
  id: string;
  selected: string | null;
  toured: string | null;
  hoveredIsland: number | null;
  onSelect: (id: string) => void;
  showTransitions: boolean;
  showFinalStalls: boolean;
}) {
  const circles = nodes
    .map((location) => ({ ...location, x: layout.x(location.node.x), y: layout.y(location.node.y), radius: radiusFor(location.count) }))
    .sort((a, b) => b.radius - a.radius);
  const byId = new Map(circles.map((circle) => [circle.node.id, circle]));
  const neighbours = new Set<string>();
  if (selected !== null) {
    for (const edge of edges) {
      if (edge.source_node_id === selected) neighbours.add(edge.target_node_id);
      if (edge.target_node_id === selected) neighbours.add(edge.source_node_id);
    }
    neighbours.delete(selected);
  }
  const onNodeKey = (event: KeyboardEvent<SVGGElement>, node: string) => {
    if (event.key === 'Enter' || event.key === ' ') onSelect(node);
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      const sibling = event.key === 'ArrowLeft' ? event.currentTarget.previousElementSibling : event.currentTarget.nextElementSibling;
      if (sibling instanceof SVGElement && sibling.dataset.location) sibling.focus();
    } else return;
    event.preventDefault();
  };

  return (
    <>
      {showTransitions &&
        edges.map((edge) => {
          if (edge.source_node_id === edge.target_node_id) return null;
          const related = selected === edge.source_node_id || selected === edge.target_node_id;
          const source = byId.get(edge.source_node_id);
          const target = byId.get(edge.target_node_id);
          if (!source || !target) return null;
          return (
            <path
              key={edge.id}
              className="attractor-edge"
              data-edge-id={edge.id}
              data-island={edge.island_id}
              data-dimmed={hoveredIsland !== null && edge.island_id !== hoveredIsland ? true : undefined}
              data-tour-muted={toured !== null && edge.source_node_id !== toured && edge.target_node_id !== toured ? true : undefined}
              data-short={Math.hypot(source.x - target.x, source.y - target.y) < 16}
              data-related={selected === null ? undefined : related}
              d={arrowPath(source, target, lanes.get(edge.id) ?? 0)}
              markerEnd={`url(#${id}-arrow)`}
            >
              <title>
                Island {edge.island_id} · {numberFormat.format(edge.transition_count)} {edge.transition_count === 1 ? 'transition' : 'transitions'}
              </title>
            </path>
          );
        })}
      {circles.map(({ node, count, islands, usage, x, y, radius }, index) => {
        const shared = islands.length > 1;
        const finalStall = showFinalStalls && usage.some((entry) => entry.censored_count > 0);
        const fill = FITNESS_COLORS[fitnessIndex(node.representative_fitness)];
        const label = `${locationLabel(node.id)} · ${numberFormat.format(count)} ${count === 1 ? 'episode' : 'episodes'} · fitness ${fitness(node.representative_fitness)}${finalStall ? ' · final stall' : ''}`;
        return (
          <g
            key={node.id}
            className="attractor-node"
            role="button"
            tabIndex={selected === node.id || (!selected && index === 0) ? 0 : -1}
            aria-label={label}
            aria-pressed={selected === node.id}
            data-location={node.id}
            data-dimmed={hoveredIsland !== null && !islands.includes(hoveredIsland) ? true : undefined}
            data-neighbour={neighbours.has(node.id) || undefined}
            data-toured={toured === node.id || undefined}
            data-tour-muted={toured !== null && toured !== node.id ? true : undefined}
            onClick={() => onSelect(node.id)}
            onKeyDown={(event) => onNodeKey(event, node.id)}
          >
            <circle className="attractor-dot" data-node-id={node.id} data-shared={shared} cx={x} cy={y} r={radius} fill={fill} />
            {finalStall && <circle className="attractor-final-stall-mark" cx={x} cy={y} r={radius + 1.5} />}
            <circle className="attractor-selection" cx={x} cy={y} r={radius + (finalStall ? 3.5 : 2.5)} />
          </g>
        );
      })}
    </>
  );
});

function FitnessLegend({ low, high, middle, index, label, maximising }: ReturnType<typeof fitnessScale> & { maximising: boolean }) {
  const constant = low === high;
  const exact = !constant && fitness(low) === fitness(high);
  const middleLabel = fitness(middle);
  const showMidpoint = middleLabel !== fitness(low) && middleLabel !== fitness(high);
  const values = [high, ...(showMidpoint ? [middle] : []), low];
  return (
    <div className="attractor-fitness" role="group" aria-label="Representative fitness scale">
      <div className="attractor-fitness-heading">
        <strong>Fitness</strong>
        <small>{label}</small>
      </div>
      {constant ? (
        <span className="attractor-fitness-constant" title={String(low)}>
          <i style={{ background: FITNESS_COLORS[index(low)] }} /> {fitness(low)}
        </span>
      ) : (
        <div className="attractor-fitness-key">
          <div className="attractor-fitness-ramp" style={{ background: FITNESS_GRADIENT }} />
          <div className="attractor-fitness-values">
            {values.map((value) => (
              <span key={value} title={String(value)}>
                {exact ? String(value) : fitness(value)}
              </span>
            ))}
          </div>
        </div>
      )}
      {!constant && <small>{maximising ? 'Higher' : 'Lower'} is better</small>}
    </div>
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
}) {
  const [camera, setCamera] = useState(HOME);
  const [hoveredIsland, setHoveredIsland] = useState<number | null>(null);
  const bounds = useMemo(() => fitnessBounds(analysis.nodes), [analysis.nodes]);
  const [appearance, setAppearance] = useState(DEFAULT_APPEARANCE);
  const [box, measured] = useSize();
  const viewport = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  const id = useId();
  const original = analysis.layout.method === 'original';
  const margin = original ? ORIGINAL_MARGIN : PROJECTED_MARGIN;
  const width = Math.max(1, (measured.width || 640) - margin.left - margin.right);
  const height = Math.max(1, (measured.height || 340) - margin.top - margin.bottom);
  const cx = margin.left + width / 2;
  const cy = margin.top + height / 2;
  const layout = useMemo(() => fitPlot(analysis.nodes, width, height, original), [analysis.nodes, width, height, original]);
  const radiusFor = useMemo(() => {
    const intrinsicRadius = nodeRadius(analysis.nodes);
    return (count: number) => appearance.nodeSize * intrinsicRadius(count);
  }, [analysis.nodes, appearance.nodeSize]);
  const logarithmic = appearance.colourScale === 'log';
  const scale = useMemo(() => fitnessScale(bounds, logarithmic), [bounds, logarithmic]);
  const lanes = useMemo(() => edgeLanes(analysis.edges), [analysis.edges]);
  const hasLocations = scope.nodes.length > 0;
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

  useEffect(() => {
    const plot = viewport.current;
    if (!plot) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      onTourStop();
      const rect = plot.getBoundingClientRect();
      const distance = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? height : 1);
      const factor = Math.exp(-distance * 0.002);
      setCamera((view) => zoom(view, factor, event.clientX - rect.left - cx, event.clientY - rect.top - cy));
    };
    plot.addEventListener('wheel', onWheel, { passive: false });
    return () => plot.removeEventListener('wheel', onWheel);
  }, [hasLocations, cx, cy, height, onTourStop]);

  const startPan = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || drag.current) return;
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
  };
  const move = (event: PointerEvent<HTMLDivElement>) => {
    const previous = drag.current;
    if (!previous || previous.id !== event.pointerId) return;
    const dx = event.clientX - previous.x;
    const dy = event.clientY - previous.y;
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) {
      if (Math.hypot(dx, dy) < 3) return;
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
    onTourStop();
    setCamera((view) => ({ ...view, x: view.x + dx, y: view.y + dy }));
  };
  const stopPan = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerId === drag.current?.id) drag.current = null;
  };
  const zoomBy = (factor: number) => {
    onTourStop();
    setCamera((view) => zoom(view, factor));
  };
  const resetView = () => {
    onTourStop();
    setCamera(HOME);
  };
  const changeAppearance = (next: Partial<Appearance>) => setAppearance((current) => ({ ...current, ...next }));
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey) return;
    const key = event.key.toLowerCase();
    const step = event.shiftKey ? 80 : 24;
    if (key === '+' || key === '=') zoomBy(ZOOM_STEP);
    else if (key === '-') zoomBy(1 / ZOOM_STEP);
    else if (key === 'r') resetView();
    else if (key === 'escape') onSelect(null);
    else if (key === 'arrowleft' || key === 'arrowright') setCamera((view) => ({ ...view, x: view.x + (key === 'arrowleft' ? step : -step) }));
    else if (key === 'arrowup' || key === 'arrowdown') setCamera((view) => ({ ...view, y: view.y + (key === 'arrowup' ? step : -step) }));
    else return;
    onTourStop();
    event.preventDefault();
  };

  return (
    <div className="network-stage attractor-stage">
      <div className="network-toolbar attractor-toolbar">
        <FitnessScaleControl value={appearance.colourScale} onChange={(colourScale) => changeAppearance({ colourScale })} />
        <NodeSize value={appearance.nodeSize} resetValue={DEFAULT_NODE_SIZE} onChange={(nodeSize) => changeAppearance({ nodeSize })} />
        <div className="network-tools network-glass attractor-view-tools" role="group" aria-label="Plot controls">
          <button
            className="network-tool"
            aria-label="Zoom out"
            title="Zoom out (−)"
            disabled={!hasLocations || camera.scale <= MIN_ZOOM}
            onClick={() => zoomBy(1 / ZOOM_STEP)}
          >
            −
          </button>
          <button
            className="network-tool"
            aria-label="Zoom in"
            title="Zoom in (+)"
            disabled={!hasLocations || camera.scale >= MAX_ZOOM}
            onClick={() => zoomBy(ZOOM_STEP)}
          >
            <Icon name="plus" size={16} />
          </button>
          <button className="network-tool" aria-label="Reset view" title="Reset view (R)" disabled={!hasLocations} onClick={resetView}>
            <Icon name="reset" size={16} />
          </button>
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
              onPointerDown={startPan}
              onPointerMove={move}
              onPointerUp={stopPan}
              onPointerCancel={stopPan}
              onLostPointerCapture={stopPan}
              onPointerLeave={(event) => drag.current && !event.currentTarget.hasPointerCapture(event.pointerId) && stopPan(event)}
              onKeyDown={onKeyDown}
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
                  <defs>
                    {/* End the shaft inside the head so it cannot protrude past the tip at high zoom. */}
                    <marker
                      id={`${id}-arrow`}
                      viewBox="0 0 8 8"
                      markerWidth={5}
                      markerHeight={5}
                      refX={4}
                      refY={4}
                      markerUnits="userSpaceOnUse"
                      orient="auto"
                    >
                      <path className="attractor-arrowhead" d="M0,0 L8,4 L0,8 L2,4 Z" />
                    </marker>
                  </defs>
                  <Marks
                    nodes={scope.nodes}
                    edges={scope.edges}
                    layout={layout}
                    radiusFor={radiusFor}
                    fitnessIndex={scale.index}
                    lanes={lanes}
                    id={id}
                    selected={selected}
                    toured={toured?.node.id ?? null}
                    hoveredIsland={tour ? null : hoveredIsland}
                    onSelect={onSelect}
                    showTransitions={appearance.showTransitions}
                    showFinalStalls={appearance.showFinalStalls}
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
        showTransitions={appearance.showTransitions}
        showFinalStalls={appearance.showFinalStalls}
        onIslandChange={onIslandChange}
        onIslandHover={setHoveredIsland}
        onToggleTransitions={() => setAppearance((current) => ({ ...current, showTransitions: !current.showTransitions }))}
        onToggleFinalStalls={() => setAppearance((current) => ({ ...current, showFinalStalls: !current.showFinalStalls }))}
        onReset={() => {
          setAppearance(DEFAULT_APPEARANCE);
          setHoveredIsland(null);
          onIslandChange(null);
        }}
      />
    </div>
  );
}
