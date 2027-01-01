<script lang="ts">
  import { app } from '../app.svelte';
  import { dateInYear, formatKg, meetBest, labourTabs, recordRows, resolveTab } from '../athloi';
  import EmptyState from '../kit/EmptyState.svelte';
  import Icon from '../kit/Icon.svelte';
  import Laurel from '../kit/Laurel.svelte';
  import LiftTabs from '../kit/LiftTabs.svelte';

  /**
   * A record-keeping lift's best weight at each rep count from 1 to 10, from
   * sessions and by hand together; above them, its best at a meet, which is
   * none of them. A hand-entered record and the meet link to the pages that
   * edit them.
   */
  interface Props {
    today: string;
    picked: string | null;
    onpick: (id: string) => void;
  }
  let { today, picked, onpick }: Props = $props();

  const tabs = $derived(labourTabs(app.records, app.library, app.meets));
  const chosen = $derived(resolveTab(tabs, picked));
  const rows = $derived(
    chosen
      ? recordRows(app.records, chosen.exercise.id, today, {
          added: chosen.exercise.load_type === 'bw_plus',
        })
      : [],
  );
  const meet = $derived(chosen ? meetBest(app.meets, chosen.exercise.id) : null);

  /** A session record opens its session, one entered by hand the page that edits it. */
  function open(row: (typeof rows)[number]): void {
    const session = app.current.find((s) => s.id === row.sessionId);
    if (row.manual) app.go({ name: 'more', page: 'records' });
    else if (session) app.openSession(session);
  }
</script>

{#if chosen}
  <LiftTabs
    tabs={tabs.map((t) => ({ id: t.exercise.id, label: t.tab, name: t.exercise.name }))}
    value={chosen.exercise.id}
    onchange={onpick}
    label="Lift"
  >
    {#if chosen.last === null}
      <EmptyState
        title="No records yet"
        line="Its best weight at each rep count, from 1 to 10, appears as you log it."
      />
    {:else}
      {#if meet}
        <h2 class="sec first">At a meet</h2>
        <ul class="group">
          <li class="row-link">
            <button onclick={() => app.go({ name: 'more', page: 'meets' })}>
              <span class="grow">
                <span class="t">Best attempt</span>
                <span class="s"
                  >{dateInYear(meet.date, today)}{meet.meet ? `, ${meet.meet}` : ''}</span
                >
              </span>
              <span class="weight"><b class="tabular">{formatKg(meet.kg)}</b> kg</span>
              <span class="chev"><Icon name="chev" size={14} /></span>
            </button>
          </li>
        </ul>
      {/if}

      <h2 class="sec" class:first={!meet}>Best at each rep count</h2>
      <ul class="group">
        {#each rows as row (row.reps)}
          {#if row.weight === null}
            <li class="none" aria-label={row.spoken}>
              <span class="reps"><b class="tabular">{row.reps}</b></span>
              <span class="grow">No record yet</span>
            </li>
          {:else}
            <li class="row-link">
              <button
                aria-label="{row.spoken}. {row.manual ? 'Edit under Records' : 'Open the session'}"
                onclick={() => open(row)}
              >
                <span class="reps"
                  ><b class="tabular">{row.reps}</b>{row.reps === 1 ? 'rep' : 'reps'}</span
                >
                <span class="grow when">{row.date}{row.source ? `, ${row.source}` : ''}</span>
                {#if row.recent}<Laurel size={18} />{/if}
                <span class="weight"><b class="tabular">{row.weight}</b> kg</span>
                <span class="chev"><Icon name="chev" size={14} /></span>
              </button>
            </li>
          {/if}
        {/each}
      </ul>
      {#if rows.some((r) => r.recent)}
        <p class="group-foot foot"><Laurel size={14} /> Set in the last 30 days.</p>
      {/if}
      {#if rows.some((r) => r.manual)}
        <p class="group-foot">Records by hand are edited in More, under Records.</p>
      {/if}
    {/if}
  </LiftTabs>
{/if}

<style>
  .first {
    margin-top: var(--space-2);
  }

  .reps {
    display: grid;
    flex: none;
    justify-items: center;
    width: 34px;
    font-size: var(--fs-caption);
    line-height: 1.2;
    color: var(--ink-2);
  }
  .reps b {
    font-size: 20px;
    line-height: 1.1;
    color: var(--ink);
  }

  .when {
    font-size: var(--fs-meta);
    color: var(--ink-2);
  }

  .weight {
    font-size: var(--fs-foot);
    color: var(--ink-2);
    white-space: nowrap;
  }
  .weight b {
    font-size: var(--fs-row);
    color: var(--ink);
  }

  .none,
  .none b {
    color: var(--ink-2);
  }
  .none {
    font-size: var(--fs-meta);
  }

  .chev {
    display: grid;
  }

  .foot :global(.laurel) {
    margin-right: 2px;
    vertical-align: -2px;
  }
</style>
