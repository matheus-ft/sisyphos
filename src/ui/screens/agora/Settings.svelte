<script lang="ts">
  import { requestPersistence } from '../../../storage/durability';
  import ExportRow from '../../agora/ExportRow.svelte';
  import { OTHER_PLATE, plateChoice, plateOptions } from '../../agoraIndex';
  import { app } from '../../app.svelte';
  import { restBell } from '../../device';
  import Button from '../../kit/Button.svelte';
  import Icon from '../../kit/Icon.svelte';
  import NavBar from '../../kit/NavBar.svelte';
  import Segmented from '../../kit/Segmented.svelte';
  import Switch from '../../kit/Switch.svelte';
  import { sampleOf } from '../../looks.svelte';
  import { promptDialog, showToast } from '../../overlays.svelte';
  import { parsePlate, PLATE_RANGE, type Look, type PlateUnit, type Theme } from '../../prefs';
  import { syncState } from '../../status';

  /**
   * This phone's settings: how the app looks, the screen and the bell during a
   * session, the plates, the phone's name, whether the browser may clear the
   * log, and the ways out for the data (sync, and the spreadsheets).
   */

  const LOOK_OPTIONS: { value: Look; label: string }[] = [
    { value: 'vase', label: 'Vase' },
    { value: 'fresco', label: 'Fresco' },
  ];
  const THEME_OPTIONS: { value: Theme; label: string }[] = [
    { value: 'system', label: 'System' },
    { value: 'light', label: 'Light' },
    { value: 'dark', label: 'Dark' },
  ];
  const UNITS: { unit: PlateUnit; label: string; name: string }[] = [
    { unit: 'kg', label: 'Kilograms', name: 'kilograms' },
    { unit: 'lb', label: 'Pounds', name: 'pounds' },
  ];

  let persisted = $state<boolean | null>(null);
  let asking = $state(false);
  $effect(() => {
    void app.storage?.persisted.then((granted) => (persisted = granted));
  });

  const sync = $derived(app.status ? syncState(app.status, app.inSession).title : 'Opening');

  async function namePhone(): Promise<void> {
    const name = await promptDialog({
      title: 'Name this phone',
      body: 'It tells versions apart when two devices change the same thing.',
      label: 'Name',
      value: app.prefs.deviceName,
      placeholder: 'My iPhone',
      confirmLabel: 'Save name',
    });
    if (name) await app.setPrefs({ deviceName: name });
  }

  function chime(on: boolean): void {
    // iOS lets a page make sound only after a tap, and this is one.
    if (on) restBell().prime();
    void app.setPrefs({ chime: on });
  }

  const plateOf = (unit: PlateUnit) => (unit === 'kg' ? app.prefs.plateKg : app.prefs.plateLb);
  const setPlate = (unit: PlateUnit, step: number) =>
    void app.setPrefs(unit === 'kg' ? { plateKg: step } : { plateLb: step });

  async function typePlate(unit: PlateUnit, name: string): Promise<void> {
    const { min, max } = PLATE_RANGE[unit];
    const text = await promptDialog({
      title: `Smallest step in ${name}`,
      body: `A pair of your lightest plates, from ${min} to ${max} ${unit}.`,
      label: `Step, ${unit}`,
      value: String(plateOf(unit)),
      inputmode: 'decimal',
      confirmLabel: 'Save step',
    });
    if (text === null) return;
    const step = parsePlate(text, unit);
    if (step === null) {
      showToast({ message: `Not saved. A step is ${min} to ${max} ${unit}` });
      return;
    }
    setPlate(unit, step);
  }

  async function ask(): Promise<void> {
    asking = true;
    persisted = await requestPersistence();
    asking = false;
    if (!persisted) {
      showToast({ message: 'Not yet. Adding the app to the home screen helps' });
    }
  }
</script>

<NavBar title="Settings" back={{ onclick: () => app.back({ name: 'more', page: null }) }} />

