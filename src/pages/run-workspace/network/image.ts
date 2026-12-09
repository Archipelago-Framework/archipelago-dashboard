import type { Run } from '@/types.ts';

import { saveViewerImage } from '@/pages/run-workspace/viewer/image.ts';

type Snapshot = Parameters<typeof saveViewerImage>[0];

// Saves the network as drawn, named for the height it shows.
export function saveNetworkImage(snapshot: Snapshot, run: Run, height: string) {
  // Best fitness -> Best Fitness View
  const view = `${height.replace(/\b\w/g, (letter) => letter.toUpperCase())} View`;
  return saveViewerImage(snapshot, run, view, 'network');
}
