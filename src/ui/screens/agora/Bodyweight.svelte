<script lang="ts">
  import type { BodyweightEntry } from '../../../model';
  import EntryForm from '../../agora/EntryForm.svelte';
  import EntryRow from '../../agora/EntryRow.svelte';
  import Field from '../../agora/Field.svelte';
  import { changeRow } from '../../agora/rows';
  import WeightChart from '../../agora/WeightChart.svelte';
  import { app } from '../../app.svelte';
  import EmptyState from '../../kit/EmptyState.svelte';
  import Icon from '../../kit/Icon.svelte';
  import NavBar from '../../kit/NavBar.svelte';
  import {
    bodyweightTrend,
    BODYWEIGHT_RANGE,
    changeText,
    dayText,
    chartWeighIns,
    kgText,
    parseKg,
    weighInProblem,
    weighIns,
    type Problem,
  } from '../../lifter';
  import { showToast } from '../../overlays.svelte';

  /**
   * Agora, Bodyweight: the latest weight and where it is going, then every
   * weigh-in, newest first. Bodyweight-plus loads read these.
   */

  const today = $derived(app.today);
  /** Rows drawn at first, and added by each "Show older". */
  const PAGE = 40;
  let shown = $state(PAGE);

  const rows = $derived(weighIns(app.bodyweights));
  const latest = $derived(rows.at(0)?.entry ?? null);
  const trend = $derived(bodyweightTrend(app.bodyweights, today));
  const charted = $derived(chartWeighIns(app.bodyweights));

  let open = $state(false);
  /** The weigh-in being changed; null while adding one. */
  let editing = $state.raw<BodyweightEntry | null>(null);
  let date = $state(app.today);
  let kg = $state('');
  let problem = $state<Problem | null>(null);
  const dirty = $derived(
    editing ? kg !== kgText(editing.weight_kg) || date !== editing.date : kg.trim() !== '',
  );

  function edit(entry: BodyweightEntry | null): void {
    editing = entry;
    date = entry?.date ?? today;
    kg = entry ? kgText(entry.weight_kg) : '';
    problem = null;
    open = true;
  }

  async function save(): Promise<void> {
    if (editing && !dirty) {
      open = false;
      return;
    }
    problem = weighInProblem(date, kg, today);
    if (problem) return;
    const before = editing;
    const put: BodyweightEntry = {
      date,
      weight_kg: parseKg(kg, BODYWEIGHT_RANGE)!,
      source: 'manual',
    };
    const undo = await changeRow('bodyweight', {
      put,
      drop: before && before.date !== date ? before : null,
      replaced: app.bodyweights.find((e) => e.date === date) ?? null,
    });
    if (!undo) return;
    open = false;
    showToast({
      message: before ? 'Weigh-in changed' : 'Weigh-in saved',
      strong: `${kgText(put.weight_kg)} kg`,
      action: { label: 'Undo', run: undo },
    });
  }

  async function remove(entry: BodyweightEntry): Promise<void> {
    const undo = await changeRow('bodyweight', { put: null, drop: entry, replaced: null });
    if (!undo) return;
    open = false;
    showToast({
      message: 'Weigh-in deleted',
      strong: `${kgText(entry.weight_kg)} kg`,
      action: { label: 'Undo', run: undo },
    });
  }
</script>

<NavBar title="Bodyweight" back={{ onclick: () => app.back({ name: 'more', page: null }) }}>
  {#snippet actions()}
    <button class="icon-btn icon-btn-glass" aria-label="Add a weigh-in" onclick={() => edit(null)}
      ><Icon name="plus" /></button
    >
  {/snippet}
</NavBar>

{#if latest}
  <section class="glaze now" aria-label="Latest weigh-in">
    <div class="head">
      <p class="big">
        <span class="figure-num">{kgText(latest.weight_kg)}</span><span class="unit">kg</span>
      </p>
      <div class="about">
        <p>{latest.date === today ? 'Today' : dayText(latest.date, today)}</p>
        {#if trend}<p class="trend">{trend}</p>{/if}
      </div>
    </div>
    {#if charted.length > 0}<WeightChart entries={charted} />{/if}
  </section>

  <h2 class="sec">Weigh-ins</h2>
  <ul class="group">
    {#each rows.slice(0, shown) as { entry, change } (entry.date)}
      <EntryRow onopen={() => edit(entry)} ondelete={() => void remove(entry)}>
        <span class="grow">
          <span class="t">{dayText(entry.date, today)}</span>
          {#if change !== null}
            <span class="s">{change === 0 ? 'No change' : `${changeText(change)} kg`}</span>
          {/if}
        </span>
        <span class="kg"
          ><span class="figure-num">{kgText(entry.weight_kg)}</span><span class="unit">kg</span
          ></span
        >
      </EntryRow>
    {/each}
    {#if rows.length > shown}
      <li class="row-link">
        <button onclick={() => (shown += PAGE)}><span class="act">Show older</span></button>
      </li>
    {/if}
  </ul>
  <p class="group-foot">Tap a weigh-in to change it, swipe it to delete it.</p>
{:else}
  <EmptyState
    title="No weigh-ins yet"
    line="Add your weight now and then. Dips, pull-ups and other bodyweight lifts count it."
    action={{ label: 'Add a weigh-in', onclick: () => edit(null) }}
  />
{/if}

<EntryForm
  {open}
  title={editing ? 'Change weigh-in' : 'New weigh-in'}
  {dirty}
  {problem}
  onsubmit={save}
  onclose={() => (open = false)}
>
  <Field figure label="Weight, kg" name="kg" unit="kg" {problem}>
    {#snippet children(input)}
      <input
        {...input}
        bind:value={kg}
        inputmode="decimal"
        autocomplete="off"
        placeholder={latest ? kgText(latest.weight_kg) : '80'}
        onfocus={(event) => event.currentTarget.select()}
      />
    {/snippet}
  </Field>
  <ul class="group rows">
    <Field label="Date" name="date" {problem}>
      {#snippet children(input)}
        <input {...input} type="date" bind:value={date} max={today} />
      {/snippet}
    </Field>
  </ul>
  {#if editing}
    {@const entry = editing}
    <ul class="group rows">
      <li class="row-link">
        <button type="button" onclick={() => void remove(entry)}
          ><span class="destroy">Delete weigh-in</span></button
        >
      </li>
    </ul>
  {/if}
</EntryForm>

<style>
  .now {
    margin: var(--space-2) var(--gutter) 0;
    overflow: hidden;
    border-radius: var(--radius-lg);
  }
  .head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-1) var(--space-4);
    padding: var(--space-4) var(--space-5) var(--space-3);
  }
  .big .figure-num {
    font-size: var(--fs-stat);
    color: var(--clay);
  }
  .about {
    font-size: var(--fs-meta);
    line-height: 1.35;
    color: var(--ink-2);
  }
  .trend {
    color: var(--ink);
  }
  .unit {
    margin-left: 0.25em;
    font-size: var(--fs-meta);
    color: var(--ink-2);
  }
  .kg {
    white-space: nowrap;
  }
  .kg .figure-num {
    font-size: var(--fs-row);
  }
  .rows {
    margin-top: var(--space-4);
  }
</style>
