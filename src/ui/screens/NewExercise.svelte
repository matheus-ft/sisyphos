<script lang="ts">
  import type { Exercise } from '../../model';
  import { app } from '../app.svelte';
  import Button from '../kit/Button.svelte';
  import Sheet from '../kit/Sheet.svelte';
  import { confirmDialog } from '../overlays.svelte';
  import ExerciseForm from './ExerciseForm.svelte';

  /**
   * The sheet that makes a new exercise, or changes one of the library's, over
   * any screen. Closing it with something typed asks first.
   */
  const open = $derived(app.creating !== null || app.editing !== null);
  const now = $derived.by(() => {
    if (app.editing) return { exercise: app.editing, name: '' };
    return app.creating ? { exercise: undefined, name: app.creating.name } : null;
  });

  /** What the form is about, held while the sheet slides away. */
  let subject = $state.raw<{ exercise: Exercise | undefined; name: string } | null>(null);
  $effect.pre(() => {
    if (now) subject = now;
  });

  let form = $state<ExerciseForm>();
  let saving = $state(false);
  let asking = false;

  const title = $derived(subject?.exercise ? 'Change exercise' : 'New exercise');

  async function close(): Promise<void> {
    if (asking || saving) return;
    if (form?.changed()) {
      asking = true;
      const discard = await confirmDialog({
        title: subject?.exercise ? 'Discard your changes?' : 'Discard this exercise?',
        body: 'What you filled in is not saved.',
        confirmLabel: 'Discard',
        cancelLabel: 'Keep editing',
        danger: true,
      });
      asking = false;
      if (!discard) return;
    }
    app.creating = null;
    app.editing = null;
  }

  async function save(exercise: Exercise): Promise<void> {
    if (saving) return;
    saving = true;
    try {
      await (app.editing ? app.changeExercise(exercise) : app.createExercise(exercise));
    } finally {
      saving = false;
    }
  }
</script>

<Sheet {open} onclose={close} label={title} full>
  {#snippet action()}
    <Button variant="primary" type="submit" form="exercise-form" disabled={saving}>Save</Button>
  {/snippet}
  <div>
    {#key subject}
      {#if subject}
        <ExerciseForm
          bind:this={form}
          id="exercise-form"
          exercise={subject.exercise}
          name={subject.name}
          library={app.library}
          onsave={save}
        />
      {/if}
    {/key}
  </div>
</Sheet>
