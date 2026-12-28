import type { Scenario } from '../../contracts/src/index.js';
import { createFerryCargoScenario } from './ferryCargoScenario.js';
import { FERRY_NORTH_LANDING_ID, FERRY_SOUTH_LANDING_ID } from './ferryScenario.js';
import { FERRY_ROUTE_RULESET_ID } from './rulesets.js';
import { applyTerrain, sampleTerrain } from './terrainScenario.js';

export const FERRY_ROUTE_STAGE = { x: 0, z: 15 } as const;
export const FERRY_ROUTE_WAYPOINTS = [
  { x: 7, y: 0, z: 10 },
  { x: 7, y: 0, z: -10 },
] as const;

const BOUNDS = { minX: -16, maxX: 16, minZ: -22, maxZ: 22 } as const;
const BANK_HEIGHT = 0.25;

/** An east channel takes the loaded shuttle around a shallow mound on the direct line. */
export function createFerryRouteScenario(): Scenario {
  const source = createFerryCargoScenario();
  const cargo = source.ferryCargo!;
  const transport = source.waterTransport!;
  const terrain = sampleTerrain(
    BOUNDS,
    32,
    44,
    (x, z) => {
      if (Math.abs(z) >= 14) return BANK_HEIGHT;
      const shoal = Math.max(0, Math.min(1 - Math.abs(x) / 3, 1 - Math.abs(z) / 4));
      return -1.8 + 1.6 * shoal;
    },
    (x, z) =>
      Math.abs(z) < 14
        ? { surface: 'stone', waterSurfaceMeters: 0 }
        : { surface: Math.abs(x) < 4 && Math.abs(z) < 17 ? 'earth' : 'grass' },
  );
  return applyTerrain(
    {
      ...source,
      scenarioId: 'reed-shoal-cargo-passage',
      rulesetId: FERRY_ROUTE_RULESET_ID,
      seed: 92_003,
      arenaBoundsMeters: BOUNDS,
      entities: source.entities.map((entity) => ({
        ...entity,
        positionMeters: { ...entity.positionMeters, z: entity.factionId === 'reed' ? 18.5 : -18 },
      })),
      waterTransport: {
        ...transport,
        landings: transport.landings.map((landing) => {
          const side = landing.landingId === FERRY_SOUTH_LANDING_ID ? 1 : -1;
          return {
            ...landing,
            berthPositionMeters: { x: 0, y: 0, z: side * 10 },
            facingRadians: Math.PI / 2,
            shoreSlotsMeters: landing.shoreSlotsMeters.map((slot) => ({ ...slot, z: side * 15 })),
          };
        }),
        corridors: [
          {
            ...transport.corridors[0],
            waypointsMeters: FERRY_ROUTE_WAYPOINTS.map((point) => ({ ...point })),
          },
        ],
      },
      ferryCargo: {
        ...cargo,
        shoreSlots: cargo.shoreSlots.map((slot) => ({
          ...slot,
          positionMeters: {
            ...slot.positionMeters,
            z: slot.landingId === FERRY_NORTH_LANDING_ID ? -15 : 15,
          },
        })),
      },
    },
    terrain,
  );
}
