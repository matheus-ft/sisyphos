<script lang="ts" module>
  import type { Workload } from '../../metrics/workload';

  /** One week of the chart. */
  export interface StressWeek {
    key: string;
    /** Under its bar: "W3", "12 May". */
    label: string;
    /** In full: "Week 3", "Week of 12 May". */
    name: string;
    load: Workload;
    /** Its stress over the usual of the weeks before; null when there is none to go by. */
    ratio: number | null;
    /** Not there yet, such as a week being added: drawn as an outline. */
    draft?: boolean;
  }
</script>

<script lang="ts">
  import Icon from '../kit/Icon.svelte';
  import { plural } from '../history-view';
  import { isJump, liftCosts, liftColour, LIFT_NAMES, ratioText, stressText } from '../ponos';
  import { LIFT_KEYS } from '../../metrics/workload';

  /**
   * Stress by week, a bar for each, stacked by lift. One week is read at a
   * time, above and below the bars, so no bar needs a number of its own. It
   * stands inside a `.glaze` panel.
   */
  interface Props {
    weeks: readonly StressWeek[];
    /** The key of the week read. */
    selected: string;
    onselect: (key: string) => void;
    /** What the weeks are of, for a screen reader: "Rebuild, block 2". */
    label: string;
  }
  let { weeks, selected, onselect, label }: Props = $props();

  const most = $derived(Math.max(1, ...weeks.map((w) => w.load.si)));
  const week = $derived(weeks.find((w) => w.key === selected) ?? weeks.at(-1));
  /** Every lift any week has, so the legend holds still from one week to the next. */
  const lifts = $derived(LIFT_KEYS.filter((l) => weeks.some((w) => w.load.byLift.has(l))));

  const said = (w: StressWeek): string =>
    [`${w.name}, stress ${stressText(w.load.si)}`, isJump(w.ratio) ? ratioText(w.ratio) : null]
      .filter(Boolean)
      .join(', ');
</script>

{#if week}
  <div class="read" aria-live="polite">
    <p class="name">{week.name}</p>
    <p class="figure">
      <b class="tabular">{stressText(week.load.si)}</b>
      stress, {plural(week.load.sets, 'set', 'sets')}
    </p>
    <p class="note" class:jump={isJump(week.ratio)}>
      {#if isJump(week.ratio)}<Icon name="warn" size={15} />{/if}
      {ratioText(week.ratio) ?? ''}
    </p>
  </div>

  <div class="bars" role="group" aria-label="Stress by week, {label}">
    {#each weeks as w (w.key)}
      <button
        aria-pressed={w.key === week.key}
        aria-label={said(w)}
        class:draft={w.draft}
        onclick={() => onselect(w.key)}
      >
        <span class="plot">
          {#if isJump(w.ratio)}<i class="mark"></i>{/if}
          <span class="bar" style:height="{(w.load.si / most) * 100}%">
            {#each liftCosts(w.load).reverse() as { lift, cost } (lift)}
              {#if cost.si > 0}<i style:flex-grow={cost.si} style:--c={liftColour(lift)}></i>{/if}
            {/each}
          </span>
        </span>
        <span class="tick">{w.label}</span>
      </button>
    {/each}
  </div>

  <dl class="legend">
    {#each lifts as lift (lift)}
      <div>
        <dt><i style:--c={liftColour(lift)}></i>{LIFT_NAMES[lift]}</dt>
        <dd class="tabular">{stressText(week.load.byLift.get(lift)?.si ?? 0)}</dd>
      </div>
    {/each}
  </dl>
{/if}

<style>
  .read {
    display: grid;
    grid-template-columns: 1fr auto;
    column-gap: var(--space-3);
    padding: 0 var(--space-2);
  }
  .name {
    font-weight: var(--fw-strong);
  }
  .figure {
    grid-row: span 2;
    font-size: var(--fs-foot);
    text-align: right;
    color: var(--ink-2);
  }
  .figure b {
    display: block;
    font: var(--fw-num) 30px / 1 var(--font-num);
    color: var(--ink);
  }
  .note {
    display: flex;
    align-items: center;
    gap: 5px;
    align-self: end;
    min-height: 18px;
    font-size: var(--fs-foot);
    color: var(--ink-2);
  }
  .note.jump {
    color: var(--warning);
  }

  .bars {
    display: flex;
    margin-top: var(--space-3);
    border-bottom: 1px solid var(--chart-grid);
  }
  .bars button {
    position: relative;
    flex: 1 1 0;
    min-width: 0;
    margin-bottom: -28px;
    padding: 0 0 4px;
  }
  .plot {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: flex-end;
    height: 132px;
  }
  .bar {
    display: flex;
    flex-direction: column;
    gap: 2px;
    width: min(24px, 62%);
    min-height: 2px;
    overflow: hidden;
    border-radius: 4px 4px 0 0;
    opacity: 0.55;
    transition: opacity var(--dur-fast) var(--ease-out);
  }
  .bar i {
    min-height: 2px;
    flex-basis: 0;
    background: var(--c);
  }
  [aria-pressed='true'] .bar {
    opacity: 1;
  }
  /* Hatched: a week that will be, not one that is. */
  .draft .bar {
    mask: repeating-linear-gradient(135deg, #000 0 3px, rgb(0 0 0 / 0.35) 3px 6px);
  }
  .mark {
    width: 6px;
    height: 6px;
    margin-bottom: 6px;
    border-radius: 50%;
    background: var(--warning);
  }
  .tick {
    display: block;
    height: 24px;
    margin-top: 4px;
    font-size: var(--fs-caption);
    line-height: 24px;
    white-space: nowrap;
    color: var(--ink-2);
  }
  [aria-pressed='true'] .tick {
    font-weight: var(--fw-strong);
    color: var(--ink);
  }

  .legend {
    display: grid;
    grid-auto-columns: 1fr;
    grid-auto-flow: column;
    margin: 40px var(--space-2) 0;
  }
  dt {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: var(--fs-foot);
    color: var(--ink-2);
  }
  dt i {
    width: 10px;
    height: 10px;
    border-radius: 3px;
    background: var(--c);
  }
  dd {
    margin: 0;
    font: var(--fw-num) 19px / 1.3 var(--font-num);
  }
</style>
