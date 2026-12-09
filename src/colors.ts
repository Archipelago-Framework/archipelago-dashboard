// Ten distinct island colours; beyond ten islands they repeat.
const ISLAND_COLORS = ['#3987e5', '#d95926', '#199e70', '#c98500', '#d55181', '#008300', '#8f6ae0', '#16a0bd', '#a5713f', '#9aa524'];

export const islandColor = (island: number) => ISLAND_COLORS[island % ISLAND_COLORS.length]!;

// Line colours for island pairs, apart from the island colours so a pair never reads as one island. Ordered so
// neighbouring pairs contrast; sixteen cover the fifteen pairs of six islands, and larger runs repeat them.
const PAIR_COLORS = [
  '#ededed',
  '#fbbf24',
  '#a78bfa',
  '#34d399',
  '#f472b6',
  '#38bdf8',
  '#f87171',
  '#a3e635',
  '#818cf8',
  '#fb923c',
  '#5eead4',
  '#e879f9',
  '#fde047',
  '#60a5fa',
  '#4ade80',
  '#d8b4fe',
];

export const pairColor = (index: number) => PAIR_COLORS[index % PAIR_COLORS.length]!;

// The mockup's heatmap shades, from dark (low) to light (high).
const HEAT = ['#13243a', '#0d366b', '#104281', '#184f95', '#1c5cab', '#256abf', '#2a78d6', '#3987e5', '#5598e7', '#6da7ec', '#86b6ef', '#9ec5f4'];

const heatStep = (t: number) => Math.max(0, Math.min(HEAT.length - 1, Math.round(t * (HEAT.length - 1))));

export const heatColor = (t: number) => HEAT[heatStep(t)]!;

// Shades from the eighth on are light enough to need dark text.
export const heatInk = (t: number) => (heatStep(t) >= 7 ? '#0b1220' : '#f5f7fb');

export const heatGradient = () => `linear-gradient(90deg, ${HEAT.join(', ')})`;

// A #rrggbb colour's red, green and blue, from 0 to 255.
export const hexChannels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
