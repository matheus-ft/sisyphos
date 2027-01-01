// The library, this phone's settings, sync and its setup, and settling conflicts.
import { expect, test, type Page } from '@playwright/test';
import { openSeeded, savedSettings } from './seed.ts';

// Nothing here may reach GitHub: a test that needs an answer from it gives its own.
test.beforeEach(async ({ context }) => {
  await context.route(/github\.com/, (route) => route.abort());
});

const more = (page: Page, name: 'library' | 'settings' | 'sync' | 'conflicts') =>
  page.goto(`/#/more/${name}`);

/** The slice of the app these tests reach into, beyond what seed.ts declares. */
interface Reach {
  sessions: { id: string; date: string; ended_at: string | null }[];
  bodyweights: { date: string }[];
  conflictNotice: boolean;
  storage: {
    store: {
      saveSettings(patch: Record<string, unknown>): Promise<void>;
      exclusive(
        fn: (store: { apply(ops: unknown[]): Promise<void> }) => Promise<void>,
      ): Promise<void>;
    };
    log: { getConflicts(): Promise<unknown[]> };
    scheduler: { status(): Promise<unknown> };
  };
}

/** Points the phone at a repo that does not exist, with a token that is none. */
const pretendSetUp = (page: Page) =>
  page.evaluate(async () => {
    const { storage } = window.__sisyphos as unknown as Reach;
    await storage.store.saveSettings({
      owner: 'demo',
      repo: 'sisyphos-log',
      branch: 'main',
      repo_id: 1,
      token: 'github_pat_not_a_real_token_0000',
    });
    await storage.scheduler.status();
  });

/** Two conflicts, as a sync leaves them: the last session changed elsewhere, a weigh-in deleted there. */
const seedConflicts = (page: Page) =>
  page.evaluate(async () => {
    const app = window.__sisyphos as unknown as Reach;
    const session = app.sessions.filter((s) => s.ended_at !== null).at(-1)!;
    const other = structuredClone(session) as Reach['sessions'][number] & {
      device_id: string;
      exercises: { performed: { is_warmup: boolean; reps: number }[] }[];
    };
    other.device_id = 'laptop';
    other.exercises[0].performed.filter((s) => !s.is_warmup)[1].reps = 1;
    const weighIn = app.bodyweights
      .map((b) => b.date)
      .sort()
      .at(-1)!;
    const record = { found_at: new Date().toISOString(), device_id: 'laptop' };
    const records = [
      {
        ...record,
        id: `${session.date}-c0n1`,
        path: `sessions/${session.date.slice(0, 4)}/${session.id}.json`,
        key: null,
        version: other,
      },
      {
        ...record,
        id: `${session.date}-c0n2`,
        path: 'lifter/bodyweight.csv',
        key: { date: weighIn },
        version: null,
      },
    ];
    await app.storage.store.exclusive((store) =>
      store.apply(
        records.map((r) => ({
          op: 'content',
          path: `conflicts/${r.id}.json`,
          text: JSON.stringify(r),
        })),
      ),
    );
    await app.storage.scheduler.status();
    app.conflictNotice = true;
  });

