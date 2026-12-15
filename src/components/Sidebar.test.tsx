import { act, cleanup, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { mockBackend } from '@/test/backend.ts';
import { makeRun } from '@/test/fixtures.ts';
import { renderWithQuery } from '@/test/query.tsx';

import Sidebar from './Sidebar.tsx';

async function renderWith(runs = [makeRun('run-1')]) {
  mockBackend({ 'GET /runs': () => ({ body: { runs, next_cursor: null } }) });
  renderWithQuery(<Sidebar route={{ name: 'runs' }} />);
  await act(async () => {});
}

describe('Sidebar recent runs', () => {
  // jsdom lays nothing out, so the list's and a row's heights are given here.
  it('shows only as many of the newest runs as fit whole in the list', async () => {
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this.tagName === 'NAV' ? 300 : 0;
    });
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this.tagName === 'A' ? 46 : 0;
    });
    const runs = Array.from({ length: 15 }, (_, i) => makeRun(`run-${i}`));
    await renderWith(runs);

    // 300 px holds six 46 px rows; a seventh would be cut off.
    const links = screen.getByRole('navigation', { name: 'Recent runs' }).querySelectorAll('a');
    expect(links).toHaveLength(6);
    expect(links[0]!.getAttribute('href')).toBe('/runs/run-0');
  });
});

describe('Sidebar hiding and resizing', () => {
  beforeEach(() => localStorage.clear());

  const sidebar = () => document.querySelector('aside')!;
  const press = (key: string, target: Element) =>
    act(() => {
      target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    });

  it('hides with its button, remembers it across reloads, and shows again from the page', async () => {
    await renderWith();

    await act(() => screen.getByRole('button', { name: 'Hide sidebar' }).click());
    expect(sidebar().classList).toContain('sidebar-collapsed');
    expect(localStorage.getItem('sidebar-collapsed')).toBe('true');

    cleanup();
    await renderWith();
    expect(sidebar().classList).toContain('sidebar-collapsed');

    await act(() => screen.getByRole('button', { name: 'Show sidebar' }).click());
    expect(sidebar().classList).not.toContain('sidebar-collapsed');
    expect(localStorage.getItem('sidebar-collapsed')).toBe('false');
  });

  it('keeps a resized width within its limits and remembers it', async () => {
    localStorage.setItem('sidebar-width', '350');
    await renderWith();
    const edge = screen.getByRole('separator', { name: 'Resize sidebar' });

    await press('ArrowRight', edge);
    await press('ArrowRight', edge);
    expect(edge.getAttribute('aria-valuenow')).toBe('360');
    expect(localStorage.getItem('sidebar-width')).toBe('360');
    expect(document.documentElement.style.getPropertyValue('--sidebar-w')).toBe('360px');
  });
});
