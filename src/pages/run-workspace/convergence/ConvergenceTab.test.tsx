import { cleanup, fireEvent, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { makeResult } from '@/test/fixtures.ts';
import { button, findButton, renderWorkspace } from '@/test/workspace.tsx';
import type { Convergence } from '@/types.ts';

const pressed = (name: string) => button(name).getAttribute('aria-pressed');

describe('ConvergenceTab', () => {
  it('marks the island that reached a shared best first, and says the tie', async () => {
    await renderWorkspace('convergence');

    const badge = screen.getByText('Run best');
    expect(badge.closest('tr')!.textContent).toContain('Island 1');
    expect(badge.getAttribute('title')).toBe("2 islands ended on the run's best value; this one reached it first.");
  });

  it('turns off the log scale for a metric with values at or below zero, and back on for one without', async () => {
    await renderWorkspace('convergence');
    expect(pressed('Log')).toBe('true');

    fireEvent.click(button('Mean fitness'));
    expect(button('Log')).toHaveProperty('disabled', true);
    expect(pressed('Linear')).toBe('true');

    fireEvent.click(button('Best so far'));
    expect(pressed('Log')).toBe('true');
  });

  it('starts a maximising run on a linear scale and reads higher as better', async () => {
    await renderWorkspace('convergence', { result: makeResult({ run: { ...makeResult().run, maximising: true } }) });

    expect(pressed('Linear')).toBe('true');
    expect(screen.getByText('Higher is better')).toBeTruthy();
  });

  it('shades each island’s mean ± one standard deviation behind the Spread switch, for mean fitness only', async () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(720);
    await renderWorkspace('convergence');
    const bands = () => document.querySelectorAll('.chart path[fill-opacity]').length;
    expect(findButton(/^Spread/)).toBeUndefined();

    fireEvent.click(button('Mean fitness'));
    const spread = button(/^Spread/);
    expect(spread.getAttribute('aria-checked')).toBe('false');
    expect(bands()).toBe(0);

    fireEvent.click(spread);
    expect(bands()).toBeGreaterThan(0);
    expect(screen.getByText(/^Band around each line/)).toBeTruthy();

    fireEvent.click(button('Best so far'));
    expect(findButton(/^Spread/)).toBeUndefined();
    expect(bands()).toBe(0);
  });

  it('still shades the spread on a log axis when the deviation is larger than the mean', async () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(720);
    const { history } = makeResult();
    await renderWorkspace('convergence', {
      result: makeResult({ history: { ...history, mean: history.mean.map(() => 4), std: history.std.map(() => 47) } }),
    });
    fireEvent.click(button('Mean fitness'));
    expect(pressed('Log')).toBe('true');

    fireEvent.click(button(/^Spread/));
    expect(document.querySelectorAll('.chart path[fill-opacity]').length).toBeGreaterThan(0);
  });

  it('says how many individuals diversity was measured on only when the runner sampled them', async () => {
    const result = makeResult();
    await renderWorkspace('convergence', { result });
    fireEvent.click(button('Diversity'));
    expect(screen.queryByText(/sampled on/)).toBeNull();

    cleanup();
    await renderWorkspace('convergence', {
      result: { ...result, history: { ...result.history, diversity_sample_size: result.history.island.map(() => 30) } },
    });
    fireEvent.click(button('Diversity'));
    expect(screen.getByText(/\(sampled on 30 individuals\) · higher means a more varied population$/)).toBeTruthy();
  });

  it('keeps at least one island on the chart', async () => {
    await renderWorkspace('convergence');

    fireEvent.click(button('Island 0'));
    fireEvent.click(button('Island 1'));
    fireEvent.click(button('Island 2'));

    expect([0, 1, 2].map((island) => pressed(`Island ${island}`))).toEqual(['false', 'false', 'true']);
  });

  it('hides the chart switch when the runner stopped no island on stagnation, even one that went the limit without improving', async () => {
    const result = makeResult();
    result.islands = result.islands.map((island) => ({ ...island, end: { ...island.end!, reason: 'max_evaluations' } }));
    await renderWorkspace('convergence', { result });

    expect(findButton('Stagnation')).toBeUndefined();
    expect(screen.queryByText('Stagnated')).toBeNull();
  });

  it('flags the islands the runner stopped on stagnation, and none when the run has no island ends', async () => {
    const flagged = () =>
      [...document.querySelectorAll('.stagnation-flag')].map(
        (flag) =>
          flag
            .closest('tr')!
            .querySelector('.island-cell')!
            .textContent!.match(/^Island \d+/)![0]
      );
    const result = makeResult();
    // The logs show island 2 improving in its last generation, but below the runner's tolerance, so the runner's count
    // and stop reason are what the table shows. Island 1 went 2 generations without but used up its budget.
    result.islands = result.islands.map(({ island, best, end }) => ({
      island,
      best,
      end: island === 2 ? { ...end!, reason: 'stagnation', since_improvement: 2 } : { ...end!, reason: 'max_evaluations' },
    }));
    await renderWorkspace('convergence', { result });
    expect(flagged()).toEqual(['Island 2']);
    expect(document.querySelector('.stagnation-flag')!.parentElement!.textContent).toBe('2 generations (40%)Stagnated');

    cleanup();
    await renderWorkspace('convergence', { result: makeResult({ islands: makeResult().islands.map((island) => ({ ...island, end: null })) }) });
    expect(flagged()).toEqual([]);
  });

  it('labels stagnated islands and lets users turn their chart markers on without redrawing their lines', async () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(720);
    const result = makeResult();
    result.islands = result.islands.map((island) =>
      island.island === 0 ? { ...island, end: { ...island.end!, reason: 'max_evaluations' } } : island
    );
    result.history.mean[result.history.island.findIndex((island, i) => island === 1 && result.history.generation[i] === 4)] = null;
    await renderWorkspace('convergence', { result });

    const markers = button('Stagnation');
    const firstLine = document.querySelector('.chart-line');
    const firstCross = document.querySelector('.chart-end-cross')!;
    expect(markers.closest('.chart-card')).toBeTruthy();
    expect(markers.getAttribute('aria-checked')).toBe('false');
    expect(firstCross.getAttribute('data-visible')).toBe('false');
    expect(screen.getByTitle('Stagnation limit: 2 generations').textContent).toBe('Stagnated');
    expect(screen.queryByText('Island stopped at the stagnation limit')).toBeNull();

    fireEvent.click(markers);
    expect(markers.getAttribute('aria-checked')).toBe('true');
    expect(firstCross.getAttribute('data-visible')).toBe('true');
    expect(document.querySelector('.chart-line')).toBe(firstLine);
    expect(screen.getByText('Island stopped at the stagnation limit')).toBeTruthy();

    fireEvent.click(markers);
    expect(document.querySelector('.chart-end-cross')).toBe(firstCross);
    expect(firstCross.getAttribute('data-visible')).toBe('false');
    expect(screen.queryByText('Island stopped at the stagnation limit')).toBeNull();
    fireEvent.click(markers);

    fireEvent.click(button('Mean fitness'));
    fireEvent.click(button('Generations'));
    const crosses = document.querySelectorAll('.chart-end-cross');
    const islandLine = document.querySelectorAll('.chart-line')[1]!;
    const lastPlottedPoint = islandLine.getAttribute('d')!.split('L').at(-1);
    expect(crosses).toHaveLength(1);
    expect(crosses[0]).not.toBe(firstCross);
    expect(crosses[0]!.getAttribute('transform')).toBe(`translate(${lastPlottedPoint})`);

    fireEvent.click(button('Island 1'));
    expect(document.querySelector('.chart-end-cross')).toBeNull();
    fireEvent.click(button('Island 1'));
    expect(document.querySelector('.chart-end-cross')?.getAttribute('data-visible')).toBe('true');
  });

  it('only calls it convergence when the run had time left after it, not when it was still improving at the end', async () => {
    await renderWorkspace('convergence');
    expect(screen.getByText(/^Estimated convergence: /)).toBeTruthy();

    // Island 1 now keeps improving until the last generation, where it reaches the run's best of 55.
    // The worker puts the 99% and 99.9% points there, with nothing of the run after them.
    const result = makeResult();
    const last = { island: 1, fitness: 55, after: 0 };
    const levels = [0.99, 0.999].map((share) => ({ share, generation: { ...last, x: 4 }, evaluations: { ...last, x: 50 } }));
    const convergence = { ...(result.analyses.convergence as Convergence), final_fitness: 55, levels };
    await renderWorkspace('convergence', { result: { ...result, analyses: { ...result.analyses, convergence } } });
    expect(screen.getByText('No estimated convergence: the run was still improving at the end')).toBeTruthy();
  });

  it('falls back to generations when the runner logged no evaluation counts', async () => {
    const result = makeResult();
    await renderWorkspace('convergence', {
      result: { ...result, history: { ...result.history, evaluations: result.history.evaluations.map(() => null) } },
    });

    expect(button('Evaluations')).toHaveProperty('disabled', true);
    expect(pressed('Generations')).toBe('true');
  });
});
