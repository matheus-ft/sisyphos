<script lang="ts" module>
  import { NO_FILTER, type LibraryFilter } from '../../librarySearch';

  /** What was searched for, kept here so that Back from an exercise finds it as it was. */
  const view = $state<{ filter: LibraryFilter }>({ filter: { ...NO_FILTER } });
</script>

<script lang="ts">
  import musclesCsv from '../../../library/muscles.csv?raw';
  import { parseMuscles } from '../../../library/parse';
  import type { Exercise, LoadType } from '../../../model';
  import { app } from '../../app.svelte';
  import Button from '../../kit/Button.svelte';
  import EmptyState from '../../kit/EmptyState.svelte';
  import Icon from '../../kit/Icon.svelte';
  import NavBar from '../../kit/NavBar.svelte';
  import Sheet from '../../kit/Sheet.svelte';
  import {
    canCreate,
    filterLibrary,
    isFiltered,
    LIFT_FILTERS,
    muscleLine,
    TIER_DETAIL,
    TIER_FILTERS,
    TIER_LABEL,
  } from '../../librarySearch';
  import { openMenu, type MenuItem } from '../../overlays.svelte';

  /**
   * The exercise library: search it, narrow it by the lift served, the muscle
   * and the kind, open an exercise to see it, change it or go to its history,
   * or make one the library lacks.
   */

  const muscles = parseMuscles(musclesCsv);
  const muscleNames = new Map(muscles.map((m) => [m.id, m.name]));
  const MUSCLE_FILTERS = muscles.map((m) => ({ value: m.id, label: m.name }));

  const filter = $derived(view.filter);
  const results = $derived(filterLibrary(app.library, filter));
  const typed = $derived(filter.query.trim());
  const offerCreate = $derived(typed !== '' && canCreate(app.library, filter.query));
  const narrowed = $derived(isFiltered(filter));

  type Choices = readonly { value: string; label: string }[];
  const chips = $derived([
    { key: 'lift', name: 'Lift', any: 'Any lift', options: LIFT_FILTERS as Choices },
    { key: 'muscle', name: 'Muscle', any: 'Any muscle', options: MUSCLE_FILTERS as Choices },
    { key: 'tier', name: 'Kind', any: 'Any kind', options: TIER_FILTERS as Choices },
  ] as const);

  function choose(event: MouseEvent, chip: (typeof chips)[number]): void {
    const set = (value: string | null) =>
      (view.filter = { ...view.filter, [chip.key]: value } as LibraryFilter);
    const now = filter[chip.key];
    const item = (label: string, value: string | null): MenuItem => ({
      label,
      checked: now === value,
      onselect: () => set(value),
    });
    openMenu(event.currentTarget as Element, [
      [item(chip.any, null)],
      chip.options.map((o) => item(o.label, o.value)),
    ]);
  }
  const labelOf = (chip: (typeof chips)[number]) =>
    chip.options.find((o) => o.value === filter[chip.key])?.label ?? chip.name;

  const clear = () => (view.filter = { ...NO_FILTER });

  /** The exercise in the sheet, held while the sheet slides away. */
  let shown = $state.raw<Exercise | null>(null);
  let open = $state(false);

  const LOAD: Record<LoadType, string> = {
    external: 'A weight',
    bw_plus: 'Bodyweight plus a weight',
    none: 'Nothing, it is timed',
  };
  const names = (ids: string[]) => ids.map((m) => muscleNames.get(m) ?? m).join(', ');
  const lift = (e: Exercise) =>
    LIFT_FILTERS.find((o) => o.value === e.base_lift)?.label ?? 'No competition lift';
  const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

  function show(exercise: Exercise): void {
    shown = exercise;
    open = true;
  }
  function change(exercise: Exercise): void {
    open = false;
    app.editing = exercise;
  }
  function history(exercise: Exercise): void {
    open = false;
    app.openExercise(exercise);
  }
</script>

