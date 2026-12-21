import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState, type Dispatch, type RefObject, type SetStateAction } from 'react';

import { useLiveGraph, type LiveGraphState } from '@/api/events.ts';
import { isStreamingRun } from '@/api/runs.ts';
import Icon from '@/components/Icon.tsx';
import { EmptyState, NoResult, type ResultQuery } from '@/pages/run-workspace/shared.tsx';
import { Sheet, useFullScreen } from '@/pages/run-workspace/viewer/controls.tsx';
import { useCompactLayout } from '@/responsive.ts';
import { reducedMotion } from '@/style.ts';
import type { Graph, Run, RunResult } from '@/types.ts';

import '@/pages/run-workspace/viewer/viewer.css';
import '@/pages/run-workspace/viewer/graph/graph.css';

import type { Camera } from '@/pages/run-workspace/viewer/graph/camera.ts';
import { HeightScale, HoverTip, hoverStore } from '@/pages/run-workspace/viewer/graph/StageOverlays.tsx';
import { saveSearchImage } from './image.ts';
import Inspector from './Inspector.tsx';
import Legend from './Legend.tsx';
import { createRenderer, type Renderer, type TourState, type ViewSettings } from '@/pages/run-workspace/viewer/graph/renderer.ts';
import { buildScene, HEIGHTS } from '@/pages/run-workspace/viewer/graph/scene.ts';
import type { Settings } from '@/pages/run-workspace/viewer/graph/settings.ts';
import Timeline, { RetryCountdown } from './Timeline.tsx';
import Toolbar, { type Menu } from './Toolbar.tsx';

// The camera kept while the tab is closed, and whether it was on a live graph.
export type SavedCamera = { camera: Camera; live: boolean };

type ViewProps = {
  location: string | null;
  settings: Settings;
  onSettingsChange: Dispatch<SetStateAction<Settings>>;
  cameraRef: RefObject<SavedCamera | null>;
};

