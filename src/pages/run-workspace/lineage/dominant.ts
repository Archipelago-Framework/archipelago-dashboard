import type { LineageMoment, LineageStep } from '@/types.ts';

// Most moves marked on the lineage, keeping the ones that carried the most of the best.
export const MOVES_MARKED = 12;
// Marks closer than this, in pixels, stack on separate rows.
export const MARK_GAP = 22;

// `before` is the previous step on the lineage.
export type Moment = { step: LineageStep; kind: LineageMoment; before: LineageStep | null };
type Point = { x: number; y: number };

export function momentsOf(line: LineageStep[]): { moments: Moment[]; migrations: number } {
  const moments = line.flatMap((step, i) => step.moments.map((kind) => ({ step, kind, before: line[i - 1] ?? null })));
  return { moments, migrations: moments.filter((moment) => moment.kind === 'migration').length };
}

export function markedMoments(moments: Moment[]) {
  const moves = moments.filter((moment) => moment.kind === 'migration');
  const kept = new Set([...moves].sort((a, b) => b.step.share - a.step.share).slice(0, MOVES_MARKED));
  return moments.filter((moment) => moment.kind !== 'migration' || kept.has(moment));
}

// Each island counts its own generations, so a step can read earlier than the one before it.
// Placing each step at the latest generation seen so far keeps the line in order.
export function placedGenerations(line: LineageStep[]) {
  const placed = new Map<LineageStep, number>();
  const end = line.at(-1)?.generation ?? 0;
  let latest = 0;
  for (const step of line) {
    latest = Math.min(Math.max(latest, step.generation), end);
    placed.set(step, latest);
  }
  return placed;
}

// A row per mark so marks closer than MARK_GAP never overlap; xs must be sorted.
export function markRows(xs: number[]) {
  const rows: number[] = [];
  return xs.map((x) => {
    let row = rows.findIndex((right) => x - right >= MARK_GAP);
    if (row < 0) row = rows.length < 3 ? rows.length : rows.indexOf(Math.min(...rows));
    rows[row] = x;
    return row;
  });
}

// The y where the S-curve from a to b crosses x, found by bisection.
function curveY(a: Point, b: Point, x: number) {
  const middle = (a.x + b.x) / 2;
  const along = (t: number, p: number, q: number, r: number, s: number) =>
    (1 - t) ** 3 * p + 3 * (1 - t) ** 2 * t * q + 3 * (1 - t) * t ** 2 * r + t ** 3 * s;
  let [low, high] = [0, 1];
  for (let i = 0; i < 30; i++) {
    const t = (low + high) / 2;
    if (along(t, a.x, middle, middle, b.x) < x) low = t;
    else high = t;
  }
  return along(low, a.y, a.y, b.y, b.y);
}

// A line through the points curved like the bands, and its y at any x along it.
export function curveThrough(points: Point[]) {
  const path = points
    .map((point, i) => {
      if (!i) return `M${point.x},${point.y}`;
      const before = points[i - 1]!;
      const middle = (before.x + point.x) / 2;
      return `C${middle},${before.y} ${middle},${point.y} ${point.x},${point.y}`;
    })
    .join(' ');
  const yAt = (x: number) => {
    const after = points.findIndex((point) => point.x > x);
    if (after <= 0) return (after === 0 ? points[0]! : points.at(-1)!).y;
    return curveY(points[after - 1]!, points[after]!, x);
  };
  return { path, yAt };
}
