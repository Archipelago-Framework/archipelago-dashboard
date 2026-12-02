import type { ReactNode } from 'react';

import { usePresets } from '@/api/queries.ts';
import Icon from '@/components/Icon.tsx';
import {
  CLUSTERING_STAGES,
  compactNumber,
  dateTime,
  duration,
  humanise,
  numberFormat,
  stageLabel,
  TOPOLOGIES,
  type ClusteringStage,
} from '@/format.ts';
import AnalysisInfo from '@/pages/run-workspace/AnalysisInfo.tsx';
import { ATTRACTORS_DISABLED, ATTRACTORS_NOT_RECORDED } from '@/pages/run-workspace/attractors/status.ts';
import { Sparkline } from '@/pages/run-workspace/charts/LineChart.tsx';
import { NoResult, type ResultQuery } from '@/pages/run-workspace/shared.tsx';
import type { Run, RunResult, StageDiagnostic } from '@/types.ts';

import Budget from './Budget.tsx';

import './details.css';

const significant = new Intl.NumberFormat('en', { maximumSignificantDigits: 3 });

type Row = { label: string; value: ReactNode; off?: string };

const count = (n: number, noun: string) => `${numberFormat.format(n)} ${noun}${n === 1 ? '' : 's'}`;

function Settings({ title, note, rows }: { title: string; note?: string; rows: Row[] }) {
  return (
    <section className="card settings-card">
      <div className="card-header card-heading">
        <h3>{title}</h3>
        {note && <span className="muted">{note}</span>}
      </div>
      <dl className="settings-list">
        {rows.map((row) => (
          <div key={row.label} className={row.off ? 'settings-row-off' : undefined} title={row.off}>
            <dt>{row.label}</dt>
            <dd>{row.off ? '—' : row.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

// The settings shown by name above; any other setting the runner reported is listed after them.
const KNOWN_SETTINGS = new Set<string>([
  'num_islands',
  'evaluation_budget',
  'target_generations',
  'termination.stagnation_generations',
  'migration.enabled',
  'migration.topology',
  'migration.interval',
  'migration.num_migrants',
  'seed',
]);

function searchRows(run: Run, result: RunResult | undefined): Row[] {
  const settings = run.run_settings;
  const migrationOff = settings['migration.enabled'] ? undefined : 'Not used: migration is off';
  const stagnation = settings['termination.stagnation_generations'] ?? result?.run.stagnation_generations;
  const rows: Row[] = [
    { label: 'Preset', value: <span className="monospace">{run.preset}</span> },
    { label: 'Islands', value: settings.num_islands },
    { label: 'Evaluation budget', value: numberFormat.format(settings.evaluation_budget) },
    { label: 'Target', value: count(settings.target_generations, 'generation') },
    ...(stagnation == null
      ? []
      : [
          {
            label: 'Stagnation limit',
            value: count(stagnation, 'generation'),
            off: stagnation === 0 ? 'Off: islands ran until their budget was spent' : undefined,
          },
        ]),
    {
      label: 'Migration topology',
      value: TOPOLOGIES[settings['migration.topology']] ?? settings['migration.topology'],
      off: migrationOff,
    },
    {
      label: 'Migration schedule',
      value: `${count(settings['migration.num_migrants'], 'migrant')} every ${count(settings['migration.interval'], 'generation')}`,
      off: migrationOff,
    },
    { label: 'Runner seed', value: settings.seed ?? 'Random' },
  ];
  // The backend stores every setting the runner reported, so ones the dashboard has no label for still show.
  for (const [key, value] of Object.entries(settings))
    if (!KNOWN_SETTINGS.has(key)) rows.push({ label: humanise(key), value: typeof value === 'boolean' ? (value ? 'On' : 'Off') : String(value) });
  rows.push({ label: 'Updates', value: run.stream ? 'Stream' : 'After Run' });
  return rows;
}

function attractorRows(run: Run, result: RunResult): Row[] {
  const analysis = result.explainability.attractors;
  const unavailable = analysis?.status === 'unavailable' ? analysis.detail : undefined;
  // A finished run's metadata can contain defaults even when its stored result predates attractor analysis.
  if (!analysis || unavailable === ATTRACTORS_NOT_RECORDED) return [];
  if (unavailable === ATTRACTORS_DISABLED) return [{ label: 'Attractors', value: 'Off' }];

  const settings = analysis.status === 'ready' ? analysis.settings : run.clustering.attractors;
  if (!settings) return [];
  if (!settings.enabled) return [{ label: 'Attractors', value: 'Off' }];
  return [
    { label: 'Attractors', value: 'On' },
    { label: 'Minimum stall gap', value: count(settings.min_stall_evaluations, 'evaluation') },
    { label: 'Coordinate precision', value: settings.coordinate_epsilon },
  ];
}

function clusteringRows(run: Run, result: RunResult | undefined): Row[] {
  const config = run.clustering;
  const resolved = result?.clustering.resolved;
  // Once there is a result, its stage list is what actually ran.
  const ran = (stage: ClusteringStage) => (result ? result.clustering.stages.includes(stage) : config[stage]);
  const used = CLUSTERING_STAGES.filter(({ key }) => ran(key));
  const notUsed = (stage: ClusteringStage) => (ran(stage) ? undefined : `Not used: ${stageLabel(stage)} was off`);
  // A null distance is picked automatically from the data; the result says which value was used.
  const distance = (value: number | null, picked: number | null | undefined, unit = '') =>
    value !== null ? (
      `${significant.format(value)}${unit}`
    ) : (
      <>
        <span className="muted">Auto</span>
        {picked != null && ` → ${significant.format(picked)}${unit}`}
      </>
    );
  return [
    { label: 'Stages', value: used.length ? used.map(({ label }) => label).join(' → ') : 'None' },
    { label: 'Detail', value: config.detail.toFixed(1) },
    { label: 'LSH hashes', value: config.lsh_hashes, off: notUsed('lsh') },
    { label: 'BIRCH threshold', value: distance(config.birch_threshold, resolved?.birch_threshold), off: notUsed('birch') },
    { label: 'DenStream epsilon', value: distance(config.denstream_epsilon, resolved?.denstream_epsilon), off: notUsed('denstream') },
    { label: 'DenStream half-life', value: distance(config.denstream_half_life, resolved?.denstream_half_life, ' s'), off: notUsed('denstream') },
    { label: 'DenStream μ', value: config.denstream_mu, off: notUsed('denstream') },
    { label: 'DenStream β', value: config.denstream_beta, off: notUsed('denstream') },
    { label: 'Clustering seed', value: config.seed },
  ];
}

const clusteringDuration = (seconds: number) => (seconds >= 60 ? duration(seconds * 1000) : `${seconds.toFixed(1)} s`);

function Timing({ run, result }: { run: Run; result: RunResult | undefined }) {
  const created = Date.parse(run.created_at);
  const started = run.started_at ? Date.parse(run.started_at) : null;
  const finished = run.finished_at ? Date.parse(run.finished_at) : null;
  const items: [string, string, string?][] = [
    ['Created', dateTime(run.created_at)],
    ['Waited for a runner', started !== null ? duration(started - created) : run.status === 'queued' ? 'Still waiting' : '—'],
    [
      'Elapsed time',
      started !== null && finished !== null ? duration(finished - started) : started !== null ? 'Still running' : '—',
      'Start to finish, including clustering',
    ],
    [
      'Clustering time',
      result ? clusteringDuration(result.clustering.elapsed_seconds) : '—',
      'Time spent clustering, which overlaps the run when it streams',
    ],
  ];
  return (
    <section className="card stat-strip stat-strip-compact">
      {items.map(([label, value, hint]) => (
        <div key={label} title={hint}>
          <span className="muted">{label}</span>
          <strong>{value}</strong>
        </div>
      ))}
    </section>
  );
}

// Stage values the pipeline shows elsewhere (settings, flow totals) or that only matter inside the stage.
const SHOWN_ELSEWHERE = new Set([
  'family',
  'threshold',
  'threshold_checkpoints',
  'epsilon',
  'epsilon_checkpoints',
  'half_life',
  'bucket_width',
  'prune_period',
  'time_span',
  'rows_hashed',
  'rows_clustered',
  'input_points',
  'clusters_after',
]);

function stageTag(stage: string, diagnostics: Record<string, StageDiagnostic>): string | null {
  if (stage === 'lsh') return typeof diagnostics.family === 'string' ? diagnostics.family : null;
  if (stage !== 'birch' && stage !== 'denstream') return null;

  const [key, symbol] = stage === 'birch' ? ['threshold', 'θ'] : ['epsilon', 'ε'];
  const checkpoints = diagnostics[`${key}_checkpoints`];
  const value = diagnostics[key];
  const final = typeof value === 'number' ? value : Array.isArray(checkpoints) ? checkpoints.at(-1) : undefined;
  if (final === undefined) return null;

  const first = Array.isArray(checkpoints) && checkpoints.length > 1 ? `${significant.format(checkpoints[0]!)} → ` : '';
  return `${symbol} ${first}${significant.format(final)}`;
}

function Stage({ stage, diagnostics }: { stage: string; diagnostics: Record<string, StageDiagnostic> }) {
  const tag = stageTag(stage, diagnostics);
  const out = diagnostics.clusters_after;
  const counts = Object.entries(diagnostics).filter(
    (entry): entry is [string, number] => typeof entry[1] === 'number' && !SHOWN_ELSEWHERE.has(entry[0])
  );
  const trends = Object.entries(diagnostics).filter(
    (entry): entry is [string, number[]] => Array.isArray(entry[1]) && entry[1].length > 1 && !SHOWN_ELSEWHERE.has(entry[0])
  );
  return (
    <div className="flow-stage">
      <h4>
        {stageLabel(stage) ?? stage.toUpperCase()}
        {tag && <span className="tag">{tag}</span>}
      </h4>
      {typeof out === 'number' && (
        <p className="stage-out">
          <strong>{numberFormat.format(out)}</strong> clusters out
        </p>
      )}
      <dl className="key-value-list">
        {counts.map(([key, value]) => (
          <div key={key}>
            <dt>{humanise(key)}</dt>
            <dd>{Number.isInteger(value) ? numberFormat.format(value) : significant.format(value)}</dd>
          </div>
        ))}
      </dl>
      {trends.map(([key, values]) => (
        <div key={key} className="stage-trend">
          <span className="muted">
            {humanise(key)} · {significant.format(values[0]!)} → {significant.format(values.at(-1)!)}
          </span>
          <Sparkline values={values} color="var(--ink-2)" label={`${humanise(key)} per checkpoint`} />
        </div>
      ))}
    </div>
  );
}

function Pipeline({ result }: { result: RunResult }) {
  const { counts, stages, diagnostics } = result.clustering;
  return (
    <>
      <h2 className="section-title">Clustering pipeline</h2>
      <section className="card flow">
        <div className="flow-inner">
          <div className="flow-end">
            <strong>{compactNumber.format(counts.evaluations)}</strong>
            <span className="muted">evaluations</span>
          </div>
          {stages.map((stage) => (
            <div key={stage} className="flow-step">
              <span className="flow-arrow">
                <Icon name="arrowR" />
              </span>
              <Stage stage={stage} diagnostics={diagnostics[stage] ?? {}} />
            </div>
          ))}
          <div className="flow-step">
            <span className="flow-arrow">
              <Icon name="arrowR" />
            </span>
            <div className="flow-end">
              <strong>{numberFormat.format(counts.nodes)}</strong>
              <span className="muted">search clusters</span>
              {counts.faded_nodes !== null && <span className="muted">{numberFormat.format(counts.faded_nodes)} faded</span>}
            </div>
          </div>
        </div>
      </section>
    </>
  );
}

function Quality({ run, result }: { run: Run; result: RunResult }) {
  const { layout, graph, clustering, malformed_rows: malformed, warnings } = result;
  const shapley = result.explainability.shapley;
  const attractors = attractorRows(run, result);
  const clean = malformed === 0 && warnings.length === 0;
  const issues = warnings.length + (malformed ? 1 : 0);
  return (
    <>
      <h2 id="layout-and-data-quality" className="section-title">
        Layout and data quality
      </h2>
      <div
        className={`quality-grid${attractors.length ? ' quality-grid-with-attractors' : ''}`}
        role="group"
        aria-labelledby="layout-and-data-quality"
      >
        <section className="card">
          <div className="card-header">
            <div className="analysis-label">
              <h3>Layout</h3>
              <AnalysisInfo title="Network layout">
                <p>
                  Genomes are projected onto a few axes, with PCA or landmark MDS depending on the genome encoding. Landmark MDS fits a sample of
                  genomes and projects the rest onto the same axes.
                </p>
                <p>
                  2D and 3D are the variance explained by the first two or three axes. Each cluster sits at the mean of its members’ positions.
                  Projection and axis scaling make distances on the map approximate.
                </p>
              </AnalysisInfo>
            </div>
            <span className="tag card-header-end">{layout.method.toUpperCase()}</span>
          </div>
          {(
            [
              ['Variance kept in 2D', layout.variance_kept_2d],
              ['Variance kept in 3D', layout.variance_kept_3d],
            ] as const
          ).map(([label, share]) => (
            <div key={label} className="meter-row">
              <div>
                <span className="ink-2">{label}</span>
                <strong>{(share * 100).toFixed(1)}%</strong>
              </div>
              <div className="quality-meter">
                <i style={{ width: `${share * 100}%` }} />
              </div>
            </div>
          ))}
        </section>
        <section className="card">
          <div className="card-header">
            <h3>Graph</h3>
          </div>
          <dl className="key-value-list">
            <div>
              <dt>Search clusters</dt>
              <dd>{numberFormat.format(clustering.counts.nodes)}</dd>
            </div>
            <div>
              <dt>Search paths</dt>
              <dd>{numberFormat.format(graph.edges.id.length)}</dd>
            </div>
            <div>
              <dt>Migration links</dt>
              <dd>{numberFormat.format(graph.migrations.id.length)}</dd>
            </div>
            <div title="Mean number of islands that visited each cluster">
              <dt>Islands per cluster</dt>
              <dd>{graph.overlap.toFixed(2)}</dd>
            </div>
          </dl>
        </section>
        <section className="card">
          <div className="card-header">
            <h3>Data quality</h3>
            <span className="run-status-pill">
              <span className={`dot ${clean ? 'done' : 'warning'}`} />
              {clean ? 'Clean' : issues === 1 ? '1 issue' : `${issues} issues`}
            </span>
          </div>
          <dl className="key-value-list">
            <div>
              <dt>Rows clustered</dt>
              <dd>{numberFormat.format(clustering.counts.rows_clustered)}</dd>
            </div>
            <div>
              <dt>Malformed rows</dt>
              <dd>{numberFormat.format(malformed)}</dd>
            </div>
            <div>
              <dt>Warnings</dt>
              <dd>{numberFormat.format(warnings.length)}</dd>
            </div>
            <div title={shapley.status === 'unavailable' ? shapley.detail : 'Evaluations whose whole ancestry was logged'}>
              <dt>Ancestry coverage</dt>
              <dd>
                {shapley.status === 'ready' && shapley.coverage.evaluations
                  ? `${((100 * shapley.coverage.supported) / shapley.coverage.evaluations).toFixed(1)}%`
                  : '—'}
              </dd>
            </div>
          </dl>
          {warnings.length > 0 && (
            <ul className="quality-warnings">
              {warnings.map((warning, i) => (
                <li key={i}>{warning}</li>
              ))}
            </ul>
          )}
        </section>
        {attractors.length > 0 && (
          <section className="card">
            <div className="card-header">
              <h3>Attractor settings</h3>
            </div>
            <dl className="key-value-list">
              {attractors.map(({ label, value }) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}
      </div>
    </>
  );
}

export default function DetailsTab({ run, result }: { run: Run; result: ResultQuery }) {
  const presets = usePresets();
  const description = presets.data?.presets.find((preset) => preset.preset === run.preset)?.description;
  return (
    <>
      <Timing run={run} result={result.data} />
      {result.data && <Budget run={run} result={result.data} />}
      <div className="settings-grid">
        <Settings title="Search settings" note={description} rows={searchRows(run, result.data)} />
        <Settings title="Clustering settings" rows={clusteringRows(run, result.data)} />
      </div>
      {result.data ? (
        <>
          <Pipeline result={result.data} />
          <Quality run={run} result={result.data} />
        </>
      ) : (
        // Settings stand on their own; only a done run's result is worth waiting for here.
        run.status === 'done' && (
          <div className="details-pending">
            <NoResult run={run} result={result} />
          </div>
        )
      )}
    </>
  );
}
