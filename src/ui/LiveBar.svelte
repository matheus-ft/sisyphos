<script lang="ts">
  import { app } from './app.svelte';
  import { formatMinutes, sessionMinutes } from './format';
  import { live } from './live.svelte';
  import { climb } from './session/flow';
  import { setLabel } from './session/panel';

  /**
   * The session under way, over the tabs wherever the lifter goes: what comes
   * next, and the rest as it counts. A tap goes back to it. The ring fills with
   * the rest, or without one with the session's sets.
   */
  const session = $derived(app.running);
  const progress = $derived(session ? climb(session, app.sessions) : null);
  const next = $derived(live.next);
  const name = $derived(
    next
      ? (app.library.find((e) => e.id === next.instance.exercise_id)?.name ??
          next.instance.exercise_id)
      : 'Session under way',
  );
  const line = $derived.by(() => {
    if (!next) return progress ? `${progress.done} of ${progress.of} sets` : '';
    const kind = next.instance.performed.filter((s) => s.is_warmup === next.set.is_warmup);
    return `${setLabel(next.instance, next.set)} of ${kind.length}`;
  });
  const minutes = $derived(session ? sessionMinutes(session, live.now) : null);
  const fraction = $derived(live.reading?.fraction ?? progress?.fraction ?? 0);
</script>

{#if session}
  <button
    class="live glass"
    class:over={live.reading?.over}
    aria-label="Back to the session. {name}, {line}{live.reading
      ? `, rest ${live.reading.text}`
      : ''}"
    onclick={() => app.openSession(session)}
  >
    <svg viewBox="0 0 40 40" aria-hidden="true">
      <circle class="track" cx="20" cy="20" r="17" />
      <circle
        class="arc"
        cx="20"
        cy="20"
        r="17"
        pathLength="1"
        style:stroke-dashoffset={1 - fraction}
      />
    </svg>
    <span class="words"><b>{name}</b><small>{line}</small></span>
    <span class="time figure-num"
      >{live.reading?.text ?? (minutes === null ? '' : formatMinutes(minutes))}</span
    >
  </button>
{/if}

<style>
  .live {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    width: 100%;
    min-height: 56px;
    padding: 0 20px 0 8px;
    border-radius: var(--radius-pill);
    text-align: left;
    view-transition-name: live;
    transition: scale var(--dur-press) var(--ease-out);
  }
  .live:active {
    scale: 0.98;
  }
  .over {
    color-scheme: dark;
    --glass: color-mix(in srgb, var(--rest-over-2) var(--glass-tint-deep), transparent);
    --ink: #ffffff;
    --ink-2: #ffffff;
    --accent: #f7ebdf;
  }

  svg {
    flex: none;
    width: 40px;
    height: 40px;
    rotate: -90deg;
  }
  circle {
    fill: none;
    stroke-width: 4;
  }
  .track {
    stroke: var(--fill-strong);
  }
  .arc {
    stroke: var(--accent);
    stroke-linecap: round;
    stroke-dasharray: 1;
    transition: stroke-dashoffset 1s linear;
  }

  .words {
    flex: 1;
    min-width: 0;
    line-height: 1.25;
  }
  b,
  small {
    display: block;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  b {
    font-size: var(--fs-meta);
    font-weight: var(--fw-strong);
  }
  small {
    font-size: var(--fs-foot);
    color: var(--ink-2);
  }
  .time {
    font-size: 24px;
  }
</style>
