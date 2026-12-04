import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react';

import { islandColor } from '@/colors.ts';
import { useSize } from '@/pages/run-workspace/charts/LineChart.tsx';
import type { LonPoint } from '@/types.ts';

import { displayScore, number } from './analysis.ts';
import { TRANSFER_OUTCOMES, type TransferRecord } from './transferRecords.ts';
import './transferExplorer.css';

const defaultWidth = 680;
const outcomeKey = {
  basin: 'Better leader basin',
  projection: 'Better projected basin',
  descendant: 'Fitter descendant',
  arrival: 'Fitter arrival',
  absorbed: 'Ancestry absent',
  other: 'Other response',
  uncertain: 'Uncertain',
} as const;
type Select = (id: string) => void;

function route(record: TransferRecord) {
  return (record.source == null ? 'Unknown source' : 'Island ' + (record.source + 1)) + ' → Island ' + (record.destination + 1);
}

function eventLabel(record: TransferRecord) {
  return 'Gen ' + number.format(record.generation) + ' · ' + route(record) + ' · ' + TRANSFER_OUTCOMES[record.outcome].label;
}

function Mark({
  record,
  active,
  tabStop,
  onSelect,
  tooltip,
  children,
}: {
  record: TransferRecord;
  active: boolean;
  tabStop: boolean;
  onSelect: Select;
  tooltip?: string;
  children: ReactNode;
}) {
  return (
    <g
      className="lon-transfer-mark"
      role="button"
      tabIndex={tabStop ? 0 : -1}
      aria-label={eventLabel(record)}
      aria-pressed={active}
      data-transfer-id={record.id}
      data-active={active}
      data-outcome={record.outcome}
      style={{ color: TRANSFER_OUTCOMES[record.outcome].color }}
      onClick={() => onSelect(record.id)}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onSelect(record.id);
        }
      }}
    >
      <title>{tooltip ?? eventLabel(record)}</title>
      {children}
    </g>
  );
}

function usePlotKeyboard(records: TransferRecord[], selected: TransferRecord | undefined, onSelect: Select) {
  return (event: KeyboardEvent<SVGSVGElement>) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    const current = records.findIndex((record) => record.id === selected?.id);
    const next = records[Math.max(0, Math.min(records.length - 1, current + (event.key === 'ArrowRight' ? 1 : -1)))];
    if (!next) return;
    event.preventDefault();
    onSelect(next.id);
    const marks = event.currentTarget.querySelectorAll<SVGGElement>('g[data-transfer-id]');
    [...marks].find((mark) => mark.dataset.transferId === next.id)?.focus();
  };
}

