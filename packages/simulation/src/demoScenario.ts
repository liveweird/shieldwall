import { TICK_HZ, type LivingEntity, type Scenario } from '../../contracts/src/index.js';

function warrior(
  entityId: string,
  factionId: string,
  x: number,
  z: number,
  facingRadians: number,
): LivingEntity {
  return {
    entityId,
    factionId,
    speciesId: 'human',
    capabilities: ['group-movement'],
    positionMeters: { x, y: 0, z },
    facingRadians,
  };
}

/** A fresh, browser-friendly 12v12 command sandbox scenario. */
export function createDemoScenario(): Scenario {
  const reedLine = Array.from({ length: 8 }, (_, index) => `reed-${index + 1}`);
  const reedReserve = Array.from({ length: 4 }, (_, index) => `reed-${index + 9}`);
  const hillLine = Array.from({ length: 12 }, (_, index) => `hill-${index + 1}`);

  return {
    schemaVersion: 1,
    scenarioId: 'demo-12v12',
    rulesetId: 'm1-command-v1',
    seed: 12_012,
    tickHz: TICK_HZ,
    arenaBoundsMeters: { minX: -40, maxX: 40, minZ: -30, maxZ: 30 },
    factionIds: ['reed', 'hill'],
    entities: [
      ...reedLine.map((entityId, index) => warrior(entityId, 'reed', -14 + index * 2, 8, 0)),
      ...reedReserve.map((entityId, index) => warrior(entityId, 'reed', -8 + index * 2, 14, 0)),
      ...hillLine.map((entityId, index) =>
        warrior(entityId, 'hill', -22 + index * 4, -10, Math.PI),
      ),
    ],
    groups: [
      { groupId: 'reed-line', factionId: 'reed', memberIds: reedLine },
      { groupId: 'reed-reserve', factionId: 'reed', memberIds: reedReserve },
      { groupId: 'hill-line', factionId: 'hill', memberIds: hillLine },
    ],
    contactPolicy: 'all-visible-sandbox',
  };
}

/** A fresh 12v12 flat-arena movement sandbox with a routable low wall. */
export function createTacticalScenario(): Scenario {
  const scenario = createDemoScenario();
  return {
    ...scenario,
    scenarioId: 'tactical-12v12',
    rulesetId: 'm1-flat-movement-v1',
    entities: scenario.entities.map((entity) => ({
      ...entity,
      positionMeters: { ...entity.positionMeters },
      facingRadians: entity.factionId === 'reed' ? Math.PI : 0,
    })),
    groups: scenario.groups.map((group) => ({ ...group, memberIds: [...group.memberIds] })),
    obstacles: [
      {
        obstacleId: 'low-stone-wall',
        boundsMeters: { minX: -5, maxX: 5, minZ: -3, maxZ: -1 },
        heightMeters: 1.1,
      },
    ],
  };
}
