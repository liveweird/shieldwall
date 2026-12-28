import { performance } from 'node:perf_hooks';
import type { Scenario } from '../../packages/contracts/src/index.js';
import { createFreeAnimalScenario } from '../../packages/simulation/src/animalScenario.js';
import { createDromedaryScenario } from '../../packages/simulation/src/dromedaryScenario.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { BattleSession } from '../../packages/simulation/src/session.js';

const populations = [24, 80, 200];
const measuredTicks = 240;
const includesDromedaries = process.argv[2] === '--dromedary';

function populatedYard(population: number): Scenario {
  const scenario = includesDromedaries ? createDromedaryScenario() : createFreeAnimalScenario();
  const profiles = includesDromedaries
    ? ([
        { profileId: 'horse-v1', roamGait: 'trot' },
        { profileId: 'dog-v1', roamGait: 'walk' },
        { profileId: 'dromedary-v1', roamGait: 'pace' },
      ] as const)
    : ([
        { profileId: 'horse-v1', roamGait: 'trot' },
        { profileId: 'dog-v1', roamGait: 'walk' },
      ] as const);
  const animals = Math.floor(population / 5);
  const warriorsPerFaction = (population - animals) / 2;
  const cellsX = 36;
  const cellsZ = 32;
  const entities = scenario.entities.flatMap((template, factionIndex) =>
    Array.from({ length: warriorsPerFaction }, (_, index) => ({
      ...structuredClone(template),
      entityId: `${template.factionId}-yard-${index}`,
      positionMeters: {
        x: ((index % 10) - 4.5) * 5,
        y: 0,
        z: (factionIndex === 0 ? -1 : 1) * (12 + Math.floor(index / 10) * 1.5),
      },
    })),
  );
  return {
    ...scenario,
    scenarioId: `free-animals-${population}-actors`,
    arenaBoundsMeters: { minX: -36, maxX: 36, minZ: -32, maxZ: 32 },
    terrain: {
      cellsX,
      cellsZ,
      heightsMeters: Array((cellsX + 1) * (cellsZ + 1)).fill(0),
      cells: Array.from({ length: cellsX * cellsZ }, () => ({ surface: 'grass' })),
    },
    obstacles: [],
    fire: { patches: [{ ...scenario.fire!.patches[0], positionMeters: { x: 31, z: 17 } }] },
    entities,
    groups: scenario.groups.map((group) => ({
      ...group,
      memberIds: entities
        .filter(({ factionId }) => factionId === group.factionId)
        .map(({ entityId }) => entityId),
    })),
    animals: Array.from({ length: animals }, (_, index) => {
      const x = ((index % 8) - 3.5) * 7;
      const z = (Math.floor(index / 8) - 2) * 4;
      return {
        entityId: `yard-animal-${index}`,
        ...profiles[index % profiles.length],
        positionMeters: { x, y: 0, z },
        facingRadians: Math.PI / 2,
        roamWaypointsMeters: [
          { x: x + 1.4, z },
          { x: x - 1.4, z },
        ],
      };
    }),
  };
}

function p95(samples: number[]): number {
  const sorted = samples.sort((left, right) => left - right);
  return Number(sorted[Math.ceil(sorted.length * 0.95) - 1].toFixed(3));
}

await initializeRapier();
const results = [];
for (const population of populations) {
  const scenario = populatedYard(population);
  const session = new BattleSession(scenario.scenarioId, scenario, createRapierSpatialQueries);
  const tickSamples: number[] = [];
  const observationSamples: number[] = [];
  try {
    session.advanceTicks(60);
    for (let tick = 0; tick < measuredTicks; tick += 1) {
      const beforeTick = performance.now();
      session.advanceTicks(1);
      const beforeObservation = performance.now();
      session.observe('reed');
      tickSamples.push(beforeObservation - beforeTick);
      observationSamples.push(performance.now() - beforeObservation);
    }
    const observation = session.observe('reed');
    const finalAnimals = session.exportTrace().finalAnimals!;
    const starts = new Map(
      scenario.animals!.map(({ entityId, positionMeters }) => [entityId, positionMeters]),
    );
    results.push({
      population,
      animals: finalAnimals.length,
      ...(includesDromedaries
        ? {
            dromedaries: finalAnimals.filter(({ profileId }) => profileId === 'dromedary-v1')
              .length,
          }
        : {}),
      movedAnimals: finalAnimals.filter(({ entityId, positionMeters }) => {
        const start = starts.get(entityId)!;
        return positionMeters.x !== start.x || positionMeters.z !== start.z;
      }).length,
      finalTick: session.tick,
      animalContacts: observation.animalContacts!.length,
      observationBytes: Buffer.byteLength(JSON.stringify(observation)),
      tickP95Ms: p95(tickSamples),
      observationP95Ms: p95(observationSamples),
      terrain: session.terrainDiagnostics(),
    });
  } finally {
    session.dispose();
  }
}
console.log(JSON.stringify({ architecture: process.arch, measuredTicks, results }, null, 2));
