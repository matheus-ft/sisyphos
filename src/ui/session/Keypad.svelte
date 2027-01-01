<script lang="ts">
  import Icon from '../kit/Icon.svelte';
  import type { Key } from './composer';

  /**
   * The composer's own keys, in the place of the RPE chips while a figure is
   * being typed: nothing covers the figure or the sets above it, as the phone's
   * keyboard would.
   */
  interface Props {
    /** The key at the lower left: a decimal point, a colon for a time, or none for reps. */
    separator: '.' | ':' | null;
    /** The unit being typed in, on a key that changes it; none for reps and times. */
    unit?: string;
    /** What the last key does: on to the reps, or back to the chips. */
    next: 'Reps' | 'Done';
    onkey: (key: Key) => void;
    onunit?: (anchor: HTMLElement) => void;
    onnext: () => void;
  }
  let { separator, unit, next, onkey, onunit, onnext }: Props = $props();

  const DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;
</script>

<!-- A tap on a key leaves the figure focused, so a plugged-in keyboard goes on typing. -->
<div class="keypad" role="group" aria-label="Keypad" onpointerdown={(e) => e.preventDefault()}>
  <div class="digits">
    {#each DIGITS as digit (digit)}
      <button onclick={() => onkey(digit)}>{digit}</button>
    {/each}
    {#if separator}
      <button aria-label={separator === '.' ? 'Point' : 'Colon'} onclick={() => onkey(separator)}
        >{separator}</button
      >
    {:else}<span></span>{/if}
    <button onclick={() => onkey('0')}>0</button>
    <button class="side" aria-label="Delete" onclick={() => onkey('delete')}
      ><Icon name="backspace" size={24} /></button
    >
  </div>
  <div class="column">
    {#if onunit}
      <button
        class="side unit"
        aria-label="Unit, {unit}. Change"
        onclick={(e) => onunit(e.currentTarget)}>{unit}<Icon name="down" size="sm" /></button
      >
    {/if}
    <button class="next" onclick={onnext}>{next}</button>
  </div>
</div>

<style>
  .keypad {
    display: grid;
    grid-template-columns: minmax(0, 3fr) minmax(0, 1fr);
    gap: 6px;
  }
  .digits {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 6px;
  }
  .column {
    display: grid;
    grid-auto-rows: 1fr;
    gap: 6px;
  }

  button {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 2px;
    min-height: 48px;
    border-radius: 14px;
    background: var(--fill);
    font: var(--fw-num) 23px/1 var(--font-num);
  }
  button:active {
    background: var(--fill-strong);
  }
  .side {
    background: none;
    font: var(--fw-medium) var(--fs-body) / 1 var(--font-text);
  }
  .unit {
    color: var(--accent);
  }
  .next {
    background: var(--cta);
    color: var(--cta-ink);
    font: var(--fw-strong) var(--fs-body) / 1 var(--font-text);
  }
  .next:active {
    background: var(--cta-press);
  }
</style>
