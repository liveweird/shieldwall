import type {
  ArenaBoundsMeters,
  CommandOrder,
  GroundPointMeters,
  Scenario,
  Terrain,
} from '../../contracts/src/index.js';
import { initializeRapier } from './rapier.js';
import { createRapierSpatialQueries } from './rapierSpatial.js';
import { BattleSession } from './session.js';
import { createTerrainTrafficScenario, terrainTrafficOrders } from './terrainTrafficScenario.js';
import { TerrainModel } from './terrain.js';

const FINAL_TICK = 3_600;
const MINIMUM_VALIDATED_SPACING_METERS = 0.64;
const TRAFFIC_GROUP_IDS = terrainTrafficOrders('double').map(({ groupId }) => groupId);
const WING_ROWS_METERS = [28, 32, 36] as const;

interface BackgroundOrder {
  readonly factionId: string;
  readonly groupId: string;
  readonly destinationMeters: GroundPointMeters;
}

function expandedTerrain(bounds: ArenaBoundsMeters): Terrain {
  const cellsX = 64;
  const cellsZ = (bounds.maxZ - bounds.minZ) / 2;
  const spacingX = (bounds.maxX - bounds.minX) / cellsX;
  const spacingZ = (bounds.maxZ - bounds.minZ) / cellsZ;
  const height = (x: number, z: number) => 0.015 * Math.max(-22, Math.min(22, x)) + 0.025 * z;
  return {
    cellsX,
    cellsZ,
    heightsMeters: Array.from({ length: (cellsX + 1) * (cellsZ + 1) }, (_, index) =>
      height(
        bounds.minX + (index % (cellsX + 1)) * spacingX,
        bounds.minZ + Math.floor(index / (cellsX + 1)) * spacingZ,
      ),
    ),
    cells: Array.from({ length: cellsX * cellsZ }, (_, index) => {
      const x = bounds.minX + ((index % cellsX) + 0.5) * spacingX;
      const z = bounds.minZ + (Math.floor(index / cellsX) + 0.5) * spacingZ;
      return { surface: Math.abs(z) < 6 && x < 0 ? ('mud' as const) : ('grass' as const) };
    }),
  };
}

