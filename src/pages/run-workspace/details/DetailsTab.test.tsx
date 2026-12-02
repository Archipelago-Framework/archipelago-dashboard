import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { makeResult, makeRun } from '@/test/fixtures.ts';
import { ATTRACTOR_EXPLAINABILITY } from '@/test/fixtures/attractors.ts';
import { renderWorkspace } from '@/test/workspace.tsx';

import { ATTRACTORS_DISABLED, ATTRACTORS_NOT_RECORDED } from '../attractors/status.ts';

const row = (label: string) => screen.getByText(label, { selector: 'dt' }).parentElement!;
const settingsCard = (name: string) => within(screen.getByRole('heading', { name }).closest('section')!);

describe('DetailsTab', () => {
  it('shows the value an automatic distance resolved to', async () => {
    await renderWorkspace('details');

    expect(row('BIRCH threshold').textContent).toBe('BIRCH threshold' + 'Auto → 0.354');
  });

  it('switches clustering time from seconds to minutes past a minute', async () => {
    const result = makeResult();
    await renderWorkspace('details', { result: { ...result, clustering: { ...result.clustering, elapsed_seconds: 75.8 } } });

    expect(screen.getByText('Clustering time').nextElementSibling?.textContent).toBe('1m 15s');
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

  it('shows the applied attractor settings from a finished run', async () => {
    const base = makeRun('run-1');
    const run = { ...base, clustering: { ...base.clustering, attractors: { enabled: true, min_stall_evaluations: 80, coordinate_epsilon: 0.03 } } };
    const empty = ATTRACTOR_EXPLAINABILITY.empty;
    const settings = { enabled: true, min_stall_evaluations: 175, coordinate_epsilon: 2e-8 };
    const result = makeResult({ explainability: { ...empty, attractors: { ...empty.attractors, settings } } });

    await renderWorkspace('details', { run, result });

    const card = settingsCard('Attractor settings');
    expect(card.getByText('Attractors', { selector: 'dt' }).nextElementSibling?.textContent).toBe('On');
    expect(card.getByText('Minimum stall gap').nextElementSibling?.textContent).toBe('175 evaluations');
    expect(card.getByText('Coordinate precision').nextElementSibling?.textContent).toBe('2e-8');
    const quality = within(screen.getByRole('group', { name: 'Layout and data quality' }));
    expect(quality.getByRole('heading', { name: 'Attractor settings' })).toBeTruthy();
  });

  it.each([
    [ATTRACTORS_DISABLED, 'Off'],
    [ATTRACTORS_NOT_RECORDED, undefined],
  ])('omits unused attractor values when the result says %s', async (detail, status) => {
    const base = makeRun('run-1');
    const run = {
      ...base,
      clustering: { ...base.clustering, attractors: { enabled: true, min_stall_evaluations: 100, coordinate_epsilon: 0.00001 } },
    };
    const explainability = { ...ATTRACTOR_EXPLAINABILITY.legacy, attractors: { status: 'unavailable' as const, detail } };

    await renderWorkspace('details', { run, result: makeResult({ explainability }) });

    if (status === undefined) {
      expect(screen.queryByRole('heading', { name: 'Attractor settings' })).toBeNull();
    } else {
      const card = settingsCard('Attractor settings');
      expect(card.getByText('Attractors', { selector: 'dt' }).nextElementSibling?.textContent).toBe(status);
      expect(card.queryByText('Minimum stall gap')).toBeNull();
      expect(card.queryByText('Coordinate precision')).toBeNull();
    }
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
    await renderWorkspace('details', { result: { ...result, island_ends: result.island_ends.slice(0, 2) } });

    expect([...document.querySelectorAll('.budget-legend-reason')].map((reason) => reason.textContent)).toEqual([
      '2 islands stagnated',
      '1 with no end recorded',
    ]);
  });

  it('flags warnings and malformed rows instead of calling the data clean', async () => {
    await renderWorkspace('details', { result: makeResult({ warnings: ['3 rows had no genome'], malformed_rows: 2 }) });

    expect(screen.getByText('2 issues')).toBeTruthy();
    expect(screen.getByText('3 rows had no genome')).toBeTruthy();
    expect(screen.queryByText('Clean')).toBeNull();
  });
});