function Timeline({ records, selected, onSelect, width, islands, maxGeneration }: PlotProps & { islands: number[]; maxGeneration: number }) {
  const knownIslands = [
    ...new Set([...islands, ...records.flatMap(({ source, destination }) => (source == null ? [destination] : [source, destination]))]),
  ].sort((a, b) => a - b);
  const chartLeft = 82;
  const chartRight = width - 26;
  const laneHeight = width < 440 ? 38 : 52;
  const lanes = new Map(knownIslands.map((island, i) => [island, 27 + laneHeight * i]));
  const max = Math.max(1, maxGeneration);
  const baseline = 27 + laneHeight * Math.max(0, knownIslands.length - 1) + 25;
  const intervals = width < 440 ? 2 : 4;
  const ticks = [...new Set(Array.from({ length: intervals + 1 }, (_, index) => Math.round((index / intervals) * max)))];
  const xAt = (gen: number) => chartLeft + ((chartRight - chartLeft) * gen) / max;
  const byGeneration = new Map<number, string[]>();
  for (const { generation, id } of records) {
    const batch = byGeneration.get(generation);
    if (batch) batch.push(id);
    else byGeneration.set(generation, [id]);
  }
  const batches = [...byGeneration];
  const positions = new Map<string, number>();
  // Leave each generation on the time axis and fan out simultaneous transfers within the neighboring gaps.
  batches.forEach(([generation, ids], index) => {
    const center = xAt(generation);
    if (ids.length === 1) {
      positions.set(ids[0]!, center);
      return;
    }
    const half = Math.min(width < 440 ? 8 : 13, (ids.length - 1) * 3);
    const previous = batches[index - 1];
    const next = batches[index + 1];
    const left = center - Math.min(half, previous ? (center - xAt(previous[0])) * 0.45 : center - chartLeft);
    const right = center + Math.min(half, next ? (xAt(next[0]) - center) * 0.45 : chartRight - center);
    ids.forEach((id, slot) => positions.set(id, left + ((right - left) * slot) / (ids.length - 1)));
  });
  const active = selected && records.some((record) => record.id === selected.id) ? selected.id : records[0]?.id;
  const keyboard = usePlotKeyboard(records, selected, onSelect);
  const focus = selected ? xAt(selected.generation) : null;
  return (
    <svg
      className="lon-transfer-plot lon-transfer-timeline"
      viewBox={'0 0 ' + width + ' ' + (baseline + 28)}
      aria-label="Migration timeline"
      onKeyDown={keyboard}
    >
      {ticks.map((gen) => (
        <g key={gen} className="lon-transfer-axis">
          <line x1={xAt(gen)} y1={17} x2={xAt(gen)} y2={baseline} />
          <text x={xAt(gen)} y={baseline + 18} textAnchor={gen === 0 ? 'start' : gen === max ? 'end' : 'middle'}>
            Gen {number.format(gen)}
          </text>
        </g>
      ))}
      {knownIslands.map((island, index) => (
        <g key={island} className="lon-transfer-lane">
          {index % 2 === 0 && (
            <rect x={chartLeft} y={lanes.get(island)! - (laneHeight - 14) / 2} width={chartRight - chartLeft} height={laneHeight - 14} rx="4" />
          )}
          <circle cx="12" cy={lanes.get(island)} r="3.25" fill={islandColor(island)} />
          <text x="22" y={lanes.get(island)! + 4}>
            Island {island + 1}
          </text>
          <line x1={chartLeft} y1={lanes.get(island)} x2={chartRight} y2={lanes.get(island)} />
        </g>
      ))}
      {focus != null && <line className="lon-transfer-guide" x1={focus} x2={focus} y1="12" y2={baseline} />}
      {records.map((record) => {
        const x = positions.get(record.id)!;
        const y2 = lanes.get(record.destination)!;
        const y1 = record.source == null ? y2 - 12 : lanes.get(record.source)!;
        const path = ['M', x, y1, 'Q', x + 7, (y1 + y2) / 2, x, y2].join(' ');
        return (
          <Mark key={record.id} record={record} active={selected?.id === record.id} tabStop={active === record.id} onSelect={onSelect}>
            <path className="lon-transfer-hit" d={path} />
            <path className="lon-transfer-pulse" d={path} strokeWidth={record.outcome === 'basin' ? 1.9 : 1.2} />
            {record.outcome === 'projection' ? (
              <circle className="lon-transfer-dot" cx={x} cy={y2} r="3.6" fill="var(--surface)" />
            ) : (
              <circle className="lon-transfer-dot" cx={x} cy={y2} r={record.outcome === 'basin' ? 3.5 : 2.6} fill="currentColor" />
            )}
            {record.source != null && record.outcome !== 'absorbed' && (
              <path
                className="lon-transfer-pulse"
                d={'M ' + (x - 3) + ' ' + (y2 + (y2 >= y1 ? -5 : 5)) + ' L ' + x + ' ' + y2 + ' L ' + (x + 3) + ' ' + (y2 + (y2 >= y1 ? -5 : 5))}
              />
            )}
          </Mark>
        );
      })}
    </svg>
  );
}

type PlotProps = { records: TransferRecord[]; selected?: TransferRecord; onSelect: Select; width: number };

function signedScore(score: number | null) {
  const label = displayScore(score === 0 ? 0 : score);
  return score != null && score > 0 ? '+' + label : label;
}

