import { createShieldwallScenario } from './demoScenario.js';
import { initializeRapier } from './rapier.js';
import { createRapierSpatialQueries } from './rapierSpatial.js';
import { BattleSession, LEADERSHIP_MORALE_RULESET_ID, SHIELDWALL_RULESET_ID } from './session.js';
import type { Scenario } from '../../contracts/src/index.js';

const ticksPerRun = 180;
const measuredRuns = 3;

function populationScenario(moraleEnabled: boolean): Scenario {
  const base = createShieldwallScenario();
  const entities: Scenario['entities'] = [];
  const groups: Scenario['groups'] = [];
  for (const factionId of base.factionIds) {
    const reed = factionId === 'reed';
    const facingRadians = reed ? Math.PI : 0;
    for (let groupIndex = 0; groupIndex < 10; groupIndex++) {
      const groupId = `${factionId}-wall-${groupIndex}`;
      const memberIds: string[] = [];
      for (let index = 0; index < 10; index++) {
        const entityId = `${groupId}-${index}`;
        memberIds.push(entityId);
        const entity = structuredClone(base.entities[0]);
        entity.entityId = entityId;
        entity.factionId = factionId;
        entity.positionMeters = {
          x: (groupIndex - 4.5) * 9 + (index - 4.5) * 0.75,
          y: 0,
          z: reed ? 0.65 : -0.65,
        };
        entity.facingRadians = facingRadians;
        if (moraleEnabled) {
          entity.leadershipExpertise = index === 4 ? 0.8 : 0;
          if (index === 4) entity.leadershipRoleId = 'norse-retinue-leader';
          entity.condition!.morale = groupIndex % 2 === 0 && index === 2 ? 0.18 : 0.8;
        }
        entities.push(entity);
      }
      groups.push({
        groupId,
        factionId,
        memberIds,
        initialOrder: { kind: 'engage' },
        initialFormation: { filesPerRank: 10, facingRadians, stance: 'shieldwall' },
      });
    }
  }
  return {
    ...base,
    scenarioId: 'population-combat',
    rulesetId: moraleEnabled ? LEADERSHIP_MORALE_RULESET_ID : SHIELDWALL_RULESET_ID,
    seed: 200_514,
    arenaBoundsMeters: { minX: -50, maxX: 50, minZ: -20, maxZ: 20 },
    entities,
    groups,
  };
}

await initializeRapier();
const results = [];
for (const moraleEnabled of [false, true]) {
  const scenario = populationScenario(moraleEnabled);
  const samples: number[] = [];
  let routing = 0;
  let recovering = 0;
  let incapacitated = 0;
  for (let run = 0; run <= measuredRuns; run += 1) {
    const session = new BattleSession('population-combat', scenario, createRapierSpatialQueries);
    try {
      for (let tick = 0; tick < ticksPerRun; tick += 1) {
        const start = performance.now();
        session.advanceTicks(1);
        if (run > 0) samples.push(performance.now() - start);
      }
      const entities = scenario.factionIds.flatMap(
        (factionId) => session.observe(factionId).ownEntities,
      );
      routing = entities.filter(
        (entity) => entity.moraleState?.status === 'routing' && !entity.condition?.incapacitated,
      ).length;
      recovering = entities.filter(
        (entity) => entity.moraleState?.status === 'recovering' && !entity.condition?.incapacitated,
      ).length;
      incapacitated = entities.filter((entity) => entity.condition?.incapacitated).length;
    } finally {
      session.dispose();
    }
  }
  samples.sort((left, right) => left - right);
  results.push({
    rulesetId: scenario.rulesetId,
    samples: samples.length,
    meanMs: samples.reduce((sum, sample) => sum + sample, 0) / samples.length,
    p95Ms: samples[Math.ceil(samples.length * 0.95) - 1],
    p99Ms: samples[Math.ceil(samples.length * 0.99) - 1],
    maxMs: samples.at(-1),
    finalRouting: routing,
    finalRecovering: recovering,
    finalIncapacitated: incapacitated,
  });
}
console.log(
  JSON.stringify({
    fixture:
      '200 warriors in twenty opposing ten-warrior shieldwalls, initial S14 routers and leaders',
    runtime: {
      nodeVersion: process.version,
      platform: process.platform,
      architecture: process.arch,
      hardwareConcurrency: globalThis.navigator.hardwareConcurrency,
    },
    ticksPerRun,
    warmupRuns: 1,
    measuredRuns,
    results,
  }),
);
