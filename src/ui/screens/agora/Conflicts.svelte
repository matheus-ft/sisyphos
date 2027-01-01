<script lang="ts">
  import type { LibraryConflict } from '../../../library/assemble';
  import { submissionUrl } from '../../../library/submission';
  import type { ConflictRecord, Meet, Session, TableRow, Template } from '../../../model';
  import { TABLES } from '../../../storage/formats';
  import { classify } from '../../../storage/paths';
  import { app } from '../../app.svelte';
  import {
    describeConflict,
    describeLibraryConflict,
    exerciseNames,
    keepQuestion,
    keptMessage,
    whenLabel,
    type ConflictSide,
    type ConflictView,
    type LibraryConflictView,
    type SideLine,
  } from '../../conflicts';
  import Button from '../../kit/Button.svelte';
  import EmptyState from '../../kit/EmptyState.svelte';
  import NavBar from '../../kit/NavBar.svelte';
  import { confirmDialog, showToast } from '../../overlays.svelte';

  /**
   * Agora › Conflicts: two devices changed the same thing, so each conflict sets
   * both versions out, one above the other, with only what differs shown and
   * marked, to keep one. Nothing is lost until then, and keeping one is asked
   * about first: the other is gone from the app afterwards.
   */

  let conflicts = $state<ConflictView[]>([]);
  let libraryConflicts = $state<{ view: LibraryConflictView; conflict: LibraryConflict }[]>([]);
  let loaded = $state(false);
  /** A resolution in flight: a second tap must not resolve it twice. */
  let busy = $state(false);

  const total = $derived(conflicts.length + libraryConflicts.length);

  $effect(() => {
    // Reread when a sync changes the count, or a resolution lands.
    void app.status;
    void load();
  });

  async function load(): Promise<void> {
    const storage = app.storage;
    if (!storage) return;
    const names = exerciseNames(app.library);
    const device = { id: storage.log.options.deviceId, name: app.prefs.deviceName };
    const records = await storage.log.getConflicts();
    conflicts = await Promise.all(
      records.map(async (record) =>
        describeConflict(record, await currentOf(record), names, device),
      ),
    );
    libraryConflicts = (await storage.log.library()).conflicts.map((conflict) => ({
      conflict,
      view: describeLibraryConflict(conflict),
    }));
    loaded = true;
  }

  /** What the data holds now for the record a conflict is about. */
  async function currentOf(
    record: ConflictRecord,
  ): Promise<Session | Template | Meet | TableRow | null> {
    const storage = app.storage!;
    const kind = classify(record.path);
    if (kind.kind === 'session') return storage.log.getSession(kind.id);
    if (kind.kind === 'template') {
      return (await storage.log.getTemplates()).find((t) => t.id === kind.id) ?? null;
    }
    if (kind.kind === 'meet') {
      return (await storage.log.getMeets()).find((m) => m.id === kind.id) ?? null;
    }
    if (kind.kind === 'table' && record.key) {
      const schema = TABLES[kind.table] as unknown as { toRow: (r: unknown) => TableRow };
      const rows = (await storage.log.getRows(kind.table)).map((r) => schema.toRow(r));
      const key = record.key;
      return rows.find((row) => Object.entries(key).every(([k, v]) => row[k] === v)) ?? null;
    }
    return null;
  }

  async function settled(message: string): Promise<void> {
    await app.storage!.scheduler.status();
    await app.load();
    await load();
    showToast({ message });
  }

  /** The conflicts whose lines alike in both versions are shown too. */
  let unfolded = $state.raw<readonly string[]>([]);
  function unfold(id: string): void {
    unfolded = unfolded.includes(id) ? unfolded.filter((x) => x !== id) : [...unfolded, id];
  }

  async function resolve(id: string, side: ConflictSide, other: ConflictSide): Promise<void> {
    const storage = app.storage;
    if (!storage || busy) return;
    if (!(await confirmDialog({ ...keepQuestion(side, other), cancelLabel: 'Not yet' }))) return;
    if (busy) return;
    busy = true;
    try {
      try {
        await storage.log.resolveConflict(id, side.choice);
      } catch (error) {
        notSettled(error);
        return;
      }
      clearNotSettled();
      await settled(keptMessage(side.device));
    } finally {
      busy = false;
    }
  }

  const NOT_SETTLED = 'The conflict was not settled, so it is still there';

  /**
   * Said where every screen shows it, and at once where the lifter is looking (the
   * button may be far below the shell's line), with the conflict left to try again.
   */
  function notSettled(error: unknown): void {
    const why = error instanceof Error ? error.message : String(error);
    app.failure = `${NOT_SETTLED}: ${why}`;
    showToast({ message: `${NOT_SETTLED}.`, strong: why });
  }

  /** Clears only this screen's own failure: another, such as a set not saved, still stands. */
  function clearNotSettled(): void {
    if (app.failure?.startsWith(NOT_SETTLED)) app.failure = null;
  }

  async function resolveLibrary(conflict: LibraryConflict, keepMine: boolean): Promise<void> {
    const storage = app.storage;
    if (!storage || busy) return;
    const ok = await confirmDialog({
      title: keepMine ? 'Keep your version?' : "Keep the app's version?",
      body: keepMine
        ? "Your sessions use it in place of the app's. github.com opens with a proposal to change the shared library, to submit or close."
        : 'Yours is removed, on all your devices at the next sync. The app cannot undo this.',
      confirmLabel: 'Keep this one',
      cancelLabel: 'Not yet',
    });
    if (!ok || busy) return;
    busy = true;
    // Opened within the tap, as Safari requires, and pointed at the submission after.
    const tab = keepMine ? window.open('', '_blank') : null;
    if (tab) tab.opener = null;
    try {
      let kind;
      try {
        kind = await storage.log.resolveLibraryConflict(
          conflict.id,
          keepMine ? 'keep_mine' : 'use_shipped',
        );
      } catch (error) {
        // The tab was opened within the tap; nothing is left to send it to.
        tab?.close();
        notSettled(error);
        return;
      }
      if (tab && kind) tab.location.href = submissionUrl(conflict.addition, kind);
      else tab?.close();
      clearNotSettled();
      await settled(keepMine ? 'Kept your exercise' : "Kept the app's exercise");
    } finally {
      busy = false;
    }
  }
