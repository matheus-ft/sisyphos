<script lang="ts">
  import type { Id, IsoDate, Template } from '../../model';
  import { addDays, weekStart } from '../../metrics/dates';
  import { app } from '../app.svelte';
  import { longDate } from '../format';
  import Button from '../kit/Button.svelte';
  import Segmented from '../kit/Segmented.svelte';
  import Sheet from '../kit/Sheet.svelte';
  import Switch from '../kit/Switch.svelte';
  import { showToast } from '../overlays.svelte';
  import { datesFor, noDateText, planOf, weekToPlan } from '../program';
  import { isPlanned, sessionName } from '../train';
  import CalendarSheet from '../train/CalendarSheet.svelte';

  /**
   * A week of a program put on the calendar: each day has its date already, and
   * one that has passed, or is planned already, is left out until the lifter
   * says otherwise. Only Plan makes the sessions.
   */
  interface DayPlan {
    id: Id;
    date: IsoDate | null;
    on: boolean;
  }

  let open = $state(false);
  let name = $state('');
  let days = $state.raw<readonly Template[]>([]);
  let plans = $state.raw<DayPlan[]>([]);
  let monday = $state<IsoDate>('');
  let start = '';
  /** The day whose date is being picked, by place. */
  let picking = $state<number | null>(null);

  const today = $derived(app.today);
  const thisWeek = $derived(weekStart(today));

  export function show(week: string, templates: readonly Template[]): void {
    name = week;
    days = templates;
    fill(weekToPlan(templates, app.today));
    start = JSON.stringify(plans);
    open = true;
  }

  function fill(from: IsoDate): void {
    monday = from;
    const dates = datesFor(days, from, today);
    plans = days.map((day, i) => ({
      id: day.id,
      date: dates[i],
      on: dates[i] !== null && planOf(day, app.current, today) === null,
    }));
  }

  const chosen = $derived(plans.filter((p) => p.on && p.date !== null));

  const set = (i: number, change: Partial<DayPlan>) =>
    (plans = plans.map((p, n) => (n === i ? { ...p, ...change } : p)));

  function turn(i: number, on: boolean): void {
    // A day with no date has to be given one before it can be planned.
    if (on && plans[i].date === null) picking = i;
    else set(i, { on });
  }

  /** What else is on the day chosen: sessions there already, or another day of this week. */
  function note(i: number): string | null {
    const { date, on } = plans[i];
    const planned = on ? null : planOf(days[i], app.current, today);
    if (planned) return `Already planned for ${longDate(planned.date)}`;
    if (date === null || !on) return null;
    const there = app.current
      .filter((s) => s.date === date)
      .map((s) => sessionName(s, app.library) + (isPlanned(s) ? ', planned' : ''));
    const beside = days.filter((_, n) => n !== i && plans[n].on && plans[n].date === date);
    const all = [...there, ...beside.map((d) => d.name)];
    return all.length ? `Also that day: ${all.join('; ')}` : null;
  }

  function close(): void {
    if (!open) return;
    open = false;
    if (JSON.stringify(plans) === start) return;
    showToast({
      message: 'Nothing planned',
      action: { label: 'Keep editing', run: () => (open = true) },
    });
  }

  function plan(): void {
    if (!open) return;
    open = false;
    void app.planSessions(
      plans.flatMap((p, i) =>
        p.on && p.date !== null ? [{ template: days[i], date: p.date }] : [],
      ),
    );
  }
</script>

<Sheet {open} onclose={close} label="Plan {name}">
  {#snippet action()}
    <Button variant="primary" disabled={chosen.length === 0} onclick={plan}>Plan</Button>
  {/snippet}

  <div class="which">
    <Segmented
      full
      label="Which week"
      options={[
        { value: 'this', label: 'This week' },
        { value: 'next', label: 'Next week' },
      ]}
      value={monday === thisWeek ? 'this' : 'next'}
      onchange={(which) => fill(which === 'this' ? thisWeek : addDays(thisWeek, 7))}
    />
  </div>

  <ul class="group">
    {#each plans as day, i (day.id)}
      {@const more = note(i)}
      <li class="day" class:off={!day.on}>
        <button class="pick" onclick={() => (picking = i)}>
          <span class="t">{days[i].name}</span>
          <span class="date">
            {day.date === null ? noDateText(days[i].label, monday, today) : longDate(day.date)}
          </span>
          {#if more}<span class="note">{more}</span>{/if}
        </button>
        <Switch checked={day.on} label="Plan {days[i].name}" onchange={(on) => turn(i, on)} />
      </li>
    {/each}
  </ul>
  <p class="group-foot">Tap a day to change its date.</p>
</Sheet>

<CalendarSheet
  open={picking !== null}
  onclose={() => (picking = null)}
  label="Pick a day to plan"
  sessions={app.current}
  {today}
  min={today}
  onpick={(date) => {
    if (picking !== null) set(picking, { date, on: true });
    picking = null;
  }}
/>

<style>
  .which {
    margin: 0 var(--gutter) var(--space-3);
  }
  .group > .day {
    padding: 0 var(--space-4) 0 0;
  }
  .pick {
    flex: 1;
    min-width: 0;
    min-height: 64px;
    padding: 10px 0 10px var(--space-4);
    text-align: left;
  }
  .pick:active {
    opacity: 0.6;
  }
  .date,
  .note {
    display: block;
    font-size: var(--fs-meta);
    line-height: var(--lh-snug);
  }
  .date {
    color: var(--accent);
  }
  .off .date,
  .note {
    color: var(--ink-2);
  }
  .note {
    font-size: var(--fs-foot);
  }
</style>
