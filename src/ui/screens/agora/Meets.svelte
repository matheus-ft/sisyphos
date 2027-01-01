<script lang="ts">
  import { onMount, tick } from 'svelte';
  import type { Meet } from '../../../model';
  import MeetCard from '../../agora/MeetCard.svelte';
  import MeetEditor from '../../agora/MeetEditor.svelte';
  import { app } from '../../app.svelte';
  import { dateInYear } from '../../athloi';
  import EmptyState from '../../kit/EmptyState.svelte';
  import Icon from '../../kit/Icon.svelte';
  import NavBar from '../../kit/NavBar.svelte';
  import { kgText, stanceText, whenText, type Problem } from '../../lifter';
  import {
    blankForm,
    DRAFT_KEY,
    formFrom,
    LIFT_NAMES,
    meetFrom,
    meetProblem,
    meetSaid,
    meetsAhead,
    meetsBehind,
    meetsSummary,
    meetStances,
    meetTitle,
    meetWhen,
    parseDraft,
    untilText,
    usualExercises,
    type MeetDraft,
    type MeetForm,
  } from '../../meets';
  import { showToast } from '../../overlays.svelte';
  import { daysBetween } from '../../../metrics/dates';

  /**
   * Agora, Meets: the next one and how far off it is, the best of each lift
   * across those lifted with the latest meet under it, then each of those with its nine attempts. A meet is
   * entered or changed in a sheet, whose form is kept as it is typed: iOS can
   * end the app halfway through, and it opens again on what was there.
   */

  const today = $derived(app.today);

  const ahead = $derived(meetsAhead(app.meets, today));
  const behind = $derived(meetsBehind(app.meets, today));
  const next = $derived(ahead.at(0) ?? null);
  const daysOff = $derived(next ? daysBetween(today, next.date) : 0);
  const summary = $derived(meetsSummary(app.meets, app.library));
  const bests = $derived([
    ...summary.lifts.map((l) => ({
      label: LIFT_NAMES[l.lift],
      best: l.best,
      stance: l.best?.exercise && stanceText(l.best.exercise),
    })),
    { label: 'Total', best: summary.total, stance: null },
  ]);
  const last = $derived([
    ...summary.lifts.map((l) => ({
      label: LIFT_NAMES[l.lift],
      kg: l.latest?.kg ?? null,
      stance: l.latest?.exercise && stanceText(l.latest.exercise),
    })),
    { label: 'Total', kg: summary.latest?.total ?? null, stance: null },
  ]);
  const usual = $derived(usualExercises(app.meets, app.current, app.library));

  let open = $state(false);
  /** The meet being changed; null for a new one. */
  let editing = $state.raw<Meet | null>(null);
  let form = $state<MeetForm>(blankForm(app.today, { squat: '', bench: '', deadlift: '' }));
  /** The form as it opened, to tell whether anything was typed. */
  let start = $state('');
  let problem = $state<Problem | null>(null);
  const written = $derived(JSON.stringify(form));
  const dirty = $derived(written !== start);

  function edit(meet: Meet | null): void {
    editing = meet;
    form = meet ? formFrom(meet, usual) : blankForm(today, usual);
    start = JSON.stringify(form);
    problem = null;
    open = true;
  }

  function close(): void {
    open = false;
  }

  function keep(draft: MeetDraft | null): void {
    try {
      if (draft) localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
      else localStorage.removeItem(DRAFT_KEY);
    } catch {
      // Storage can be blocked: the draft then lasts as long as the sheet.
    }
  }

  onMount(() => {
    let kept: MeetDraft | null = null;
    try {
      kept = parseDraft(localStorage.getItem(DRAFT_KEY));
    } catch {
      // As above.
    }
    const of = kept?.id ? (app.meets.find((m) => m.id === kept.id) ?? null) : null;
    if (kept) {
      edit(of);
      form = kept.form;
    }
    void tick().then(() => (mounted = true));
  });
  let mounted = $state(false);
  $effect(() => {
    if (mounted) keep(open && dirty ? { id: editing?.id ?? null, form } : null);
  });

  async function save(): Promise<void> {
    const before = editing;
    if (before && !dirty) return close();
    problem = meetProblem(form, app.library, today);
    if (problem) return;

    const now = new Date().toISOString();
    let identity: Pick<Meet, 'id' | 'created_at' | 'updated_at' | 'device_id'>;
    if (before) {
      identity = before;
    } else {
      const id = await app.newMeetId(form.date);
      if (id === null) return;
      identity = {
        id,
        created_at: now,
        updated_at: now,
        device_id: app.storage!.log.options.deviceId,
      };
    }
    const meet = meetFrom(form, identity);
    if (!(await app.saveMeet(meet))) return;
    close();
    showToast({
      message: before ? 'Meet saved' : 'Meet added',
      strong: meetSaid(meet),
      action: {
        label: 'Undo',
        run: () => void (before ? app.saveMeet(before) : app.removeMeet(meet)),
      },
    });
  }

  async function remove(): Promise<void> {
    const meet = editing;
    if (!meet || !(await app.removeMeet(meet))) return;
    close();
    showToast({
      message: 'Meet deleted',
      strong: meetTitle(meet),
      action: { label: 'Undo', run: () => void app.saveMeet(meet) },
    });
  }
</script>

