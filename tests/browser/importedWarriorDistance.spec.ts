import { expect, test, type Page } from '@playwright/test';

const assetTimeout = { timeout: 45_000 };

async function openSandbox(page: Page) {
  await page.setViewportSize({ width: 1100, height: 720 });
  await page.addInitScript(() => {
    sessionStorage.setItem(
      'shieldwall.sandbox.active',
      JSON.stringify({
        schemaVersion: 1,
        name: 'Distance model inspection',
        arenaId: 'open-meadow',
        conditions: 'daylight',
        seed: 130193,
        timeLimitSeconds: 120,
        forces: {
          reed: { spearmen: 1, axemen: 1, bowmen: 1, leader: 'hersir' },
          hill: { spearmen: 2, axemen: 0, bowmen: 0, leader: 'none' },
        },
      }),
    );
  });
  await page.goto('/?mode=command&arena=custom&renderer=webgl');
}

async function selectWarrior(page: Page, group: string) {
  const member = `${group}-1`;
  await page.getByLabel('Selected group').selectOption(group, assetTimeout);
  await page.getByLabel('Inspect warrior').selectOption(member, assetTimeout);
  return page.locator(`output[data-entity-id="${member}"]`);
}

function watchAssets(page: Page) {
  const statuses = new Map<string, number[]>();
  page.on('response', (response) => {
    const match = new URL(response.url()).pathname.match(/^\/assets\/(green-[\w-]+)\.glb$/);
    if (match) {
      const name = match[1];
      statuses.set(name, [...(statuses.get(name) ?? []), response.status()]);
    }
  });
  return statuses;
}

async function playUntil(page: Page, label: string, value: string) {
  const detail = page.getByText(label, { exact: true }).locator('..').locator('dd');
  await detail.evaluate((field, value) => {
    const pause = [...document.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Pause',
    );
    if (!pause) throw new Error('Missing pause control');
    // Freeze the Worker on this observed phase before a later tick advances it.
    const observer = new MutationObserver(() => {
      if (field.textContent?.trim() !== value) return;
      observer.disconnect();
      pause.click();
    });
    observer.observe(field, { childList: true, subtree: true, characterData: true });
  }, value);
  await page.getByRole('button', { name: '1×', exact: true }).click();
  await expect(detail).toHaveText(value, assetTimeout);
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
}

test('keeps Pike, Axe and Bow appearances when the camera changes detail', async ({ page }) => {
  test.setTimeout(180_000);
  const statuses = watchAssets(page);
  const overlook = page.getByRole('button', { name: 'Overlook', exact: true });
  const close = page.getByRole('button', { name: 'Close inspection', exact: true });
  await openSandbox(page);

  for (const [group, weapon, art] of [
    ['reed-spearmen', 'spear', 'green-pike'],
    ['reed-axemen', 'axe', 'green-axe'],
    ['reed-bowmen', 'bow', 'green-bow'],
  ] as const) {
    await test.step(`Inspect ${art} at both distances`, async () => {
      const projection = await selectWarrior(page, group);
      await overlook.click();
      await expect(projection).toHaveAttribute('data-warrior-detail', 'low');
      if (weapon === 'bow') {
        await expect(projection).toHaveAttribute('data-weapon-kind', 'sword');
        await expect(projection).toHaveAttribute('data-warrior-art', art, assetTimeout);
        await page.getByRole('button', { name: 'Shoot visible targets', exact: true }).click();
        await playUntil(page, 'Ranged phase', 'drawing');
      }
      await expect(projection).toHaveAttribute('data-weapon-kind', weapon);
      await expect(projection).toHaveAttribute('data-warrior-art', art, assetTimeout);
      await expect.poll(() => statuses.get(`${art}-low`)).toEqual([200]);

      await close.click();
      await expect(projection).toHaveAttribute('data-warrior-detail', 'high', assetTimeout);
      await expect(projection).toHaveAttribute('data-warrior-art', art);
      await expect.poll(() => statuses.get(art)).toEqual([200]);

      await overlook.click();
      await expect(projection).toHaveAttribute('data-warrior-detail', 'low');
      await expect(projection).toHaveAttribute('data-warrior-art', art);
      expect(statuses.get(`${art}-low`)).toEqual([200]);
      if (weapon === 'bow') {
        await page.getByRole('button', { name: 'Engage nearby', exact: true }).click();
        await playUntil(page, 'Weapon mode', 'melee');
        await expect(projection).toHaveAttribute('data-weapon-kind', 'sword');
        await expect(projection).toHaveAttribute('data-warrior-detail', 'low');
        await expect(projection).toHaveAttribute('data-warrior-art', art);
      }
    });
  }
});

test('keeps the available appearance when a matching detail asset fails', async ({ page }) => {
  test.setTimeout(150_000);
  const statuses = watchAssets(page);
  let releasePikeClose!: () => void;
  const pikeCloseGate = new Promise<void>((resolve) => {
    releasePikeClose = resolve;
  });
  let pikeCloseRequests = 0;
  await page.route('**/assets/green-pike.glb', async (route) => {
    pikeCloseRequests++;
    await pikeCloseGate;
    await route.fulfill({ status: 404 });
  });
  await page.route(/\/assets\/green-axe(?:-low)?\.glb$/, (route) => route.fulfill({ status: 404 }));
  const overlook = page.getByRole('button', { name: 'Overlook', exact: true });
  try {
    await openSandbox(page);
    const spearman = await selectWarrior(page, 'reed-spearmen');
    await overlook.click();
    await expect(spearman).toHaveAttribute('data-warrior-detail', 'low');
    await expect(spearman).toHaveAttribute('data-warrior-art', 'green-pike', assetTimeout);
    await page.getByRole('button', { name: 'Close inspection', exact: true }).click();
    await expect.poll(() => pikeCloseRequests).toBe(1);
    await expect
      .poll(async () => Number(await spearman.getAttribute('data-camera-y')))
      .toBeLessThan(8);
    await expect(spearman).toHaveAttribute('data-warrior-detail', 'low');
    await expect(spearman).toHaveAttribute('data-warrior-art', 'green-pike');

    releasePikeClose();
    await expect.poll(() => statuses.get('green-pike')).toEqual([404]);
    await expect(spearman).toHaveAttribute('data-warrior-detail', 'low');
    await expect(spearman).toHaveAttribute('data-warrior-art', 'green-pike');

    const axeman = await selectWarrior(page, 'reed-axemen');
    await overlook.click();
    await expect.poll(() => statuses.get('green-axe-low')).toEqual([404]);
    await expect(axeman).toHaveAttribute('data-warrior-detail', 'low');
    await expect(axeman).toHaveAttribute('data-warrior-art', 'green-pike');
  } finally {
    releasePikeClose();
  }
});
