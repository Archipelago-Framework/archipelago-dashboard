import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';

import { useHealth, useRecentRuns } from '@/api/queries.ts';
import { ago } from '@/format.ts';
import { newRunHref, runHref, runsHref, type Route } from '@/route.ts';
import { useCompactLayout } from '@/responsive.ts';
import { reducedMotion, SIDEBAR_SETTLED } from '@/style.ts';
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

// Sidebar width limits and default, in px.
const MIN_WIDTH = 220;
const MAX_WIDTH = 360;
const DEFAULT_WIDTH = 248;
// Hover delays before the hidden sidebar peeks out, longer on the show button so a quick click on it docks the sidebar instead.
const PEEK_DELAY = 100;
const BUTTON_PEEK_DELAY = 250;

const WIDTH_KEY = 'sidebar-width';
const COLLAPSED_KEY = 'sidebar-collapsed';

// Storage can be blocked (private windows, site settings); the sidebar then just forgets its layout on reload.
function stored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function store(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Kept for this visit only.
  }
}

const clampWidth = (width: number) => Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, Math.round(width)));

function slideTiming() {
  const style = getComputedStyle(document.documentElement);
  return { duration: parseFloat(style.getPropertyValue('--sidebar-slide')), easing: style.getPropertyValue('--sidebar-ease').trim() };
}

// A filled pane while the sidebar is out and a line while it is hidden; on hover it shows what a click would do.
function SidebarIcon({ open, next }: { open: boolean; next: boolean }) {
  return (
    <svg
      className={`sidebar-icon${open ? ' sidebar-icon-open' : ''}${next ? ' sidebar-icon-next-open' : ''}`}
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      aria-hidden="true"
    >
      <rect x="2.5" y="5.5" width="19" height="13" rx="3" />
      <rect className="sidebar-icon-bar" x="5.25" y="8.25" width="6" height="7.5" rx="1.25" fill="currentColor" stroke="none" />
    </svg>
  );
}

