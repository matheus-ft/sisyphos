<script lang="ts">
  import { onMount } from 'svelte';
  import { app } from './ui/app.svelte';
  import ConflictNotice from './ui/ConflictNotice.svelte';
  import { noticeShown } from './ui/conflicts';
  import { watchKeyboard } from './ui/keyboard';
  import Banner from './ui/kit/Banner.svelte';
  import Boulder from './ui/kit/Boulder.svelte';
  import DialogHost from './ui/kit/DialogHost.svelte';
  import { dock } from './ui/kit/dock';
  import MenuHost from './ui/kit/MenuHost.svelte';
  import TabBar from './ui/kit/TabBar.svelte';
  import ToastHost from './ui/kit/ToastHost.svelte';
  import { closeTopLayer } from './ui/layers';
  import { live } from './ui/live.svelte';
  import LiveBar from './ui/LiveBar.svelte';
  import { isRoot, routeHash } from './ui/route';
  import SaveNotice from './ui/SaveNotice.svelte';
  import Agora from './ui/screens/Agora.svelte';
  import Setup from './ui/screens/agora/Setup.svelte';
  import ExerciseHistory from './ui/screens/ExerciseHistory.svelte';
  import History from './ui/screens/History.svelte';
  import NewExercise from './ui/screens/NewExercise.svelte';
  import Program from './ui/screens/Program.svelte';
  import Progress from './ui/screens/Progress.svelte';
  import Template from './ui/screens/Template.svelte';
  import Train from './ui/screens/Train.svelte';
  import FinishScreen from './ui/session/FinishScreen.svelte';
  import RestTakeover from './ui/session/RestTakeover.svelte';
  import SessionView from './ui/session/SessionView.svelte';
  import { bannerOf } from './ui/status';
  import { showUpdateNotice } from './ui/update';
  import { update } from './ui/update.svelte';

  /**
   * The shell: the screen the route names, what is docked at its foot (notices,
   * the session under way, the tabs) and what shows over every screen (the
   * rest, a new exercise, toasts, menus, dialogs). State and actions live in
   * ui/app.svelte.ts, and the session being lifted in ui/live.svelte.ts.
   */

  onMount(() => {
    update.start(() => app.inSession);
    const keyboard = watchKeyboard();
    const boot = app.boot();
    return () => {
      keyboard();
      boot();
    };
  });
  live.watch();

  const route = $derived(app.route);
  /** A session is a focused mode, with its own way out: the tabs step aside. */
  const focused = $derived(route.name === 'session' || route.name === 'finish');
  const takeover = $derived(app.showSetup);
  const docked = $derived(!focused && !takeover && app.ready);
  const banner = $derived(app.status ? bannerOf(app.status, app.inSession) : null);
  /** On the page its action leads to, the banner would only repeat that page's own news. */
  const bannerHome = $derived(
    route.name === 'more' && banner !== null && route.page === (banner.action?.to ?? 'sync'),
  );
  /** A tab's first screen, or a page of More: those with room for every kind of news. Conflicts are on all. */
  const listed = $derived(isRoot(route) || route.name === 'more');
  const updated = $derived(
    showUpdateNotice({ waiting: update.waiting, inSession: app.inSession, takeover }),
  );
  const conflicts = $derived((app.status?.conflicts ?? 0) + (app.status?.libraryConflicts ?? 0));
  const exercise = $derived(
    route.name === 'exercise' ? app.library.find((e) => e.id === route.id) : undefined,
  );
  /** Train's own card says the same. */
  const underWay = $derived(app.running !== null && route.name !== 'train');
</script>

<svelte:window onkeydown={(event) => event.key === 'Escape' && closeTopLayer()} />

<div class="status" aria-hidden="true"></div>

