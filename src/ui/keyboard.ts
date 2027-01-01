/**
 * The height the on-screen keyboard takes, as `--keyboard` on <html>. iOS lays
 * the keyboard over the page without resizing it, so a sheet fixed to the foot
 * of the screen would hide behind it; sheets and dialogs stand on this instead.
 */
export function watchKeyboard(): () => void {
  const view = window.visualViewport;
  const root = document.documentElement;
  if (!view) return () => {};

  function measure(): void {
    if (!view) return;
    const covered = root.clientHeight - view.height - view.offsetTop;
    // A pinch zoom shrinks the view too, and a few pixels are only rounding.
    const height = view.scale > 1.01 || covered < 80 ? 0 : Math.round(covered);
    root.style.setProperty('--keyboard', `${height}px`);
  }
  view.addEventListener('resize', measure);
  view.addEventListener('scroll', measure);
  return () => {
    view.removeEventListener('resize', measure);
    view.removeEventListener('scroll', measure);
    root.style.removeProperty('--keyboard');
  };
}
