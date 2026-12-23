import { test, expect, Page } from '@playwright/test';

const roles = { citizen: 'Citizen Seva', panchayat: 'Gram Panchayat', survey: 'Field Surveyor', admin: 'District Admin' };

async function login(page: Page, role: keyof typeof roles) {
  await page.route(/^https?:\/\/(?!127\.0\.0\.1:)/, route => route.abort());
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.getByText(roles[role], { exact: true }).first().click();
  await expect(page.getByText('Live account', {exact:true})).toHaveCount(0);
  await page.getByText(/1-Click Demo Fill/).first().click();
  await page.locator('button[type=submit]').click();
  await expect(page.getByTitle(/Sign Out/)).toBeVisible();
}

test('citizen submits evidence, official resolves and citizen sees the result', async ({page, browser}) => {
  test.setTimeout(120000);
  await login(page, 'citizen');
  await page.locator('aside').getByText(/Lodge/).click();
  await page.getByPlaceholder(/road near/).fill('Broken school road');
  await page.getByPlaceholder(/Explain/).fill('Pothole in the road at the school gate');
  await page.getByPlaceholder(/Middle School Gate/).fill('School gate');
  await page.getByText('Record voice note (60s)').click();
  await expect(page.getByText('Stop recording', {exact: true})).toBeVisible();
  await page.locator('input[type=file]').first().setInputFiles('public/favicon.png');
  await expect(page.locator('img[src^="data:image"]').first()).toBeVisible();
  await page.getByText('Stop recording', {exact:true}).click();
  await expect(page.getByLabel('Voice note preview')).toBeVisible();
  await page.locator('button[type=submit]').click();
  await expect(page.getByText('Broken school road').first()).toBeVisible();
  const official = await browser.newPage();
  await login(official, 'panchayat');
  await official.locator('aside').getByText(/Grievance/).click();
  await official.getByText('Broken school road').first().click();
  await expect(official.locator('img[src^="blob:"]').first()).toBeVisible();
  await expect(official.getByLabel('Citizen voice note')).toBeVisible();
  await expect.poll(() => official.getByLabel('Citizen voice note').evaluate((audio: HTMLAudioElement) => audio.readyState)).toBeGreaterThan(0);
  await official.getByText(/Mark Issue Resolved/).click();
  await expect(official.getByText(/marked as Resolved/)).toBeVisible();
  await official.close();
  await page.reload({waitUntil: 'domcontentloaded'});
  await page.locator('aside').getByText(/Track/).click();
  await expect(page.getByText('Broken school road').first()).toBeVisible();
  await expect(page.getByText('4. Resolved').locator('..')).toHaveClass(/bg-emerald-600/);
  await page.getByTitle(/Sign Out/).click();
  await page.reload({waitUntil: 'domcontentloaded'});
  await expect(page.getByText(/1-Click Demo Fill/).first()).toBeVisible();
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
  await expect(page.locator('form').first()).toContainText('admin123');
});

test('GramBot greets offline and reconnects on the next message', async ({page}) => {
  await page.route('**/portal/demo', route => route.abort());
  await login(page, 'citizen');
  await page.locator('aside').getByText(/GramBot/).click();
  const input = page.getByPlaceholder(/Ask GramBot/);
  await input.fill('hello');
  await input.press('Enter');
  await expect(page.getByText(/Hello! I’m GramBot/)).toBeVisible();
  await page.unroute('**/portal/demo');
  const chat = page.waitForRequest('**/portal/chat');
  await input.fill('hello');
  await input.press('Enter');
  expect((await chat).postDataJSON().turns).toEqual([]);
  await expect(page.getByText(/Namaste! I can help/)).toBeVisible();
  await expect(page.getByText('No matching browser records.')).toHaveCount(0);
});

test('browser dashboard uses 2026 projected totals and blends local surveys', async ({page}) => {
  await page.route('**/portal/demo', route => route.abort());
  await login(page, 'panchayat');
  const main = page.locator('main');
  await expect(main).toContainText('2026 Est.');
  await expect(main).toContainText('76.5%');
  await page.evaluate(() => {
    const key = 'gramverse_households_data';
    const existing = JSON.parse(localStorage.getItem(key) || '[]');
    localStorage.setItem(key, JSON.stringify([...existing, {...existing[0], id:'sample-new',
      villageId:'vil_kothri', drinkingWaterSource:'Tap Connection'}]));
    window.dispatchEvent(new Event('gramverse-storage-change'));
  });
  await expect(main).toContainText('1 updated surveys');
  await expect(main).toContainText('78.6%');
  await expect(main).toContainText('2,685 households');
});

