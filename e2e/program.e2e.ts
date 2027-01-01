// A program seen as weeks: weeks added from one with a scheme and taken back, a
// week planned on its days, one exercise carried through the later weeks, and a
// template on its own made the first week of a program.
import { expect, test, type Page } from '@playwright/test';
import {
  dayFromToday,
  openSeeded,
  pickCalendarDay,
  savedSessions,
  savedTemplates,
  seedProgram,
} from './seed.ts';

const undo = (page: Page) => page.getByRole('button', { name: 'Undo', exact: true });

/** From Train, through the folder's first row. */
async function openProgram(page: Page): Promise<void> {
  await openSeeded(page);
  await seedProgram(page);
  await page.getByRole('button', { name: 'Peaking 3', exact: true }).click();
  await page.getByRole('button', { name: /^Weeks and stress 1 week, \d/ }).click();
  await expect(page).toHaveURL(/#\/program\/Peaking$/);
}

async function chooseFrom(page: Page, menu: string, item: string): Promise<void> {
  await page.getByRole('button', { name: menu, exact: true }).click();
  await page.getByRole('menuitem', { name: item, exact: true }).click();
}

/** "W2 heavy squat: 3×5@7.5 4×5@7.5" of each template of the program, as written. */
async function written(page: Page): Promise<string[]> {
  const mine = (await savedTemplates(page)).filter((t) => t.label.name === 'Peaking');
  return mine
    .sort((a, b) => a.label.week! - b.label.week! || a.label.day! - b.label.day!)
    .map((t) => {
      const asks = t.exercises.map(({ prescribed }) => {
        const [first] = prescribed;
        const w = first.load.weight;
        const load = w.mode === 'absolute' ? w.kg[0] : w.mode === 'pct_1rm' ? `${w.pct[0]}` : '';
        return `${prescribed.length}×${first.reps![0]}${load && ` ${load}`} @${first.rpe![0]}`;
      });
      return `${t.name}: ${asks.join(', ')}`;
    });
}

const addWeeks = (page: Page) => page.getByRole('dialog', { name: 'Add weeks' });
const WEEK_ONE = [
  'W1 heavy squat: 3×5 100 @7, 4×5 @7',
  'W1 deadlift: 3×3 0.75 @7, 3×10 @8',
  'W1 bench: 5×3 @7, 3×4 @6.5',
];

test('weeks are written from one, each with its own numbers, and taken back', async ({ page }) => {
  await openProgram(page);
  await page.getByRole('button', { name: 'Add weeks' }).click();
  const sheet = addWeeks(page);
  // The block as it would be, before anything is written.
  await expect(sheet.getByRole('button', { name: /^Week 4, stress/ })).toBeVisible();
  await sheet
    .getByRole('group', { name: 'Week 4 is a week to' })
    .getByRole('button', { name: 'Deload' })
    .click();
  await sheet.getByRole('button', { name: /^Low-Bar Squat/ }).click();
  await sheet.getByRole('button', { name: 'More Sets' }).click();
  await expect(sheet.getByText('5×5 105 kg @7')).toBeVisible();

  // Closed by mistake: nothing written, and what was chosen comes back.
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(sheet).toHaveCount(0);
  expect(await written(page)).toEqual(WEEK_ONE);
  await page.getByRole('button', { name: 'Keep editing' }).click();
  await expect(sheet.getByText('5×5 105 kg @7')).toBeVisible();

  await sheet.getByRole('button', { name: 'Add 3 weeks' }).click();
  await expect(page.getByText('9 templates added')).toBeVisible();
  const all = [
    ...WEEK_ONE,
    'W2 heavy squat: 4×5 102.5 @7, 4×5 @7.5',
    'W2 deadlift: 3×3 0.775 @7, 3×10 @8',
    'W2 bench: 5×3 @7.5, 3×4 @7',
    'W3 heavy squat: 5×5 105 @7, 4×5 @8',
    'W3 deadlift: 3×3 0.8 @7, 3×10 @8',
    'W3 bench: 5×3 @8, 3×4 @7.5',
    'W4 heavy squat: 2×5 90 @5, 3×5 @5',
    'W4 deadlift: 2×3 0.675 @5, 2×10 @6',
    'W4 bench: 3×3 @5, 2×4 @5',
  ];
  expect(await written(page)).toEqual(all);

  // One changed since stays when the rest is taken back.
  await page.evaluate(async () => {
    const app = window.__sisyphos! as unknown as {
      templates: { name: string }[];
      saveTemplate(t: unknown): Promise<boolean>;
    };
    const mine = app.templates.find((t) => t.name === 'W3 bench')!;
    await app.saveTemplate({ ...mine, intention: 'Paused' });
  });
  await undo(page).click();
  await expect(page.getByText('1 kept, since changed or used')).toBeVisible();
  expect(await written(page)).toEqual([...WEEK_ONE, 'W3 bench: 5×3 @8, 3×4 @7.5']);
});

test('a week is planned on its days, and taken back but for what was begun', async ({ page }) => {
  await openProgram(page);
  const plans = async () =>
    (await savedSessions(page))
      .filter((s) => s.label.name === 'Peaking')
      .map((s) => ({ day: s.label.day, date: s.date }))
      .sort((a, b) => a.day! - b.day!);
  /** The weekday of a date, Monday 0. */
  const weekday = (date: string) => (new Date(`${date}T12:00:00`).getDay() + 6) % 7;

  await page.getByRole('button', { name: 'Plan this week' }).click();
  const sheet = page.getByRole('dialog', { name: 'Plan week 1' });
  await sheet.getByRole('button', { name: 'Next week', exact: true }).click();
  // One day moved, with the app's calendar, to a day that already has a session.
  await sheet.getByRole('button', { name: /^W1 bench/ }).click();
  const calendar = page.getByRole('dialog', { name: 'Pick a day to plan' });
  await pickCalendarDay(calendar, dayFromToday(0), 'Next month');
  await expect(sheet.getByText(/^Also that day: /)).toBeVisible();
  await sheet.getByRole('button', { name: 'Plan', exact: true }).click();
  await expect(page.getByText('3 sessions planned')).toBeVisible();
  await expect(page).toHaveURL(/#\/program\/Peaking$/);

  const made = await plans();
  expect(made.map((p) => p.day)).toEqual([1, 2, 3]);
  expect(made.slice(0, 2).map((p) => weekday(p.date))).toEqual([0, 2]);
  expect(made[0].date > dayFromToday(0)).toBe(true);
  expect(made[2].date).toBe(dayFromToday(0));

  // Begun since: the undo leaves it.
  await page.evaluate(async () => {
    type Mine = { label: { name: string; day: number }; started_at: string | null };
    const app = window.__sisyphos! as unknown as {
      sessions: Mine[];
      save(s: unknown): Promise<boolean>;
    };
    const mine = app.sessions.find((s) => s.label.name === 'Peaking' && s.label.day === 3)!;
    await app.save({ ...mine, started_at: new Date().toISOString() });
  });
  await undo(page).click();
  await expect(page.getByText('1 kept, since begun or changed')).toBeVisible();
  expect((await plans()).map((p) => p.day)).toEqual([3]);
});

test('a week planned already is not planned twice by a second tap', async ({ page }) => {
  await openProgram(page);
  const button = page.getByRole('button', { name: 'Plan this week' });
  const sheet = page.getByRole('dialog', { name: 'Plan week 1' });
  await button.click();
  await sheet.getByRole('button', { name: 'Next week', exact: true }).click();
  await sheet.getByRole('button', { name: 'Plan', exact: true }).click();
  await expect(page.getByText('3 sessions planned')).toBeVisible();
  await button.click();
  await expect(sheet.getByText(/^Already planned for /)).toHaveCount(3);
  await expect(sheet.getByRole('button', { name: 'Plan', exact: true })).toBeDisabled();
});

test('a program with no templates goes back to Train', async ({ page }) => {
  await openSeeded(page);
  await page.goto('/#/program/Nothing');
  await expect(page).toHaveURL(/#\/train$/);
});

test('one exercise is carried through the later weeks, and only that taken back', async ({
  page,
}) => {
  await openProgram(page);
  await page.getByRole('button', { name: 'Add weeks' }).click();
  await addWeeks(page).getByRole('button', { name: 'Add 3 weeks' }).click();
  await expect(page.getByText('9 templates added')).toBeVisible();
  const before = await written(page);
  await page
    .getByRole('region', { name: 'Stress by week' })
    .getByRole('button', { name: /^Week 1, stress/ })
    .click();
  await page.getByRole('button', { name: /^W1 heavy squat/ }).click();

  await chooseFrom(page, 'More for Low-Bar Squat', 'Progress over the weeks');
  const sheet = page.getByRole('dialog', { name: 'Low-Bar Squat, over the weeks' });
  await sheet.getByRole('button', { name: 'More Load' }).click();
  await sheet
    .getByRole('group', { name: 'Week 3 is a week to' })
    .getByRole('button', { name: 'Repeat' })
    .click();
  await sheet.getByRole('button', { name: 'Save' }).click();
  // Week 3 already asked what it asks when it repeats week 2.
  await expect(page.getByText('2 weeks changed for')).toBeVisible();
  // The toast before it is still on its way out.
  await expect(page.getByText('9 templates added')).toHaveCount(0);
  const squats = async () =>
    (await written(page)).filter((t) => t.includes('heavy squat')).map((t) => t.split(', ')[0]);
  expect(await squats()).toEqual([
    'W1 heavy squat: 3×5 100 @7',
    'W2 heavy squat: 3×5 105 @7',
    'W3 heavy squat: 3×5 105 @7',
    'W4 heavy squat: 3×5 110 @7',
  ]);

  // The strip leads to the same exercise a week on; what is done there since stays.
  await page
    .getByRole('region', { name: 'Low-Bar Squat' })
    .getByRole('button', { name: /^Week 2, 3×5 105 kg @7/ })
    .click();
  await expect(page.getByRole('heading', { name: 'W2 heavy squat' })).toBeVisible();
  await page.getByRole('textbox', { name: 'What this session is for' }).fill('Belt on');
  await page.getByRole('textbox', { name: 'What this session is for' }).blur();
  await undo(page).click();
  await expect.poll(() => written(page)).toEqual(before);
  const second = (await savedTemplates(page)).find((t) => t.name === 'W2 heavy squat');
  expect((second as unknown as { intention: string }).intention).toBe('Belt on');

  // Back is where the first of the weeks was opened from.
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page).toHaveURL(/#\/program\/Peaking$/);
});

test('a template on its own becomes week 1 of a program', async ({ page }) => {
  await openSeeded(page);
  await page.evaluate(async () => {
    const app = window.__sisyphos! as unknown as {
      templates: unknown[];
      saveTemplate(t: unknown): Promise<boolean>;
    };
    const label = { name: null, block: null, week: null, day: null, weekday: null };
    await app.saveTemplate({ ...(app.templates[0] as object), label });
  });
  await page.getByRole('button', { name: /^Squat and bench/ }).click();
  await chooseFrom(page, 'More for this template', 'Repeat for more weeks');
  await page.getByRole('textbox', { name: 'Program' }).fill('Offseason');
  await page.getByRole('button', { name: 'Next' }).click();
  const sheet = addWeeks(page);
  await expect(sheet.getByRole('button', { name: /^Week 4, stress/ })).toBeVisible();
  // Until Add, nothing has changed, the label included.
  expect((await savedTemplates(page)).map((t) => t.label.name)).toEqual([null]);
  await sheet.getByRole('button', { name: 'Add 3 weeks' }).click();
  await expect(page.getByText('3 templates added')).toBeVisible();
  const weeks = async () =>
    (await savedTemplates(page)).map((t) => `${t.label.name} ${t.label.week}`).sort();
  expect(await weeks()).toEqual(['Offseason 1', 'Offseason 2', 'Offseason 3', 'Offseason 4']);
  await undo(page).click();
  await expect.poll(weeks).toEqual(['null null']);
});

test('one template of many that cannot be written is said, and written later', async ({ page }) => {
  await openProgram(page);
  await page.evaluate(() => {
    const log = window.__sisyphos!.storage!.log;
    const put = log.putTemplate.bind(log);
    let failed = false;
    log.putTemplate = async (template) => {
      if (failed) return put(template);
      failed = true;
      throw new Error('The disk is full');
    };
  });
  await page.getByRole('button', { name: 'Add weeks' }).click();
  await addWeeks(page).getByRole('button', { name: 'Add 3 weeks' }).click();
  await expect(page.getByText(/The disk is full/)).toBeVisible();
  // Shown all the same, and nothing claims it was saved.
  await expect(page.getByRole('button', { name: /^W2 bench/ })).toBeVisible();
  await expect(page.getByText('9 templates added')).toHaveCount(0);
  await expect.poll(async () => (await written(page)).length).toBe(12);
  await expect(page.getByText(/The disk is full/)).toHaveCount(0);
});
