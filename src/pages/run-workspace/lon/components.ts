import type { LonEdge, LonNetwork } from '@/types.ts';

export type BasinComponent = { id: string; basins: Set<string> };

export function basinComponents(graph: (LonNetwork & { migration_edges: LonEdge[] }) | null | undefined): BasinComponent[] {
  if (!graph) return [];
  const adjacent = new Map(graph.nodes.map((node) => [node.id, new Set<string>()]));
  for (const edges of [graph.edges, graph.migration_edges]) {
    for (const [a, b] of edges) {
      if (!adjacent.has(a) || !adjacent.has(b)) continue;
      adjacent.get(a)!.add(b);
      adjacent.get(b)!.add(a);
    }
  }
  const seen = new Set<string>();
  const components: BasinComponent[] = [];
  for (const id of [...adjacent.keys()].sort()) {
    if (seen.has(id)) continue;
    const basins = new Set<string>();
    const pending = [id];
    seen.add(id);
    while (pending.length) {
      const next = pending.pop()!;
      basins.add(next);
      for (const neighbour of adjacent.get(next)!) {
        if (seen.has(neighbour)) continue;
        seen.add(neighbour);
        pending.push(neighbour);
      }
    }
    components.push({ id, basins });
  }
  return components.sort((a, b) => b.basins.size - a.basins.size);
}

export function componentView(graph: LonNetwork | null | undefined, component: BasinComponent | undefined) {
  if (!graph || !component) return graph;
  const { basins } = component;
  return {
    ...graph,
    nodes: graph.nodes.filter((node) => basins.has(node.id)),
    edges: graph.edges.filter(([a, b]) => basins.has(a) && basins.has(b)),
  };
}