</script>

{#snippet version(rows: SideLine[], all: boolean)}
  {#each rows as row, i (i)}
    {#if row.state === 'missing'}
      <p class="l missing">Not in this version: {row.spans[0].text}</p>
    {:else if row.state === 'changed' || all}
      <p class="l">
        {#each row.spans as span, k (k)}{#if span.changed}<mark>{span.text}</mark
            >{:else}{span.text}{/if}{/each}
      </p>
    {/if}
  {/each}
{/snippet}

{#snippet alike(id: string, n: number, differs: boolean)}
  {#if !differs}
    <p class="group-foot">
      Both show the same here. They differ only in details the app does not show.
    </p>
  {:else if n > 0}
    <div class="fold">
      <Button variant="link" aria-expanded={unfolded.includes(id)} onclick={() => unfold(id)}
        >{unfolded.includes(id)
          ? 'Show only what differs'
          : `Show ${n} more ${n === 1 ? 'line' : 'lines'}, the same in both`}</Button
      >
    </div>
  {/if}
{/snippet}

<NavBar title="Conflicts" back={{ onclick: () => app.back({ name: 'more', page: null }) }} />

{#if loaded && total === 0}
  <EmptyState
    title="No conflicts"
    line="Your devices agree, so there is nothing to settle."
    action={{ label: 'Back to More', onclick: () => app.back({ name: 'more', page: null }) }}
  />
{:else if total > 0}
  <p class="intro">
    Nothing was lost. Two devices changed the same thing before they synced, so choose which version
    to keep. What differs is <mark>marked</mark>.
  </p>
{/if}

{#each conflicts as conflict (conflict.id)}
  {@const differs =
    conflict.sides[0].deleted !== conflict.sides[1].deleted ||
    conflict.diff.some((row) => !row.same)}
  <section aria-labelledby="c-{conflict.id}">
    <h2 class="sec" id="c-{conflict.id}">{conflict.title}</h2>
    <p class="line">{conflict.line}</p>
    {#each conflict.sides as side, i (side.choice)}
      <article class="card side">
        <header>
          <h3>{side.device}</h3>
          {#if side.when}<p class="meta">Changed {whenLabel(side.when)}</p>{/if}
        </header>
        {@render version(side.lines, !differs || unfolded.includes(conflict.id))}
        <Button
          full
          disabled={busy}
          aria-label="{side.deleted
            ? 'Keep it deleted, as on'
            : 'Keep this one, from'} {side.device}"
          onclick={() => resolve(conflict.id, side, conflict.sides[1 - i])}
          >{side.deleted ? 'Keep it deleted' : 'Keep this one'}</Button
        >
      </article>
    {/each}
    {@render alike(conflict.id, conflict.alike, differs)}
  </section>
{/each}

{#each libraryConflicts as { view, conflict } (view.id)}
  {@const differs = view.sides[0].lines.some((line) => line.state !== 'same')}
  <section aria-labelledby="c-{view.id}">
    <h2 class="sec" id="c-{view.id}">{view.title}</h2>
    <p class="line">{view.line}</p>
    {#each view.sides as side (side.label)}
      <article class="card side">
        <header><h3>{side.label}</h3></header>
        {@render version(side.lines, !differs || unfolded.includes(view.id))}
        <Button
          full
          disabled={busy}
          aria-label="Keep this one, {side.keepMine ? 'yours' : 'the one in the app'}"
          onclick={() => resolveLibrary(conflict, side.keepMine)}>Keep this one</Button
        >
      </article>
    {/each}
    {@render alike(view.id, view.alike, differs)}
  </section>
{/each}

<style>
  .intro,
  .line {
    margin: 0 var(--gutter-text) var(--space-3);
    color: var(--ink-2);
  }
  .intro {
    margin-top: var(--space-2);
  }
  .line {
    font-size: var(--fs-meta);
    line-height: var(--lh-snug);
  }
  .sec {
    margin-bottom: var(--space-1);
  }
  section + section {
    margin-top: var(--space-10);
  }

  .side {
    display: grid;
    gap: var(--space-2);
  }
  .side + .side {
    margin-top: var(--space-3);
  }

  header {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    column-gap: var(--space-3);
    margin-bottom: var(--space-1);
  }

  .l {
    overflow-wrap: anywhere;
    white-space: pre-line;
  }
  .missing {
    color: var(--ink-2);
    font-style: italic;
  }

  /* What differs: a wash and a rule under it, so it never rests on colour alone. */
  mark {
    padding: 0 3px;
    border-radius: 3px 3px 0 0;
    border-bottom: 2px solid var(--accent);
    background: var(--accent-wash);
    color: var(--ink);
    font-weight: var(--fw-strong);
    -webkit-box-decoration-break: clone;
    box-decoration-break: clone;
  }

  .side :global(.button) {
    margin-top: var(--space-2);
  }

  .fold {
    display: grid;
    justify-items: center;
    margin-top: var(--space-1);
  }
</style>
