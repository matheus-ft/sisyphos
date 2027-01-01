<script lang="ts">
  /**
   * The Greek key: the tile of --meander-key (an exact 8 × 7 grid, line and
   * ground one unit each) repeated as a mask, so it takes any colour. Only on a
   * `.glaze` panel, and one to a screen: the finish, the share card.
   */
  interface Props {
    /** One grid unit in px. */
    unit?: number;
    /** Any CSS colour; the default is the colour of the surrounding text. */
    color?: string;
  }
  let { unit = 1.5, color }: Props = $props();
</script>

<span class="meander" style:--meander-unit="{unit}px" style:color aria-hidden="true"></span>
