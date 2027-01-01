<script lang="ts">
  import { untrack } from 'svelte';
  import type { ProgramLabel } from '../../model';
  import { programLabel } from '../format';
  import Button from '../kit/Button.svelte';
  import Icon from '../kit/Icon.svelte';
  import Sheet from '../kit/Sheet.svelte';
  import { labelDraft, readLabel, WEEKDAYS, type LabelDraft } from '../template';

  /**
   * The program label a session started from the template copies: the
   * program, its block, the week and day in it, and the weekday it falls on.
   * The line under the fields is how it will read everywhere else.
   */
  interface Props {
    open: boolean;
    label: ProgramLabel;
    /** Closed without saving; `typed` is what would be lost, if anything. */
    onclose: (typed: LabelDraft | null) => void;
    onsave: (label: ProgramLabel) => void;
    /** What was typed before the sheet was closed by mistake. */
    draft?: LabelDraft | null;
  }
  let { open, label, onclose, onsave, draft = null }: Props = $props();

  const uid = $props.id();
  let typed = $state(untrack(() => labelDraft(label)));
  let tried = $state(false);
  $effect(() => {
    if (!open) return;
    untrack(() => {
      typed = draft ?? labelDraft(label);
      tried = false;
    });
  });

  const read = $derived(readLabel(typed));
  const summary = $derived(read.label ? programLabel(read.label) : null);
  const bad = (key: 'block' | 'week' | 'day') => tried && read.problems.includes(key);

  function save(): void {
    tried = true;
    if (read.label) onsave(read.label);
  }
  function close(): void {
    const was = labelDraft(label);
    const changed = JSON.stringify($state.snapshot(typed)) !== JSON.stringify(was);
    onclose(changed ? $state.snapshot(typed) : null);
  }
  const cap = (day: string) => day.charAt(0).toUpperCase() + day.slice(1);
</script>

{#snippet number(key: 'block' | 'week' | 'day', name: string)}
  <div class="field">
    <label for="{uid}-{key}">{name}</label>
    <input
      id="{uid}-{key}"
      class="tabular"
      inputmode="numeric"
      autocomplete="off"
      aria-invalid={bad(key) ? 'true' : undefined}
      bind:value={typed[key]}
    />
  </div>
{/snippet}

<Sheet {open} onclose={close} label="Program label" full>
  {#snippet action()}<Button variant="primary" onclick={save}>Save</Button>{/snippet}
  <div class="card grid">
    <div class="field wide">
      <label for="{uid}-name">Program</label>
      <input
        id="{uid}-name"
        placeholder="Rebuild"
        autocomplete="off"
        autocapitalize="sentences"
        bind:value={typed.name}
      />
    </div>
    {@render number('block', 'Block')}
    {@render number('week', 'Week')}
    {@render number('day', 'Day')}
    {#if tried && read.problems.length}
      <p class="problem wide">Block, week and day are whole numbers from 1 to 99.</p>
    {/if}
    <div class="field wide">
      <label for="{uid}-weekday">Weekday</label>
      <div class="select">
        <select id="{uid}-weekday" bind:value={typed.weekday}>
          <option value="">Any</option>
          <!-- One written some other way elsewhere stays rather than being lost. -->
          {#if typed.weekday && !WEEKDAYS.some((d) => d === typed.weekday)}
            <option value={typed.weekday}>{typed.weekday}</option>
          {/if}
          {#each WEEKDAYS as day (day)}<option value={day}>{cap(day)}</option>{/each}
        </select>
        <Icon name="down" size="sm" />
      </div>
    </div>
  </div>
  <p class="group-foot" aria-live="polite">
    {summary ? `Reads as ${summary}.` : 'No label yet.'} A session started from the template carries it.
  </p>
</Sheet>

<style>
  .grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--space-4) var(--space-3);
  }
  .wide {
    grid-column: 1 / -1;
  }
  .select {
    position: relative;
  }
  .select :global(.ico) {
    position: absolute;
    top: 14px;
    right: 14px;
    color: var(--ink-2);
    pointer-events: none;
  }
  .problem {
    font-size: var(--fs-foot);
  }
</style>
