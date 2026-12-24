import type { ArenaObstacle, Scenario } from '../../contracts/src/index.js';
import { createPerceptionScenario } from './demoScenario.js';
import {
  createObstacleVisibilityGeometry,
  createVisualFrame,
  PerceptionMemory,
} from './perception.js';
import { initializeRapier } from './rapier.js';
import { createRapierSpatialQueries } from './rapierSpatial.js';
import { BattleSession } from './session.js';

function population(size: 12 | 40 | 100, cover: boolean): Scenario {
  const base = createPerceptionScenario();
  const entities: Scenario['entities'] = [];
  const groups: Scenario['groups'] = [];
  const width = size === 12 ? 6 : 10;
  const rows = size / width;
  for (const factionId of base.factionIds) {
    const reed = factionId === 'reed';
    const facingRadians = reed ? Math.PI : 0;
    for (let row = 0; row < rows; row += 1) {
      const groupId = `${factionId}-archers-${row}`;
      const memberIds: string[] = [];
      for (let file = 0; file < width; file += 1) {
        const entity = structuredClone(base.entities[0]);
        entity.entityId = `${groupId}-${file}`;
        entity.factionId = factionId;
        entity.positionMeters = {
          x: file - (width - 1) / 2,
          y: 0,
          z: (reed ? 1 : -1) * (18 + row * 1.5),
        };
        entity.facingRadians = facingRadians;
        entity.ammunition = { arrowsRemaining: 6 };
        entities.push(entity);
        memberIds.push(entity.entityId);
      }
      groups.push({
        groupId,
        factionId,
        memberIds,
        initialOrder: { kind: 'shoot' },
        initialFormation: { filesPerRank: width, facingRadians },
      });
    }
  }
  const obstacles: ArenaObstacle[] = cover
    ? Array.from({ length: 20 }, (_, index) => {
        const x = ((index % 10) - 4.5) * 2.4 + (index < 10 ? -0.5 : 0.5);
        const z = index < 10 ? -5 : 5;
        return {
          obstacleId: `cover-${index}`,
          boundsMeters: { minX: x - 0.6, maxX: x + 0.6, minZ: z - 0.5, maxZ: z + 0.5 },
          heightMeters: index % 2 ? 3 : 0.9,
        };
      })
    : [];
  return {
    ...base,
    scenarioId: `perception-stress-${size}-${cover ? 'cover' : 'open'}`,
    arenaBoundsMeters: { minX: -45, maxX: 45, minZ: -45, maxZ: 45 },
    entities,
    groups,
    obstacles,
  };
}

function stats(samples: number[]) {
  samples.sort((a, b) => a - b);
  return {
    meanMs: samples.reduce((sum, sample) => sum + sample, 0) / samples.length,
    p95Ms: samples[Math.ceil(samples.length * 0.95) - 1],
    p99Ms: samples[Math.ceil(samples.length * 0.99) - 1],
    maxMs: samples.at(-1),
  };
}

await initializeRapier();
const workloads = [];
for (const [size, cover] of [
  [12, false],
  [40, true],
  [100, false],
  [100, true],
] as const) {
  const scenario = population(size, cover);
  const geometry = createObstacleVisibilityGeometry(scenario.obstacles ?? []);
  const memory = new PerceptionMemory();
  const session = new BattleSession(scenario.scenarioId, scenario, createRapierSpatialQueries);
  const ticks: number[] = [];
  const perception: number[] = [];
  const serialization: number[] = [];
  let peakVisible = 0;
  let peakProjectiles = 0;
  try {
    for (let tick = 1; tick <= 240; tick += 1) {
      const sightStart = performance.now();
      const frame = createVisualFrame(tick, scenario.entities, geometry);
      memory.capture(frame, scenario.entities);
      for (const factionId of scenario.factionIds) memory.observe(factionId, frame);
      perception.push(performance.now() - sightStart);
      const tickStart = performance.now();
      session.advanceTicks(1);
      ticks.push(performance.now() - tickStart);
      const observationStart = performance.now();
      const observation = session.observe('reed');
      JSON.stringify(observation);
      serialization.push(performance.now() - observationStart);
      peakVisible = Math.max(
        peakVisible,
        observation.enemyContacts.filter(({ visibility }) => visibility === 'visible').length,
      );
      peakProjectiles = Math.max(peakProjectiles, observation.projectiles!.length);
    }
    const final = scenario.factionIds.flatMap(
      (factionId) => session.observe(factionId).ownEntities,
    );
    workloads.push({
      sizePerFaction: size,
      obstacles: scenario.obstacles!.length,
      ticks: ticks.length,
      peakVisibleEnemies: peakVisible,
      peakVisibleProjectiles: peakProjectiles,
      arrowsReleased:
        size * 2 * 6 - final.reduce((sum, entity) => sum + entity.ammunition!.arrowsRemaining, 0),
      fixedFrameAndFactionMemory: stats(perception),
      fullTick: stats(ticks),
      observationAndJson: stats(serialization),
    });
  } finally {
    session.dispose();
  }
}
process.stdout.write(`${JSON.stringify({ workloads }, null, 2)}\n`);
