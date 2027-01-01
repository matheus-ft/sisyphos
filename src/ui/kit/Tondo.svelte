<script lang="ts" module>
  import bench from '../art/bench.svg';
  import deadlift from '../art/deadlift.svg';
  import rest from '../art/rest.svg';
  import squat from '../art/squat.svg';

  const FIGURES = { squat, bench, deadlift, rest };
  export type TondoFigure = keyof typeof FIGURES;
</script>

<script lang="ts">
  import { painting } from '../looks.svelte';

  /**
   * The picture at the bottom of a drinking cup, or a round of a painted wall: one figure.
   * Sisyphos at a lift, or at rest against his stone. Decoration: the words
   * beside it say what it is of.
   */
  interface Props {
    figure: TondoFigure;
    /** Across, in px. Under about 40 the figure is a smudge. */
    size: number;
  }
  let { figure, size }: Props = $props();

  const painted = $derived(painting(figure));
</script>

<span class="tondo" class:painted class:scene={figure === 'rest'} style:width="{size}px"
  ><img src={painted ?? FIGURES[figure]} alt="" /></span
>

<style>
  .tondo {
    position: relative;
    display: block;
    flex: none;
    aspect-ratio: 1;
    overflow: hidden;
    border-radius: 50%;
    background: var(--glaze);
  }
  img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }
  /* A landscape: the part with him in it, standing on the round's foot. */
  .scene img {
    inset: auto auto 0 -3%;
    width: 185%;
    height: auto;
  }
  .scene.painted img {
    inset: 0 auto auto -8%;
    width: auto;
    height: 100%;
  }
</style>
