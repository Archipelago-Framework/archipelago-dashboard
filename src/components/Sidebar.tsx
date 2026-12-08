import { useEffect, useId, useRef, useState } from 'react';

import { useHealth, useRecentRuns } from '@/api/queries.ts';
import { ago } from '@/format.ts';
import { newRunHref, runHref, runsHref, type Route } from '@/route.ts';
import { useCompactLayout } from '@/responsive.ts';
import { reducedMotion } from '@/style.ts';
import type { Health, Run } from '@/types.ts';

import Icon from './Icon.tsx';
import Link from './Link.tsx';
import Menu from './Menu.tsx';
import { deleteBlockedBy, DeleteRunDialog, RenameRunDialog } from './RunDialogs.tsx';
import Unavailable from './Unavailable.tsx';

import './sidebar.css';

// A reachable backend with Postgres or Redis down cannot serve runs either, so it counts as unavailable.
function backendState(health: Health | undefined, failing: boolean): { dot: string; label: string } {
  if (failing) return { dot: 'failed', label: 'Unavailable' };
  if (!health) return { dot: 'queued', label: 'Checking status' };
  if (health.ready) return { dot: 'done', label: 'All Systems Go' };
  if (health.status === 'ok') return { dot: 'warning', label: 'Runner disconnected' };
  return { dot: 'failed', label: 'Unavailable' };
}

