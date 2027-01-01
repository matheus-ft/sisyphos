<script lang="ts">
  import { tick, untrack } from 'svelte';
  import musclesCsv from '../../library/muscles.csv?raw';
  import { parseMuscles } from '../../library/parse';
  import type { CompetitionLift, Exercise, LoadType, LoadUnit, Tier } from '../../model';
  import Icon from '../kit/Icon.svelte';
  import Segmented from '../kit/Segmented.svelte';
  import Switch from '../kit/Switch.svelte';
  import { fold, TIER_DETAIL } from '../librarySearch';
  import { openMenu } from '../overlays.svelte';
  import { exerciseIdFrom, nameProblem } from '../session';

  /**
   * An exercise for the library, saved on this phone and proposed to the shared
   * library. Either a new one, named from what was typed in a search, or, with
   * `exercise`, one of the library's own being changed: its id stays, so every
   * session that used it keeps pointing at it, and there is no duplicate to check.
   * The Save button is the sheet's, tied to the form by `id`.
   */
  interface Props {
    id: string;
    /** What was typed in the search, as a start for the name of a new exercise. */
    name?: string;
    /** The exercise being changed; the form starts from it. */
    exercise?: Exercise;
    library: Exercise[];
    onsave: (exercise: Exercise) => void;
  }
  let { id: formId, name: typed = '', exercise, library, onsave }: Props = $props();

  interface Choice<T> {
    value: T;
    label: string;
  }
  const muscles = parseMuscles(musclesCsv);
  const TIERS = (['comp', 'high_spec', 'low_spec', 'acc'] as Tier[]).map((value) => ({
    value,
    label: TIER_DETAIL[value],
  }));
  const LIFTS: Choice<CompetitionLift | 'none'>[] = [
    { value: 'squat', label: 'Squat' },
    { value: 'bench', label: 'Bench' },
    { value: 'deadlift', label: 'Deadlift' },
    { value: 'none', label: 'None' },
  ];
  const LOADS: Choice<LoadType>[] = [
    { value: 'external', label: 'A weight' },
    { value: 'bw_plus', label: 'Bodyweight plus' },
    { value: 'none', label: 'Nothing, timed' },
  ];
  const UNITS: Choice<LoadUnit>[] = [
    { value: 'kg', label: 'kg' },
    { value: 'lb', label: 'lb' },
    { value: 'pins', label: 'pins' },
  ];

  // The props only start the form; it edits its own copy.
  const start = untrack(() => exercise);
  let name = $state(untrack(() => start?.name ?? typed));
  let baseLift = $state<CompetitionLift | null>(start?.base_lift ?? null);
  let tier = $state<Tier>(start?.tier ?? 'acc');
  let loadType = $state<LoadType>(start?.load_type ?? 'external');
  let unit = $state<LoadUnit>(start?.default_unit ?? 'kg');
  let unilateral = $state(start?.unilateral ?? false);
  let primary = $state<string[]>([...(start?.muscles.primary ?? [])]);
  let aux = $state<string[]>([...(start?.muscles.aux ?? [])]);

  const filled = () =>
    JSON.stringify([name.trim(), baseLift, tier, loadType, unit, unilateral, primary, aux]);
  const before = untrack(filled);
  /** Whether closing the form would lose something. */
  export function changed(): boolean {
    return filled() !== before;
  }

  /** Nothing is said to be missing before the first Save; after it, each line goes as it is filled. */
  let tried = $state(false);
  // A change keeps its id, so only a new exercise can collide with one.
  const nameWrong = $derived(
    nameProblem(name) ??
      (!start &&
      library.some((e) => e.id === exerciseIdFrom(name) || fold(e.name) === fold(name.trim()))
        ? 'The library already has an exercise with this name.'
        : null),
  );
  const muscleWrong = $derived(primary.length === 0 ? 'Choose at least one.' : null);

  const without = (list: string[], id: string) => list.filter((m) => m !== id);
  function togglePrimary(id: string): void {
    if (primary.includes(id)) primary = without(primary, id);
    else {
      primary = [...primary, id];
      aux = without(aux, id);
    }
  }
  function toggleAux(id: string): void {
    aux = aux.includes(id) ? without(aux, id) : [...aux, id];
  }

  let form = $state<HTMLFormElement>();

  async function save(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    tried = true;
    if (nameWrong || muscleWrong) {
      await tick();
      form?.querySelector('.problem')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }
    onsave({
      id: start?.id ?? exerciseIdFrom(name),
      name: name.trim(),
      base_lift: baseLift,
      tier,
      unilateral,
      load_type: loadType,
      default_unit: unit,
      muscles: { primary, aux },
    });
  }

  /** The keyboard's Go puts it away: Save also opens github.com, so it is only ever tapped. */
  function keydown(event: KeyboardEvent & { currentTarget: HTMLInputElement }): void {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    event.currentTarget.blur();
  }
</script>