<h2 class="sec first">Appearance</h2>
<div class="looks" role="group" aria-label="Look">
  {#each LOOK_OPTIONS as { value, label } (value)}
    {@const chosen = app.prefs.look === value}
    <button aria-pressed={chosen} onclick={() => void app.setPrefs({ look: value })}>
      <img class={value} src={sampleOf(value)} alt="" />
      <span
        >{label}{#if chosen}<Icon name="check" size={18} />{/if}</span
      >
    </button>
  {/each}
</div>
<div class="mode">
  <Segmented
    full
    label="Light or dark"
    options={THEME_OPTIONS}
    value={app.prefs.theme}
    onchange={(theme) => void app.setPrefs({ theme })}
  />
</div>

<h2 class="sec">During a session</h2>
<ul class="group">
  <li>
    <span class="grow" id="awake-l">Keep the screen on</span>
    <Switch
      labelledby="awake-l"
      checked={app.prefs.keepAwake}
      onchange={(on) => void app.setPrefs({ keepAwake: on })}
    />
  </li>
  <li>
    <span class="grow" id="chime-l">Bell at the end of a rest</span>
    <Switch labelledby="chime-l" checked={app.prefs.chime} onchange={chime} />
  </li>
</ul>
<p class="group-foot">The bell rings only while the app is open on screen.</p>

<h2 class="sec">Smallest step on the bar</h2>
<ul class="group">
  {#each UNITS as { unit, label, name } (unit)}
    {@const now = plateOf(unit)}
    <li class="step">
      <span>{label}</span>
      <Segmented
        full
        label="Smallest step in {name}"
        options={plateOptions(unit, now)}
        value={plateChoice(unit, now)}
        onchange={(value) =>
          value === OTHER_PLATE ? void typePlate(unit, name) : setPlate(unit, Number(value))}
      />
    </li>
  {/each}
</ul>
<p class="group-foot">
  What − and + change a load by, and what suggested and percentage loads are rounded to. Other takes
  any step, such as 0.5 for fractional plates.
</p>

<h2 class="sec">This phone</h2>
<ul class="group">
  <li class="row-link">
    <button onclick={namePhone}>
      <span class="grow">Name</span>
      <span class="v name-v">{app.prefs.deviceName || 'None'}</span>
      <span class="more"><Icon name="chev" size={14} /></span>
    </button>
  </li>
  <li>
    <span class="grow">Protected storage</span>
    {#if persisted === null}
      <span class="v">Checking</span>
    {:else if persisted}
      <span class="v granted"><Icon name="check" size={18} /> On</span>
    {:else}
      <span class="v">Off</span>
      <Button disabled={asking} onclick={ask}>Turn on</Button>
    {/if}
  </li>
</ul>
<p class="group-foot">
  {#if persisted === false}
    The phone may clear the log when it runs out of space.
  {:else}
    Protected, the log is not cleared when the phone runs out of space. Deleting the app still
    deletes it.
  {/if}
</p>

<h2 class="sec">Your data</h2>
<ul class="group">
  <li class="row-link">
    <button onclick={() => app.go({ name: 'more', page: 'sync' })}>
      <span class="grow">
        <span class="t">Sync</span>
        <span class="s">{sync}</span>
      </span>
      <span class="more"><Icon name="chev" size={14} /></span>
    </button>
  </li>
  <ExportRow />
</ul>
<p class="group-foot">Spreadsheets of your log, for a notebook or a coach.</p>

<style>
  .first {
    margin-top: var(--space-3);
  }

  .looks {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--space-3);
    margin: 0 var(--gutter);
  }
  .looks button {
    padding: 4px 4px 0;
    border-radius: var(--radius-lg);
    background: var(--surface);
    transition: scale var(--dur-press) var(--ease-out);
  }
  .looks button:active {
    scale: 0.98;
  }
  .looks button[aria-pressed='true'] {
    box-shadow: inset 0 0 0 var(--stroke-strong) var(--accent);
  }
  .looks img {
    display: block;
    width: 100%;
    aspect-ratio: 1000 / 437;
    border-radius: 20px;
    object-fit: cover;
  }
  /* Its own colours, whichever look the page has. */
  .looks .vase {
    background: #1b1512;
  }
  .looks span {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    min-height: var(--tap);
    font-weight: var(--fw-medium);
  }
  .looks button[aria-pressed='true'] span {
    color: var(--accent);
  }
  .mode {
    margin: var(--space-3) var(--gutter) 0;
  }

  .group > .step {
    display: grid;
    gap: var(--space-2);
    padding-block: 12px var(--space-4);
  }

  .more {
    display: inline-flex;
    color: var(--ink-3);
  }

  .name-v {
    overflow: hidden;
    max-width: 60%;
    text-overflow: ellipsis;
  }

  .granted {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: var(--success);
  }
</style>
