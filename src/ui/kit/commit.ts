/**
 * Free text that is saved as it is typed. iOS can end a home-screen app at any
 * moment without telling the page, and a field only reports `change` once it is
 * left, so what is typed is written after a short pause, when the field is
 * left, when the app is put away and when the screen changes: never later.
 *
 *   <textarea use:commit={(text) => app.save({ ...session, notes: text })}>
 */

/** The pause that ends a run of typing. */
const PAUSE_MS = 400;

const waiting = new Set<() => void>();

/** Writes everything typed and not yet written. */
export function commitAll(): void {
  for (const flush of [...waiting]) flush();
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') commitAll();
  });
  window.addEventListener('pagehide', commitAll);
}

type Field = HTMLInputElement | HTMLTextAreaElement;

export function commit(node: Field, write: (text: string) => void) {
  let current = write;
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** What was typed and not written, held here: on the way out the field may already be gone. */
  let typed: string | null = null;

  function flush(): void {
    clearTimeout(timer);
    waiting.delete(flush);
    if (typed === null) return;
    const text = typed;
    typed = null;
    current(text);
  }
  function input(): void {
    typed = node.value;
    waiting.add(flush);
    clearTimeout(timer);
    timer = setTimeout(flush, PAUSE_MS);
  }

  node.addEventListener('input', input);
  node.addEventListener('blur', flush);
  return {
    update(next: (text: string) => void) {
      current = next;
    },
    destroy() {
      flush();
      node.removeEventListener('input', input);
      node.removeEventListener('blur', flush);
    },
  };
}
