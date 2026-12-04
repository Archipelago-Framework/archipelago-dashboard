import { useEffect, useRef, useState, type ReactNode } from 'react';

import Icon from '@/components/Icon.tsx';
import { numberFormat } from '@/format.ts';
import { REFERENCE_SAMPLING_FIELDS, TSP_REFERENCE_FIELDS, type ClusterForm, type ReferenceBenchmark } from '../form.ts';
import { NumberField } from './fields.tsx';

import './reference-lon-setup.css';

const cities = [
  [33, 48],
  [51, 21],
  [94, 29],
  [120, 64],
  [78, 79],
  [51, 65],
] as const;

function Example({ label, total, settingsKey, children }: { label: string; total?: string; settingsKey: string; children: ReactNode }) {
  const [replay, setReplay] = useState(0);
  const figure = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!figure.current || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      setReplay((count) => count + 1);
      observer.disconnect();
    });
    observer.observe(figure.current);
    return () => observer.disconnect();
  }, []);

  return (
    <figure className="reference-lon-example" ref={figure}>
      <svg key={`${settingsKey}-${replay}`} className={replay ? 'reference-lon-animated' : undefined} viewBox="0 0 328 108" aria-hidden="true">
        {children}
      </svg>
      <figcaption>
        <span>{label}</span>
        {total && <strong>{total}</strong>}
        <button type="button" className="icon-button" aria-label={`Replay ${label.toLowerCase()}`} onClick={() => setReplay((count) => count + 1)}>
          <Icon name="rerun" size={15} />
        </button>
      </figcaption>
    </figure>
  );
}

const meshMethod = 'Change coordinates on a grid, then follow the best nearby step.';
const treeMethod = 'Change part of an expression tree, then improve it with small tree edits.';
const methods = {
  tsp: 'Change the city order, then improve the route with 2-opt.',
  shifted_rotated: 'Each move changes one coordinate, then descends to the local optimum before the next move.',
  ackley: meshMethod,
  schwefel: meshMethod,
  sphere: meshMethod,
  knapsack: 'Flip item selections, then improve the packing by adding, removing, or swapping items.',
  nguyen7: treeMethod,
  yacht: treeMethod,
} satisfies Record<ReferenceBenchmark, string>;

const exampleStarts = [
  [65, 64],
  [100, 31],
  [134, 71],
  [160, 47],
  [192, 25],
  [227, 63],
  [264, 39],
] as const;
const exampleTrees = [
  [68, 29, '+'],
  [44, 62, 'x'],
  [92, 62, '1'],
  [234, 25, '+'],
  [203, 52, '×'],
  [265, 52, '1'],
  [187, 79, 'x'],
  [220, 79, 'x'],
] as const;

function StartingSolutions({ benchmark }: { benchmark: Exclude<ReferenceBenchmark, 'tsp'> }) {
  if (benchmark === 'knapsack') {
    return (
      <>
        {[
          [1, 0, 1, 1, 0, 0],
          [0, 1, 0, 1, 0, 1],
        ].map((solution, row) =>
          solution.map((included, item) => (
            <rect
              key={`${row}-${item}`}
              className={included ? 'reference-lon-start-point' : 'reference-lon-start-empty'}
              x={88 + item * 26}
              y={24 + row * 35}
              width="20"
              height="20"
              rx="4"
              style={{ animationDelay: `${item * 40 + row * 140}ms` }}
            />
          ))
        )}
      </>
    );
  }
  if (benchmark === 'nguyen7' || benchmark === 'yacht') {
    return (
      <>
        <path
          className="reference-lon-sketch reference-lon-random"
          pathLength="1"
          d="M68 29 44 62M68 29 92 62M234 25 203 52M234 25 265 52M203 52 187 79M203 52 220 79"
        />
        {exampleTrees.map(([x, y, label]) => (
          <g key={x} className="reference-lon-tree-node">
            <circle cx={x} cy={y} r="10" />
            <text x={x} y={y}>
              {label}
            </text>
          </g>
        ))}
      </>
    );
  }
  return (
    <>
      <path className="reference-lon-example-grid" d="M49 25H280 M49 50H280 M49 75H280 M105 17V83 M164 17V83 M223 17V83" />
      {exampleStarts.map(([x, y], index) => (
        <circle key={x} className="reference-lon-start-point" cx={x} cy={y} r="4" style={{ animationDelay: `${index * 68}ms` }} />
      ))}
    </>
  );
}

