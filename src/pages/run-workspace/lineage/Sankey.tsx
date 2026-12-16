import { useEffect, useId, useLayoutEffect, useRef, useState, type PointerEvent } from 'react';

import { islandColor } from '@/colors.ts';
import { useSize } from '@/pages/run-workspace/charts/LineChart.tsx';
import { reducedMotion } from '@/style.ts';
import type { BestLineage } from '@/types.ts';

import { curveThrough, MARK_GAP, markedMoments, markRows, momentsOf, placedGenerations, type Moment } from './dominant.ts';
import { easeOut, percent, sankeyLayout, spreadLabels, type SankeyBand, type SankeyNode } from './lineage.ts';
import { MomentKey, MomentMark, MomentTip } from './moments.tsx';
import { BandTip, BarTip } from './tips.tsx';

import './sankey.css';

type Point = { x: number; y: number };
type Hover = Point & { band: SankeyBand | null; node: SankeyNode | null };
type Dominant = { title: string; shown: boolean };

const NODE_WIDTH = 10;
const SWEEP_MS = 1300;
const DRAW_MS = 1200;
// Least hoverable height of a band or bar, in pixels.
const HIT = 10;

// A clip that uncovers the chart left to right, so it reads as time running towards the best.
// `at` gives when the sweep reaches x, for marks that appear as it passes.
function useSweep(left: number, width: number) {
  const clipId = useId().replaceAll(':', '');
  const rect = useRef<SVGRectElement>(null);
  const measured = width > 0;
  useLayoutEffect(() => {
    const node = rect.current;
    if (!node) return;
    if (reducedMotion()) return void node.setAttribute('width', '100000');
    const begun = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const t = Math.min(1, (now - begun) / SWEEP_MS);
      node.setAttribute('width', t === 1 ? '100000' : String(left + easeOut(t) * (node.ownerSVGElement!.clientWidth - left)));
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [measured, left]);
  const at = (x: number) => {
    const progress = Math.min(1, Math.max(0, (x - left) / Math.max(1, width - left)));
    return `${Math.round((1 - Math.cbrt(1 - progress)) * SWEEP_MS)}ms`;
  };
  const clip = (
    <defs>
      <clipPath id={clipId}>
        <rect ref={rect} x={-50} y={-50} width={0} height={100000} />
      </clipPath>
    </defs>
  );
  return { clip, clipPath: `url(#${clipId})`, at, end: `${SWEEP_MS - 120}ms` };
}

// Generations past `end` sit at its end, as island-local counts run ahead on some islands.
function generationAxis(width: number, end: number) {
  const compact = width < 560;
  const left = compact ? 4 : 96;
  const right = compact ? 4 : 96;
  return { compact, left, x: (generation: number) => left + (Math.min(generation, end) / Math.max(1, end)) * (width - left - right - NODE_WIDTH) };
}

// Flips the popup to the point's left in the right third of the chart.
const tipAt = ({ x, y }: Point, width: number) => (x > width * 0.65 ? { right: width - x + 14, top: y + 12 } : { left: x + 14, top: y + 12 });

// A column per sampled generation, a node per island holding some of the best, and bands coloured by founder island.
export default function Sankey({ lineage, dominant }: { lineage: BestLineage; dominant?: Dominant }) {
  const [ref, { width }] = useSize();
  const [focus, setFocus] = useState<number | null>(null);
  const [hover, setHover] = useState<Hover | null>(null);
  const [marked, setMarked] = useState<(Point & { moment: Moment }) | null>(null);
  // While the chart first sweeps in, the lineage waits for it; switched on later, it draws straight away.
  const [intro, setIntro] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => setIntro(false), SWEEP_MS + DRAW_MS);
    return () => clearTimeout(timer);
  }, []);
  const height = 300;
  const top = 8;
  const { nodes, bands } = sankeyLayout(lineage, height, 10);
  const last = lineage.columns.length - 1;
  const axis = generationAxis(width, lineage.columns[last]!);
  const { compact, left } = axis;
  const x = (column: number) => axis.x(lineage.columns[column]!);
  const highlighted = hover?.band?.flow.founder ?? focus;
  const sweep = useSweep(left, width);
  const centreOf = (node: SankeyNode) => (node.y0 + node.y1) / 2 + top;

  // At each column the dominant lineage sits on the node of the island its latest step was on.
  const line = lineage.dominant_lineage;
  const placed = placedGenerations(line);
  const points = lineage.columns.flatMap((generation, column) => {
    const step = [...line].reverse().find((candidate) => placed.get(candidate)! <= generation) ?? line[0]!;
    const node = nodes.find((entry) => entry.column === column && entry.island === step.island_id);
    return node ? [{ x: x(column) + NODE_WIDTH / 2, y: centreOf(node) }] : [];
  });
  const curve = curveThrough(points);
  const overlay = dominant?.shown && points.length > 1;
  const { moments, migrations } = dominant ? momentsOf(line) : { moments: [], migrations: 0 };
  const shown = markedMoments(moments);
  const momentX = (moment: Moment) => axis.x(placed.get(moment.step)!) + NODE_WIDTH / 2;
  const rows = markRows(shown.map(momentX));
  const drawStart = intro ? SWEEP_MS : 0;
  // A mark appears as the drawing line reaches it.
  const reached = (px: number) => {
    const [first, final] = [points[0]?.x ?? 0, points.at(-1)?.x ?? 1];
    return `${Math.round(drawStart + Math.min(1, Math.max(0, (px - first) / Math.max(1, final - first))) * DRAW_MS * 0.85)}ms`;
  };

  // Every founder island at the first column gets a label, nudged at least 15px apart so none overlap.
  const firsts = nodes.filter((node) => node.column === 0).sort((a, b) => centreOf(a) - centreOf(b));
  const labelYs = spreadLabels(firsts.map(centreOf), 15, top + height);

  const at = (event: PointerEvent<SVGElement>) => {
    const box = event.currentTarget.ownerSVGElement!.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  };
  const bandPath = ({ flow, sourceY, targetY, thickness }: SankeyBand) => {
    const [from, to] = [x(flow.step) + NODE_WIDTH, x(flow.step + 1)];
    const middle = (from + to) / 2;
    const [s, t] = [sourceY + top, targetY + top];
    return `M${from},${s} C${middle},${s} ${middle},${t} ${to},${t} L${to},${t + thickness} C${middle},${t + thickness} ${middle},${s + thickness} ${from},${s + thickness} Z`;
  };

  return (
    <div className="sankey">
      <div ref={ref} className="sankey-plot">
        {width > 0 && last > 0 && (
          <svg
            width={width}
            height={height + top + 44}
            className={highlighted !== null ? 'sankey-focused' : undefined}
            role="img"
            aria-label="Where the best's inheritance sat over time"
            onPointerLeave={() => setHover(null)}
          >
            {sweep.clip}
            <g clipPath={sweep.clipPath}>
              {bands.map((band, i) => (
                <path
                  key={i}
                  className={`sankey-band${band.flow.founder === highlighted ? ' on' : ''}`}
                  d={bandPath(band)}
                  fill={islandColor(band.flow.founder)}
                />
              ))}
            </g>
            {hover?.band && <path className="sankey-band-outline" d={bandPath(hover.band)} />}
            {/* Invisible hit areas at least HIT tall, thinnest on top, so thin bands stay hoverable. */}
            {[...bands]
              .sort((a, b) => b.thickness - a.thickness)
              .map((band) => (
                <path
                  key={`${band.flow.step}-${band.flow.source}-${band.flow.destination}-${band.flow.founder}`}
                  className="sankey-hit"
                  d={bandPath(band)}
                  strokeWidth={Math.max(0, HIT - band.thickness)}
                  onPointerMove={(event) => setHover({ ...at(event), band, node: null })}
                />
              ))}
            {nodes.map((node) => (
              <g key={`${node.column}-${node.island}`} className="sankey-node">
                <rect
                  x={x(node.column)}
                  y={node.y0 + top}
                  width={NODE_WIDTH}
                  height={Math.max(1.5, node.y1 - node.y0)}
                  rx={2}
                  fill={islandColor(node.island)}
                  className="lineage-fade"
                  style={{ animationDelay: sweep.at(x(node.column)) }}
                />
                <rect
                  className="sankey-hit"
                  x={x(node.column) - 2}
                  y={centreOf(node) - Math.max(HIT, node.y1 - node.y0) / 2}
                  width={NODE_WIDTH + 4}
                  height={Math.max(HIT, node.y1 - node.y0)}
                  onPointerMove={(event) => setHover({ ...at(event), band: null, node })}
                />
                {!compact && node.column === last && (
                  <text
                    x={x(last) + NODE_WIDTH + 10}
                    y={centreOf(node)}
                    dominantBaseline="middle"
                    className="lineage-fade"
                    style={{ animationDelay: sweep.end }}
                  >
                    <tspan className="sankey-node-name">Island {node.island} best</tspan>
                  </text>
                )}
              </g>
            ))}
            {!compact && (
              <g className="sankey-labels">
                {firsts.map((node, i) => (
                  <g
                    key={node.island}
                    className={`lineage-fade${highlighted === node.island ? ' on' : ''}`}
                    onPointerEnter={() => setFocus(node.island)}
                    onPointerLeave={() => setFocus(null)}
                  >
                    {Math.abs(labelYs[i]! - centreOf(node)) > 2 && (
                      <path className="sankey-label-leader" d={`M${x(0) - 7},${labelYs[i]} L${x(0) - 1},${centreOf(node)}`} />
                    )}
                    <text x={x(0) - 10} y={labelYs[i]} textAnchor="end" dominantBaseline="middle">
                      <tspan className="sankey-node-name">Island {node.island}</tspan>
                      <tspan className="sankey-node-share"> {percent(node.share)}</tspan>
                    </text>
                  </g>
                ))}
              </g>
            )}
            {overlay && (
              <>
                <path className="sankey-lineage-halo" d={curve.path} pathLength={1} style={{ animationDelay: `${drawStart}ms` }} />
                <path className="sankey-lineage" d={curve.path} pathLength={1} style={{ animationDelay: `${drawStart}ms` }} />
                {shown.map((moment, i) => {
                  const px = momentX(moment);
                  const py = curve.yAt(px);
                  const offset = 20 + rows[i]! * MARK_GAP;
                  const y = py > top + height / 2 ? py - offset : py + offset;
                  return (
                    <MomentMark
                      key={i}
                      moment={moment}
                      x={px}
                      y={y}
                      from={py}
                      delay={reached(px)}
                      onHover={(hovered) => {
                        setMarked(hovered && { moment: hovered, x: px, y });
                        // Reaching a mark crosses bands; none should stay highlighted under its popup.
                        if (hovered) setHover(null);
                      }}
                    />
                  );
                })}
              </>
            )}
            <g className="sankey-axis">
              {lineage.columns.map((generation, column) =>
                compact && column !== 0 && column !== last ? null : (
                  <text
                    key={column}
                    x={x(column) + NODE_WIDTH / 2}
                    y={height + top + 22}
                    textAnchor={compact ? (column === 0 ? 'start' : 'end') : 'middle'}
                  >
                    {generation}
                  </text>
                )
              )}
              <text x={x(last) + NODE_WIDTH} y={height + top + 40} textAnchor="end" className="sankey-axis-title">
                Generation
              </text>
            </g>
          </svg>
        )}
        {marked && dominant && (
          <div className="hover-tip lineage-tip" style={tipAt(marked, width)}>
            <MomentTip moment={marked.moment} title={dominant.title} length={line.length} />
          </div>
        )}
        {!marked && hover && (hover.band || hover.node) && (
          <div className="hover-tip lineage-tip" style={tipAt(hover, width)}>
            {hover.band ? <BandTip flow={hover.band.flow} columns={lineage.columns} /> : hover.node && <BarTip lineage={lineage} node={hover.node} />}
          </div>
        )}
      </div>
      {overlay && <MomentKey moments={moments} total={migrations} />}
    </div>
  );
}
