<script lang="ts">
  import type { IsoDate } from '../../model';
  import type { E1rmPoint, SetE1rmPoint } from '../../metrics/e1rm';
  import type { DayText, StrengthDay } from '../athloi';
  import {
    areaPath,
    CHART,
    dateScale,
    dotsPath,
    monthMarks,
    nearestDay,
    recordSpots,
    ridgeOf,
    stepDay,
    strataPaths,
    toChartX,
    valueScale,
  } from '../chart';
  import { STONE_INCISIONS, STONE_PATH } from '../hill';

  /**
   * One lift's best estimated max per day as the hill the boulder climbs: clay
   * ground incised with strata, every working set a faint dot in it, a ring for
   * each single, a laurel dot for each record, and the stone on the last day. A
   * tap picks the nearest day, a finger drawn along the hill or a mouse over it
   * goes day by day, and so do the arrow keys; what is picked is read out by the owner. The
   * geometry is `ui/chart.ts`; this only paints it.
   */
  interface Props {
    /** The best of each day, oldest first, at least one: the line. */
    points: readonly E1rmPoint[];
    /** Every working set in view, oldest first. */
    sets: readonly SetE1rmPoint[];
    /** The days, in step with `points`, each with the sets that fall on it. */
    days: readonly StrengthDay[];
    /** The day picked, an index into `days`; null for none. */
    pick: number | null;
    /** A day in words, asked for only when it is read out. */
    describe: (day: number) => DayText;
    /** The chart in a sentence, for a screen reader. */
    label: string;
    /** Where the plot ends on the right: today, so a gap since the last session shows. */
    to: IsoDate;
  }
  let { points, sets, days, pick = $bindable(), describe, label, to }: Props = $props();

  const STONE = 9;

  const from = $derived(points[0].date);
  const end = $derived(to > points.at(-1)!.date ? to : points.at(-1)!.date);
  const alone = $derived(points.length < 2);
  const scale = $derived(valueScale([...points, ...sets].map((p) => p.e1rm)));
  // One day alone has nothing to run from: the stone stands on level ground.
  const xOf = $derived(alone ? () => CHART.width / 2 : dateScale(from, end));
  const xy = $derived(points.map((p) => ({ x: xOf(p.date), y: scale.y(p.e1rm) })));
  const ground = $derived(
    alone
      ? [
          { x: CHART.left, y: xy[0].y },
          { x: CHART.right, y: xy[0].y },
        ]
      : ridgeOf(xy),
  );
  const area = $derived(areaPath(ground));
  const strata = $derived(strataPaths(ground));
  const months = $derived(alone ? [] : monthMarks(from, end, 6));
  const stone = $derived(xy.at(-1)!);
  const setXy = $derived(sets.map((p) => ({ x: xOf(p.date), y: scale.y(p.e1rm) })));
  const dots = $derived(dotsPath(setXy.filter((_, i) => sets[i].kind !== 'single')));
  const singles = $derived(setXy.filter((_, i) => sets[i].kind === 'single'));
  const records = $derived(recordSpots(xy, (i) => points[i].record, alone ? xy : ground));

  const at = $derived(pick !== null && pick < days.length ? pick : null);
  const own = $derived(at === null ? '' : dotsPath(days[at].sets.map((i) => setXy[i])));

  let box = $state<HTMLDivElement | null>(null);
  let start: { x: number; y: number } | null = null;
  /** A finger went along the hill, so the click its release makes picks nothing anew. */
  let drawn = false;
  let mouse = false;

  function dayAt(event: MouseEvent): number | null {
    if (!box) return null;
    const rect = box.getBoundingClientRect();
    const day = nearestDay(
      xy.map((p) => p.x),
      toChartX(event.clientX, rect.left, rect.width),
    );
    return day < 0 ? null : day;
  }

  function down(event: PointerEvent): void {
    start = { x: event.clientX, y: event.clientY };
    drawn = false;
    mouse = event.pointerType === 'mouse';
  }

  /** A mouse reads the hill by passing over it; a finger only once it goes sideways, since one on its way down the page picks nothing. */
  function move(event: PointerEvent): void {
    if (event.pointerType === 'mouse') return void (pick = dayAt(event));
    if (!start) return;
    if (!drawn && Math.abs(event.clientX - start.x) < 8) return;
    if (!drawn) box?.setPointerCapture(event.pointerId);
    drawn = true;
    pick = dayAt(event);
  }

  function click(event: MouseEvent): void {
    if (drawn) return void (drawn = false);
    const day = dayAt(event);
    // Under a mouse the day is picked already, and a click is no way to lose it.
    pick = day === at && !mouse ? null : day;
  }

  function key(event: KeyboardEvent): void {
    const next = stepDay(at, event.key, days.length);
    if (!next) return;
    pick = next.day;
    event.preventDefault();
  }

  const id = $props.id();
