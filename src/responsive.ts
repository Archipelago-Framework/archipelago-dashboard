import { useEffect, useState, useSyncExternalStore, type RefObject } from 'react';

function mediaQuery(query: string) {
  function subscribe(onChange: () => void) {
    const media = window.matchMedia?.(query);
    media?.addEventListener('change', onChange);
    return () => media?.removeEventListener('change', onChange);
  }
  const matches = () => window.matchMedia?.(query).matches ?? false;
  return function useMediaQuery() {
    return useSyncExternalStore(subscribe, matches);
  };
}

export const useCompactLayout = mediaQuery('(max-width: 960px)');
export const usePhoneLayout = mediaQuery('(max-width: 640px)');

export const useCoarsePointer = mediaQuery('(pointer: coarse)');

// Calls back as the element comes within 200px of the screen and as it leaves, so work for it can resume before it scrolls into view.
export function watchOnScreen(element: Element, onChange: (onScreen: boolean) => void) {
  const observer = new IntersectionObserver(([entry]) => onChange(entry!.isIntersecting), { rootMargin: '200px' });
  observer.observe(element);
  return () => observer.disconnect();
}

export function useOnScreen(ref: RefObject<Element | null>) {
  const [onScreen, setOnScreen] = useState(true);
  useEffect(() => (ref.current ? watchOnScreen(ref.current, setOnScreen) : undefined), [ref]);
  return onScreen;
}
