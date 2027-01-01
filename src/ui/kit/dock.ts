/**
 * Marks what is docked at the foot of the screen (the tab bar, the set being
 * entered). Its height from the screen's edge goes into `--dock` on <html>,
 * which the page pads itself by, toasts float above and scrolling a set into
 * view stays clear of.
 */
let owner: HTMLElement | null = null;

export function dock(node: HTMLElement) {
  owner = node;
  const root = document.documentElement;

  function measure(): void {
    if (owner !== node) return;
    const height = Math.max(0, root.clientHeight - node.getBoundingClientRect().top);
    root.style.setProperty('--dock', `${Math.round(height)}px`);
  }
  measure();
  const watch = new ResizeObserver(measure);
  watch.observe(node);
  window.addEventListener('resize', measure);

  return {
    destroy() {
      watch.disconnect();
      window.removeEventListener('resize', measure);
      // The next screen's dock may already be up: only its owner lets go of the space.
      if (owner !== node) return;
      owner = null;
      root.style.removeProperty('--dock');
    },
  };
}
