// The app as it ships: built, and held to the Content-Security-Policy that
// vite.config.ts writes into it, which the dev server the other tests use has not.
import { expect, test } from '@playwright/test';

test.use({ baseURL: 'http://localhost:4174', serviceWorkers: 'block' });

test('the built app breaks none of its own policy', async ({ page }) => {
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => message.type() === 'error' && problems.push(message.text()));
  await page.addInitScript(() => {
    // Where the system's share sheet would take the card, the app's own shows it.
    Object.defineProperty(navigator, 'canShare', { value: () => false });
    document.addEventListener('securitypolicyviolation', (event) =>
      console.error(`policy: ${event.violatedDirective} ${event.blockedURI}`),
    );
  });

  await page.goto('/');
  const policy = await page
    .locator('meta[http-equiv="Content-Security-Policy"]')
    .getAttribute('content');
  expect(policy).toContain("default-src 'none'");
  expect(policy).not.toContain('unsafe');

  // Through what draws, animates, sets styles and makes images: the finish makes a PNG.
  await page.getByRole('button', { name: /without sync/i }).click();
  for (const tab of ['History', 'Progress', 'More', 'Train']) {
    await page.getByRole('link', { name: tab }).click();
  }
  await page.getByRole('button', { name: 'Start an empty session' }).click();
  await page.getByRole('button', { name: 'Add an exercise' }).click();
  await page.getByRole('searchbox').fill('low-bar');
  await page.getByRole('button', { name: 'Low-Bar Squat', exact: true }).click();
  const composer = page.getByRole('region', { name: 'Set 1 of 1' });
  await composer.getByRole('button', { name: 'More load' }).click();
  await composer.getByRole('button', { name: 'More reps' }).click();
  await composer.getByRole('button', { name: '8', exact: true }).click();
  await page.getByRole('button', { name: 'Back to the session', exact: true }).click();
  await page.getByRole('button', { name: 'Finish session' }).first().click();
  await page.getByRole('button', { name: 'Share' }).click();
  await expect(page.getByRole('img', { name: /The session as a card/ })).toBeVisible();

  expect(problems).toEqual([]);
});

test('the built app has nothing of the demo in it', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /without sync/i }).waitFor();
  const scripts = await page.evaluate(async () => {
    const urls = [...document.scripts].map((s) => s.src).filter(Boolean);
    return Promise.all(urls.map(async (url) => (await fetch(url)).text()));
  });
  expect(scripts.join('')).toContain('Askēsis');
  expect(scripts.join('')).not.toMatch(/sisyphos[.-]demo|demo\/start|assets\/start-/);
});

test('a script the page did not ship does not run', async ({ page }) => {
  await page.goto('/');
  const ran = await page.evaluate(() => {
    const script = document.createElement('script');
    script.textContent = 'window.__injected = true';
    document.head.append(script);
    return '__injected' in window;
  });
  expect(ran).toBe(false);
});