export default function Sidebar({ route }: { route: Route }) {
  const compact = useCompactLayout();
  const recent = useRecentRuns();
  const health = useHealth();
  const [dialog, setDialog] = useState<{ kind: 'rename' | 'delete'; run: Run } | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [collapsed, setCollapsed] = useState(() => stored(COLLAPSED_KEY) === 'true');
  const [width, setWidth] = useState(() => clampWidth(Number(stored(WIDTH_KEY)) || DEFAULT_WIDTH));
  const hidden = collapsed && !compact;
  const [peek, setPeek] = useState(false);
  const timer = useRef<number>(undefined);
  const slideTimer = useRef<number>(undefined);
  const slideEnd = useRef<((event?: Event) => void) | null>(null);
  const glow = useRef<HTMLDivElement>(null);
  // The clip a peeking sidebar docks from, so it grows from its floating shape into place instead of jumping to it.
  const dockFrom = useRef<string | null>(null);
  const panelId = useId();
  const sidebar = useRef<HTMLElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const expandButton = useRef<HTMLButtonElement>(null);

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

  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
      window.clearTimeout(slideTimer.current);
    },
    []
  );

  // On the root, so the app's grid column follows it too.
  // Set before the first paint, so the column does not slide from a default width when the page loads.
  useLayoutEffect(() => {
    document.documentElement.style.setProperty('--sidebar-w', `${width}px`);
  }, [width]);

  useLayoutEffect(() => {
    const from = dockFrom.current;
    if (!from) return;
    dockFrom.current = null;
    sidebar.current?.animate([{ clipPath: from }, { clipPath: 'inset(0px 0px 0px 0px round 0px)' }], slideTiming());
  }, [collapsed]);

  // While the page's width slides, WebGL canvases on it keep their buffers (style.ts) and catch up once the column's transition ends.
  // Only the latest slide's end counts, as clicking again mid-slide replaces it.
  const slide = () => {
    const root = document.documentElement;
    const app = document.querySelector('.app');
    root.dataset.sidebarSlide = '';
    const settle = (event?: Event) => {
      if (event && (event.target !== app || (event as TransitionEvent).propertyName !== 'grid-template-columns')) return;
      app?.removeEventListener('transitionend', settle);
      app?.removeEventListener('transitioncancel', settle);
      if (slideEnd.current !== settle) return;
      slideEnd.current = null;
      window.clearTimeout(slideTimer.current);
      delete root.dataset.sidebarSlide;
      window.dispatchEvent(new Event(SIDEBAR_SETTLED));
    };
    slideEnd.current = settle;
    app?.addEventListener('transitionend', settle);
    app?.addEventListener('transitioncancel', settle);
    // In case the column has nothing to slide, so no transition ends.
    window.clearTimeout(slideTimer.current);
    slideTimer.current = window.setTimeout(settle, slideTiming().duration + 1000);
  };

  const toggle = () => {
    window.clearTimeout(timer.current);
    const next = !collapsed;
    if (hidden && peek && sidebar.current && !reducedMotion()) {
      const box = sidebar.current.getBoundingClientRect();
      // The floating shape's rounded right corners (sidebar.css).
      dockFrom.current = `inset(${box.top}px 0px ${window.innerHeight - box.bottom}px 0px round 0px 10px 10px 0px)`;
    }
    setCollapsed(next);
    store(COLLAPSED_KEY, String(next));
    setPeek(false);
    if (!reducedMotion()) slide();
  };

  const traceGlow = (event: React.PointerEvent) => {
    const box = sidebar.current?.getBoundingClientRect();
    if (!box || !glow.current) return;
    glow.current.style.setProperty('--glow-x', `${event.clientX - box.left}px`);
    glow.current.style.setProperty('--glow-y', `${event.clientY - box.top}px`);
  };

  const startPeek = (event: React.PointerEvent, delay: number) => {
    if (!hidden || event.pointerType !== 'mouse') return;
    window.clearTimeout(timer.current);
    if (!peek) timer.current = window.setTimeout(() => setPeek(true), delay);
  };
  const endPeek = (event: React.PointerEvent) => {
    if (!hidden || event.pointerType !== 'mouse') return;
    window.clearTimeout(timer.current);
    if (!peek) return;
    const close = () => {
      timer.current = window.setTimeout(() => {
        if (sidebar.current?.matches(':hover') || expandButton.current?.matches(':hover')) return;
        // Its menus and dialogs sit outside the sidebar, so it stays out while one of them is open, and while its width is dragged.
        if (
          sidebar.current?.querySelector('.menu-trigger[aria-expanded="true"]') ||
          document.querySelector('.dialog-overlay') ||
          document.documentElement.classList.contains('sidebar-dragging')
        )
          return close();
        setPeek(false);
      }, 220);
    };
    close();
  };

  // Dragging the right edge resizes the sidebar, and a click on it without dragging hides it, or docks it when it peeks.
  const resize = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const handle = event.currentTarget;
    handle.setPointerCapture(event.pointerId);
    const startX = event.clientX;
    const startWidth = width;
    let next = startWidth;
    let dragged = false;
    document.documentElement.classList.add('sidebar-dragging');
    const move = (moveEvent: PointerEvent) => {
      // A few px of jitter still counts as a click.
      dragged ||= Math.abs(moveEvent.clientX - startX) > 3;
      if (!dragged) return;
      next = clampWidth(startWidth + moveEvent.clientX - startX);
      setWidth(next);
    };
    const end = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', end);
      handle.removeEventListener('pointercancel', end);
      document.documentElement.classList.remove('sidebar-dragging');
      if (dragged) store(WIDTH_KEY, String(next));
      else toggle();
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
  };
  const nudge = (event: React.KeyboardEvent) => {
    const step = { ArrowLeft: -16, ArrowRight: 16 }[event.key];
    if (!step) return;
    event.preventDefault();
    const next = clampWidth(width + step);
    setWidth(next);
    store(WIDTH_KEY, String(next));
  };

  const runs = compact || fit === null ? recent.data?.runs : recent.data?.runs.slice(0, fit);

  // The run list polls more often than /health, so a failed req there indicates backend being down.
  const failing = health.isError || recent.isLoadingError || recent.isRefetchError;
  const state = backendState(health.data, failing);

  return (
    <>
      <aside
        ref={sidebar}
        className={`sidebar${hidden ? ' sidebar-collapsed' : ''}${hidden && peek ? ' sidebar-peek' : ''}${route.name === 'run' ? ' sidebar-run' : ''}`}
        onPointerEnter={(event) => {
          if (hidden && peek && event.pointerType === 'mouse') window.clearTimeout(timer.current);
        }}
        onPointerLeave={endPeek}
        onClickCapture={(event) => {
          if (expanded && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey && (event.target as Element).closest('a'))
            setExpanded(false);
        }}
      >
        <div className="sidebar-head">
          <Link className="brand" href={runsHref} aria-label="Archipelago runs" title="All runs">
            <span className="brand-back" aria-hidden="true">
              <Icon name="chevR" size={16} />
            </span>
            <img src="/favicon.svg" alt="" width="22" height="22" />
            <span>Archipelago</span>
            <span className="brand-beta">Beta</span>
          </Link>
          <button
            type="button"
            className="sidebar-collapse"
            title={hidden ? 'Dock sidebar' : 'Hide sidebar'}
            aria-label={hidden ? 'Dock sidebar' : 'Hide sidebar'}
            aria-controls={panelId}
            aria-expanded={!collapsed}
            onClick={toggle}
          >
            <SidebarIcon open={!hidden || peek} next={hidden} />
          </button>
        </div>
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
        {!compact && (!hidden || peek) && (
          <>
            <div ref={glow} className="sidebar-glow" aria-hidden="true" />
            <div
              className="sidebar-resize"
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize sidebar"
              aria-valuenow={width}
              aria-valuemin={MIN_WIDTH}
              aria-valuemax={MAX_WIDTH}
              tabIndex={0}
              title={hidden ? 'Drag to resize, click to dock' : 'Drag to resize, click to hide'}
              onPointerEnter={traceGlow}
              onPointerMove={traceGlow}
              onPointerDown={resize}
              onKeyDown={nudge}
            />
          </>
        )}
        {dialog?.kind === 'rename' && <RenameRunDialog run={dialog.run} onClose={() => setDialog(null)} />}
        {dialog?.kind === 'delete' && <DeleteRunDialog run={dialog.run} onClose={() => setDialog(null)} />}
      </aside>
      {!compact && <div className={`sidebar-dim${hidden && peek ? ' sidebar-dim-on' : ''}`} aria-hidden="true" />}
      {hidden && (
        <>
          <div className="sidebar-edge" aria-hidden="true" onPointerEnter={(event) => startPeek(event, PEEK_DELAY)} onPointerLeave={endPeek} />
          <button
            ref={expandButton}
            type="button"
            className="sidebar-expand"
            title="Show sidebar"
            aria-label="Show sidebar"
            aria-controls={panelId}
            aria-expanded={false}
            onClick={toggle}
            onPointerEnter={(event) => startPeek(event, BUTTON_PEEK_DELAY)}
            onPointerLeave={endPeek}
          >
            <SidebarIcon open={peek} next />
          </button>
        </>
      )}
    </>
  );
}
