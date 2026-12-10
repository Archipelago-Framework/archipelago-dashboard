import { useEffect, useId, useState, type ReactNode } from 'react';

import { isNotFound } from '@/api/client.ts';
import { useCreateRun, usePresets, useRun } from '@/api/queries.ts';
import Icon from '@/components/Icon.tsx';
import Unavailable from '@/components/Unavailable.tsx';
import { CLUSTERING_STAGES, numberFormat, TOPOLOGIES } from '@/format.ts';
import { useCompactLayout } from '@/responsive.ts';
import { navigate, runHref, type RunTab } from '@/route.ts';
import type { Preset, Presets, Run } from '@/types.ts';

// The page's shared styles load before the sections' own, which build on them.
import './newrun.css';

import {
  DEFAULT_CLUSTERING,
  clusteringSettings,
  populationOf,
  presetSettings,
  randomName,
  supportsReference,
  toNewRun,
  validate,
  type AdvancedKey,
  type AttractorKey,
  type ClusterForm,
  type Form,
  type ScheduleKey,
  type SettingKey,
} from './form.ts';
import AttractorsSection from './sections/AttractorsSection.tsx';
import ClusteringSection from './sections/ClusteringSection.tsx';
import { Switch } from './sections/fields.tsx';
import MigrationSection from './sections/MigrationSection.tsx';
import ModeSection from './sections/ModeSection.tsx';
import ProblemSection from './sections/ProblemSection.tsx';
import ReferenceLonSection from './sections/ReferenceLonSection.tsx';
import SearchSection from './sections/SearchSection.tsx';
import type { StartPhase } from './summary/StartButton.tsx';
import Summary from './summary/Summary.tsx';

