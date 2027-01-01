<script lang="ts">
  import Button from './Button.svelte';
  import Tondo from './Tondo.svelte';

  /**
   * Nothing here yet: Sisyphos at rest against his stone, a title, one line
   * of plain English and at most one quiet action.
   */
  interface Props {
    title: string;
    line: string;
    action?: { label: string; href?: string; onclick?: () => void };
  }
  let { title, line, action }: Props = $props();
</script>

<div class="empty">
  <Tondo figure="rest" size={148} />
  <h2>{title}</h2>
  <p>{line}</p>
  {#if action}
    <Button variant="quiet" href={action.href} onclick={action.onclick}>{action.label}</Button>
  {/if}
</div>

<style>
  .empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: var(--space-10) var(--space-8) var(--space-6);
    text-align: center;
  }

  h2 {
    margin-top: var(--space-5);
  }

  p {
    max-width: 30ch;
    margin: 6px 0 var(--space-5);
    color: var(--ink-2);
    /* Centred, a one-word last line reads as a mistake. */
    text-wrap: balance;
  }
</style>
