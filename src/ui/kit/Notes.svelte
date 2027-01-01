<script lang="ts">
  import { untrack } from 'svelte';
  import { commit } from './commit';

  /**
   * A free-text note, in a field that grows with its text and saves as it is
   * typed (kit/commit.ts). What arrives from another device while the lifter is
   * typing waits until they are done, rather than replacing their words.
   */
  interface Props {
    id: string;
    value: string;
    /** Names the field for a screen reader. */
    label: string;
    placeholder?: string;
    rows?: number;
    onchange: (text: string) => void;
  }
  let { id, value, label, placeholder = '', rows = 2, onchange }: Props = $props();

  let text = $state(untrack(() => value));
  let typing = $state(false);
  $effect(() => {
    if (!typing) text = value;
  });
</script>

<textarea
  {id}
  {rows}
  {placeholder}
  aria-label={label}
  autocapitalize="sentences"
  bind:value={text}
  use:commit={onchange}
  onfocus={() => (typing = true)}
  onblur={() => (typing = false)}></textarea>

<style>
  textarea {
    field-sizing: content;
  }
</style>
