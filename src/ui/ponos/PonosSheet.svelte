<script lang="ts">
  import musclesCsv from '../../library/muscles.csv?raw';
  import { parseMuscles } from '../../library/parse';
  import { muscleWeights } from '../../metrics/definitions';
  import { shadeLevel } from '../../metrics/weekly';
  import { workloadOf, type WorkSet } from '../../metrics/workload';
  import { app } from '../app.svelte';
  import { formatCount } from '../athloi';
  import { plural, weekLabel } from '../history-view';
  import Icon from '../kit/Icon.svelte';
  import Segmented from '../kit/Segmented.svelte';
  import Sheet from '../kit/Sheet.svelte';
  import {
    amountText,
    exerciseCosts,
    isJump,
    LEAN_TEXT,
    leanOf,
    liftColour,
    LIFT_NAMES,
    muscleSources,
    ratioText,
    stressText,
    unpricedText,
    usualSession,
    usualText,
    weekText,
    weekWith,
  } from '../ponos';
  import { LIFT_KEYS } from '../../metrics/workload';
  import Athlete from '../progress/Athlete.svelte';

  /**
   * What a session costs, taken apart: by lift, by exercise, by muscle; and the
   * same of the week with the session in it. Of a session under way it says what
   * is done of what was asked.
   */
  interface Props {
    open: boolean;
    onclose: () => void;
    /** The session's own work: planned, or done so far. */
    sets: readonly WorkSet[];
    /** What its targets asked, once it is under way; null when it had none. */
    asked?: readonly WorkSet[] | null;
    of: Parameters<typeof weekWith>[0];
  }
  let { open, onclose, sets, asked = null, of }: Props = $props();

  const muscles = parseMuscles(musclesCsv);

  type Scope = 'session' | 'week';
  const SCOPES: { value: Scope; label: string }[] = [
    { value: 'session', label: 'This session' },
    { value: 'week', label: 'The week with it' },
  ];
  let scope = $state<Scope>('session');
  let selected = $state<string | null>(null);

  // All of it is worked out only while the sheet is up: nothing outside it reads these.
  const week = $derived(scope === 'week' ? weekWith(of, app.current, app, app.today) : null);
  const shown = $derived(week?.sets ?? sets);
  const plan = $derived(week ? null : asked);
  const weights = $derived(muscleWeights(app.prefs.muscleCounting));
  const load = $derived(workloadOf(shown, weights));
  const target = $derived(plan && workloadOf(plan, weights));

  const usual = $derived(
    usualSession(app.current, app.library, app.today, 'session' in of ? of.session.id : null),
  );
  /** "3 sets", or "2 of 3 sets" where some were asked for; more than were asked are only counted. */
  function setsOf(cost?: { sets: number }, goal?: { sets: number } | null): string {
    const [n, of] = [cost?.sets ?? 0, goal?.sets ?? 0];
    return of >= n && goal ? `${n} of ${plural(of, 'set', 'sets')}` : plural(n, 'set', 'sets');
  }

  const setsText = $derived(`${setsOf(load, target)}${target ? ' done' : ''}`);
  /** Against the usual only once it is the whole session: half of one is not a light one. */
  const compared = $derived(
    week
      ? ratioText(week.ratio)
      : 'session' in of && of.session.started_at
        ? null
        : usualText(load.si, usual),
  );

  const lean = $derived(leanOf(load));
  const note = $derived(week ? weekText(week) : lean && LEAN_TEXT[lean]);

  const unit = $derived(target ? 'stress, of what was asked' : 'stress');
  const lifts = $derived(
    LIFT_KEYS.flatMap((lift) => {
      const [cost, goal] = [load.byLift.get(lift), target?.byLift.get(lift)];
      if (!cost && !goal) return [];
      const way = !goal && cost && leanOf(cost);
      const sets = setsOf(cost, goal);
      return [
        {
          lift,
          line: way ? `${sets}, ${LEAN_TEXT[way].toLowerCase()}` : sets,
          text: amountText(cost?.si ?? 0, goal?.si ?? null),
        },
      ];
    }),
  );
  const exercises = $derived(exerciseCosts(shown, plan));
  const worked = $derived(
    muscles
      .map((m) => ({ ...m, sets: load.byMuscle.get(m.id) ?? 0 }))
      .filter((m) => m.sets > 0)
      .sort((a, b) => b.sets - a.sets),
  );
  const levels = $derived(new Map(worked.map((m) => [m.id, shadeLevel(m.sets)])));
  const picked = $derived.by(() => {
    const muscle = muscles.find((m) => m.id === selected);
    if (!muscle) return null;
    const n = formatCount(load.byMuscle.get(muscle.id) ?? 0);
    return {
      name: muscle.name,
      sets: `${n} ${n === '1' ? 'set' : 'sets'}`,
      from: muscleSources(shown, muscle.id, weights)
        .map((s) => `${s.name} ${formatCount(s.sets)}`)
        .join(', '),
    };
  });
  /** Of what was asked, and of what was done beyond it. */
  const missing = $derived(unpricedText(Math.max(target?.unpriced ?? 0, load.unpriced)));
