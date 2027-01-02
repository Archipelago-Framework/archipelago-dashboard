import { FONT } from '@/pages/run-workspace/viewer/image.ts';

import { basis, type Camera, dot, type Vec3 } from './camera.ts';
import { HEIGHTS, type HeightMode } from './scene.ts';

// Small axes by the right edge that turn with the camera, naming what the map's height means.
export function drawGizmo(ctx: CanvasRenderingContext2D, cam: Camera, mode: HeightMode, width: number, height: number) {
  const names = HEIGHTS[mode];
  if (!names.top) return;
  ctx.save();
  // A phone's stage is small, so there the axes shrink.
  const phone = width < 500;
  const [upright, across, ball] = phone ? [24, 15, 2.6] : [40, 24, 4];
  ctx.font = `${phone ? 10 : 11}px ${FONT}`;
  const cx = width - (phone ? 40 : 64);
  const cy = height / 2;
  const { back, right, up } = basis(cam);
  const arms = (
    [
      { to: [0, 1, 0], colour: [150, 150, 150] },
      { to: [0, -1, 0], colour: [255, 255, 255] },
      { to: [1, 0, 0], colour: [224, 96, 94] },
      { to: [-1, 0, 0], colour: [130, 60, 58] },
      { to: [0, 0, 1], colour: [77, 143, 224] },
      { to: [0, 0, -1], colour: [47, 82, 128] },
    ] as { to: Vec3; colour: Vec3 }[]
  )
    .map(({ to, colour }) => {
      const near = dot(to, back);
      const length = to[1] ? upright : across;
      return {
        x: cx + dot(to, right) * length,
        y: cy - dot(to, up) * length,
        near,
        radius: ball * (to[1] ? 1.4 : 1) * (1 + 0.12 * near),
        colour: `rgb(${colour.map((channel) => Math.round(channel * (0.8 + 0.2 * near))).join(' ')})`,
      };
    })
    .sort((a, b) => a.near - b.near);

  // Darkens the map behind, so the arms and names stay readable over it.
  const shade = ctx.createRadialGradient(cx, cy, 10, cx, cy, upright + 18);
  shade.addColorStop(0, 'rgba(0,0,0,0.75)');
  shade.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = shade;
  ctx.fillRect(cx - upright - 18, cy - upright - 18, 2 * upright + 36, 2 * upright + 36);

  // Farther arms are darker, not see-through, so the nearer ones drawn after them cover them cleanly.
  ctx.lineCap = 'round';
  for (const { x, y, radius, colour } of arms) {
    ctx.strokeStyle = colour;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(x, y);
    ctx.stroke();
    ctx.fillStyle = colour;
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, 2 * Math.PI);
    ctx.stroke();
    ctx.fill();
  }

  // Each name sits the same distance beyond the highest or lowest ball, measured to its letters.
  const above = Math.min(...arms.map(({ y, radius }) => y - radius));
  const below = Math.max(...arms.map(({ y, radius }) => y + radius));
  // Once the two ends overlap, only the one facing the viewer keeps its name.
  const far = Math.min(1, Math.max(0, (upright * Math.abs(up[1]) - 5) / 6));
  const gap = phone ? 5 : 8;
  ctx.fillStyle = '#d0d0d0';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.globalAlpha = back[1] < 0 ? far : 1;
  ctx.fillText(names.top, cx, above - gap - ctx.measureText(names.top).actualBoundingBoxDescent);
  ctx.globalAlpha = back[1] > 0 ? far : 1;
  ctx.fillText(names.bottom, cx, below + gap + ctx.measureText(names.bottom).actualBoundingBoxAscent);
  ctx.restore();
}
