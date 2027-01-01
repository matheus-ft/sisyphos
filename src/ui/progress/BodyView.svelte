<script lang="ts">
  import { untrack } from 'svelte';
  import musclesCsv from '../../library/muscles.csv?raw';
  import { parseMuscles } from '../../library/parse';
  import { muscleWeights } from '../../metrics/definitions';
  import { setsBehindMuscle, weeklyVolume } from '../../metrics/weekly';
  import { trainingWeeks } from '../../metrics/workload';
  import { app } from '../app.svelte';
  import {
    COUNTING_OPTIONS,
    groupMuscleSets,
    LEGEND_LABELS,
    legendCaption,
    levelsOf,
    muscleRowText,
    openingWindow,
    shortDay,
    VOLUME_WINDOWS,
    weeklySets,
  } from '../athloi';
  import { plural } from '../history-view';
  import Icon from '../kit/Icon.svelte';
  import Segmented from '../kit/Segmented.svelte';
  import Sheet from '../kit/Sheet.svelte';
  import { isJump } from '../ponos';
  import StressWeeks, { type StressWeek } from '../ponos/StressWeeks.svelte';
  import Athlete from './Athlete.svelte';
  import { place } from './place.svelte';

  /**
   * The athlete, coloured by working sets, and the numbers behind the colour. A
   * muscle tapped on it is named over it with its sets; that line, or the
   * muscle's row in the list, opens the sets themselves.
   */
  interface Props {
    today: string;
  }
  let { today }: Props = $props();

  const muscles = parseMuscles(musclesCsv);

  const opening = untrack(() =>
    openingWindow(weeklyVolume(app.current, app.library, muscles, 'this_week', today)),
  );
  const period = $derived(place.period ?? opening);
  let selected = $state<string | null>(null);
  /** The muscle whose sets are open. */
  let reading = $state<string | null>(null);

  // The counting is a device preference; the active preset in definitions.json is only its default.
  const counting = $derived(app.prefs.muscleCounting);
  const weights = $derived(muscleWeights(counting));

  const volume = $derived(weeklyVolume(app.current, app.library, muscles, period, today, weights));
  const levels = $derived(levelsOf(volume));
  const byMuscle = $derived(new Map(volume.map((v) => [v.muscle.id, v])));
  const picked = $derived(selected ? byMuscle.get(selected) : undefined);
  const read = $derived(reading ? byMuscle.get(reading) : undefined);
  const behind = $derived(
    reading
      ? groupMuscleSets(
          setsBehindMuscle(app.current, app.library, reading, period, today, weights),
          app.library,
        )
      : [],
  );
  const span = $derived(period === 'this_week' ? 'this week' : 'in the last 4 weeks');

  /** "10.5 sets", "10.5 sets a week": what a muscle's number says in full. */
  function setsText(total: number): string {
    const n = weeklySets(total, period);
    return `${n} ${n === '1' ? 'set' : 'sets'}${period === 'this_week' ? '' : ' a week'}`;
  }

  // --- Ponos: what the weeks cost ---------------------------------------------------------

  const stressWeeks = $derived.by((): StressWeek[] => {
    const weeks = trainingWeeks(app.current, app.library, today, 8);
    return weeks.map(({ from, load, ratio }, i) => {
      if (i < weeks.length - 1) {
        const day = shortDay(from);
        // Eight of them stand side by side, so the month is said only where it changes.
        const same = i > 0 && weeks[i - 1].from.slice(0, 7) === from.slice(0, 7);
        const label = same ? day.split(' ')[0] : day;
        return { key: from, label, name: `Week of ${day}`, load, ratio };
      }
      // Half a week is not a light one: it is held against the others only once it is over them.
      return {
        key: from,
        label: 'Now',
        name: 'This week so far',
        load,
        ratio: isJump(ratio) ? ratio : null,
      };
    });
  });
  let weekRead = $state<string | null>(null);

  function openSession(id: string): void {
    const session = app.current.find((s) => s.id === id);
    if (session) app.openSession(session);
  }
</script>

