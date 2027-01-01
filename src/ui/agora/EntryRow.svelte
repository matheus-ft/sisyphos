<script lang="ts">
  import type { Snippet } from 'svelte';
  import SwipeRow from '../kit/SwipeRow.svelte';

  /**
   * A row of entries typed by hand (weigh-ins, maxes): a tap opens it to be
   * changed, a swipe deletes it. Goes in a `.group`.
   */
  interface Props {
    /** Date and figure at the left and right, as `.grow` and `.v`. */
    children: Snippet;
    onopen: () => void;
    ondelete: () => void;
  }
  let { children, onopen, ondelete }: Props = $props();
</script>

<li class="row-link entry">
  <SwipeRow actions={[{ label: 'Delete', icon: 'trash', danger: true, onselect: ondelete }]}>
    <button aria-haspopup="dialog" onclick={onopen}>{@render children()}</button>
  </SwipeRow>
</li>

<style>
  .entry > :global(*) {
    flex: 1;
    min-width: 0;
  }
  button {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    width: 100%;
    min-height: 56px;
    padding: 7px var(--space-4);
    background: var(--surface);
    text-align: left;
  }
  button:active {
    background: linear-gradient(var(--fill), var(--fill)) var(--surface);
  }
</style>
