import { memo, useId, type KeyboardEvent } from 'react';

import { fitness, numberFormat } from '@/format.ts';

import { arrowPath, FITNESS_COLORS, FITNESS_GRADIENT, locationLabel, type fitnessScale, type fitPlot, type PlotScope } from './plot.ts';

import './marks.css';

type Layout = ReturnType<typeof fitPlot>;

// Panning and zooming transform this layer as a group, so thousands of marks can keep their geometry during a gesture.
const AttractorMarks = memo(function AttractorMarks({
  nodes,
  edges,
  layout,
  radiusFor,
  fitnessIndex,
  lanes,
  selected = null,
  toured = null,
  hoveredIsland = null,
  onSelect,
  showTransitions = true,
  showFinalStalls = true,
}: Pick<PlotScope, 'nodes' | 'edges'> & {
  layout: Layout;
  radiusFor: (count: number) => number;
  fitnessIndex: (fitness: number) => number;
  lanes: Map<string, number>;
  selected?: string | null;
  toured?: string | null;
  hoveredIsland?: number | null;
  onSelect: (id: string) => void;
  showTransitions?: boolean;
  showFinalStalls?: boolean;
}) {
  const id = useId();
  const circles = nodes
    .map((location) => ({ ...location, x: layout.x(location.node.x), y: layout.y(location.node.y), radius: radiusFor(location.count) }))
    .sort((a, b) => b.radius - a.radius);
  const byId = new Map(circles.map((circle) => [circle.node.id, circle]));
  const neighbours = new Set<string>();
  if (selected !== null) {
    for (const edge of edges) {
      if (edge.source_node_id === selected) neighbours.add(edge.target_node_id);
      if (edge.target_node_id === selected) neighbours.add(edge.source_node_id);
    }
    neighbours.delete(selected);
  }
  const onNodeKey = (event: KeyboardEvent<SVGGElement>, node: string) => {
    if (event.key === 'Enter' || event.key === ' ') onSelect(node);
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      const sibling = event.key === 'ArrowLeft' ? event.currentTarget.previousElementSibling : event.currentTarget.nextElementSibling;
      if (sibling instanceof SVGElement && sibling.dataset.location) sibling.focus();
    } else return;
    event.preventDefault();
  };

  return (
    <>
      <defs>
        {/* End the shaft inside the head so it cannot protrude past the tip at high zoom. */}
        <marker id={`${id}-arrow`} viewBox="0 0 8 8" markerWidth={5} markerHeight={5} refX={4} refY={4} markerUnits="userSpaceOnUse" orient="auto">
          <path className="attractor-arrowhead" d="M0,0 L8,4 L0,8 L2,4 Z" />
        </marker>
      </defs>
      {showTransitions &&
        edges.map((edge) => {
          if (edge.source_node_id === edge.target_node_id) return null;
          const related = selected === edge.source_node_id || selected === edge.target_node_id;
          const source = byId.get(edge.source_node_id);
          const target = byId.get(edge.target_node_id);
          if (!source || !target) return null;
          return (
            <path
              key={edge.id}
              className="attractor-edge"
              data-edge-id={edge.id}
              data-island={edge.island_id}
              data-dimmed={hoveredIsland !== null && edge.island_id !== hoveredIsland ? true : undefined}
              data-tour-muted={toured !== null && edge.source_node_id !== toured && edge.target_node_id !== toured ? true : undefined}
              data-short={Math.hypot(source.x - target.x, source.y - target.y) < 16}
              data-related={selected === null ? undefined : related}
              d={arrowPath(source, target, lanes.get(edge.id) ?? 0)}
              markerEnd={`url(#${id}-arrow)`}
            >
              <title>
                Island {edge.island_id} · {numberFormat.format(edge.transition_count)} {edge.transition_count === 1 ? 'transition' : 'transitions'}
              </title>
            </path>
          );
        })}
      {circles.map(({ node, count, islands, usage, x, y, radius }, index) => {
        const shared = islands.length > 1;
        const finalStall = showFinalStalls && usage.some((entry) => entry.censored_count > 0);
        const fill = FITNESS_COLORS[fitnessIndex(node.representative_fitness)];
        const label = `${locationLabel(node.id)} · ${numberFormat.format(count)} ${count === 1 ? 'episode' : 'episodes'} · fitness ${fitness(node.representative_fitness)}${finalStall ? ' · final stall' : ''}`;
        return (
          <g
            key={node.id}
            className="attractor-node"
            role="button"
            tabIndex={selected === node.id || (!selected && index === 0) ? 0 : -1}
            aria-label={label}
            aria-pressed={selected === node.id}
            data-location={node.id}
            data-dimmed={hoveredIsland !== null && !islands.includes(hoveredIsland) ? true : undefined}
            data-neighbour={neighbours.has(node.id) || undefined}
            data-toured={toured === node.id || undefined}
            data-tour-muted={toured !== null && toured !== node.id ? true : undefined}
            onClick={() => onSelect(node.id)}
            onKeyDown={(event) => onNodeKey(event, node.id)}
          >
            <circle className="attractor-dot" data-node-id={node.id} data-shared={shared} cx={x} cy={y} r={radius} fill={fill} />
            {finalStall && <circle className="attractor-final-stall-mark" cx={x} cy={y} r={radius + 1.5} />}
            <circle className="attractor-selection" cx={x} cy={y} r={radius + (finalStall ? 3.5 : 2.5)} />
          </g>
        );
      })}
    </>
  );
});

export function FitnessLegend({ low, high, middle, index, label, maximising }: ReturnType<typeof fitnessScale> & { maximising: boolean }) {
  const constant = low === high;
  const exact = !constant && fitness(low) === fitness(high);
  const middleLabel = fitness(middle);
  const showMidpoint = middleLabel !== fitness(low) && middleLabel !== fitness(high);
  const values = [high, ...(showMidpoint ? [middle] : []), low];
  return (
    <div className="attractor-fitness" role="group" aria-label="Representative fitness scale">
      <div className="attractor-fitness-heading">
        <strong>Fitness</strong>
        <small>{label}</small>
      </div>
      {constant ? (
        <span className="attractor-fitness-constant" title={String(low)}>
          <i style={{ background: FITNESS_COLORS[index(low)] }} /> {fitness(low)}
        </span>
      ) : (
        <div className="attractor-fitness-key">
          <div className="attractor-fitness-ramp" style={{ background: FITNESS_GRADIENT }} />
          <div className="attractor-fitness-values">
            {values.map((value) => (
              <span key={value} title={String(value)}>
                {exact ? String(value) : fitness(value)}
              </span>
            ))}
          </div>
        </div>
      )}
      {!constant && <small>{maximising ? 'Higher' : 'Lower'} is better</small>}
    </div>
  );
}

export default AttractorMarks;
