import { expect, test } from '@playwright/test';

type AudioProbe = { contexts: number; starts: number };

test('plays observed impacts after opting in and stays silent through pause, mute and restart', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => {
    const probe = { contexts: 0, starts: 0 };
    (window as Window & { shieldwallAudioProbe?: AudioProbe }).shieldwallAudioProbe = probe;
    const NativeAudioContext = window.AudioContext;
    window.AudioContext = class extends NativeAudioContext {
      constructor(options?: AudioContextOptions) {
        super(options);
        probe.contexts += 1;
      }

      override createBufferSource(): AudioBufferSourceNode {
        const source = super.createBufferSource();
        const start = source.start.bind(source);
        source.start = (...args) => {
          start(...args);
          probe.starts += 1;
        };
        return source;
      }
    };
  });
  const audio = () =>
    page.evaluate(
      () => (window as Window & { shieldwallAudioProbe?: AudioProbe }).shieldwallAudioProbe!,
    );

  await page.goto('/?mode=command&arena=duel&renderer=webgl');
  await expect(page.getByText('Visible warriors: 2', { exact: true })).toBeVisible({
    timeout: 45_000,
  });
  const display = page.getByText('Display & sound', { exact: true });
  await display.click();
  const sound = page.getByRole('button', { name: 'Sound', exact: true });
  const volume = page.getByRole('slider', { name: /Volume/ });
  await expect(sound).toHaveAttribute('aria-pressed', 'false');
  await expect(volume).toHaveValue('30');
  expect(await audio()).toEqual({ contexts: 0, starts: 0 });

  await sound.click();
  await expect(sound).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Engage nearby', exact: true }).click();
  expect(await audio()).toEqual({ contexts: 1, starts: 0 });

  await page.getByRole('button', { name: '4×', exact: true }).click();
  await expect(page.getByRole('list', { name: 'Recent melee impacts' })).toBeVisible();
  await expect.poll(async () => (await audio()).starts).toBeGreaterThan(0);

  const pause = page.getByRole('button', { name: 'Pause', exact: true });
  await pause.click();
  await expect(pause).toHaveAttribute('aria-pressed', 'true');
  const pausedAudio = await audio();
  await page.getByRole('button', { name: 'Overlook', exact: true }).click();
  await sound.click();
  await expect(sound).toHaveAttribute('aria-pressed', 'false');
  await sound.click();
  await expect(sound).toHaveAttribute('aria-pressed', 'true');
  expect(await audio()).toEqual(pausedAudio);

  await page.getByRole('link', { name: 'Restart duel' }).click();
  await expect(
    page.getByText('Battle tick', { exact: true }).locator('..').locator('strong'),
  ).toHaveText('0');
  await expect(page.getByText('No observed impacts yet.')).toBeVisible();
  await display.click();
  await expect(sound).toHaveAttribute('aria-pressed', 'false');
  expect(await audio()).toEqual({ contexts: 0, starts: 0 });

  await page.setViewportSize({ width: 430, height: 760 });
  await sound.scrollIntoViewIfNeeded();
  await expect(volume).toBeInViewport();
  const canvas = await page.getByLabel('Tactical battlefield', { exact: true }).boundingBox();
  const slider = await volume.boundingBox();
  expect(canvas).not.toBeNull();
  expect(slider).not.toBeNull();
  expect(slider!.x).toBeGreaterThanOrEqual(canvas!.x);
  expect(slider!.x + slider!.width).toBeLessThanOrEqual(canvas!.x + canvas!.width);
});
