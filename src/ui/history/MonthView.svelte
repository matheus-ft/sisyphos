<script lang="ts">
  import type { Exercise, Id, IsoDate } from '../../model';
  import { app } from '../app.svelte';
  import { longDate } from '../format';
  import { monthGrid, monthOf, shiftMonth, WEEKDAY_INITIALS, type HistoryRow } from '../history';
  import { dayAria, dayTap, plural } from '../history-view';
  import Icon from '../kit/Icon.svelte';
  import { place } from './place.svelte';
  import SessionRow from './SessionRow.svelte';

  /**
   * History by month: a disc for a day trained, a ring for one planned, a gilded
   * dot for a record, and the month's sessions under it. The arrows or a swipe
   * turn the month; a day opens its session, or shows its several in the list.
   */
  interface Props {
    /** Every session to show, newest first. */
    rows: readonly HistoryRow[];
    today: IsoDate;
    byId: ReadonlyMap<Id, Exercise>;
    exerciseId: Id | null;
    marks: { sessions: ReadonlySet<Id>; days: ReadonlySet<IsoDate> };
    bodyweightAt: (date: IsoDate) => number | null;
  }
  let { rows, today, byId, exerciseId, marks, bodyweightAt }: Props = $props();

  const here = $derived(monthOf(today));
  const at = $derived(place.month ?? here);
  const isNow = $derived(at.year === here.year && at.month === here.month);

  const shown = $derived.by(() => {
    const key = `${at.year}-${String(at.month).padStart(2, '0')}`;
    return rows.filter((r) => r.session.date.startsWith(key));
  });
  const grid = $derived(
    monthGrid(
      at.year,
      at.month,
      shown.map((r) => r.session),
      { today, recordDays: marks.days },
    ),
  );

  const turn = (by: number) => (place.month = shiftMonth(at, by));

  let list = $state<HTMLElement | null>(null);
  let lit = $state<readonly Id[]>([]);
  let unlight: ReturnType<typeof setTimeout> | undefined;
  $effect(() => () => clearTimeout(unlight));

  function tap(day: (typeof grid.weeks)[number][number]): void {
    const does = dayTap(day);
    if (does.kind === 'open') {
      const row = shown.find((r) => r.session.id === does.id);
      if (row) app.openSession(row.session);
    } else if (does.kind === 'show') {
      lit = does.ids;
      clearTimeout(unlight);
      unlight = setTimeout(() => (lit = []), 1400);
      const first = shown.find((r) => does.ids.includes(r.session.id));
      const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
      list
        ?.querySelector(`[data-session="${first?.session.id}"]`)
        ?.scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' });
    }
  }

  // --- the swipe: the month follows the finger, and turns past a quarter of its width ---

  let days = $state<HTMLElement | null>(null);
  let x = $state(0);
  let from: { x: number; y: number } | null = null;
  let sliding = $state(false);
  /** It slid, so the click the release makes is not a tap on a day. */
  let slid = false;

  function down(event: PointerEvent): void {
    slid = false;
    if (event.pointerType !== 'mouse') from = { x: event.clientX, y: event.clientY };
  }
  function move(event: PointerEvent): void {
    if (!from) return;
    const dx = event.clientX - from.x;
    if (!sliding) {
      if (Math.abs(dx) < 10) return;
      if (Math.abs(event.clientY - from.y) > Math.abs(dx)) return void (from = null);
      sliding = slid = true;
      days?.setPointerCapture(event.pointerId);
    }
    x = dx;
  }
  function up(event: PointerEvent): void {
    if (sliding && event.type === 'pointerup' && Math.abs(x) > (days?.offsetWidth ?? 320) / 4) {
      turn(x < 0 ? 1 : -1);
    }
    from = null;
    sliding = false;
    x = 0;
  }
  function click(event: MouseEvent): void {
    if (!slid) return;
    slid = false;
    event.preventDefault();
    event.stopPropagation();
  }
</script>

