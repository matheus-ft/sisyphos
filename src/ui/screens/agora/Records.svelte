<script lang="ts">
  import type { Session } from '../../../model';
  import EntryForm from '../../agora/EntryForm.svelte';
  import Field from '../../agora/Field.svelte';
  import { changeRow } from '../../agora/rows';
  import { app } from '../../app.svelte';
  import Icon from '../../kit/Icon.svelte';
  import NavBar from '../../kit/NavBar.svelte';
  import Sheet from '../../kit/Sheet.svelte';
  import { kgText, whenText, type Problem } from '../../lifter';
  import { showToast } from '../../overlays.svelte';
  import {
    cellEdit,
    cellForm,
    cellName,
    cellProblem,
    handHidden,
    recordTable,
    type CellForm,
    type TableCell,
  } from '../../recordTable';
  import { sessionName } from '../../train';

  /**
   * Agora, Records: the best weight at each rep count for the four competition
   * lifts, what the sessions set and what was entered by hand, together. A cell
   * opens to say where its record came from and to change the one by hand; an
   * empty cell goes straight to entering one.
   */

  const today = $derived(app.today);
  const table = $derived(recordTable(app.records, app.manualRecords, app.library, today));

  /** The cell opened, by its place, so what a write changes shows in it. */
  let at = $state<{ exerciseId: string; reps: number }>({ exerciseId: '', reps: 1 });
  const cell = $derived(
    table.rows[at.reps - 1].cells.find((c) => c.exerciseId === at.exerciseId) ?? null,
  );
  let reading = $state(false);
  let editing = $state(false);
  let form = $state<CellForm>({ kg: '', date: app.today });
  let start = $state<CellForm>({ kg: '', date: app.today });
  let problem = $state<Problem | null>(null);
  const dirty = $derived(form.kg !== start.kg || form.date !== start.date);

  const session = $derived(
    cell?.best?.sessionId ? (app.current.find((s) => s.id === cell.best?.sessionId) ?? null) : null,
  );

  function open(of: TableCell): void {
    at = { exerciseId: of.exerciseId, reps: of.reps };
    if (of.best) reading = true;
    else edit(of);
  }

  function edit(of: TableCell): void {
    reading = false;
    form = cellForm(of, today);
    start = cellForm(of, today);
    problem = null;
    editing = true;
  }

  async function save(): Promise<void> {
    if (!cell) return;
    if (cell.hand && !dirty) {
      editing = false;
      return;
    }
    problem = cellProblem(form, today);
    if (problem) return;
    const { put, drop } = cellEdit(cell, form);
    const had = cell.hand !== null;
    const name = cellName(cell, table.columns);
    const replaced = app.manualRecords.find(
      (r) => r.date === put!.date && r.exercise_id === put!.exercise_id && r.reps === put!.reps,
    );
    const undo = await changeRow('manualRecords', { put, drop, replaced: replaced ?? null });
    if (!undo) return;
    editing = false;
    showToast({
      message: had ? 'Record changed' : 'Record saved',
      strong: `${name}, ${kgText(put!.weight_kg)} kg`,
      action: { label: 'Undo', run: undo },
    });
  }

  async function remove(): Promise<void> {
    if (!cell?.hand) return;
    const { hand } = cell;
    const name = cellName(cell, table.columns);
    const undo = await changeRow('manualRecords', { ...cellEdit(cell, null), replaced: null });
    if (!undo) return;
    reading = editing = false;
    showToast({
      message: 'Record removed',
      strong: `${name}, ${kgText(hand.weight_kg)} kg`,
      action: { label: 'Undo', run: undo },
    });
  }

  /** The sheet closes first: still open, it would be what a quick Back closes. */
  function leaveFor(to: Session): void {
    reading = false;
    app.openSession(to);
  }

  /** What a screen reader hears for a cell. */
  function spoken(of: TableCell): string {
    const name = cellName(of, table.columns);
    if (!of.best) return `${name}, no record. Add one by hand`;
    return `${name}, ${of.best.weight} kilograms, ${of.best.date}, ${of.best.sessionId ? 'from a session' : 'added by hand'}`;
  }
</script>

<NavBar title="Records" back={{ onclick: () => app.back({ name: 'more', page: null }) }} />

