import { test, expect, Page } from '@playwright/test';

const roles = { citizen: 'Citizen Seva', panchayat: 'Gram Panchayat', survey: 'Field Surveyor', admin: 'District Admin' };

async function login(page: Page, role: keyof typeof roles) {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.getByText(roles[role], { exact: true }).first().click();
  await page.getByLabel('Account email').fill(role + '@example.test');
  await page.getByLabel('Password', { exact: true }).fill(process.env.BROWSER_TEST_PASSWORD!);
  await page.locator('button[type=submit]').click();
  await expect(page.getByTitle(/Sign Out/)).toBeVisible();
}

test('citizen submits evidence, official resolves and citizen sees the result', async ({page, browser}) => {
  await login(page, 'citizen');
  await page.locator('aside').getByText(/Lodge/).click();
  await page.getByPlaceholder(/road near/).fill('Broken school road');
  await page.getByPlaceholder(/Explain/).fill('Pothole in the road at the school gate');
  await page.getByPlaceholder(/Middle School Gate/).fill('School gate');
  await page.locator('input[type=file]').first().setInputFiles('public/favicon.png');
  await expect(page.locator('img[src^="data:image"]').first()).toBeVisible();
  await page.locator('button[type=submit]').click();
  await expect(page.getByText('Broken school road').first()).toBeVisible();
  const official = await browser.newPage();
  await login(official, 'panchayat');
  await official.locator('aside').getByText(/Grievance/).click();
  await official.getByText('Broken school road').first().click();
  await expect(official.locator('img[src^="blob:"]').first()).toBeVisible();
  await official.getByText(/Mark Issue Resolved/).click();
  await expect(official.getByText(/marked as Resolved/)).toBeVisible();
  await official.close();
  await page.reload({waitUntil: 'domcontentloaded'});
  await page.locator('aside').getByText(/Track/).click();
  await expect(page.getByText('Broken school road').first()).toBeVisible();
  await expect(page.getByText('4. Resolved').locator('..')).toHaveClass(/bg-emerald-600/);
  await page.getByTitle(/Sign Out/).click();
  await page.reload({waitUntil: 'domcontentloaded'});
  await expect(page.getByLabel('Account email')).toBeVisible();
});

test('offline survey survives a failed retry and appears in the registry', async ({page}) => {
  await login(page, 'survey');
  await page.context().setOffline(true);
  await page.getByPlaceholder(/Rameshwar/).fill('Survey Test');
  await page.getByPlaceholder(/4481/).fill('1234');
  await page.locator('button[type=submit]').click();
  await expect(page.getByText(/Pending upload/)).toBeVisible();
  await page.route('**/portal/surveys/*', route => route.abort());
  const failed = page.waitForEvent('requestfailed', r => r.url().includes('/portal/surveys/'));
  await page.context().setOffline(false);
  await failed;
  await page.unroute('**/portal/surveys/*');
  const ack = page.waitForResponse(r => r.url().includes('/portal/surveys/') && r.ok());
  await page.reload({waitUntil: 'domcontentloaded'});
  await ack;
  await page.getByText('Asset', {exact:true}).click();
  await page.getByPlaceholder(/Public Handpump/).fill('Test pump');
  await page.locator('button[type=submit]').click();
  await expect(page.getByText(/Survey confirmed/)).toBeVisible();
  await page.getByTitle(/Sign Out/).click();
  await login(page, 'panchayat');
  await page.locator('aside').getByText(/Household/).click();
  await expect(page.getByText('Survey Test', {exact:true})).toHaveCount(1);
});

test('district overview, reports and local demo', async ({page}) => {
  await login(page, 'admin');
  await expect(page.locator('main')).not.toContainText('NaN');
  await page.locator('aside').getByText(/Reports/).click();
  const download = page.waitForEvent('download');
  await page.getByText('Download District PDF', {exact:true}).click();
  expect((await download).suggestedFilename()).toMatch(/pdf$/i);
  await page.getByTitle(/Sign Out/).click();
  await page.getByText('Local demo', {exact:true}).click();
  await expect(page.locator('form').first()).toContainText('admin123');
});

test('mobile citizen and demo sign-in stay separate', async ({page}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page, 'citizen');
  await expect(page.locator('main')).toContainText('Amlaha');
  await page.getByTitle(/Sign Out/).click();
  await page.getByText('Local demo', {exact:true}).click();
  await page.getByText(/1-Click Demo/).first().click();
  await page.locator('button[type=submit]').click();
  await expect(page.locator('main')).toContainText('Kothri Kalan');
  await expect(page.locator('main')).not.toContainText('Broken school road');
});
