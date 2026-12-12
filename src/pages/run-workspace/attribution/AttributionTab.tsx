import { useMemo, useState } from 'react';

import { islandColor } from '@/colors.ts';
import Icon from '@/components/Icon.tsx';
import Segmented from '@/components/Segmented.tsx';
import { fitness, numberFormat } from '@/format.ts';
import AnalysisInfo from '@/pages/run-workspace/AnalysisInfo.tsx';
import { useSize } from '@/pages/run-workspace/charts/LineChart.tsx';
import { EmptyState, IslandSwatch, NoResult, type ResultQuery, ScrollRegion } from '@/pages/run-workspace/shared.tsx';
import { vars } from '@/style.ts';
import type { Attribution as AttributionAnalysis, Player, Run, ShapleyGame } from '@/types.ts';

import { waterfallSlots } from './attribution.ts';

import './attribution.css';

type View = 'islands' | 'routes';

const playerKey = (player: Player) => (Array.isArray(player) ? player.join('-') : String(player));
const playerName = (player: Player) => (Array.isArray(player) ? `${player[0]} → ${player[1]}` : `Island ${player}`);
const playerColor = (player: Player) => islandColor(Array.isArray(player) ? player[0] : player);
// Credit sits next to its share, so four significant digits are plenty.
const creditFormat = new Intl.NumberFormat('en', { maximumSignificantDigits: 4 });
// Very small credits (fitness near zero, as in symbolic regression) switch to e-notation instead of long decimals.
const credit = (value: number) => (value !== 0 && Math.abs(value) < 1e-3 ? value.toExponential(2) : creditFormat.format(value));
const gain = (value: number, scale: Scale) => (scale === 'log' ? creditFormat.format(value) : fitness(value));
const UNITS: Record<Scale, string> = { log: 'orders of magnitude', linear: 'fitness units' };

type Scale = AttributionAnalysis['scale'];

const percent = (share: number) => {
  if (share !== 0 && Math.abs(share) < 0.001) return share > 0 ? '<0.1%' : '>−0.1%';
  return `${Math.abs(share) < 0.1 && share !== 0 ? (share * 100).toFixed(1) : Math.round(share * 100)}%`;
};

function Swatch({ player }: { player: Player }) {
  return Array.isArray(player) ? (
    <span className="player-route">
      <IslandSwatch island={player[0]} />
      <IslandSwatch island={player[1]} />
    </span>
  ) : (
    <IslandSwatch island={player} />
  );
}

// The run's improvement as a bar from its starting best to its final best. For routes, the part the islands reached
// without any migration is set apart, since only the rest is shared between the routes.
function Shared({ shapley, game, view, maximising }: { shapley: AttributionAnalysis; game: ShapleyGame; view: View; maximising: boolean }) {
  const shared = game.full_value - game.empty_value;
  const alone = view === 'routes' ? game.empty_value / game.full_value || 0 : 0;
  const coverage = shapley.coverage.evaluations ? shapley.coverage.supported / shapley.coverage.evaluations : 0;
  const { scale } = shapley;
  const unit = scale === 'log' ? ` ${UNITS.log}` : '';
  return (
    <section className="card">
      <div className="shared-ends">
        <div>
          <span className="muted">Best at the start</span>
          <strong>{fitness(shapley.baseline_fitness)}</strong>
        </div>
        <span className="shared-arrow">
          <Icon name="arrowR" size={18} />
          <small>{maximising ? 'higher is better' : 'lower is better'}</small>
        </span>
        <div className="align-right">
          <span className="muted">Best at the end</span>
          <strong>{fitness(shapley.observed_best_fitness)}</strong>
        </div>
      </div>
      <div className="shared-bar" role="img" aria-label={`Improvement of ${gain(game.full_value, scale)}${unit}`}>
        {alone > 0 && <i className="shared-bar-alone" style={{ width: `${alone * 100}%` }} />}
        <i className="shared-bar-credited" style={{ width: `${(1 - alone) * 100}%` }} />
      </div>
      <div className="shared-caption">
        <p className="shared-text">
          {view === 'islands' ? (
            <>
              An improvement of <b>{gain(game.full_value, scale)}</b>, shared between the islands below.
            </>
          ) : (
            <>
              Of the <b>{gain(game.full_value, scale)}</b> improvement, <span className="alone-key">{gain(game.empty_value, scale)}</span> was
              reachable with no migration. The other <b>{gain(shared, scale)}</b> ({percent(shared / game.full_value || 0)}) needed migrants.
            </>
          )}
        </p>
        <p className="shared-coverage">
          Ancestry coverage {percent(coverage)}
          {shapley.supported_best_fitness !== shapley.observed_best_fitness &&
            ` · Used the best fitness (${fitness(shapley.supported_best_fitness)}) with full ancestry coverage.`}
        </p>
      </div>
      {shapley.warnings.length > 0 && (
        <ul className="shared-warnings">
          {shapley.warnings.map((warning, i) => (
            <li key={i}>{warning}</li>
          ))}
        </ul>
      )}
    </section>
  );
}

