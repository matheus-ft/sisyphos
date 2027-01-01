<script lang="ts">
  import type { LoadUnit, PerformedSet } from '../../model';
  import { stepAmount } from '../entry';
  import Button from '../kit/Button.svelte';
  import { dock } from '../kit/dock';
  import Icon from '../kit/Icon.svelte';
  import { openMenu } from '../overlays.svelte';
  import type { SetEdit } from '../session';
  import {
    amountIn,
    composerMode,
    differs,
    editOf,
    inUnit,
    partialOf,
    press,
    repsIn,
    type Key,
    type Measure,
  } from './composer';
  import type { Draft } from './desk';
  import Keypad from './Keypad.svelte';
  import { panelFigure } from './panel';
  import Stepper from './Stepper.svelte';

  /**
   * The one place a set's numbers are entered, docked at the foot of the
   * session: load and reps to step or type, then the RPE, whose tap saves the
   * set. It holds the set in turn, or the one the lifter picked from the rows.
   * What is entered is a draft the owner keeps; nothing reaches the log before
   * the RPE, Done or Save. A set still to do can be saved with a figure missing,
   * and stays to do.
   */
  interface Props {
    /** The set being entered. */
    set: PerformedSet;
    /** "Set 2 of 3". */
    title: string;
    /** "Low-bar squat, target 5 @ 7-8". */
    about: string;
    draft: Draft;
    /** The draft holds something the lifter entered, not only what the set starts from. */
    begun: boolean;
    measure: Measure;
    /** How far − and + move the load. */
    step: number;
    /** The same for another unit, for converting into it. */
    stepIn: (unit: LoadUnit) => number;
    /** The RPE the plan asks, ringed among the chips. */
    targetRpe: number | null;
    /** Worth a tap: the suggested weight, for this set or all that are left, the same as the last set. */
    offers: { label: string; spoken?: string; take: () => void }[];
    /** Why that weight is suggested: "+2.5: last @7.5 for a target of 8". */
    reason: string | null;
    /** The session is planned, not started. */
    planning: boolean;
    ondraft: (draft: Draft) => void;
    /** `done` is false for a set only planned, or saved for later. */
    onsave: (edit: SetEdit, done: boolean) => void;
    onskip: () => void;
    /** Opens the set's menu by this button. */
    onmenu: (anchor: HTMLElement) => void;
    /** Back to the set in turn, or to none: only for a set the lifter picked. */
    onclose?: () => void;
  }
  let {
    set,
    title,
    about,
    draft,
    begun,
    measure,
    step,
    stepIn,
    targetRpe,
    offers,
    reason,
    planning,
    ondraft,
    onsave,
    onskip,
    onmenu,
    onclose,
  }: Props = $props();

  const mode = $derived(composerMode(set, planning));
  const edit = $derived(editOf(draft, measure, mode === 'correct' ? draft.rpe : null));
  const missing = $derived(
    measure === 'time'
      ? amountIn(draft, measure)
        ? null
        : 'Enter the time'
      : amountIn(draft, measure) === null
        ? 'Enter the load'
        : repsIn(draft) === null
          ? 'Enter the reps'
          : null,
  );
  /** With a figure missing, what there is can still be kept, on a set that stays to do. */
  const partial = $derived(
    missing && begun && differs(draft, set, measure) ? partialOf(draft, measure) : null,
  );
  const emptied = $derived(amountIn(draft, measure) === null && repsIn(draft) === null);
  const shownUnit = $derived(panelFigure(measure, amountIn(draft, measure) ?? 0, draft.unit).unit);

  // --- typing -------------------------------------------------------------------------

  let typing = $state<'amount' | 'reps' | null>(null);
  /** The next key replaces the figure rather than adding to it. */
  let fresh = true;

  function type(field: 'amount' | 'reps'): void {
    settling = false;
    typing = field;
    fresh = true;
  }
  function key(k: Key): void {
    if (!typing) return;
    ondraft({ ...draft, [typing]: press(draft[typing], k, fresh) });
    fresh = false;
  }
  function next(): void {
    if (typing === 'amount' && measure === 'weight') type('reps');
    else typing = null;
    (document.activeElement as HTMLElement | null)?.blur();
  }

  function stepBy(field: 'amount' | 'reps', direction: 1 | -1): void {
    settling = false;
    typing = null;
    if (field === 'reps') {
      ondraft({ ...draft, reps: String(Math.max(1, (repsIn(draft) ?? 0) + direction)) });
      return;
    }
    const now = amountIn(draft, measure) ?? 0;
    const to = stepAmount(now, direction, { measure, step });
    ondraft({ ...draft, amount: panelFigure(measure, to, draft.unit).text });
  }

  function pickUnit(anchor: HTMLElement): void {
    const choices: { unit: LoadUnit; label: string }[] = [
      { unit: 'kg', label: 'Kilograms' },
      { unit: 'lb', label: 'Pounds' },
      { unit: 'pins', label: 'Pins, a machine’s own numbers' },
    ];
    openMenu(anchor, [
      choices.map(({ unit, label }) => ({
        label,
        checked: unit === draft.unit,
        onselect: () => ondraft(inUnit(draft, unit, stepIn(unit))),
      })),
    ]);
  }

  // --- saving -------------------------------------------------------------------------

  /** Folded away to its title, to see more of the session. */
  let folded = $state(false);

  /**
   * Another set has just taken this one's place under the thumb, so for a moment
   * nothing here saves: the second tap of a double tap belongs to the set before.
   * Entering anything is a tap meant for this one, and ends the moment.
   */
  const SETTLE_MS = 400;
  let settling = $state(false);
  // By itself, so a keystroke, which makes the set's figures anew, is not another set.
  const setId = $derived(set.id);
  $effect(() => {
    void setId;
    typing = null;
    folded = false;
    settling = true;
    const timer = setTimeout(() => (settling = false), SETTLE_MS);
    return () => clearTimeout(timer);
  });

  function save(rpe: number | null): void {
    const saved = editOf(draft, measure, rpe);
    if (saved && !settling) onsave(saved, mode !== 'plan');
  }
  function keep(): void {
    if (partial && !settling) onsave(partial, false);
  }

  function chip(rpe: number): void {
    if (mode === 'correct') ondraft({ ...draft, rpe });
    else save(rpe);
  }

  const RPES = [6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10];
  const LOWER = [5.5, 5, 4.5, 4, 3.5, 3, 2.5, 2, 1.5, 1];
  const chosen = $derived(mode === 'correct' ? draft.rpe : null);
  /** An RPE under 6 is rare, and has no chip of its own. */
  const low = $derived(chosen !== null && chosen < 6 ? chosen : null);

  function lower(anchor: HTMLElement): void {
    openMenu(
      anchor,
      [
        LOWER.map((rpe) => ({
          label: String(rpe),
          checked: rpe === chosen,
          onselect: () => chip(rpe),
        })),
      ],
      { title: 'RPE' },
    );
  }
