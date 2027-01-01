<script lang="ts">
  import { fade } from 'svelte/transition';
  import { openLayer } from '../layers';
  import { closeMenu, overlays, type MenuItem } from '../overlays.svelte';
  import Icon from './Icon.svelte';
  import { durationOf, easeSpring } from './motion';

  /**
   * Draws the menu asked for through `openMenu`, grown from what it acts on:
   * under it, or over it where there is more room. A tap anywhere else only
   * closes it, and does nothing to what was tapped.
   */
  const MARGIN = 12;

  let panel = $state<HTMLElement | null>(null);
  let at = $state<{ top: number; left: number; origin: string } | null>(null);
  const menu = $derived(overlays.menu);

  $effect(() => {
    if (!menu || !panel) return;
    const { from } = menu;
    const { offsetWidth: w, offsetHeight: h } = panel;
    const [vw, vh] = [window.innerWidth, window.innerHeight];
    const right = (from.left + from.right) / 2 > vw / 2;
    const left = right ? from.right - w : from.left;
    const below = vh - from.bottom - MARGIN;
    const under = below >= h || below >= from.top;
    const top = under ? from.bottom + 6 : from.top - h - 6;
    at = {
      left: Math.min(Math.max(left, MARGIN), vw - w - MARGIN),
      top: Math.min(Math.max(top, MARGIN), Math.max(MARGIN, vh - h - MARGIN)),
      origin: `${right ? 'right' : 'left'} ${under ? 'top' : 'bottom'}`,
    };
    panel.focus({ preventScroll: true });
    return () => (at = null);
  });

  $effect(() => {
    if (menu) return openLayer(closeMenu);
  });

  function run(item: MenuItem): void {
    closeMenu();
    item.onselect();
  }

  function keydown(event: KeyboardEvent): void {
    if (!menu || !panel) return;
    if (event.key === 'Tab') {
      event.preventDefault();
      closeMenu();
      return;
    }
    const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
    if (step === 0) return;
    event.preventDefault();
    const items = [...panel.querySelectorAll<HTMLElement>('button:not(:disabled)')];
    const now = items.indexOf(document.activeElement as HTMLElement);
    items[(now + step + items.length) % items.length]?.focus();
  }

  /** Out of its anchor, as the phone's own menus come. */
  function grow(_: Element, { duration }: { duration: number }) {
    return {
      duration,
      easing: easeSpring,
      css: (t: number) => `opacity: ${Math.min(1, t * 1.6)}; scale: ${0.6 + 0.4 * t}`,
    };
  }

  /** Closes on a tap that began on the scrim, not on the lift of the finger that opened the menu. */
  let pressed = false;
</script>

<svelte:window onkeydown={keydown} onresize={closeMenu} />

{#if menu}
  <div
    class="scrim"
    aria-hidden="true"
    onpointerdown={() => (pressed = true)}
    onclick={() => {
      if (pressed) closeMenu();
      pressed = false;
    }}
    transition:fade={{ duration: durationOf('--dur-fast') }}
  ></div>
  <div
    bind:this={panel}
    class="menu glass"
    role="menu"
    aria-label={menu.title ?? 'Actions'}
    tabindex="-1"
    style:left="{at?.left ?? 0}px"
    style:top="{at?.top ?? 0}px"
    style:transform-origin={at?.origin}
    style:visibility={at ? undefined : 'hidden'}
    in:grow={{ duration: durationOf('--dur-base') }}
    out:fade={{ duration: durationOf('--dur-press') }}
  >
    {#if menu.title}<p class="title">{menu.title}</p>{/if}
    {#each menu.groups as group, i (i)}
      <div class="items" role="group">
        {#each group as item (item.label)}
          <button
            role={item.checked === undefined ? 'menuitem' : 'menuitemradio'}
            aria-checked={item.checked}
            class:danger={item.danger}
            disabled={item.disabled}
            onclick={() => run(item)}
          >
            {#if item.checked !== undefined}
              <span class="glyph"
                >{#if item.checked}<Icon name="check" size={18} stroke={2.4} />{/if}</span
              >
            {:else if item.icon}
              <span class="glyph"><Icon name={item.icon} size={20} /></span>
            {/if}
            <span>{item.label}</span>
          </button>
        {/each}
      </div>
    {/each}
  </div>
{/if}

<style>
  .scrim {
    position: fixed;
    inset: 0;
    z-index: var(--z-menu);
    background: light-dark(rgb(23 17 13 / 0.12), rgb(0 0 0 / 0.36));
    touch-action: none;
  }

  .menu {
    position: fixed;
    z-index: var(--z-menu);
    min-width: 230px;
    max-width: min(300px, calc(100vw - 24px));
    max-height: calc(100dvh - 24px);
    overflow-y: auto;
    padding: 6px 0;
    border-radius: 26px;
    outline: none;
  }

  .title {
    padding: 8px 20px 6px;
    font-size: var(--fs-foot);
    color: var(--ink-2);
  }

  .items + .items {
    margin-top: 6px;
    padding-top: 6px;
    border-top: var(--hairline) solid var(--line);
  }

  button {
    display: flex;
    align-items: center;
    gap: 12px;
    width: 100%;
    min-height: 46px;
    padding: 6px 20px;
    text-align: left;
    line-height: 1.25;
  }
  button:active:not(:disabled),
  button:focus-visible {
    background: var(--fill);
    outline: none;
  }
  button:disabled {
    color: var(--ink-3);
  }
  .danger {
    color: var(--danger);
  }

  .glyph {
    display: grid;
    flex: none;
    place-items: center;
    width: 22px;
    height: 22px;
  }
</style>
