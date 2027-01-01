<script lang="ts">
  import { untrack } from 'svelte';
  import { app } from '../app.svelte';
  import { plural } from '../history-view';
  import Button from '../kit/Button.svelte';
  import Icon from '../kit/Icon.svelte';
  import NavBar from '../kit/NavBar.svelte';
  import Segmented from '../kit/Segmented.svelte';
  import { openMenu } from '../overlays.svelte';
  import { stressText } from '../ponos';
  import StressWeeks from '../ponos/StressWeeks.svelte';
  import {
    blockName,
    blocksOf,
    dayTag,
    growBlock,
    maxesOn,
    stressOf,
    weekKey,
    weekName,
    weekOfLifter,
  } from '../program';
  import { place } from '../program/place.svelte';
  import PlanSheet from '../program/PlanSheet.svelte';
  import WeeksSheet from '../program/WeeksSheet.svelte';
  import { programWeeks } from '../progression';
  import { HOME } from '../route';
  import { askedSets, workloadOf } from '../../metrics/workload';
  import type { Template } from '../../model';

  /**
   * A program as its weeks: what each costs, side by side, and the days of the
   * one read. It opens on the week the lifter is in, to be planned from there,
   * and more weeks are written from the ones it has.
   */
  interface Props {
    /** The program, by the name its templates carry. */
    name: string;
  }
  let { name }: Props = $props();

  const weeks = $derived(programWeeks(app.templates, name));
  const title = $derived(weeks[0]?.days[0].label.name?.trim() ?? name);
  const key = $derived(name.trim().toLowerCase());
  const byId = $derived(new Map(app.library.map((e) => [e.id, e])));

  // Its last template can go while it is on screen: deleted elsewhere, or an undo.
  $effect(() => {
    if (weeks.length === 0) untrack(() => app.turn(HOME));
  });

  const maxOf = $derived(maxesOn(app.oneRms, app.today));
  const stress = $derived(stressOf(weeks, app.library, maxOf));

  const kept = $derived(place.get(key));
  const week = $derived(
    (kept?.on === app.today ? weeks.find((w) => weekKey(w) === kept.week) : undefined) ??
      weekOfLifter(weeks, name, app.current, app.today),
  );
  const read = (key_: string) => place.set(key, { week: key_, on: app.today });

  const blocks = $derived(blocksOf(weeks));
  const chart = $derived(stress.filter((_, i) => weeks[i].block === week?.block));
  /** Another block opens where the lifter is in it, else at its first week. */
  function readBlock(block: string): void {
    const own = weeks.filter((w) => String(w.block) === block);
    const at = weekOfLifter(weeks, name, app.current, app.today);
    const next = own.find((w) => w === at) ?? own[0];
    if (next) read(weekKey(next));
  }

  const costOf = (template: Template): number =>
    workloadOf(askedSets(template.exercises, app.library, maxOf)).si;
  const exercisesOf = (template: Template): string =>
    template.exercises.map((e) => byId.get(e.exercise_id)?.name ?? e.exercise_id).join(', ') ||
    'Nothing in it yet';

  let planner = $state<PlanSheet | null>(null);
  let adder = $state<WeeksSheet | null>(null);

  const plan = () => week && planner?.show(weekName(week.week).toLowerCase(), week.days);
  function add(): void {
    if (!week) return;
    const { block } = week;
    adder?.show(() => growBlock(app.templates, name, block));
  }

  function menu(anchor: HTMLElement): void {
    if (!week) return;
    const from = week;
    openMenu(anchor, [
      [
        { label: 'Add weeks', icon: 'plus', onselect: add },
        ...(from.week !== null && chart.length > 1
          ? [
              {
                label: `Add weeks from week ${from.week}`,
                icon: 'duplicate' as const,
                onselect: () =>
                  adder?.show(() => growBlock(app.templates, name, from.block), weekKey(from)),
              },
            ]
          : []),
      ],
    ]);
  }
</script>

<NavBar
  {title}
  meta={week && blocks.length === 1 && week.block !== null ? blockName(week.block) : undefined}
  back={{ onclick: () => app.back(HOME) }}
>
  {#snippet actions()}
    <button
      class="icon-btn icon-btn-glass"
      aria-label="More for this program"
      onclick={(e) => menu(e.currentTarget)}><Icon name="more" /></button
    >
  {/snippet}
</NavBar>

{#if week}
  {#if blocks.length > 1}
    <div class="blocks">
      <Segmented
        full
        label="Block"
        options={blocks.map((b) => ({ value: String(b), label: blockName(b) }))}
        value={String(week.block)}
        onchange={readBlock}
      />
    </div>
  {/if}

  <section class="glaze card" aria-label="Stress by week">
    <StressWeeks
      weeks={chart}
      selected={weekKey(week)}
      onselect={read}
      label={week.block === null ? title : `${title}, ${blockName(week.block).toLowerCase()}`}
    />
  </section>

  <div class="acts">
    <Button variant="primary" bench onclick={plan}>Plan this week</Button>
    <Button bench onclick={add}>Add weeks</Button>
  </div>

  <h2 class="sec">
    {weekName(week.week)}<span class="meta">{plural(week.days.length, 'day', 'days')}</span>
  </h2>
  <ul class="group">
    {#each week.days as day (day.id)}
      {@const tag = dayTag(day.label)}
      <li class="row-link">
        <button onclick={() => app.openTemplate(day)}>
          <span class="grow">
            <span class="t">{day.name}</span>
            <span class="s">{[tag, exercisesOf(day)].filter(Boolean).join(', ')}</span>
          </span>
          <span class="v"
            ><b class="tabular">{stressText(costOf(day))}</b><span class="visually-hidden">
              stress</span
            ></span
          >
          <Icon name="chev" size="sm" />
        </button>
      </li>
    {/each}
  </ul>
{/if}

<PlanSheet bind:this={planner} />
<WeeksSheet bind:this={adder} onadded={read} />

<style>
  .blocks {
    margin: var(--space-1) var(--gutter) var(--space-3);
    overflow-x: auto;
    scrollbar-width: none;
  }
  /* More blocks than fit: they keep room for their words, and scroll. */
  .blocks > :global(.seg) {
    min-width: max-content;
  }
  .acts {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: var(--space-2);
    margin: var(--space-3) var(--gutter) 0;
  }
  li :global(.ico) {
    color: var(--ink-3);
  }
  .v b {
    font-size: var(--fs-body);
    color: var(--ink);
  }
</style>
