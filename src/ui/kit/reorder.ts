import { flushSync } from 'svelte';
import { openLayer } from '../layers';
import { durationOf } from './motion';

/**
 * Carrying one item of a list to another place in it: the item follows the
 * finger, the others slide aside, the page scrolls near its edges, and letting
 * go drops it in the gap. A hold starts it (kit/longpress.ts); how a carried
 * item looks is in ReorderLayer.svelte. The rules of where things go are the
 * pure functions here, on boxes measured once, at the start: nothing changes
 * place in the page until the drop.
 */

/** Where an item stands down the list, in px. */
export interface Box {
  top: number;
  height: number;
}

/** What a hold hands the finger to once it moves. After it is over, every call does nothing. */
export interface Drag {
  move: (y: number) => void;
  drop: () => void;
  /** Everything back where it was, nothing saved. */
  cancel: () => void;
}

/** Within this of an edge the page scrolls, faster the closer. */
const EDGE = 72;
/** px per ms, at the edge itself and past it. */
const EDGE_SPEED = 0.9;

/**
 * The place an item carried from `from` would take with its top at `top`: past
 * every neighbour whose middle its leading edge has crossed, so a short item
 * passes a tall one, and a tall a short, after the same small travel.
 */
export function placeAt(boxes: readonly Box[], from: number, top: number): number {
  const bottom = top + boxes[from].height;
  const middle = (b: Box) => b.top + b.height / 2;
  let to = from;
  while (to < boxes.length - 1 && bottom > middle(boxes[to + 1])) to += 1;
  while (to <= from && to > 0 && top < middle(boxes[to - 1])) to -= 1;
  return to;
}

/** How far each item stands from its own place with the one at `from` moved to `to`. */
export function shifts(boxes: readonly Box[], from: number, to: number): number[] {
  const order = boxes.map((_, i) => i);
  order.splice(to, 0, ...order.splice(from, 1));
  const out = boxes.map(() => 0);
  let top = boxes[0]?.top ?? 0;
  order.forEach((i, place) => {
    out[i] = top - boxes[i].top;
    const next = boxes[place + 1];
    // The space after a place is the list's, whatever stands in it.
    const gap = next ? next.top - boxes[place].top - boxes[place].height : 0;
    top += boxes[i].height + gap;
  });
  return out;
}

/** px per ms to scroll with the finger at `y` between the edges; negative is up. */
export function edgeSpeed(y: number, top: number, bottom: number): number {
  // Between edges close together (a tall composer, a phone on its side) each keeps its own third.
  const zone = Math.min(EDGE, (bottom - top) / 3);
  if (zone <= 0) return 0;
  const near = (distance: number) => Math.min(1, Math.max(0, 1 - distance / zone)) ** 2;
  return EDGE_SPEED * (near(bottom - y) - near(y - top));
}

/** Held to the list: past either end it follows the finger less and less, as if on a spring. */
export function tethered(top: number, min: number, max: number): number {
  const pull = (over: number) => (over * 40) / (over + 80);
  if (top < min) return min - pull(min - top);
  if (top > max) return max + pull(top - max);
  return top;
}

// --- the page --------------------------------------------------------------------------

/**
 * An item, whose value says what stands there (a set's id): once that changes
 * under the finger, by a sync, the places are not theirs any more.
 */
const ITEM = '[data-reorder]';

/** The items of the list `item` is in, in order. */
export const listOf = (list: ParentNode | null): HTMLElement[] =>
  list ? [...list.querySelectorAll<HTMLElement>(`:scope > ${ITEM}`)] : [];

/** The item a held element belongs to. */
export const itemOf = (held: Element): HTMLElement | null => held.closest<HTMLElement>(ITEM);

/** Its top as laid out: a lifted item is drawn larger than its place, about its middle. */
function topOf(el: HTMLElement): number {
  const { top, height } = el.getBoundingClientRect();
  return top + (height - el.offsetHeight) / 2;
}

interface Carry {
  /** The items as they stand; asked again after the drop, when the list has its new order. */
  items: () => HTMLElement[];
  from: number;
  /** The finger, down the screen, and how far under the item's top it holds it. */
  y: number;
  grab: number;
  /** What scrolls; the page unless given. */
  scroller?: HTMLElement;
  /** Makes the move, at once; returns the place the item has after it, when not `to`. */
  onmove: (from: number, to: number) => number | void;
  /** The list is a picture of what moves (ReorderLayer.svelte), and keeps its own order. */
  picture?: boolean;
  /** The item is at rest, wherever it ended. */
  onend?: () => void;
}

/** An item still settling, to be put at rest before anything is measured again. */
let settling: (() => void) | null = null;

