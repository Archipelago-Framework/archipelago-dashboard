import { fireEvent, screen, within } from '@testing-library/react';
import { expect, it } from 'vitest';

import { openApp } from '@/test/app.tsx';
import { makeResult, makeRun } from '@/test/fixtures.ts';
import { ATTRACTOR_EXPLAINABILITY } from '@/test/fixtures/attractors.ts';
import type { EscapeLon, LonAnalysis, LonCopy, LonPoint, OperatorLon, TrajectoryLon } from '@/types.ts';

import { transferRecords } from './transferRecords.ts';

const lon: LonAnalysis = {
  target: 0,
  best_fitness: 8,
  best_cluster: null,
  target_evaluations: 0,
  target_copy_evaluations: 0,
  target_clusters: [],
  local_checked: 1,
  local_evaluations: 0,
  local_optima: 0,
  local_clusters: [],
  reference: null,
  reference_optima_reached: null,
  copies: [],
  copy_count: 0,
  instance: 'test-instance',
  island: {
    method: 'Population leaders',
    nodes: [{ id: 'a', category: 'observed', fitness: 8, strength: 0, x: 0, y: 0 }],
    edges: [],
    observations: {
      leader_steps: 0,
      projected_leader_steps: 0,
      same_basin_leader_steps: 0,
      replacements: 0,
      projected_replacements: 0,
      same_basin_replacements: 0,
    },
    recorded_copies: 0,
    projected_copies: 0,
    same_basin_copies: 0,
    migration_edges: [],
  },
};

const operator: OperatorLon = {
  method: 'Selected parent-to-offspring moves',
  nodes: [{ ...lon.island!.nodes[0]!, category: 'sampled' }],
  edges: [],
  migration_edges: [],
  selected_generations: 1,
  total_generations: 1,
  selected_offspring: 1,
  projected_links: 1,
  same_basin_links: 1,
  non_improving_links: 0,
  improving_links: 0,
};

const escape: EscapeLon = {
  method: 'Perturb and descend',
  nodes: [...operator.nodes, { id: 'b', category: 'untested', fitness: 3, strength: 1, x: 0.5, y: 0.5 }],
  edges: [['a', 'b', 1]],
  observed_basins: 1,
  tested_sources: ['a'],
  trials_per_source: 8,
  returned_to_source: 3,
  non_improving: 4,
};

const withOperator = { ...lon, island: { ...lon.island!, operator } };
const trajectory: TrajectoryLon = {
  method: 'Recorded island leaders',
  mode: 'shadow_local_search',
  nodes: ['a', 'b'].map((id, index) => ({
    ...operator.nodes[0]!,
    id,
    lo_vector: [index],
    first_seen_gen: index,
    visiting_islands: [0],
    total_dwell_gens: 0,
    dwell_by_island: {},
  })),
  edges: [['a', 'b', 1]],
  migration_edges: [['b', 'a', 1]],
  evolution_edges: [
    {
      src_node: 'a',
      dst_node: 'b',
      edge_type: 'evo',
      weight: 1,
      island_src: 0,
      island_dst: 0,
      migrant_lo: null,
      gen_timestamps: [1],
    },
  ],
  realized_migration_edges: [
    {
      src_node: 'b',
      dst_node: 'a',
      edge_type: 'mig',
      weight: 1,
      island_src: 1,
      island_dst: 0,
      migrant_lo: 'a',
      gen_timestamps: [2],
    },
  ],
  evolution_steps: 1,
  expected_islands: [0],
  nominal_response_window: 3,
  migration_interval: 10,
  migration_size: 1,
  checkpoints: [{ island: 0, generation: 0, node_id: 'a', cluster_id: 10 }],
  migrations: [
    {
      event_id: 'arrival:1',
      transfer_id: 'transfer:1',
      generation: 1,
      source_island: 1,
      target_island: 0,
      pre_node: 'b',
      migrant_lo: 'a',
      post_node: 'a',
      response_window: 1,
      migrant_ancestry_retained: true,
      reason: null,
    },
  ],
};
const withTrajectory: LonAnalysis = {
  ...withOperator,
  trajectory,
  comparison: {
    reference: {
      node_count: 2,
      funnel_count: 1,
      global_funnel_incoming_strength: 0,
      neutrality_ratio: null,
      identity_rule: 'canonical genotype',
      neutral_compression: false,
      precompression_node_count: 2,
      best_sampled_sink_ids: ['a'],
    },
    reference_membership: { a: { is_sink: true, is_global: true, funnel_ids: ['a'] } },
    alignment: { a: { in_ref_lon: true, ref_node_id: 'a', funnel_ids: ['a'], is_global: true } },
    metrics: {
      reference_coverage: 0.5,
      funnel_coverage: 1,
      suboptimal_dwell_ratio: null,
      bridge_ratio: null,
      synchronization_generation: 0,
      active_funnels: [{ generation: 0, count: 1, mapped_islands: 1, total_islands: 1, common_funnel_id: 'a' }],
      migration_outcomes: { exploration: 1 },
      comparable_dwell_steps: 0,
      crossing_evolution_edges: 0,
      crossing_migration_edges: 1,
      unmapped_bridge_edges: 0,
    },
    migration_outcomes: { 'arrival:1': { outcome: 'exploration', subtype: 'direct_takeover' } },
    cluster_funnels: { 10: ['a'] },
    window_sensitivity: { 1: { exploration: 1 }, 3: { unresolved: 1 } },
  },
};

