<script lang="ts">
  import { flushSync } from 'svelte';
  import { fade } from 'svelte/transition';
  import { durationOf } from './motion';
  import { carry, itemOf, listOf, type Drag } from './reorder';

  /**
   * Carrying a card. Cards are taller than the screen, so once one is carried
   * the page steps back behind a blur and every card stands as one line, the
   * one held under the finger. Let go, the page is back with that card in view.
   * Only a finger gets here: the menus move a card for everyone else, so this is
   * hidden from a screen reader.
   *
   * It also holds how a carried item looks, a card's line or a row in the page
   * (`carry` in reorder.ts), so a screen whose rows are carried renders it.
   */
  interface Props {
    /** The cards in order: `data-reorder` elements side by side, as the lines here. */
    items: { name: string; line: string }[];
    onmove: (from: number, to: number) => void;
  }
  let { items, onmove }: Props = $props();

  let shown = $state.raw<Props['items'] | null>(null);
  let page = $state<HTMLElement | null>(null);
  let list = $state<HTMLElement | null>(null);
  let drag: Drag | null = null;

  const names = $derived(items.map((item) => item.name).join('\n'));
  // The cards changed under the finger (a sync, a screen left): the places here are not theirs any more.
  $effect(() => {
    void names;
    return () => drag?.cancel();
  });

  const MARGIN = 28;
  /** The Undo comes up here, over the dock, and is not to cover the card it speaks of. */
  const TOAST = 72;

  /** Takes up the card `held` belongs to, with the finger at `y`; null when it is the only one. */
  export function lift(held: HTMLElement, y: number): Drag | null {
    const card = itemOf(held);
    const cards = card?.parentElement ?? null;
    const from = card ? listOf(cards).indexOf(card) : -1;
    if (!card || from < 0 || items.length < 2) return null;
    // A second card taken up while the first still settles.
    drag?.cancel();
    shown = items;
    flushSync();
    if (!page || !list) return null;
    delete card.dataset.lifted;

    // The line of the card held comes up under the finger, as near as the list fits the screen.
    const line = listOf(list)[from];
    const middle = line.offsetTop + line.offsetHeight / 2;
    const room = page.clientHeight - 2 * MARGIN - list.offsetHeight;
    const top = Math.max(MARGIN, Math.min(y - middle, MARGIN + room));
    list.style.marginTop = `${top}px`;
    page.scrollTop = top + middle - y;

    const mine = carry({
      items: () => listOf(list),
      from,
      y,
      grab: line.offsetHeight / 2,
      scroller: page,
      picture: true,
      onmove: (_, to) => {
        drag = null;
        onmove(from, to);
        flushSync();
        const moved = listOf(cards)[to];
        if (moved) reveal(moved);
      },
      onend: () => {
        if (drag === mine) drag = null;
        shown = null;
      },
    });
    return (drag = mine);
  }

  /** The least scroll that has it in sight, its head before its foot; stops any the change itself began. */
  function reveal(card: HTMLElement): void {
    const padding = getComputedStyle(document.documentElement);
    const above = parseFloat(padding.scrollPaddingTop) || 0;
    const below = window.innerHeight - (parseFloat(padding.scrollPaddingBottom) || 0);
    const { top, bottom } = card.getBoundingClientRect();
    const toHead = top - above - 8;
    const by = toHead < 0 ? toHead : Math.max(0, Math.min(toHead, bottom - below + TOAST));
    window.scrollTo({ top: window.scrollY + by, behavior: 'instant' });
  }
</script>

{#if shown}
  <div
    class="veil"
    aria-hidden="true"
    transition:fade={{ duration: durationOf('--dur-fast') }}
  ></div>
  <div
    bind:this={page}
    class="page"
    aria-hidden="true"
    transition:fade={{ duration: durationOf('--dur-fast') }}
  >
    <ul bind:this={list}>
      {#each shown as item, i (i)}
        <li data-reorder>
          <span class="name">{item.name}</span>
          <span class="line">{item.line}</span>
        </li>
      {/each}
    </ul>
  </div>
{/if}

<style>
  .veil {
    position: fixed;
    inset: 0;
    z-index: var(--z-menu);
    background: color-mix(in srgb, var(--ground) 62%, transparent);
    -webkit-backdrop-filter: blur(22px) saturate(1.4);
    backdrop-filter: blur(22px) saturate(1.4);
  }
  @media (prefers-reduced-transparency: reduce), (prefers-contrast: more) {
    .veil {
      background: var(--ground);
      -webkit-backdrop-filter: none;
      backdrop-filter: none;
    }
  }

  .page {
    position: fixed;
    inset: var(--safe-top) 0 var(--safe-bottom);
    z-index: var(--z-menu);
    overflow-y: auto;
    scrollbar-width: none;
  }
  ul {
    position: relative;
    display: grid;
    gap: var(--space-2);
    max-width: calc(40rem - 2 * var(--gutter));
    margin: 0 auto 28px;
    padding: 0 var(--gutter);
    list-style: none;
  }
  li {
    position: relative;
    display: flex;
    align-items: center;
    gap: var(--space-3);
    min-height: 58px;
    padding: 8px var(--space-4);
    border-radius: 18px;
    background: var(--surface);
    box-shadow: 0 0 0 var(--hairline) var(--line);
  }
  .name {
    flex: 1;
    min-width: 0;
    font-size: 18px;
  }
  .line {
    flex: none;
    font-size: var(--fs-meta);
    color: var(--ink-2);
  }

  /*
   * An item held, carried, making room, coming to rest: marked by longpress.ts
   * and reorder.ts on elements of any component, so the rules are global.
   */
  :global([data-reorder][data-lifted][data-lifted]) {
    /* What it is made of comes nearer the light, rows and all. */
    --surface: var(--float);
    overflow: visible;
    background: var(--surface);
    scale: 1.03;
    box-shadow: var(--shadow-float);
    transition:
      scale var(--dur-fast) var(--ease-out),
      box-shadow var(--dur-fast);
  }
  :global(.swipe[data-lifted]) {
    border-radius: var(--radius-md);
  }
  /* Over what is docked too: it is in the hand. */
  :global([data-reorder][data-carried][data-carried]) {
    position: relative;
    z-index: calc(var(--z-tabbar) + 1);
  }
  /* A card clips its rows to its corners, which would cut the one carried. */
  :global(.card.card:has(> [data-lifted], > [data-carried])) {
    overflow: visible;
  }
  :global([data-reorder][data-aside]) {
    transition: translate var(--dur-base) var(--ease-spring);
  }
  :global([data-reorder][data-settling][data-settling]) {
    transition:
      translate var(--dur-base) var(--ease-spring),
      scale var(--dur-base) var(--ease-spring),
      box-shadow var(--dur-base);
  }
</style>
