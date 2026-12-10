import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react';

import Icon from '@/components/Icon.tsx';
import Segmented from '@/components/Segmented.tsx';
import { HelpPanel, MenuButton, Sheet, ToolButton, useFullScreen } from '@/pages/run-workspace/viewer/controls.tsx';
import { saveViewerImage } from '@/pages/run-workspace/viewer/image.ts';
import { useCoarsePointer, useCompactLayout } from '@/responsive.ts';
import type { LonEdge, Run } from '@/types.ts';

import FloatingTip from '../FloatingTip.tsx';
import { EmptyState } from '../shared.tsx';
import { HeightScale, hoverStore } from '@/pages/run-workspace/viewer/graph/StageOverlays.tsx';
import type { Camera } from '@/pages/run-workspace/viewer/graph/camera.ts';
import type { ViewSettings } from '@/pages/run-workspace/viewer/graph/renderer.ts';
import { DEFAULT_SETTINGS } from '@/pages/run-workspace/viewer/graph/settings.ts';
import { useGraphRenderer } from '@/pages/run-workspace/viewer/graph/useGraphRenderer.ts';
import { GLOBAL_COLOR, MIGRATION_COLOR, optimaScene, type GraphLinks, type GraphNode } from './optimaScene.ts';

import '@/pages/run-workspace/viewer/legend.css';
import '@/pages/run-workspace/viewer/toolbar.css';
import '@/pages/run-workspace/viewer/graph/graph.css';

export type Dimensions = 'flat' | 'fitness';
// A graph's camera and 2D/3D choice, kept by the workspace so a return to the tab opens where it was left, without the swing-in.
export type SavedView = { camera: RefObject<Camera | null>; dimensions: Dimensions; onDimensions: (dimensions: Dimensions) => void };
type Layer = 'migrations' | 'global';
// A node's card: what it is, in its legend colour, its figures large, then plain lines.
export type NodeDetails = { title: string; color: string; figures: [string, string][]; lines?: ReactNode[] };
// A colour group in the legend: hovering it focuses the group, clicking hides it. `title` names it when the label is short.
export type LegendItem = { color: string; label: string; slot: number; title?: string };

const SHORTCUTS: [string, string][] = [
  ['Drag', 'Rotate'],
  ['Shift + Drag or Right-Drag', 'Pan'],
  ['Scroll', 'Zoom toward the pointer'],
  ['R', 'Reset the view'],
  ['F', 'Full screen'],
];
const FULLSCREEN_TOUCH_SHORTCUTS: [string, string][] = [
  ['Drag with one finger', 'Rotate'],
  ['Drag with two fingers', 'Pan'],
  ['Pinch', 'Zoom'],
  ['Tap', 'Show a node’s details'],
];
const TOUCH_SHORTCUTS: [string, string][] = [
  ['Drag sideways', 'Rotate'],
  ['Swipe up or down', 'Scroll the page'],
  ['Pinch', 'Zoom'],
  ['Tap', 'Show a node’s details'],
];

function NodeCard({ details }: { details: NodeDetails }) {
  return (
    <div className="tip-card">
      <div className="tip-card-head tip-card-line">
        <i style={{ background: details.color }} />
        {details.title}
      </div>
      <div className="tip-card-figures">
        {details.figures.map(([value, label]) => (
          <div key={label}>
            <b>{value}</b>
            <span className="muted">{label}</span>
          </div>
        ))}
      </div>
      {details.lines?.map((line, i) => (
        <div key={i} className="tip-card-line muted">
          {line}
        </div>
      ))}
    </div>
  );
}

// The hovered node's card, or the pinned one's, which stays until Esc, a click on empty space or a scroll.
function NodeTip({
  store,
  pinned,
  describe,
}: {
  store: ReturnType<typeof hoverStore>;
  pinned: { node: number; x: number; y: number } | null;
  describe: (node: number) => NodeDetails | null;
}) {
  const hover = useSyncExternalStore(store.subscribe, store.get);
  const shown = pinned ?? hover;
  const details = shown && describe(shown.node);
  if (!shown || !details) return null;
  return (
    <FloatingTip x={shown.x} y={shown.y}>
      <NodeCard details={details} />
    </FloatingTip>
  );
}

