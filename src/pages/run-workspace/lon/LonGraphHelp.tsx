import AnalysisInfo from '../AnalysisInfo.tsx';

const controls = [
  ['Drag', 'Rotate the graph'],
  ['Shift + Drag or Right-Drag', 'Pan'],
  ['Scroll', 'Zoom toward the pointer'],
  ['Click', 'Inspect a node'],
  ['Double-click', 'Fly to a node'],
  ['R', 'Reset the view'],
  ['F', 'Toggle full screen'],
  ['Esc', 'Clear the selection'],
] as const;

export default function LonGraphHelp({
  title,
  mode,
  selectableMigration,
}: {
  title: 'Reference LON' | 'Island LON';
  mode?: 'shadow_local_search' | 'native_local_search' | 'operator';
  selectableMigration: boolean;
}) {
  const reference = title === 'Reference LON';
  return (
    <AnalysisInfo title={title}>
      <p>A local optimum is a solution with no improving move under the chosen local search. Its basin groups the solutions that lead to it.</p>
      {reference ? (
        <p>
          Iterated local search (ILS) samples the problem by modifying solutions and improving them again. Each node is a sampled local optimum.
          Arrows point to better optima reached during the sample.
        </p>
      ) : mode === 'operator' ? (
        <p>
          Nodes are basins projected from recorded solutions. Ordinary arrows show improving parent-to-offspring moves between basins. Orange links
          show migrant replacements that changed basins.
        </p>
      ) : (
        <p>
          {mode === 'native_local_search'
            ? 'Nodes are optima recorded by the islands’ own local search.'
            : 'Nodes are the basins reached by applying local search to recorded island leaders.'}{' '}
          Ordinary arrows follow leader changes within each island. Orange links connect the receiving leader’s basin before migration to its
          follow-up basin when migrant ancestry is still present.
        </p>
      )}
      <p>
        {reference || mode === 'operator'
          ? 'Grey marks sampled optima. Violet-blue marks sinks with no recorded outgoing improvement.'
          : 'Cyan marks observed basins. Violet-blue marks basins with no recorded exit.'}{' '}
        Coral marks the known global optimum when it appears.
        {reference && ' A funnel groups optima with sampled routes to the same endpoint.'}
      </p>
      <p>
        Larger nodes have more recorded transitions leading into them. In 3D, better scores sit lower on the shared fitness scale. Switch to 2D to see
        the flat layout.
      </p>
      {selectableMigration && <p>Click an orange link with transfer details to find that transfer in the explorer.</p>}
      <strong className="lon-help-heading">Moving around</strong>
      <dl className="network-shortcuts">
        {controls.map(([keys, action]) => (
          <div key={keys}>
            <dt>{keys}</dt>
            <dd>{action}</dd>
          </div>
        ))}
      </dl>
    </AnalysisInfo>
  );
}
