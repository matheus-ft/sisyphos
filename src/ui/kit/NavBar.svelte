<script lang="ts">
  import type { Snippet } from 'svelte';
  import Icon, { type IconName } from './Icon.svelte';

  /**
   * The navigation bar every screen starts with. A tab's own screen has a large
   * title that scrolls away under the bar, which then carries it small and
   * centred; a screen opened from another has the small title from the start and
   * a round button back. What scrolls under the bar blurs into it.
   */
  interface Props {
    title: string;
    /** A line under the title. */
    meta?: string;
    /** The large title: a tab's screen. */
    large?: boolean;
    /** Sets the large title as an inscription: the four Greek words. */
    inscription?: boolean;
    /** The way out, at the left. `icon` is `back` unless the screen came up from below (`down`). */
    back?: { onclick: () => void; label?: string; icon?: IconName };
    /** Round buttons (`.icon-btn .icon-btn-glass`) or one text button, at the right. */
    actions?: Snippet;
    /** Something other than words in the middle of the bar. */
    middle?: Snippet;
  }
  let { title, meta, large = false, inscription = false, back, actions, middle }: Props = $props();

  let bar = $state<HTMLElement | null>(null);
  let mark = $state<HTMLElement | null>(null);
  /** The large title has gone under the bar (or, without one, anything has). */
  let under = $state(false);

  $effect(() => {
    if (!mark || !bar) return;
    const seen = new IntersectionObserver(([entry]) => (under = !entry.isIntersecting), {
      rootMargin: `-${bar.offsetHeight}px 0px 0px 0px`,
    });
    seen.observe(mark);
    return () => seen.disconnect();
  });
</script>

<header class="bar on-glass" class:under class:large bind:this={bar}>
  <span class="strip glass-edge"></span>
  <div class="side">
    {#if back}
      <button
        class="icon-btn icon-btn-glass"
        aria-label={back.label ?? 'Back'}
        onclick={back.onclick}><Icon name={back.icon ?? 'back'} /></button
      >
    {/if}
  </div>
  <div class="mid" aria-hidden={large ? 'true' : undefined}>
    {#if middle && !large}
      {@render middle()}
    {:else if large}
      <span class="small">{title}</span>
    {:else}
      <h1 class="small">{title}</h1>
      {#if meta}<p class="sub">{meta}</p>{/if}
    {/if}
  </div>
  <div class="side end">{@render actions?.()}</div>
</header>
{#if large}
  <div class="big" class:beside={actions}>
    <h1 class:inscription lang={inscription ? 'grc-Latn' : undefined}>{title}</h1>
    {#if meta}<p class="meta">{meta}</p>{/if}
    <span class="mark" bind:this={mark}></span>
  </div>
{:else}
  <span class="mark top" bind:this={mark}></span>
{/if}

<style>
  .bar {
    position: sticky;
    top: 0;
    z-index: var(--z-sticky);
    display: grid;
    /* The title is centred while there is room, and gives way to the buttons before
       it would run under them. */
    grid-template-columns: minmax(max-content, 1fr) minmax(0, auto) minmax(max-content, 1fr);
    align-items: center;
    gap: var(--space-2);
    height: calc(var(--bar-h) + var(--safe-top));
    padding: var(--safe-top) var(--gutter) 0;
    pointer-events: none; /* only its buttons: the bar is mostly air */
  }

  .strip {
    position: absolute;
    z-index: -1;
    inset: 0 0 -14px;
    opacity: 0;
    transition: opacity var(--dur-fast);
  }
  .under .strip {
    opacity: 1;
  }
  /* The strip has blurred the page by the time anything is under a button. */
  .bar :global(.icon-btn-glass) {
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }

  .bar :global(button),
  .bar :global(a) {
    pointer-events: auto;
  }

  .side {
    display: flex;
    gap: var(--space-2);
    min-width: var(--tap);
  }
  .end {
    justify-content: flex-end;
  }

  .mid {
    min-width: 0;
    text-align: center;
  }
  .small {
    display: block;
    overflow: hidden;
    font: var(--fw-strong) var(--fs-body) / 1.25 var(--font-text);
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .sub {
    overflow: hidden;
    font-size: var(--fs-foot);
    line-height: 1.25;
    color: var(--ink-2);
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .large .small {
    opacity: 0;
    translate: 0 6px;
    transition:
      opacity var(--dur-fast),
      translate var(--dur-fast) var(--ease-out);
  }
  .large.under .small {
    opacity: 1;
    translate: none;
  }

  /* The large title shares the bar's line, so the buttons sit beside it. */
  .big {
    position: relative;
    margin-top: calc(-1 * var(--bar-h));
    padding: 6px var(--gutter-text) var(--space-3);
  }
  .beside h1 {
    padding-right: 104px;
  }
  .big h1 {
    line-height: 1.2;
  }
  .big .meta {
    margin-top: 1px;
  }

  /* Where the bar's foot is once the large title has gone. */
  .mark {
    position: absolute;
    top: 86px;
    left: 0;
    width: 1px;
    height: 1px;
  }
  .mark.top {
    top: calc(var(--bar-h) + var(--safe-top) + 2px);
  }
</style>
