import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

function metric(page: Page, name: string) {
  return page.getByText(name, { exact: true }).locator('..').locator('strong');
}

test('validates, exports, imports and restarts a custom Timber Gate battle', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/?mode=setup&renderer=webgl');
  await expect(page.getByRole('heading', { name: 'Scenario setup' })).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to scenario fields' })).toBeFocused();
  await page.keyboard.press('Enter');
  const name = page.getByLabel('Scenario name');
  await expect(name).toBeFocused();
  const seed = page.getByLabel('Seed', { exact: true });
  const duration = page.getByLabel('Duration (seconds)');
  const reed = page.getByRole('group', { name: /^Reed/ });
  const hill = page.getByRole('group', { name: /^Hill/ });
  const importInput = page.getByLabel('Import setup JSON');
  const play = page.getByRole('button', { name: 'Play battle' });

  await name.fill('Rain at Oak Gate');
  await seed.fill('4294967296');
  await duration.fill('90');
  await page.getByLabel('Arena', { exact: true }).selectOption('timber-gate');
  await page.getByLabel('Conditions', { exact: true }).selectOption('heavy-rain');
  await reed.getByLabel('Spearmen').fill('4');
  await reed.getByLabel('Axemen').fill('2');
  await reed.getByLabel('Bowmen').fill('1');
  await reed.getByLabel('Leader').selectOption('hersir');
  await hill.getByLabel('Spearmen').fill('0');
  await hill.getByLabel('Axemen').fill('0');
  await hill.getByLabel('Bowmen').fill('0');
  await hill.getByLabel('Leader').selectOption('none');

  await play.click();
  const alert = page.getByRole('alert');
  await expect(alert).toContainText('Seed must be <= 4294967295');
  await expect(alert).toBeFocused();
  await seed.fill('4294967295');
  await play.click();
  await expect(alert).toContainText('Hill must field between 1 and 100 warriors');
  await hill.getByLabel('Spearmen').fill('5');
  await hill.getByLabel('Bowmen').fill('2');

  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export JSON' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('shieldwall-setup.json');
  const json = await readFile(await download.path(), 'utf8');
  expect(JSON.parse(json)).toEqual({
    schemaVersion: 1,
    name: 'Rain at Oak Gate',
    arenaId: 'timber-gate',
    conditions: 'heavy-rain',
    seed: 4_294_967_295,
    timeLimitSeconds: 90,
    forces: {
      reed: { spearmen: 4, axemen: 2, bowmen: 1, leader: 'hersir' },
      hill: { spearmen: 5, axemen: 0, bowmen: 2, leader: 'none' },
    },
  });

  await name.fill('Edited draft');
  await importInput.setInputFiles({
    name: 'future-setup.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ ...JSON.parse(json), schemaVersion: 2 })),
  });
  await expect(alert).toContainText('Unsupported setup version');
  await expect(alert).toContainText('schemaVersion 1');
  await expect(name).toHaveValue('Edited draft');
  await importInput.setInputFiles({
    name: 'oversized-setup.json',
    mimeType: 'application/json',
    buffer: Buffer.from(json.padEnd(64 * 1024 + 1, ' ')),
  });
  await expect(alert).toContainText('Choose a Shieldwall setup JSON file of 64 KiB or less.');
  await expect(name).toHaveValue('Edited draft');
  await page.evaluate(() => {
    const read = File.prototype.text;
    File.prototype.text = function () {
      File.prototype.text = read;
      const contents = read.call(this);
      return new Promise<string>((resolve) => {
        window.addEventListener('complete-setup-import', () => resolve(contents), { once: true });
      });
    };
  });
  await importInput.setInputFiles(await download.path());
  await expect(page.getByRole('status')).toHaveText('Reading setup JSON…');
  await expect(seed).toBeDisabled();
  await expect(reed.getByLabel('Spearmen')).toBeDisabled();
  await page.evaluate(() => window.dispatchEvent(new Event('complete-setup-import')));
  await expect(page.getByRole('status')).toHaveText('Loaded Rain at Oak Gate.');
  await expect(name).toHaveValue('Rain at Oak Gate');
  await expect(seed).toBeEnabled();
  await expect(alert).toHaveCount(0);
  await page.screenshot({ fullPage: true, path: test.info().outputPath('sandbox-setup.png') });

  await play.click();
  await expect(page).toHaveURL(/mode=command&arena=custom&renderer=webgl/);
  await expect(page.getByRole('heading', { level: 1, name: 'Rain at Oak Gate' })).toBeVisible();
  await expect(page.getByText('Timber Gate · Heavy rain · Seed 4294967295')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Battle objective' })).toContainText('90 s');
  await expect(
    page.getByLabel('Selected group').locator('option[value="reed-spearmen"]'),
  ).toContainText('4 members');
  await expect(
    page.getByLabel('Selected group').locator('option[value="reed-axemen"]'),
  ).toContainText('2 members');
  await expect(
    page.getByLabel('Selected group').locator('option[value="reed-bowmen"]'),
  ).toContainText('1 members');
  await expect(page.getByText('Heavy · 48.0 mm/h')).toBeVisible();
  await expect(page.locator('[data-structure-count]')).toHaveAttribute(
    'data-gate-status',
    'intact',
    { timeout: 45_000 },
  );
  await page.screenshot({ path: test.info().outputPath('sandbox-custom-battle.png') });

  const tick = metric(page, 'Battle tick');
  await expect(tick).toHaveText('0');
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect.poll(async () => Number(await tick.textContent())).toBeGreaterThan(0);
  await page.getByRole('link', { name: 'Restart scenario' }).click();
  await expect(tick).toHaveText('0');
  await expect(metric(page, 'Requested rate')).toHaveText('0×');
  await expect(page.getByText('Timber Gate · Heavy rain · Seed 4294967295')).toBeVisible();
  await page.getByRole('link', { name: 'Edit scenario' }).click();
  await expect(page).toHaveURL(/mode=setup&renderer=webgl/);
  await expect(name).toHaveValue('Rain at Oak Gate');
  await expect(seed).toHaveValue('4294967295');
  await expect(reed.getByLabel('Leader')).toHaveValue('hersir');

  await page.setViewportSize({ width: 390, height: 844 });
  const longName = 'W'.repeat(64);
  await importInput.setInputFiles({
    name: 'long-name.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ ...JSON.parse(json), name: longName })),
  });
  await expect(page.getByRole('status')).toHaveText(`Loaded ${longName}.`);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await play.click();
  const title = page.getByRole('heading', { level: 1, name: longName });
  await expect(title).toBeVisible();
  expect(
    await title.evaluate((heading) => heading.getBoundingClientRect().right),
  ).toBeLessThanOrEqual(390);
  expect(errors).toEqual([]);
});

test('missing and incompatible active setups offer recovery', async ({ page }) => {
  await page.goto('/?mode=command&arena=custom&renderer=webgl');
  await expect(page.getByRole('heading', { name: 'Custom battle unavailable' })).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('Choose Play battle');
  await expect(page.getByLabel('Tactical battlefield')).toHaveCount(0);
  await page.evaluate(() =>
    sessionStorage.setItem('shieldwall.sandbox.active', '{"schemaVersion":2}'),
  );
  await page.reload();
  await expect(page.getByRole('alert')).toContainText('Unsupported setup version');
  await expect(page.getByLabel('Tactical battlefield')).toHaveCount(0);
  await page.getByRole('link', { name: 'Open Scenario setup' }).click();
  await expect(page).toHaveURL(/mode=setup&renderer=webgl/);
  await expect(page.getByRole('button', { name: 'Play battle' })).toBeEnabled();
  for (const width of [320, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    fullPage: true,
    path: test.info().outputPath('sandbox-setup-mobile.png'),
  });
});