<div class="card wrap">
  <table aria-label="Best weight at each rep count, in kilograms">
    <thead>
      <tr>
        <th scope="col" class="reps">Reps</th>
        {#each table.columns as column (column.exerciseId)}
          <th scope="col"><abbr title={column.name}>{column.label}</abbr></th>
        {/each}
      </tr>
    </thead>
    <tbody>
      {#each table.rows as row (row.reps)}
        <tr>
          <th scope="row" class="reps tabular">{row.reps}</th>
          {#each row.cells as c (c.exerciseId)}
            <td>
              <button aria-label={spoken(c)} aria-haspopup="dialog" onclick={() => open(c)}>
                {#if c.best}
                  <span class="figure-num">{c.best.weight}</span>
                  <span class="d" class:old={c.best.date.length > 6}
                    >{#if !c.best.sessionId}<Icon name="edit" size={11} stroke={2.2} />{/if}{c.best
                      .date}</span
                  >
                {:else}
                  <span class="none">–</span>
                {/if}
              </button>
            </td>
          {/each}
        </tr>
      {/each}
    </tbody>
  </table>
</div>
<p class="group-foot">
  Kilograms. Your sessions keep this up to date. A pencil marks a record you added by hand; tap any
  cell to see it or add one.
</p>

<Sheet
  open={reading && cell !== null}
  onclose={() => (reading = false)}
  label={cell ? cellName(cell, table.columns) : 'Record'}
>
  {#if cell?.best}
    {@const { best, hand } = cell}
    <p class="record">
      <span class="figure-num">{best.weight}</span><span class="unit">kg</span>
      <span class="figure-num times">× {cell.reps}</span>
      {#if best.rpe !== null}<span class="rpe">at RPE {best.rpe}</span>{/if}
    </p>

    <ul class="group">
      {#if session}
        <li class="row-link">
          <button onclick={() => leaveFor(session)}>
            <span class="grow">
              <span class="t">{sessionName(session, app.library)}</span>
              <span class="s">Session of {whenText(session.date, today)}</span>
            </span>
            <Icon name="chev" size="sm" />
          </button>
        </li>
      {:else}
        <li>
          <span class="grow">
            <span class="t">Added by hand</span>
            {#if best.note}<span class="s note">{best.note}</span>{/if}
          </span>
          <span class="v">{best.date}</span>
        </li>
      {/if}
      {#if hand && handHidden(cell)}
        <li>
          <span class="grow">
            <span class="t">Also added by hand</span>
            <span class="s">{whenText(hand.date, today)}</span>
          </span>
          <span class="figure-num">{kgText(hand.weight_kg)} kg</span>
        </li>
      {/if}
    </ul>

    <ul class="group acts">
      <li class="row-link">
        <button onclick={() => edit(cell)}
          ><span class="act">{hand ? 'Change the one added by hand' : 'Add one by hand'}</span
          ></button
        >
      </li>
      {#if hand}
        <li class="row-link">
          <button onclick={() => void remove()}
            ><span class="destroy">Remove the one added by hand</span></button
          >
        </li>
      {/if}
    </ul>
    {#if !hand}
      <p class="group-foot">One added by hand shows here if it is heavier.</p>
    {/if}
  {/if}
</Sheet>

<EntryForm
  open={editing}
  title={cell ? cellName(cell, table.columns) : 'Record'}
  {dirty}
  {problem}
  onsubmit={save}
  onclose={() => (editing = false)}
>
  <Field figure label="Weight, kg" name="kg" unit="kg" {problem}>
    {#snippet children(input)}
      <input
        {...input}
        bind:value={form.kg}
        inputmode="decimal"
        autocomplete="off"
        placeholder={cell?.best?.weight ?? '100'}
        onfocus={(event) => event.currentTarget.select()}
      />
    {/snippet}
  </Field>
  <ul class="group acts">
    <Field label="Date" name="date" {problem}>
      {#snippet children(input)}
        <input {...input} type="date" bind:value={form.date} max={today} />
      {/snippet}
    </Field>
  </ul>
  {#if cell?.best?.sessionId}
    <p class="group-foot">
      Your sessions have {cell.best.weight} kg here. The heavier of the two is shown.
    </p>
  {/if}
</EntryForm>

<style>
  .wrap {
    margin-top: var(--space-2);
    padding: 0;
    overflow: clip;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    table-layout: fixed;
  }
  thead th {
    height: 40px;
    font-size: var(--fs-foot);
    font-weight: var(--fw-medium);
    text-align: center;
    color: var(--ink-2);
  }
  abbr {
    text-decoration: none;
  }
  .reps {
    width: 44px;
    text-align: center;
    color: var(--ink-2);
  }
  thead .reps {
    padding-left: 6px;
  }
  tbody .reps {
    padding-left: 6px;
    font-size: var(--fs-meta);
  }
  tbody th,
  td {
    padding: 0;
    border-top: var(--hairline) solid var(--line);
  }
  td button {
    display: grid;
    align-content: center;
    justify-items: center;
    gap: 3px;
    width: 100%;
    height: 54px;
    transition: background-color var(--dur-fast);
  }
  td button:active {
    background: var(--fill);
  }
  td .figure-num {
    font-size: 18px;
  }
  .d {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    font-size: var(--fs-caption);
    line-height: 1.2;
    color: var(--ink-2);
    white-space: nowrap;
  }
  .old {
    font-size: 11px;
    letter-spacing: -0.01em;
  }
  .none {
    color: var(--ink-3);
  }

  .record {
    padding: var(--space-2) var(--gutter-text) var(--space-5);
    text-align: center;
  }
  .record .figure-num {
    font-size: 52px;
  }
  .record .times {
    margin-left: 6px;
    font-size: var(--fs-entry);
  }
  .unit {
    margin-left: 0.25em;
    font-size: var(--fs-lead);
    color: var(--ink-2);
  }
  .rpe {
    display: block;
    margin-top: 6px;
    font-size: var(--fs-meta);
    color: var(--ink-2);
  }
  .note {
    white-space: normal;
  }
  .acts {
    margin-top: var(--space-4);
  }
  .group :global(.ico-sm) {
    width: 14px;
    height: 14px;
    color: var(--ink-3);
  }
</style>