<section class="glaze card panel" aria-label="The body">
  <div class="top">
    <Segmented
      full
      options={VOLUME_WINDOWS}
      value={period}
      label="Period"
      onchange={(next) => (place.period = next)}
    />
    <Segmented
      full
      options={COUNTING_OPTIONS}
      value={counting}
      label="Counting"
      onchange={(next) => app.setPrefs({ muscleCounting: next })}
    />
  </div>

  <div class="picked" aria-live="polite">
    {#if picked}
      <button onclick={() => (reading = selected)}>
        <span class="name">{picked.muscle.name}</span>
        <span>{setsText(picked.sets)}</span>
        <Icon name="chev" size={14} />
      </button>
    {:else}
      <p>Tap a muscle for its sets</p>
    {/if}
  </div>

  <Athlete {levels} {selected} onpick={(id) => (selected = id === selected ? null : id)}>
    <ol class="ramp" aria-label="Shades, in sets a week, from untrained to most worked">
      {#each LEGEND_LABELS as text, i (text)}
        <li style:--shade="var(--vol-{i})">{text}</li>
      {/each}
    </ol>
  </Athlete>
</section>
<p class="group-foot">{legendCaption(period, counting)}</p>

<h2 class="sec">
  Muscles <span class="meta">{period === 'this_week' ? 'sets this week' : 'sets a week'}</span>
</h2>
<ul class="group">
  {#each volume as v (v.muscle.id)}
    <li class="row-link" class:rested={v.sets === 0}>
      <button onclick={() => (reading = v.muscle.id)}>
        <span class="grow">{v.muscle.name}</span>
        <span class="tabular sets">{weeklySets(v.sets, period)}</span>
        <span class="chev"><Icon name="chev" size={14} /></span>
      </button>
    </li>
  {/each}
</ul>

{#if stressWeeks.some((w) => w.load.sets > 0)}
  <h2 class="sec">Ponos by week</h2>
  <section class="glaze card weeks" aria-label="Ponos by week">
    <StressWeeks
      weeks={stressWeeks}
      selected={weekRead ?? stressWeeks[stressWeeks.length - 1].key}
      onselect={(key) => (weekRead = key)}
      label="the last {plural(stressWeeks.length, 'week', 'weeks')}"
    />
  </section>
  <p class="group-foot">
    Stress adds up every working set by its reps and its RPE, one at RPE 9 being about 1.
  </p>
{/if}

<Sheet
  open={reading !== null}
  onclose={() => (reading = null)}
  label={read?.muscle.name ?? 'Muscle'}
>
  {#if read}
    <p class="sum meta">
      {period === 'this_week'
        ? `${setsText(read.sets)} this week`
        : `${weeklySets(read.sets, 'this_week')} over 4 weeks, ${setsText(read.sets)}`}
    </p>
    {#if behind.length === 0}
      <p class="sum">No working sets {span}.</p>
    {:else}
      <ul class="group">
        {#each behind as row (row.key)}
          <li class="row-link">
            <button onclick={() => openSession(row.sessionId)}>
              <span class="grow">
                <span class="t">{row.exercise}</span>
                <span class="s">{row.when}</span>
              </span>
              <span class="v">{muscleRowText(row)}</span>
              <span class="chev"><Icon name="chev" size={14} /></span>
            </button>
          </li>
        {/each}
      </ul>
    {/if}
  {/if}
</Sheet>

<style>
  .panel {
    padding: var(--space-2) var(--space-2) var(--space-4);
  }
  .top {
    display: grid;
    gap: 6px;
  }

  .weeks {
    padding: var(--space-4) var(--space-2);
  }

  /* Over the athlete, so that on a short phone it is in view whatever is tapped. */
  .picked {
    display: grid;
    place-items: center;
    min-height: var(--tap);
    margin: 6px 0 10px;
    font-size: var(--fs-meta);
    color: var(--ink-2);
  }
  .picked button {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    padding: 0 var(--space-4);
    border-radius: var(--radius-pill);
    background: var(--fill);
  }
  .picked .name {
    font-size: 18px;
    color: var(--ink);
  }

  .ramp {
    display: grid;
    grid-template-columns: repeat(5, 1fr);
    gap: 3px;
    margin: var(--space-4) var(--space-2) 0;
    padding: 0;
    list-style: none;
    font-size: var(--fs-foot);
    text-align: center;
    color: var(--ink-2);
  }
  .ramp li::before {
    content: '';
    display: block;
    height: 10px;
    margin-bottom: 5px;
    background: var(--shade);
  }
  .ramp li:first-child::before {
    border-radius: 5px 0 0 5px;
  }
  .ramp li:last-child::before {
    border-radius: 0 5px 5px 0;
  }

  .sets {
    font-size: 18px;
  }
  .rested {
    color: var(--ink-2);
  }
  .chev {
    display: grid;
  }

  .sum {
    margin: 0 var(--gutter-text) var(--space-3);
  }
</style>
