import { useState, type Ref } from 'react';

import { islandColor } from '@/colors.ts';
import Icon from '@/components/Icon.tsx';
import Segmented from '@/components/Segmented.tsx';
import { numberFormat } from '@/format.ts';
import { HelpPanel, MenuButton, NodeSize, ToolButton } from '@/pages/run-workspace/viewer/controls.tsx';
import type { AttractorAnalysis } from '@/types.ts';

import { DEFAULT_NODE_SIZE, type Settings } from './plot.ts';
import { MAX_ZOOM, MIN_ZOOM, ZOOM_STEP } from './useAttractorCamera.ts';

import '@/pages/run-workspace/viewer/toolbar.css';

const SHORTCUTS: [string, string][] = [
  ['Drag or arrow keys', 'Pan'],
  ['Scroll', 'Zoom toward the pointer'],
  ['Click', 'Inspect a location'],
  ['R', 'Reset the view'],
  ['F', 'Full screen'],
  ['Esc', 'Clear the selection'],
];
const FULLSCREEN_TOUCH_SHORTCUTS: [string, string][] = [
  ['Drag', 'Pan'],
  ['Pinch', 'Zoom'],
  ['Tap', 'Inspect a location'],
];
const TOUCH_SHORTCUTS: [string, string][] = [
  ['Drag sideways', 'Pan sideways'],
  ['Drag with two fingers', 'Pan'],
  ['Pinch', 'Zoom'],
  ['Swipe up or down', 'Scroll the page'],
  ['Tap', 'Inspect a location'],
];

function Help({ original, fullScreen, canFullScreen }: { original: boolean; fullScreen: boolean; canFullScreen: boolean }) {
  return (
    <HelpPanel
      title="Attractor network"
      shortcuts={SHORTCUTS.filter(([keys]) => canFullScreen || keys !== 'F')}
      touchShortcuts={fullScreen ? FULLSCREEN_TOUCH_SHORTCUTS : TOUCH_SHORTCUTS}
    >
      <p className="network-panel-hint">
        A stall is a stretch in which an island’s best fitness stopped improving for at least the minimum stall length. Each node is a location where
        stalls happened; its area grows with the number of stalls there and its colour shows the location’s fitness. Arrows join an island’s
        consecutive stalls, and a hollow centre marks a final stall, one that lasted to the island’s last logged evaluation.
      </p>
      <p className="network-panel-hint">
        {original
          ? 'Positions are the solutions’ own coordinates.'
          : 'Positions come from projecting the solutions onto two dimensions, so nearby nodes hold similar solutions. Every node sits at its projected position, so close ones overlap until you zoom in, which spreads them while they keep their size.'}
      </p>
    </HelpPanel>
  );
}

export function ZoomControl({
  zoom,
  hasLocations,
  onZoom,
  corner = false,
}: {
  zoom: number;
  hasLocations: boolean;
  onZoom: (factor: number) => void;
  corner?: boolean;
}) {
  const iconSize = corner ? 14 : 16;
  return (
    <div className={`network-glass ${corner ? 'network-zoom' : 'network-zoom-group'}`} role="group" aria-label="Zoom">
      <button
        className="network-tool"
        aria-label="Zoom out"
        title="Zoom out"
        disabled={!hasLocations || zoom <= MIN_ZOOM}
        onClick={() => onZoom(1 / ZOOM_STEP)}
      >
        <Icon name="minus" size={iconSize} />
      </button>
      <span className="network-zoom-level" title="Zoom, against the view a reset frames">
        {Math.round(zoom * 100)}%
      </span>
      <button
        className="network-tool"
        aria-label="Zoom in"
        title="Zoom in"
        disabled={!hasLocations || zoom >= MAX_ZOOM}
        onClick={() => onZoom(ZOOM_STEP)}
      >
        <Icon name="plus" size={iconSize} />
      </button>
    </div>
  );
}

function FitnessScaleControl({ value, onChange }: { value: Settings['colourScale']; onChange: (value: Settings['colourScale']) => void }) {
  return (
    <div className="network-glass attractor-scale-control">
      <Segmented<Settings['colourScale']>
        label="Fitness scale"
        value={value}
        options={[
          { key: 'linear', label: 'Linear' },
          { key: 'log', label: 'Log' },
        ]}
        onChange={onChange}
      />
    </div>
  );
}

