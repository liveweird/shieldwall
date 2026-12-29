import type { Scenario } from '../../contracts/src/index.js';
import { createReturnCrossingScenario } from './returnCrossingScenario.js';
import { TERRAIN_GATES_V9_RULESET_ID } from './rulesets.js';

export const OPENING_PASSAGE_CASES = ['opening', 'closed', 'held'] as const;
export type OpeningPassageCase = (typeof OPENING_PASSAGE_CASES)[number];
export const TIMBER_FORD_BARRIER_ID = 'timber-ford-barrier';

export const OPENING_PASSAGE_ORDERS = [
  {
    groupId: 'reed-west-lead',
    label: 'west lead',
    tick: 0,
    start: { x: -15, z: -7.5 },
    destinationMeters: { x: -13, z: 8 },
  },
  {
    groupId: 'reed-east-lead',
    label: 'east lead',
    tick: 0,
    start: { x: 8.5, z: -8.5 },
    destinationMeters: { x: 16, z: 7.5 },
  },
  {
    groupId: 'reed-west-wait',
    label: 'west waiter',
    tick: 6,
    start: { x: -8.5, z: 7.5 },
    destinationMeters: { x: -17, z: -13 },
  },
  {
    groupId: 'reed-east-wait',
    label: 'east waiter',
    tick: 6,
    start: { x: 13.5, z: 7.5 },
    destinationMeters: { x: 10, z: -13 },
  },
] as const;

/** A public timber screen closes one natural ford while the other stays open. */
export function createOpeningPassageScenario(control: OpeningPassageCase = 'opening'): Scenario {
  const scenario = createReturnCrossingScenario();
  const reed = scenario.entities.find(({ factionId }) => factionId === 'reed')!;
  const hill = scenario.entities.find(({ factionId }) => factionId === 'hill')!;
  const entities: Scenario['entities'] = [{ ...hill, facingRadians: 1.5 * Math.PI }];
  const groups = OPENING_PASSAGE_ORDERS.map(({ start, groupId, destinationMeters }) => {
    const facingRadians = destinationMeters.z > start.z ? 0 : Math.PI;
    const memberIds = [0, 1].map((index) => {
      const entityId = `${groupId}-${index + 1}`;
      entities.push({
        ...structuredClone(reed),
        entityId,
        positionMeters: { x: start.x + (index - 0.5) * 0.85, y: 0, z: start.z },
        facingRadians,
      });
      return entityId;
    });
    return {
      groupId,
      factionId: 'reed',
      memberIds,
      initialFormation: { filesPerRank: 2, facingRadians },
      initialFormationSpacing: 'authored' as const,
    };
  });

  return {
    ...scenario,
    scenarioId: `timber-ford-${control}`,
    rulesetId: TERRAIN_GATES_V9_RULESET_ID,
    seed: 130_826,
    entities,
    groups: [...groups, scenario.groups.find(({ factionId }) => factionId === 'hill')!],
    obstacles: [
      {
        obstacleId: TIMBER_FORD_BARRIER_ID,
        boundsMeters: { minX: 6, maxX: 16, minZ: -0.55, maxZ: 0.4 },
        baseElevationMeters: -1.5,
        heightMeters: 4.2,
      },
    ],
    structures: [
      {
        obstacleId: TIMBER_FORD_BARRIER_ID,
        fuelPatchId: 'ford-timber',
        integritySecondsAtFullFlame: control === 'closed' ? 120 : 1.5,
      },
    ],
    fire: {
      patches: [
        {
          patchId: 'ford-timber',
          materialId: 'timber',
          positionMeters: { x: 10, z: -1.35 },
          radiusMeters: 0.65,
          initialFuelFraction: 0.12,
          initialMoistureFraction: 0.07,
          ignitionTick: 85,
        },
      ],
    },
  };
}