it('shows the reference and a rerun link when a saved run has only probes and leader changes', async () => {
  const run = makeRun('on');
  await openApp('/runs/on/lon', {
    'GET /runs/on': () => ({ body: run }),
    'GET /runs/on/result': () => ({
      body: makeResult({
        lon: {
          ...lon,
          reference: { method: 'Independent reference', nodes: operator.nodes, edges: [] },
          island: { ...lon.island!, escape },
        },
      }),
    }),
  });
  const reference = within(screen.getByRole('article', { name: 'Reference LON' }));
  expect(reference.getByText('Built using iterated local search (ILS)')).toBeTruthy();
  expect(reference.getByLabelText(/Reference LON\. 1 basins and 0 directed links/)).toBeTruthy();
  const island = within(screen.getByRole('article', { name: 'Island LON' }));
  expect(island.getByText('Island LON is unavailable for this saved run')).toBeTruthy();
  expect(within(island.getByRole('group', { name: 'Graph controls' })).getByRole('button', { name: 'About Island LON' })).toBeTruthy();
  expect(island.getByRole('link', { name: 'Open rerun settings' }).getAttribute('href')).toBe('/runs/new?from=on');
  expect(island.queryByLabelText(/basins and .* directed links/)).toBeNull();
  fireEvent.click(within(screen.getByRole('navigation', { name: 'Run views' })).getByRole('link', { name: 'Overview' }));
  const card = within(screen.getByRole('heading', { name: 'Local optima network' }).closest('section')!);
  expect(card.getByRole('heading', { name: 'Reference LON' })).toBeTruthy();
  expect(card.queryByRole('heading', { name: 'Island LON' })).toBeNull();
});

it('shows all projected basins and the operator and replacement transitions', async () => {
  const island = lon.island!;
  const base = island.nodes[0]!;
  const run = makeRun('on');
  await openApp('/runs/on/lon', {
    'GET /runs/on': () => ({ body: run }),
    'GET /runs/on/result': () => ({
      body: makeResult({
        lon: {
          ...lon,
          island: {
            ...island,
            recorded_copies: 1,
            projected_copies: 1,
            operator: {
              method: 'Selected operator moves',
              sampling: {
                recorded_offspring: 20000,
                eligible_offspring: 16,
                ordinary_sample: 4,
                arrivals_with_selected_child: 1,
                discovery: [
                  { percent: 20, offspring: 3, projected_offspring: 3, basins: 2, improving_transitions: 1 },
                  { percent: 25, offspring: 4, projected_offspring: 4, basins: 3, improving_transitions: 2 },
                ],
              },
              nodes: [
                { ...base, category: 'sampled' },
                { ...base, id: 'b', category: 'sampled_sink', fitness: 3 },
                { ...base, id: 'arrival', category: 'sampled_sink', fitness: 4 },
                { ...base, id: 'isolated', category: 'sampled_sink', fitness: 5 },
              ],
              edges: [['a', 'b', 3]],
              migration_edges: [['arrival', 'a', 1]],
              selected_generations: 2,
              total_generations: 2,
              selected_offspring: 5,
              projected_links: 5,
              same_basin_links: 0,
              non_improving_links: 2,
              improving_links: 3,
            },
          },
        },
      }),
    }),
  });
  const panel = within(screen.getByRole('article', { name: 'Island LON' }));
  expect(screen.queryByRole('group', { name: 'Island graph evidence' })).toBeNull();
  expect(screen.getByRole('button', { name: '3D' }).getAttribute('aria-pressed')).toBe('true');
  fireEvent.click(screen.getByRole('button', { name: '2D' }));
  expect(panel.getByText('4 projected basins · 1 distinct improving transition')).toBeTruthy();
  expect(panel.getByLabelText(/4 basins and 2 directed links/)).toBeTruthy();
  const component = screen.getByRole('combobox', { name: 'Island graph component' });
  fireEvent.change(component, { target: { value: 'a' } });
  expect(panel.getByText('Showing 3 of 4 basins in this component')).toBeTruthy();
  expect(panel.getByLabelText(/3 basins and 2 directed links/)).toBeTruthy();
  fireEvent.change(component, { target: { value: 'all' } });
  expect(panel.getByLabelText(/4 basins and 2 directed links/)).toBeTruthy();
  expect(panel.queryByText('Sampled operator moves · 25% target')).toBeNull();
  fireEvent.click(panel.getByText('What the sample found'));
  expect(panel.getByText(/20% target · 3 of 3 offspring projected · 2 basins/)).toBeTruthy();
  expect(panel.getByText(/25% target · 4 of 4 offspring projected · 3 basins/)).toBeTruthy();
  expect(panel.getByText(/5 of 20,000 selected evaluations included/)).toBeTruthy();
  expect(panel.getByText(/1 of 1 migrant arrivals projected/)).toBeTruthy();
  expect(panel.getByText(/3 improved/)).toBeTruthy();
  expect(panel.getByText('Migrant replacement')).toBeTruthy();
  expect(panel.getByText('No recorded improving exit')).toBeTruthy();
});

