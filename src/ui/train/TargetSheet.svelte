<script lang="ts">
  import { untrack } from 'svelte';
  import type { Exercise } from '../../model';
  import { app } from '../app.svelte';
  import Button from '../kit/Button.svelte';
  import Icon from '../kit/Icon.svelte';
  import Segmented from '../kit/Segmented.svelte';
  import Sheet from '../kit/Sheet.svelte';
  import { maxOn, rowStress, stressText } from '../ponos';
  import { plateStep } from '../prefs';
  import {
    loadModes,
    loadPreview,
    MODE_LABELS,
    readDraft,
    withMode,
    type DraftProblems,
    type LoadMode,
    type Target,
    type TargetDraft,
    type TargetMode,
  } from '../template';
  import BoundsField from './BoundsField.svelte';

  /**
   * One row of targets being edited: how many sets, for what reps and RPE, and
   * how the load is prescribed, with what a percentage comes to today. Nothing
   * is saved but by Save; the owner keeps the draft, so closing by mistake can
   * be taken back.
   */
  interface Props {
    open: boolean;
    onclose: () => void;
    name: string;
    exercise: Exercise | undefined;
    /** The target as it is saved. */
    target: Target;
    draft: TargetDraft;
    ondraft: (draft: TargetDraft) => void;
    onsave: (target: Target, sets: number) => void;
    /** What else can be done to the row, for one already in the template. */
    onmove?: (by: -1 | 1) => void;
    canMove?: { up: boolean; down: boolean };
    onremove?: () => void;
    /** To the reference maxes, when a percentage has none to be of. */
    onmaxes: () => void;
    /** The stress of the session's other sets, to say what it comes to with these. */
    others?: number;
  }
  let {
    open,
    onclose,
    name,
    exercise,
    target,
    draft,
    ondraft,
    onsave,
    onmove,
    canMove,
    onremove,
    onmaxes,
    others,
  }: Props = $props();

  const MAX_SETS = 20;

  const read = $derived(readDraft(draft, target, exercise?.base_lift ?? null));
  /** Said once a save was tried, then kept true while it is put right. */
  let tried = $state(false);
  $effect(() => {
    if (open) untrack(() => (tried = false));
  });
  const problems = $derived<DraftProblems>(tried ? (read.problems ?? {}) : {});

  const modes = $derived(
    draft.mode === 'time' || draft.mode === 'distance'
      ? []
      : loadModes(exercise, target.load.kind === 'weight' ? target.load.weight.mode : draft.mode),
  );
  const amount = $derived(draft.amounts[draft.mode] ?? { from: '', to: '', orMore: false });
  const preview = $derived(
    read.target
      ? loadPreview(read.target, {
          date: app.today,
          oneRms: app.oneRms,
          step: plateStep(app.prefs, 'kg'),
        })
      : null,
  );

  // --- what they cost, as they are typed ------------------------------------------------

  const maxOf = $derived(maxOn(app.oneRms, app.today));
  const cost = $derived(
    read.target && exercise ? rowStress(read.target, draft.sets, exercise, maxOf) : null,
  );
  const session = $derived(stressText((others ?? 0) + (cost ?? 0)));
  /** Said to a screen reader once the typing pauses, not at every key; what was there on opening is not news. */
  let said = $state('');
  let heard: string | null = null;
  $effect(() => {
    if (!open) {
      heard = null;
      said = '';
      return;
    }
    const text = cost === null ? '' : `Stress ${stressText(cost)} of the session’s ${session}`;
    heard ??= text;
    if (text === heard) return;
    const timer = setTimeout(() => (said = heard = text), 1200);
    return () => clearTimeout(timer);
  });

  const AMOUNTS: Partial<
    Record<TargetMode, { label: string; hint: string; inputmode: 'decimal' | 'text' }>
  > = {
    absolute: { label: 'Kilograms', hint: '100', inputmode: 'decimal' },
    pct_1rm: { label: 'Percent of the max', hint: '80', inputmode: 'decimal' },
    bw_plus: { label: 'Kilograms added, with a minus for help', hint: '10', inputmode: 'text' },
    time: { label: 'Time', hint: '0:45', inputmode: 'text' },
  };
  const field = $derived(AMOUNTS[draft.mode]);

  function save(): void {
    tried = true;
    if (read.target) onsave(read.target, draft.sets);
  }
  const step = (by: number) =>
    ondraft({ ...draft, sets: Math.min(MAX_SETS, Math.max(1, draft.sets + by)) });
</script>

