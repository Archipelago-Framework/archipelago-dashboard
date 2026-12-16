import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';

import type { useRunResult } from '@/api/queries.ts';
import { islandColor } from '@/colors.ts';
import Icon, { type IconName } from '@/components/Icon.tsx';
import type { Run } from '@/types.ts';

export type ResultQuery = ReturnType<typeof useRunResult>;

// Identifies a migration route between two islands.
export const routeKey = (source: number, destination: number) => `${source}-${destination}`;

export function IslandSwatch({ island }: { island: number }) {
  return <i className="swatch" style={{ background: islandColor(island) }} />;
}

export function EmptyState({ icon, title, detail, children }: { icon: IconName | 'spinner'; title: string; detail?: string; children?: ReactNode }) {
  return (
    <div className="empty-state">
      {icon === 'spinner' ? <span className="page-spinner" /> : <Icon name={icon} size={28} stroke={1.5} />}
      <h3>{title}</h3>
      {detail && <p className="empty-state-detail">{detail}</p>}
      {children}
    </div>
  );
}

export function AnalysisUnavailable({ name, detail }: { name: string; detail: string }) {
  return <EmptyState icon="info" title={`No ${name} for this run`} detail={detail} />;
}

const WAITING: Partial<Record<Run['status'], string>> = {
  queued: 'Waiting for a runner',
  running: 'The run is in progress',
  clustering: 'Clustering the run',
  analysing: 'Analysing the run',
  cancelling: 'Cancelling the run',
};

// What a tab shows while the run has no result: still loading it, or the reason there is none.
export function NoResult({ run, result }: { run: Run; result: ResultQuery }) {
  if (run.status === 'done')
    return result.isError ? (
      <EmptyState icon="cloudOff" title="Couldn't load the result">
        <button type="button" className="button" onClick={() => result.refetch()}>
          Try again
        </button>
      </EmptyState>
    ) : (
      <div className="page-state compact" aria-label="Loading the result">
        <span className="page-spinner" />
      </div>
    );
  if (run.status === 'failed' || run.status === 'cancelled') return <EmptyState icon="alert" title="No result for this run" />;
  return <EmptyState icon="spinner" title={WAITING[run.status] ?? 'Waiting for the result'} />;
}

export function ScrollRegion({ label, startAtEnd = false, children }: { label: string; startAtEnd?: boolean; children: ReactNode }) {
  const viewport = useRef<HTMLDivElement>(null);
  const pinToEnd = useRef(startAtEnd);
  const [edges, setEdges] = useState({ left: false, right: false });
  useLayoutEffect(() => {
    const el = viewport.current!;
    const measure = () => {
      if (pinToEnd.current && el.scrollWidth > el.clientWidth) {
        el.scrollLeft = el.scrollWidth;
        pinToEnd.current = false;
      }
      // The content's own box, since a scaled-up cell or mark inside it would otherwise count as more to scroll to.
      const content = el.firstElementChild?.getBoundingClientRect().width ?? el.scrollWidth;
      const left = el.scrollLeft > 1;
      const right = content - el.clientWidth - el.scrollLeft > 1;
      setEdges((old) => (old.left === left && old.right === right ? old : { left, right }));
    };
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    if (el.firstElementChild) observer.observe(el.firstElementChild);
    el.addEventListener('scroll', measure, { passive: true });
    measure();
    return () => {
      observer.disconnect();
      el.removeEventListener('scroll', measure);
    };
  }, []);

  const overflows = edges.left || edges.right;
  return (
    <div
      ref={viewport}
      className={`chart-scroll slim-scrollbar${overflows ? ' chart-scroll-overflows' : ''}${edges.left ? ' chart-scroll-more-left' : ''}${edges.right ? ' chart-scroll-more-right' : ''}`}
      role="region"
      aria-label={label}
      tabIndex={overflows ? 0 : undefined}
    >
      {children}
    </div>
  );
}

// A tapped part's card under its chart, closed by its own button: phones get this where a mouse gets a hover tip.
export function TapDetails({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="tap-details" role="region" aria-label={label}>
      <button className="tap-details-close" aria-label="Close the details" onClick={onClose}>
        <Icon name="x" size={16} />
      </button>
      {children}
    </div>
  );
}
