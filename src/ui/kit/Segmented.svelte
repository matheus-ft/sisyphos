<script lang="ts" generics="T extends string">
  /**
   * A row of mutually exclusive choices, as on the rest of the phone: the
   * chosen one is raised, and the raised piece slides to a new choice.
   */
  interface Props {
    options: readonly { value: T; label: string }[];
    value: T;
    onchange: (value: T) => void;
    /** What is being chosen, for a screen reader: "View". */
    label: string;
    /** Stretch to the container's width; without it, as wide as its words. */
    full?: boolean;
  }
  let { options, value, onchange, label, full = false }: Props = $props();

  const at = $derived(options.findIndex((o) => o.value === value));
</script>

<div
  class="seg"
  class:full
  role="group"
  aria-label={label}
  style:--n={options.length}
  style:--at={at}
>
  {#if at >= 0}<span class="thumb" aria-hidden="true"></span>{/if}
  {#each options as option (option.value)}
    <button
      type="button"
      aria-pressed={option.value === value}
      onclick={() => onchange(option.value)}>{option.label}</button
    >
  {/each}
</div>

<style>
  .seg {
    position: relative;
    display: inline-grid;
    grid-template-columns: repeat(var(--n), minmax(0, 1fr));
    height: 40px;
    padding: 3px;
    border-radius: var(--radius-pill);
    background: var(--fill);
  }
  .full {
    display: grid;
  }

  .thumb {
    position: absolute;
    top: 3px;
    bottom: 3px;
    left: 3px;
    width: calc((100% - 6px) / var(--n));
    border-radius: var(--radius-pill);
    background: var(--thumb);
    box-shadow: 0 1px 5px var(--shadow-color);
    translate: calc(var(--at) * 100%);
    transition: translate var(--dur-base) var(--ease-spring);
  }

  button {
    position: relative;
    min-height: 0;
    padding: 0 14px;
    font-size: var(--fs-meta);
    font-weight: var(--fw-medium);
    white-space: nowrap;
  }
  /* The track is 40 tall; what can be tapped is 48. */
  button::after {
    content: '';
    position: absolute;
    inset: -7px 0;
  }
  button[aria-pressed='true'] {
    font-weight: var(--fw-strong);
  }
</style>