export default function ReferenceLonSection({
  benchmark,
  tspSettings,
  samplingSettings,
  errors,
  onTspChange,
  onSamplingChange,
}: {
  benchmark: ReferenceBenchmark;
  tspSettings: ClusterForm['tspReference'];
  samplingSettings: ClusterForm['referenceSampling'];
  errors: Record<string, string>;
  onTspChange: (key: keyof ClusterForm['tspReference'], value: string) => void;
  onSamplingChange: (key: keyof ClusterForm['referenceSampling'], value: string) => void;
}) {
  const tsp = benchmark === 'tsp';
  const rastrigin = benchmark === 'shifted_rotated';
  const { random_starts, nearest_neighbor_starts } = tspSettings;
  const { trials_per_start, seed, perturbations_per_trial } = tsp ? tspSettings : samplingSettings;
  const starts = tsp ? Number(random_starts) + Number(nearest_neighbor_starts) : Number(samplingSettings.starts);
  const validStarts = tsp
    ? !errors['tsp_reference.random_starts'] && !errors['tsp_reference.nearest_neighbor_starts']
    : !errors['reference_sampling.starts'];
  const trialError = errors[tsp ? 'tsp_reference.trials_per_start' : 'reference_sampling.trials_per_start'];
  const total =
    validStarts && starts > 0 && trials_per_start.trim() && !trialError
      ? `${numberFormat.format(starts * Number(trials_per_start))} trials`
      : undefined;
  const tspField = (key: keyof ClusterForm['tspReference']) => (
    <NumberField
      id={`f-tsp-reference-${key}`}
      label={TSP_REFERENCE_FIELDS[key].label}
      value={tspSettings[key]}
      onChange={(value) => onTspChange(key, value)}
      error={errors[`tsp_reference.${key}`]}
    />
  );
  const samplingField = (key: keyof ClusterForm['referenceSampling']) => (
    <NumberField
      id={`f-reference-sampling-${key}`}
      label={rastrigin && key === 'perturbations_per_trial' ? 'Basin moves per trial' : REFERENCE_SAMPLING_FIELDS[key].label}
      value={samplingSettings[key]}
      onChange={(value) => onSamplingChange(key, value)}
      error={errors[`reference_sampling.${key}`]}
      placeholder={key === 'starts' || key === 'trials_per_start' ? 'Preset default' : undefined}
    />
  );

  return (
    <section className="new-run-step" aria-labelledby="reference-lon-setup-heading">
      <h2 id="reference-lon-setup-heading">Reference LON</h2>
      <p className="new-run-step-description">Set how the reference search samples local optima for this problem.</p>
      <div className="reference-lon-setup-grid">
        <div className="reference-lon-setup-tile">
          <h3>{tsp ? 'Starting tours' : 'Starting points'}</h3>
          <div className="reference-lon-fields">
            {tsp ? (
              <>
                {tspField('random_starts')}
                {tspField('nearest_neighbor_starts')}
              </>
            ) : (
              <>
                {samplingField('starts')}
                {samplingField('seed')}
              </>
            )}
          </div>
          <p>
            {tsp
              ? 'Mix randomly ordered tours with tours that visit the closest unvisited city.'
              : 'Leave starts or trials blank to keep the preset’s schedule.'}
          </p>
          {tsp ? (
            <Example
              label="Example starting tours"
              total={validStarts ? `${numberFormat.format(starts)} starts` : undefined}
              settingsKey={`${random_starts}-${nearest_neighbor_starts}`}
            >
              <g transform="translate(18 0)">
                <path className="reference-lon-sketch reference-lon-random" pathLength="1" d="M33 48 94 29 51 65 51 21 120 64 78 79Z" />
                {cities.map(([x, y]) => (
                  <circle key={x + ':' + y} cx={x} cy={y} r="3" />
                ))}
                <text className="reference-lon-example-label" x="76" y="99">
                  Random
                </text>
              </g>
              <g transform="translate(158 0)">
                <path className="reference-lon-sketch reference-lon-nearest" pathLength="1" d="M51 21 33 48 51 65 78 79 120 64 94 29Z" />
                {cities.map(([x, y]) => (
                  <circle key={x + ':' + y} cx={x} cy={y} r="3" />
                ))}
                <text className="reference-lon-example-label" x="76" y="99">
                  Nearest neighbor
                </text>
              </g>
            </Example>
          ) : (
            <Example
              label="Example starting solutions"
              total={validStarts && starts > 0 ? `${numberFormat.format(starts)} starts` : undefined}
              settingsKey={`${samplingSettings.starts}-${seed}`}
            >
              <StartingSolutions benchmark={benchmark} />
            </Example>
          )}
        </div>
        <div className="reference-lon-setup-tile">
          <h3>Search effort</h3>
          <div className="reference-lon-fields">
            {tsp ? (
              <>
                {tspField('trials_per_start')}
                {tspField('perturbations_per_trial')}
                {tspField('seed')}
              </>
            ) : (
              <>
                {samplingField('trials_per_start')}
                {samplingField('perturbations_per_trial')}
              </>
            )}
          </div>
          <p>
            {methods[benchmark]}
            {!rastrigin && ' A perturbation is one change before local search.'}
          </p>
          <Example label="Example search trace" total={total} settingsKey={`${starts}-${trials_per_start}-${seed}-${perturbations_per_trial}`}>
            <path className="reference-lon-example-grid" d="M31 25H297 M31 50H297 M31 75H297" />
            <path className="reference-lon-sketch reference-lon-nearest" pathLength="1" d="M31 25H66V44H104V57H147V69H213V78H297" />
            <path className="reference-lon-sketch reference-lon-random reference-lon-trial" pathLength="1" d="M104 57 124 37 147 69 175 51 213 78" />
          </Example>
        </div>
      </div>
    </section>
  );
}
