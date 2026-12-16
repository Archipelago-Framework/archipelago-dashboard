import { useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';

import { reducedMotion } from '@/style.ts';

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
  | { name: 'runs' }
  | { name: 'new'; sourceId?: string }
  | { name: 'run'; id: string; tab: RunTab; location: string | null }
  | { name: 'login'; next: string | null }
  | { name: 'signup'; next: string | null }
  | { name: 'not-found' };

export const runsHref = '/runs';
export const loginHref = '/login';
export const signupHref = '/signup';

export const authHref = (page: string, next: string | null) => (next ? `${page}?${new URLSearchParams({ next })}` : page);
export const newRunHref = '/runs/new';
export const rerunHref = (id: string) => `${newRunHref}?${new URLSearchParams({ from: id })}`;
export const runHref = (id: string, tab?: RunTab) => `/runs/${encodeURIComponent(id)}${tab ? `/${tab}` : ''}`;
export const locationHref = (id: string, tab: 'search' | 'attractors' | 'optima', location: string | number) =>
  `${runHref(id, tab)}?${new URLSearchParams({ location: String(location) })}`;

const isRunTab = (value: string | undefined): value is RunTab => RUN_TABS.includes(value as RunTab);

// Where to go after logging in, kept only if it is a page of this dashboard, as OWASP advises against open redirects.
// The browser's own parsing decides, so disguises such as "//site", "/\site" or hidden tabs resolve to another origin and are dropped.
function safeNext(value: string | null): string | null {
  if (!value?.startsWith('/')) return null;
  const url = new URL(value, window.location.origin);
  if (url.origin !== window.location.origin) return null;
  const page = url.pathname.split('/').filter(Boolean)[0];
  return page === 'login' || page === 'signup' ? null : url.pathname + url.search;
}

function parseRoute({ pathname, searchParams }: URL): Route {
  const segments = pathname.split('/').filter(Boolean);
  const [first, second, third] = segments;
  if (segments.length === 1 && (first === 'login' || first === 'signup')) return { name: first, next: safeNext(searchParams.get('next')) };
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

// `replace` is for redirects, so Back doesn't return to a page that would only redirect again.
export function navigate(href: string, { replace = false } = {}) {
  if (href === window.location.pathname + window.location.search) return;
  window.history[replace ? 'replaceState' : 'pushState'](null, '', href);
  window.dispatchEvent(new Event(NAVIGATED));
}

let latestTransition = 0;

// Navigates through a view transition; the CSS for `[data-nav]` on the root decides how the old page gives way to the new.
export function navigateAnimated(href: string) {
  if (!document.startViewTransition || reducedMotion()) return navigate(href);
  const root = document.documentElement;
  const token = ++latestTransition;
  root.dataset.nav = '';
  const transition = document.startViewTransition(() => flushSync(() => navigate(href)));
  void transition.finished.finally(() => {
    if (token === latestTransition) delete root.dataset.nav;
  });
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
