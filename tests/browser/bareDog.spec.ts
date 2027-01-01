import { expect, test, type Page } from './battlefieldTest.js';

const freeDogUrl = '/?mode=command&arena=free-animals&renderer=webgl';
const warDogUrl = '/?mode=command&arena=war-dogs&renderer=webgl';
const assetTimeout = { timeout: 50_000 };
const dogAssets = /^\/assets\/bare-dog(?:-low)?\.glb$/;
const collarAssets = /^\/assets\/dog-collar(?:-low)?\.glb$/;
const warDogId = 'reed-war-dog-1';

const animalStatus = (page: Page) => page.getByRole('status', { name: 'Observed animal status' });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const selectDog = (page: Page, id: string) =>
  page.getByRole('combobox', { name: 'Inspect animal' }).selectOption(id, assetTimeout);

test.use({ viewport: { width: 864, height: 620 } });

async function renderedDog(page: Page, entityId: string) {
  return page.evaluate(async (id) => {
    const source = performance
      .getEntriesByType('resource')
      .map((entry) => entry.name)
      .find((url) => new URL(url).pathname.endsWith('/@babylonjs_core.js'));
    if (!source) return null;
    const { EngineStore } = (await import(source)) as typeof import('@babylonjs/core');
    const scene = EngineStore.LastCreatedScene;
    const root = scene?.getTransformNodeByName('animal-' + id);
    if (!root || !scene) return null;
    const meshes = root
      .getChildMeshes()
      .filter((mesh) => mesh.isEnabled() && mesh.isVisible && mesh.getTotalVertices() > 0);
    const fitted = meshes.filter((mesh) => mesh.name.endsWith('-DogBody'));
    const collars = meshes.filter((mesh) => mesh.name.endsWith('-DogCollar'));
    const bodyBones = fitted[0]?.skeleton?.bones;
    const collarBones = collars[0]?.skeleton?.bones;
    const shadowCasters = new Set(
      scene.lights.flatMap((light) => light.getShadowGenerator()?.getShadowMap()?.renderList ?? []),
    );
    const legRotations = fitted[0]?.skeleton?.bones.flatMap((bone) => {
      if (!/^(Upper|Lower)\./.test(bone.name)) return [];
      return bone.getTransformNode()?.rotationQuaternion?.asArray() ?? [];
    });

    const camera = scene.activeCamera as import('@babylonjs/core').ArcRotateCamera;
    return {
      meshes: {
        fitted: fitted.map((mesh) => mesh.name),
        collars: collars.map((mesh) => mesh.name),
        collarFollowsBodyRig:
          !!bodyBones?.length &&
          bodyBones.length === collarBones?.length &&
          bodyBones.every((bone, index) => {
            const node = bone.getTransformNode();
            return node !== null && node === collarBones[index]?.getTransformNode();
          }),
        visible: meshes.length,
        shadowCasters: meshes.filter((mesh) => shadowCasters.has(mesh)).length,
        pickable: meshes.filter((mesh) => mesh.isPickable).length,
      },
      camera: { radius: camera.radius, lowerRadiusLimit: camera.lowerRadiusLimit },
      legRotations,
    };
  }, entityId);
}

async function expectFittedDog(page: Page, id: string, detail: 'high' | 'low', collared = false) {
  const prefix = `dog-${id}-${detail}-`;
  await expect
    .poll(async () => (await renderedDog(page, id))?.meshes, assetTimeout)
    .toEqual({
      fitted: [prefix + 'DogBody'],
      collars: collared ? [prefix + 'DogCollar'] : [],
      collarFollowsBodyRig: collared,
      visible: collared ? 2 : 1,
      shadowCasters: collared ? 2 : 1,
      pickable: 0,
    });
}

test('switches the free dog between fitted detail levels while paused', async ({ page }) => {
  test.setTimeout(150_000);
  const responses = new Map<string, number[]>();
  const collarRequests: string[] = [];
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (collarAssets.test(path)) collarRequests.push(path);
  });
  page.on('response', (response) => {
    const path = new URL(response.url()).pathname;
    if (dogAssets.test(path))
      responses.set(path, [...(responses.get(path) ?? []), response.status()]);
  });

  await page.goto(freeDogUrl);
  const status = animalStatus(page);
  await expect(status).toHaveAttribute('data-animal-visible', '2', assetTimeout);
  await button(page, 'Overlook').click();
  await expectFittedDog(page, 'yard-dog', 'low');
  const overlookRadius = (await renderedDog(page, 'yard-dog'))?.camera.lowerRadiusLimit;
  expect(overlookRadius).toBeGreaterThan(2);
  expect(responses.has('/assets/bare-dog.glb')).toBe(false);
  const tick = await status.getAttribute('data-animal-observed-tick');
  expect(tick).not.toBeNull();

  await selectDog(page, 'yard-dog');
  await expectFittedDog(page, 'yard-dog', 'high');
  await expect(status).toHaveAttribute('data-animal-observed-tick', tick!);
  const inspection = (await renderedDog(page, 'yard-dog'))?.camera;
  expect(inspection?.radius).toBeLessThan(2);
  expect(inspection?.lowerRadiusLimit).toBeLessThan(overlookRadius!);
  await button(page, 'Overlook').click();
  await expectFittedDog(page, 'yard-dog', 'low');
  expect((await renderedDog(page, 'yard-dog'))?.camera.lowerRadiusLimit).toBe(overlookRadius);
  expect(responses.get('/assets/bare-dog-low.glb')).toEqual([200]);
  expect(responses.get('/assets/bare-dog.glb')).toEqual([200]);
  expect(collarRequests).toEqual([]);
  expect(errors).toEqual([]);
});

