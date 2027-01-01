<script lang="ts">
  import type { Exercise, ExerciseInstance, Id, PerformedSet, Session } from '../../model';
  import { app } from '../app.svelte';
  import { entryContext, rowTargets } from '../entry';
  import Icon from '../kit/Icon.svelte';
  import Laurel from '../kit/Laurel.svelte';
  import { longpress } from '../kit/longpress';
  import type { Drag } from '../kit/reorder';
  import Notes from '../kit/Notes.svelte';
  import { openMenu } from '../overlays.svelte';
  import {
    addSet,
    amountOf,
    formatSeconds,
    measureOf,
    moveExercise,
    needsBodyweight,
    removeExercise,
    removeSet,
    setExerciseNotes,
    skipSet,
    unitOf,
  } from '../session';
  import {
    doneSummary,
    recordNote,
    targetRpeText,
    lastSummary,
    upcomingLine,
    warmupsText,
    type CardMode,
  } from './cards';
  import type { Desk } from './desk.svelte';
  import type { Draft } from './desk';
  import { setLabel } from './panel';
  import SetRow from './SetRow.svelte';
  import { addWarmups, warmupPlan, type WarmupPlan } from './warmups';

  /**
   * One exercise of a session. Where the lifter is, it stands open with its
   * sets; done, it folds to what was lifted; still to come, to what is asked. A
   * tap on the name opens a folded one. Sets are picked here and entered in the
   * composer (Composer.svelte); every other act is in the menus.
   */
  interface Props {
    session: Session;
    instance: ExerciseInstance;
    /** Missing when the log names an exercise this library does not have. */
    exercise: Exercise | undefined;
    mode: CardMode;
    /** The last other session's visit to this exercise. */
    last: ExerciseInstance | null;
    /** The sessions before this one, for suggestions. */
    earlier: Session[];
    desk: Desk;
    /** The set in the composer, wherever in the session it is, and its figures as they stand. */
    entering: { setId: Id; draft: Draft } | null;
    /** The sets that were records when lifted. */
    records: ReadonlySet<Id>;
    /** A finished session not being edited: everything shows, nothing changes. */
    locked: boolean;
    /** Saves a change that is its own confirmation: a set added, a note. */
    onsave: (next: Session) => void;
    /** Saves a change, says what it was and offers to take it back. */
    onact: (next: Session, message: string) => void;
    onselect: (set: PerformedSet) => void;
    /** A set carried `by` places among this exercise's. */
    onmoveset: (set: PerformedSet, by: number) => void;
    /** The finger holding this card's head has moved: takes the card up. */
    onlift: (held: HTMLElement, y: number) => Drag | null;
    onsetmenu: (set: PerformedSet, anchor: HTMLElement) => void;
    onhistory: (exercise: Exercise) => void;
    onbodyweight: () => void;
  }
  let {
    session,
    instance,
    exercise,
    mode,
    last,
    earlier,
    desk,
    entering,
    records,
    locked,
    onsave,
    onact,
    onselect,
    onmoveset,
    onlift,
    onsetmenu,
    onhistory,
    onbodyweight,
  }: Props = $props();

  const measure = $derived(exercise ? measureOf(exercise) : 'weight');
  const timed = $derived(measure === 'time');
  const name = $derived(exercise?.name ?? instance.exercise_id);
  const position = $derived(session.exercises.findIndex((e) => e.id === instance.id));
  const newId = () => crypto.randomUUID();

  /** A card the lifter opened, or folded, by hand; it starts again when its place changes. */
  let tapped = $state<boolean | null>(null);
  const place = $derived(mode);
  $effect(() => {
    void place;
    tapped = null;
  });
  const open = $derived(
    tapped ?? (mode === 'current' || (locked && session.exercises.length <= 6)),
  );

  let noting = $state(false);
  const noteId = $derived(`note-${instance.id}`);

  // --- what the sets are offered ------------------------------------------------------

  const contexts = $derived(
    new Map(
      instance.performed
        .filter((s) => s.state !== 'done')
        .map((s) => [
          s.id,
          entryContext({
            session,
            instance,
            set: s,
            exercise,
            sessions: earlier,
            oneRms: app.oneRms,
            prefs: app.prefs,
            chosen: desk.unit(instance.exercise_id),
          }),
        ]),
    ),
  );
  const firstWorking = $derived(
    instance.performed.find((s) => !s.is_warmup && s.state === 'pending') ?? null,
  );
  const lead = $derived(firstWorking ? (contexts.get(firstWorking.id) ?? null) : null);
  const warmups = $derived(
    open && lead && !locked && !desk.hidesWarmups(instance.id)
      ? warmupPlan({ instance, exercise, ctx: lead })
      : null,
  );

  function warmUp(plan: WarmupPlan, rungs: WarmupPlan['rungs']): void {
    onact(
      addWarmups(session, instance.id, plan, rungs, newId),
      rungs.length === 1 ? 'Warm-up added' : `${rungs.length} warm-ups added`,
    );
  }

  const lastText = $derived(lastSummary(last, exercise));
  const targetRpe = $derived(targetRpeText(instance));
  const summary = $derived(doneSummary(instance, exercise, records));

  /** Working sets count from 1; warm-ups wear a W. */
  const numbers = $derived.by(() => {
    let n = 0;
    return new Map(instance.performed.map((s) => [s.id, s.is_warmup ? 'W' : String(++n)]));
  });

  interface Figures {
    amount: string;
    unit: string;
    reps: string;
    rpe: string;
  }

  /**
   * What a set's row shows: what was lifted, else what is being entered, else what
   * is asked. A correction not saved yet shows only while the set is in the composer.
   */
  function figuresOf(set: PerformedSet): Figures {
    const asked = contexts.get(set.id);
    // A skipped set shows what was asked of it, which a weight the app would suggest is not.
    const ctx = asked && set.state === 'skipped' ? { ...asked, suggestion: null } : asked;
    const target = ctx ? rowTargets(instance, set, ctx, timed) : { amount: '', reps: '', rpe: '' };
    const begun = set.state === 'done' ? null : desk.draft(set.id);
    const draft = entering?.setId === set.id ? entering.draft : begun;
    const amount = amountOf(set);
    const own =
      amount === null ? '' : timed ? formatSeconds(amount).replace(' s', '') : String(amount);
    const text = draft?.amount || own || target.amount;
    const unit = timed ? '' : (draft?.unit ?? unitOf(set) ?? ctx?.unit ?? 'kg');
    return {
      amount: exercise?.load_type === 'bw_plus' && Number(text) >= 0 && text ? `+${text}` : text,
      unit,
      reps: draft?.reps || String(set.reps ?? '') || target.reps,
      rpe: set.is_warmup ? '' : String(set.rpe ?? '') || target.rpe,
    };
  }

  function spoken(set: PerformedSet, f: Figures): string {
    const what = setLabel(instance, set);
    const skipped = set.state === 'skipped';
    if (skipped && !f.amount && !f.reps && !f.rpe) return `${what}, skipped`;
    const load = f.amount ? `${f.amount} ${timed ? '' : f.unit}`.trim() : 'no load yet';
    const reps = timed || !f.reps ? '' : ` for ${f.reps}`;
    const rpe = f.rpe ? (set.state === 'done' ? `, RPE ${f.rpe}` : `, target RPE ${f.rpe}`) : '';
    if (skipped) return `${what}, skipped, was ${f.amount ? load : 'any load'}${reps}${rpe}`;
    const state = records.has(set.id) ? ', record' : set.state === 'done' ? ', done' : '';
    return `${what}, ${load}${reps}${rpe}${state}`;
  }

  const swipes = (set: PerformedSet) =>
    locked
      ? []
      : [
          ...(set.state === 'pending'
            ? [
                {
                  label: 'Skip',
                  icon: 'skip' as const,
                  onselect: () =>
                    onact(
                      skipSet(session, instance.id, set.id, true),
                      `${setLabel(instance, set)} skipped`,
                    ),
                },
              ]
            : []),
          {
            label: 'Remove',
            icon: 'trash' as const,
            danger: true,
            onselect: () =>
              onact(removeSet(session, instance.id, set.id), `${setLabel(instance, set)} removed`),
          },
        ];

  // --- the exercise's own menu --------------------------------------------------------

  function note(): void {
    noting = true;
    tapped = true;
    requestAnimationFrame(() => document.getElementById(noteId)?.focus());
  }

  function menu(anchor: HTMLElement): void {
    const change = locked
      ? []
      : [
          [
            {
              label: instance.notes ? 'Edit note' : 'Add a note',
              icon: 'note' as const,
              onselect: note,
            },
            ...(desk.hidesWarmups(instance.id)
              ? [
                  {
                    label: 'Suggest warm-ups',
                    icon: 'flame' as const,
                    onselect: () => desk.hideWarmups(instance.id, false),
                  },
                ]
              : []),
          ],
          [
            {
              label: 'Move up',
              icon: 'up' as const,
              disabled: position === 0,
              onselect: () => onsave(moveExercise(session, instance.id, -1)),
            },
            {
              label: 'Move down',
              icon: 'downArrow' as const,
              disabled: position === session.exercises.length - 1,
              onselect: () => onsave(moveExercise(session, instance.id, 1)),
            },
          ],
          [
            {
              label: 'Remove exercise',
              icon: 'trash' as const,
              danger: true,
              onselect: () => onact(removeExercise(session, instance.id), `${name} removed`),
            },
          ],
        ];
    const see = exercise
      ? [{ label: 'History', icon: 'clock' as const, onselect: () => onhistory(exercise) }]
      : [];
    openMenu(anchor, [see, ...change], { title: name });
  }

  const missingBodyweight = $derived(exercise ? needsBodyweight(session, exercise) : false);
  const noted = $derived(noting || !!instance.notes);
