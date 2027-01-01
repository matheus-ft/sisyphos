<script lang="ts">
  import Icon, { type IconName } from './Icon.svelte';

  /** The square a list row leads with: a small painted tile, dark in both modes. */
  interface Props {
    icon: IconName;
  }
  let { icon }: Props = $props();
</script>

<span class="tile"><Icon name={icon} size={19} /></span>

<style>
  .tile {
    display: grid;
    flex: none;
    place-items: center;
    width: 30px;
    height: 30px;
    border-radius: 8px;
    background: var(--tile);
    color: var(--tile-ink);
  }
</style>
