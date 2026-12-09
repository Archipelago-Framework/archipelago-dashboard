import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';

import { fitness, numberFormat } from '@/format.ts';
import { IslandSwatch } from '@/pages/run-workspace/shared.tsx';
import { TOUR_TIMING } from '@/pages/run-workspace/viewer/tour.tsx';
import type { AttractorAnalysis } from '@/types.ts';

import { locationLabel, type PlotScope } from './plot.ts';
import type { AttractorCamera, Motion } from './useAttractorCamera.ts';

import './tour.css';

type Episode = AttractorAnalysis['episodes'][number];
type LocatedStall = Episode & { node_id: string };
export type TourPlayback = { session: number; step: number; paused: boolean };
export type StallTour = TourPlayback & { stop: LocatedStall | null; total: number };

// A pan and zoom along the path that pulls back on a long hop and comes in again, as maps fly (van Wijk and Nuij).
// The camera puts plot point p at the stage centre plus x + p * scale, so the view's centre is -x / scale.
function flight(from: AttractorCamera, to: AttractorCamera, width: number) {
  const rho = Math.SQRT2;
  const [ux0, uy0, w0] = [-from.x / from.scale, -from.y / from.scale, width / from.scale];
  const [ux1, uy1, w1] = [-to.x / to.scale, -to.y / to.scale, width / to.scale];
  const dx = ux1 - ux0;
  const dy = uy1 - uy0;
  const d2 = dx * dx + dy * dy;
  let at: (t: number) => [number, number, number];
  if (d2 < 1e-12) {
    const span = Math.log(w1 / w0) / rho;
    at = (t) => [ux0 + t * dx, uy0 + t * dy, w0 * Math.exp(rho * t * span)];
  } else {
    const d1 = Math.sqrt(d2);
    const b0 = (w1 * w1 - w0 * w0 + rho ** 4 * d2) / (2 * w0 * rho ** 2 * d1);
    const b1 = (w1 * w1 - w0 * w0 - rho ** 4 * d2) / (2 * w1 * rho ** 2 * d1);
    const r0 = Math.log(Math.sqrt(b0 * b0 + 1) - b0);
    const r1 = Math.log(Math.sqrt(b1 * b1 + 1) - b1);
    const span = (r1 - r0) / rho;
    at = (t) => {
      const s = t * span;
      const u = (w0 / (rho ** 2 * d1)) * (Math.cosh(r0) * Math.tanh(rho * s + r0) - Math.sinh(r0));
      return [ux0 + u * dx, uy0 + u * dy, (w0 * Math.cosh(r0)) / Math.cosh(rho * s + r0)];
    };
  }
  return (t: number): AttractorCamera => {
    if (t <= 0) return from;
    if (t >= 1) return to;
    const [ux, uy, w] = at(t);
    const scale = width / w;
    return { scale, x: -ux * scale, y: -uy * scale };
  };
}

export function finalStallStops(analysis: AttractorAnalysis, scope: PlotScope, islands: ReadonlySet<number>) {
  const visible = new Set(scope.nodes.map(({ node }) => node.id));
  return analysis.episodes
    .filter(
      (episode): episode is LocatedStall =>
        episode.status === 'censored' && episode.node_id !== null && visible.has(episode.node_id) && islands.has(episode.island_id)
    )
    .sort((a, b) => a.island_id - b.island_id || a.start_eval - b.start_eval);
}

type Leg = {
  key: string;
  session: number;
  origin: AttractorCamera;
  hold: number;
  motion: Motion | null;
  holding: boolean;
  held: number;
  fading: boolean;
  frame: number;
};

// Holds at a stop for leg.hold, from wherever a pause left it.
// The note and ring fade over the last 250 ms, so they are gone before the camera moves on.
function holdOn(leg: Leg, onFade: () => void, onEnd: () => void) {
  const fade = 250;
  const begin = performance.now() - leg.held;
  const tick = (now: number) => {
    leg.held = now - begin;
    if (!leg.fading && leg.hold > fade && leg.held >= leg.hold - fade) {
      leg.fading = true;
      onFade();
    }
    if (leg.held >= leg.hold) onEnd();
    else leg.frame = requestAnimationFrame(tick);
  };
  leg.frame = requestAnimationFrame(tick);
}

type CameraMotion = {
  camera: AttractorCamera;
  animate: (path: (t: number) => AttractorCamera, duration: number, onDone?: () => void) => Motion;
  pauseMotion: (move: Motion | null, paused: boolean) => void;
  stopMotion: (only?: Motion | null) => void;
};

