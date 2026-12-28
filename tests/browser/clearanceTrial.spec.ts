import { expect, test, type Page } from '@playwright/test';

const AXE_GROUP_ID = 'reed-clearance-axe';
const AXE_ATTACKER_ID = 'reed-clearance-axe-1';

function metric(page: Page, name: string) {
  return page.getByText(name, { exact: true }).locator('..').locator('strong');
}

async function observeFirstAxeEvent(page: Page, result: 'hit' | 'obstructed') {
  const groups = page.getByLabel('Selected group');
  await expect
    .poll(
      async () => {
        const error = page.locator('.command-preview__error');
        if (await error.isVisible()) throw new Error((await error.textContent()) ?? 'Worker error');
        return groups.inputValue();
      },
      { timeout: 45_000 },
    )
    .toMatch(/reed-clearance-/);
  await groups.selectOption(AXE_GROUP_ID);
  await expect(groups).toHaveValue(AXE_GROUP_ID);
  await expect(metric(page, 'Battle tick')).toHaveText('0');
  await expect(page.getByText('No observed melee impacts yet.')).toBeVisible();
  await page.getByRole('button', { name: 'Engage nearby' }).click();
  await expect(
    page.getByRole('region', { name: 'Command lifecycle' }).getByText('accepted', { exact: true }),
  ).toBeVisible();

  await page.evaluate(() => {
    const buttons = Array.from(document.querySelectorAll('button'));
    const play = buttons.find((button) => button.textContent?.trim() === '1×');
    const pause = buttons.find((button) => button.textContent?.trim() === 'Pause');
    if (!play || !pause) throw new Error('Expected battle rate controls.');
    return new Promise<void>((resolve, reject) => {
      const observer = new MutationObserver(() => {
        if (!document.querySelector('ol[aria-label="Recent melee impacts"] li')) return;
        observer.disconnect();
        window.clearTimeout(timeout);
        pause.click();
        resolve();
      });
      const timeout = window.setTimeout(() => {
        observer.disconnect();
        reject(new Error('The first clearance event did not appear.'));
      }, 20_000);
      observer.observe(document.body, { childList: true, subtree: true, characterData: true });
      play.click();
    });
  });

  const pause = page.getByRole('button', { name: 'Pause', exact: true });
  await expect(pause).toHaveAttribute('aria-pressed', 'true');
  const log = page.getByRole('list', { name: 'Recent melee impacts' });
  await expect(log).toBeVisible();
  const first = log.getByRole('listitem').first();
  await expect(first.locator('strong')).toHaveText(result);
  await expect(first).toContainText('Tick 13');
  await expect(first).toContainText(`${AXE_ATTACKER_ID} → hill-clearance-axe-1`);
  const pausedTick = Number(await metric(page, 'Battle tick').textContent());
  expect(pausedTick).toBeGreaterThanOrEqual(13);
  expect(pausedTick).toBeLessThanOrEqual(14);

  const frozen = await log.textContent();
  await page.waitForTimeout(300);
  await expect(metric(page, 'Battle tick')).toHaveText(String(pausedTick));
  await expect(log).toHaveText(frozen!);
}

test('rotates the fixed axe lane from an obstructed post to a clear hit', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/?mode=command&arena=clearance-trial&clearance-layout=posts&renderer=webgl');
  const layout = page.getByRole('combobox', { name: 'Clearance layout' });
  await expect(page.getByText('Clearance Trial · Side posts')).toBeVisible();
  await expect(layout).toHaveValue('posts');
  await observeFirstAxeEvent(page, 'obstructed');

  await layout.selectOption('gap');
  await expect(page).toHaveURL(/arena=clearance-trial.*clearance-layout=gap/);
  await expect(page.getByText('Clearance Trial · Axe lane open')).toBeVisible();
  await expect(layout).toHaveValue('gap');
  await observeFirstAxeEvent(page, 'hit');

  expect(errors).toEqual([]);
});
