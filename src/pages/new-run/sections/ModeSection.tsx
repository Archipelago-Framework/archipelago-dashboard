import { useEffect, useId, useRef, useState } from 'react';

import { seeded } from '@/drawing.ts';
import { useOnScreen } from '@/responsive.ts';
import { reducedMotion } from '@/style.ts';

import './mode.css';

type ModeProps = { stream: boolean; setStream: (stream: boolean) => void };

// One loop of the preview: the run takes 3.8 s, final-only clustering 0.9 s more, the analyses 0.9 s, then it rests on the result for 2.5 s.
const CYCLE_MS = 8100;
// Where the run ends and where final-only clustering ends, as shares of the loop, and how long the analyses take.
const RUN_END = 3800 / CYCLE_MS;
const CLUSTER_END = 4700 / CYCLE_MS;
const ANALYSIS = 900 / CYCLE_MS;

// A small search network that the previews reveal; `at` is when each node is found, as a share of the run.
const PREVIEW_NODES = (() => {
  const random = seeded('updates-preview');
  const nodes = Array.from({ length: 15 }, (_, i) => ({
    x: 14 + random() * 142,
    y: 10 + random() * 50,
    r: 2 + random() * 2.6,
    at: 0.04 + (i / 14) * 0.9,
  }));
  // Push overlapping nodes apart until each has a small gap around it.
  for (let pass = 0; pass < 10; pass++) {
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const [a, b] = [nodes[i]!, nodes[j]!];
        const distance = Math.hypot(a.x - b.x, a.y - b.y);
        const overlap = a.r + b.r + 3 - distance;
        if (overlap <= 0) continue;
        const step = overlap / 2 / distance;
        const [dx, dy] = [(a.x - b.x) * step, (a.y - b.y) * step];
        [a.x, a.y, b.x, b.y] = [a.x + dx, a.y + dy, b.x - dx, b.y - dy];
      }
    }
  }
  return nodes;
})();

// Each node links to the nearest node found before it, so the network grows as a tree.
const PREVIEW_EDGES = (() => {
  const distance = (a: number, b: number) => Math.hypot(PREVIEW_NODES[a]!.x - PREVIEW_NODES[b]!.x, PREVIEW_NODES[a]!.y - PREVIEW_NODES[b]!.y);
  const edges: (readonly [number, number])[] = [];
  for (let node = 1; node < PREVIEW_NODES.length; node++) {
    let nearest = 0;
    for (let earlier = 1; earlier < node; earlier++) if (distance(earlier, node) < distance(nearest, node)) nearest = earlier;
    edges.push([nearest, node]);
  }
  return edges;
})();

// The live network is the same one slightly less clustered: nodes that sit close together are pushed a little apart.
const STREAM_NODES = PREVIEW_NODES.map((node) => {
  let [x, y] = [node.x, node.y];
  for (const other of PREVIEW_NODES) {
    const distance = Math.hypot(node.x - other.x, node.y - other.y);
    if (distance === 0 || distance >= 24) continue;
    const push = ((24 - distance) * 0.2) / distance;
    x += (node.x - other.x) * push;
    y += (node.y - other.y) * push;
  }
  return { ...node, x: Math.min(156, Math.max(14, x)), y: Math.min(60, Math.max(10, y)) };
});

