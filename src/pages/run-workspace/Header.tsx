import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import { useRenameRun } from '@/api/queries.ts';
import { isFinished, isStreamingRun, NAME_MAX } from '@/api/runs.ts';
import { useNow } from '@/clock.ts';
import Icon, { type IconName } from '@/components/Icon.tsx';
import Link from '@/components/Link.tsx';
import Menu from '@/components/Menu.tsx';
import { CancelRunDialog, DeleteRunDialog } from '@/components/RunDialogs.tsx';
import { toastFailure } from '@/components/toast.tsx';
import { ago, duration, longDateTime, TOPOLOGIES } from '@/format.ts';
import { useCompactLayout } from '@/responsive.ts';
import { navigate, rerunHref, RUN_TAB_LABELS, RUN_TABS, runHref, runsHref, type RunTab } from '@/route.ts';
import type { Run } from '@/types.ts';

import './header.css';

const RUN_TAB_ICONS = {
  overview: 'dashboard',
  search: 'search',
  attractors: 'converge',
  optima: 'optima',
  migration: 'arrowsAcross',
  convergence: 'trend',
  divergence: 'branch',
  attribution: 'waterfall',
  lineage: 'lineage',
  details: 'info',
} satisfies Record<RunTab, IconName>;
const LIVE_TABS: RunTab[] = ['search', 'convergence'];
const MORE_VIEWS: RunTab[] = RUN_TABS.filter((tab) => tab !== 'overview' && tab !== 'search');

// Active runs count up every second. The header shows when the run started or was created.
function RunTime({ run }: { run: Run }) {
  const counting = run.search_started_at !== null && run.run_ended_at === null && !isFinished(run.status);
  const now = useNow(counting);

  if (!run.search_started_at) return <span title={longDateTime(run.created_at)}>Created {ago(run.created_at)}</span>;
  const startedAt = longDateTime(run.search_started_at);
  if (run.run_ended_at) return <span>{startedAt}</span>;
  return (
    <span>
      Started {startedAt}
      {counting && ` · running for ${duration(now - Date.parse(run.search_started_at))}`}
    </span>
  );
}

function CopyId({ id }: { id: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1400);
    return () => clearTimeout(timer);
  }, [copied]);
  return (
    <button
      className={`copy-run-id monospace${copied ? ' copy-run-id-copied' : ''}`}
      title="Copy run ID"
      aria-label="Copy run ID"
      onClick={() => navigator.clipboard?.writeText(id).then(() => setCopied(true))}
    >
      <span>{id}</span>
      <Icon name={copied ? 'check' : 'copy'} size={13} />
    </button>
  );
}

// Cancelling asks for confirmation in a dialog, so a stray click cannot stop a long run.
function CancelButton({ run }: { run: Run }) {
  const [confirming, setConfirming] = useState(false);
  if (run.status === 'cancelling')
    return (
      <button className="button" disabled>
        <span className="dot cancelling" />
        Cancelling…
      </button>
    );
  return (
    <>
      <button className="button" onClick={() => setConfirming(true)}>
        <Icon name="x" size={14} stroke={2} />
        Cancel run
      </button>
      {confirming && <CancelRunDialog run={run} onClose={() => setConfirming(false)} />}
    </>
  );
}

// The title turns into a field when clicked. Enter or clicking away saves, and Escape keeps the old name.
function RunName({ run }: { run: Run }) {
  const rename = useRenameRun(run.run_id);
  const [draft, setDraft] = useState<string | null>(null);
  const discard = useRef(false);
  const shown = rename.isPending ? rename.variables : run.run_name;

  const finish = () => {
    const name = draft?.trim();
    setDraft(null);
    if (!discard.current && name && name !== run.run_name)
      rename.mutate(name, { onError: (error) => toastFailure("Couldn't rename the run", error) });
    discard.current = false;
  };

  return (
    <>
      <h1>
        {draft === null ? (
          <button
            className={`run-name-button${rename.isPending ? ' run-name-saving' : ''}`}
            onClick={() => {
              rename.reset();
              setDraft(shown);
            }}
          >
            {shown}
          </button>
        ) : (
          <span className="run-name-field" data-value={draft}>
            <input
              autoFocus
              aria-label="Run name"
              value={draft}
              size={1}
              maxLength={NAME_MAX}
              spellCheck={false}
              onFocus={(event) => event.target.select()}
              onChange={(event) => setDraft(event.target.value)}
              onBlur={finish}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' && event.key !== 'Escape') return;
                discard.current = event.key === 'Escape';
                event.currentTarget.blur();
              }}
            />
          </span>
        )}
      </h1>
    </>
  );
}

function RunMenu({ run }: { run: Run }) {
  const [deleting, setDeleting] = useState(false);
  return (
    <>
      <Menu
        className="run-menu"
        label="Run actions"
        icon="dotsHorizontal"
        items={[
          { label: 'Re-run with same settings', icon: 'rerun', onSelect: () => navigate(rerunHref(run.run_id)) },
          { label: 'Delete run', icon: 'trash', danger: true, onSelect: () => setDeleting(true) },
        ]}
      />
      {deleting && <DeleteRunDialog run={run} onClose={() => setDeleting(false)} />}
    </>
  );
}

