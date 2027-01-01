/**
 * Lets a panel that came up from the foot of the screen be dragged down to
 * close it, from anywhere on it once what it scrolls is at its top. Nothing
 * beneath the panel scrolls meanwhile.
 *
 * On touch events rather than pointer events: the browser takes a pointer away
 * the moment it starts to scroll, and only a cancelled touchmove stops it
 * scrolling (or the page beneath) in the first place.
 */
interface Options {
  /** What scrolls inside the panel, if anything does. */
  scroller?: () => HTMLElement | null;
  /** How far down it is dragged, in px, and whether a finger holds it there. */
  ondrag: (px: number, held: boolean) => void;
  onclose: () => void;
}

/** Dragged past this share of its height, or flicked, it closes when let go. */
const CLOSE_SHARE = 0.3;
/** px per ms. */
const FLICK = 0.5;

export function dragDown(node: HTMLElement, options: Options) {
  let { scroller, ondrag, onclose } = options;
  let start: { x: number; y: number; t: number } | null = null;
  /** Whether this touch drags the panel; null until it has moved far enough to say. */
  let mine: boolean | null = null;
  let drag = 0;

  function down(event: TouchEvent): void {
    const t = event.touches[0];
    start = event.touches.length === 1 ? { x: t.clientX, y: t.clientY, t: event.timeStamp } : null;
    mine = null;
    drag = 0;
  }

  function move(event: TouchEvent): void {
    if (!start) return;
    const t = event.touches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (mine === null) {
      if (Math.hypot(dx, dy) < 6) return;
      const sideways = Math.abs(dx) > Math.abs(dy);
      const body = scroller?.() ?? null;
      const inScroller = body?.contains(event.target as Node) ?? false;
      const atTop = !inScroller || (body?.scrollTop ?? 0) <= 0;
      mine = !sideways && dy > 0 && atTop;
      if (mine) {
        start = { x: t.clientX, y: t.clientY, t: event.timeStamp };
        if (event.cancelable) event.preventDefault();
        ondrag(0, true);
        return;
      }
      // Not the panel's: let its content scroll if it can, but never the page beneath.
      const scrolls = inScroller && body !== null && body.scrollHeight > body.clientHeight + 1;
      if (!scrolls && !sideways && event.cancelable) event.preventDefault();
      if (sideways || scrolls) start = null;
      return;
    }
    if (event.cancelable) event.preventDefault();
    if (!mine) return;
    drag = Math.max(0, dy);
    ondrag(drag, true);
  }

  function up(event: TouchEvent): void {
    if (mine && start) {
      const speed = drag / Math.max(1, event.timeStamp - start.t);
      const closes = drag > node.offsetHeight * CLOSE_SHARE || (speed > FLICK && drag > 24);
      ondrag(closes ? drag : 0, false);
      if (closes) onclose();
    }
    start = null;
    mine = null;
  }

  node.addEventListener('touchstart', down, { passive: true });
  node.addEventListener('touchmove', move, { passive: false });
  node.addEventListener('touchend', up);
  node.addEventListener('touchcancel', up);
  return {
    update(next: Options) {
      ({ scroller, ondrag, onclose } = next);
    },
    destroy() {
      node.removeEventListener('touchstart', down);
      node.removeEventListener('touchmove', move);
      node.removeEventListener('touchend', up);
      node.removeEventListener('touchcancel', up);
    },
  };
}
