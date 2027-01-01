<script lang="ts">
  import type { Snippet } from 'svelte';
  import musclesCsv from '../../library/muscles.csv?raw';
  import { parseMuscles } from '../../library/parse';
  import { app } from '../app.svelte';
  import { ATHLETE_BOX, ATHLETE_VIEWS, figureOf, volumeToken, type AthleteView } from '../athlete';

  /**
   * The athlete, front and back, each muscle coloured by how much it worked, in
   * the look the app wears. A muscle is a button. He stands inside a `.glaze`
   * panel, which he fills.
   */
  interface Props {
    /** Muscle id to volume level, 0 (untrained) to 4. */
    levels: Map<string, number>;
    selected?: string | null;
    onpick?: (muscleId: string) => void;
    /** Shown beneath the figures: the legend. */
    children?: Snippet;
  }
  let { levels, selected = null, onpick, children }: Props = $props();

  const names = new Map(parseMuscles(musclesCsv).map((m) => [m.id, m.name]));
  const look = $derived(app.prefs.look);
  const figures = $derived(
    ATHLETE_VIEWS.map((view) => {
      const figure = figureOf(look, view);
      return { view, ...figure, outline: figure.muscles.find((m) => m.muscle === selected) };
    }),
  );
  const onFront = $derived(new Set(figures[0].muscles.map((m) => m.muscle)));

  /** Keyboard focus, outlined like the selection; a tap's focus is not. */
  let focused = $state<{ view: AthleteView; muscle: string } | null>(null);

  function onkeydown(event: KeyboardEvent, muscle: string): void {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    onpick?.(muscle);
  }
</script>

<div class="athlete">
  <div class="figures">
    {#each figures as { view, bare, muscles, paint, outline } (view)}
      <figure>
        <svg viewBox="0 0 {ATHLETE_BOX.width} {ATHLETE_BOX.height}" class:painted={paint}>
          <path class="bare" d={bare} />
          {#each muscles as { muscle, d } (muscle)}
            <!-- With a group on both figures, the front is its one stop for the keyboard. -->
            <path
              class="muscle"
              role="button"
              tabindex={view === 'back' && onFront.has(muscle) ? -1 : 0}
              aria-label={names.get(muscle) ?? muscle}
              aria-pressed={selected === muscle}
              data-muscle={muscle}
              {d}
              style:--shade="var({volumeToken(levels.get(muscle))})"
              onclick={() => onpick?.(muscle)}
              onkeydown={(e) => onkeydown(e, muscle)}
              onfocus={(e) => {
                if (e.currentTarget.matches(':focus-visible')) focused = { view, muscle };
              }}
              onblur={() => (focused = null)}
            />
          {/each}
          {#if paint}
            <image href={paint} width={ATHLETE_BOX.width} height={ATHLETE_BOX.height} />
          {/if}
          {#if outline}
            <path class="casing" d={outline.d} />
            <path class="selected" d={outline.d} />
          {/if}
          {#if focused?.view === view}
            {@const d = muscles.find((m) => m.muscle === focused?.muscle)?.d}
            <path class="casing" {d} />
            <path class="focus" {d} />
          {/if}
        </svg>
        <figcaption>{view === 'front' ? 'Front' : 'Back'}</figcaption>
      </figure>
    {/each}
  </div>
  {@render children?.()}
</div>

<style>
  .figures {
    display: flex;
    justify-content: center;
    gap: var(--space-4);
  }

  figure {
    flex: 1 1 0;
    max-width: 142px;
    margin: 0;
    text-align: center;
  }

  svg {
    display: block;
    width: 100%;
    height: auto;
    overflow: visible;
  }

  figcaption {
    margin-top: var(--space-2);
    font-size: var(--fs-foot);
    color: var(--ink-2);
  }

  .bare {
    fill: var(--vol-0);
  }

  .muscle {
    fill: var(--shade);
    cursor: pointer;
    outline: none;
    /* An unseen edge, so that a finger on the line between two muscles finds one. */
    stroke: transparent;
    stroke-width: 3;
    pointer-events: all;
    transition: fill var(--dur-base) var(--ease-out);
  }

  /* Under painted lines the colour runs on, as it would, rather than stop short of them. */
  .painted .bare,
  .painted .muscle {
    stroke-width: 1.4;
    stroke-linejoin: round;
  }
  .painted .bare {
    stroke: var(--vol-0);
  }
  .painted .muscle {
    stroke: var(--shade);
    transition:
      fill var(--dur-base) var(--ease-out),
      stroke var(--dur-base) var(--ease-out);
  }

  image,
  .casing,
  .selected,
  .focus {
    pointer-events: none;
  }

  .casing,
  .selected,
  .focus {
    fill: none;
    stroke-linejoin: round;
  }
  .casing {
    stroke: var(--glaze);
    stroke-width: 4;
  }
  .selected,
  .focus {
    stroke: var(--ink);
    stroke-width: 1.8;
  }
  .focus {
    stroke-dasharray: 3 2;
  }

  @media (prefers-reduced-motion: reduce) {
    .muscle,
    .painted .muscle {
      transition: none;
    }
  }
</style>