<Sheet {open} {onclose} label="{name}, targets" title={name} full>
  {#snippet action()}<Button variant="primary" onclick={save}>Save</Button>{/snippet}

  <div class="card form">
    <div class="sets">
      <span id="sets-label">{target.is_warmup ? 'Warm-up sets' : 'Sets'}</span>
      <div class="stepper" role="group" aria-labelledby="sets-label">
        <button
          class="icon-btn"
          aria-label="Fewer sets"
          disabled={draft.sets <= 1}
          onclick={() => step(-1)}><Icon name="minus" size={22} stroke={2.4} /></button
        >
        <output class="tabular" aria-live="polite">{draft.sets}</output>
        <button
          class="icon-btn"
          aria-label="More sets"
          disabled={draft.sets >= MAX_SETS}
          onclick={() => step(1)}><Icon name="plus" size={22} stroke={2.4} /></button
        >
      </div>
    </div>

    {#if draft.mode !== 'time' && draft.mode !== 'distance'}
      <BoundsField
        label="Reps"
        inputmode="numeric"
        placeholder="5"
        value={draft.reps}
        problem={problems.reps}
        onchange={(reps) => ondraft({ ...draft, reps })}
      />
    {/if}
    <BoundsField
      label="RPE"
      placeholder="8"
      value={draft.rpe}
      problem={problems.rpe}
      onchange={(rpe) => ondraft({ ...draft, rpe })}
    />
    {#if others !== undefined}
      <!-- One line whatever it says, so that nothing moves while a figure is typed. -->
      <p class="cost">
        <span>Stress</span>
        {#if target.is_warmup}
          <span>Warm-ups are not counted</span>
        {:else}
          <span
            ><b class="tabular">{cost === null ? '–' : stressText(cost)}</b> of the session’s
            <b class="tabular">{session}</b></span
          >
        {/if}
      </p>
      <p class="visually-hidden" aria-live="polite">{said}</p>
    {/if}
  </div>

  {#if modes.length || field}
    <h3 class="sec">Load</h3>
    <div class="card form">
      {#if modes.length > 1}
        <Segmented
          full
          label="How the load is set"
          options={modes.map((value) => ({ value, label: MODE_LABELS[value] }))}
          value={draft.mode as LoadMode}
          onchange={(mode) => ondraft(withMode(draft, mode))}
        />
      {/if}
      {#if field}
        {#key draft.mode}
          <BoundsField
            label={field.label}
            placeholder={field.hint}
            inputmode={field.inputmode}
            value={amount}
            problem={problems.amount}
            onchange={(next) =>
              ondraft({ ...draft, amounts: { ...draft.amounts, [draft.mode]: next } })}
          />
        {/key}
      {:else}
        <p class="meta">The weight is chosen on the day, to reach the RPE.</p>
      {/if}
      {#if preview?.kind === 'resolved'}
        <p class="meta">
          {preview.lead} is <b class="tabular">{preview.result}</b>, {preview.note}
        </p>
      {:else if preview?.kind === 'missing'}
        <p class="meta">There is no {preview.lift} max to take a percentage of.</p>
        <button class="maxes" onclick={onmaxes}>Set one in Reference maxes</button>
      {/if}
    </div>
  {/if}

  {#if onremove}
    <ul class="group acts">
      {#if canMove?.up}
        <li class="row-link">
          <button onclick={() => onmove?.(-1)}><span class="act">Move up</span></button>
        </li>
      {/if}
      {#if canMove?.down}
        <li class="row-link">
          <button onclick={() => onmove?.(1)}><span class="act">Move down</span></button>
        </li>
      {/if}
      <li class="row-link">
        <button onclick={onremove}
          ><span class="destroy">{draft.sets > 1 ? 'Remove these sets' : 'Remove this set'}</span
          ></button
        >
      </li>
    </ul>
  {/if}
</Sheet>

<style>
  .form {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-4);
  }
  .sets {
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
  .stepper .icon-btn {
    color: var(--accent);
  }
  .stepper .icon-btn:disabled {
    color: var(--ink-3);
  }
  output {
    min-width: 40px;
    font-size: var(--fs-row);
    text-align: center;
  }
  b {
    color: var(--ink);
  }
  .cost {
    display: flex;
    justify-content: space-between;
    padding-top: var(--space-3);
    border-top: var(--hairline) solid var(--line);
    font-size: var(--fs-meta);
    white-space: nowrap;
    color: var(--ink-2);
  }
  .maxes {
    margin: -12px 0 -8px;
    color: var(--accent);
    text-align: left;
  }
  .acts {
    margin-top: var(--space-6);
  }
</style>
