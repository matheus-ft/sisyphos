<script lang="ts">
  import type {
    Exercise,
    ExerciseInstance,
    Id,
    LoadUnit,
    PerformedSet,
    Session,
  } from '../../model';
  import { app } from '../app.svelte';
  import { clipboard } from '../clipboard.svelte';
  import { restBell } from '../device';
  import { entryContext, entryPrefill } from '../entry';
  import ExercisePicker from '../ExercisePicker.svelte';
  import {
    formatMinutes,
    longDate,
    programLabel,
    sessionMinutes,
    shortDate,
    weekday,
  } from '../format';
  import Button from '../kit/Button.svelte';
  import { dock } from '../kit/dock';
  import Icon from '../kit/Icon.svelte';
  import NavBar from '../kit/NavBar.svelte';
  import ReorderLayer from '../kit/ReorderLayer.svelte';
  import Notes from '../kit/Notes.svelte';
  import Switch from '../kit/Switch.svelte';
  import { live } from '../live.svelte';
  import { doneSets } from '../../metrics/workload';
  import { openMenu, promptDialog, showToast, type MenuItem } from '../overlays.svelte';
  import { askedOf, stressLine, stressOf } from '../ponos';
  import PonosCard from '../ponos/PonosCard.svelte';
  import PonosSheet from '../ponos/PonosSheet.svelte';
  import { plateStep } from '../prefs';
  import {
    addExercise,
    amountOf,
    copyOf,
    duplicateSet,
    editSet,
    formatSet,
    isLive,
    lastInstance,
    measureOf,
    moveExercise,
    moveSet,
    pasteEdit,
    planSet,
    removeSet,
    setDate,
    skipSet,
    unitOf,
    type SetEdit,
  } from '../session';
  import { defaultTemplateName } from '../sharecard';
  import type { Suggestion } from '../suggest';
  import { sessionName } from '../train';
  import CalendarSheet from '../train/CalendarSheet.svelte';
  import { cardMode, firstPending, recordSetIds, upcomingLine } from './cards';
  import BodyweightDialog from './BodyweightDialog.svelte';
  import { amountText, differs, figuresFrom, heldText, partialOf } from './composer';
  import Composer from './Composer.svelte';
  import ConflictRow from './ConflictRow.svelte';
  import { Desk } from './desk.svelte';
  import ExerciseCard from './ExerciseCard.svelte';
  import {
    climb,
    restStarted,
    savedSet,
    savedToast,
    sessionsBefore,
    setsLeft,
    startsRest,
    suggestToAll,
    undoSet,
    weighInOffer,
  } from './flow';
  import { activeSetId, ringedRpe, setLabel, targetText } from './panel';
  import SessionStrip from './SessionStrip.svelte';
  import { undoChange } from './undo';

  /**
   * A session on screen: under way, planned ahead, or past. It comes up over
   * the app and goes down again, with no tab bar. The list says what is done
   * and what is asked; the composer docked under it enters the set in turn, or
   * the one tapped. Saving a working set starts the rest, which the shell shows.
   */
  interface Props {
    session: Session;
  }
  let { session }: Props = $props();

  const byId = $derived(new Map(app.library.map((e) => [e.id, e])));
  const sessionId = $derived(session.id);
  const desk = $derived(new Desk(sessionId));
  const open = $derived(session.ended_at === null);
  const planned = $derived(session.started_at === null);
  /** A finished session opens to be read: looking back should never nudge a set. */
  let unlocked = $state(false);
  $effect(() => {
    void sessionId;
    unlocked = false;
    picked = null;
  });
  const locked = $derived(!open && !unlocked);
  /** Lifted now: only then does a set start a rest. */
  const lifting = $derived(isLive(session));

  const hasBodyweightWork = $derived(
    session.exercises.some((e) => byId.get(e.exercise_id)?.load_type === 'bw_plus'),
  );
  /** Exercises of recent sessions first: most days repeat a recent one. */
  const recentIds = $derived([
    ...new Set([...app.sessions].reverse().flatMap((s) => s.exercises.map((e) => e.exercise_id))),
  ]);
  /** Suggestions and "last time" look back from this session's date, not from today. */
  const earlier = $derived(sessionsBefore(app.sessions, session.date));
  const progress = $derived(climb(session, app.sessions));
  const records = $derived(recordSetIds(session, app.sessions, app.library, app.manualRecords));
  const weighIn = $derived(weighInOffer(session, app.bodyweights));

  const title = $derived(sessionName(session, app.library));
  const minutes = $derived(sessionMinutes(session, live.now));
  const took = $derived(minutes === null ? null : formatMinutes(minutes));
  const meta = $derived(
    lifting
      ? (took ?? '')
      : open
        ? `${planned ? 'Planned, ' : ''}${longDate(session.date)}`
        : // The long date in full is in the details below; here the bar has buttons at both ends.
          [`${weekday(session.date)} ${shortDate(session.date)}`, took].filter(Boolean).join(', '),
  );

  // --- Ponos: what is done of the work asked --------------------------------------------

  const under = $derived(open && !planned);
  const doneWork = $derived(under ? doneSets([session], app.library) : []);
  const askedWork = $derived(under ? askedOf(session, app) : null);
  /** Beside the time, where a glance at the bench does not have to pass over it. */
  const stress = $derived(
    under && (askedWork || doneWork.length)
      ? stressLine(stressOf(doneWork), askedWork && stressOf(askedWork))
      : null,
  );
  let ponos = $state(false);

  // --- the set being entered -----------------------------------------------------------

  /** A set the lifter tapped, over the one in turn. */
  let picked = $state<{ instanceId: Id; setId: Id } | null>(null);
  const inTurn = $derived(open && !planned ? firstPending(session) : null);
  const entering = $derived.by(() => {
    if (locked) return null;
    const instance = session.exercises.find((e) => e.id === picked?.instanceId);
    const set = instance?.performed.find((s) => s.id === picked?.setId);
    return instance && set ? { instance, set } : inTurn;
  });
  const isPicked = $derived(entering !== null && entering.set.id !== inTurn?.set.id);

  /** Everything the composer shows for it. */
  const composing = $derived.by(() => {
    if (!entering) return null;
    const { instance, set } = entering;
    const exercise = byId.get(instance.exercise_id);
    const measure = exercise ? measureOf(exercise) : 'weight';
    const kept = desk.draft(set.id);
    const ctx = entryContext({
      session,
      instance,
      set,
      exercise,
      sessions: earlier,
      oneRms: app.oneRms,
      prefs: app.prefs,
      chosen: desk.unit(instance.exercise_id),
      unit: kept?.unit,
    });
    const draft = kept ?? figuresFrom(entryPrefill(instance, set, ctx), set, measure, ctx.unit);
    const kind = instance.performed.filter((s) => s.is_warmup === set.is_warmup);
    const name = exercise?.name ?? instance.exercise_id;
    const target = targetText(instance, set);

    // Other figures worth a tap, while the set is still to do.
    const offers: { label: string; spoken?: string; take: () => void }[] = [];
    const take = (figures: { amount: string; reps?: string }) => () =>
      desk.setDraft(set.id, { ...draft, ...figures });
    const { suggestion } = ctx;
    if (set.state === 'pending' && measure === 'weight') {
      if (suggestion && draft.amount !== String(suggestion.load)) {
        const load = String(suggestion.load);
        offers.push({ label: `Suggested ${load}`, take: take({ amount: load }) });
      }
      if (suggestion) {
        const left = setsLeft(instance, set);
        const starts = (s: PerformedSet) =>
          s.id === set.id ? draft.amount : startingLoad(instance, s).amount;
        if (left.length > 1 && left.some((s) => starts(s) !== String(suggestion.load))) {
          const all = `the ${left.length} left`;
          offers.push({
            label: offers.length ? `For ${all}` : `${suggestion.load} for ${all}`,
            spoken: `${suggestion.load} ${suggestion.unit} for ${all}`,
            take: () => suggestAll(instance, set, suggestion),
          });
        }
      }
      const before = instance.performed
        .slice(
          0,
          instance.performed.findIndex((s) => s.id === set.id),
        )
        .findLast((s) => s.state === 'done' && s.is_warmup === set.is_warmup);
      const amount = before && unitOf(before) === draft.unit ? amountOf(before) : null;
      if (before && amount !== null && !set.is_warmup) {
        const figures = { amount: amountText(amount, measure), reps: String(before.reps ?? '') };
        if (figures.amount !== draft.amount || figures.reps !== draft.reps) {
          offers.push({
            label: `As ${setLabel(instance, before).toLowerCase()}: ${figures.amount} × ${figures.reps}`,
            take: take(figures),
          });
        }
      }
    }
    return {
      instance,
      set,
      exercise,
      measure,
      draft,
      begun: kept !== null,
      step: ctx.step,
      title: `${setLabel(instance, set)} of ${kind.length}`,
      about: target ? `${name}, target ${target}` : name,
      targetRpe: ringedRpe(instance, set),
      offers,
      reason: set.state === 'pending' ? (suggestion?.reason ?? null) : null,
    };
  });

  /** The load a set starts from in the composer, as written there. */
  function startingLoad(
    instance: ExerciseInstance,
    set: PerformedSet,
  ): { amount: string; unit: LoadUnit } {
    const kept = desk.draft(set.id);
    if (kept) return { amount: kept.amount, unit: kept.unit };
    const ctx = entryContext({
      session,
      instance,
      set,
      exercise: byId.get(instance.exercise_id),
      sessions: earlier,
      oneRms: app.oneRms,
      prefs: app.prefs,
      chosen: desk.unit(instance.exercise_id),
    });
    return { amount: String(entryPrefill(instance, set, ctx).amount ?? ''), unit: ctx.unit };
  }

  /** The card that stands open: the one with the set being entered. */
  const active = $derived(
    activeSetId(open || unlocked, entering?.set.id ?? null, inTurn?.set.id ?? null),
  );

  function select(instance: ExerciseInstance, set: PerformedSet): void {
    if (locked) {
      showToast({
        message: 'Finished sessions are locked',
        action: { label: 'Edit', run: () => (unlocked = true) },
      });
      return;
    }
    // A correction begun on it earlier and left without a save, however it was left, is dropped.
    // A set still to do keeps its numbers.
    if (set.state === 'done' && set.id !== entering?.set.id) desk.setDraft(set.id, null);
    picked = { instanceId: instance.id, setId: set.id };
  }

  // --- changing the session -------------------------------------------------------------

  /** A change that is its own confirmation. */
  function save(next: Session): void {
    void app.save(next);
  }

  /** A change said in words, with an undo that works from whatever screen the lifter is on by then (`say`). */
  function act(next: Session, message: string): void {
    picked = null;
    say(next, message);
  }

  /** Carried to another place. The set in the composer stays there: a move changes no figure. */
  function moved(next: Session, name: string): void {
    say(next, 'Moved', name);
  }

  /** `back` takes the change back, out of the session as it is by then. */
  function say(
    next: Session,
    message: string,
    strong?: string,
    back?: (now: Session) => Session,
  ): void {
    const before = session;
    void app.save(next).then((saved) => {
      if (!saved) return;
      showToast({
        message,
        strong,
        action: {
          label: 'Undo',
          run: () => {
            const now = app.current.find((s) => s.id === before.id);
            if (now) void app.save(back ? back(now) : undoChange(now, before, next));
          },
        },
      });
    });
  }

  /** The weight suggested for a set, on every set left like it, over whatever was begun on them too. */
  function suggestAll(
    instance: ExerciseInstance,
    like: PerformedSet,
    suggestion: Suggestion,
  ): void {
    const { load, unit } = suggestion;
    const before = session;
    const next = suggestToAll(session, instance.id, like, suggestion);
    const left = setsLeft(instance, like);
    const from = left.map((s) => ({ id: s.id, ...startingLoad(instance, s) }));
    const here = desk;
    for (const { id } of from) {
      const draft = here.draft(id);
      if (draft) here.setDraft(id, { ...draft, amount: String(load), unit });
    }
    say(next, `${load} ${unit} for the ${left.length} sets left`, undefined, (now) => {
      for (const { id, ...was } of from) {
        // Only the weight, and only as this left it: what was typed since, or logged, is the lifter's later word.
        const typed = here.draft(id);
        if (typed?.amount === String(load) && typed.unit === unit)
          here.setDraft(id, { ...typed, ...was });
      }
      return undoChange(now, before, next);
    });
  }

  /**
   * The composer's save: the set, then what follows from it (the rest, or the
   * next set in turn). Not `done`, it is only what the lifter means to do.
   */
  function enter(edit: SetEdit, done: boolean): void {
    const at = composing;
    if (!at) return;
    // iOS lets sound start only from a tap, so the bell of the rest is readied in this one.
    if (app.prefs.chime) restBell().prime();
    const { instance, set: before, exercise, measure } = at;
    const apply = done ? editSet : planSet;
    const next = apply(session, instance.id, before.id, edit, measure, at.draft.unit);
    const id = session.id;
    desk.setDraft(before.id, null);
    if (measure === 'weight') desk.pickUnit(instance.exercise_id, at.draft.unit);
    picked = null;

    const saved = open && !planned ? savedSet(session, next) : null;
    const rest =
      saved && lifting && startsRest(saved, next) ? restStarted(saved, exercise, Date.now()) : null;
    const writing = app.save(next);

    const after = next.exercises
      .find((e) => e.id === instance.id)
      ?.performed.find((s) => s.id === before.id);
    const held = after && !done ? heldText(after, exercise) : null;
    // A plan has no set in turn, so what follows is the exercise's next set with nothing
    // on it yet. Without one the composer closes and the card folds: this exercise is planned.
    if (planned && held) {
      const sets = instance.performed;
      const empty = sets
        .slice(sets.findIndex((s) => s.id === before.id) + 1)
        .find((s) => s.state === 'pending' && heldText(s, exercise) === null);
      if (empty) picked = { instanceId: instance.id, setId: empty.id };
    }
    const how = done
      ? 'changed'
      : held === null
        ? 'cleared'
        : before.state === 'done'
          ? 'is to do again'
          : planned
            ? 'planned'
            : 'saved for later';
    const words = saved
      ? savedToast(saved, exercise)
      : {
          message: `${setLabel(instance, before)} ${how}`,
          strong: done && after ? formatSet(after, exercise) : (held ?? ''),
        };
    const undo = () => {
      const undone = undoSet(app.current, id, instance.id, before);
      if (undone) void app.save(undone);
      // Only the rest this save started goes with it; one already running stays.
      if (rest) live.end(rest);
    };
    if (rest) live.start(rest, null);
    // Said once it is true: a write that failed has its own notice, and is retried.
    void writing.then((ok) => {
      if (!ok) return;
      if (rest) live.confirm(rest, { ...words, undo });
      else showToast({ ...words, action: { label: 'Undo', run: undo } });
    });
  }

  function skip(instance: ExerciseInstance, set: PerformedSet): void {
    act(skipSet(session, instance.id, set.id, true), `${setLabel(instance, set)} skipped`);
  }

  // --- a set's menu ---------------------------------------------------------------------

  function setMenu(instance: ExerciseInstance, set: PerformedSet, anchor: HTMLElement): void {
    const exercise = byId.get(instance.exercise_id);
    const measure = exercise ? measureOf(exercise) : 'weight';
    const name = setLabel(instance, set);
    const copy = copyOf(set);
    const paste = clipboard.copy ? pasteEdit(clipboard.copy, measure) : null;
    const at = instance.performed.findIndex((s) => s.id === set.id);
    const newId = () => crypto.randomUUID();

    // For a set in the composer: its figures put in the log without its being done.
    const inHand = composing?.set.id === set.id ? composing : null;
    const later =
      inHand && !planned && set.state !== 'done' ? partialOf(inHand.draft, measure) : null;

    const clip: MenuItem[] = [
      { label: 'Copy', icon: 'copy', disabled: !copy, onselect: () => copySet(set, exercise) },
    ];
    if (locked) {
      openMenu(anchor, [clip], { title: name });
      return;
    }
    clip.push(
      {
        label: paste ? `Paste ${clipboard.text}` : 'Paste',
        icon: 'paste',
        disabled: !paste,
        onselect: () => {
          if (!paste) return;
          // Numbers to lift, not a set lifted: they wait in the composer for their RPE.
          picked = { instanceId: instance.id, setId: set.id };
          desk.setDraft(set.id, {
            amount: paste.amount == null ? '' : amountText(paste.amount, measure),
            reps: String(paste.reps ?? ''),
            rpe: set.rpe,
            unit: paste.unit ?? 'kg',
          });
        },
      },
      {
        label: 'Duplicate',
        icon: 'duplicate',
        onselect: () =>
          act(duplicateSet(session, instance.id, set.id, newId), `${name} duplicated`),
      },
    );
    openMenu(
      anchor,
      [
        later && inHand && differs(inHand.draft, set, measure)
          ? [
              {
                label: 'Save for later',
                icon: 'calendar',
                onselect: () => enter(later, false),
              },
            ]
          : [],
        clip,
        [
          {
            label: 'Move up',
            icon: 'up',
            disabled: at === 0,
            onselect: () => save(moveSet(session, instance.id, set.id, -1)),
          },
          {
            label: 'Move down',
            icon: 'downArrow',
            disabled: at === instance.performed.length - 1,
            onselect: () => save(moveSet(session, instance.id, set.id, 1)),
          },
          {
            label: set.is_warmup ? 'Make it a working set' : 'Make it a warm-up',
            icon: 'flame',
            onselect: () => {
              // Its state follows from what a set of that kind needs, except that a set still to do stays so.
              const edit = { is_warmup: !set.is_warmup };
              const apply = set.state === 'done' ? editSet : planSet;
              act(
                apply(session, instance.id, set.id, edit, measure, unitOf(set) ?? 'kg'),
                `${name} is now a ${set.is_warmup ? 'working set' : 'warm-up'}`,
              );
            },
          },
        ],
        [
          set.state === 'skipped'
            ? {
                label: 'Not skipped',
                icon: 'undo',
                onselect: () => save(skipSet(session, instance.id, set.id, false)),
              }
            : { label: 'Skip', icon: 'skip', onselect: () => skip(instance, set) },
          {
            label: 'Remove',
            icon: 'trash',
            danger: true,
            onselect: () => act(removeSet(session, instance.id, set.id), `${name} removed`),
          },
        ],
      ],
      { title: `${exercise?.name ?? instance.exercise_id}, ${name.toLowerCase()}` },
    );
  }

  /** Into the app's clipboard to paste into another set, and the phone's as text. */
  function copySet(set: PerformedSet, exercise: Exercise | undefined): void {
    const copy = copyOf(set);
    if (!copy) return;
    const text = formatSet(set, exercise);
    clipboard.copy = copy;
    clipboard.text = text;
    void navigator.clipboard?.writeText(text).catch(() => {});
    showToast({ message: 'Copied', strong: text });
  }

  // --- the session's own fields and menu ------------------------------------------------

  let adding = $state(false);
  let dating = $state(false);
  let layer = $state<ReorderLayer | null>(null);

  function add(exercise: Exercise): void {
    const next = addExercise(session, exercise, () => crypto.randomUUID());
    save(next);
    const instance = next.exercises.at(-1);
    if (instance) picked = { instanceId: instance.id, setId: instance.performed[0].id };
  }

  let weighing = $state(false);

  function setBodyweight(kg: number | null): void {
    weighing = false;
    const was = session.bodyweight_kg;
    if (kg === was) return;
    const next = { ...session, bodyweight_kg: kg };
    if (kg !== null) return save(next);
    say(next, 'Bodyweight removed', `${was} kg`, (now) =>
      now.bodyweight_kg === null ? { ...now, bodyweight_kg: was } : now,
    );
  }

  async function saveWeighIn(): Promise<void> {
    const offer = weighIn;
    if (offer && (await app.saveRow('bodyweight', offer))) {
      showToast({ message: 'Weigh-in saved', strong: `${offer.weight_kg} kg` });
    }
  }

  async function saveTemplate(): Promise<void> {
    const name = await promptDialog({
      title: 'Save as a template',
      label: 'Name',
      value: defaultTemplateName(session),
      confirmLabel: 'Save template',
    });
    if (name) await app.saveAsTemplate(name);
  }

  const again = () => void app.create(session, { planned: true });

  function menu(anchor: HTMLElement): void {
    const template: MenuItem = { label: 'Save as template', icon: 'list', onselect: saveTemplate };
    const remove = (label: string): MenuItem => ({
      label,
      icon: 'trash',
      danger: true,
      onselect: () => void app.removeSession(),
    });
    if (planned) {
      openMenu(anchor, [[template], [remove('Discard plan')]]);
    } else if (open) {
      openMenu(anchor, [
        [{ label: 'Finish session', icon: 'check', onselect: () => void app.finishSession() }],
        [template],
        [remove('Discard session')],
      ]);
    } else {
      openMenu(anchor, [
        [
          {
            label: 'Do this again',
            icon: 'refresh',
            onselect: again,
          },
          template,
        ],
        [remove('Delete session')],
      ]);
    }
  }
