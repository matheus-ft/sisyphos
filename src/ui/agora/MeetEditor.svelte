<script lang="ts">
  import type { Exercise } from '../../model';
  import Icon from '../kit/Icon.svelte';
  import { LIFTS, type Problem } from '../lifter';
  import {
    EQUIPMENT_SUGGESTIONS,
    hasAttempts,
    isLiftable,
    LIFT_NAMES,
    meetExercises,
    rowExercise,
    withRowExercise,
    type MeetForm,
  } from '../meets';
  import EntryForm from './EntryForm.svelte';
  import Field from './Field.svelte';

  /**
   * One meet, entered or changed, in a sheet: when and where, then the attempts
   * once its day has come (a card for each lift), then the rest of what is
   * known. An attempt is a weight, left empty when it was not taken, and
   * whether the judges passed it. A lift with more than one competition
   * exercise says which it was, so sumo and conventional stay apart.
   */
  interface Props {
    open: boolean;
    form: MeetForm;
    library: readonly Exercise[];
    today: string;
    dirty: boolean;
    problem: Problem | null;
    isNew: boolean;
    onsubmit: () => Promise<void>;
    onclose: () => void;
    ondelete: () => void;
  }
  let {
    open = $bindable(),
    form = $bindable(),
    library,
    today,
    dirty,
    problem,
    isNew,
    onsubmit,
    onclose,
    ondelete,
  }: Props = $props();

  const uid = $props.id();
  const lifted = $derived(isLiftable(form, today));
</script>

