import { DEFAULT_NODE_SIZE } from './plot.ts';

// What the reader sets. The tab adds the hovered island, the selection and the tour to make the view.
export type Settings = {
  nodeSize: number;
  colourScale: 'linear' | 'log';
  showTransitions: boolean;
  showFinalStalls: boolean;
  hiddenIslands: number[];
};

export const DEFAULT_SETTINGS: Settings = {
  nodeSize: DEFAULT_NODE_SIZE,
  colourScale: 'log',
  showTransitions: true,
  showFinalStalls: true,
  hiddenIslands: [],
};
