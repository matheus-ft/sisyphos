<script lang="ts">
  import { tick, untrack, type Snippet } from 'svelte';
  import { fade, fly } from 'svelte/transition';
  import { openLayer } from '../layers';
  import { overlays } from '../overlays.svelte';
  import { dragDown } from './dragdown';
  import Icon from './Icon.svelte';
  import { durationOf, easeSpring } from './motion';

  /**
   * A bottom sheet over a scrim: pickers, editors, anything that belongs to the
   * screen beneath and goes away again. Dragging it down from anywhere (once its
   * content is at the top), the scrim and the round × close it; the sheet only
   * asks (`onclose`), the owner decides by clearing `open`. A sheet
   * with `action` (Save, Done) puts it at the right of the title and × at the
   * left. Nothing beneath scrolls while it is up, and Back closes it before the
   * screen.
   */
  interface Props {
    open: boolean;
    onclose: () => void;
    /** The sheet's accessible name, and its title unless `title` says otherwise. */
    label: string;
    /** The title shown; null for a sheet that shows none. */
    title?: string | null;
    /** As tall as the screen allows whatever it holds: a form, a list to search. */
    full?: boolean;
    /** What finishes the sheet, a `Button` beside the title. */
    action?: Snippet;
    children: Snippet;
  }
  let { open, onclose, label, title = label, full = false, action, children }: Props = $props();

  let panel = $state<HTMLElement | null>(null);
  let body = $state<HTMLElement | null>(null);
  /** What the content starts below and then scrolls under. */
  let topHeight = $state(0);
  /** How far the sheet has been dragged down, in px. */
  let drag = $state(0);
  let dragging = $state(false);

  $effect(() => {
    if (!open || !panel) return;
    const before = document.activeElement as HTMLElement | null;
    panel.focus({ preventScroll: true });
    drag = 0;
    return () => before?.focus?.({ preventScroll: true });
  });

  $effect(() => {
    if (open) return openLayer(() => onclose());
  });

  // A toast from before the sheet is about the screen beneath, and stays beneath with it.
  $effect(() => {
    if (!open) return;
    overlays.covered = untrack(() => overlays.toast?.id ?? null);
    return () => (overlays.covered = null);
  });

  /** The scrim takes a tap that began on it; the finger that opened the sheet, lifting, is not one. */
  let pressed = false;
</script>

{#if open}
  <div
    class="scrim"
    transition:fade={{ duration: durationOf('--dur-base') }}
    onpointerdown={() => (pressed = true)}
    onclick={() => {
      if (pressed) onclose();
      pressed = false;
    }}
    aria-hidden="true"
  ></div>
  <div
    bind:this={panel}
    use:dragDown={{
      scroller: () => body,
      ondrag: (px, held) => {
        drag = px;
        dragging = held;
      },
      onclose: () => {
        onclose();
        // The owner may keep it: a form that asks before what was typed is lost.
        void tick().then(() => {
          if (open) drag = 0;
        });
      },
    }}
    class="sheet"
    class:dragging
    class:full
    role="dialog"
    aria-modal="true"
    aria-label={label}
    tabindex="-1"
    style:translate={drag ? `0 ${drag}px` : undefined}
    transition:fly={{
      y: '100%',
      opacity: 1,
      duration: durationOf('--dur-enter'),
      easing: easeSpring,
    }}
  >
    <div class="top" bind:offsetHeight={topHeight}>
      <span class="edge glass-edge"></span>
      <span class="grabber" aria-hidden="true"></span>
      {#if title !== null}
        <header class:acting={action}>
          <button class="icon-btn x" aria-label="Close" onclick={onclose}
            ><Icon name="close" size={20} stroke={2.2} /></button
          >
          <h2>{title}</h2>
          <div class="action">{@render action?.()}</div>
        </header>
      {/if}
    </div>
    <div class="body" style:--top={topHeight ? `${topHeight}px` : undefined} bind:this={body}>
      {@render children()}
    </div>
  </div>
{/if}

<style>
  .scrim {
    position: fixed;
    inset: 0;
    z-index: var(--z-sheet);
    background: var(--scrim);
    touch-action: none;
  }

  .sheet {
    --surface: var(--float); /* a card on the sheet still stands off it by night */
    position: fixed;
    right: 0;
    bottom: var(--keyboard, 0px);
    left: 0;
    z-index: var(--z-sheet);
    display: flex;
    flex-direction: column;
    max-width: 40rem;
    max-height: calc(100dvh - var(--safe-top) - 20px - var(--keyboard, 0px));
    margin: 0 auto;
    border-radius: var(--radius-xl) var(--radius-xl) 0 0;
    background: var(--raised);
    box-shadow: var(--shadow-sheet);
    outline: none;
    --top: 67px; /* until it is measured */
    --edge: var(--raised);
    transition: translate var(--dur-base) var(--ease-spring);
  }
  .dragging {
    transition: none;
  }
  .full {
    height: calc(100dvh - var(--safe-top) - 20px - var(--keyboard, 0px));
  }

  /* Over the content, which blurs as it goes under. */
  .top {
    position: relative;
    z-index: 3; /* a list's own search field sticks below it, at 2 */
    flex: none;
  }
  .edge {
    position: absolute;
    z-index: -1;
    inset: 0;
    border-radius: var(--radius-xl) var(--radius-xl) 0 0;
    -webkit-mask: none; /* a search field may stand right under it: it ends where that starts */
    mask: none;
  }
  .grabber {
    display: block;
    width: 36px;
    height: 5px;
    margin: 6px auto 0;
    border-radius: 3px;
    background: var(--ink-3);
    opacity: 0.55;
  }

  header {
    display: grid;
    grid-template-columns: 1fr auto;
    align-items: center;
    gap: var(--space-2);
    padding: 6px var(--gutter) 6px var(--gutter-text);
  }
  header h2 {
    grid-row: 1;
    grid-column: 1;
    font-size: var(--fs-lead);
  }
  .x {
    grid-row: 1;
    grid-column: 2;
    width: 36px;
    height: 36px;
    min-height: 36px;
    margin: 4px;
    background: var(--fill);
    color: var(--ink-2);
  }
  .action {
    display: none;
  }

  /* With something to save, the two ways out stand at opposite ends. */
  .acting {
    grid-template-columns: minmax(64px, 1fr) auto minmax(64px, 1fr);
    padding-inline: var(--gutter);
  }
  .acting h2 {
    grid-column: 2;
    font-size: var(--fs-body);
    text-align: center;
  }
  .acting .x {
    grid-column: 1;
    margin-left: 0;
  }
  .acting .action {
    display: flex;
    grid-row: 1;
    grid-column: 3;
    justify-content: flex-end;
  }

  .body {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    margin-top: calc(-1 * var(--top));
    border-radius: var(--radius-xl) var(--radius-xl) 0 0;
    scroll-padding-top: var(--top);
    padding: calc(var(--top) + var(--space-1)) 0 calc(var(--space-6) + var(--safe-bottom));
    scrollbar-width: none;
  }
</style>
