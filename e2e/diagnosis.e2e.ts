/* eslint-disable */
// @ts-nocheck
import { expect, test, type Locator, type Page } from '@playwright/test';
import { openSeeded, savedSession } from './seed.ts';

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

/* Temporary: says what GitHub's machine does with a tap after a swipe. Removed once known. */
interface Variant {
  name: string;
  flick?: boolean;
  swipe?: boolean;
  wait?: number;
  by?: 'locator' | 'finger';
}
const VARIANTS: Variant[] = [
  { name: 'as the test', flick: true, swipe: true },
  { name: 'no flick', swipe: true },
  { name: 'no swipe', flick: true },
  { name: 'neither' },
  { name: 'a second later', flick: true, swipe: true, wait: 1000 },
  { name: 'by locator.tap', flick: true, swipe: true, by: 'locator' },
  { name: 'by the same finger', flick: true, swipe: true, by: 'finger' },
];
for (const v of VARIANTS) {
  test(`diagnosis: ${v.name}`, async ({ page }) => {
    await startPlan(page);
    await page.waitForTimeout(500);
    await page.evaluate(() => {
      const log: string[] = [];
      const t0 = performance.now();
      const where = (t: EventTarget | null) => {
        const el = t instanceof Element ? t : null;
        const row = el?.closest('.swipe');
        const n = row ? [...document.querySelectorAll('.swipe')].indexOf(row) + 1 : 0;
        return `${el?.tagName.toLowerCase()}.${el?.classList[0] ?? ''}${n ? `@row${n}` : el?.closest('.composer') ? '@composer' : ''}`;
      };
      const say = (what: string) => log.push(`${Math.round(performance.now() - t0)} ${what}`);
      for (const type of [
        'touchstart',
        'touchend',
        'touchcancel',
        'pointerdown',
        'pointerup',
        'pointercancel',
        'click',
        'contextmenu',
        'scrollend',
      ])
        window.addEventListener(
          type,
          (e) =>
            say(
              `${type} ${where(e.target)}${e.defaultPrevented ? ' prevented' : ''} y${Math.round(scrollY)}`,
            ),
          { capture: true, passive: true },
        );
      window.addEventListener('click', (e) => say(`click bubbled ${where(e.target)}`));
      Object.assign(window, { __log: log, __say: say });
    });
    const say = (what: string) =>
      page.evaluate((w) => (window as unknown as { __say: (x: string) => void }).__say(w), what);
    const touch = await finger(page);
    if (v.flick) {
      const from = await middle(setRow(page, 3));
      await touch.down(from);
      await touch.move({ x: from.x, y: from.y - 200 }, 8);
      await touch.up();
      await still(page);
      await page.evaluate(() => window.scrollTo(0, 0));
      await say('-- flicked');
    }
    if (v.swipe) {
      await touch.down(await middle(setRow(page, 2)));
      await touch.move({ x: touch.at.x - 110, y: touch.at.y });
      await touch.up();
      await expect(page.locator('.swipe.open')).toHaveCount(1);
      await say('-- swiped');
    }
    if (v.wait) await page.waitForTimeout(v.wait);
    const at = await middle(setRow(page, 3));
    const hit = await page.evaluate((p) => {
      const el = document.elementFromPoint(p.x, p.y);
      const box = (e: Element | null) => {
        const r = e?.getBoundingClientRect();
        return r ? [r.left, r.top, r.right, r.bottom].map(Math.round).join(',') : '-';
      };
      const rows = [...document.querySelectorAll('.swipe')].slice(0, 4).map(box);
      return {
        el: `${el?.tagName}.${el?.className}`,
        composer: !!el?.closest('.composer'),
        rows,
        composerBox: box(document.querySelector('.composer')),
        view: [innerWidth, innerHeight, visualViewport?.scale, devicePixelRatio],
        scrollY,
        font: getComputedStyle(document.body).fontFamily,
      };
    }, at);
    const label = () => page.locator('.composer').getAttribute('aria-label');
    const tap = async () => {
      if (v.by === 'locator') await setRow(page, 3).tap();
      else if (v.by === 'finger') {
        await touch.down(at);
        await touch.up();
      } else await page.touchscreen.tap(at.x, at.y);
    };
    await tap();
    await page.waitForTimeout(1500);
    const first = await label();
    await say('-- tapped once');
    if (first !== 'Set 3 of 3') {
      await tap();
      await page.waitForTimeout(1500);
    }
    const log = await page.evaluate(() => (window as unknown as { __log: string[] }).__log);
    console.log(
      `DIAG ${v.name} | tap at ${Math.round(at.x)},${Math.round(at.y)} | after one: ${first} | at the end: ${await label()}\nDIAG ${v.name} | ${JSON.stringify(hit)}\nDIAG ${v.name} | ${log.join(' ; ')}`,
    );
  });
}
