import type { LibraryConflict } from '../library/assemble';
import type { ConflictRecord, Exercise, Meet, Session, TableRow, Template } from '../model';
import type { ConflictChoice } from '../storage/log';
import { classify } from '../storage/paths';
import { longDate, programLabel } from './format';
import { LIFTS, kgText } from './lifter';
import { LIFT_NAMES } from './meets';
import { TIER_DETAIL } from './librarySearch';
import { formatSet } from './session';
import { formatRange } from './template';

/**
 * A conflict as the resolution screen shows it: what it is about, and both
 * versions as short lines a person can compare, rather than as JSON.
 */
export interface ConflictView {
  id: string;
  what: string;
  /** The version the data holds now: the log's. */
  current: string[];
  /** The version that did not stand, kept in the conflict record. */
  saved: string[];
  /** The two side by side, for highlighting what differs. */
  diff: DiffRow[];
  /** "Two versions of one session". */
  title: string;
  /** What happened, in a sentence: "Thursday 1 October was changed on two devices. Keep one." */
  line: string;
  /** The two versions as the card draws them, this device's first. */
  sides: ConflictSide[];
  /** How many lines both versions hold alike, which the screen folds away. */
  alike: number;
}

/** A run of text in a line, marked when it is what differs from the other version. */
export interface Span {
  text: string;
  changed: boolean;
}

/** One line of a version, beside the other's. */
export interface SideLine {
  spans: Span[];
  /** `same` in both; `changed` between them; `missing` here, the other version's line said as absent. */
  state: 'same' | 'changed' | 'missing';
}

/** One version of a conflicted record, ready to draw and to keep. */
export interface ConflictSide {
  /** "This phone", the device's own name, or "Another device". */
  device: string;
  /** When this version was last changed, if the record says; an ISO instant. */
  when: string | null;
  /** The `resolveConflict` choice that keeps this version. */
  choice: ConflictChoice;
  /** This version is that the record was deleted. */
  deleted: boolean;
  /** Each line as runs of words, with the ones that differ marked. */
  lines: SideLine[];
}

/** Which device is this one, and what the lifter calls it. */
export interface DeviceNames {
  /** This device's id, as the conflict records carry it. */
  id: string;
  /** `prefs.deviceName`; empty when never set. */
  name: string;
}

/**
 * One row of the two versions laid side by side. A line only one side has
 * leaves the other cell null; two different lines in the same place share a row
 * so the screen can show them facing each other.
 */
export interface DiffRow {
  current: string | null;
  saved: string | null;
  /** Both cells hold the same line; every other row is highlighted. */
  same: boolean;
}

/**
 * Lines aligned by their longest common run, so one inserted line does not mark
 * every line after it as changed, which a comparison line by line would. Between
 * two matching lines, what each side has left over is paired off in order.
 */
