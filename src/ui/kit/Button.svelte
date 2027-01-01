<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { HTMLButtonAttributes } from 'svelte/elements';

  /**
   * The app's buttons, pills all. `primary` is filled with the tint: one per
   * screen, what the screen is for. `quiet` is a grey fill, `danger` is red and
   * names what it destroys, `link` is tinted words with no shape.
   */
  interface Props extends HTMLButtonAttributes {
    variant?: 'primary' | 'quiet' | 'danger' | 'link';
    /** Taller: for what is pressed with a sweaty thumb mid-session. */
    bench?: boolean;
    /** Takes the full width of its container. */
    full?: boolean;
    /** Makes it a link to this address (a hash route) instead of a button. */
    href?: string;
    children: Snippet;
  }
  let {
    variant = 'quiet',
    bench = false,
    full = false,
    href,
    children,
    class: extra,
    type = 'button',
    ...rest
  }: Props = $props();

  const classes = $derived([
    variant === 'link' ? 'button-link' : ['button', `button-${variant}`],
    { 'button-bench': bench, full },
    extra,
  ]);
</script>

{#if href}
  <a {href} class={classes} aria-label={rest['aria-label']}>{@render children()}</a>
{:else}
  <button {type} class={classes} {...rest}>{@render children()}</button>
{/if}

<style>
  .full {
    width: 100%;
  }

  .button-link {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
</style>
