<script lang="ts">
  import { app } from '../app.svelte';
  import NavBar from '../kit/NavBar.svelte';
  import Segmented from '../kit/Segmented.svelte';
  import BodyView from '../progress/BodyView.svelte';
  import LaboursView from '../progress/LaboursView.svelte';
  import { place } from '../progress/place.svelte';
  import StrengthView from '../progress/StrengthView.svelte';
  import type { ProgressView } from '../route';

  /**
   * Athloi, the Progress tab: the body (muscles by working sets), strength
   * (the estimated max as a hill) and labours (the best weight at each rep
   * count). The view is part of the route, so each has its own address.
   */
  interface Props {
    view: ProgressView;
    /** The exercise the route names, as from an exercise's history. */
    exercise?: string;
  }
  let { view, exercise }: Props = $props();

  const VIEWS: { value: ProgressView; label: string }[] = [
    { value: 'body', label: 'Body' },
    { value: 'strength', label: 'Strength' },
    { value: 'labours', label: 'Labours' },
  ];

  const today = $derived(app.today);
  const lift = $derived(exercise ?? place.lift);

  /** The lift stays as it is from Strength to Labours; the address names only the view from here on. */
  function show(next: ProgressView, picked: string | null = lift): void {
    place.lift = picked;
    app.turn({ name: 'progress', view: next });
  }
  const pick = (id: string) => show(view, id);
</script>

<NavBar title="Athloi" large inscription />
<div class="views">
  <Segmented options={VIEWS} value={view} label="View" full onchange={(next) => show(next)} />
</div>

<section aria-label={VIEWS.find((v) => v.value === view)?.label}>
  {#if view === 'body'}
    <BodyView {today} />
  {:else if view === 'strength'}
    <StrengthView {today} picked={lift} onpick={pick} />
  {:else}
    <LaboursView {today} picked={lift} onpick={pick} />
  {/if}
</section>

<style>
  .views {
    margin: 2px var(--gutter) var(--space-4);
  }
</style>
