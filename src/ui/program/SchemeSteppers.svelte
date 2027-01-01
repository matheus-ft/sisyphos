<script lang="ts">
  import Icon from '../kit/Icon.svelte';
  import { signed } from '../program';
  import { SCHEME_STEP, type Scheme } from '../progression';

  /**
   * What an exercise adds from one building week to the next, a stepper for each
   * figure its targets have: nothing to step where nothing would change.
   */
  interface Props {
    scheme: Scheme;
    can: Record<keyof Scheme, boolean>;
    unit: 'kg' | '%' | null;
    /** The least the lifter's plates can add. */
    plate: number;
    /** The exercise, for a screen reader. */
    name: string;
    onchange: (scheme: Scheme) => void;
  }
  let { scheme, can, unit, plate, name, onchange }: Props = $props();

  const LIMIT: Scheme = { load: 20, rpe: 2, reps: 3, sets: 3 };
  const KEYS = ['load', 'rpe', 'reps', 'sets'] as const;
  const NAMES: Record<keyof Scheme, string> = {
    load: 'Load',
    rpe: 'RPE',
    reps: 'Reps',
    sets: 'Sets',
  };

  const stepOf = (key: keyof Scheme): number =>
    key === 'load' && unit === 'kg' ? Math.min(plate, SCHEME_STEP.load) : SCHEME_STEP[key];

  function step(key: keyof Scheme, by: 1 | -1): void {
    const next = Math.round((scheme[key] + by * stepOf(key)) * 100) / 100;
    onchange({ ...scheme, [key]: Math.min(LIMIT[key], Math.max(-LIMIT[key], next)) });
  }
  const shown = (key: keyof Scheme): string =>
    signed(scheme[key]) + (key === 'load' ? (unit === '%' ? '%' : ' kg') : '');
</script>

<div class="steppers">
  {#each KEYS.filter((k) => can[k]) as key (key)}
    <div class="line">
      <span>{NAMES[key]}</span>
      <div class="stepper" role="group" aria-label="{NAMES[key]} a week, {name}">
        <button
          class="icon-btn"
          aria-label="Less {NAMES[key]}"
          disabled={scheme[key] <= -LIMIT[key]}
          onclick={() => step(key, -1)}><Icon name="minus" size={20} stroke={2.4} /></button
        >
        <output class="tabular" class:none={!scheme[key]} aria-live="polite">{shown(key)}</output>
        <button
          class="icon-btn"
          aria-label="More {NAMES[key]}"
          disabled={scheme[key] >= LIMIT[key]}
          onclick={() => step(key, 1)}><Icon name="plus" size={20} stroke={2.4} /></button
        >
      </div>
    </div>
  {/each}
</div>

<style>
  .steppers {
    display: grid;
    gap: var(--space-2);
  }
  .line {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .stepper {
    display: flex;
    align-items: center;
    border-radius: var(--radius-pill);
    background: var(--fill);
  }
  .icon-btn {
    color: var(--accent);
  }
  .icon-btn:disabled {
    color: var(--ink-3);
  }
  output {
    min-width: 76px;
    font-size: 18px;
    text-align: center;
  }
  .none {
    color: var(--ink-2);
  }
</style>
