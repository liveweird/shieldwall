import { expect, it } from 'vitest';
import type {
  FactionObservation,
  LivingEntity,
  Terrain,
} from '../../packages/contracts/src/index.js';
import { createAiCommanderState, decideAi } from '../../packages/simulation/src/ai.js';
import { animalProfile } from '../../packages/simulation/src/animalProfiles.js';
import { createMountedFordScenario } from '../../packages/simulation/src/mountedFordScenario.js';
import {
  MOUNTED_GROUP_ID,
  MOUNTED_HORSE_ID,
  MOUNTED_RIDER_ID,
  MOUNTED_TARGET,
} from '../../packages/simulation/src/mountedScenario.js';
import { planObservedMountedRoute } from '../../packages/simulation/src/observedMountedPlanning.js';
import { MOUNTED_FORD_CURRENT_RULESET_ID } from '../../packages/simulation/src/rulesets.js';
import { TerrainModel } from '../../packages/simulation/src/terrain.js';

function currentTerrain(speedMetersPerSecond: number): Terrain {
  const source = createMountedFordScenario().terrain!;
  return {
    ...source,
    cells: source.cells.map((cell) =>
      cell.waterSurfaceMeters === undefined
        ? { ...cell }
        : {
            ...cell,
            waterCurrentMetersPerSecond: { x: speedMetersPerSecond, z: 0 },
          },
    ),
  };
}

function observation(terrain: Terrain): FactionObservation {
  const scenario = createMountedFordScenario();
  const rider = structuredClone(
    scenario.entities.find(({ entityId }) => entityId === MOUNTED_RIDER_ID)!,
  );
  const horse = scenario.animals!.find(({ entityId }) => entityId === MOUNTED_HORSE_ID)!;
  rider.positionMeters = { ...horse.positionMeters, y: horse.positionMeters.y + 0.45 };
  const profile = animalProfile(horse.profileId);
  return {
    schemaVersion: 1,
    battleId: 'mounted-current-ai',
    scenarioId: 'mounted-current-ai',
    rulesetId: MOUNTED_FORD_CURRENT_RULESET_ID,
    factionId: 'reed',
    tick: 1,
    tickHz: 30,
    arenaBoundsMeters: scenario.arenaBoundsMeters,
    terrain,
    obstacles: [],
    ownEntities: [rider],
    ownGroups: [
      {
        groupId: MOUNTED_GROUP_ID,
        revision: 1,
        memberIds: [MOUNTED_RIDER_ID],
        activeOrder: { kind: 'hold' },
        movement: { status: 'holding', changedTick: 0 },
        formation: { filesPerRank: 1, facingRadians: Math.PI },
      },
    ],
    animalContacts: [
      {
        entityId: horse.entityId,
        profileId: horse.profileId,
        species: profile.species,
        body: profile.body,
        positionMeters: horse.positionMeters,
        facingRadians: horse.facingRadians,
        activity: 'ridden',
        gait: 'stand',
        speedMetersPerSecond: 0,
        ownHorseCondition: { staminaFraction: 1, fearFraction: 0, injuryFraction: 0 },
        observedTick: 1,
        visibility: 'visible',
      },
    ],
    mounts: [
      {
        riderEntityId: MOUNTED_RIDER_ID,
        horseEntityId: MOUNTED_HORSE_ID,
        phase: 'mounted',
      },
    ],
    enemyContacts: [
      {
        entityId: 'hill-foot-1',
        observedTick: 1,
        visibility: 'visible',
        positionMeters: { x: MOUNTED_TARGET.x, y: 0, z: MOUNTED_TARGET.z },
      },
    ],
    battleOutcome: { status: 'ongoing', timeLimitTick: 1_800 },
  };
}

function planned(observed: FactionObservation) {
  return planObservedMountedRoute(
    observed,
    observed.ownGroups[0],
    observed.ownEntities,
    new TerrainModel(observed.arenaBoundsMeters!, observed.terrain!),
    observed.obstacles ?? [],
    MOUNTED_TARGET,
  );
}

it('plans an observed mounted group across moderate current and around stronger current', () => {
  const moderate = planned(observation(currentTerrain(0.25)));
  expect(moderate.kind).toBe('formation');
  if (moderate.kind !== 'formation') return;
  expect(Math.max(...moderate.paths[0].waypoints.map(({ x }) => Math.abs(x)))).toBeLessThan(3);

  const strongObservation = observation(currentTerrain(0.85));
  const strong = planned(strongObservation);
  expect(strong.kind).toBe('formation');
  if (strong.kind !== 'formation') return;
  expect(Math.min(...strong.paths[0].waypoints.map(({ x }) => x))).toBeLessThan(-7);

  expect(decideAi(strongObservation, createAiCommanderState(), []).commands).toMatchObject([
    { groupId: MOUNTED_GROUP_ID, order: { kind: 'move' } },
  ]);
});

it('holds when current blocks every mounted route and rejects mixed mounted planning', () => {
  const blockedObservation = observation(currentTerrain(0.85));
  blockedObservation.terrain = {
    ...blockedObservation.terrain!,
    heightsMeters: blockedObservation.terrain!.heightsMeters.map(() => -0.76),
    cells: blockedObservation.terrain!.cells.map(() => ({
      surface: 'stone',
      waterSurfaceMeters: 0,
      waterCurrentMetersPerSecond: { x: 0.85, z: 0 },
    })),
  };
  expect(planned(blockedObservation)).toMatchObject({ kind: 'unreachable', reason: 'no-route' });
  const blockedDecision = decideAi(blockedObservation, createAiCommanderState(), []);
  expect(blockedDecision.commands).toEqual([]);
  expect(blockedDecision.decisions).toMatchObject([{ groupId: MOUNTED_GROUP_ID, action: 'hold' }]);

  const lastSeenHorse = observation(currentTerrain(0.25));
  lastSeenHorse.animalContacts![0].visibility = 'last-seen';
  expect(planned(lastSeenHorse)).toMatchObject({
    kind: 'unreachable',
    reason: 'unknown-condition',
  });
  const hiddenConditionDecision = decideAi(lastSeenHorse, createAiCommanderState(), []);
  expect(hiddenConditionDecision.commands).toEqual([]);
  expect(hiddenConditionDecision.decisions).toMatchObject([
    { groupId: MOUNTED_GROUP_ID, action: 'hold' },
  ]);

  const foot: LivingEntity = {
    ...structuredClone(blockedObservation.ownEntities[0]),
    entityId: 'reed-foot',
    capabilities: ['group-movement'],
    positionMeters: { x: 2, y: 0, z: 10 },
  };
  blockedObservation.ownEntities.push(foot);
  blockedObservation.ownGroups[0].memberIds.push(foot.entityId);
  expect(planned(blockedObservation)).toMatchObject({
    kind: 'unreachable',
    reason: 'mixed-mounts',
  });
});
