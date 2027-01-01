import { describe, expect, it } from 'vitest';
import exercisesCsv from '../src/library/exercises.csv?raw';
import musclesCsv from '../src/library/muscles.csv?raw';
import { parseExercises, parseMuscles } from '../src/library/parse';
import type { Session } from '../src/model';
import { programLabel } from '../src/ui/format';
import { newSession } from '../src/ui/session';
import { setLabel, addTemplateExercise, newTemplate } from '../src/ui/template';
import {
  isPlanned,
  lastFinished,
  lastSessionLine,
  nextPlan,
  planDay,
  plansOf,
  sessionName,
  templateLine,
  templatePlace,
  toldApart,
  weekDays,
} from '../src/ui/train';

const muscles = parseMuscles(musclesCsv);
const library = parseExercises(exercisesCsv, new Set(muscles.map((m) => m.id)));
const squat = library.find((e) => e.id === 'low_bar_squat')!;
const row = library.find((e) => e.id === 'barbell_row')!;

// Monday 5 October 2026.
const TODAY = '2026-10-05';

function session(id: string, date: string, patch: Partial<Session> = {}): Session {
  return {
    ...newSession({
      id,
      at: new Date(`${date}T18:00:00`),
      tz: 'UTC',
      deviceId: 'p',
      planned: true,
    }),
    date,
    ...patch,
  };
}

const finished = (id: string, date: string, minutes = 54): Session =>
  session(id, date, {
    started_at: new Date(`${date}T18:00:00`).toISOString(),
    ended_at: new Date(new Date(`${date}T18:00:00`).getTime() + minutes * 60_000).toISOString(),
  });

describe('which plans are due', () => {
  const sessions = [
    session('far', '2026-10-20'),
    session('wed', '2026-10-07'),
    session('today', TODAY),
    session('old', '2026-10-01'),
    session('fri', '2026-10-09'),
    session('next', '2026-10-12'),
    finished('done', '2026-10-02'),
    session('started', TODAY, { started_at: '2026-10-05T07:00:00.000Z' }),
  ];

  it('sorts them into today, overdue, this week and ahead', () => {
    const plans = plansOf(sessions, TODAY);
    expect(plans.today.map((s) => s.id)).toEqual(['today']);
    expect(plans.overdue.map((s) => s.id)).toEqual(['old']);
    expect(plans.thisWeek.map((s) => s.id)).toEqual(['wed', 'fri']);
    expect(plans.ahead.map((s) => s.id)).toEqual(['next', 'far']);
  });

  it('counts only sessions never started as plans', () => {
    expect(isPlanned(sessions[6])).toBe(false);
    expect(isPlanned(sessions[7])).toBe(false);
    expect(isPlanned(sessions[2])).toBe(true);
  });

  it('keeps Sunday in the week that began on Monday', () => {
    const plans = plansOf([session('sun', '2026-10-11')], TODAY);
    expect(plans.thisWeek).toHaveLength(1);
    expect(plansOf([session('sun', '2026-10-11')], '2026-10-11').today).toHaveLength(1);
  });
});

describe('the last session', () => {
  it('is the latest finished one, by date then start', () => {
    const list = [
      finished('a', '2026-10-01'),
      finished('b', '2026-10-02'),
      session('plan', '2026-10-03'),
    ];
    expect(lastFinished(list)?.id).toBe('b');
    expect(lastFinished([session('plan', '2026-10-03')])).toBeNull();
  });

  it('reads as a line, with a weekday while that is unambiguous', () => {
    const friday = finished('f', '2026-10-02');
    friday.exercises = [
      {
        id: 'e',
        exercise_id: 'bench',
        rest_s: null,
        prescribed: [],
        notes: null,
        performed: Array.from({ length: 7 }, (_, i) => ({
          id: `s${i}`,
          prescribed_id: null,
          state: 'done' as const,
          reps: 5,
          rpe: 8,
          load: { kind: 'weight' as const, value: 90, unit: 'kg' as const },
          is_warmup: false,
          notes: null,
        })),
      },
    ];
    expect(lastSessionLine(friday, TODAY)).toBe('Last session Friday, 54 min, 7 sets');
    expect(lastSessionLine(friday, '2026-10-03')).toBe('Last session yesterday, 54 min, 7 sets');
    expect(lastSessionLine(friday, '2026-10-15')).toBe('Last session 2 October, 54 min, 7 sets');
  });

  it('leaves out minutes it cannot know', () => {
    const past = { ...finished('p', '2026-10-02'), time_precision: 'date_only' as const };
    expect(lastSessionLine(past, TODAY)).toBe('Last session Friday, 0 sets');
  });
});

