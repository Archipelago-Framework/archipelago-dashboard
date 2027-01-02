import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from 'react';

import Icon from '@/components/Icon.tsx';
import { usePhoneLayout, watchOnScreen } from '@/responsive.ts';
import { maxOf, minOf } from '@/math.ts';
import { ScrollRegion } from '@/pages/run-workspace/shared.tsx';
import { reducedMotion } from '@/style.ts';

import './chart.css';

type Series = {
  key: number;
  label: string;
  color: string;
  xs: number[];
  ys: (number | null)[];
  endCross?: boolean;
  // A range shaded around the line in its colour, e.g. a mean ± one standard deviation.
  // Switching a band on grows it out of its line and switching it off shrinks it back; only a shown band counts toward the axis.
  band?: { low: (number | null)[]; high: (number | null)[]; hidden?: boolean };
  // Extra text after a point's value in the tooltip.
  note?: (index: number) => ReactNode;
};

type Props = {
  label: string;
  series: Series[];
  // Without a height the chart fills its container, which then needs a height from its own layout.
  height?: number;
  scrollMinWidth?: number;
  log: boolean;
  xTitle: string;
  yTitle?: string;
  hoverTitle: (x: number) => ReactNode;
  formatY: (y: number | null) => string;
  // The tooltip lists the series best value first.
  better: 'lower' | 'higher';
  highlight: number | null;
  marker: { x: number; y: number } | null;
  showEndCrosses?: boolean;
  // Lines draw in again whenever this changes, e.g. on a new metric, but not when a series is toggled.
  replayKey: string;
  // Called with the x the crosshair snaps to, so other views can follow it.
  onHoverX?: (x: number) => void;
  // An x to hold the crosshair and its points at while the pointer is off the chart, e.g. set from a slider.
  pinnedX?: number | null;
  // Events along x, each a vertical line with one or both arrows at the top.
  guides?: Guide[];
  // Shaded from each x to the end of the axis, so overlapping shades stack darker. `label` goes in a pill above the
  // plot, merged with a neighbour too close to fit beside it; `note` labels a span from x to the end, below the axis.
  shades?: { x: number; label: string; note: string }[];
  // Hollow points, e.g. where a threshold was crossed.
  rings?: { x: number; y: number }[];
};

export type Guide = { x: number; mark: 'up' | 'down' | 'both' };

const MARGIN = { top: 12, right: 16, bottom: 46, left: 60 };
const END_STAGNATION_CROSS = 'M0,0L-4.5,-4.5M0,0L4.5,4.5M0,0L-4.5,4.5M0,0L4.5,-4.5';

// A pair of numbers to draw with, such as the y range, eased from the pair on screen when it changes, so a line or band coming or going moves the rest smoothly.
// A new replayKey redraws the chart from scratch, so it jumps.
type Easing = { key: string; from: readonly [number, number]; range: readonly [number, number] };
function useEased(target: readonly [number, number] | null, replayKey: string) {
  const [last, setLast] = useState({ target, replayKey });
  const [easing, setEasing] = useState<Easing | null>(null);
  const [low, high] = target ?? [NaN, NaN];
  // Starting the ease during render keeps the old range on screen; set in an effect, the new range would flash for a frame first.
  if (last.replayKey !== replayKey || last.target?.[0] !== target?.[0] || last.target?.[1] !== target?.[1]) {
    const shown = easing?.key === replayKey ? easing.range : last.target;
    setLast({ target, replayKey });
    setEasing(last.replayKey === replayKey && shown && target && !reducedMotion() ? { key: replayKey, from: shown, range: shown } : null);
  }
  // Frames set whole values from the starting range this render holds: an updater reading the previous state can see a stale one.
  const from = easing?.key === replayKey ? easing.from : null;
  useEffect(() => {
    if (!from || Number.isNaN(low)) return;
    let frame = 0;
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / 400));
      const eased = 1 - (1 - t) ** 3;
      setEasing(t < 1 ? { key: replayKey, from, range: [from[0] + (low - from[0]) * eased, from[1] + (high - from[1]) * eased] } : null);
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [from, low, high, replayKey]);
  return easing?.key === replayKey ? easing.range : target;
}

// A band's edges can reach zero or below even when the line can't, and a log axis has no place for those.
const bandY = (value: number | null | undefined, log: boolean) => (value == null || (log && value <= 0) ? null : log ? Math.log10(value) : value);

