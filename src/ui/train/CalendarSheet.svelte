<script lang="ts">
  import { fly } from 'svelte/transition';
  import type { IsoDate, Session } from '../../model';
  import { longDate } from '../format';
  import {
    canShiftMonth,
    inRange,
    monthGrid,
    monthOf,
    shiftMonth,
    WEEKDAY_INITIALS,
  } from '../history';
  import { dayAria } from '../history-view';
  import Icon from '../kit/Icon.svelte';
  import { durationOf } from '../kit/motion';
  import Sheet from '../kit/Sheet.svelte';
  import DayDisc from './DayDisc.svelte';

  /**
   * A month to pick a day from, in a sheet: the app's own date picker, with
   * the sessions on it. Days outside `min` and `max` cannot be picked, and the
   * months stop at the one holding the last that can. A swipe turns the month
   * as the arrows do. Picking only reports the day; the owner closes the sheet.
   */
  interface Props {
    open: boolean;
    onclose: () => void;
    /** The sheet's name and title: "Pick a day to plan". */
    label: string;
    sessions: readonly Session[];
    today: IsoDate;
    min?: IsoDate;
    max?: IsoDate;
    /** The day, and its cell, for a menu to open beside. */
    onpick: (date: IsoDate, cell: HTMLElement) => void;
  }
  let { open, onclose, label, sessions, today, min, max, onpick }: Props = $props();

  // svelte-ignore state_referenced_locally
  let at = $state(monthOf(today));
  /** Which way the month last turned, so the new one comes in from there. */
  let way = $state(0);
  // Each time it opens, on the month of today.
  $effect(() => {
    if (!open) return;
    at = monthOf(today);
    way = 0;
  });

  const range = $derived({ min, max });
  const grid = $derived(monthGrid(at.year, at.month, sessions, { today }));
  const away = $derived.by(() => {
    const now = monthOf(today);
    return (now.year - at.year) * 12 + now.month - at.month;
  });

  function turn(by: number): void {
    if (by === 0 || !canShiftMonth(at, by, range)) return;
    way = Math.sign(by);
    at = shiftMonth(at, by);
  }

  /** Sideways past this is a swipe; less is a tap. */
  const SWIPE = 44;
  let from: { x: number; y: number } | null = null;
  let swiped = false;
  function down(event: PointerEvent): void {
    swiped = false;
    from = { x: event.clientX, y: event.clientY };
  }
  function up(event: PointerEvent): void {
    if (!from) return;
    const [dx, dy] = [event.clientX - from.x, event.clientY - from.y];
    from = null;
    if (Math.abs(dx) < SWIPE || Math.abs(dx) < Math.abs(dy)) return;
    swiped = true;
    turn(dx < 0 ? 1 : -1);
  }
  /** The release of a swipe is not a tap on the day under it. */
  function click(event: MouseEvent): void {
    if (!swiped) return;
    swiped = false;
    event.preventDefault();
    event.stopPropagation();
  }
</script>

<Sheet {open} {onclose} {label}>
  <header>
    <h3 aria-live="polite">{grid.title}</h3>
    {#if away !== 0 && inRange(today, range)}
      <button class="today" onclick={() => turn(away)}>Today</button>
    {/if}
    <button
      class="icon-btn"
      aria-label="Previous month"
      disabled={!canShiftMonth(at, -1, range)}
      onclick={() => turn(-1)}><Icon name="back" size={22} stroke={2.2} /></button
    >
    <button
      class="icon-btn"
      aria-label="Next month"
      disabled={!canShiftMonth(at, 1, range)}
      onclick={() => turn(1)}><Icon name="chev" size={22} stroke={2.2} /></button
    >
  </header>

  <div class="row heads" aria-hidden="true">
    {#each WEEKDAY_INITIALS as w, i (i)}<span>{w}</span>{/each}
  </div>

  <!-- A swipe is a short cut for the arrows above. -->
  <div
    class="month"
    role="group"
    aria-label={grid.title}
    onpointerdown={down}
    onpointerup={up}
    onpointercancel={() => (from = null)}
    onclickcapture={click}
  >
    {#key grid.title}
      <div class="row days" in:fly={{ x: way * 44, duration: durationOf('--dur-base') }}>
        {#each grid.weeks.flat() as day (day.date)}
          {#if day.inMonth}
            <button
              data-date={day.date}
              disabled={!inRange(day.date, range)}
              aria-label={dayAria(day, longDate(day.date))}
              aria-current={day.today ? 'date' : undefined}
              onclick={(e) => onpick(day.date, e.currentTarget)}><DayDisc {day} /></button
            >
          {:else}
            <span></span>
          {/if}
        {/each}
      </div>
    {/key}
  </div>

  <p class="legend meta" aria-hidden="true">
    <span><i class="done"></i>Done</span><span><i class="planned"></i>Planned</span>
  </p>
</Sheet>

<style>
  header {
    display: flex;
    align-items: center;
    padding: 0 10px 0 var(--gutter-text);
  }
  h3 {
    flex: 1;
  }
  .today {
    padding: 0 var(--space-3);
    color: var(--accent);
  }
  header .icon-btn {
    color: var(--accent);
  }
  /* Hidden, not removed, so the other arrow stays under the thumb at the last month. */
  header .icon-btn:disabled {
    visibility: hidden;
  }

  .row {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    padding: 0 10px;
  }
  .heads {
    font-size: var(--fs-caption);
    line-height: 24px;
    text-align: center;
    color: var(--ink-2);
  }
  /* Six weeks tall whatever the month, or the arrows would move from one to the next. */
  .month {
    min-height: calc(6 * 46px);
    overflow: hidden;
    touch-action: pan-y;
  }
  .days {
    --surface: var(--raised);
    grid-auto-rows: 46px;
  }
  .days button {
    display: grid;
    place-items: center;
    border-radius: 50%;
  }
  .days button:active:not(:disabled) {
    background: var(--fill);
  }
  .days button:disabled {
    opacity: 0.36;
  }

  .legend {
    display: flex;
    justify-content: center;
    gap: var(--space-5);
    margin-top: var(--space-2);
    font-size: var(--fs-foot);
  }
  .legend span {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  i {
    width: 11px;
    height: 11px;
    border-radius: 50%;
  }
  i.done {
    background: var(--ink);
  }
  i.planned {
    box-shadow: inset 0 0 0 var(--stroke) var(--line-strong);
  }
</style>
