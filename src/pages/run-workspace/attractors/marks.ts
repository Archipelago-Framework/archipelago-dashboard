import { numberFormat } from '@/format.ts';

import { arrowCurve, FITNESS_COLORS, type ArrowCurve, type Placed, type PlotScope } from './plot.ts';
import type { AttractorCamera } from './useAttractorCamera.ts';

const INK = '#ededed';
const ARROW_INK = '#a1a1a1';
// How far the selection ring sits outside its location.
const RING_GAP = 3;
// The arrowhead's length; its point sits half of it past the curve's end.
const ARROW_HEAD = 7;
// How far short of a location's rim an arrow's curve ends, so the head's point stops half a unit outside it.
const ARROW_END = 0.5 + ARROW_HEAD / 2;

type Point = { x: number; y: number };

// One frame of the plot: its locations and transitions, the camera, and the states that fade marks back or ring them.
export type MarksFrame = {
  circles: Placed[];
  edges: PlotScope['edges'];
  lanes: Map<string, number>;
  fitnessIndex: (fitness: number) => number;
  camera: AttractorCamera;
  // Where the home view centres the plot, and the area marks are clipped to when there are axes, in CSS pixels.
  centre: Point;
  clip: { left: number; top: number; width: number; height: number } | null;
  selected: string | null;
  // The tour's current stop, around which the rest of the plot eases back.
  // Its ring shows only while the tour holds there.
  toured: string | null;
  ringShown: boolean;
  hoveredIsland: number | null;
  // Locations under the pointer or keyboard focus, drawn with a brighter outline.
  highlighted: ReadonlySet<string>;
  showTransitions: boolean;
  showFinalStalls: boolean;
};

// How a mark's opacity reaches the one its state asks for: at once, or eased over `duration` ms.
// Marks are told apart by their location, transition or ring key.
export type Opacity = (mark: unknown, target: number, duration: number) => number;

// Zoomed in, locations spread apart with the camera while keeping their size on screen; zoomed out, the whole picture shrinks.
// Marks are drawn spread, then scaled by `magnify`.
function projection(camera: AttractorCamera) {
  const spread = Math.max(1, camera.scale);
  return { spread, magnify: camera.scale / spread };
}

function placed(frame: MarksFrame, spread: number) {
  return new Map(frame.circles.map(({ node, x, y, radius }) => [node.id, { x: x * spread, y: y * spread, radius }]));
}

// The shaft stops at the head's notch, so the two never overlap and darken where they meet.
function drawArrow(ctx: CanvasRenderingContext2D, { start, controls, end }: ArrowCurve) {
  const last = controls[controls.length - 1]!;
  let dx = end.x - last.x;
  let dy = end.y - last.y;
  if (!dx && !dy) [dx, dy] = [end.x - start.x, end.y - start.y];
  const length = Math.hypot(dx, dy) || 1;
  const [ux, uy] = [dx / length, dy / length];
  const half = ARROW_HEAD / 2;
  const notch = { x: end.x - (ux * half) / 2, y: end.y - (uy * half) / 2 };
  ctx.beginPath();
  ctx.moveTo(start.x, start.y);
  if (controls.length === 1) ctx.quadraticCurveTo(controls[0].x, controls[0].y, notch.x, notch.y);
  else ctx.bezierCurveTo(controls[0].x, controls[0].y, controls[1]!.x, controls[1]!.y, notch.x, notch.y);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(end.x + ux * half, end.y + uy * half);
  ctx.lineTo(end.x - ux * half - uy * half, end.y - uy * half + ux * half);
  ctx.lineTo(notch.x, notch.y);
  ctx.lineTo(end.x - ux * half + uy * half, end.y - uy * half - ux * half);
  ctx.closePath();
  ctx.fill();
}

const circle = (ctx: CanvasRenderingContext2D, x: number, y: number, radius: number) => {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
};

