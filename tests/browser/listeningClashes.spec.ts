import { expect, test, type Page } from './battlefieldTest.js';

const ready = { timeout: 45_000 };
const reportsName = 'Heard sounds';

function metric(page: Page, name: string) {
  return page.getByText(name, { exact: true }).locator('..').locator('strong');
}

async function playToCheckpoint(page: Page, tick: number) {
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect(metric(page, 'Battle tick')).toHaveText(String(tick), ready);
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
}

async function expectHiddenContact(page: Page) {
  const battlefield = page.locator('.shieldwall-battlefield__status');
  await expect(metric(page, 'Visible enemies')).toHaveText('0');
  await expect(metric(page, 'Last-seen enemies')).toHaveText('0');
  await expect(battlefield).toHaveAttribute('data-enemy-meshes', '0');
  await expect(battlefield).toHaveAttribute('data-enemy-shadow-casters', '0');
  await expect(battlefield).toHaveAttribute('data-pickable-contacts', '0');
}

test('hears the screened clash, masks it in heavy rain and hears again from closer cover', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.setViewportSize({ width: 820, height: 780 });
  await page.goto('/?mode=command&arena=listening-yard&renderer=webgl');
  const source = page.getByRole('combobox', { name: 'Listening drill' });
  const conditions = page.getByRole('combobox', { name: 'Listening conditions' });
  await expect(page.getByRole('region', { name: 'Heard footsteps' })).toBeVisible(ready);
  await source.selectOption('clashes');
  await expect(page).toHaveURL(/listening-source=clashes/u);
  await expect(page.getByText('Listening Yard · Melee clashes · Quiet ground')).toBeVisible();
  await expect(page.getByLabel('Selected group')).toHaveValue('reed-listener');
  const reports = page.getByRole('region', { name: reportsName });
  await expect(reports).toHaveAttribute('data-heard-report-count', '0', ready);

  await playToCheckpoint(page, 11);
  await expect(reports).toHaveAttribute('data-heard-report-count', '1');
  await expect(reports).toHaveAttribute('data-heard-marker-meshes', '1');
  await expect(reports).toHaveAttribute('data-heard-sound-class', 'melee-clash');
  await expect(reports).toHaveAttribute('data-heard-listener-x', '0');
  await expect(reports).toHaveAttribute('data-heard-listener-z', '5');
  await expect(reports).toHaveAttribute('data-heard-observed-tick', '11');
  await expect(reports).toHaveAttribute('data-heard-expires-tick', '161');
  await expect(reports.getByRole('listitem')).toContainText('Melee clash · South');
  await expect(reports.getByRole('listitem')).toContainText('Listener reed-listener-1');
  await expect(reports).toContainText('Direction only · side and range unknown');
  await expectHiddenContact(page);

  const showReports = reports.getByRole('checkbox', { name: 'Show sound reports' });
  await showReports.uncheck();
  await expect(reports).toHaveAttribute('data-heard-marker-meshes', '0');
  await expect(reports.getByRole('list')).toHaveCount(0);
  await showReports.check();
  await expect(reports).toHaveAttribute('data-heard-marker-meshes', '1');
  await page.getByRole('button', { name: 'Close inspection', exact: true }).click();
  await expect(metric(page, 'Battle tick')).toHaveText('11');
  await expect(reports.getByRole('listitem')).toContainText('Melee clash · South');
  await expectHiddenContact(page);
  await page.getByLabel('Tactical battlefield', { exact: true }).screenshot({
    path: test.info().outputPath('quiet-melee-clash.png'),
  });

  await conditions.selectOption('rain');
  await expect(page.getByText('Listening Yard · Melee clashes · Heavy rain')).toBeVisible();
  await expect(source).toHaveValue('clashes');
  await expect(reports).toHaveAttribute('data-heard-report-count', '0', ready);
  await playToCheckpoint(page, 11);
  await expect(reports).toHaveAttribute('data-heard-report-count', '0');
  await playToCheckpoint(page, 89);
  await expect(reports).toHaveAttribute('data-heard-report-count', '0');
  await expectHiddenContact(page);

  await page.getByRole('link', { name: 'Restart Listening Yard' }).click();
  await expect(metric(page, 'Battle tick')).toHaveText('0', ready);
  await expect(source).toHaveValue('clashes');
  await expect(conditions).toHaveValue('rain');
  await playToCheckpoint(page, 11);
  await page.getByLabel('Destination X').fill('0');
  await page.getByLabel('Destination Z').fill('2');
  await page.getByRole('button', { name: 'Issue move' }).click();
  await playToCheckpoint(page, 89);
  await expect(page.getByText('Movement', { exact: true }).locator('..').locator('dd')).toHaveText(
    'arrived',
  );
  const rainClash = reports.getByRole('listitem').filter({ hasText: 'Melee clash · South' });
  await expect(rainClash).toHaveAttribute('data-heard-sound-class', 'melee-clash');
  await expect(rainClash).toHaveAttribute('data-heard-observed-tick', '63');
  await expect(rainClash).toHaveAttribute('data-heard-listener-x', '0');
  const listenerZ = Number(await rainClash.getAttribute('data-heard-listener-z'));
  expect(listenerZ).toBeGreaterThanOrEqual(2);
  expect(listenerZ).toBeLessThan(3);
  await expect(reports.getByRole('listitem').filter({ hasText: 'Footsteps' })).toBeVisible();
  await expect(reports).toHaveAttribute('data-heard-marker-meshes', '2');
  await expectHiddenContact(page);
  await page.getByLabel('Tactical battlefield', { exact: true }).screenshot({
    path: test.info().outputPath('rain-melee-clash-from-cover.png'),
  });
  await source.selectOption('footsteps');
  await expect(page.getByText('Listening Yard · Heavy rain')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Heard footsteps' })).toBeVisible(ready);
  expect(errors).toEqual([]);
});
