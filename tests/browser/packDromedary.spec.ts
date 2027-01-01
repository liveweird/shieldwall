import { expect, test, type Page } from './battlefieldTest.js';

const arena = '/?mode=command&arena=water-delivery&water-delivery-layout=wide&renderer=webgl';
const camelId = 'cairo-water-camel';
const timeout = { timeout: 65_000 };
const delivery = (page: Page) => page.getByRole('status', { name: 'Water delivery status' });
const animalPicker = (page: Page) => page.getByRole('combobox', { name: 'Inspect animal' });
const control = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

test.use({ viewport: { width: 864, height: 620 } });

async function renderedPack(page: Page) {
  return page.evaluate(async (id) => {
    const source = performance
      .getEntriesByType('resource')
      .map((entry) => entry.name)
      .find((url) => new URL(url).pathname.endsWith('/@babylonjs_core.js'));
    if (!source) return null;
    const { EngineStore } = (await import(source)) as typeof import('@babylonjs/core');
    const scene = EngineStore.LastCreatedScene;
    const root = scene?.getTransformNodeByName('animal-' + id);
    if (!scene || !root) return null;
    const meshNames = root
      .getChildMeshes()
      .filter((mesh) => mesh.isEnabled() && mesh.isVisible && mesh.getTotalVertices() > 0)
      .map((mesh) => mesh.name);
    const fittedPattern = /-Dromedary(?:Body|Harness|Water)$/;
    const fitted = meshNames.filter((name) => fittedPattern.test(name)).sort();
    const shadows = new Set(
      scene.lights.flatMap((light) => light.getShadowGenerator()?.getShadowMap()?.renderList ?? []),
    );

    return {
      fitted,
      fittedShadows: [...shadows]
        .map((mesh) => mesh.name)
        .filter((name) => name.startsWith('dromedary-' + id + '-') && fittedPattern.test(name))
        .sort(),
      stockSaddle: meshNames.some((name) => name.endsWith('-pack-saddle')),
      stockWater: meshNames.filter((name) => name.includes('-water-pack-')).length,
      rootY: root.position.y,
    };
  }, camelId);
}

async function expectFittedPack(
  page: Page,
  detail: 'high' | 'low',
  water: 'fitted' | 'stock' | 'none',
) {
  const componentNames = ['DromedaryBody', 'DromedaryHarness'];
  if (water === 'fitted') componentNames.push('DromedaryWater');
  const fitted = componentNames.map((name) => `dromedary-${camelId}-${detail}-${name}`);
  await expect
    .poll(() => renderedPack(page), timeout)
    .toMatchObject({
      fitted,
      fittedShadows: fitted,
      stockSaddle: false,
      stockWater: water === 'stock' ? 2 : 0,
    });
}

test('displays the fitted harness through kneeling, carrying, detail changes, and unloading', async ({
  page,
}) => {
  test.setTimeout(310_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const status = delivery(page);
  await page.goto(arena);
  await animalPicker(page).selectOption(camelId, timeout);
  await expect(status).toHaveAttribute('data-camel-posture', 'standing', timeout);
  await expectFittedPack(page, 'high', 'none');
  const standing = await renderedPack(page);
  expect(standing).not.toBeNull();

  // Hold a settled kneeling frame while checking the meshes and the body's height.
  await status.evaluate((output) => {
    const animal = document.querySelector('[data-animal-observed-tick]');
    if (!animal) throw new Error('Missing animal status');
    let firstKneelingTick: number | undefined;
    const observer = new MutationObserver(() => {
      if (output.getAttribute('data-camel-posture') !== 'kneeling') return;
      const tick = Number(animal.getAttribute('data-animal-observed-tick'));
      firstKneelingTick ??= tick;
      if (tick - firstKneelingTick < 16) return;
      const pause = [...document.querySelectorAll('button')].find(
        (button) => button.textContent?.trim() === 'Pause',
      );
      if (!pause) return;
      observer.disconnect();
      pause.click();
      output.setAttribute('data-test-kneel-pause-requested', '');
    });
    observer.observe(animal, { attributes: true });
  });
  await control(page, '1×').click();
  await expect(status).toHaveAttribute('data-test-kneel-pause-requested', '', timeout);
  await expect(control(page, 'Pause')).toHaveAttribute('aria-pressed', 'true', timeout);
  await expect(status).toHaveAttribute('data-camel-posture', 'kneeling');
  await expect
    .poll(async () => (await renderedPack(page))?.rootY)
    .toBeLessThan(standing!.rootY - 0.25);
  await expectFittedPack(page, 'high', 'none');

  await control(page, '1×').click();
  await expect(status).toHaveAttribute('data-camel-loaded', 'true', timeout);
  await control(page, 'Pause').click();
  await animalPicker(page).selectOption(camelId, timeout);
  await expectFittedPack(page, 'high', 'fitted');

  await control(page, 'Overlook').click();
  await expectFittedPack(page, 'low', 'fitted');
  await control(page, '4×').click();
  await expect(status).toHaveAttribute('data-ground-pack-location', 'destination', {
    timeout: 115_000,
  });
  await control(page, 'Pause').click();
  await expect(status).toHaveAttribute('data-camel-loaded', 'false');
  await animalPicker(page).selectOption(camelId, timeout);
  await expectFittedPack(page, 'high', 'none');
  expect(errors).toEqual([]);
});

test('shows both stock water packs when the fitted water files are unavailable', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const missingWater = new Set<string>();
  await page.route(/\/assets\/dromedary-water(?:-low)?\.glb$/, async (route) => {
    await route.fulfill({ status: 404 });
    missingWater.add(new URL(route.request().url()).pathname);
  });

  await page.goto(arena);
  await animalPicker(page).selectOption(camelId, timeout);
  await expectFittedPack(page, 'high', 'none');
  await control(page, '1×').click();
  await expect(delivery(page)).toHaveAttribute('data-camel-loaded', 'true', timeout);
  await control(page, 'Pause').click();
  await animalPicker(page).selectOption(camelId, timeout);
  await expectFittedPack(page, 'high', 'stock');
  expect(missingWater.has('/assets/dromedary-water.glb')).toBe(true);
});
