import { useEffect, useSyncExternalStore, type RefObject } from 'react';

import { newRunHref } from '@/route.ts';

import Icon from './Icon.tsx';
import Link from './Link.tsx';

import './new-run-fab.css';

// Whether the current page is showing its own New run button, which the floating one then stays out of the way of.
let pageButtonShown = false;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const setPageButtonShown = (shown: boolean) => {
  pageButtonShown = shown;
  listeners.forEach((listener) => listener());
};

// Hides the floating New run button while this element, holding the page's own New run button, is on screen.
export function useOwnNewRunButton(ref: RefObject<Element | null>) {
  useEffect(() => {
    if (!ref.current) return;
    const observer = new IntersectionObserver(([entry]) => setPageButtonShown(entry!.isIntersecting));
    observer.observe(ref.current);
    return () => {
      observer.disconnect();
      setPageButtonShown(false);
    };
  }, [ref]);
}

// The phone's way to start a run from anywhere, floating over the bottom-right corner of the page.
export default function NewRunFab({ hidden }: { hidden: boolean }) {
  const covered = useSyncExternalStore(subscribe, () => pageButtonShown);
  // Stays mounted while hidden, so it can animate out as well as in.
  const away = hidden || covered;
  return (
    <Link
      className={`button button-primary new-run-fab${away ? ' new-run-fab-away' : ''}`}
      href={newRunHref}
      aria-label="New run"
      aria-hidden={away}
      tabIndex={away ? -1 : undefined}
    >
      <Icon name="plus" size={22} stroke={2} />
    </Link>
  );
}
