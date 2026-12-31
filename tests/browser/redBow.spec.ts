import { expect, test, type Page } from '@playwright/test';

const assetTimeout = { timeout: 60_000 };

function warriorDetail(page: Page, name: string) {
  return page.getByText(name, { exact: true }).locator('..').locator('dd');
}

async function playUntilPhase(page: Page, phase: 'drawing' | 'aiming' | 'recovery') {
  const detail = warriorDetail(page, 'Ranged phase');
  await detail.evaluate((field, phase) => {
    const pause = [...document.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Pause',
    );
    if (!pause) throw new Error('Missing pause control');
    // Pause on the observed phase boundary before a later tick advances it.
    const observer = new MutationObserver(() => {
      if (field.textContent?.trim() !== phase) return;
      observer.disconnect();
      pause.click();
    });
    observer.observe(field, { childList: true, subtree: true, characterData: true });
  }, phase);
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect(detail).toHaveText(phase, assetTimeout);
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
}

test('fits Red Bow to the Hill archer through the draw and release at both distances', async ({
  page,
}) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  const statuses = new Map<string, number>();
  page.on('response', (response) => {
    const path = new URL(response.url()).pathname;
    if (path === '/assets/red-bow.glb' || path === '/assets/red-bow-low.glb')
      statuses.set(path, response.status());
  });

  const group = page.getByLabel('Selected group');
  const inspect = page.getByLabel('Inspect warrior');
  const overlook = page.getByRole('button', { name: 'Overlook', exact: true });
  const close = page.getByRole('button', { name: 'Close inspection', exact: true });
  const angle = page.getByLabel('Warrior angle');
  const canvas = page.getByLabel('Tactical battlefield', { exact: true });
  const archer = page.locator('output[data-entity-id="hill-reserve-4"]');
  const capture = async (label: string, view?: string) => {
    if (view) await angle.selectOption(view);
    await page.evaluate(() => new Promise<void>((ready) => requestAnimationFrame(() => ready())));
    const clip = await canvas.boundingBox();
    if (!clip) throw new Error('Missing tactical canvas');
    await page.screenshot({ clip, path: test.info().outputPath(`red-bow-${label}.png`) });
  };

  await page.goto('/?mode=command&arena=ranged-skirmish&spectate=1&renderer=webgl');
  await expect(page.getByRole('heading', { name: 'CPU vs CPU' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Shoot visible targets' })).toBeHidden();
  await expect(page.getByRole('link', { name: 'Restart mixed skirmish' })).toHaveAttribute(
    'href',
    '/?mode=command&arena=ranged-skirmish&spectate=1&renderer=webgl',
  );
  await page.getByLabel('View faction').selectOption('hill', assetTimeout);
  await group.selectOption('hill-reserve', assetTimeout);
  // The outside file leaves the arms and bow visible beyond the line.
  await inspect.selectOption('hill-reserve-4', assetTimeout);
  await overlook.click();
  await expect(archer).toHaveAttribute('data-warrior-detail', 'low', assetTimeout);
  await expect(archer).toHaveAttribute('data-weapon-kind', 'sword', assetTimeout);
  await expect(archer).toHaveAttribute('data-warrior-art', 'red-bow', assetTimeout);

  const arrows = warriorDetail(page, 'Arrows remaining');
  const initialAmmo = Number(await arrows.textContent());
  expect(initialAmmo).toBeGreaterThan(0);
  await playUntilPhase(page, 'drawing');
  await expect(archer).toHaveAttribute('data-weapon-kind', 'bow', assetTimeout);
  await expect(archer).toHaveAttribute('data-warrior-detail', 'low');
  await expect(archer).toHaveAttribute('data-warrior-art', 'red-bow', assetTimeout);
  expect(statuses.get('/assets/red-bow-low.glb')).toBe(200);
  await capture('formation');

  await close.click();
  await expect(archer).toHaveAttribute('data-warrior-detail', 'high', assetTimeout);
  await expect(archer).toHaveAttribute('data-warrior-art', 'red-bow');
  expect(statuses.get('/assets/red-bow.glb')).toBe(200);
  await capture('carry', 'three-quarter');
  await capture('front', 'front');
  await capture('back', 'back');
  await capture('face', 'face');

  await playUntilPhase(page, 'aiming');
  await expect(archer).toHaveAttribute('data-pose-clip', 'Bow', assetTimeout);
  await expect(archer).toHaveAttribute('data-warrior-art', 'red-bow');
  await capture('draw', 'spear');
  await capture('aim', 'three-quarter');

  await playUntilPhase(page, 'recovery');
  await expect(arrows).toHaveText(String(initialAmmo - 1), assetTimeout);
  await expect(archer).toHaveAttribute('data-warrior-art', 'red-bow');
  await overlook.click();
  await expect(archer).toHaveAttribute('data-warrior-detail', 'low', assetTimeout);
  await expect(archer).toHaveAttribute('data-warrior-art', 'red-bow');
});