<NavBar title="Meets" back={{ onclick: () => app.back({ name: 'more', page: null }) }}>
  {#snippet actions()}
    <button class="icon-btn icon-btn-glass" aria-label="Add a meet" onclick={() => edit(null)}
      ><Icon name="plus" /></button
    >
  {/snippet}
</NavBar>

{#if app.meets.length === 0}
  <EmptyState
    title="No meets yet"
    line="Add the one you are training for, or one you have lifted at with its nine attempts."
    action={{ label: 'Add a meet', onclick: () => edit(null) }}
  />
{/if}

{#if next}
  {@const meet = next}
  <button
    class="glaze next"
    aria-haspopup="dialog"
    aria-label="Next meet: {meetTitle(meet)}, {meetWhen(meet, today)}. {untilText(
      meet.date,
      today,
    )}. Change it"
    onclick={() => edit(meet)}
  >
    <span class="off">
      {#if daysOff === 0}
        <span class="figure-num word">Today</span>
      {:else}
        <span class="figure-num">{daysOff}</span>
        <span class="unit">{daysOff === 1 ? 'day' : 'days'} to go</span>
      {/if}
    </span>
    <span class="name">{meetTitle(meet)}</span>
    <span class="where">{meetWhen(meet, today)}</span>
    {#if daysOff === 0}<span class="where">Tap to enter your attempts.</span>{/if}
  </button>
{/if}

{#if ahead.length > 1}
  <h2 class="sec">After that</h2>
  <ul class="group">
    {#each ahead.slice(1) as meet (meet.id)}
      <li class="row-link">
        <button aria-haspopup="dialog" onclick={() => edit(meet)}>
          <span class="grow">
            <span class="t">{meetTitle(meet)}</span>
            <span class="s">{meetWhen(meet, today)}</span>
          </span>
          <span class="v">{untilText(meet.date, today)}</span>
        </button>
      </li>
    {/each}
  </ul>
{/if}

{#if summary.lifts.some((l) => l.best)}
  <h2 class="sec">Best at a meet</h2>
  <div class="card board">
    <dl class="bests">
      {#each bests as { label, best, stance } (label)}
        <div>
          <dt>{label}</dt>
          <dd class="figure-num">{best ? kgText(best.kg) : '–'}</dd>
          {#if stance}<dd class="on">{stance}</dd>{/if}
          {#if best}<dd class="on">{dateInYear(best.date, today)}</dd>{/if}
        </div>
      {/each}
    </dl>
    {#if summary.latest}
      {@const meet = summary.latest.meet}
      <section aria-labelledby="latest-h">
        <h3 class="latest" id="latest-h">
          Latest, {meetTitle(meet)}{meet.name ? `, ${dateInYear(meet.date, today)}` : ''}
        </h3>
        <dl class="bests last">
          {#each last as { label, kg, stance } (label)}
            <div>
              <dt class="visually-hidden">{label}</dt>
              <dd class="figure-num">{kg === null ? '–' : kgText(kg)}</dd>
              {#if stance}<dd class="on">{stance}</dd>{/if}
              {#if label === 'Total' && kg === null}<dd class="on">No total</dd>{/if}
            </div>
          {/each}
        </dl>
      </section>
    {/if}
  </div>
  <p class="group-foot">
    A best is the heaviest good attempt, in kilograms; a total adds the three lifts.
    {#if summary.theoretical !== null && summary.theoretical !== summary.total?.kg}
      Your bests together make {kgText(summary.theoretical)}.
    {/if}
  </p>
{/if}

{#if behind.length > 0}
  <h2 class="sec">Past meets</h2>
  <ul class="past">
    {#each behind as meet (meet.id)}
      <li>
        <MeetCard
          {meet}
          stances={meetStances(meet, behind, app.library)}
          when={whenText(meet.date, today)}
          onopen={() => edit(meet)}
        />
      </li>
    {/each}
  </ul>
{/if}

<MeetEditor
  bind:open
  bind:form
  library={app.library}
  {today}
  {dirty}
  {problem}
  isNew={editing === null}
  onsubmit={save}
  onclose={close}
  ondelete={() => void remove()}
/>

<style>
  .next {
    display: grid;
    justify-items: start;
    width: calc(100% - 2 * var(--gutter));
    margin: var(--space-2) var(--gutter) 0;
    padding: var(--space-5);
    border-radius: var(--radius-lg);
    text-align: left;
    transition: opacity var(--dur-press);
  }
  .next:active {
    opacity: 0.85;
  }
  .off {
    margin-bottom: var(--space-4);
  }
  .off .figure-num {
    font-size: 64px;
    color: var(--clay);
  }
  .off .word {
    font-size: 48px;
  }
  .unit {
    margin-left: 4px;
    font-size: var(--fs-body);
    color: var(--ink-2);
  }
  .next .name {
    font-size: var(--fs-title);
  }
  .where {
    margin-top: 4px;
    font-size: var(--fs-meta);
    color: var(--ink-2);
  }

  .board {
    padding: var(--space-4) var(--space-2);
  }
  .bests {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    margin: 0;
    text-align: center;
  }
  .latest {
    margin: var(--space-3) var(--space-2) var(--space-1);
    padding-top: var(--space-3);
    border-top: var(--hairline) solid var(--line);
    font: var(--fw-text) var(--fs-foot) / var(--lh-snug) var(--font-text);
    color: var(--ink-2);
  }
  .bests div + div {
    border-left: var(--hairline) solid var(--line);
  }
  .bests dt,
  .on {
    font-size: var(--fs-caption);
    line-height: 1.3;
    color: var(--ink-2);
  }
  .bests dd {
    margin: 0;
  }
  .bests .figure-num {
    margin: 7px 0 5px;
    font-size: 22px;
  }
  .last .figure-num {
    margin: 4px 0 3px;
    font-size: 18px;
  }

  .past {
    display: grid;
    gap: 10px;
    margin: 0 var(--gutter);
    padding: 0;
    list-style: none;
  }
</style>
