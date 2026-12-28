import { describe, expect, it } from 'vitest';
import type { LivingEntity, SkirmishSpec } from '../../packages/contracts/src/index.js';
import { SkirmishOutcome } from '../../packages/simulation/src/battleOutcome.js';
import { createFerryContestedScenario } from '../../packages/simulation/src/ferryContestedScenario.js';
import { FerrySystem, type FerryGroupInput } from '../../packages/simulation/src/ferries.js';
import {
  FERRY_RELIEF_GROUP_ID,
  FERRY_RELIEF_ID,
} from '../../packages/simulation/src/ferryRescueScenario.js';
import { FERRY_CREW_ID, FERRY_ID } from '../../packages/simulation/src/ferryScenario.js';
import { TerrainModel } from '../../packages/simulation/src/terrain.js';

const spec: SkirmishSpec = {
  aiFactionIds: [],
  timeLimitTicks: 30,
  breakGraceTicks: 3,
  breakSteadyFraction: 0,
};

function warrior(entityId: string, factionId: string): LivingEntity {
  return {
    entityId,
    factionId,
    speciesId: 'human',
    capabilities: ['group-movement'],
    positionMeters: { x: 0, y: 0, z: 0 },
    facingRadians: 0,
    moraleState: {
      status: 'steady',
      changedTick: 0,
      leaderInfluence: 0,
      support: 0,
    },
    condition: {
      stamina: 1,
      wounds: [],
      morale: 0.8,
      bloodLossFraction: 0,
      incapacitated: false,
    },
  };
}

describe('L02 contested crossing battle availability', () => {
  it('counts an embarked survivor as conscious while resolving shore absence through break', () => {
    const afloat = warrior('reed-afloat', 'reed');
    const hill = warrior('hill-shore', 'hill');
    const tracker = new SkirmishOutcome(
      ['reed', 'hill'],
      spec,
      [afloat, hill],
      (entity) => entity.entityId !== afloat.entityId,
    );

    expect(tracker.advance(1, [afloat, hill]).status).toBe('ongoing');
    expect(tracker.advance(2, [afloat, hill]).status).toBe('ongoing');
    expect(tracker.advance(3, [afloat, hill])).toMatchObject({
      status: 'victory',
      winnerFactionId: 'hill',
      reason: 'opponent-broken',
    });
  });

  it('still resolves immediate incapacity when the embarked survivor becomes incapacitated', () => {
    const afloat = warrior('reed-afloat', 'reed');
    const hill = warrior('hill-shore', 'hill');
    afloat.condition!.incapacitated = true;

    expect(
      new SkirmishOutcome(
        ['reed', 'hill'],
        spec,
        [afloat, hill],
        (entity) => entity.entityId !== afloat.entityId,
      ).advance(1, [afloat, hill]),
    ).toMatchObject({
      status: 'victory',
      winnerFactionId: 'hill',
      reason: 'opponent-incapacitated',
    });
  });

  it('resets break grace when the crew lands on its expiry tick', () => {
    const reed = warrior('reed-landing', 'reed');
    const hill = warrior('hill-shore', 'hill');
    let aboard = true;
    const tracker = new SkirmishOutcome(
      ['reed', 'hill'],
      spec,
      [reed, hill],
      (entity) => entity.entityId !== reed.entityId || !aboard,
    );

    expect(tracker.advance(1, [reed, hill]).status).toBe('ongoing');
    expect(tracker.advance(2, [reed, hill]).status).toBe('ongoing');
    aboard = false;
    expect(tracker.advance(3, [reed, hill]).status).toBe('ongoing');
    aboard = true;
    expect(tracker.advance(4, [reed, hill]).status).toBe('ongoing');
    expect(tracker.advance(5, [reed, hill]).status).toBe('ongoing');
    expect(tracker.advance(6, [reed, hill])).toMatchObject({
      status: 'victory',
      winnerFactionId: 'hill',
      reason: 'opponent-broken',
    });
  });

  it.each(['approach', 'transfer', 'return'] as const)(
    'cancels the active %s step when the relief operator loses authority',
    (step) => {
      const { ferries, entities, groups, advanceUntil } = preparedFerries();
      const relief = () => ferries.states.find(({ vesselId }) => vesselId === FERRY_RELIEF_ID)!;
      const source = () => ferries.states.find(({ vesselId }) => vesselId === FERRY_ID)!;

      ferries.execute(
        'approach-ferry-rescue',
        FERRY_RELIEF_ID,
        groups.get(FERRY_RELIEF_GROUP_ID)!,
        undefined,
        100,
      );
      if (step === 'approach') {
        groups.set(FERRY_RELIEF_GROUP_ID, {
          ...groups.get(FERRY_RELIEF_GROUP_ID)!,
          canOperate: false,
        });
        const progress = ferries.advance(101, advanceInputs(entities, groups));
        expect(progress.cancelledVesselIds).toEqual([FERRY_RELIEF_ID]);
        expect(relief()).toMatchObject({ phase: 'blocked', speedMetersPerSecond: 0 });
        expect(relief().destinationLandingId).toBeUndefined();
        return;
      }

      advanceUntil(160, () => relief().phase === 'alongside');
      ferries.execute(
        'transfer-ferry-rescue',
        FERRY_ID,
        groups.get(FERRY_CREW_ID)!,
        undefined,
        161,
        FERRY_RELIEF_ID,
      );
      if (step === 'transfer') {
        groups.set(FERRY_RELIEF_GROUP_ID, {
          ...groups.get(FERRY_RELIEF_GROUP_ID)!,
          canOperate: false,
        });
        const progress = ferries.advance(162, advanceInputs(entities, groups));
        expect(progress.cancelledVesselIds).toEqual([FERRY_ID]);
        expect(source().manifest?.groupId).toBe(FERRY_CREW_ID);
        expect(relief().rescuedManifest).toBeUndefined();
        return;
      }

      advanceUntil(210, () => relief().rescuedManifest !== undefined);
      ferries.execute(
        'return-ferry-rescue',
        FERRY_RELIEF_ID,
        groups.get(FERRY_RELIEF_GROUP_ID)!,
        undefined,
        211,
      );
      groups.set(FERRY_RELIEF_GROUP_ID, {
        ...groups.get(FERRY_RELIEF_GROUP_ID)!,
        canOperate: false,
      });
      const progress = ferries.advance(212, advanceInputs(entities, groups));
      expect(progress.cancelledVesselIds).toEqual([FERRY_RELIEF_ID]);
      expect(relief()).toMatchObject({
        phase: 'blocked',
        speedMetersPerSecond: 0,
        rescuedManifest: { groupId: FERRY_CREW_ID },
      });
      expect(relief().destinationLandingId).toBeUndefined();
    },
  );
});

