import type { LonAnalysis, LonCopy, TrajectoryLon } from '@/types.ts';

import { basinScores, better, classifyLeaderResponse } from './analysis.ts';
import { basinPairKey, MIGRATION_EDGE } from './referenceScene.ts';

type Response = TrajectoryLon['migrations'][number];

export const TRANSFER_OUTCOMES = {
  basin: { color: MIGRATION_EDGE, label: 'Leader reached a better basin' },
  projection: { color: '#75a9ef', label: 'Better basin projected for a copy' },
  descendant: { color: '#53c4a1', label: 'Descendant improved fitness' },
  arrival: { color: '#e194b9', label: 'Better fitness on arrival' },
  absorbed: { color: '#8795a5', label: 'Ancestry absent at follow-up' },
  other: { color: '#e4877c', label: 'Other recorded response' },
  uncertain: { color: '#b49ae8', label: 'Outcome uncertain' },
} as const;

type TransferOutcome = keyof typeof TRANSFER_OUTCOMES;

export type TransferRecord = {
  id: string;
  source: number | null;
  destination: number;
  generation: number;
  copies: number;
  copy: LonCopy | null;
  outcome: TransferOutcome;
  arrivalAdvantage: number | null;
  descendantGain: number | null;
  links: readonly { key: string; from: string; to: string }[];
  mechanics: string[];
};

type Arrival = { copy: LonCopy | null; response?: Response; id: string };
type Transfer = { id: string; source: number | null; destination: number; generation: number; records: Arrival[] };

const responseKey = (from: string, to: string, source: number, destination: number, migrant: string | null, generation: number) =>
  JSON.stringify([from, to, source, destination, migrant, generation]);

const priorities: Record<TransferOutcome, number> = { basin: 6, projection: 5, descendant: 4, arrival: 3, other: 2, absorbed: 1, uncertain: 0 };

function rate(record: Arrival, scores: Map<string, number>, target: number | null, maximising: boolean) {
  const { copy, response } = record;
  const basin = response && classifyLeaderResponse(response, scores, target, maximising).key;
  const direction = maximising ? 1 : -1;
  const before = copy?.before?.fitness;
  const arrival = before == null || !copy ? null : direction * (copy.arrival.fitness - before);
  const descendant = before == null || !copy?.follow_up ? null : direction * (copy.follow_up.fitness - before);
  const projected =
    better(copy?.arrival.basin_fitness, copy?.before?.basin_fitness, maximising) ||
    better(copy?.follow_up?.basin_fitness, copy?.before?.basin_fitness, maximising);
  const outcome: TransferOutcome =
    basin === 'optimum' || basin === 'better'
      ? 'basin'
      : projected
        ? 'projection'
        : descendant !== null && descendant > 0
          ? 'descendant'
          : arrival !== null && arrival > 0
            ? 'arrival'
            : basin === 'noAncestry'
              ? 'absorbed'
              : basin === 'tied' || basin === 'worse'
                ? 'other'
                : 'uncertain';
  return { outcome, arrival, descendant };
}

function knownMechanics(record: Arrival, arrival: number | null, descendant: number | null, outcome: TransferOutcome) {
  const result: string[] = [];
  const { response, copy } = record;
  if (!response || response.reason != null || response.migrant_ancestry_retained == null) return result;
  if (!response.migrant_ancestry_retained) return ['Migrant ancestry absent from the follow-up leader'];
  if (response.post_individual_id === response.event_id && response.post_node != null && response.post_node === response.migrant_lo)
    result.push('Direct takeover');
  if (
    response.migrant_recombination_observed &&
    response.post_individual_id === copy?.follow_up?.id &&
    arrival !== null &&
    descendant !== null &&
    descendant > Math.max(0, arrival)
  )
    result.push('Recombinant descendant beat both scores');
  else if (response.migrant_recombination_observed) result.push('Recombination recorded in the later leader’s ancestry');
  if (arrival !== null && arrival < 0 && outcome === 'basin') result.push('Worse arrival, better leader basin');
  return result;
}

export function transferRecords(evidence: LonAnalysis, maximising: boolean): TransferRecord[] {
  const trajectory = evidence.trajectory;
  const scores = basinScores(trajectory);
  const responses = new Map(trajectory?.migrations.map((event) => [event.event_id, event]));
  const recordedEdges = new Set(
    trajectory?.realized_migration_edges.flatMap((edge) =>
      edge.gen_timestamps.map((generation) =>
        responseKey(edge.src_node, edge.dst_node, edge.island_src, edge.island_dst, edge.migrant_lo, generation)
      )
    )
  );
  const displayedEdges = new Set(trajectory?.migration_edges.map(([from, to]) => basinPairKey(from, to)));
  const groups = new Map<string, Transfer>();
  function add(id: string, source: number | null, destination: number, generation: number, record: Arrival) {
    const key = JSON.stringify([id, source, destination, generation]);
    const transfer = groups.get(key) ?? { id: key, source, destination, generation, records: [] };
    transfer.records.push(record);
    groups.set(key, transfer);
  }
  const seen = new Set<string>();
  for (const copy of evidence.copies) {
    const response = responses.get(copy.id);
    seen.add(copy.id);
    add(
      response?.transfer_id ?? copy.transfer,
      response?.source_island ?? copy.source?.island ?? null,
      response?.target_island ?? copy.arrival.island,
      response?.generation ?? copy.arrival.generation,
      { id: copy.id, copy, response }
    );
  }
  for (const response of responses.values()) {
    if (!seen.has(response.event_id))
      add(response.transfer_id, response.source_island, response.target_island, response.generation, { id: response.event_id, copy: null, response });
  }

  return [...groups.values()]
    .map(({ records, ...transfer }) => {
      const links = new Map<string, { key: string; from: string; to: string }>();
      const rated = records
        .map((record) => {
          const { response } = record;
          let linked = false;
          if (
            response &&
            response.reason == null &&
            response.migrant_ancestry_retained &&
            response.pre_node != null &&
            response.post_node != null &&
            response.response_window != null
          ) {
            const from = response.pre_node;
            const to = response.post_node;
            const key = basinPairKey(from, to);
            linked =
              displayedEdges.has(key) &&
              recordedEdges.has(
                responseKey(
                  from,
                  to,
                  response.source_island,
                  response.target_island,
                  response.migrant_lo,
                  response.generation + response.response_window
                )
              );
            if (linked) links.set(key, { key, from, to });
          }
          return { record, linked, ...rate(record, scores, evidence.target, maximising) };
        })
        .sort(
          (a, b) =>
            Number(b.linked) - Number(a.linked) ||
            priorities[b.outcome] - priorities[a.outcome] ||
            Number(b.descendant != null) - Number(a.descendant != null) ||
            (b.descendant ?? 0) - (a.descendant ?? 0) ||
            a.record.id.localeCompare(b.record.id)
        );
      const focus = rated[0]!;
      return {
        ...transfer,
        copies: records.length,
        copy: focus.record.copy,
        outcome: focus.outcome,
        arrivalAdvantage: focus.arrival,
        descendantGain: focus.descendant,
        links: [...links.values()],
        mechanics: knownMechanics(focus.record, focus.arrival, focus.descendant, focus.outcome),
      };
    })
    .sort((a, b) => a.generation - b.generation || a.destination - b.destination || a.id.localeCompare(b.id));
}
