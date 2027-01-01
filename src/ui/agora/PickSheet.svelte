<script lang="ts" generics="T extends string">
  import Icon from '../kit/Icon.svelte';
  import Sheet from '../kit/Sheet.svelte';

  /**
   * A short list to choose one from, in a bottom sheet: the library's base
   * lift, tier and muscle filters. The chosen row is marked with a check; the
   * first row clears the filter.
   */
  interface Props {
    open: boolean;
    title: string;
    options: readonly { value: T; label: string; line?: string }[];
    value: T | null;
    /** The row that clears the filter: "Any tier". */
    anyLabel: string;
    onpick: (value: T | null) => void;
    onclose: () => void;
  }
  let { open, title, options, value, anyLabel, onpick, onclose }: Props = $props();

  const rows = $derived([{ value: null, label: anyLabel, line: undefined }, ...options]);
</script>

<Sheet {open} {onclose} label={title}>
  <ul class="group">
    {#each rows as row (row.value)}
      <li class="row-link">
        <button aria-pressed={row.value === value} onclick={() => onpick(row.value)}>
          <span class="grow">
            <span class="t">{row.label}</span>
            {#if row.line}<span class="s">{row.line}</span>{/if}
          </span>
          {#if row.value === value}<span class="act"><Icon name="check" size={20} /></span>{/if}
        </button>
      </li>
    {/each}
  </ul>
</Sheet>

<style>
  .act {
    display: inline-flex;
  }
</style>