{#snippet choice<T>(label: string, options: Choice<T>[], value: T, set: (value: T) => void)}
  {@const now = options.find((o) => o.value === value)?.label ?? ''}
  <li class="row-link">
    <button
      type="button"
      aria-haspopup="menu"
      onclick={(e) =>
        openMenu(e.currentTarget.lastElementChild ?? e.currentTarget, [
          options.map((o) => ({
            label: o.label,
            checked: o.value === value,
            onselect: () => set(o.value),
          })),
        ])}
    >
      <span class="grow">{label}</span>
      <span class="v">{now}</span>
      <span class="more"><Icon name="down" size={14} /></span>
    </button>
  </li>
{/snippet}

<form id={formId} bind:this={form} onsubmit={save} novalidate>
  <p class="group-foot lead">
    {#if start}
      Saving keeps the change on this phone and opens github.com with a proposal to change the
      shared library. Submit it there, or close that page.
    {:else}
      Saving keeps it on this phone and opens github.com with a proposal to add it to the shared
      library. Submit it there, or close that page.
    {/if}
  </p>

  <h3 class="sec" id="{formId}-name-l">Name</h3>
  <ul class="group">
    <li class="typed" class:wrong={tried && nameWrong}>
      <input
        bind:value={name}
        aria-labelledby="{formId}-name-l"
        aria-invalid={tried && nameWrong !== null}
        aria-describedby={tried && nameWrong ? `${formId}-name-p` : undefined}
        placeholder="Paused bench press"
        autocomplete="off"
        autocapitalize="words"
        enterkeyhint="done"
        onkeydown={keydown}
      />
    </li>
  </ul>
  {#if tried && nameWrong}
    <p class="group-foot problem" id="{formId}-name-p" role="alert">{nameWrong}</p>
  {/if}

  <h3 class="sec">What it is</h3>
  <ul class="group">
    <li class="serves">
      <span>Lift it serves</span>
      <Segmented
        full
        label="Lift it serves"
        options={LIFTS}
        value={baseLift ?? 'none'}
        onchange={(v) => (baseLift = v === 'none' ? null : v)}
      />
    </li>
    {@render choice('Kind', TIERS, tier, (v) => (tier = v))}
    {@render choice('Loaded by', LOADS, loadType, (v) => (loadType = v))}
    {#if loadType !== 'none'}
      <li>
        <span class="grow">Usually in</span>
        <Segmented label="Usually in" options={UNITS} value={unit} onchange={(v) => (unit = v)} />
      </li>
    {/if}
    <li>
      <span class="grow" id="{formId}-side">One side at a time</span>
      <Switch
        labelledby="{formId}-side"
        checked={unilateral}
        onchange={(on) => (unilateral = on)}
      />
    </li>
  </ul>

  <h3 class="sec" id="{formId}-primary">Primary muscles</h3>
  {#if tried && muscleWrong}
    <p class="group-foot problem under" role="alert">{muscleWrong}</p>
  {:else}
    <p class="group-foot under">The ones that do most of the work.</p>
  {/if}
  <div class="card muscles" role="group" aria-labelledby="{formId}-primary">
    {#each muscles as muscle (muscle.id)}
      <button
        type="button"
        class="chip"
        aria-pressed={primary.includes(muscle.id)}
        onclick={() => togglePrimary(muscle.id)}>{muscle.name}</button
      >
    {/each}
  </div>

  <h3 class="sec" id="{formId}-aux">Secondary muscles</h3>
  <p class="group-foot under">The ones that help. There may be none.</p>
  <div class="card muscles" role="group" aria-labelledby="{formId}-aux">
    {#each muscles as muscle (muscle.id)}
      <button
        type="button"
        class="chip"
        aria-pressed={aux.includes(muscle.id)}
        disabled={primary.includes(muscle.id)}
        aria-label={primary.includes(muscle.id) ? `${muscle.name}, already primary` : undefined}
        onclick={() => toggleAux(muscle.id)}>{muscle.name}</button
      >
    {/each}
  </div>
</form>

<style>
  .lead {
    margin-top: 0;
  }

  .group > .typed {
    padding: 0;
  }
  .typed input {
    width: 100%;
    min-height: 52px;
    padding: 0 var(--space-4);
    border-radius: var(--radius-lg);
    background: none;
  }
  .wrong input {
    box-shadow: inset 0 0 0 var(--stroke-strong) var(--danger);
  }

  .group-foot.problem {
    color: var(--danger);
  }

  .group > .serves {
    display: grid;
    gap: var(--space-2);
    padding-block: 12px var(--space-4);
  }

  .more {
    display: inline-flex;
    color: var(--ink-3);
  }

  /* The line belongs to the heading over it, not to the card under it. */
  .under {
    margin: calc(-1 * var(--space-1)) var(--gutter-text) var(--space-3);
  }

  .muscles {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .chip:disabled {
    color: var(--ink-3);
  }
</style>
