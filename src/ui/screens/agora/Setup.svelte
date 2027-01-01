<script lang="ts">
  import { untrack } from 'svelte';
  import { parseRepo } from '../../../storage/app';
  import StoneSpinner from '../../agora/StoneSpinner.svelte';
  import { app } from '../../app.svelte';
  import Boulder from '../../kit/Boulder.svelte';
  import Button from '../../kit/Button.svelte';
  import NavBar from '../../kit/NavBar.svelte';
  import { openLayer } from '../../layers';

  /**
   * Pointing this phone at the lifter's log repo. At first launch it greets the
   * lifter (`greeting`) with three ways on: set up sync, go without for good, or
   * not now, which asks again at the next launch. Under
   * Agora's Sync page it is only the form, for a first setup, another repo or a
   * new token.
   */
  interface Props {
    greeting?: boolean;
    /** The way back from the form, when the greeting is not what is behind it. */
    back?: { onclick: () => void };
    /** `owner/name` this phone synced with last, to connect to again. */
    known?: string;
    /** Called once connected, or put off with "Not now". */
    onclose: () => void;
  }
  let { greeting = false, back, known = '', onclose }: Props = $props();

  let welcoming = $state(untrack(() => greeting));
  $effect(() => {
    if (greeting && !welcoming) return openLayer(() => (welcoming = true));
  });

  let repo = $state(untrack(() => known));
  let token = $state('');
  let busy = $state(false);
  let problem = $state<{ at: 'repo' | 'token' | 'form'; text: string } | null>(null);

  let form = $state<HTMLFormElement>();

  function refuse(at: 'repo' | 'token' | 'form', text: string): void {
    problem = { at, text };
    if (at !== 'form') form?.querySelector<HTMLInputElement>(`#setup-${at}`)?.focus();
  }

  async function submit(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (busy) return;
    const name = parseRepo(repo);
    if (!name) return refuse('repo', 'Write it as owner/name, or paste its address.');
    if (!token.trim()) return refuse('token', 'Paste the token.');
    busy = true;
    problem = null;
    try {
      const result = await app.connect({ ...name, token: token.trim() });
      if (result.ok) return onclose();
      const at =
        result.reason === 'token'
          ? 'token'
          : result.reason === 'network' || result.reason === 'needs_update'
            ? 'form'
            : 'repo';
      problem = { at, text: result.message };
    } catch (error) {
      problem = { at: 'form', text: error instanceof Error ? error.message : String(error) };
    } finally {
      busy = false;
    }
  }
</script>

