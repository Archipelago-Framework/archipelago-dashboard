import { useMemo, useState, type ReactNode } from 'react';

import { islandColor } from '@/colors.ts';
import Icon from '@/components/Icon.tsx';
import { fitness, numberFormat, plural } from '@/format.ts';
import { usePhoneLayout } from '@/responsive.ts';
import type { Optima as OptimaAnalysis, Run, RunResult } from '@/types.ts';

import { MenuButton } from '@/pages/run-workspace/viewer/controls.tsx';

import { AnalysisUnavailable, IslandSwatch, NoResult, type ResultQuery } from '../shared.tsx';
import GpBadge from './GpBadge.tsx';
import IslandBests from './IslandBests.tsx';
import OptimaGraph, { type LegendItem, type SavedView } from './OptimaGraph.tsx';
import { FUNNEL_COLORS, funnelSlots, GLOBAL_COLOR, MIGRATION_COLOR, type GraphNode } from './optimaScene.ts';

import '@/pages/run-workspace/viewer/viewer.css';
import './optima.css';

// One node ringed as the global optimum: a sphere's whole optima network.
function SingleOptimum() {
  return (
    <svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true">
      <circle cx="20" cy="20" r="15" fill="none" stroke={GLOBAL_COLOR} strokeWidth="2" />
      <circle cx="20" cy="20" r="9" fill="var(--ink-2)" />
    </svg>
  );
}

export function networkDomain(network: OptimaAnalysis) {
  return [...network.reference.optima, ...network.paths.basins].map((node) => node.fitness);
}

type GraphSettings = {
  run: Run;
  maximising: boolean;
  domain: number[];
  compact?: boolean;
  label?: ReactNode;
  // The tab's link, naming a node to open.
  location?: string | null;
  // Where a clicked node opens, as a link location.
  onOpen?: (location: string) => void;
  views?: OptimaViews;
  // A caution beside the graph's title.
  notice?: ReactNode;
};

// Basins joined by path moves or migrations, largest first: islands whose paths never meet form separate groups.
function groups({ basins, edges, migrations }: OptimaAnalysis['paths']): Set<string>[] {
  const next = new Map(basins.map((basin) => [basin.id, [] as string[]]));
  for (const [a, b] of [...edges, ...migrations.map((m) => [m.source, m.target] as const)]) {
    next.get(a)?.push(b);
    next.get(b)?.push(a);
  }
  const seen = new Set<string>();
  const found: Set<string>[] = [];
  for (const start of next.keys()) {
    if (seen.has(start)) continue;
    const group = new Set([start]);
    const pending = [start];
    seen.add(start);
    while (pending.length) {
      for (const neighbour of next.get(pending.pop()!)!) {
        if (seen.has(neighbour)) continue;
        seen.add(neighbour);
        group.add(neighbour);
        pending.push(neighbour);
      }
    }
    found.push(group);
  }
  return found.sort((a, b) => b.size - a.size);
}

// Which group of island paths to show: a select on laptops, a drawer of options on phones.
function GroupPicker({ options, choice, onChoose }: { options: string[]; choice: number; onChoose: (index: number) => void }) {
  const phone = usePhoneLayout();
  const [open, setOpen] = useState(false);
  if (!phone)
    return (
      <label className="optima-groups card-header-end">
        <select aria-label="Show" value={choice} onChange={(event) => onChoose(Number(event.currentTarget.value))}>
          {options.map((option, i) => (
            <option key={i} value={i}>
              {option}
            </option>
          ))}
        </select>
      </label>
    );
  return (
    <MenuButton
      open={open}
      onOpen={() => setOpen(true)}
      onClose={() => setOpen(false)}
      label="Show"
      className="optima-groups card-header-end"
      button={
        <>
          {options[choice]}
          <Icon name="chevD" size={14} />
        </>
      }
    >
      <div className="network-panel-title">Show</div>
      {options.map((option, i) => (
        <button
          key={i}
          className={`network-option${i === choice ? ' network-option-on' : ''}`}
          onClick={() => {
            onChoose(i);
            setOpen(false);
          }}
        >
          <span className="network-option-check">{i === choice && <Icon name="check" size={14} stroke={2} />}</span>
          <span className="network-row-text">{option}</span>
        </button>
      ))}
    </MenuButton>
  );
}

// Each funnel's bottom to the fewest significant digits, from 3, that still tell the funnels apart, so the legend fits on one line.
function funnelLabels(bottoms: number[]) {
  for (let digits = 3; digits < 6; digits++) {
    const labels = bottoms.map((bottom) => fitness(bottom, digits));
    if (new Set(labels).size === labels.length) return labels;
  }
  return bottoms.map((bottom) => fitness(bottom));
}