// Times the tour: it flies the camera to each stop, holds there, and moves on.
// It returns whether the current stop is reached and whether the tour is about to leave it.
export function useStallTourCamera({
  tour,
  destination,
  hold: holdMs,
  width,
  motion,
  onAdvance,
}: {
  tour: StallTour | null;
  destination: AttractorCamera | null;
  hold: number;
  width: number;
  motion: CameraMotion;
  onAdvance: () => void;
}) {
  const current = useRef<Leg | null>(null);
  const [arrived, setArrived] = useState<string | null>(null);
  const [leaving, setLeaving] = useState<string | null>(null);
  const session = tour?.session;
  const key = tour ? `${tour.session}:${tour.step}` : null;
  const paused = tour?.paused ?? false;

  const advance = useRef(onAdvance);
  useLayoutEffect(() => {
    advance.current = onAdvance;
  });
  const hold = (leg: Leg) =>
    holdOn(
      leg,
      () => setLeaving(leg.key),
      () => advance.current()
    );
  // Each step starts one leg from wherever the camera is, toward the stop or, at the end, back to where the tour began.
  const startLeg = useEffectEvent((key: string, session: number) => {
    const previous = current.current;
    const from = motion.camera;
    const leg: Leg = {
      key,
      session,
      origin: previous?.session === session ? previous.origin : from,
      hold: holdMs,
      motion: null,
      holding: false,
      held: 0,
      fading: false,
      frame: 0,
    };
    current.current = leg;
    const to = destination ?? leg.origin;
    const moving = to.scale !== from.scale || Math.hypot(to.x - from.x, to.y - from.y) > 0.01;
    const path = flight(from, to, width);
    leg.motion = motion.animate(
      (t) => path(smooth(t)),
      moving ? TOUR_TIMING.flight : 0,
      () => {
        leg.holding = true;
        setArrived(key);
        hold(leg);
      }
    );
  });
  const endTour = useEffectEvent(() => {
    const leg = current.current;
    if (leg) {
      cancelAnimationFrame(leg.frame);
      motion.stopMotion(leg.motion);
    }
    current.current = null;
  });

  useEffect(() => {
    if (key === null || session === undefined) return endTour();
    startLeg(key, session);
    return () => cancelAnimationFrame(current.current?.frame ?? 0);
  }, [key, session]);

  // Pausing freezes the camera mid-flight or the hold where it is, and carries on from there.
  const wasPaused = useRef(paused);
  const togglePause = useEffectEvent((paused: boolean) => {
    const leg = current.current;
    if (wasPaused.current === paused) return;
    wasPaused.current = paused;
    if (!leg) return;
    if (!leg.holding) motion.pauseMotion(leg.motion, paused);
    else if (paused) cancelAnimationFrame(leg.frame);
    else hold(leg);
  });
  useEffect(() => togglePause(paused), [paused]);

  return { arrived: key !== null && arrived === key, leaving: key !== null && leaving === key };
}

const smooth = (t: number) => t * t * (3 - 2 * t);

export function FinalStallAnnotation({
  stop,
  step,
  total,
  x,
  y,
  gap,
  beside,
  leaving,
}: {
  stop: LocatedStall;
  step: number;
  total: number;
  x: number;
  y: number;
  gap: number;
  beside: boolean;
  leaving: boolean;
}) {
  return (
    <article
      className="attractor-tour-note"
      role="status"
      aria-label="Final stall tour stop"
      data-placement={beside ? 'beside' : 'below'}
      data-leaving={leaving || undefined}
      aria-hidden={leaving || undefined}
      style={{ left: x + (beside ? gap : 0), top: y + (beside ? 0 : gap) }}
    >
      {/* Keyed by the stop, so a new stall at the same location fades its details in while the card stays. */}
      <div key={step} className="attractor-tour-note-body">
        <div className="attractor-tour-note-heading">
          <IslandSwatch island={stop.island_id} />
          <strong>Island {stop.island_id} final stall</strong>
          <small>
            {step + 1} of {total}
          </small>
        </div>
        <div className="attractor-tour-note-fitness">
          <b title={String(stop.incumbent_fitness)}>{fitness(stop.incumbent_fitness)}</b>
          <span>final fitness</span>
        </div>
        <dl>
          <div>
            <dt>Location</dt>
            <dd>{locationLabel(stop.node_id)}</dd>
          </div>
          <div>
            <dt>Evaluations observed</dt>
            <dd>{numberFormat.format(stop.gap_evaluations)}</dd>
          </div>
          <div>
            <dt>Evaluation range</dt>
            <dd>
              {numberFormat.format(stop.start_eval)}–{numberFormat.format(stop.end_eval)}
            </dd>
          </div>
        </dl>
      </div>
    </article>
  );
}