function benchmarkScenario(): { scenario: Scenario; backgroundOrders: BackgroundOrder[] } {
  const base = createTerrainTrafficScenario('double');
  const bounds = { minX: -64, maxX: 64, minZ: -40, maxZ: 40 };
  const terrain = expandedTerrain(bounds);
  const terrainModel = new TerrainModel(bounds, terrain);
  const ground = (point: GroundPointMeters) => ({
    ...point,
    y: terrainModel.sample(point)!.heightMeters,
  });
  const entities = base.entities.map((entity) => ({
    ...structuredClone(entity),
    positionMeters: ground(entity.positionMeters),
  }));
  const groups = base.groups.map((group) => structuredClone(group));
  const template = structuredClone(base.entities[0]);
  const backgroundOrders: BackgroundOrder[] = [];

  const sentry = entities.find(({ entityId }) => entityId === 'hill-sentry')!;
  sentry.positionMeters = ground({ x: 60, z: 18 });

  function addBackgroundGroup(
    factionId: string,
    groupIndex: number,
    size: number,
    center: GroundPointMeters,
    travelX: number,
  ) {
    const groupId = `${factionId}-wing-${groupIndex}`;
    const memberIds: string[] = [];
    const slots = Array.from({ length: size }, (_, member) => ({
      x: Math.floor(member / 4) * 0.85,
      z: (member % 4) * 0.85,
    }));
    const slotCenter = slots.reduce(
      (sum, slot) => ({ x: sum.x + slot.x / size, z: sum.z + slot.z / size }),
      { x: 0, z: 0 },
    );
    for (let member = 0; member < size; member += 1) {
      const entityId = `${groupId}-${member}`;
      const point = {
        x: center.x + slots[member].x - slotCenter.x,
        z: center.z + slots[member].z - slotCenter.z,
      };
      entities.push({
        ...structuredClone(template),
        entityId,
        factionId,
        positionMeters: ground(point),
        facingRadians: travelX > 0 ? Math.PI / 2 : (Math.PI * 3) / 2,
      });
      memberIds.push(entityId);
    }
    groups.push({ groupId, factionId, memberIds });
    backgroundOrders.push({
      factionId,
      groupId,
      destinationMeters: { x: center.x + travelX, z: center.z },
    });
  }

  const reedSizes = [12, 12, 12, 12, 12, 12, 12, 8];
  const hillSizes = [12, 12, 12, 12, 12, 12, 12, 12, 3];
  const xSlots = [-52, -18, 16];
  for (const [index, size] of reedSizes.entries()) {
    addBackgroundGroup(
      'reed',
      index,
      size,
      { x: xSlots[index % xSlots.length], z: WING_ROWS_METERS[Math.floor(index / 3)] },
      24,
    );
  }
  for (const [index, size] of hillSizes.entries()) {
    addBackgroundGroup(
      'hill',
      index,
      size,
      { x: -xSlots[index % xSlots.length], z: -WING_ROWS_METERS[Math.floor(index / 3)] },
      -24,
    );
  }

  const height = (point: GroundPointMeters) => terrainModel.sample(point)!.heightMeters;
  const obstacles = base.obstacles!.map((obstacle) => {
    const boundsMeters = {
      ...obstacle.boundsMeters,
      ...(obstacle.boundsMeters.minX === base.arenaBoundsMeters.minX ? { minX: bounds.minX } : {}),
      ...(obstacle.boundsMeters.maxX === base.arenaBoundsMeters.maxX ? { maxX: bounds.maxX } : {}),
    };
    return {
      ...obstacle,
      boundsMeters,
      baseElevationMeters: height({ x: boundsMeters.minX, z: boundsMeters.minZ }),
    };
  });
  const scenario: Scenario = {
    ...base,
    scenarioId: 'terrain-traffic-200',
    arenaBoundsMeters: bounds,
    terrain,
    obstacles,
    entities,
    groups,
  };

  for (const factionId of scenario.factionIds) {
    const population = scenario.entities.filter((entity) => entity.factionId === factionId).length;
    if (population !== 100)
      throw new Error(`${factionId} population is ${population}, expected 100.`);
  }
  const wallBands = obstacles.map(({ boundsMeters }) => boundsMeters);
  for (const order of backgroundOrders) {
    const group = groups.find(({ groupId }) => groupId === order.groupId)!;
    const positions = entities.filter(({ entityId }) => group.memberIds.includes(entityId));
    if (
      positions.some(({ positionMeters }) =>
        wallBands.some(
          ({ minZ, maxZ }) => positionMeters.z >= minZ - 0.4 && positionMeters.z <= maxZ + 0.4,
        ),
      )
    ) {
      throw new Error(`Background group ${group.groupId} intrudes on a gate wall band.`);
    }
  }
  return { scenario, backgroundOrders };
}

function percentile(samples: readonly number[], fraction: number): number {
  return samples[Math.ceil(samples.length * fraction) - 1]!;
}

function minimumSpacing(scenario: Scenario, battle: BattleSession): number {
  const positions = scenario.factionIds.flatMap((factionId) =>
    battle.observe(factionId).ownEntities.map(({ positionMeters }) => positionMeters),
  );
  let minimum = Number.POSITIVE_INFINITY;
  for (let left = 0; left < positions.length; left += 1) {
    for (let right = left + 1; right < positions.length; right += 1) {
      minimum = Math.min(
        minimum,
        Math.hypot(positions[left].x - positions[right].x, positions[left].z - positions[right].z),
      );
    }
  }
  return minimum;
}

await initializeRapier();
const { scenario, backgroundOrders } = benchmarkScenario();
const battleId = 'terrain-traffic-200-benchmark';
const battle = new BattleSession(battleId, scenario, createRapierSpatialQueries);
const tickSamples: number[] = [];
const traffic = Object.fromEntries(
  TRAFFIC_GROUP_IDS.map((groupId) => [
    groupId,
    { arrivalTick: undefined as number | undefined, occupiedStreak: 0, maximumOccupiedStreak: 0 },
  ]),
);
let minimumSampledSpacingMeters = minimumSpacing(scenario, battle);
let peakMovingGroups = 0;
let peakMovingTick = 0;
let overlapHeavyLastTick = 0;

function submit(factionId: string, groupId: string, order: CommandOrder) {
  battle.submit(factionId, {
    schemaVersion: 1,
    battleId,
    issuerFactionId: factionId,
    groupId,
    groupRevision: 1,
    commandId: `benchmark-${groupId}`,
    order,
  });
}

