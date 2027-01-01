<script lang="ts">
  import { longDate } from '../format';
  import { WEEKDAY_INITIALS, type CalendarDay } from '../history';
  import { dayAria } from '../history-view';
  import DayDisc from './DayDisc.svelte';

  /** This week, a cell a day: what was done, what is planned, and a tap on any of them. */
  interface Props {
    days: readonly CalendarDay[];
    onpick: (day: CalendarDay, cell: HTMLElement) => void;
  }
  let { days, onpick }: Props = $props();
</script>

<div class="card week" role="group" aria-label="This week">
  {#each days as day, i (day.date)}
    <button
      data-date={day.date}
      aria-label={dayAria(day, longDate(day.date))}
      aria-current={day.today ? 'date' : undefined}
      onclick={(e) => onpick(day, e.currentTarget)}
    >
      <span class="wd">{WEEKDAY_INITIALS[i]}</span>
      <DayDisc {day} />
    </button>
  {/each}
</div>

<style>
  .week {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    padding: 6px;
  }
  button {
    display: grid;
    justify-items: center;
    align-content: center;
    gap: 3px;
    min-height: 72px;
    border-radius: 18px;
  }
  button:active {
    background: var(--fill);
  }
  .wd {
    font-size: var(--fs-caption);
    line-height: 1.3;
    color: var(--ink-2);
  }
</style>