// Ranked credit per player, as bars from a zero line, so negative credit reads as pulling the other way.
// wide lays the bars out in two columns, for a sampled game that has no coalitions to show beside it.
function Credit({ game, view, wide = false }: { game: ShapleyGame; view: View; wide?: boolean }) {
  const shared = game.full_value - game.empty_value;
  const players = game.players
    .map((player) => ({ ...player, errorMargin: Math.max(0, player.standard_error ?? 0) }))
    .sort((a, b) => b.value - a.value);
  const lo = Math.min(0, ...players.map(({ value, errorMargin }) => value - errorMargin));
  const hi = Math.max(0, ...players.map(({ value, errorMargin }) => value + errorMargin));
  const span = hi - lo || 1;
  const at = (v: number) => ((v - lo) / span) * 100;
  // Whiskers under 0.5% of the track would read as stray ticks; the row's tooltip still gives the ±.
  const showsWhisker = (errorMargin: number) => (2 * errorMargin) / span >= 0.005;
  const hasWhiskers = players.some(({ errorMargin }) => showsWhisker(errorMargin));
  return (
    <section className="card">
      <div className="card-header card-heading">
        <h3>{view === 'islands' ? 'Credit per island' : 'Credit per route'}</h3>
        <span className="muted">Shapley value, as a share of the shared improvement</span>
        <AnalysisInfo title="Shapley credit" className="card-header-end">
          <p>
            Shapley credit splits the improvement fairly between players (islands or routes): each player gets the extra improvement it unlocks when
            it joins, averaged over every joining order.
          </p>
          <p>
            A group’s gain is its best gain over the best initial fitness, using only fully traced solutions whose ancestry stays inside its islands
            or routes. v(S) is that gain minus the empty group’s.
          </p>
          <p>
            When a run minimises a fitness that stays above zero, gains count orders of magnitude, so 1 means ten times lower. Otherwise they count
            fitness.
          </p>
          <p>
            Credit for player i is the mean of {'v(S ∪ {i}) − v(S)'} over joining orders, where S holds the players before i. Bars show credit as a
            share of v(all). Large games average random orders.
          </p>
        </AnalysisInfo>
      </div>
      <div
        className={`credit-bars${wide ? ' credit-bars-wide' : ''}`}
        style={wide ? { gridTemplateRows: `repeat(${Math.ceil(players.length / 2)}, auto)` } : undefined}
      >
        {players.map(({ player, value, standard_error: error, errorMargin }) => (
          <div key={playerKey(player)} className="credit-row" title={`Shapley value ${credit(value)}${error != null ? ` ± ${credit(error)}` : ''}`}>
            <span className="credit-name">
              <Swatch player={player} />
              {playerName(player)}
            </span>
            <span className="credit-track">
              {lo < 0 && <i className="credit-zero" style={{ left: `${at(0)}%` }} />}
              {value !== 0 && (
                <i
                  className="credit-fill"
                  style={{
                    left: `${Math.min(at(0), at(value))}%`,
                    width: `${Math.abs(at(value) - at(0))}%`,
                    background: playerColor(player),
                    transformOrigin: value < 0 ? 'right' : 'left',
                  }}
                />
              )}
              {showsWhisker(errorMargin) && (
                <i
                  className="credit-whisker credit-error-bar"
                  style={{ left: `${at(value - errorMargin)}%`, width: `${at(value + errorMargin) - at(value - errorMargin)}%` }}
                  aria-hidden="true"
                />
              )}
            </span>
            <span className="credit-value">
              <b>{percent(value / shared || 0)}</b>
            </span>
          </div>
        ))}
      </div>
      {hasWhiskers && (
        <p className="credit-error-note muted">
          <i className="credit-whisker credit-error-symbol" aria-hidden="true" />
          Whiskers show a ±1 standard error.
        </p>
      )}
    </section>
  );
}

