import { useEffect, useEffectEvent, useRef, useState, type Dispatch, type SetStateAction } from 'react';

import { fitness, numberFormat } from '@/format.ts';
import { IslandSwatch } from '@/pages/run-workspace/shared.tsx';
import { reducedMotion } from '@/style.ts';
import type { AttractorAnalysis } from '@/types.ts';

import { locationLabel, type PlotScope } from './plot.ts';
import type { AttractorCamera } from './useAttractorCamera.ts';

import './tour.css';

type Episode = AttractorAnalysis['episodes'][number];
type LocatedStall = Episode & { node_id: string };
export type TourPlayback = { session: number; step: number; paused: boolean };
export type StallTour = TourPlayback & { stop: LocatedStall | null; total: number };

const TRAVEL_MS = 1000;
const HOLD_MS = 3000;

export function finalStallStops(analysis: AttractorAnalysis, scope: PlotScope, islands: ReadonlySet<number>) {
  const visible = new Set(scope.nodes.map(({ node }) => node.id));
  return analysis.episodes
    .filter(
      (episode): episode is LocatedStall =>
        episode.status === 'censored' && episode.node_id !== null && visible.has(episode.node_id) && islands.has(episode.island_id)
    )
    .sort((a, b) => a.island_id - b.island_id || a.start_eval - b.start_eval);
}

type Leg = { key: string; session: number; from: AttractorCamera; origin: AttractorCamera; elapsed: number };

export function useStallTourCamera({
  tour,
  destination,
  camera,
  setCamera,
  onAdvance,
}: {
  tour: StallTour | null;
  destination: AttractorCamera | null;
  camera: AttractorCamera;
  setCamera: Dispatch<SetStateAction<AttractorCamera>>;
  onAdvance: () => void;
}) {
  const current = useRef<Leg | null>(null);
  const [arrived, setArrived] = useState<string | null>(null);
  const readCamera = useEffectEvent(() => camera);
  const advance = useEffectEvent(onAdvance);
  const session = tour?.session;
  const key = tour ? `${tour.session}:${tour.step}` : null;
  const paused = tour?.paused;

  useEffect(() => {
    if (session === undefined || key === null) {
      current.current = null;
      return;
    }
    const previous = current.current;
    const from = readCamera();
    const origin = previous?.session === session ? previous.origin : from;
    const leg = previous?.key === key ? previous : { key, session, from, origin, elapsed: 0 };
    current.current = leg;
    if (paused) return;

    const to = destination ?? leg.origin;
    const moving = to.scale !== leg.from.scale || Math.hypot(to.x - leg.from.x, to.y - leg.from.y) > 0.01;
    const travel = moving && !reducedMotion() ? TRAVEL_MS : 0;
    const hold = destination ? HOLD_MS : 0;
    const begin = performance.now() - leg.elapsed;
    let frame = requestAnimationFrame(tick);
    let settled = false;

    function tick(now: number) {
      leg.elapsed = now - begin;
      if (leg.elapsed < travel) {
        const t = Math.max(0, leg.elapsed / travel);
        const eased = t * t * (3 - 2 * t);
        setCamera({
          scale: leg.from.scale * (to.scale / leg.from.scale) ** eased,
          x: leg.from.x + (to.x - leg.from.x) * eased,
          y: leg.from.y + (to.y - leg.from.y) * eased,
        });
      } else if (!settled) {
        setCamera(to);
        setArrived(key);
        settled = true;
      }
      if (leg.elapsed >= travel + hold) advance();
      else frame = requestAnimationFrame(tick);
    }

    return () => cancelAnimationFrame(frame);
  }, [key, session, paused, destination, setCamera]);

  return key !== null && arrived === key;
}

export function FinalStallAnnotation({
  stop,
  step,
  total,
  x,
  y,
  gap,
  beside,
}: {
  stop: LocatedStall;
  step: number;
  total: number;
  x: number;
  y: number;
  gap: number;
  beside: boolean;
}) {
  return (
    <article
      className="attractor-tour-note"
      role="status"
      aria-label="Final stall tour stop"
      data-placement={beside ? 'beside' : 'below'}
      style={{ left: x + (beside ? gap : 0), top: y + (beside ? 0 : gap) }}
    >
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
    </article>
  );
}