// The workspace's kept views of the two graphs.
export type OptimaViews = { reference: SavedView; paths: SavedView };

// A node to open from a link, as "reference:<id>" or "paths:<id>".
function linkedNode(location: string | null, graph: 'reference' | 'paths', ids: string[]) {
  const [kind, id] = location?.split(':') ?? [];
  const index = kind === graph && id ? ids.indexOf(id) : -1;
  return index >= 0 ? index : null;
}

export function ReferenceGraph({ network, location = null, onOpen, views, ...shared }: { network: OptimaAnalysis } & GraphSettings) {
  const { reference } = network;
  const { nodes, globals, legend } = useMemo(() => {
    const { slotOf, global, named, rest } = funnelSlots(reference.optima);
    const bottoms = new Map(reference.optima.map((optimum) => [optimum.id, optimum.fitness]));
    const namedBottoms = named.map((funnel) => bottoms.get(funnel)!);
    const labels = funnelLabels(namedBottoms);
    const legend: LegendItem[] = [
      ...(global ? [{ color: GLOBAL_COLOR, label: 'Global', title: 'The funnel to the global optimum', slot: 0 }] : []),
      ...named.map((_, i) => ({
        color: FUNNEL_COLORS[i + 1]!,
        label: labels[i]!,
        title: `The funnel to ${fitness(namedBottoms[i]!)}`,
        slot: i + 1,
      })),
      ...(rest > 0 ? [{ color: FUNNEL_COLORS[4]!, label: `${numberFormat.format(rest)} more`, slot: 4 }] : []),
    ];
    return {
      nodes: reference.optima.map((optimum): GraphNode => ({ ...optimum, weight: optimum.reached, slot: slotOf(optimum.funnel) })),
      globals: reference.optima.flatMap((optimum, i) => (optimum.kind === 'global' ? [i] : [])),
      legend,
    };
  }, [reference]);
  return (
    <OptimaGraph
      {...shared}
      title="Reference LON"
      detail={`${plural(reference.optima.length, 'optimum', 'optima')} · ${plural(reference.funnels, 'funnel')}`}
      info={
        <>
          <p className="network-panel-hint">
            The problem’s own local optima, sampled once per instance by iterated local search. Arrows point to the better optimum a kick escaped to.
          </p>
          <p className="network-panel-hint">A funnel is the set of optima that drain to one bottom: an optimum the search couldn’t escape.</p>
          <p className="network-panel-hint">
            Reference sampled by {reference.method} with {numberFormat.format(reference.starts)} chains; each stops after{' '}
            {numberFormat.format(reference.patience)} failed kicks in a row (cap {numberFormat.format(reference.kick_cap)});{' '}
            {numberFormat.format(reference.capped)} hit the cap.
          </p>
        </>
      }
      saved={views?.reference}
      groupsLabel="Funnels to"
      legend={legend}
      linked={linkedNode(
        location,
        'reference',
        reference.optima.map((optimum) => optimum.id)
      )}
      onOpen={onOpen && ((i) => onOpen(`reference:${reference.optima[i]!.id}`))}
      nodes={nodes}
      edges={reference.edges}
      palette={FUNNEL_COLORS}
      globals={globals}
      describe={(i) => {
        const optimum = reference.optima[i];
        if (!optimum) return null;
        return {
          title: optimum.kind === 'global' ? 'Global optimum' : optimum.kind === 'sink' ? 'Funnel bottom' : 'Local optimum',
          color: FUNNEL_COLORS[nodes[i]!.slot]!,
          figures: [
            [fitness(optimum.fitness), 'fitness'],
            [numberFormat.format(optimum.reached), optimum.reached === 1 ? 'chain reached it' : 'chains reached it'],
          ],
        };
      }}
    />
  );
}

