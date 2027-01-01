<script lang="ts">
  import type { CompetitionLift, OneRmEntry } from '../../../model';
  import EntryForm from '../../agora/EntryForm.svelte';
  import EntryRow from '../../agora/EntryRow.svelte';
  import Field from '../../agora/Field.svelte';
  import { changeRow } from '../../agora/rows';
  import { app } from '../../app.svelte';
  import { dateInYear } from '../../athloi';
  import Icon from '../../kit/Icon.svelte';
  import NavBar from '../../kit/NavBar.svelte';
  import Segmented from '../../kit/Segmented.svelte';
  import Tondo from '../../kit/Tondo.svelte';
  import {
    bestSingle,
    kgText,
    LIFTS,
    MAX_RANGE,
    maxProblem,
    maxViews,
    parseKg,
    stanceText,
    whenText,
    type Problem,
  } from '../../lifter';
  import { LIFT_NAMES, meetBestLine } from '../../meets';
  import { showToast } from '../../overlays.svelte';

  /**
   * Agora, Reference maxes: the one in force for each competition lift, which
   * percentages are worked out from and which only the lifter sets. Under them
   * the three numbers a reference max is not (the best recent e1RM, the
   * heaviest single in training and at a meet), and the maxes that came before.
   */

  const today = $derived(app.today);
  const OPTIONS = LIFTS.map((lift) => ({ value: lift, label: LIFT_NAMES[lift] }));

  const views = $derived(maxViews(app.oneRms, app.current, app.library, app.bodyweights, today));
  const beside = $derived(
    views.map((view) => {
      const single = bestSingle(view.lift, app.records, app.library);
      const meet = meetBestLine(view.lift, app.meets, app.library);
      return {
        lift: view.lift,
        cells: [
          {
            key: 'estimate',
            best: view.estimate && { ...view.estimate, exercise: null, meet: null },
          },
          { key: 'single', best: single },
          { key: 'meet', best: meet },
        ],
      };
    }),
  );
  const compared = $derived(beside.some((row) => row.cells.some((c) => c.best !== null)));

  let picked = $state<CompetitionLift>('squat');
  const history = $derived(views.find((v) => v.lift === picked)?.history ?? []);

  let open = $state(false);
  let lift = $state<CompetitionLift>('squat');
  /** The entry being changed; null while setting a new one. */
  let editing = $state.raw<OneRmEntry | null>(null);
  let kg = $state('');
  let date = $state(app.today);
  let note = $state('');
  /** What the form opened with, to tell whether anything was typed. */
  let start = $state('');
  let problem = $state<Problem | null>(null);
  const dirty = $derived([kg, date, note].join('\n') !== start);
  const suggestion = $derived(views.find((v) => v.lift === lift)?.suggestion ?? null);

  /** A new max starts from the one in force, today: most differ from it by a plate or two. */
  function edit(of: CompetitionLift, entry: OneRmEntry | null): void {
    const from = entry ?? views.find((v) => v.lift === of)?.inForce ?? null;
    lift = of;
    editing = entry;
    kg = from ? kgText(from.weight_kg) : '';
    date = entry?.date ?? today;
    note = entry?.note ?? '';
    start = [kg, date, note].join('\n');
    problem = null;
    open = true;
  }

  async function save(): Promise<void> {
    if (editing && !dirty) {
      open = false;
      return;
    }
    problem = maxProblem(date, kg, today);
    if (problem) return;
    const before = editing;
    const put: OneRmEntry = {
      date,
      lift,
      weight_kg: parseKg(kg, MAX_RANGE)!,
      note: note.trim() === '' ? null : note.trim(),
    };
    const undo = await changeRow('oneRm', {
      put,
      drop: before && before.date !== date ? before : null,
      replaced: app.oneRms.find((e) => e.date === date && e.lift === lift) ?? null,
    });
    if (!undo) return;
    open = false;
    picked = put.lift;
    showToast({
      message: `${LIFT_NAMES[put.lift]} max ${before ? 'changed' : 'saved'}`,
      strong: `${kgText(put.weight_kg)} kg`,
      action: { label: 'Undo', run: undo },
    });
  }

  async function remove(entry: OneRmEntry): Promise<void> {
    const undo = await changeRow('oneRm', { put: null, drop: entry, replaced: null });
    if (!undo) return;
    open = false;
    showToast({
      message: `${LIFT_NAMES[entry.lift]} max deleted`,
      strong: `${kgText(entry.weight_kg)} kg`,
      action: { label: 'Undo', run: undo },
    });
  }
