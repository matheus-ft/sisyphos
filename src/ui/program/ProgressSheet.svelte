<script lang="ts">
  import type { Id, Template } from '../../model';
  import { app } from '../app.svelte';
  import { plural } from '../history-view';
  import Button from '../kit/Button.svelte';
  import Segmented from '../kit/Segmented.svelte';
  import Sheet from '../kit/Sheet.svelte';
  import { showToast } from '../overlays.svelte';
  import { plateStep } from '../prefs';
  import { askText, KIND_NAMES, weekName } from '../program';
  import {
    acrossWeeks,
    canProgress,
    carryForward,
    defaultScheme,
    looksDeloaded,
    schemeUnit,
    WEEK_KINDS,
    type Scheme,
    type WeekKind,
  } from '../progression';
  import { same } from '../session/undo';
  import { undoTemplateChange } from '../template';
  import SchemeSteppers from './SchemeSteppers.svelte';

  /**
   * One exercise carried from this week through the later ones: what it adds,
   * what kind each week is, and what each asks now and would ask then. Save
   * rewrites the targets of this exercise in those weeks and nothing else.
   */
  interface Props {
    template: Template;
  }
  let { template }: Props = $props();

  interface Draft {
    scheme: Scheme;
    /** By template, so a week that comes or goes with a sync takes only its own with it. */
    kinds: Record<Id, WeekKind>;
  }

  let open = $state(false);
  let index = $state(0);
  let exerciseId = $state<Id>('');
  let draft = $state.raw<Draft>({ scheme: { load: 0, rpe: 0, reps: 0, sets: 0 }, kinds: {} });
  let start = '';

  const entry = $derived(template.exercises[index]);
  const exercise = $derived(app.library.find((e) => e.id === exerciseId));
  const name = $derived(exercise?.name ?? exerciseId);
  const source = $derived(entry?.exercise_id === exerciseId ? entry.prescribed : []);
  const week = $derived(template.label.week ?? 0);
  const plate = $derived(plateStep(app.prefs, 'kg'));

  const later = $derived(
    source.length ? acrossWeeks(app.templates, template, index).filter((e) => e.week > week) : [],
  );
  const asked = (e: { template: Template; index: number }) =>
    e.template.exercises[e.index].prescribed;
  const weeks = $derived(
    later.map((e) => ({
      ...e,
      kind: draft.kinds[e.template.id] ?? (looksDeloaded(source, asked(e)) ? 'deload' : 'build'),
    })),
  );
  const next = $derived(carryForward(source, weeks, draft.scheme, plate));

  export function show(at: number): void {
    index = at;
    exerciseId = template.exercises[at].exercise_id;
    const { prescribed } = template.exercises[at];
    draft = {
      scheme: defaultScheme(
        prescribed,
        app.library.find((e) => e.id === exerciseId),
      ),
      kinds: {},
    };
    start = JSON.stringify(draft);
    open = true;
  }

  function close(): void {
    if (!open) return;
    open = false;
    if (JSON.stringify(draft) === start) return;
    showToast({
      message: 'Changes not saved',
      action: { label: 'Keep editing', run: () => (open = true) },
    });
  }

  async function save(): Promise<void> {
    if (!open) return;
    open = false;
    const changes = weeks
      .map((w, i) => ({ before: w.template, after: next[i] }))
      .filter(({ before, after }) => !same(before, after));
    if (changes.length === 0) return;
    const strong = name;
    if (!(await app.saveTemplates(changes.map((c) => c.after)))) return;
    showToast({
      message: `${plural(changes.length, 'week', 'weeks')} changed for`,
      strong,
      action: { label: 'Undo', run: () => undo(changes) },
    });
  }

  /** Week by week, so one changed again since does not keep the others from going back. */
  function undo(changes: { before: Template; after: Template }[]): void {
    const back = changes.flatMap(({ before, after }) => {
      const now = app.templates.find((t) => t.id === before.id);
      const was = now && undoTemplateChange(now, before, after);
      return was ? [was] : [];
    });
    if (back.length) void app.saveTemplates(back);
    const kept = changes.length - back.length;
    if (kept) {
      showToast({ message: `${plural(kept, 'week', 'weeks')} kept, since changed again` });
    }
  }
</script>

<Sheet {open} onclose={close} label="{name}, over the weeks" title={name} full>
  {#snippet action()}
    <Button variant="primary" disabled={weeks.length === 0} onclick={() => void save()}>Save</Button
    >
  {/snippet}

  <h3 class="sec first">Added each week<span class="meta">From week {week}</span></h3>
  <div class="card">
    <p class="from tabular">{askText(source)}</p>
    <SchemeSteppers
      scheme={draft.scheme}
      can={canProgress(source)}
      unit={schemeUnit(source)}
      {plate}
      {name}
      onchange={(scheme) => (draft = { ...draft, scheme })}
    />
  </div>

  <h3 class="sec">Later weeks</h3>
  <ul class="group">
    {#each weeks as w, i (w.template.id)}
      {@const now = askText(asked(w))}
      {@const then = askText(next[i].exercises[w.index].prescribed)}
      <li class="week">
        <div class="head">
          <span class="grow">{weekName(w.week)}</span>
          <div class="kinds">
            <Segmented
              full
              label="{weekName(w.week)} is a week to"
              options={WEEK_KINDS.map((value) => ({ value, label: KIND_NAMES[value] }))}
              value={w.kind}
              onchange={(kind) =>
                (draft = { ...draft, kinds: { ...draft.kinds, [w.template.id]: kind } })}
            />
          </div>
        </div>
        <dl>
          <div>
            <dt>Now</dt>
            <dd class="tabular">{now}</dd>
          </div>
          <div class:changed={now !== then}>
            <dt>Then</dt>
            <dd class="tabular">{then}</dd>
          </div>
        </dl>
      </li>
    {/each}
  </ul>
  <p class="group-foot">Only this exercise’s sets change in those weeks.</p>
</Sheet>

<style>
  .first {
    margin-top: 0;
  }
  .from {
    margin-bottom: var(--space-3);
    color: var(--ink-2);
  }
  .group > .week {
    flex-direction: column;
    align-items: stretch;
    gap: var(--space-2);
    padding: 10px 10px 14px var(--space-4);
  }
  .head {
    display: flex;
    align-items: center;
  }
  .kinds {
    flex: 0 1 240px;
  }
  dl {
    display: grid;
    gap: 4px;
    margin: 0;
    font-size: var(--fs-meta);
  }
  dl div {
    display: grid;
    grid-template-columns: 52px minmax(0, 1fr);
    color: var(--ink-2);
  }
  dt {
    color: var(--ink-2);
  }
  dd {
    margin: 0;
  }
  .changed dd {
    color: var(--ink);
  }
</style>
