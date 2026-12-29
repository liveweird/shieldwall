import type { Scenario } from '../../contracts/src/index.js';
import { TERRAIN_GATES_V4_RULESET_ID, TERRAIN_GATES_V5_RULESET_ID } from './rulesets.js';
import { createShiftingCrossingScenario } from './shiftingCrossingScenario.js';

export const SHIFTING_TRAFFIC_POLICIES = [
  'arrival',
  'tail',
  'serial',
  'convoy',
  'opposing-first',
] as const;
export type ShiftingTrafficPolicy = (typeof SHIFTING_TRAFFIC_POLICIES)[number];

export const SHIFTING_TRAFFIC_ORDERS = [
  { tick: 0, groupId: 'reed-south-line', destinationMeters: { x: 4.5, z: 18 } },
  { tick: 6, groupId: 'reed-north-line', destinationMeters: { x: -3.5, z: -16 } },
  { tick: 9, groupId: 'reed-south-followers', destinationMeters: { x: 7, z: 15 } },
] as const;

export function shiftingTrafficOrders(policy: ShiftingTrafficPolicy) {
  if (policy !== 'serial' && policy !== 'convoy') return SHIFTING_TRAFFIC_ORDERS;
  const [lead, opposing, follower] = SHIFTING_TRAFFIC_ORDERS;
  return [lead, { ...follower, tick: 2 }, opposing];
}

/** The same neck and banks, extended so arrivals cannot stand in for passage clearance. */
export function createShiftingTrafficScenario(policy: ShiftingTrafficPolicy = 'tail'): Scenario {
  const scenario = createShiftingCrossingScenario();
  const terrain = scenario.terrain!;
  const extraRows = 10;
  const extension = Array.from(
    { length: terrain.cellsX * extraRows },
    () => ({ surface: 'stone', waterSurfaceMeters: 0 }) as const,
  );
  const heights = new Array<number>((terrain.cellsX + 1) * extraRows).fill(0);
  const source = scenario.groups.find(({ groupId }) => groupId === 'reed-south-line')!;
  const groupId = 'reed-south-followers';
  const members = source.memberIds.map((id, index) => {
    const member = scenario.entities.find(({ entityId }) => entityId === id)!;
    return {
      ...member,
      entityId: `${groupId}-${index + 1}`,
      positionMeters: { x: -6.5 + (index === 0 ? -0.425 : 0.425), y: 0, z: -9.5 },
    };
  });
  return {
    ...scenario,
    scenarioId: `shifting-traffic-${policy}`,
    rulesetId:
      policy === 'arrival'
        ? scenario.rulesetId
        : policy === 'convoy' || policy === 'opposing-first'
          ? TERRAIN_GATES_V5_RULESET_ID
          : TERRAIN_GATES_V4_RULESET_ID,
    arenaBoundsMeters: { ...scenario.arenaBoundsMeters, minZ: -20, maxZ: 20 },
    terrain: {
      ...terrain,
      cellsZ: terrain.cellsZ + 2 * extraRows,
      heightsMeters: [...heights, ...terrain.heightsMeters, ...heights],
      cells: [...extension, ...terrain.cells, ...extension],
    },
    entities: [...scenario.entities, ...members],
    groups: [
      ...scenario.groups,
      { ...source, groupId, memberIds: members.map(({ entityId }) => entityId) },
    ],
  };
}
