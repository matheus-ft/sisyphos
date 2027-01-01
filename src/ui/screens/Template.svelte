<script lang="ts" module>
  import type { Id } from '../../model';
  import type { Target, TargetDraft } from '../template';

  /** The row of targets in the editor: where it is, as it was, and as it stands. */
  interface Editing {
    /** The exercise, by its place and id: a sync may change the template under the sheet. */
    index: number;
    exerciseId: Id;
    /** The row's place among the rows; null for one being added. */
    n: number | null;
    at: number;
    /** One set of a row, to ask something else of its own. */
    split?: boolean;
    /** Sets it has in the template: none yet for a new one. */
    sets: number;
    target: Target;
    start: string;
    draft: TargetDraft;
  }

  /** A draft left for the reference maxes, for when the lifter comes back with one set. */
  let parked: { template: Id; editing: Editing } | null = null;
</script>

<script lang="ts">
  import { untrack } from 'svelte';
  import type { Exercise, Template } from '../../model';
  import { app } from '../app.svelte';
  import ExercisePicker from '../ExercisePicker.svelte';
  import { programLabel } from '../format';
  import Button from '../kit/Button.svelte';
  import EmptyState from '../kit/EmptyState.svelte';
  import Icon from '../kit/Icon.svelte';
  import NavBar from '../kit/NavBar.svelte';
  import ReorderLayer from '../kit/ReorderLayer.svelte';
  import Notes from '../kit/Notes.svelte';
  import Sheet from '../kit/Sheet.svelte';
  import { openMenu, promptDialog, showToast } from '../overlays.svelte';
  import { askText, growDay } from '../program';
  import ProgressSheet from '../program/ProgressSheet.svelte';
  import WeeksSheet from '../program/WeeksSheet.svelte';
  import { acrossWeeks, type WeekEntry } from '../progression';
  import { maxOn, stressWithout } from '../ponos';
  import PonosCard from '../ponos/PonosCard.svelte';
  import { plateStep } from '../prefs';
  import { measureOf } from '../session';
  import {
    addTemplateExercise,
    draftTarget,
    emptyTarget,
    moveTargetRow,
    moveTemplateExercise,
    percentKilos,
    removeTemplateExercise,
    rename,
    rowAfterMove,
    setIntention,
    setLabel,
    setTargetRow,
    setTemplateRest,
    setsSummary,
    targetRows,
    undoTemplateChange,
    type LabelDraft,
    type TargetRow,
  } from '../template';
  import CalendarSheet from '../train/CalendarSheet.svelte';
  import LabelSheet from '../train/LabelSheet.svelte';
  import RestStepper from '../train/RestStepper.svelte';
  import TargetSheet from '../train/TargetSheet.svelte';
  import TemplateExercise from '../train/TemplateExercise.svelte';

  /**
   * A template: what the session is for, its exercises and what each asks. A
   * session is started or planned from it at the top. Rows open to be edited
   * in a sheet with a Save; everything else is in the menus.
   */
  interface Props {
    template: Template;
  }
  let { template }: Props = $props();

  const byId = $derived(new Map(app.library.map((e) => [e.id, e])));
  const nameOf = (id: Id) => byId.get(id)?.name ?? id;
  const measureAt = (id: Id) => {
    const exercise = byId.get(id);
    return exercise ? measureOf(exercise) : 'weight';
  };
  const today = $derived(app.today);
  /** What a percentage comes to if the session were today. */
  const maxes = $derived({ date: today, oneRms: app.oneRms, step: plateStep(app.prefs, 'kg') });
  /** Exercises of recent sessions first: most templates are of what is trained. */
  const recentIds = $derived([
    ...new Set([...app.sessions].reverse().flatMap((s) => s.exercises.map((e) => e.exercise_id))),
  ]);

  /** A change that is its own confirmation. */
  const save = (next: Template) => void app.saveTemplate(next);

  /** A change said in words, with its undo, which works from whatever screen the lifter is on. */
  async function act(next: Template, message: string, strong?: string): Promise<void> {
    const before = template;
    if (!(await app.saveTemplate(next))) return;
    showToast({
      message,
      strong,
      action: {
        label: 'Undo',
        run: () => {
          const now = app.templates.find((t) => t.id === before.id);
          const back = now && undoTemplateChange(now, before, next);
          if (back) save(back);
          else if (now) showToast({ message: 'Not undone: it was changed again since' });
        },
      },
    });
  }

  // --- the targets ----------------------------------------------------------------------

  let editing = $state.raw<Editing | null>(
    untrack(() => {
      const back = parked?.template === template.id ? parked.editing : null;
      parked = null;
      return back;
    }),
  );
  /** Outlives `editing` while the sheet goes down, so it does not empty on the way. */
  let shown = $state.raw<Editing | null>(untrack(() => editing));

  function edit(next: Editing | null): void {
    editing = next;
    if (next) shown = next;
  }

  function editRow(
    index: number,
    row: TargetRow,
    n: number | null,
    sets: number,
    split = false,
  ): void {
    const exerciseId = template.exercises[index].exercise_id;
    const draft = draftTarget(row.target, row.sets, measureAt(exerciseId));
    edit({
      index,
      exerciseId,
      n,
      at: row.at,
      split,
      sets,
      target: row.target,
      start: JSON.stringify(draft),
      draft,
    });
  }

  // By place, which typing in the sheet leaves alone: the rest of the template is added up once.
  const editedIndex = $derived(shown?.index ?? 0);
  const editedAt = $derived(shown?.at ?? 0);
  const editedSets = $derived(shown?.sets ?? 0);
  const others = $derived(
    stressWithout(
      template,
      { index: editedIndex, at: editedAt, sets: editedSets },
      app.library,
      maxOn(app.oneRms, today),
    ),
  );

  /** New sets start from the last ones: a plan usually repeats, or nudges, what it just asked. */
  function addRow(index: number): void {
    const entry = template.exercises[index];
    const target = entry.prescribed.at(-1) ?? emptyTarget(measureAt(entry.exercise_id));
    editRow(index, { at: entry.prescribed.length, sets: 1, target }, null, 0);
  }

  /** Closed without a save: what was typed can be had back. */
  function closeRow(): void {
    const left = editing;
    edit(null);
    if (!left || JSON.stringify(left.draft) === left.start) return;
    showToast({
      message: 'Changes not saved',
      action: { label: 'Keep editing', run: () => edit(left) },
    });
  }

  /** The row is still where the sheet found it; a sync or another tab can move it. */
  function stillThere(at: Editing): boolean {
    const entry = template.exercises[at.index];
    if (entry?.exercise_id !== at.exerciseId) return false;
    const rows = targetRows(entry.prescribed);
    if (at.n === null) return at.at === entry.prescribed.length;
    if (at.split) return JSON.stringify(entry.prescribed[at.at]) === JSON.stringify(at.target);
    const row = rows[at.n];
    return (
      row?.at === at.at &&
      row.sets === at.sets &&
      JSON.stringify(row.target) === JSON.stringify(at.target)
    );
  }

  function saveRow(target: Target, sets: number): void {
    const at = editing;
    if (!at) return;
    if (!stillThere(at)) {
      edit(null);
      showToast({ message: 'The template changed meanwhile, so this was not saved' });
      return;
    }
    edit(null);
    if (JSON.stringify(target) === JSON.stringify(at.target) && sets === at.sets) return;
    void act(
      setTargetRow(template, at.index, at, target, sets),
      at.n === null ? 'Sets added to' : 'Targets saved for',
      nameOf(at.exerciseId),
    );
  }

  function removeRow(index: number, row: Pick<TargetRow, 'at' | 'sets' | 'target'>): void {
    void act(
      setTargetRow(template, index, row, row.target, 0),
      row.sets === 1 ? '1 set removed from' : `${row.sets} sets removed from`,
      nameOf(template.exercises[index].exercise_id),
    );
  }

  /**
   * One more set that asks the same. Equal sets side by side are one row, so it
   * counts in the row it was copied from until it is split off or changed.
   */
  function duplicateRow(index: number, row: TargetRow): void {
    void act(
      setTargetRow(template, index, row, row.target, row.sets + 1),
      '1 set added to',
      nameOf(template.exercises[index].exercise_id),
    );
  }

  /** The last set of a row in the editor by itself; saved with other targets, it is a row of its own. */
  function splitRow(index: number, row: TargetRow, n: number): void {
    editRow(index, { ...row, at: row.at + row.sets - 1, sets: 1 }, n, 1, true);
  }

  const moveRow = (index: number, n: number, by: -1 | 1) =>
    save(moveTargetRow(template, index, n, by));

  function reorderRow(index: number, from: number, to: number): number {
    const { exercise_id, prescribed } = template.exercises[index];
    void act(moveTargetRow(template, index, from, to - from), 'Moved sets of', nameOf(exercise_id));
    return rowAfterMove(prescribed, from, to - from);
  }

  /** From the sheet: what was typed is offered back, as on any close without a save. */
  function fromSheet(run: (at: Editing, n: number) => void): void {
    const at = editing;
    if (!at || at.n === null) return;
    closeRow();
    if (stillThere(at)) run(at, at.n);
  }

  function toMaxes(): void {
    if (editing) parked = { template: template.id, editing };
    edit(null);
    app.go({ name: 'more', page: 'maxes' });
  }

  // --- the exercises --------------------------------------------------------------------

  let adding = $state(false);
  let layer = $state<ReorderLayer | null>(null);
  /** The exercise whose rest is being set, by place. */
  let resting = $state<number | null>(null);
  let restShownFor = $state(0);
  const restEntry = $derived(template.exercises[restShownFor]);

  /** Its one empty target opens at once: filling it in is what the lifter adds it for. */
  async function add(exercise: Exercise): Promise<void> {
    const next = addTemplateExercise(template, exercise);
    const index = next.exercises.length - 1;
    save(next);
    const [target] = next.exercises[index].prescribed;
    const draft = draftTarget(target, 1, measureOf(exercise));
    edit({
      index,
      exerciseId: exercise.id,
      n: 0,
      at: 0,
      sets: 1,
      target,
      start: JSON.stringify(draft),
      draft,
    });
  }

  // --- over the weeks of its program ------------------------------------------------------

  let progress = $state<ProgressSheet | null>(null);
  let adder = $state<WeeksSheet | null>(null);
  /** Each exercise in the other weeks of the block, by place here. */
  const across = $derived(
    template.exercises.map((_, i) => acrossWeeks(app.templates, template, i)),
  );

  /** More weeks of this template's, which is given a program first (`name`) if it has none. */
  function repeat(name: string | null = null): void {
    const { id } = template;
    adder?.show(() => {
      const of = app.templates.find((t) => t.id === id);
      return of ? growDay(app.templates, of, name) : null;
    });
  }
  async function askProgram(): Promise<void> {
    const name = await promptDialog({
      title: 'Name the program',
      body: 'This template becomes its week 1.',
      label: 'Program',
      placeholder: 'Off-season',
      confirmLabel: 'Next',
    });
    if (name) repeat(name);
  }

  function overWeeks(index: number): { label: string; run: () => void } | undefined {
    if (!template.label.name?.trim()) return undefined;
    return across[index].some((e) => e.week > (template.label.week ?? 0))
      ? { label: 'Progress over the weeks', run: () => progress?.show(index) }
      : { label: 'Repeat for more weeks', run: () => repeat() };
  }

  /**
   * Another week in place of this one, with the exercise's card where it was on
   * the screen. In its place, since the weeks are side by side: Back goes to
   * where the first was opened from.
   */
  function turnTo(entry: WeekEntry | undefined, index: number): void {
    if (!entry) return;
    const topOf = (i: number) =>
      document.querySelectorAll('section.ex')[i]?.getBoundingClientRect().top ?? 0;
    const top = topOf(index);
    app.replace({ name: 'template', id: entry.template.id });
    window.scrollBy(0, topOf(entry.index) - top);
  }

  // --- the template's own menu ----------------------------------------------------------

  let labelling = $state(false);
  let labelDraft = $state.raw<LabelDraft | null>(null);
  let planning = $state(false);

  async function askName(): Promise<void> {
    const name = await promptDialog({
      title: 'Rename the template',
      label: 'Name',
      value: template.name,
      confirmLabel: 'Rename',
    });
    if (name && name !== template.name) save(rename(template, name));
  }

  function openLabel(draft: LabelDraft | null = null): void {
    labelDraft = draft;
    labelling = true;
  }

  function menu(anchor: HTMLElement): void {
    openMenu(anchor, [
      [
        { label: 'Rename', icon: 'edit', onselect: () => void askName() },
        { label: 'Program label', icon: 'book', onselect: () => openLabel() },
        ...(template.label.name?.trim() || template.exercises.length === 0
          ? []
          : [
              {
                label: 'Repeat for more weeks',
                icon: 'duplicate' as const,
                onselect: () => void askProgram(),
              },
            ]),
      ],
      [
        {
          label: 'Delete template',
          icon: 'trash',
          danger: true,
          onselect: () => void app.deleteTemplate(),
        },
      ],
    ]);
  }
