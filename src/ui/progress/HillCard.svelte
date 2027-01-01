<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { Exercise, Id, IsoDate, Session } from '../../model';
  import type { E1rmPoint, SetE1rmPoint } from '../../metrics/e1rm';
  import { app } from '../app.svelte';
  import { dayText, formatE1rm, strengthDays } from '../athloi';
  import { plural } from '../history-view';
  import Icon from '../kit/Icon.svelte';
  import Tondo from '../kit/Tondo.svelte';
  import HillChart from './HillChart.svelte';

  /**
   * The painted panel of one lift: a large figure, what it is, and the hill it
   * was climbed on. A day picked on the hill takes the figure's place, and the
   * line under the hill then opens its session.
   */
  interface Props {
    exercise: Exercise;
    points: readonly E1rmPoint[];
    sets: readonly SetE1rmPoint[];
    sessions: ReadonlyMap<Id, Session>;
    today: IsoDate;
    /** The large figure, in kg, while no day is picked. */
    value: string;
    /** "kg estimated max" */
    what: string;
    /** The line under it: "+12 since October". */
    line: string | null;
    /** The line is a gain. */
    gain?: boolean;
    /** The choice of period, over the hill. Without it, a lift taken to the platform is pictured by the figure. */
    period?: Snippet;
    /** Under the hill, when there is little to draw. */
    note?: Snippet;
  }
  let {
    exercise,
    points,
    sets,
    sessions,
    today,
    value,
    what,
    line,
    gain = false,
    period,
    note,
  }: Props = $props();

  let pick = $state<number | null>(null);
  // Another lift or period has other days.
  $effect(() => {
    void points;
    pick = null;
  });

  const days = $derived(strengthDays(points, sets));
  const describe = (day: number) => dayText(days[day], sets, sessions, exercise, today);
  const picked = $derived(pick !== null && pick < days.length ? days[pick] : null);
  const read = $derived(picked && pick !== null ? describe(pick) : null);
  const label = $derived(
    `${exercise.name}, ${value} ${what}${line ? `, ${line}` : ''}. ${plural(points.length, 'day', 'days')}, ${plural(sets.length, 'set', 'sets')}. Arrow keys move along the days.`,
  );
  const hasSingles = $derived(sets.some((s) => s.kind === 'single'));
  const hasRecords = $derived(points.some((p) => p.record));

  function open(): void {
    const session = picked && sessions.get(picked.best.session_id);
    if (session) app.openSession(session);
  }
</script>

<!-- A mouse leaving the panel lets the day go; until then the line under the hill can be reached. -->
<section
  class="glaze card hillcard"
  aria-label="Estimated max"
  onpointerleave={(e) => {
    if (e.pointerType === 'mouse') pick = null;
  }}
>
  <div class="top">
    <span class="figure-num big">{picked ? formatE1rm(picked.best.e1rm) : value}</span>
    <span class="words">
      <span>{picked ? 'kg estimated max' : what}</span>
      {#if read}<span class="date">{read.date}</span>
      {:else if line}<span class:gain>{line}</span>{/if}
    </span>
    {#if !period && exercise.base_lift && exercise.tier === 'comp'}
      <Tondo figure={exercise.base_lift} size={84} />
    {/if}
  </div>
  {#if period}<div class="period">{@render period()}</div>{/if}

  {#if points.length > 0}
    <HillChart {points} {sets} {days} bind:pick {describe} {label} to={today} />
  {/if}

  {#if note}
    <div class="foot">{@render note()}</div>
  {:else if read}
    <button class="foot read" onclick={open}>
      <span class="set">
        {#if read.from}<span class="tabular">{read.from}</span>{/if}
        <span class="more">{read.single ?? plural(picked!.sets.length, 'set', 'sets')}</span>
      </span>
      <span class="go">Open session</span>
      <Icon name="chev" size={14} />
    </button>
  {:else if points.length > 0}
    <ul class="foot key" aria-hidden="true">
      <li><i class="ridge"></i>Day’s best estimate</li>
      <li><i class="dot"></i>Set</li>
      {#if hasSingles}<li><i class="single"></i>Single</li>{/if}
      {#if hasRecords}<li><i class="record"></i>Record</li>{/if}
    </ul>
  {/if}
</section>

<style>
  .hillcard {
    padding: 0;
    overflow: hidden;
  }

  .top {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 78px;
    padding: 14px 8px 4px 18px;
  }
  .big {
    font-size: 46px;
    font-weight: var(--fw-display);
    color: var(--figure-num);
  }
  @media (max-width: 380px) {
    .top {
      gap: 8px;
      padding-left: 16px;
    }
    .big {
      font-size: 40px;
    }
    .words {
      letter-spacing: -0.01em;
    }
  }
  .period {
    padding: 6px 18px 2px;
  }
  .words {
    display: grid;
    flex: 1;
    min-width: 0;
    font-size: 14px;
    line-height: 1.3;
    color: var(--ink-2);
  }
  .gain {
    color: var(--success);
  }
  .date {
    color: var(--ink);
  }

  .foot {
    display: flex;
    align-items: center;
    width: 100%;
    min-height: 48px;
    margin: 0;
    padding: 0 18px;
    border-top: var(--hairline) solid var(--line);
    font-size: 14px;
    color: var(--ink-2);
  }
  .key {
    flex-wrap: wrap;
    gap: 3px 14px;
    padding-block: 10px;
    list-style: none;
  }
  .key li {
    display: flex;
    align-items: center;
    gap: 7px;
  }
  .key i {
    width: 9px;
    height: 9px;
    border-radius: 50%;
  }
  .key .ridge {
    width: 16px;
    border-radius: 8px 8px 0 0;
    background: var(--chart-area);
  }
  .key .dot {
    width: 6px;
    height: 6px;
    background: var(--ink-3);
  }
  .key .single {
    border: 2px solid var(--chart-area);
  }
  .key .record {
    background: var(--laurel-fill);
  }

  .read {
    gap: 6px;
    text-align: left;
  }
  .read:active {
    background: var(--fill);
  }
  .set {
    display: flex;
    flex: 1;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0 var(--space-2);
  }
  .set .tabular {
    font-size: 16px;
    color: var(--ink);
  }
  .go {
    color: var(--accent);
    white-space: nowrap;
  }
  .read :global(.ico) {
    color: var(--accent);
  }
</style>