<NavBar title="Library" back={{ onclick: () => app.back({ name: 'more', page: null }) }}>
  {#snippet actions()}
    <button
      class="icon-btn icon-btn-glass"
      aria-label="New exercise"
      onclick={() => app.startCreating('')}><Icon name="plus" /></button
    >
  {/snippet}
</NavBar>

<div class="search">
  <Icon name="search" size={20} />
  <input
    type="search"
    bind:value={view.filter.query}
    placeholder="Search {app.library.length} exercises"
    aria-label="Search exercises"
    autocapitalize="off"
    autocomplete="off"
    autocorrect="off"
    spellcheck="false"
    enterkeyhint="search"
  />
</div>

<div class="filters" role="group" aria-label="Filters">
  {#each chips as chip (chip.key)}
    <button
      class="chip"
      aria-haspopup="menu"
      aria-pressed={filter[chip.key] !== null}
      aria-label={filter[chip.key] === null ? chip.name : `${chip.name}, ${labelOf(chip)}`}
      onclick={(e) => choose(e, chip)}>{labelOf(chip)}<Icon name="down" size={14} /></button
    >
  {/each}
</div>

{#if offerCreate}
  <ul class="group create">
    <li class="row-link">
      <button onclick={() => app.startCreating(typed)}
        ><span class="act"><Icon name="plus" size={20} /></span><span class="grow act"
          >New exercise “{typed}”</span
        ></button
      >
    </li>
  </ul>
{/if}

{#if results.length === 0}
  <EmptyState
    title="No exercise matches"
    line={offerCreate ? 'Check the spelling, or make it.' : 'Fewer filters show more.'}
    action={{ label: 'Show all exercises', onclick: clear }}
  />
{:else}
  {#if narrowed}
    <div class="found">
      <p class="meta" role="status">
        {results.length}
        {results.length === 1 ? 'exercise' : 'exercises'}
      </p>
      <Button variant="link" onclick={clear}>Show all</Button>
    </div>
  {/if}
  <ul class="group">
    {#each results as exercise (exercise.id)}
      <li class="row-link">
        <button onclick={() => show(exercise)}>
          <span class="grow">
            <span class="t">{exercise.name}</span>
            <span class="s">{capital(muscleLine(exercise, muscleNames))}</span>
          </span>
          <span class="v kind">{TIER_LABEL[exercise.tier]}</span>
        </button>
      </li>
    {/each}
  </ul>
{/if}

<Sheet {open} onclose={() => (open = false)} label={shown?.name ?? 'Exercise'}>
  {#if shown}
    {@const exercise = shown}
    <div class="detail">
      <dl class="group facts">
        <div>
          <dt>Serves</dt>
          <dd>{lift(exercise)}</dd>
        </div>
        <div>
          <dt>Kind</dt>
          <dd>{TIER_DETAIL[exercise.tier]}</dd>
        </div>
        <div>
          <dt>Loaded by</dt>
          <dd>
            {LOAD[exercise.load_type]}{exercise.load_type === 'none'
              ? ''
              : `, in ${exercise.default_unit}`}
          </dd>
        </div>
        {#if exercise.unilateral}
          <div>
            <dt>Sides</dt>
            <dd>One at a time</dd>
          </div>
        {/if}
        <div>
          <dt>Primary muscles</dt>
          <dd>{names(exercise.muscles.primary)}</dd>
        </div>
        {#if exercise.muscles.aux.length}
          <div>
            <dt>Secondary muscles</dt>
            <dd>{names(exercise.muscles.aux)}</dd>
          </div>
        {/if}
      </dl>

      <ul class="group acts">
        <li class="row-link">
          <button onclick={() => history(exercise)}
            ><span class="act"><Icon name="clock" size={22} /></span><span class="grow"
              >History</span
            ><Icon name="chev" size="sm" /></button
          >
        </li>
        <li class="row-link">
          <button onclick={() => change(exercise)}
            ><span class="act"><Icon name="edit" size={22} /></span><span class="grow"
              >Change exercise</span
            ></button
          >
        </li>
      </ul>
      <p class="group-foot">A change is saved here and opens a proposal on github.com.</p>
    </div>
  {/if}
</Sheet>

<style>
  .search {
    position: relative;
    margin: var(--space-2) var(--gutter) 0;
  }
  .search :global(.ico) {
    position: absolute;
    top: 12px;
    left: 14px;
    color: var(--ink-2);
    pointer-events: none;
  }
  input {
    width: 100%;
    padding-left: 42px;
    border-radius: var(--radius-pill);
  }

  /* One line: a long muscle's name scrolls it rather than breaking it. */
  .filters {
    display: flex;
    gap: var(--space-2);
    overflow-x: auto;
    margin: var(--space-3) 0 var(--space-4);
    padding: 0 var(--gutter);
    scrollbar-width: none;
  }
  .chip {
    flex: none;
  }

  .found {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin: calc(-1 * var(--space-2)) var(--space-3) var(--space-1) var(--gutter-text);
  }

  .create {
    margin-bottom: var(--space-4);
  }

  .kind {
    font-size: 14px;
  }

  .facts > div {
    position: relative;
    display: flex;
    justify-content: space-between;
    gap: var(--space-5);
    padding: 14px var(--space-4);
  }
  .facts > div + div::before {
    content: '';
    position: absolute;
    top: 0;
    right: 0;
    left: var(--space-4);
    border-top: var(--hairline) solid var(--line);
  }
  dt {
    flex: none;
  }
  dd {
    margin: 0;
    color: var(--ink-2);
    text-align: right;
    text-wrap: balance;
  }

  .acts {
    margin-top: var(--space-4);
  }
  .acts :global(.ico-sm) {
    color: var(--ink-3);
  }
</style>