describe('the plan put first', () => {
  const next = (...dates: string[]) =>
    nextPlan(
      plansOf(
        dates.map((d) => session(d, d)),
        TODAY,
      ),
    )?.id;

  it('is today’s, else the soonest to come', () => {
    expect(next('2026-10-20', '2026-10-07', TODAY, '2026-10-01')).toBe(TODAY);
    expect(next('2026-10-20', '2026-10-07', '2026-10-01')).toBe('2026-10-07');
    expect(next('2026-10-20', '2026-10-01')).toBe('2026-10-20');
  });

  it('is one missed only when nothing is to come, the latest missed first', () => {
    expect(next('2026-09-01', '2026-10-01')).toBe('2026-10-01');
    expect(next()).toBeUndefined();
  });

  it('says when it is for', () => {
    expect(planDay(TODAY, TODAY)).toBe('Today');
    expect(planDay('2026-10-06', TODAY)).toBe('Tomorrow');
    expect(planDay('2026-10-09', TODAY)).toBe('Friday 9 October');
    expect(planDay('2026-10-01', TODAY)).toBe('Thursday 1 October, not started');
  });
});

describe('the week', () => {
  it('runs Sunday to Saturday around today, with what is on each day', () => {
    const days = weekDays([finished('done', '2026-10-04'), session('plan', '2026-10-09')], TODAY);
    expect(days.map((d) => d.day)).toEqual([4, 5, 6, 7, 8, 9, 10]);
    expect(days.map((d) => d.today)).toEqual([false, true, false, false, false, false, false]);
    expect(days[0].sessions).toEqual(['done']);
    expect(days[5].planned).toEqual(['plan']);
  });

  it('crosses the end of a month and of a year', () => {
    expect(weekDays([], '2026-12-31').map((d) => d.date)).toEqual([
      '2026-12-27',
      '2026-12-28',
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
    ]);
    expect(weekDays([], '2027-01-01')[0].date).toBe('2026-12-27');
  });

  it('tells sessions of the same name apart in a day’s menu', () => {
    expect(toldApart(['Squat', 'Bench', 'Squat'])).toEqual(['Squat', 'Bench', 'Squat (2)']);
  });
});

describe('what a plan is called', () => {
  const plan = (...ids: string[]) => ({
    exercises: ids.map((exercise_id) => ({
      id: exercise_id,
      exercise_id,
      rest_s: null,
      prescribed: [],
      performed: [],
      notes: null,
    })),
  });

  it('names the lifts it trains', () => {
    expect(sessionName(plan('low_bar_squat', 'bench', 'romanian_deadlift'), library)).toBe(
      'Squat, bench and deadlift',
    );
    expect(sessionName(plan('low_bar_squat', 'bench'), library)).toBe('Squat and bench');
    expect(sessionName(plan('paused_squat', 'low_bar_squat'), library)).toBe('Squat');
  });

  it('falls back to the first exercises when none is a competition lift', () => {
    expect(row.base_lift).toBeNull();
    expect(sessionName(plan('barbell_row', 'plank', 'pullup'), library)).toBe(
      'Barbell Row and Plank',
    );
    expect(sessionName(plan(), library)).toBe('Empty session');
  });
});

describe('a template in a list', () => {
  it('shows its program label, else what it holds', () => {
    const t = newTemplate({ id: 'x', name: 'Squat day', at: new Date() });
    expect(templateLine(t)).toBe('Nothing in it yet');
    const one = addTemplateExercise(t, squat);
    expect(templateLine(one)).toBe('1 exercise');
    expect(templateLine(addTemplateExercise(one, row))).toBe('2 exercises');
    const labelled = setLabel(one, { name: 'Rebuild', block: 2, week: 3, day: 1 });
    expect(templateLine(labelled)).toBe(programLabel(labelled.label));
  });

  it('shows only its place inside its program’s folder', () => {
    const t = newTemplate({ id: 'x', name: 'Squat day', at: new Date() });
    const label = { name: 'Rebuild', block: 2 };
    expect(templatePlace(setLabel(t, { ...label, week: 6, day: 1, weekday: 'monday' }))).toBe(
      'Week 6, day 1, Mon',
    );
    expect(templatePlace(setLabel(t, { ...label, day: 2 }))).toBe('Day 2');
    expect(templatePlace(setLabel(addTemplateExercise(t, squat), label))).toBe('1 exercise');
  });
});
