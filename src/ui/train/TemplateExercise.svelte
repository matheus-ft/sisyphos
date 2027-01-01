<script lang="ts">
  import type { Exercise, Id, Template } from '../../model';
  import Icon from '../kit/Icon.svelte';
  import { longpress } from '../kit/longpress';
  import { carryRow, type Drag } from '../kit/reorder';
  import SwipeRow from '../kit/SwipeRow.svelte';
  import { openMenu } from '../overlays.svelte';
  import WeekCells, { type WeekCell } from '../program/WeekCells.svelte';
  import { measureOf } from '../session';
  import { restShown, rowFigures, targetRows, type Target, type TargetRow } from '../template';

  /**
   * One exercise of a template: its targets as rows of figures, sets that ask
   * the same on one row. A tap on a row opens it to be edited, a hold opens its
   * menu or, once the finger moves, carries it; a swipe removes it.
   */
  interface Props {
    entry: Template['exercises'][number];
    /** Missing when the template names an exercise this library does not have. */
    exercise: Exercise | undefined;
    first: boolean;
    last: boolean;
    onedit: (row: TargetRow, n: number) => void;
    onadd: () => void;
    onremoverow: (row: TargetRow) => void;
    /** One more set that asks the same. */
    onduplicaterow: (row: TargetRow) => void;
    /** One set of the row, to be given targets of its own. */
    onsplitrow: (row: TargetRow, n: number) => void;
    /** What a percentage comes to, "120 kg"; null for any other load, or without a max. */
    kilosOf: (target: Target) => string | null;
    onmoverow: (n: number, by: -1 | 1) => void;
    /** A row carried to another place; returns the row its sets are in after it. */
    onreorderrow: (from: number, to: number) => number;
    /** The finger holding this card's head has moved: takes the card up. */
    onlift: (held: HTMLElement, y: number) => Drag | null;
    onrest: () => void;
    onmove: (by: -1 | 1) => void;
    onremove: () => void;
    /** What can be done with it over the weeks of its program, if it is in one. */
    overWeeks?: { label: string; run: () => void };
    /** What it asks in each week it is in, this one among them. */
    weeks?: { cells: readonly WeekCell[]; current: Id; onturn: (template: Id) => void };
  }
  let {
    entry,
    exercise,
    first,
    last,
    onedit,
    onadd,
    onremoverow,
    onduplicaterow,
    onsplitrow,
    kilosOf,
    onmoverow,
    onreorderrow,
    onlift,
    onrest,
    onmove,
    onremove,
    overWeeks,
    weeks,
  }: Props = $props();

  const name = $derived(exercise?.name ?? entry.exercise_id);
  const timed = $derived(exercise ? measureOf(exercise) === 'time' : false);
  const rows = $derived(targetRows(entry.prescribed));
  /** A range such as 127.5–132.5 kg needs the room: every row then takes smaller figures, so the columns still line up. */
  const tight = $derived(
    rows.some((row) => {
      const f = rowFigures(row.target);
      return f.rpe.length > 6 || (f.load !== 'By RPE' && f.load.length + f.unit.length > 8);
    }),
  );
  const rest = $derived(restShown(exercise, entry.rest_s));

  function spoken(row: TargetRow): string {
    const f = rowFigures(row.target);
    const kilos = kilosOf(row.target);
    const kind = row.target.is_warmup ? 'warm-up set' : 'set';
    return [
      `${row.sets} ${kind}${row.sets === 1 ? '' : 's'}${f.reps ? ` of ${f.reps}` : ''}`,
      f.rpe ? `RPE ${f.rpe}` : '',
      f.load === 'By RPE' ? 'load by RPE' : f.load ? `${f.load} ${f.unit}`.trim() : '',
      kilos ?? '',
    ]
      .filter(Boolean)
      .join(', ');
  }

  function rowMenu(row: TargetRow, n: number, anchor: HTMLElement): void {
    openMenu(
      anchor,
      [
        [
          { label: 'Edit', icon: 'edit', onselect: () => onedit(row, n) },
          {
            label: row.sets > 1 ? 'Duplicate one' : 'Duplicate',
            icon: 'duplicate',
            onselect: () => onduplicaterow(row),
          },
          ...(row.sets > 1
            ? [
                {
                  label: 'Split one off',
                  icon: 'list' as const,
                  onselect: () => onsplitrow(row, n),
                },
              ]
            : []),
        ],
        [
          { label: 'Move up', icon: 'up', disabled: n === 0, onselect: () => onmoverow(n, -1) },
          {
            label: 'Move down',
            icon: 'downArrow',
            disabled: n === rows.length - 1,
            onselect: () => onmoverow(n, 1),
          },
        ],
        [{ label: 'Remove', icon: 'trash', danger: true, onselect: () => onremoverow(row) }],
      ],
      { title: `${name}, ${spoken(row)}` },
    );
  }

  function menu(anchor: HTMLElement): void {
    openMenu(
      anchor,
      [
        [
          ...(overWeeks
            ? [{ label: overWeeks.label, icon: 'climb' as const, onselect: overWeeks.run }]
            : []),
          { label: 'Change the rest', icon: 'timer', onselect: onrest },
        ],
        [
          { label: 'Move up', icon: 'up', disabled: first, onselect: () => onmove(-1) },
          { label: 'Move down', icon: 'downArrow', disabled: last, onselect: () => onmove(1) },
        ],
        [{ label: 'Remove exercise', icon: 'trash', danger: true, onselect: onremove }],
      ],
      { title: name },
    );
  }
