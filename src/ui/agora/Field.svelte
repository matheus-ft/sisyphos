<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { Problem } from '../lifter';

  /**
   * One field of an `EntryForm`. A row of a `.group`: its label at the left,
   * what is typed at the right, and what is wrong with it under both. With
   * `figure` it is the sheet's one number instead, large, on a card of its own.
   */
  interface Props {
    label: string;
    /** The field's name in a `Problem`. */
    name: string;
    problem: Problem | null;
    figure?: boolean;
    /** Said after the figure: "kg". */
    unit?: string;
    /** The input, which takes these attributes. */
    children: Snippet<
      [{ id: string; 'aria-invalid': 'true' | undefined; 'aria-describedby': string | undefined }]
    >;
  }
  let { label, name, problem, figure = false, unit, children }: Props = $props();

  const uid = $props.id();
  const wrong = $derived(problem?.field === name ? problem.text : null);
  const input = $derived({
    id: uid,
    'aria-invalid': wrong ? ('true' as const) : undefined,
    'aria-describedby': wrong ? `${uid}-problem` : undefined,
  });
</script>

<svelte:element this={figure ? 'div' : 'li'} class={figure ? 'card figure' : 'line'}>
  <label for={uid} class:visually-hidden={figure}>{label}</label>
  <span class="input"
    >{@render children(input)}{#if unit}<span class="unit" aria-hidden="true">{unit}</span
      >{/if}</span
  >
  {#if wrong}<p class="problem" id="{uid}-problem" role="alert">{wrong}</p>{/if}
</svelte:element>

<style>
  .line {
    flex-wrap: wrap;
    column-gap: var(--space-4);
    row-gap: 0;
  }
  .input {
    display: flex;
    align-items: baseline;
    justify-content: flex-end;
    min-width: 0;
  }
  .line .input {
    flex: 1;
  }
  .line :global(input:not([type='date'])),
  .line :global(select) {
    flex: 1;
    width: 0;
    min-width: 0;
    padding: 0;
    border-radius: 6px;
    background: none;
    text-align: right;
  }
  .line :global(input:not([type='date']):focus) {
    box-shadow: none;
  }
  .line :global(input[type='date']) {
    min-width: 9.5em;
    padding-inline: 12px;
  }
  .line .unit {
    padding-left: 5px;
    color: var(--ink-2);
  }

  .figure {
    padding-block: var(--space-5);
    text-align: center;
  }
  .figure .input {
    justify-content: center;
  }
  .figure :global(input) {
    box-sizing: content-box;
    field-sizing: content;
    min-width: 1.5ch;
    max-width: 7ch;
    height: 60px;
    padding: 0 10px;
    border-radius: var(--radius-md);
    background: none;
    font: var(--fw-num) 52px / 60px var(--font-num);
    text-align: center;
    caret-color: var(--accent);
  }
  .figure :global(input:focus) {
    background: var(--fill);
    box-shadow: none;
  }
  .figure .unit {
    margin-left: 6px;
    font-size: var(--fs-lead);
    color: var(--ink-2);
  }

  .problem {
    flex-basis: 100%;
    padding-bottom: 6px;
    font-size: var(--fs-meta);
    line-height: var(--lh-snug);
  }
  .figure .problem {
    text-wrap: balance;
    padding: var(--space-2) 0 0;
  }
</style>
