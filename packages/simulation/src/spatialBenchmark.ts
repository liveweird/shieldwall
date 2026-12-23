import { initializeRapier } from './rapier.js';
import { createRapierSpatialQueries } from './rapierSpatial.js';
import {
  BattleSession,
  CHARACTER_CONDITION_RULESET_ID,
  CROWD_MOVEMENT_RULESET_ID,
  RAPIER_SPATIAL_RULESET_ID,
} from './session.js';
import type { Scenario } from '../../contracts/src/index.js';
await initializeRapier();
const conditionEnabled = process.argv.includes('--condition');
const ticksPerRun = conditionEnabled ? 300 : 200;
const entities: Scenario['entities'] = [];
const groups: Scenario['groups'] = [];
for (const faction of ['blue', 'red']) {
  for (let index = 0; index < 100; index++) {
    const entityId = `${faction}-${index}`;
    entities.push({
      entityId,
      factionId: faction,
      speciesId: 'human',
      capabilities: ['group-movement'],
      positionMeters: { x: faction === 'blue' ? -20 : 20, y: 0, z: -37.125 + index * 0.75 },
      facingRadians: faction === 'blue' ? Math.PI / 2 : Math.PI * 1.5,
      ...(conditionEnabled
        ? {
            equipment: {
              weaponProfileId: ['norse-spear', 'norse-sword', 'norse-axe'][index % 3],
              shieldProfileId: 'norse-round-shield',
            },
            condition: { stamina: 1, wounds: [] },
          }
        : {}),
    });
    groups.push({ groupId: `${entityId}-group`, factionId: faction, memberIds: [entityId] });
  }
}
const scenario: Scenario = {
  schemaVersion: 1,
  scenarioId: 'population-rapier',
  rulesetId: conditionEnabled
    ? CHARACTER_CONDITION_RULESET_ID
    : process.argv.includes('--crowd')
      ? CROWD_MOVEMENT_RULESET_ID
      : RAPIER_SPATIAL_RULESET_ID,
  seed: 200,
  tickHz: 30,
  arenaBoundsMeters: { minX: -30, maxX: 30, minZ: -40, maxZ: 40 },
  factionIds: ['blue', 'red'],
  entities,
  groups,
  contactPolicy: 'hidden',
  obstacles: [
    {
      obstacleId: 'center-wall',
      boundsMeters: { minX: -0.1, maxX: 0.1, minZ: -38, maxZ: 38 },
      heightMeters: 1.6,
    },
  ],
};
const samples: number[] = [];
let report:
  | {
      arrived: number;
      minSpacing: number;
      queries: ReturnType<BattleSession['spatialDiagnostics']>;
    }
  | undefined;
for (let run = 0; run < 4; run++) {
  const session = new BattleSession('population-battle', scenario, createRapierSpatialQueries);
  try {
    for (const [index, group] of groups.entries()) {
      session.submit(group.factionId, {
        schemaVersion: 1,
        battleId: 'population-battle',
        commandId: `advance-${group.groupId}`,
        issuerFactionId: group.factionId,
        groupId: group.groupId,
        groupRevision: 1,
        order: {
          kind: 'move',
          destinationMeters: {
            x: group.factionId === 'blue' ? -8 : 8,
            z: entities[index].positionMeters.z,
          },
        },
      });
    }
    for (let tick = 0; tick < ticksPerRun; tick++) {
      const start = performance.now();
      session.advanceTicks(1);
      const elapsed = performance.now() - start;
      if (run > 0) samples.push(elapsed);
    }
    const own = ['blue', 'red'].flatMap((f) => session.observe(f).ownEntities);
    let minSpacing = Infinity;
    for (let left = 0; left < own.length; left++) {
      for (let right = left + 1; right < own.length; right++) {
        minSpacing = Math.min(
          minSpacing,
          Math.hypot(
            own[left].positionMeters.x - own[right].positionMeters.x,
            own[left].positionMeters.z - own[right].positionMeters.z,
          ),
        );
      }
    }
    report = {
      arrived: ['blue', 'red']
        .flatMap((f) => session.observe(f).ownGroups)
        .filter((g) => g.movement?.status === 'arrived').length,
      minSpacing,
      queries: session.spatialDiagnostics(),
    };
  } finally {
    session.dispose();
  }
}
samples.sort((a, b) => a - b);
console.log(
  JSON.stringify({
    rulesetId: scenario.rulesetId,
    fixture: '200 independent groups, 12m clear lanes, central static wall',
    runs: 3,
    warmupRuns: 1,
    ticksPerRun,
    samples: samples.length,
    meanMs: samples.reduce((a, b) => a + b, 0) / samples.length,
    p50Ms: samples[Math.ceil(samples.length * 0.5) - 1],
    p95Ms: samples[Math.ceil(samples.length * 0.95) - 1],
    p99Ms: samples[Math.ceil(samples.length * 0.99) - 1],
    maxMs: samples.at(-1),
    report,
  }),
);
