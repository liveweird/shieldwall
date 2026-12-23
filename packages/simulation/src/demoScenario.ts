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

/** The normal tactical sandbox using adaptive movement with unchanged geometry. */
export function createAdaptiveTacticalScenario(): Scenario {
  return {
    ...createTacticalScenario(),
    scenarioId: 'tactical-adaptive-12v12',
    rulesetId: 'm1-adaptive-movement-v1',
  };
}

/** A fresh 12v12 adaptive-movement fixture with a single-file chokepoint. */
export function createChokepointScenario(): Scenario {
  const scenario = createTacticalScenario();
  return {
    ...scenario,
    scenarioId: 'chokepoint-12v12',
    rulesetId: 'm1-adaptive-movement-v1',
    seed: 12_109,
    entities: scenario.entities.map((entity) => ({
      ...entity,
      positionMeters: {
        ...entity.positionMeters,
        z: entity.factionId === 'hill' ? -16 : entity.positionMeters.z,
      },
    })),
    groups: scenario.groups.map((group) => ({ ...group, memberIds: [...group.memberIds] })),
    obstacles: [
      {
        obstacleId: 'chokepoint-west-wall',
        boundsMeters: { minX: -40, maxX: -7.95, minZ: -3, maxZ: -1 },
        heightMeters: 1.8,
      },
      {
        obstacleId: 'chokepoint-east-wall',
        boundsMeters: { minX: -6.05, maxX: 40, minZ: -3, maxZ: -1 },
        heightMeters: 1.8,
      },
    ],
  };
}

/** A 12v12 drill with two friendly formations approaching the same gate from opposite sides. */
export function createTrafficScenario(): Scenario {
  const scenario = createChokepointScenario();
  const line = scenario.groups[0].memberIds;
  const reserve = scenario.groups[1].memberIds;
  return {
    ...scenario,
    scenarioId: 'traffic-12v12',
    rulesetId: 'm1-crowd-movement-v1',
    seed: 12_110,
    entities: scenario.entities.map((entity) => {
      const lineIndex = line.indexOf(entity.entityId);
      if (lineIndex >= 0) {
        return { ...entity, positionMeters: { x: -7 + (lineIndex - 3.5) * 0.85, y: 0, z: 8 } };
      }
      const reserveIndex = reserve.indexOf(entity.entityId);
      if (reserveIndex >= 0) {
        return {
          ...entity,
          positionMeters: { x: -7 + (reserveIndex - 1.5) * 0.85, y: 0, z: -9 },
          facingRadians: 0,
        };
      }
      return entity;
    }),
  };
}
