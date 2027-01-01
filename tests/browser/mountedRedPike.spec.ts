import { expect, test, type Page } from './battlefieldTest.js';
import type { FactionObservation, WorkerResponse } from '../../packages/contracts/src/index.js';

const assetTimeout = { timeout: 45_000 };
const mountedAssets = /^\/assets\/mounted-red-pike(?:-low)?\.glb$/;
const horseId = 'hill-mount-1';
const riderId = 'hill-rider-1';

function button(page: Page, name: string) {
  return page.getByRole('button', { name, exact: true });
}

async function openDrill(page: Page) {
  // Pause on the first frame where Reed legitimately sees both the Hill rider and his horse.
  await page.addInitScript(
    ({ horseId, riderId }) => {
      const BattleWorker = window.Worker;
      window.Worker = class extends BattleWorker {
        constructor(url: string | URL, options?: WorkerOptions) {
          super(url, options);
          const pauseOnMount = ({ data }: MessageEvent<WorkerResponse>) => {
            const payload = data.payload;
            if (payload.kind !== 'frame') return;
            const observation: FactionObservation = payload.observation;
            const mounted = observation.mounts?.some(
              (mount) =>
                mount.riderEntityId === riderId &&
                mount.horseEntityId === horseId &&
                mount.phase === 'mounted',
            );
            if (!mounted) return;
            const pause = [...document.querySelectorAll('button')].find(
              (control) => control.textContent?.trim() === 'Pause',
            );
            if (!pause) return;
            this.removeEventListener('message', pauseOnMount);
            pause.click();
          };
          this.addEventListener('message', pauseOnMount);
        }
      };
    },
    { horseId, riderId },
  );
  await page.goto('/?mode=command&arena=combined-skirmish&size=24&renderer=webgl');
  await button(page, 'Overlook').click(assetTimeout);
}

async function mount(page: Page) {
  const pause = button(page, 'Pause');
  await button(page, '1×').click();
  await expect(pause).toHaveAttribute('aria-pressed', 'true', assetTimeout);
}

async function riderSkin(
  page: Page,
  detail: 'high' | 'low',
  material: 'RedPike' | 'MountedRedPike',
) {
  return page.evaluate(
    async ({ detail, material, horseId, riderId }) => {
      const moduleUrl = performance
        .getEntriesByType('resource')
        .map(({ name }) => name)
        .find((url) => new URL(url).pathname.endsWith('/@babylonjs_core.js'));
      if (!moduleUrl) return null;
      const { EngineStore, Vector3 } = (await import(
        moduleUrl
      )) as typeof import('@babylonjs/core');
      const scene = EngineStore.LastCreatedScene;
      const rider = scene?.getTransformNodeByName('figure-' + riderId);
      const horse = scene?.getTransformNodeByName('animal-' + horseId);
      const prefix = 'contact-' + riderId + '-' + detail + '-';
      const hasMaterial = rider
        ?.getChildMeshes()
        .some(
          (mesh) =>
            mesh.isEnabled() && mesh.name.startsWith(prefix) && mesh.material?.name === material,
        );
      const hand = scene?.getTransformNodeByName(prefix + 'Hand.L');
      const rein = scene?.getTransformNodeByName('horse-' + horseId + '-' + detail + '-tack-Rein');
      if (!hasMaterial || !horse || !hand || !rein) return null;
      const reinDistance = Vector3.Distance(
        hand.computeWorldMatrix(true).getTranslation(),
        rein.computeWorldMatrix(true).getTranslation(),
      );
      return { reinDistance };
    },
    { detail, material, horseId, riderId },
  );
}

async function expectAlignedRider(
  page: Page,
  detail: 'high' | 'low',
  material: 'RedPike' | 'MountedRedPike',
) {
  await expect
    .poll(
      async () => (await riderSkin(page, detail, material))?.reinDistance ?? Infinity,
      assetTimeout,
    )
    .toBeLessThan(0.005);
}

async function inspectHorse(page: Page) {
  await page.getByRole('combobox', { name: 'Inspect animal' }).selectOption(horseId, assetTimeout);
}

test('renders the observed Hill rider at both mounted distances with aligned reins', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const loaded = new Set<string>();
  const errors: string[] = [];
  page.on('response', (response) => {
    const path = new URL(response.url()).pathname;
    if (mountedAssets.test(path) && response.ok()) loaded.add(path);
  });
  page.on('pageerror', (error) => errors.push(error.message));

  await openDrill(page);
  await expect.poll(() => riderSkin(page, 'low', 'RedPike'), assetTimeout).not.toBeNull();
  expect(loaded.size).toBe(0);
  await mount(page);
  await expectAlignedRider(page, 'low', 'MountedRedPike');

  const clock = page.getByText('Battle tick', { exact: true }).locator('..').locator('strong');
  const tick = await clock.textContent();
  await inspectHorse(page);
  await expectAlignedRider(page, 'high', 'MountedRedPike');
  await expect(clock).toHaveText(tick!);
  expect(loaded).toEqual(
    new Set(['/assets/mounted-red-pike-low.glb', '/assets/mounted-red-pike.glb']),
  );
  expect(errors).toEqual([]);
});

test('retains the Hill spear model and riding tack when both mounted assets are unavailable', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const attempted = new Set<string>();
  await page.route(
    (url) => mountedAssets.test(url.pathname),
    async (route) => {
      attempted.add(new URL(route.request().url()).pathname);
      await route.fulfill({ status: 404 });
    },
  );

  await openDrill(page);
  await mount(page);
  await expect
    .poll(() => attempted.has('/assets/mounted-red-pike-low.glb'), assetTimeout)
    .toBe(true);
  await expectAlignedRider(page, 'low', 'RedPike');

  await inspectHorse(page);
  await expect.poll(() => attempted.has('/assets/mounted-red-pike.glb'), assetTimeout).toBe(true);
  await expectAlignedRider(page, 'high', 'RedPike');
});
