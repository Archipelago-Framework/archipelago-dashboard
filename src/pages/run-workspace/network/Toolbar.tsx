import Icon from '@/components/Icon.tsx';
import { HelpPanel, MenuButton, NodeSize, ToolButton } from '@/pages/run-workspace/viewer/controls.tsx';

import { HEIGHTS, type HeightMode } from './scene.ts';
import type { Change, Menu, Settings } from './settings.ts';

import '@/pages/run-workspace/viewer/toolbar.css';
import './toolbar.css';

function HeightPanel({ settings, change }: { settings: Settings; change: Change }) {
  return (
    <>
      <div className="network-panel-title">Height shows</div>
      {(Object.keys(HEIGHTS) as HeightMode[]).map((mode) => (
        <button
          key={mode}
          className={`network-option${settings.height === mode ? ' network-option-on' : ''}`}
          onClick={() => change({ height: mode })}
        >
          <span className="network-option-check">{settings.height === mode && <Icon name="check" size={14} stroke={2} />}</span>
          <span className="network-row-text">
            {HEIGHTS[mode].label}
            <small>{HEIGHTS[mode].detail}</small>
          </span>
        </button>
      ))}
    </>
  );
}

const SHORTCUTS: [string, string][] = [
  ['Drag', 'Rotate'],
  ['Shift + Drag or Right-Drag', 'Pan'],
  ['Scroll', 'Zoom toward the pointer'],
  ['Click', 'Inspect a cluster'],
  ['Double-click', 'Fly to a cluster'],
  ['R', 'Reset the view'],
  ['F', 'Full screen'],
  ['Esc', 'Clear the selection'],
];
const FULLSCREEN_TOUCH_SHORTCUTS: [string, string][] = [
  ['Drag with one finger', 'Rotate'],
  ['Drag with two fingers', 'Pan'],
  ['Pinch', 'Zoom'],
  ['Tap', 'Inspect a cluster'],
];
const TOUCH_SHORTCUTS: [string, string][] = [
  ['Drag sideways', 'Rotate'],
  ['Swipe up or down', 'Scroll the page'],
  ['Pinch', 'Zoom'],
  ['Tap', 'Inspect a cluster'],
];

// Along the top of the stage: what height shows, grouping by island, node size, and the view tools.
export default function Toolbar({
  settings,
  change,
  menu,
  setMenu,
  fullScreen,
  onReset,
  onSave,
  onFullScreen,
  zoom,
  onZoom,
}: {
  settings: Settings;
  change: Change;
  menu: Menu | null;
  setMenu: (menu: Menu | null) => void;
  fullScreen: boolean;
  onReset: () => void;
  onSave: () => void;
  onFullScreen: (() => void) | null;
  // Null until the network is drawn.
  zoom: number | null;
  onZoom: (factor: number) => void;
}) {
  return (
    <div className="network-toolbar">
      <MenuButton
        open={menu === 'height'}
        onOpen={() => setMenu('height')}
        onClose={() => setMenu(null)}
        label="Height shows"
        className="network-glass network-height-menu"
        button={
          <>
            <span className="network-menu-caption">Height</span>
            <span className="network-menu-value">{HEIGHTS[settings.height].label}</span>
            <Icon name="chevD" size={13} />
          </>
        }
      >
        <HeightPanel
          settings={settings}
          change={(next) => {
            change(next);
            setMenu(null);
          }}
        />
      </MenuButton>
      <button
        className={`network-glass network-chip-button${settings.group ? ' network-chip-button-on' : ''}`}
        aria-pressed={settings.group}
        aria-label="Group by island"
        onClick={() => change({ group: !settings.group })}
      >
        <Icon name="islands" size={16} />
        <span className="network-group-label">Group by island</span>
      </button>
      <NodeSize value={settings.nodeSize} onChange={(nodeSize) => change({ nodeSize })} />
      {/* Zoom and the view tools go together, so on a narrow stage they wrap to the next line as one. */}
      <div className="network-view-controls">
        {zoom !== null && (
          <div className="network-glass network-zoom-group" role="group" aria-label="Zoom">
            <ToolButton icon="minus" label="Zoom out" onClick={() => onZoom(0.8)} />
            <span className="network-zoom-level" title="Zoom, against the view a reset frames">
              {zoom}%
            </span>
            <ToolButton icon="plus" label="Zoom in" onClick={() => onZoom(1.25)} />
          </div>
        )}
        <div className="network-tools network-glass">
          <ToolButton icon="reset" label="Reset the view (R)" onClick={onReset} />
          <ToolButton icon="download" label="Save an image of this view" onClick={onSave} />
          {onFullScreen && (
            <ToolButton
              icon={fullScreen ? 'shrink' : 'expand'}
              label={fullScreen ? 'Leave full screen (F)' : 'Full screen (F)'}
              onClick={onFullScreen}
            />
          )}
          <MenuButton
            open={menu === 'help'}
            onOpen={() => setMenu('help')}
            onClose={() => setMenu(null)}
            label="About search network and controls"
            className="network-help"
            align="end"
            button={<Icon name="help" size={16} />}
          >
            <HelpPanel
              title="Search network"
              shortcuts={SHORTCUTS.filter(([keys]) => onFullScreen !== null || keys !== 'F')}
              touchShortcuts={fullScreen ? FULLSCREEN_TOUCH_SHORTCUTS : TOUCH_SHORTCUTS}
            >
              <p className="network-panel-hint">
                Each node is a cluster of similar genomes from one island; its size grows logarithmically with its evaluation count. Positions come
                from projected genome features, so nearby nodes hold similar genomes. Lines aggregate logged parent-to-child steps within an island,
                and cyan arcs show migration.
              </p>
              <p className="network-panel-hint">
                Where islands overlap, their colours blend. Group by island moves each island onto its own patch. Replay starts with one cluster per
                island, then shows the rest in order of their first evaluation index.
              </p>
            </HelpPanel>
          </MenuButton>
        </div>
      </div>
    </div>
  );
}

// Which end of the height is which, on the right edge of the stage.
export function HeightScale({ height }: { height: HeightMode }) {
  const { top, bottom } = HEIGHTS[height];
  return (
    <div className={`network-scale${top ? '' : ' network-scale-off'}`} aria-hidden="true">
      <span>{top ?? ''}</span>
      <i />
      <span>{bottom ?? ''}</span>
    </div>
  );
}