// A run in miniature: the network you would see, over a bar of the run's progress.
function RunPreview({ stream, progress }: { stream: boolean; progress: number }) {
  const clipId = useId().replaceAll(':', '');
  const nodes = stream ? STREAM_NODES : PREVIEW_NODES;
  const clustered = stream ? RUN_END : CLUSTER_END;
  const analysed = clustered + ANALYSIS;
  const runShare = Math.min(1, progress / RUN_END);
  const isShown = stream ? (node: number) => nodes[node]!.at <= runShare : () => progress >= analysed;

  let status: string;
  if (progress < RUN_END) status = stream ? 'Running · network updating' : 'Running · nothing to show yet';
  else if (progress < clustered) status = 'Clustering the whole run';
  else if (progress < analysed) status = 'Analysing the run';
  else status = stream ? 'Done · network complete' : 'Done · network ready';

  const [barX, barWidth] = [10, 150];
  // The bar is the whole job: the live run then the analyses, or the run, clustering and the analyses when final-only, so both fill it.
  const scale = barWidth / analysed;

  return (
    <div className="run-preview">
      <svg viewBox="0 0 170 96" aria-hidden="true">
        {PREVIEW_EDGES.map(([from, to]) => (
          <line
            key={to}
            className={`run-preview-edge${isShown(from) && isShown(to) ? ' run-preview-edge-visible' : ''}`}
            x1={nodes[from]!.x}
            y1={nodes[from]!.y}
            x2={nodes[to]!.x}
            y2={nodes[to]!.y}
          />
        ))}
        {nodes.map((node, i) => (
          <circle key={i} className={`run-preview-node${isShown(i) ? ' run-preview-node-visible' : ''}`} cx={node.x} cy={node.y} r={node.r} />
        ))}

        <clipPath id={clipId}>
          <rect x={barX} y={80} width={barWidth} height={5} rx={2.5} />
        </clipPath>
        <g clipPath={`url(#${clipId})`}>
          <rect className="run-preview-progress-track" x={barX} y={80} width={barWidth} height={5} />
          <rect className="run-preview-running-progress" x={barX} y={80} width={Math.min(progress, RUN_END) * scale} height={5} />
          {!stream && progress > RUN_END && (
            <rect
              className="run-preview-clustering-progress"
              x={barX + RUN_END * scale}
              y={80}
              width={(Math.min(progress, CLUSTER_END) - RUN_END) * scale}
              height={5}
            />
          )}
          {progress > clustered && (
            <rect
              className="run-preview-analysis-progress"
              x={barX + clustered * scale}
              y={80}
              width={(Math.min(progress, analysed) - clustered) * scale}
              height={5}
            />
          )}
        </g>
        {stream &&
          PREVIEW_NODES.map((node, i) => (
            <circle
              key={`t${i}`}
              className={`run-preview-event-tick${node.at * RUN_END <= progress ? ' run-preview-event-tick-visible' : ''}`}
              cx={barX + node.at * RUN_END * scale}
              cy={82.5}
              r={1.3}
            />
          ))}
      </svg>
      <span className="run-preview-status">{status}</span>
    </div>
  );
}

// Each mode card plays what you would see with it, in step with the other.
export default function ModeSection({ stream, setStream }: ModeProps) {
  // Progress through the simulated run, looping while on screen; it stays at the end when motion is reduced.
  const [progress, setProgress] = useState(1);
  const section = useRef<HTMLElement>(null);
  const onScreen = useOnScreen(section);
  useEffect(() => {
    if (reducedMotion() || !onScreen) return;
    const start = performance.now();
    const timer = window.setInterval(() => setProgress(((performance.now() - start) % CYCLE_MS) / CYCLE_MS), 70);
    return () => window.clearInterval(timer);
  }, [onScreen]);

  return (
    <section ref={section} className="new-run-step">
      <h2>Mode</h2>
      <p className="new-run-step-description">Watch the network grow, or wait for the final finished network.</p>
      <div className="radio-cards" role="radiogroup" aria-label="Mode">
        {[
          { stream: true, title: 'Live updates', text: 'Cluster as the run progresses and stream the network.' },
          { stream: false, title: 'Final result only', text: 'Cluster after complete run execution and see the final network.' },
        ].map((option) => (
          <button
            key={option.title}
            className={`radio-card mode-card${stream === option.stream ? ' mode-card-on' : ''}`}
            role="radio"
            aria-checked={stream === option.stream}
            onClick={() => setStream(option.stream)}
          >
            <RunPreview stream={option.stream} progress={progress} />
            <span className="mode-text">
              <span className="mode-radio-indicator" />
              <span>
                <strong>{option.title}</strong>
                <span>{option.text}</span>
              </span>
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}
