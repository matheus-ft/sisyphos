<script lang="ts">
  import type { Id, IsoDate, Session, Template } from '../../model';
  import { app } from '../app.svelte';
  import { formatMinutes, longDate, programLabel, sessionMinutes } from '../format';
  import type { CalendarDay } from '../history';
  import Button from '../kit/Button.svelte';
  import EmptyState from '../kit/EmptyState.svelte';
  import Icon from '../kit/Icon.svelte';
  import { longpress } from '../kit/longpress';
  import NavBar from '../kit/NavBar.svelte';
  import { live } from '../live.svelte';
  import { openMenu, showToast, type MenuItem } from '../overlays.svelte';
  import { isLive, setDate } from '../session';
  import { climb } from '../session/flow';
  import { setsSummary } from '../template';
  import {
    isPlanned,
    lastFinished,
    lastSessionLine,
    nextPlan,
    planDay,
    plansOf,
    sessionName,
    toldApart,
    weekDays,
  } from '../train';
  import CalendarSheet from '../train/CalendarSheet.svelte';
  import HeroCard from '../train/HeroCard.svelte';
  import StartSheet from '../train/StartSheet.svelte';
  import TemplateFolders from '../train/TemplateFolders.svelte';
  import WeekStrip from '../train/WeekStrip.svelte';

  /**
   * Askēsis, the Train tab: what to do now. One card with the session under
   * way, else the next one planned, else the hill waiting; then the other
   * plans, the week, and the templates.
   */

  // The app's clock, so the day turns at midnight on a phone left open.
  const today = $derived(app.today);
  const plans = $derived(plansOf(app.current, today));
  const running = $derived(app.running);
  const plan = $derived(running ? null : nextPlan(plans));
  const last = $derived(lastFinished(app.current));

  /** A sync can bring a second session under way: it is shown, never hidden behind the first. */
  const alsoRunning = $derived(
    app.current.filter((s) => s.started_at !== null && s.ended_at === null && s.id !== running?.id),
  );
  const otherPlans = $derived(
    [...plans.today, ...plans.thisWeek, ...plans.ahead, ...plans.overdue].filter(
      (s) => s.id !== plan?.id,
    ),
  );
  const week = $derived(weekDays(app.current, today));
  const byId = $derived(new Map(app.library.map((e) => [e.id, e.name])));
  const name = (s: Session): string => sessionName(s, app.library);

  /** Says where a session under way stands. One logged afterwards has a day, not a clock. */
  function standing(session: Session): { label: string; value: string }[] {
    const tally = climb(session, app.sessions);
    const minutes = sessionMinutes(session, Math.max(live.now, app.now.getTime()));
    return [
      isLive(session) && minutes !== null
        ? { label: 'Elapsed', value: formatMinutes(minutes) }
        : { label: 'Day', value: longDate(session.date) },
      { label: 'Sets', value: `${tally.done} of ${tally.of}` },
    ];
  }

  const asked = (session: Session) =>
    session.exercises.map((e) => ({
      label: byId.get(e.exercise_id) ?? e.exercise_id,
      value: setsSummary(e.prescribed) || setsSummary(planned(e.performed)),
    }));
  /** An exercise added to a plan by hand has sets and no targets: they count all the same. */
  const planned = (sets: Session['exercises'][number]['performed']) =>
    sets.map((s) => ({
      reps: s.reps === null ? null : ([s.reps, s.reps] as [number, number]),
      load:
        s.load?.kind === 'time'
          ? { kind: 'time' as const, seconds: [s.load.seconds, s.load.seconds] as [number, number] }
          : { kind: 'weight' as const, weight: { mode: 'rpe_driven' as const } },
      is_warmup: s.is_warmup,
    }));

  // --- starting, planning and logging ---------------------------------------------------

  /** The calendar: to look at, or asking for a day to plan, to log or to move a plan to. */
  let calendar = $state<'look' | 'plan' | 'log' | 'move' | null>(null);
  let moving = $state<Id | null>(null);
  /** What a session begins from, being asked: one to start now, or to plan on a day. */
  let choosing = $state<{ date: IsoDate | null } | null>(null);
  /** Kept while the sheet goes down, so its title does not change on the way. */
  let choosingLabel = $state('');

  function choose(date: IsoDate | null): void {
    calendar = null;
    if (app.templates.length === 0) return begin(null, date);
    choosingLabel = date ? `Plan ${longDate(date)}` : 'Start a session';
    choosing = { date };
  }
  function begin(from: Template | null, date: IsoDate | null): void {
    choosing = null;
    void app.create(from, date ? { planned: true, date } : {});
  }
  function log(date: IsoDate): void {
    calendar = null;
    void app.create(null, { date });
  }
  function open(session: Session): void {
    calendar = null;
    app.openSession(session);
  }

  function add(anchor: HTMLElement): void {
    openMenu(anchor, [
      [
        {
          label: 'Start an empty session',
          icon: 'play',
          onselect: () => void app.create(null),
        },
        { label: 'Plan a session', icon: 'calendar', onselect: () => (calendar = 'plan') },
        { label: 'Log a past session', icon: 'clock', onselect: () => (calendar = 'log') },
      ],
      [{ label: 'New template', icon: 'list', onselect: () => void app.createTemplate() }],
    ]);
  }

  /** A day tapped, in the week or the month: opens what is on it, or offers to put something there. */
  function pickDay(date: IsoDate, cell: HTMLElement): void {
    const there = app.current.filter((s) => s.date === date);
    if (there.length === 1) return open(there[0]);
    if (there.length > 1) {
      const labels = toldApart(there.map((s) => (isPlanned(s) ? `${name(s)}, planned` : name(s))));
      openMenu(
        cell,
        [
          there.map((s, i): MenuItem => ({
            label: labels[i],
            icon: isPlanned(s) ? 'calendar' : 'barbell',
            onselect: () => open(s),
          })),
        ],
        { title: longDate(date) },
      );
      return;
    }
    const items: MenuItem[] = [];
    if (date >= today) {
      items.push({ label: 'Plan a session', icon: 'calendar', onselect: () => choose(date) });
    }
    if (date <= today) {
      items.push({ label: 'Log a session', icon: 'edit', onselect: () => log(date) });
    }
    openMenu(cell, [items], { title: longDate(date) });
  }

  function picked(date: IsoDate, cell: HTMLElement): void {
    if (calendar === 'look') pickDay(date, cell);
    else if (calendar === 'plan') choose(date);
    else if (calendar === 'log') log(date);
    else if (calendar === 'move') void move(date);
  }

  // --- a plan's menu --------------------------------------------------------------------

  function planMenu(session: Session, anchor: HTMLElement): void {
    openMenu(
      anchor,
      [
        [
          { label: 'Open', icon: 'list', onselect: () => open(session) },
          ...(running || session.id === plan?.id
            ? []
            : [
                {
                  label: 'Start now',
                  icon: 'play' as const,
                  onselect: () => void app.startPlanned(session),
                },
              ]),
          {
            label: 'Change the day',
            icon: 'calendar',
            onselect: () => {
              moving = session.id;
              calendar = 'move';
            },
          },
        ],
        [
          {
            label: 'Discard plan',
            icon: 'trash',
            danger: true,
            onselect: () => void app.removeSession(session),
          },
        ],
      ],
      { title: `${name(session)}, ${planDay(session.date, today).toLowerCase()}` },
    );
  }

  async function move(date: IsoDate): Promise<void> {
    calendar = null;
    const session = app.current.find((s) => s.id === moving);
    if (!session || session.date === date) return;
    if (!(await app.save(setDate(session, date)))) return;
    showToast({
      message: 'Moved to',
      strong: longDate(date),
      action: {
        label: 'Undo',
        run: () => {
          const now = app.current.find((s) => s.id === session.id);
          if (now) void app.save({ ...now, date: session.date });
        },
      },
    });
  }

  const pickDays = (day: CalendarDay, cell: HTMLElement) => pickDay(day.date, cell);
