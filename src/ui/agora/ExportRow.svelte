<script lang="ts">
  import { app } from '../app.svelte';
  import { deliver, exportFile, type ExportFile } from '../exportFile';
  import Icon from '../kit/Icon.svelte';
  import { openMenu, showToast } from '../overlays.svelte';

  /**
   * The row that gets the log off the phone as a spreadsheet, one file to a
   * choice in its menu: through the share sheet where the browser can, else
   * downloaded. A list item: place it in a `.group`.
   */
  const FILES: { name: ExportFile['name']; label: string }[] = [
    { name: 'sets.csv', label: 'Every set' },
    { name: 'sessions.csv', label: 'Every session' },
    { name: 'meets.csv', label: 'Every meet' },
    { name: 'attempts.csv', label: 'Every attempt at a meet' },
  ];

  async function share(name: ExportFile['name']): Promise<void> {
    // Built before the first await: iOS shares only from within the tap.
    const file = exportFile(name, { sessions: app.current, meets: app.meets });
    const result = await deliver(file);
    if (result === 'downloaded') showToast({ message: 'Downloaded', strong: name });
  }

  function choose(event: MouseEvent & { currentTarget: HTMLElement }): void {
    openMenu(
      event.currentTarget.lastElementChild ?? event.currentTarget,
      [
        FILES.map(({ name, label }) => ({
          label,
          icon: 'share' as const,
          onselect: () => void share(name),
        })),
      ],
      { title: 'A spreadsheet (CSV) of' },
    );
  }
</script>

<li class="row-link">
  <button aria-haspopup="menu" onclick={choose}>
    <span class="grow">Export</span>
    <span class="v">Spreadsheets</span>
    <span class="more"><Icon name="down" size={14} /></span>
  </button>
</li>

<style>
  .more {
    display: inline-flex;
    color: var(--ink-3);
  }
</style>
