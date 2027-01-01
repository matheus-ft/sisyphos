<script lang="ts">
  import { untrack } from 'svelte';
  import { Tween } from 'svelte/motion';
  import { PUSHING, STANDING, SUMMIT_HILL, SUMMIT_STONE } from '../art/figures';
  import {
    BOULDER_RADIUS,
    FRIEZE_RADIUS,
    HILL_PATH,
    HILL_TOP,
    RIDGE_LINE,
    STONE_INCISIONS,
    STONE_PATH,
    SUMMIT_PATH,
    gloryStrokes,
    poseAt,
  } from '../hill';
  import { durationOf, easeRoll } from './motion';

  /**
   * The hill and the boulder: a session's progress as the stone Sisyphos
   * pushes up, one notch per set. One drawing at three sizes:
   *
   * - `header`: the strip over a session, as wide as its box;
   * - `frieze`: the same with a bigger stone, the full width of Train's card;
   * - `hero`: the finish screen's scene, edge to edge, the stone at the summit.
   *
   * A change of `progress` rolls the stone there over --dur-roll. When
   * `arrived` turns true (or a hero mounts) the stone rolls the rest of the
   * way, Sisyphos stands, the stone settles and the strokes of glory draw in.
   * Under prefers-reduced-motion it shows the final state at once.
   */
  interface Props {
    /** 0 to 1, as `boulderProgress` in finish.ts measures it. */
    progress?: number;
    /** At the top: standing pose, settle, glory. A hero is always arrived. */
    arrived?: boolean;
    size?: 'header' | 'frieze' | 'hero';
    /**
     * The accessible name; by default "Boulder N percent of the way up the
     * hill". Null makes the drawing decoration, for when words beside it say
     * the same.
     */
    label?: string | null;
  }
  let { progress = 0, arrived = false, size = 'header', label }: Props = $props();

  const hero = $derived(size === 'hero');
  const target = $derived(arrived || hero ? 1 : Math.min(Math.max(progress, 0), 1));
  const tween = new Tween(
    untrack(() => target),
    { easing: easeRoll },
  );
  $effect(() => {
    void tween.set(target, { duration: durationOf('--dur-roll') });
  });

  const r = $derived(size === 'frieze' ? FRIEZE_RADIUS : BOULDER_RADIUS);
  const pose = $derived(poseAt(tween.current, r));
  /** Standing once the stone is at the top: the pushing pose would push it over. */
  const standing = $derived((arrived || hero) && tween.current >= 0.999);
  const name = $derived(
    label === undefined
      ? `Boulder ${Math.round(target * 100)} percent of the way up the hill`
      : label,
  );
  /**
   * The strata are the ridge moved down, so at the foot they run below the
   * hill; the drawing overflows its box for the glory strokes, so they are
   * clipped to the hill instead.
   */
  const uid = $props.id();
  const clip = `hill-${uid}`;
</script>

