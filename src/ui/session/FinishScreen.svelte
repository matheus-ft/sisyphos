<script lang="ts">
  import { onMount } from 'svelte';
  import { doneSets } from '../../metrics/workload';
  import type { Session } from '../../model';
  import { app } from '../app.svelte';
  import Boulder from '../kit/Boulder.svelte';
  import Button from '../kit/Button.svelte';
  import { dock } from '../kit/dock';
  import Icon from '../kit/Icon.svelte';
  import Laurel from '../kit/Laurel.svelte';
  import { painting } from '../looks.svelte';
  import { promptDialog, showToast } from '../overlays.svelte';
  import { askedOf, stressOf, stressText } from '../ponos';
  import {
    cardContent,
    defaultTemplateName,
    renderShareCard,
    shareFileName,
    shareImage,
    summarise,
  } from '../sharecard';
  import { sessionName } from '../train';
  import { recordSetIds } from './cards';
  import ConflictRow from './ConflictRow.svelte';
  import ShareSheet from './ShareSheet.svelte';

  /**
   * The session just finished: the boulder at the top, what the session came
   * to, each exercise's best set. Done leaves for Train; a session finished too
   * soon goes on from here.
   */
  interface Props {
    session: Session;
  }
  let { session }: Props = $props();

  const records = $derived(recordSetIds(session, app.current, app.library, app.manualRecords));
  const summary = $derived(summarise(session, app.library, records));

  const stress = $derived(stressOf(doneSets([session], app.library)));
  const asked = $derived.by(() => {
    const sets = askedOf(session, app);
    return sets && stressOf(sets);
  });

  /**
   * The share card, drawn ahead: the share sheet opens only inside the tap that
   * asks for it, so its image has to be ready. Not before the screen is up,
   * though, which drawing it would hold back.
   */
  let card: Promise<Blob> | null = null;
  let blob = $state.raw<Blob | null>(null);
  let sheet = $state(false);
  const draw = () =>
    (card ??= renderShareCard(cardContent(session, summary), painting('summit', false)));

  onMount(() => {
    const timer = setTimeout(() => void draw().catch(() => (card = null)), 600);
    return () => clearTimeout(timer);
  });

  async function share(): Promise<void> {
    let image: Blob;
    try {
      image = await draw();
    } catch {
      card = null;
      showToast({ message: 'The card could not be drawn' });
      return;
    }
    const outcome = await shareImage(image, shareFileName(session.date), 'Sisyphos');
    if (outcome === 'unsupported') {
      blob = image;
      sheet = true;
    }
  }

  async function saveTemplate(): Promise<void> {
    const name = await promptDialog({
      title: 'Save as a template',
      label: 'Name',
      value: defaultTemplateName(session),
      confirmLabel: 'Save template',
    });
    if (name) await app.saveAsTemplate(name);
  }
</script>

<div class="scene glaze" class:painted={painting('summit')}>
  {#if painting('summit')}
    <img src={painting('summit')} alt="The boulder at the top of the hill" />
  {:else}
    <Boulder size="hero" arrived label="The boulder at the top of the hill" />
  {/if}
</div>

<h1 class="inscription">The boulder is at the top.</h1>
<p class="meta what">{sessionName(session, app.library)}</p>

<dl class="card stats" style:--n={summary.stats.length}>
  {#each summary.stats as stat (stat.label)}
    <div>
      <dd class="figure-num">
        {#if stat.laurel}<Laurel size={20} />{/if}{stat.value}
      </dd>
      <dt>{stat.label}</dt>
    </div>
  {/each}
  {#if stress > 0}
    <!-- On a line of its own: with a record there are four figures over it already. -->
    <div class="cost">
      <dd class="figure-num">{stressText(stress)}</dd>
      <dt>stress{asked ? `, ${stressText(asked)} asked for` : ''}</dt>
    </div>
  {/if}
</dl>

<ConflictRow />

{#if summary.rows.length}
  <h2 class="sec">Best sets</h2>
  <ul class="group">
    {#each summary.rows as row (row.exercise_id)}
      <li>
        <span class="grow">{row.name}</span>
        <span class="set tabular"
          >{#if row.record}<Laurel label="Record" />{/if}{row.figures}{#if row.rpe}
            <span class="rpe">@ {row.rpe}</span>{/if}</span
        >
      </li>
    {/each}
  </ul>
{/if}

<ul class="group acts">
  <li class="row-link">
    <button onclick={share}
      ><span class="act"><Icon name="share" size={22} /></span><span class="grow">Share</span
      ></button
    >
  </li>
  <li class="row-link">
    <button onclick={saveTemplate}
      ><span class="act"><Icon name="list" size={22} /></span><span class="grow"
        >Save as a template</span
      ></button
    >
  </li>
  <li class="row-link">
    <button onclick={app.reopenSession}
      ><span class="act"><Icon name="undo" size={22} /></span><span class="grow"
        >Not finished, go back to it</span
      ></button
    >
  </li>
</ul>

<p class="meta wit">One must imagine Sisyphos happy.<cite>Camus</cite></p>

<div class="bottom" use:dock>
  <Button variant="primary" bench full onclick={app.closeFinish}>Done</Button>
</div>

<ShareSheet
  open={sheet}
  {blob}
  fileName={shareFileName(session.date)}
  onclose={() => (sheet = false)}
/>

<style>
  .scene {
    padding-top: calc(var(--safe-top) + 26px);
    border-radius: 0 0 var(--radius-xl) var(--radius-xl);
    overflow: hidden;
  }
  /* A painting goes up behind the phone's clock. */
  .painted {
    padding-top: 0;
  }
  .painted img {
    display: block;
    width: 100%;
    height: calc(var(--safe-top) + 262px);
    object-fit: cover;
    object-position: 50% 88%;
  }

  h1 {
    max-width: 330px;
    margin: var(--space-6) auto 0;
    font-size: 30px;
    text-align: center;
  }
  .what {
    margin-top: var(--space-1);
    text-align: center;
  }

  .stats {
    display: grid;
    grid-template-columns: repeat(var(--n), 1fr);
    margin-block: var(--space-5) 0;
    padding: var(--space-4) var(--space-2);
    text-align: center;
  }
  .stats div + div {
    border-left: var(--hairline) solid var(--line);
  }
  .stats .cost {
    display: flex;
    grid-column: 1 / -1;
    align-items: baseline;
    justify-content: center;
    gap: 6px;
    margin: var(--space-4) var(--space-2) 0;
    padding-top: var(--space-3);
    border-top: var(--hairline) solid var(--line);
    border-left: 0;
  }
  dd {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: var(--space-1);
    margin: 0;
    font-size: 30px;
  }
  dt {
    margin-top: 4px;
    font-size: var(--fs-foot);
    color: var(--ink-2);
  }

  .set {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    white-space: nowrap;
  }
  .rpe {
    color: var(--ink-2);
  }

  .acts {
    margin-top: var(--space-6);
  }

  .wit {
    margin: var(--space-6) var(--gutter-text) 0;
    text-align: center;
  }
  cite {
    display: block;
    font-size: var(--fs-foot);
    font-style: normal;
  }

  .bottom {
    position: fixed;
    right: 0;
    bottom: 0;
    left: 0;
    z-index: var(--z-tabbar);
    max-width: 40rem;
    margin: 0 auto;
    padding: 24px var(--gutter) max(calc(var(--safe-bottom) + 2px), 16px);
    background: linear-gradient(transparent, var(--ground) 24px);
  }
</style>
