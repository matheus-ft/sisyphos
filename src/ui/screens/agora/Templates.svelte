<script lang="ts">
  import { app } from '../../app.svelte';
  import EmptyState from '../../kit/EmptyState.svelte';
  import Icon from '../../kit/Icon.svelte';
  import NavBar from '../../kit/NavBar.svelte';
  import TemplateFolders from '../../train/TemplateFolders.svelte';

  /** Every template, in folders by program, to open and edit, and a new one. */
</script>

<NavBar title="Templates" back={{ onclick: () => app.back({ name: 'more', page: null }) }}>
  {#snippet actions()}
    <button
      class="icon-btn icon-btn-glass"
      aria-label="New template"
      onclick={() => void app.createTemplate()}><Icon name="plus" /></button
    >
  {/snippet}
</NavBar>

{#if app.templates.length === 0}
  <EmptyState
    title="No templates yet"
    line="Save a session as a template, or build one."
    action={{ label: 'Build a template', onclick: () => void app.createTemplate() }}
  />
{:else}
  <TemplateFolders templates={app.templates} />
{/if}
