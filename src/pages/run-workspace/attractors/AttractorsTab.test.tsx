import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { makeResult, makeRun } from '@/test/fixtures.ts';
import { ATTRACTOR_EXPLAINABILITY } from '@/test/fixtures/attractors.ts';
import { renderWorkspace } from '@/test/workspace.tsx';

describe('AttractorsTab', () => {
  it.each([
    ['running', 'Available when the run finishes.'],
    ['failed', 'The run failed'],
    ['cancelled', 'The run was cancelled'],
  ] as const)('shows the %s state without fetching a completed result', async (status, message) => {
    const fetchMock = await renderWorkspace('attractors', { run: makeRun('run-1', { status }) });

    expect(screen.getByText(message)).toBeTruthy();
    expect(fetchMock.mock.calls.some(([url]) => new URL(url).pathname.endsWith('/result'))).toBe(false);
  });

  it.each([
    ['legacy', 'Attractor analysis was not recorded'],
    ['empty', 'No stalls met the selected threshold'],
    ['ready', '3 qualifying stalls'],
  ] as const)('renders the %s package fixture', async (example, message) => {
    await renderWorkspace('attractors', { result: makeResult({ explainability: ATTRACTOR_EXPLAINABILITY[example] }) });

    expect(screen.getByText(message)).toBeTruthy();
  });

  it.each(['ready', 'empty'] as const)('shows the applied settings from the %s result', async (example) => {
    const base = makeRun('run-1');
    const run = { ...base, clustering: { ...base.clustering, attractors: { enabled: true, min_stall_evaluations: 80, coordinate_epsilon: 0.03 } } };
    const analysis = ATTRACTOR_EXPLAINABILITY[example];
    const settings = { enabled: true, min_stall_evaluations: 175, coordinate_epsilon: 2e-8 };
    const result = makeResult({ explainability: { ...analysis, attractors: { ...analysis.attractors, settings } } });

    await renderWorkspace('attractors', { run, result });

    const applied = within(screen.getByLabelText('Attractor settings'));
    expect(applied.getByText('175')).toBeTruthy();
    expect(applied.getByText('2e-8')).toBeTruthy();
  });

  it.each([
    ['Attractor analysis was not recorded for this result', 'Attractor analysis was not recorded'],
    ['Attractor analysis is disabled', 'Attractor analysis is disabled'],
    ['Objective direction was not recorded', 'No attractor analysis for this run'],
  ])('shows the correct state for unavailable analysis with detail %s', async (detail, message) => {
    const explainability = { ...ATTRACTOR_EXPLAINABILITY.legacy, attractors: { status: 'unavailable' as const, detail } };
    await renderWorkspace('attractors', { result: makeResult({ explainability }) });

    expect(screen.getByText(message)).toBeTruthy();
    if (message === 'No attractor analysis for this run') expect(screen.getByText(detail)).toBeTruthy();
  });
});