</script>

<NavBar title="Askēsis" meta={longDate(today)} large inscription>
  {#snippet actions()}
    <button
      class="icon-btn icon-btn-glass"
      aria-label="New session or template"
      onclick={(e) => add(e.currentTarget)}><Icon name="plus" /></button
    >
  {/snippet}
</NavBar>

{#if running}
  <HeroCard
    progress={climb(running, app.sessions).fraction}
    over={[programLabel({ ...running.label, weekday: null })]}
    name={name(running)}
    rows={standing(running)}
    onopen={() => open(running)}
    action={{ label: 'Return to session', onclick: () => open(running) }}
  />
{:else if plan}
  <HeroCard
    progress={0}
    over={[
      plan.date === today ? null : planDay(plan.date, today),
      programLabel({ ...plan.label, weekday: null }),
    ]}
    name={name(plan)}
    rows={asked(plan)}
    onopen={() => open(plan)}
    onmenu={(anchor) => planMenu(plan, anchor)}
    action={{ label: 'Start session', onclick: () => app.startPlanned(plan) }}
  />
{:else if last}
  <HeroCard
    progress={null}
    name="The boulder is at the bottom again."
    line={lastSessionLine(last, today)}
    action={{ label: 'Start session', onclick: () => choose(null) }}
  />
{:else}
  <EmptyState
    title="The boulder is at the bottom"
    line="Start your first session and add exercises as you go, or plan one with the + above."
    action={{ label: 'Start an empty session', onclick: () => void app.create(null) }}
  />
{/if}

{#if last && (running || plan)}
  <p class="group-foot">{lastSessionLine(last, today)}</p>
{/if}

{#if alsoRunning.length}
  <h2 class="sec">Also under way</h2>
  <ul class="group">
    {#each alsoRunning as session (session.id)}
      <li class="row-link">
        <button onclick={() => open(session)}>
          <span class="grow">
            <span class="t">{name(session)}</span>
            <span class="s">{longDate(session.date)}</span>
          </span>
          <Icon name="chev" size="sm" />
        </button>
      </li>
    {/each}
  </ul>
{/if}

{#if otherPlans.length}
  <h2 class="sec">Planned</h2>
  <ul class="group">
    {#each otherPlans as session (session.id)}
      {@const label = programLabel({ ...session.label, weekday: null })}
      <li class="split" use:longpress={(el) => planMenu(session, el)}>
        <button class="open" onclick={() => open(session)}>
          <span class="t">{name(session)}</span>
          <span class="s">{[planDay(session.date, today), label].filter(Boolean).join(', ')}</span>
        </button>
        {#if session.date === today && !running}
          <Button
            aria-label="Start {[name(session), label].filter(Boolean).join(', ')}"
            onclick={() => void app.startPlanned(session)}>Start</Button
          >
        {/if}
        <button
          class="icon-btn"
          aria-label="More for {name(session)}, {planDay(session.date, today)}"
          onclick={(e) => planMenu(session, e.currentTarget)}><Icon name="more" size={22} /></button
        >
      </li>
    {/each}
  </ul>
{/if}

<div class="sec">
  <h2>This week</h2>
  <button class="calendar" onclick={() => (calendar = 'look')}>Calendar</button>
</div>
<WeekStrip days={week} onpick={pickDays} />

<h2 class="sec">Templates</h2>
<TemplateFolders templates={app.templates} home />

<CalendarSheet
  open={calendar === 'look'}
  onclose={() => (calendar = null)}
  label="Calendar"
  sessions={app.current}
  {today}
  onpick={picked}
/>
<CalendarSheet
  open={calendar === 'plan'}
  onclose={() => (calendar = null)}
  label="Pick a day to plan"
  sessions={app.current}
  {today}
  min={today}
  onpick={picked}
/>
<CalendarSheet
  open={calendar === 'log'}
  onclose={() => (calendar = null)}
  label="Pick the day it happened"
  sessions={app.current}
  {today}
  max={today}
  onpick={picked}
/>
<CalendarSheet
  open={calendar === 'move'}
  onclose={() => (calendar = null)}
  label="Move the plan to"
  sessions={app.current}
  {today}
  min={today}
  onpick={picked}
/>

<StartSheet
  open={choosing !== null}
  onclose={() => (choosing = null)}
  label={choosingLabel}
  onpick={(from) => begin(from, choosing?.date ?? null)}
/>

<style>
  /* The act beside the heading keeps its 44 px without pushing the heading's line apart. */
  .calendar {
    margin: -11px -10px;
    padding: 0 10px;
    font-size: var(--fs-body);
    font-weight: var(--fw-text);
    color: var(--accent);
  }
  .calendar:active {
    opacity: 0.5;
  }

  .group > .split {
    gap: 0;
    padding: 0 6px 0 0;
  }
  .open {
    flex: 1;
    min-width: 0;
    min-height: 60px;
    padding: 8px var(--space-2) 8px var(--space-4);
    text-align: left;
  }
  /* In full: two plans often differ only in the last of it, the week and the day. */
  .open .s {
    white-space: normal;
    text-wrap: pretty;
  }
  .split .icon-btn {
    color: var(--ink-2);
  }
</style>
