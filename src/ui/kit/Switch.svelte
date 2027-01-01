<script lang="ts">
  /**
   * An on/off setting: the phone's own switch where the browser draws one
   * (Safari's `switch` attribute, which also gives the phone's own tap under
   * the thumb), and one like it elsewhere.
   */
  interface Props {
    checked: boolean;
    onchange: (checked: boolean) => void;
    /** What it switches, when no visible label names it. */
    label?: string;
    /** The id of a visible label instead. */
    labelledby?: string;
    disabled?: boolean;
  }
  let { checked, onchange, label, labelledby, disabled = false }: Props = $props();

  const native = typeof HTMLInputElement !== 'undefined' && 'switch' in HTMLInputElement.prototype;
</script>

<input
  type="checkbox"
  {...{ switch: true }}
  role="switch"
  class:drawn={!native}
  {checked}
  aria-label={label}
  aria-labelledby={labelledby}
  {disabled}
  onchange={(e) => onchange(e.currentTarget.checked)}
/>

<style>
  input {
    flex: none;
    min-height: 0;
    margin: 0;
    padding: 0;
    border-radius: 0;
    background: none;
    appearance: auto;
    accent-color: var(--success);
  }

  .drawn {
    position: relative;
    width: 63px;
    height: 28px;
    border-radius: var(--radius-pill);
    background: var(--fill-strong);
    appearance: none;
    transition: background-color var(--dur-fast);
  }
  .drawn::before {
    content: '';
    position: absolute;
    top: 2px;
    left: 2px;
    width: 39px;
    height: 24px;
    border-radius: var(--radius-pill);
    background: #ffffff;
    transition: translate var(--dur-base) var(--ease-spring);
  }
  .drawn:checked {
    background: var(--success);
  }
  .drawn:checked::before {
    translate: 20px;
  }
  .drawn:disabled {
    opacity: 0.4;
  }
</style>