test.describe('the library', () => {
  test.beforeEach(async ({ page }) => {
    await openSeeded(page);
    await more(page, 'library');
  });

  test('is searched and filtered, and Back from an exercise finds it as it was', async ({
    page,
  }) => {
    await page.getByRole('button', { name: 'Kind', exact: true }).click();
    await page.getByRole('menuitemradio', { name: 'Variation' }).click();
    const kinds = page.locator('.kind');
    await expect(kinds.first()).toHaveText('Variation');
    expect(new Set(await kinds.allTextContents())).toEqual(new Set(['Variation']));

    await page.getByRole('searchbox', { name: 'Search exercises' }).fill('paused');
    await page.getByRole('button', { name: /^Paused Squat/ }).click();
    const sheet = page.getByRole('dialog', { name: 'Paused Squat' });
    await expect(sheet).toContainText('Close variation');
    await expect(sheet).toContainText('Quads');
    await expect(sheet).toContainText('opens a proposal on github.com');
    await sheet.getByRole('button', { name: 'History' }).click();
    await expect(page).toHaveURL(/#\/exercise\/paused_squat$/);

    await expect(page.getByRole('heading', { name: 'Paused Squat', level: 1 })).toBeVisible();

    await page.goBack();
    await expect(page.getByRole('searchbox', { name: 'Search exercises' })).toHaveValue('paused');
    await expect(page.getByRole('button', { name: 'Kind, Variation' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await page.getByRole('button', { name: 'Show all' }).click();
    await expect(page.getByRole('button', { name: /^Ab Wheel/ })).toBeVisible();
  });

  test('a new exercise says what is missing, is saved, and opens its proposal', async ({
    page,
    context,
  }) => {
    await page.getByRole('searchbox', { name: 'Search exercises' }).fill('Zercher Carry');
    await page.getByRole('button', { name: 'New exercise “Zercher Carry”' }).click();
    const form = page.getByRole('dialog', { name: 'New exercise' });
    const name = form.getByRole('textbox', { name: 'Name' });
    await expect(name).toHaveValue('Zercher Carry');
    await expect(form).toContainText('github.com');

    // Choosing in the form is not saving it.
    await form
      .getByRole('group', { name: 'Lift it serves' })
      .getByRole('button', { name: 'Deadlift' })
      .click();
    await form
      .getByRole('group', { name: 'Usually in' })
      .getByRole('button', { name: 'lb' })
      .click();
    await expect(form.getByRole('alert')).toHaveCount(0);

    await name.fill('Bench Press');
    await form.getByRole('button', { name: 'Save' }).click();
    await expect(form.getByRole('alert').first()).toContainText('already has');
    await expect(form.getByRole('alert').last()).toContainText('at least one');

    await name.fill('Zercher Carry');
    const primary = form.getByRole('group', { name: 'Primary muscles' });
    const secondary = form.getByRole('group', { name: 'Secondary muscles' });
    await secondary.getByRole('button', { name: 'Abs' }).click();
    // Made primary, it is no longer secondary: a muscle is one or the other.
    await primary.getByRole('button', { name: 'Abs' }).click();
    await expect(secondary.getByRole('button', { name: /^Abs/ })).toBeDisabled();
    await expect(secondary.getByRole('button', { name: /^Abs/ })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    await expect(form.getByRole('alert')).toHaveCount(0);

    const proposal = context.waitForEvent('page');
    await form.getByRole('button', { name: 'Save' }).click();
    await proposal;
    await expect(form).toBeHidden();
    await page.getByRole('button', { name: /^Zercher Carry/ }).click();
    const saved = page.getByRole('dialog', { name: 'Zercher Carry' });
    await expect(saved).toContainText('Deadlift');
    await expect(saved).toContainText('in lb');
  });

  test('closing a changed form asks first, and an untouched one just closes', async ({ page }) => {
    await page.getByRole('button', { name: 'New exercise', exact: true }).click();
    const form = page.getByRole('dialog', { name: 'New exercise' });
    await form.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(form).toBeHidden();

    await page.getByRole('button', { name: 'New exercise', exact: true }).click();
    await form.getByRole('textbox', { name: 'Name' }).fill('Half typed');
    // The phone's own Back asks too.
    await page.goBack();
    const question = page.getByRole('alertdialog');
    await question.getByRole('button', { name: 'Keep editing' }).click();
    await expect(form.getByRole('textbox', { name: 'Name' })).toHaveValue('Half typed');

    await form.getByRole('button', { name: 'Close', exact: true }).click();
    await question.getByRole('button', { name: 'Discard' }).click();
    await expect(form).toBeHidden();
    await expect(page).toHaveURL(/#\/more\/library$/);
  });

  test('a stray drag of a changed form asks, and Keep editing puts it back up', async ({
    page,
  }) => {
    await page.getByRole('button', { name: 'New exercise', exact: true }).click();
    const form = page.getByRole('dialog', { name: 'New exercise' });
    await form.getByRole('textbox', { name: 'Name' }).fill('Half typed');
    await page.waitForTimeout(600);
    const top = (await form.boundingBox())!.y;
    await form.evaluate(async (node) => {
      const send = (type: string, y: number) => {
        const touch = new Touch({ identifier: 1, target: node, clientX: 195, clientY: y });
        const touches = type === 'touchend' ? [] : [touch];
        node.dispatchEvent(
          new TouchEvent(type, {
            touches,
            changedTouches: [touch],
            bubbles: true,
            cancelable: true,
          }),
        );
      };
      send('touchstart', 40);
      for (const y of [60, 200, 400, 600]) send('touchmove', y);
      send('touchend', 600);
    });
    await page.getByRole('alertdialog').getByRole('button', { name: 'Keep editing' }).click();
    await expect.poll(async () => Math.round((await form.boundingBox())!.y)).toBe(Math.round(top));
    await expect(form.getByRole('textbox', { name: 'Name' })).toHaveValue('Half typed');
  });
});

test.describe('settings', () => {
  test.beforeEach(async ({ page }) => {
    await openSeeded(page);
    await more(page, 'settings');
  });

  test('the appearance follows the phone until Light or Dark is chosen, and is kept', async ({
    page,
  }) => {
    // The card's own background, which is --surface in each mode (marble, glaze).
    const MARBLE = 'rgb(255, 255, 255)';
    const GLAZE = 'rgb(27, 21, 18)';
    const card = page.locator('ul.group').first();
    const theme = page.locator('html');
    const appearance = page.getByRole('group', { name: 'Light or dark' });
    const chromeColours = () =>
      page.evaluate(() =>
        [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')].map(
          (tag) => tag.content,
        ),
      );

    // System: no attribute, and the phone decides.
    await expect(appearance.getByRole('button', { name: 'System' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(theme).not.toHaveAttribute('data-theme', /.*/);
    await page.emulateMedia({ colorScheme: 'light' });
    await expect(card).toHaveCSS('background-color', MARBLE);
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect(card).toHaveCSS('background-color', GLAZE);
    const [day, night] = await chromeColours();
    expect(day).not.toBe(night);

    // Light holds on a dark phone, and the browser chrome follows.
    await appearance.getByRole('button', { name: 'Light' }).click();
    await expect(theme).toHaveAttribute('data-theme', 'light');
    await expect(card).toHaveCSS('background-color', MARBLE);
    expect(await chromeColours()).toEqual([day, day]);

    // Dark holds on a light phone.
    await page.emulateMedia({ colorScheme: 'light' });
    await appearance.getByRole('button', { name: 'Dark' }).click();
    await expect(theme).toHaveAttribute('data-theme', 'dark');
    await expect(card).toHaveCSS('background-color', GLAZE);
    expect(await chromeColours()).toEqual([night, night]);

    // Kept on the device, and applied before the app has started.
    await expect.poll(async () => (await savedSettings(page)).theme).toBe('dark');
    await page.reload();
    await expect(theme).toHaveAttribute('data-theme', 'dark');
    await expect(appearance.getByRole('button', { name: 'Dark' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(card).toHaveCSS('background-color', GLAZE);

    // System again hands it back to the phone.
    await appearance.getByRole('button', { name: 'System' }).click();
    await expect(theme).not.toHaveAttribute('data-theme', /.*/);
    await expect(card).toHaveCSS('background-color', MARBLE);
    expect(await chromeColours()).toEqual([day, night]);
  });

  test('the look is chosen by its picture, dresses every screen, and is kept', async ({ page }) => {
    const html = page.locator('html');
    const look = page.getByRole('group', { name: 'Look' });
    const ground = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    const chrome = () =>
      page.evaluate(
        () => document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!.content,
      );
    await expect(look.getByRole('button', { name: 'Vase' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    const [vase, vaseChrome] = [await ground(), await chrome()];

    await look.getByRole('button', { name: 'Fresco' }).click();
    await expect(html).toHaveAttribute('data-look', 'fresco');
    expect(await ground()).not.toBe(vase);
    expect(await chrome()).not.toBe(vaseChrome);
    await expect.poll(async () => (await savedSettings(page)).look).toBe('fresco');

    // Kept on the device, and on the page before the app has started.
    await page.route('**/src/main.ts*', (route) => route.abort());
    await page.reload();
    await expect(html).toHaveAttribute('data-look', 'fresco');
    await page.unroute('**/src/main.ts*');
    await page.reload();

    // The hill on Train and the body on Progress are the fresco's paintings.
    await page.getByRole('link', { name: 'Train' }).click();
    await expect(page.locator('img[src*="fresco/hero"]')).toBeVisible();
    await page.getByRole('link', { name: 'Progress' }).click();
    await expect(page.locator('image[href*="fresco-front"]')).toBeVisible();

    await more(page, 'settings');
    await look.getByRole('button', { name: 'Vase' }).click();
    await expect(html).not.toHaveAttribute('data-look', /.*/);
    expect(await ground()).toBe(vase);
  });

  test('settings survive a reload', async ({ page }) => {
    const awake = page.getByRole('switch', { name: 'Keep the screen on' });
    const bell = page.getByRole('switch', { name: 'Bell at the end of a rest' });
    await expect(awake).not.toBeChecked();
    await expect(bell).not.toBeChecked();
    await awake.click();
    await bell.click();

    // The steps are in view, each a tap; any other is typed in, as 0.5 kg for fractional plates.
    const kilograms = page.getByRole('group', { name: 'Smallest step in kilograms' });
    const pounds = page.getByRole('group', { name: 'Smallest step in pounds' });
    await expect(kilograms.getByRole('button', { name: '2.5' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await kilograms.getByRole('button', { name: 'Other' }).click();
    const dialog = page.getByRole('alertdialog');
    await dialog.getByRole('textbox', { name: 'Step, kg' }).fill('0,5');
    await dialog.getByRole('button', { name: 'Save step' }).click();
    await pounds.getByRole('button', { name: '10' }).click();

    await page.getByRole('button', { name: /^Name/ }).click();
    await dialog.getByRole('textbox', { name: 'Name' }).fill('Bench phone');
    await dialog.getByRole('button', { name: 'Save name' }).click();

    // Saved a moment after it shows: wait for the last of them before reloading.
    await expect.poll(async () => (await savedSettings(page)).deviceName).toBe('Bench phone');
    await page.reload();
    await expect(awake).toBeChecked();
    await expect(bell).toBeChecked();
    await expect(kilograms.getByRole('button', { pressed: true })).toHaveText('0.5');
    await expect(pounds.getByRole('button', { pressed: true })).toHaveText('10');
    await expect(page.getByRole('button', { name: /^Name/ })).toContainText('Bench phone');

    // The step is what the + beside a load changes it by.
    await page.evaluate(async () => {
      const app = window.__sisyphos!;
      await app.create(app.templates[0], { planned: false });
    });
    const load = page.getByRole('textbox', { name: 'Load', exact: true });
    const before = parseFloat(await load.inputValue());
    await page.getByRole('button', { name: 'More load' }).click();
    await expect(load).toHaveValue(String(before + 0.5));
  });

  test('a step out of range is refused, in words', async ({ page }) => {
    const kilograms = page.getByRole('group', { name: 'Smallest step in kilograms' });
    await kilograms.getByRole('button', { name: 'Other' }).click();
    const dialog = page.getByRole('alertdialog');
    await dialog.getByRole('textbox', { name: 'Step, kg' }).fill('25');
    await dialog.getByRole('button', { name: 'Save step' }).click();
    await expect(page.getByRole('status').last()).toContainText('Not saved');
    await expect(kilograms.getByRole('button', { pressed: true })).toHaveText('2.5');
  });

  test('every set is exported as a spreadsheet', async ({ page }) => {
    // Chrome on a desk may offer to share instead: take the way that ends in a file.
    await page.evaluate(() => Object.defineProperty(navigator, 'canShare', { value: () => false }));
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: /^Export/ }).click();
    await page.getByRole('menuitem', { name: 'Every set' }).click();
    expect((await download).suggestedFilename()).toBe('sets.csv');
  });
});

test.describe('sync', () => {
  test('the first launch offers its ways, and the form says what is wrong beside the field', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Welcome to Sisyphos' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Use without sync' })).toBeVisible();
    // Put off, it asks again at the next launch.
    await page.getByRole('button', { name: 'Not now' }).click();
    await expect(page.getByRole('link', { name: 'More' })).toBeVisible();
    await page.reload();
    await page.getByRole('button', { name: 'Set up sync' }).click();

    const repo = page.getByRole('textbox', { name: 'Owner and name' });
    const token = page.getByLabel('Token', { exact: true });
    await expect(token).toHaveAttribute('type', 'password');
    await expect(token).toHaveAttribute('autocomplete', 'off');

    await repo.fill('no slash');
    await page.getByRole('button', { name: 'Connect' }).click();
    await expect(repo).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByRole('alert')).toContainText('owner/name');
    await repo.fill('demo/log');
    await page.getByRole('button', { name: 'Connect' }).click();
    await expect(token).toHaveAttribute('aria-invalid', 'true');

    // GitHub's own refusal of the token lands beside the token, and nothing is saved.
    await page.route(/api\.github\.com/, (route) =>
      route.fulfill({
        status: 401,
        headers: { 'access-control-allow-origin': '*' },
        json: { message: 'Bad credentials' },
      }),
    );
    await token.fill('not-a-token');
    await page.getByRole('button', { name: 'Connect' }).click();
    await expect(page.locator('#setup-token-p')).toBeVisible();
    await expect(repo).toHaveValue('demo/log');
    expect((await savedSettings(page)).token).toBeNull();

    await page.getByRole('button', { name: 'Back' }).click();
    await page.getByRole('button', { name: 'Use without sync' }).click();
    await expect(page.getByRole('link', { name: 'More' })).toBeVisible();
    // Gone without for good: no greeting at the next launch.
    await page.reload();
    await expect(page.getByRole('link', { name: 'More' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Not now' })).toHaveCount(0);
  });

  test('says what is only on this phone, and the token comes off once confirmed', async ({
    page,
  }) => {
    await openSeeded(page);
    await more(page, 'sync');
    await expect(page.getByRole('heading', { name: 'Set up sync' })).toBeVisible();
    await pretendSetUp(page);
    await expect(
      page.getByRole('heading', { name: /changes are only on this phone/ }),
    ).toBeVisible();
    await expect(page.getByText('demo/sisyphos-log')).toBeVisible();
    // Never shown whole.
    await expect(page.getByText('not_a_real_token')).toHaveCount(0);

    const before = await page.evaluate(() => window.__sisyphos!.sessions.length);
    const remove = page.getByRole('button', { name: 'Remove the token from this phone' });
    const question = page.getByRole('alertdialog');
    await remove.click();
    await expect(question).toContainText('stay on this phone');
    await question.getByRole('button', { name: 'Keep it' }).click();
    expect((await savedSettings(page)).token).not.toBeNull();

    await remove.click();
    await question.getByRole('button', { name: 'Remove token' }).click();
    await expect(page.getByRole('status').last()).toContainText('Token removed');
    expect((await savedSettings(page)).token).toBeNull();
    expect(await page.evaluate(() => window.__sisyphos!.sessions.length)).toBe(before);

    // Connecting again starts from the same repository, also after a launch.
    await page.reload();
    await expect(page.getByRole('textbox', { name: 'Owner and name' })).toHaveValue(
      'demo/sisyphos-log',
    );
    await expect(
      page.getByRole('link', { name: 'Revoke the old token on GitHub' }),
    ).toHaveAttribute('href', 'https://github.com/settings/personal-access-tokens');
  });
});

test.describe('conflicts', () => {
  const left = (page: Page) =>
    page.evaluate(
      async () => (await (window.__sisyphos as unknown as Reach).storage.log.getConflicts()).length,
    );

  test('are announced, shown side by side, and settled only once confirmed', async ({ page }) => {
    await openSeeded(page);
    await seedConflicts(page);
    const notice = page.getByRole('dialog', { name: '2 conflicts to settle' });
    await expect(notice).toContainText('Nothing was lost');
    await expect(notice.getByRole('listitem')).toHaveCount(2);
    await notice.getByRole('button', { name: 'Later' }).click();
    await expect(notice).toBeHidden();
    await page.getByRole('link', { name: 'Review' }).click();
    await expect(page).toHaveURL(/#\/more\/conflicts$/);

    // Only the figure that differs is marked, on each side.
    const session = page.getByRole('region', { name: 'Two versions of one session' });
    await expect(session.getByRole('article')).toHaveCount(2);
    await expect(session.locator('mark')).toHaveText(['3', '1']);
    await session.getByRole('button', { name: /the same in both/ }).click();
    await expect(session.getByRole('article').first()).toContainText('Bench Press');

    // One stray tap settles nothing.
    const other = session.getByRole('button', { name: 'Keep this one, from Another device' });
    const question = page.getByRole('alertdialog');
    await other.click();
    await expect(question).toContainText('replaces the one from this phone');
    await question.getByRole('button', { name: 'Not yet' }).click();
    expect(await left(page)).toBe(2);

    await other.click();
    await question.getByRole('button', { name: 'Keep this one' }).click();
    await expect(page.getByRole('status').first()).toContainText(
      'Kept the version from another device',
    );
    await expect(session).toHaveCount(0);
    expect(await left(page)).toBe(1);

    // A deletion is said as one, and keeping the weigh-in leaves nothing to settle.
    const weighIn = page.getByRole('region', { name: 'Two versions of one weigh-in' });
    await expect(weighIn.getByRole('button', { name: /^Keep it deleted/ })).toBeVisible();
    await weighIn.getByRole('button', { name: 'Keep this one, from This phone' }).click();
    await question.getByRole('button', { name: 'Keep this one' }).click();
    await expect(page.getByRole('heading', { name: 'No conflicts' })).toBeVisible();
    expect(await left(page)).toBe(0);
  });
});