</script>

<NavBar title="Reference maxes" back={{ onclick: () => app.back({ name: 'more', page: null }) }} />

<ul class="group top" aria-label="In force now">
  {#each views as view (view.lift)}
    <li class="row-link">
      <button
        aria-haspopup="dialog"
        aria-label="{LIFT_NAMES[view.lift]}, {view.inForce
          ? `${kgText(view.inForce.weight_kg)} kilograms, set ${whenText(view.inForce.date, today)}`
          : 'not set'}{view.estimate
          ? `, estimated ${view.estimate.kg} lately`
          : ''}. Set a new max"
        onclick={() => edit(view.lift, null)}
      >
        <Tondo figure={view.lift} size={60} />
        <span class="grow">
          <span class="name lift">{LIFT_NAMES[view.lift]}</span>
          <span class="s"
            >{view.inForce
              ? `Set ${whenText(view.inForce.date, today)}${view.inForce.note ? `, ${view.inForce.note}` : ''}`
              : 'Not set yet'}</span
          >
          {#if view.estimate}<span class="s">Estimated {view.estimate.kg}</span>{/if}
        </span>
        {#if view.inForce}
          <span class="kg"
            ><span class="figure-num big">{kgText(view.inForce.weight_kg)}</span><span class="unit"
              >kg</span
            ></span
          >
        {:else}
          <span class="act">Set</span>
        {/if}
        <Icon name="chev" size="sm" />
      </button>
    </li>
  {/each}
</ul>
<p class="group-foot">
  Loads written as a percentage are worked out from these. They change only when you change them.
</p>

{#if compared}
  <h2 class="sec">To compare with</h2>
  <div class="card compare">
    <table>
      <thead>
        <tr>
          <td></td>
          <th scope="col">Estimated</th>
          <th scope="col">Best single</th>
          <th scope="col">At a meet</th>
        </tr>
      </thead>
      <tbody>
        {#each beside as row (row.lift)}
          <tr>
            <th scope="row">{LIFT_NAMES[row.lift]}</th>
            {#each row.cells as { key, best } (key)}
              <td>
                {#if best}
                  <span class="figure-num">{kgText(best.kg)}</span>
                  {#if best.exercise}<span class="sub">{stanceText(best.exercise)}</span>{/if}
                  <span class="sub">{dateInYear(best.date, today)}</span>
                  {#if best.meet}<span class="sub meet">{best.meet}</span>{/if}
                {:else}
                  <span class="none">–</span>
                {/if}
              </td>
            {/each}
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
  <p class="group-foot">
    Kilograms. Estimated is your best e1RM of the last 8 weeks; best single is from training.
  </p>
{/if}

{#if app.oneRms.length > 0}
  <h2 class="sec">History</h2>
  <div class="lifts">
    <Segmented
      full
      label="Lift"
      options={OPTIONS}
      value={picked}
      onchange={(value) => (picked = value)}
    />
  </div>
  {#if history.length > 0}
    <ul class="group" aria-label="{LIFT_NAMES[picked]} maxes">
      {#each history as entry (entry.date)}
        <EntryRow onopen={() => edit(entry.lift, entry)} ondelete={() => void remove(entry)}>
          <span class="grow">
            <span class="t">{whenText(entry.date, today)}</span>
            {#if entry.note}<span class="s">{entry.note}</span>{/if}
          </span>
          <span class="kg"
            ><span class="figure-num">{kgText(entry.weight_kg)}</span><span class="unit">kg</span
            ></span
          >
        </EntryRow>
      {/each}
    </ul>
    <p class="group-foot">Tap a max to change it, swipe it to delete it.</p>
  {:else}
    <p class="group-foot">No {picked} max yet.</p>
  {/if}
{/if}

<EntryForm
  {open}
  title="{editing ? 'Change' : 'New'} {lift} max"
  {dirty}
  {problem}
  onsubmit={save}
  onclose={() => (open = false)}
>
  <Field figure label="Max, kg" name="kg" unit="kg" {problem}>
    {#snippet children(input)}
      <input
        {...input}
        bind:value={kg}
        inputmode="decimal"
        autocomplete="off"
        placeholder="150"
        onfocus={(event) => event.currentTarget.select()}
      />
    {/snippet}
  </Field>
  {#if suggestion && !editing}
    <div class="offer">
      <button type="button" class="chip" onclick={() => (kg = kgText(suggestion.kg))}
        >Use {suggestion.kg}, estimated {whenText(suggestion.date, today)}</button
      >
    </div>
  {/if}
  <ul class="group rows">
    <Field label="Date" name="date" {problem}>
      {#snippet children(input)}
        <input {...input} type="date" bind:value={date} max={today} />
      {/snippet}
    </Field>
    <Field label="Note" name="note" {problem}>
      {#snippet children(input)}
        <input {...input} bind:value={note} autocomplete="off" placeholder="Test day" />
      {/snippet}
    </Field>
  </ul>
  {#if editing}
    {@const entry = editing}
    <ul class="group rows">
      <li class="row-link">
        <button type="button" onclick={() => void remove(entry)}
          ><span class="destroy">Delete max</span></button
        >
      </li>
    </ul>
  {/if}
</EntryForm>

<style>
  .top {
    margin-top: var(--space-2);
  }
  .top button {
    min-height: 68px;
  }
  .lift {
    display: block;
    margin-bottom: 2px;
    font-size: var(--fs-lead);
  }
  .top .s {
    white-space: normal;
  }
  .top :global(.ico) {
    width: 14px;
    height: 14px;
    color: var(--ink-3);
  }
  .kg {
    white-space: nowrap;
  }
  .kg .figure-num {
    font-size: var(--fs-row);
  }
  .kg .big {
    font-size: 28px;
  }
  .unit {
    margin-left: 0.25em;
    font-size: var(--fs-meta);
    color: var(--ink-2);
  }

  .compare {
    padding: var(--space-2) var(--space-4) var(--space-1);
  }
  table {
    width: 100%;
    border-collapse: collapse;
    table-layout: fixed;
  }
  /* What the words of the first three need; the last has a meet's name to fit. */
  thead > tr > *:first-child {
    width: 68px;
  }
  thead th:nth-child(2) {
    width: 66px;
  }
  thead th:nth-child(3) {
    width: 76px;
  }
  thead th {
    padding: 6px 0 4px;
    font-size: var(--fs-foot);
    font-weight: var(--fw-text);
    text-align: right;
    color: var(--ink-2);
  }
  tbody th {
    padding: 11px 0;
    font-weight: var(--fw-text);
    text-align: left;
  }
  tbody td {
    padding: 11px 0;
    text-align: right;
  }
  tbody th,
  tbody td {
    border-top: var(--hairline) solid var(--line);
    vertical-align: top;
  }
  tbody .figure-num {
    font-size: 18px;
  }
  .sub {
    display: block;
    margin-top: 2px;
    font-size: var(--fs-caption);
    line-height: 1.25;
    color: var(--ink-2);
  }
  /* A long name would stretch the row: three lines say which meet it was. */
  .meet {
    display: -webkit-box;
    overflow: hidden;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 3;
    line-clamp: 3;
    overflow-wrap: break-word;
  }
  .none {
    color: var(--ink-2);
  }
  /* An iPhone SE, or Display Zoom: two weights must not meet and read as one. */
  @media (max-width: 359px) {
    .compare {
      padding-inline: var(--space-3);
    }
    thead > tr > *:first-child {
      width: 60px;
    }
    thead th:nth-child(2) {
      width: 58px;
    }
    thead th:nth-child(3) {
      width: 66px;
    }
    tbody .figure-num {
      font-size: var(--fs-row);
    }
  }

  .lifts {
    margin: 0 var(--gutter) var(--space-3);
  }
  .offer {
    display: flex;
    justify-content: center;
    margin-top: var(--space-3);
  }
  .rows {
    margin-top: var(--space-4);
  }
</style>
