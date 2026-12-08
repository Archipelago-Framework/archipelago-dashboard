import { fitness } from '@/format.ts';
import { FONT, saveViewerImage } from '@/pages/run-workspace/viewer/image.ts';
import type { Run } from '@/types.ts';

import { drawMarks, type MarksFrame } from './marks.ts';
import { FITNESS_STOPS, type fitnessScale } from './plot.ts';

const SVG = 'http://www.w3.org/2000/svg';
const STYLES = ['fill', 'stroke', 'stroke-width', 'font-size', 'font-weight', 'font-family'];

function inlined<T extends Element>(source: T): T {
  const copy = source.cloneNode(true) as T;
  const from = [source, ...source.querySelectorAll('*')];
  const to = [copy, ...copy.querySelectorAll('*')];
  from.forEach((element, i) => {
    const style = getComputedStyle(element);
    to[i]!.setAttribute('style', STYLES.map((name) => `${name}:${style.getPropertyValue(name)}`).join(';'));
  });
  return copy;
}

// Draws the plot as it is framed now: the axes when it has them, then the marks with the same renderer as the screen.
async function drawPlot(plot: HTMLElement, frame: Omit<MarksFrame, 'highlighted'>, scale: number) {
  const box = plot.getBoundingClientRect();
  const image = document.createElement('canvas');
  image.width = Math.round(box.width * scale);
  image.height = Math.round(box.height * scale);
  const ctx = image.getContext('2d')!;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, image.width, image.height);

  const grid = plot.querySelector<SVGSVGElement>('.attractor-grid');
  if (grid) {
    const axes = inlined(grid);
    axes.setAttribute('xmlns', SVG);
    axes.setAttribute('width', String(box.width));
    axes.setAttribute('height', String(box.height));
    const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(axes)], { type: 'image/svg+xml' }));
    const picture = new Image();
    picture.src = url;
    await picture.decode().finally(() => URL.revokeObjectURL(url));
    ctx.drawImage(picture, 0, 0, image.width, image.height);
  }
  drawMarks(ctx, scale, { ...frame, highlighted: new Set() });
  return image;
}

// The fitness key in the bottom left, so the colours still mean something once the picture leaves the dashboard.
function drawLegend(image: HTMLCanvasElement, scale: number, key: ReturnType<typeof fitnessScale>, maximising: boolean) {
  const ctx = image.getContext('2d')!;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  const left = 22;
  const bottom = image.height / scale - 22;
  ctx.shadowColor = 'rgba(0, 0, 0, 0.9)';
  ctx.shadowBlur = 6;
  ctx.fillStyle = '#ededed';
  ctx.font = `600 12px ${FONT}`;
  ctx.fillText(`Fitness · ${key.label.toLowerCase()} · ${maximising ? 'higher' : 'lower'} is better`, left, bottom - 22);
  const ramp = ctx.createLinearGradient(left, 0, left + 140, 0);
  FITNESS_STOPS.forEach((stop, i) => ramp.addColorStop(i / (FITNESS_STOPS.length - 1), stop));
  ctx.fillStyle = ramp;
  ctx.fillRect(left, bottom - 12, 140, 5);
  ctx.fillStyle = '#a1a1a1';
  ctx.font = `11px ${FONT}`;
  ctx.fillText(fitness(key.low), left, bottom + 6);
  const high = fitness(key.high);
  ctx.fillText(high, left + 140 - ctx.measureText(high).width, bottom + 6);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.shadowBlur = 0;
}

export async function saveAttractorImage(
  plot: HTMLElement,
  frame: Omit<MarksFrame, 'highlighted'>,
  run: Run,
  key: ReturnType<typeof fitnessScale>,
  maximising: boolean
) {
  const scale = Math.max(2, window.devicePixelRatio);
  const image = await drawPlot(plot, frame, scale);
  drawLegend(image, scale, key, maximising);
  await saveViewerImage({ image, scale }, run, 'Attractor Network', 'attractors');
}
