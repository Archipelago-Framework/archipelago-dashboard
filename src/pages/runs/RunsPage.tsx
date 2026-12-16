import { useEffect, useRef, useState, type ReactNode } from 'react';

import { useRuns } from '@/api/queries.ts';
import { FAILED_IN } from '@/api/runs.ts';
import Icon from '@/components/Icon.tsx';
import Link from '@/components/Link.tsx';
import { useOwnNewRunButton } from '@/components/NewRunFab.tsx';
import Segmented from '@/components/Segmented.tsx';
import Unavailable from '@/components/Unavailable.tsx';
import { useNow } from '@/clock.ts';
import { CLUSTERING_STAGES, compactNumber, duration, presetParts } from '@/format.ts';
import { useCompactLayout } from '@/responsive.ts';
import { navigate, newRunHref, runHref } from '@/route.ts';
import type { Run, RunStatusName } from '@/types.ts';

import './runs.css';

type StatusFilter = 'all' | RunStatusName;

const STATUS_FILTERS: StatusFilter[] = ['all', 'queued', 'running', 'clustering', 'analysing', 'done', 'failed', 'cancelled'];

const matches = (run: Run, q: string) => [run.run_name, run.run_id, run.preset].some((field) => field.toLowerCase().includes(q));

// Done runs show their final time; started but unfinished ones count up, and failed or cancelled ones show how long they lasted.
function useRunDuration(run: Run) {
  const counting = run.search_started_at !== null && run.run_ended_at === null;
  const now = useNow(counting);

  const start = run.search_started_at ? Date.parse(run.search_started_at) : null;
  const end = run.run_ended_at ? Date.parse(run.run_ended_at) : counting ? now : null;
  return start !== null && end !== null ? duration(end - start) : null;
}

function RunRow({ run }: { run: Run }) {
  const { algorithm, problem } = presetParts(run.preset);
  const elapsed = useRunDuration(run);
  return (
    <tr className="run-row-link" onClick={(event) => !(event.target as Element).closest('a') && navigate(runHref(run.run_id))}>
      <td>
        <span className="status-cell" title={run.error ? `${FAILED_IN[run.error.phase]}. ${run.error.message}` : undefined}>
          <span className={`dot ${run.status}`} />
          <span className="status">{run.status}</span>
        </span>
      </td>
      <td className="run-row-name">
        <div className="run-cell">
          <Link href={runHref(run.run_id)} title={run.run_name}>
            {run.run_name}
          </Link>
          <span className="monospace muted" title={run.run_id}>
            {run.run_id}
          </span>
        </div>
      </td>
      <td className="ink-2 preset-part">{algorithm}</td>
      <td className="ink-2 preset-part">{problem}</td>
      <td className="align-right">{run.run_settings.num_islands}</td>
      <td className="align-right">{compactNumber.format(run.run_settings.evaluation_budget)}</td>
      <td>
        <span className="run-list-mode" title={run.stream ? 'Stream' : 'After Run'}>
          <Icon name={run.stream ? 'radio' : 'clock'} size={14} />
          <span className="run-list-mode-label">{run.stream ? 'Stream' : 'After Run'}</span>
        </span>
      </td>
      <td>
        <div className="run-list-stages">
          {CLUSTERING_STAGES.map(({ key, label }) => (
            <span
              key={key}
              className={`run-list-stage${run.clustering[key] ? '' : ' run-list-stage-off'}`}
              title={run.clustering[key] ? undefined : 'Not used'}
            >
              {label}
            </span>
          ))}
        </div>
      </td>
      <td className={`align-right run-duration ${run.status === 'done' ? 'ink-2' : 'muted'}`}>{elapsed ?? '—'}</td>
      <td className="align-right muted">
        <Icon name="chevR" size={15} />
      </td>
    </tr>
  );
}

function RunCard({ run }: { run: Run }) {
  const { algorithm, problem } = presetParts(run.preset);
  const elapsed = useRunDuration(run);
  return (
    <li>
      <Link className="run-list-card" href={runHref(run.run_id)}>
        <span className="run-list-card-meta">
          <span>{[algorithm, problem.replaceAll('_', ' ')].filter(Boolean).join(' · ')}</span>
          <span className="run-list-status">
            <i className={`dot ${run.status}`} />
            <span className="status">{run.status}</span>
          </span>
        </span>
        <span className="run-list-card-name">
          <strong>{run.run_name}</strong>
          <Icon name="chevR" size={17} />
        </span>
        <span className="run-list-card-stats">
          <span>{run.run_settings.num_islands} islands</span>
          <span>{compactNumber.format(run.run_settings.evaluation_budget)} evals</span>
          {elapsed && <span>{elapsed}</span>}
        </span>
        <span className="run-list-card-method">
          <Icon name={run.stream ? 'radio' : 'clock'} size={14} />
          <span>{run.stream ? 'Stream' : 'After Run'}</span>
          <span>
            {CLUSTERING_STAGES.filter(({ key }) => run.clustering[key])
              .map(({ label }) => label)
              .join(' → ') || 'No clustering'}
          </span>
        </span>
      </Link>
    </li>
  );
}

