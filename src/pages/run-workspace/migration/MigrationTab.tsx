import { useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';

import { heatColor, heatInk, islandColor } from '@/colors.ts';
import Icon from '@/components/Icon.tsx';
import Link from '@/components/Link.tsx';
import Segmented from '@/components/Segmented.tsx';
import { fitness, numberFormat, TOPOLOGIES } from '@/format.ts';
import AnalysisInfo from '@/pages/run-workspace/AnalysisInfo.tsx';
import { EmptyState, IslandSwatch, NoResult, type ResultQuery, routeKey, ScrollRegion } from '@/pages/run-workspace/shared.tsx';
import { useCompactLayout, useCoarsePointer } from '@/responsive.ts';
import { locationHref } from '@/route.ts';
import type { Run, RunResult } from '@/types.ts';

import MigrantOutcomes from './MigrantOutcomes.tsx';
import { arrivalsOf, comparison } from './migration.ts';

import './migration.css';

type Route = RunResult['migration_routes'][number];

type OnHover = (key: string | null, event?: PointerEvent) => void;
type OnIsland = (island: number | null, event?: PointerEvent) => void;
// Shares under 10% keep a decimal, so a small but real share does not round away to 0%.
const percent = (share: number) => `${share > 0 && share < 0.1 ? (share * 100).toFixed(1) : Math.round(share * 100)}%`;

// Islands sit on a circle, with one curved arrow per route, as wide as its share of the migrants.
// The two directions between a pair bend to opposite sides, so both stay visible.
// Hovering an island brings out its routes until the pointer reaches another island or route, or leaves the diagram.
function FlowDiagram({
  islands,
  routes,
  hovered,
  focusIsland,
  onHover,
  onIsland,
  onLeave,
  onPick,
}: {
  islands: number[];
  routes: Route[];
  hovered: string | null;
  focusIsland: number | null;
  onHover: OnHover;
  onIsland: OnIsland;
  onLeave: () => void;
  onPick?: (item: number | string) => void;
}) {
  const pickProps = (label: string, item: number | string) =>
    onPick
      ? {
          role: 'button',
          tabIndex: 0,
          'aria-label': label,
          onClick: () => onPick(item),
          onKeyDown: (event: KeyboardEvent<SVGGElement>) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              onPick(item);
            }
          },
        }
      : {};

  const touches = (route: Route, island: number) => route.source === island || route.destination === island;
  const linked = new Set(focusIsland === null ? [] : routes.filter((route) => touches(route, focusIsland)).flatMap((r) => [r.source, r.destination]));
  const size = 400;
  const centre = size / 2;
  const radius = size * 0.34;
  const node = 20;
  const position = new Map(
    islands.map((island, i) => {
      const angle = (2 * Math.PI * i) / islands.length - Math.PI / 2;
      return [island, [centre + radius * Math.cos(angle), centre + radius * Math.sin(angle)] as const];
    })
  );
  const most = Math.max(1, ...routes.map((route) => route.migrants));
  return (
    <svg
      className="flow-diagram"
      viewBox={`0 0 ${size} ${size}`}
      role={onPick ? 'group' : 'img'}
      aria-label="Migrants between islands"
      onPointerLeave={onLeave}
    >
      {routes.map((route) => {
        const [x1, y1] = position.get(route.source)!;
        const [x2, y2] = position.get(route.destination)!;
        const length = Math.hypot(x2 - x1, y2 - y1);
        const [ux, uy] = [(x2 - x1) / length, (y2 - y1) / length];
        // A sideways nudge, to the left of the direction of travel.
        const [ox, oy] = [uy * 9, -ux * 9];
        const width = 1.5 + 6 * (route.migrants / most);
        // The head is always wider than its line, and the line stops where the head begins so it never shows through.
        const headWidth = width / 2 + 3.5;
        const headLength = headWidth * 2;
        const start = [x1 + ux * (node + 6) + ox, y1 + uy * (node + 6) + oy];
        const end = [x2 - ux * (node + 5 + headLength) + ox, y2 - uy * (node + 5 + headLength) + oy];
        const control = [(start[0]! + end[0]!) / 2 + ox * 1.6, (start[1]! + end[1]!) / 2 + oy * 1.6];
        const angle = (Math.atan2(end[1]! - control[1]!, end[0]! - control[0]!) * 180) / Math.PI;
        const curve = `M${start[0]},${start[1]} Q${control[0]},${control[1]} ${end[0]},${end[1]}`;
        const key = routeKey(route.source, route.destination);
        const colour = islandColor(route.source);
        const dimmed = hovered ? hovered !== key : focusIsland !== null && !touches(route, focusIsland);
        return (
          <g
            key={key}
            className={`flow-route${dimmed ? ' flow-route-dimmed' : ''}`}
            {...pickProps(`Route ${route.source} to ${route.destination}`, key)}
            onPointerMove={(event) => onHover(key, event)}
            onPointerLeave={() => onHover(null)}
          >
            <path d={curve} stroke="transparent" strokeWidth={width + 12} fill="none" />
            <path className="flow-route-line" d={curve} stroke={colour} strokeWidth={width} fill="none" pathLength={1} />
            {/* The head is drawn around its base, pointing along +x, then turned to the line's end. */}
            <g transform={`translate(${end[0]} ${end[1]}) rotate(${angle})`}>
              <path className="flow-route-head" d={`M${headLength},0 L0,${-headWidth} L0,${headWidth}Z`} fill={colour} />
            </g>
          </g>
        );
      })}
      {islands.map((island) => {
        const [x, y] = position.get(island)!;
        return (
          <g
            key={island}
            className={`flow-island${focusIsland !== null && !linked.has(island) && island !== focusIsland ? ' flow-island-dimmed' : ''}`}
            {...pickProps(`Island ${island} migration totals`, island)}
            onPointerMove={(event) => onIsland(island, event)}
            onPointerLeave={() => onIsland(null)}
          >
            <circle cx={x} cy={y} r={node} fill={islandColor(island)} />
            <text x={x} y={y} textAnchor="middle" dominantBaseline="central">
              {island}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

// Migrants by source (rows) and destination (columns), with each island's totals in the margins.
// A hovered route is highlighted alone, and otherwise every route of the island brought out on the map is.
function RouteMatrix({
  islands,
  routes,
  hovered,
  focusIsland,
  onHover,
  onPick,
}: {
  islands: number[];
  routes: Route[];
  hovered: string | null;
  focusIsland: number | null;
  onHover: OnHover;
  onPick?: (key: string) => void;
}) {
  const Cell = onPick ? 'button' : 'span';
  const lit = (source: number, destination: number) =>
    hovered ? hovered === routeKey(source, destination) : focusIsland !== null && (source === focusIsland || destination === focusIsland);
  const between = new Map(routes.map((route) => [routeKey(route.source, route.destination), route.migrants]));
  const sent = (island: number) => routes.filter((route) => route.source === island).reduce((sum, route) => sum + route.migrants, 0);
  const received = (island: number) => routes.filter((route) => route.destination === island).reduce((sum, route) => sum + route.migrants, 0);
  const most = Math.max(1, ...routes.map((route) => route.migrants));
  return (
    <ScrollRegion label="Migration counts by island">
      <div className="heat-grid" style={{ gridTemplateColumns: `auto repeat(${islands.length}, minmax(var(--heat-cell-min, 34px), 1fr)) auto` }}>
        <span className="heat-axis heat-axis-corner">From ↓ To →</span>
        {islands.map((island) => (
          <span key={island} className="heat-axis">
            <IslandSwatch island={island} />
            {island}
          </span>
        ))}
        <span className="heat-axis">Sent</span>
        {islands.map((source) => (
          <div key={source} className="heat-row">
            <span className="heat-axis heat-axis-row">
              <IslandSwatch island={source} />
              <span>
                <span className="heat-axis-word">Island </span>
                {source}
              </span>
            </span>
            {islands.map((destination) => {
              const key = routeKey(source, destination);
              const migrants = between.get(key) ?? 0;
              if (source === destination) return <span key={key} className="heat-cell heat-cell-same" />;
              if (!migrants)
                return (
                  <span key={key} className="heat-cell heat-cell-empty" title={`No migrants from island ${source} to island ${destination}`}>
                    ·
                  </span>
                );
              const shade = 0.25 + 0.75 * (migrants / most);
              return (
                <Cell
                  key={key}
                  onClick={onPick ? () => onPick(key) : undefined}
                  aria-pressed={onPick ? hovered === key : undefined}
                  className={`heat-cell${lit(source, destination) ? ' heat-cell-selected' : ''}`}
                  style={{ background: heatColor(shade), color: heatInk(shade) }}
                  aria-label={`Island ${source} → island ${destination}: ${migrants} migrants`}
                  onPointerEnter={() => onHover(key)}
                  onPointerLeave={() => onHover(null)}
                >
                  {migrants}
                </Cell>
              );
            })}
            <span className="heat-total">{sent(source)}</span>
          </div>
        ))}
        <span className="heat-axis heat-axis-row">Received</span>
        {islands.map((island) => (
          <span key={island} className="heat-total heat-total-column">
            {received(island)}
          </span>
        ))}
        <span className="heat-total heat-total-column">{routes.reduce((sum, route) => sum + route.migrants, 0)}</span>
      </div>
    </ScrollRegion>
  );
}

const OUTCOMES = [
  { key: 'all', label: 'All arrivals' },
  { key: 'arrival-better', label: 'Better' },
  { key: 'arrival-same', label: 'Same' },
  { key: 'arrival-worse', label: 'Worse' },
] as const;

function Arrivals({ runId, graph, maximising }: { runId: string; graph: RunResult['graph']; maximising: boolean }) {
  const compact = useCompactLayout();
  const arrivals = useMemo(() => arrivalsOf(graph), [graph]);
  const [page, setPage] = useState(0);
  const [outcome, setOutcome] = useState<(typeof OUTCOMES)[number]['key']>('all');
  const pick = (key: typeof outcome) => {
    setOutcome(key);
    setPage(0);
  };
  if (!arrivals.length) return null;
  const toneOf = (arrival: (typeof arrivals)[number]) => comparison(arrival, maximising)?.tone;
  const count = (key: (typeof OUTCOMES)[number]['key']) =>
    key === 'all' ? arrivals.length : arrivals.filter((arrival) => toneOf(arrival) === key).length;
  const better = count('arrival-better');
  const matching = outcome === 'all' ? arrivals : arrivals.filter((arrival) => toneOf(arrival) === outcome);
  // Ten links a page keep the list as tall as the cards around it.
  const pages = Math.max(1, Math.ceil(matching.length / 10));
  const current = Math.min(page, pages - 1);
  const shown = matching.slice(current * 10, current * 10 + 10);
  // Each cluster opens in the Search tab, selected and centred.
  const cluster = (id: number, best: number | null) => (
    <>
      <Link className="cluster-link" href={locationHref(runId, 'search', id)} title="Show this cluster in Search">
        #{id}
      </Link>{' '}
      <span className="muted">· {fitness(best)}</span>
    </>
  );
  const routeName = (arrival: (typeof arrivals)[number]) => (
    <span className="route-name">
      <IslandSwatch island={arrival.fromIsland} />
      {arrival.fromIsland} →
      <IslandSwatch island={arrival.toIsland} />
      {arrival.toIsland}
    </span>
  );
  return (
    <>
      <div className="section-head">
        <div>
          <h2 className="section-title">Where migrants landed</h2>
          <p className="section-subtitle">
            Migrants moved along {numberFormat.format(arrivals.length)} links between search clusters. {numberFormat.format(better)} of them arrived
            in a cluster whose best beat the one they left.
          </p>
        </div>
        {compact ? (
          <Segmented
            className="arrival-filter chip-row"
            label="Arrival cluster's best"
            value={outcome}
            options={OUTCOMES.map(({ key, label }) => ({
              key,
              label: (
                <>
                  {label}
                  <span className="segment-count">{numberFormat.format(count(key))}</span>
                </>
              ),
            }))}
            onChange={pick}
          />
        ) : (
          <select
            className="input arrival-filter"
            aria-label="Arrival cluster's best"
            value={outcome}
            onChange={(event) => pick(event.target.value as typeof outcome)}
          >
            {OUTCOMES.map(({ key, label }) => (
              <option key={key} value={key}>
                {label} ({numberFormat.format(count(key))})
              </option>
            ))}
          </select>
        )}
      </div>
      {compact ? (
        shown.length ? (
          <ul className="arrival-list" aria-label="Cluster arrivals">
            {shown.map((arrival) => {
              const compared = comparison(arrival, maximising);
              return (
                <li className="card arrival-card" key={arrival.key}>
                  <div className="arrival-card-heading">
                    {routeName(arrival)}
                    <span className={`arrival-card-result ${compared?.tone ?? ''}`}>{compared?.label ?? '—'}</span>
                  </div>
                  <div className="arrival-card-details">
                    <div className="arrival-card-clusters">
                      <span>{cluster(arrival.from, arrival.fromBest)}</span>
                      <span className="muted" aria-hidden="true">
                        →
                      </span>
                      <span>{cluster(arrival.to, arrival.toBest)}</span>
                    </div>
                    <span className="muted">
                      {numberFormat.format(arrival.migrants)} {arrival.migrants === 1 ? 'migrant' : 'migrants'}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="card muted arrivals-empty">No arrivals like that</p>
        )
      ) : (
        <section className="card table-card slim-scrollbar">
          <table className="table">
            <thead>
              <tr>
                <th>Route</th>
                <th>From cluster</th>
                <th>To cluster</th>
                <th className="align-right">Migrants</th>
                <th className="align-right">Arrival cluster&apos;s best</th>
              </tr>
            </thead>
            <tbody>
              {!shown.length && (
                <tr>
                  <td colSpan={5} className="muted arrivals-empty">
                    No arrivals like that
                  </td>
                </tr>
              )}
              {shown.map((arrival) => {
                const compared = comparison(arrival, maximising);
                return (
                  <tr key={arrival.key}>
                    <td>{routeName(arrival)}</td>
                    <td>{cluster(arrival.from, arrival.fromBest)}</td>
                    <td>{cluster(arrival.to, arrival.toBest)}</td>
                    <td className="align-right">{arrival.migrants}</td>
                    <td className={`align-right ${compared?.tone ?? ''}`}>{compared?.label ?? '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}
      {pages > 1 && (
        <nav className="table-foot arrival-pages" aria-label="Arrival pages">
          <button type="button" className="button" disabled={current === 0} onClick={() => setPage(current - 1)}>
            Previous
          </button>
          <span className="muted">
            {numberFormat.format(current * 10 + 1)}–{numberFormat.format(current * 10 + shown.length)} of {numberFormat.format(matching.length)}
          </span>
          <button type="button" className="button" disabled={current === pages - 1} onClick={() => setPage(current + 1)}>
            Next
          </button>
        </nav>
      )}
    </>
  );
}

type At = { x: number; y: number; width: number };

// Beside the pointer, on its left near the right edge.
const tipStyle = (at: At) => (at.x > at.width * 0.7 ? { right: at.width - at.x + 14, top: at.y + 14 } : { left: at.x + 14, top: at.y + 14 });

function Migration({ run, result }: { run: Run; result: RunResult }) {
  const compact = useCompactLayout();
  const coarse = useCoarsePointer();
  const tapToInspect = compact || coarse;
  const [picked, setPicked] = useState<{ where: 'flow' | 'matrix'; item: number | string } | null>(null);
  const pick = (where: 'flow' | 'matrix', item: number | string) =>
    setPicked((old) => (old?.where === where && old.item === item ? null : { where, item }));
  // The hovered route or island, and the pointer's place when it is hovered on the map; the matrix only highlights.
  const [hover, setHover] = useState<{ key: string; at: At | null } | { island: number; at: At } | null>(null);
  // The island whose routes stay brought out on the map, from hovering it until another island or route is picked.
  const [focusIsland, setFocusIsland] = useState<number | null>(null);
  const grid = useRef<HTMLDivElement>(null);
  const islands = result.run.islands;
  const routes = result.migration_routes.filter((route) => route.migrants > 0);
  const pointer = (event?: PointerEvent): At | null => {
    const box = grid.current?.getBoundingClientRect();
    return event && box ? { x: event.clientX - box.left, y: event.clientY - box.top, width: box.width } : null;
  };
  const onHover: OnHover = (key, event) => {
    if (tapToInspect) return;
    const route = routes.find((r) => routeKey(r.source, r.destination) === key);
    if (route && focusIsland !== null && route.source !== focusIsland && route.destination !== focusIsland) setFocusIsland(null);
    setHover(key ? { key, at: pointer(event) } : null);
  };
  const onIsland: OnIsland = (island, event) => {
    if (tapToInspect) return;
    const at = pointer(event);
    if (island !== null) setFocusIsland(island);
    setHover(island !== null && at ? { island, at } : null);
  };
  const hoveredKey = tapToInspect ? (typeof picked?.item === 'string' ? picked.item : null) : hover && 'key' in hover ? hover.key : null;
  const activeIsland = tapToInspect ? (typeof picked?.item === 'number' ? picked.item : null) : focusIsland;
  const total = routes.reduce((sum, route) => sum + route.migrants, 0);
  if (!total) return <EmptyState icon="shuffle" title="No migrants moved" />;

  const busiest = routes.reduce((best, route) => (route.migrants > best.migrants ? route : best));
  const shapley = result.explainability.shapley;
  const routesGame = shapley.status === 'ready' ? shapley.routes : null;
  const topology = result.run.migration_topology ?? run.run_settings['migration.topology'];
  const focus = hoveredKey ? routes.find((route) => routeKey(route.source, route.destination) === hoveredKey) : null;
  const islandTip = tapToInspect ? activeIsland : hover && 'island' in hover ? hover.island : null;
  const flows = (island: number, side: 'source' | 'destination') => {
    const own = routes.filter((route) => route[side] === island);
    return { migrants: own.reduce((sum, route) => sum + route.migrants, 0), islands: own.length };
  };
  const gain = routesGame ? routesGame.full_value - routesGame.empty_value : 0;
  const credit = (route: Route) =>
    routesGame?.players.find((player) => Array.isArray(player.player) && player.player[0] === route.source && player.player[1] === route.destination)
      ?.value;
  const settings = run.run_settings;
  const tip = (
    <>
      {' '}
      {islandTip !== null && (
        <>
          <div className="hover-tip-title route-name">
            <IslandSwatch island={islandTip} />
            Island {islandTip}
          </div>
          {(['destination', 'source'] as const).map((side) => {
            const { migrants, islands: count } = flows(islandTip, side);
            return (
              <div key={side} className="hover-tip-row">
                {side === 'destination' ? 'Migrants in' : 'Migrants out'}
                <b>
                  {numberFormat.format(migrants)}
                  {count > 0 && (
                    <span className="muted">
                      {' '}
                      · {side === 'destination' ? 'from' : 'to'} {count} {count === 1 ? 'island' : 'islands'}
                    </span>
                  )}
                </b>
              </div>
            );
          })}
        </>
      )}
      {focus && (
        <>
          <div className="hover-tip-title route-name">
            <IslandSwatch island={focus.source} />
            Island {focus.source} →
            <IslandSwatch island={focus.destination} />
            Island {focus.destination}
          </div>
          <div className="hover-tip-row">
            Migrants
            <b>
              {focus.migrants} <span className="muted">· {percent(focus.migrants / total)} of traffic</span>
            </b>
          </div>
          {routesGame && (
            <div className="hover-tip-row">
              Credited improvement
              <b>
                {fitness(credit(focus) ?? null)}
                {gain > 0 && credit(focus) !== undefined && (
                  <span className="muted"> · {percent(Math.max(0, credit(focus)!) / gain)} of migration&apos;s</span>
                )}
              </b>
            </div>
          )}
        </>
      )}
    </>
  );
  const inspection = (where: 'flow' | 'matrix') =>
    tapToInspect &&
    (picked?.where === where ? (
      <div className="migration-selection-details" aria-live="polite">
        <button className="migration-dismiss" aria-label="Close migration details" onClick={() => setPicked(null)}>
          <Icon name="x" size={15} />
        </button>
        {tip}
      </div>
    ) : (
      <p className="hint migration-pick-hint">
        {where === 'flow' ? 'Select an island or route for details.' : 'Select a route to see its share of traffic.'}
      </p>
    ));

  return (
    <>
      <section className="card stat-strip migration-summary" aria-label="Migration summary">
        <div>
          <span className="muted">Migrants</span>
          <strong>{numberFormat.format(total)}</strong>
          <span className="stat-note">
            {settings['migration.num_migrants']} per migration event, every {settings['migration.interval']} generations
          </span>
        </div>
        <div>
          <span className="muted">Routes used</span>
          <strong>
            {routes.length}
            <small>of {islands.length * (islands.length - 1)} possible</small>
          </strong>
          <span className="stat-note">{TOPOLOGIES[topology] ?? topology} Topology</span>
        </div>
        <div>
          <span className="muted">Busiest route</span>
          <strong>
            {busiest.source} → {busiest.destination}
          </strong>
          <span className="stat-note">
            {busiest.migrants} migrants · {percent(busiest.migrants / total)} of traffic
          </span>
        </div>
        {routesGame && routesGame.full_value > 0 && (
          <div>
            <span className="muted analysis-actions migration-stat-label">
              Improvement that needed migrants
              <AnalysisInfo title="Improvement that needed migrants">
                Compares two gains over the best initial fitness: one from all fully traced solutions, and one only from fully traced solutions with
                no migration anywhere in their ancestry. The gap, as a share of all-solutions gain, is the improvement that needed migrants.
              </AnalysisInfo>
            </span>
            <strong>{percent(Math.max(0, routesGame.full_value - routesGame.empty_value) / routesGame.full_value)}</strong>
            <span className="stat-note">the rest each island evolved on its own</span>
          </div>
        )}
      </section>

      <div ref={grid} className="migration-grid">
        <section className="card flow-card">
          <div className="card-header card-heading">
            <h3>Flow between islands</h3>
            <span className="muted">Arrow width ∝ Number of migrants</span>
          </div>
          <FlowDiagram
            islands={islands}
            routes={routes}
            hovered={hoveredKey}
            focusIsland={activeIsland}
            onHover={onHover}
            onIsland={onIsland}
            onPick={tapToInspect ? (item) => pick('flow', item) : undefined}
            onLeave={() => {
              setFocusIsland(null);
              setHover(null);
            }}
          />
          {inspection('flow')}
        </section>
        <section className="card">
          <div className="card-header card-heading">
            <h3>Route matrix</h3>
            <span className="muted">Migrants by source and destination</span>
          </div>
          <RouteMatrix
            islands={islands}
            routes={routes}
            hovered={hoveredKey}
            focusIsland={activeIsland}
            onHover={onHover}
            onPick={tapToInspect ? (key) => pick('matrix', key) : undefined}
          />
          {inspection('matrix')}
        </section>
        {!tapToInspect && hover?.at && (
          <div className="hover-tip" style={tipStyle(hover.at)}>
            {tip}
          </div>
        )}
      </div>

      <MigrantOutcomes analysis={result.explainability.migration_outcomes} maximising={result.run.maximising} />

      <Arrivals runId={run.run_id} graph={result.graph} maximising={result.run.maximising} />
    </>
  );
}

export default function MigrationTab({ run, result }: { run: Run; result: ResultQuery }) {
  if (!run.run_settings['migration.enabled']) return <EmptyState icon="migrationOff" title="Migration was off" />;
  if (!result.data) return <NoResult run={run} result={result} />;
  return <Migration run={run} result={result.data} />;
}
