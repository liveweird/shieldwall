import { expect, test, type Locator, type Page } from '@playwright/test';

const FERRY_ID = 'reed-ferry';
const CARGO_ID = 'reed-supply-crate';

async function issueMove(page: Page, x: string, z: string) {
  await page.getByLabel('Destination X').fill(x);
  await page.getByLabel('Destination Z').fill(z);
  await page.getByRole('button', { name: 'Issue move' }).click();
}

async function finishPreparation(
  page: Page,
  status: Locator,
  expected: string,
  attribute?: 'data-transfer-phase' | 'data-cargo-location',
) {
  // Park the Worker on the observed milestone before browser input latency spends fire time.
  await status.evaluate(
    (field, { expected, attribute }) => {
      const pause = [...document.querySelectorAll('button')].find(
        (button) => button.textContent?.trim() === 'Pause',
      );
      if (!pause) throw new Error('Missing pause control');
      const value = () => (attribute ? field.getAttribute(attribute) : field.textContent?.trim());
      if (value() === expected) throw new Error(`Preparation already shows ${expected}`);
      const observer = new MutationObserver(() => {
        if (value() !== expected) return;
        observer.disconnect();
        pause.click();
      });
      observer.observe(
        field,
        attribute
          ? { attributes: true, attributeFilter: [attribute] }
          : { childList: true, subtree: true, characterData: true },
      );
    },
    { expected, attribute },
  );
  await page.getByRole('button', { name: '1×', exact: true }).click();
  const ready = { timeout: 60_000 };
  if (attribute) await expect(status).toHaveAttribute(attribute, expected, ready);
  else await expect(status).toHaveText(expected, ready);
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
}

async function moveSelectedGroup(
  page: Page,
  x: string,
  z: string,
  beforePause?: () => Promise<void>,
) {
  await issueMove(page, x, z);
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await beforePause?.();
  const movement = page.getByText('Movement', { exact: true }).locator('..').locator('dd');
  await expect(movement).toHaveText('arrived', { timeout: 60_000 });
  const pause = page.getByRole('button', { name: 'Pause', exact: true });
  await pause.click();
  await expect(pause).toHaveAttribute('aria-pressed', 'true');
}

test('evacuates the crew from a blocked quay-fire wreck while cargo remains aboard', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/?mode=command&arena=ferry-fire&ferry-layout=occupied&renderer=webgl');
  await expect(page.getByText('Quay Fire · Occupied evacuation landing')).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Evacuation landing' })).toHaveValue('occupied');
  const ferryStatus = page.getByRole('status', { name: 'Ferry transfer status' });
  const conditionStatus = page.getByRole('status', { name: 'Ferry condition status' });
  const cargoStatus = page.getByRole('status', { name: 'Ferry cargo status' });
  await expect(conditionStatus).toHaveAttribute('data-ferry-status', 'intact', {
    timeout: 45_000,
  });
  await expect(conditionStatus).toHaveAttribute('data-ferry-moored', 'true');
  await expect(conditionStatus).toContainText('Moored for evacuation');
  await expect(page.getByRole('button', { name: 'Cross to other landing' })).toBeDisabled();

  const movement = page.getByText('Movement', { exact: true }).locator('..').locator('dd');
  await page.getByLabel('Selected group').selectOption('reed-ferry-crew');
  await issueMove(page, '0', '8');
  await finishPreparation(page, movement, 'arrived');
  await page.getByRole('button', { name: 'Board ferry', exact: true }).click();
  await finishPreparation(page, ferryStatus, 'aboard', 'data-transfer-phase');
  await page.getByRole('button', { name: 'Load cargo', exact: true }).click();
  await finishPreparation(page, cargoStatus, `aboard:${FERRY_ID}`, 'data-cargo-location');
  await expect(cargoStatus).toHaveAttribute('data-cargo-id', CARGO_ID);

  await page.getByLabel('Selected group').selectOption('reed-landing-guard');
  await issueMove(page, '-1.5', '8');
  await finishPreparation(page, movement, 'arrived');
  await expect(conditionStatus).toHaveAttribute('data-ferry-status', 'intact');
  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(conditionStatus).toHaveAttribute('data-ferry-status', 'destroyed', {
    timeout: 60_000,
  });
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(conditionStatus).toHaveAttribute('data-ferry-integrity', '0');
  await expect(conditionStatus).toContainText('Hull destroyed');
  await expect(ferryStatus).toHaveAttribute('data-transfer-phase', 'awaiting-landing');
  await expect(ferryStatus).toContainText('Evacuation is blocked');
  await expect(cargoStatus).toHaveAttribute('data-cargo-location', `aboard:${FERRY_ID}`);
  for (const action of ['Board ferry', 'Cross to other landing', 'Disembark', 'Cancel transfer']) {
    await expect(page.getByRole('button', { name: action, exact: true })).toBeDisabled();
  }
  const rail = page.getByRole('group', { name: 'Battlefield commands' });
  await expect(rail.getByRole('button', { name: 'Load cargo', exact: true })).toHaveCount(0);
  const unload = rail.getByRole('button', { name: 'Unload cargo', exact: true });
  await expect(unload).toBeDisabled();
  await expect(unload).toHaveAccessibleDescription('The ferry is wrecked.');
  await moveSelectedGroup(page, '-6', '11', () =>
    expect(ferryStatus).toHaveAttribute('data-transfer-phase', 'empty', { timeout: 60_000 }),
  );
  await page.getByLabel('Selected group').selectOption('reed-ferry-crew');
  await moveSelectedGroup(page, '0', '12');
  await expect(cargoStatus).toHaveAttribute('data-cargo-location', `aboard:${FERRY_ID}`);
  await expect(conditionStatus).toHaveAttribute('data-ferry-status', 'destroyed');
  await page
    .locator('canvas')
    .screenshot({ path: test.info().outputPath('quay-fire-evacuation.png') });
  expect(errors).toEqual([]);
});
