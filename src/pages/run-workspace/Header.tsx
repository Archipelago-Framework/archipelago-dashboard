import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import { useRenameRun } from '@/api/queries.ts';
import { isFinished, NAME_MAX } from '@/api/runs.ts';
import { useNow } from '@/clock.ts';
import Icon from '@/components/Icon.tsx';
import Link from '@/components/Link.tsx';
import Menu from '@/components/Menu.tsx';
import { CancelRunDialog, DeleteRunDialog } from '@/components/RunDialogs.tsx';
import { ago, duration, longDateTime, TOPOLOGIES } from '@/format.ts';
import { navigate, rerunHref, RUN_TAB_LABELS, RUN_TABS, runHref, runsHref, type RunTab } from '@/route.ts';
import type { Run } from '@/types.ts';

import './header.css';

// Active runs count up every second. The header shows when the run started or was created.
function RunTime({ run }: { run: Run }) {
  const counting = run.started_at !== null && run.finished_at === null && !isFinished(run.status);
  const now = useNow(counting);

  if (!run.started_at) return <span title={longDateTime(run.created_at)}>Created {ago(run.created_at)}</span>;
  const startedAt = longDateTime(run.started_at);
  if (run.finished_at) return <span>{startedAt}</span>;
  return (
    <span>
      Started {startedAt}
      {counting && ` · running for ${duration(now - Date.parse(run.started_at))}`}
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
      onClick={() => navigator.clipboard?.writeText(id).then(() => setCopied(true))}
    >
      {id}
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
    if (!discard.current && name && name !== run.run_name) rename.mutate(name);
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
      {rename.isError && (
        <span className="action-error" title={rename.error.message}>
          Couldn&apos;t rename the run
        </span>
      )}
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
function Tabs({ id, tab }: { id: string; tab: RunTab }) {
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
  return (
    <nav ref={nav} className="run-tabs" aria-label="Run views">
      {RUN_TABS.map((name) => (
        <Link
          key={name}
          className={`run-tab${name === tab ? ' run-tab-active' : ''}`}
          href={runHref(id, name)}
          aria-current={name === tab ? 'page' : undefined}
        >
          {RUN_TAB_LABELS[name]}
        </Link>
      ))}
      {underline && <span className="run-tab-underline" style={{ width: underline.width, transform: `translateX(${underline.left}px)` }} />}
    </nav>
  );
}

export default function Header({ run, tab }: { run: Run; tab: RunTab }) {
  const settings = run.run_settings;
  const topology = settings['migration.topology'];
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
    <header className="run-header">
      <div className="run-header-inner">
        <nav className="run-crumbs" aria-label="Breadcrumb">
          <Link href={runsHref}>Runs</Link>
          <Icon name="chevR" size={13} />
          <span className="ink-2">{run.run_name}</span>
        </nav>
        <div className="run-title">
          <RunName run={run} />
          <span className="run-status-pill">
            <span className={`dot ${run.status}`} />
            <span className="status">{run.status}</span>
          </span>
          <CopyId id={run.run_id} />
          <div className="run-actions">{isFinished(run.status) ? <RunMenu run={run} /> : <CancelButton run={run} />}</div>
        </div>
        <div className="run-facts">
          {facts.map((fact, i) => (
            <span key={i} className="run-fact">
              {fact}
            </span>
          ))}
        </div>
        <Tabs id={run.run_id} tab={tab} />
      </div>
    </header>
  );
}
