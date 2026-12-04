import { numberFormat } from '@/format.ts';
import { EmptyState } from '@/pages/run-workspace/shared.tsx';
import type { AttractorSettings } from '@/types.ts';

export function AttractorSettingsList({ settings }: { settings: AttractorSettings }) {
  return (
    <dl className="key-value-list" aria-label="Attractor settings">
      <div title="The minimum evaluation gap from an island’s new best to its next improvement or last logged evaluation for a stall to count.">
        <dt>Minimum stall evaluations</dt>
        <dd>{numberFormat.format(settings.min_stall_evaluations)} evaluations</dd>
      </div>
      <div title="A continuous location matches a node if every original coordinate differs by less than this value.">
        <dt>Coordinate precision</dt>
        <dd>{settings.coordinate_epsilon}</dd>
      </div>
    </dl>
  );
}

export default function AttractorEmptyState({ settings, unlocated = false }: { settings: AttractorSettings; unlocated?: boolean }) {
  return (
    <EmptyState icon="islands" title={unlocated ? 'No stall locations could be plotted' : 'No stalls met the selected threshold'}>
      <AttractorSettingsList settings={settings} />
    </EmptyState>
  );
}