export default function RunsPage() {
  const compact = useCompactLayout();
  const [status, setStatus] = useState<StatusFilter>('all');
  const [q, setQ] = useState('');
  const runs = useRuns(status === 'all' ? undefined : status);
  const search = useRef<HTMLInputElement>(null);
  const header = useRef<HTMLDivElement>(null);
  useOwnNewRunButton(header);
  // Ctrl+K (Cmd+K on macOS) jumps to the search bar.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'k' || !(event.ctrlKey || event.metaKey)) return;
      event.preventDefault();
      search.current?.focus();
      search.current?.select();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const seen = new Set<string>();
  const loaded =
    runs.data?.pages.flatMap((page) =>
      page.runs.filter((run) => {
        if (seen.has(run.run_id)) return false;
        seen.add(run.run_id);
        return true;
      })
    ) ?? [];
  const needle = q.trim().toLowerCase();
  const shown = needle ? loaded.filter((run) => matches(run, needle)) : loaded;

  let placeholder: ReactNode = null;
  if (!runs.data) placeholder = runs.isError ? <Unavailable onRetry={() => runs.refetch()} /> : 'Loading runs…';
  else if (!shown.length) placeholder = needle || status !== 'all' ? 'No runs match these filters.' : 'No runs yet.';

  return (
    <div className="page runs-page">
      <div ref={header} className="page-header runs-page-header">
        <h1>Runs</h1>
        {compact && (
          <Link className="button button-primary runs-create" href={newRunHref}>
            <Icon name="plus" size={16} />
            New run
          </Link>
        )}
      </div>
      <div className="runs-filters">
        <label className="runs-search">
          <Icon name="search" size={15} />
          <input
            ref={search}
            className="input"
            aria-label="Search runs"
            placeholder="Search by Name, Run ID, Algorithm or Problem"
            value={q}
            onChange={(event) => setQ(event.target.value)}
          />
          <kbd className="search-keyboard-shortcut">Ctrl+K</kbd>
        </label>
        <Segmented
          className="chip-row"
          label="Status"
          value={status}
          options={STATUS_FILTERS.map((value) => ({ key: value, label: <span className="status">{value}</span> }))}
          onChange={setStatus}
        />
        <select
          className="input status-select"
          aria-label="Status"
          value={status}
          onChange={(event) => setStatus(event.target.value as StatusFilter)}
        >
          {STATUS_FILTERS.map((value) => (
            <option key={value} value={value}>
              {value.charAt(0).toUpperCase() + value.slice(1)}
            </option>
          ))}
        </select>
      </div>
      {compact ? (
        placeholder ? (
          <p className="card run-cards-state" role="status">
            {placeholder}
          </p>
        ) : (
          <ul className="run-card-list" aria-label="Run history">
            {shown.map((run) => (
              <RunCard key={run.run_id} run={run} />
            ))}
          </ul>
        )
      ) : (
        <div className="card table-card slim-scrollbar" role="region" aria-label="Run history" tabIndex={0}>
          <table className="table runs-table">
            <thead>
              <tr>
                <th className="status-column">Status</th>
                <th>Run</th>
                <th>Algorithm</th>
                <th className="problem-column">Problem</th>
                <th className="align-right">Islands</th>
                <th className="align-right">Budget</th>
                <th>Mode</th>
                <th>Clustering Stages</th>
                <th className="align-right">Duration</th>
                <th />
              </tr>
            </thead>
            <tbody>{!placeholder && shown.map((run) => <RunRow key={run.run_id} run={run} />)}</tbody>
          </table>
          {placeholder && (
            <div className="table-note" role="status">
              {placeholder}
            </div>
          )}
        </div>
      )}
      <div className="table-foot">
        {runs.isFetchNextPageError && <Unavailable />}
        {runs.hasNextPage ? (
          <button className="button" disabled={runs.isFetchingNextPage} onClick={() => runs.fetchNextPage()}>
            {runs.isFetchingNextPage && <span className="button-spinner" />}
            {runs.isFetchingNextPage ? 'Loading…' : 'Load more'}
          </button>
        ) : (
          !placeholder && <p className="table-end">{loaded.length === 1 ? '1 run loaded' : `${loaded.length} runs loaded`}</p>
        )}
      </div>
    </div>
  );
}
