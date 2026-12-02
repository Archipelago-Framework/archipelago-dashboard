import { act, fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { makeResult, makeRun } from '@/test/fixtures.ts';
import { ATTRACTOR_EXPLAINABILITY } from '@/test/fixtures/attractors.ts';
import { renderWorkspace } from '@/test/workspace.tsx';

const readyResult = () => makeResult({ explainability: ATTRACTOR_EXPLAINABILITY.ready });

function threeIslandResult() {
  const ready = ATTRACTOR_EXPLAINABILITY.ready;
  const original = ready.attractors;
  const island = { ...original.island_summaries[1]!, island_id: 2 };
  const episode = { ...original.episodes[2]!, id: 'attractor-episode-2-0', island_id: 2, node_id: 'attractor-node-2', incumbent_fitness: 8 };
  const location = {
    ...original.nodes[1]!,
    id: episode.node_id,
    x: 2,
    y: 1,
    representative_episode_id: episode.id,
    representative_fitness: 8,
    min_fitness: 8,
    max_fitness: 8,
  };
  return makeResult({
    explainability: {
      ...ready,
      attractors: {
        ...original,
        layout: { ...original.layout, method: 'mds', x_axis: 'MDS 1', y_axis: 'MDS 2' },
        coverage: { ...original.coverage, included_islands: [0, 1, 2] },
        summary: { ...original.summary, island_count: 3, episode_count: 4, location_count: 3, censored_count: 3 },
        island_summaries: [...original.island_summaries, island],
        nodes: [...original.nodes, location],
        episodes: [...original.episodes, episode],
        node_usage: [...original.node_usage, { ...original.node_usage[1]!, island_id: 2, node_id: location.id }],
      },
    },
  });
}
const node = (id: string) => document.querySelector(`[data-node-id="${id}"]`);
const islandButton = (island: number) =>
  within(screen.getByRole('group', { name: 'Filter by island' })).getByRole('button', { name: `Island ${island}` });
const arrows = () => [...document.querySelectorAll('[data-edge-id]')].map((edge) => edge.getAttribute('data-island'));
const totals = () => [...screen.getByRole('group', { name: 'Run totals' }).firstElementChild!.children].map((stat) => stat.textContent);
const islandStalls = () => within(screen.getByRole('list', { name: 'Island stall counts' })).getAllByRole('listitem');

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
    ['ready', 'Stall episodes'],
  ] as const)('renders the %s package fixture', async (example, message) => {
    await renderWorkspace('attractors', { result: makeResult({ explainability: ATTRACTOR_EXPLAINABILITY[example] }) });

    expect(screen.getByText(message)).toBeTruthy();
  });

  it('combines visible islands, deduplicates the shared location and keeps fitness and positions fixed', async () => {
    await renderWorkspace('attractors', { result: threeIslandResult() });

    const shared = node('attractor-node-0')!;
    const position = () => ['cx', 'cy'].map((attribute) => shared.getAttribute(attribute));
    const originalPosition = position();
    const originalFill = shared.getAttribute('fill');
    expect(originalFill).toMatch(/^color-mix\(in srgb,/);
    expect(originalFill).not.toEqual(node('attractor-node-1')!.getAttribute('fill'));
    const scale = within(screen.getByRole('group', { name: 'Representative fitness scale' }));
    expect(scale.getByText('Log scale')).toBeTruthy();
    expect(scale.getByText('4')).toBeTruthy();
    expect(scale.getByText('5.65685')).toBeTruthy();
    expect(scale.getByText('8')).toBeTruthy();
    expect(scale.getByText('Lower is better')).toBeTruthy();
    expect(screen.queryByText('MDS 1')).toBeNull();
    expect(screen.queryByText('MDS 2')).toBeNull();
    const combinedRadius = Number(shared.getAttribute('r'));
    expect(totals()).toEqual(['4 total', '1 improved', '3 final', '3 locations']);
    expect(arrows()).toEqual(['0']);
    expect(document.querySelector('[data-edge-id]')?.hasAttribute('stroke')).toBe(false);
    const markers = shared.closest('svg')?.querySelectorAll('marker');
    expect(markers).toHaveLength(1);
    expect(markers?.[0]?.getAttribute('refX')).toBe('4');
    expect(screen.queryByRole('button', { name: 'All islands' })).toBeNull();
    expect(islandButton(0).getAttribute('aria-pressed')).toBe('true');
    expect(islandButton(1).getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(islandButton(2));
    expect(islandButton(2).getAttribute('aria-pressed')).toBe('false');
    expect(node('attractor-node-2')).toBeNull();
    expect(Number(shared.getAttribute('r'))).toBe(combinedRadius);
    expect(arrows()).toEqual(['0']);
    expect(scale.getByText('8')).toBeTruthy();

    fireEvent.click(islandButton(0));
    const islandRadius = Number(shared.getAttribute('r'));
    expect(islandRadius).toBeLessThan(combinedRadius);
    expect(position()).toEqual(originalPosition);
    expect(shared.getAttribute('fill')).toBe(originalFill);
    expect(node('attractor-node-0')).toBe(shared);
    expect(node('attractor-node-1')).toBeNull();
    expect(arrows()).toEqual([]);

    fireEvent.click(islandButton(1));
    expect(screen.getByText('Select islands to show their stalls')).toBeTruthy();
    expect(totals()).toEqual(['4 total', '1 improved', '3 final', '3 locations']);

    fireEvent.click(screen.getByRole('button', { name: 'Reset display settings' }));
    expect(Number(node('attractor-node-0')!.getAttribute('r'))).toBe(combinedRadius);
    expect(node('attractor-node-2')).toBeTruthy();
    expect(arrows()).toEqual(['0']);
  });

  it('lists each island’s total, improved and final stalls independently of plot filters', async () => {
    await renderWorkspace('attractors', { result: threeIslandResult() });

    const rows = islandStalls();
    expect(rows).toHaveLength(3);
    for (const [id, count, improved] of [
      [0, 2, 1],
      [1, 1, 0],
      [2, 1, 0],
    ] as const) {
      const row = within(rows[id]!);
      expect(row.getByText(`Island ${id}`)).toBeTruthy();
      expect(row.getByText(`${count} total`)).toBeTruthy();
      expect(row.getByText(`${improved} improved · 1 final`)).toBeTruthy();
    }

    const before = rows.map((row) => row.textContent);
    fireEvent.click(islandButton(0));
    expect(islandStalls().map((row) => row.textContent)).toEqual(before);
    expect(totals()).toEqual(['4 total', '1 improved', '3 final', '3 locations']);
    const runTotals = screen.getByRole('group', { name: 'Run totals' });
    expect(runTotals.children).toHaveLength(1);
    const badge = runTotals.firstElementChild!;
    expect(badge.hasAttribute('title')).toBe(false);
    expect([...badge.children].map((stat) => stat.getAttribute('title'))).toEqual([
      'Stalls across all islands that met the minimum stall gap.',
      'Stalls that ended when the island found a better candidate.',
      'Stalls that lasted through the island’s last logged evaluation.',
      'Distinct locations shown as nodes in the plot.',
    ]);

    const settings = screen.getByLabelText('Attractor settings');
    const controls = screen.getByRole('list', { name: 'Island stall counts' }).nextElementSibling;
    expect(controls?.contains(screen.getByRole('button', { name: 'Tour final stalls' }))).toBe(true);
    expect(controls?.nextElementSibling?.contains(settings)).toBe(true);
    expect(within(settings).getByText('Coordinate precision')).toBeTruthy();
  });

  it('highlights a hovered island’s locations and transitions without changing the filter', async () => {
    await renderWorkspace('attractors', { result: threeIslandResult() });

    const shared = node('attractor-node-0')!.parentElement!;
    const onlyZero = node('attractor-node-1')!.parentElement!;
    const onlyTwo = node('attractor-node-2')!.parentElement!;
    const edge = document.querySelector('[data-edge-id]')!;
    const islandOne = islandButton(1);
    const summary = totals();

    fireEvent.pointerEnter(islandOne);
    expect(shared.hasAttribute('data-dimmed')).toBe(false);
    expect(onlyZero.getAttribute('data-dimmed')).toBe('true');
    expect(onlyTwo.getAttribute('data-dimmed')).toBe('true');
    expect(edge.getAttribute('data-dimmed')).toBe('true');
    expect(totals()).toEqual(summary);
    expect(islandOne.getAttribute('aria-pressed')).toBe('true');

    fireEvent.pointerLeave(islandOne);
    expect(document.querySelector('[data-dimmed]')).toBeNull();

    const islandZero = islandButton(0);
    fireEvent.pointerEnter(islandZero);
    expect(shared.hasAttribute('data-dimmed')).toBe(false);
    expect(onlyZero.hasAttribute('data-dimmed')).toBe(false);
    expect(edge.hasAttribute('data-dimmed')).toBe(false);
    expect(onlyTwo.getAttribute('data-dimmed')).toBe('true');

    fireEvent.click(islandZero);
    expect(islandZero.getAttribute('aria-pressed')).toBe('false');
    expect(document.querySelector('[data-dimmed]')).toBeNull();
    fireEvent.pointerLeave(islandZero);
    fireEvent.pointerEnter(islandZero);
    expect(document.querySelector('[data-dimmed]')).toBeNull();
  });

  it('pans and zooms the viewport, keeps its camera through filtering, and resets to the original fit', async () => {
    await renderWorkspace('attractors', { result: readyResult() });

    const plot = screen.getByRole('group', { name: 'Attractor network plotted by x1 and x2' });
    const marks = node('attractor-node-0')!.closest('svg')!;
    const view = () => marks.style.transform;
    const home = view();

    fireEvent.keyDown(plot, { key: 'ArrowRight' });
    const panned = view();
    expect(panned).not.toBe(home);

    fireEvent.click(screen.getByLabelText('Zoom in'));
    const zoomed = view();
    expect(zoomed).toContain('scale(1.3)');
    expect(zoomed).not.toBe(panned);

    fireEvent.click(islandButton(1));
    expect(view()).toBe(zoomed);

    fireEvent.click(screen.getByLabelText('Reset view'));
    expect(view()).toBe(home);
    expect(screen.queryByLabelText('Fit visible locations')).toBeNull();
  });

  it('configures node size and fitness above the plot and transitions beside the islands', async () => {
    await renderWorkspace('attractors', { result: threeIslandResult() });

    const mark = node('attractor-node-0')!;
    const radius = Number(mark.getAttribute('r'));
    const fill = mark.getAttribute('fill');
    const size = screen.getByRole<HTMLInputElement>('slider', { name: 'Node size' });
    const transitions = screen.getByRole('button', { name: 'Transitions' });
    const scale = within(screen.getByRole('group', { name: 'Fitness scale' }));
    const log = scale.getByRole('button', { name: 'Log' });
    expect(log.getAttribute('aria-pressed')).toBe('true');
    expect(size.closest('.network-size')).toBeTruthy();
    expect(size.value).toBe('1.5');
    fireEvent.change(size, { target: { value: '1' } });
    expect(Number(mark.getAttribute('r'))).toBeCloseTo(radius / 1.5);
    fireEvent.doubleClick(size);
    expect(size.value).toBe('1.5');
    fireEvent.change(size, { target: { value: '1.2' } });
    expect(transitions.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(transitions);
    expect(transitions.getAttribute('aria-pressed')).toBe('false');
    expect(arrows()).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: /^Location #0/ }));
    expect(arrows()).toEqual([]);
    expect(node('attractor-node-1')?.parentElement?.getAttribute('data-neighbour')).toBe('true');
    expect(node('attractor-node-2')?.parentElement?.hasAttribute('data-neighbour')).toBe(false);

    fireEvent.click(scale.getByRole('button', { name: 'Linear' }));
    expect(mark.getAttribute('fill')).not.toBe(fill);
    expect(screen.getByText('Linear scale')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Reset display settings' }));
    expect(log.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('Log scale')).toBeTruthy();
    expect(transitions.getAttribute('aria-pressed')).toBe('true');
    expect(arrows()).toEqual(['0']);
    expect(Number(mark.getAttribute('r'))).toBe(radius);
    expect(mark.getAttribute('fill')).toBe(fill);
  });

  it('toggles final-stall outlines and only marks stalls from visible islands', async () => {
    await renderWorkspace('attractors', { result: readyResult() });

    const shared = node('attractor-node-0')!;
    const onlyZero = node('attractor-node-1')!;
    const outline = (mark: Element) => mark.parentElement?.querySelector('.attractor-final-stall-mark');
    const fill = shared.getAttribute('fill');
    const toggle = screen.getByRole('button', { name: 'Final stalls' });
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    expect(outline(shared)).toBeTruthy();
    expect(outline(onlyZero)).toBeTruthy();

    fireEvent.click(islandButton(1));
    expect(outline(shared)).toBeNull();
    expect(outline(onlyZero)).toBeTruthy();
    expect(node('attractor-node-0')).toBe(shared);

    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    expect(outline(onlyZero)).toBeNull();
    expect(shared.getAttribute('fill')).toBe(fill);
    expect(arrows()).toEqual(['0']);

    fireEvent.click(screen.getByRole('button', { name: 'Reset display settings' }));
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    expect(outline(shared)).toBeTruthy();
    expect(outline(onlyZero)).toBeTruthy();
  });

  it('tours final stalls with their own fitness and duration, pauses, and returns to the original camera', async () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
    await renderWorkspace('attractors', { result: readyResult() });
    const tick = (ms: number) => act(async () => vi.advanceTimersByTimeAsync(ms));
    const marks = document.querySelector<SVGSVGElement>('.attractor-marks')!;
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    const initialCamera = marks.style.transform;
    const annotation = () => within(screen.getByRole('status', { name: 'Final stall tour stop' }));

    fireEvent.click(screen.getByRole('button', { name: 'Tour final stalls' }));
    await tick(32);
    expect(annotation().getByText('Island 0 final stall')).toBeTruthy();
    expect(annotation().getByText('1 of 2')).toBeTruthy();
    expect(annotation().getByText('150')).toBeTruthy();
    expect(annotation().getByText('101–251')).toBeTruthy();
    expect(node('attractor-node-1')?.parentElement?.getAttribute('data-toured')).toBe('true');
    expect(marks.style.transform).not.toBe(initialCamera);

    fireEvent.click(screen.getByRole('button', { name: 'Pause tour' }));
    await tick(5000);
    expect(annotation().getByText('Island 0 final stall')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Resume tour' }));
    await tick(3000);
    await tick(32);
    expect(annotation().getByText('Island 1 final stall')).toBeTruthy();
    expect(annotation().getByText('6')).toBeTruthy();
    expect(annotation().getByText('2 of 2')).toBeTruthy();

    await tick(3000);
    await tick(32);
    expect(screen.queryByRole('status', { name: 'Final stall tour stop' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Tour final stalls' })).toBeTruthy();
    expect(marks.style.transform).toBe(initialCamera);
  });

  it('scopes the tour to visible islands and cancels it when filters change', async () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
    await renderWorkspace('attractors', { result: readyResult() });
    fireEvent.click(islandButton(0));
    fireEvent.click(screen.getByRole('button', { name: 'Tour final stalls' }));
    await act(async () => vi.advanceTimersByTimeAsync(32));
    const stop = within(screen.getByRole('status', { name: 'Final stall tour stop' }));
    expect(stop.getByText('Island 1 final stall')).toBeTruthy();
    expect(stop.getByText('1 of 1')).toBeTruthy();
    fireEvent.click(islandButton(1));
    expect(screen.queryByRole('status', { name: 'Final stall tour stop' })).toBeNull();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Tour final stalls' }).disabled).toBe(true);
  });

  it('opens the inspector for a clicked or keyboard-selected location and keeps its episodes scoped by island', async () => {
    await renderWorkspace('attractors', { result: readyResult() });

    const shared = screen.getByRole('button', { name: /^Location #0/ });
    const inspector = within(screen.getByRole('complementary', { name: 'Attractor inspector' }));
    expect(shared.querySelector('title')).toBeNull();
    expect(inspector.queryByRole('button', { name: 'About Attractor analysis' })).toBeNull();
    fireEvent.click(shared);
    expect(shared.getAttribute('aria-pressed')).toBe('true');
    expect(inspector.queryByText('Stall episodes', { selector: 'dt' })).toBeNull();
    expect(inspector.getByText('100 evaluations to improvement')).toBeTruthy();
    expect(inspector.getByText('120 evaluations observed')).toBeTruthy();
    expect(inspector.getByText('Location fitness range')).toBeTruthy();
    expect(inspector.getByText('Longest observed stall')).toBeTruthy();
    expect(inspector.getByText('Improved').nextElementSibling?.textContent).toBe('1');
    expect(inspector.getByText('Final stalls').nextElementSibling?.textContent).toBe('1');
    expect(inspector.getByText('Final stall')).toBeTruthy();
    expect(inspector.queryByText('Representative location')).toBeNull();
    expect(inspector.queryByText('Transitions in / out')).toBeNull();
    const episode = inspector.getByText('100 evaluations to improvement').closest('summary')!;
    fireEvent.click(episode);
    expect(episode.closest('details')?.open).toBe(true);
    const episodeDetails = within(episode.parentElement!);
    expect(episodeDetails.getByText('Incumbent').nextElementSibling?.textContent).toBe('candidate-0-1');
    expect(episodeDetails.getByText('Fitness').nextElementSibling?.textContent).toBe('5');
    expect(inspector.getByText('candidate-0-101')).toBeTruthy();
    expect(inspector.queryByText('Outcome')).toBeNull();

    fireEvent.click(islandButton(0));
    expect(inspector.getByRole('heading', { name: 'Location #0' })).toBeTruthy();
    expect(inspector.queryByText('100 evaluations to improvement')).toBeNull();
    expect(inspector.getByText('120 evaluations observed')).toBeTruthy();

    fireEvent.click(islandButton(0));
    const other = screen.getByRole('button', { name: /^Location #1/ });
    fireEvent.keyDown(shared, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(other);
    fireEvent.keyDown(other, { key: 'Enter' });
    expect(inspector.getByRole('heading', { name: 'Location #1' })).toBeTruthy();
    expect(shared.getAttribute('data-neighbour')).toBe('true');
    fireEvent.keyDown(other, { key: 'Escape' });
    expect(inspector.getByRole('heading', { name: 'Stall episodes' })).toBeTruthy();
  });

  it('shows the episodic summary even when all locations are unavailable', async () => {
    const { ready } = ATTRACTOR_EXPLAINABILITY;
    const { attractors } = ready;
    await renderWorkspace('attractors', {
      result: makeResult({
        explainability: {
          ...ready,
          attractors: {
            ...attractors,
            nodes: [],
            node_usage: [],
            edges: [],
            episodes: attractors.episodes.map((episode) => ({ ...episode, node_id: null, location_status: 'unavailable' })),
            summary: { ...attractors.summary, location_count: 0 },
            island_summaries: attractors.island_summaries.map((summary) => ({ ...summary, location_count: 0 })),
          },
        },
      }),
    });

    expect(screen.getByText('No stall locations could be plotted')).toBeTruthy();
    expect(totals()).toEqual(['3 total', '1 improved', '2 final', '0 locations']);
    expect(screen.getByLabelText<HTMLButtonElement>('Zoom in').disabled).toBe(true);
  });

  it.each(['ready', 'empty'] as const)('shows the applied settings from the %s result', async (example) => {
    const base = makeRun('run-1');
    const run = { ...base, clustering: { ...base.clustering, attractors: { enabled: true, min_stall_evaluations: 80, coordinate_epsilon: 0.03 } } };
    const analysis = ATTRACTOR_EXPLAINABILITY[example];
    const settings = { enabled: true, min_stall_evaluations: 175, coordinate_epsilon: 2e-8 };
    const result = makeResult({ explainability: { ...analysis, attractors: { ...analysis.attractors, settings } } });

    await renderWorkspace('attractors', { run, result });

    const applied = within(screen.getByLabelText('Attractor settings'));
    const stallGap = within(applied.getByTitle(/minimum evaluation gap/));
    expect(stallGap.getByText('175 evaluations')).toBeTruthy();
    const precision = within(applied.getByTitle(/every original coordinate/));
    expect(precision.getByText('2e-8')).toBeTruthy();
  });

  it.each([
    ['Attractor analysis was not recorded for this result', 'Attractor analysis was not recorded'],
    ['Attractor analysis is disabled', 'Attractor analysis is disabled'],
    ['Objective direction was not recorded', 'No attractor analysis for this run'],
  ])('shows the correct state for unavailable analysis with detail %s', async (detail, message) => {
    const explainability = { ...ATTRACTOR_EXPLAINABILITY.legacy, attractors: { status: 'unavailable' as const, detail } };
    const base = makeRun('run-1');
    const attractors = { enabled: detail !== 'Attractor analysis is disabled', min_stall_evaluations: 100, coordinate_epsilon: 0.00001 };
    const run = { ...base, clustering: { ...base.clustering, attractors } };
    await renderWorkspace('attractors', { run, result: makeResult({ explainability }) });

    expect(screen.getByText(message)).toBeTruthy();
    if (message === 'No attractor analysis for this run') {
      expect(screen.getByText(detail)).toBeTruthy();
      expect(screen.getByLabelText('Attractor settings')).toBeTruthy();
    } else {
      expect(screen.queryByLabelText('Attractor settings')).toBeNull();
    }
  });
});
