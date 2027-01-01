<script lang="ts">
  import { STANDING, WALKING } from '../art/figures';
  import { DESCENT_LINE, DESCENT_STONE, descentAt, STONE_INCISIONS, STONE_PATH } from '../hill';

  /**
   * The rest as a scene: the stone is back at the foot, and Sisyphos walks down
   * to it as the time passes. Over, he stands beside it. Decoration: the clock
   * above says the same in figures.
   */
  interface Props {
    /** How much of the rest has passed, 0 to 1. */
    fraction: number;
    over: boolean;
  }
  let { fraction, over }: Props = $props();

  /** A walker keeps himself upright: he leans with the slope only this far. */
  const LEAN = 12;

  const at = $derived(descentAt(fraction));
  // `WALKING` is drawn on a slope of 17°.
  const lean = $derived(Math.min(Math.max(at.angle - 17, -LEAN), LEAN));
  const { x, y, r } = DESCENT_STONE;
</script>

<svg viewBox="0 0 390 170" aria-hidden="true">
  <path class="hill" d="{DESCENT_LINE} V170 H0 Z" />
  <path class="inc" d={DESCENT_LINE} transform="translate(0 9)" />
  <path class="inc dot" d={DESCENT_LINE} transform="translate(0 18)" />
  <g transform="translate({x} {y}) scale({r})">
    <path class="stone" d={STONE_PATH} />
    {#each STONE_INCISIONS as d (d)}<path class="crack" {d} />{/each}
  </g>
  {#if over}
    <path class="figure" d={STANDING} transform="translate({x} {y}) scale({r / 100})" />
  {:else}
    <path
      class="figure walking"
      d={WALKING}
      style:transform="translate({at.x}px, {at.y}px) rotate({lean}deg) scale(0.155)"
    />
  {/if}
</svg>

<style>
  svg {
    display: block;
    width: 100%;
  }
  .hill {
    fill: var(--paint-hill, var(--figure));
  }
  .stone {
    fill: var(--paint-stone, var(--figure));
  }
  .figure {
    fill: var(--paint-man, var(--figure));
    fill-rule: evenodd;
  }
  .inc,
  .crack {
    fill: none;
    stroke: var(--on-figure);
    stroke-width: 1;
    stroke-dasharray: 5 4;
    vector-effect: non-scaling-stroke;
  }
  .dot {
    stroke-dasharray: 1.5 4;
  }
  .crack {
    stroke-width: 1.4;
    stroke-dasharray: none;
  }
  .walking {
    transition: transform 1s linear;
  }
  @media (prefers-reduced-motion: reduce) {
    .walking {
      transition: none;
    }
  }
</style>
