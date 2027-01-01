<script lang="ts">
  import type { Id } from '../../model';
  import { e1rmSeries, e1rmSets, rangeStart } from '../../metrics/e1rm';
  import { app } from '../app.svelte';
  import {
    bodyweightAtFrom,
    headlineOf,
    liftFacts,
    resolveTab,
    sparseNote,
    strengthTabs,
    STRENGTH_RANGES,
  } from '../athloi';
  import Button from '../kit/Button.svelte';
  import EmptyState from '../kit/EmptyState.svelte';
  import Icon from '../kit/Icon.svelte';
  import LiftTabs from '../kit/LiftTabs.svelte';
  import Segmented from '../kit/Segmented.svelte';
  import Sheet from '../kit/Sheet.svelte';
  import HillCard from './HillCard.svelte';
  import { place } from './place.svelte';
  import SetsTable from './SetsTable.svelte';

  /**
   * One of the lifts that keep a record book: its estimated max over time, drawn
   * as the hill the boulder climbs, and the figures a lifter asks for by name.
   */
  interface Props {
    today: string;
    /** The lift last picked on Progress; null for the default. */
    picked: string | null;
    onpick: (id: string) => void;
  }
  let { today, picked, onpick }: Props = $props();

  let table = $state(false);

  const sessions = $derived(new Map(app.current.map((s) => [s.id, s])));
  const bodyweightAt = $derived(bodyweightAtFrom(app.bodyweights));
  const tabs = $derived(strengthTabs(app.current, app.library, bodyweightAt));
  const lift = $derived(resolveTab(tabs, picked));
  const history = $derived(lift ? e1rmSeries(app.current, lift.exercise, { bodyweightAt }) : []);
  const from = $derived(rangeStart(place.range, today));
  // Judged over the whole history, so narrowing the range never turns its first day into a record.
  const points = $derived(from ? history.filter((p) => p.date >= from) : history);
  const sets = $derived(lift ? e1rmSets(app.current, lift.exercise, { bodyweightAt, from }) : []);
  const headline = $derived(headlineOf(points, today));
  const note = $derived(sparseNote(points.length, history.length, place.range));
  const facts = $derived(
    lift ? liftFacts(history, app.records, sessions, lift.exercise, today) : null,
  );
  const range = $derived(STRENGTH_RANGES.find((r) => r.value === place.range)!.name);

  function open(id: Id | null): void {
    const session = id && sessions.get(id);
    if (session) app.openSession(session);
  }
</script>

{#snippet period()}
  <Segmented
    options={STRENGTH_RANGES}
    value={place.range}
    label="Period"
    full
    onchange={(next) => (place.range = next)}
  />
{/snippet}

{#snippet sparse()}
  <span class="sparse">{note?.text}</span>
  {#if note?.widen}
    <Button variant="link" onclick={() => (place.range = 'all')}>Show all</Button>
  {/if}
{/snippet}

{#snippet fact(label: string, line: string | null, value: string, sessionId: Id | null)}
  {#snippet inner()}
    <span class="grow">
      <span class="t">{label}</span>
      {#if line}<span class="s">{line}</span>{/if}
    </span>
    <span class="tabular value">{value}</span>
  {/snippet}
  {#if sessionId && sessions.has(sessionId)}
    <li class="row-link">
      <button onclick={() => open(sessionId)}
        >{@render inner()}<span class="chev"><Icon name="chev" size={14} /></span></button
      >
    </li>
  {:else}
    <li>{@render inner()}</li>
  {/if}
{/snippet}

{#if lift}
  <LiftTabs
    tabs={tabs.map((t) => ({ id: t.exercise.id, label: t.tab, name: t.exercise.name }))}
    value={lift.exercise.id}
    onchange={onpick}
    label="Lift"
  >
    {#if history.length === 0}
      <EmptyState
        title="No hill to climb yet"
        line="It appears with the first session that has {lift.exercise.name} in it."
      />
    {:else}
      <HillCard
        exercise={lift.exercise}
        {points}
        {sets}
        {sessions}
        {today}
        value={headline?.value ?? '–'}
        what="kg estimated max"
        line={headline?.change ?? null}
        gain={headline?.change?.startsWith('+')}
        {period}
        note={note ? sparse : undefined}
      />

      {#if facts}
        <ul class="group facts">
          {#if facts.best}
            {@render fact('Best set', facts.best.date, facts.best.text, facts.best.sessionId)}
          {/if}
          {#if facts.single}
            {@render fact(
              'Heaviest single',
              `${facts.single.date}${facts.single.manual ? ', entered by hand' : ''}`,
              facts.single.text,
              facts.single.sessionId,
            )}
          {/if}
          {@render fact('Working sets a week', 'Over the last 4 weeks', facts.weekly, null)}
        </ul>
      {/if}

      {#if sets.length > 0}
        <ul class="group more">
          <li class="row-link">
            <button onclick={() => (table = true)}>
              <span class="grow">Every set</span>
              <span class="v">{sets.length}</span>
              <span class="chev"><Icon name="chev" size={14} /></span>
            </button>
          </li>
        </ul>
      {/if}

      <Sheet
        open={table}
        onclose={() => (table = false)}
        label="{lift.exercise.name}, {range}"
        full
      >
        <SetsTable exercise={lift.exercise} {points} {sets} {sessions} {today} {bodyweightAt} />
      </Sheet>
    {/if}
  </LiftTabs>
{/if}

<style>
  .sparse {
    flex: 1;
  }
  .facts,
  .more {
    margin-top: 14px;
  }
  .facts > li,
  .facts > li > button {
    min-height: 62px;
  }
  .value {
    font-size: 18px;
    white-space: nowrap;
  }
  .chev {
    display: grid;
  }
</style>