export default function Sidebar({ route }: { route: Route }) {
  const compact = useCompactLayout();
  const recent = useRecentRuns();
  const health = useHealth();
  const [dialog, setDialog] = useState<{ kind: 'rename' | 'delete'; run: Run } | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const rail = collapsed && !compact;
  // Opening shows the full sidebar over the page at once and wipes it into view; closing wipes it back first.
  const [peek, setPeek] = useState<'off' | 'open' | 'closing'>('off');
  const [opening, setOpening] = useState(false);
  const peekTimer = useRef<number>(undefined);
  const panelId = useId();
  const sidebar = useRef<HTMLElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);

  const list = useRef<HTMLElement>(null);
  const [fit, setFit] = useState<number | null>(null);
  const hasRuns = Boolean(recent.data?.runs.length);

  useEffect(() => {
    const nav = list.current;
    if (!nav || !hasRuns || compact) return;
    const observer = new ResizeObserver(() => {
      const row = nav.querySelector('a');
      if (!row?.offsetHeight) return;
      const gap = parseFloat(getComputedStyle(nav).rowGap) || 0;
      setFit(Math.floor((nav.clientHeight + gap) / (row.offsetHeight + gap)));
    });
    observer.observe(nav);
    return () => observer.disconnect();
  }, [hasRuns, compact]);

  useEffect(() => {
    if (!expanded) return;
    const layout = window.matchMedia('(max-width: 960px)');
    layout.addEventListener('change', close);
    const main = document.querySelector('main');
    main?.setAttribute('inert', '');
    const outside = (event: PointerEvent) => {
      const target = event.target as Element;
      if (!sidebar.current?.contains(target) && !target.closest('[role="menu"], [role="dialog"]')) setExpanded(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || (event.target as Element | null)?.closest?.('[role="menu"], [role="dialog"]')) return;
      setExpanded(false);
      menuButton.current?.focus();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    window.addEventListener('popstate', close);
    function close() {
      setExpanded(false);
    }
    return () => {
      main?.removeAttribute('inert');
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
      window.removeEventListener('popstate', close);
      layout.removeEventListener('change', close);
    };
  }, [expanded]);

  useEffect(() => () => window.clearTimeout(peekTimer.current), []);
  // Its menus and dialogs sit outside the sidebar, so it stays open while one of them is.
  const inUse = () => Boolean(sidebar.current?.querySelector('.menu-trigger[aria-expanded="true"]') || document.querySelector('.dialog-overlay'));
  // Wipes a sidebar opened over the page closed. One already closed stays as it is.
  const shut = () => {
    setPeek((current) => (current === 'off' ? 'off' : 'closing'));
    // As long as the closing wipe in sidebar.css.
    peekTimer.current = window.setTimeout(() => setPeek('off'), 150);
  };
  // A mouse resting on the rail opens the full sidebar over the page, and leaving closes it.
  const hover = (event: React.PointerEvent, over: boolean) => {
    if (!rail || event.pointerType !== 'mouse') return;
    window.clearTimeout(peekTimer.current);
    if (over) {
      peekTimer.current = window.setTimeout(() => setPeek('open'), 120);
      return;
    }
    const close = () => {
      peekTimer.current = window.setTimeout(() => {
        if (sidebar.current?.matches(':hover') || sidebar.current?.matches(':focus-within:has(:focus-visible)')) return;
        if (inUse()) return close();
        shut();
      }, 220);
    };
    close();
  };
  // Keyboard focus opens it the same way, since a mouse rail has no button to open it with.
  const focus = (event: React.FocusEvent, into: boolean) => {
    if (!rail) return;
    if (into) {
      if (peek === 'off' && (event.target as Element).matches(':focus-visible')) {
        window.clearTimeout(peekTimer.current);
        setPeek('open');
      }
      return;
    }
    if (peek === 'off' || sidebar.current?.contains(event.relatedTarget as Node | null) || sidebar.current?.matches(':hover') || inUse()) return;
    window.clearTimeout(peekTimer.current);
    shut();
  };

  // Hiding wipes the sidebar back to the rail and showing wipes it open, while the page slides by the change in width
  // (188px, as in sidebar.css). A transform keeps the slide off the layout, which would redo the page on every frame.
  const toggle = () => {
    window.clearTimeout(peekTimer.current);
    const motion = !reducedMotion();
    setCollapsed(!collapsed);
    if (collapsed) {
      setPeek('off');
      setOpening(motion && peek === 'off');
      peekTimer.current = window.setTimeout(() => setOpening(false), 260);
    } else {
      setPeek(motion ? 'closing' : 'off');
      peekTimer.current = window.setTimeout(() => setPeek('off'), 150);
    }
    if (motion)
      document.querySelector('.main')?.animate([{ translate: `${collapsed ? -188 : 188}px 0` }, { translate: '0 0' }], {
        duration: collapsed ? 260 : 150,
        // --sidebar-ease in sidebar.css.
        easing: 'cubic-bezier(0.32, 0.72, 0, 1)',
      });
  };

  const runs = compact || fit === null ? recent.data?.runs : recent.data?.runs.slice(0, fit);

  // The run list polls more often than /health, so a failed req there indicates backend being down.
  const failing = health.isError || recent.isLoadingError || recent.isRefetchError;
  const state = backendState(health.data, failing);

  const shown = rail && peek !== 'off';
  return (
    <aside
      ref={sidebar}
      className={`sidebar${rail ? ' sidebar-rail' : ''}${rail && !shown ? ' sidebar-collapsed' : ''}${shown ? ' sidebar-peek' : ''}${shown && peek === 'closing' ? ' sidebar-peek-closing' : ''}${opening ? ' sidebar-opening' : ''}${route.name === 'run' ? ' sidebar-run' : ''}`}
      onPointerEnter={(event) => hover(event, true)}
      onPointerLeave={(event) => hover(event, false)}
      onFocus={(event) => focus(event, true)}
      onBlur={(event) => focus(event, false)}
      onClickCapture={(event) => {
        if (expanded && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey && (event.target as Element).closest('a'))
          setExpanded(false);
      }}
    >
      <Link className="brand" href={runsHref} aria-label="Archipelago runs" title="All runs">
        <span className="brand-back" aria-hidden="true">
          <Icon name="chevR" size={16} />
        </span>
        <img src="/favicon.svg" alt="" width="30" height="30" />
        <span>Archipelago</span>
        <span className="brand-beta">Beta</span>
      </Link>
      <button
        type="button"
        className="sidebar-collapse"
        title={collapsed ? (shown ? 'Keep sidebar open' : 'Show sidebar') : 'Hide sidebar'}
        aria-label={collapsed ? 'Show sidebar' : 'Hide sidebar'}
        aria-controls={panelId}
        aria-expanded={!collapsed}
        onClick={toggle}
      >
        <Icon name={collapsed ? 'sidebarOpen' : 'sidebar'} size={18} />
      </button>
      <Link className="button button-primary new-run-button" href={newRunHref} title="New Run" aria-label="New Run">
        <Icon name="plus" size={15} stroke={2} />
        <span>New Run</span>
      </Link>
      <button
        ref={menuButton}
        type="button"
        className="button sidebar-toggle"
        aria-label={expanded ? 'Close navigation' : 'Open navigation'}
        aria-controls={panelId}
        aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}
      >
        <Icon name={expanded ? 'x' : 'menu'} size={19} />
      </button>
      {expanded && compact && (
        <div
          className="sidebar-scrim"
          aria-hidden="true"
          onPointerDown={() => {
            setExpanded(false);
            menuButton.current?.focus();
          }}
        />
      )}
      <div id={panelId} className={`sidebar-panel${expanded ? ' sidebar-panel-open' : ''}`}>
        <div className="sidebar-section-title">
          <span>Recent runs</span>
          <Link className={`view-all${route.name === 'runs' ? ' view-all-on' : ''}`} href={runsHref}>
            View all
            <Icon name="arrowR" size={12} stroke={2} />
          </Link>
        </div>
        <nav ref={list} className="recent slim-scrollbar" aria-label="Recent runs">
          {runs?.map((run) => (
            <div key={run.run_id} className="recent-row">
              <Link
                className={`recent-item${route.name === 'run' && route.id === run.run_id ? ' recent-item-active' : ''}`}
                href={runHref(run.run_id)}
                title={run.run_name}
              >
                <span className={`dot ${run.status}`} />
                <span className="recent-run-details">
                  <strong>{run.run_name}</strong>
                  <small>
                    {run.preset} · {ago(run.created_at)}
                  </small>
                </span>
              </Link>
              <Menu
                className="recent-menu"
                label={`Actions for ${run.run_name}`}
                align="start"
                items={[
                  { label: 'Rename run', icon: 'pencil', onSelect: () => setDialog({ kind: 'rename', run }) },
                  {
                    label: 'Delete run',
                    icon: 'trash',
                    danger: true,
                    disabled: deleteBlockedBy(run.status),
                    onSelect: () => setDialog({ kind: 'delete', run }),
                  },
                ]}
              />
            </div>
          ))}
          {runs?.length === 0 && <p className="recent-note">No runs yet.</p>}
          {!runs && recent.isError && (
            <p className="recent-note">
              <Unavailable />
            </p>
          )}
        </nav>
        <div className="sidebar-footer">
          {compact && (
            <Link className="button button-primary sidebar-new-run" href={newRunHref} aria-current={route.name === 'new' ? 'page' : undefined}>
              <Icon name="plus" />
              New run
            </Link>
          )}
          <div className="backend-line">
            <span className={`dot ${state.dot}`} />
            <span>{state.label}</span>
            {health.data && !failing && <span className="monospace">v{health.data.version}</span>}
          </div>
        </div>
      </div>
      <span className="sidebar-rail-status" role="status" aria-label={state.label} title={state.label}>
        <span className={`dot ${state.dot}`} />
      </span>
      {dialog?.kind === 'rename' && <RenameRunDialog run={dialog.run} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'delete' && <DeleteRunDialog run={dialog.run} onClose={() => setDialog(null)} />}
    </aside>
  );
}