const coalitionKey = (keys: Iterable<string>) => [...keys].sort().join('|');

// What the coalition reaches on its own (reached) against its members' Shapley values added up
function MemberCredit({ reached, credit, value }: { reached: number; credit: number | null; value: string }) {
  const gap = credit === null ? 0 : reached - credit;
  return (
    <>
      <div className="group-result">
        <strong>{percent(reached)}</strong>
        <span className="muted">{value}</span>
        {credit !== null && (
          <span className={`member-gap${gap > 1e-9 ? ' member-gap-up' : gap < -1e-9 ? ' member-gap-down' : ''}`}>
            {Math.abs(gap) <= 1e-9 ? (
              <>
                matches members&apos; credit <b className="member-gap-credit">{percent(credit)}</b>
              </>
            ) : (
              <>
                <b>
                  {gap > 0 ? '▲' : '▼'} {percent(Math.abs(gap))}
                </b>{' '}
                {gap > 0 ? 'beyond' : 'short of'} members&apos; credit <b className="member-gap-credit">{percent(credit)}</b>
              </>
            )}
          </span>
        )}
      </div>
      <div className="coalition-meter">
        <i style={{ width: `${clampShare(reached)}%` }} />
      </div>
    </>
  );
}

const clampShare = (share: number) => Math.max(0, Math.min(1, share || 0)) * 100;

// The improvement a chosen subset of players reaches on its own. Each chip shows that player's marginal contribution to
// the current coalition: what adding it (or removing it) changes. Route coalitions often move only when routes combine.
function Coalitions({ game, scale }: { game: ShapleyGame; scale: Scale }) {
  const players = [...game.players].sort((a, b) => b.value - a.value);
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set(players.slice(0, 2).map((p) => playerKey(p.player))));
  const values = useMemo(() => new Map(game.coalitions.map((c) => [coalitionKey(c.players.map(playerKey)), c.value])), [game]);
  const shared = game.full_value - game.empty_value;
  const valueOf = (keys: ReadonlySet<string>) => (values.get(coalitionKey(keys)) ?? game.empty_value) - game.empty_value;
  const reached = valueOf(picked);
  const shapleySum = players.filter((p) => picked.has(playerKey(p.player))).reduce((sum, p) => sum + p.value, 0);
  const flipped = (key: string) => {
    const next = new Set(picked);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    return next;
  };
  return (
    <section className="card coalitions">
      <div className="card-header card-heading">
        <h3>Coalitions</h3>
        <span className="muted">Improvement a subset reaches on its own</span>
        <AnalysisInfo title="Coalitions" className="card-header-end">
          <p>
            v(S): the best gain from fully traced solutions whose ancestry stays inside the group, minus the empty group’s gain, as a share of v(all).
            Members’ credit adds up their Shapley values on the same scale.
          </p>
          <p>Each chip shows how v(S) changes if a member is added or removed.</p>
        </AnalysisInfo>
      </div>
      <div className="group-chips" role="group" aria-label="Coalition">
        {players.map(({ player }) => {
          const key = playerKey(player);
          const change = (valueOf(flipped(key)) - reached) / shared || 0;
          return (
            <button
              key={key}
              className={`group-chip${picked.has(key) ? '' : ' group-chip-off'}`}
              aria-pressed={picked.has(key)}
              aria-label={playerName(player)}
              onClick={() => setPicked(flipped(key))}
            >
              <Swatch player={player} />
              {playerName(player)}
              <small className={change > 0 ? 'group-chip-up' : change < 0 ? 'group-chip-down' : undefined}>
                {change === 0 ? '±0' : `${change > 0 ? '+' : '−'}${percent(Math.abs(change))}`}
              </small>
            </button>
          );
        })}
      </div>
      <MemberCredit
        reached={reached / shared || 0}
        credit={picked.size > 0 ? shapleySum / shared || 0 : null}
        value={`v(S) = ${gain(reached, scale)} of ${gain(shared, scale)}`}
      />
    </section>
  );
}