const compactTick = new Intl.NumberFormat('en', { notation: 'compact', maximumSignificantDigits: 3 });
const scientificTick = new Intl.NumberFormat('en', { notation: 'scientific', maximumSignificantDigits: 3 });
// Compact notation stops at T, so values past it, and tiny ones, read as powers of ten, e.g. 1e15.
const tickFormat = {
  format: (value: number) =>
    Math.abs(value) >= 1e15 || (value !== 0 && Math.abs(value) < 1e-3) ? scientificTick.format(value).replace('E', 'e') : compactTick.format(value),
};

export function useSize() {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => {
      const [width, height] = [element.clientWidth, element.clientHeight];
      setSize((old) => (old.width === width && old.height === height ? old : { width, height }));
    };
    // Measured before the first paint, so nothing is drawn at a guessed size and then refitted.
    measure();
    let onScreen = true;
    const observer = new ResizeObserver(() => {
      if (onScreen) measure();
    });
    observer.observe(element);
    const unwatch = watchOnScreen(element, (next) => {
      onScreen = next;
      if (next) measure();
    });
    return () => {
      observer.disconnect();
      unwatch();
    };
  }, []);
  return [ref, size] as const;
}

// Round steps (1, 2, 2.5, 5 times a power of ten) giving at most `count` ticks between lo and hi.
export function niceTicks(lo: number, hi: number, count: number): number[] {
  const span = hi - lo;
  if (!(span > 0)) return [lo];
  const power = 10 ** Math.floor(Math.log10(span / count));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => span / s <= count) ?? power * 10;
  const ticks: number[] = [];
  for (let k = Math.ceil(lo / step); k * step <= hi + step * 1e-9; k++) ticks.push(Number((k * step).toPrecision(12)));
  return ticks;
}

// Ticks for a log axis, given its ends as powers of ten: whole decades when the range spans enough of them,
// then 1-2-5 steps, then round values for ranges narrower than a decade.
export function logTicks(lo: number, hi: number): number[] {
  const at = (multiples: number[]) => {
    const ticks: number[] = [];
    for (let decade = Math.floor(lo); decade <= Math.ceil(hi); decade++)
      for (const m of multiples) {
        const tick = decade + Math.log10(m);
        if (tick >= lo && tick <= hi) ticks.push(tick);
      }
    return ticks;
  };
  const decades = at([1]);
  if (decades.length >= 3) return decades.filter((_, i, all) => all.length <= 7 || i % Math.ceil(all.length / 7) === 0);
  const steps = at([1, 2, 5]);
  if (steps.length >= 3) return steps;
  return niceTicks(10 ** lo, 10 ** hi, 6)
    .filter((value) => value > 0)
    .map(Math.log10);
}

// Index of the point in sorted `xs` nearest to x.
function nearest(xs: number[], x: number): number {
  let lo = 0;
  let hi = xs.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (xs[mid]! < x) lo = mid + 1;
    else hi = mid;
  }
  return lo > 0 && Math.abs(xs[lo - 1]! - x) <= Math.abs(xs[lo]! - x) ? lo - 1 : lo;
}