<section class="card cal" aria-label="Calendar">
  <header>
    <h2 aria-live="polite">{grid.title}</h2>
    {#if !isNow}
      <button class="button-link now" onclick={() => (place.month = null)}>Today</button>
    {/if}
    <button class="icon-btn" aria-label="Previous month" onclick={() => turn(-1)}
      ><Icon name="back" size={20} stroke={2.2} /></button
    >
    <button class="icon-btn" aria-label="Next month" onclick={() => turn(1)}
      ><Icon name="chev" size={20} stroke={2.2} /></button
    >
  </header>

  <div class="heads" aria-hidden="true">
    {#each WEEKDAY_INITIALS as initial, i (i)}<span>{initial}</span>{/each}
  </div>

  <div class="window">
    <div
      bind:this={days}
      class="days"
      class:sliding
      role="group"
      aria-label={grid.title}
      style:translate="{x}px"
      onpointerdown={down}
      onpointermove={move}
      onpointerup={up}
      onpointercancel={up}
      onclickcapture={click}
    >
      {#each grid.weeks.flat() as day (day.date)}
        {#if day.inMonth}
          <button
            disabled={day.sessions.length + day.planned.length === 0}
            aria-label={dayAria(day, longDate(day.date))}
            aria-current={day.today ? 'date' : undefined}
            onclick={() => tap(day)}
          >
            <span
              class="disc"
              class:done={day.sessions.length > 0}
              class:plan={day.sessions.length === 0 && day.planned.length > 0}
              class:today={day.today}>{day.day}</span
            >
            {#if day.record}<i class="dot"></i>{/if}
          </button>
        {:else}
          <span class="out"></span>
        {/if}
      {/each}
    </div>
  </div>

  <ul class="key" aria-hidden="true">
    <li><i class="done"></i>Trained</li>
    <li><i class="plan"></i>Planned</li>
    <li><i class="dot"></i>Record</li>
  </ul>
</section>

<div bind:this={list}>
  {#if shown.length}
    <h2 class="sec">{plural(shown.length, 'session', 'sessions')}</h2>
    <ul class="group">
      {#each shown as row (row.session.id)}
        <SessionRow
          {row}
          {byId}
          {exerciseId}
          {bodyweightAt}
          record={marks.sessions.has(row.session.id)}
          lit={lit.includes(row.session.id)}
        />
      {/each}
    </ul>
  {:else}
    <p class="none meta">No sessions this month.</p>
  {/if}
</div>

<style>
  .cal {
    padding: var(--space-2) var(--space-2) var(--space-3);
  }

  header {
    display: flex;
    align-items: center;
    padding-left: var(--space-3);
  }
  header h2 {
    flex: 1;
  }
  header .icon-btn {
    color: var(--accent);
  }
  .now {
    min-height: var(--tap);
  }

  .heads,
  .days {
    display: grid;
    grid-template-columns: repeat(7, 1fr);
  }
  .heads {
    padding: 2px 0 4px;
    font-size: var(--fs-foot);
    text-align: center;
    color: var(--ink-2);
  }

  .window {
    overflow: hidden;
  }
  .days {
    touch-action: pan-y;
    transition: translate var(--dur-base) var(--ease-spring);
  }
  .sliding {
    transition: none;
  }

  .days button {
    position: relative;
    display: grid;
    place-items: center;
    height: 48px;
    font-size: var(--fs-body);
  }
  .disc {
    display: grid;
    place-items: center;
    width: 38px;
    height: 38px;
    border-radius: 50%;
  }
  .disc.today {
    color: var(--accent);
    font-weight: var(--fw-strong);
  }
  .disc.done {
    background: var(--ink);
    color: var(--ground);
    font-weight: var(--fw-strong);
  }
  .disc.done.today {
    background: var(--cta);
    color: var(--cta-ink);
  }
  .disc.plan {
    box-shadow: inset 0 0 0 var(--stroke) var(--line-strong);
  }
  .disc.plan.today {
    box-shadow: inset 0 0 0 var(--stroke-strong) var(--accent);
  }
  button:active:not(:disabled) .disc {
    opacity: 0.6;
  }

  .dot {
    width: 9px;
    height: 9px;
    border: 1.5px solid var(--surface);
    border-radius: 50%;
    background: var(--laurel-fill);
  }
  button .dot {
    position: absolute;
    top: 5px;
    left: calc(50% + 9px);
  }

  .key {
    display: flex;
    justify-content: center;
    gap: var(--space-5);
    margin: var(--space-2) 0 0;
    padding: 0;
    list-style: none;
    font-size: var(--fs-foot);
    color: var(--ink-2);
  }
  .key li {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .key .done,
  .key .plan {
    width: 10px;
    height: 10px;
    border-radius: 50%;
  }
  .key .done {
    background: var(--ink);
  }
  .key .plan {
    box-shadow: inset 0 0 0 var(--stroke) var(--line-strong);
  }

  .none {
    margin: var(--space-6) var(--gutter-text);
    text-align: center;
  }
</style>
