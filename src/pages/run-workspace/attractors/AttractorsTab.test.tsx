import { act, fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { makeAttractors, makeEmptyAttractors, makeResult, makeRun, resultWithAttractors } from '@/test/fixtures.ts';
import { renderWorkspace } from '@/test/workspace.tsx';

const readyResult = () => resultWithAttractors(makeAttractors());

function threeIslandResult() {
  const original = makeAttractors();
  const episode = { ...original.episodes[2]!, id: 'attractor-episode-2-0', island: 2, node_id: 'attractor-node-2', incumbent_fitness: 8 };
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
  return resultWithAttractors({
    ...original,
    layout: { ...original.layout, method: 'jaccard_mds', x_axis: 'MDS 1', y_axis: 'MDS 2', stress: 0.3, neighbours: 0.6 },
    coverage: { ...original.coverage, included_islands: [0, 1, 2] },
    nodes: [...original.nodes, location],
    episodes: [...original.episodes, episode],
  });
}
const node = (id: string) => document.querySelector<HTMLElement>(`[data-location="${id}"]`);
const camera = () => document.querySelector('.attractor-canvas')?.getAttribute('data-camera');
const islandButton = (island: number) =>
  within(screen.getByRole('group', { name: 'Filter by island' })).getByRole('button', { name: `Island ${island}` });
const totals = () => document.querySelector('.attractor-summary')?.textContent;
const islandStalls = () => within(screen.getByRole('list', { name: 'Island stall counts' })).getAllByRole('listitem');

describe('AttractorsTab', () => {
  it.each([
    ['running', 'The run is in progress'],
    ['failed', 'No result for this run'],
    ['cancelled', 'No result for this run'],
  ] as const)('shows the %s state without fetching a completed result', async (status, message) => {
    const fetchMock = await renderWorkspace('attractors', { run: makeRun('run-1', { status }) });

    expect(screen.getByText(message)).toBeTruthy();
    expect(fetchMock.mock.calls.some(([url]) => new URL(url).pathname.endsWith('/result'))).toBe(false);
  });

  it.each([
    ['unavailable', makeResult(), 'No attractor analysis for this run'],
    ['empty', resultWithAttractors(makeEmptyAttractors()), 'No stalls met the selected threshold'],
    ['ready', readyResult(), 'Stall episodes'],
  ])('renders the %s analysis', async (_name, result, message) => {
    await renderWorkspace('attractors', { result });

    expect(screen.getByText(message)).toBeTruthy();
  });

  it('combines visible islands and deduplicates the shared location', async () => {
    await renderWorkspace('attractors', { result: threeIslandResult() });

    const shared = node('attractor-node-0')!;
    const episodes = () => shared.getAttribute('aria-label')?.match(/(\d+) episodes?/)?.[1];
    const scale = within(screen.getByRole('group', { name: 'Representative fitness scale' }));
    expect(episodes()).toBe('2');
    expect(scale.getByText('4')).toBeTruthy();
    expect(scale.getByText('5.65685')).toBeTruthy();
    expect(scale.getByText('8')).toBeTruthy();
    expect(scale.getByText('Lower is better')).toBeTruthy();
    expect(screen.queryByText('MDS 1')).toBeNull();
    expect(screen.queryByText('MDS 2')).toBeNull();
    expect(totals()).toBe('4 stalls at 3 locations · 1 improved · 3 final');
    expect(screen.queryByRole('button', { name: 'All islands' })).toBeNull();
    expect(islandButton(0).getAttribute('aria-pressed')).toBe('true');
    expect(islandButton(1).getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(islandButton(2));
    expect(islandButton(2).getAttribute('aria-pressed')).toBe('false');
    expect(node('attractor-node-2')).toBeNull();
    expect(episodes()).toBe('2');
    expect(scale.getByText('8')).toBeTruthy();

    fireEvent.click(islandButton(0));
    expect(episodes()).toBe('1');
    expect(node('attractor-node-0')).toBe(shared);
    expect(node('attractor-node-1')).toBeNull();

    fireEvent.click(islandButton(1));
    [0, 1, 2].forEach((island) => expect(islandButton(island).getAttribute('aria-pressed')).toBe('true'));
    expect(node('attractor-node-0')!.getAttribute('aria-label')).toMatch(/· 2 episodes ·/);
    expect(node('attractor-node-2')).toBeTruthy();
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
    expect(totals()).toBe('4 stalls at 3 locations · 1 improved · 3 final');

    const settings = screen.getByLabelText('Attractor settings');
    const controls = screen.getByRole('list', { name: 'Island stall counts' }).nextElementSibling;
    expect(controls?.contains(screen.getByRole('button', { name: 'Tour final stalls' }))).toBe(true);
    expect(controls?.nextElementSibling?.contains(settings)).toBe(true);
    expect(within(settings).getByText('Location tolerance')).toBeTruthy();
  });

  it('highlights a hovered island’s locations without changing the filter', async () => {
    await renderWorkspace('attractors', { result: threeIslandResult() });

    const shared = node('attractor-node-0')!;
    const onlyZero = node('attractor-node-1')!;
    const onlyTwo = node('attractor-node-2')!;
    const islandOne = islandButton(1);
    const summary = totals();

    fireEvent.pointerEnter(islandOne);
    expect(shared.hasAttribute('data-dimmed')).toBe(false);
    expect(onlyZero.getAttribute('data-dimmed')).toBe('true');
    expect(onlyTwo.getAttribute('data-dimmed')).toBe('true');
    expect(totals()).toEqual(summary);
    expect(islandOne.getAttribute('aria-pressed')).toBe('true');

    fireEvent.pointerLeave(islandOne);
    expect(document.querySelector('[data-dimmed]')).toBeNull();

    const islandZero = islandButton(0);
    fireEvent.pointerEnter(islandZero);
    expect(shared.hasAttribute('data-dimmed')).toBe(false);
    expect(onlyZero.hasAttribute('data-dimmed')).toBe(false);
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
    const home = camera();
    expect(home).toBe('1 0 0');

    fireEvent.keyDown(plot, { key: 'ArrowRight' });
    const panned = camera();
    expect(panned).toBe('1 -24 0');

    fireEvent.click(screen.getByLabelText('Zoom in'));
    const zoomed = camera();
    expect(zoomed).toMatch(/^1\.3 /);

    fireEvent.click(islandButton(1));
    expect(camera()).toBe(zoomed);

    fireEvent.click(screen.getByLabelText('Reset view'));
    expect(camera()).toBe(home);
    expect(screen.queryByLabelText('Fit visible locations')).toBeNull();
  });

  it('configures node size and fitness above the plot and transitions beside the islands', async () => {
    await renderWorkspace('attractors', { result: threeIslandResult() });

    const size = screen.getByRole<HTMLInputElement>('slider', { name: 'Node size' });
    const transitions = screen.getByRole('button', { name: 'Transitions' });
    const scale = within(screen.getByRole('group', { name: 'Fitness scale' }));
    const log = scale.getByRole('button', { name: 'Log' });
    expect(log.getAttribute('aria-pressed')).toBe('true');
    expect(size.closest('.network-size')).toBeTruthy();
    expect(size.value).toBe('1.5');
    fireEvent.change(size, { target: { value: '1' } });
    expect(size.value).toBe('1');
    fireEvent.doubleClick(size);
    expect(size.value).toBe('1.5');
    fireEvent.change(size, { target: { value: '1.2' } });
    expect(transitions.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(transitions);
    expect(transitions.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: /^Location #0/ }));
    expect(node('attractor-node-1')?.getAttribute('data-related')).toBe('true');
    expect(node('attractor-node-2')?.getAttribute('data-related')).toBe('false');

    // The key's midpoint is the geometric mean of 4 and 8 on the log scale, and their average on the linear one.
    const key = within(screen.getByRole('group', { name: 'Representative fitness scale' }));
    expect(key.getByText('5.65685')).toBeTruthy();
    fireEvent.click(scale.getByRole('button', { name: 'Linear' }));
    expect(key.getByText('6')).toBeTruthy();
    fireEvent.click(log);
    expect(log.getAttribute('aria-pressed')).toBe('true');
    expect(key.getByText('5.65685')).toBeTruthy();
  });

  it('toggles final-stall outlines and only marks stalls from visible islands', async () => {
    await renderWorkspace('attractors', { result: readyResult() });

    const shared = node('attractor-node-0')!;
    const onlyZero = node('attractor-node-1')!;
    const outline = (mark: Element) => mark.hasAttribute('data-final-stall');
    const toggle = screen.getByRole('button', { name: 'Final stalls' });
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    expect(outline(shared)).toBe(true);
    expect(outline(onlyZero)).toBe(true);

    fireEvent.click(islandButton(1));
    expect(outline(shared)).toBe(false);
    expect(outline(onlyZero)).toBe(true);
    expect(node('attractor-node-0')).toBe(shared);

    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    expect(outline(onlyZero)).toBe(false);
    expect(shared.getAttribute('aria-label')).not.toMatch(/final stall/);

    fireEvent.click(toggle);
    fireEvent.click(islandButton(1));
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    expect(outline(shared)).toBe(true);
    expect(outline(onlyZero)).toBe(true);
  });

  it('tours final stalls with their own fitness and duration, pauses, and returns to the original camera', async () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
    await renderWorkspace('attractors', { result: readyResult() });
    const tick = (ms: number) => act(async () => vi.advanceTimersByTimeAsync(ms));
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    const initialCamera = camera();
    const annotation = () => within(screen.getByRole('status', { name: 'Final stall tour stop' }));

    fireEvent.click(screen.getByRole('button', { name: 'Tour final stalls' }));
    // The tour opens on an overview of every stop before it flies to the first.
    await tick(32);
    expect(screen.queryByRole('status', { name: 'Final stall tour stop' })).toBeNull();
    await tick(900);
    await tick(32);
    expect(annotation().getByText('Island 0 final stall')).toBeTruthy();
    expect(annotation().getByText('1 of 2')).toBeTruthy();
    expect(annotation().getByText('150')).toBeTruthy();
    expect(annotation().getByText('101–251')).toBeTruthy();
    expect(node('attractor-node-1')?.getAttribute('data-toured')).toBe('true');
    expect(camera()).not.toBe(initialCamera);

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
    expect(camera()).toBe(initialCamera);
  });

  it('scopes the tour to visible islands and cancels it when filters change', async () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
    await renderWorkspace('attractors', { result: readyResult() });
    fireEvent.click(islandButton(0));
    fireEvent.click(screen.getByRole('button', { name: 'Tour final stalls' }));
    await act(async () => vi.advanceTimersByTimeAsync(32));
    await act(async () => vi.advanceTimersByTimeAsync(900));
    await act(async () => vi.advanceTimersByTimeAsync(32));
    const stop = within(screen.getByRole('status', { name: 'Final stall tour stop' }));
    expect(stop.getByText('Island 1 final stall')).toBeTruthy();
    expect(stop.getByText('1 of 1')).toBeTruthy();
    // Hiding the last shown island brings every island back, and still ends the tour.
    fireEvent.click(islandButton(1));
    expect(screen.queryByRole('status', { name: 'Final stall tour stop' })).toBeNull();
    expect(islandButton(0).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Tour final stalls' }).disabled).toBe(false);
  });

  it('opens the inspector for a clicked or keyboard-selected location and keeps its episodes scoped by island', async () => {
    await renderWorkspace('attractors', { result: readyResult() });

    const shared = screen.getByRole('button', { name: /^Location #0/ });
    const inspector = within(screen.getByRole('complementary', { name: 'Attractor inspector' }));
    expect(inspector.queryByRole('button', { name: 'About Attractor analysis' })).toBeNull();
    fireEvent.click(shared);
    expect(shared.getAttribute('aria-pressed')).toBe('true');
    expect(inspector.queryByText('Stall episodes', { selector: 'dt' })).toBeNull();
    const gap = (text: string) => inspector.queryByText(text, { selector: '.attractor-episode-head b' });
    expect(gap('100 evals')).toBeTruthy();
    expect(gap('120 evals')).toBeTruthy();
    const stat = (label: string) => inspector.getByText(label, { selector: '.attractor-fact-list dt' }).nextElementSibling?.textContent;
    expect(stat('Improved')).toBe('1');
    expect(stat('Final')).toBe('1');
    expect(stat('Longest stall')).toBe('120 evals');
    expect(inspector.getByText('Final', { selector: '.tag' })).toBeTruthy();
    expect(inspector.queryByText('Representative location')).toBeNull();
    expect(inspector.queryByText('Transitions in / out')).toBeNull();
    const episode = gap('100 evals')!.closest('summary')!;
    fireEvent.click(episode);
    expect(episode.closest('details')?.open).toBe(true);
    const episodeDetails = within(episode.parentElement!);
    const stalledOn = episodeDetails.getByText('Stalled on').parentElement!;
    expect(stalledOn.querySelector('.monospace')?.textContent).toBe('candidate-0-1');
    expect(stalledOn.querySelector('b')?.textContent).toBe('5');
    expect(inspector.getByText('candidate-0-101')).toBeTruthy();
    expect(inspector.queryByText('Outcome')).toBeNull();

    fireEvent.click(islandButton(0));
    expect(inspector.getByRole('heading', { name: 'Location #0' })).toBeTruthy();
    expect(gap('100 evals')).toBeNull();
    expect(gap('120 evals')).toBeTruthy();

    fireEvent.click(islandButton(0));
    const other = screen.getByRole('button', { name: /^Location #1/ });
    fireEvent.keyDown(shared, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(other);
    fireEvent.keyDown(other, { key: 'Enter' });
    expect(inspector.getByRole('heading', { name: 'Location #1' })).toBeTruthy();
    expect(shared.getAttribute('data-related')).toBe('true');
    fireEvent.keyDown(other, { key: 'Escape' });
    expect(inspector.getByRole('heading', { name: 'Stall episodes' })).toBeTruthy();
  });

  it('shows a location’s solution and dimensions, and how each stall followed the island’s previous one', async () => {
    const attractors = makeAttractors();
    // Island 0's second stall comes three improvements after its first, so two improvements in between were beaten too soon to stall.
    attractors.episodes[1] = { ...attractors.episodes[1]!, improvement_ordinal: 3 };
    await renderWorkspace('attractors', { result: resultWithAttractors(attractors) });
    const inspector = within(screen.getByRole('complementary', { name: 'Attractor inspector' }));
    const stat = (label: string) => inspector.getByText(label, { selector: '.attractor-fact-list dt' }).nextElementSibling?.textContent;
    const notes = () => [...document.querySelectorAll('.attractor-step-note')].map((note) => note.textContent);

    fireEvent.click(screen.getByRole('button', { name: /^Location #0/ }));
    expect(stat('Solution')).toBe('[1, 2]');
    expect(stat('Dimensions')).toBe('2');
    expect(notes()).toEqual(['The island’s first stall', 'The island’s first stall']);

    fireEvent.click(screen.getByRole('button', { name: /^Location #1/ }));
    expect(stat('Solution')).toBe('[0, 2]');
    expect(notes()).toEqual(['2 improvements since the island’s previous stall, each beaten before it could stall']);
  });

  it('shows the episodic summary even when all locations are unavailable', async () => {
    const attractors = makeAttractors();
    await renderWorkspace('attractors', {
      result: resultWithAttractors({
        ...attractors,
        nodes: [],
        edges: [],
        episodes: attractors.episodes.map((episode) => ({ ...episode, node_id: null })),
      }),
    });

    expect(screen.getByText('No stall locations could be plotted')).toBeTruthy();
    expect(totals()).toBe('3 stalls at 0 locations · 1 improved · 2 final');
    expect(screen.getByLabelText<HTMLButtonElement>('Zoom in').disabled).toBe(true);
  });

  it.each([
    ['ready', makeAttractors],
    ['empty', makeEmptyAttractors],
  ])('shows the applied settings from the %s result', async (_example, analysis) => {
    const base = makeRun('run-1');
    const run = { ...base, clustering: { ...base.clustering, attractors: { min_stall_evaluations: 80, coordinate_epsilon: 0.03 } } };
    const result = resultWithAttractors({ ...analysis(), settings: { min_stall_evaluations: 175, coordinate_epsilon: 2e-8 } });

    await renderWorkspace('attractors', { run, result });

    const applied = within(screen.getByLabelText('Attractor settings'));
    expect(within(applied.getByTitle(/to count as a stall/)).getByText('175 evaluations')).toBeTruthy();
    expect(within(applied.getByTitle(/share a location/)).getByText('2e-8')).toBeTruthy();
  });
});