it('keeps the Overview Attractors preview and LON available for the same result', async () => {
  const run = makeRun('both');
  const result = makeResult({ explainability: ATTRACTOR_EXPLAINABILITY.ready, lon: { ...withTrajectory, reference: trajectory } });
  const fetch = await openApp('/runs/both', {
    'GET /runs/both': () => ({ body: run }),
    'GET /runs/both/result': () => ({ body: result }),
  });

  expect(screen.getByRole('group', { name: 'Attractor network preview' })).toBeTruthy();
  const card = within(screen.getByRole('heading', { name: 'Local optima network' }).closest('section')!);
  expect(card.getByRole('heading', { name: 'Reference LON' })).toBeTruthy();
  expect(card.getByRole('heading', { name: 'Island LON' })).toBeTruthy();
  expect(card.getByLabelText(/^Reference LON preview\. Drag/)).toBeTruthy();
  expect(card.getByLabelText(/^Island LON preview\. Drag/)).toBeTruthy();
  expect(card.queryByText('Island basins')).toBeNull();
  expect(card.queryByText('Reference optima')).toBeNull();
  expect(card.queryByText('Migration links')).toBeNull();
  const nav = within(screen.getByRole('navigation', { name: 'Run views' }));
  fireEvent.click(card.getByRole('link', { name: 'LON analysis' }));
  expect(screen.getByRole('article', { name: 'Island LON' })).toBeTruthy();
  const graphHelp = (title: string) => {
    const panel = within(screen.getByRole('article', { name: title }));
    return within(panel.getByRole('group', { name: 'Graph controls' })).getByRole('button', { name: `About ${title}` });
  };
  const referenceHelp = graphHelp('Reference LON');
  const islandHelp = graphHelp('Island LON');
  fireEvent.click(referenceHelp);
  expect(screen.getByText(/ILS\) samples the problem/)).toBeTruthy();
  expect(screen.getByText('Fly to a node')).toBeTruthy();
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(referenceHelp.getAttribute('aria-expanded')).toBe('false');
  fireEvent.click(islandHelp);
  expect(screen.getByText(/Orange links connect the receiving leader/)).toBeTruthy();
  expect(screen.getByText('Toggle full screen')).toBeTruthy();
  fireEvent.keyDown(document, { key: 'Escape' });
  fireEvent.click(nav.getByRole('link', { name: 'Attractors' }));
  expect(screen.getByRole('region', { name: 'Attractor analysis' })).toBeTruthy();
  fireEvent.click(nav.getByRole('link', { name: 'Overview' }));
  expect(screen.getByRole('group', { name: 'Attractor network preview' })).toBeTruthy();
  expect(fetch.mock.calls.filter(([url]) => new URL(url).pathname === '/runs/both/result')).toHaveLength(1);
});

it.each([true, false])('shows just the current Island LON when migration is %s', async (enabled) => {
  const original = makeRun('current');
  const run = {
    ...original,
    paired_from_run_id: 'previous',
    run_settings: { ...original.run_settings, seed: undefined, 'migration.enabled': enabled },
  };
  const fetch = await openApp('/runs/current/lon', {
    'GET /runs/current': () => ({ body: run }),
    'GET /runs/current/result': () => ({ body: makeResult({ lon: { ...withOperator, reference: operator } }) }),
  });
  const graphs = within(screen.getByRole('region', { name: 'Landscape graphs' }));
  expect(graphs.getAllByRole('article')).toHaveLength(2);
  const reference = within(graphs.getByRole('article', { name: 'Reference LON' }));
  expect(reference.getByRole('link', { name: 'Network' }).getAttribute('href')).toBe('/runs/current/network');
  expect(screen.queryByRole('heading', { name: 'LON analysis' })).toBeNull();
  const island = within(graphs.getByRole('article', { name: 'Island LON' }));
  expect(island.getByLabelText(/1 basins and 0 directed links/)).toBeTruthy();
  expect(island.getByRole('link', { name: 'Network' }).getAttribute('href')).toBe('/runs/current/network');
  expect(screen.queryByRole('region', { name: /migration on versus off|migration evidence/i })).toBeNull();
  expect(screen.queryByRole('group', { name: 'Run displayed' })).toBeNull();
  expect(fetch.mock.calls.some(([url]) => /paired_from_run_id|\/runs\/previous|preset=/.test(url))).toBe(false);
});

