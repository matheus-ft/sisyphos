/**
 * Marks a sticky heading `stuck` while it is held at its place, when things pass
 * under it. An observer whose view ends a pixel below that place sees the heading
 * clipped then, and only then; one further down the page, or gone by, is not.
 */
export function stuck(node: HTMLElement) {
  const top = Math.ceil(parseFloat(getComputedStyle(node).top) || 0) + 1;
  const seen = new IntersectionObserver(
    ([entry]) => {
      const held =
        entry.isIntersecting && entry.intersectionRatio < 1 && entry.boundingClientRect.top < top;
      node.classList.toggle('stuck', held);
    },
    { rootMargin: `-${top}px 0px 0px 0px`, threshold: [0, 0.5, 1] },
  );
  seen.observe(node);
  return { destroy: () => seen.disconnect() };
}
