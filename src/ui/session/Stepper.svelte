<script lang="ts">
  import Icon from '../kit/Icon.svelte';

  /**
   * One figure of the composer between − and +. Holding a button repeats it, so
   * a jump from 60 to 100 kg is not sixteen taps. Tapping the figure asks for
   * the keypad: the field takes `inputmode="none"`, so the phone's own keyboard
   * stays away, while one plugged in still types.
   */
  interface Props {
    value: string;
    /** Under the figure: "kg", "reps". */
    unit: string;
    /** Names the figure and its buttons: "Load", "Reps". */
    label: string;
    /** The keypad is typing into this one. */
    typing: boolean;
    oninput: (text: string) => void;
    onfocus: () => void;
    /** One tap: −1 or +1. The owner decides what a step is. */
    onstep: (direction: 1 | -1) => void;
    /** Makes the unit a button: a tap on it changes it. */
    onunit?: (anchor: HTMLElement) => void;
  }
  let { value, unit, label, typing, oninput, onfocus, onstep, onunit }: Props = $props();

  /** The first repeat waits, so a tap is only a tap. */
  const HOLD_MS = 420;
  const REPEAT_MS = 110;

  let timer: ReturnType<typeof setTimeout> | undefined;

  function stop(): void {
    clearTimeout(timer);
    timer = undefined;
  }
  function repeat(direction: 1 | -1): void {
    onstep(direction);
    timer = setTimeout(() => repeat(direction), REPEAT_MS);
  }
  function press(direction: 1 | -1): void {
    stop();
    onstep(direction);
    timer = setTimeout(() => repeat(direction), HOLD_MS);
  }
  // The pointer does the stepping, so a keyboard's Enter or Space (a click with no pointer) steps here.
  function click(event: MouseEvent, direction: 1 | -1): void {
    if (event.detail === 0) onstep(direction);
  }
  $effect(() => stop);
</script>

{#snippet step(direction: 1 | -1)}
  <button
    class="step"
    aria-label="{direction === 1 ? 'More' : 'Less'} {label.toLowerCase()}"
    onpointerdown={() => press(direction)}
    onpointerup={stop}
    onpointerleave={stop}
    onpointercancel={stop}
    onclick={(e) => click(e, direction)}
    oncontextmenu={(e) => e.preventDefault()}
    ><Icon name={direction === 1 ? 'plus' : 'minus'} stroke={2.4} /></button
  >
{/snippet}

<div class="stepper" class:typing>
  {@render step(-1)}
  <label class="value">
    <input
      class="figure-num"
      inputmode="none"
      aria-label={label}
      autocomplete="off"
      placeholder="–"
      {value}
      {onfocus}
      oninput={(e) => oninput(e.currentTarget.value)}
    />
    {#if onunit}
      <button
        class="unit pick"
        aria-label="Unit, {unit}. Change"
        onclick={(e) => onunit(e.currentTarget)}
        >{unit}<Icon name="down" size={10} stroke={2.6} /></button
      >
    {:else}
      <span class="unit">{unit}</span>
    {/if}
  </label>
  {@render step(1)}
</div>

<style>
  .stepper {
    display: grid;
    grid-template-columns: 50px minmax(0, 1fr) 50px;
    align-items: stretch;
    height: 72px;
    border-radius: 22px;
    background: var(--fill);
  }
  .typing {
    box-shadow: inset 0 0 0 var(--stroke-strong) var(--accent);
  }

  .step {
    display: grid;
    place-items: center;
    color: var(--accent);
    border-radius: inherit;
    transition: background-color var(--dur-press);
    -webkit-touch-callout: none;
  }
  .step:active {
    background: var(--fill-strong);
  }

  .value {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    min-width: 0;
    text-align: center;
  }
  input {
    width: 100%;
    min-height: 0;
    padding: 0;
    border-radius: 0;
    background: none;
    font-size: var(--fs-entry);
    font-weight: var(--fw-display);
    line-height: 1.1;
    text-align: center;
    caret-color: transparent;
  }
  input:focus {
    box-shadow: none;
  }
  .unit {
    font-size: var(--fs-caption);
    line-height: 1.2;
    color: var(--ink-2);
  }
  .pick {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: 3px;
    min-height: 0;
    color: var(--accent);
  }
  /* Down past the foot of the stepper, where nothing else is, so the figure keeps its own height. */
  .pick::after {
    content: '';
    position: absolute;
    inset: -10px -14px -20px;
  }
  .pick:active {
    opacity: 0.5;
  }
</style>