</script>

<NavBar
  {title}
  {meta}
  back={{
    onclick: () => app.back(open ? { name: 'train' } : { name: 'history' }),
    icon: open && !planned ? 'down' : 'back',
    label: open && !planned ? 'Minimise the session' : 'Back',
  }}
  middle={live.reading && lifting && !live.open ? resting : stress ? costing : undefined}
>
  {#snippet actions()}
    {#if !open}
      <button class="edit" onclick={() => (unlocked = !unlocked)}
        >{unlocked ? 'Done' : 'Edit'}</button
      >
    {/if}
    <button
      class="icon-btn icon-btn-glass"
      aria-label="More for this session"
      onclick={(e) => menu(e.currentTarget)}><Icon name="more" /></button
    >
  {/snippet}
</NavBar>

{#snippet costing()}
  <h1 class="title">{title}</h1>
  <button class="cost" aria-haspopup="dialog" onclick={() => (ponos = true)}
    ><span>{[meta, stress].filter(Boolean).join(', ')}</span><Icon
      name="chev"
      size={10}
      stroke={2.6}
    /></button
  >
{/snippet}

{#snippet resting()}
  {#if live.reading}
    <button
      class="resting glaze"
      class:over={live.reading.over}
      aria-label="Rest, {live.reading.text} of {live.reading.of}. Open the rest"
      onclick={() => (live.open = true)}
      ><span>Rest</span><b class="figure-num">{live.reading.text}</b></button
    >
  {/if}
{/snippet}

<ConflictRow />

<SessionStrip
  fraction={progress.fraction}
  done={progress.done}
  of={progress.of}
  arrived={!open}
  label={programLabel({ ...session.label, weekday: null })}
/>

{#if planned}<PonosCard {session} />{/if}

{#each session.exercises as instance (instance.id)}
  {@const exercise = byId.get(instance.exercise_id)}
  <ExerciseCard
    {session}
    {instance}
    {exercise}
    mode={cardMode(instance, active)}
    last={exercise ? lastInstance(exercise.id, earlier, session.id) : null}
    {earlier}
    {desk}
    entering={composing ? { setId: composing.set.id, draft: composing.draft } : null}
    {records}
    {locked}
    onsave={save}
    onact={act}
    onselect={(set) => select(instance, set)}
    onmoveset={(set, by) =>
      moved(moveSet(session, instance.id, set.id, by), setLabel(instance, set))}
    onlift={(held, y) => layer?.lift(held, y) ?? null}
    onsetmenu={(set, anchor) => setMenu(instance, set, anchor)}
    onhistory={app.openExercise}
    onbodyweight={() => (weighing = true)}
  />
{/each}

<ReorderLayer
  bind:this={layer}
  items={session.exercises.map((e) => ({
    name: byId.get(e.exercise_id)?.name ?? e.exercise_id,
    line: upcomingLine(e, null),
  }))}
  onmove={(from, to) => {
    const { id, exercise_id } = session.exercises[from];
    moved(moveExercise(session, id, to - from), byId.get(exercise_id)?.name ?? exercise_id);
  }}
/>

{#if !locked}
  <div class="add">
    <Button full onclick={() => (adding = true)}
      ><Icon name="plus" size={20} stroke={2.2} />Add an exercise</Button
    >
  </div>
{/if}

<h2 class="sec">Notes</h2>
<div class="notes">
  {#if locked}
    <p class="card" class:none={!session.notes}>{session.notes ?? 'No notes'}</p>
  {:else}
    <Notes
      id="session-notes"
      label="Notes"
      rows={3}
      placeholder="How it went"
      value={session.notes ?? ''}
      onchange={(text) => save({ ...session, notes: text.trim() === '' ? null : text })}
    />
  {/if}
</div>

<ul class="group details">
  <li class="row-link">
    <button disabled={locked} onclick={() => (dating = true)}>
      <span class="grow">Date</span><span class="v">{longDate(session.date)}</span>
      {#if !locked}<Icon name="chev" size="sm" />{/if}
    </button>
  </li>
  {#if hasBodyweightWork || session.bodyweight_kg !== null}
    <li class="row-link">
      <button disabled={locked} onclick={() => (weighing = true)}>
        <span class="grow">Bodyweight</span>
        <span class="v"
          >{session.bodyweight_kg === null ? 'Not entered' : `${session.bodyweight_kg} kg`}</span
        >
        {#if !locked}<Icon name="chev" size="sm" />{/if}
      </button>
    </li>
    {#if weighIn && !locked}
      <li class="row-link">
        <button onclick={saveWeighIn}
          ><span class="act">Save it as this day’s weigh-in</span></button
        >
      </li>
    {/if}
  {/if}
  {#if lifting}
    <li>
      <span class="grow" id="awake-label">Keep the screen on</span>
      <Switch
        labelledby="awake-label"
        checked={app.prefs.keepAwake}
        onchange={(on) => app.setPrefs({ keepAwake: on })}
      />
    </li>
  {/if}
</ul>

{#if !open}
  <ul class="group foot">
    <li class="row-link">
      <button onclick={again}
        ><span class="act"><Icon name="refresh" size={22} /></span><span class="grow"
          >Do this again</span
        ></button
      >
    </li>
    <li class="row-link">
      <button onclick={saveTemplate}
        ><span class="act"><Icon name="list" size={22} /></span><span class="grow"
          >Save as a template</span
        ></button
      >
    </li>
  </ul>
{/if}

{#if open && !planned && inTurn}
  <div class="add">
    <Button full bench onclick={() => app.finishSession()}>Finish session</Button>
  </div>
{/if}

{#if composing}
  {@const c = composing}
  <Composer
    set={c.set}
    title={c.title}
    about={c.about}
    draft={c.draft}
    begun={c.begun}
    measure={c.measure}
    step={c.step}
    stepIn={(unit) => plateStep(app.prefs, unit)}
    targetRpe={c.targetRpe}
    offers={c.offers}
    reason={c.reason}
    planning={planned}
    ondraft={(draft) => desk.setDraft(c.set.id, draft)}
    onsave={enter}
    onskip={() => skip(c.instance, c.set)}
    onmenu={(anchor) => setMenu(c.instance, c.set, anchor)}
    onclose={isPicked ? () => (picked = null) : undefined}
  />
{:else if planned}
  <div class="bottom" use:dock>
    <Button variant="primary" bench full onclick={() => app.startPlanned()}>Start session</Button>
  </div>
{:else if open}
  <div class="bottom" use:dock>
    <Button variant="primary" bench full onclick={() => app.finishSession()}>Finish session</Button>
  </div>
{/if}

{#if weighing}
  <BodyweightDialog
    value={session.bodyweight_kg}
    onsave={setBodyweight}
    onclose={() => (weighing = false)}
  />
{/if}

<PonosSheet
  open={ponos && under}
  onclose={() => (ponos = false)}
  sets={doneWork}
  asked={askedWork}
  of={{ session }}
/>

<ExercisePicker
  open={adding}
  onclose={() => (adding = false)}
  library={app.library}
  {recentIds}
  onpick={add}
  oncreate={app.startCreating}
/>

<CalendarSheet
  open={dating}
  onclose={() => (dating = false)}
  label="When was it?"
  sessions={app.current}
  today={app.today}
  onpick={(date) => {
    dating = false;
    save(setDate(session, date));
  }}
/>

<style>
  .edit {
    padding: 0 6px;
    color: var(--accent);
    font-weight: var(--fw-strong);
  }

  /* As the bar sets its own title and the line under it, the line now a button. */
  .title,
  .cost span {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .title {
    font-size: var(--fs-body);
    font-weight: var(--fw-strong);
    line-height: 1.25;
  }
  .cost {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: 3px;
    max-width: 100%;
    min-height: 0;
    font-size: var(--fs-foot);
    line-height: 1.25;
    color: var(--ink-2);
  }
  .cost:active {
    opacity: 0.6;
  }
  /* The whole of the title is the target. */
  .cost::after {
    content: '';
    position: absolute;
    inset: -24px -8px -8px;
  }

  .resting {
    display: flex;
    align-items: baseline;
    gap: 8px;
    padding: 0 18px;
    border-radius: var(--radius-pill);
    line-height: 44px;
    font-size: var(--fs-meta);
  }
  .resting b {
    min-width: 2.6em;
    font-size: 22px;
    text-align: left;
  }
  .resting.over {
    background: var(--rest-over);
  }

  .add {
    margin: var(--space-3) var(--gutter) 0;
  }

  .notes {
    margin: 0 var(--gutter) var(--space-3);
  }
  .notes :global(textarea) {
    padding: 14px 16px;
    border-radius: var(--radius-lg);
    background: var(--surface);
  }
  .notes p {
    margin: 0;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .none {
    color: var(--ink-2);
  }

  .foot {
    margin-top: var(--space-6);
  }

  .details button:disabled {
    color: inherit;
  }

  .bottom {
    position: fixed;
    right: 0;
    bottom: 0;
    left: 0;
    z-index: var(--z-tabbar);
    max-width: 40rem;
    margin: 0 auto;
    padding: 24px var(--gutter) max(calc(var(--safe-bottom) + 2px), 16px);
    background: linear-gradient(transparent, var(--ground) 24px);
  }
</style>
