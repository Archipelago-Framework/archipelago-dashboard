import { useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';

import { islandColor } from '@/colors.ts';
import Icon from '@/components/Icon.tsx';
import Segmented from '@/components/Segmented.tsx';
import { compactNumber, fitness, numberFormat } from '@/format.ts';
import AnalysisInfo from '@/pages/run-workspace/AnalysisInfo.tsx';
import LineChart from '@/pages/run-workspace/charts/LineChart.tsx';
import { historyByIsland } from '@/pages/run-workspace/history.ts';
import { EmptyState, IslandSwatch, NoResult, type ResultQuery } from '@/pages/run-workspace/shared.tsx';
import { usePhoneLayout } from '@/responsive.ts';
import type { IslandEnd, Run } from '@/types.ts';

import { convergenceVerdict, describeDiversity, diversitySample, meanSpread, pointAt } from './convergence.ts';
import { type ConvergenceData, LiveMark, type LiveView, useLiveConvergence } from './live.tsx';

import './convergence.css';

type Metric = 'bestSoFar' | 'best' | 'mean' | 'diversity';
type Axis = 'evaluations' | 'generation';

const METRICS: { key: Metric; label: string; axis: string }[] = [
  { key: 'bestSoFar', label: 'Best so far', axis: 'Best fitness so far' },
  { key: 'best', label: 'Generation best', axis: "Generation's best fitness" },
  { key: 'mean', label: 'Mean fitness', axis: 'Mean fitness' },
  { key: 'diversity', label: 'Diversity', axis: 'Diversity' },
];
const CONVERGENCE_THRESHOLDS = [
  { label: '99%', share: 0.99, remainingShare: 0.01 },
  { label: '99.9%', share: 0.999, remainingShare: 0.001 },
];

const lastOf = (values: (number | null)[]) => values.filter((value) => value !== null).at(-1) ?? null;

const afterFormat = new Intl.NumberFormat('en', { style: 'percent', maximumFractionDigits: 2 });
const percentAfter = (share: number) => (share > 0 && share < 0.0001 ? '<0.01%' : afterFormat.format(share));

// A running island is flagged once its time without improving reaches this share of the stagnation limit.
const NEAR_LIMIT = 0.75;

const formatDiversity = (value: number | null) => (value === null ? '—' : value.toFixed(3));

// Generations the island went without improving before it stopped, from the runner; while it runs, so far.
function WithoutImprovement({ end, limit, running }: { end: IslandEnd | null; limit: number; running?: number }) {
  if (!end && running !== undefined) {
    const near = limit > 0 && running >= limit * NEAR_LIMIT;
    return (
      <>
        {running} {limit > 0 && <span className="muted">/ {numberFormat.format(limit)}</span>} generations
        {near && (
          <span className="stagnation-flag" title={`Stops after ${numberFormat.format(limit)} generations without improving`}>
            Stagnating
          </span>
        )}
      </>
    );
  }
  const since = end?.since_improvement ?? null;
  const stagnated = end?.reason === 'stagnation';
  return (
    <>
      {since === null || !end ? (
        '—'
      ) : (
        <>
          {since} generations
          {end.generations > 0 && <span className="muted"> ({Math.round((since / end.generations) * 100)}%)</span>}
        </>
      )}
      {stagnated && (
        <span className="stagnation-flag" title={limit > 0 ? `Stagnation limit: ${numberFormat.format(limit)} generations` : undefined}>
          Stagnated
        </span>
      )}
    </>
  );
}

type StagnationControl = {
  showStagnationMarkers: boolean;
  onToggleStagnationMarkers: () => void;
};

function useShortIslands(controls: RefObject<HTMLDivElement | null>) {
  const [short, setShort] = useState(false);
  useLayoutEffect(() => {
    const element = controls.current;
    if (!element) return;
    const measure = () => {
      // Short chips are also padded tighter, so they are measured in their full style or the answer would flip back.
      const wasShort = element.classList.contains('convergence-controls-short');
      element.classList.remove('convergence-controls-short');
      const metrics = element.querySelector('.segmented-control')?.getBoundingClientRect().width ?? 0;
      const islands = fullWidth(element.querySelector<HTMLElement>('.island-toggles'));
      if (wasShort) element.classList.add('convergence-controls-short');
      setShort(metrics + 10 + islands > element.clientWidth);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [controls]);
  return short;
}

function fullWidth(row: HTMLElement | null) {
  if (!row) return 0;
  const words = [...row.querySelectorAll<HTMLElement>('.island-toggle-word')];
  for (const word of words) word.style.display = 'inline';
  row.style.width = 'max-content';
  const width = row.getBoundingClientRect().width;
  row.style.removeProperty('width');
  for (const word of words) word.style.removeProperty('display');
  return width;
}

// live, a streamed run's status and generations without improving per island, marks its progress standing in for the result.
function Convergence({
  result,
  live: stream,
  showStagnationMarkers,
  onToggleStagnationMarkers,
}: { result: ConvergenceData; live?: LiveView } & StagnationControl) {
  const live = stream !== undefined;
  const liveSince = stream?.since;

  const phone = usePhoneLayout();
  const maximising = result.run.maximising;
  const histories = useMemo(() => historyByIsland(result.history), [result]);
  const islands = useMemo(() => new Map(result.islands.map((island) => [island.island, island])), [result]);
  const runBest = result.run.best_island;
  const best = runBest === null ? null : (islands.get(runBest)?.best ?? null);
  const diversityName = describeDiversity(result.history);
  const sample = diversitySample(result.history);
  const stagnationLimit = result.run.stagnation_generations ?? 0;
  const stagnatedIslands = useMemo(
    () => new Set(result.islands.filter(({ end }) => end?.reason === 'stagnation').map(({ island }) => island)),
    [result.islands]
  );

  const [metric, setMetric] = useState<Metric>('bestSoFar');
  const [bandOn, setBandOn] = useState(false);
  const [axisChoice, setAxis] = useState<Axis>('evaluations');
  // Log suits minimising runs, whose best values often close in on zero over several orders of magnitude.
  const [logChoice, setLog] = useState(!maximising);
  const [hidden, setHidden] = useState<ReadonlySet<number>>(new Set());
  const controls = useRef<HTMLDivElement>(null);
  const shortIslands = useShortIslands(controls);
  const [highlight, setHighlight] = useState<number | null>(null);
  const hasEvaluations = histories.every((history) => history.evaluations.every((value) => value !== null));
  const axis = hasEvaluations ? axisChoice : 'generation';
  const canLog = histories.every((history) => history[metric].every((value) => value === null || value > 0));
  const log = logChoice && canLog;
  const isFitness = metric !== 'diversity';

  // The worker measures the improvement on one fixed scale, so the verdict does not follow the scale picker.
  const progress = useMemo(() => {
    const points = CONVERGENCE_THRESHOLDS.flatMap(({ label, share, remainingShare }) => {
      const point = pointAt(result.analyses.convergence, share, axis);
      return point ? [{ x: point.x, island: point.island, value: point.fitness, after: point.after, label, remainingShare }] : [];
    });
    // When both thresholds land on the same point, it is shown once with both labels and judged by the stricter one.
    return points.flatMap((point, i) => {
      if (points[i + 1]?.x === point.x) return [];
      const labels = points.filter((other) => other.x === point.x).map((other) => other.label);
      return [{ ...point, label: labels.join(' · '), words: labels.join(' and ') }];
    });
  }, [result.analyses.convergence, axis]);
  const { converged, spedUpAfter, stillImproving } = convergenceVerdict(progress);
  const unit = axis === 'generation' ? 'generations' : 'evaluations';

  const series = useMemo(
    () =>
      histories
        .filter((history) => !hidden.has(history.island))
        .map((history) => ({
          key: history.island,
          label: `Island ${history.island}`,
          color: islandColor(history.island),
          xs: axis === 'generation' ? history.generation : (history.evaluations as number[]),
          ys: history[metric],
          endCross: stagnatedIslands.has(history.island) && history[metric].some((value) => value !== null),
          ...(metric === 'mean' ? meanSpread(history.mean, history.std, bandOn) : {}),
        })),
    [histories, hidden, axis, metric, stagnatedIslands, bandOn]
  );

  const toggle = (island: number) =>
    setHidden((prev) => {
      const next = new Set(prev);
      if (next.has(island)) next.delete(island);
      else if (next.size < histories.length - 1) next.add(island);
      return next;
    });

  if (!histories.length) return <EmptyState icon="alert" title="No generation statistics" />;

  const bestX = best && (axis === 'generation' ? best.generation : best.evaluations);
  const marker = metric === 'bestSoFar' && best && bestX != null && !hidden.has(runBest!) ? { x: bestX, y: best.fitness } : null;
  const tiedForBest = best ? result.islands.filter((other) => other.best?.fitness === best.fitness).length : 0;
  const { label: metricLabel, axis: yTitle } = METRICS.find((m) => m.key === metric)!;

  const islandRows = histories.map(({ island, mean, diversity }) => {
    const own = islands.get(island)?.best;
    return {
      island,
      label: (
        <span className="island-cell">
          <IslandSwatch island={island} />
          Island {island}
          {best && runBest === island && (
            <span
              className="best-badge"
              title={tiedForBest > 1 ? `${tiedForBest} islands ended on the run's best value; this one reached it first.` : undefined}
            >
              Run best
            </span>
          )}
        </span>
      ),
      best: fitness(own?.fitness ?? null),
      details: [
        {
          name: 'Last improved',
          value: own ? (
            <>
              Generation {own.generation}
              {own.evaluations !== null && <span className="muted"> · {compactNumber.format(own.evaluations)} evals</span>}
            </>
          ) : (
            '—'
          ),
        },
        {
          name: 'Without improvement',
          value: <WithoutImprovement end={islands.get(island)?.end ?? null} limit={stagnationLimit} running={liveSince?.get(island)} />,
        },
        { name: live ? 'Latest mean' : 'Final mean', value: fitness(lastOf(mean)) },
        { name: live ? 'Latest diversity' : 'Final diversity', value: formatDiversity(lastOf(diversity)) },
      ],
    };
  });
  const info = (className?: string) =>
    progress.length > 0 && (
      <AnalysisInfo title="Estimated convergence" className={className}>
        <p>The marker is the first logged point where the run reached 99% or 99.9% of its gain, from the best starting value to the run best.</p>
        <p>
          It counts only if the run had slowed right down by then: gain left (%) ≤ 0.1 × work left (%). Work left is the share of all islands’
          evaluations or generations, on the selected X axis, still to come after that point.
        </p>
        <p>When minimising and every best-so-far value is positive, gain is measured on a log₁₀ scale.</p>
      </AnalysisInfo>
    );
  return (
    <>
      <div ref={controls} className={`convergence-controls${shortIslands ? ' convergence-controls-short' : ''}`}>
        <Segmented label="Metric" value={metric} options={METRICS} onChange={setMetric} />
        {stream && <LiveMark connection={stream.connection} updatedAt={stream.updatedAt} />}
        <div className="island-toggles" role="group" aria-label="Islands">
          {histories.map(({ island }) => (
            <button
              key={island}
              className={`island-toggle${hidden.has(island) ? ' island-toggle-off' : ''}`}
              aria-pressed={!hidden.has(island)}
              onClick={() => toggle(island)}
              onPointerEnter={() => !hidden.has(island) && setHighlight(island)}
              onPointerLeave={() => setHighlight(null)}
              aria-label={`Island ${island}`}
            >
              <IslandSwatch island={island} />
              <span>
                <span className="island-toggle-word">Island </span>
                {island}
              </span>
            </button>
          ))}
        </div>
      </div>

      <div className="card chart-card">
        <div className="card-header">
          <div className={phone ? `card-heading convergence-heading${isFitness ? '' : ' convergence-heading-long'}` : 'card-heading'}>
            <h3>{metricLabel}</h3>
            <span className="muted">
              {isFitness
                ? maximising
                  ? 'Higher is better'
                  : 'Lower is better'
                : `${diversityName ?? 'As the runner measures it'}${sample ? ` (${sample})` : ''} · higher means a more varied population`}
            </span>
            {phone && info('card-header-end')}
          </div>
          <div className="chart-pickers">
            <div className="analysis-actions">
              {!phone && info()}
              <Segmented
                label="Scale"
                value={log ? 'log' : 'linear'}
                options={[
                  { key: 'linear', label: 'Linear' },
                  {
                    key: 'log',
                    label: 'Log',
                    disabled: canLog ? undefined : `${metricLabel} has values at or below zero, which a log scale cannot show.`,
                  },
                ]}
                onChange={(value) => setLog(value === 'log')}
              />
            </div>
            <Segmented
              label="X axis"
              value={axis}
              options={[
                { key: 'evaluations', label: 'Evaluations', disabled: hasEvaluations ? undefined : 'This run did not log evaluation counts.' },
                { key: 'generation', label: 'Generations' },
              ]}
              onChange={setAxis}
            />
            {(metric === 'mean' || stagnatedIslands.size > 0) && (
              <div className="chart-switches">
                {metric === 'mean' && (
                  <button className="stagnation-switch" type="button" role="switch" aria-checked={bandOn} onClick={() => setBandOn(!bandOn)}>
                    Spread
                    <span className="stagnation-switch-track" aria-hidden="true" />
                  </button>
                )}
                {stagnatedIslands.size > 0 && (
                  <button
                    className="stagnation-switch"
                    type="button"
                    role="switch"
                    aria-checked={showStagnationMarkers}
                    onClick={onToggleStagnationMarkers}
                  >
                    Stagnation
                    <span className="stagnation-switch-track" aria-hidden="true" />
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
        <LineChart
          label={`${metricLabel} per island by ${axis}`}
          series={series}
          height={360}
          scrollMinWidth={640}
          log={log}
          xTitle={axis === 'generation' ? 'Generation' : 'Evaluations (per island)'}
          yTitle={yTitle}
          hoverTitle={(x) => (axis === 'generation' ? `Generation ${x}` : `${numberFormat.format(x)} evaluations`)}
          formatY={isFitness ? fitness : formatDiversity}
          better={isFitness && !maximising ? 'lower' : 'higher'}
          highlight={highlight}
          marker={marker}
          showEndCrosses={showStagnationMarkers}
          shades={converged.map((point) => ({
            x: point.x,
            label: point.label,
            note: `${percentAfter(point.after)} of ${unit} came after ${point.words}`,
          }))}
          rings={metric === 'bestSoFar' ? converged.filter((point) => !hidden.has(point.island)).map(({ x, value }) => ({ x, y: value })) : undefined}
          replayKey={`${metric}-${axis}-${log}`}
        />
        <div className="chart-keys">
          {marker && (
            <span className="chart-key">
              <span className="chart-key-marker" aria-hidden="true" />
              Where the run&apos;s best was first reached
            </span>
          )}
          {converged.length > 0 && (
            <span
              className="chart-key"
              title={
                result.analyses.convergence.status === 'ready' && result.analyses.convergence.scale === 'log'
                  ? 'Counted in orders of magnitude, from the best starting value to the run best'
                  : 'Counted in fitness, from the best starting value to the run best'
              }
            >
              <span className="chart-key-ring" aria-hidden="true" />
              <span>Estimated convergence: {converged.map((point) => point.words).join(' and ')} of the run’s improvement</span>
            </span>
          )}
          {showStagnationMarkers && series.some((line) => line.endCross) && (
            <span className="chart-key chart-key-stagnation">
              <Icon name="x" size={11} stroke={2.5} />
              Island stopped at the stagnation limit
            </span>
          )}
          {spedUpAfter && (
            <span className="chart-key">
              <Icon name="trend" size={12} />
              Improvement rate rose past {spedUpAfter.words}, too much to count as convergence there
            </span>
          )}
          {stillImproving && (
            <span className="chart-key">
              <Icon name="trend" size={12} />
              {converged.length ? `Not converged to ${stillImproving.words}` : 'No estimated convergence'}: the run was still improving at the end
            </span>
          )}
          {metric === 'mean' && bandOn && (
            <span className="chart-key">
              <span className="chart-key-band" aria-hidden="true" />
              Band around each line: the island’s mean fitness ± one standard deviation across its population
            </span>
          )}
        </div>
      </div>

      {phone ? (
        <section className="card island-results" aria-label="Island results">
          <div className="island-results-heading">
            <h3>Island results</h3>
            <span>{live ? 'Best so far' : 'Final best'}</span>
          </div>
          {islandRows.map((row) => (
            <details key={row.island}>
              <summary>
                {row.label}
                <strong>{row.best}</strong>
                <Icon name="chevD" size={14} />
              </summary>
              <dl className="key-value-list">
                {row.details.map(({ name, value }) => (
                  <div key={name}>
                    <dt>{name}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
            </details>
          ))}
        </section>
      ) : (
        <div className="card table-card islands-table slim-scrollbar" role="region" aria-label="Island results" tabIndex={0}>
          <table className="table">
            <thead>
              <tr>
                <th>Island</th>
                <th className="align-right">{live ? 'Best so far' : 'Final best'}</th>
                {islandRows[0]?.details.map(({ name }) => (
                  <th className="align-right" key={name}>
                    {name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {islandRows.map((row) => (
                <tr
                  key={row.island}
                  className={highlight === row.island ? 'island-row-highlighted' : undefined}
                  onPointerEnter={() => !hidden.has(row.island) && setHighlight(row.island)}
                  onPointerLeave={() => setHighlight(null)}
                >
                  <td>{row.label}</td>
                  <td className="align-right">{row.best}</td>
                  {row.details.map(({ name, value }) => (
                    <td className="align-right" key={name}>
                      {value}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

export default function ConvergenceTab({ run, result, ...stagnationControl }: { run: Run; result: ResultQuery } & StagnationControl) {
  const live = useLiveConvergence(run, result);
  if (result.data) return <Convergence result={result.data} {...stagnationControl} />;
  if (live === 'waiting') return <EmptyState icon="spinner" title="Waiting for live data" />;
  if (live) return <Convergence result={live.data} live={live} {...stagnationControl} />;
  return <NoResult run={run} result={result} />;
}