function FormFold({
  compact,
  label,
  preview,
  invalid,
  action,
  expandable = true,
  children,
}: {
  compact: boolean;
  label: string;
  preview: string;
  invalid?: boolean;
  action?: ReactNode;
  expandable?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  if (!compact) return children;
  const expanded = expandable && open;
  return (
    <section className="new-run-fold">
      <div className="new-run-fold-header">
        <h2>
          <button
            type="button"
            className="new-run-fold-trigger"
            aria-expanded={expandable ? expanded : undefined}
            aria-controls={expandable ? id : undefined}
            disabled={!expandable}
            onClick={() => setOpen(!open)}
          >
            <span>{label}</span>
            <small className={invalid ? 'new-run-fold-invalid' : undefined}>{invalid ? 'Needs attention' : preview}</small>
            <Icon name="chevD" size={16} />
          </button>
        </h2>
        {action}
      </div>
      <div id={id} className="new-run-fold-content" hidden={!expanded}>
        {children}
      </div>
    </section>
  );
}

function NewRunForm({ presets, preset, source }: { presets: Presets; preset: Preset; source?: Run }) {
  const createRun = useCreateRun();
  const compact = useCompactLayout();
  const [form, setForm] = useState<Form>(() => ({
    ...presetSettings(preset, source?.run_settings),
    clustering: source ? clusteringSettings(source.clustering) : DEFAULT_CLUSTERING,
    stream: source?.stream ?? true,
    name: randomName(),
  }));
  const [submit, setSubmit] = useState<{ phase: StartPhase; error: string; runId: string; tab?: RunTab }>({ phase: 'idle', error: '', runId: '' });

  const patch = (change: Partial<Form>) =>
    setForm((prev) => {
      if (!change.preset || change.preset.preset === prev.preset.preset) return { ...prev, ...change };
      return {
        ...prev,
        ...change,
        clustering: {
          ...prev.clustering,
          tspReference: DEFAULT_CLUSTERING.tspReference,
          referenceSampling: DEFAULT_CLUSTERING.referenceSampling,
          referenceScheduleVersion: undefined,
        },
      };
    });
  const setText = (key: SettingKey) => (value: string) => setForm((prev) => ({ ...prev, text: { ...prev.text, [key]: value } }));

  // Both schedule values stay at least 1; the interval may not pass the target generations, and the migrants
  // must stay below the island's population.
  const step = (key: ScheduleKey, delta: number) =>
    setForm((prev) => {
      const generations = Number(prev.text.target_generations);
      const population = populationOf(prev);
      let max = Infinity;
      if (key === 'migration.interval' && Number.isInteger(generations) && generations > 0) max = generations;
      if (key === 'migration.num_migrants' && population !== null) max = population - 1;
      const current = Number(prev.text[key]);
      const next = Math.min(max, Math.max(1, (Number.isFinite(current) ? Math.round(current) : 1) + delta));
      return { ...prev, text: { ...prev.text, [key]: String(next) } };
    });

  const patchCluster = (change: Partial<ClusterForm>) => setForm((prev) => ({ ...prev, clustering: { ...prev.clustering, ...change } }));
  const setClusterText = (key: AdvancedKey) => (value: string) =>
    setForm((prev) => ({ ...prev, clustering: { ...prev.clustering, text: { ...prev.clustering.text, [key]: value } } }));
  const setAttractorText = (key: AttractorKey) => (value: string) =>
    setForm((prev) => ({ ...prev, clustering: { ...prev.clustering, attractors: { ...prev.clustering.attractors, [key]: value } } }));

  const errors = validate(form, presets.overrides);
  const invalidFields = Object.keys(errors);
  const searchPreview = `${form.islands} islands · ${numberFormat.format(Number(form.text.evaluation_budget))} evals · ${form.text.target_generations} generations`;
  const interval = form.text['migration.interval'].trim();
  const migrationPreview = form.migration
    ? `${TOPOLOGIES[form.topology] ?? form.topology} · ${form.text['migration.num_migrants'].trim()} every ${interval} generation${Number(interval) === 1 ? '' : 's'}`
    : 'Off';
  const benchmark = form.preset.benchmark;

  const start = async () => {
    setSubmit({ phase: 'busy', error: '', runId: '' });
    try {
      const run = await createRun.mutateAsync(toNewRun(form));
      // A streamed run opens on its live search view; one that only reports at the end opens on its overview.
      setSubmit({ phase: 'done', error: '', runId: run.run_id, tab: run.stream ? 'search' : 'overview' });
    } catch (reason) {
      setSubmit({ phase: 'failed', error: (reason as Error).message, runId: '' });
    }
  };

  // "Run started" only shows once the backend has accepted the run, for 0.6 s before moving on to the run's page.
  // "Couldn't start" shows for 1.6 s, then the button can be held again; the error note stays until the next try.
  useEffect(() => {
    if (submit.phase === 'done') {
      const timer = window.setTimeout(() => navigate(runHref(submit.runId, submit.tab)), 600);
      return () => window.clearTimeout(timer);
    }
    if (submit.phase === 'failed') {
      const timer = window.setTimeout(() => setSubmit((prev) => ({ ...prev, phase: 'idle' })), 1600);
      return () => window.clearTimeout(timer);
    }
  }, [submit.phase, submit.runId, submit.tab]);

  return (
    <div className="new-run-layout">
      <div className="new-run-steps">
        <ProblemSection presets={presets.presets} form={form} patch={patch} />
        <div className="new-run-settings">
          <FormFold
            compact={compact}
            label="Search"
            preview={searchPreview}
            invalid={['evaluation_budget', 'target_generations', 'termination.stagnation_generations', 'seed'].some((key) => errors[key])}
          >
            <SearchSection form={form} errors={errors} overrides={presets.overrides} patch={patch} setText={setText} />
          </FormFold>
          <FormFold
            compact={compact}
            label="Migration"
            preview={migrationPreview}
            invalid={invalidFields.some((key) => key === 'topology' || key.startsWith('migration.'))}
            expandable={form.migration}
            action={
              compact && (
                <button
                  type="button"
                  className="new-run-fold-switch"
                  role="switch"
                  aria-label="Migration"
                  aria-checked={form.migration}
                  onClick={() => patch({ migration: !form.migration })}
                >
                  <Switch on={form.migration} />
                </button>
              )
            }
          >
            <MigrationSection
              form={form}
              errors={errors}
              overrides={presets.overrides}
              patch={patch}
              setText={setText}
              step={step}
              toggleInHeader={compact}
            />
          </FormFold>
          <FormFold
            compact={compact}
            label="Clustering"
            preview={CLUSTERING_STAGES.filter(({ key }) => form.clustering[key])
              .map(({ label }) => label)
              .join(' · ')}
            invalid={invalidFields.some((key) => key === 'stages' || (key.startsWith('clustering.') && !key.startsWith('clustering.attractors.')))}
          >
            <ClusteringSection clustering={form.clustering} errors={errors} patchCluster={patchCluster} setClusterText={setClusterText} />
          </FormFold>
          <FormFold
            compact={compact}
            label="Attractors"
            preview={`≥ ${form.clustering.attractors.min_stall_evaluations} evals · ± ${form.clustering.attractors.coordinate_epsilon}`}
            invalid={invalidFields.some((key) => key.startsWith('clustering.attractors.'))}
          >
            <AttractorsSection attractors={form.clustering.attractors} errors={errors} setAttractorText={setAttractorText} />
          </FormFold>
          {supportsReference(benchmark) && (
            <ReferenceLonSection
              key={benchmark}
              benchmark={benchmark}
              tspSettings={form.clustering.tspReference}
              samplingSettings={form.clustering.referenceSampling}
              errors={errors}
              onTspChange={(key, value) =>
                setForm((prev) => ({ ...prev, clustering: { ...prev.clustering, tspReference: { ...prev.clustering.tspReference, [key]: value } } }))
              }
              onSamplingChange={(key, value) =>
                setForm((prev) => ({
                  ...prev,
                  clustering: { ...prev.clustering, referenceSampling: { ...prev.clustering.referenceSampling, [key]: value } },
                }))
              }
            />
          )}
          <FormFold compact={compact} label="Mode" preview={form.stream ? 'Live updates' : 'Final result only'}>
            <ModeSection stream={form.stream} setStream={(stream) => patch({ stream })} />
          </FormFold>
        </div>
      </div>
      <Summary form={form} errors={errors} submit={submit} patch={patch} onLaunch={start} />
    </div>
  );
}

function RerunForm({ id, presets }: { id: string; presets: Presets }) {
  const source = useRun(id);
  const run = source.data;
  if (!run) {
    if (source.isError)
      return <div className="page-state">{isNotFound(source.error) ? 'The original run could not be found.' : <Unavailable />}</div>;
    return (
      <div className="page-state" role="status">
        <span className="page-spinner" aria-hidden="true" />
        Loading original run settings…
      </div>
    );
  }

  const preset = presets.presets.find(({ preset }) => preset === run.preset);
  if (!preset) return <div className="page-state">The runner no longer offers the original preset ({run.preset}).</div>;
  return <NewRunForm presets={presets} preset={preset} source={run} />;
}

export default function NewRunPage({ sourceId }: { sourceId?: string }) {
  const presets = usePresets();

  let body: ReactNode;
  if (presets.data?.presets.length)
    body = sourceId ? (
      <RerunForm key={sourceId} id={sourceId} presets={presets.data} />
    ) : (
      <NewRunForm presets={presets.data} preset={presets.data.presets[0]!} />
    );
  else if (presets.data) body = <div className="page-state">The runner has no presets to start from.</div>;
  else if (presets.isError)
    body = (
      <div className="page-state">
        <Unavailable />
      </div>
    );
  else
    body = (
      <div className="page-state" role="status">
        <span className="page-spinner" aria-hidden="true" />
        Fetching Run Presets…
      </div>
    );

  return (
    <div className="page">
      <div className="page-header">
        <h1>New Run</h1>
      </div>
      {body}
    </div>
  );
}
