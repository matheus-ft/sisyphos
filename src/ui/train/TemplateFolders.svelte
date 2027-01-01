<script lang="ts" module>
  import { SvelteSet } from 'svelte/reactivity';

  /**
   * The folders the lifter has closed, kept while the app is open: a list
   * visited again, from Train or from Agora, is as it was left.
   */
  const closed = new SvelteSet<string>();
  /** The same on Train, where folders start closed: the ones the lifter has opened. */
  const opened = new SvelteSet<string>();
</script>

<script lang="ts">
  import type { Template } from '../../model';
  import { app } from '../app.svelte';
  import Icon from '../kit/Icon.svelte';
  import { longpress } from '../kit/longpress';
  import { openMenu } from '../overlays.svelte';
  import { maxesOn, programLine, stressOf } from '../program';
  import { programWeeks } from '../progression';
  import { groupTemplates, pinFolder, type TemplateFolder } from '../template';
  import { templateLine, templatePlace } from '../train';
  import CalendarSheet from './CalendarSheet.svelte';

  /**
   * Every template to open, in a folder for each program label name (blocks
   * set apart inside), the folders closing to a line, and those with no
   * program last. Only when no template has a program is there nothing to
   * fold, and the list is plain. A row's menu starts or plans from it.
   *
   * On `home` (Train) the folders start closed, one can be pinned from its
   * menu to stay open at the top (a device preference), an open one leads to
   * its program's weeks, and a last row makes a new template. Elsewhere the
   * folders are plain.
   */
  interface Props {
    templates: readonly Template[];
    home?: boolean;
  }
  let { templates, home = false }: Props = $props();

  const all = $derived(groupTemplates(templates));
  const ordered = $derived(home ? pinFolder(all, app.prefs.pinnedFolder) : null);
  const folders = $derived(ordered?.folders ?? all);
  const pinnedKey = $derived(ordered?.pinned?.key ?? null);
  const plain = $derived(folders.length === 1 && folders[0].name === null);

  const isOpen = (key: string): boolean =>
    key === pinnedKey || (home ? opened.has(key) : !closed.has(key));

  function toggle(key: string): void {
    const set = home ? opened : closed;
    if (!set.delete(key)) set.add(key);
  }

  const openProgram = (name: string) => app.go({ name: 'program', id: name });
  /** Asked only by a folder that is open, so a closed one costs nothing. */
  const costLine = (name: string): string =>
    programLine(
      stressOf(programWeeks(templates, name), app.library, maxesOn(app.oneRms, app.today)),
    );

  function folderMenu(folder: TemplateFolder, anchor: HTMLElement): void {
    const { name } = folder;
    if (!home || name === null) return;
    const pinned = folder.key === pinnedKey;
    openMenu(
      anchor,
      [
        [{ label: 'Weeks and stress', icon: 'climb', onselect: () => openProgram(name) }],
        [
          {
            label: pinned ? 'Unpin' : 'Pin to the top',
            icon: 'pin',
            onselect: () => void app.setPrefs({ pinnedFolder: pinned ? null : name }),
          },
        ],
      ],
      { title: name },
    );
  }

  /** The template being planned, while the calendar asks for its day. */
  let planning = $state<Template | null>(null);
  const today = $derived(app.today);

  function menu(template: Template, anchor: HTMLElement): void {
    openMenu(
      anchor,
      [
        [
          { label: 'Start now', icon: 'play', onselect: () => void app.create(template) },
          { label: 'Plan for a day', icon: 'calendar', onselect: () => (planning = template) },
        ],
        [{ label: 'Open', icon: 'edit', onselect: () => app.openTemplate(template) }],
      ],
      { title: template.name },
    );
  }
</script>

