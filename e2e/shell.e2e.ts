// Getting about: the tabs, what Back does, and the two states a launch can find.
import { expect, test, type Page } from '@playwright/test';
import { openSeeded, savedSessions } from './seed.ts';

test('opens without sync and reaches every tab', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/');
  await page.getByRole('button', { name: /without sync/i }).click();

  for (const [tab, hash, title] of [
    ['History', '#/history', 'Historia'],
    ['Progress', '#/progress', 'Athloi'],
    ['More', '#/more', 'Agora'],
    ['Train', '#/train', 'Askēsis'],
  ] as const) {
    await page.getByRole('link', { name: tab }).click();
    await expect(page).toHaveURL(new RegExp(`${hash}$`));
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
  }

  expect(errors).toEqual([]);
});

test('tabs are no steps back, and each is found where it was left', async ({ page }) => {
  await openSeeded(page);
  await page.getByRole('link', { name: 'History' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Historia');
  await page.evaluate(() => window.scrollTo(0, 900));
  await page.getByRole('link', { name: 'More' }).click();
  const steps = await page.evaluate(() => history.length);
  await page.getByRole('link', { name: 'History' }).click();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(900);
  expect(await page.evaluate(() => history.length)).toBe(steps);

  // The tab already shown goes to the top.
  await page.getByRole('link', { name: 'History' }).click();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
});

test('back in the same instant as opening a screen ends where the address says', async ({
  page,
}) => {
  await openSeeded(page);
  await page.getByRole('link', { name: 'History' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Historia' })).toBeVisible();
  await page.evaluate(() => {
    const app = (
      window as unknown as { __sisyphos: { go: (route: { name: string; page?: string }) => void } }
    ).__sisyphos;
    app.go({ name: 'more', page: 'records' });
    history.back();
  });
  await expect(page).toHaveURL(/#\/history$/);
  // The slide that was begun has ended by now.
  await page.waitForTimeout(700);
  await expect(page.getByRole('heading', { level: 1, name: 'Historia' })).toBeVisible();
});

test('back closes what is open and leaves the screen under it as it was', async ({ page }) => {
  await openSeeded(page);
  await page.getByRole('link', { name: 'History' }).click();
  await page
    .getByRole('link', { name: /Squat and bench/ })
    .or(page.getByRole('button', { name: /Squat and bench/ }))
    .first()
    .click();
  const main = page.getByRole('main');
  // Unlocked, which the screen forgets if it is ever put up anew.
  await main.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.getByRole('button', { name: 'Add an exercise' }).click();
  const picker = page.getByRole('dialog', { name: 'Add an exercise' });
  await expect(picker).toBeVisible();
  await page.goBack();
  await expect(picker).toBeHidden();
  await page.waitForTimeout(500);
  await expect(page).toHaveURL(/#\/session\//);
  await expect(main.getByRole('button', { name: 'Done', exact: true })).toBeVisible();
});

/** One conflict as a sync leaves it: the last weigh-in, deleted on another device. */
const seedConflict = (page: Page) =>
  page.evaluate(async () => {
    interface Reach {
      bodyweights: { date: string }[];
      storage: {
        store: {
          exclusive(
            fn: (store: { apply(ops: unknown[]): Promise<void> }) => Promise<void>,
          ): Promise<void>;
        };
        scheduler: { status(): Promise<unknown> };
      };
    }
    const app = window.__sisyphos as unknown as Reach;
    const { date } = app.bodyweights.at(-1)!;
    const text = JSON.stringify({
      id: `${date}-c0n1`,
      found_at: new Date().toISOString(),
      device_id: 'laptop',
      path: 'lifter/bodyweight.csv',
      key: { date },
      version: null,
    });
    await app.storage.store.exclusive((store) =>
      store.apply([{ op: 'content', path: `conflicts/${date}-c0n1.json`, text }]),
    );
    await app.storage.scheduler.status();
  });

test('a conflict is said on every screen, and during a session', async ({ page }) => {
  await openSeeded(page);
  await seedConflict(page);
  const notice = page.getByText('1 conflict to settle', { exact: true });
  await expect(notice).toBeVisible();
  const ids = await page.evaluate(() => {
    const app = window.__sisyphos as unknown as {
      templates: { id: string }[];
      sessions: { id: string; ended_at: string | null }[];
    };
    return {
      template: app.templates[0].id,
      session: app.sessions.findLast((s) => s.ended_at !== null)!.id,
    };
  });
  for (const hash of [
    `template/${ids.template}`,
    'exercise/bench',
    `session/${ids.session}`,
    'train',
  ]) {
    await page.goto(`/#/${hash}`);
    await expect(page).toHaveURL(new RegExp(`${hash}$`));
    await expect(notice).toHaveCount(1);
    await expect(notice).toBeVisible();
  }

  await page.getByRole('button', { name: 'Start session' }).click();
  await expect(page.getByRole('region', { name: 'Set 1 of 3' })).toBeVisible();
  await expect(notice).toBeVisible();
  await page.getByRole('link', { name: /1 conflict to settle\s*Review/ }).click();
  await expect(page).toHaveURL(/#\/more\/conflicts$/);
});

test('Train tells plans apart, starts a second one for today, and recalls the last session', async ({
  page,
}) => {
  await openSeeded(page);
  // The seed's own plan for today stands on the card; this is another, from the template.
  await page.evaluate(async () => {
    const app = window.__sisyphos!;
    await app.create(app.templates[0], { planned: true });
    app.go({ name: 'train' });
  });
  await expect(page.getByText(/^Last session .*54 min, 7 sets$/)).toBeVisible();
  const plan = page
    .getByRole('listitem')
    .filter({ hasText: 'Today, Rebuild, block 2, week 6, day 1' });
  await expect(plan).toBeVisible();
  await plan.getByRole('button', { name: /^Start / }).click();
  await expect(page).toHaveURL(/#\/session\//);
  await expect
    .poll(async () => (await savedSessions(page)).filter((s) => s.ended_at === null).length)
    .toBe(2);
  // With one under way, no other offers to start.
  await page.getByRole('button', { name: 'Minimise the session' }).click();
  await expect(page.getByRole('heading', { name: 'Planned' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Start / })).toHaveCount(0);
});
