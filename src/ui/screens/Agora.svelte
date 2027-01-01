<script lang="ts">
  import { syncValue } from '../agoraIndex';
  import { app } from '../app.svelte';
  import Icon, { type IconName } from '../kit/Icon.svelte';
  import NavBar from '../kit/NavBar.svelte';
  import Tile from '../kit/Tile.svelte';
  import { bodyweightSummary, maxesSummary, recordsSummary, weighedText } from '../lifter';
  import { meetsLine } from '../meets';
  import { routeHash, type AgoraPage } from '../route';
  import Bodyweight from './agora/Bodyweight.svelte';
  import Conflicts from './agora/Conflicts.svelte';
  import Library from './agora/Library.svelte';
  import Maxes from './agora/Maxes.svelte';
  import Meets from './agora/Meets.svelte';
  import Records from './agora/Records.svelte';
  import Settings from './agora/Settings.svelte';
  import Sync from './agora/Sync.svelte';
  import Templates from './agora/Templates.svelte';

  /**
   * Agora, the More tab: sync first, then the lifter's data, what they train
   * with and this phone's settings, each its own page under `#/more/<page>`. A
   * row says the value behind it, and under that what the value alone leaves out,
   * so most visits end here.
   */
  interface Props {
    page: AgoraPage | null;
  }
  let { page }: Props = $props();

  const today = $derived(app.today);
  /** A label and value of more letters than this do not fit one line: the value goes under. */
  const LINE = 31;
  const maxes = $derived(maxesSummary(app.oneRms, today));
  const meets = $derived(meetsLine(app.meets, today));
  const conflicts = $derived((app.status?.conflicts ?? 0) + (app.status?.libraryConflicts ?? 0));
</script>

{#snippet row(to: AgoraPage, icon: IconName, label: string, value: string, detail = '')}
  {@const long = label.length + value.length > LINE}
  {@const under = long ? value : detail}
  <li class="row-link">
    <a href={routeHash({ name: 'more', page: to })}>
      <Tile {icon} />
      <span class="grow">
        <span class="line"
          ><span class="t">{label}</span>{#if value && !long}<span class="v">{value}</span
            >{/if}</span
        >
        {#if under}<span class="s">{under}</span>{/if}
      </span>
      <Icon name="chev" size="sm" />
    </a>
  </li>
{/snippet}

{#if page === 'bodyweight'}
  <Bodyweight />
{:else if page === 'maxes'}
  <Maxes />
{:else if page === 'meets'}
  <Meets />
{:else if page === 'records'}
  <Records />
{:else if page === 'templates'}
  <Templates />
{:else if page === 'library'}
  <Library />
{:else if page === 'settings'}
  <Settings />
{:else if page === 'sync'}
  <Sync />
{:else if page === 'conflicts'}
  <Conflicts />
{:else}
  <NavBar large inscription title="Agora" />

  <ul class="group group-tiled">
    {@render row('sync', 'cloud', 'Sync', syncValue(app.status, app.inSession))}
    {#if conflicts > 0}
      {@render row('conflicts', 'conflict', 'Conflicts', `${conflicts} to settle`)}
    {/if}
  </ul>

  <h2 class="sec">Lifter</h2>
  <ul class="group group-tiled">
    {@render row(
      'bodyweight',
      'scale',
      'Bodyweight',
      bodyweightSummary(app.bodyweights),
      weighedText(app.bodyweights, today),
    )}
    {@render row('maxes', 'target', 'Reference maxes', maxes ? '' : 'None yet', maxes)}
    {@render row('meets', 'podium', 'Meets', meets.value, meets.detail)}
    {@render row('records', 'medal', 'Records', recordsSummary(app.manualRecords))}
  </ul>

  <h2 class="sec">Training</h2>
  <ul class="group group-tiled">
    {@render row('templates', 'list', 'Templates', String(app.templates.length))}
    {@render row('library', 'barbell', 'Exercise library', String(app.library.length))}
  </ul>

  <h2 class="sec">This phone</h2>
  <ul class="group group-tiled">
    {@render row('settings', 'gear', 'Settings', app.prefs.deviceName)}
  </ul>
{/if}

<style>
  /* Two short of the usual gap: on the narrowest phone, what the longest row needs. */
  .group > li.row-link > a {
    gap: 10px;
  }
  .v {
    margin-right: -4px;
  }
  /* Three maxes with their fractions are wider than the narrowest phone: a figure is never cut off. */
  .group .s {
    white-space: normal;
  }
  /* The value shares the label's line, so the one under has the whole width for its figures. */
  .line {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 10px;
  }
  .group :global(.ico-sm) {
    flex: none;
    width: 14px;
    height: 14px;
    color: var(--ink-3);
  }
</style>
