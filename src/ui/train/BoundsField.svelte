<script lang="ts">
  import Chip from '../kit/Chip.svelte';
  import type { Bounds } from '../template';

  /**
   * A figure of a target: one number, a range ("3" to "5") or a floor ("5" or
   * more). Two short fields, since a range cannot be typed on a number pad.
   */
  interface Props {
    /** "Reps" */
    label: string;
    value: Bounds;
    onchange: (value: Bounds) => void;
    placeholder?: string;
    /** `text` where the number pad lacks a sign the figure needs: 1:30, −10. */
    inputmode?: 'decimal' | 'numeric' | 'text';
    /** What is wrong with it, once a save was tried. */
    problem?: string;
  }
  let {
    label,
    value,
    onchange,
    placeholder = '',
    inputmode = 'decimal',
    problem,
  }: Props = $props();

  const uid = $props.id();
</script>

<div class="bounds" role="group" aria-labelledby="{uid}-label">
  <span class="label" id="{uid}-label">{label}</span>
  <div class="line">
    <input
      class="tabular"
      aria-label={value.orMore ? `${label}, at least` : label}
      aria-invalid={problem ? 'true' : undefined}
      aria-describedby={problem ? `${uid}-problem` : undefined}
      {inputmode}
      {placeholder}
      autocomplete="off"
      enterkeyhint="done"
      value={value.from}
      oninput={(e) => onchange({ ...value, from: e.currentTarget.value })}
    />
    {#if !value.orMore}
      <span class="to" aria-hidden="true">to</span>
      <input
        class="tabular"
        aria-label="{label}, up to"
        {inputmode}
        autocomplete="off"
        enterkeyhint="done"
        value={value.to}
        oninput={(e) => onchange({ ...value, to: e.currentTarget.value })}
      />
    {/if}
    <Chip pressed={value.orMore} onclick={() => onchange({ ...value, orMore: !value.orMore })}
      >or more</Chip
    >
  </div>
  {#if problem}<p class="problem" id="{uid}-problem">{problem}</p>{/if}
</div>

<style>
  .bounds {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 6px;
  }
  .label {
    font-size: var(--fs-meta);
    color: var(--ink-2);
  }
  .line {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }
  input {
    flex: 1;
    min-width: 0;
    font-size: var(--fs-lead);
    text-align: center;
  }
  .to {
    color: var(--ink-2);
  }
  .problem {
    font-size: var(--fs-foot);
  }
</style>