function Search({
  run,
  graph,
  result,
  live,
  location,
  settings,
  onSettingsChange,
  cameraRef,
}: { run: Run; graph: Graph; result: RunResult | null; live: LiveGraphState | null } & ViewProps) {
  const islands = useMemo(() => result?.run.islands ?? Array.from({ length: run.run_settings.num_islands }, (_, i) => i), [result, run]);
  // A live graph is only shown once updates are live, and those always say which way fitness points.
  const maximising = result?.run.maximising ?? live?.maximising ?? false;
  const routes = result?.migration.routes ?? live?.routes;
  const scene = useMemo(() => buildScene(graph, islands, maximising, routes ?? []), [graph, islands, maximising, routes]);
  const change = useCallback((patch: Partial<Settings>) => onSettingsChange((current) => ({ ...current, ...patch })), [onSettingsChange]);
  const [selectedId, setSelectedId] = useState(() => {
    const linked = location ? Number(location) : NaN;
    return graph.nodes.id.includes(linked) ? linked : null;
  });
  const [focusIsland, setFocusIsland] = useState<number | null>(null);
  const [menu, setMenu] = useState<Menu | null>(null);
  const [progress, setProgress] = useState(1);
  const stacked = useCompactLayout();
  const [zoom, setZoom] = useState<number | null>(null);
  const [supported, setSupported] = useState(true);
  const [tour, setTour] = useState<TourState | null>(null);

  const { workspace, fullScreen, toggleFullScreen } = useFullScreen<HTMLDivElement>();
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const overlay = useRef<HTMLCanvasElement>(null);
  const renderer = useRef<Renderer | null>(null);
  const [hover] = useState(hoverStore);
  const wasLive = useRef(live !== null);
  const selected = selectedId === null ? -1 : (scene.index.get(selectedId) ?? -1);

  // Stacked, centring on a cluster tucks its details sheet away so the graph shows; choosing a cluster brings it back.
  const [sheetHidden, setSheetHidden] = useState(false);
  const selectNode = useEffectEvent((node: number) => {
    setSheetHidden(false);
    setSelectedId(node >= 0 ? scene.ids[node]! : null);
  });
  const readInsets = useEffectEvent(() => (stacked ? { top: 20, bottom: 36, side: 32, right: 64 } : undefined));
  useEffect(() => {
    // A streamed run's final graph is clustered again from scratch, so a camera saved on its live graph doesn't fit it.
    const saved = cameraRef.current;
    const created = createRenderer(
      canvas.current!,
      overlay.current!,
      {
        onHover: (node, x, y) => hover.set(node >= 0 ? { node, x, y } : null),
        onSelect: (node) => selectNode(node),
        onTour: setTour,
        onZoom: setZoom,
      },
      saved && (wasLive.current || !saved.live) ? saved.camera : undefined,
      () => readInsets()
    );
    if (!created) {
      setSupported(false);
      return;
    }
    renderer.current = created;
    return () => {
      cameraRef.current = { camera: created.camera(), live: wasLive.current };
      created.destroy();
      renderer.current = null;
    };
  }, [hover, cameraRef]);

  const view = useMemo<ViewSettings>(() => ({ ...settings, focusIsland, reveal: progress, selected }), [settings, focusIsland, progress, selected]);
  useEffect(() => renderer.current?.setSettings(view), [view]);
  useEffect(() => renderer.current?.setScene(scene), [scene]);
  // A streamed run's final graph is clustered again from scratch, so its node ids and positions don't match the live ones.
  // The selection and hover pointed into the live graph, so they are cleared, and the view (and any tour) starts over.
  useEffect(() => {
    if (wasLive.current && !live) {
      setSelectedId(null);
      hover.set(null);
      renderer.current?.resetView();
    }
    wasLive.current = live !== null;
  }, [live, hover]);

  // A linked cluster is flown to once the network is drawn.
  const askedFor = useRef(selectedId);
  useEffect(() => {
    if (askedFor.current === null) return;
    const node = scene.index.get(askedFor.current);
    askedFor.current = null;
    if (node !== undefined) setTimeout(() => renderer.current?.flyTo(node), 300);
  }, [scene]);

  const pick = (node: number) => {
    const island = scene.islands[scene.slot[node]!]!;
    if (settings.hiddenIslands.includes(island)) change({ hiddenIslands: settings.hiddenIslands.filter((other) => other !== island) });
    if (scene.reveal[node]! > progress) setProgress(1);
    setSheetHidden(false);
    setSelectedId(scene.ids[node]!);
    renderer.current?.flyTo(node);
  };
  const detailsSheet = stacked && selected >= 0 && !sheetHidden;
  // Stacked, the inspector sits below the graph, so sending the camera somewhere from it brings the graph into view.
  const showStage = () => {
    if (stacked) stage.current?.scrollIntoView({ block: 'start', behavior: reducedMotion() ? 'auto' : 'smooth' });
  };
  const inspector = {
    scene,
    graph,
    hiddenIslands: settings.hiddenIslands,
    tour,
    onTour: () => {
      if (!tour) showStage();
      toggleTour();
    },
    onPauseTour: () => renderer.current?.pauseTour(),
    onPick: (node: number) => {
      pick(node);
      showStage();
    },
    onFly: (node: number) => {
      renderer.current?.flyTo(node);
      setSheetHidden(true);
    },
    onClose: () => setSelectedId(null),
  };
  const toggleTour = () => {
    if (!tour) {
      setProgress(1);
      setSelectedId(null);
    }
    renderer.current?.toggleTour();
  };
  const save = () => {
    const snapshot = renderer.current?.snapshot();
    if (snapshot) void saveSearchImage(snapshot, run, HEIGHTS[settings.height].label);
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.metaKey || event.ctrlKey || event.altKey || (event.target as HTMLElement).closest('input, .network-panel')) return;
    const key = event.key.toLowerCase();
    if (key === 'escape') {
      setSelectedId(null);
      if (tour) renderer.current?.toggleTour();
    } else if (key === 'r') renderer.current?.resetView();
    else if (key === 'f' && !stacked) void toggleFullScreen();
    else return;
    event.preventDefault();
  };

  return (
    <div ref={workspace} className={`card network-workspace${fullScreen ? ' network-workspace-full' : ''}`}>
      <div
        ref={stage}
        className="network-stage"
        tabIndex={0}
        onKeyDown={onKeyDown}
        onPointerDown={(event) => {
          if (event.target === canvas.current) stage.current?.focus({ preventScroll: true });
        }}
      >
        <div className="network-viewport">
          <canvas
            ref={canvas}
            className="network-canvas"
            aria-label="Search network: drag to rotate, scroll or pinch to zoom, select a cluster to inspect it"
          />
          <canvas ref={overlay} className="network-overlay" />
          {supported ? (
            <>
              <HeightScale height={settings.height} />
              <HoverTip scene={scene} store={hover} />
              {stacked && zoom !== null && (
                <div className="network-zoom network-glass" role="group" aria-label="Zoom">
                  <button className="network-tool" aria-label="Zoom out" title="Zoom out" onClick={() => renderer.current?.zoomBy(0.8)}>
                    <Icon name="minus" size={14} />
                  </button>
                  <span title="Zoom, against the view a reset frames">{zoom}%</span>
                  <button className="network-tool" aria-label="Zoom in" title="Zoom in" onClick={() => renderer.current?.zoomBy(1.25)}>
                    <Icon name="plus" size={14} />
                  </button>
                </div>
              )}
            </>
          ) : (
            <EmptyState icon="alert" title="This browser can't draw the network (WebGL2 is unavailable)" />
          )}
        </div>
        {supported && (
          <>
            <Toolbar
              settings={settings}
              change={change}
              menu={menu}
              setMenu={setMenu}
              fullScreen={fullScreen}
              onReset={() => renderer.current?.resetView()}
              onSave={save}
              onFullScreen={stacked ? null : () => void toggleFullScreen()}
              zoom={stacked ? null : zoom}
              onZoom={(factor) => renderer.current?.zoomBy(factor)}
            />
            <Legend scene={scene} settings={settings} change={change} onFocusIsland={setFocusIsland} menu={menu} setMenu={setMenu} />
          </>
        )}
      </div>
      <Inspector {...inspector} selected={detailsSheet ? -1 : selected} />
      {detailsSheet && (
        <Sheet label={`Cluster #${scene.ids[selected]}`} className="network-details-sheet" onClose={() => setSelectedId(null)}>
          <Inspector {...inspector} selected={selected} />
        </Sheet>
      )}
      <Timeline
        scene={scene}
        progress={progress}
        onProgress={setProgress}
        live={live}
        evaluations={result ? result.search.pipeline.counts.evaluations : null}
      />
    </div>
  );
}

export default function SearchTab({ run, result, ...view }: { run: Run; result: ResultQuery } & ViewProps) {
  const streaming = isStreamingRun(run) && !result.data;
  const live = useLiveGraph(run.run_id, streaming);
  if (result.data) return <Search run={run} graph={result.data.search.graph} result={result.data} live={null} {...view} />;
  if (live.graph?.nodes.id.length) return <Search run={run} graph={live.graph} result={null} live={live} {...view} />;
  if (streaming && live.connection === 'lost')
    return (
      <EmptyState icon="cloudOff" title="Connection to the run lost">
        <RetryCountdown live={live} />
      </EmptyState>
    );
  if (streaming)
    return <EmptyState icon="spinner" title={live.connection === 'reconnecting' ? 'Reconnecting to the run' : 'Waiting for live data'} />;
  return <NoResult run={run} result={result} />;
}
