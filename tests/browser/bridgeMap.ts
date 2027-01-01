import { expect, type Page } from './battlefieldTest.js';

// Normalized targets in the standard desktop Overlook view. These pick the same
// ground in the dev server and the built archive without renderer internals.
export const bridgeMapPoints = {
  causeway: { approach: [0.59589, 0.61208], exit: [0.58178, 0.39716] },
  ford: { approach: [0.40411, 0.61208], exit: [0.41822, 0.39716] },
  assembly: [0.5, 0.3252],
  deck: [0.59174, 0.45526],
  farBank: [0.57617, 0.31179],
} as const;

export function detail(page: Page, name: string) {
  return page.getByText(name, { exact: true }).locator('..').locator('dd');
}

export async function clickMapPoint(page: Page, [x, y]: readonly [number, number]) {
  const canvas = page.getByLabel('Tactical battlefield', { exact: true });
  const bounds = await canvas.boundingBox();
  if (!bounds) throw new Error('Battlefield canvas is unavailable.');
  await canvas.click({ position: { x: bounds.width * x, y: bounds.height * y } });
}

export async function expectGroupPosition(page: Page, expectedX: number, expectedZ: number) {
  const position = await detail(page, 'Group position').textContent();
  const coordinates = position?.match(/X (-?[\d.]+), Z (-?[\d.]+) m/);
  expect(Math.abs(Number(coordinates?.[1]) - expectedX)).toBeLessThan(0.2);
  expect(Math.abs(Number(coordinates?.[2]) - expectedZ)).toBeLessThan(0.2);
}
