<script lang="ts">
  import type { Template } from '../../model';
  import { app } from '../app.svelte';
  import Icon from '../kit/Icon.svelte';
  import Sheet from '../kit/Sheet.svelte';
  import { groupTemplates, pinFolder } from '../template';
  import { templateLine } from '../train';

  /** What a session begins from: nothing, or one of the templates, the pinned folder's first. */
  interface Props {
    open: boolean;
    onclose: () => void;
    /** "Plan Friday 1 January" */
    label: string;
    onpick: (from: Template | null) => void;
  }
  let { open, onclose, label, onpick }: Props = $props();

  const templates = $derived(
    pinFolder(groupTemplates(app.templates), app.prefs.pinnedFolder).folders.flatMap((f) =>
      f.blocks.flatMap((b) => b.templates),
    ),
  );
</script>

<Sheet {open} {onclose} {label}>
  <ul class="group">
    <li class="row-link">
      <button onclick={() => onpick(null)}>
        <span class="grow">
          <span class="t">Empty session</span>
          <span class="s">Add exercises as you go</span>
        </span>
        <Icon name="chev" size="sm" />
      </button>
    </li>
  </ul>
  {#if templates.length}
    <h3 class="sec">From a template</h3>
    <ul class="group">
      {#each templates as template (template.id)}
        <li class="row-link">
          <button onclick={() => onpick(template)}>
            <span class="grow">
              <span class="t">{template.name}</span>
              <span class="s">{templateLine(template)}</span>
            </span>
            <Icon name="chev" size="sm" />
          </button>
        </li>
      {/each}
    </ul>
  {/if}
</Sheet>
