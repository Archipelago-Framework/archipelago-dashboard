import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { makeAttractors, makeResult, makeRun, resultWithAttractors } from '@/test/fixtures.ts';
import { renderWorkspace } from '@/test/workspace.tsx';

const row = (label: string) => screen.getByText(label, { selector: 'dt' }).parentElement!;
const settingsCard = (name: string) => within(screen.getByRole('heading', { name }).closest('section')!);

// A run's timestamps as seconds after it started; null for a stage it hasn't reached.
function times(start: number, clustering: number | null, analysing: number | null, finished: number | null, at = Date.UTC(2026, 11, 14)) {
  const iso = (seconds: number | null) => (seconds === null ? null : new Date(at + seconds * 1000).toISOString());
  return {
    created_at: iso(start)!,
    search_started_at: iso(start),
    clustering_started_at: iso(clustering),
    analysis_started_at: iso(analysing),
    run_ended_at: iso(finished),
  };
}

// The timing card's figures by label, leaving out the creation date.
const timing = () =>
  Object.fromEntries(
    [...document.querySelectorAll('.timing-strip > div')]
      .map((figure) => [figure.firstElementChild?.textContent, figure.lastElementChild?.textContent])
      .filter(([label]) => label !== 'Created')
  );

describe('DetailsTab', () => {
  it('shows the value an automatic distance resolved to', async () => {
    await renderWorkspace('details');

    expect(row('BIRCH threshold').textContent).toBe('BIRCH threshold' + 'Auto → 0.354');
  });

  it("times each of a batch run's stages, which add up to the total", async () => {
    const run = makeRun('run-1', { stream: false, ...times(0, 600, 615, 2415) });
    await renderWorkspace('details', { run });

    expect(timing()).toEqual({ Queued: '0s', Running: '10m 00s', Clustering: '15s', Analysing: '30m 00s', 'Total elapsed': '40m 15s' });
  });

  it("shows a streamed run's run and clustering as one stage, since it clustered as it went", async () => {
    const run = makeRun('run-1', { stream: true, ...times(0, 600, 603, 2403) });
    await renderWorkspace('details', { run });

    expect(timing()).toEqual({ Queued: '0s', 'Live run': '10m 03s', Analysing: '30m 00s', 'Total elapsed': '40m 03s' });
  });

  it('counts up the stage a run is in and leaves later ones empty', async () => {
    const run = makeRun('run-1', { stream: false, status: 'clustering', ...times(0, 600, null, null, Date.now() - 605_000) });
    await renderWorkspace('details', { run });

    expect(timing()).toMatchObject({ Running: '10m 00s', Clustering: '5s', Analysing: '—', 'Total elapsed': '10m 05s' });
  });

  it('shows only the total for a run finished before stage times were recorded', async () => {
    const run = makeRun('run-1', { stream: false, ...times(0, null, null, 900) });
    await renderWorkspace('details', { run });

    expect(timing()).toMatchObject({ Running: '—', Clustering: '—', Analysing: '—', 'Total elapsed': '15m 00s' });
  });

  it('goes by the stages that actually ran once there is a result, over the settings asked for', async () => {
    // makeRun asks for every stage; the result ran only LSH and BIRCH.
    await renderWorkspace('details');

    expect(row('Stages').textContent).toContain('LSH → BIRCH');
    expect(row('DenStream epsilon').className).toBe('settings-row-off');
    expect(row('DenStream epsilon').querySelector('dd')?.textContent).toBe('—');
    expect(screen.getByText('BIRCH')).toBeTruthy();
    expect(screen.queryByText('DenStream', { selector: 'h4' })).toBeNull();
  });

  it("shows the attractor counts with the settings the analysis applied, not the run's", async () => {
    const base = makeRun('run-1');
    const run = { ...base, clustering: { ...base.clustering, attractors: { min_stall_evaluations: 80, coordinate_epsilon: 0.03 } } };
    const result = resultWithAttractors({ ...makeAttractors(), settings: { min_stall_evaluations: 175, coordinate_epsilon: 2e-8 } });

    await renderWorkspace('details', { run, result });

    const card = settingsCard('Attractors');
    expect(['Total stalls', 'Locations', 'Final stalls'].map((label) => card.getByText(label).nextElementSibling?.textContent)).toEqual([
      '3',
      '2',
      '2',
    ]);
    expect(card.getByText('Minimum stall length').nextElementSibling?.textContent).toBe('175 evaluations');
    expect(card.getByText('Location tolerance').nextElementSibling?.textContent).toBe('2e-8');
  });

  it("shows the stagnation limit once, falling back to the runner's for runs from before the setting", async () => {
    const run = makeRun('run-1');
    const older = { ...run.run_settings };
    delete older['termination.stagnation_generations'];
    // makeResult reports a limit of 2.
    await renderWorkspace('details', { run: { ...run, run_settings: older } });

    expect(row('Stagnation limit').textContent).toBe('Stagnation limit' + '2 generations');
    expect(screen.queryByText(/Termination/)).toBeNull();
  });

  it('lists run settings it has no label for, so new runner settings still show', async () => {
    const run = makeRun('run-1');
    await renderWorkspace('details', { run: { ...run, run_settings: { ...run.run_settings, mutation_rate: 0.05 } as typeof run.run_settings } });

    expect(row('Mutation rate').textContent).toContain('0.05');
  });

  it('says why the islands stopped, and which island left no end behind', async () => {
    const result = makeResult();
    const islands = result.islands.map((island) => (island.island === 2 ? { ...island, end: null } : island));
    await renderWorkspace('details', { result: { ...result, islands } });

    expect([...document.querySelectorAll('.budget-legend-reason')].map((reason) => reason.textContent)).toEqual([
      '2 islands stagnated',
      '1 with no end recorded',
    ]);
  });

  it('flags warnings and malformed rows instead of calling the data clean', async () => {
    await renderWorkspace('details', { result: makeResult({ issues: { warnings: ['3 rows had no genome'], malformed_rows: 2 } }) });

    expect(screen.getByText('2 issues')).toBeTruthy();
    expect(screen.getByText('3 rows had no genome')).toBeTruthy();
    expect(screen.queryByText('Clean')).toBeNull();
  });
});
