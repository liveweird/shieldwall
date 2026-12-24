import type { EnemyContact, Scenario } from '../../contracts/src/index.js';
import { createRangedScenario } from './demoScenario.js';
import { ProjectileSystem } from './projectiles.js';
import { RangedCombat } from './ranged.js';
import { initializeRapier } from './rapier.js';
import { createRapierSpatialQueries } from './rapierSpatial.js';
import { BattleSession } from './session.js';

function populationScenario(size: 12 | 40 | 100): Scenario {
  const base = createRangedScenario();
  const entities: Scenario['entities'] = [];
  const groups: Scenario['groups'] = [];
  const groupSize = size === 12 ? 6 : 10;
  const groupCount = size / groupSize;
  for (const factionId of base.factionIds) {
    const reed = factionId === 'reed';
    const facingRadians = reed ? Math.PI : 0;
    for (let groupIndex = 0; groupIndex < groupCount; groupIndex += 1) {
      const groupId = `${factionId}-archers-${groupIndex}`;
      const memberIds: string[] = [];
      for (let index = 0; index < groupSize; index += 1) {
        const entity = structuredClone(base.entities[0]);
        entity.entityId = `${groupId}-${index}`;
        entity.factionId = factionId;
        entity.positionMeters = {
          x: (groupIndex - (groupCount - 1) / 2) * 12 + index - (groupSize - 1) / 2,
          y: 0,
          z: reed ? 20 : -20,
        };
        entity.facingRadians = facingRadians;
        entity.ammunition = { arrowsRemaining: 6 };
        memberIds.push(entity.entityId);
        entities.push(entity);
      }
      groups.push({
        groupId,
        factionId,
        memberIds,
        initialOrder: { kind: 'shoot' },
        initialFormation: { filesPerRank: groupSize, facingRadians },
      });
    }
  }
  return {
    ...base,
    scenarioId: `ranged-volley-${size}`,
    entities,
    groups,
    arenaBoundsMeters: { minX: -75, maxX: 75, minZ: -45, maxZ: 45 },
  };
}

await initializeRapier();
const volleys = [];
for (const size of [12, 40, 100] as const) {
  const scenario = populationScenario(size);
  const session = new BattleSession(`ranged-volley-${size}`, scenario, createRapierSpatialQueries);
  const samples: number[] = [];
  let peakActive = 0;
  try {
    for (let step = 0; step < 240; step += 1) {
      const start = performance.now();
      session.advanceTicks(1);
      samples.push(performance.now() - start);
      peakActive = Math.max(peakActive, session.observe('reed').projectiles!.length);
    }
    samples.sort((a, b) => a - b);
    const final = scenario.factionIds.flatMap((id) => session.observe(id).ownEntities);
    volleys.push({
      sizePerFaction: size,
      ticks: samples.length,
      peakActiveProjectiles: peakActive,
      arrowsReleased:
        size * 2 * 6 - final.reduce((sum, entity) => sum + entity.ammunition!.arrowsRemaining, 0),
      wounds: final.reduce((sum, entity) => sum + entity.condition!.wounds.length, 0),
      incapacitated: final.filter((entity) => entity.condition!.incapacitated).length,
      meanTickMs: samples.reduce((sum, sample) => sum + sample, 0) / samples.length,
      p95TickMs: samples[Math.ceil(samples.length * 0.95) - 1],
      p99TickMs: samples[Math.ceil(samples.length * 0.99) - 1],
      maxTickMs: samples.at(-1),
    });
  } finally {
    session.dispose();
  }
}

function accuracyTrial(distance: number, seed: number, impaired: boolean) {
  const scenario = createRangedScenario();
  const archer = scenario.entities[0];
  const target = scenario.entities.find(({ factionId }) => factionId === 'hill')!;
  archer.positionMeters = { x: 0, y: 0, z: 0 };
  archer.facingRadians = 0;
  archer.ammunition = { arrowsRemaining: 1 };
  archer.moraleState = { status: 'steady', changedTick: 0, leaderInfluence: 0, support: 0 };
  if (impaired) {
    archer.condition!.stamina = 0.3;
    archer.condition!.wounds = [
      { woundId: 'old-arm-cut', region: 'left-arm', kind: 'cut', severity: 0.4 },
    ];
  }
  target.positionMeters = { x: 0, y: 0, z: distance };
  target.facingRadians = 0;
  const entities = [archer, target];
  const contact: EnemyContact = {
    entityId: target.entityId,
    observedTick: 0,
    visibility: 'visible',
    positionMeters: target.positionMeters,
    facingRadians: 0,
  };
  const contacts = new Map<string, EnemyContact[]>([['reed', [contact]]]);
  const starts = new Map(
    entities.map(({ entityId, positionMeters }) => [entityId, positionMeters]),
  );
  const ranged = new RangedCombat(seed);
  const projectiles = new ProjectileSystem();
  ranged.initialize(entities);
  const shootIds = new Set([archer.entityId]);
  for (let tick = 1; tick <= 420; tick += 1) {
    contact.observedTick = tick;
    ranged.prepareEquipment(tick, entities, shootIds, new Set());
    const launches = ranged.resolveDueReleases(tick, entities, shootIds, contacts);
    projectiles.advance(tick, entities, starts, [], {
      minX: -200,
      maxX: 200,
      minZ: -200,
      maxZ: 200,
    });
    projectiles.launch(launches);
    ranged.afterImpacts(tick, entities, shootIds);
    ranged.acquireAttacks(tick, entities, shootIds, contacts);
    const events = projectiles.recentEvents();
    const impact = events.find((event) => event.kind === 'impact');
    const release = events.find((event) => event.kind === 'release');
    if (impact?.kind === 'impact' && release)
      return { result: impact.result, releaseTick: release.tick };
  }
  throw new Error('Stationary accuracy trial failed to resolve.');
}

const accuracy = [];
for (const [distanceMeters, impaired] of [
  [10, false],
  [25, false],
  [50, false],
  [80, false],
  [25, true],
] as const) {
  const trials = Array.from({ length: 64 }, (_, seed) =>
    accuracyTrial(distanceMeters, seed + 16_000, impaired),
  );
  accuracy.push({
    distanceMeters,
    impaired,
    samples: trials.length,
    bodyHits: trials.filter(({ result }) => result === 'body-hit').length,
    meanReleaseTick: trials.reduce((sum, { releaseTick }) => sum + releaseTick, 0) / trials.length,
  });
}
process.stdout.write(`${JSON.stringify({ volleys, accuracy }, null, 2)}\n`);
