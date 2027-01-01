<script lang="ts">
  import { onMount } from 'svelte';
  import { fly } from 'svelte/transition';
  import { app } from '../app.svelte';
  import { restBell } from '../device';
  import { entryContext } from '../entry';
  import Button from '../kit/Button.svelte';
  import { dragDown } from '../kit/dragdown';
  import Icon from '../kit/Icon.svelte';
  import { durationOf, easeSpring } from '../kit/motion';
  import { live } from '../live.svelte';
  import { nextFigures } from '../rest';
  import { clockText, restFace } from '../restview';
  import Descent from './Descent.svelte';
  import { restNextSet, sessionsBefore } from './flow';
  import { setLabel } from './panel';

  /**
   * The rest, full screen, on the black glaze in both modes: a clock to read
   * from the bar, what comes next, and one button to go on. Past zero it turns
   * to fired terracotta and counts up. The set just saved can be taken back
   * from here for as long as the rest runs. Closed (the button, a drag down,
   * Back), the rest goes on and shows wherever the lifter is.
   *
   * The state is live.svelte.ts's, so the shell can show this over any screen.
   */
  const rest = $derived(live.rest);
  const face = $derived(
    rest && live.target !== null ? restFace(rest.startedAt, live.target, live.now) : null,
  );
  const exerciseOf = (id: string) => app.library.find((e) => e.id === id);
  const name = $derived(
    live.instance ? (exerciseOf(live.instance.exercise_id)?.name ?? live.instance.exercise_id) : '',
  );

  const next = $derived.by(() => {
    const { session } = live;
    const found = rest && session ? restNextSet(session, rest) : null;
    if (!found || !session) return null;
    const { instance, set } = found;
    const exercise = exerciseOf(instance.exercise_id);
    const { load, reps, rpe } = nextFigures(
      found,
      exercise,
      entryContext({
        session,
        instance,
        set,
        exercise,
        sessions: sessionsBefore(app.sessions, session.date),
        oneRms: app.oneRms,
        prefs: app.prefs,
      }),
    );
    const label = setLabel(instance, set).toLowerCase();
    const of = instance.performed.filter((s) => s.is_warmup === set.is_warmup).length;
    // Named only when the rest leads to another exercise.
    const other =
      instance.id === live.instance?.id ? '' : `${exercise?.name ?? instance.exercise_id}, `;
    return { label, line: `Next, ${other}${label} of ${of}`, load, reps, rpe };
  });

  /** The end of the rest is said once, for whoever cannot see the screen turn. */
  const spoken = $derived(face?.over ? 'Rest is over' : '');

  function goOn(): void {
    const { session } = live;
    live.end();
    if (session) app.openSession(session);
  }

  function toggleBell(): void {
    const on = !app.prefs.chime;
    void app.setPrefs({ chime: on });
    // Rung once as it is turned on: that readies the sound, and says what it will be.
    if (on) {
      restBell().prime();
      restBell().play();
    }
  }

  // The finger that saved the set may still be tapping where this has come up.
  const SETTLE_MS = 400;
  let settled = $state(false);
  let panel = $state<HTMLElement | null>(null);
  let drag = $state(0);
  let held = $state(false);

  onMount(() => {
    const before = document.activeElement as HTMLElement | null;
    panel?.focus({ preventScroll: true });
    const timer = setTimeout(() => (settled = true), SETTLE_MS);
    return () => {
      clearTimeout(timer);
      before?.focus?.({ preventScroll: true });
    };
  });
</script>

