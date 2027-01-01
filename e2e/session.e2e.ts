// The session: entering sets in the composer, the rest they start, taking
// things back, leaving and coming back, and the finish.
import { expect, test, type Page } from '@playwright/test';
import { openSeeded, savedSession } from './seed.ts';

/** Starts today's plan from Train: three sets of squat, then bench and Romanian deadlift. */
async function startPlan(page: Page): Promise<string> {
  await openSeeded(page);
  await page.getByRole('button', { name: 'Start session' }).click();
  await expect(page).toHaveURL(/#\/session\/[^/]+$/);
  await expect(composer(page, 'Set 1 of 3')).toBeVisible();
  return page.url().split('/session/')[1];
}

const composer = (page: Page, title: string) => page.getByRole('region', { name: title });
const rest = (page: Page) => page.getByRole('dialog', { name: 'Rest' });
const setRow = (page: Page, name: RegExp) =>
  page.getByRole('region', { name: 'Low-Bar Squat' }).getByRole('button', { name });
const doneCount = (page: Page, n: number) =>
  page.getByRole('group', { name: new RegExp(`^${n} of \\d+ sets done`) });

/** Types load and reps on the composer's keypad, then saves the set by its RPE. */
async function enter(page: Page, title: string, load: string, reps: string, rpe: string) {
  const at = composer(page, title);
  const keys = at.getByRole('group', { name: 'Keypad' });
  const press = async (text: string) => {
    for (const key of text) {
      await keys.getByRole('button', { name: key === '.' ? 'Point' : key, exact: true }).click();
    }
  };
  await at.getByRole('textbox', { name: 'Load' }).click();
  await press(load);
  await keys.getByRole('button', { name: 'Reps' }).click();
  await press(reps);
  await keys.getByRole('button', { name: 'Done' }).click();
  await at.getByRole('button', { name: new RegExp(`^${rpe}(,|$)`) }).click();
}

/** A row held still, longer than a tap. */
async function hold(page: Page, name: RegExp): Promise<void> {
  const box = (await setRow(page, name).boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(600);
  await page.mouse.up();
}

test('a planned session runs from Start to Done', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await startPlan(page);
  await expect(doneCount(page, 0)).toBeVisible();

  // One tap on the RPE saves the set and starts the rest, which says what was saved.
  await enter(page, 'Set 1 of 3', '100', '5', '8');
  await expect(rest(page)).toBeVisible();
  await expect(rest(page)).toContainText('Set 1 saved, 100 × 5 @ 8');
  await expect(rest(page)).toContainText('Low-Bar Squat, 3:00');

  // Undo is right there: the set is to do again and its rest is gone.
  await rest(page).getByRole('button', { name: 'Undo' }).click();
  await expect(rest(page)).toBeHidden();
  await expect(doneCount(page, 0)).toBeVisible();

  await enter(page, 'Set 1 of 3', '100', '5', '8');
  await rest(page).getByRole('button', { name: '15 seconds more' }).click();
  await expect(rest(page)).toContainText('Low-Bar Squat, 3:15');
  await expect(rest(page)).toContainText('Next, set 2 of 3');

  // On to the next set, whose numbers wait in the composer; its rest keeps the new length.
  await rest(page).getByRole('button', { name: 'Start set 2' }).click();
  await expect(rest(page)).toBeHidden();
  await enter(page, 'Set 2 of 3', '102.5', '5', '8\\.5');
  await expect(rest(page)).toContainText('Low-Bar Squat, 3:15');
  await expect(rest(page)).toContainText('Set 2 saved, 102.5 × 5 @ 8.5');
  await rest(page).getByRole('button', { name: 'Start set 3' }).click();
  await expect(doneCount(page, 2)).toBeVisible();

  // Finishing asks about what is left, and can be backed out of.
  await page.getByRole('button', { name: 'Finish session' }).click();
  const ask = page.getByRole('alertdialog');
  await expect(ask).toContainText('8 sets are not done');
  await ask.getByRole('button', { name: 'Keep training' }).click();
  await expect(page).toHaveURL(/#\/session\/[^/]+$/);
  await page.getByRole('button', { name: 'Finish session' }).click();
  await ask.getByRole('button', { name: 'Skip them and finish' }).click();

  await expect(page).toHaveURL(/#\/session\/[^/]+\/finish$/);
  await expect(page.getByRole('heading', { name: 'The boulder is at the top.' })).toBeVisible();
  await expect(page.getByText('102.5 × 5')).toBeVisible();

  // Too soon: the session goes on, then ends for good.
  await page.getByRole('button', { name: 'Not finished, go back to it' }).click();
  await expect(page).toHaveURL(/#\/session\/[^/]+$/);
  // What finishing skipped is to do again.
  await expect(composer(page, 'Set 3 of 3')).toBeVisible();
  await page.getByRole('button', { name: 'Finish session' }).click();
  await expect(ask).toContainText('8 sets are not done');
  await ask.getByRole('button', { name: 'Skip them and finish' }).click();
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(page).toHaveURL(/#\/train$/);

  expect(errors).toEqual([]);
});

test('two quick taps on an RPE save one set', async ({ page }) => {
  await startPlan(page);
  // A composer that has just come up takes no RPE: the finger may still be tapping Start.
  await page.waitForTimeout(500);
  const eight = composer(page, 'Set 1 of 3').getByRole('button', { name: /^8(,|$)/ });
  const box = (await eight.boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.touchscreen.tap(x, y);
  await page.touchscreen.tap(x, y);
  // The second lands on the rest that came up, or on the next set: neither takes it.
  await expect(rest(page)).toBeVisible();
  await page.waitForTimeout(500);
  await expect(rest(page)).toBeVisible();
  await expect(rest(page)).toContainText('Set 1 saved');
  await rest(page).getByRole('button', { name: 'Start set 2' }).click();
  await expect(doneCount(page, 1)).toBeVisible();
});

test('tapping about a set changes nothing until it is saved', async ({ page }) => {
  const id = await startPlan(page);
  const before = JSON.stringify((await savedSession(page, id))?.exercises);
  const at = composer(page, 'Set 1 of 3');
  await at.getByRole('button', { name: 'More load' }).click();
  await at.getByRole('textbox', { name: 'Load' }).click();
  await at
    .getByRole('button', { name: 'Done' })
    .or(at.getByRole('button', { name: 'Reps' }))
    .last()
    .click();
  await setRow(page, /^Set 3,/).click();
  await expect(composer(page, 'Set 3 of 3')).toBeVisible();
  await page.waitForTimeout(700);
  expect(JSON.stringify((await savedSession(page, id))?.exercises)).toBe(before);

  // What was begun on set 1 is still there, after a reload too.
  await page.reload();
  await expect(setRow(page, /^Set 1, 137\.5 kg/)).toBeVisible();
});

test('a set offers copy, paste, duplicate and move in its menu', async ({ page }) => {
  await startPlan(page);
  await enter(page, 'Set 1 of 3', '100', '5', '8');
  await rest(page).getByRole('button', { name: 'Start set 2' }).click();
  await expect(rest(page)).toBeHidden();
  const menu = page.getByRole('menu');

  await hold(page, /^Set 1,/);
  await menu.getByRole('menuitem', { name: 'Copy' }).click();
  await expect(page.getByRole('status').last()).toContainText('Copied');

  // Pasted, the numbers wait in the composer for their RPE.
  await hold(page, /^Set 2,/);
  await menu.getByRole('menuitem', { name: /^Paste 100 × 5/ }).click();
  await expect(composer(page, 'Set 2 of 3').getByRole('textbox', { name: 'Load' })).toHaveValue(
    '100',
  );
  await expect(doneCount(page, 1)).toBeVisible();

  await hold(page, /^Set 1,/);
  await menu.getByRole('menuitem', { name: 'Duplicate' }).click();
  await expect(setRow(page, /^Set \d,/)).toHaveCount(4);

  await hold(page, /^Set 1,/);
  await menu.getByRole('menuitem', { name: 'Move down' }).click();
  await expect(setRow(page, /^Set 2, 100 kg for 5, RPE 8, done/)).toBeVisible();
});

test('removing a set can be taken back, without losing what was done since', async ({ page }) => {
  await startPlan(page);
  await enter(page, 'Set 1 of 3', '100', '5', '8');
  await rest(page).getByRole('button', { name: 'Start set 2' }).click();
  await expect(rest(page)).toBeHidden();

  await hold(page, /^Set 1,/);
  await page.getByRole('menuitem', { name: 'Remove' }).click();
  await expect(setRow(page, /^Set \d,/)).toHaveCount(2);
  const toast = page.getByRole('status').filter({ hasText: 'Set 1 removed' });
  await expect(toast).toBeVisible();
  await page.getByRole('button', { name: 'Add set' }).click();
  await expect(setRow(page, /^Set \d,/)).toHaveCount(3);
  await toast.getByRole('button', { name: 'Undo' }).click();
  await expect(setRow(page, /^Set 1, 100 kg for 5, RPE 8, done/)).toBeVisible();
  await expect(setRow(page, /^Set \d,/)).toHaveCount(4);
});

test('the rest and the session stay in reach from any tab', async ({ page }) => {
  await startPlan(page);
  await enter(page, 'Set 1 of 3', '100', '5', '8');
  await rest(page)
    .getByRole('button', { name: /^Back to the session/ })
    .click();
  const pill = page.getByRole('button', { name: /^Rest, .* of 3:00/ });
  await expect(pill).toBeVisible();

  await page.getByRole('button', { name: 'Minimise the session' }).click();
  await expect(page).toHaveURL(/#\/train$/);
  await page.getByRole('link', { name: 'History' }).click();
  const bar = page.getByRole('button', {
    name: /^Back to the session\. Low-Bar Squat, Set 2 of 3, rest/,
  });
  await expect(bar).toBeVisible();
  await bar.click();
  await expect(pill).toBeVisible();

  // Back closes what is open over the session before it leaves the session.
  await page.getByRole('button', { name: 'Add an exercise' }).click();
  const picker = page.getByRole('dialog', { name: 'Add an exercise' });
  await expect(picker).toBeVisible();
  await page.goBack();
  await expect(picker).toBeHidden();
  await expect(page).toHaveURL(/#\/session\/[^/]+$/);
});

test('a change the phone could not store is said, kept on screen and stored later', async ({
  page,
}) => {
  const id = await startPlan(page);
  await page.evaluate(() => {
    const { log } = (window as unknown as { __sisyphos: { storage: { log: object } } }).__sisyphos
      .storage;
    Object.assign(log, { putSession: () => Promise.reject(new Error('The disk is full')) });
  });
  await enter(page, 'Set 1 of 3', '100', '5', '8');
  const notice = page.getByRole('alert');
  await expect(notice).toContainText('A change is not saved yet');
  await expect(notice).toContainText('The disk is full');
  // The rest runs, and does not claim the set is saved.
  await expect(rest(page)).toBeVisible();
  await expect(rest(page)).not.toContainText('saved,');

  await page.evaluate(() => {
    const { log } = (
      window as unknown as { __sisyphos: { storage: { log: { putSession?: unknown } } } }
    ).__sisyphos.storage;
    delete log.putSession;
  });
  await notice.getByRole('button', { name: 'Try now' }).click();
  await expect(notice).toBeHidden();
  await expect
    .poll(async () => (await savedSession(page, id))?.exercises[0].performed[0].state)
    .toBe('done');
});

test('a finished session opens to be read, and changes only after Edit', async ({ page }) => {
  await openSeeded(page);
  const id = await page.evaluate(() => {
    const { app } = { app: (window as unknown as { __sisyphos: AppHook }).__sisyphos };
    return app.sessions.findLast((s) => s.ended_at !== null)!.id;
  });
  await page.goto(`/#/session/${id}`);
  await expect(page.getByRole('button', { name: 'Edit', exact: true })).toBeVisible();
  await expect(page.getByRole('textbox')).toHaveCount(0);
  await page
    .getByRole('button', { name: /^Set 1, / })
    .first()
    .click();
  await expect(page.getByRole('status').last()).toContainText('Finished sessions are locked');

  await page.getByRole('main').getByRole('button', { name: 'Edit', exact: true }).click();
  const notes = page.getByRole('textbox', { name: 'Notes', exact: true });
  await notes.fill('Felt strong.\nSleep was poor.');
  // Saved while it is typed: nothing has to be left or pressed first.
  await expect
    .poll(async () => (await savedSession(page, id))?.notes)
    .toBe('Felt strong.\nSleep was poor.');
  await page.reload();
  await expect(page.getByText('Felt strong.')).toBeVisible();
  await expect(page.getByRole('textbox')).toHaveCount(0);
});

/** Opens the last finished session and returns its id. */
async function openFinished(page: Page): Promise<string> {
  await openSeeded(page);
  const id = await page.evaluate(() => {
    const app = (window as unknown as { __sisyphos: AppHook }).__sisyphos;
    return app.sessions.findLast((s) => s.ended_at !== null)!.id;
  });
  await page.goto(`/#/session/${id}`);
  await expect(page.getByRole('button', { name: 'Edit', exact: true })).toBeVisible();
  return id;
}

const squatSets = async (page: Page, id: string) =>
  (await savedSession(page, id))!.exercises[0].performed as unknown as {
    state: string;
    reps: number | null;
    rpe: number | null;
    is_warmup: boolean;
    load: { value: number; unit: string } | null;
  }[];

test('the suggested weight says why, and a top set keeps it to itself', async ({ page }) => {
  await startPlan(page);
  const at = composer(page, 'Set 1 of 3');
  const why = at.getByText(/^\+2\.5: last @8 for a target of 8$/);
  await expect(why).toBeVisible();
  // With other figures on offer beside it, too.
  await at.getByRole('button', { name: 'More load' }).click();
  await expect(at.getByRole('button', { name: 'Suggested 135' })).toBeVisible();
  await expect(why).toBeVisible();
  // The sets after it are back-offs, at a weight of their own.
  await expect(at.getByRole('button', { name: /left$/ })).toHaveCount(0);
});

test('the suggested weight goes on every set left of the same kind in one tap', async ({
  page,
}) => {
  const id = await startPlan(page);
  await page.getByRole('button', { name: /^Romanian Deadlift/ }).click();
  await page
    .getByRole('region', { name: 'Romanian Deadlift' })
    .getByRole('button', { name: /^Set 1/ })
    .click();
  const at = composer(page, 'Set 1 of 3');
  const load = at.getByRole('textbox', { name: 'Load' });
  const reps = at.getByRole('textbox', { name: 'Reps' });
  await expect(load).toHaveValue('110');
  await at.getByRole('button', { name: 'More load' }).click();

  const loads = async () =>
    (await savedSession(page, id))!.exercises[2].performed.map(
      (s) => (s as unknown as { load: { value: number } | null }).load?.value ?? null,
    );
  await at.getByRole('button', { name: '110 kg for the 3 left' }).click();
  await expect.poll(loads).toEqual([110, 110, 110]);
  await expect(load).toHaveValue('110');
  await expect(doneCount(page, 0)).toBeVisible();

  // Taken back, the weight begun on the set is there again, and the reps entered since stay.
  const before = Number(await reps.inputValue());
  await at.getByRole('button', { name: 'More reps' }).click();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(loads).toEqual([null, null, null]);
  await expect(load).toHaveValue('112.5');
  await expect(reps).toHaveValue(String(before + 1));
});

test('taking the suggested weight back also takes it out of figures begun since', async ({
  page,
}) => {
  await startPlan(page);
  const openFirst = async () => {
    await page.getByRole('button', { name: /^Romanian Deadlift/ }).click();
    await page
      .getByRole('region', { name: 'Romanian Deadlift' })
      .getByRole('button', { name: /^Set 1/ })
      .click();
  };
  await openFirst();
  // A weight of its own, kept on the set rather than in the composer.
  const at = composer(page, 'Set 1 of 3');
  const load = at.getByRole('textbox', { name: 'Load' });
  await at.getByRole('button', { name: 'More load' }).click();
  await at.getByRole('button', { name: 'More for set 1 of 3' }).click();
  await page.getByRole('menuitem', { name: 'Save for later' }).click();
  await openFirst();
  await expect(load).toHaveValue('112.5');

  await at.getByRole('button', { name: '110 kg for the 3 left' }).click();
  await expect(load).toHaveValue('110');
  await at.getByRole('button', { name: 'More reps' }).click();
  // By its words: the toast of the save before it may still be fading.
  const said = page.getByRole('status').filter({ hasText: '3 sets left' });
  await said.getByRole('button', { name: 'Undo' }).click();
  await expect(load).toHaveValue('112.5');
});

test('a correction left without saving is not shown as what was lifted', async ({ page }) => {
  const id = await startPlan(page);
  await enter(page, 'Set 1 of 3', '135', '5', '8');
  await rest(page)
    .getByRole('button', { name: /^Start set/ })
    .click();
  await setRow(page, /^Set 1, 135 kg for 5, RPE 8/).click();
  await composer(page, 'Set 1 of 3').getByRole('button', { name: 'More load' }).click();
  await expect(setRow(page, /^Set 1, 137\.5 kg for 5/)).toBeVisible();
  await setRow(page, /^Set 2/).click();
  await expect(setRow(page, /^Set 1, 135 kg for 5, RPE 8/)).toBeVisible();
  expect((await squatSets(page, id))[0].load?.value).toBe(135);
  // Nor is it waiting there, as if it had been kept.
  await setRow(page, /^Set 1,/).click();
  const load = composer(page, 'Set 1 of 3').getByRole('textbox', { name: 'Load' });
  await expect(load).toHaveValue('135');

  // Nor when the composer was left some other way: here, by skipping another set.
  await composer(page, 'Set 1 of 3').getByRole('button', { name: 'More load' }).click();
  await expect(load).toHaveValue('137.5');
  await hold(page, /^Set 3/);
  await page.getByRole('menuitem', { name: 'Skip' }).click();
  await setRow(page, /^Set 1,/).click();
  await expect(load).toHaveValue('135');
});

test('suggested warm-ups are added one by one or all at once', async ({ page }) => {
  const id = await startPlan(page);
  const rungs = page
    .getByRole('group', { name: 'Add a warm-up' })
    .getByRole('button', { name: /^Add .* for / });
  const warmups = async () => (await squatSets(page, id)).filter((s) => s.is_warmup).length;
  const n = await rungs.count();
  expect(n).toBeGreaterThan(1);
  for (const rung of await rungs.all()) {
    const box = (await rung.boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
  }
  await rungs.last().click();
  await expect.poll(warmups).toBe(1);
  await expect(rungs).toHaveCount(n - 1);
  await page.getByRole('button', { name: 'Add all the warm-ups' }).click();
  await expect.poll(warmups).toBe(n);
  // By its words: the toast before it may still be fading.
  const toast = page.getByRole('status').filter({ hasText: 'warm-ups added' });
  await toast.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(warmups).toBe(1);
});

test('a set to do keeps a load with no reps, and can be emptied', async ({ page }) => {
  // Planned ahead: tonight's weight, the reps left open.
  await openSeeded(page);
  await page
    .getByRole('region', { name: 'Squat, bench and deadlift' })
    .getByRole('button', { name: /Low-Bar Squat/ })
    .click();
  await expect(page).toHaveURL(/#\/session\//);
  const id = page.url().split('/session/')[1];
  const first = async () => (await squatSets(page, id))[0];
  const openSquat = () =>
    page
      .getByRole('region', { name: 'Low-Bar Squat' })
      .getByRole('button', { name: /^Low-Bar Squat/ })
      .click();
  await openSquat();
  await setRow(page, /^Set 1,/).click();
  const at = composer(page, 'Set 1 of 3');
  const empty = async (figure: 'Load' | 'Reps') => {
    await at.getByRole('textbox', { name: figure }).click();
    await at.getByRole('button', { name: 'Delete' }).click();
  };
  await empty('Reps');
  await at.getByRole('button', { name: 'Done' }).click();
  await at.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('status').last()).toContainText('135 kg, reps open');
  await expect.poll(first).toMatchObject({ state: 'pending', reps: null, load: { value: 135 } });

  // What is still without figures comes up next, so an exercise is planned in one go.
  await expect(composer(page, 'Set 2 of 3')).toBeVisible();

  // Emptied altogether.
  await setRow(page, /^Set 1,/).click();
  await empty('Load');
  await empty('Reps');
  await at.getByRole('button', { name: 'Done' }).click();
  await at.getByRole('button', { name: 'Clear the set' }).click();
  await expect.poll(first).toMatchObject({ state: 'pending', reps: null, load: null });

  // Under way, a set is put off the same way, and is still to do.
  await page.getByRole('button', { name: 'Start session' }).click();
  await expect(at).toBeVisible();
  await empty('Reps');
  await at.getByRole('button', { name: 'Done' }).click();
  await at.getByRole('button', { name: 'Save for later' }).click();
  await expect.poll(first).toMatchObject({ state: 'pending', rpe: null, load: { value: 135 } });
  await expect(rest(page)).toBeHidden();
  await expect(doneCount(page, 0)).toBeVisible();
});

test('a hold is saved by its time and an RPE', async ({ page }) => {
  await startPlan(page);
  await page.getByRole('button', { name: 'Add an exercise' }).click();
  await page
    .getByRole('dialog', { name: 'Add an exercise' })
    .getByRole('button', { name: 'Plank', exact: true })
    .click();
  const at = composer(page, 'Set 1 of 1');
  await expect(at.getByRole('textbox', { name: 'Time' })).toBeVisible();
  await at.getByRole('button', { name: 'More time' }).click();
  await at.getByRole('button', { name: '8', exact: true }).click();
  await expect(rest(page)).toContainText('Set 1 saved');
});

test('the unit under the load changes it', async ({ page }) => {
  await startPlan(page);
  const at = composer(page, 'Set 1 of 3');
  await at.getByRole('button', { name: 'Unit, kg. Change' }).click();
  await page.getByRole('menuitemradio', { name: 'Pounds' }).click();
  await expect(at.getByRole('button', { name: 'Unit, lb. Change' })).toBeVisible();
  await expect(at.getByRole('group', { name: 'Keypad' })).toHaveCount(0);
});

test('a skipped set still shows what was asked, and a note is beside Add set', async ({ page }) => {
  await startPlan(page);
  await page.waitForTimeout(600); // the session has come up
  await hold(page, /^Set 2,/);
  await page.getByRole('menuitem', { name: 'Skip' }).click();
  const skipped = setRow(page, /^Set 2, skipped, was 127\.5 kg for 5, target RPE 7–8/);
  await expect(skipped).toContainText('Skipped');
  await expect(skipped).toContainText('127.5');

  await page.getByRole('button', { name: 'Note on Low-Bar Squat' }).click();
  await expect(page.getByRole('textbox', { name: 'Note on Low-Bar Squat' })).toBeFocused();
});

test('a bodyweight entered by mistake is removed, and can be had back', async ({ page }) => {
  const id = await openFinished(page);
  const saved = async () =>
    ((await savedSession(page, id)) as unknown as { bodyweight_kg: number | null }).bodyweight_kg;
  const before = await saved();
  expect(before).not.toBeNull();
  await page.getByRole('main').getByRole('button', { name: 'Edit', exact: true }).click();
  const row = page.getByRole('button', { name: /^Bodyweight/ });
  const ask = page.getByRole('alertdialog', { name: 'Bodyweight' });

  await row.click();
  await ask.getByRole('textbox').fill('');
  await ask.getByRole('button', { name: 'Save' }).click();
  await expect.poll(saved).toBeNull();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(saved).toBe(before);

  await row.click();
  await ask.getByRole('textbox').fill('heavy');
  await ask.getByRole('button', { name: 'Save' }).click();
  await expect(ask).toContainText('Enter kilograms');
  await ask.getByRole('button', { name: 'Remove it' }).click();
  await expect.poll(saved).toBeNull();
});

test('a finished session says how long it took, and is done again from its foot', async ({
  page,
}) => {
  const id = await openFinished(page);
  await expect(page.getByText(/^\w+ \d+ \w+, 54 min$/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save as a template' })).toBeVisible();
  await page.getByRole('button', { name: 'Do this again' }).click();
  await expect(page).not.toHaveURL(new RegExp(id));
  await expect(page.getByRole('button', { name: 'Start session' })).toBeVisible();
});

interface AppHook {
  sessions: { id: string; ended_at: string | null }[];
}
