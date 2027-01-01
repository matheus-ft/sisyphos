/**
 * What is open over the screen: a sheet, the rest, a menu, a question. Each
 * registers how it closes, so that Back (the phone's edge swipe, a browser's
 * button) and Escape close the one on top and leave the rest where it was.
 */
const layers: (() => void)[] = [];

/** Registers a layer now open; returns what to call once it has closed. */
export function openLayer(close: () => void): () => void {
  layers.push(close);
  return () => {
    const at = layers.lastIndexOf(close);
    if (at !== -1) layers.splice(at, 1);
  };
}

/** Closes the layer on top; false when nothing is open. */
export function closeTopLayer(): boolean {
  const close = layers.at(-1);
  if (!close) return false;
  close();
  return true;
}
