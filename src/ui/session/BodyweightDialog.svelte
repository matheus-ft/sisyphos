<script lang="ts">
  import { untrack } from 'svelte';
  import Dialog from '../kit/Dialog.svelte';
  import { openLayer } from '../layers';
  import { parseNumber } from '../session';

  /**
   * Asks the session's bodyweight, or takes it off. A dialog of its own, since
   * in the app's other questions an emptied field is an answer not given, and
   * here it is one: no bodyweight.
   */
  interface Props {
    value: number | null;
    /** Null removes it. */
    onsave: (kg: number | null) => void;
    onclose: () => void;
  }
  let { value, onsave, onclose }: Props = $props();

  let text = $state(untrack(() => value?.toString() ?? ''));
  let problem = $state(false);

  $effect(() => openLayer(onclose));

  function choose(option: string): void {
    const kg = option === 'remove' ? null : parseNumber(text);
    if (kg === undefined || kg === 0) {
      problem = true;
      return;
    }
    onsave(kg);
  }
</script>

<Dialog
  title="Bodyweight"
  body="It counts in the sets done with bodyweight."
  options={[
    { value: 'save', label: 'Save' },
    ...(value === null ? [] : [{ value: 'remove', label: 'Remove it', danger: true }]),
  ]}
  cancelLabel="Cancel"
  onchoose={choose}
  oncancel={onclose}
>
  <div class="field">
    <label for="session-bodyweight">Kilograms</label>
    <input
      id="session-bodyweight"
      bind:value={text}
      inputmode="decimal"
      enterkeyhint="done"
      autocomplete="off"
      aria-invalid={problem}
      aria-describedby={problem ? 'session-bodyweight-problem' : undefined}
    />
    {#if problem}
      <p class="problem" id="session-bodyweight-problem" role="alert">
        Enter kilograms, such as 83.4.
      </p>
    {/if}
  </div>
</Dialog>