// One example order of players joining, as a waterfall: each bar is what that player adds when it joins.
function Orders({ game, scale }: { game: ShapleyGame; scale: Scale }) {
  const [index, setIndex] = useState(0);
  const [chart, size] = useSize();
  const steps = game.orders[Math.min(index, game.orders.length - 1)] ?? [];
  if (!steps.length) return null;
  const slots = waterfallSlots(steps);
  const compact = size.width > 0 && size.width < 540;
  const width = compact ? Math.max(size.width, slots.length * 70) : 800;
  const height = compact ? 166 : 240;
  const top = 26;
  const bottom = 46;
  const lo = Math.min(game.empty_value, ...steps.map((s) => Math.min(s.before, s.after)));
  const hi = Math.max(game.full_value, ...steps.map((s) => Math.max(s.before, s.after)));
  const sy = (v: number) => top + (1 - (v - lo) / (hi - lo || 1)) * (height - top - bottom);
  const slot = width / slots.length;
  const bar = Math.min(64, slot * 0.55);
  const noun = Array.isArray(steps[0]!.player) ? 'routes' : 'islands';
  return (
    <section className="card attribution-orders">
      <div className="card-header">
        <div className="analysis-label">
          <h3>Marginal contributions</h3>
          <AnalysisInfo title="Marginal contributions">
            <p>
              Each π is one joining order. A bar is the extra improvement a player unlocks when it joins, {'v(S ∪ {i}) − v(S)'}, in {UNITS[scale]}.
              Consecutive zero-gain steps share one mark.
            </p>
            <p>
              The waterfall starts at the empty group’s gain: zero for islands, and for routes the best gain with no migration in the ancestry. These
              orders are examples; credit averages all orders, or a random sample in large games.
            </p>
          </AnalysisInfo>
        </div>
        {game.orders.length > 1 && (
          <Segmented
            className="card-header-end"
            label="Example order"
            value={String(index)}
            options={game.orders.map((_, i) => ({ key: String(i), label: <>π{i + 1}</> }))}
            onChange={(key) => setIndex(Number(key))}
          />
        )}
      </div>
      <div ref={chart} className="waterfall-scroll">
        <ScrollRegion label="Marginal contributions by step">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="waterfall"
            role="img"
            aria-label={`Order ${index + 1}, step by step`}
            style={compact ? vars({ '--waterfall-width': `${width}px` }) : undefined}
          >
            <line className="waterfall-base" x1={0} x2={width} y1={sy(lo)} y2={sy(lo)} />
            {slots.map((entry, i) => {
              const x = slot * (i + 0.5);
              const level = entry.kind === 'step' ? entry.step.after : entry.steps[0]!.after;
              const next = i < slots.length - 1 && (
                <line className="waterfall-link" x1={x + bar / 2} x2={slot * (i + 1.5) - bar / 2} y1={sy(level)} y2={sy(level)} />
              );
              if (entry.kind === 'zeros') {
                const single = entry.steps.length === 1;
                return (
                  <g key={i} className="waterfall-zeros">
                    <title>{entry.steps.map((step) => playerName(step.player)).join(', ')} added nothing</title>
                    {next}
                    <line x1={x - bar / 2} x2={x + bar / 2} y1={sy(level)} y2={sy(level)} />
                    <text className="waterfall-added" x={x} y={sy(level) - 8} textAnchor="middle">
                      +0
                    </text>
                    <text className="waterfall-name" x={x} y={height - bottom + 20} textAnchor="middle">
                      {single ? playerName(entry.steps[0]!.player) : `${entry.steps.length} ${noun}`}
                    </text>
                    <text className="waterfall-step" x={x} y={height - bottom + 36} textAnchor="middle">
                      {single ? `step ${entry.first}` : `steps ${entry.first}–${entry.last}`}
                    </text>
                  </g>
                );
              }
              const { step } = entry;
              const y = sy(Math.max(step.before, step.after));
              const added = step.after - step.before;
              return (
                <g key={i}>
                  {next}
                  <rect
                    x={x - bar / 2}
                    y={y}
                    width={bar}
                    height={Math.max(2, Math.abs(sy(step.after) - sy(step.before)))}
                    rx={4}
                    fill={playerColor(step.player)}
                  />
                  <text className="waterfall-added" x={x} y={y - 8} textAnchor="middle">
                    {added >= 0 ? '+' : '−'}
                    {credit(Math.abs(added))}
                  </text>
                  <text className="waterfall-name" x={x} y={height - bottom + 20} textAnchor="middle">
                    {playerName(step.player)}
                  </text>
                  <text className="waterfall-step" x={x} y={height - bottom + 36} textAnchor="middle">
                    step {entry.number}
                  </text>
                </g>
              );
            })}
          </svg>
        </ScrollRegion>
      </div>
    </section>
  );
}

