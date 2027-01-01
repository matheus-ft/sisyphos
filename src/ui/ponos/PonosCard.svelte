<script lang="ts">
  import { muscleWeights } from '../../metrics/definitions';
  import { shadeLevel } from '../../metrics/weekly';
  import { workloadOf, askedSets } from '../../metrics/workload';
  import type { Session, Template } from '../../model';
  import { app } from '../app.svelte';
  import { plural } from '../history-view';
  import Icon from '../kit/Icon.svelte';
  import {
    expectedOf,
    LEAN_TEXT,
    leanOf,
    maxOn,
    stressText,
    usualSession,
    usualText,
  } from '../ponos';
  import Athlete from '../progress/Athlete.svelte';
  import LiftBar from './LiftBar.svelte';
  import PonosSheet from './PonosSheet.svelte';

  /**
   * What a workout not yet done will cost: the muscles it lands on, its stress,
   * whose work it is, and how that stands to a usual session. Opens the rest.
   */
  type Props = { template: Template; session?: never } | { session: Session; template?: never };
  let { template, session }: Props = $props();

  const sets = $derived(
    session
      ? expectedOf(session, app)
      : askedSets(template?.exercises ?? [], app.library, maxOn(app.oneRms, app.today)),
  );
  const load = $derived(workloadOf(sets, muscleWeights(app.prefs.muscleCounting)));
  // The weekly scale as it is, though one session rarely reaches its deepest shade: these sets
  // are part of a week, and a shade then says the same here as on the Progress figure.
  const levels = $derived(new Map([...load.byMuscle].map(([id, n]) => [id, shadeLevel(n)])));
  const priced = $derived(load.sets > load.unpriced);

  const usual = $derived(usualSession(app.current, app.library, app.today, session?.id));
  const lean = $derived(leanOf(load));
  const means = $derived(
    priced ? (usualText(load.si, usual) ?? (lean && LEAN_TEXT[lean])) : 'No RPE to go by yet',
  );

  let open = $state(false);
</script>

{#if load.sets > 0}
  <button class="card ponos" onclick={() => (open = true)}>
    <!-- A picture of the sheet's athlete: the card is the one thing to tap. -->
    <span class="glaze tile" inert aria-hidden="true"><Athlete {levels} /></span>
    <span class="words">
      <span class="top">
        <b>Ponos</b>
        <span class="means">{means}</span>
        <span class="chev"><Icon name="chev" size={14} /></span>
      </span>
      <span class="sum">
        <span class="figure-num">{priced ? stressText(load.si) : '–'}</span>
        stress, {plural(load.sets, 'set', 'sets')}
      </span>
      <LiftBar {load} />
    </span>
  </button>

  <PonosSheet
    {open}
    onclose={() => (open = false)}
    {sets}
    of={session ? { session } : { template: template!, sets }}
  />
{/if}

<style>
  .ponos {
    display: grid;
    grid-template-columns: 80px minmax(0, 1fr);
    gap: var(--space-3);
    width: calc(100% - 2 * var(--gutter));
    margin-bottom: var(--space-3);
    padding: 10px;
    text-align: left;
    transition: background-color var(--dur-fast);
  }
  .ponos:active {
    background: var(--fill);
    transition-duration: 0ms;
  }

  .tile {
    display: grid;
    align-items: center;
    height: 94px;
    padding: 0 6px;
    border-radius: var(--radius-md);
  }
  /* Two figures this size are plainly a front and a back. */
  .tile :global(figcaption) {
    display: none;
  }
  .tile :global(.figures) {
    gap: 6px;
  }
  .tile :global(figure) {
    max-width: 28px;
  }

  .words {
    display: block;
    align-self: center;
    min-width: 0;
    padding-right: 4px;
  }
  .top {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    font-size: var(--fs-meta);
    line-height: 20px;
  }
  .means {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    font-size: var(--fs-foot);
    text-align: right;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--ink-2);
  }
  .top b {
    font-weight: var(--fw-strong);
  }
  .chev {
    display: grid;
    color: var(--ink-3);
  }
  .sum {
    display: block;
    margin: 2px 0 7px;
    font-size: var(--fs-foot);
    white-space: nowrap;
    color: var(--ink-2);
  }
  .figure-num {
    margin-right: 2px;
    font-size: var(--fs-large);
    color: var(--ink);
  }
</style>