<EntryForm {open} full title={isNew ? 'New meet' : 'Meet'} {dirty} {problem} {onsubmit} {onclose}>
  <ul class="group">
    <Field label="Name" name="name" {problem}>
      {#snippet children(input)}
        <input {...input} bind:value={form.name} autocomplete="off" placeholder="Nationals" />
      {/snippet}
    </Field>
    <Field label="Date" name="date" {problem}>
      {#snippet children(input)}
        <input {...input} type="date" bind:value={form.date} />
      {/snippet}
    </Field>
    <Field label="Location" name="location" {problem}>
      {#snippet children(input)}
        <input {...input} bind:value={form.location} autocomplete="off" placeholder="Lisbon" />
      {/snippet}
    </Field>
  </ul>

  {#if lifted || hasAttempts(form)}
    <h3 class="sec">Attempts <span class="meta">kg</span></h3>
    <div class="lifts">
      {#each LIFTS as lift (lift)}
        {@const options = meetExercises(library, lift)}
        {@const wrong = problem?.field.startsWith(`${lift}-`) ? problem : null}
        <div class="lift" role="group" aria-label={LIFT_NAMES[lift]}>
          <div class="head">
            <span class="name">{LIFT_NAMES[lift]}</span>
            {#if options.length > 1}
              <span class="which">
                <select
                  aria-label={LIFT_NAMES[lift]}
                  value={rowExercise(form, lift)}
                  onchange={(event) =>
                    (form = withRowExercise(form, lift, event.currentTarget.value))}
                >
                  {#each options as exercise (exercise.id)}
                    <option value={exercise.id}>{exercise.name}</option>
                  {/each}
                </select>
                <Icon name="down" size={13} stroke={2.4} />
              </span>
            {/if}
          </div>
          <div class="slots">
            {#each form.lifts[lift] as attempt, i (i)}
              <div class="slot">
                <input
                  class="figure-num"
                  bind:value={attempt.kg}
                  inputmode="decimal"
                  autocomplete="off"
                  aria-label="{LIFT_NAMES[lift]} attempt {i + 1}, kg"
                  aria-invalid={wrong?.field === `${lift}-${i + 1}` ? 'true' : undefined}
                  aria-describedby={wrong ? `${uid}-${lift}` : undefined}
                  placeholder="–"
                />
                <button
                  type="button"
                  class:missed={!attempt.good}
                  role="switch"
                  aria-checked={attempt.good}
                  aria-label="{LIFT_NAMES[lift]} attempt {i + 1} good"
                  disabled={attempt.kg.trim() === ''}
                  onclick={() => (attempt.good = !attempt.good)}
                >
                  <Icon name={attempt.good ? 'check' : 'close'} size={15} stroke={2.6} />
                  {attempt.good ? 'Good' : 'Missed'}
                </button>
              </div>
            {/each}
          </div>
          {#if wrong}<p class="problem" id="{uid}-{lift}" role="alert">{wrong.text}</p>{/if}
        </div>
      {/each}
    </div>
    <p class="group-foot">
      Leave an attempt empty if you did not take it. Tap Good to mark it missed.
    </p>
  {:else}
    <p class="group-foot">Come back on the day to enter your attempts.</p>
  {/if}

  <h3 class="sec">Details</h3>
  <ul class="group">
    <Field label="Federation" name="federation" {problem}>
      {#snippet children(input)}
        <input {...input} bind:value={form.federation} autocomplete="off" placeholder="IPF" />
      {/snippet}
    </Field>
    <Field label="Weight class" name="class" {problem}>
      {#snippet children(input)}
        <input {...input} bind:value={form.weightClass} autocomplete="off" placeholder="83 kg" />
      {/snippet}
    </Field>
    <Field label="Equipment" name="equipment" {problem}>
      {#snippet children(input)}
        <input
          {...input}
          bind:value={form.equipment}
          list="{uid}-equipment"
          autocomplete="off"
          autocapitalize="off"
          placeholder="raw"
        />
        <datalist id="{uid}-equipment">
          {#each EQUIPMENT_SUGGESTIONS as option (option)}<option value={option}></option>{/each}
        </datalist>
      {/snippet}
    </Field>
    {#if lifted || form.bodyweight.trim() !== ''}
      <Field label="Bodyweight, kg" name="bodyweight" {problem}>
        {#snippet children(input)}
          <input
            {...input}
            bind:value={form.bodyweight}
            inputmode="decimal"
            autocomplete="off"
            placeholder="82.6"
          />
        {/snippet}
      </Field>
    {/if}
    {#if lifted || form.placing.trim() !== ''}
      <Field label="Placing" name="placing" {problem}>
        {#snippet children(input)}
          <input
            {...input}
            bind:value={form.placing}
            inputmode="numeric"
            autocomplete="off"
            placeholder="1"
          />
        {/snippet}
      </Field>
    {/if}
  </ul>

  <h3 class="sec">Notes</h3>
  <div class="card notes">
    <textarea
      bind:value={form.notes}
      rows="3"
      aria-label="Notes"
      autocapitalize="sentences"
      placeholder="How it went, what to do next time"></textarea>
  </div>

  {#if !isNew}
    <ul class="group gone">
      <li class="row-link">
        <button type="button" onclick={ondelete}><span class="destroy">Delete meet</span></button>
      </li>
    </ul>
  {/if}
</EntryForm>

<style>
  .lifts {
    display: grid;
    gap: 10px;
    margin: 0 var(--gutter);
  }
  .lift {
    padding: 6px var(--space-3) var(--space-3);
    border-radius: var(--radius-lg);
    background: var(--surface);
  }
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    min-height: var(--tap);
    padding: 0 4px;
  }
  .head .name {
    font-size: 18px;
  }
  .which {
    display: flex;
    align-items: center;
    min-width: 0;
    color: var(--accent);
  }
  select {
    min-width: 0;
    padding: 0 6px;
    background: none;
    font-size: 16px;
    text-align: right;
    text-align-last: right;
  }
  .slots {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--space-2);
  }
  .slot {
    border-radius: var(--radius-md);
    background: var(--fill);
  }
  .slot input {
    width: 100%;
    height: 50px;
    padding: 6px 4px 0;
    border-radius: var(--radius-md);
    background: none;
    font-size: 22px;
    text-align: center;
  }
  .slot button {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    width: 100%;
    font-size: var(--fs-meta);
    font-weight: var(--fw-medium);
    color: var(--success);
  }
  .slot .missed {
    color: var(--danger);
  }
  .slot button:disabled {
    visibility: hidden;
  }
  .lift .problem {
    padding: var(--space-2) 4px 0;
    font-size: var(--fs-meta);
    line-height: var(--lh-snug);
  }

  .notes {
    padding: 4px;
  }
  .notes textarea {
    min-height: 92px;
    padding: 10px 12px;
    border-radius: 20px;
    background: none;
    field-sizing: content;
  }
  .notes textarea:focus {
    box-shadow: none;
  }
  .gone {
    margin-top: var(--space-6);
  }
</style>