</script>

<NavBar
  title={template.name}
  meta={programLabel(template.label) ?? undefined}
  back={{ onclick: () => app.back({ name: 'train' }) }}
>
  {#snippet actions()}
    <button
      class="icon-btn icon-btn-glass"
      aria-label="More for this template"
      onclick={(e) => menu(e.currentTarget)}><Icon name="more" /></button
    >
  {/snippet}
</NavBar>

{#if template.exercises.length}
  <!-- In the page, not docked: the tab bar already holds the foot of this screen. -->
  <div class="acts">
    <Button variant="primary" bench onclick={() => void app.create(template)}>Start session</Button>
    <Button bench onclick={() => (planning = true)}>Plan</Button>
  </div>
{/if}

<div class="intention">
  <Notes
    id="template-intention"
    label="What this session is for"
    rows={1}
    placeholder="What this session is for"
    value={template.intention ?? ''}
    onchange={(text) => save(setIntention(template, text))}
  />
</div>

<PonosCard {template} />

{#each template.exercises as entry, index (index)}
  <TemplateExercise
    {entry}
    exercise={byId.get(entry.exercise_id)}
    first={index === 0}
    last={index === template.exercises.length - 1}
    onedit={(row, n) => editRow(index, row, n, row.sets)}
    onadd={() => addRow(index)}
    onremoverow={(row) => removeRow(index, row)}
    onduplicaterow={(row) => duplicateRow(index, row)}
    onsplitrow={(row, n) => splitRow(index, row, n)}
    kilosOf={(target) => percentKilos(target, maxes)}
    onmoverow={(n, by) => moveRow(index, n, by)}
    onreorderrow={(from, to) => reorderRow(index, from, to)}
    onlift={(held, y) => layer?.lift(held, y) ?? null}
    onrest={() => {
      restShownFor = index;
      resting = index;
    }}
    onmove={(by) => save(moveTemplateExercise(template, index, by))}
    onremove={() =>
      void act(removeTemplateExercise(template, index), 'Removed', nameOf(entry.exercise_id))}
    overWeeks={overWeeks(index)}
    weeks={{
      cells: across[index].map((e) => ({
        week: e.week,
        asks: askText(e.template.exercises[e.index].prescribed),
        template: e.template.id,
      })),
      current: template.id,
      onturn: (id) =>
        turnTo(
          across[index].find((e) => e.template.id === id),
          index,
        ),
    }}
  />
{:else}
  <EmptyState
    title="Nothing in it yet"
    line="Add the exercises and what each asks. A session started from it begins with them."
    action={{ label: 'Add an exercise', onclick: () => (adding = true) }}
  />
{/each}

<ReorderLayer
  bind:this={layer}
  items={template.exercises.map((e) => ({
    name: nameOf(e.exercise_id),
    line: setsSummary(e.prescribed) || 'No sets yet',
  }))}
  onmove={(from, to) =>
    void act(
      moveTemplateExercise(template, from, to - from),
      'Moved',
      nameOf(template.exercises[from].exercise_id),
    )}
/>

{#if template.exercises.length}
  <div class="add">
    <Button full onclick={() => (adding = true)}
      ><Icon name="plus" size={20} stroke={2.2} />Add an exercise</Button
    >
  </div>
{/if}

<ExercisePicker
  open={adding}
  onclose={() => (adding = false)}
  library={app.library}
  {recentIds}
  onpick={add}
  oncreate={app.startCreating}
/>

{#if shown}
  {@const s = editing ?? shown}
  <TargetSheet
    open={editing !== null}
    onclose={closeRow}
    name={nameOf(s.exerciseId)}
    exercise={byId.get(s.exerciseId)}
    target={s.target}
    draft={s.draft}
    ondraft={(draft) => editing && edit({ ...editing, draft })}
    onsave={saveRow}
    canMove={{
      up: !s.split && (s.n ?? 0) > 0,
      down:
        !s.split &&
        s.n !== null &&
        s.n < targetRows(template.exercises[s.index]?.prescribed ?? []).length - 1,
    }}
    onmove={(by) => fromSheet((at, n) => moveRow(at.index, n, by))}
    onremove={s.n === null || s.split
      ? undefined
      : () => fromSheet((at) => removeRow(at.index, at))}
    onmaxes={toMaxes}
    {others}
  />
{/if}

<Sheet
  open={resting !== null}
  onclose={() => (resting = null)}
  label="Rest after {restEntry ? nameOf(restEntry.exercise_id) : ''}"
>
  {#if restEntry}
    <RestStepper
      exercise={byId.get(restEntry.exercise_id)}
      value={restEntry.rest_s}
      onchange={(seconds) => save(setTemplateRest(template, restShownFor, seconds))}
    />
  {/if}
</Sheet>

<LabelSheet
  open={labelling}
  label={template.label}
  draft={labelDraft}
  onclose={(typed) => {
    labelling = false;
    if (!typed) return;
    showToast({
      message: 'Changes not saved',
      action: { label: 'Keep editing', run: () => openLabel(typed) },
    });
  }}
  onsave={(label) => {
    labelling = false;
    save(setLabel(template, label));
  }}
/>

<ProgressSheet bind:this={progress} {template} />
<WeeksSheet bind:this={adder} />

<CalendarSheet
  open={planning}
  onclose={() => (planning = false)}
  label="Pick a day to plan"
  sessions={app.current}
  {today}
  min={today}
  onpick={(date) => {
    planning = false;
    void app.create(template, { planned: true, date });
  }}
/>

<style>
  .acts {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: var(--space-2);
    margin: var(--space-1) var(--gutter) var(--space-3);
  }
  .intention {
    margin: 0 var(--gutter) var(--space-3);
  }
  .intention :global(textarea) {
    padding: 14px 16px;
    border-radius: var(--radius-lg);
    background: var(--surface);
  }
  .add {
    margin: var(--space-3) var(--gutter) 0;
  }
</style>