it('explains the raw best and target in one description each while keeping the island graph', async () => {
  const run = makeRun('current');
  const evidence = { ...withTrajectory, best_cluster: 12, reference: trajectory, reference_optima_reached: 0 };
  await openApp('/runs/current/lon', {
    'GET /runs/current': () => ({ body: run }),
    'GET /runs/current/result': () => ({ body: makeResult({ lon: evidence }) }),
  });
  const best = screen.getByRole('heading', { name: 'Best score recorded' }).closest('article')!;
  expect(
    within(best)
      .getByRole('link', { name: /View in Network/ })
      .getAttribute('href')
  ).toBe('/runs/current/network?cluster=12');
  expect(best.querySelectorAll('p')).toHaveLength(1);
  expect(within(best).getByText('Best logged score, including migrant arrivals.')).toBeTruthy();
  const target = screen.getByRole('heading', { name: 'Known global optimum' }).closest('article')!;
  expect(target.querySelectorAll('p')).toHaveLength(1);
  expect(within(target).getByText('The closest recorded score was 8 away.')).toBeTruthy();
  const reference = within(screen.getByRole('article', { name: 'Reference LON' }));
  expect(reference.getByText('Built using iterated local search (ILS)')).toBeTruthy();
  expect(reference.queryByText('Recorded island leaders.')).toBeNull();
  const island = within(screen.getByRole('article', { name: 'Island LON' }));
  expect(island.queryByText(/checkpoints mapped to basins/)).toBeNull();
  expect(island.queryByText('Leader checkpoints · Shadow local search')).toBeNull();
  expect(island.queryByText('Built using iterated local search (ILS)')).toBeNull();
  expect(screen.queryByText(/See where the islands searched/)).toBeNull();
  expect(screen.queryByText('Lower fitness is better')).toBeNull();
  expect(screen.queryByText(/Both graphs use the same fitness scale/)).toBeNull();
  expect(screen.getByRole('group', { name: 'LON dimensions' })).toBeTruthy();
  expect(island.getByLabelText(/2 basins and 2 directed links/)).toBeTruthy();
  expect(island.getByText('Migration response with retained ancestry')).toBeTruthy();
  expect(screen.queryByRole('region', { name: 'Island trajectory evidence' })).toBeNull();
  expect(screen.queryByText('How to read the evidence')).toBeNull();
});

const receiver: LonPoint = {
  id: 'receiver',
  island: 0,
  generation: 2,
  evaluation: 90,
  fitness: 5,
  basin: 'a',
  basin_fitness: 3,
  cluster: 2,
  target_hit: false,
};
const arrival: LonPoint = { ...receiver, id: 'arrival-1', evaluation: 100, fitness: 6, basin_fitness: 4, cluster: 3 };
const copy: LonCopy = {
  id: arrival.id,
  transfer: 'transfer-1',
  source: { ...arrival, island: 4 },
  before: receiver,
  before_source: 'receiver_leader',
  arrival,
  follow_up: null,
  path: [],
  same_genome: true,
};