function Elevation({ record, maximising }: { record: TransferRecord; maximising: boolean }) {
  const [plot, size] = useSize();
  const width = size.width || 440;
  const height = size.height || 144;
  const top = 14;
  const bottom = height - 11;
  const middle = (top + bottom) / 2;
  const beforeX = width / 6;
  const arrivalX = width / 2;
  const descendantX = (5 * width) / 6;
  const points: { label: string; point: LonPoint | null | undefined; x: number }[] = [
    { label: 'Before', point: record.copy?.before, x: beforeX },
    { label: 'Arrival', point: record.copy?.arrival, x: arrivalX },
    { label: 'Descendant', point: record.copy?.follow_up, x: descendantX },
  ];
  const raw = points.flatMap(({ point }) => (point ? [point.fitness] : []));
  const low = Math.min(...raw),
    high = Math.max(...raw);
  const vertical = (score: number) => (high === low ? middle : top + (bottom - top) * ((maximising ? high - score : score - low) / (high - low)));
  const [before, arrival, descendant] = points.map(({ point }) => (point ? vertical(point.fitness) : null));
  const color = TRANSFER_OUTCOMES[record.outcome].color;
  return (
    <div className="lon-transfer-elevation">
      <div className="lon-transfer-elevation-plot" ref={plot}>
        <svg viewBox={`0 0 ${width} ${height}`} aria-label="Receiver baseline, arrival and descendant on a shared fitness scale" role="img">
          {[top, middle, bottom].map((y) => (
            <line key={y} x1="8" x2={width - 8} y1={y} y2={y} className="lon-transfer-elevation-grid" />
          ))}
          {before != null && descendant != null && (
            <path
              key={record.id}
              className="lon-transfer-elevation-path"
              d={`M ${beforeX} ${before} Q ${arrivalX} ${(before + descendant) / 2 - Math.abs(before - descendant) / 6} ${descendantX} ${descendant}`}
              fill="none"
              stroke={color}
              strokeWidth="3"
              pathLength="1"
            />
          )}
          {arrival != null && descendant != null && (
            <line x1={arrivalX} x2={descendantX} y1={arrival} y2={descendant} stroke={color} strokeDasharray="5 5" opacity=".6" />
          )}
          {points.map(({ point, label, x }) => (
            <g key={label}>
              {point && (
                <>
                  <line className="lon-transfer-elevation-stem" x1={x} x2={x} y1={vertical(point.fitness)} y2={height - 1} />
                  <circle cx={x} cy={vertical(point.fitness)} r="8" stroke={color} fill={label === 'Arrival' ? 'var(--surface)' : color} />
                </>
              )}
            </g>
          ))}
        </svg>
      </div>
      <dl className="lon-transfer-scores">
        {points.map(({ point, label }) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{displayScore(point?.fitness)}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

const transfersPerPage = 6;

function TransferList({
  records,
  selected,
  onSelect,
  browsedPage,
  onPage,
  onShowGraph,
  linkedTransfers,
}: Omit<PlotProps, 'width'> & {
  browsedPage: number | null;
  onPage: (page: number) => void;
  onShowGraph?: () => void;
  linkedTransfers: TransferRecord[];
}) {
  const heading = useId();
  const list = useRef<HTMLUListElement>(null);
  const focusIndex = useRef<number | null>(null);
  const activeIndex = records.findIndex((record) => record.id === selected?.id);
  const pageCount = Math.max(1, Math.ceil(records.length / transfersPerPage));
  const selectedPage = Math.floor(Math.max(0, activeIndex) / transfersPerPage);
  const page = Math.min(browsedPage ?? selectedPage, pageCount - 1);
  const start = page * transfersPerPage;
  const tabStop = activeIndex >= start && activeIndex < start + transfersPerPage ? activeIndex : start;
  useLayoutEffect(() => {
    if (focusIndex.current == null) return;
    list.current?.querySelector<HTMLButtonElement>('button[data-index="' + focusIndex.current + '"]')?.focus({ preventScroll: true });
    focusIndex.current = null;
  }, [page, activeIndex]);

  function navigate(event: KeyboardEvent<HTMLUListElement>) {
    const current = Number((event.target as HTMLElement).closest('button')?.dataset.index);
    if (!Number.isInteger(current)) return;
    let next: number;
    switch (event.key) {
      case 'ArrowDown':
        next = Math.min(current + 1, records.length - 1);
        break;
      case 'ArrowUp':
        next = Math.max(current - 1, 0);
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = records.length - 1;
        break;
      default:
        return;
    }
    const record = records[next];
    if (!record) return;
    event.preventDefault();
    const row = event.currentTarget.querySelector<HTMLButtonElement>('button[data-index="' + next + '"]');
    if (row) row.focus({ preventScroll: true });
    else focusIndex.current = next;
    onSelect(record.id);
  }

  return (
    <div className="lon-transfer-browser">
      <div className="lon-transfer-list-head">
        <h4 id={heading}>Transfers</h4>
        {onShowGraph && (
          <button className="lon-transfer-graph-link" type="button" onClick={onShowGraph}>
            View on Island LON <span aria-hidden="true">↑</span>
          </button>
        )}
      </div>
      <ul ref={list} className="lon-transfer-list" role="listbox" aria-labelledby={heading} onKeyDown={navigate}>
        {records.slice(start, start + transfersPerPage).map((record, offset) => (
          <li key={record.id} role="presentation">
            <button
              className="lon-transfer-row"
              type="button"
              role="option"
              aria-label={eventLabel(record)}
              aria-selected={record.id === selected?.id}
              tabIndex={tabStop === start + offset ? 0 : -1}
              data-index={start + offset}
              data-record-id={record.id}
              onClick={() => onSelect(record.id)}
            >
              <strong>{route(record)}</strong>
              <span className="lon-transfer-meta">Gen {number.format(record.generation)}</span>
              <span className="lon-transfer-outcome lon-transfer-row-outcome">
                <i aria-hidden="true" style={{ background: TRANSFER_OUTCOMES[record.outcome].color }} />
                {outcomeKey[record.outcome]}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {linkedTransfers.length > 1 && (
        <div className="lon-transfer-related" role="group" aria-label="Transfers on this link">
          <span>Transfers on this link</span>
          <div>
            {linkedTransfers.map((record) => (
              <button key={record.id} type="button" onClick={() => onSelect(record.id)} aria-pressed={selected?.id === record.id}>
                <span className="lon-transfer-meta">Gen {number.format(record.generation)}</span>
                {route(record)}
              </button>
            ))}
          </div>
        </div>
      )}
      {pageCount > 1 && (
        <nav className="lon-transfer-pages" aria-label="Transfer list pages">
          <button type="button" disabled={page === 0} onClick={() => onPage(page - 1)}>
            Previous page
          </button>
          <span role="status">
            Page {number.format(page + 1)} of {number.format(pageCount)}
          </span>
          <button type="button" disabled={page === pageCount - 1} onClick={() => onPage(page + 1)}>
            Next page
          </button>
        </nav>
      )}
    </div>
  );
}

export default function TransferExplorer({
  sectionRef,
  records,
  selected,
  sharedIds,
  onSelect,
  onShowGraph,
  maxGeneration,
  islands,
  maximising,
}: {
  sectionRef: RefObject<HTMLElement | null>;
  records: TransferRecord[];
  selected?: TransferRecord;
  sharedIds?: string[];
  onSelect: Select;
  onShowGraph?: () => void;
  maxGeneration: number;
  islands: number[];
  maximising: boolean;
}) {
  const plotRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(defaultWidth);
  useLayoutEffect(() => {
    const container = plotRef.current;
    if (!container || typeof ResizeObserver === 'undefined') return;
    const resize = () => {
      if (container.clientWidth > 0) setWidth(container.clientWidth);
    };
    const observer = new ResizeObserver(resize);
    resize();
    observer.observe(container);
    return () => observer.disconnect();
  }, []);
  const [showAbsorbed, setShowAbsorbed] = useState(true);
  const [browsedPage, setBrowsedPage] = useState<number | null>(null);
  function select(id: string) {
    setBrowsedPage(null);
    onSelect(id);
  }
  const visible = showAbsorbed ? records : records.filter((record) => record.outcome !== 'absorbed' || record.id === selected?.id);
  const plot = { records: visible, selected, onSelect: select, width };
  const linkedTransfers = sharedIds && sharedIds.length > 1 ? records.filter((record) => sharedIds.includes(record.id)) : [];
  const showGraph = selected?.links.length || selected?.copy?.arrival.basin || selected?.copy?.follow_up?.basin;
  return (
    <section className="card lon-transfer-explorer" aria-label="Transfer explorer">
      <header className="lon-transfer-header">
        <div>
          <h3>Transfer explorer</h3>
          <p>{number.format(records.length)} transfers</p>
        </div>
      </header>
      <div className="lon-transfer-main">
        <div className="lon-transfer-chart-head">
          <h4>Transfers by generation</h4>
          <label className="lon-transfer-toggle">
            <input type="checkbox" checked={showAbsorbed} onChange={(event) => setShowAbsorbed(event.currentTarget.checked)} />
            Show absorbed
          </label>
        </div>
        <div className="lon-transfer-stage" ref={plotRef}>
          <Timeline {...plot} islands={islands} maxGeneration={maxGeneration} />
        </div>
        <div className="lon-transfer-key" aria-label="Transfer outcome colors">
          {Object.entries(TRANSFER_OUTCOMES)
            .filter(([key]) => visible.some((record) => record.outcome === key))
            .map(([key, outcome]) => (
              <span key={key} title={outcome.label}>
                <i style={{ background: outcome.color }} />
                {outcomeKey[key as keyof typeof outcomeKey]}
              </span>
            ))}
        </div>
      </div>
      <section
        className="lon-transfer-review"
        aria-label="Transfer details"
        ref={sectionRef}
        tabIndex={-1}
        onFocus={(event) => {
          if (event.target === event.currentTarget) setBrowsedPage(null);
        }}
      >
        <TransferList
          records={records}
          selected={selected}
          onSelect={select}
          browsedPage={browsedPage}
          onPage={setBrowsedPage}
          onShowGraph={showGraph ? onShowGraph : undefined}
          linkedTransfers={linkedTransfers}
        />
        <div className="lon-transfer-side">
          {selected ? (
            <aside className="lon-transfer-inspector" aria-label="Selected transfer">
              <div className="lon-transfer-inspector-head">
                <span className="lon-transfer-meta">
                  Gen {number.format(selected.generation)} · {number.format(selected.copies)} {selected.copies === 1 ? 'copy' : 'copies'}
                </span>
                <strong>{route(selected)}</strong>
                <span className="lon-transfer-outcome" style={{ color: TRANSFER_OUTCOMES[selected.outcome].color }}>
                  <i aria-hidden="true" />
                  {TRANSFER_OUTCOMES[selected.outcome].label}
                </span>
                {selected.mechanics.map((mechanic) => (
                  <small key={mechanic}>{mechanic}</small>
                ))}
              </div>
              <Elevation record={selected} maximising={maximising} />
              <dl className="lon-transfer-scores lon-transfer-deltas">
                <div>
                  <dt>Arrival advantage</dt>
                  <dd>{signedScore(selected.arrivalAdvantage)}</dd>
                </div>
                <div>
                  <dt>Descendant gain</dt>
                  <dd>{signedScore(selected.descendantGain)}</dd>
                </div>
              </dl>
              {selected.copy?.before && selected.copy.before_source !== 'receiver_leader' && (
                <small className="lon-transfer-baseline">Baseline uses the receiver’s saved best evaluation.</small>
              )}
            </aside>
          ) : (
            <div className="lon-transfer-empty">
              <p>No transfer selected</p>
              <span>Select a transfer to see the receiving island’s fitness before and after arrival.</span>
            </div>
          )}
        </div>
      </section>
    </section>
  );
}
