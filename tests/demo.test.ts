import { describe, expect, it } from 'vitest';
import { demoLog } from '../src/demo/log';
import { addDays } from '../src/metrics/dates';
import { isComplete } from '../src/model/records';
import { shippedExercises } from '../src/storage/app';
import { Log } from '../src/storage/log';
import { MemoryStore } from '../src/storage/store/memory';

const shipped = shippedExercises();

// A year's end, a leap day, and a day the clocks change in much of the world.
describe.each(['2026-12-31', '2028-02-29', '2027-03-14'])('the demo opened on %s', (today) => {
  const demo = demoLog(new Date(`${today}T10:00`));

  it('is a log the app can store and read back', async () => {
    const log = new Log(new MemoryStore(), { deviceId: 'demo', shipped });
    for (const x of demo.sessions) await log.putSession(x);
    for (const x of demo.templates) await log.putTemplate(x);
    for (const x of demo.meets) await log.putMeet(x);
    for (const x of demo.bodyweights) await log.putRow('bodyweight', x);
    for (const x of demo.oneRms) await log.putRow('oneRm', x);
    for (const x of demo.manualRecords) await log.putRow('manualRecords', x);

    expect(await log.listSessions('0000-01-01', '9999-12-31')).toHaveLength(demo.sessions.length);
    expect(await log.getTemplates()).toHaveLength(demo.templates.length);
    expect(await log.getMeets()).toHaveLength(demo.meets.length);
    expect(await log.getRows('bodyweight')).toHaveLength(demo.bodyweights.length);
    expect(await log.getRows('oneRm')).toHaveLength(demo.oneRms.length);
    expect(await log.getRows('manualRecords')).toHaveLength(demo.manualRecords.length);
  });

  it('names only exercises of the library', () => {
    const known = new Set(shipped.map((e) => e.id));
    const named = [...demo.sessions, ...demo.templates].flatMap((x) =>
      x.exercises.map((e) => e.exercise_id),
    );
    expect(named.filter((id) => !known.has(id))).toEqual([]);
  });

  it('has trained up to yesterday, and has today and the days after it planned', () => {
    const past = demo.sessions.filter((s) => s.date < today);
    const ahead = demo.sessions.filter((s) => s.date >= today);
    expect(past.every((s) => s.ended_at !== null)).toBe(true);
    expect(ahead.every((s) => s.started_at === null)).toBe(true);
    expect(ahead[0].date).toBe(today);
    expect(demo.meets.some((m) => m.date > today)).toBe(true);
    expect(demo.bodyweights.every((w) => w.date < today)).toBe(true);
    expect(past[0].date).toBe(addDays(today, -105));
  });

  it('has every kind of set there is to look at', () => {
    const sets = demo.sessions.flatMap((s) => s.exercises.flatMap((e) => e.performed));
    expect(sets.filter((x) => x.state === 'done').every(isComplete)).toBe(true);
    expect(new Set(sets.map((x) => x.state))).toEqual(new Set(['done', 'pending', 'skipped']));
    const units = sets.flatMap((x) => (x.load?.kind === 'weight' ? [x.load.unit] : []));
    expect(new Set(units)).toEqual(new Set(['kg', 'lb', 'pins']));
    expect(sets.some((x) => x.load?.kind === 'time')).toBe(true);
  });
});

it('is the same log whenever it is asked for on one day', () => {
  const at = (time: string) => demoLog(new Date(`2026-12-31T${time}`));
  expect(at('07:00')).toEqual(at('22:30'));
});
