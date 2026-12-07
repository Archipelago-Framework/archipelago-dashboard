import { useSyncExternalStore } from 'react';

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