<main>
  {#if !app.ready}
    <div class="boot">
      {#if app.failure}
        <button class="button button-quiet" onclick={() => location.reload()}>Open again</button>
      {:else}
        <div class="glaze opening"><Boulder size="frieze" progress={0} label="Opening" /></div>
      {/if}
    </div>
  {:else if app.showSetup}
    <Setup greeting onclose={() => (app.showSetup = false)} />
  {:else if route.name === 'session' && app.session}
    <SessionView session={app.session} />
  {:else if route.name === 'finish' && app.session}
    <FinishScreen session={app.session} />
  {:else if route.name === 'template' && app.template}
    <Template template={app.template} />
  {:else if route.name === 'program'}
    <Program name={route.id} />
  {:else if route.name === 'exercise' && exercise}
    <ExerciseHistory {exercise} />
  {:else if route.name === 'history'}
    <History />
  {:else if route.name === 'progress'}
    <Progress view={route.view} exercise={route.exercise} />
  {:else if route.name === 'more'}
    <Agora page={route.page} />
  {:else if route.name === 'train'}
    <Train />
  {/if}
</main>

{#if docked}
  <div class="foot" use:dock>
    {#if banner && !bannerHome && (listed || banner.kind === 'conflict')}
      <Banner
        kind={banner.kind}
        text={banner.text}
        action={banner.action
          ? {
              label: banner.action.label,
              href: routeHash({ name: 'more', page: banner.action.to }),
            }
          : undefined}
      />
    {/if}
    {#if updated && listed}
      <Banner
        kind="info"
        text="A new version is ready"
        action={{ label: 'Reload', onclick: update.reload }}
      />
    {/if}
    {#if underWay}<LiveBar />{/if}
    <TabBar current={app.inTab} {conflicts} ontab={app.tab} />
  </div>
{/if}

{#if live.open && live.rest}<RestTakeover />{/if}
<NewExercise />

{#if app.ready && noticeShown( { requested: app.conflictNotice, count: conflicts, inSession: app.inSession, finishing: route.name === 'finish', takeover } )}
  <ConflictNotice
    count={conflicts}
    onreview={() => {
      app.conflictNotice = false;
      app.go({ name: 'more', page: 'conflicts' });
    }}
    onlater={() => (app.conflictNotice = false)}
  />
{/if}

<ToastHost />
<MenuHost />
<DialogHost />
<SaveNotice />

<style>
  /*
   * Behind the phone's own clock and battery, over everything. A phone that lays
   * the page under them (an app added to the home screen before the status bar's
   * style changed in index.html) writes them in white, so by day the strip is dark too.
   */
  .status {
    position: fixed;
    inset: 0 0 auto;
    z-index: var(--z-status);
    height: var(--safe-top);
    background: var(--status);
    pointer-events: none;
    view-transition-name: status;
  }

  main {
    max-width: 40rem;
    min-height: 100dvh;
    margin: 0 auto;
    /* Clear of whatever is docked over the foot of the page. */
    padding-bottom: calc(var(--dock, var(--safe-bottom)) + 24px);
  }

  .foot {
    position: fixed;
    right: 0;
    bottom: 0;
    left: 0;
    z-index: var(--z-tabbar);
    display: grid;
    gap: 8px;
    max-width: 27rem;
    margin: 0 auto;
    padding: 0 21px var(--tabbar-gap);
    pointer-events: none;
  }
  .foot > :global(*) {
    pointer-events: auto;
  }
  /* Between and below the panes the page shows only in slivers: it softens there,
     so that no half line of text is left to read, and keeps its colour for the
     glass. */
  .foot::before {
    content: '';
    position: absolute;
    z-index: -1;
    inset: 0 calc(50% - 50vw);
    background: linear-gradient(to top, var(--ground), transparent 48px);
    -webkit-backdrop-filter: blur(8px);
    backdrop-filter: blur(8px);
    -webkit-mask: linear-gradient(transparent, #000 48px);
    mask: linear-gradient(transparent, #000 48px);
  }
  @media (prefers-reduced-transparency: reduce), (prefers-contrast: more) {
    .foot::before {
      background: var(--ground);
      -webkit-backdrop-filter: none;
      backdrop-filter: none;
    }
  }

  /* A launch that opens fast shows only the ground; a slow one, after a beat, the hill. */
  .boot {
    display: grid;
    place-content: center;
    min-height: 100dvh;
    animation: boot-in var(--dur-base) var(--ease-out) 300ms both;
  }
  .opening {
    width: 220px;
    padding-top: 28px;
    overflow: hidden;
    border-radius: var(--radius-lg);
  }
  @keyframes boot-in {
    from {
      opacity: 0;
    }
  }
</style>