</script>

<!-- A finger drags along the hill; a swipe up or down still scrolls the page. The slider
     role is what the arrow keys do: step from day to day, with the day read out. -->
<div
  class="chart"
  bind:this={box}
  role="slider"
  tabindex="0"
  aria-label={label}
  aria-orientation="horizontal"
  aria-valuemin={1}
  aria-valuemax={days.length}
  aria-valuenow={(at ?? days.length - 1) + 1}
  aria-valuetext={describe(at ?? days.length - 1).spoken}
  onpointerdown={down}
  onpointermove={move}
  onpointerup={() => (start = null)}
  onpointercancel={() => (start = null)}
  onclick={click}
  onkeydown={key}
>
  <svg viewBox="0 0 {CHART.width} {CHART.height}" aria-hidden="true">
    <defs>
      <clipPath id="{id}-ground"><path d={area} /></clipPath>
    </defs>

    {#each scale.ticks as tick (tick)}
      <line class="grid" x1="0" x2={CHART.width} y1={scale.y(tick)} y2={scale.y(tick)} />
      <text class="tick" x={CHART.labelX} y={scale.y(tick) - 5}>{tick}</text>
    {/each}

    <path class="area" d={area} />
    <g clip-path="url(#{id}-ground)">
      {#each strata as d, i (i)}<path class="stratum" class:dotted={i > 0} {d} />{/each}
    </g>
    <path class="dots" class:many={sets.length > 300} d={dots} />

    {#each singles as d, i (i)}<circle class="single" cx={d.x} cy={d.y} r="3" />{/each}
    {#each records as d, i (i)}<circle
        class="record"
        cx={d.x}
        cy={d.y}
        r={d.onRidge ? 4.5 : 3}
      />{/each}

    <!-- The stone rests on the last day, not in it. -->
    <g transform="translate({stone.x} {stone.y - STONE * 0.95}) scale({STONE})">
      <path class="stone" d={STONE_PATH} />
      {#each STONE_INCISIONS as d (d)}<path class="crack" {d} />{/each}
    </g>

    {#each months as m (m.x)}
      <text class="month" x={m.x} y={CHART.monthY}>{m.year ?? m.label}</text>
    {/each}

    {#if at !== null}
      <line class="over" x1={xy[at].x} x2={xy[at].x} y1="0" y2={xy[at].y} />
      <line class="under" x1={xy[at].x} x2={xy[at].x} y1={xy[at].y} y2={CHART.bottom} />
      <path class="own" d={own} />
      <circle class="picked" cx={xy[at].x} cy={xy[at].y} r="6" />
    {/if}
  </svg>
</div>

<style>
  .chart {
    touch-action: pan-y;
    cursor: pointer;
  }
  .chart:focus-visible {
    outline-offset: -3px;
  }

  svg {
    display: block;
    width: 100%;
    height: auto;
    overflow: hidden;
  }

  .grid {
    stroke: var(--chart-grid);
    stroke-width: 1;
  }
  .tick,
  .month {
    fill: var(--ink-2);
    font: var(--fw-text) 12px var(--font-text);
    font-variant-numeric: tabular-nums;
  }
  .tick {
    text-anchor: end;
  }
  .month {
    text-anchor: middle;
  }

  .area {
    fill: var(--chart-area);
  }
  .stratum {
    fill: none;
    stroke: var(--chart-strata);
    stroke-width: 1;
    stroke-dasharray: 5 4;
  }
  .dotted {
    stroke-dasharray: 1.5 4;
  }

  .dots,
  .own {
    fill: none;
    stroke: var(--chart-strata);
    stroke-width: 4.5;
    stroke-linecap: round;
  }
  .dots {
    opacity: 0.24;
  }
  .dots.many {
    stroke-width: 2.5;
  }
  .single {
    fill: var(--chart-area);
    stroke: var(--chart-strata);
    stroke-width: 1.8;
  }
  .record {
    fill: var(--laurel-fill);
    stroke: var(--chart-strata);
    stroke-width: 1.8;
  }

  .stone {
    fill: var(--chart-area);
    stroke: var(--chart-strata);
    stroke-width: 0.16;
    stroke-linejoin: round;
  }
  .crack {
    fill: none;
    stroke: var(--chart-strata);
    stroke-width: 0.12;
    stroke-linecap: round;
  }

  .over {
    stroke: var(--chart-line);
    stroke-width: 1.5;
  }
  .under {
    stroke: var(--chart-strata);
    stroke-width: 1.5;
  }
  .picked {
    fill: var(--chart-line);
    stroke: var(--chart-strata);
    stroke-width: 2;
  }
</style>
