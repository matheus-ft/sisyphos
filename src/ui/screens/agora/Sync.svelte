<script lang="ts">
  import { maskToken } from '../../../storage/app';
  import ExportRow from '../../agora/ExportRow.svelte';
  import StoneSpinner from '../../agora/StoneSpinner.svelte';
  import { app } from '../../app.svelte';
  import Button from '../../kit/Button.svelte';
  import Icon from '../../kit/Icon.svelte';
  import NavBar from '../../kit/NavBar.svelte';
  import { openLayer } from '../../layers';
  import { confirmDialog, showToast } from '../../overlays.svelte';
  import { syncState } from '../../status';
  import Setup from './Setup.svelte';

  /**
   * Whether this phone's log is also in the log repo, syncing now, and the repo
   * and token it syncs with, which can be changed or taken off the phone. A
   * phone with none gets the setup form here.
   */

  const TOKENS = 'https://github.com/settings/personal-access-tokens';

  let repo = $state('');
  let token = $state('');
  /** The settings are read: until then the setup form would not know the last repo. */
  let read = $state(false);
  let syncing = $state(false);
  let changing = $state(false);

  const status = $derived(app.status);
  const now = $derived(status ? syncState(status, app.inSession) : null);
  const notSetUp = $derived(status?.status === 'not_set_up');
  const busy = $derived(syncing || status?.status === 'syncing');
  /** What gets a stopped sync going, where syncing again cannot. */
  const fix = $derived(
    status?.status === 'needs_token'
      ? 'Paste a new token'
      : status?.status === 'repo_problem'
        ? 'Change repository or token'
        : null,
  );

  const leave = () => app.back({ name: 'more', page: null });

  $effect(() => {
    // Reread when the status changes: a setup just finished changes both.
    void app.status;
    void settings();
  });
  $effect(() => {
    if (changing) return openLayer(() => (changing = false));
  });

  async function settings(): Promise<void> {
    const storage = app.storage;
    if (!storage) return;
    const saved = await storage.store.settings();
    repo = saved.owner ? `${saved.owner}/${saved.repo}` : '';
    token = maskToken(saved.token);
    read = true;
  }

  async function syncNow(): Promise<void> {
    if (!app.storage) return;
    syncing = true;
    try {
      await app.storage.scheduler.trigger('manual');
    } finally {
      syncing = false;
    }
    await app.load();
  }

  async function removeToken(): Promise<void> {
    const waiting = status?.exposure.unsyncedDocuments ?? 0;
    const ok = await confirmDialog({
      title: 'Remove the token?',
      body: `Sync stops, and your sessions stay on this phone.${
        waiting > 0
          ? ` ${waiting} ${waiting === 1 ? 'change has' : 'changes have'} not been synced yet.`
          : ''
      } The token itself still works until you revoke it on GitHub.`,
      confirmLabel: 'Remove token',
      cancelLabel: 'Keep it',
      danger: true,
    });
    if (!ok) return;
    if (await app.disconnect()) showToast({ message: 'Token removed from this phone' });
  }
</script>

{#snippet tokens(label: string)}
  <ul class="group apart">
    <li class="row-link">
      <a href={TOKENS} target="_blank" rel="noopener">
        <span class="grow act">{label}</span>
        <span class="act"><Icon name="link" size={18} /></span>
      </a>
    </li>
  </ul>
{/snippet}

{#if !read || !now}
  <NavBar title="Sync" back={{ onclick: leave }} />
{:else if notSetUp || changing}
  <Setup
    known={repo}
    back={{ onclick: changing ? () => (changing = false) : leave }}
    onclose={() => (changing = false)}
  />
  {#if notSetUp && repo}
    {@render tokens('Revoke the old token on GitHub')}
  {/if}
{:else}
  <NavBar title="Sync" back={{ onclick: leave }} />

  <section class="card state" aria-labelledby="sync-state">
    <span class="mark {now.tone}">
      {#if busy}
        <StoneSpinner size={30} />
      {:else}
        <Icon
          name={now.tone === 'safe' ? 'check' : now.tone === 'alarm' ? 'warn' : 'cloud'}
          size={28}
        />
      {/if}
    </span>
    <div role="status">
      <h2 id="sync-state">{now.title}</h2>
      <p class="meta">{now.detail}</p>
    </div>
    {#if fix}
      <Button variant="primary" bench full onclick={() => (changing = true)}>{fix}</Button>
    {:else}
      <Button variant="primary" bench full disabled={busy} onclick={syncNow}>Sync now</Button>
    {/if}
  </section>

  <h2 class="sec">Repository</h2>
  <ul class="group">
    <li>
      <span class="grow">Name</span>
      <span class="v wraps">{repo}</span>
    </li>
    <li>
      <span class="grow">Token</span>
      <span class="v">{token}</span>
    </li>
    <li class="row-link">
      <button onclick={() => (changing = true)}>
        <span class="grow act">Change repository or token</span>
      </button>
    </li>
  </ul>
  <p class="group-foot">
    Your log on GitHub is the archive, and this phone holds a copy. On a new phone, the same
    repository brings everything back.
  </p>

  <ul class="group apart">
    <li class="row-link">
      <button onclick={removeToken}>
        <span class="grow destroy">Remove the token from this phone</span>
      </button>
    </li>
  </ul>
  <p class="group-foot">
    Your sessions stay on this phone. The token itself works until you revoke it on GitHub.
  </p>
  {@render tokens('Your tokens on GitHub')}

  {#if status?.unreadable.length}
    <h2 class="sec">Files sync skips</h2>
    <ul class="group">
      {#each status.unreadable as path (path)}<li class="path">{path}</li>{/each}
    </ul>
    <p class="group-foot">
      The app cannot read these files in your repository, so sync leaves them as they are. Fix or
      remove them on GitHub.
    </p>
  {/if}
{/if}

{#if read && !changing}
  <h2 class="sec">Export</h2>
  <ul class="group">
    <ExportRow />
  </ul>
  <p class="group-foot">Spreadsheets of your log. They go only where you send them.</p>
{/if}

<style>
  .state {
    display: grid;
    justify-items: center;
    gap: var(--space-4);
    margin-top: var(--space-2);
    padding: var(--space-6) var(--space-4) var(--space-4);
    text-align: center;
  }
  .state .meta {
    margin-top: var(--space-1);
    text-wrap: balance;
  }
  .mark {
    display: grid;
    place-items: center;
    width: 60px;
    height: 60px;
    border-radius: 50%;
  }
  .safe {
    background: var(--success-wash);
    color: var(--success);
  }
  .waiting {
    --under: var(--raised);
    background: var(--fill);
    color: var(--ink-2);
  }
  .alarm {
    background: var(--warning-wash);
    color: var(--warning);
  }

  .wraps {
    overflow-wrap: anywhere;
    white-space: normal;
    text-align: right;
  }
  .apart {
    margin-top: var(--space-6);
  }
  .path {
    overflow-wrap: anywhere;
    font-size: var(--fs-meta);
  }
</style>
