import { expect, test, type Page } from './battlefieldTest.js';

const ready = { timeout: 45_000 };

function metric(page: Page, name: string) {
  return page.getByText(name, { exact: true }).locator('..').locator('strong');
}

async function expectNoContact(page: Page) {
  const visual = page.locator('.shieldwall-battlefield__status');
  await expect(metric(page, 'Visible enemies')).toHaveText('0');
  await expect(metric(page, 'Last-seen enemies')).toHaveText('0');
  await expect(visual).toHaveAttribute('data-enemy-meshes', '0');
  await expect(visual).toHaveAttribute('data-enemy-shadow-casters', '0');
  await expect(visual).toHaveAttribute('data-pickable-contacts', '0');
}

test('the CPU scout turns toward a real heard clash and holds when rain masks it', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.setViewportSize({ width: 820, height: 780 });
  await page.goto('/?mode=command&arena=listening-yard&renderer=webgl');
  const yard = page.getByRole('region', { name: 'Listening Yard conditions' });
  const drill = yard.getByRole('combobox', { name: 'Listening drill' });
  const conditions = yard.getByRole('combobox', { name: 'Listening conditions' });
  await drill.selectOption('cpu-post');
  await expect(page.getByText('Listening Yard · CPU listening post · Quiet ground')).toBeVisible(
    ready,
  );
  const faction = page.getByRole('combobox', { name: 'View faction' });
  await expect(faction).toHaveValue('reed');
  const heading = yard.getByText('Scout heading', { exact: true }).locator('..').locator('dd');
  const position = yard.getByText('Scout position', { exact: true }).locator('..').locator('dd');
  const assignment = yard
    .getByText('Scout assignment', { exact: true })
    .locator('..')
    .locator('dd');
  const reports = page.getByRole('region', { name: 'Heard sounds' });
  const battleTick = metric(page, 'Battle tick');
  const play = page.getByRole('button', { name: '4×', exact: true });

  await expect(heading).toHaveText('90°', ready);
  await expect(assignment).toHaveText('Hold position');
  await expect(position).toHaveText('X 0.00, Z 5.00 m');
  await expect(reports).toHaveAttribute('data-heard-report-count', '0');
  await expectNoContact(page);
  await play.click();
  await expect(battleTick).toHaveText('90', ready);
  await expect(heading).toHaveText('180°');
  await expect(assignment).toHaveText('Form in place');
  await expect(position).toHaveText('X 0.00, Z 5.00 m');
  await expect(reports.getByRole('listitem')).toContainText('Melee clash · South');
  await expect(reports).toHaveAttribute('data-heard-marker-meshes', '1');
  await expectNoContact(page);
  await page.getByLabel('Tactical battlefield', { exact: true }).screenshot({
    path: test.info().outputPath('quiet-post-facing-south.png'),
  });

  await faction.selectOption('hill');
  await expect(heading).toHaveCount(0);
  await faction.selectOption('reed');
  await expect(heading).toHaveText('180°');
  await expect(battleTick).toHaveText('90');
  await expectNoContact(page);

  await conditions.selectOption('rain');
  await expect(page.getByText('Listening Yard · CPU listening post · Heavy rain')).toBeVisible(
    ready,
  );
  await expect(drill).toHaveValue('cpu-post');
  await expect(heading).toHaveText('90°', ready);
  await play.click();
  await expect(battleTick).toHaveText('90', ready);
  await expect(heading).toHaveText('90°');
  await expect(assignment).toHaveText('Hold position');
  await expect(position).toHaveText('X 0.00, Z 5.00 m');
  await expect(reports).toHaveAttribute('data-heard-report-count', '0');
  await expect(reports).toHaveAttribute('data-heard-marker-meshes', '0');
  await expectNoContact(page);
  await expect(page.getByRole('group', { name: 'Battlefield commands' })).toHaveCount(0);
  expect(errors).toEqual([]);
});
