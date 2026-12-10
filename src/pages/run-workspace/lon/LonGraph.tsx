import { useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';

import Link from '@/components/Link.tsx';
import { locationHref } from '@/route.ts';
import type { LonAlignment, LonComparison, LonNetwork, LonNode, OperatorLon, TrajectoryLon } from '@/types.ts';

import { HeightScale, hoverStore } from '@/pages/run-workspace/viewer/graph/StageOverlays.tsx';
import type { ViewSettings } from '@/pages/run-workspace/viewer/graph/renderer.ts';
import { DEFAULT_SETTINGS } from '@/pages/run-workspace/viewer/graph/settings.ts';
import { ToolButton } from '../viewer/controls.tsx';
import { useGraphRenderer } from '@/pages/run-workspace/viewer/graph/useGraphRenderer.ts';
import { displayScore, number } from './analysis.ts';
import { CATEGORIES, MIGRATION_EDGE, referenceScene } from './referenceScene.ts';

export type LonHeight = 'fitness' | 'flat';
export type TransferFocus = { edgeKeys: string[]; basins: string[] };
const ARRIVAL = '#42e4ff';

export function LonGraphToolbar({ children }: { children: ReactNode }) {
  return (
    <div className="network-toolbar lon-panel-toolbar">
      <div className="network-tools network-glass" role="group" aria-label="Graph controls">
        {children}
      </div>
    </div>
  );
}

function nodeLabel(category: LonNode['category'], operator: boolean) {
  if (operator && category === 'global') return 'Global optimum basin';
  if (operator && (category === 'sampled_sink' || category === 'suboptimal_sink')) return 'No recorded improving exit';
  if (operator && category === 'sampled') return 'Projected optimum';
  return CATEGORIES[category].label;
}

function OptimumTip({ nodes, store, operator }: { nodes: LonNode[]; store: ReturnType<typeof hoverStore>; operator: boolean }) {
  const hover = useSyncExternalStore(store.subscribe, store.get);
  const node = hover ? nodes[hover.node] : undefined;
  if (!node || !hover) return null;
  return (
    <div className="hover-tip network-hover" style={{ left: hover.x + 16, top: hover.y + 16 }}>
      <div className="hover-tip-title">{nodeLabel(node.category, operator)}</div>
      <div className="hover-tip-row">
        Fitness <b>{displayScore(node.fitness)}</b>
      </div>
      <div className="hover-tip-row">
        Incoming weight <b>{number.format(node.strength)}</b>
      </div>
    </div>
  );
}

export default function LonGraph({
  reference,
  operator,
  trajectory,
  alignment,
  referenceMembership,
  runId,
  maximising,
  height,
  label,
  fitnessDomain,
  transferFocus,
  interactiveEdges,
  onMigrationSelect,
  compact = false,
  fallback,
  help,
}: {
  reference: LonNetwork;
  operator?: OperatorLon;
  trajectory?: TrajectoryLon;
  alignment?: Record<string, LonAlignment>;
  referenceMembership?: LonComparison['reference_membership'];
  runId?: string;
  maximising: boolean;
  height: LonHeight;
  label: string;
  fitnessDomain: number[];
  transferFocus?: TransferFocus;
  interactiveEdges?: ReadonlySet<string>;
  onMigrationSelect?: (pair: string) => void;
  compact?: boolean;
  fallback?: ReactNode;
  help?: ReactNode;
}) {
  const migrationEdges = trajectory?.migration_edges ?? operator?.migration_edges;
  const { scene, basinIndex, edgePairs } = useMemo(
    () => referenceScene(reference, maximising, fitnessDomain, migrationEdges),
    [reference, maximising, fitnessDomain, migrationEdges]
  );
  const [hover] = useState(hoverStore);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = selectedId === null ? -1 : (basinIndex.get(selectedId) ?? -1);
  const stage = useRef<HTMLDivElement>(null);
  const global = reference.nodes.findIndex((node) => node.category === 'global');
  const selectedEdges = useMemo(
    () => edgePairs.flatMap((pair, i) => (pair && transferFocus?.edgeKeys.includes(pair) ? [i] : [])),
    [edgePairs, transferFocus]
  );
  const selectableEdges = useMemo(
    () => new Set(edgePairs.flatMap((pair, i) => (pair && interactiveEdges?.has(pair) ? [i] : []))),
    [edgePairs, interactiveEdges]
  );
  const endpoints = useMemo(
    () =>
      (transferFocus?.basins ?? []).flatMap((id) => {
        const node = basinIndex.get(id);
        return node == null ? [] : [node];
      }),
    [transferFocus, basinIndex]
  );
  const view = useMemo<ViewSettings>(
    () => ({
      ...DEFAULT_SETTINGS,
      height,
      focusIsland: null,
      reveal: 1,
      selected,
      selectableEdges,
      directedFocus: selectedEdges.length || endpoints.length ? selectedEdges : undefined,
      rings: [
        ...endpoints.map((node, index) => ({ node, color: index === 0 ? ARRIVAL : MIGRATION_EDGE })),
        ...(global >= 0 ? [{ node: global, color: CATEGORIES.global.color }] : []),
      ],
    }),
    [global, height, selected, selectableEdges, selectedEdges, endpoints]
  );
  const { canvas, overlay, renderer, supported } = useGraphRenderer(scene, view, {
    onHover: (node, x, y) => hover.set(node >= 0 ? { node, x, y } : null),
    onSelect: (node) => {
      if (!compact) setSelectedId(reference.nodes[node]?.id ?? null);
    },
    onSelectDirectedEdge: (edge) => {
      const pair = edgePairs[edge];
      if (pair) onMigrationSelect?.(pair);
    },
  });
  const toggleFullScreen = () => (document.fullscreenElement ? document.exitFullscreen() : stage.current?.requestFullscreen())?.catch(() => {});
  const active = reference.nodes[selected];
  const activeTrajectory = active && trajectory?.nodes.find((node) => node.id === active.id);
  const activeAlignment = active && alignment?.[active.id];
  const activeReference = active && referenceMembership?.[active.id];
  const cluster = active && trajectory?.checkpoints.find((point) => point.node_id === active.id && point.cluster_id != null)?.cluster_id;

  return (
    <>
      <div
        ref={stage}
        className="network-stage lon-stage"
        tabIndex={0}
        aria-label={`${label} viewport`}
        onPointerDown={(event) => {
          if (event.target === canvas.current) stage.current?.focus({ preventScroll: true });
        }}
        onKeyDown={(event) => {
          if (event.metaKey || event.ctrlKey || event.altKey) return;
          if (event.key.toLowerCase() === 'r') renderer.current?.resetView();
          else if (event.key.toLowerCase() === 'f') void toggleFullScreen();
          else if (event.key === 'Escape') setSelectedId(null);
          else return;
          event.preventDefault();
        }}
      >
        <canvas
          ref={canvas}
          className="network-canvas"
          aria-label={
            compact
              ? `${label} preview. Drag to rotate or click to enable scroll zoom.`
              : `${label}. ${number.format(scene.count)} basins and ${number.format(scene.edges.a.length)} directed links. Drag to orbit, shift-drag to pan, and scroll to zoom.`
          }
        />
        <canvas ref={overlay} className="network-overlay" aria-hidden="true" />
        {(supported || help) && (
          <LonGraphToolbar>
            {supported && (
              <>
                <ToolButton icon="reset" label="Reset the view (R)" onClick={() => renderer.current?.resetView()} />
                <ToolButton icon="expand" label="Toggle full screen (F)" onClick={() => void toggleFullScreen()} />
              </>
            )}
            {help}
          </LonGraphToolbar>
        )}
        {supported ? (
          <>
            {!compact && <HeightScale height={height} />}
            <OptimumTip nodes={reference.nodes} store={hover} operator={!!migrationEdges} />
          </>
        ) : (
          (fallback ?? (
            <p className="lon-graph-empty" role="status">
              WebGL2 is unavailable in this browser.
            </p>
          ))
        )}
      </div>
      {!compact && (
        <div className="lon-legend">
          {Object.entries(CATEGORIES)
            .filter(([category]) => reference.nodes.some((node) => node.category === category))
            .map(([category, { color }]) => (
              <span
                key={category}
                title={
                  category === 'sampled_sink' || category === 'suboptimal_sink'
                    ? 'This sample contains zero outgoing improving transitions from this optimum.'
                    : undefined
                }
              >
                <i style={{ background: color }} />
                {nodeLabel(category as LonNode['category'], !!migrationEdges)}
              </span>
            ))}
          {!!migrationEdges?.length && (
            <span>
              <i className="lon-legend-edge" style={{ background: MIGRATION_EDGE }} />
              {trajectory ? 'Migration response with retained ancestry' : 'Migrant replacement'}
            </span>
          )}
        </div>
      )}
      {selectedEdges.length > 0 && (
        <p className="lon-graph-caption" role="status">
          Selected migration link highlighted
        </p>
      )}
      {active && (
        <div className="lon-graph-caption lon-node-inspection" role="status">
          <p>
            {nodeLabel(active.category, !!migrationEdges)} · Fitness {displayScore(active.fitness)} · Incoming weight {number.format(active.strength)}
          </p>
          {activeTrajectory && (
            <p>
              First seen at generation {number.format(activeTrajectory.first_seen_gen)} · {number.format(activeTrajectory.total_dwell_gens)} dwell
              generations · {number.format(activeTrajectory.visiting_islands.length)} islands
            </p>
          )}
          {activeAlignment && (
            <p>
              {activeAlignment.in_ref_lon
                ? `Reference match ${activeAlignment.ref_node_id ?? ''} · ${activeAlignment.funnel_ids.length ? activeAlignment.funnel_ids.join(', ') : 'Funnel unavailable'}`
                : 'Unmapped optimum'}
            </p>
          )}
          {activeReference && (
            <p>
              {activeReference.is_sink ? 'Sampled sink' : 'Sampled optimum'} ·{' '}
              {activeReference.funnel_ids.length ? activeReference.funnel_ids.join(', ') : 'Funnel unavailable'}
            </p>
          )}
          {runId && cluster != null && <Link href={locationHref(runId, 'search', cluster)}>Open STN cluster {cluster}</Link>}
        </div>
      )}
    </>
  );
}