// The underline slides between tabs; it is placed without a transition the first time.
function Tabs({ run, tab }: { run: Run; tab: RunTab }) {
  // During a streamed run only Search and Convergence show anything; the rest fill in when it finishes.
  const later = (name: RunTab) => isStreamingRun(run) && !LIVE_TABS.includes(name);
  const id = run.run_id;
  const moreTab = MORE_VIEWS.includes(tab) ? tab : null;
  const nav = useRef<HTMLElement>(null);
  const [underline, setUnderline] = useState<{ left: number; width: number } | null>(null);
  useLayoutEffect(() => {
    const active = nav.current?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!active) return;
    // Measured again on resize, as the tab's width changes once the web font loads.
    const observer = new ResizeObserver(() => setUnderline({ left: active.offsetLeft + 12, width: active.offsetWidth - 24 }));
    observer.observe(active);
    return () => observer.disconnect();
  }, [tab]);
  useLayoutEffect(() => {
    const strip = nav.current!;
    const active = strip.querySelector<HTMLElement>('[aria-current="page"]');
    if (active && active.offsetLeft + active.offsetWidth > strip.scrollLeft + strip.clientWidth)
      strip.scrollLeft = active.offsetLeft + active.offsetWidth - strip.clientWidth + 24;
    const measure = () => {
      strip.classList.toggle('run-tabs-more-left', strip.scrollLeft > 1);
      strip.classList.toggle('run-tabs-more-right', strip.scrollWidth - strip.clientWidth - strip.scrollLeft > 1);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(strip);
    strip.addEventListener('scroll', measure, { passive: true });
    measure();
    return () => {
      observer.disconnect();
      strip.removeEventListener('scroll', measure);
    };
  }, [tab]);
  return (
    <nav ref={nav} className="run-tabs" aria-label="Run views">
      {RUN_TABS.map((name) => (
        <Link
          key={name}
          className={`run-tab${name === tab ? ' run-tab-active' : ''}${MORE_VIEWS.includes(name) ? ' run-tab-secondary' : ''}${later(name) ? ' run-tab-later' : ''}`}
          href={runHref(id, name)}
          aria-current={name === tab ? 'page' : undefined}
        >
          <Icon name={RUN_TAB_ICONS[name]} size={15} />
          {RUN_TAB_LABELS[name]}
        </Link>
      ))}
      <div className="run-tabs-more">
        <Menu
          label={moreTab ? `More run views, ${RUN_TAB_LABELS[moreTab]} selected` : 'More run views'}
          className={`run-tab${moreTab ? ' run-tab-active' : ''}`}
          items={MORE_VIEWS.map((name) => ({
            label: RUN_TAB_LABELS[name],
            icon: RUN_TAB_ICONS[name],
            current: name === tab,
            onSelect: () => navigate(runHref(id, name)),
          }))}
        >
          {moreTab && <Icon name={RUN_TAB_ICONS[moreTab]} size={15} />}
          {moreTab ? RUN_TAB_LABELS[moreTab] : 'More'}
          <Icon name="chevD" size={13} />
        </Menu>
      </div>
      {underline && <span className="run-tab-underline" style={{ width: underline.width, transform: `translateX(${underline.left}px)` }} />}
    </nav>
  );
}

export default function Header({ run, tab }: { run: Run; tab: RunTab }) {
  const compact = useCompactLayout();
  const settings = run.run_settings;
  const topology = settings['migration.topology'];
  const status = (
    <span className="run-status-pill">
      <span className={`dot ${run.status}`} />
      <span className="status">{run.status}</span>
    </span>
  );
  const facts = [
    <span key="preset" className="ink-2">
      {run.preset}
    </span>,
    `${settings.num_islands} islands`,
    settings['migration.enabled'] ? `${TOPOLOGIES[topology] ?? topology} migration` : 'No migration',
    <span key="mode" className="run-mode">
      <Icon name={run.stream ? 'radio' : 'clock'} size={14} />
      {run.stream ? 'Stream' : 'After Run'}
    </span>,
    <RunTime key="time" run={run} />,
  ];
  return (
    <div className="run-header">
      <div className="run-header-inner">
        <header className="run-header-summary">
          <nav className="run-crumbs" aria-label="Breadcrumb">
            <Link href={runsHref}>Runs</Link>
            <Icon name="chevR" size={13} />
            <span className="ink-2">{run.run_name}</span>
          </nav>
          <div className="run-title">
            <RunName run={run} />
            {!compact && status}
            {!compact && <CopyId id={run.run_id} />}
            <div className="run-actions">{isFinished(run.status) ? <RunMenu run={run} /> : <CancelButton run={run} />}</div>
          </div>
          <div className="run-meta">
            {compact && status}
            <div className="run-facts">
              {facts.map((fact, i) => (
                <span key={i} className="run-fact">
                  {fact}
                </span>
              ))}
            </div>
            {compact && <CopyId id={run.run_id} />}
          </div>
        </header>
        <Tabs run={run} tab={tab} />
      </div>
    </div>
  );
}
