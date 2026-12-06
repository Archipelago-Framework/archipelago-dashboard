import type { BestLineage } from '@/types.ts';

// One decimal by default, so nearby shares don't print the same.
export const percent = (share: number, decimals = 1) => {
  const step = 10 ** -decimals;
  if (share > 0 && share * 100 < step) return `<${step}%`;
  if (share < 1 && share * 100 > 100 - step) return `>${(100 - step).toFixed(decimals)}%`;
  return `${share === 0 || share === 1 ? share * 100 : (share * 100).toFixed(decimals)}%`;
};

export const foreignShare = (lineage: BestLineage) => 1 - (lineage.founders.find((founder) => founder.island_id === lineage.island_id)?.share ?? 0);