test('mobile citizen access and browser-only fallback', async ({page}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('**/portal/demo', route => route.abort());
  await login(page, 'citizen');
  await expect(page.locator('main')).toContainText('Kothri Kalan');
  await expect(page.locator('main')).not.toContainText('Broken school road');
});

for (const role of ['admin', 'citizen', 'panchayat'] as const) {
  test('GramBot sources and follow-up for ' + role, async ({page}) => {
    await login(page, role);
    await page.locator('aside').getByText(/GramBot/).click();
    await page.getByText('How many households have tap water?').click();
    await expect(page.getByText(/Kothri Kalan: .*surveyed households have tap water/).first()).toBeVisible();
    await page.getByPlaceholder(/Ask GramBot/).fill('And how many lack it?');
    await page.getByPlaceholder(/Ask GramBot/).press('Enter');
    await expect(page.getByText(/Retrieved Knowledge Citations/)).toHaveCount(2);
    await page.getByTitle('New chat').click();
    await expect(page.getByText(/Retrieved Knowledge Citations/)).toHaveCount(0);
  });
}


test('chat history survives reload, supports deletion and prepares a draft', async ({page}) => {
  await login(page, 'citizen');
  const open = () => page.locator('aside').getByText(/GramBot/).click();
  await open();
  const input = page.getByPlaceholder(/Ask GramBot/);
  await input.fill('How many households have tap water?');
  await input.press('Enter');
  await expect(page.getByText(/Retrieved Knowledge Citations/)).toBeVisible();
  await page.reload({waitUntil:'domcontentloaded'});
  await open();
  await expect(page.getByText(/Retrieved Knowledge Citations/)).toBeVisible();
  await page.getByTitle('New chat').click();
  await page.getByTitle('Chat history').click();
  await page.getByTitle('Delete chat').locator('..').getByText('How many households have tap water?').click();
  await expect(page.getByText(/Retrieved Knowledge Citations/)).toBeVisible();
  await page.getByTitle('Chat history').click();
  page.once('dialog', dialog => dialog.accept());
  await page.getByTitle('Delete chat').click();
  await expect(page.getByText(/Retrieved Knowledge Citations/)).toHaveCount(0);
  const issue = 'Streetlight broken near the library';
  await input.fill(issue);
  await input.press('Enter');
  await page.getByText(/Use in grievance/).click();
  await expect(page.getByPlaceholder(/Explain/)).toHaveValue(issue);
});

test('citizen can get guidance and auto-fill a complaint without submitting', async ({page}) => {
  await login(page, 'citizen');
  await page.locator('aside').getByText(/GramBot/).click();
  const requests: string[] = [];
  page.on('request', r => {
    if (r.method() === 'POST' && /\/(chat|grambot|village|complaints)$/.test(r.url())) requests.push(r.url());
  });
  const send = async (text: string) => {
    const input = page.getByPlaceholder(/Ask GramBot/);
    await input.fill(text);
    await input.press('Enter');
  };
  await send('i wnat to file complaint');
  await page.getByRole('button', {name:'Show steps'}).click();
  await expect(page.getByText(/1\. Open Lodge Grievance/)).toBeVisible();
  await page.getByRole('button', {name:'Fill it for me'}).click();
  await send('Water pipe is leaking');
  await expect(page.getByText(/Where is the problem/)).toBeVisible();
  await send('Ward 4 by the market');
  await expect(page.getByText(/Water · Ward 4/)).toBeVisible();
  await page.getByRole('button', {name:'Edit location'}).click();
  await send('Ward 6 by the market');
  await page.getByRole('button', {name:'Change category'}).click();
  await page.getByRole('button', {name:'Sanitation', exact:true}).click();
  await page.getByRole('button', {name:'Review form'}).click();
  await expect(page.getByPlaceholder(/road near/)).toHaveValue('Water pipe is leaking');
  await expect(page.getByPlaceholder(/Explain/)).toHaveValue('Water pipe is leaking');
  await expect(page.getByPlaceholder(/Middle School Gate/)).toHaveValue('Ward 6 by the market');
  await expect(page.locator('select').filter({has:page.locator('option[value="Water"]')})).toHaveValue('Sanitation');
  expect(requests).toEqual([]);
});

