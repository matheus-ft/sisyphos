<script lang="ts" module>
  /** One row open at a time, in the whole app. */
  let closeOpen: (() => void) | null = null;
</script>

<script lang="ts">
  import type { Snippet } from 'svelte';
  import Icon, { type IconName } from './Icon.svelte';

  /**
   * A list row that slides aside to show its actions, as in the phone's Mail.
   * A full swipe runs the last one. It is a short cut: whatever is here is also
   * in the row's menu, which a screen reader and a keyboard use instead, so the
   * actions are hidden from both until the row is open.
   */
  interface Props {
    actions: { label: string; icon: IconName; danger?: boolean; onselect: () => void }[];
    /** Nothing slides: a locked session. */
    disabled?: boolean;
    /** One of a list whose rows are carried to another place, and what this one is (kit/reorder.ts). */
    reorder?: string;
    children: Snippet;
  }
  let { actions, disabled = false, reorder, children }: Props = $props();

  const WIDTH = 74;
  const open = $derived(actions.length * WIDTH);

  /** The finger's travel, as a share of the row, that runs the last action by itself. */
  const FULL = 0.62;

  let x = $state(0);
  let sliding = $state(false);
  let row = $state<HTMLElement | null>(null);
  let from: { x: number; y: number; at: number } | null = null;
  /** How far the finger has pulled it open, in px. */
  let pulled = 0;
  /** It slid, so the click the release makes is not a tap on the row. */
  let slid = false;

  const close = () => (x = 0);

  function down(event: PointerEvent): void {
    if (closeOpen && closeOpen !== close) closeOpen();
    slid = false;
    pulled = 0;
    if (disabled || actions.length === 0 || event.pointerType === 'mouse') return;
    from = { x: event.clientX, y: event.clientY, at: x };
  }

  function move(event: PointerEvent): void {
    if (!from) return;
    const dx = event.clientX - from.x;
    if (!sliding) {
      if (Math.abs(dx) < 10) return;
      // The browser keeps an upright drag for itself (touch-action), so what arrives is sideways.
      if (Math.abs(event.clientY - from.y) > Math.abs(dx)) {
        from = null;
        return;
      }
      sliding = true;
      slid = true;
      row?.setPointerCapture(event.pointerId);
    }
    const to = from.at + dx;
    pulled = -to;
    // Past the last action it follows the finger less and less, as if on a spring.
    x = to > 0 ? to / 4 : to < -open ? -open + (to + open) * 0.6 : to;
  }

  function up(): void {
    if (!from) return;
    from = null;
    if (!sliding) return;
    sliding = false;
    if (pulled > (row?.offsetWidth ?? 320) * FULL) {
      x = 0;
      actions.at(-1)?.onselect();
    } else if (x < -open / 2) {
      x = -open;
      closeOpen = close;
    } else x = 0;
  }

  /** Taken away by the phone (a call, the app left): back where it was, and nothing runs. */
  function lost(): void {
    if (!from) return;
    x = from.at;
    from = null;
    sliding = false;
  }

  function click(event: MouseEvent): void {
    if (!slid && x === 0) return;
    // A tap on a row that is open only closes it.
    event.preventDefault();
    event.stopPropagation();
    if (!slid) close();
    slid = false;
  }

  function run(action: () => void): void {
    close();
    action();
  }
</script>

<div class="swipe" class:open={x < 0} data-reorder={reorder}>
  {#if !disabled && actions.length > 0}
    <div
      class="acts"
      aria-hidden={x === 0 ? 'true' : undefined}
      style:width="{Math.max(open, -x)}px"
    >
      {#each actions as action (action.label)}
        <button
          class:danger={action.danger}
          tabindex={x === 0 ? -1 : undefined}
          onclick={() => run(action.onselect)}
        >
          <Icon name={action.icon} size={20} />
          <span>{action.label}</span>
        </button>
      {/each}
    </div>
  {/if}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    bind:this={row}
    class="content"
    class:sliding
    style:translate="{x}px"
    onpointerdown={down}
    onpointermove={move}
    onpointerup={up}
    onpointercancel={lost}
    onclickcapture={click}
  >
    {@render children()}
  </div>
</div>

<style>
  .swipe {
    position: relative;
    overflow: hidden;
  }

  .content {
    position: relative;
    touch-action: pan-y;
    transition: translate var(--dur-base) var(--ease-spring);
  }
  .sliding {
    transition: none;
  }

  .acts {
    position: absolute;
    inset: 0 0 0 auto;
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: minmax(0, 1fr);
    visibility: hidden;
  }
  .open .acts {
    visibility: visible;
  }

  button {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 1px;
    background: light-dark(#8a7f77, #5a4c43);
    color: #ffffff;
    font-size: 12px;
    font-weight: var(--fw-medium);
  }
  .danger {
    background: light-dark(#c01f37, #b3263c);
  }
</style>
