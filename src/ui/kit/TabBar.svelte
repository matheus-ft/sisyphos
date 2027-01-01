<script lang="ts">
  import type { Tab } from '../route';
  import { routeHash } from '../route';
  import Icon, { type IconName } from './Icon.svelte';

  /**
   * The four tabs, floating over the foot of the screen: a glyph and a plain
   * word each.
   */
  interface Props {
    current: Tab;
    /** Conflicts waiting, marked on More. */
    conflicts?: number;
    ontab: (tab: Tab) => void;
  }
  let { current, conflicts = 0, ontab }: Props = $props();

  const TABS: { tab: Tab; label: string; icon: IconName; href: string }[] = [
    { tab: 'train', label: 'Train', icon: 'barbell', href: routeHash({ name: 'train' }) },
    { tab: 'history', label: 'History', icon: 'clock', href: routeHash({ name: 'history' }) },
    {
      tab: 'progress',
      label: 'Progress',
      icon: 'climb',
      href: routeHash({ name: 'progress', view: 'body' }),
    },
    { tab: 'more', label: 'More', icon: 'temple', href: routeHash({ name: 'more', page: null }) },
  ];

  /** A tab is not a step in the history, as a followed link would make it. */
  function tap(event: MouseEvent, tab: Tab): void {
    event.preventDefault();
    ontab(tab);
  }
</script>

<nav class="tabbar glass" aria-label="Sections">
  {#each TABS as t (t.tab)}
    {@const on = current === t.tab}
    <a
      class="tab"
      href={t.href}
      aria-current={on ? 'page' : undefined}
      onclick={(e) => tap(e, t.tab)}
    >
      <Icon name={t.icon} size={25} stroke={on ? 2.2 : 1.8} />
      <span>{t.label}</span>
      {#if t.tab === 'more' && conflicts > 0}
        <span
          class="badge"
          role="img"
          aria-label="{conflicts} {conflicts === 1 ? 'conflict' : 'conflicts'}"
        ></span>
      {/if}
    </a>
  {/each}
</nav>

<style>
  .tabbar {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    height: var(--tabbar-h);
    padding: 4px;
    border-radius: var(--radius-pill);
    view-transition-name: tabs;
  }

  .tab {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 1px;
    border-radius: var(--radius-pill);
    color: var(--ink);
    font-size: 11px;
    font-weight: var(--fw-medium);
    line-height: 1.2;
  }
  .tab:active {
    background: var(--fill);
  }
  .tab[aria-current='page'] {
    background: color-mix(in srgb, var(--accent-wash) 80%, transparent);
    color: var(--accent);
    font-weight: var(--fw-strong);
  }

  .badge {
    position: absolute;
    top: 7px;
    left: calc(50% + 10px);
    width: 9px;
    height: 9px;
    border-radius: 50%;
    background: var(--warning);
    box-shadow: 0 0 0 2px var(--glass-solid);
  }
</style>
