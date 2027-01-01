// Ponos: what a workout costs, on a template, while its targets are typed, in
// the session made from it, at the finish, and week by week. The seed's template
// asks for ten sets, and today's plan is made from it (e2e/seed.ts).
import { expect, test, type Page } from '@playwright/test';
import { openSeeded } from './seed.ts';

const card = (page: Page) => page.getByRole('button', { name: /^Ponos/ });
const sheet = (page: Page) => page.getByRole('dialog', { name: 'Ponos' });

async function openTemplate(page: Page): Promise<void> {
  await openSeeded(page);
  await page.getByRole('button', { name: 'Rebuild 1', exact: true }).click();
  await page.getByRole('button', { name: /^Squat and bench/ }).click();
  await expect(card(page)).toBeVisible();
}

test('a template says what it costs, and the week with it', async ({ page }) => {
  await openTemplate(page);
  await expect(card(page)).toHaveAccessibleName(/your usual session.*7\.9 stress, 10 sets/);
  // The small athlete is a picture: the card is one button, with none inside.
  await expect(card(page).getByRole('button')).toHaveCount(0);

  await card(page).click();
  await expect(sheet(page).getByText('10 sets', { exact: true })).toBeVisible();
  const lifts = sheet(page).getByRole('list').first().getByRole('listitem');
  await expect(lifts).toHaveText([/Squat 3 sets/, /Bench 4 sets/, /Deadlift 3 sets/]);

  // A muscle says its sets and where they come from.
  const pecs = sheet(page)
    .getByRole('figure', { name: 'Front' })
    .getByRole('button', { name: 'Pecs' });
  await pecs.focus();
  await page.keyboard.press('Enter');
  await expect(sheet(page).getByText('Bench Press 4', { exact: true })).toBeVisible();

  // Today's plan was made from this template, so it is not counted twice.
  await sheet(page).getByRole('button', { name: 'The week with it' }).click();
  await expect(sheet(page).getByText('Only this session, already in the week')).toBeVisible();
  await expect(sheet(page).getByText('This week, 10 sets')).toBeVisible();
  await expect(sheet(page).getByText(/× the weeks before/)).toBeVisible();
});

test('targets say what they cost as they are typed', async ({ page }) => {
  await openTemplate(page);
  await page
    .getByRole('region', { name: 'Bench Press' })
    .getByRole('button', { name: /^4 sets of 3–5/ })
    .click();
  const targets = page.getByRole('dialog', { name: 'Bench Press, targets' });
  const cost = targets.locator('.cost');
  await expect(cost).toHaveText(/3\.5\s+of the session’s\s+7\.9/);
  const height = (await cost.boundingBox())!.height;
  const top = (await cost.boundingBox())!.y;

  await targets.getByRole('button', { name: 'More sets' }).click();
  await expect(cost).toHaveText(/4\.4\s+of the session’s\s+8\.8/);
  await targets.getByRole('textbox', { name: 'RPE', exact: true }).fill('9');
  await expect(cost).not.toHaveText(/4\.4/);
  // Kilograms alone are priced against the bench max; with neither there is nothing to say.
  await targets.getByRole('textbox', { name: 'RPE', exact: true }).fill('');
  await targets.getByRole('button', { name: 'By RPE' }).click();
  await expect(cost).toHaveText(/–\s+of the session’s\s+4\.3/);
  const after = (await cost.boundingBox())!;
  expect([after.height, after.y]).toEqual([height, top]);
});

test('a session says how much of the asked work is done, up to the finish', async ({ page }) => {
  await openSeeded(page);
  await page
    .getByRole('region', { name: 'Squat, bench and deadlift' })
    .getByRole('button')
    .first()
    .click();
  await expect(card(page)).toHaveAccessibleName(/7\.9 stress, 10 sets/);
  await page.getByRole('button', { name: 'Start session' }).click();

  const header = page.getByRole('button', { name: /stress$/ });
  await expect(header).toHaveText(/0\.0 of 7\.9 stress/);
  // A tap right after Start is taken for its second half, so the first may do nothing.
  const goOn = page
    .getByRole('dialog', { name: 'Rest' })
    .getByRole('button', { name: 'Start set 2' });
  await expect(async () => {
    await page
      .getByRole('region', { name: 'Set 1 of 3' })
      .getByRole('button', { name: /^8(,|$)/ })
      .click({ timeout: 1000 });
    await expect(goOn).toBeVisible({ timeout: 1000 });
  }).toPass();
  // The rest has the header while it runs; its button goes on to the next set.
  await goOn.click();
  await expect(header).toHaveText(/0\.9 of 7\.9 stress/);

  await header.click();
  await expect(sheet(page).getByText('1 of 10 sets done')).toBeVisible();
  await expect(
    sheet(page)
      .getByText(/^0\.9 of 2\.3$/)
      .first(),
  ).toBeVisible();
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'More for this session' }).click();
  await page.getByRole('menuitem', { name: 'Finish session' }).click();
  await page.getByRole('button', { name: 'Skip them and finish' }).click();
  await expect(page.getByText('stress, 7.9 asked for')).toBeVisible();
});

test('progress reads stress a week at a time', async ({ page }) => {
  await openSeeded(page);
  await page.getByRole('link', { name: 'Progress' }).click();
  const weeks = page.getByRole('region', { name: 'Ponos by week' });
  await expect(weeks.getByText('This week so far')).toBeVisible();
  const bars = weeks.getByRole('group').getByRole('button');
  await expect(bars).toHaveCount(8);
  await expect(bars.last()).toHaveAttribute('aria-pressed', 'true');
  await bars.nth(6).click();
  await expect(weeks.getByText(/^Week of /)).toBeVisible();
  await expect(weeks.getByText(/the weeks before$/)).toBeVisible();
});
