<script lang="ts">
  import { slide } from 'svelte/transition';
  import type { Id } from '../../model';
  import { app } from '../app.svelte';
  import { plural } from '../history-view';
  import Button from '../kit/Button.svelte';
  import Icon from '../kit/Icon.svelte';
  import { durationOf } from '../kit/motion';
  import Segmented from '../kit/Segmented.svelte';
  import Sheet from '../kit/Sheet.svelte';
  import { openMenu, showToast } from '../overlays.svelte';
  import { isJump, ratioText, stressText } from '../ponos';
  import StressWeeks from '../ponos/StressWeeks.svelte';
  import { plateStep } from '../prefs';
  import {
    askText,
    blockName,
    dayTag,
    KIND_NAMES,
    kindsOf,
    MAX_WEEKS,
    maxesOn,
    newWeeksDraft,
    schemeText,
    stressOf,
    weekKey,
    weekName,
    weekTick,
    withDrafts,
    type Growth,
    type WeeksDraft,
  } from '../program';
  import {
    canProgress,
    defaultScheme,
    followingWeeks,
    schemeKey,
    schemeUnit,
    WEEK_KINDS,
    type Scheme,
    type WeekKind,
  } from '../progression';
  import SchemeSteppers from './SchemeSteppers.svelte';

  /**
   * The next weeks of a program, written from one of its weeks: how many, what
   * kind each is, and what each exercise adds. Over them the block as it would
   * be, so a jump is seen before anything is written. Only Add writes.
   */
  interface Props {
    /** The weeks are on their way in; the first of them, by its `weekKey`. */
    onadded?: (week: string) => void;
  }
  let { onadded }: Props = $props();

  let open = $state(false);
  /** Reads what can grow from the templates as they stand: a sync may change them under the sheet. */
  let grow = $state.raw<(() => Growth | null) | null>(null);
  let draft = $state.raw<WeeksDraft | null>(null);
  let start = '';
  let at = $state.raw(new Date());
  /** What the sheet shows while it goes down, when its weeks may be in the program already. */
  let last = $state.raw<Growth | null>(null);

  const growth = $derived(open ? (grow?.() ?? null) : last);

  export function show(from: () => Growth | null, week?: string): void {
    const growth = from();
    if (!growth) return;
    grow = from;
    const fresh = newWeeksDraft(growth);
    draft = growth.sources.some((s) => weekKey(s) === week)
      ? { ...fresh, source: week ?? fresh.source }
      : fresh;
    start = JSON.stringify(draft);
    at = new Date();
    [editing, read] = [null, null];
    open = true;
  }

  function shut(): void {
    last = growth;
    open = false;
  }
  function close(): void {
    if (!open) return;
    shut();
    if (JSON.stringify(draft) === start) return;
    showToast({
      message: 'No weeks added',
      action: { label: 'Keep editing', run: () => (open = true) },
    });
  }

  // --- the weeks as they would be ---------------------------------------------------------

  const byId = $derived(new Map(app.library.map((e) => [e.id, e])));
  const nameOf = (id: Id) => byId.get(id)?.name ?? id;
  const plate = $derived(plateStep(app.prefs, 'kg'));
  const source = $derived(
    growth?.sources.find((s) => weekKey(s) === draft?.source) ?? growth?.sources.at(-1),
  );
  const kinds = $derived(draft ? kindsOf(draft) : []);

  /** The source week's exercises by day, each with what it adds. */
  const days = $derived(
    (source?.days ?? []).map((day) => ({
      day,
      exercises: day.exercises.map((entry, index) => {
        const key = schemeKey(day.id, index);
        const scheme =
          draft?.schemes[key] ?? defaultScheme(entry.prescribed, byId.get(entry.exercise_id));
        return { key, index, entry, scheme };
      }),
    })),
  );
  const schemes = $derived(
    new Map(days.flatMap((d) => d.exercises.map((e): [string, Scheme] => [e.key, e.scheme]))),
  );
  const made = $derived(
    source && growth ? followingWeeks(source, growth.first, kinds, schemes, { plate, at }) : [],
  );
  const maxOf = $derived(maxesOn(app.oneRms, app.today));
  const chart = $derived.by(() => {
    if (!growth) return [];
    const { weeks, drafts } = withDrafts(app.templates, growth, made);
    const stress = stressOf(weeks, app.library, maxOf, drafts);
    return stress.filter((_, i) => weeks[i].block === growth.block);
  });
  /** The week read in the chart: until one is tapped, the last that builds, where all this leads. */
  let read = $state<string | null>(null);
  const reading = $derived.by(() => {
    if (read !== null && chart.some((w) => w.key === read)) return read;
    const week = (growth?.first ?? 1) + Math.max(0, kinds.lastIndexOf('build'));
    return weekKey({ block: growth?.block ?? null, week });
  });

  // --- what the lifter chooses ------------------------------------------------------------

  const choose = (change: Partial<WeeksDraft>) => (draft = draft && { ...draft, ...change });

  const setKind = (i: number, kind: WeekKind) =>
    choose({
      kinds: Array.from({ length: MAX_WEEKS }, (_, n) =>
        n === i ? kind : (draft?.kinds[n] ?? null),
      ),
    });

  /** The exercise whose steppers are open. */
  let editing = $state<string | null>(null);

  function pickSource(anchor: HTMLElement): void {
    if (!growth) return;
    openMenu(
      anchor,
      [
        growth.sources.map((s) => ({
          label: weekName(s.week),
          checked: s === source,
          onselect: () => choose({ source: weekKey(s) }),
        })),
      ],
      { title: 'Written from' },
    );
  }

  function add(): void {
    if (!open || !growth) return;
    const written = made;
    const { block, first, relabel } = growth;
    shut();
    void app.addWeeks(written, relabel);
    onadded?.(weekKey({ block, week: first }));
  }
