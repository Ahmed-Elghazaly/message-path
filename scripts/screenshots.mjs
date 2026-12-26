/**
 * Renders the README screenshots from the production build.
 *
 *   npm run build && npx vite preview --port 4173 &
 *   CHROMIUM_PATH=/path/to/chromium node scripts/screenshots.mjs
 */
import { chromium } from '@playwright/test';

const base = process.env.BASE_URL ?? 'http://localhost:4173/';
const executablePath = process.env.CHROMIUM_PATH;
const browser = await chromium.launch({
  ...(executablePath ? { executablePath } : {}),
  args: ['--no-sandbox', '--headless=new'],
});
const out = (name) => `docs/images/${name}.jpg`;

async function open(page, hash) {
  await page.goto(`${base}${hash}`);
  await page.waitForSelector('html[data-ready="true"]');
  await page.locator('#play').click(); // pause the autoplay
  await page.waitForTimeout(200);
}

async function at(page, fraction) {
  await page.evaluate((f) => {
    const t = document.querySelector('#time');
    t.value = String(Number(t.max) * f);
    t.dispatchEvent(new Event('input'));
  }, fraction);
  await page.waitForTimeout(1800);
}

const desk = await browser.newPage({ viewport: { width: 1440, height: 900 } });

await open(desk, '#from=cairo&to=sydney');
await at(desk, 0.42);
await desk.screenshot({ path: out('hero'), type: 'jpeg', quality: 86 });

await open(desk, '#from=london&to=new-york');
await at(desk, 0.55);
await desk.locator('#fit').click();
await desk.waitForTimeout(2500);
await desk.screenshot({ path: out('whole-route'), type: 'jpeg', quality: 86 });

await desk.locator('#stops .leg.kind-sea button').first().click();
await desk.waitForTimeout(1500);
await desk.screenshot({ path: out('cable-card'), type: 'jpeg', quality: 86 });

await open(
  desk,
  '#from=tokyo&to=los-angeles&msg=%E3%81%93%E3%82%93%E3%81%AB%E3%81%A1%E3%81%AF%20%F0%9F%91%8B%F0%9F%8F%BD',
);
await at(desk, 0.6);
await desk.locator('#journey').evaluate((el) => el.scrollTo(0, el.scrollHeight));
await desk.waitForTimeout(400);
await desk.screenshot({ path: out('packet'), type: 'jpeg', quality: 86 });

await open(desk, '#from=cairo&to=sydney');
await desk.getByRole('button', { name: 'How this works and what is modelled' }).click();
await desk.waitForTimeout(300);
await desk.screenshot({ path: out('about'), type: 'jpeg', quality: 86 });

const phone = await browser.newPage({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
});
await open(phone, '#from=mumbai&to=london');
await at(phone, 0.5);
await phone.screenshot({ path: out('phone'), type: 'jpeg', quality: 82 });

await browser.close();