// Along the top of the plot: the fitness scale, node size, zoom, and the view tools with the help panel.
export default function Toolbar({
  ref,
  settings,
  change,
  zoom,
  hasLocations,
  onZoom,
  onReset,
  onSave,
  fullScreen,
  onFullScreen,
  original,
}: {
  ref: Ref<HTMLDivElement>;
  settings: Settings;
  change: (patch: Partial<Settings>) => void;
  zoom: number | null;
  hasLocations: boolean;
  onZoom: (factor: number) => void;
  onReset: () => void;
  onSave: () => void;
  fullScreen: boolean;
  onFullScreen: (() => void) | null;
  original: boolean;
}) {
  const [helpOpen, setHelpOpen] = useState(false);
  return (
    <div ref={ref} className="network-toolbar attractor-toolbar">
      <FitnessScaleControl value={settings.colourScale} onChange={(colourScale) => change({ colourScale })} />
      <NodeSize value={settings.nodeSize} resetValue={DEFAULT_NODE_SIZE} onChange={(nodeSize) => change({ nodeSize })} />
      <div className="network-view-controls attractor-view-tools">
        {zoom !== null && <ZoomControl zoom={zoom} hasLocations={hasLocations} onZoom={onZoom} />}
        <div className="network-tools network-glass" role="group" aria-label="Plot controls">
          <button className="network-tool" aria-label="Reset view" title="Reset view (R)" disabled={!hasLocations} onClick={onReset}>
            <Icon name="reset" size={16} />
          </button>
          {hasLocations && <ToolButton icon="download" label="Save an image of this view" onClick={onSave} />}
          {onFullScreen && (
            <ToolButton
              icon={fullScreen ? 'shrink' : 'expand'}
              label={fullScreen ? 'Leave full screen (F)' : 'Full screen (F)'}
              onClick={onFullScreen}
            />
          )}
          <MenuButton
            open={helpOpen}
            onOpen={() => setHelpOpen(true)}
            onClose={() => setHelpOpen(false)}
            label="About the attractor network and controls"
            className="network-help"
            align="end"
            button={<Icon name="help" size={16} />}
          >
            <Help original={original} fullScreen={fullScreen} canFullScreen={onFullScreen !== null} />
          </MenuButton>
        </div>
      </div>
    </div>
  );
}

// Along the bottom of the plot: the island filter and the layer switches.
export function PlotLayers({
  summaries,
  islands,
  showTransitions,
  showFinalStalls,
  onIslandChange,
  onIslandHover,
  onToggleTransitions,
  onToggleFinalStalls,
}: {
  summaries: AttractorAnalysis['island_summaries'];
  islands: ReadonlySet<number>;
  showTransitions: boolean;
  showFinalStalls: boolean;
  onIslandChange: (island: number) => void;
  onIslandHover: (island: number | null) => void;
  onToggleTransitions: () => void;
  onToggleFinalStalls: () => void;
}) {
  return (
    <div className="network-glass network-layers attractor-filters">
      <span className="network-island-label">Islands</span>
      <div className="network-island-row" role="group" aria-label="Filter by island">
        {summaries.map(({ island_id, episode_count }) => {
          if (island_id === null) return null;
          const visible = islands.has(island_id);
          return (
            <button
              key={island_id}
              className={`network-island-dot${visible ? '' : ' network-island-dot-hidden'}`}
              aria-label={`Island ${island_id}`}
              aria-pressed={visible}
              title={`Island ${island_id} · ${numberFormat.format(episode_count)} ${episode_count === 1 ? 'stall' : 'stalls'}`}
              onPointerEnter={() => visible && onIslandHover(island_id)}
              onPointerLeave={() => onIslandHover(null)}
              onClick={() => {
                if (visible) onIslandHover(null);
                onIslandChange(island_id);
              }}
            >
              <i style={{ background: visible ? islandColor(island_id) : undefined }} />
              <span>{island_id}</span>
            </button>
          );
        })}
      </div>
      <span className="network-layers-divider" />
      <span className="network-layers-label">Layers</span>
      <div className="network-layer-options">
        <button
          className={`network-layer attractor-transition-toggle${showTransitions ? '' : ' network-layer-off'}`}
          aria-pressed={showTransitions}
          onClick={onToggleTransitions}
        >
          <Icon name="arrowR" size={15} /> Transitions
        </button>
        <button
          className={`network-layer${showFinalStalls ? '' : ' network-layer-off'}`}
          aria-pressed={showFinalStalls}
          title="Mark stalls that lasted to the island’s last logged evaluation"
          onClick={onToggleFinalStalls}
        >
          <svg className="network-glyph" width={15} height={15} viewBox="0 0 15 15" aria-hidden="true">
            <circle className="attractor-final-stall-glyph" cx={7.5} cy={7.5} r={5.5} />
            <circle className="attractor-final-stall-mark" cx={7.5} cy={7.5} r={2.2} />
          </svg>
          Final stalls
        </button>
      </div>
    </div>
  );
}