export function PathsGraph({ network, location = null, onOpen, views, ...shared }: { network: OptimaAnalysis } & GraphSettings) {
  const found = useMemo(() => groups(network.paths), [network.paths]);
  const [choice, setChoice] = useState(-1);
  const group = shared.compact ? undefined : found[choice];
  const { basins, edges, migrations } = useMemo(() => {
    const { paths } = network;
    if (!group) return paths;
    return {
      basins: paths.basins.filter((basin) => group.has(basin.id)),
      edges: paths.edges.filter(([a, b]) => group.has(a) && group.has(b)),
      migrations: paths.migrations.filter((m) => group.has(m.source) && group.has(m.target)),
    };
  }, [network, group]);
  const { nodes, palette, islands, globals } = useMemo(() => {
    const islands = [...new Set(basins.map((basin) => basin.island))].sort((a, b) => a - b);
    return {
      islands,
      palette: islands.map(islandColor),
      nodes: basins.map((basin): GraphNode => ({ ...basin, weight: basin.generations, slot: islands.indexOf(basin.island) })),
      globals: basins.flatMap((basin, i) => (basin.is_global ? [i] : [])),
    };
  }, [basins]);
  const moves = edges.reduce((sum, [, , weight]) => sum + weight, 0);
  const links = useMemo(() => {
    const counts = new Map<string, [string, string, number]>();
    for (const { source, target } of migrations) {
      const key = `${source} ${target}`;
      const link = counts.get(key) ?? [source, target, 0];
      link[2]++;
      counts.set(key, link);
    }
    return { edges: [...counts.values()], color: MIGRATION_COLOR };
  }, [migrations]);
  return (
    <OptimaGraph
      {...shared}
      title="Island Paths"
      detail={`${plural(basins.length, 'basin')} · ${plural(moves, 'move')}`}
      headerExtra={
        !shared.compact &&
        found.length > 1 && (
          <GroupPicker
            options={[
              `All ${numberFormat.format(found.length)} groups`,
              ...found.map((item, i) => `${i === 0 ? 'Largest group' : `Group ${i + 1}`} · ${plural(item.size, 'basin')}`),
            ]}
            choice={choice + 1}
            onChoose={(index) => setChoice(index - 1)}
          />
        )
      }
      info={
        <>
          <p className="network-panel-hint">
            Each generation, every island’s best individual is climbed by the same local search to its basin’s optimum. Arrows join an island’s basins
            in consecutive generations; a bigger node led longer, in the colour of the island that led there longest.
          </p>
          <p className="network-panel-hint">
            Orange links are migrations whose genes reached the receiving island’s leader within a few generations, as that leader changed basin.
          </p>
        </>
      }
      saved={views?.paths}
      groupsLabel="Islands"
      legend={islands.map((island, slot) => ({ color: islandColor(island), label: String(island), title: `Island ${island}`, slot }))}
      linked={linkedNode(
        location,
        'paths',
        basins.map((basin) => basin.id)
      )}
      onOpen={onOpen && ((i) => onOpen(`paths:${basins[i]!.id}`))}
      nodes={nodes}
      edges={edges}
      links={links}
      palette={palette}
      globals={globals}
      describe={(i) => {
        const basin = basins[i];
        if (!basin) return null;
        const others = basin.islands.filter((island) => island !== basin.island);
        return {
          title: basin.is_global ? 'Global Optimum Basin' : 'Basin',
          color: islandColor(basin.island),
          figures: [
            [fitness(basin.fitness), 'fitness'],
            [numberFormat.format(basin.generations), basin.generations === 1 ? 'generation led' : 'generations led'],
          ],
          lines: [
            <span key="led" className="optima-led">
              <span className="muted">Led by</span>
              <span className="optima-led-chip optima-led-longest">
                <IslandSwatch island={basin.island} />
                Island {basin.island}
                <small>longest</small>
              </span>
              {others.map((island) => (
                <span key={island} className="optima-led-chip">
                  <IslandSwatch island={island} />
                  {island}
                </span>
              ))}
            </span>,
          ],
        };
      }}
    />
  );
}

function Optima({ run, result, location, views }: { run: Run; result: RunResult; location: string | null; views: OptimaViews }) {
  const network = result.analyses.optima;
  const maximising = result.run.maximising;
  const domain = useMemo(() => (network.status === 'ready' ? networkDomain(network) : []), [network]);
  if (network.status === 'unavailable' && result.run.benchmark === 'sphere')
    return (
      <section className="card">
        <div className="empty-state">
          <SingleOptimum />
          <h3>Sphere has a single optimum</h3>
          <p className="ink-2">Every start moves to the same centre, so there is no optima network to map: all islands end in one basin.</p>
        </div>
      </section>
    );
  if (network.status === 'unavailable') return <AnalysisUnavailable name="optima network" detail={network.detail} />;
  const graph = { run, maximising, domain, location, views };
  return (
    <div className="optima-page">
      <div className="optima-graphs">
        <ReferenceGraph network={network} {...graph} notice={network.problem === 'GP' ? <GpBadge /> : undefined} />
        <PathsGraph network={network} {...graph} />
      </div>
      <IslandBests network={network} maximising={maximising} />
    </div>
  );
}

// The optima network the Overview previews, when there is one.
export const previewNetwork = (network: RunResult['analyses']['optima']) => (network.status === 'ready' ? network : null);

export default function OptimaTab({ run, result, location, views }: { run: Run; result: ResultQuery; location: string | null; views: OptimaViews }) {
  if (!result.data) return <NoResult run={run} result={result} />;
  return <Optima run={run} result={result.data} location={location} views={views} />;
}
