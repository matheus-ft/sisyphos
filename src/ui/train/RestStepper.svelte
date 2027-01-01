<script lang="ts">
  import type { Exercise } from '../../model';
  import Icon from '../kit/Icon.svelte';
  import { formatClock, restShown, stepTemplateRest } from '../template';
  import { restTargetS } from '../rest';

  /**
   * An exercise's target rest, stepped by 15 seconds. Until the lifter sets
   * one the tier's default is shown as such, and stepping starts from it.
   */
  interface Props {
    exercise: Exercise | undefined;
    /** Seconds; null is the tier's default. */
    value: number | null;
    onchange: (seconds: number | null) => void;
  }
  let { exercise, value, onchange }: Props = $props();

  const standard = $derived(formatClock(restTargetS(exercise?.tier ?? 'acc', null)));
</script>

<div class="card stepper" role="group" aria-label="Target rest">
  <button
    class="icon-btn"
    aria-label="Rest 15 seconds shorter"
    onclick={() => onchange(stepTemplateRest(exercise, value, -1))}
    ><Icon name="minus" stroke={2.4} /></button
  >
  <output class="figure-num" aria-live="polite">{restShown(exercise, value)}</output>
  <button
    class="icon-btn"
    aria-label="Rest 15 seconds longer"
    onclick={() => onchange(stepTemplateRest(exercise, value, 1))}
    ><Icon name="plus" stroke={2.4} /></button
  >
</div>
{#if value === null}
  <p class="group-foot">The usual rest for this exercise, until you change it.</p>
{:else}
  <button class="reset" onclick={() => onchange(null)}>Use the usual {standard}</button>
{/if}

<style>
  .stepper {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .stepper .icon-btn {
    width: 56px;
    height: 56px;
    background: var(--fill);
    color: var(--accent);
  }
  output {
    font-size: var(--fs-stat);
  }
  .reset {
    margin: 0 var(--gutter-text);
    color: var(--accent);
  }
  .group-foot {
    min-height: 36px;
  }
</style>
