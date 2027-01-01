<script lang="ts">
  import { tick, type Snippet } from 'svelte';
  import Button from '../kit/Button.svelte';
  import Sheet from '../kit/Sheet.svelte';
  import type { Problem } from '../lifter';
  import { confirmDialog } from '../overlays.svelte';

  /**
   * The sheet an entry is typed into: Save at the right, × at the left, the
   * fields between (`Field`). Used by weigh-ins, reference maxes, records and
   * meets, so all four read as one. Closed with something typed and not saved,
   * it asks first; what is wrong is said beside its field, which takes the focus.
   */
  interface Props {
    open: boolean;
    title: string;
    /** Something here differs from what is saved. */
    dirty: boolean;
    problem: Problem | null;
    full?: boolean;
    /** Resolves once the write has: until then Save cannot be pressed twice. */
    onsubmit: () => Promise<void>;
    onclose: () => void;
    children: Snippet;
  }
  let { open, title, dirty, problem, full = false, onsubmit, onclose, children }: Props = $props();

  const id = $props.id();
  let form = $state<HTMLFormElement | null>(null);
  let saving = $state(false);
  let asking = false;

  $effect(() => {
    if (!problem || !form) return;
    void tick().then(() => form?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
  });

  async function submit(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (saving) return;
    saving = true;
    try {
      await onsubmit();
    } finally {
      saving = false;
    }
  }

  async function leave(): Promise<void> {
    if (asking || saving) return;
    if (dirty) {
      asking = true;
      const discard = await confirmDialog({
        title: 'Discard what you entered?',
        confirmLabel: 'Discard',
        cancelLabel: 'Keep editing',
        danger: true,
      });
      asking = false;
      if (!discard) return;
    }
    onclose();
  }
</script>

<Sheet {open} onclose={leave} label={title} {full}>
  {#snippet action()}
    <Button variant="primary" type="submit" form="{id}-form" disabled={saving}>Save</Button>
  {/snippet}
  <form id="{id}-form" bind:this={form} novalidate onsubmit={submit}>
    {@render children()}
  </form>
</Sheet>

<style>
  form {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    padding-top: var(--space-2);
  }
</style>
