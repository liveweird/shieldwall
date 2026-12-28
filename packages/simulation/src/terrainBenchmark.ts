import type { CommandOrder, Scenario, Terrain } from '../../contracts/src/index.js';
import { createPerceptionScenario } from './demoScenario.js';
import { initializeRapier } from './rapier.js';
import { createRapierSpatialQueries } from './rapierSpatial.js';
import {
  FIRE_RULESET_ID,
  MOUNTED_FORD_CURRENT_RULESET_ID,
  TERRAIN_RULESET_ID,
  WEATHER_RULESET_ID,
} from './rulesets.js';
import { BattleSession } from './session.js';
import type { StaticSpatialFactory } from './spatial.js';
import { createStructureScenario } from './structureScenario.js';
import { createFordScenario } from './terrainScenario.js';
import { createWeatherDefinition } from './weatherScenario.js';

function population(size: 40 | 100, moving: boolean): Scenario {
  const base = createPerceptionScenario();
  const territory = { minX: -56, maxX: 56, minZ: -30, maxZ: 30 };
  const terrain: Terrain = { cellsX: 56, cellsZ: 30, heightsMeters: [], cells: [] };
  for (let z = 0; z <= terrain.cellsZ; z += 1) {
    const worldZ = territory.minZ + z * 2;
    for (let x = 0; x <= terrain.cellsX; x += 1) {
      const worldX = territory.minX + x * 2;
      const channel = Math.max(0, Math.min(1, (6 - Math.abs(worldZ)) / 4));
      const ridge = moving
        ? 0
        : 1.8 *
          Math.max(0, 1 - Math.abs(worldX + 13) / 10) *
          Math.max(0, 1 - Math.abs(worldZ - 10) / 4);
      terrain.heightsMeters.push(Math.round((0.3 - channel * 0.7 + ridge) * 1000) / 1000);
      if (x >= terrain.cellsX || z >= terrain.cellsZ) continue;
      const cellZ = worldZ + 1;
      terrain.cells.push(
        Math.abs(cellZ) < 6
          ? { surface: 'grass', waterSurfaceMeters: 0 }
          : !moving && worldX > 12 && worldX < 24 && cellZ > -16 && cellZ < -7
            ? { surface: 'earth', vegetation: 'woodland' }
            : { surface: 'grass' },
      );
    }
  }
  const entities: Scenario['entities'] = [];
  const groups: Scenario['groups'] = [];
  const groupSize = 20;
  const groupsPerFaction = size / groupSize;
  for (const [factionIndex, factionId] of base.factionIds.entries()) {
    const reed = factionIndex === 0;
    const facingRadians = moving || reed ? Math.PI : 0;
    for (let groupIndex = 0; groupIndex < groupsPerFaction; groupIndex += 1) {
      const groupId = `${factionId}-group-${groupIndex}`;
      const centerX = moving
        ? (groupIndex + factionIndex * groupsPerFaction - (groupsPerFaction * 2 - 1) / 2) * 10
        : (groupIndex - (groupsPerFaction - 1) / 2) * 10;
      const memberIds: string[] = [];
      for (let member = 0; member < groupSize; member += 1) {
        const entity = structuredClone(base.entities[0]);
        entity.entityId = `${groupId}-${member}`;
        entity.factionId = factionId;
        entity.positionMeters = {
          x: centerX + (member % 5) - 2,
          y: 0.3,
          z: (moving || reed ? 1 : -1) * (18 + Math.floor(member / 5)),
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
        ...(!moving ? { initialOrder: { kind: 'shoot' } } : {}),
      });
    }
  }
  return {
    ...base,
    scenarioId: `terrain-${moving ? 'march' : 'volley'}-${size}`,
    rulesetId: TERRAIN_RULESET_ID,
    arenaBoundsMeters: territory,
    terrain,
    obstacles: [],
    entities,
    groups,
  };
}

function weatherPopulation(moving: boolean): Scenario {
  return {
    ...population(100, moving),
    scenarioId: moving ? 'weather-march-100' : 'weather-volley-100',
    rulesetId: WEATHER_RULESET_ID,
    environment: createWeatherDefinition('front'),
  };
}