export function diffLines(current: readonly string[], saved: readonly string[]): DiffRow[] {
  // lcs[i][j]: the longest common run of current[i..] and saved[j..].
  const lcs = Array.from({ length: current.length + 1 }, () =>
    new Array<number>(saved.length + 1).fill(0),
  );
  for (let i = current.length - 1; i >= 0; i--) {
    for (let j = saved.length - 1; j >= 0; j--) {
      lcs[i][j] =
        current[i] === saved[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    }
  }

  const rows: DiffRow[] = [];
  let onlyCurrent: string[] = [];
  let onlySaved: string[] = [];
  const flush = () => {
    for (let k = 0; k < Math.max(onlyCurrent.length, onlySaved.length); k++) {
      rows.push({ current: onlyCurrent[k] ?? null, saved: onlySaved[k] ?? null, same: false });
    }
    onlyCurrent = [];
    onlySaved = [];
  };

  let i = 0;
  let j = 0;
  while (i < current.length || j < saved.length) {
    if (i < current.length && j < saved.length && current[i] === saved[j]) {
      flush();
      rows.push({ current: current[i], saved: saved[j], same: true });
      i++;
      j++;
    } else if (j >= saved.length || (i < current.length && lcs[i + 1][j] >= lcs[i][j + 1])) {
      onlyCurrent.push(current[i++]);
    } else {
      onlySaved.push(saved[j++]);
    }
  }
  flush();
  return rows;
}

/**
 * Words and the gaps between them, so a number is one piece ("8.5" is not "8"
 * and ".5") and the marks fall on whole figures.
 */
function tokens(text: string): string[] {
  return text.match(/\p{N}+(?:[.,]\p{N}+)*|\p{L}+(?:['’-]\p{L}+)*|\s+|./gu) ?? [];
}

/**
 * Two lines compared word by word: what is left of each once their common words
 * are taken away is marked changed, so only the figures that differ are
 * painted. A gap between two changed words is changed with them, so one run
 * reads as one mark.
 */
export function diffWords(a: string, b: string): { a: Span[]; b: Span[] } {
  const x = tokens(a);
  const y = tokens(b);
  const lcs = Array.from({ length: x.length + 1 }, () => new Array<number>(y.length + 1).fill(0));
  for (let i = x.length - 1; i >= 0; i--) {
    for (let j = y.length - 1; j >= 0; j--) {
      lcs[i][j] = x[i] === y[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    }
  }
  const markX = new Array<boolean>(x.length).fill(true);
  const markY = new Array<boolean>(y.length).fill(true);
  let i = 0;
  let j = 0;
  while (i < x.length && j < y.length) {
    if (x[i] === y[j]) {
      markX[i++] = false;
      markY[j++] = false;
    } else if (lcs[i + 1][j] >= lcs[i][j + 1]) i++;
    else j++;
  }
  return { a: spansOf(x, markX), b: spansOf(y, markY) };
}

function spansOf(parts: string[], marked: boolean[]): Span[] {
  const changed = parts.map((part, k) => {
    if (!/^\s+$/.test(part)) return marked[k];
    // A gap is part of a mark only when both neighbours are.
    return k > 0 && k < parts.length - 1 && marked[k - 1] && marked[k + 1];
  });
  const spans: Span[] = [];
  parts.forEach((text, k) => {
    const last = spans.at(-1);
    if (last && last.changed === changed[k]) last.text += text;
    else spans.push({ text, changed: changed[k] });
  });
  return spans;
}

/**
 * The rows of a line diff as one line per version. A line both have is marked
 * word by word; one the other version lacks is marked whole, and stands in the
 * other as `missing`, so its absence is said and not left to be noticed.
 */
export function markedLines(rows: readonly DiffRow[]): { current: SideLine[]; saved: SideLine[] } {
  const current: SideLine[] = [];
  const saved: SideLine[] = [];
  const line = (state: SideLine['state'], ...spans: Span[]): SideLine => ({ spans, state });
  for (const row of rows) {
    if (row.same) {
      const spans = { text: row.current ?? '', changed: false };
      current.push(line('same', spans));
      saved.push(line('same', spans));
      continue;
    }
    const pair = diffWords(row.current ?? '', row.saved ?? '');
    const absent = (text: string | null) => line('missing', { text: text ?? '', changed: false });
    current.push(row.current === null ? absent(row.saved) : line('changed', ...pair.a));
    saved.push(row.saved === null ? absent(row.current) : line('changed', ...pair.b));
  }
  return { current, saved };
}

/** A version against a deletion: there is nothing to compare, so nothing is marked. */
const whole = (lines: readonly string[]): SideLine[] =>
  lines.map((text) => ({ spans: [{ text, changed: false }], state: 'changed' }));

type Version = Session | Template | Meet | TableRow | null;

/** "This phone" or the lifter's own name for this device; any other is "Another device". */
export function deviceLabel(deviceId: string | null, device: DeviceNames): string {
  if (deviceId !== null && deviceId === device.id) return device.name || 'This phone';
  return 'Another device';
}

/** When a version was last changed; only sessions, templates and meets say. */
function whenOf(version: Version): string | null {
  return version !== null && 'updated_at' in version && typeof version.updated_at === 'string'
    ? version.updated_at
    : null;
}

/** The device that made a version, when the record says (sessions and meets do). */
function deviceOf(version: Version): string | null {
  return version !== null && 'device_id' in version && typeof version.device_id === 'string'
    ? version.device_id
    : null;
}

/** What each table's rows are called, as the lifter says it. */
const TABLE_NOUN: Record<string, string> = {
  bodyweight: 'weigh-in',
  oneRm: 'reference max',
  manualRecords: 'record',
  additions: 'exercise',
};

/** The title and sentence a conflict card opens with. */
function wording(
  kind: ReturnType<typeof classify>,
  record: ConflictRecord,
  current: Version,
  names: Map<string, string>,
): { title: string; line: string } {
  const deleted = current === null || record.version === null;
  const about = (noun: string, subject: string) => ({
    title: `Two versions of one ${noun}`,
    line: deleted
      ? `${subject} was deleted on one device and changed on another. Keep one.`
      : `${subject} was changed on two devices. Keep one.`,
  });
  const sample = record.version ?? current;
  const field = (name: string): string | null => {
    const value = (sample as Record<string, unknown> | null)?.[name];
    return typeof value === 'string' ? value : null;
  };
  if (kind.kind === 'session') {
    const date = field('date');
    return about('session', date ? longDate(date) : 'This session');
  }
  if (kind.kind === 'template') {
    const name = field('name');
    return about('template', name ? `The template "${name}"` : 'This template');
  }
  if (kind.kind === 'meet') {
    return about(
      'meet',
      meetSubject(field('name'), field('date') ?? dateOfId(kind.id), 'This meet'),
    );
  }
  if (kind.kind === 'table') {
    const noun = TABLE_NOUN[kind.table] ?? 'entry';
    const key = keyText(record, names);
    return about(noun, key ? `The ${noun} for ${key}` : `This ${noun}`);
  }
  return about('record', 'This record');
}

/** A meet's id starts with its date, which outlives a deleted version. */
const dateOfId = (id: string): string | null => /^\d{4}-\d\d-\d\d/.exec(id)?.[0] ?? null;

/** "The meet Nationals 2026", or by its day when it has no name: "The meet of Saturday 16 May". */
function meetSubject(name: string | null, date: string | null, fallback: string): string {
  if (name) return `The meet ${name}`;
  return date ? `The meet of ${longDate(date)}` : fallback;
}

/** A table row's key in words: "Sunday 4 October", "Saturday 14 March, Low-Bar Squat, 1 rep". */
function keyText(record: ConflictRecord, names: Map<string, string>): string {
  return Object.entries(record.key ?? {})
    .map(([column, value]) =>
      /^\d{4}-\d\d-\d\d$/.test(value)
        ? longDate(value)
        : column === 'reps' || column === 'exercise_id' || column === 'lift'
          ? cellLine(column, value, names)
          : value,
    )
    .join(', ');
}

export function describeConflict(
  record: ConflictRecord,
  current: Version,
  names: Map<string, string>,
  device: DeviceNames = { id: '', name: '' },
): ConflictView {
  const kind = classify(record.path);
  const what =
    kind.kind === 'table'
      ? `${kind.table}: ${Object.values(record.key ?? {}).join(', ')}`
      : `${kind.kind} ${'id' in kind ? kind.id : record.path}`;
  const currentLines = linesOf(current, names, record.key);
  const savedLines = linesOf(record.version, names, record.key);
  const diff = diffLines(currentLines, savedLines);
  const deleted = current === null || record.version === null;
  const spans = deleted
    ? { current: whole(currentLines), saved: whole(savedLines) }
    : markedLines(diff);

  const savedBy = deviceLabel(record.device_id, device);
  // A table row does not say who wrote it: with the saved one named, the log's is the other.
  const madeBy = deviceOf(current);
  const currentBy =
    madeBy !== null && madeBy !== record.device_id
      ? deviceLabel(madeBy, device)
      : savedBy === 'Another device'
        ? deviceLabel(device.id, device)
        : 'Another device';
  const sides: ConflictSide[] = [
    {
      device: currentBy,
      when: whenOf(current),
      choice: 'keep_log',
      deleted: current === null,
      lines: spans.current,
    },
    {
      device: savedBy,
      when: whenOf(record.version),
      choice: 'use_saved',
      deleted: record.version === null,
      lines: spans.saved,
    },
  ];
  // This device's version first, so it is the top card.
  if (sides[0].device === 'Another device' && sides[1].device !== 'Another device') sides.reverse();

  return {
    id: record.id,
    what,
    current: currentLines,
    saved: savedLines,
    diff,
    ...wording(kind, record, current, names),
    sides,
    alike: deleted ? 0 : diff.filter((row) => row.same).length,
  };
}

/** A library conflict: the app's shipped exercise against the lifter's own addition. */
export interface LibraryConflictView {
  id: string;
  title: string;
  line: string;
  sides: { label: string; lines: SideLine[]; keepMine: boolean }[];
  alike: number;
}

const LOADED_BY: Record<Exercise['load_type'], string> = {
  external: 'a weight',
  bw_plus: 'bodyweight plus a weight',
  none: 'nothing, it is timed',
};

function exerciseLines(e: Exercise): string[] {
  const muscles = (ids: string[]) => ids.map((id) => id.replaceAll('_', ' ')).join(', ');
  return [
    `Name: ${e.name}`,
    `Kind: ${TIER_DETAIL[e.tier].toLowerCase()}`,
    `Serves: ${e.base_lift ?? 'no competition lift'}`,
    `Loaded by: ${LOADED_BY[e.load_type]}, in ${e.default_unit}`,
    ...(e.unilateral ? ['One side at a time'] : []),
    `Primary muscles: ${muscles(e.muscles.primary)}`,
    ...(e.muscles.aux.length ? [`Secondary muscles: ${muscles(e.muscles.aux)}`] : []),
  ];
}

export function describeLibraryConflict(conflict: LibraryConflict): LibraryConflictView {
  const diff = diffLines(exerciseLines(conflict.shipped), exerciseLines(conflict.addition));
  const spans = markedLines(diff);
  return {
    id: conflict.id,
    title: 'Two versions of one exercise',
    line: `${conflict.addition.name} is in the app's library now, and you had added your own. Keep one.`,
    sides: [
      { label: 'In the app', lines: spans.current, keepMine: false },
      { label: 'Yours', lines: spans.saved, keepMine: true },
    ],
    alike: diff.filter((row) => row.same).length,
  };
}

/**
 * "today 18:02", "yesterday 18:10", "Thu 1 Oct 17:30": when a version was
 * changed, as short as it can be said.
 */
export function whenLabel(instant: string, now: Date = new Date()): string {
  const at = new Date(instant);
  if (Number.isNaN(at.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  const clock = `${pad(at.getHours())}:${pad(at.getMinutes())}`;
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((day(now) - day(at)) / 86_400_000);
  if (days === 0) return `today ${clock}`;
  if (days === 1) return `yesterday ${clock}`;
  const date = at.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  return `${date.replace(',', '')} ${clock}`;
}

/** The toast after keeping a version: "Kept the version from this phone". */
export function keptMessage(device: string): string {
  return `Kept the version from ${device === 'This phone' || device === 'Another device' ? device.toLowerCase() : device}`;
}

/** What is asked before a version is kept, since the other is then gone from the app. */
export function keepQuestion(
  side: Pick<ConflictSide, 'device' | 'deleted'>,
  other: Pick<ConflictSide, 'device' | 'deleted'>,
): { title: string; body: string; confirmLabel: string } {
  const where = (device: string) =>
    device === 'This phone' || device === 'Another device' ? device.toLowerCase() : device;
  const after = 'on all your devices at the next sync. The app cannot undo this.';
  if (side.deleted) {
    return {
      title: 'Keep it deleted?',
      body: `The version from ${where(other.device)} is deleted too, ${after}`,
      confirmLabel: 'Delete it',
    };
  }
  return {
    title: `Keep the version from ${where(side.device)}?`,
    body: other.deleted
      ? `It was deleted on ${where(other.device)}. It comes back, ${after}`
      : `It replaces the one from ${where(other.device)}, ${after}`,
    confirmLabel: 'Keep this one',
  };
}

export interface NoticeGate {
  /** A sync found conflicts, or the app launched with some, and the lifter has not said Later. */
  requested: boolean;
  /** Conflicts still unresolved. */
  count: number;
  inSession: boolean;
  /** On the finish screen, which the notice would cover just as the lifter is done. */
  finishing: boolean;
  /** Setup or the new-exercise form is on screen. */
  takeover: boolean;
}

/**
 * Whether the notice is up. A session only ever gets the banner,
 * and the finish screen waits for Done; a notice asked for meanwhile is still
 * asked for afterwards.
 */
export function noticeShown(gate: NoticeGate): boolean {
  return gate.requested && gate.count > 0 && !gate.inSession && !gate.finishing && !gate.takeover;
}

/**
 * What a conflict is about, as the notice lists it before any is opened:
 * "The session of Friday 2 October", "The weigh-in for Saturday 3 October".
 * Only the record is read, so a deleted version still names its subject.
 */
export function conflictSubject(record: ConflictRecord, names: Map<string, string>): string {
  const kind = classify(record.path);
  const version = record.version as Record<string, unknown> | null;
  const text = (name: string) => {
    const value = version?.[name];
    return typeof value === 'string' ? value : null;
  };
  if (kind.kind === 'session') {
    // A session's id starts with its date, which outlives a deleted version.
    const date = text('date') ?? /^\d{4}-\d\d-\d\d/.exec(kind.id)?.[0] ?? null;
    return date ? `The session of ${longDate(date)}` : 'A session';
  }
  if (kind.kind === 'template') {
    const name = text('name');
    return name ? `The template "${name}"` : 'A template';
  }
  if (kind.kind === 'meet') {
    return meetSubject(text('name'), text('date') ?? dateOfId(kind.id), 'A meet');
  }
  if (kind.kind === 'table') {
    const noun = TABLE_NOUN[kind.table] ?? 'entry';
    const key = keyText(record, names);
    return key ? `The ${noun} for ${key}` : `A ${noun}`;
  }
  return 'A record';
}

/** A library conflict in the notice's list. */
export function libraryConflictSubject(conflict: LibraryConflict): string {
  return `The exercise "${conflict.addition.name}"`;
}

/** The notice's words: how many, and that nothing was lost. */
export function noticeCopy(count: number): { title: string; line: string } {
  const one = count === 1;
  return {
    title: one ? '1 conflict to settle' : `${count} conflicts to settle`,
    line: `${one ? 'Two devices changed the same thing' : 'Two devices changed the same things'}. Nothing was lost: both versions are kept until you pick one.`,
  };
}

/**
 * One version as lines to compare. The session's date is in the card's title,
 * so it is not repeated; warm-ups get a line of their own so a difference in
 * them is still seen without crowding the working sets.
 */
function linesOf(version: Version, names: Map<string, string>, key: TableRow | null): string[] {
  if (version === null) return ['Deleted'];
  if (isSession(version)) {
    const label = programLabel(version.label);
    return [
      ...(label ? [`Program: ${label}`] : []),
      ...(version.bodyweight_kg === null
        ? []
        : [`Bodyweight: ${kgText(version.bodyweight_kg)} kg`]),
      ...version.exercises.flatMap((e) => {
        const name = names.get(e.exercise_id) ?? e.exercise_id;
        const done = e.performed.filter((s) => s.state === 'done');
        const sets = (warmup: boolean) =>
          done
            .filter((s) => s.is_warmup === warmup)
            // No-break spaces: a narrow card wraps between sets, never inside one.
            .map((s) => formatSet(s).replaceAll(' ', ' '))
            .join(', ');
        const left = e.performed.filter((s) => s.state === 'pending').length;
        return [
          `${name}: ${sets(false) || 'no sets'}`,
          ...(sets(true) ? [`${name} warm-up: ${sets(true)}`] : []),
          ...(left ? [`${name}: ${left} ${left === 1 ? 'set' : 'sets'} not done`] : []),
          ...(e.notes ? [`${name} notes: ${e.notes}`] : []),
        ];
      }),
      ...(version.notes ? [`Notes: ${version.notes}`] : []),
    ];
  }
  if (isMeet(version)) return meetLines(version, names);
  if (isTemplate(version)) {
    const label = programLabel(version.label);
    return [
      `Name: ${version.name}`,
      ...(label ? [`Program: ${label}`] : []),
      ...(version.intention ? [`Intention: ${version.intention}`] : []),
      ...version.exercises.map((e) => {
        const targets = e.prescribed.map(targetText).join(', ');
        return `${names.get(e.exercise_id) ?? e.exercise_id}: ${targets || 'no sets'}`;
      }),
    ];
  }
  // The key names the row, and the title already says it. An empty cell has
  // nothing to say; a difference in it still shows as a line on one side only.
  return Object.entries(version)
    .filter(([column, value]) => !(key && column in key) && value !== '')
    .map(([column, value]) => cellLine(column, value, names));
}

/**
 * A meet as lines to compare: what is known about it, then one line per
 * attempt taken, "Squat 2: Low-Bar Squat, 205 kg, missed". An attempt not
 * taken has no line, so a version that has it shows the line the other lacks.
 * The name is in the card's title, so it is not repeated.
 */
function meetLines(meet: Meet, names: Map<string, string>): string[] {
  const facts: Array<[string, string | number | null]> = [
    ['Date', longDate(meet.date)],
    ['Location', meet.location],
    ['Federation', meet.federation],
    ['Weight class', meet.weight_class],
    ['Equipment', meet.equipment],
    ['Bodyweight', meet.bodyweight_kg === null ? null : `${kgText(meet.bodyweight_kg)} kg`],
    ['Placing', meet.placing],
    ['Notes', meet.notes],
  ];
  return [
    ...facts.flatMap(([label, value]) => (value === null ? [] : [`${label}: ${value}`])),
    ...LIFTS.flatMap((lift) =>
      meet.lifts[lift].flatMap((slot, i) =>
        slot
          ? [
              `${LIFT_NAMES[lift]} ${i + 1}: ${names.get(slot.exercise_id) ?? slot.exercise_id}, ${kgText(slot.weight_kg)} kg, ${slot.good ? 'good' : 'missed'}`,
            ]
          : [],
      ),
    ),
  ];
}

/** A template's target set, as a session's is written: "5 × 85% @ 7–8", "3–5 × 95 kg". */
function targetText(set: Template['exercises'][number]['prescribed'][number]): string {
  const { load } = set;
  const parts: string[] = [];
  if (load.kind === 'time') parts.push(`${formatRange(load.seconds)} s`);
  else if (load.kind === 'distance') parts.push(`${formatRange(load.meters)} m`);
  const reps = formatRange(set.reps);
  if (reps) parts.push(reps);
  if (load.kind === 'weight') {
    const w = load.weight;
    if (w.mode === 'absolute') parts.push(`${formatRange(w.kg)} kg`);
    else if (w.mode === 'pct_1rm') {
      parts.push(`${formatRange(w.pct, (n) => String(Math.round(n * 1000) / 10))}%`);
    }
  }
  const rpe = formatRange(set.rpe);
  return (
    (parts.join(' × ') || '1 set') + (rpe ? ` @ ${rpe}` : '') + (set.is_warmup ? ' warm-up' : '')
  );
}

/** A table row's cell as the lifter would say it: "83.4 kg", "5 reps", "entered by hand". */
function cellLine(column: string, value: string, names: Map<string, string>): string {
  switch (column) {
    case 'weight_kg':
      return `${value} kg`;
    case 'reps':
      return `${value} ${value === '1' ? 'rep' : 'reps'}`;
    case 'rpe':
      return `@ ${value}`;
    case 'exercise_id':
      return names.get(value) ?? value;
    case 'lift':
      return value.charAt(0).toUpperCase() + value.slice(1);
    case 'source':
      return value === 'manual' ? 'entered by hand' : value === 'import' ? 'imported' : value;
    case 'note':
    case 'context':
      return `“${value}”`;
    default:
      return `${column.replaceAll('_', ' ')}: ${value}`;
  }
}

/** A session has exercises and a start; a template has exercises only; a meet has lifts; a table row none. */
function isSession(v: Session | Template | Meet | TableRow): v is Session {
  return 'exercises' in v && 'started_at' in v;
}

function isTemplate(v: Session | Template | Meet | TableRow): v is Template {
  return 'exercises' in v && !('started_at' in v);
}

function isMeet(v: Session | Template | Meet | TableRow): v is Meet {
  return 'lifts' in v;
}

/** Names by id, for showing exercises in a conflict. */
export function exerciseNames(library: Exercise[]): Map<string, string> {
  return new Map(library.map((e) => [e.id, e.name]));
}
