<script lang="ts">
  import type { Workload } from '../../metrics/workload';
  import { liftColour, liftCosts, LIFT_NAMES } from '../ponos';

  /** A session's stress as one slim bar split by lift, its lifts named under it. */
  interface Props {
    load: Workload;
  }
  let { load }: Props = $props();

  const parts = $derived(liftCosts(load).filter((p) => p.cost.si > 0));
</script>

<span class="bar">
  {#each parts as { lift, cost } (lift)}
    <i style:flex-grow={cost.si} style:--c={liftColour(lift)}></i>
  {/each}
</span>
<span class="names">
  {#each parts as { lift } (lift)}
    <span><i style:--c={liftColour(lift)}></i>{LIFT_NAMES[lift]}</span>
  {/each}
</span>

<style>
  .bar {
    display: flex;
    gap: 2px;
    height: 8px;
    overflow: hidden;
    border-radius: 4px;
    background: var(--fill);
  }
  .bar i {
    flex-basis: 0;
    min-width: 3px;
    background: var(--c);
  }
  .names {
    display: flex;
    gap: 10px;
    height: 16px;
    margin-top: 5px;
    font-size: var(--fs-caption);
    line-height: 16px;
    white-space: nowrap;
    color: var(--ink-2);
  }
  .names span {
    display: flex;
    align-items: center;
    gap: 4px;
  }
  .names i {
    width: 8px;
    height: 8px;
    border-radius: 2.5px;
    background: var(--c);
  }
</style>