// Draws, back to front, the transitions, the locations with their final-stall centres, then the selection and tour rings.
// The caller clears or paints the canvas first.
export function drawMarks(ctx: CanvasRenderingContext2D, dpr: number, frame: MarksFrame, opacity: Opacity = (_key, target) => target) {
  const { circles, edges, lanes, camera, centre, clip, selected, toured, ringShown, hoveredIsland, highlighted } = frame;
  const { spread, magnify } = projection(camera);
  const at = placed(frame, spread);
  const related = new Set<string>();
  if (selected !== null) {
    related.add(selected);
    for (const edge of edges) {
      if (edge.source_node_id === selected) related.add(edge.target_node_id);
      if (edge.target_node_id === selected) related.add(edge.source_node_id);
    }
  }

  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (clip) {
    ctx.beginPath();
    ctx.rect(clip.left, clip.top, clip.width, clip.height);
    ctx.clip();
  }
  ctx.setTransform(dpr * magnify, 0, 0, dpr * magnify, dpr * (centre.x + camera.x), dpr * (centre.y + camera.y));
  // Lines keep their width on screen at any zoom.
  const pixel = 1 / magnify;

  if (frame.showTransitions) {
    ctx.lineWidth = pixel;
    ctx.strokeStyle = ARROW_INK;
    ctx.fillStyle = ARROW_INK;
    for (const edge of edges) {
      if (edge.source_node_id === edge.target_node_id) continue;
      const source = at.get(edge.source_node_id);
      const target = at.get(edge.target_node_id);
      if (!source || !target) continue;
      const tourMuted = toured !== null && edge.source_node_id !== toured && edge.target_node_id !== toured;
      const wanted = tourMuted
        ? 0.12
        : hoveredIsland !== null && edge.island_id !== hoveredIsland
          ? 0.06
          : selected !== null
            ? edge.source_node_id === selected || edge.target_node_id === selected
              ? 0.9
              : 0.08
            : Math.hypot(source.x - target.x, source.y - target.y) < 16
              ? 0.36
              : 0.56;
      ctx.globalAlpha = opacity(edge, wanted, tourMuted ? 450 : 160);
      if (ctx.globalAlpha < 0.005) continue;
      // An arrow into the ringed location stops outside the ring, so the ring never hides its head.
      const ringed = edge.target_node_id === selected || edge.target_node_id === toured;
      drawArrow(ctx, arrowCurve(source, target, lanes.get(edge.id) ?? 0, ringed ? RING_GAP + 1.5 + ARROW_END : ARROW_END));
    }
  }

  for (const { node, islands, usage } of circles) {
    const { x, y, radius } = at.get(node.id)!;
    const wanted =
      toured !== null && toured !== node.id
        ? 0.26
        : selected !== null && !related.has(node.id)
          ? 0.3
          : hoveredIsland !== null && !islands.includes(hoveredIsland)
            ? 0.12
            : 1;
    ctx.globalAlpha = opacity(node, wanted, toured !== null ? 450 : 160);
    circle(ctx, x, y, radius);
    ctx.fillStyle = FITNESS_COLORS[frame.fitnessIndex(node.representative_fitness)]!;
    ctx.fill();
    const lit = highlighted.has(node.id);
    ctx.lineWidth = (lit ? 1.5 : 1) * pixel;
    ctx.strokeStyle = lit ? INK : '#000';
    ctx.stroke();
    if (frame.showFinalStalls && usage.some((entry) => entry.censored_count > 0)) {
      circle(ctx, x, y, Math.max(1.5, radius * 0.4));
      ctx.fillStyle = '#000';
      ctx.fill();
    }
  }

  // Drawn over every location, so a neighbour can never cover the selection.
  for (const ringed of new Set([selected, toured])) {
    const location = ringed === null ? undefined : at.get(ringed);
    if (!location) continue;
    const faded = ringed === toured && ringed !== selected && !ringShown;
    ctx.globalAlpha = opacity(`ring ${ringed}`, faded ? 0 : 1, 250);
    circle(ctx, location.x, location.y, location.radius + RING_GAP);
    ctx.lineWidth = 4 * pixel;
    ctx.strokeStyle = '#000';
    ctx.stroke();
    ctx.lineWidth = 1.5 * pixel;
    ctx.strokeStyle = INK;
    ctx.stroke();
  }
  ctx.restore();
}

// Where a point on the canvas, in CSS pixels, falls among the drawn marks.
function toMarks(frame: MarksFrame, point: Point) {
  const { spread, magnify } = projection(frame.camera);
  const { clip } = frame;
  const outside = clip && (point.x < clip.left || point.y < clip.top || point.x > clip.left + clip.width || point.y > clip.top + clip.height);
  return {
    outside,
    spread,
    magnify,
    x: (point.x - frame.centre.x - frame.camera.x) / magnify,
    y: (point.y - frame.centre.y - frame.camera.y) / magnify,
  };
}

// The topmost location under the point, in drawing order, so a small one over a big one wins.
export function locationAt(frame: MarksFrame, point: Point) {
  const { outside, spread, magnify, x, y } = toMarks(frame, point);
  if (outside) return null;
  for (let i = frame.circles.length - 1; i >= 0; i--) {
    const { node, radius } = frame.circles[i]!;
    // The outline is half a pixel wider than the circle.
    if (Math.hypot(x - frame.circles[i]!.x * spread, y - frame.circles[i]!.y * spread) <= radius + 0.5 / magnify) return node.id;
  }
  return null;
}

// What the transition within 3 pixels of the point is, for the canvas's tooltip.
export function transitionAt(frame: MarksFrame, point: Point) {
  if (!frame.showTransitions) return null;
  const { outside, spread, magnify, x, y } = toMarks(frame, point);
  if (outside) return null;
  const at = placed(frame, spread);
  const reach = 3 / magnify;
  for (let i = frame.edges.length - 1; i >= 0; i--) {
    const edge = frame.edges[i]!;
    const source = at.get(edge.source_node_id);
    const target = at.get(edge.target_node_id);
    if (!source || !target || edge.source_node_id === edge.target_node_id) continue;
    const { start, controls, end } = arrowCurve(source, target, frame.lanes.get(edge.id) ?? 0, ARROW_END);
    const points = [start, ...controls, end];
    const left = Math.min(...points.map((p) => p.x)) - reach;
    const right = Math.max(...points.map((p) => p.x)) + reach;
    const top = Math.min(...points.map((p) => p.y)) - reach;
    const bottom = Math.max(...points.map((p) => p.y)) + reach;
    if (x < left || x > right || y < top || y > bottom) continue;
    let previous = start;
    for (let step = 1; step <= 16; step++) {
      const next = bezierPoint(points, step / 16);
      if (segmentDistance({ x, y }, previous, next) <= reach)
        return `Island ${edge.island_id} · ${numberFormat.format(edge.transition_count)} ${edge.transition_count === 1 ? 'transition' : 'transitions'}`;
      previous = next;
    }
  }
  return null;
}

function bezierPoint(points: Point[], t: number): Point {
  let level = points;
  while (level.length > 1)
    level = level.slice(1).map((p, i) => ({ x: level[i]!.x + (p.x - level[i]!.x) * t, y: level[i]!.y + (p.y - level[i]!.y) * t }));
  return level[0]!;
}

function segmentDistance(p: Point, a: Point, b: Point) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}
