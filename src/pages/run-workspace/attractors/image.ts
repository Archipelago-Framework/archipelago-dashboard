import { fitness } from '@/format.ts';
import { FONT, saveViewerImage } from '@/pages/run-workspace/viewer/image.ts';
import type { Run } from '@/types.ts';

import { FITNESS_STOPS, type fitnessScale } from './plot.ts';

const SVG = 'http://www.w3.org/2000/svg';
// The computed styles a standalone copy of the plot needs, since the page's stylesheets do not travel with it.
const STYLES = [
  'fill',
  'stroke',
  'stroke-width',
  'stroke-opacity',
  'fill-opacity',
  'opacity',
  'stroke-dasharray',
  'vector-effect',
  'visibility',
  'font-size',
  'font-weight',
  'font-family',
];

function inlined<T extends Element>(source: T): T {
  const copy = source.cloneNode(true) as T;
  const from = [source, ...source.querySelectorAll('*')];
  const to = [copy, ...copy.querySelectorAll('*')];
  from.forEach((element, i) => {
    const style = getComputedStyle(element);
    to[i]!.setAttribute('style', STYLES.map((name) => `${name}:${style.getPropertyValue(name)}`).join(';'));
  });
  copy.querySelectorAll('title').forEach((title) => title.remove());
  return copy;
}

// Draws the plot as it is framed now: the axes when it has them, then the marks with the camera applied.
async function drawPlot(plot: HTMLElement, scale: number) {
  const box = plot.getBoundingClientRect();
  const out = document.createElementNS(SVG, 'svg');
  out.setAttribute('xmlns', SVG);
  out.setAttribute('width', String(box.width));
  out.setAttribute('height', String(box.height));
  const background = document.createElementNS(SVG, 'rect');
  background.setAttribute('width', '100%');
  background.setAttribute('height', '100%');
  background.setAttribute('fill', '#000');
  out.append(background);

  const grid = plot.querySelector<SVGSVGElement>('.attractor-grid');
  if (grid) {
    const axes = inlined(grid);
    axes.setAttribute('width', String(box.width));
    axes.setAttribute('height', String(box.height));
    out.append(axes);
  }
  const marks = plot.querySelector<SVGSVGElement>('.attractor-marks')!;
  const clip = plot.querySelector('.attractor-clip')!.getBoundingClientRect();
  const drawn = marks.getBoundingClientRect();
  const { width } = marks.viewBox.baseVal;
  const clipPath = document.createElementNS(SVG, 'clipPath');
  clipPath.id = 'attractor-clip';
  clipPath.innerHTML = `<rect x="${clip.left - box.left}" y="${clip.top - box.top}" width="${clip.width}" height="${clip.height}" />`;
  out.append(clipPath);
  const layer = document.createElementNS(SVG, 'g');
  layer.setAttribute('clip-path', 'url(#attractor-clip)');
  const camera = document.createElementNS(SVG, 'g');
  camera.setAttribute(
    'transform',
    `translate(${drawn.left - box.left + drawn.width / 2},${drawn.top - box.top + drawn.height / 2}) scale(${drawn.width / width})`
  );
  camera.append(...inlined(marks).childNodes);
  layer.append(camera);
  out.append(layer);

  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(out)], { type: 'image/svg+xml' }));
  const picture = new Image();
  picture.src = url;
  await picture.decode().finally(() => URL.revokeObjectURL(url));
  const image = document.createElement('canvas');
  image.width = Math.round(box.width * scale);
  image.height = Math.round(box.height * scale);
  image.getContext('2d')!.drawImage(picture, 0, 0, image.width, image.height);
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

export async function saveAttractorImage(plot: HTMLElement, run: Run, key: ReturnType<typeof fitnessScale>, maximising: boolean) {
  const scale = Math.max(2, window.devicePixelRatio);
  const image = await drawPlot(plot, scale);
  drawLegend(image, scale, key, maximising);
  await saveViewerImage({ image, scale }, run, 'Attractor Network', 'attractors');
}
