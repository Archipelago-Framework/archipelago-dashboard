import type { Run } from '@/types.ts';

// The canvas font for saved images and the network's labels.
export const FONT = '"Geist Variable", system-ui, sans-serif';

type Snapshot = { image: HTMLCanvasElement; scale: number };

// Saves a viewer as drawn, with the run and view in the top left and the Archipelago mark in the bottom right.
// The labels keep the picture meaningful once it leaves the dashboard.
export async function saveViewerImage({ image, scale }: Snapshot, run: Run, view: string, name: string) {
  const ctx = image.getContext('2d')!;
  ctx.scale(scale, scale);
  const width = image.width / scale;
  const bottom = image.height / scale;
  // A soft shadow keeps the text readable where it crosses the network.
  ctx.shadowColor = 'rgba(0, 0, 0, 0.9)';
  ctx.shadowBlur = 6;

  ctx.fillStyle = '#ededed';
  ctx.font = '600 14px "Geist Mono Variable", ui-monospace, monospace';
  ctx.fillText(run.run_id, 22, 34);
  ctx.fillStyle = '#a1a1a1';
  ctx.font = `12px ${FONT}`;
  ctx.fillText(`${run.preset} · ${view}`, 22, 54);

  const logo = new Image();
  logo.src = '/favicon.svg';
  await logo.decode().catch(() => {});
  ctx.font = `600 15px ${FONT}`;
  const brand = 'Archipelago';
  const brandWidth = ctx.measureText(brand).width;
  const right = width - 20;
  const baseline = bottom - 22;
  if (logo.complete && logo.naturalWidth) ctx.drawImage(logo, right - brandWidth - 32, baseline - 18, 24, 24);
  ctx.fillStyle = '#ededed';
  ctx.fillText(brand, right - brandWidth, baseline);

  const link = document.createElement('a');
  link.download = `${run.run_name}-${name}.png`;
  link.href = image.toDataURL('image/png');
  link.click();
}