function advanceInputs(
  entities: ReadonlyMap<string, LivingEntity>,
  groups: ReadonlyMap<string, FerryGroupInput>,
) {
  return {
    entities,
    group: (groupId: string) => groups.get(groupId),
    cargoMassKilograms: () => 0,
    cargoBlocksTransfer: () => false,
    cargoBlocksHull: () => false,
  };
}

function preparedFerries() {
  const scenario = createFerryContestedScenario('disabled');
  const entities = new Map(scenario.entities.map((entity) => [entity.entityId, entity]));
  const transport = scenario.waterTransport!;
  const ferries = new FerrySystem(
    transport,
    new TerrainModel(scenario.arenaBoundsMeters, scenario.terrain!),
    scenario.arenaBoundsMeters,
    scenario.obstacles ?? [],
    true,
  );
  const groups = new Map<string, FerryGroupInput>();
  for (const groupId of [FERRY_CREW_ID, FERRY_RELIEF_GROUP_ID]) {
    const group = scenario.groups.find((candidate) => candidate.groupId === groupId)!;
    groups.set(groupId, {
      groupId,
      groupRevision: 1,
      factionId: group.factionId,
      memberIds: group.memberIds,
      passengerMassKilograms: group.memberIds.length * 50,
      hasConsciousMember: true,
      canOperate: true,
    });
    const vesselId = groupId === FERRY_CREW_ID ? FERRY_ID : FERRY_RELIEF_ID;
    const vessel = transport.vessels.find((candidate) => candidate.vesselId === vesselId)!;
    const landing = transport.landings.find(
      (candidate) => candidate.landingId === vessel.landingId,
    )!;
    group.memberIds.forEach((entityId, index) => {
      entities.get(entityId)!.positionMeters = { ...landing.shoreSlotsMeters[index] };
    });
    ferries.execute('board-ferry', vesselId, groups.get(groupId)!, undefined, 0);
  }

  let tick = 0;
  const inputs = () => advanceInputs(entities, groups);
  while (tick < 30) ferries.advance((tick += 1), inputs());
  ferries.execute('cross-ferry', FERRY_ID, groups.get(FERRY_CREW_ID)!, 'north-landing', tick);
  while (ferries.states.find(({ vesselId }) => vesselId === FERRY_ID)!.status !== 'disabled') {
    ferries.advanceRescueLoss((tick += 1));
    ferries.advance(tick, inputs());
  }
  const advanceUntil = (limit: number, done: () => boolean) => {
    while (!done() && tick < limit) ferries.advance((tick += 1), inputs());
    expect(done()).toBe(true);
  };
  return { ferries, entities, groups, advanceUntil };
}
