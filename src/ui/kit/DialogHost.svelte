<script lang="ts">
  import { openLayer } from '../layers';
  import { answerDialog, overlays } from '../overlays.svelte';
  import Dialog from './Dialog.svelte';

  /** Renders the dialog asked for through `confirmDialog`, `chooseDialog` or `promptDialog`. */
  let text = $state('');

  $effect(() => {
    const open = overlays.dialog;
    text = open?.kind === 'prompt' ? (open.value ?? '') : '';
  });

  const cancel = () => answerDialog(overlays.dialog?.kind === 'confirm' ? false : null);
  // Here and not in Dialog, which is still fading for a moment after it was answered.
  $effect(() => {
    if (overlays.dialog) return openLayer(cancel);
  });
</script>

{#if overlays.dialog}
  {@const d = overlays.dialog}
  {#key d}
    <Dialog
      title={d.title}
      body={d.body}
      options={d.kind === 'choose'
        ? d.options
        : [
            {
              value: 'ok',
              label: d.confirmLabel,
              danger: d.kind === 'confirm' && d.danger,
            },
          ]}
      cancelLabel={d.cancelLabel ?? 'Cancel'}
      onchoose={(value) =>
        answerDialog(d.kind === 'confirm' ? true : d.kind === 'choose' ? value : text)}
      oncancel={cancel}
    >
      {#if d.kind === 'prompt'}
        <div class="field">
          <label for="dialog-field">{d.label}</label>
          <input
            id="dialog-field"
            bind:value={text}
            placeholder={d.placeholder}
            inputmode={d.inputmode ?? 'text'}
            enterkeyhint="done"
            autocomplete="off"
            autocapitalize="sentences"
          />
        </div>
      {/if}
    </Dialog>
  {/key}
{/if}
