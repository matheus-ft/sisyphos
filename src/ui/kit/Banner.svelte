<script lang="ts" module>
  export type BannerKind = 'conflict' | 'info' | 'offline' | 'done';
</script>

<script lang="ts">
  import Icon, { type IconName } from './Icon.svelte';

  /**
   * A notice over the tab bar: a glyph in the state's colour, a line of text and
   * at most one action. A conflict banner cannot be dismissed; it
   * stays until no conflict is left.
   */

  interface Props {
    kind: BannerKind;
    text: string;
    /** At the right: "Review", "Reload". */
    action?: { label: string; href?: string; onclick?: () => void };
  }
  let { kind, text, action }: Props = $props();

  const GLYPH: Record<BannerKind, IconName> = {
    conflict: 'conflict',
    info: 'info',
    offline: 'cloud',
    done: 'check',
  };
</script>

<div class="banner glass {kind}" role="status">
  <Icon name={GLYPH[kind]} />
  <span class="grow">{text}</span>
  {#if action?.href}
    <a class="act" href={action.href}>{action.label}</a>
  {:else if action}
    <button class="act" onclick={action.onclick}>{action.label}</button>
  {/if}
</div>

<style>
  .banner {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    min-height: 52px;
    padding: 6px 6px 6px var(--space-4);
    border-radius: 26px;
    font-size: var(--fs-meta);
    line-height: var(--lh-snug);
  }

  .grow {
    flex: 1;
    min-width: 0;
  }

  .act {
    display: inline-flex;
    align-items: center;
    min-height: var(--tap);
    padding: 0 var(--space-3);
    border-radius: var(--radius-pill);
    color: var(--accent);
    font-weight: var(--fw-strong);
  }
  .act:active {
    background: var(--fill);
  }

  .conflict > :global(.ico) {
    color: var(--warning);
  }
  .offline > :global(.ico),
  .info > :global(.ico) {
    color: var(--ink-2);
  }
  .done > :global(.ico) {
    color: var(--success);
  }
</style>
