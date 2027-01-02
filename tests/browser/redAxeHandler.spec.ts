import { expect, test, type Page } from './battlefieldTest.js';

const arena = '/?mode=command&arena=combined-skirmish&size=24&spectate=1&renderer=webgl';
const handlerAsset = /\/assets\/red-axe-handler(?:-low)?\.glb$/;
const timeout = { timeout: 50_000 };

const controls = (page: Page) => ({
  faction: page.getByLabel('View faction'),
  group: page.getByLabel('Selected group'),
  inspectWarrior: page.getByLabel('Inspect warrior'),
  inspectAnimal: page.getByRole('combobox', { name: 'Inspect animal' }),
  button: (name: string) => page.getByRole('button', { name, exact: true }),
  warrior: page.locator('output[data-entity-id="hill-handler-1"]'),
  status: page.getByRole('status', { name: 'War dog status' }),
});

test.use({ viewport: { width: 1100, height: 720 } });

async function inspectHillPair(page: Page) {
  const { faction, group, inspectWarrior, inspectAnimal, status } = controls(page);
  await faction.selectOption('hill', timeout);
  await group.selectOption('hill-handler', timeout);
  await inspectWarrior.selectOption('hill-handler-1', timeout);
  await expect(status).toHaveAttribute('data-war-dog-mode', 'following', timeout);
  await inspectAnimal.selectOption('hill-war-dog-1', timeout);
}

async function pairMeshes(page: Page) {
  return page.evaluate(async () => {
    const source = performance
      .getEntriesByType('resource')
      .map((entry) => entry.name)
      .find((url) => new URL(url).pathname.endsWith('/@babylonjs_core.js'));
    if (!source) return null;
    const { EngineStore } = (await import(source)) as typeof import('@babylonjs/core');
    const scene = EngineStore.LastCreatedScene;
    if (!scene) return null;
    const visible = (mesh: import('@babylonjs/core').AbstractMesh) =>
      mesh.isEnabled() && mesh.isVisible && mesh.getTotalVertices() > 0;
    const leads = scene.meshes
      .filter((mesh) => mesh.name.startsWith('dog-lead-') && visible(mesh))
      .map((mesh) => mesh.name)
      .sort();
    const figure = scene.getTransformNodeByName('figure-hill-handler-1');
    const dog = scene.getTransformNodeByName('animal-hill-war-dog-1');
    const kit = (figure?.getChildMeshes().filter(visible) ?? []).map((mesh) => mesh.name);
    const collar = dog
      ?.getChildMeshes()
      .find((mesh) => mesh.name.endsWith('-DogCollar') && visible(mesh));
    return {
      leads,
      axe: kit.some((name) => name.endsWith('-Axe')),
      shield: kit.some((name) => name.endsWith('-Shield')),
      collar: collar?.name,
      leakedPickableLead: scene.meshes.some((mesh) => leads.includes(mesh.name) && mesh.isPickable),
    };
  });
}

async function expectHillPair(page: Page, detail: 'high' | 'low') {
  const { warrior } = controls(page);
  await expect(warrior).toHaveAttribute('data-warrior-art', 'red-axe-handler', timeout);
  await expect(warrior).toHaveAttribute('data-warrior-detail', detail, timeout);
  await expect
    .poll(async () => pairMeshes(page), timeout)
    .toMatchObject({
      leads: ['dog-lead-hill-handler-1', 'dog-lead-loop-hill-handler-1'],
      axe: true,
      shield: false,
      collar: `dog-hill-war-dog-1-${detail}-DogCollar`,
      leakedPickableLead: false,
    });
}

test('renders Red Axe and the lead at both detail levels only from Hill’s view', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const responses = new Map<string, number>();
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('response', (response) => {
    const path = new URL(response.url()).pathname;
    if (handlerAsset.test(path)) responses.set(path, response.status());
  });
  const { faction, inspectAnimal, group, status, button, warrior } = controls(page);
  await page.goto(arena);
  await expect(faction).toHaveValue('reed', timeout);
  await expect(page.getByRole('link', { name: 'Restart combined skirmish' })).toHaveAttribute(
    'href',
    /[?&]spectate=1(?:&|$)/,
  );
  await group.selectOption('reed-handler', timeout);
  await expect(status).toHaveAttribute('data-war-dog-mode', 'following', timeout);
  expect(responses.size).toBe(0);

  await inspectHillPair(page);
  await expectHillPair(page, 'high');
  for (const label of ['Follow dog', 'Hold dog', 'Release dog', 'Recall dog']) {
    await expect(button(label)).toHaveCount(0);
  }
  const tick = await warrior.getAttribute('data-pose-tick');
  expect(tick).not.toBeNull();
  expect(responses.get('/assets/red-axe-handler.glb')).toBe(200);

  await button('Overlook').click();
  await expectHillPair(page, 'low');
  expect(responses.get('/assets/red-axe-handler-low.glb')).toBe(200);
  await inspectAnimal.selectOption('hill-war-dog-1', timeout);
  await expectHillPair(page, 'high');
  await expect(warrior).toHaveAttribute('data-pose-tick', tick!);

  await faction.selectOption('reed', timeout);
  await group.selectOption('reed-handler', timeout);
  await expect(status).toHaveAttribute('data-war-dog-mode', 'following', timeout);
  await expect
    .poll(async () => {
      const meshes = await pairMeshes(page);
      return (
        meshes && !meshes.collar && !meshes.leads.some((name) => name.includes('hill-handler-1'))
      );
    }, timeout)
    .toBe(true);

  await inspectHillPair(page);
  await expectHillPair(page, 'high');
  await expect(warrior).toHaveAttribute('data-pose-tick', tick!);
  expect(errors).toEqual([]);
});

test('falls back to ordinary Red Axe when handler assets fail and keeps the dog collar', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const failed = new Set<string>();
  await page.route(
    (url) => handlerAsset.test(url.pathname),
    async (route) => {
      failed.add(new URL(route.request().url()).pathname);
      await route.fulfill({ status: 404 });
    },
  );
  const { button, warrior } = controls(page);
  await page.goto(arena);
  await inspectHillPair(page);
  await expect(warrior).toHaveAttribute('data-warrior-art', 'red-axe', timeout);
  await expect(warrior).toHaveAttribute('data-warrior-detail', 'high', timeout);
  await expect.poll(() => failed.has('/assets/red-axe-handler.glb'), timeout).toBe(true);
  await expect
    .poll(async () => pairMeshes(page), timeout)
    .toMatchObject({
      leads: [],
      axe: true,
      shield: true,
      collar: 'dog-hill-war-dog-1-high-DogCollar',
    });

  await button('Overlook').click();
  await expect(warrior).toHaveAttribute('data-warrior-art', 'red-axe', timeout);
  await expect(warrior).toHaveAttribute('data-warrior-detail', 'low', timeout);
  await expect.poll(() => failed.has('/assets/red-axe-handler-low.glb'), timeout).toBe(true);
  await expect
    .poll(async () => pairMeshes(page), timeout)
    .toMatchObject({
      leads: [],
      collar: 'dog-hill-war-dog-1-low-DogCollar',
    });
});