</script>

<Sheet {open} {onclose} label="Ponos">
  <div class="scope">
    <Segmented
      full
      label="What is counted"
      options={SCOPES}
      value={scope}
      onchange={(next) => {
        scope = next;
        selected = null;
      }}
    />
  </div>

  <div class="sum">
    <p>
      <span class="figure-num">{stressText(load.si)}</span>
      {target ? `of ${stressText(target.si)} stress` : 'stress'}
    </p>
    <p class="meta">{week ? `${weekLabel(week.from, app.today)}, ${setsText}` : setsText}</p>
    <p class="meta" class:jump={week && isJump(week.ratio)}>
      {#if week && isJump(week.ratio)}<Icon name="warn" size={15} />{/if}{compared ?? ''}
    </p>
  </div>
  <!-- A line for either choice, so that the athlete holds still from one to the other. -->
  <p class="group-foot holds">{note ?? ''}</p>

  <section class="glaze card panel" aria-label="The body">
    <div class="picked" aria-live="polite">
      {#if picked}
        <p><span class="name">{picked.name}</span> {picked.sets}</p>
        <p class="from">{picked.from}</p>
      {:else}
        <p>Tap a muscle for its sets</p>
      {/if}
    </div>
    <Athlete {levels} {selected} onpick={(id) => (selected = id === selected ? null : id)} />
  </section>

  <h3 class="sec">By lift <span class="meta">{unit}</span></h3>
  <ul class="group">
    {#each lifts as row (row.lift)}
      <li>
        <i class="swatch" style:--c={liftColour(row.lift)}></i>
        <span class="grow">
          <span class="t">{LIFT_NAMES[row.lift]}</span>
          <span class="s">{row.line}</span>
        </span>
        <span class="tabular">{row.text}</span>
      </li>
    {/each}
  </ul>

  <h3 class="sec">By exercise <span class="meta">{unit}</span></h3>
  <ul class="group">
    {#each exercises as row (row.exercise.id)}
      <li>
        <span class="grow">
          <span class="t">{row.exercise.name}</span>
          <span class="s">{setsOf(row.cost, row.asked)}</span>
        </span>
        <span class="tabular">{amountText(row.cost.si, row.asked?.si ?? null)}</span>
      </li>
    {/each}
  </ul>

  {#if worked.length}
    <h3 class="sec">Muscles <span class="meta">sets</span></h3>
    <ul class="group">
      {#each worked as m (m.id)}
        <li>
          <span class="grow">{m.name}</span><span class="tabular">{formatCount(m.sets)}</span>
        </li>
      {/each}
    </ul>
  {/if}

  <p class="group-foot">
    Stress is the Stress Index of Reactive Training Systems: every working set by its reps and its
    RPE, one at RPE 9 being about 1. Heavy sets tire the whole body, long ones the muscles. A range
    counts at its middle.
    {missing ?? ''}
  </p>
</Sheet>

<style>
  .scope {
    margin: 0 var(--gutter) var(--space-4);
  }

  .sum {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    column-gap: var(--space-3);
    align-items: center;
    margin: 0 var(--gutter-text) var(--space-2);
    text-align: right;
  }
  .sum p:first-child {
    grid-row: span 2;
    text-align: left;
    color: var(--ink-2);
  }
  .sum .figure-num {
    font-size: var(--fs-stat);
    color: var(--ink);
  }
  .sum .meta {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 5px;
    min-height: 20px;
  }
  .sum .jump {
    color: var(--warning);
  }
  .holds {
    min-height: 18px;
    margin: 0 var(--gutter-text) var(--space-3);
  }

  .panel {
    background-color: var(--glaze); /* a card on a sheet is lighter than one on the page */
    padding: var(--space-3) var(--space-2) var(--space-4);
  }
  .picked {
    display: grid;
    align-content: center;
    min-height: 48px;
    margin: 0 var(--space-2) 10px;
    font-size: var(--fs-meta);
    line-height: var(--lh-snug);
    text-align: center;
    color: var(--ink-2);
  }
  .picked .name {
    margin-right: 4px;
    font-size: 18px;
    color: var(--ink);
  }
  .from {
    font-size: var(--fs-foot);
  }

  .swatch {
    flex: none;
    width: 12px;
    height: 12px;
    border-radius: 4px;
    background: var(--c);
  }
</style>
