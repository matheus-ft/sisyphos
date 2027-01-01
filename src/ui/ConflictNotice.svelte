<script lang="ts">
  import { onMount } from 'svelte';
  import { app } from './app.svelte';
  import { conflictSubject, exerciseNames, libraryConflictSubject, noticeCopy } from './conflicts';
  import Button from './kit/Button.svelte';
  import Icon from './kit/Icon.svelte';
  import { durationOf } from './kit/motion';
  import Sheet from './kit/Sheet.svelte';

  /**
   * The sheet that says two devices changed the same thing: how many,
   * that nothing was lost, what each is about, and a way to Review them or
   * leave them for Later.
   * The shell shows it after a sync that finds some and at every launch until
   * none are left, never during a session (conflicts.ts, noticeShown).
   */
  interface Props {
    count: number;
    onreview: () => void;
    onlater: () => void;
  }
  let { count, onreview, onlater }: Props = $props();

  const copy = $derived(noticeCopy(count));

  /** What each conflict is about, so the lifter knows what is at stake before Review. */
  let subjects = $state<string[]>([]);
  $effect(() => {
    void count;
    void list();
  });

  async function list(): Promise<void> {
    const storage = app.storage;
    if (!storage) return;
    const names = exerciseNames(app.library);
    const records = await storage.log.getConflicts();
    const library = (await storage.log.library()).conflicts;
    subjects = [
      ...records.map((r) => conflictSubject(r, names)),
      ...library.map(libraryConflictSubject),
    ];
  }

  /** Up a moment after it is mounted, and gone a moment before it is let go of, so that it slides. */
  let open = $state(false);
  onMount(() => {
    open = true;
  });
  function later(): void {
    if (!open) return;
    open = false;
    setTimeout(onlater, durationOf('--dur-enter'));
  }
</script>

<Sheet {open} onclose={later} label={copy.title}>
  <p class="line">{copy.line}</p>
  {#if subjects.length > 0}
    <ul class="group subjects">
      {#each subjects as subject, i (i)}
        <li>
          <span class="mark"><Icon name="conflict" size={22} /></span>
          <span class="grow">{subject}</span>
        </li>
      {/each}
    </ul>
  {/if}
  <div class="acts">
    <Button variant="primary" bench full onclick={onreview}>Review</Button>
    <Button bench full onclick={later}>Later</Button>
  </div>
</Sheet>

<style>
  .line {
    margin: 0 var(--gutter-text) var(--space-5);
    color: var(--ink-2);
  }
  .mark {
    display: inline-flex;
    color: var(--warning);
  }
  .acts {
    display: grid;
    gap: var(--space-3);
    padding: var(--space-6) var(--gutter) 0;
  }
</style>
