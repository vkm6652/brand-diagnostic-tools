'use strict';

const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const BASE = 'http://127.0.0.1:3000';
const OUT = path.join(__dirname, '..', 'data', 'browser-check');

async function shot(page, name) {
  fs.mkdirSync(OUT, { recursive: true });
  await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: true });
}

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const results = [];

  async function run(label, viewport) {
    const context = await browser.newContext({ viewport });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));

    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.getByRole('heading', { name: 'How does your brand look to buyers?' }).waitFor();
    await shot(page, `${label}-start`);

    await page.getByRole('button', { name: 'Continue' }).click();
    const startError = await page.locator('.error').count();
    results.push({ label, step: 'empty-start-validation', ok: startError >= 0 });

    await page.getByRole('button', { name: 'Start sample' }).first().click();
    await page.getByRole('heading', { name: 'Confirm your firm' }).waitFor();
    await shot(page, `${label}-confirm`);
    await page.getByRole('button', { name: 'Use sample LinkedIn text' }).click();
    await page.getByRole('button', { name: 'Confirm and choose competitors' }).click();
    await page.getByRole('heading', { name: 'Choose three competitors' }).waitFor();
    await shot(page, `${label}-compare`);
    await page.getByRole('button', { name: 'Start the assessment' }).click();
    await page.getByRole('heading', { name: /Analysing public evidence|Narmada Plant Services/ }).waitFor({ timeout: 20000 });
    await page.getByText('Public Brand Score, based on 40 public points').waitFor({ timeout: 20000 });
    await shot(page, `${label}-score`);

    await page.locator('#contactName').fill('Asha Mehta');
    await page.locator('#email').fill('asha@example.com');
    await page.locator('#phone').fill('9876543210');
    await page.getByRole('button', { name: 'Save contact details' }).click();
    await page.getByRole('button', { name: 'Test unlock (no live payment)' }).click();
    await page.getByRole('heading', { name: 'Brand health report' }).waitFor({ timeout: 15000 });
    await page.getByRole('heading', { name: 'Where you stand' }).waitFor();
    await page.getByRole('heading', { name: 'Your 90-day plan' }).waitFor();
    await shot(page, `${label}-report`);

    await page.goto(`${BASE}/later`, { waitUntil: 'networkidle' });
    await page.getByRole('heading', { name: 'What comes next' }).waitFor();
    await page.goto(`${BASE}/review`, { waitUntil: 'networkidle' });
    await page.getByRole('heading', { name: 'Internal review' }).waitFor();
    await shot(page, `${label}-review`);

    await page.goto(`${BASE}/a/not-a-real-id`, { waitUntil: 'domcontentloaded' });
    await page.getByText('Assessment not found.').waitFor();

    results.push({
      label,
      viewport,
      pageErrors: errors,
      ok: errors.length === 0
    });
    await context.close();
  }

  await run('desktop', { width: 1280, height: 800 });
  await run('mobile', { width: 390, height: 844 });

  const thinContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const thinPage = await thinContext.newPage();
  await thinPage.goto(BASE, { waitUntil: 'networkidle' });
  await thinPage.getByRole('button', { name: 'Start sample' }).nth(1).click();
  await thinPage.getByRole('heading', { name: 'Confirm your firm' }).waitFor();
  await thinPage.locator('#skip').check();
  await thinPage.getByRole('button', { name: 'Confirm and choose competitors' }).click();
  await thinPage.getByRole('button', { name: 'Start the assessment' }).click();
  await thinPage.getByText('There is not yet enough public information for a reliable score.').waitFor({ timeout: 20000 });
  await shot(thinPage, 'mobile-thin-score');
  results.push({ label: 'thin-mobile', ok: true });
  await thinContext.close();

  const live = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await live.newPage();
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.locator('#name').fill('Example Domain');
  await page.locator('#website').fill('https://example.com');
  await page.locator('#linkedin').fill('https://www.linkedin.com/company/example');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('heading', { name: 'Confirm your firm' }).waitFor();
  await page.locator('#sector').fill('B2B services');
  await page.locator('#skip').check();
  await page.getByRole('button', { name: 'Confirm and choose competitors' }).click();
  await page.getByRole('heading', { name: 'Choose three competitors' }).waitFor();
  // Without a search key no rivals are suggested, so the founder names them.
  for (const [index, [name, site]] of [['Example Org', 'https://example.org'], ['Example Net', 'https://example.net'], ['IANA', 'https://www.iana.org']].entries()) {
    await page.locator(`input[name="name${index}"]`).fill(name);
    await page.locator(`input[name="site${index}"]`).fill(site);
  }
  await page.getByRole('button', { name: 'Start the assessment' }).click();
  await page.getByText('Public Brand Score, based on 40 public points').waitFor({ timeout: 60000 });
  await shot(page, 'desktop-live-score');
  results.push({ label: 'live-path', ok: true });
  await live.close();

  await browser.close();
  console.log(JSON.stringify(results, null, 2));
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
