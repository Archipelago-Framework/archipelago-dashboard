import { useMemo } from 'react';

import type { LonAnalysis, LonEdge, LonNetwork } from '@/types.ts';

import LonGraph from '../lon/LonGraph.tsx';
import { CATEGORIES, MIGRATION_EDGE } from '../lon/referenceScene.ts';
import { useWheelGate } from './NetworkPreview.tsx';
import OverviewCard from './OverviewCard.tsx';

import '../lon/lon.css';
import './lon-preview.css';

export function hasLonPreview(evidence: LonAnalysis | null | undefined) {
  return !!(evidence?.reference?.nodes.length || (evidence?.trajectory ?? evidence?.island?.operator)?.nodes.length);
}

function previewPaths(graph: LonNetwork, migrations?: LonEdge[]) {
  const nodes = new Map(graph.nodes.filter(({ x, y }) => Number.isFinite(x) && Number.isFinite(y)).map((node) => [node.id, node]));
  const coordinate = (value: number) => value.toFixed(4);
  const dots = new Map<string, string[]>();
  for (const { x, y, category } of nodes.values()) {
    const color = CATEGORIES[category]?.color ?? CATEGORIES.observed.color;
    const radius = category === 'global' ? 0.028 : 0.013;
    const path = dots.get(color) ?? [];
    path.push(`M${coordinate(x - radius)} ${coordinate(y)}a${radius} ${radius} 0 1 0 ${radius * 2} 0a${radius} ${radius} 0 1 0 ${-radius * 2} 0Z`);
    dots.set(color, path);
  }
  function links(edges: LonEdge[], curved: boolean) {
    return edges
      .map(([source, target]) => {
        const a = nodes.get(source);
        const b = nodes.get(target);
        if (!a || !b) return '';
        const start = `M${coordinate(a.x)} ${coordinate(a.y)}`;
        const end = `${coordinate(b.x)} ${coordinate(b.y)}`;
        if (!curved) return `${start}L${end}`;
        const x = (a.x + b.x) / 2 - (b.y - a.y) * 0.2;
        const y = (a.y + b.y) / 2 + (b.x - a.x) * 0.2;
        return `${start}Q${coordinate(x)} ${coordinate(y)} ${end}`;
      })
      .join('');
  }
  return { transitions: links(graph.edges, false), migrations: links(migrations ?? [], true), dots };
}

function FlatPreview({ graph, migrations, label }: { graph: LonNetwork; migrations?: LonEdge[]; label: string }) {
  const paths = useMemo(() => previewPaths(graph, migrations), [graph, migrations]);
  return (
    <svg className="overview-lon-fallback" viewBox="-1.14 -1.14 2.28 2.28" role="img" aria-label={`${label} 2D preview`}>
      <path d={paths.transitions} fill="none" stroke="var(--ink-2)" strokeWidth="0.009" opacity="0.4" />
      {paths.migrations && <path d={paths.migrations} fill="none" stroke={MIGRATION_EDGE} strokeWidth="0.02" opacity="0.9" />}
      {[...paths.dots].map(([color, dots]) => (
        <path key={color} d={dots.join('')} fill={color} />
      ))}
    </svg>
  );
}

export default function LonPreview({ evidence, runId, maximising }: { evidence: LonAnalysis; runId: string; maximising: boolean }) {
  const island = evidence.trajectory ?? evidence.island?.operator;
  const observed = island?.nodes.length ? island : undefined;
  const reference = evidence.reference?.nodes.length ? evidence.reference : undefined;
  const fitnessDomain = useMemo(
    () => [reference, observed].flatMap((graph) => graph?.nodes.map(({ fitness }) => fitness) ?? []),
    [reference, observed]
  );
  const { ref, onPointerDown, onPointerLeave } = useWheelGate();
  if (!observed && !reference) return null;

  return (
    <OverviewCard title="Local optima network" runId={runId} tab="lon" className="preview-card">
      <div className="overview-lon-plots" ref={ref} onPointerDown={onPointerDown} onPointerLeave={onPointerLeave}>
        {reference && (
          <section className="overview-lon-plot">
            <h4>Reference LON</h4>
            <LonGraph
              compact
              reference={reference}
              maximising={maximising}
              height="fitness"
              label="Reference LON"
              fitnessDomain={fitnessDomain}
              fallback={<FlatPreview graph={reference} label="Reference LON" />}
            />
          </section>
        )}
        {observed && (
          <section className="overview-lon-plot">
            <h4>Island LON</h4>
            <LonGraph
              compact
              reference={observed}
              maximising={maximising}
              height="fitness"
              label="Island LON"
              fitnessDomain={fitnessDomain}
              {...('checkpoints' in observed ? { trajectory: observed } : { operator: observed })}
              fallback={<FlatPreview graph={observed} migrations={observed.migration_edges} label="Island LON" />}
            />
          </section>
        )}
      </div>
    </OverviewCard>
  );
}
