import type { ReactNode } from 'react';

import { islandColor } from '@/colors.ts';
import { compactNumber, numberFormat } from '@/format.ts';
import type { Form, Patch, SetText, SettingKey } from '@/pages/new-run/form.ts';
import { vars } from '@/style.ts';
import type { Presets } from '@/types.ts';

import type { FieldProps } from './fields.tsx';
import StagnationLimit from './StagnationLimit.tsx';

import './search.css';

type TileProps = Omit<FieldProps, 'decimal' | 'disabled'> & { hint: string; children?: ReactNode };

function NumberTile({ id, label, value, onChange, error, hint, placeholder, children }: TileProps) {
  return (
    <div className="search-setting-tile">
      <label className="search-setting-label" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        className={`search-setting-input numeric${error ? ' search-setting-input-invalid' : ''}`}
        aria-invalid={Boolean(error)}
        inputMode="numeric"
        placeholder={placeholder}
        value={value}
        spellCheck={false}
        onChange={(event) => onChange(event.target.value)}
      />
      {children}
      {error ? <span className="field-error">{error}</span> : <small>{hint}</small>}
    </div>
  );
}

// The island count rolls like an odometer between − and +; the islands pop in and out under it.
function IslandStepper({ form, islandCounts, patch }: { form: Form; islandCounts: number[]; patch: Patch }) {
  const index = islandCounts.indexOf(form.islands);
  const step = (delta: number) => {
    const next = islandCounts[index + delta];
    if (next !== undefined) patch({ islands: next });
  };

  return (
    <>
      <div className="roll">
        <button className="button icon-button" aria-label="Fewer islands" disabled={index <= 0} onClick={() => step(-1)}>
          −
        </button>
        <span className="roll-window" aria-live="polite">
          <span className="roll-strip" style={{ transform: `translateY(${(-Math.max(0, index) / islandCounts.length) * 100}%)` }}>
            {islandCounts.map((count) => (
              <b key={count} className="search-setting-value numeric">
                {count}
              </b>
            ))}
          </span>
        </span>
        <button className="button icon-button" aria-label="More islands" disabled={index >= islandCounts.length - 1} onClick={() => step(1)}>
          +
        </button>
      </div>
      <div className="roll-dots">
        {Array.from({ length: form.islands }, (_, i) => (
          <span key={i} style={vars({ '--c': islandColor(i) })} />
        ))}
      </div>
    </>
  );
}

type SearchProps = { form: Form; errors: Record<string, string>; overrides: Presets['overrides']; patch: Patch; setText: SetText };

export default function SearchSection({ form, errors, overrides, patch, setText }: SearchProps) {
  const islandSpec = overrides.num_islands;
  const islandCounts =
    islandSpec?.type === 'int' && islandSpec.min !== undefined && islandSpec.max !== undefined
      ? Array.from({ length: islandSpec.max - islandSpec.min + 1 }, (_, i) => islandSpec.min! + i)
      : [form.islands];

  const limits = (key: SettingKey) => {
    const spec = overrides[key];
    return spec?.type === 'int' ? { min: spec.min, max: spec.max } : {};
  };
  // The limits as hint text, e.g. " · 1,000 to 250,000" or " · at least 2".
  const range = (key: SettingKey) => {
    const { min, max } = limits(key);
    if (min !== undefined && max !== undefined) return ` · ${numberFormat.format(min)} to ${numberFormat.format(max)}`;
    if (min !== undefined) return ` · at least ${numberFormat.format(min)}`;
    return max === undefined ? '' : ` · at most ${numberFormat.format(max)}`;
  };
  // Without limits from /presets, a seed is any 32-bit unsigned number.
  const { min: seedMin = 0, max: seedMax = 2 ** 32 - 1 } = limits('seed');

  // Quick picks outside the runner's limits for the setting are left out.
  const chipButtons = (key: SettingKey, picks: number[]) => {
    const { min = -Infinity, max = Infinity } = limits(key);
    return picks
      .filter((pick) => min <= pick && pick <= max)
      .map((pick) => (
        <button
          key={pick}
          className={Number(form.text[key]) === pick ? 'search-setting-quick-pick-selected' : ''}
          onClick={() => setText(key)(String(pick))}
        >
          {compactNumber.format(pick)}
        </button>
      ));
  };
  const chips = (key: SettingKey, picks: number[]) => <div className="search-setting-quick-picks">{chipButtons(key, picks)}</div>;

  // Hides picks longer than target gens and adds target itself if none are left
  const target = Number(form.text.target_generations);
  const fitting = [10, 20, 40, 60, 100].filter((pick) => !(Number.isInteger(target) && target >= 2) || pick <= target);
  const stagnationPicks = fitting.length ? fitting : [target];

  return (
    <section className="new-run-step">
      <h2>Search</h2>
      <p className="new-run-step-description">Size and length of the run.</p>
      <div className="search-settings">
        <div className="search-setting-tile">
          <span className="search-setting-label">Islands</span>
          <IslandStepper form={form} islandCounts={islandCounts} patch={patch} />
          <small>Each evolves its own population</small>
        </div>
        <NumberTile
          id="f-budget"
          label="Evaluation budget"
          value={form.text.evaluation_budget}
          onChange={setText('evaluation_budget')}
          error={errors.evaluation_budget}
          hint={`Shared across all islands${range('evaluation_budget')}`}
        >
          {chips('evaluation_budget', [10000, 25000, 50000, 100000, 250000])}
        </NumberTile>
        <NumberTile
          id="f-generations"
          label="Target generations"
          value={form.text.target_generations}
          onChange={setText('target_generations')}
          error={errors.target_generations}
          hint={`Guides population size, not a hard limit${range('target_generations')}`}
        >
          {chips('target_generations', [50, 100, 200, 500])}
        </NumberTile>
        <NumberTile
          id="f-seed"
          label="Runner seed"
          value={form.text.seed}
          onChange={setText('seed')}
          error={errors.seed}
          placeholder="Random"
          hint="Random picks a fresh seed for every run"
        >
          <div className="search-setting-quick-picks">
            <button className={form.text.seed.trim() ? '' : 'search-setting-quick-pick-selected'} onClick={() => setText('seed')('')}>
              Random
            </button>
            <button onClick={() => setText('seed')(String(seedMin + Math.floor(Math.random() * (seedMax - seedMin + 1))))}>Roll one</button>
          </div>
        </NumberTile>
        <StagnationLimit
          form={form}
          error={errors['termination.stagnation_generations']}
          setText={setText}
          picks={chipButtons('termination.stagnation_generations', stagnationPicks)}
        />
      </div>
    </section>
  );
}
