<script lang="ts">
  import { dismissToast, overlays } from '../overlays.svelte';
  import Toast from './Toast.svelte';

  /**
   * Shows the toast asked for in overlays.svelte.ts just above whatever is
   * docked at the foot of the screen (`--dock`, which the shell and the session
   * set), so it never covers a control that stays put. One with an action stays
   * long enough to be read and reached.
   */
  const PLAIN_MS = 4_000;
  const ACTION_MS = 7_000;
  /** A toast comes up under a finger still tapping: its Undo waits for it to settle. */
  const SETTLE_MS = 400;

  let settled = $state<number | null>(null);
  $effect(() => {
    const id = overlays.toast?.id;
    if (id === undefined) return;
    const timer = setTimeout(() => (settled = id), SETTLE_MS);
    return () => clearTimeout(timer);
  });

  $effect(() => {
    const toast = overlays.toast;
    if (!toast) return;
    const timer = setTimeout(
      () => {
        if (overlays.toast?.id === toast.id) dismissToast();
      },
      toast.duration ?? (toast.action ? ACTION_MS : PLAIN_MS),
    );
    return () => clearTimeout(timer);
  });

  function run(action: () => void): void {
    dismissToast();
    action();
  }
</script>

{#if overlays.toast}
  {@const toast = overlays.toast}
  {#key toast.id}
    <div
      class="host"
      class:settled={settled === toast.id}
      class:covered={overlays.covered === toast.id}
    >
      <Toast
        message={toast.message}
        strong={toast.strong}
        action={toast.action
          ? { label: toast.action.label, run: () => run(toast.action!.run) }
          : undefined}
      />
    </div>
  {/key}
{/if}

<style>
  .host {
    position: fixed;
    right: var(--gutter);
    bottom: calc(var(--dock, var(--safe-bottom)) + 12px);
    left: var(--gutter);
    z-index: var(--z-toast);
    pointer-events: none; /* only the pill itself */
  }
  .covered {
    z-index: calc(var(--z-sheet) - 1);
  }
  .settled > :global(*) {
    pointer-events: auto;
  }
</style>