test('retains the procedural dog if both fitted detail levels fail to load', async ({ page }) => {
  test.setTimeout(120_000);
  const failed = new Set<string>();
  await page.route(
    (url) => dogAssets.test(url.pathname),
    async (route) => {
      failed.add(new URL(route.request().url()).pathname);
      await route.fulfill({ status: 404 });
    },
  );

  await page.goto(freeDogUrl);
  await expect(animalStatus(page)).toHaveAttribute('data-animal-visible', '2', assetTimeout);
  await button(page, 'Overlook').click();
  await expect.poll(() => failed.has('/assets/bare-dog-low.glb'), assetTimeout).toBe(true);
  await selectDog(page, 'yard-dog');
  await expect.poll(() => failed.has('/assets/bare-dog.glb'), assetTimeout).toBe(true);

  await expect
    .poll(async () => {
      const meshes = (await renderedDog(page, 'yard-dog'))?.meshes;
      return (
        meshes !== undefined &&
        meshes.fitted.length === 0 &&
        meshes.visible > 0 &&
        meshes.visible === meshes.shadowCasters &&
        meshes.pickable === 0
      );
    }, assetTimeout)
    .toBe(true);
});

test('switches the war dog and collar between matching detail levels while paused', async ({
  page,
}) => {
  test.setTimeout(150_000);
  await page.goto(warDogUrl);
  await selectDog(page, warDogId);
  await expectFittedDog(page, warDogId, 'high', true);
  const status = animalStatus(page);
  const tick = await status.getAttribute('data-animal-observed-tick');
  expect(tick).not.toBeNull();

  await button(page, 'Overlook').click();
  await expectFittedDog(page, warDogId, 'low', true);
  await selectDog(page, warDogId);
  await expectFittedDog(page, warDogId, 'high', true);
  await expect(status).toHaveAttribute('data-animal-observed-tick', tick!);
});

test('retains the fitted war dog if both collar detail levels fail to load', async ({ page }) => {
  test.setTimeout(150_000);
  const failed = new Set<string>();
  await page.route(
    (url) => collarAssets.test(url.pathname),
    async (route) => {
      failed.add(new URL(route.request().url()).pathname);
      await route.fulfill({ status: 404 });
    },
  );
  await page.goto(warDogUrl);
  await selectDog(page, warDogId);
  await expect.poll(() => failed.has('/assets/dog-collar.glb'), assetTimeout).toBe(true);
  await expectFittedDog(page, warDogId, 'high');

  await button(page, 'Overlook').click();
  await expect.poll(() => failed.has('/assets/dog-collar-low.glb'), assetTimeout).toBe(true);
  await expectFittedDog(page, warDogId, 'low');
});

test('animates the fitted war dog and collar as it moves after release', async ({ page }) => {
  test.setTimeout(150_000);
  const horseRequests: string[] = [];
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (/^\/assets\/bare-horse(?:-low)?\.glb$/.test(path)) horseRequests.push(path);
  });

  const id = warDogId;
  await page.goto(warDogUrl);
  await selectDog(page, id);
  await expectFittedDog(page, id, 'high', true);
  const status = animalStatus(page);
  await expect(status).toHaveAttribute('data-animal-entity-id', id);
  const standing = (await renderedDog(page, id))?.legRotations;
  expect(standing?.length).toBeGreaterThan(0);

  await status.evaluate((output) => {
    const pause = [...document.querySelectorAll('button')].find(
      (control) => control.textContent?.trim() === 'Pause',
    );
    if (!pause) throw new Error('Missing pause control');
    const observer = new MutationObserver(() => {
      if (Number(output.getAttribute('data-animal-gait-phase')) < 0.12) return;
      observer.disconnect();
      pause.click();
    });
    observer.observe(output, { attributes: true });
  });
  await button(page, 'Release dog').click();
  await button(page, '1×').click();
  await expect(page.getByRole('status', { name: 'War dog status' })).toHaveAttribute(
    'data-war-dog-mode',
    'released',
    assetTimeout,
  );
  await expect(button(page, 'Pause')).toHaveAttribute('aria-pressed', 'true', assetTimeout);
  await expect(status).toHaveAttribute('data-animal-gait', /walk|trot|canter/, assetTimeout);
  await expectFittedDog(page, id, 'high', true);
  const paused = (await renderedDog(page, id))?.legRotations;
  expect(paused).toHaveLength(standing!.length);
  expect(paused).not.toEqual(standing);
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
  expect((await renderedDog(page, id))?.legRotations).toEqual(paused);
  expect(horseRequests).toEqual([]);
});
