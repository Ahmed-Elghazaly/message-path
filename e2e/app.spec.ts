import { expect, test, type Page } from '@playwright/test';

/** Collects page errors and any request that leaves the app's own origin. */
function watch(page: Page): { errors: string[]; outside: string[] } {
  const errors: string[] = [];
  const outside: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (!['localhost', '127.0.0.1'].includes(u.hostname) && u.protocol !== 'data:') outside.push(r.url());
  });
  return { errors, outside };
}

async function ready(page: Page, hash = ''): Promise<void> {
  await page.goto(`/${hash}`);
  await expect(page.locator('html')).toHaveAttribute('data-ready', 'true');
}

test('opens on a Cairo to Sydney journey with real cables and no outside requests', async ({ page }) => {
  const w = watch(page);
  await ready(page);
  await expect(page.locator('#journey')).toBeVisible();
  await expect(page.getByTestId('one-way')).toHaveText(/^\d+(\.\d)? ms$/);
  await expect(page.locator('.eyebrow')).toHaveText('Cairo to Sydney');
  await expect(page.locator('#cable-count')).toHaveText(/^\d{3}$/);
  const stops = page.locator('#stops .stop');
  expect(await stops.count()).toBeGreaterThan(3);
  await expect(stops.first()).toContainText('Cairo');
  await expect(stops.last()).toContainText('Sydney');
  await expect(page.locator('#stops .leg.kind-sea').first()).toContainText('undersea');
  await expect(page.locator('.packet')).toContainText('IPv6 packet');
  expect(w.errors).toEqual([]);
  expect(w.outside).toEqual([]);
});

test('London to New York matches the physics and the measured ping', async ({ page }) => {
  const w = watch(page);
  await ready(page, '#from=london&to=new-york');
  const oneWay = parseFloat((await page.getByTestId('one-way').textContent()) ?? '');
  expect(oneWay * 2).toBeGreaterThan(55);
  expect(oneWay * 2).toBeLessThan(70);
  await expect(page.getByTestId('measured')).toContainText('70.0 ms round trip');
  await expect(page.locator('#stops')).toContainText('EXA Express');
  expect(w.errors).toEqual([]);
});

test('sends a new message from the form and switches between routes', async ({ page }) => {
  await ready(page);
  await page.locator('#from').selectOption('tokyo');
  await page.locator('#to').selectOption('los-angeles');
  await page.locator('#message').fill('こんにちは 👋🏽');
  await page.getByRole('button', { name: 'Send the message' }).click();
  await expect(page.locator('.eyebrow')).toHaveText('Tokyo to Los Angeles');
  await expect(page).toHaveURL(/from=tokyo&to=los-angeles/);
  await expect(page.locator('.packet')).toContainText('7-character message is 24 bytes');
  const tabs = page.getByRole('radio');
  await expect(tabs).toHaveCount(3);
  const first = await page.getByTestId('one-way').textContent();
  await tabs.nth(2).click();
  await expect(tabs.nth(2)).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('one-way')).not.toHaveText(first ?? '');
  await expect(page).toHaveURL(/route=2/);
});

test('swapping to the same city disables sending', async ({ page }) => {
  await ready(page);
  await page.locator('#to').selectOption('cairo');
  await expect(page.locator('#same-city')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send the message' })).toBeDisabled();
  await page.locator('#to').selectOption('lagos');
  await page.getByRole('button', { name: 'Swap the two cities' }).click();
  await expect(page.locator('#from')).toHaveValue('lagos');
  await expect(page.locator('#to')).toHaveValue('cairo');
});

test('a cable in the list opens its card with real facts', async ({ page }) => {
  await ready(page, '#from=london&to=new-york');
  await page.locator('#stops .leg.kind-sea button').first().click();
  const card = page.locator('#card');
  await expect(card).toBeVisible();
  await expect(card.locator('#card-title')).toHaveText('EXA Express');
  await expect(card).toContainText('4,600 km official');
  await expect(card).toContainText('In service since 2015');
  await page.getByRole('button', { name: 'Close' }).first().click();
  await expect(card).toBeHidden();
});

test('settings change the route at once', async ({ page }) => {
  await ready(page, '#from=cairo&to=new-york');
  await page.locator('.settings summary').click();
  const before = await page.getByTestId('one-way').textContent();
  await page.locator('#detour').fill('2');
  await page.locator('#detour').dispatchEvent('change');
  await expect(page.getByTestId('one-way')).not.toHaveText(before ?? '');
  await expect(page).toHaveURL(/detour=2/);
  await page.locator('#ip4').check();
  await expect(page.locator('.packet')).toContainText('IPv4 packet');
  await page.locator('#planned').check();
  await expect(page).toHaveURL(/planned=1/);
});

test('plays to the end at real speed and reports delivery', async ({ page }) => {
  await ready(page, '#from=singapore&to=sydney');
  await page.locator('#speed').selectOption('real');
  await page.locator('#time').fill('0');
  await page.locator('#time').dispatchEvent('input');
  await page.getByRole('button', { name: 'Play' }).click();
  await expect(page.locator('#clock')).toContainText('Delivered after', { timeout: 5000 });
  await expect(page.locator('#where')).toHaveText('Arrived in Sydney');
  await expect(page.locator('#stops .stop').last()).toHaveClass(/passed/);
});

test('the globe responds to dragging, wheel, keys and clicks without errors', async ({ page }) => {
  const w = watch(page);
  await ready(page);
  const globe = page.locator('#globe');
  const box = await globe.boundingBox();
  if (!box) throw new Error('no canvas');
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 3;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + 120, cy + 30, { steps: 6 });
  await page.mouse.up();
  await expect(page.locator('#follow')).toHaveAttribute('aria-pressed', 'false');
  await page.mouse.wheel(0, -300);
  await globe.focus();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('+');
  await page.getByRole('button', { name: 'Whole route' }).click();
  await page.getByRole('button', { name: 'Follow' }).click();
  await expect(page.locator('#follow')).toHaveAttribute('aria-pressed', 'true');
  await page.mouse.click(cx, cy);
  await page.waitForTimeout(300);
  expect(w.errors).toEqual([]);
});

test('the explainer names what is real and what is modelled', async ({ page }) => {
  await ready(page);
  await page.getByRole('button', { name: 'How this works and what is modelled' }).click();
  const d = page.locator('#about');
  await expect(d).toBeVisible();
  await expect(d).toContainText('1.4682');
  await expect(d).toContainText('What is modelled');
  await d.getByRole('button', { name: 'Close' }).click();
  await expect(d).toBeHidden();
});

test('fits the screen without sideways scrolling', async ({ page }) => {
  await ready(page);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await page.getByRole('button', { name: 'Send the message' }).scrollIntoViewIfNeeded();
  await expect(page.getByRole('button', { name: 'Send the message' })).toBeVisible();
});
