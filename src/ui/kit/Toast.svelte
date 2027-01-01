<script lang="ts">
  import { fly } from 'svelte/transition';
  import { durationOf, easeSpring } from './motion';

  /**
   * A one-line confirmation, with at most one action (Undo): a pill of glass, as
   * wide as its words. The shell's ToastHost places it and times it; it comes and
   * goes by itself, since glass inside something fading has nothing to blur.
   */
  interface Props {
    message: string;
    strong?: string;
    action?: { label: string; run: () => void };
  }
  let { message, strong, action }: Props = $props();
</script>

<div
  class="toast glass"
  role="status"
  transition:fly|global={{ y: 24, duration: durationOf('--dur-base'), easing: easeSpring }}
>
  <span class="words"
    >{strong ? `${message} ` : message}{#if strong}<b class="tabular">{strong}</b>{/if}</span
  >
  {#if action}
    <button onclick={action.run}>{action.label}</button>
  {/if}
</div>

<style>
  .toast {
    display: flex;
    align-items: center;
    width: fit-content;
    max-width: 100%;
    min-height: 48px;
    margin: 0 auto;
    border-radius: var(--radius-pill);
    font-size: var(--fs-meta);
    line-height: 1.25;
  }

  .words {
    padding: 8px 20px;
  }

  b {
    margin-left: 3px;
    white-space: nowrap;
  }

  button {
    align-self: stretch;
    padding: 0 20px 0 10px;
    color: var(--accent);
    font-weight: var(--fw-strong);
  }
  button:active {
    opacity: 0.5;
  }
</style>
