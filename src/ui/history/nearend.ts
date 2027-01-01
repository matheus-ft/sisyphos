/**
 * On the last thing in a long list: calls `grow` once it is within a screen or
 * two of view. An observer speaks only when that changes, so key the element by
 * the list's length: each longer list gets a fresh one, which asks again.
 */
export function nearEnd(node: HTMLElement, grow: () => void) {
  const seen = new IntersectionObserver(([entry]) => entry.isIntersecting && grow(), {
    rootMargin: '1200px 0px',
  });
  seen.observe(node);
  return { destroy: () => seen.disconnect() };
}