// A small drawing of how each layer looks on the stage, as the Search legend draws its layers.
function LayerGlyph({ layer }: { layer: Layer }) {
  const ring = layer === 'global';
  return (
    <svg className="network-glyph" width={ring ? 14 : 22} height="14" viewBox={ring ? '4 0 14 14' : '0 0 22 14'} aria-hidden="true">
      {layer === 'migrations' && <path d="M2 11 Q11 -2 20 11" stroke={MIGRATION_COLOR} strokeWidth="1.8" fill="none" />}
      {ring && <circle cx="11" cy="7" r="4.6" stroke={GLOBAL_COLOR} strokeWidth="1.8" fill="none" />}
    </svg>
  );
}

export default function OptimaGraph({
  run,
  title,
  detail,
  info,
  groupsLabel,
  legend,
  nodes,
  edges,
  links,
  palette,
  globals,
  maximising,
  domain,
  describe,
  compact: small = false,
  label,
  headerExtra,
  notice,
  linked = null,
  onOpen,
  saved,
}: {
  run: Run;
  title: string;
  detail: string;
  info: ReactNode;
  // What the colour groups are, e.g. Islands or Funnels to.
  groupsLabel: string;
  legend: LegendItem[];
  nodes: GraphNode[];
  edges: LonEdge[];
  links?: GraphLinks;
  palette: string[];
  globals: number[];
  maximising: boolean;
  domain: number[];
  describe: (node: number) => NodeDetails | null;
  // The Overview's bare graph: no header, toolbar or legend, only a corner label and a reset button on the stage.
  compact?: boolean;
  // What the compact graph shows in its corner, instead of its title.
  label?: ReactNode;
  headerExtra?: ReactNode;
  // A caution beside the title.
  notice?: ReactNode;
  // A node to select and fly to once the graph is drawn, from a link.
  linked?: number | null;
  // The compact graph opens a clicked node elsewhere instead of pinning its card.
  onOpen?: (node: number) => void;
  saved?: SavedView;
}) {
  const compact = useCompactLayout();
  const coarse = useCoarsePointer();
  const { workspace, fullScreen, toggleFullScreen } = useFullScreen<HTMLElement>();
  const [hover] = useState(hoverStore);
  const [ownDimensions, setOwnDimensions] = useState<Dimensions>('fitness');
  const dimensions = saved?.dimensions ?? ownDimensions;
  const setDimensions = saved?.onDimensions ?? setOwnDimensions;
  const [helpOpen, setHelpOpen] = useState(false);
  // The bracketed node: a linked or clicked one. A click also pins its card by the pointer; a tap opens it in a drawer.
  const [picked, setPicked] = useState<number | null>(linked);
  const [pinned, setPinned] = useState<{ node: number; x: number; y: number } | null>(null);
  const pointer = useRef({ x: 0, y: 0 });
  const [focus, setFocus] = useState<number | null>(null);
  const [hidden, setHidden] = useState<number[]>([]);
  const [zoom, setZoom] = useState<number | null>(null);
  const [layers, setLayers] = useState<Record<Layer, boolean>>({ migrations: true, global: true });
  const scene = useMemo(() => optimaScene(nodes, edges, palette, maximising, domain, links), [nodes, edges, palette, maximising, domain, links]);
  const view = useMemo<ViewSettings>(
    () => ({
      ...DEFAULT_SETTINGS,
      height: dimensions,
      hiddenIslands: hidden,
      focusIsland: focus,
      layers: { ...DEFAULT_SETTINGS.layers, migrations: layers.migrations },
      reveal: 1,
      selected: picked ?? -1,
      rings: layers.global ? globals.map((node) => ({ node, color: GLOBAL_COLOR })) : [],
      // Clear of the corner label and reset button on the Overview, and of the toolbar and legend on the tab.
      insets: small ? { top: 58, bottom: 30 } : compact ? { top: 40, bottom: 30 } : { top: 72, bottom: 72 },
      minZoom: 0.5,
    }),
    [dimensions, globals, picked, focus, hidden, layers, small, compact]
  );
  const { canvas, overlay, renderer, supported } = useGraphRenderer(
    scene,
    view,
    {
      onHover: (node, x, y) => {
        // The tip is fixed to the viewport, so the canvas-relative position becomes a screen position here.
        const box = canvas.current?.getBoundingClientRect();
        hover.set(!coarse && node >= 0 && box ? { node, x: box.left + x, y: box.top + y } : null);
      },
      onSelect: (node) => {
        if (onOpen) {
          if (node >= 0) onOpen(node);
        } else if (coarse) setPicked(node >= 0 ? node : null);
        else {
          setPicked(node >= 0 ? node : null);
          setPinned(node >= 0 ? { node, ...pointer.current } : null);
        }
      },
      onZoom: setZoom,
    },
    saved?.camera
  );
  // A linked node is flown to once the camera has swung in.
  useEffect(() => {
    if (linked === null) return;
    const timer = setTimeout(() => renderer.current?.flyTo(linked), 400);
    return () => clearTimeout(timer);
  }, [linked, renderer]);
  useEffect(() => {
    if (!pinned) return;
    const unpin = () => setPinned(null);
    document.addEventListener('scroll', unpin, { capture: true, once: true });
    return () => document.removeEventListener('scroll', unpin, { capture: true });
  }, [pinned]);
  const canFullScreen = !small && (!compact || fullScreen);
  const save = () => {
    const snapshot = renderer.current?.snapshot();
    if (snapshot) void saveViewerImage(snapshot, run, `${title} · ${dimensions === 'flat' ? '2D' : '3D'}`, title.toLowerCase().replaceAll(' ', '-'));
  };
  // Hiding the last shown group would leave an empty stage, so it shows them all, as on the Search tab.
  const toggleGroup = (slot: number) => {
    setFocus(null);
    setHidden((old) => {
      const next = old.includes(slot) ? old.filter((item) => item !== slot) : [...old, slot];
      return next.length === legend.length ? [] : next;
    });
  };
  const shownLayers: { key: Layer; label: string }[] = [
    ...(links?.edges.length ? [{ key: 'migrations' as const, label: 'Migrations' }] : []),
    ...(globals.length ? [{ key: 'global' as const, label: 'Global optimum' }] : []),
  ];
  const legendBox = useRef<HTMLDivElement>(null);
  // The layer switches drop to a row of their own only when the legend can't fit on one line.
  useLayoutEffect(() => {
    const box = legendBox.current;
    const stage = box?.parentElement;
    if (!box || !stage) return;
    const fit = () => {
      box.classList.remove('optima-legend-split');
      const buttons = box.querySelectorAll('button');
      box.classList.toggle('optima-legend-split', buttons.length > 1 && buttons[buttons.length - 1]!.offsetTop > buttons[0]!.offsetTop);
    };
    const observer = new ResizeObserver(fit);
    observer.observe(stage);
    // The labels' width changes once the web font loads, which resizes nothing the observer watches.
    void document.fonts?.ready.then(fit);
    return () => observer.disconnect();
  }, [legend, shownLayers.length]);
  const zoomControls = zoom !== null && (
    <>
      <ToolButton icon="minus" label="Zoom out" onClick={() => renderer.current?.zoomBy(0.8)} />
      <span className="network-zoom-level" title="Zoom, against the view a reset frames">
        {zoom}%
      </span>
      <ToolButton icon="plus" label="Zoom in" onClick={() => renderer.current?.zoomBy(1.25)} />
    </>
  );

  const dimensionSwitch = (
    <Segmented
      label="Graph dimensions"
      className="network-glass"
      value={dimensions}
      options={[
        { key: 'flat', label: '2D' },
        { key: 'fitness', label: '3D' },
      ]}
      onChange={setDimensions}
    />
  );
  const tools = (
    <div className="network-tools network-glass" role="group" aria-label="Graph controls">
      <ToolButton icon="reset" label="Reset the view (R)" onClick={() => renderer.current?.resetView()} />
      <ToolButton icon="download" label="Save an image of this view" onClick={save} />
      {canFullScreen && (
        <ToolButton
          icon={fullScreen ? 'shrink' : 'expand'}
          label={fullScreen ? 'Leave full screen (F)' : 'Full screen (F)'}
          onClick={() => void toggleFullScreen()}
        />
      )}
      <MenuButton
        open={helpOpen}
        onOpen={() => setHelpOpen(true)}
        onClose={() => setHelpOpen(false)}
        label={`About the ${title} and controls`}
        className="network-help"
        align="end"
        button={<Icon name="help" size={16} />}
      >
        <HelpPanel
          title={title}
          shortcuts={SHORTCUTS.filter(([keys]) => canFullScreen || keys !== 'F')}
          touchShortcuts={fullScreen ? FULLSCREEN_TOUCH_SHORTCUTS : TOUCH_SHORTCUTS}
        >
          {info}
        </HelpPanel>
      </MenuButton>
    </div>
  );

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key === 'r' || event.key === 'R') renderer.current?.resetView();
    else if (event.key === 'Escape') {
      setPicked(null);
      setPinned(null);
    } else if ((event.key === 'f' || event.key === 'F') && canFullScreen) void toggleFullScreen();
  };

  return (
    <article
      ref={workspace}
      className={`optima-panel${small ? ' optima-panel-compact' : ' card'}${fullScreen ? ' optima-panel-full' : ''}`}
      aria-label={title}
    >
      {!small && (
        <div className="card-header optima-head">
          <div className="card-heading">
            <h3>{title}</h3>
            <span className="muted">{detail}</span>
            {notice}
          </div>
          {compact && supported && <div className="card-header-end">{tools}</div>}
          {headerExtra}
        </div>
      )}
      <div
        className="network-stage optima-stage"
        tabIndex={0}
        aria-label={`${title} viewport`}
        onKeyDown={onKeyDown}
        onPointerDown={(event) => {
          pointer.current = { x: event.clientX, y: event.clientY };
          if (event.target === canvas.current) event.currentTarget.focus({ preventScroll: true });
        }}
      >
        <div className="network-viewport">
          <canvas
            ref={canvas}
            className="network-canvas"
            aria-label={`${title}: drag to rotate, scroll or pinch to zoom, select a node to inspect it`}
          />
          <canvas ref={overlay} className="network-overlay" />
          {supported ? (
            <>
              {!small && !compact && <HeightScale height={dimensions} />}
              <NodeTip store={hover} pinned={pinned} describe={describe} />
              {!small && compact && <div className="optima-dims">{dimensionSwitch}</div>}
              {!small && compact && zoomControls && (
                <div className="network-zoom network-glass" role="group" aria-label="Zoom">
                  {zoomControls}
                </div>
              )}
            </>
          ) : (
            <EmptyState icon="alert" title="This browser can't draw the graph (WebGL2 is unavailable)" />
          )}
        </div>
        {supported && small && (
          <>
            <div className="optima-corner">{label ?? <span className="optima-corner-title">{title}</span>}</div>
            <button className="preview-reset" title="Reset view" onClick={() => renderer.current?.resetView()}>
              <Icon name="reset" size={15} />
            </button>
          </>
        )}
        {supported && !small && (
          <>
            {!compact && (
              <div className="network-toolbar">
                {dimensionSwitch}
                <div className="network-view-controls">
                  {!compact && zoomControls && (
                    <div className="network-glass network-zoom-group" role="group" aria-label="Zoom">
                      {zoomControls}
                    </div>
                  )}
                  {tools}
                </div>
              </div>
            )}
            <div
              ref={legendBox}
              className="network-layers network-glass optima-legend"
              role="group"
              aria-label="Legend"
              onPointerLeave={() => setFocus(null)}
            >
              <span className="network-island-label">{groupsLabel}</span>
              <span className="optima-legend-lead">{groupsLabel}</span>
              <span className="network-island-row">
                {legend.map(({ color, label: name, slot, title: full }) => {
                  const off = hidden.includes(slot);
                  return (
                    <button
                      key={slot}
                      type="button"
                      className={`network-island-dot${off ? ' network-island-dot-hidden' : ''}`}
                      aria-pressed={!off}
                      aria-label={full ?? name}
                      title={`${off ? 'Show' : 'Hide'} ${full ?? name}`}
                      onPointerEnter={(event) => event.pointerType === 'mouse' && !off && setFocus(slot)}
                      onFocus={() => !off && setFocus(slot)}
                      onBlur={() => setFocus(null)}
                      onClick={() => toggleGroup(slot)}
                    >
                      <i style={{ background: off ? undefined : color }} />
                      <span>{name}</span>
                    </button>
                  );
                })}
              </span>
              {shownLayers.length > 0 && <span className="network-layers-divider" />}
              {shownLayers.length > 0 && <span className="network-layers-label">Layers</span>}
              <div className="network-layer-options">
                {shownLayers.map(({ key, label: name }) => (
                  <button
                    key={key}
                    type="button"
                    className={`network-layer${layers[key] ? '' : ' network-layer-off'}`}
                    aria-pressed={layers[key]}
                    onClick={() => setLayers((old) => ({ ...old, [key]: !old[key] }))}
                  >
                    <LayerGlyph layer={key} />
                    {name}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}
      </div>
      {coarse && !small && picked !== null && describe(picked) && (
        <Sheet label={describe(picked)!.title} className="network-details-sheet" onClose={() => setPicked(null)}>
          <NodeCard details={describe(picked)!} />
        </Sheet>
      )}
    </article>
  );
}