export default function LineChart({
  label,
  series,
  height: fixedHeight,
  scrollMinWidth,
  log,
  xTitle,
  yTitle,
  hoverTitle,
  formatY,
  better,
  highlight,
  marker,
  showEndCrosses = false,
  replayKey,
  onHoverX,
  pinnedX = null,
  guides = [],
  shades = [],
  rings = [],
}: Props) {
  const phone = usePhoneLayout();
  const [ref, size] = useSize();
  const minWidth = fixedHeight ? (scrollMinWidth ?? 0) : 0;
  const width = size.width > 0 ? Math.max(size.width, minWidth) : 0;
  const scrolls = width > size.width;
  const inlineReadout = phone || scrolls;
  const compact = width > 0 && width < 420;
  // Room for the shades' pills above the plot and their spans below the axis, added to a fixed height.
  const shadeTop = shades.length ? 26 : 0;
  const shadeBottom = shades.length * 18;
  const height = fixedHeight ? fixedHeight + shadeTop + shadeBottom : size.height;
  const [hoverX, setHoverX] = useState<number | null>(null);
  const [pointerY, setPointerY] = useState(0);
  const inspecting = hoverX !== null;
  useEffect(() => {
    if (!inspecting) return;
    const dismiss = (event: globalThis.PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) setHoverX(null);
    };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [inspecting, ref]);

  // On a log axis every value is plotted as its log10; the caller only offers log when all values are positive.
  const toY = (value: number | null) => (value === null ? null : log ? Math.log10(value) : value);

  const target = useMemo(() => {
    const ys = series
      .flatMap((s) => [
        ...s.ys.map((value) => (value === null ? null : log ? Math.log10(value) : value)),
        ...(s.band && !s.band.hidden ? [...s.band.low, ...s.band.high].map((value) => bandY(value, log)) : []),
      ])
      .filter((v) => v !== null);
    if (!ys.length) return null;
    const low = minOf(ys);
    const high = maxOf(ys);
    const pad = (high - low) * 0.05 || Math.abs(low) * 0.1 || 1;
    return [low - pad, high + pad] as const;
  }, [series, log]);
  const range = useEased(target, replayKey);
  const bandsShown = series.some((s) => s.band && !s.band.hidden);
  // How far the bands reach from their lines, from 0 to 1, so switching them animates on every run, not only when the axis moves.
  const grow = useEased(bandsShown ? [1, 1] : [0, 0], replayKey)?.[0] ?? 0;

  const scales = useMemo(() => {
    const xs = series.flatMap((s) => s.xs);
    if (!xs.length || !range || width === 0 || height === 0) return null;
    const x0 = minOf(xs);
    const x1 = maxOf(xs);
    const plotRight = width - MARGIN.right;
    const plotWidth = plotRight - MARGIN.left;
    const sx = (x: number) => MARGIN.left + ((x - x0) / (x1 - x0 || 1)) * plotWidth;
    const plotTop = MARGIN.top + shadeTop;
    const plotBottom = height - MARGIN.bottom - shadeBottom;
    const [y0, y1] = range;
    const plotHeight = plotBottom - plotTop;

    // Text widths are estimated from the character count; the pills' padding absorbs the difference.
    const pillWidth = (label: string) => label.length * 6.4 + 16;
    const pills: { x: number; xs: number[]; label: string; width: number }[] = [];
    for (const shade of [...shades].sort((a, b) => a.x - b.x)) {
      const x = sx(shade.x);
      const previous = pills.at(-1);
      if (previous && previous.x + previous.width / 2 + 6 > x - pillWidth(shade.label) / 2) {
        previous.xs.push(x);
        previous.label += ` · ${shade.label}`;
        previous.width = pillWidth(previous.label);
        previous.x = (previous.xs[0]! + x) / 2;
      } else pills.push({ x, xs: [x], label: shade.label, width: pillWidth(shade.label) });
    }
    for (const pill of pills) pill.x = Math.min(Math.max(pill.x, 2 + pill.width / 2), width - 2 - pill.width / 2);

    return {
      x0,
      x1,
      sx,
      sy: (y: number) => plotTop + (1 - (y - y0) / (y1 - y0)) * plotHeight,
      plotWidth,
      plotHeight,
      plotTop,
      plotBottom,
      plotRight,
      pills,
      xTicks: niceTicks(x0, x1, Math.max(3, Math.floor(plotWidth / 110))),
      yTicks: (log ? logTicks(y0, y1) : niceTicks(y0, y1, 5)).filter((tick) => tick >= y0 && tick <= y1),
    };
  }, [series, range, log, width, height, shades, shadeTop, shadeBottom]);

  const paths = useMemo(() => {
    if (!scales) return [];
    return series.map((s) => {
      let d = '';
      let pen = false;
      let plotX = '';
      let plotY = '';
      s.xs.forEach((x, i) => {
        const y = s.ys[i] ?? null;
        if (y === null) {
          pen = false;
          return;
        }
        plotX = scales.sx(x).toFixed(1);
        plotY = scales.sy(log ? Math.log10(y) : y).toFixed(1);
        d += `${pen ? 'L' : 'M'}${plotX},${plotY}`;
        pen = true;
      });
      let band = '';
      if (s.band && grow > 0) {
        const { low, high } = s.band;
        let run: number[] = [];
        const close = () => {
          if (run.length > 1) {
            const edge = (values: (number | null)[], i: number) => {
              const reach = bandY(values[i], log);
              const line = bandY(s.ys[i], log);
              // An edge below a log axis runs to the bottom of the plot.
              const y = reach === null ? scales.plotBottom : scales.sy(reach);
              const from = line === null ? y : scales.sy(line);
              return `${scales.sx(s.xs[i]!).toFixed(1)},${(from + (y - from) * grow).toFixed(1)}`;
            };
            band += `M${run.map((i) => edge(high, i)).join('L')}L${[...run]
              .reverse()
              .map((i) => edge(low, i))
              .join('L')}Z`;
          }
          run = [];
        };
        s.xs.forEach((_, i) => (low[i] == null || bandY(high[i], log) === null ? close() : run.push(i)));
        close();
      }
      return {
        key: s.key,
        color: s.color,
        d,
        band,
        endCross: s.endCross && d ? `translate(${plotX},${plotY})` : null,
      };
    });
  }, [series, scales, log, grow]);

  const onMove = (event: PointerEvent<SVGRectElement>) => {
    if (!scales) return;
    const box = event.currentTarget.getBoundingClientRect();
    const x = scales.x0 + ((event.clientX - box.left) / box.width) * (scales.x1 - scales.x0);
    // Islands log at different evaluation counts, so the crosshair snaps to the closest point of any of them.
    const closest = series
      .filter((s) => s.xs.length)
      .map((s) => s.xs[nearest(s.xs, x)]!)
      .reduce((best, candidate) => (Math.abs(candidate - x) < Math.abs(best - x) ? candidate : best));
    setHoverX(closest);
    onHoverX?.(closest);
    setPointerY(event.clientY - box.top + scales.plotTop);
  };

  const crossX = hoverX ?? pinnedX;
  const hovered =
    crossX === null
      ? []
      : series
          .filter((s) => s.xs.length)
          .map((s) => {
            const i = nearest(s.xs, crossX);
            return { series: s, x: s.xs[i]!, y: s.ys[i] ?? null, note: s.note?.(i) };
          })
          .sort((a, b) => (a.y === null ? 1 : b.y === null ? -1 : better === 'lower' ? a.y - b.y : b.y - a.y));

  const tip = scales && hoverX !== null && (
    <div
      className={inlineReadout ? 'chart-readout' : 'hover-tip'}
      style={
        inlineReadout
          ? undefined
          : {
              top: Math.max(scales.plotTop, Math.min(pointerY, scales.plotBottom - 40)),
              ...(compact
                ? { [scales.sx(hoverX) > width / 2 ? 'left' : 'right']: 0, maxWidth: width }
                : scales.sx(hoverX) > width * 0.6
                  ? { right: width - scales.sx(hoverX) + 14 }
                  : { left: scales.sx(hoverX) + 14 }),
            }
      }
    >
      {inlineReadout && (
        <button className="chart-readout-close" aria-label="Close chart values" onClick={() => setHoverX(null)}>
          <Icon name="x" size={15} />
        </button>
      )}
      <div className="hover-tip-title">{hoverTitle(hoverX)}</div>
      {hovered.map((row) => (
        <div key={row.series.key} className="hover-tip-row">
          <i className="swatch" style={{ background: row.series.color }} />
          {row.series.label}
          <b>
            {formatY(row.y)}
            {row.note && <span className="muted"> {row.note}</span>}
          </b>
        </div>
      ))}
    </div>
  );
  const plot = scales && (
    <svg width={width} height={height} role="img" aria-label={label}>
      <g className="chart-grid">
        {scales.yTicks.map((tick) => (
          <g key={tick} className="chart-y-tick">
            <line x1={MARGIN.left} x2={width - MARGIN.right} y1={scales.sy(tick)} y2={scales.sy(tick)} />
            <text x={MARGIN.left - 10} y={scales.sy(tick)} textAnchor="end" dominantBaseline="middle">
              {tickFormat.format(log ? 10 ** tick : tick)}
            </text>
          </g>
        ))}
        {scales.xTicks.map((tick) => (
          <text key={tick} x={scales.sx(tick)} y={scales.plotBottom + 18} textAnchor="middle">
            {tickFormat.format(tick)}
          </text>
        ))}
        <line className="chart-baseline" x1={MARGIN.left} x2={width - MARGIN.right} y1={scales.plotBottom} y2={scales.plotBottom} />
        <text x={width - MARGIN.right} y={height - 2} textAnchor="end">
          {xTitle}
        </text>
        {yTitle && (
          <text transform={`translate(12,${(scales.plotTop + scales.plotBottom) / 2}) rotate(-90)`} textAnchor="middle">
            {yTitle}
          </text>
        )}
      </g>
      <g className="chart-guides">
        {guides
          .filter((guide) => guide.x >= scales.x0 && guide.x <= scales.x1)
          .map((guide) => {
            const x = scales.sx(guide.x);
            const marks = guide.mark === 'both' ? ['up', 'down'] : [guide.mark];
            return (
              <g key={guide.x}>
                <line x1={x} x2={x} y1={scales.plotTop} y2={scales.plotBottom} />
                {marks.map((mark, index) => {
                  const top = scales.plotTop + index * 9;
                  return (
                    <path
                      key={mark}
                      d={
                        mark === 'down'
                          ? `M${x - 4.5},${top} L${x + 4.5},${top} L${x},${top + 7}Z`
                          : `M${x - 4.5},${top + 7} L${x + 4.5},${top + 7} L${x},${top}Z`
                      }
                    />
                  );
                })}
              </g>
            );
          })}
      </g>
      {shades.length > 0 && (
        <g key={`shades-${replayKey}`} className="chart-shades">
          {shades.map((shade) => {
            const x = scales.sx(shade.x);
            return (
              <g key={shade.label}>
                <rect x={x} y={scales.plotTop} width={scales.plotRight - x} height={scales.plotHeight} />
                <line x1={x} x2={x} y1={scales.plotTop} y2={scales.plotBottom} />
              </g>
            );
          })}
          {scales.pills.map((pill) => {
            const bottom = MARGIN.top + 18;
            // The stem drops onto the line, or onto the bracket of a merged pill, even when the pill had to move inward.
            const stem = Math.min(Math.max(pill.x, pill.xs[0]!), pill.xs.at(-1)!);
            return (
              <g key={pill.label} className="chart-pill">
                {/* A merged pill joins its shades' lines with a bracket under it. */}
                <path
                  d={`M${stem},${bottom}V${scales.plotTop - 3}${pill.xs.length > 1 ? `M${pill.xs[0]},${scales.plotTop}V${scales.plotTop - 3}H${pill.xs.at(-1)}V${scales.plotTop}` : ''}`}
                />
                <rect x={pill.x - pill.width / 2} y={MARGIN.top} width={pill.width} height={18} rx={9} />
                <text x={pill.x} y={MARGIN.top + 9} textAnchor="middle" dominantBaseline="central">
                  {pill.label}
                </text>
              </g>
            );
          })}
          {[...shades]
            .sort((a, b) => a.x - b.x)
            .map((shade, row) => {
              const start = scales.sx(shade.x);
              const end = scales.plotRight;
              const y = scales.plotBottom + 36 + row * 18;
              const textWidth = shade.note.length * 6.2;
              // The note sits inside its span when it fits, the span's line broken around it; otherwise just left of it.
              const inside = textWidth + 24 <= end - start;
              const middle = (start + end) / 2;
              const line = inside
                ? `M${start},${y}H${middle - textWidth / 2 - 6}M${middle + textWidth / 2 + 6},${y}H${end}`
                : `M${start},${y}H${end}`;
              return (
                <g key={shade.label} className="chart-span">
                  <path d={`${line}M${start},${y - 3}v6M${end},${y - 3}v6`} />
                  <text x={inside ? middle : start - 8} y={y} textAnchor={inside ? 'middle' : 'end'} dominantBaseline="central">
                    {shade.note}
                  </text>
                </g>
              );
            })}
        </g>
      )}
      <g key={replayKey}>
        {paths.map(
          (path) =>
            path.band && (
              <path
                key={`band-${path.key}`}
                d={path.band}
                fill={path.color}
                fillOpacity={0.12}
                opacity={highlight === null || highlight === path.key ? 1 : 0.15}
              />
            )
        )}
        {paths.map((path) => (
          <path
            key={path.key}
            className="chart-line"
            pathLength={1}
            d={path.d}
            style={{ stroke: path.color }}
            strokeWidth={highlight === path.key ? 2.5 : 1.75}
            opacity={highlight === null || highlight === path.key ? 1 : 0.15}
          />
        ))}
      </g>
      <g key={`end-crosses-${replayKey}`} aria-hidden="true">
        {paths.map(
          (path) =>
            path.endCross && (
              <g key={path.key} className="chart-end-cross-reveal">
                <g
                  className="chart-end-cross"
                  data-visible={showEndCrosses}
                  style={{ color: path.color }}
                  transform={path.endCross}
                  opacity={highlight === null || highlight === path.key ? 1 : 0.15}
                >
                  <g className="chart-end-cross-strokes">
                    <path className="chart-end-cross-outline" d={END_STAGNATION_CROSS} pathLength={1} />
                    <path d={END_STAGNATION_CROSS} pathLength={1} />
                  </g>
                </g>
              </g>
            )
        )}
      </g>
      {rings.map(
        (ring) =>
          toY(ring.y) !== null && (
            <circle key={`${replayKey}-${ring.x}`} className="chart-ring" cx={scales.sx(ring.x)} cy={scales.sy(toY(ring.y)!)} r={4.5} />
          )
      )}
      {marker && toY(marker.y) !== null && <circle className="chart-marker" cx={scales.sx(marker.x)} cy={scales.sy(toY(marker.y)!)} r={5} />}
      {crossX !== null && (
        <g className="chart-hover">
          <line x1={scales.sx(crossX)} x2={scales.sx(crossX)} y1={scales.plotTop} y2={scales.plotBottom} />
          {hovered.map(
            (row) => row.y !== null && <circle key={row.series.key} cx={scales.sx(row.x)} cy={scales.sy(toY(row.y)!)} r={4} fill={row.series.color} />
          )}
        </g>
      )}
      <rect
        x={MARGIN.left}
        y={scales.plotTop}
        width={scales.plotWidth}
        height={scales.plotHeight}
        fill="transparent"
        onPointerMove={onMove}
        onPointerUp={(event) => {
          if (event.pointerType === 'touch') onMove(event);
        }}
        onPointerLeave={(event) => {
          if (!inlineReadout && event.pointerType !== 'touch') setHoverX(null);
        }}
        onPointerCancel={() => setHoverX(null)}
      />
    </svg>
  );
  return (
    <>
      <div
        ref={ref}
        className={`chart${fixedHeight ? '' : ' chart-fill'}`}
        style={fixedHeight ? { minHeight: height } : undefined}
        onScrollCapture={scrolls ? () => setHoverX(null) : undefined}
      >
        {minWidth > 0 ? (
          <ScrollRegion label={label} startAtEnd>
            {plot}
          </ScrollRegion>
        ) : (
          plot
        )}
        {scrolls && scales && (
          <svg className="chart-pinned-axis" width={MARGIN.left} height={height} aria-hidden="true">
            {scales.yTicks.map((tick) => (
              <text key={tick} x={MARGIN.left - 10} y={scales.sy(tick)} textAnchor="end" dominantBaseline="middle">
                {tickFormat.format(log ? 10 ** tick : tick)}
              </text>
            ))}
            {yTitle && (
              <text transform={`translate(12,${(scales.plotTop + scales.plotBottom) / 2}) rotate(-90)`} textAnchor="middle">
                {yTitle}
              </text>
            )}
          </svg>
        )}
        {!inlineReadout && tip}
      </div>
      {inlineReadout && tip}
    </>
  );
}

// A bare line of values in order, stretched to its box; for trends inside table cells and cards.
export function Sparkline({ values, color, label }: { values: (number | null)[]; color: string; label: string }) {
  const present = values.filter((v) => v !== null);
  if (present.length < 2) return null;
  const lo = minOf(present);
  const span = maxOf(present) - lo || 1;
  let d = '';
  let pen = false;
  values.forEach((value, i) => {
    if (value === null) {
      pen = false;
      return;
    }
    d += `${pen ? 'L' : 'M'}${((i / (values.length - 1)) * 100).toFixed(2)},${(26 - ((value - lo) / span) * 24).toFixed(2)}`;
    pen = true;
  });
  return (
    <svg className="sparkline" viewBox="0 0 100 28" preserveAspectRatio="none" role="img" aria-label={label}>
      <path d={d} style={{ stroke: color }} />
    </svg>
  );
}