for (const { groupId, destinationMeters } of terrainTrafficOrders('double')) {
  submit('reed', groupId, { kind: 'move', destinationMeters });
}
for (const { factionId, groupId, destinationMeters } of backgroundOrders) {
  submit(factionId, groupId, { kind: 'move', destinationMeters });
}

try {
  for (let tick = 1; tick <= FINAL_TICK; tick += 1) {
    const started = performance.now();
    battle.advanceTicks(1);
    tickSamples.push(performance.now() - started);

    const observations = scenario.factionIds.map((factionId) => battle.observe(factionId));
    const groups = observations.flatMap(({ ownGroups }) => ownGroups);
    const moving = groups.filter(({ movement }) => movement?.status === 'moving').length;
    if (moving > peakMovingGroups) {
      peakMovingGroups = moving;
      peakMovingTick = tick;
    }
    if (moving >= 10) overlapHeavyLastTick = tick;
    for (const groupId of TRAFFIC_GROUP_IDS) {
      const movement = groups.find((group) => group.groupId === groupId)!.movement;
      const measurement = traffic[groupId];
      if (movement?.status === 'arrived') measurement.arrivalTick ??= tick;
      if (movement?.status === 'blocked' && movement.reason === 'occupied') {
        measurement.occupiedStreak += 1;
        measurement.maximumOccupiedStreak = Math.max(
          measurement.maximumOccupiedStreak,
          measurement.occupiedStreak,
        );
      } else {
        measurement.occupiedStreak = 0;
      }
    }
    if (tick % 60 === 0) {
      minimumSampledSpacingMeters = Math.min(
        minimumSampledSpacingMeters,
        minimumSpacing(scenario, battle),
      );
    }
  }

  tickSamples.sort((left, right) => left - right);
  const finalGroups = scenario.factionIds.flatMap(
    (factionId) => battle.observe(factionId).ownGroups,
  );
  const trafficGroups = Object.fromEntries(
    TRAFFIC_GROUP_IDS.map((groupId) => [
      groupId,
      {
        arrivalTick: traffic[groupId].arrivalTick,
        maximumOccupiedStreakTicks: traffic[groupId].maximumOccupiedStreak,
        finalMovement: finalGroups.find((group) => group.groupId === groupId)!.movement,
      },
    ]),
  );
  const backgroundArrived = finalGroups.filter(
    ({ groupId, movement }) => groupId.includes('-wing-') && movement?.status === 'arrived',
  ).length;
  const backgroundFinalStatuses = Object.fromEntries(
    finalGroups
      .filter(({ groupId }) => groupId.includes('-wing-'))
      .map(({ groupId, movement }) => [groupId, movement]),
  );
  process.stdout.write(
    `${JSON.stringify(
      {
        scenario: scenario.scenarioId,
        population: Object.fromEntries(
          scenario.factionIds.map((factionId) => [
            factionId,
            scenario.entities.filter((entity) => entity.factionId === factionId).length,
          ]),
        ),
        ticks: FINAL_TICK,
        fullTick: {
          p50Ms: percentile(tickSamples, 0.5),
          p95Ms: percentile(tickSamples, 0.95),
          p99Ms: percentile(tickSamples, 0.99),
          maxMs: tickSamples.at(-1),
        },
        trafficGroups,
        backgroundTravel: {
          groupsArrived: backgroundArrived,
          totalGroups: backgroundOrders.length,
          finalStatuses: backgroundFinalStatuses,
          wingCenterZRangeMeters: [
            -WING_ROWS_METERS[2],
            -WING_ROWS_METERS[0],
            WING_ROWS_METERS[0],
            WING_ROWS_METERS[2],
          ],
        },
        movingOverlapHeavyPhase: {
          peakMovingGroups,
          peakTick: peakMovingTick,
          lastTickWithAtLeastTenMovingGroups: overlapHeavyLastTick,
        },
        spacing: {
          sampleIntervalTicks: 60,
          minimumSampledMeters: minimumSampledSpacingMeters,
          validatedMinimumMeters: MINIMUM_VALIDATED_SPACING_METERS,
          passed: minimumSampledSpacingMeters >= MINIMUM_VALIDATED_SPACING_METERS,
        },
        navigation: battle.terrainDiagnostics(),
      },
      null,
      2,
    )}\n`,
  );
} finally {
  battle.dispose();
}
