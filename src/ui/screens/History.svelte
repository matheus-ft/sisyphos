<script lang="ts">
  import { recordEvents } from '../../metrics/records';
  import { app } from '../app.svelte';
  import { bodyweightAtFrom } from '../athloi';
  import ExercisePicker from '../ExercisePicker.svelte';
  import { historyWeeks } from '../history';
  import { exercisesInLog, recordMarks, weekLabel, weekSummary } from '../history-view';
  import MonthView from '../history/MonthView.svelte';
  import { nearEnd } from '../history/nearend';
  import { filterBy, place, showView, WEEKS_STEP, type HistoryView } from '../history/place.svelte';
  import SessionRow from '../history/SessionRow.svelte';
  import { stuck } from '../history/stuck';
  import Chip from '../kit/Chip.svelte';
  import EmptyState from '../kit/EmptyState.svelte';
  import NavBar from '../kit/NavBar.svelte';
  import Segmented from '../kit/Segmented.svelte';

  /**
   * Historia, the History tab: every session by week, newest first, or by
   * month, optionally those of one exercise. Older weeks are drawn as the
   * lifter comes to them; how many, and what is shown, is in `place`.
   */

  const VIEWS: { value: HistoryView; label: string }[] = [
    { value: 'list', label: 'List' },
    { value: 'month', label: 'Calendar' },
  ];

  let picking = $state(false);

  const today = $derived(app.today);
  const byId = $derived(new Map(app.library.map((e) => [e.id, e])));
  const inLog = $derived(exercisesInLog(app.current, app.library));
  // An exercise gone from the log (a deleted session) cannot stay as a filter nobody can clear.
  const selected = $derived(inLog.find((e) => e.id === place.exerciseId) ?? null);
  const exerciseId = $derived(selected?.id ?? null);
  const recentIds = $derived([
    ...new Set([...app.current].reverse().flatMap((s) => s.exercises.map((e) => e.exercise_id))),
  ]);

  const bodyweightAt = $derived(bodyweightAtFrom(app.bodyweights));
  const weeks = $derived(
    historyWeeks(app.current, app.library, { exerciseId: exerciseId ?? undefined, bodyweightAt }),
  );
  const marks = $derived(
    recordMarks(recordEvents(app.current, app.library, app.manualRecords), exerciseId ?? undefined),
  );

  function filter(id: string | null): void {
    filterBy(id);
    window.scrollTo(0, 0);
  }
</script>

<NavBar title="Historia" large inscription />

{#if app.current.length === 0}
  <EmptyState
    title="No sessions yet"
    line="Every session you log is kept here, by week and by month."
    action={{ label: 'Start a session', onclick: () => void app.create(null) }}
  />
{:else}
  <div class="views">
    <Segmented options={VIEWS} value={place.view} label="View" full onchange={showView} />
  </div>
  <div class="filter">
    <Chip
      chevron
      pressed={selected !== null}
      label={selected?.name}
      onclick={() => (picking = true)}
      onclear={() => filter(null)}>{selected?.name ?? 'All exercises'}</Chip
    >
  </div>

  {#if place.view === 'month'}
    <MonthView
      rows={weeks.flatMap((w) => w.rows)}
      {today}
      {byId}
      {exerciseId}
      {marks}
      {bodyweightAt}
    />
  {:else}
    <div class="weeks">
      {#each weeks.slice(0, place.weeks) as week (week.start)}
        <section>
          <h2 class="sec" use:stuck>
            {weekLabel(week.start, today)}
            <span class="meta">{weekSummary(week, exerciseId !== null)}</span>
          </h2>
          <ul class="group">
            {#each week.rows as row (row.session.id)}
              <SessionRow
                {row}
                {byId}
                {exerciseId}
                {bodyweightAt}
                record={marks.sessions.has(row.session.id)}
              />
            {/each}
          </ul>
        </section>
      {/each}
    </div>
    {#if weeks.length > place.weeks}
      {#key place.weeks}
        <div use:nearEnd={() => (place.weeks += WEEKS_STEP)}></div>
      {/key}
    {/if}
  {/if}
{/if}

<ExercisePicker
  open={picking}
  onclose={() => (picking = false)}
  library={inLog}
  {recentIds}
  label="Filter by exercise"
  all={{ selected: exerciseId, onpick: () => filter(null) }}
  onpick={(exercise) => filter(exercise.id)}
/>

<style>
  .views {
    margin: 2px var(--gutter) var(--space-3);
  }
  .filter {
    margin: 0 var(--gutter) var(--space-2);
  }

  /*
   * The week stays in view under the navigation bar while its sessions pass. It
   * lies below the bar, so the next week pushes it away under the glass; its own
   * pane starts under the bar, whole before the bar's strip thins out, so that
   * no words show between the two.
   */
  .sec {
    position: sticky;
    top: calc(var(--bar-h) + var(--safe-top));
    z-index: calc(var(--z-sticky) - 1);
    margin-block: var(--space-4) 0;
    padding-block: 8px;
  }
  .weeks > :first-child .sec {
    margin-top: 0;
  }
  .sec::before {
    content: '';
    position: absolute;
    z-index: -1;
    inset: -24px calc(-1 * var(--gutter-text)) -6px;
    opacity: 0;
    background: color-mix(in srgb, var(--ground) var(--glass-tint), transparent);
    -webkit-mask: linear-gradient(transparent, #000 16px calc(100% - 12px), transparent);
    mask: linear-gradient(transparent, #000 16px calc(100% - 12px), transparent);
    pointer-events: none;
  }
  /* Only the one in place blurs: a pane each for the weeks down the list would cost every frame. */
  .sec:global(.stuck)::before {
    opacity: 1;
    -webkit-backdrop-filter: blur(24px) saturate(1.8); /* Safari 17 reads no var() here */
    backdrop-filter: var(--glass-lens);
  }
  @media (prefers-reduced-transparency: reduce), (prefers-contrast: more) {
    .sec:global(.stuck)::before {
      -webkit-backdrop-filter: none;
      backdrop-filter: none;
    }
  }
</style>
