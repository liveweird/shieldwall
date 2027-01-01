import { expect, test, type Page } from './battlefieldTest.js';

const arena = '/?mode=command&arena=war-dogs&renderer=webgl';
const handler = 'reed-handler-1';
const dog = 'reed-war-dog-1';
const timeout = { timeout: 50_000 };
const handlerAsset = /\/assets\/green-axe-handler(?:-low)?\.glb$/;

const controls = (page: Page) => ({
  mode: page.getByRole('status', { name: 'War dog status' }),
  animal: page.getByRole('status', { name: 'Observed animal status' }),
  inspect: page.getByRole('combobox', { name: 'Inspect animal' }),
  button: (name: string) => page.getByRole('button', { name, exact: true }),
});

test.use({ viewport: { width: 900, height: 640 } });

async function team(page: Page) {
  return page.evaluate(
    async ({ handler, dog }) => {
      const source = performance
        .getEntriesByType('resource')
        .map((entry) => entry.name)
        .find((url) => new URL(url).pathname.endsWith('/@babylonjs_core.js'));
      if (!source) return null;
      const { EngineStore } = (await import(source)) as typeof import('@babylonjs/core');
      const scene = EngineStore.LastCreatedScene;
      const figure = scene?.getTransformNodeByName('figure-' + handler);
      const animal = scene?.getTransformNodeByName('animal-' + dog);
      if (!scene || !figure || !animal) return null;
      const visible = (mesh: import('@babylonjs/core').AbstractMesh) =>
        mesh.isEnabled() && mesh.isVisible && mesh.getTotalVertices() > 0;
      const equipped = figure.getChildMeshes().filter(visible);
      const body = equipped.find((mesh) => mesh.name.endsWith('-Body'));
      const collar = animal
        .getChildMeshes()
        .find((mesh) => visible(mesh) && mesh.name.endsWith('-DogCollar'));
      const lead = scene.getMeshByName('dog-lead-' + handler);
      const loop = scene.getMeshByName('dog-lead-loop-' + handler);
      const leadVisible = !!lead && visible(lead);
      return {
        body: body?.name,
        vertices: body?.getTotalVertices() ?? 0,
        axe: equipped.some((mesh) => mesh.name.endsWith('-Axe')),
        shield: equipped.some((mesh) => mesh.name.endsWith('-Shield')),
        collar: collar?.name,
        leads: scene.meshes.filter((mesh) => mesh.name.startsWith('dog-lead-') && visible(mesh))
          .length,
        leadVertices: leadVisible ? lead.getVerticesData('position')?.slice() : null,
        loop: !!loop && visible(loop),
        leadPickable: leadVisible && lead.isPickable,
      };
    },
    { handler, dog },
  );
}

async function expectPair(page: Page, detail: 'high' | 'low') {
  await expect
    .poll(async () => team(page), timeout)
    .toMatchObject({
      body: `own-${handler}-${detail}-Body`,
      axe: true,
      shield: false,
      collar: `dog-${dog}-${detail}-DogCollar`,
      leads: 2,
      loop: true,
      leadPickable: false,
    });
}

test('renders the handler and the attached lead at both detail levels while paused', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const responses = new Map<string, number>();
  page.on('response', (response) => {
    const path = new URL(response.url()).pathname;
    if (handlerAsset.test(path)) responses.set(path, response.status());
  });
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const { mode, animal, inspect, button } = controls(page);
  await page.goto(arena);
  await expect(mode).toHaveAttribute('data-war-dog-mode', 'following', timeout);
  await inspect.selectOption(dog, timeout);
  await expectPair(page, 'high');
  expect(responses.get('/assets/green-axe-handler.glb')).toBe(200);
  const close = await team(page);
  expect(close?.leadVertices?.length).toBeGreaterThan(0);
  const tick = await animal.getAttribute('data-animal-observed-tick');
  expect(tick).not.toBeNull();

  await button('Overlook').click();
  await expectPair(page, 'low');
  expect(responses.get('/assets/green-axe-handler-low.glb')).toBe(200);
  const distant = await team(page);
  expect(distant!.vertices).toBeLessThan(close!.vertices);

  await inspect.selectOption(dog, timeout);
  await expectPair(page, 'high');
  await expect(animal).toHaveAttribute('data-animal-observed-tick', tick!);
  expect(errors).toEqual([]);
});