{#snippet wrong(at: 'repo' | 'token' | 'form')}
  {#if problem?.at === at}
    <p class="problem" id="setup-{at}-p" role="alert">{problem.text}</p>
  {/if}
{/snippet}

{#if welcoming}
  <div class="welcome">
    <div class="scene glaze">
      <Boulder size="frieze" progress={0.3} label={null} />
    </div>
    <div class="words">
      <h1>Welcome to Sisyphos</h1>
      <p class="lead">
        Your training log. Every set is saved on this phone as you lift, with or without a signal.
      </p>
      <p class="lead">
        Sync also keeps a copy in a private GitHub repository of yours. Without it, a lost phone or
        a deleted app takes your log with it.
      </p>
    </div>
    <div class="ways">
      <Button variant="primary" bench full onclick={() => (welcoming = false)}>Set up sync</Button>
      <Button bench full onclick={app.skipSetup}>Use without sync</Button>
      <div class="later">
        <Button variant="link" onclick={onclose}>Not now</Button>
        <p class="meta">Not now asks again next time. Sync is in Settings.</p>
      </div>
    </div>
  </div>
{:else}
  <NavBar
    title={known ? 'Repository and token' : 'Set up sync'}
    back={greeting ? { onclick: () => (welcoming = true) } : back}
  />

  <form bind:this={form} onsubmit={submit} novalidate>
    {#if known}
      <p class="lead">
        Your sessions are on this phone. With a token for the same repository, sync goes on from
        where it stopped.
      </p>
    {:else}
      <p class="lead">
        A copy of your log goes to a private GitHub repository of yours each time you finish a
        session. It takes a few minutes, once.
      </p>
    {/if}

    <section class="card">
      <h2>1. The repository</h2>
      {#if known}
        <p class="meta">
          The one your log is already in. Another repository starts afresh, and gets a copy of what
          is on this phone.
        </p>
      {:else}
        <p class="meta">On GitHub, make it private and tick “Add a README”.</p>
        <a class="out" href="https://github.com/new" target="_blank" rel="noopener"
          >Create a repository</a
        >
      {/if}
      <div class="field">
        <label for="setup-repo">Owner and name</label>
        <input
          id="setup-repo"
          bind:value={repo}
          placeholder="you/sisyphos-log"
          autocapitalize="off"
          autocomplete="off"
          autocorrect="off"
          spellcheck="false"
          enterkeyhint="next"
          aria-invalid={problem?.at === 'repo'}
          aria-describedby={problem?.at === 'repo' ? 'setup-repo-p' : undefined}
          disabled={busy}
        />
        {@render wrong('repo')}
      </div>
    </section>

    <section class="card">
      <h2>2. A token for it</h2>
      <p class="meta">
        A fine-grained token, for only that repository, with Contents set to “Read and write”.
      </p>
      <a
        class="out"
        href="https://github.com/settings/personal-access-tokens/new"
        target="_blank"
        rel="noopener">Create a token</a
      >
      <div class="field">
        <label for="setup-token">Token</label>
        <input
          id="setup-token"
          bind:value={token}
          type="password"
          placeholder="github_pat_…"
          autocapitalize="off"
          autocomplete="off"
          autocorrect="off"
          spellcheck="false"
          enterkeyhint="go"
          aria-invalid={problem?.at === 'token'}
          aria-describedby={problem?.at === 'token' ? 'setup-token-p' : undefined}
          disabled={busy}
        />
        {@render wrong('token')}
      </div>
      <p class="meta">It stays on this phone and is sent only to GitHub.</p>
    </section>

    <div class="connect">
      {@render wrong('form')}
      <Button type="submit" variant="primary" bench full disabled={busy}>
        {#if busy}<span class="stone"><StoneSpinner size={20} /></span>Checking with GitHub{:else}Connect{/if}
      </Button>
      <a
        class="out"
        href="https://github.com/matheus-ft/sisyphos/blob/master/docs/DATA.md#setup-you-create-the-log-repo"
        target="_blank"
        rel="noopener">The steps in full</a
      >
    </div>
  </form>
{/if}

<style>
  /* One screen, whatever its height: the hill at the top, the two ways at the thumb. */
  .welcome {
    display: flex;
    flex-direction: column;
    min-height: calc(100dvh - var(--safe-bottom) - 24px);
  }
  .scene {
    padding-top: calc(var(--safe-top) + clamp(36px, 60dvh - 365px, 200px));
    border-radius: 0 0 var(--radius-xl) var(--radius-xl);
    overflow: hidden;
  }
  .words {
    flex: 1;
    display: grid;
    align-content: start;
    gap: var(--space-3);
    padding: var(--space-8) var(--space-6) var(--space-6);
    text-align: center;
  }
  h1 {
    font-size: 30px;
  }
  .lead {
    color: var(--ink-2);
    text-wrap: pretty;
  }
  .ways {
    display: grid;
    gap: var(--space-3);
    padding: 0 var(--gutter);
    text-align: center;
  }

  .later {
    display: grid;
    justify-items: center;
    margin-top: calc(-1 * var(--space-2));
  }

  form {
    display: grid;
    gap: var(--space-4);
    padding-top: var(--space-2);
  }
  form > .lead {
    margin: 0 var(--gutter-text);
  }
  .card {
    display: grid;
    gap: var(--space-3);
  }
  .problem {
    font-size: var(--fs-meta);
    line-height: var(--lh-snug);
  }
  input[aria-invalid='true'] {
    box-shadow: inset 0 0 0 var(--stroke-strong) var(--danger);
  }

  .connect {
    display: grid;
    gap: var(--space-2);
    justify-items: center;
    padding: 0 var(--gutter);
  }
  .stone {
    --under: var(--cta);
    display: inline-flex;
  }
  .out {
    display: inline-flex;
    align-items: center;
    justify-self: start;
    min-height: var(--tap);
  }
  .card .out {
    margin-block: calc(-1 * var(--space-2));
  }
  .connect .out {
    justify-self: center;
    padding: 0 var(--space-4);
  }
</style>