it('groups copy counts and shows one compact fitness card for each selected transfer', async () => {
  const followUp = { ...receiver, id: 'descendant', evaluation: 120, fitness: 0, target_hit: true, basin_fitness: 0 };
  const nextArrival = { ...arrival, id: 'arrival-2', evaluation: 101, fitness: 9 };
  const laterArrival = { ...arrival, id: 'arrival-3', evaluation: 140, generation: 4, fitness: 9 };
  const copies = [
    copy,
    { ...copy, id: nextArrival.id, arrival: nextArrival, follow_up: followUp },
    { ...copy, id: laterArrival.id, transfer: 'transfer-2', arrival: laterArrival },
  ];
  const run = makeRun('current');
  await openApp('/runs/current/lon', {
    'GET /runs/current': () => ({ body: run }),
    'GET /runs/current/result': () => ({ body: makeResult({ lon: { ...withOperator, copies, copy_count: copies.length } }) }),
  });
  const evidence = within(screen.getByRole('region', { name: 'Migration evidence' }));
  expect(evidence.getByText('No outcomes were recorded for the receiving islands’ leaders.')).toBeTruthy();
  expect(evidence.queryByText('Inspect individual transfers')).toBeNull();
  expect(evidence.queryByRole('figure')).toBeNull();
  const explorer = within(screen.getByRole('region', { name: 'Transfer explorer' }));
  const list = within(explorer.getByRole('listbox', { name: 'Transfers' }));
  expect(list.getAllByRole('option')).toHaveLength(2);
  fireEvent.click(list.getByRole('option', { name: /^Gen 2 / }));
  const inspected = within(explorer.getByRole('complementary', { name: 'Selected transfer' }));
  expect(inspected.getByText(/Gen 2 · 2 copies/)).toBeTruthy();
  expect(inspected.queryByText('Copy details')).toBeNull();
  expect(inspected.queryByRole('combobox')).toBeNull();
  expect(inspected.getByText('Before', { selector: 'dt' }).nextElementSibling?.textContent).toBe('5');
  expect(inspected.getByText('Arrival', { selector: 'dt' }).nextElementSibling?.textContent).toBe('9');
  expect(inspected.getByText('Descendant', { selector: 'dt' }).nextElementSibling?.textContent).toBe('0');
  expect(inspected.queryByRole('button', { name: 'View on Island LON' })).toBeNull();
  fireEvent.click(explorer.getByRole('button', { name: 'View on Island LON' }));
  expect(list.getByRole('option', { name: /^Gen 2 /, selected: true })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Clear highlighted basins' }));
  expect(explorer.queryByRole('complementary', { name: 'Selected transfer' })).toBeNull();
});

it('presents projected optima as evidence separate from evaluated optimum hits for legacy copies', async () => {
  const run = makeRun('legacy');
  const descendant = { ...receiver, target_hit: undefined, evaluation: 120, fitness: 5, basin_fitness: 0 };
  const legacy = { ...copy, before_source: undefined, arrival: { ...arrival, target_hit: undefined }, follow_up: descendant };
  await openApp('/runs/legacy/lon', {
    'GET /runs/legacy': () => ({ body: run }),
    'GET /runs/legacy/result': () => ({ body: makeResult({ lon: { ...withOperator, copy_count: 1, copies: [legacy] } }) }),
  });
  const explorer = within(screen.getByRole('region', { name: 'Transfer explorer' }));
  fireEvent.click(explorer.getByRole('option', { name: /better basin projected/i }));
  const inspected = within(explorer.getByRole('complementary', { name: 'Selected transfer' }));
  expect(inspected.getByText('Descendant', { selector: 'dt' }).nextElementSibling?.textContent).toBe('5');
  expect(inspected.getByText('Descendant gain', { selector: 'dt' }).nextElementSibling?.textContent).toBe('0');
  expect(inspected.getByText('Baseline uses the receiver’s saved best evaluation.')).toBeTruthy();
});

it('shows zero arrival advantage when the copy and receiver had the same optimal score', async () => {
  const run = makeRun('at-target');
  const atTarget = { ...copy, before: { ...receiver, fitness: 0, target_hit: true }, arrival: { ...arrival, fitness: 0, target_hit: true } };
  await openApp('/runs/at-target/lon', {
    'GET /runs/at-target': () => ({ body: run }),
    'GET /runs/at-target/result': () => ({ body: makeResult({ lon: { ...withOperator, copy_count: 1, copies: [atTarget] } }) }),
  });
  const explorer = within(screen.getByRole('region', { name: 'Transfer explorer' }));
  fireEvent.click(explorer.getByRole('option'));
  const inspected = within(explorer.getByRole('complementary', { name: 'Selected transfer' }));
  expect(inspected.getByText('Before', { selector: 'dt' }).nextElementSibling?.textContent).toBe('0');
  expect(inspected.getByText('Arrival', { selector: 'dt' }).nextElementSibling?.textContent).toBe('0');
  expect(inspected.getByText('Arrival advantage', { selector: 'dt' }).nextElementSibling?.textContent).toBe('0');
});

it.each([true, false])('requires retained ancestry before presenting a leader response as an improvement (%s)', async (retained) => {
  const run = makeRun('current');
  const response = {
    ...trajectory,
    nodes: [
      { ...trajectory.nodes[0]!, fitness: 0, category: 'global' as const },
      { ...trajectory.nodes[1]!, fitness: 4 },
    ],
    migrations: [{ ...trajectory.migrations[0]!, event_id: copy.id, migrant_ancestry_retained: retained }],
  };
  await openApp('/runs/current/lon', {
    'GET /runs/current': () => ({ body: run }),
    'GET /runs/current/result': () => ({
      body: makeResult({ lon: { ...withTrajectory, trajectory: response, copy_count: 1, copies: [copy] } }),
    }),
  });
  const explorer = within(screen.getByRole('region', { name: 'Transfer explorer' }));
  fireEvent.click(explorer.getByRole('option', { name: retained ? /leader reached a better basin/i : /ancestry absent at follow-up/i }));
  const inspected = within(explorer.getByRole('complementary', { name: 'Selected transfer' }));
  const chart = within(screen.getByRole('figure', { name: 'Migration outcomes by arrival' }));
  const basinEntry = chart.getByText('Entered the global-optimum basin', { selector: 'dt' });
  expect(basinEntry.nextElementSibling?.textContent).toBe(retained ? '100%' : '0%');
  expect(inspected.getByText('Arrival', { selector: 'dt' }).nextElementSibling?.textContent).toBe('6');
});

it('counts arrivals once across outcome tiles and separates missing evidence and absent ancestry', async () => {
  const first = trajectory.migrations[0]!;
  const migrations = [
    { ...first, event_id: 'optimum', pre_node: 'b', post_node: 'global' },
    { ...first, event_id: 'better', pre_node: 'receipt-only', post_node: 'a' },
    { ...first, event_id: 'worse', pre_node: 'a', post_node: 'b' },
    { ...first, event_id: 'equal', pre_node: 'a', post_node: 'equal' },
    { ...first, event_id: 'no-ancestry', pre_node: 'b', post_node: 'a', migrant_ancestry_retained: false },
    { ...first, event_id: 'overlap', pre_node: 'b', post_node: 'global', reason: 'intervening_migration' },
    { ...first, event_id: 'no-score', pre_node: 'missing', post_node: 'global' },
  ];
  const evidence = {
    ...lon,
    copy_count: migrations.length,
    trajectory: {
      ...trajectory,
      migrations,
      nodes: [
        { ...trajectory.nodes[0]!, fitness: 3 },
        { ...trajectory.nodes[1]!, fitness: 8 },
        { ...trajectory.nodes[0]!, id: 'global', fitness: 0, category: 'global' as const },
        { ...trajectory.nodes[0]!, id: 'equal', fitness: 3 },
      ],
      receipt_only_basin_fitness: { 'receipt-only': 7 },
    },
  };
  await openApp('/runs/chart/lon', {
    'GET /runs/chart': () => ({ body: makeRun('chart') }),
    'GET /runs/chart/result': () => ({ body: makeResult({ lon: evidence }) }),
  });
  const chart = within(screen.getByRole('figure', { name: 'Migration outcomes by arrival' }));
  expect(chart.getByText('Share of 7 arrivals by outcome for the receiving island’s leader.')).toBeTruthy();
  expect(chart.queryByText('Where did the receiving island’s leader go?')).toBeNull();
  for (const title of [
    'Entered the global-optimum basin',
    'Better basin',
    'Worse basin',
    'Same basin score',
    'No migrant ancestry in later leader',
  ]) {
    const term = chart.getByText(title, { selector: 'dt' });
    const tile = term.closest<HTMLElement>('.lon-outcome-tile')!;
    expect(tile).toBeTruthy();
    expect(within(tile).getByText('14.3%')).toBeTruthy();
    expect(term.nextElementSibling?.textContent).toBe('14.3%');
  }
  expect(chart.getByText('Outcome uncertain', { selector: 'dt' }).nextElementSibling?.textContent).toBe('28.6%');
  expect(chart.queryByText('Why some outcomes are uncertain')).toBeNull();
  expect(chart.queryByText('How to interpret these outcomes')).toBeNull();
  expect(chart.queryByText(/Median score difference/)).toBeNull();
  expect(screen.getByText('The closest recorded score was 8 away.')).toBeTruthy();
});

it('uses the maximizing direction and shows no global-basin category without a known target', async () => {
  const response = {
    ...trajectory,
    migrations: trajectory.migrations.map((event) => ({ ...event, pre_node: 'a', post_node: 'b' })),
    nodes: [
      { ...trajectory.nodes[0]!, fitness: 3 },
      { ...trajectory.nodes[1]!, fitness: 8 },
    ],
  };
  const result = makeResult({ lon: { ...lon, target: null, copy_count: 1, trajectory: response } });
  await openApp('/runs/max/lon', {
    'GET /runs/max': () => ({ body: makeRun('max') }),
    'GET /runs/max/result': () => ({ body: { ...result, run: { ...result.run, maximising: true } } }),
  });
  const chart = within(screen.getByRole('figure', { name: 'Migration outcomes by arrival' }));
  expect(chart.getByText('Better basin', { selector: 'dt' }).nextElementSibling?.textContent).toBe('100%');
  expect(chart.queryByText('Entered the global-optimum basin', { selector: 'dt' })).toBeNull();
  const zeroTile = chart.getByText('Worse basin', { selector: 'dt' }).closest<HTMLElement>('.lon-outcome-tile')!;
  expect(within(zeroTile).getByText('0%')).toBeTruthy();
  expect(screen.getByText('No certified optimum in the run data.')).toBeTruthy();
});

it('shows distinct optima and the number of evaluations that passed the local check separately', async () => {
  await openApp('/runs/audit/lon', {
    'GET /runs/audit': () => ({ body: makeRun('audit') }),
    'GET /runs/audit/result': () => ({ body: makeResult({ lon: { ...lon, local_optima: 7, local_evaluations: 26, local_checked: 851 } }) }),
  });
  const card = screen.getByRole('heading', { name: 'Distinct local optima found' }).closest('article')!;
  expect(within(card).getByText('7')).toBeTruthy();
  expect(card.querySelectorAll('p')).toHaveLength(1);
  expect(within(card).getByText('26 of 851 checks confirmed a local optimum.')).toBeTruthy();
});

function explorerEvidence(): LonAnalysis {
  const sample = { ...copy, follow_up: { ...receiver, id: 'new-leader', fitness: 4 } };
  const laterCopy = {
    ...sample,
    id: 'arrival-2',
    transfer: 'transfer-2',
    arrival: { ...arrival, id: 'arrival-2', generation: 4 },
  };
  const earlierResponse = {
    ...trajectory.migrations[0]!,
    event_id: sample.id,
    generation: 1,
    migrant_lo: 'a',
    post_individual_id: sample.follow_up!.id,
    migrant_recombination_observed: true,
  };
  const laterResponse = { ...earlierResponse, event_id: laterCopy.id, transfer_id: laterCopy.transfer, generation: 4 };
  return {
    ...withTrajectory,
    copy_count: 2,
    copies: [sample, laterCopy],
    trajectory: {
      ...trajectory,
      nodes: [
        { ...trajectory.nodes[0]!, fitness: 3 },
        { ...trajectory.nodes[1]!, fitness: 8 },
      ],
      realized_migration_edges: trajectory.realized_migration_edges.map((edge) => ({ ...edge, gen_timestamps: [2, 5] })),
      migrations: [earlierResponse, laterResponse],
    },
  };
}

it('separates simultaneous transfers without moving them past the next generation', async () => {
  const evidence = explorerEvidence();
  const graph = evidence.trajectory!;
  const first = graph.migrations[0]!;
  const simultaneous = { ...graph.migrations[1]!, generation: 1, target_island: 2 };
  const next = { ...first, event_id: 'next', transfer_id: 'next', generation: 2 };
  await openApp('/runs/dense/lon', {
    'GET /runs/dense': () => ({ body: makeRun('dense') }),
    'GET /runs/dense/result': () => ({
      body: makeResult({ lon: { ...evidence, trajectory: { ...graph, migrations: [first, simultaneous, next] } } }),
    }),
  });

  const timeline = within(screen.getByLabelText('Migration timeline'));
  const position = (mark: HTMLElement) => Number(mark.querySelector('.lon-transfer-dot')!.getAttribute('cx'));
  const [left, right] = timeline.getAllByRole('button', { name: /^Gen 1 ·/ }).map(position);
  expect(left).toBeLessThan(right!);
  expect(right).toBeLessThan(position(timeline.getByRole('button', { name: /^Gen 2 ·/ })));
});

it('uses the last checkpoint to scale the timeline for a large run', async () => {
  const evidence = explorerEvidence();
  const lastGeneration = 160_000;
  const checkpoints = Array.from({ length: lastGeneration + 1 }, (_, generation) => ({ ...trajectory.checkpoints[0]!, generation }));
  await openApp('/runs/large/lon', {
    'GET /runs/large': () => ({ body: makeRun('large') }),
    'GET /runs/large/result': () => ({ body: makeResult({ lon: { ...evidence, trajectory: { ...evidence.trajectory!, checkpoints } } }) }),
  });

  const timeline = within(screen.getByLabelText('Migration timeline'));
  expect(timeline.getByText(`Gen ${lastGeneration.toLocaleString()}`)).toBeTruthy();
});

it('links only retained responses matching the graph, including two transfers that share an orange edge', () => {
  const evidence = explorerEvidence();
  const record = transferRecords(evidence, false);
  expect(record).toHaveLength(2);
  expect(record.map(({ links }) => links.map(({ from, to }) => [from, to]))).toEqual([[['b', 'a']], [['b', 'a']]]);
  expect(record[0]?.arrivalAdvantage).toBe(-1);
  expect(record[0]?.descendantGain).toBe(1);
  expect(record[0]?.mechanics).toContain('Recombinant descendant beat both scores');

  const graph = evidence.trajectory!;
  const unlinked = transferRecords(
    {
      ...evidence,
      trajectory: { ...graph, migrations: [graph.migrations[0]!, { ...graph.migrations[1]!, generation: 5 }] },
    },
    false
  );
  expect(unlinked[1]?.links).toEqual([]);
});

it('keeps the transfer list, timeline, physics, and highlighted LON link in sync', async () => {
  const evidence = explorerEvidence();
  await openApp('/runs/explore/lon', {
    'GET /runs/explore': () => ({ body: makeRun('explore') }),
    'GET /runs/explore/result': () => ({ body: makeResult({ lon: evidence }) }),
  });
  const explorer = within(screen.getByRole('region', { name: 'Transfer explorer' }));
  const list = within(explorer.getByRole('listbox', { name: 'Transfers' }));
  const [firstRow, secondRow] = list.getAllByRole('option');
  expect(list.getAllByRole('option')).toHaveLength(2);
  const timeline = within(explorer.getByLabelText('Migration timeline'));
  const first = timeline.getByRole('button', { name: /Gen 1 · Island 2/ });
  fireEvent.click(firstRow!);
  expect(firstRow?.getAttribute('aria-selected')).toBe('true');
  expect(first.getAttribute('aria-pressed')).toBe('true');
  expect(explorer.getByRole('complementary', { name: 'Selected transfer' }).textContent).toContain('Gen 1');
  expect(screen.getByText('Selected migration link highlighted')).toBeTruthy();
  fireEvent.keyDown(firstRow!, { key: 'End' });
  expect(document.activeElement).toBe(secondRow);
  expect(secondRow?.getAttribute('aria-selected')).toBe('true');
  fireEvent.click(first);
  expect(firstRow?.getAttribute('aria-selected')).toBe('true');
  fireEvent.keyDown(first, { key: 'ArrowRight' });
  expect(secondRow?.getAttribute('aria-selected')).toBe('true');
  expect(timeline.getByRole('button', { name: /Gen 4 · Island 2/ }).getAttribute('aria-pressed')).toBe('true');
  fireEvent.click(explorer.getByRole('button', { name: 'Physics' }));
  const physics = within(explorer.getByLabelText('Transfer Physics phase plot'));
  expect(physics.getByRole('button', { name: /Gen 4 · Island 2/ }).getAttribute('aria-pressed')).toBe('true');
  expect(explorer.getByText('Recombinant descendant beat both scores')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Clear highlighted basins' }));
  expect(screen.queryByText('Selected migration link highlighted')).toBeNull();
});

it('plots real fitness losses below zero in both Physics scales', async () => {
  const evidence = explorerEvidence();
  const [earlier, later] = evidence.copies!;
  const loss = {
    ...later!,
    arrival: { ...later!.arrival, fitness: 7 },
    follow_up: { ...later!.follow_up!, fitness: 8 },
  };
  await openApp('/runs/physics/lon', {
    'GET /runs/physics': () => ({ body: makeRun('physics') }),
    'GET /runs/physics/result': () => ({ body: makeResult({ lon: { ...evidence, copies: [earlier!, loss] } }) }),
  });
  const explorer = within(screen.getByRole('region', { name: 'Transfer explorer' }));
  fireEvent.click(explorer.getByRole('button', { name: 'Physics' }));
  const plot = explorer.getByLabelText('Transfer Physics phase plot');
  const winner = within(plot).getByRole('button', { name: /Gen 1 · Island 2/ });
  const loser = within(plot).getByRole('button', { name: /Gen 4 · Island 2/ });
  const height = (mark: HTMLElement) => Number(mark.querySelector('.lon-transfer-dot')!.getAttribute('cy'));
  function checkGains() {
    const diagonal = plot.querySelector('.lon-transfer-diagonal')!;
    const zero = Number(diagonal.getAttribute('y2'));
    expect(height(winner)).toBeLessThan(zero);
    expect(height(loser)).toBeGreaterThan(Number(diagonal.getAttribute('y1')));
    expect(loser.querySelector('title')?.textContent).toContain('Descendant gain -3');
  }
  checkGains();
  const expandedHeight = height(winner);
  fireEvent.click(explorer.getByRole('checkbox', { name: 'Expand near zero' }));
  checkGains();
  expect(height(loser)).toBeGreaterThan(height(winner));
  const winnerX = () => Number(winner.querySelector('.lon-transfer-dot')!.getAttribute('cx'));
  const linearX = winnerX();
  fireEvent.click(explorer.getByRole('checkbox', { name: 'Expand near zero' }));
  expect(winnerX()).toBeLessThan(linearX);
  expect(height(winner)).toBe(expandedHeight);
});

it('pages through all transfers and brings the selected plot event onto its page', async () => {
  const evidence = explorerEvidence();
  const copies = Array.from({ length: 13 }, (_, index) => ({
    ...copy,
    id: 'paged-arrival-' + index,
    transfer: 'paged-transfer-' + index,
    arrival: { ...copy.arrival, generation: index + 1 },
  }));
  await openApp('/runs/paged/lon', {
    'GET /runs/paged': () => ({ body: makeRun('paged') }),
    'GET /runs/paged/result': () => ({
      body: makeResult({
        lon: { ...evidence, copies, copy_count: copies.length, trajectory: { ...evidence.trajectory!, migrations: [] } },
      }),
    }),
  });
  const explorer = within(screen.getByRole('region', { name: 'Transfer explorer' }));
  const list = within(explorer.getByRole('listbox', { name: 'Transfers' }));
  const pages = within(explorer.getByRole('navigation', { name: 'Transfer list pages' }));
  const previous = pages.getByRole('button', { name: 'Previous page' });
  const next = pages.getByRole('button', { name: 'Next page' });
  expect(previous).toHaveProperty('disabled', true);
  expect(pages.getByRole('status').textContent).toBe('Page 1 of 3');
  expect(list.getAllByRole('option')).toHaveLength(6);
  const lastOnFirstPage = list.getByRole('option', { name: /^Gen 6 / });
  fireEvent.keyDown(lastOnFirstPage, { key: 'ArrowDown' });
  expect(pages.getByRole('status').textContent).toBe('Page 2 of 3');
  expect(document.activeElement).toBe(list.getByRole('option', { name: /^Gen 7 /, selected: true }));
  fireEvent.click(next);
  expect(pages.getByRole('status').textContent).toBe('Page 3 of 3');
  expect(list.getAllByRole('option')).toHaveLength(1);
  expect(next).toHaveProperty('disabled', true);
  expect(explorer.getByRole('complementary', { name: 'Selected transfer' }).textContent).toContain('Gen 7');
  fireEvent.click(previous);
  expect(list.getByRole('option', { name: /^Gen 7 /, selected: true })).toBeTruthy();
  const timeline = within(explorer.getByLabelText('Migration timeline'));
  fireEvent.click(timeline.getByRole('button', { name: /^Gen 1 / }));
  expect(pages.getByRole('status').textContent).toBe('Page 1 of 3');
  expect(list.getByRole('option', { name: /^Gen 1 /, selected: true })).toBeTruthy();
});
