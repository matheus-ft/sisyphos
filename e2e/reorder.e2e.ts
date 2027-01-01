// Carrying things to another place by hand: sets, exercises and rows of
// targets, with real touches, and everything else the same finger can do.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { openSeeded, savedSession, savedTemplates } from './seed.ts';

interface Point {
  x: number;
  y: number;
}

/** One finger, or more: what the browser gets from a real screen, scrolling and all. */
async function finger(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  let at: Point = { x: 0, y: 0 };
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel', points: Point[]) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: points.map((p, id) => ({ ...p, id })),
    });
  return {
    async down(p: Point) {
      at = p;
      await send('touchStart', [p]);
    },
    async move(to: Point, steps = 12) {
      const from = at;
      for (let i = 1; i <= steps; i++) {
        at = {
          x: from.x + ((to.x - from.x) * i) / steps,
          y: from.y + ((to.y - from.y) * i) / steps,
        };
        await send('touchMove', [at]);
        await page.waitForTimeout(16);
      }
    },
    up: () => send('touchEnd', []),
    lose: () => send('touchCancel', []),
    second: (p: Point) => send('touchStart', [at, p]),
    get at() {
      return at;
    },
  };
}

async function middle(of: Locator): Promise<Point> {
  const box = (await of.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Once the page is at rest: after a flick it glides on, even through a scroll set by script. */
async function still(page: Page): Promise<void> {
  const at = () => page.evaluate(() => window.scrollY);
  let was = await at();
  await expect(async () => {
    await page.waitForTimeout(150);
    const before = was;
    was = await at();
    expect(was).toBe(before);
  }).toPass();
}

const menu = (page: Page) => page.getByRole('menu');
const layer = (page: Page) => page.locator('.page [data-reorder]');
const moved = (page: Page, what: string) =>
  page.getByRole('status').filter({ hasText: new RegExp(`^Moved\\s*${what}`) });

/** Holds it until its menu opens, as a hold always has. */
async function hold(page: Page, what: Locator) {
  await page.waitForTimeout(500);
  // Clear of the bar and the composer, once any scroll the screen began by itself has ended.
  await what.evaluate((el) => el.scrollIntoView({ block: 'nearest', behavior: 'instant' }));
  const touch = await finger(page);
  await touch.down(await middle(what));
  await expect(menu(page)).toBeVisible();
  return touch;
}

async function startPlan(page: Page): Promise<string> {
  await openSeeded(page);
  await page.getByRole('button', { name: 'Start session' }).click();
  await expect(page.getByRole('region', { name: 'Set 1 of 3' })).toBeVisible();
  return page.url().split('/session/')[1];
}

async function openTemplate(page: Page): Promise<void> {
  await openSeeded(page);
  await page.getByRole('button', { name: 'Rebuild 1', exact: true }).click();
  await page.getByRole('button', { name: /^Squat and bench/ }).click();
  await expect(page).toHaveURL(/#\/template\//);
}

interface Stored {
  exercises: { exercise_id: string; notes: string | null; performed: { id: string }[] }[];
}
const session = async (page: Page, id: string) =>
  (await savedSession(page, id)) as unknown as Stored;
const setIds = async (page: Page, id: string) =>
  (await session(page, id)).exercises[0].performed.map((s) => s.id);
const lifts = async (page: Page, id: string) =>
  (await session(page, id)).exercises.map((e) => e.exercise_id);
const template = async (page: Page) => (await savedTemplates(page))[0];
const planned = async (page: Page) => (await template(page)).exercises.map((e) => e.exercise_id);
const setRow = (page: Page, n: number) =>
  page
    .getByRole('region', { name: 'Low-Bar Squat' })
    .getByRole('button', { name: new RegExp(`^Set ${n},`) });
const head = (page: Page, name: string) => page.getByRole('heading', { name, exact: true });

test('a set is carried to another place, and Undo keeps what was done since', async ({ page }) => {
  const id = await startPlan(page);
  const [a, b, c] = await setIds(page, id);

  const touch = await hold(page, setRow(page, 1));
  const to = await middle(setRow(page, 3));
  await touch.move({ x: to.x, y: to.y + 4 });
  // Carrying, not choosing: the menu is gone, and nothing is saved before the drop.
  await expect(menu(page)).toHaveCount(0);
  expect(await setIds(page, id)).toEqual([a, b, c]);
  await touch.up();
  await expect.poll(() => setIds(page, id)).toEqual([b, c, a]);
  await expect(moved(page, 'Set 1')).toBeVisible();
  await expect(page.locator('[data-lifted], [data-aside], [data-settling]')).toHaveCount(0);

  await page.getByRole('button', { name: 'Add set' }).click();
  await expect.poll(async () => (await setIds(page, id)).length).toBe(4);
  const added = (await setIds(page, id))[3];
  await moved(page, 'Set 1').getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => setIds(page, id)).toEqual([a, b, c, added]);
});

test('an exercise is carried among the names of the others', async ({ page }) => {
  const id = await startPlan(page);
  expect(await lifts(page, id)).toEqual(['low_bar_squat', 'bench', 'romanian_deadlift']);

  const touch = await hold(page, head(page, 'Low-Bar Squat'));
  await touch.move({ x: touch.at.x, y: touch.at.y + 20 }, 3);
  await expect(menu(page)).toHaveCount(0);
  await expect(layer(page)).toHaveText([/^Low-Bar Squat/, /^Bench Press/, /^Romanian Deadlift/]);
  // Under the finger from the start.
  expect(Math.abs((await middle(layer(page).first())).y - touch.at.y)).toBeLessThan(6);
  const last = await middle(layer(page).nth(2));
  await touch.move({ x: last.x, y: last.y + 4 });
  await touch.up();
  await expect.poll(() => lifts(page, id)).toEqual(['bench', 'romanian_deadlift', 'low_bar_squat']);
  await expect(layer(page)).toHaveCount(0);
  await expect(head(page, 'Low-Bar Squat')).toBeInViewport();

  await moved(page, 'Low-Bar Squat').getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => lifts(page, id)).toEqual(['low_bar_squat', 'bench', 'romanian_deadlift']);
});

test('an exercise and a row of targets are carried in a template', async ({ page }) => {
  await openTemplate(page);
  const squat = page.getByRole('region', { name: 'Low-Bar Squat' });
  const reps = async () =>
    (await template(page)).exercises
      .find((e) => e.exercise_id === 'low_bar_squat')!
      .prescribed.map((p) => (p as unknown as { rpe: number[] }).rpe[0]);
  expect(await reps()).toEqual([8, 7, 7]);

  // Two sets that ask the same are one row, and go together.
  let touch = await hold(page, squat.getByRole('button', { name: /^2 sets of 5/ }));
  const above = await middle(squat.getByRole('button', { name: /^1 set of 5/ }));
  await touch.move({ x: above.x, y: above.y - 4 });
  await touch.up();
  await expect.poll(reps).toEqual([7, 7, 8]);
  await moved(page, 'sets of\\s*Low-Bar Squat').getByRole('button', { name: 'Undo' }).click();
  await expect.poll(reps).toEqual([8, 7, 7]);

  touch = await hold(page, head(page, 'Romanian Deadlift'));
  await touch.move({ x: touch.at.x, y: touch.at.y - 20 }, 3);
  const first = await middle(layer(page).first());
  await touch.move({ x: first.x, y: first.y - 4 });
  await touch.up();
  await expect.poll(() => planned(page)).toEqual(['romanian_deadlift', 'low_bar_squat', 'bench']);
  await expect(head(page, 'Romanian Deadlift')).toBeInViewport();

  // A name and another exercise's place changed since stay changed.
  await page.getByRole('button', { name: 'More for Bench Press' }).click();
  await page.getByRole('menuitem', { name: 'Move up' }).click();
  await expect.poll(() => planned(page)).toEqual(['romanian_deadlift', 'bench', 'low_bar_squat']);
  await moved(page, 'Romanian Deadlift').getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => planned(page)).toEqual(['bench', 'romanian_deadlift', 'low_bar_squat']);
});