</script>

<section class="composer" use:dock aria-label={title}>
  <header>
    <button
      class="head"
      aria-expanded={!folded}
      onclick={() => (folded = !folded)}
      aria-label="{title}, {about}"
    >
      <b>{title}</b><span class="about">{about}</span>
    </button>
    <button
      class="icon-btn"
      aria-label="More for {title.toLowerCase()}"
      onclick={(e) => onmenu(e.currentTarget)}><Icon name="more" size={22} /></button
    >
    {#if onclose}
      <button class="icon-btn" aria-label="Close {title.toLowerCase()}" onclick={onclose}
        ><Icon name="close" size={20} /></button
      >
    {:else}
      <button
        class="icon-btn fold"
        class:folded
        aria-label={folded ? 'Show the numbers' : 'Fold away'}
        onclick={() => (folded = !folded)}><Icon name="down" size={18} /></button
      >
    {/if}
  </header>

  {#if !folded}
    {#if offers.length || reason}
      <div class="ideas">
        {#if offers.length}
          <div class="offers">
            {#each offers as offer (offer.label)}
              <button class="offer" aria-label={offer.spoken} onclick={offer.take}
                >{offer.label}</button
              >
            {/each}
          </div>
        {/if}
        {#if reason}<p class="reason">{reason}</p>{/if}
      </div>
    {/if}

    <div class="figures" class:one={measure === 'time'}>
      <Stepper
        label={measure === 'time' ? 'Time' : 'Load'}
        value={draft.amount}
        unit={shownUnit}
        typing={typing === 'amount'}
        onfocus={() => type('amount')}
        oninput={(amount) => ondraft({ ...draft, amount })}
        onstep={(d) => stepBy('amount', d)}
        onunit={measure === 'weight' ? pickUnit : undefined}
      />
      {#if measure === 'weight'}
        <Stepper
          label="Reps"
          value={draft.reps}
          unit={repsIn(draft) === 1 ? 'rep' : 'reps'}
          typing={typing === 'reps'}
          onfocus={() => type('reps')}
          oninput={(reps) => ondraft({ ...draft, reps })}
          onstep={(d) => stepBy('reps', d)}
        />
      {/if}
    </div>

    {#if typing}
      <div class="keys">
        <Keypad
          separator={typing === 'reps' ? null : measure === 'time' ? ':' : '.'}
          unit={draft.unit}
          next={typing === 'amount' && measure === 'weight' ? 'Reps' : 'Done'}
          onkey={key}
          onunit={typing === 'amount' && measure === 'weight' ? pickUnit : undefined}
          onnext={next}
        />
      </div>
    {:else if mode === 'plan'}
      <div class="acts">
        <Button
          variant="primary"
          bench
          full
          disabled={!edit && !partial}
          onclick={() => (partial ? keep() : save(null))}
          >{partial ? (emptied ? 'Clear the set' : 'Save') : (missing ?? 'Save')}</Button
        >
      </div>
    {:else if mode === 'warmup'}
      <div class="acts two">
        <Button bench onclick={onskip}>Skip</Button>
        <Button variant="primary" bench disabled={!edit} onclick={() => save(null)}
          >{missing ?? 'Done'}</Button
        >
      </div>
    {:else}
      {#if !set.is_warmup}
        <div class="ask" class:missing>
          <span
            >{missing ??
              (mode === 'correct' ? 'RPE' : 'How hard was it? The RPE saves the set.')}</span
          >
          {#if partial && mode === 'lift'}
            <button class="later" onclick={keep}
              >{emptied ? 'Clear the set' : 'Save for later'}</button
            >
          {/if}
        </div>
        <div
          class="rpes"
          role="group"
          aria-label={mode === 'correct' ? 'RPE' : 'RPE, saves the set'}
        >
          {#each RPES as rpe (rpe)}
            <button
              class="rpe"
              class:target={rpe === targetRpe && mode === 'lift'}
              aria-pressed={mode === 'correct' ? rpe === chosen : undefined}
              aria-label={rpe === targetRpe ? `${rpe}, the target` : String(rpe)}
              disabled={missing !== null}
              onclick={() => chip(rpe)}>{rpe}</button
            >
          {/each}
          <button
            class="rpe low"
            aria-label="An RPE under 6"
            aria-pressed={mode === 'correct' ? low !== null : undefined}
            disabled={missing !== null}
            onclick={(e) => lower(e.currentTarget)}>{low ?? '< 6'}</button
          >
        </div>
      {/if}
      {#if mode === 'correct'}
        <div class="acts">
          <Button
            variant="primary"
            bench
            full
            disabled={!partial && (!edit || !differs(draft, set, measure))}
            onclick={() => (partial ? keep() : save(draft.rpe))}
            >{partial ? 'Save as not done' : 'Save changes'}</Button
          >
        </div>
      {/if}
    {/if}
  {/if}
</section>

<style>
  .composer {
    position: fixed;
    right: 0;
    bottom: 0;
    left: 0;
    z-index: var(--z-tabbar);
    max-width: 40rem;
    margin: 0 auto;
    padding: 6px var(--gutter) calc(max(var(--safe-bottom), 12px) + 4px);
    border-radius: var(--radius-xl) var(--radius-xl) 0 0;
    background: var(--surface);
    box-shadow: var(--shadow-sheet);
  }

  header {
    display: flex;
    align-items: center;
    margin-right: -10px;
  }
  .head {
    display: flex;
    flex: 1;
    align-items: baseline;
    gap: var(--space-2);
    min-width: 0;
    min-height: 48px;
    padding-left: 4px;
    line-height: 48px;
    text-align: left;
  }
  .head b {
    flex: none;
    font-weight: var(--fw-strong);
  }
  .about {
    overflow: hidden;
    font-size: 14px;
    color: var(--ink-2);
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  header .icon-btn {
    width: 40px;
    color: var(--ink-2);
  }
  .fold :global(.ico) {
    transition: rotate var(--dur-base) var(--ease-spring);
  }
  .folded :global(.ico) {
    rotate: 180deg;
  }

  /* The reason stands beside one offer, and goes under when there are more. */
  .ideas {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 5px 10px;
    margin: -4px 0 8px;
  }
  .reason {
    padding-left: 4px;
    font-size: var(--fs-foot);
    color: var(--ink-2);
  }
  .offers {
    display: flex;
    gap: 6px;
    max-width: 100%;
    overflow-x: auto;
    scrollbar-width: none;
  }
  .offer {
    position: relative;
    flex: none;
    min-height: 34px;
    padding: 0 14px;
    border-radius: var(--radius-pill);
    background: var(--accent-wash);
    color: var(--accent);
    font-size: 14px;
    font-weight: var(--fw-medium);
    font-variant-numeric: tabular-nums;
  }
  .offer::after {
    content: '';
    position: absolute;
    inset: -5px 0;
  }
  .offer:active {
    opacity: 0.6;
  }

  .figures {
    display: grid;
    grid-template-columns: 1.2fr 1fr;
    gap: 8px;
  }
  .one {
    grid-template-columns: 1fr;
  }

  .ask {
    display: flex;
    justify-content: space-between;
    padding: 10px 4px 7px;
    font-size: 14px;
    line-height: 1.25;
    color: var(--ink-2);
  }
  .missing {
    color: var(--accent);
  }
  /* Its 44 px reach over the line's own margins, so the line is as tall with it as without. */
  .later {
    position: relative;
    min-height: 0;
    font-weight: var(--fw-strong);
    color: var(--accent);
  }
  .later::after {
    content: '';
    position: absolute;
    inset: -18px -8px -9px;
  }
  .rpes {
    display: grid;
    grid-template-columns: repeat(5, 1fr);
    gap: 6px;
  }
  .rpe {
    min-height: 50px;
    border-radius: 16px;
    background: var(--fill);
    font: var(--fw-num) var(--fs-row) / 1 var(--font-num);
    transition: background-color var(--dur-press);
  }
  .rpe:active:not(:disabled) {
    background: var(--cta);
    color: var(--cta-ink);
  }
  .rpe:disabled {
    color: var(--ink-3);
  }
  .target {
    box-shadow: inset 0 0 0 var(--stroke-strong) var(--accent);
    color: var(--accent);
  }
  .rpe[aria-pressed='true'] {
    background: var(--ink);
    color: var(--ground);
  }
  .low {
    background: none;
    color: var(--ink-2);
    font: var(--fw-medium) var(--fs-body) / 1 var(--font-text);
  }

  .keys {
    margin-top: 10px;
  }
  .acts {
    margin-top: 12px;
  }
  .two {
    display: grid;
    grid-template-columns: 1fr 2fr;
    gap: 8px;
  }
</style>