export function carry(options: Carry): Drag {
  settling?.();
  const { from, grab, scroller, onmove, onend } = options;
  const items = options.items();
  const item = items[from];
  const root = scroller ?? document.documentElement;
  const scrolled = () => root.scrollTop;
  const standing = (list: HTMLElement[]) => list.map((el) => el.dataset.reorder).join('\n');
  const stood = standing(items);
  const changed = () => standing(options.items()) !== stood;
  const boxes = items.map((el) => ({ top: topOf(el) + scrolled(), height: el.offsetHeight }));
  const last = boxes[boxes.length - 1];
  const [start, end] = [boxes[0].top, last.top + last.height];
  const padding = getComputedStyle(root);
  /** What is in sight, clear of the bar and of whatever is docked (scroll-padding, app.css). */
  const sight = {
    top: parseFloat(padding.scrollPaddingTop) || 0,
    bottom: window.innerHeight - (parseFloat(padding.scrollPaddingBottom) || 0),
  };

  let y = options.y;
  let to = from;
  let shift = 0;
  let over = false;

  function render(): void {
    const top = tethered(y - grab + scrolled(), start, end - boxes[from].height);
    shift = top - boxes[from].top;
    item.style.translate = `0 ${shift}px`;
    const place = placeAt(boxes, from, top);
    if (place === to) return;
    to = place;
    shifts(boxes, from, to).forEach((by, i) => {
      if (i !== from) items[i].style.translate = by ? `0 ${by}px` : '';
    });
  }

  let frame = 0;
  let then = performance.now();
  function tick(now: number): void {
    if (changed()) return cancel();
    // A frame long in coming does not jump the page.
    const speed = edgeSpeed(y, sight.top, sight.bottom) * Math.min(now - then, 32);
    then = now;
    // Only as far as the list goes: there is nowhere to drop it beyond.
    const more =
      speed > 0 ? end > sight.bottom + scrolled() - 8 : start < sight.top + scrolled() + 8;
    if (speed !== 0 && more) {
      root.scrollBy({ top: speed, behavior: 'instant' });
      render();
    }
    frame = requestAnimationFrame(tick);
  }

  function clean(el: HTMLElement): void {
    el.style.translate = '';
    for (const mark of ['aside', 'lifted', 'carried', 'settling']) delete el.dataset[mark];
  }

  /** From where it is drawn to `rest`, a shift from its own place, on the spring. */
  function settle(el: HTMLElement, rest: number): void {
    void el.offsetHeight; // Drawn there first, so there is somewhere to come from.
    el.dataset.settling = '';
    delete el.dataset.lifted;
    el.style.translate = rest ? `0 ${rest}px` : '';
    const done = () => {
      clearTimeout(timer);
      settling = null;
      onend?.();
      for (const each of new Set([el, ...items])) clean(each);
    };
    const timer = setTimeout(done, durationOf('--dur-base'));
    settling = done;
  }

  function stop(): boolean {
    if (over) return false;
    over = true;
    cancelAnimationFrame(frame);
    unlayer();
    return true;
  }

  function cancel(): void {
    if (!stop()) return;
    for (const el of items) if (el !== item) el.style.translate = '';
    settle(item, 0);
  }

  function drop(): void {
    if (over) return;
    if (to === from || changed()) return cancel();
    stop();
    const at = boxes[from].top + shift - scrolled();
    const place = onmove(from, to) ?? to;
    flushSync();
    if (options.picture) return settle(item, shifts(boxes, from, to)[from]);
    // The list has its new order, so all stand where they had slid to, except the one let go.
    items.forEach(clean);
    const landed = options.items()[place];
    if (!landed) return onend?.();
    landed.style.translate = `0 ${at - topOf(landed)}px`;
    landed.dataset.lifted = '';
    landed.dataset.carried = '';
    settle(landed, 0);
  }

  const unlayer = openLayer(cancel);
  for (const el of items) if (el !== item) el.dataset.aside = '';
  item.dataset.lifted = '';
  item.dataset.carried = '';
  render();
  frame = requestAnimationFrame(tick);

  return {
    move(next) {
      if (over) return;
      y = next;
      render();
    },
    drop,
    cancel,
  };
}

/** Carries the row held, by its place, among the rows beside it; null when it has none. */
export function carryRow(held: HTMLElement, y: number, onmove: Carry['onmove']): Drag | null {
  const row = itemOf(held);
  const list = row?.parentElement ?? null;
  const items = () => listOf(list);
  if (!row || items().length < 2) return null;
  return carry({ items, from: items().indexOf(row), y, grab: y - topOf(row), onmove });
}
