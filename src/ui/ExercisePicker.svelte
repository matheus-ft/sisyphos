<script lang="ts">
  import type { Exercise, Id } from '../model';
  import Icon from './kit/Icon.svelte';
  import Sheet from './kit/Sheet.svelte';
  import { canCreate, filterLibrary, NO_FILTER } from './librarySearch';

  /**
   * Picks an exercise: a sheet with the recent ones ready, the whole library
   * under them, a search over both, and a way to make one the library lacks.
   */
  interface Props {
    open: boolean;
    onclose: () => void;
    library: readonly Exercise[];
    /** Offered first, most recent first. */
    recentIds?: readonly Id[];
    /** "Add an exercise" */
    label?: string;
    onpick: (exercise: Exercise) => void;
    /** A filter's picker: a first row for every exercise at once, and a check at the one in force. */
    all?: { selected: Id | null; onpick: () => void };
    /** Makes an exercise the library lacks, named from what was typed; without it there is no such row. */
    oncreate?: (name: string) => void;
  }
  let {
    open,
    onclose,
    library,
    recentIds = [],
    label = 'Add an exercise',
    onpick,
    all,
    oncreate,
  }: Props = $props();

  const RECENT = 8;

  let query = $state('');
  $effect(() => {
    if (!open) query = '';
  });

  const typed = $derived(query.trim());
  const recent = $derived.by(() => {
    const byId = new Map(library.map((e) => [e.id, e]));
    return recentIds.flatMap((id) => byId.get(id) ?? []).slice(0, RECENT);
  });
  const found = $derived(open ? filterLibrary(library, { ...NO_FILTER, query }) : []);

  function pick(exercise: Exercise): void {
    onclose();
    onpick(exercise);
  }
  function pickAll(): void {
    onclose();
    all?.onpick();
  }
  function create(): void {
    const name = typed;
    onclose();
    oncreate?.(name);
  }
</script>

{#snippet choice(name: string, chosen: boolean, onclick: () => void)}
  <button aria-pressed={all ? chosen : undefined} {onclick}>
    <span class="grow">{name}</span>
    {#if chosen}<span class="act"><Icon name="check" size={20} /></span>{/if}
  </button>
{/snippet}

{#snippet rows(list: readonly Exercise[])}
  <ul class="group">
    {#each list as exercise (exercise.id)}
      <li class="row-link">
        {@render choice(exercise.name, all?.selected === exercise.id, () => pick(exercise))}
      </li>
    {/each}
  </ul>
{/snippet}

<Sheet {open} {onclose} {label} full>
  <div class="search">
    <Icon name="search" size={20} />
    <input
      type="search"
      bind:value={query}
      placeholder="Search {library.length} exercises"
      aria-label="Search exercises"
      autocapitalize="off"
      autocomplete="off"
      autocorrect="off"
      spellcheck="false"
      enterkeyhint="search"
    />
  </div>

  {#if typed && oncreate && canCreate(library, typed)}
    <ul class="group create">
      <li class="row-link">
        <button onclick={create}
          ><span class="act"><Icon name="plus" size={20} /></span><span class="grow act"
            >New exercise “{typed}”</span
          ></button
        >
      </li>
    </ul>
  {/if}
  {#if !typed && all}
    <ul class="group">
      <li class="row-link">{@render choice('All exercises', all.selected === null, pickAll)}</li>
    </ul>
  {/if}
  {#if !typed && recent.length}
    <h3 class="sec">Recent</h3>
    {@render rows(recent)}
    <h3 class="sec">{all ? 'In the log' : 'All exercises'}</h3>
  {/if}
  {#if found.length}
    {@render rows(found)}
  {:else}
    <p class="group-foot">Nothing in the library matches “{typed}”.</p>
  {/if}
</Sheet>

<style>
  .search {
    position: sticky;
    top: -4px;
    z-index: 2;
    margin: 0 0 var(--space-2);
    padding: 4px var(--gutter) 8px;
    background: var(--raised);
  }
  .search :global(.ico) {
    position: absolute;
    top: 16px;
    left: 28px;
    color: var(--ink-2);
    pointer-events: none;
  }
  input {
    width: 100%;
    padding-left: 42px;
    border-radius: var(--radius-pill);
  }
  .create {
    margin-bottom: var(--space-3);
  }
</style>
