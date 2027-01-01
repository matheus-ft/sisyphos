<script lang="ts">
  import Boulder from '../kit/Boulder.svelte';

  /** The painted strip over a session: the boulder one notch further up for every set done. */
  interface Props {
    fraction: number;
    done: number;
    of: number;
    /** Finished: the boulder is at the top. */
    arrived: boolean;
    /** "Rebuild, block 2, week 6". */
    label: string | null;
  }
  let { fraction, done, of, arrived, label }: Props = $props();
</script>

<div class="strip glaze" role="group" aria-label="{done} of {of} sets done">
  <div class="hill"><Boulder progress={fraction} {arrived} label={null} /></div>
  <div class="words">
    {#if label}<p class="label">{label}</p>{/if}
    <p class="count"><b class="figure-num">{done}</b> of {of} {of === 1 ? 'set' : 'sets'}</p>
  </div>
</div>

<style>
  .strip {
    display: grid;
    grid-template-columns: minmax(0, 184px) minmax(0, 1fr);
    align-items: end;
    height: 78px;
    margin: 2px var(--gutter) 12px;
    overflow: hidden;
    border-radius: 20px;
  }
  .words {
    display: grid;
    align-content: space-between;
    justify-items: end;
    height: 100%;
    padding: 10px 16px 11px 0;
    font-size: var(--fs-foot);
    line-height: 1.25;
    text-align: right;
    color: var(--ink-2);
  }
  .label {
    display: -webkit-box;
    overflow: hidden;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    text-wrap: balance;
  }
  .count {
    align-self: end;
    grid-row: 2;
    font-size: 14px;
  }
  .count b {
    margin-right: 3px;
    font-size: 32px;
    color: var(--figure-num);
  }
</style>