</script>

<section class="card ex" class:upcoming={mode === 'upcoming'} aria-label={name} data-reorder>
  <header use:longpress={{ onpress: menu, drag: locked ? undefined : onlift }}>
    <button
      class="head"
      aria-expanded={open}
      disabled={mode === 'current'}
      onclick={() => (tapped = !open)}
    >
      <h2 class="name">{name}</h2>
      {#if open}
        {#if lastText || targetRpe}
          <span class="line"
            >{#if lastText}Last time <b class="tabular">{lastText}</b>{/if}{#if targetRpe}{lastText
                ? ', target'
                : 'Target'}
              {targetRpe}{/if}</span
          >
        {/if}
      {:else if mode === 'done'}
        <span class="sets"
          >{#each summary.sets as s, i (i)}<span class="tabular" class:rec={s.record}>{s.text}</span
            >{:else}No sets done{/each}</span
        >
        {#if warmupsText(summary.warmups) || recordNote(summary.recordReps)}
          <span class="line foot">
            {#if recordNote(summary.recordReps)}<Laurel />{recordNote(
                summary.recordReps,
              )}{:else}{warmupsText(summary.warmups)}{/if}
          </span>
        {/if}
      {:else}
        <span class="line">{upcomingLine(instance, lastText)}</span>
      {/if}
    </button>
    {#if mode === 'done' && !open}
      <span class="seal"><Icon name="check" size={16} stroke={3} label="Done" /></span>
    {:else if mode !== 'current' && !open}
      <Icon name="down" size="sm" />
    {/if}
    {#if open}
      <button class="icon-btn" aria-label="More for {name}" onclick={(e) => menu(e.currentTarget)}
        ><Icon name="more" size={22} /></button
      >
    {/if}
  </header>

  {#if open}
    {#if noted}
      <div class="note">
        {#if locked}
          <p>{instance.notes}</p>
        {:else}
          <Notes
            id={noteId}
            label="Note on {name}"
            rows={1}
            placeholder="A note on {name}"
            value={instance.notes ?? ''}
            onchange={(text) => onsave(setExerciseNotes(session, instance.id, text))}
          />
        {/if}
      </div>
    {/if}

    {#if warmups}
      <div class="warm" role="group" aria-labelledby="warm-{instance.id}">
        <p id="warm-{instance.id}">Add a warm-up</p>
        {#each warmups.rungs as rung (rung.load)}
          <button
            class="rung"
            aria-label="Add {rung.load} {warmups.unit} for {rung.reps}"
            onclick={() => warmUp(warmups, [rung])}
            ><span class="tabular">{rung.load} × {rung.reps}</span></button
          >
        {/each}
        {#if warmups.rungs.length > 1}
          <button
            class="all"
            aria-label="Add all the warm-ups"
            onclick={() => warmUp(warmups, warmups.rungs)}>All</button
          >
        {/if}
        <button
          class="icon-btn"
          aria-label="Hide suggested warm-ups"
          onclick={() => desk.hideWarmups(instance.id, true)}
          ><Icon name="close" size={16} /></button
        >
      </div>
    {/if}

    {#if instance.performed.length}
      <div class="columns" class:timed aria-hidden="true">
        <span>Set</span>
        <span>{timed ? 'Time' : 'Load'}</span>
        {#if !timed}<span>Reps</span>{/if}
        <span>RPE</span>
      </div>
      {#each instance.performed as set (set.id)}
        {@const f = figuresOf(set)}
        <SetRow
          id={set.id}
          number={numbers.get(set.id) ?? ''}
          {...f}
          state={set.state}
          active={entering?.setId === set.id}
          warmup={set.is_warmup}
          record={records.has(set.id) && set.state === 'done' && !set.is_warmup}
          {timed}
          label={spoken(set, f)}
          onselect={() => onselect(set)}
          onmenu={(anchor) => onsetmenu(set, anchor)}
          onreorder={locked ? undefined : (from, to) => onmoveset(set, to - from)}
          actions={swipes(set)}
        />
      {/each}
    {/if}

    {#if missingBodyweight && !locked}
      <button class="line-act" onclick={onbodyweight}
        ><Icon name="scale" size={20} />Enter today’s bodyweight, which counts in these sets</button
      >
    {/if}
    {#if !locked}
      <div class="line-acts">
        <button class="line-act" onclick={() => onsave(addSet(session, instance.id, newId))}
          ><Icon name="plus" size={20} stroke={2.2} />Add set</button
        >
        {#if !noted}
          <button class="line-act side" aria-label="Note on {name}" onclick={note}
            ><Icon name="note" size={20} />Note</button
          >
        {/if}
      </div>
    {/if}
  {/if}
</section>

<style>
  .ex {
    --set-columns: 38px minmax(0, 1.35fr) minmax(0, 0.8fr) minmax(0, 0.8fr) 34px;
    margin-bottom: 10px;
    padding: 0 0 4px;
    overflow: hidden;
  }

  header {
    display: flex;
    align-items: center;
    padding-right: var(--space-4);
    color: var(--ink-2);
  }
  header .icon-btn {
    align-self: flex-start;
    margin: 6px -10px 0 0;
    color: inherit;
  }

  .head {
    display: grid;
    flex: 1;
    gap: 3px;
    min-width: 0;
    padding: 14px var(--space-4) 10px;
    text-align: left;
  }
  .name {
    color: var(--ink);
  }
  .line,
  .sets {
    font-size: 14px;
    line-height: 1.35;
    color: var(--ink-2);
  }
  .line b {
    color: var(--ink);
  }
  .sets {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 14px;
    font-size: var(--fs-meta);
    color: var(--ink);
  }
  .rec {
    color: var(--laurel);
  }
  .foot {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .seal {
    color: var(--success);
  }

  .note {
    margin: 0 var(--space-4) 10px;
  }
  .note p {
    font-size: var(--fs-meta);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }

  .warm {
    position: relative;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    column-gap: 2px;
    margin: 0 10px 8px;
    padding: 4px 4px 1px 10px;
    border-radius: 16px;
    background: var(--fill);
  }
  .warm p {
    width: 100%;
    margin-bottom: 6px;
    padding-left: 4px;
    font-size: var(--fs-foot);
    line-height: 22px;
    color: var(--ink-2);
  }
  /* The pill is what shows; the 44 px around it is what is tapped. */
  .rung {
    min-width: var(--tap);
    font-size: var(--fs-meta);
    color: var(--accent);
    white-space: nowrap;
  }
  .rung span {
    display: block;
    margin: 0 1px;
    padding: 0 6px;
    border-radius: var(--radius-pill);
    background: var(--surface);
    line-height: 32px;
  }
  .rung:active span {
    background: var(--fill-strong);
  }
  .all {
    min-width: var(--tap);
    font-size: var(--fs-meta);
    font-weight: var(--fw-strong);
    color: var(--accent);
  }
  /* On the label's line, reaching up over it so that it stays clear of the rungs. */
  .warm .icon-btn {
    position: absolute;
    top: -7px;
    right: 0;
    margin: 0;
    color: var(--ink-2);
  }

  .columns {
    display: grid;
    grid-template-columns: var(--set-columns);
    padding: 0 12px;
    font-size: var(--fs-caption);
    line-height: 22px;
    text-align: center;
    color: var(--ink-2);
  }
  .columns.timed span:nth-child(2) {
    grid-column: span 2;
  }

  .line-act {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    min-height: 48px;
    padding: 0 20px;
    font-size: 16px;
    line-height: 1.3;
    text-align: left;
    color: var(--accent);
  }
  .line-acts {
    display: flex;
    justify-content: space-between;
  }
  .line-acts .line-act {
    width: auto;
  }
  .side {
    gap: 7px;
  }
  .line-act:active {
    opacity: 0.5;
  }
</style>
