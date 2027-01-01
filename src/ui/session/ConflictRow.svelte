<script lang="ts">
  import { app } from '../app.svelte';
  import Icon from '../kit/Icon.svelte';
  import { routeHash } from '../route';
  import { bannerOf } from '../status';

  /**
   * Conflicts waiting, said during a session too: a line in the page under its
   * bar, where the other screens have a banner over the tabs. Here the foot is
   * the composer's. Nothing else is announced while training (`bannerOf`).
   */
  const banner = $derived(app.status ? bannerOf(app.status, true) : null);
</script>

{#if banner?.action}
  <a class="row" href={routeHash({ name: 'more', page: banner.action.to })}>
    <Icon name="conflict" size={18} />
    <span class="grow">{banner.text}</span>
    <span class="act">{banner.action.label}</span>
  </a>
{/if}

<style>
  .row {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-height: var(--tap);
    margin: 0 var(--gutter) var(--space-1);
    padding: 0 var(--space-1);
    font-size: 14px;
    color: var(--ink-2);
  }
  .row:active {
    opacity: 0.5;
  }
  .row > :global(.ico) {
    color: var(--warning);
  }
  .grow {
    flex: 1;
  }
  .act {
    font-weight: var(--fw-strong);
    color: var(--accent);
  }
</style>
