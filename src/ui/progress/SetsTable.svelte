<script lang="ts">
  import type { Exercise, Id, IsoDate, Session } from '../../model';
  import type { E1rmPoint, SetE1rmPoint } from '../../metrics/e1rm';
  import { dateInYear, pointText, strengthDays } from '../athloi';
  import { nearEnd } from '../history/nearend';
  import Laurel from '../kit/Laurel.svelte';

  /**
   * The hill in figures, for a screen reader and for whoever wants to check:
   * every working set, newest day first, the set each day's best came from set
   * heavier. Mounted only while its sheet is open, since it writes out each set.
   */
  interface Props {
    exercise: Exercise;
    points: readonly E1rmPoint[];
    sets: readonly SetE1rmPoint[];
    sessions: ReadonlyMap<Id, Session>;
    today: IsoDate;
    bodyweightAt: (date: IsoDate) => number | null;
  }
  let { exercise, points, sets, sessions, today, bodyweightAt }: Props = $props();

  const STEP = 40;
  let count = $state(STEP);
  const days = $derived(strengthDays(points, sets).reverse());
</script>

<table>
  <caption class="visually-hidden">
    {exercise.name}, every working set, newest day first, with its estimated max in kilograms
  </caption>
  <thead>
    <tr>
      <th scope="col">Day</th>
      <th scope="col">Set</th>
      <th scope="col" class="end">Est. max</th>
    </tr>
  </thead>
  {#each days.slice(0, count) as day (day.date)}
    <tbody>
      {#each day.sets as i, n (sets[i].set_id)}
        {@const text = pointText(sets[i], sessions, exercise, bodyweightAt)}
        {@const best = i === day.bestSet}
        <tr class:best>
          {#if n === 0}
            <th scope="rowgroup" rowspan={day.sets.length}>{dateInYear(day.date, today)}</th>
          {/if}
          <td class="tabular"
            >{text.set ?? ''}{#if text.single}<span class="single">Single</span>{/if}</td
          >
          <td class="tabular end"
            >{#if best && day.best.record}<Laurel size={16} label="Record" />{/if}{text.value ??
              ''}</td
          >
        </tr>
      {/each}
    </tbody>
  {/each}
</table>
{#if days.length > count}
  {#key count}<div use:nearEnd={() => (count += STEP)}></div>{/key}
{/if}

<style>
  table {
    width: calc(100% - 2 * var(--gutter));
    margin: 0 var(--gutter);
    border-collapse: collapse;
  }
  th,
  td {
    padding: 7px 4px;
    font-weight: var(--fw-text);
    text-align: left;
    white-space: nowrap;
  }
  thead th {
    font-size: var(--fs-foot);
    color: var(--ink-2);
  }
  tbody {
    border-top: var(--hairline) solid var(--line);
  }
  tbody tr:first-child > * {
    padding-top: 12px;
  }
  tbody tr:last-child > * {
    padding-bottom: 12px;
  }
  tbody th {
    padding-top: 12px;
    color: var(--ink-2);
    vertical-align: top;
  }
  td.tabular {
    font-weight: var(--fw-text);
    color: var(--ink-2);
  }
  .best td.tabular {
    font-weight: var(--fw-num);
    color: var(--ink);
  }
  .single {
    margin-left: 8px;
    font: var(--fw-text) var(--fs-foot) / 1 var(--font-text);
    color: var(--ink-2);
  }
  .end {
    text-align: right;
  }
  .end :global(.laurel) {
    margin-right: 6px;
    vertical-align: -2px;
  }
</style>
