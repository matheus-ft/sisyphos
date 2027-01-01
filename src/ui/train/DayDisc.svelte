<script lang="ts">
  import type { CalendarDay } from '../history';

  /**
   * A day's number and what is on it, in the week on Train and in the month:
   * filled when a session was done, ringed when one is planned, today in the
   * tint. The cell around it says the same in words.
   */
  interface Props {
    day: CalendarDay;
  }
  let { day }: Props = $props();
</script>

<span
  class="disc"
  class:done={day.sessions.length > 0}
  class:planned={day.sessions.length === 0 && day.planned.length > 0}
  class:today={day.today}>{day.day}</span
>

<style>
  .disc {
    position: relative;
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    border-radius: 50%;
    font-size: var(--fs-body);
    font-weight: var(--fw-medium);
    line-height: 1;
  }
  .planned {
    box-shadow: inset 0 0 0 var(--stroke) var(--line-strong);
  }
  .today {
    box-shadow: inset 0 0 0 var(--stroke-strong) var(--accent);
    color: var(--accent);
    font-weight: var(--fw-display);
  }
  /* Today's ring is the tint whether or not something is planned: a dot tells the two apart. */
  .today.planned::after {
    content: '';
    position: absolute;
    bottom: 5px;
    width: 4px;
    height: 4px;
    border-radius: 50%;
    background: currentColor;
  }
  .done {
    background: var(--ink);
    color: var(--surface);
    font-weight: var(--fw-strong);
  }
  /* The gap keeps today's ring clear of the disc it goes round. */
  .done.today {
    box-shadow:
      0 0 0 2px var(--surface),
      0 0 0 4px var(--accent);
    scale: 0.9;
  }
</style>
