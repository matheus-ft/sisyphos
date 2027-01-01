<script lang="ts">
  import type { Snippet } from 'svelte';
  import { fade } from 'svelte/transition';
  import { durationOf, easeSpring } from './motion';

  /**
   * An alert, in the middle of the screen: a question for a title, what happens
   * in the body, then the ways to go on. Two short ones sit side by side, the
   * safe one at the left; more, or longer ones, stack with the way back last.
   * One that destroys something is red and names it ("Delete session"); the way
   * back says what stays ("Keep it"). Focus stays inside, and Back goes back.
   *
   * Shown through `confirmDialog`, `chooseDialog` and `promptDialog` in
   * overlays.svelte.ts, which the shell's DialogHost renders.
   */
  interface Props {
    title: string;
    body?: string;
    options: { value: string; label: string; danger?: boolean }[];
    cancelLabel: string;
    onchoose: (value: string) => void;
    oncancel: () => void;
    /** Shown between the body and the buttons: a field, for a prompt. */
    children?: Snippet;
  }
  let { title, body, options, cancelLabel, onchoose, oncancel, children }: Props = $props();

  const id = $props.id();
  let box = $state<HTMLElement | null>(null);
  /** Two buttons fit a line while their words do. */
  const stacked = $derived(
    options.length > 1 || options[0].label.length > 13 || cancelLabel.length > 13,
  );

  $effect(() => {
    if (!box) return;
    // A field takes the focus to be typed in; otherwise the safe choice does.
    const field = box.querySelector<HTMLElement>('input');
    (field ?? box.querySelector<HTMLElement>('[data-cancel]') ?? box).focus();
  });

  function keydown(event: KeyboardEvent): void {
    if (event.key !== 'Tab' || !box) return;
    const items = [...box.querySelectorAll<HTMLElement>('button, input')];
    const [first, last] = [items[0], items[items.length - 1]];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function submit(event: SubmitEvent): void {
    event.preventDefault();
    onchoose(options[0].value);
  }

  function pop(_: Element, { duration }: { duration: number }) {
    return {
      duration,
      easing: easeSpring,
      css: (t: number) => `opacity: ${t}; scale: ${1.12 - 0.12 * t}`,
    };
  }
</script>

<svelte:window onkeydown={keydown} />

<!-- Beside the dialog and not around it: glass inside something fading has nothing to blur. -->
<div class="scrim" transition:fade={{ duration: durationOf('--dur-fast') }}></div>
<div class="middle">
  <div
    bind:this={box}
    class="dialog glass"
    role="alertdialog"
    aria-modal="true"
    aria-labelledby="{id}-title"
    aria-describedby={body ? `${id}-body` : undefined}
    tabindex="-1"
    in:pop={{ duration: durationOf('--dur-base') }}
    out:fade={{ duration: durationOf('--dur-fast') }}
  >
    <form onsubmit={submit}>
      <h2 id="{id}-title">{title}</h2>
      {#if body}<p id="{id}-body">{body}</p>{/if}
      {#if children}<div class="extra">{@render children()}</div>{/if}
      <div class="acts" class:stacked>
        {#each options as option, i (option.value)}
          <button
            type={i === 0 ? 'submit' : 'button'}
            class="act"
            class:main={i === 0 && !option.danger}
            class:danger={option.danger}
            onclick={i === 0 ? undefined : () => onchoose(option.value)}>{option.label}</button
          >
        {/each}
        <button type="button" class="act cancel" data-cancel onclick={oncancel}
          >{cancelLabel}</button
        >
      </div>
    </form>
  </div>
</div>

<style>
  .scrim,
  .middle {
    position: fixed;
    inset: 0 0 var(--keyboard, 0px);
    z-index: var(--z-dialog);
    touch-action: none; /* nothing beneath scrolls */
  }
  .scrim {
    background: light-dark(
      rgb(23 17 13 / 0.18),
      rgb(0 0 0 / 0.46)
    ); /* light: the glass is grey over a dark one */
  }
  .middle {
    display: grid;
    place-items: center;
    padding: var(--space-6);
  }

  .dialog {
    width: min(100%, 320px);
    padding: 22px 16px 16px;
    border-radius: 32px;
    outline: none;
  }

  h2 {
    padding-inline: 6px;
    font-size: var(--fs-body);
    line-height: 1.3;
  }
  p {
    margin-top: 6px;
    padding-inline: 6px;
    font-size: var(--fs-meta);
    line-height: 1.38;
    color: var(--ink-2);
  }
  .extra {
    margin-top: var(--space-4);
  }

  .acts {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
    margin-top: 20px;
  }
  .act {
    min-height: 50px;
    padding: 8px 12px;
    border-radius: var(--radius-pill);
    background: var(--fill);
    font-weight: var(--fw-strong);
    line-height: 1.2;
    transition: background-color var(--dur-press);
  }
  .act:active {
    background: var(--fill-strong);
  }
  .main {
    background: var(--cta);
    color: var(--cta-ink);
  }
  .main:active {
    background: var(--cta-press);
  }
  .danger {
    color: var(--danger);
  }
  /* Side by side, the way back is at the left, away from the thumb that asked. */
  .cancel {
    order: -1;
  }
  .stacked {
    grid-template-columns: 1fr;
  }
  .stacked .cancel {
    order: 1;
    margin-top: 6px;
  }
</style>