function currentPopulation(flowing: boolean): Scenario {
  const battle = population(100, true);
  const terrain = battle.terrain!;
  return {
    ...battle,
    scenarioId: flowing ? 'current-march-200' : 'still-water-march-200',
    rulesetId: MOUNTED_FORD_CURRENT_RULESET_ID,
    terrain: {
      ...terrain,
      cells: terrain.cells.map((cell) =>
        flowing && cell.waterSurfaceMeters !== undefined
          ? { ...cell, waterCurrentMetersPerSecond: { x: 0.45, z: 0 } }
          : cell,
      ),
    },
    environment: createWeatherDefinition('daylight'),
    fire: {
      patches: [
        {
          patchId: 'unlit-bank-brush',
          positionMeters: { x: 0, z: 13 },
          radiusMeters: 1,
          materialId: 'brush',
          initialFuelFraction: 0.6,
          initialMoistureFraction: 0.2,
        },
      ],
    },
    animals: [],
  };
}

function firePopulation(ignited: boolean): Scenario {
  return {
    ...population(100, false),
    scenarioId: ignited ? 'fire-volley-100' : 'fire-volley-control-100',
    rulesetId: FIRE_RULESET_ID,
    environment: createWeatherDefinition('daylight'),
    fire: {
      patches: [-16, -3, 10, 23].flatMap((x, index) => [
        {
          patchId: `smoke-heap-${index}`,
          positionMeters: { x, z: 7 },
          radiusMeters: 2.4,
          materialId: 'timber',
          initialFuelFraction: 0.6,
          initialMoistureFraction: 0.08,
          ...(ignited ? { ignitionTick: 0 } : {}),
        },
        {
          patchId: `smoke-brush-${index}`,
          positionMeters: { x: x + 5, z: 9 },
          radiusMeters: 1.6,
          materialId: 'brush',
          initialFuelFraction: 0.5,
          initialMoistureFraction: 0.08,
        },
      ]),
    },
  };
}

function structurePopulation(): Scenario {
  const battle = population(100, false);
  const gate = createStructureScenario();
  const terrain = battle.terrain!;
  return {
    ...battle,
    scenarioId: 'timber-gate-volley-100',
    rulesetId: gate.rulesetId,
    terrain: {
      ...terrain,
      heightsMeters: terrain.heightsMeters.map(() => 0),
      cells: terrain.cells.map(() => ({ surface: 'grass' })),
    },
    entities: battle.entities.map((entity) => ({
      ...entity,
      positionMeters: { ...entity.positionMeters, y: 0 },
    })),
    obstacles: gate.obstacles,
    structures: gate.structures,
    fire: gate.fire,
    environment: gate.environment,
  };
}

function percentiles(samples: number[]) {
  samples.sort((a, b) => a - b);
  return {
    meanMs: samples.reduce((sum, value) => sum + value, 0) / samples.length,
    p50Ms: samples[Math.ceil(samples.length * 0.5) - 1],
    p95Ms: samples[Math.ceil(samples.length * 0.95) - 1],
    p99Ms: samples[Math.ceil(samples.length * 0.99) - 1],
    maxMs: samples.at(-1),
  };
}