{#if face}
  <div
    bind:this={panel}
    use:dragDown={{
      ondrag: (px, holding) => {
        drag = px;
        held = holding;
      },
      onclose: () => (live.open = false),
    }}
    class="rest glaze"
    class:over={face.over}
    class:held
    class:settling={!settled}
    role="dialog"
    aria-modal="true"
    aria-label="Rest"
    tabindex="-1"
    style:translate={drag ? `0 ${drag}px` : undefined}
    transition:fly={{
      y: '100%',
      opacity: 1,
      duration: durationOf('--dur-enter'),
      easing: easeSpring,
    }}
  >
    <header>
      <button
        class="icon-btn icon-btn-glass"
        aria-label="Back to the session, the rest goes on"
        onclick={() => (live.open = false)}><Icon name="down" /></button
      >
      <div>
        <h1>{face.over ? 'Rest is over' : 'Rest'}</h1>
        <p>{name}, {clockText(live.target ?? 0)}</p>
      </div>
      <button
        class="icon-btn icon-btn-glass"
        aria-pressed={app.prefs.chime}
        aria-label="Bell at the end of the rest"
        onclick={toggleBell}><Icon name={app.prefs.chime ? 'bell' : 'bellOff'} size={22} /></button
      >
    </header>

    <div class="clock figure-num" class:long={face.long} role="timer" aria-label={face.spoken}>
      {#if face.plus}<span class="plus">+</span>{/if}{face.clock}
    </div>
    <p class="visually-hidden" role="status">{spoken}</p>

    <Descent fraction={face.fraction} over={face.over} />

    <div class="adjust" role="group" aria-label="How long {name} rests">
      <button class="chip" aria-label="15 seconds less" onclick={() => live.adjust(-15)}
        >−15 s</button
      >
      <span>Rest after {name}</span>
      <button class="chip" aria-label="15 seconds more" onclick={() => live.adjust(15)}
        >+15 s</button
      >
    </div>

    <section class="next">
      {#if next}
        <p>{next.line}</p>
        {#if next.load || next.reps}
          <p class="figures figure-num">
            {next.load}{#if next.load && next.reps}<span class="times">×</span>{/if}{next.reps}
          </p>
        {/if}
        {#if next.rpe}<p>at RPE {next.rpe}</p>{/if}
      {:else}
        <p class="figures last">That was the last set</p>
      {/if}
    </section>

    <footer>
      <Button variant="primary" bench full onclick={goOn}
        >{next ? `Start ${next.label}` : 'Back to the session'}</Button
      >
      <div class="saved">
        {#if live.rested}
          {@const saved = live.rested}
          <Icon name="check" size={18} stroke={2.6} />
          <span
            >{saved.message}{#if saved.strong}, <b class="tabular">{saved.strong}</b>{/if}</span
          >
          <button onclick={saved.undo}>Undo</button>
        {/if}
      </div>
    </footer>
  </div>
{/if}

<style>
  .rest {
    position: fixed;
    inset: 0;
    z-index: var(--z-takeover);
    display: flex;
    flex-direction: column;
    max-width: 40rem;
    margin: 0 auto;
    padding: var(--safe-top) 0 calc(var(--safe-bottom) * 0.7);
    overflow: hidden;
    background: var(--rest-ground);
    color-scheme: dark;
    outline: none;
    touch-action: none;
    transition:
      translate var(--dur-base) var(--ease-spring),
      background-color var(--dur-settle);
    --on-figure: var(--rest-ground);
  }
  .held {
    transition: none;
  }
  .settling {
    pointer-events: none;
  }

  /* Time is up: the glaze turns to fired clay, the figures to glaze. */
  .over {
    background: var(--rest-over);
    animation: breathe var(--dur-pulse) var(--ease-in-out) infinite alternate;
    --figure: #1b0f09;
    --on-figure: var(--rest-over);
    --paint-hill: var(--figure);
    --paint-stone: var(--figure);
    --paint-man: var(--figure);
    --ink-2: #f6dccd;
    --accent: #ffe4d4;
    --success: #ffe4d4;
    --glass: rgb(27 15 9 / 0.28);
    --fill: rgb(27 15 9 / 0.24);
    --cta: #f7ebdf;
    --cta-press: #ffffff;
    --cta-ink: #1b0f09;
  }
  @keyframes breathe {
    to {
      background-color: var(--rest-over-2);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .over {
      animation: none;
    }
  }

  header {
    display: grid;
    grid-template-columns: var(--tap) 1fr var(--tap);
    align-items: center;
    min-height: var(--bar-h);
    padding: 0 var(--gutter);
    text-align: center;
  }
  h1 {
    font-size: var(--fs-body);
    font-weight: var(--fw-strong);
    line-height: 1.25;
  }
  header p {
    font-size: var(--fs-foot);
    line-height: 1.25;
    color: var(--ink-2);
  }

  .clock {
    margin: auto 0 0;
    font-size: min(var(--fs-rest), 21dvh);
    font-weight: 700;
    letter-spacing: -0.015em;
    text-align: center;
  }
  .long {
    font-size: min(29vw, 18dvh);
  }
  .plus {
    font-size: 0.6em;
    vertical-align: 0.18em;
  }

  .rest > :global(svg) {
    flex: none;
    margin-top: -6px;
  }

  .adjust {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    padding: var(--space-3) var(--gutter) 0;
    font-size: 14px;
    line-height: 1.3;
    text-align: center;
    color: var(--ink-2);
  }

  .next {
    margin: auto 0;
    padding: var(--space-3) var(--gutter);
    text-align: center;
    color: var(--ink-2);
  }
  .figures {
    font-size: 44px;
    font-weight: 700;
    line-height: 1.2;
    color: var(--ink);
  }
  .times {
    margin: 0 0.18em;
    font-weight: var(--fw-text);
  }
  .last {
    font: var(--fw-display) var(--fs-title) / 1.3 var(--font-num);
  }

  footer {
    padding: 0 var(--gutter);
  }
  .saved {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-height: 48px;
    padding: 0 var(--space-2);
    font-size: var(--fs-meta);
    line-height: 1.25;
    color: var(--ink-2);
  }
  .saved > :global(.ico) {
    color: var(--success);
  }
  .saved span {
    flex: 1;
  }
  .saved b {
    color: var(--ink);
    white-space: nowrap;
  }
  .saved button {
    padding: 0 var(--space-2);
    font-weight: var(--fw-strong);
    color: var(--accent);
  }
</style>