for (const offline of [true, false]) {
  test('submit a reviewed grievance inside chat ' + (offline ? 'in browser' : 'on server'), async ({page}) => {
    if (offline) await page.route('**/portal/demo', route => route.abort());
    await login(page, 'citizen');
    await page.locator('aside').getByText(/GramBot/).click();
    const sent: string[] = [];
    page.on('request', r => {
      if (r.method() === 'POST' && /\/(complaints|chat|village|grambot)$/.test(r.url())) sent.push(r.url());
    });
    const input = page.getByPlaceholder(/Ask GramBot/);
    const send = async (text: string) => { await input.fill(text); await input.press('Enter'); };
    await send(offline ? 'meri shikayat submit karo' : 'Submit my grievance');
    await expect(page.getByText(offline ? /Kya dikkat hai/ : /What happened/)).toBeVisible();
    const issue = offline ? 'Pani ki pipe toot gayi hai' : 'Water pipe leaking at junction';
    await send(issue);
    await send(offline ? 'Mandir ke paas' : 'Ward 5 bridge');
    await send(offline ? 'submit karo' : 'submit my grievance');
    const button = page.getByRole('button', {name:offline ? 'Shikayat submit karein' : 'Submit grievance', exact:true});
    await expect(button).toBeVisible();
    expect(sent).toEqual([]);
    await button.click();
    await expect(page.getByText(offline ? /sirf is browser mein save hui hai.*#cmp_/i : /Submitted to the demo server.*#\d+/)).toBeVisible();
    await expect(button).toHaveCount(0);
    expect(sent).toHaveLength(offline ? 0 : 1);
    await page.locator('aside').getByText(/Track/).click();
    await expect(page.getByText(issue, {exact:true}).first()).toBeVisible();
  });
}

test('complaint guide switches languages during a draft', async ({page}) => {
  await login(page, 'citizen');
  await page.locator('aside').getByText(/GramBot/).click();
  const input = page.getByPlaceholder(/Ask GramBot/);
  await input.fill('मुझे शिकायत दर्ज करनी है');
  await input.press('Enter');
  await page.getByRole('button', {name:'फ़ॉर्म भरें'}).click();
  await expect(page.getByText(/क्या समस्या है/)).toBeVisible();
  await input.fill('Water pipe is leaking');
  await input.press('Enter');
  await expect(page.getByText(/Where is the problem/)).toBeVisible();
  await input.fill('स्कूल के पास');
  await input.press('Enter');
  await expect(page.getByText(/यह आपका मसौदा है/)).toBeVisible();
  await expect(page.getByText(/पानी · स्कूल के पास/)).toBeVisible();
});

test('guided complaint works offline and supports cancellation and inline details', async ({page}) => {
  await page.route('**/portal/demo', route => route.abort());
  await login(page, 'citizen');
  await page.locator('aside').getByText(/GramBot/).click();
  const input = page.getByPlaceholder(/Ask GramBot/);
  await input.fill('मुझे शिकायत दर्ज करनी है');
  await input.press('Enter');
  await page.getByRole('button', {name:'रद्द करें'}).click();
  await expect(page.getByText(/मसौदा रद्द/)).toBeVisible();
  await input.fill('I want to file a complaint about a broken streetlight near the library');
  await input.press('Enter');
  await input.fill('yes');
  await input.press('Enter');
  await page.getByRole('button', {name:'Review form'}).click();
  await expect(page.getByPlaceholder(/road near/)).toHaveValue('a broken streetlight');
  await expect(page.getByPlaceholder(/Middle School Gate/)).toHaveValue('near the library');
});

if (process.env.GRAMBOT_LIVE_TEST === '1') {
  test('live Gemini remembers a synthetic question', async ({page}) => {
    await page.route('**/portal/demo', route => route.abort());
    await login(page, 'citizen');
    await page.unroute('**/portal/demo');
    await page.locator('aside').getByText(/GramBot/).click();
    const input = page.getByPlaceholder(/Ask GramBot/);
    await input.fill('hello');
    await input.press('Enter');
    await expect(page.getByText('Gemini', {exact:true})).toHaveCount(1, {timeout:45000});
    await page.getByTitle('New chat').click();
    await input.fill('My imaginary pet is called Mango. Reply only with OK.');
    await input.press('Enter');
    await expect(page.getByText('Gemini', {exact:true})).toHaveCount(1, {timeout:45000});
    await input.fill('What is the name of my imaginary pet? Answer with one word.');
    await input.press('Enter');
    await expect(page.getByText('Gemini', {exact:true})).toHaveCount(2, {timeout:45000});
    await expect(page.getByText(/^Mango[.!]?$/i)).toBeVisible();
  });
}
