import type { MigrationOutcomes } from '@/types.ts';

// Against the receiving island's leader: the migrant itself was better, or a descendant was before the next delivery, or neither.
export type Beat = 'arrived' | 'descendant' | 'none';
// The receiving island's leader a few generations later: whether it descends from the migrant, and whether it is better.
export type Trace = 'better' | 'notBetter' | 'none' | 'unknown';
// One migrant's delivery, its scores and where they put it.
export type Classified = {
  generation: number;
  source: number;
  target: number;
  migrant: number;
  baseline: number | null;
  descendant_before_next: number | null;
  beat: Beat;
  trace: Trace;
};

export const BEAT: Record<Beat, { label: string; color: string }> = {
  arrived: { label: 'Arrived better', color: '#3fb68b' },
  descendant: { label: 'Descendant better', color: '#a6e0c6' },
  none: { label: 'Neither', color: '#5b6472' },
};
export const TRACE: Record<Trace, { label: string; color: string }> = {
  better: { label: 'In a better leader', color: '#76d9fc' },
  notBetter: { label: 'In the leader, not better', color: '#b39dff' },
  none: { label: 'Not in the leader', color: '#8b95a5' },
  unknown: { label: 'Can’t be traced', color: '#3f4652' },
};
export const BEAT_KEYS = Object.keys(BEAT) as Beat[];
export const TRACE_KEYS = Object.keys(TRACE) as Trace[];

function beats(value: number | null, baseline: number | null, maximising: boolean): boolean {
  return value !== null && baseline !== null && (maximising ? value > baseline : value < baseline);
}

// Positive when the value is better than the baseline, in the run's direction.
function gain(value: number | null, baseline: number | null, maximising: boolean): number | null {
  return value === null || baseline === null ? null : maximising ? value - baseline : baseline - value;
}

export function classify(outcomes: MigrationOutcomes, maximising: boolean): Classified[] {
  return outcomes.migrant.map((migrant, i) => {
    const baseline = outcomes.baseline[i]!;
    const descendant = outcomes.descendant_before_next[i]!;
    const reached = outcomes.reached_leader[i]!;
    const beat: Beat = beats(migrant, baseline, maximising) ? 'arrived' : beats(descendant, baseline, maximising) ? 'descendant' : 'none';
    const trace: Trace =
      reached === null ? 'unknown' : !reached ? 'none' : beats(outcomes.leader_after[i]!, baseline, maximising) ? 'better' : 'notBetter';
    return {
      generation: outcomes.generation[i]!,
      source: outcomes.source[i]!,
      target: outcomes.target[i]!,
      migrant,
      baseline,
      descendant_before_next: descendant,
      beat,
      trace,
    };
  });
}

export function countBy<K extends string>(items: Classified[], pick: (item: Classified) => K, keys: readonly K[]): Record<K, number> {
  const counts = Object.fromEntries(keys.map((key) => [key, 0])) as Record<K, number>;
  for (const item of items) counts[pick(item)]++;
  return counts;
}

// A migrant's two gains against the island's leader, positive when better; null when a score is missing.
export type Gains = { item: Classified; arrival: number | null; descendant: number | null };

export function gainsOf(items: Classified[], maximising: boolean): Gains[] {
  return items.map((item) => ({
    item,
    arrival: gain(item.migrant, item.baseline, maximising),
    descendant: gain(item.descendant_before_next, item.baseline, maximising),
  }));
}

// A square-root scale that keeps its sign, so small gains near zero stay apart from the big ones.
export const signedRoot = (value: number) => Math.sign(value) * Math.sqrt(Math.abs(value));

// Round values for a signed square-root axis that reaches extent, as gains to label.
export function rootTicks(extent: number): number[] {
  if (!(extent > 0)) return [0];
  const power = 10 ** Math.floor(Math.log10(extent));
  const top = Math.floor(extent / power) * power;
  const quarter = Math.round((top / 4) * 10) / 10;
  const inner = [quarter, top].filter((value, i, all) => value > 0 && all.indexOf(value) === i);
  return [...inner.map((value) => -value).reverse(), 0, ...inner];
}
