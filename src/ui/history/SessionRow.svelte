<script lang="ts">
  import type { Exercise, Id, IsoDate } from '../../model';
  import { app } from '../app.svelte';
  import { dayOfMonth, longDate, programLabel, weekday } from '../format';
  import type { HistoryRow } from '../history';
  import { filteredLead, liftBests, otherExercises, rowState, rowTime } from '../history-view';
  import Icon from '../kit/Icon.svelte';
  import Laurel from '../kit/Laurel.svelte';
  import { longpress } from '../kit/longpress';
  import SwipeRow from '../kit/SwipeRow.svelte';
  import { openMenu, type MenuItem } from '../overlays.svelte';
  import { sessionName } from '../train';

  /**
   * One session in a list: the day, its name, its place in the program and the
   * best set of each main lift (or, filtered, of that exercise), a laurel for a
   * record, then quietly the other exercises, how long it took and what is
   * unusual about it. A tap opens it; a swipe or a hold offers it again.
   */
  interface Props {
    row: HistoryRow;
    byId: ReadonlyMap<Id, Exercise>;
    /** The filter's exercise; the row then speaks only of it. */
    exerciseId: Id | null;
    record: boolean;
    bodyweightAt: (date: IsoDate) => number | null;
    /** Briefly lit: the day tapped on the calendar. */
    lit?: boolean;
  }
  let { row, byId, exerciseId, record, bodyweightAt, lit = false }: Props = $props();

  const session = $derived(row.session);
  const name = $derived(sessionName(session, app.library));
  const state = $derived(rowState(row));
  const bests = $derived(exerciseId ? [] : liftBests(session, byId, bodyweightAt));
  const others = $derived(exerciseId ? null : otherExercises(session, byId, bests));
  const time = $derived(rowTime(row));
  // The row leads with the day it was; the label's weekday would only say it again, or contradict it.
  const label = $derived(programLabel({ ...session.label, weekday: null }));
  const again: MenuItem & { icon: 'refresh' } = {
    label: 'Do again',
    icon: 'refresh',
    // A plan for today, as from the session's own menu: nothing starts until Start.
    onselect: () => void app.create(session, { planned: true }),
  };
  const finished = $derived(session.ended_at !== null);
</script>

<li class:lit data-session={session.id}>
  <SwipeRow actions={finished ? [again] : []}>
    <button
      class="open"
      use:longpress={(el) => finished && openMenu(el, [[again]], { title: longDate(session.date) })}
      onclick={() => app.openSession(session)}
    >
      <span class="day" class:planned={row.planned}>
        <span class="visually-hidden">{longDate(session.date)}, </span>
        <span class="wd" aria-hidden="true">{weekday(session.date).slice(0, 3)}</span>
        <span class="num figure-num" aria-hidden="true">{dayOfMonth(session.date)}</span>
      </span>
      <span class="body">
        <span class="head">
          {#if exerciseId && row.best}
            <span class="what tabular">{row.best.text}</span>
          {:else}
            <span class="what">{name}</span>
          {/if}
          {#if record}<Laurel size={18} label="Set a record" />{/if}
        </span>
        {#if exerciseId}<span class="second">{filteredLead(row, exerciseId)}</span>{/if}
        {#if label}<span class="quiet cut">{label}</span>{/if}
        {#if bests.length}
          <span class="bests">
            {#each bests as best (best.exerciseId)}
              <span class="lift">{best.name}</span>
              <span class="tabular">{best.text}</span>
            {/each}
          </span>
        {/if}
        {#if others || time}
          <span class="foot quiet">
            {#if others}<span class:cut={!row.planned}>{others}</span>{/if}
            {#if time}<span class="time">{time}</span>{/if}
          </span>
        {/if}
        {#if state && !(exerciseId && row.planned)}
          <span class="second" class:live={!finished && !row.planned}>{state}</span>
        {/if}
      </span>
      <span class="chev"><Icon name="chev" size={14} /></span>
    </button>
  </SwipeRow>
</li>

<style>
  li {
    display: block;
    padding: 0;
    scroll-margin: calc(var(--bar-h) + 40px) 0 24px;
  }
  /* The rule between rows starts with the words, past the day. */
  li::before {
    left: 70px;
  }

  .open {
    display: grid;
    grid-template-columns: 42px minmax(0, 1fr) 14px;
    align-items: start;
    gap: var(--space-3);
    width: 100%;
    padding: 13px var(--space-4) 14px;
    background: var(--surface);
    text-align: left;
    transition: background-color var(--dur-fast);
  }
  .open:active,
  .lit .open {
    background: color-mix(in srgb, var(--ink) 7%, var(--surface));
  }
  .lit .open {
    transition-duration: var(--dur-enter);
  }

  .day {
    display: grid;
    justify-items: center;
    gap: 3px;
  }
  .wd {
    font-size: var(--fs-foot);
    line-height: 1.2;
    color: var(--ink-2);
  }
  .num {
    font-size: 24px;
  }
  .planned .num {
    color: var(--ink-2);
  }

  .body {
    display: grid;
    gap: 4px;
    min-width: 0;
  }
  .head {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .what {
    font-size: var(--fs-body);
    font-weight: var(--fw-strong);
    line-height: var(--lh-snug);
  }
  .what.tabular {
    font-size: 19px;
  }
  .head :global(.laurel) {
    margin-block: -2px;
  }

  .bests {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 2px var(--space-2);
    font-size: var(--fs-meta);
    line-height: var(--lh-snug);
  }
  .lift {
    overflow: hidden;
    color: var(--ink-2);
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .quiet {
    font-size: var(--fs-foot);
    line-height: var(--lh-snug);
    color: var(--ink-2);
  }
  .cut {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .foot {
    display: flex;
    justify-content: space-between;
    gap: var(--space-3);
  }
  .time {
    flex: none;
  }

  .second {
    font-size: var(--fs-meta);
    line-height: var(--lh-snug);
    color: var(--ink-2);
  }
  .live {
    color: var(--accent);
    font-weight: var(--fw-medium);
  }

  .chev {
    align-self: center;
    display: grid;
  }
</style>
