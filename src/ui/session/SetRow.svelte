<script lang="ts">
  import Icon, { type IconName } from '../kit/Icon.svelte';
  import Laurel from '../kit/Laurel.svelte';
  import { longpress } from '../kit/longpress';
  import { carryRow } from '../kit/reorder';
  import SwipeRow from '../kit/SwipeRow.svelte';

  /**
   * One set as a line of figures. The whole line is one target: a tap puts the
   * set in the composer, a hold opens its menu or, once the finger
   * moves, carries it; a swipe shows Skip and Remove.
   * Nothing in it is typed into, so nothing in it can be changed by a stray tap.
   */
  interface Props {
    /** The set's, by which the row is known while it is carried. */
    id: string;
    /** "1", or "W" for a warm-up. */
    number: string;
    amount: string;
    unit: string;
    reps: string;
    /** The RPE it felt like, or the one the plan asks. */
    rpe: string;
    state: 'done' | 'pending' | 'skipped';
    /** In the composer now. */
    active: boolean;
    warmup: boolean;
    record: boolean;
    /** Timed work has no reps. */
    timed: boolean;
    /** Read out: "Set 2, 127.5 kg for 5, target 7-8". */
    label: string;
    /** A finished session not being edited: a tap says so. */
    onselect: () => void;
    onmenu: (anchor: HTMLElement) => void;
    /** Carried from one place among the exercise's sets to another; absent, it stays put. */
    onreorder?: (from: number, to: number) => void;
    actions: { label: string; icon: IconName; danger?: boolean; onselect: () => void }[];
  }
  let {
    id,
    number,
    amount,
    unit,
    reps,
    rpe,
    state: is,
    active,
    warmup,
    record,
    timed,
    label,
    onselect,
    onmenu,
    onreorder,
    actions,
  }: Props = $props();

  let row = $state<HTMLElement | null>(null);

  // The set in turn stays in sight above the composer: once, not at each figure typed.
  const entering = $derived(active);
  $effect(() => {
    if (entering) row?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  });
</script>

<SwipeRow {actions} reorder={onreorder && id}>
  <button
    bind:this={row}
    use:longpress={{
      onpress: onmenu,
      drag: onreorder && ((el, y) => carryRow(el, y, onreorder)),
    }}
    class="set {is}"
    class:active
    class:warmup
    class:record
    class:timed
    aria-label={label}
    aria-current={active ? 'true' : undefined}
    onclick={onselect}
  >
    <span class="n">{number}</span>
    {#if is !== 'skipped' || amount || reps || rpe}
      <span class="fig"
        >{amount || '–'}{#if amount && unit}<small>{unit}</small>{/if}</span
      >
      {#if !timed}<span class="fig">{reps || '–'}</span>{/if}
      <span class="fig rpe">{rpe}</span>
    {/if}
    {#if is === 'skipped'}<span class="skipped-word">Skipped</span>{/if}
    <span class="mark">
      {#if record}<Laurel size={18} />
      {:else if is === 'done'}<Icon name="check" size={20} stroke={2.6} />{/if}
    </span>
  </button>
</SwipeRow>

<style>
  .set {
    display: grid;
    grid-template-columns: var(--set-columns);
    align-items: center;
    width: calc(100% - 12px);
    min-height: 52px;
    margin: 0 6px;
    padding: 0 6px;
    border-radius: 16px;
    background: var(--surface);
    color: var(--ink-2);
    text-align: center;
    transition: background-color var(--dur-fast);
    scroll-margin: 120px 0 24px;
  }
  .set:active {
    background: var(--fill);
  }

  .n {
    font-size: var(--fs-meta);
    font-weight: var(--fw-strong);
  }
  .fig {
    font: var(--fw-num) var(--fs-row) / 1 var(--font-num);
    font-variant-numeric: lining-nums tabular-nums;
    white-space: nowrap;
  }
  small {
    margin-left: 3px;
    font: var(--fw-text) var(--fs-caption) / 1 var(--font-text);
    color: var(--ink-2);
  }
  .mark {
    display: grid;
    place-items: center;
    color: var(--success);
  }

  .timed .fig:nth-of-type(2) {
    grid-column: span 2;
  }

  .done {
    color: var(--ink);
  }
  .warmup .fig {
    font-size: 18px;
  }
  .record {
    background: var(--laurel-wash);
  }

  /* What was asked, crossed out, over the word. */
  .skipped .fig {
    text-decoration: line-through;
    font-size: 17px;
  }
  .skipped {
    grid-template-rows: auto;
    align-content: center;
    row-gap: 4px;
  }
  .skipped .n,
  .skipped .mark {
    grid-row: 1 / span 2;
  }
  .skipped .mark {
    grid-column: 5;
  }
  .skipped-word {
    grid-column: 2 / 5;
    font-size: var(--fs-caption);
    line-height: 1.1;
  }

  .active {
    background: var(--fill);
    box-shadow: inset 0 0 0 var(--stroke-strong) var(--accent);
    color: var(--ink);
  }
</style>
