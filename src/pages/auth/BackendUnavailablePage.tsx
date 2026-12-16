import { islandColor } from '@/colors.ts';
import { seeded, type Point } from '@/drawing.ts';
import { vars } from '@/style.ts';

import './backend-unavailable.css';

function island(random: () => number, centre: Point) {
  const rings: [number, number][] = [
    [0, 1],
    [21, 6],
    [42, 10],
  ];
  const dots = rings.flatMap(([radius, count]) => {
    const turn = random() * Math.PI * 2;
    return Array.from({ length: count }, (_, k): Point => {
      const angle = turn + (k / count) * Math.PI * 2 + (random() - 0.5) * 0.5;
      const distance = radius + (random() - 0.5) * 9;
      return [centre[0] + Math.cos(angle) * distance, centre[1] + Math.sin(angle) * distance * 0.85];
    });
  });
  const gap = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const edges = new Map<string, [Point, Point]>();
  dots.forEach((dot, i) =>
    dots
      .map((other, j) => ({ j, d: gap(dot, other) }))
      .filter(({ j }) => j !== i)
      .sort((a, b) => a.d - b.d)
      .slice(0, 2)
      .forEach(({ j }) => edges.set([i, j].sort().join('-'), [dot, dots[j]!]))
  );
  return { dots, edges: [...edges.values()] };
}

const lerp = (a: Point, b: Point, t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

function brokenRoute(from: Point, control: Point, to: Point, breakStart: number, breakEnd: number) {
  const at = (t: number) => lerp(lerp(from, control, t), lerp(control, to, t), t);
  const path = (a: Point, c: Point, b: Point) => `M${a[0]},${a[1]} Q${c[0]},${c[1]} ${b[0]},${b[1]}`;
  const near = path(from, lerp(from, control, breakStart), at(breakStart));
  const far = path(at(breakEnd), lerp(control, to, breakEnd), to);
  return { near, far, breakAt: at(breakStart), gapMiddle: at((breakStart + breakEnd) / 2) };
}

function IslandsOutOfReach() {
  const random = seeded('backend-unavailable');
  const ours = island(random, [80, 130]);
  const theirs = island(random, [380, 130]);
  const route = brokenRoute([112, 100], [230, -14], [348, 100], 0.42, 0.6);
  const [gx, gy] = route.gapMiddle;
  return (
    <svg className="out-of-reach" viewBox="0 0 460 200" aria-hidden="true">
      <path className="out-of-reach-route" d={route.near} />
      <path className="out-of-reach-route out-of-reach-route-far" d={route.far} />
      {ours.edges.map(([a, b], i) => (
        <line key={i} className="out-of-reach-edge" x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={islandColor(0)} />
      ))}
      {ours.dots.map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r={5} fill={islandColor(0)} />
      ))}
      {theirs.edges.map(([a, b], i) => (
        <line key={i} className="out-of-reach-edge out-of-reach-edge-lost" x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} />
      ))}
      {theirs.dots.map(([x, y], i) => (
        <circle key={i} className="out-of-reach-lost" cx={x} cy={y} r={5} style={vars({ '--d': `${i * 0.15}s` })} />
      ))}
      <circle className="out-of-reach-ripple" cx={route.breakAt[0]} cy={route.breakAt[1]} r={9} />
      <path className="out-of-reach-cut" d={`M${gx - 5},${gy - 5} L${gx + 5},${gy + 5} M${gx + 5},${gy - 5} L${gx - 5},${gy + 5}`} />
      {[0, 1].map((i) => (
        <circle key={i} className="out-of-reach-migrant" r={3.5} style={vars({ offsetPath: `path("${route.near}")`, '--d': `${i * -1.4}s` })} />
      ))}
    </svg>
  );
}

// The backend didn't answer, so whether anyone is logged in is unknown; Try again goes straight in once it is back.
export default function BackendUnavailablePage({ onRetry, retrying }: { onRetry: () => void; retrying: boolean }) {
  return (
    <div className="backend-unavailable">
      <div className="backend-unavailable-brand">
        <img src="/favicon.svg" alt="" width="28" height="28" />
        <span>Archipelago</span>
      </div>
      <IslandsOutOfReach />
      <h1>Lost contact with Archipelago</h1>
      <p>Archipelago isn&apos;t answering right now, most likely because it&apos;s restarting. Your runs are safe, so try again in a moment.</p>
      <button type="button" className="button button-primary backend-unavailable-retry" disabled={retrying} onClick={onRetry}>
        {retrying && <span className="button-spinner" />}
        {retrying ? 'Trying again' : 'Try again'}
      </button>
    </div>
  );
}
