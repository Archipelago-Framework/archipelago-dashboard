import { useSyncExternalStore } from 'react';

// A run page's tabs in display order; the first is where a run opens.
export const RUN_TABS = [
  'overview',
  'search',
  'attractors',
  'optima',
  'convergence',
  'divergence',
  'migration',
  'attribution',
  'lineage',
  'details',
] as const;

export type RunTab = (typeof RUN_TABS)[number];

export const RUN_TAB_LABELS: Record<RunTab, string> = {
  overview: 'Overview',
  search: 'Search',
  attractors: 'Attractors',
  optima: 'Optima',
  migration: 'Migration',
  convergence: 'Convergence',
  divergence: 'Divergence',
  attribution: 'Attribution',
  lineage: 'Lineage',
  details: 'Details',
};

export type Route =
  { name: 'runs' } | { name: 'new'; sourceId?: string } | { name: 'run'; id: string; tab: RunTab; location: string | null } | { name: 'not-found' };

export const runsHref = '/runs';
export const newRunHref = '/runs/new';
export const rerunHref = (id: string) => `${newRunHref}?${new URLSearchParams({ from: id })}`;
export const runHref = (id: string, tab?: RunTab) => `/runs/${encodeURIComponent(id)}${tab ? `/${tab}` : ''}`;
export const locationHref = (id: string, tab: 'search' | 'attractors' | 'optima', location: string | number) =>
  `${runHref(id, tab)}?${new URLSearchParams({ location: String(location) })}`;

const isRunTab = (value: string | undefined): value is RunTab => RUN_TABS.includes(value as RunTab);

function parseRoute({ pathname, searchParams }: URL): Route {
  const segments = pathname.split('/').filter(Boolean);
  const [first, second, third] = segments;
  if (first !== 'runs' || segments.length > 3) return { name: 'not-found' };
  if (second === 'new') {
    const sourceId = searchParams.get('from');
    return sourceId ? { name: 'new', sourceId } : { name: 'new' };
  }
  if (second) {
    const tab = isRunTab(third) ? third : RUN_TABS[0];
    const linkable = tab === 'search' || tab === 'attractors' || tab === 'optima';
    return { name: 'run', id: decodeURIComponent(second), tab, location: linkable ? searchParams.get('location') : null };
  }
  return { name: 'runs' };
}

// pushState fires no event of its own, so navigate() announces it for useRoute.
const NAVIGATED = 'archipelago:navigate';

export function navigate(href: string) {
  if (href === window.location.pathname + window.location.search) return;
  window.history.pushState(null, '', href);
  window.dispatchEvent(new Event(NAVIGATED));
}

const subscribe = (onChange: () => void) => {
  window.addEventListener('popstate', onChange);
  window.addEventListener(NAVIGATED, onChange);
  return () => {
    window.removeEventListener('popstate', onChange);
    window.removeEventListener(NAVIGATED, onChange);
  };
};

export function useRoute(): Route {
  return parseRoute(new URL(useSyncExternalStore(subscribe, () => window.location.href)));
}