function run(scenario: Scenario, selectedTicks: number, moving?: boolean) {
  let measuredTick = 0;
  const topologyChanges: { tick: number; rapierBuildMs: number }[] = [];
  const measureSpatialFactory: StaticSpatialFactory = (bounds, obstacles) => {
    const started = performance.now();
    const queries = createRapierSpatialQueries(bounds, obstacles);
    if (measuredTick > 0)
      topologyChanges.push({ tick: measuredTick, rapierBuildMs: performance.now() - started });
    return queries;
  };
  const initialized = performance.now();
  const battle = new BattleSession(
    scenario.scenarioId,
    scenario,
    scenario.structures ? measureSpatialFactory : createRapierSpatialQueries,
  );
  const initializationMs = performance.now() - initialized;
  let firstTickMs = 0;
  const samples: number[] = [];
  const observationTimes: number[] = [];
  let peakArrows = 0;
  let peakFireEffects = 0;
  let peakObservationBytes = 0;
  let lowestElevation = Number.POSITIVE_INFINITY;
  try {
    function submit(factionId: string, groupId: string, order: CommandOrder) {
      battle.submit(factionId, {
        schemaVersion: 1,
        battleId: battle.battleId,
        issuerFactionId: factionId,
        groupId,
        groupRevision: 1,
        commandId: `order-${groupId}`,
        order,
      });
    }
    if (moving) {
      for (const group of scenario.groups) {
        const positions = scenario.entities.filter(({ entityId }) =>
          group.memberIds.includes(entityId),
        );
        const x = positions.reduce(
          (sum, entity) => sum + entity.positionMeters.x / positions.length,
          0,
        );
        submit(group.factionId, group.groupId, { kind: 'move', destinationMeters: { x, z: -11 } });
      }
    } else if (moving === undefined) {
      submit('reed', 'reed-wall', { kind: 'move', destinationMeters: { x: -8, z: -11 } });
      submit('reed', 'reed-reserve', { kind: 'shoot' });
    }
    for (let tick = 1; tick <= selectedTicks; tick += 1) {
      measuredTick = tick;
      const started = performance.now();
      battle.advanceTicks(1);
      const elapsed = performance.now() - started;
      samples.push(elapsed);
      if (tick === 1) firstTickMs = elapsed;
      if (tick % 4 !== 0) continue;
      const observedAt = performance.now();
      const observation = battle.observe('reed');
      const bytes = Buffer.byteLength(JSON.stringify(observation), 'utf8');
      observationTimes.push(performance.now() - observedAt);
      peakObservationBytes = Math.max(peakObservationBytes, bytes);
      peakArrows = Math.max(peakArrows, observation.projectiles!.length);
      peakFireEffects = Math.max(peakFireEffects, observation.fireEffects?.length ?? 0);
      lowestElevation = Math.min(
        lowestElevation,
        ...observation.ownEntities.map(({ positionMeters }) => positionMeters.y),
      );
    }
    const final = scenario.factionIds.map((id) => battle.observe(id));
    const collapseTimings = topologyChanges.map((change) => ({
      ...change,
      fullTickMs: samples[change.tick - 1],
    }));
    return {
      scenario: scenario.scenarioId,
      warriors: scenario.entities.length,
      ticks: samples.length,
      initializationMs,
      firstTickMs,
      fullTick: percentiles(samples),
      observationAndJson: percentiles(observationTimes),
      peakObservationBytes,
      peakVisibleArrows: peakArrows,
      lowestObservedFriendlyElevationMeters: lowestElevation,
      groupsArrived: final
        .flatMap(({ ownGroups }) => ownGroups)
        .filter(({ movement }) => movement?.status === 'arrived').length,
      totalGroups: scenario.groups.length,
      meanStamina: final
        .flatMap(({ ownEntities }) => ownEntities)
        .reduce((sum, entity) => sum + entity.condition!.stamina / scenario.entities.length, 0),
      navigation: battle.terrainDiagnostics(),
      ...(final[0].environment ? { environmentAtEnd: final[0].environment } : {}),
      ...(scenario.fire
        ? { peakFireEffects, authoredFuelPatches: scenario.fire.patches.length }
        : {}),
      ...(scenario.structures
        ? {
            topologyChanges: collapseTimings,
            factionsSeeingDestroyed: final.filter(({ structures }) =>
              structures?.some(({ status }) => status === 'destroyed'),
            ).length,
          }
        : {}),
    };
  } finally {
    battle.dispose();
  }
}

await initializeRapier();
const cases = [
  { name: 'ford', measure: () => run(createFordScenario(), 360) },
  { name: 'march-80', measure: () => run(population(40, true), 520, true) },
  { name: 'march-200', measure: () => run(population(100, true), 520, true) },
  { name: 'volley-200', measure: () => run(population(100, false), 240, false) },
];
const requested = process.argv[2];
const selected =
  requested === 'current-200'
    ? [
        {
          name: 'still-water-march-200',
          measure: () => run(currentPopulation(false), 1_080, true),
        },
        { name: 'current-march-200', measure: () => run(currentPopulation(true), 1_080, true) },
      ]
    : requested === 'structures-200'
      ? [{ name: 'structures-200', measure: () => run(structurePopulation(), 420, false) }]
      : requested === 'fire-200'
        ? [
            { name: 'fire-control-200', measure: () => run(firePopulation(false), 420, false) },
            { name: 'fire-volley-200', measure: () => run(firePopulation(true), 420, false) },
          ]
        : requested === 'weather-200'
          ? [
              { name: 'weather-march-200', measure: () => run(weatherPopulation(true), 640, true) },
              {
                name: 'weather-volley-200',
                measure: () => run(weatherPopulation(false), 720, false),
              },
            ]
          : cases.filter(({ name }) => requested === undefined || requested === name);
if (!selected.length) throw new RangeError(`Unknown terrain workload ${requested}.`);
const workloads = selected.map(({ measure }) => measure());
process.stdout.write(`${JSON.stringify({ workloads }, null, 2)}\n`);