test('detaches the lead on release and reconnects only when the dog returns', async ({ page }) => {
  test.setTimeout(150_000);
  const { mode, inspect, button } = controls(page);
  await page.goto(arena);
  await inspect.selectOption(dog, timeout);
  await expectPair(page, 'high');
  await button('Hold dog').click();
  await button('1×').click();
  await expect(mode).toHaveAttribute('data-war-dog-mode', 'holding', timeout);
  await expectPair(page, 'high');

  await button('Release dog').click();
  await expect(mode).toHaveAttribute('data-war-dog-mode', 'released', timeout);
  await expect
    .poll(async () => team(page), timeout)
    .toMatchObject({
      body: `own-${handler}-high-Body`,
      collar: `dog-${dog}-high-DogCollar`,
      leads: 0,
    });

  await button('Recall dog').click();
  await expect(mode).toHaveAttribute('data-war-dog-mode', 'following', timeout);
  await expectPair(page, 'high');
});

test('uses the existing axe warrior when handler assets fail and keeps the dog collar', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const failed = new Set<string>();
  const loaded = new Set<string>();
  page.on('response', (response) => {
    if (response.ok()) loaded.add(new URL(response.url()).pathname);
  });
  await page.route(
    (url) => handlerAsset.test(url.pathname),
    async (route) => {
      failed.add(new URL(route.request().url()).pathname);
      await route.fulfill({ status: 404 });
    },
  );
  const { inspect, button } = controls(page);
  await page.goto(arena);
  await inspect.selectOption(dog, timeout);
  await expect.poll(() => failed.has('/assets/green-axe-handler.glb'), timeout).toBe(true);
  await expect.poll(() => loaded.has('/assets/green-axe.glb'), timeout).toBe(true);
  await expect
    .poll(async () => team(page), timeout)
    .toMatchObject({
      body: `own-${handler}-high-Body`,
      axe: true,
      shield: true,
      collar: `dog-${dog}-high-DogCollar`,
      leads: 0,
    });

  await button('Overlook').click();
  await expect.poll(() => failed.has('/assets/green-axe-handler-low.glb'), timeout).toBe(true);
  await expect.poll(() => loaded.has('/assets/green-axe-low.glb'), timeout).toBe(true);
  await expect
    .poll(async () => team(page), timeout)
    .toMatchObject({
      body: `own-${handler}-low-Body`,
      axe: true,
      collar: `dog-${dog}-low-DogCollar`,
      leads: 0,
    });
});

test('free dogs and ordinary axe warriors do not load the handler assets', async ({ page }) => {
  test.setTimeout(150_000);
  const requests: string[] = [];
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (handlerAsset.test(path)) requests.push(path);
  });
  const { inspect, animal } = controls(page);
  await page.goto('/?mode=command&arena=free-animals&renderer=webgl');
  await inspect.selectOption('yard-dog', timeout);
  await expect(animal).toHaveAttribute('data-animal-entity-id', 'yard-dog', timeout);
  await expect
    .poll(
      async () =>
        page.evaluate(async () => {
          const source = performance
            .getEntriesByType('resource')
            .map((entry) => entry.name)
            .find((url) => new URL(url).pathname.endsWith('/@babylonjs_core.js'));
          if (!source) return null;
          const { EngineStore } = (await import(source)) as typeof import('@babylonjs/core');
          const scene = EngineStore.LastCreatedScene;
          if (!scene?.getMeshByName('dog-yard-dog-high-DogBody')) return null;
          return scene.meshes.some((mesh) => mesh.name.startsWith('dog-lead-'));
        }),
      timeout,
    )
    .toBe(false);
  await page.addInitScript(() => {
    sessionStorage.setItem(
      'shieldwall.sandbox.active',
      JSON.stringify({
        schemaVersion: 1,
        name: 'Ordinary axe warrior',
        arenaId: 'open-meadow',
        conditions: 'daylight',
        seed: 130193,
        timeLimitSeconds: 120,
        forces: {
          reed: { spearmen: 0, axemen: 1, bowmen: 0, leader: 'none' },
          hill: { spearmen: 1, axemen: 0, bowmen: 0, leader: 'none' },
        },
      }),
    );
  });
  await page.goto('/?mode=command&arena=custom&renderer=webgl');
  await page.getByLabel('Selected group').selectOption('reed-axemen', timeout);
  await page.getByLabel('Inspect warrior').selectOption('reed-axemen-1', timeout);
  await expect(page.locator('output[data-entity-id="reed-axemen-1"]')).toHaveAttribute(
    'data-warrior-art',
    'green-axe',
    timeout,
  );
  expect(requests).toEqual([]);
});
