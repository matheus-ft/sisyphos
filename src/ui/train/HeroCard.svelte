<script lang="ts">
  import rest from '../art/rest.svg';
  import Boulder from '../kit/Boulder.svelte';
  import Button from '../kit/Button.svelte';
  import Icon from '../kit/Icon.svelte';
  import { painting } from '../looks.svelte';

  /**
   * The first thing on Train: the hill, the session it is about, what is in it,
   * and the one button. The words open what they name; the "…" holds the rest.
   */
  interface Props {
    /** Where the boulder stands, 0 to 1; null at the bottom with nothing to push it for. */
    progress: number | null;
    /** Over the name, a line each: when it is for, where it sits in the program. */
    over?: readonly (string | null)[];
    name: string;
    /** Under the name. */
    line?: string | null;
    rows?: readonly { label: string; value: string }[];
    onopen?: () => void;
    onmenu?: (anchor: HTMLElement) => void;
    action: { label: string; onclick: () => void };
  }
  let { progress, over = [], name, line, rows = [], onopen, onmenu, action }: Props = $props();

  /** The button stays on the first screen of a small phone. */
  const SHOWN = 5;
  /** The fresco paints him resting, or about to start. Under way, the drawing shows how far up he is. */
  const painted = $derived(
    progress === null ? painting('rest') : progress === 0 ? painting('hero') : null,
  );
  const shown = $derived(rows.length > SHOWN ? rows.slice(0, SHOWN - 1) : rows);
</script>

{#snippet words()}
  {#each over as text, i (i)}{#if text}<span class="over">{text}</span>{/if}{/each}
  <h2 class="name">{name}</h2>
  {#if line}<span class="line">{line}</span>{/if}
  {#if shown.length}
    <span class="rows">
      {#each shown as row, i (i)}
        <span class="row"
          ><span class="what">{row.label}</span> <span class="tabular">{row.value}</span></span
        >
      {/each}
      {#if rows.length > shown.length}
        <span class="row more">and {rows.length - shown.length} more</span>
      {/if}
    </span>
  {/if}
{/snippet}

<section class="hero" aria-label={name}>
  <div class="glaze frieze">
    {#if painted}
      <img class="painting" src={painted} alt="" />
    {:else if progress === null}
      <img src={rest} alt="" />
    {:else}
      <Boulder size="frieze" {progress} label={null} />
    {/if}
  </div>
  <div class="body">
    {#if onopen}
      <button class="words" class:beside={onmenu} onclick={onopen}>{@render words()}</button>
    {:else}
      <div class="words">{@render words()}</div>
    {/if}
    {#if onmenu}
      <button
        class="icon-btn more-btn"
        aria-label="More for {name}"
        onclick={(e) => onmenu(e.currentTarget)}><Icon name="more" size={22} /></button
      >
    {/if}
    <Button variant="primary" bench full onclick={action.onclick}>{action.label}</Button>
  </div>
</section>

<style>
  .hero {
    margin-inline: var(--gutter);
    overflow: hidden;
    border-radius: 26px;
    background: var(--surface);
  }
  .frieze {
    padding-top: 6px;
  }
  .frieze img {
    display: block;
    width: 100%;
    aspect-ratio: 1000 / 437;
  }
  .frieze:has(.painting) {
    padding-top: 0;
  }
  .frieze .painting {
    aspect-ratio: 1074 / 504;
  }
  .body {
    position: relative;
    padding: 0 18px 18px;
  }

  .words {
    display: block;
    width: calc(100% + 36px);
    margin: 0 -18px;
    padding: 14px 18px 12px;
    text-align: left;
  }
  button.words:active {
    background: var(--fill);
  }
  .beside > :global(:not(.rows)) {
    margin-right: 44px;
  }
  .more-btn {
    position: absolute;
    top: 8px;
    right: 8px;
    color: var(--ink-2);
  }

  .over,
  .line {
    display: block;
    font-size: 14px;
    line-height: var(--lh-snug);
    color: var(--ink-2);
  }
  .name {
    font-size: var(--fs-title);
  }
  .over + .name,
  .line {
    margin-top: 3px;
  }

  .rows {
    display: block;
    margin-top: 10px;
    padding-top: 5px;
    border-top: var(--hairline) solid var(--line);
  }
  .row {
    display: flex;
    justify-content: space-between;
    gap: var(--space-3);
    padding: 6px 0;
    font-size: 16px;
    line-height: var(--lh-snug);
  }
  .what {
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .tabular {
    flex: none;
  }
  .more {
    color: var(--ink-2);
  }
</style>
