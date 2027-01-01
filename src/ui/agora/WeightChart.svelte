<script lang="ts">
  import type { BodyweightEntry } from '../../model';
  import { dateScale, monotonePath, monthMarks, niceTicks, scaleLinear } from '../chart';

  /** Bodyweight as a line, inside a `.glaze` panel. The list under it holds the figures. */
  interface Props {
    /** Oldest first, at least two. */
    entries: BodyweightEntry[];
  }
  let { entries }: Props = $props();

  const WIDTH = 343;
  const HEIGHT = 150;
  const LEFT = 20;
  const RIGHT = 292;
  const FOOT = 122;
  /** Past this many the dots would touch, and the line says it alone. */
  const DOTS = 30;

  const from = $derived(entries[0].date);
  const to = $derived(entries[entries.length - 1].date);
  const kgs = $derived(entries.map((e) => e.weight_kg));
  const ticks = $derived(niceTicks(Math.min(...kgs), Math.max(...kgs), 3));
  const y = $derived(scaleLinear(ticks[0], ticks[ticks.length - 1], FOOT, 10));
  /** The hill's own scale, drawn in from its edges: this line starts under the figure above it. */
  const wide = $derived(dateScale(from, to));
  const x = $derived(scaleLinear(wide(from), wide(to), LEFT, RIGHT));
  const points = $derived(entries.map((e) => ({ x: x(wide(e.date)), y: y(e.weight_kg) })));
  const last = $derived(points[points.length - 1]);
  const months = $derived(monthMarks(from, to, 6).map((m) => ({ ...m, x: x(m.x) })));
</script>

<svg viewBox="0 0 {WIDTH} {HEIGHT}" aria-hidden="true">
  {#each ticks as tick (tick)}
    <line class="grid" x1={LEFT} x2={RIGHT + 8} y1={y(tick)} y2={y(tick)} />
    <text class="tick" x={WIDTH - 16} y={y(tick) + 4}>{tick}</text>
  {/each}
  <path class="line" d={monotonePath(points)} />
  {#if points.length <= DOTS}
    {#each points as p (p.x)}<circle class="dot" cx={p.x} cy={p.y} r="2.5" />{/each}
  {/if}
  <circle class="last" cx={last.x} cy={last.y} r="5" />
  {#each months as m (m.x)}
    <text class="month" x={m.x} y={HEIGHT - 6}>{m.year ? `${m.label} ${m.year}` : m.label}</text>
  {/each}
</svg>

<style>
  svg {
    display: block;
    width: 100%;
  }
  .grid {
    stroke: var(--chart-grid);
    stroke-width: 1;
  }
  text {
    font: 12px var(--font-text);
    fill: var(--ink-2);
  }
  .month {
    text-anchor: middle;
  }
  .tick {
    text-anchor: end;
  }
  .line {
    fill: none;
    stroke: var(--clay);
    stroke-width: 2.5;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .dot {
    fill: var(--clay);
  }
  .last {
    fill: var(--chart-line);
  }
</style>