</script>

<section class="card ex" class:tight aria-label={name} data-reorder>
  <header use:longpress={{ onpress: menu, drag: onlift }}>
    <div class="head">
      <h2 class="name">{name}</h2>
      <span class="line">Rest <b class="tabular">{rest}</b></span>
    </div>
    <button class="icon-btn" aria-label="More for {name}" onclick={(e) => menu(e.currentTarget)}
      ><Icon name="more" size={22} /></button
    >
  </header>

  {#if rows.length}
    <div class="columns" class:timed aria-hidden="true">
      <span>Sets</span>
      {#if !timed}<span>Reps</span>{/if}
      <span>RPE</span>
      <span>{timed ? 'Time' : 'Load'}</span>
    </div>
    {#each rows as row, n (n)}
      {@const f = rowFigures(row.target)}
      {@const kilos = kilosOf(row.target)}
      <SwipeRow
        reorder="{entry.exercise_id}, {spoken(row)}"
        actions={[
          { label: 'Remove', icon: 'trash', danger: true, onselect: () => onremoverow(row) },
        ]}
      >
        <button
          class="target"
          class:timed
          aria-label="{spoken(row)}. Edit"
          use:longpress={{
            onpress: (el) => rowMenu(row, n, el),
            drag: (el, y) => carryRow(el, y, onreorderrow),
          }}
          onclick={() => onedit(row, n)}
        >
          <span class="fig sets"
            >{row.sets}{#if row.target.is_warmup}<small>warm-up</small>{/if}</span
          >
          {#if !timed}<span class="fig">{f.reps || '–'}</span>{/if}
          <span class="fig">{f.rpe || '–'}</span>
          {#if f.load === 'By RPE'}
            <span class="feel">By RPE</span>
          {:else}
            <span class="fig" class:over={kilos}
              >{f.load || '–'}{#if f.unit}<small>{f.unit}</small>{/if}{#if kilos}<small
                  >{kilos}</small
                >{/if}</span
            >
          {/if}
          <Icon name="chev" size="sm" />
        </button>
      </SwipeRow>
    {/each}
  {/if}

  <button class="line-act" onclick={onadd}
    ><Icon name="plus" size={20} stroke={2.2} />Add sets</button
  >
  {#if weeks && weeks.cells.length > 1}
    <WeekCells weeks={weeks.cells} current={weeks.current} {name} onturn={weeks.onturn} />
  {/if}
</section>

<style>
  .ex {
    --target-columns: minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1.4fr) 24px;
    --timed-columns: minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1.4fr) 24px;
    margin-bottom: 10px;
    padding: 0 0 4px;
    overflow: hidden;
  }
  .tight {
    --target-columns: 52px minmax(0, 0.75fr) minmax(0, 1fr) minmax(0, 1.85fr) 24px;
    --timed-columns: 52px minmax(0, 1fr) minmax(0, 1.85fr) 24px;
  }
  .tight .fig {
    font-size: 17px;
  }
  header {
    display: flex;
    align-items: flex-start;
    padding-right: var(--space-4);
  }
  header .icon-btn {
    margin: 6px -10px 0 0;
    color: var(--ink-2);
  }
  .head {
    display: grid;
    flex: 1;
    gap: 3px;
    min-width: 0;
    padding: 14px var(--space-4) 10px;
  }
  .line {
    font-size: 14px;
    line-height: 1.35;
    color: var(--ink-2);
  }
  .line b {
    color: var(--ink);
  }

  .columns,
  .target {
    display: grid;
    grid-template-columns: var(--target-columns);
    align-items: center;
    padding: 0 12px;
    text-align: center;
  }
  .timed {
    grid-template-columns: var(--timed-columns);
  }
  .columns {
    font-size: var(--fs-caption);
    line-height: 22px;
    color: var(--ink-2);
  }
  .target {
    width: calc(100% - 12px);
    min-height: 52px;
    margin: 0 6px;
    padding: 0 6px;
    border-radius: 16px;
    background: var(--surface);
  }
  .target:active {
    background: var(--fill);
  }
  .target > :global(.ico) {
    justify-self: end;
    color: var(--ink-3);
  }
  .fig {
    font: var(--fw-num) var(--fs-row) / 1 var(--font-num);
    font-variant-numeric: lining-nums tabular-nums;
    white-space: nowrap;
  }
  small {
    margin-left: 3px;
    font: var(--fw-text) var(--fs-caption) / 1 var(--font-text);
    color: var(--ink-2);
  }
  .sets small,
  .over small {
    display: block;
    margin: 2px 0 0;
  }
  .feel {
    font-size: var(--fs-meta);
    color: var(--ink-2);
  }

  .line-act {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    min-height: 48px;
    padding: 0 20px;
    font-size: 16px;
    color: var(--accent);
  }
  .line-act:active {
    opacity: 0.5;
  }
</style>
