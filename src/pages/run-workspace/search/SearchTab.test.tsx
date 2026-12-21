import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import type { LiveGraphState } from '@/api/events.ts';
import type { ResultQuery } from '@/pages/run-workspace/shared.tsx';
import type { Camera } from '@/pages/run-workspace/viewer/graph/camera.ts';
import { DEFAULT_SETTINGS } from '@/pages/run-workspace/viewer/graph/settings.ts';
import { makeResult, makeRun } from '@/test/fixtures.ts';
import type { Run } from '@/types.ts';

import SearchTab, { type SavedCamera } from './SearchTab.tsx';

// WebGL isn't available here, so each renderer only records the camera it started from and its view resets.
const renderers = vi.hoisted(() => [] as { start: unknown; resets: number }[]);
vi.mock('@/pages/run-workspace/viewer/graph/renderer.ts', () => ({
  createRenderer: (_canvas: unknown, _overlay: unknown, _events: unknown, start: unknown) => {
    const made = { start, resets: 0 };
    renderers.push(made);
    return {
      setScene: () => {},
      setSettings: () => {},
      flyTo: () => {},
      resetView: () => made.resets++,
      zoomBy: () => {},
      toggleTour: () => {},
      pauseTour: () => {},
      snapshot: () => ({ image: document.createElement('canvas'), scale: 1 }),
      camera: () => ({ tag: `camera-${renderers.indexOf(made)}` }) as unknown as Camera,
      destroy: () => {},
    };
  },
}));

const stream = vi.hoisted(() => ({ graph: null as LiveGraphState['graph'] }));
vi.mock('@/api/events.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api/events.ts')>();
  return {
    ...actual,
    useLiveGraph: (id: string, enabled: boolean) => ({
      ...actual.useLiveGraph(id, false),
      graph: enabled ? stream.graph : null,
      maximising: false,
      connection: 'open' as const,
    }),
  };
});

const result = makeResult();
const loading = { data: undefined, isError: false, isPending: true } as unknown as ResultQuery;
const loaded = { data: result, isError: false, isPending: false } as unknown as ResultQuery;

function open() {
  const client = new QueryClient();
  const cameraRef: { current: SavedCamera | null } = { current: null };
  const ui = (run: Run, query: ResultQuery) => (
    <SearchTab run={run} result={query} location={null} settings={DEFAULT_SETTINGS} onSettingsChange={() => {}} cameraRef={cameraRef} />
  );
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  renderers.length = 0;
  stream.graph = result.search.graph;
  const view = render(ui(makeRun('run-1', { status: 'running' }), loading), { wrapper });
  return { cameraRef, show: (run: Run, query: ResultQuery) => act(() => view.rerender(ui(run, query))) };
}

describe('search tab, live to final', () => {
  it('starts the view over when the final graph replaces the live one', async () => {
    const { show } = open();
    await show(makeRun('run-1', { status: 'done' }), loaded);
    expect(renderers).toHaveLength(1);
    expect(renderers[0]!.resets).toBe(1);
  });

  it('does not reopen the final graph on the live camera when the result loads after the run is done', async () => {
    const { show, cameraRef } = open();
    await show(makeRun('run-1', { status: 'done' }), loading);
    expect(cameraRef.current?.live).toBe(true);
    await show(makeRun('run-1', { status: 'done' }), loaded);
    expect(renderers).toHaveLength(2);
    expect(renderers[1]!.start).toBeUndefined();
  });
});
