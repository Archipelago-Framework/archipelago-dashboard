import { islandColor } from '@/colors.ts';
import Icon from '@/components/Icon.tsx';
import Segmented from '@/components/Segmented.tsx';
import { numberFormat } from '@/format.ts';
import type { AttractorAnalysis } from '@/types.ts';

export type Appearance = {
  nodeSize: number;
  showTransitions: boolean;
  showFinalStalls: boolean;
  colourScale: 'linear' | 'log';
};

export function FitnessScaleControl({ value, onChange }: { value: Appearance['colourScale']; onChange: (value: Appearance['colourScale']) => void }) {
  return (
    <div className="network-glass attractor-scale-control">
      <span className="attractor-control-name">Fitness scale</span>
      <Segmented<Appearance['colourScale']>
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

export function PlotLayers({
  summaries,
  islands,
  showTransitions,
  showFinalStalls,
  onIslandChange,
  onIslandHover,
  onToggleTransitions,
  onToggleFinalStalls,
  onReset,
}: {
  summaries: AttractorAnalysis['island_summaries'];
  islands: ReadonlySet<number>;
  showTransitions: boolean;
  showFinalStalls: boolean;
  onIslandChange: (island: number) => void;
  onIslandHover: (island: number | null) => void;
  onToggleTransitions: () => void;
  onToggleFinalStalls: () => void;
  onReset: () => void;
}) {
  return (
    <div className="network-glass network-layers attractor-filters">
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
        title="Highlight locations where an island’s best fitness held through its last logged evaluation"
        onClick={onToggleFinalStalls}
      >
        <svg className="network-glyph" width={15} height={15} viewBox="0 0 15 15" aria-hidden="true">
          <circle className="attractor-final-stall-mark" cx={7.5} cy={7.5} r={5.5} />
        </svg>
        Final stalls
      </button>
      <button className="network-tool" aria-label="Reset display settings" title="Reset display settings" onClick={onReset}>
        <Icon name="resetDisplay" size={16} />
      </button>
    </div>
  );
}