{#snippet stone(scale: number)}
  <g transform="scale({scale})">
    <path class="boulder" d={STONE_PATH} />
    {#each STONE_INCISIONS as d (d)}<path class="boulder-inc" {d} />{/each}
  </g>
{/snippet}

<!-- Drawn over the stone, with a line of ground round him so his hands show on it. -->
{#snippet man(d: string, radius: number)}
  <path class="man" {d} transform="scale({radius / 100})" />
{/snippet}

{#snippet glory(radius: number)}
  {#each gloryStrokes(radius) as d, i (d)}
    <path class="glory draw" style:--i={i} pathLength="1" {d} />
  {/each}
{/snippet}

{#if hero}
  {@const s = SUMMIT_STONE}
  <svg
    class="scene"
    viewBox="150 190 720 450"
    role={name ? 'img' : undefined}
    aria-label={name ?? undefined}
    aria-hidden={name ? undefined : 'true'}
  >
    <path class="hill-fill" d={SUMMIT_HILL} />
    <g transform="translate({s.x} {s.y})">
      <g class="arrive settle">{@render stone(s.r)}</g>
      {@render man(STANDING, s.r)}
      {@render glory(s.r)}
    </g>
  </svg>
{:else}
  <svg
    class="hill"
    viewBox="0 {HILL_TOP} 200 {72 - HILL_TOP}"
    role={name ? 'img' : undefined}
    aria-label={name ?? undefined}
    aria-hidden={name ? undefined : 'true'}
  >
    <defs><clipPath id={clip}><path d={HILL_PATH} /></clipPath></defs>
    <path class="hill-fill" d={HILL_PATH} />
    <g clip-path="url(#{clip})">
      <path class="hill-inc" d={RIDGE_LINE} transform="translate(0 7)" />
      <path class="hill-inc dash" d={RIDGE_LINE} transform="translate(0 14)" />
      <path class="hill-inc dot" d={RIDGE_LINE} transform="translate(0 21)" />
    </g>
    {#if !standing}<path class="summit" d={SUMMIT_PATH} />{/if}
    <g transform="translate({pose.x} {pose.y})">
      <g class="arrive" class:settle={standing}>
        <g transform="rotate({standing ? 0 : pose.angle + pose.roll})">{@render stone(r)}</g>
      </g>
      {#if standing}
        {@render man(STANDING, r)}
        {@render glory(r)}
      {:else}
        <g transform="rotate({pose.angle})">{@render man(PUSHING, r)}</g>
      {/if}
    </g>
  </svg>
{/if}

<style>
  svg {
    display: block;
    width: 100%;
    height: auto;
    overflow: visible;
  }

  .hill-fill {
    fill: var(--paint-hill, var(--figure));
    fill-rule: evenodd;
  }

  /* Lines incised through the figure, down to what it is painted on. */
  .hill-inc {
    fill: none;
    stroke: var(--on-figure);
    stroke-width: 1;
    stroke-linecap: round;
    vector-effect: non-scaling-stroke;
  }

  .dash {
    stroke-dasharray: 5 4;
  }

  .dot {
    stroke-dasharray: 1.5 4;
  }

  .boulder {
    fill: var(--paint-stone, var(--figure));
    stroke: var(--on-figure);
    stroke-width: 0.12;
    paint-order: stroke;
  }

  .boulder-inc {
    fill: none;
    stroke: var(--on-figure);
    stroke-width: 1.1;
    stroke-linecap: round;
    stroke-linejoin: round;
    vector-effect: non-scaling-stroke;
  }
  .scene .boulder-inc {
    stroke-width: 1.8;
  }

  .man {
    fill: var(--paint-man, var(--figure));
    fill-rule: evenodd;
    stroke: var(--on-figure);
    stroke-width: 10;
    stroke-linejoin: round;
    paint-order: stroke;
  }
  .scene .man {
    stroke-width: 6;
  }

  .summit {
    fill: none;
    stroke: var(--accent);
    stroke-width: 1.4;
    stroke-linecap: round;
    stroke-linejoin: round;
    vector-effect: non-scaling-stroke;
  }

  .glory {
    fill: none;
    stroke: var(--accent);
    stroke-width: 1.6;
    stroke-linecap: round;
    vector-effect: non-scaling-stroke;
  }

  .arrive {
    transform-box: fill-box;
    transform-origin: 50% 100%;
  }

  /* The stone overshoots the summit a little and comes to rest. */
  .settle {
    animation: settle var(--dur-settle) var(--ease-settle) both;
  }

  /* Then the strokes of glory draw in, 60ms apart, once it has settled. */
  .draw {
    stroke-dasharray: 1;
    stroke-dashoffset: 1;
    animation: draw var(--dur-base) var(--ease-out) forwards;
    animation-delay: calc(var(--dur-settle) + var(--i) * 60ms);
  }

  @keyframes settle {
    0% {
      transform: translateY(-7px) rotate(-7deg);
    }
    55% {
      transform: translateY(1.5px) rotate(1.5deg);
    }
    100% {
      transform: none;
    }
  }

  @keyframes draw {
    to {
      stroke-dashoffset: 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .settle {
      animation: none;
    }

    .draw {
      animation: none;
      stroke-dashoffset: 0;
    }
  }
</style>
