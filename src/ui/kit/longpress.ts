import { closeMenu } from '../overlays.svelte';
import { itemOf, type Drag } from './reorder';

/**
 * A long press, as a Svelte action: a touch held still, or a right click (the
 * context menu, which is also how Android reports a long press). It calls
 * `onpress`, given the element held, instead of letting the phone select text,
 * and swallows the tap the release would make, so holding a row does not also do
 * what tapping it does.
 *
 * With `drag` the item held is lifted, and a finger that then moves without
 * having let go carries it instead (kit/reorder.ts): the menu it opened goes
 * away. That is how the phone's own lists tell the two apart.
 *
 * A field that can be typed in is left alone: holding one is how the phone
 * places the caret and pastes. A long-press zone inside another is its own;
 * the outer one does not fire for it.
 */

/** About what the phone itself waits before a long press. */
export const LONG_PRESS_MS = 450;
/** A finger that moves this far is scrolling, not holding. */
const SLOP = 10;
/** Once held, a finger that moves this far is carrying. */
const CARRY_SLOP = 8;

type Press = (held: HTMLElement) => void;
export interface Hold {
  onpress: Press;
  /** Starts carrying what is held, the finger at `y`; null where there is nowhere to carry it. */
  drag?: (held: HTMLElement, y: number) => Drag | null;
}

function typedIn(target: EventTarget | null): boolean {
  const field = target instanceof Element ? target.closest('input, textarea, select') : null;
  if (!field) return false;
  return !(field as HTMLInputElement).readOnly && !(field as HTMLInputElement).disabled;
}

export function longpress(node: HTMLElement, hold: Press | Hold) {
  const read = (h: Press | Hold): Hold => (typeof h === 'function' ? { onpress: h } : h);
  let options = read(hold);
  let timer: ReturnType<typeof setTimeout> | null = null;
  let from: { x: number; y: number } | null = null;
  /** Fired, so the click the release makes is not a tap. */
  let fired = false;
  /** The finger down, while it is. */
  let pointer: number | null = null;
  /** From the press until every finger is up: the page does not scroll. */
  let still = false;
  let drag: Drag | null = null;
  let lifted: HTMLElement | null = null;
  node.dataset.longpress = '';

  const mine = (target: EventTarget | null) =>
    target instanceof Element && target.closest('[data-longpress]') === node;

  function cancel(): void {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    from = null;
  }

  function fire(): void {
    cancel();
    fired = true;
    // The release's click comes in the same turn as its pointerup, wherever the
    // finger is by then (on what just opened, perhaps); after it, a click is a tap.
    const held = pointer;
    const released = (event: PointerEvent) => {
      if (held !== null && event.pointerId !== held) return;
      window.removeEventListener('pointerup', released);
      window.removeEventListener('pointercancel', released);
      setTimeout(() => (fired = false));
    };
    window.addEventListener('pointerup', released);
    window.addEventListener('pointercancel', released);
    navigator.vibrate?.(10);
    const at = last;
    options.onpress(node);
    if (pointer === null) return;
    still = true;
    if (options.drag) {
      lifted = itemOf(node);
      if (lifted) lifted.dataset.lifted = '';
    }
    follow(at);
  }

  let last = { x: 0, y: 0 };
  let unfollow: (() => void) | null = null;

  /** After the press the finger is this action's alone, wherever it goes: no row beneath slides with it. */
  function follow(at: { x: number; y: number }): void {
    let asked = false;
    const move = (event: PointerEvent) => {
      if (event.pointerId !== pointer) return;
      event.stopPropagation();
      if (!drag && !asked && Math.hypot(event.clientX - at.x, event.clientY - at.y) > CARRY_SLOP) {
        asked = true;
        drag = options.drag?.(node, at.y) ?? null;
        if (drag) closeMenu();
      }
      drag?.move(event.clientY);
    };
    const up = (event: PointerEvent) => {
      if (event.pointerId !== pointer) return;
      const carried = letGo();
      if (!carried) return;
      // The mouse's click lands on whatever holds both ends of the way it went.
      const swallow = (click: Event) => click.stopPropagation();
      window.addEventListener('click', swallow, true);
      setTimeout(() => window.removeEventListener('click', swallow, true));
      carried.drop();
    };
    const lost = () => letGo()?.cancel();
    const second = (event: PointerEvent) => event.pointerId !== pointer && lost();
    window.addEventListener('pointermove', move, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', lost, true);
    window.addEventListener('pointerdown', second, true);
    unfollow = () => {
      window.removeEventListener('pointermove', move, true);
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('pointercancel', lost, true);
      window.removeEventListener('pointerdown', second, true);
    };
  }

  /** The finger has nothing more to say; returns what it was carrying, to be put down. */
  function letGo(): Drag | null {
    unfollow?.();
    unfollow = null;
    const carried = drag;
    drag = null;
    if (!carried) delete lifted?.dataset.lifted;
    lifted = null;
    pointer = null;
    return carried;
  }

  function down(event: PointerEvent): void {
    fired = false;
    still = false;
    if (event.button !== 0 || !mine(event.target) || typedIn(event.target)) return;
    pointer = event.pointerId;
    from = last = { x: event.clientX, y: event.clientY };
    timer = setTimeout(fire, LONG_PRESS_MS);
  }

  function moved(event: PointerEvent): void {
    if (from) last = { x: event.clientX, y: event.clientY };
    if (from && Math.hypot(event.clientX - from.x, event.clientY - from.y) > SLOP) cancel();
  }

  /** Up, or taken by the browser to scroll. */
  function gone(): void {
    cancel();
    pointer = null;
  }

  // A pointer is taken away once the browser scrolls, and only a cancelled
  // touchmove keeps it from starting to (as in kit/dragdown.ts).
  function touchmove(event: TouchEvent): void {
    if (still && event.cancelable) event.preventDefault();
  }
  function touchend(event: TouchEvent): void {
    if (event.touches.length === 0) still = false;
  }

  function click(event: MouseEvent): void {
    if (!fired) return;
    fired = false;
    event.preventDefault();
    event.stopPropagation();
  }

  function contextmenu(event: MouseEvent): void {
    if (!mine(event.target) || typedIn(event.target)) return;
    event.preventDefault();
    // Android raises it at the same moment the timer fires: one press, one call.
    if (!fired) fire();
  }

  node.addEventListener('pointerdown', down);
  node.addEventListener('pointermove', moved);
  node.addEventListener('pointerup', gone);
  node.addEventListener('pointercancel', gone);
  node.addEventListener('pointerleave', cancel);
  node.addEventListener('touchmove', touchmove, { passive: false });
  node.addEventListener('touchend', touchend);
  node.addEventListener('touchcancel', touchend);
  node.addEventListener('click', click, true);
  node.addEventListener('contextmenu', contextmenu);

  return {
    update(next: Press | Hold) {
      options = read(next);
    },
    destroy() {
      cancel();
      letGo()?.cancel();
      node.removeEventListener('pointerdown', down);
      node.removeEventListener('pointermove', moved);
      node.removeEventListener('pointerup', gone);
      node.removeEventListener('pointercancel', gone);
      node.removeEventListener('pointerleave', cancel);
      node.removeEventListener('touchmove', touchmove);
      node.removeEventListener('touchend', touchend);
      node.removeEventListener('touchcancel', touchend);
      node.removeEventListener('click', click, true);
      node.removeEventListener('contextmenu', contextmenu);
    },
  };
}
