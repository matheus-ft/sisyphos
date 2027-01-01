<script lang="ts">
  import { untrack } from 'svelte';
  import type { Exercise, Id } from '../../model';
  import { e1rmSeries, e1rmSets } from '../../metrics/e1rm';
  import { app } from '../app.svelte';
  import { bodyweightAtFrom, dateInYear, recordRows } from '../athloi';
  import { dayOfMonth, longDate, weekday } from '../format';
  import { e1rmText, exerciseHistory, newestVisits, plural } from '../history-view';
  import { nearEnd } from '../history/nearend';
  import { place, VISITS_STEP } from '../history/place.svelte';
  import EmptyState from '../kit/EmptyState.svelte';
  import Icon from '../kit/Icon.svelte';
  import Laurel from '../kit/Laurel.svelte';
  import NavBar from '../kit/NavBar.svelte';
  import HillCard from '../progress/HillCard.svelte';

  /**
   * One exercise's history (#/exercise/<id>): its best estimated max on the hill
   * it was climbed on, its records, then every session that did it, newest
   * first, so last time's numbers are a glance away.
   */
  interface Props {
    exercise: Exercise;
  }
  let { exercise }: Props = $props();

  /** The heaviest records say it; the rest are in Labours. */
  const RECORDS_SHOWN = 3;

  const today = $derived(app.today);
  const sessions = $derived(new Map(app.current.map((s) => [s.id, s])));
  const bodyweightAt = $derived(bodyweightAtFrom(app.bodyweights));
  const view = $derived(exerciseHistory(exercise, app.current, bodyweightAt));
  const points = $derived(e1rmSeries(app.current, exercise, { bodyweightAt }));
  const sets = $derived(e1rmSets(app.current, exercise, { bodyweightAt }));
  const records = $derived(
    recordRows(app.records, exercise.id, today, { added: exercise.load_type === 'bw_plus' }).filter(
      (r) => r.weight !== null,
    ),
  );

  // Another exercise starts from its newest; the same one, come back to, is as long as it was left.
  untrack(() => {
    if (place.visits.exerciseId !== exercise.id) {
      place.visits = { exerciseId: exercise.id, count: VISITS_STEP };
    }
  });
  const months = $derived(newestVisits(view.months, place.visits.count));

  function open(id: Id | null): void {
    const session = id && sessions.get(id);
    if (session) app.openSession(session);
  }
</script>

<NavBar title={exercise.name} back={{ onclick: () => app.back({ name: 'history' }) }} />

{#if view.sessions === 0 && records.length === 0}
  <EmptyState title="Not logged yet" line="Its sets appear here once a session has them." />
{:else}
  {#if view.bestE1rm}
    <HillCard
      {exercise}
      {points}
      {sets}
      {sessions}
      {today}
      value={e1rmText(view.bestE1rm.kg)}
      what="kg, best estimated max"
      line={dateInYear(view.bestE1rm.date, today)}
    />
  {:else if view.longest}
    <section class="glaze card longest" aria-label="Longest hold">
      <span class="figure-num">{view.longest.text}</span>
      <span class="meta">longest hold<br />{dateInYear(view.longest.date, today)}</span>
    </section>
  {/if}

  {#if !view.bestE1rm && !view.longest}
    <p class="meta none">No set to estimate a max from.</p>
  {/if}

  {#if records.length > 0}
    <h2 class="sec">Records</h2>
    <ul class="group">
      {#each records.slice(0, RECORDS_SHOWN) as row (row.reps)}
        {#snippet inner()}
          <span class="grow">
            <span class="t">{plural(row.reps, 'rep', 'reps')}</span>
            <span class="s">{row.date}{row.source ? `, ${row.source}` : ''}</span>
          </span>
          {#if row.recent}<Laurel size={18} label="Set in the last 30 days" />{/if}
          <span class="tabular fig">{row.weight} <small>kg</small></span>
        {/snippet}
        {#if row.sessionId}
          <li class="row-link">
            <button onclick={() => open(row.sessionId)}
              >{@render inner()}<span class="chev"><Icon name="chev" size={14} /></span></button
            >
          </li>
        {:else}
          <li>{@render inner()}</li>
        {/if}
      {/each}
      <li class="row-link">
        <button
          onclick={() => app.go({ name: 'progress', view: 'labours', exercise: exercise.id })}
        >
          <span class="grow act"
            >{records.length > RECORDS_SHOWN
              ? `All ${records.length} records`
              : 'Show in Labours'}</span
          >
        </button>
      </li>
    </ul>
  {/if}

  {#each months as month (month.key)}
    <h2 class="sec">
      {month.label} <span class="meta">{plural(month.total, 'session', 'sessions')}</span>
    </h2>
    <ul class="group">
      {#each month.visits as visit (visit.session.id)}
        <li class="row-link">
          <button class="visit" onclick={() => app.openSession(visit.session)}>
            <span class="visually-hidden">{longDate(visit.session.date)}, </span>
            <span class="day" aria-hidden="true">
              <span class="wd">{weekday(visit.session.date).slice(0, 3)}</span>
              <span class="num figure-num">{dayOfMonth(visit.session.date)}</span>
            </span>
            <span class="grow sets">
              {#each visit.sets as set, i (i)}
                {@const best = set.best && visit.sets.length > 1}
                <span class="tabular" class:lesser={!set.best}
                  >{#if best}<span class="visually-hidden">best set,</span>
                  {/if}{set.text}</span
                >
              {/each}
            </span>
            {#if visit.best?.e1rm != null}
              <span class="max"
                ><span class="tabular">{e1rmText(visit.best.e1rm)}</span><small>est. max</small
                ></span
              >
            {/if}
            <span class="chev"><Icon name="chev" size={14} /></span>
          </button>
        </li>
      {/each}
    </ul>
  {/each}
  {#if view.sessions > place.visits.count}
    {#key place.visits.count}
      <div use:nearEnd={() => (place.visits.count += VISITS_STEP)}></div>
    {/key}
  {/if}
{/if}

<style>
  .none {
    margin: var(--space-3) var(--gutter-text) 0;
  }
  .longest {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    padding: 18px;
  }
  .longest .figure-num {
    font-size: 46px;
    font-weight: var(--fw-display);
    color: var(--figure-num);
  }

  .fig {
    font-size: var(--fs-row);
    white-space: nowrap;
  }
  small {
    font: var(--fw-text) var(--fs-caption) / 1.2 var(--font-text);
    color: var(--ink-2);
  }

  .group > li > .visit {
    align-items: flex-start;
    padding-block: 12px;
  }
  .group > li:has(.visit)::before {
    left: 70px;
  }
  .day {
    display: grid;
    flex: none;
    justify-items: center;
    gap: 3px;
    width: 42px;
  }
  .wd {
    font-size: var(--fs-foot);
    line-height: 1.2;
    color: var(--ink-2);
  }
  .num {
    font-size: 24px;
  }
  .sets {
    display: grid;
    gap: 3px;
    font-size: 17px;
    line-height: var(--lh-snug);
  }
  /* The best set is the one that stands out: the others step back. */
  .sets .lesser {
    font-weight: var(--fw-text);
    color: var(--ink-2);
  }
  .max {
    display: grid;
    justify-items: end;
    font-size: 17px;
    line-height: var(--lh-snug);
  }
  .max .tabular {
    font-weight: var(--fw-text);
  }

  .chev {
    display: grid;
    align-self: center;
  }
</style>