{#snippet row(template: Template, line: string)}
  <li class="split" use:longpress={(el) => menu(template, el)}>
    <button class="open" onclick={() => app.openTemplate(template)}>
      <span class="t">{template.name}</span>
      <span class="s">{line}</span>
    </button>
    <button
      class="icon-btn"
      aria-label="More for {template.name}"
      onclick={(e) => menu(template, e.currentTarget)}><Icon name="more" size={22} /></button
    >
  </li>
{/snippet}

<div class="folders">
  {#if plain}
    <ul class="group">
      {#each folders[0].blocks.flatMap((b) => b.templates) as template (template.id)}
        {@render row(template, templateLine(template))}
      {/each}
    </ul>
  {:else}
    {#each folders as folder (folder.key)}
      {@const open = isOpen(folder.key)}
      {@const pinned = folder.key === pinnedKey}
      <ul class="group">
        <li class="split head" use:longpress={(el) => folderMenu(folder, el)}>
          <button
            class="open"
            aria-expanded={open}
            aria-disabled={pinned || undefined}
            onclick={() => !pinned && toggle(folder.key)}
          >
            <span class="twirl" class:pinned
              ><Icon name={pinned ? 'pin' : 'chev'} size={pinned ? 18 : 'sm'} /></span
            >
            <span class="folder">{folder.name ?? 'No program'}</span>
            {#if pinned}<span class="visually-hidden">Pinned</span>{/if}
            <span class="count">{folder.count}</span>
          </button>
          {#if home && folder.name !== null}
            <button
              class="icon-btn"
              aria-label="More for the folder {folder.name}"
              onclick={(e) => folderMenu(folder, e.currentTarget)}
              ><Icon name="more" size={22} /></button
            >
          {/if}
        </li>
        {#if open}
          {#if home && folder.name !== null}
            {@const program = folder.name}
            <li class="row-link">
              <button onclick={() => openProgram(program)}>
                <span class="grow">
                  <span class="t">Weeks and stress</span>
                  <span class="s">{costLine(program)}</span>
                </span>
                <Icon name="chev" size="sm" />
              </button>
            </li>
          {/if}
          {#each folder.blocks as block (block.block ?? 'none')}
            {#if block.block !== null}<li class="block">Block {block.block}</li>{/if}
            {#each block.templates as template (template.id)}
              {@render row(template, templatePlace(template))}
            {/each}
          {/each}
        {/if}
      </ul>
    {/each}
  {/if}

  {#if home}
    <ul class="group">
      <li class="row-link">
        <button onclick={app.createTemplate}>
          <span class="act glyph"><Icon name="plus" size={20} stroke={2.2} /></span>
          <span class="grow act">New template</span>
        </button>
      </li>
    </ul>
  {/if}
</div>

<CalendarSheet
  open={planning !== null}
  onclose={() => (planning = null)}
  label="Pick a day to plan"
  sessions={app.current}
  {today}
  min={today}
  onpick={(date) => {
    const from = planning;
    planning = null;
    if (from) void app.create(from, { planned: true, date });
  }}
/>

<style>
  .folders {
    display: grid;
    gap: 10px;
  }

  .group > .split {
    gap: 0;
    padding: 0 6px 0 0;
  }
  .open {
    flex: 1;
    min-width: 0;
    min-height: 60px;
    padding: 8px 0 8px var(--space-4);
    text-align: left;
  }
  .split .icon-btn {
    color: var(--ink-2);
  }

  .head .open {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-height: 52px;
  }
  .folder {
    flex: 1;
    min-width: 0;
    font-weight: var(--fw-strong);
  }
  .count {
    padding-right: var(--space-2);
    color: var(--ink-2);
  }
  .twirl {
    display: grid;
    flex: none;
    place-items: center;
    width: 20px;
    color: var(--ink-2);
    transition: rotate var(--dur-fast) var(--ease-out);
  }
  .open[aria-expanded='true'] .twirl:not(.pinned) {
    rotate: 90deg;
  }
  .twirl.pinned {
    color: var(--accent);
  }

  /* A block's name, over the rows it covers. */
  .group > .block {
    min-height: 0;
    padding-block: 10px 2px;
    font-size: var(--fs-foot);
    color: var(--ink-2);
  }
  .group > .block + li::before {
    display: none;
  }
  .glyph {
    display: grid;
  }
</style>
