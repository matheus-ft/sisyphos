<script lang="ts">
  import { app } from './app.svelte';
  import Icon from './kit/Icon.svelte';

  /**
   * What did not work, over everything, wherever the lifter is: changes on
   * screen that this phone has not stored yet, which the app keeps trying to
   * write, and an action that did not happen, until it has been read.
   */
</script>

{#if app.unsaved > 0 || app.failure}
  <div class="notices">
    {#if app.unsaved > 0}
      <div class="notice glass" role="alert">
        <Icon name="warn" />
        <p>
          <b
            >{app.unsaved === 1
              ? 'A change is not saved yet'
              : `${app.unsaved} changes are not saved yet`}</b
          >
          Still trying. Keep the app open.
          {#if app.unsavedDetail}<small>{app.unsavedDetail}</small>{/if}
        </p>
        <button onclick={app.retryUnsaved}>Try now</button>
      </div>
    {/if}
    {#if app.failure}
      <div class="notice glass" role="alert">
        <Icon name="warn" />
        <p>{app.failure}</p>
        <button onclick={() => (app.failure = null)}>OK</button>
      </div>
    {/if}
  </div>
{/if}

<style>
  .notices {
    position: fixed;
    top: calc(var(--safe-top) + 6px);
    right: 0;
    left: 0;
    z-index: var(--z-notice);
    display: grid;
    gap: 6px;
    max-width: 40rem;
    margin: 0 auto;
    padding: 0 10px;
    pointer-events: none;
  }
  .notice {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    padding: 10px 6px 10px var(--space-4);
    border-radius: 22px;
    font-size: 14px;
    line-height: 1.35;
    pointer-events: auto;
  }
  .notice > :global(.ico) {
    color: var(--danger);
  }
  p {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  b {
    display: block;
    font-size: var(--fs-meta);
    font-weight: var(--fw-strong);
  }
  small {
    display: block;
    font-size: var(--fs-caption);
    color: var(--ink-2);
  }
  button {
    padding: 0 var(--space-3);
    font-size: var(--fs-meta);
    font-weight: var(--fw-strong);
    color: var(--accent);
    white-space: nowrap;
  }
</style>