</script>

{#if growth && draft && source}
  {@const title = `Add ${plural(draft.count, 'week', 'weeks')}`}
  <Sheet {open} onclose={close} label="Add weeks" {title} full>
    {#snippet action()}
      <Button variant="primary" aria-label={title} onclick={add}>Add</Button>
    {/snippet}

    <div class="glaze card">
      <StressWeeks
        weeks={chart}
        selected={reading}
        onselect={(key) => (read = key)}
        label={[growth.name, growth.block === null ? '' : blockName(growth.block)]
          .filter(Boolean)
          .join(', ')}
      />
    </div>

    <h3 class="sec">The weeks</h3>
    <ul class="group">
      <li>
        <span class="grow" id="weeks-count">How many</span>
        <div class="stepper" role="group" aria-labelledby="weeks-count">
          <button
            class="icon-btn"
            aria-label="Fewer weeks"
            disabled={draft.count <= 1}
            onclick={() => draft && choose({ count: draft.count - 1 })}
            ><Icon name="minus" size={20} stroke={2.4} /></button
          >
          <output class="tabular" aria-live="polite">{draft.count}</output>
          <button
            class="icon-btn"
            aria-label="More weeks"
            disabled={draft.count >= MAX_WEEKS}
            onclick={() => draft && choose({ count: draft.count + 1 })}
            ><Icon name="plus" size={20} stroke={2.4} /></button
          >
        </div>
      </li>
      {#if growth.sources.length > 1}
        <li class="row-link">
          <button onclick={(e) => pickSource(e.currentTarget)}>
            <span class="grow">Written from</span>
            <span class="v">{weekName(source.week)}</span>
            <Icon name="down" size={14} stroke={2.4} />
          </button>
        </li>
      {/if}
      {#each kinds as kind, i (i)}
        {@const week = weekName(growth.first + i)}
        <li class="kind">
          <span class="grow">{week}</span>
          <div class="kinds">
            <Segmented
              full
              label="{week} is a week to"
              options={WEEK_KINDS.map((value) => ({ value, label: KIND_NAMES[value] }))}
              value={kind}
              onchange={(next) => setKind(i, next)}
            />
          </div>
        </li>
      {/each}
    </ul>
    <p class="group-foot">
      A week that builds adds the steps below to the one before. A deload has fewer sets, lighter
      and easier, and the building goes on after it.
    </p>

    {#each days as { day, exercises } (day.id)}
      <h3 class="sec">{day.name}<span class="meta">{dayTag(day.label)}</span></h3>
      <ul class="group">
        {#each exercises as { key, index, entry, scheme } (key)}
          {@const name = nameOf(entry.exercise_id)}
          {@const can = canProgress(entry.prescribed)}
          {@const unit = schemeUnit(entry.prescribed)}
          <li class="row-link ex">
            <button
              aria-expanded={editing === key}
              disabled={!can.sets}
              onclick={() => (editing = editing === key ? null : key)}
            >
              <span class="grow">
                <span class="t">{name}</span>
                <span class="s">{askText(entry.prescribed)}</span>
              </span>
              <!-- Open, its steppers say it. -->
              {#if editing !== key && can.sets}
                <span class="v">{schemeText(scheme, unit)}</span>
              {/if}
              <span class="twirl"><Icon name="chev" size={14} stroke={2.4} /></span>
            </button>
            {#if editing === key}
              <div class="open" transition:slide={{ duration: durationOf('--dur-base') }}>
                <SchemeSteppers
                  {scheme}
                  {can}
                  {unit}
                  {plate}
                  {name}
                  onchange={(next) => choose({ schemes: { ...draft?.schemes, [key]: next } })}
                />
                <dl>
                  <div class="heads" aria-hidden="true">
                    <dt></dt>
                    <dd>Asks</dd>
                    <dd>The week’s stress</dd>
                  </div>
                  {#each kinds as _, i (i)}
                    {@const cost = chart.find(
                      (w) => w.key === weekKey({ block: growth.block, week: growth.first + i }),
                    )}
                    {@const template = made[i * source.days.length + source.days.indexOf(day)]}
                    <div>
                      <dt>{weekTick(growth.first + i)}</dt>
                      <dd class="tabular">
                        {askText(template?.exercises[index]?.prescribed ?? [])}
                      </dd>
                      <dd class="tabular cost" class:jump={isJump(cost?.ratio ?? null)}>
                        {#if isJump(cost?.ratio ?? null)}
                          <Icon
                            name="warn"
                            size={14}
                            label={ratioText(cost?.ratio ?? null) ?? ''}
                          />
                        {/if}
                        {stressText(cost?.load.si ?? 0)}
                      </dd>
                    </div>
                  {/each}
                </dl>
              </div>
            {/if}
          </li>
        {/each}
      </ul>
    {/each}
  </Sheet>
{/if}

<style>
  .stepper {
    display: flex;
    align-items: center;
    border-radius: var(--radius-pill);
    background: var(--fill);
  }
  .icon-btn {
    color: var(--accent);
  }
  .icon-btn:disabled {
    color: var(--ink-3);
  }
  output {
    min-width: 32px;
    font-size: 18px;
    text-align: center;
  }
  .kind {
    padding-right: 10px;
  }
  /* One width for all, or the chosen word's weight would push the columns apart. */
  .kinds {
    flex: 0 1 240px;
  }
  .row-link > button > :global(.ico),
  .twirl {
    color: var(--ink-3);
  }
  /* On a sheet a card stands off the ground; a painted panel is glaze wherever it is. */
  .glaze {
    background-color: var(--glaze);
  }

  .ex {
    flex-direction: column;
    align-items: stretch;
    gap: 0;
  }
  .ex .v {
    font-size: 14px;
    color: var(--accent);
    white-space: normal;
    text-align: right;
    text-wrap: balance;
  }
  .ex .grow {
    flex: 1 1 50%;
  }
  .ex .s,
  .ex .t {
    white-space: normal;
  }
  .twirl {
    display: grid;
    transition: rotate var(--dur-fast) var(--ease-out);
  }
  [aria-expanded='true'] .twirl {
    rotate: 90deg;
  }
  .open {
    padding: var(--space-1) var(--space-4) var(--space-4);
  }
  dl {
    display: grid;
    gap: 6px;
    margin: var(--space-4) 0 0;
    font-size: var(--fs-meta);
  }
  dl div {
    display: grid;
    grid-template-columns: 40px minmax(0, 1fr) auto;
    gap: var(--space-2);
  }
  dt {
    color: var(--ink-2);
  }
  dd {
    margin: 0;
  }
  .heads {
    font-size: var(--fs-caption);
    color: var(--ink-2);
  }
  .cost {
    display: flex;
    align-items: center;
    gap: 5px;
  }
  .jump {
    color: var(--warning);
  }
</style>
