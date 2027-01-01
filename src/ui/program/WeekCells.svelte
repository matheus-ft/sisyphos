<script lang="ts" module>
  import type { Id } from '../../model';

  export interface WeekCell {
    week: number;
    /** What it asks: "5×5 @7.5". */
    asks: string;
    template: Id;
  }
</script>

<script lang="ts">
  import { weekName, weekTick } from '../program';

  /**
   * An exercise across the weeks of its block, at the foot of its card: what
   * each asks, this week marked. A tap turns to that week.
   */
  interface Props {
    weeks: readonly WeekCell[];
    /** The template on screen. */
    current: Id;
    /** The exercise, for a screen reader. */
    name: string;
    onturn: (template: Id) => void;
  }
  let { weeks, current, name, onturn }: Props = $props();

  let strip = $state<HTMLElement | null>(null);
  // This week in the middle, without moving the page as `scrollIntoView` might.
  $effect(() => {
    void current;
    const cell = strip?.querySelector<HTMLElement>('[aria-current]');
    if (!strip || !cell) return;
    strip.scrollLeft = cell.offsetLeft - (strip.clientWidth - cell.offsetWidth) / 2;
  });
</script>

<div class="strip" role="group" aria-label="{name} by week" bind:this={strip}>
  {#each weeks as w (w.template)}
    <button
      aria-current={w.template === current ? 'true' : undefined}
      aria-label="{weekName(w.week)}, {w.asks}"
      onclick={() => w.template !== current && onturn(w.template)}
    >
      <span class="week">{weekTick(w.week)}</span>
      <span class="asks tabular">{w.asks}</span>
    </button>
  {/each}
</div>

<style>
  .strip {
    position: relative;
    display: flex;
    gap: 6px;
    padding: 8px 12px;
    overflow-x: auto;
    scrollbar-width: none;
    border-top: var(--hairline) solid var(--line);
  }
  button {
    display: grid;
    flex: none;
    align-content: center;
    gap: 1px;
    min-width: 56px;
    min-height: 46px;
    padding: 4px 10px;
    border-radius: var(--radius-sm);
    text-align: left;
    color: var(--ink-2);
    white-space: nowrap;
  }
  button:active {
    background: var(--fill);
  }
  .week {
    font-size: var(--fs-caption);
    line-height: 1.3;
  }
  .asks {
    font-size: 14px;
    line-height: 1.3;
  }
  [aria-current] {
    background: var(--fill);
    color: var(--ink);
  }
  [aria-current] .week {
    font-weight: var(--fw-strong);
  }
</style>