test('held and let go, the menu stays; it still moves things without a drag', async ({ page }) => {
  const id = await startPlan(page);
  const [a, b, c] = await setIds(page, id);
  let touch = await hold(page, setRow(page, 1));
  // A finger is never quite still.
  await touch.move({ x: touch.at.x + 2, y: touch.at.y + 3 }, 2);
  await touch.up();
  await page.waitForTimeout(400);
  await expect(menu(page)).toBeVisible();
  await page.getByRole('menuitem', { name: 'Move down' }).click();
  await expect.poll(() => setIds(page, id)).toEqual([b, a, c]);

  touch = await hold(page, head(page, 'Bench Press'));
  await touch.up();
  await expect(menu(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu(page)).toHaveCount(0);
});

test('a flick scrolls, a swipe slides the row, a tap picks it', async ({ page }) => {
  const id = await startPlan(page);
  const before = await setIds(page, id);
  await page.waitForTimeout(500);
  const touch = await finger(page);
  const from = await middle(setRow(page, 3));
  await touch.down(from);
  await touch.move({ x: from.x, y: from.y - 200 }, 8);
  await touch.up();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(100);
  await expect(menu(page)).toHaveCount(0);
  await still(page);
  await page.evaluate(() => window.scrollTo(0, 0));

  await touch.down(await middle(setRow(page, 2)));
  await touch.move({ x: touch.at.x - 110, y: touch.at.y });
  await touch.up();
  // The second row and no other: a tap on a row that is open only closes it.
  const open = page.locator('.swipe.open');
  await expect(open.getByRole('button', { name: 'Skip', exact: true })).toBeVisible();
  await expect(open.getByRole('button', { name: /^Set 2/ })).toBeVisible();

  // As long as a finger takes to come back: on Linux, Chromium makes no click of a tap right after a swipe.
  await page.waitForTimeout(1000);
  await page.touchscreen.tap(from.x, (await middle(setRow(page, 3))).y);
  await expect(page.getByRole('region', { name: 'Set 3 of 3' })).toBeVisible();
  expect(await setIds(page, id)).toEqual(before);
});

test('a drag called off puts everything back and saves nothing', async ({ page }) => {
  test.slow(); // Eight drags, each held as long as a finger holds.
  const id = await startPlan(page);
  const before = JSON.stringify(await session(page, id));
  const calledOff = {
    'taken by the phone': (touch: Awaited<ReturnType<typeof finger>>) => touch.lose(),
    'a second finger': async (touch: Awaited<ReturnType<typeof finger>>) => {
      await touch.second({ x: 40, y: 700 });
      await touch.up();
    },
    Escape: async (touch: Awaited<ReturnType<typeof finger>>) => {
      await page.keyboard.press('Escape');
      await touch.move({ x: touch.at.x, y: touch.at.y + 30 }, 3);
      await touch.up();
    },
    Back: async (touch: Awaited<ReturnType<typeof finger>>) => {
      await page.goBack();
      await touch.up();
    },
  };
  for (const [how, end] of Object.entries(calledOff)) {
    await test.step(how, async () => {
      for (const what of [setRow(page, 1), head(page, 'Low-Bar Squat')]) {
        const touch = await hold(page, what);
        await touch.move({ x: touch.at.x, y: touch.at.y + 130 });
        await expect(page.locator('[data-carried]')).toHaveCount(1);
        await end(touch);
        await expect(page.locator('[data-carried], [data-aside]')).toHaveCount(0);
        await expect(layer(page)).toHaveCount(0);
        await expect(menu(page)).toHaveCount(0);
        await expect(setRow(page, 1)).toBeVisible();
      }
    });
  }
  await expect(page.getByRole('status').filter({ hasText: 'Moved' })).toHaveCount(0);
  expect(JSON.stringify(await session(page, id))).toBe(before);
});

test('a list a sync changes under the finger is let go of, and nothing is moved', async ({
  page,
}) => {
  const id = await startPlan(page);
  const [a, , c] = await setIds(page, id);
  const touch = await hold(page, setRow(page, 1));
  await touch.move({ x: touch.at.x, y: (await middle(setRow(page, 3))).y + 4 });
  await expect(page.locator('[data-carried]')).toHaveCount(1);
  // One of the sets it is carried among is gone, as another device would have it.
  await page.evaluate(async (which) => {
    type Mine = { id: string; exercises: { performed: unknown[] }[] };
    const app = window.__sisyphos! as unknown as {
      sessions: Mine[];
      save(s: unknown): Promise<boolean>;
    };
    const mine = app.sessions.find((s) => s.id === which)!;
    const [first, ...rest] = mine.exercises;
    const kept = { ...first, performed: first.performed.filter((_, i) => i !== 1) };
    await app.save({ ...mine, exercises: [kept, ...rest] });
  }, id);
  await expect(page.locator('[data-carried]')).toHaveCount(0);
  await touch.up();
  await page.waitForTimeout(400);
  expect(await setIds(page, id)).toEqual([a, c]);
  await expect(moved(page, '')).toHaveCount(0);
});

test('a swipe the phone takes away runs nothing', async ({ page }) => {
  const id = await startPlan(page);
  const before = await setIds(page, id);
  await page.waitForTimeout(500);
  const at = await middle(setRow(page, 2));
  const touch = await finger(page);
  await touch.down({ x: at.x + 160, y: at.y });
  await touch.move({ x: at.x - 160, y: at.y });
  await expect(page.locator('.sliding')).toHaveCount(1);
  await touch.lose();
  await expect(page.locator('.sliding')).toHaveCount(0);
  await page.waitForTimeout(400);
  expect(await setIds(page, id)).toEqual(before);
});

test('the page keeps still under what is carried, and scrolls near its edges', async ({ page }) => {
  const id = await startPlan(page);
  for (let i = 0; i < 9; i++) await page.getByRole('button', { name: 'Add set' }).click();
  await expect.poll(async () => (await setIds(page, id)).length).toBe(12);
  await page.evaluate(() => window.scrollTo(0, 0));
  const first = (await setIds(page, id))[0];

  const touch = await hold(page, setRow(page, 1));
  await touch.move({ x: touch.at.x, y: touch.at.y + 60 });
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  const composer = (await page.getByRole('region', { name: 'Set 1 of 12' }).boundingBox())!;
  await touch.move({ x: touch.at.x, y: composer.y - 4 });
  // Held there, it comes to the end of the list, and stops.
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(200);
  let y = -1;
  await expect
    .poll(async () => {
      const was = y;
      y = await page.evaluate(() => window.scrollY);
      return y === was;
    })
    .toBe(true);
  await touch.up();
  await expect.poll(async () => (await setIds(page, id)).at(-1)).toBe(first);
});

test('with less motion asked for, things are carried all the same', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const id = await startPlan(page);
  const [a, b, c] = await setIds(page, id);
  let touch = await hold(page, setRow(page, 3));
  const to = await middle(setRow(page, 1));
  await touch.move({ x: to.x, y: to.y - 4 });
  await touch.up();
  await expect.poll(() => setIds(page, id)).toEqual([c, a, b]);
  await expect(page.locator('[data-lifted], [data-aside], [data-settling]')).toHaveCount(0);

  touch = await hold(page, head(page, 'Low-Bar Squat'));
  await touch.move({ x: touch.at.x, y: touch.at.y + 70 });
  await touch.up();
  await expect.poll(() => lifts(page, id)).toEqual(['bench', 'low_bar_squat', 'romanian_deadlift']);
  await expect(layer(page)).toHaveCount(0);
});

test('nothing in a finished session is carried', async ({ page }) => {
  await openSeeded(page);
  const id = await page.evaluate(() => {
    const app = window.__sisyphos! as unknown as {
      sessions: { id: string; ended_at: string | null }[];
    };
    return app.sessions.findLast((s) => s.ended_at !== null)!.id;
  });
  await page.goto(`/#/session/${id}`);
  const before = JSON.stringify(await session(page, id));
  for (const what of [
    page.getByRole('button', { name: /^Set 1, / }).first(),
    head(page, 'Bench Press'),
  ]) {
    const touch = await hold(page, what);
    await touch.move({ x: touch.at.x, y: touch.at.y + 120 });
    await expect(page.locator('[data-carried]')).toHaveCount(0);
    await touch.up();
    await expect(menu(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(menu(page)).toHaveCount(0);
  }
  expect(JSON.stringify(await session(page, id))).toBe(before);
});