function Attribution({ shapley, maximising, migrationEnabled }: { shapley: AttributionAnalysis; maximising: boolean; migrationEnabled: boolean }) {
  // The Migration tab links here with ?view=routes.
  const [view, setView] = useState<View>(() => (new URLSearchParams(window.location.search).get('view') === 'routes' ? 'routes' : 'islands'));
  const game = shapley[view];
  const migrationOff = view === 'routes' && !migrationEnabled;
  const calculationLabel = game.sampled_orders
    ? `Estimated from ${numberFormat.format(game.sampled_orders)} sampled orders`
    : `Exact, from all ${numberFormat.format(game.coalitions.length)} groups`;
  const scaleLabel = `Gains in ${UNITS[shapley.scale]}`;
  const wide = !game.coalitions.length;
  const change = (next: View) => {
    setView(next);
    window.history.replaceState(null, '', `${window.location.pathname}${next === 'routes' ? '?view=routes' : ''}`);
  };
  return (
    <>
      <div className="attribution-head">
        <Segmented
          label="Players"
          value={view}
          options={[
            { key: 'islands', label: 'Island' },
            { key: 'routes', label: 'Migration Route' },
          ]}
          onChange={change}
        />
        {!migrationOff && (
          <span className="muted">
            {calculationLabel} · {scaleLabel}
          </span>
        )}
      </div>
      {migrationOff ? (
        <EmptyState icon="migrationOff" title="Migration was off" />
      ) : (
        <>
          <Shared shapley={shapley} game={game} view={view} maximising={maximising} />
          {wide ? (
            <div className="attribution-wide">
              <Credit key={`credit-${view}`} game={game} view={view} wide />
            </div>
          ) : (
            <div className="attribution-grid">
              <Credit key={`credit-${view}`} game={game} view={view} />
              <Coalitions key={`coalitions-${view}`} game={game} scale={shapley.scale} />
            </div>
          )}
          <Orders key={`orders-${view}`} game={game} scale={shapley.scale} />
        </>
      )}
    </>
  );
}

export default function AttributionTab({ run, result }: { run: Run; result: ResultQuery }) {
  if (!result.data) return <NoResult run={run} result={result} />;
  const { attribution: shapley } = result.data.analyses;
  if (shapley.status === 'unavailable') return <EmptyState icon="alert" title="No attribution for this run" detail={shapley.detail} />;
  return <Attribution shapley={shapley} maximising={result.data.run.maximising} migrationEnabled={run.run_settings['migration.enabled']} />;
}
