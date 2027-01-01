<script lang="ts" module>
  /**
   * The glyph set: a 24 grid, round strokes, drawn to sit beside San Francisco.
   * Each is in currentColor, so a glyph takes the colour of the text it is with.
   */
  const GLYPHS = {
    back: 'M14.5 5l-7 7 7 7',
    chev: 'M9 5l7 7-7 7',
    down: 'M5 9l7 7 7-7',
    plus: 'M12 5v14M5 12h14',
    minus: 'M5 12h14',
    check: 'M5 12.8l4.4 4.4L19 7',
    close: 'M6.5 6.5l11 11M17.5 6.5l-11 11',
    more: 'M5.5 12h.01M12 12h.01M18.5 12h.01',
    // the tabs
    barbell: 'M2.5 12h2M19.5 12h2M7 7v10M17 7v10M4.5 9.2v5.6M19.5 9.2v5.6M7 12h10',
    clock: 'M12 7.5V12l3 1.8M4.2 13A8 8 0 1 0 6.4 6.3L4 8.7M4 4.5v4.2h4.2',
    climb: 'M3.5 18.5l5.5-7.5 4 3.7L20 6.5M14.5 6.5H20V12',
    temple: 'M4 9.5l8-5 8 5zM6 9.5v8M10 9.5v8M14 9.5v8M18 9.5v8M4 20h16',
    // things
    bell: 'M6.2 16.5v-5.6a5.8 5.8 0 0 1 11.6 0v5.6l1.6 1.8H4.6zM10 21h4',
    bellOff: 'M8.6 6.1a5.8 5.8 0 0 1 9.2 4.8v3.4M6.2 9.6v6.9l-1.6 1.8h12.2M10 21h4M4 3.5l16 17',
    sun: 'M12 8.2a3.8 3.8 0 1 0 0 7.6 3.8 3.8 0 0 0 0-7.6zM12 2.8v1.7M12 19.5v1.7M2.8 12h1.7M19.5 12h1.7M5.5 5.5l1.2 1.2M17.3 17.3l1.2 1.2M18.5 5.5l-1.2 1.2M6.7 17.3l-1.2 1.2',
    calendar:
      'M6.5 5.5h11a2.5 2.5 0 0 1 2.5 2.5v9.5a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 17.5V8a2.5 2.5 0 0 1 2.5-2.5zM4 10.2h16M8.5 3.5v3.4M15.5 3.5v3.4',
    search: 'M10.8 5a5.8 5.8 0 1 0 0 11.6 5.8 5.8 0 0 0 0-11.6zM15.2 15.2L20 20',
    filter: 'M4.5 7h15M7.5 12h9M10.5 17h3',
    info: 'M12 3.8a8.2 8.2 0 1 0 0 16.4 8.2 8.2 0 0 0 0-16.4zM12 11.2v5M12 7.9v.01',
    warn: 'M10.5 4.9L3.4 17.3A1.8 1.8 0 0 0 5 20h14a1.8 1.8 0 0 0 1.6-2.7L13.5 4.9a1.7 1.7 0 0 0-3 0zM12 9.6v4.2M12 16.8v.01',
    cloud: 'M7.2 18h9.6a4 4 0 0 0 .5-8 5.8 5.8 0 0 0-11.1 1.3A3.4 3.4 0 0 0 7.2 18z',
    conflict:
      'M8 4.5V15a4 4 0 0 0 4 4h1M8 4.5L5 7.5M8 4.5l3 3M16 19.5V9a4 4 0 0 0-4-4h-1M16 19.5l3-3M16 19.5l-3-3',
    gear: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 3.5v2.3M12 18.2v2.3M3.5 12h2.3M18.2 12h2.3M6 6l1.6 1.6M16.4 16.4L18 18M18 6l-1.6 1.6M7.6 16.4L6 18',
    scale:
      'M7 4.5h10A2.5 2.5 0 0 1 19.5 7v10a2.5 2.5 0 0 1-2.5 2.5H7A2.5 2.5 0 0 1 4.5 17V7A2.5 2.5 0 0 1 7 4.5zM8.3 10.2a5 5 0 0 1 7.4 0M12 12.6l1.6-2.6',
    target: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 8.4a3.6 3.6 0 1 0 0 7.2 3.6 3.6 0 0 0 0-7.2z',
    medal:
      'M12 3.8a5.2 5.2 0 1 0 0 10.4 5.2 5.2 0 0 0 0-10.4zM8.8 13.2L7.4 20.5l4.6-2.4 4.6 2.4-1.4-7.3',
    podium: 'M9 20V8.5h6V20M9 13H3.5v7M15 15.5h5.5V20M3 20h18M12 3.6v1.6',
    list: 'M9 6.5h11M9 12h11M9 17.5h11M4.6 6.5h.01M4.6 12h.01M4.6 17.5h.01',
    book: 'M6.5 4H19v13H7a2 2 0 0 0-2 2V5.5A1.5 1.5 0 0 1 6.5 4zM5 19a2 2 0 0 0 2 2h12v-4M9 8h6',
    phone:
      'M9 3.5h6A2.5 2.5 0 0 1 17.5 6v12a2.5 2.5 0 0 1-2.5 2.5H9A2.5 2.5 0 0 1 6.5 18V6A2.5 2.5 0 0 1 9 3.5zM10.8 17.8h2.4',
    note: 'M5 6.5h14M5 11h14M5 15.5h8',
    timer:
      'M12 6.2a7.2 7.2 0 1 0 0 14.4 7.2 7.2 0 0 0 0-14.4zM12 10v3.6M9.8 3.2h4.4M18 6.6l1.3-1.3',
    // acts
    share:
      'M12 14.5V3.8M8.2 7.4L12 3.6l3.8 3.8M7.5 11H6.8A1.8 1.8 0 0 0 5 12.8v5.9a1.8 1.8 0 0 0 1.8 1.8h10.4a1.8 1.8 0 0 0 1.8-1.8v-5.9a1.8 1.8 0 0 0-1.8-1.8h-.7',
    download:
      'M12 3.8v11M8 11l4 4 4-4M5 17.5v1.2a1.8 1.8 0 0 0 1.8 1.8h10.4a1.8 1.8 0 0 0 1.8-1.8v-1.2',
    edit: 'M5 19l.9-3.9L16 5a1.9 1.9 0 0 1 2.7 2.7L8.7 17.9zM14 7l2.9 2.9',
    copy: 'M10.5 8.5h7a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2zM5.5 15.4a1.6 1.6 0 0 1-1-1.5V6.5a2 2 0 0 1 2-2h7.4a1.6 1.6 0 0 1 1.5 1',
    paste:
      'M9 5.2H7.5a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2v-11a2 2 0 0 0-2-2H15M10.2 3.6h3.6A1.2 1.2 0 0 1 15 4.8v.8a1.2 1.2 0 0 1-1.2 1.2h-3.6A1.2 1.2 0 0 1 9 5.6v-.8a1.2 1.2 0 0 1 1.2-1.2z',
    duplicate:
      'M10.5 8.5h7a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2zM5.5 15.4a1.6 1.6 0 0 1-1-1.5V6.5a2 2 0 0 1 2-2h7.4a1.6 1.6 0 0 1 1.5 1M14 11.6v4.8M11.6 14h4.8',
    trash:
      'M4.5 7h15M9.5 7V5.2a1.2 1.2 0 0 1 1.2-1.2h2.6a1.2 1.2 0 0 1 1.2 1.2V7M6.5 7l.8 11.2a2 2 0 0 0 2 1.8h5.4a2 2 0 0 0 2-1.8L17.5 7M10.2 10.8v5.4M13.8 10.8v5.4',
    skip: 'M5 6.5l7 5.5-7 5.5zM12.5 6.5l7 5.5-7 5.5z',
    flame:
      'M12 3.5c.6 3.4 5.4 5 5.4 10a5.4 5.4 0 0 1-10.8 0c0-2 1-3.3 2-4.4.3 1.3 1 2 1.7 2.2C10.2 8.3 10.6 5.6 12 3.5z',
    undo: 'M8.5 5L4.5 9l4 4M4.5 9H14a5 5 0 0 1 0 10h-3',
    up: 'M12 19V5.5M6 11.2l6-6 6 6',
    downArrow: 'M12 5v13.5M6 12.8l6 6 6-6',
    backspace:
      'M9 6h9.5A1.5 1.5 0 0 1 20 7.5v9a1.5 1.5 0 0 1-1.5 1.5H9l-5.5-6zM11.5 9.5l5 5M16.5 9.5l-5 5',
    same: 'M6 9.5h12M6 14.5h12',
    pin: 'M9 4h6l-.8 5.6 2.8 3.1H7l2.8-3.1zM12 12.7V20',
    sheet: 'M5 15.5h14M8 11l4-4 4 4',
    play: 'M8 5.5l10.5 6.5L8 18.5z',
    refresh:
      'M19 11.5A7 7 0 0 0 6.6 7.4L4.5 9.6M4.5 5.2v4.4h4.4M5 12.5a7 7 0 0 0 12.4 4.1l2.1-2.2M19.5 18.8v-4.4h-4.4',
    link: 'M9.5 14.5l5-5M11 7.3l1.7-1.7a4 4 0 0 1 5.7 5.7L16.7 13M13 16.7l-1.7 1.7a4 4 0 0 1-5.7-5.7L7.3 11',
  } as const;

  export type IconName = keyof typeof GLYPHS;
</script>

<script lang="ts">
  interface Props {
    name: IconName;
    /** 'sm' is 16px, as in chips and chevrons; the default is 24px. A number sets the px. */
    size?: 'sm' | 'md' | number;
    /** Names the glyph for a screen reader; without it the glyph is decoration. */
    label?: string;
    /** Heavier strokes for small glyphs that must still read. */
    stroke?: number;
  }
  let { name, size = 'md', label, stroke }: Props = $props();

  const px = $derived(typeof size === 'number' ? `${size}px` : undefined);
  /** The dots are strokes of no length: their width is their size. */
  const width = $derived(stroke ?? (name === 'more' ? 3.2 : undefined));
</script>

<svg
  class="ico"
  class:ico-sm={size === 'sm'}
  viewBox="0 0 24 24"
  style:width={px}
  style:height={px}
  style:stroke-width={width}
  role={label ? 'img' : undefined}
  aria-label={label}
  aria-hidden={label ? undefined : 'true'}
>
  <path d={GLYPHS[name]} />
</svg>
