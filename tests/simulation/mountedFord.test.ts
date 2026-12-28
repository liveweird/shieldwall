import { beforeAll, describe, expect, it } from 'vitest';
import type { CommandOrder, Scenario } from '../../packages/contracts/src/index.js';
import { FixedTickScheduler } from '../../packages/simulation/src/clock.js';
import {
  createMountedFordScenario,
  MOUNTED_FORD_FOOT_GROUP_ID,
  MOUNTED_FORD_TARGET,
  type MountedFordCurrentPreset,
} from '../../packages/simulation/src/mountedFordScenario.js';
import {
  MOUNTED_GROUP_ID,
  MOUNTED_HORSE_ID,
  MOUNTED_RIDER_ID,
} from '../../packages/simulation/src/mountedScenario.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { MOUNTED_FORD_RULESET_ID } from '../../packages/simulation/src/rulesets.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { TerrainModel } from '../../packages/simulation/src/terrain.js';
import { calculateRoutePreview } from '../../src/command/routePreview.js';

const BATTLE_ID = 'mounted-ford-session';
const MOUNT = {
  kind: 'mount',
  riderEntityId: MOUNTED_RIDER_ID,
  horseEntityId: MOUNTED_HORSE_ID,
} as const;
const MOVE_ACROSS = { kind: 'move', destinationMeters: MOUNTED_FORD_TARGET } as const;

beforeAll(initializeRapier);

function battle(scenario: Scenario = createMountedFordScenario()) {
  return new BattleSession(BATTLE_ID, scenario, createRapierSpatialQueries);
}

function submit(session: BattleSession, commandId: string, groupId: string, order: CommandOrder) {
  const group = session
    .observe('reed')
    .ownGroups.find((candidate) => candidate.groupId === groupId)!;
  return session.submit('reed', {
    schemaVersion: 1,
    battleId: BATTLE_ID,
    issuerFactionId: 'reed',
    commandId,
    groupId,
    groupRevision: group.revision,
    order,
  });
}

function rider(session: BattleSession) {
  return session.observe('reed').ownEntities.find(({ entityId }) => entityId === MOUNTED_RIDER_ID)!;
}

function horse(session: BattleSession) {
  return session.exportTrace().finalAnimals!.find(({ entityId }) => entityId === MOUNTED_HORSE_ID)!;
}

function runCrossing(
  rate: 1 | 2 | 4,
  mounted: boolean,
  current: MountedFordCurrentPreset = 'still',
) {
  const scenario = createMountedFordScenario(current);
  const terrain = new TerrainModel(scenario.arenaBoundsMeters, scenario.terrain!);
  const session = battle(scenario);
  const clock = new FixedTickScheduler(0, 0);
  let minimumCrossingX = Number.POSITIVE_INFINITY;
  let deepestWaterMeters = 0;
  let arrivedTick: number | undefined;
  let mountedMoveIssued = false;
  try {
    if (mounted) expect(submit(session, 'mount', MOUNTED_GROUP_ID, MOUNT).status).toBe('accepted');
    else
      expect(submit(session, 'move-on-foot', MOUNTED_GROUP_ID, MOVE_ACROSS).status).toBe(
        'accepted',
      );

    expect(session.advanceTicks(clock.pulse(150).steps)).toEqual([]);
    expect(session.tick).toBe(0);
    clock.setRate(rate, 150);
    for (let now = 155; session.tick < 900; now += 5) {
      const { steps } = clock.pulse(now);
      if (steps === 0) continue;
      session.advanceTicks(steps);
      if (mounted && !mountedMoveIssued && session.tick >= 30) {
        expect(session.tick).toBe(30);
        expect(submit(session, 'move-mounted', MOUNTED_GROUP_ID, MOVE_ACROSS).status).toBe(
          'accepted',
        );
        mountedMoveIssued = true;
      }
      const observation = session.observe('reed');
      if (
        arrivedTick === undefined &&
        observation.ownGroups.find(({ groupId }) => groupId === MOUNTED_GROUP_ID)?.movement
          ?.status === 'arrived'
      )
        arrivedTick = session.tick;
      const position = mounted
        ? observation.animalContacts!.find(({ entityId }) => entityId === MOUNTED_HORSE_ID)!
            .positionMeters
        : observation.ownEntities.find(({ entityId }) => entityId === MOUNTED_RIDER_ID)!
            .positionMeters;
      const sample = terrain.sample(position)!;
      if (sample.waterDepthMeters > 0) {
        minimumCrossingX = Math.min(minimumCrossingX, position.x);
        deepestWaterMeters = Math.max(deepestWaterMeters, sample.waterDepthMeters);
      }
    }
    expect(mountedMoveIssued).toBe(mounted);
    const observation = session.observe('reed');
    const position = mounted
      ? observation.animalContacts!.find(({ entityId }) => entityId === MOUNTED_HORSE_ID)!
          .positionMeters
      : observation.ownEntities.find(({ entityId }) => entityId === MOUNTED_RIDER_ID)!
          .positionMeters;
    return {
      trace: session.exportTrace(),
      position,
      minimumCrossingX,
      deepestWaterMeters,
      arrivedTick,
    };
  } finally {
    session.dispose();
  }
}

describe('L01 mounted ford traversal', () => {
  it(
    'takes the same rider around deep water on foot and across the mounted shelf at every rate',
    { timeout: 20_000 },
    () => {
      for (const mounted of [false, true]) {
        const normal = runCrossing(1, mounted);
        expect(normal.position.z).toBeLessThan(-8);
        expect(normal.deepestWaterMeters).toBeGreaterThan(0.25);
        if (mounted) {
          expect(Math.abs(normal.minimumCrossingX)).toBeLessThan(3);
          expect(normal.deepestWaterMeters).toBeGreaterThan(0.7);
        } else {
          expect(normal.minimumCrossingX).toBeLessThan(-7);
          expect(normal.deepestWaterMeters).toBeLessThanOrEqual(0.65 + 1e-8);
        }
        expect(runCrossing(2, mounted).trace).toEqual(normal.trace);
        expect(runCrossing(4, mounted).trace).toEqual(normal.trace);
        const replayed = replayTrace(normal.trace, createRapierSpatialQueries);
        try {
          expect(replayed.exportTrace()).toEqual(normal.trace);
        } finally {
          replayed.dispose();
        }
      }
    },
  );

  it(
    'takes the shelf in moderate flow and detours in strong flow at every rate',
    { timeout: 20_000 },
    () => {
      const still = runCrossing(1, true);
      const moderate = runCrossing(1, true, 'moderate');
      const strong = runCrossing(1, true, 'strong');
      expect(moderate.minimumCrossingX).toBeGreaterThan(-3);
      expect(moderate.arrivedTick).toBeGreaterThan(still.arrivedTick!);
      expect(strong.minimumCrossingX).toBeLessThan(-5);
      expect(strong.arrivedTick).toBeGreaterThan(moderate.arrivedTick!);

      for (const [current, normal] of [
        ['moderate', moderate],
        ['strong', strong],
      ] as const) {
        const onFoot = runCrossing(1, false, current);
        expect(onFoot.minimumCrossingX).toBeLessThan(-7);
        expect(onFoot.position.z).toBeLessThan(-8);
        expect(runCrossing(2, true, current).trace).toEqual(normal.trace);
        expect(runCrossing(4, true, current).trace).toEqual(normal.trace);
        const replayed = replayTrace(normal.trace, createRapierSpatialQueries);
        try {
          expect(replayed.exportTrace()).toEqual(normal.trace);
        } finally {
          replayed.dispose();
        }
      }
    },
  );

  it('rejects authored current under the published still-water ruleset', () => {
    expect(() =>
      battle({ ...createMountedFordScenario('moderate'), rulesetId: MOUNTED_FORD_RULESET_ID }),
    ).toThrow('Authored water current requires the current-aware mounted ford ruleset.');
  });

  it('grounds an incapacitated rider who falls from the moderate-current shelf', () => {
    const scenario = createMountedFordScenario('moderate');
    const condition = scenario.entities.find(
      ({ entityId }) => entityId === MOUNTED_RIDER_ID,
    )!.condition!;
    condition.bloodLossFraction = 0.41753;
    condition.wounds = [
      { woundId: 'old-wound', kind: 'puncture', region: 'left-arm', severity: 0.1 },
    ];
    const terrain = new TerrainModel(scenario.arenaBoundsMeters, scenario.terrain!);
    const session = battle(scenario);
    try {
      expect(submit(session, 'mount', MOUNTED_GROUP_ID, MOUNT).status).toBe('accepted');
      session.advanceTicks(30);
      expect(
        submit(session, 'move-to-shelf', MOUNTED_GROUP_ID, {
          kind: 'move',
          destinationMeters: { x: 0, z: 0 },
        }).status,
      ).toBe('accepted');
      session.advanceTicks(300);
      expect(horse(session).positionMeters.z).toBeCloseTo(0, 1);
      expect(session.observe('reed').mounts).toMatchObject([{ phase: 'mounted' }]);

      session.advanceTicks(75);
      const landed = rider(session);
      expect(landed.condition?.incapacitated).toBe(true);
      expect(session.observe('reed').mounts).toEqual([]);
      expect(landed.positionMeters.y).toEqual(terrain.sample(landed.positionMeters)?.heightMeters);
      expect(terrain.sample(landed.positionMeters)?.waterDepthMeters).toBeGreaterThan(0.65);
    } finally {
      session.dispose();
    }
  });

  it('allows the mounted shelf and rejects deeper water or dismounting midstream', () => {
    const session = battle();
    try {
      const onFoot = session.observe('reed');
      expect(calculateRoutePreview(onFoot, MOUNTED_GROUP_ID, { x: 0, z: 0 })).toMatchObject({
        kind: 'unreachable',
      });
      expect(calculateRoutePreview(onFoot, MOUNTED_GROUP_ID, { x: 10, z: 0 })).toMatchObject({
        kind: 'unreachable',
      });
      const footBankRoute = calculateRoutePreview(onFoot, MOUNTED_GROUP_ID, MOUNTED_FORD_TARGET)!;
      expect(footBankRoute.kind).toBe('formation');
      expect(Math.min(...footBankRoute.points.map(({ x }) => x))).toBeLessThan(-7);

      expect(submit(session, 'mount', MOUNTED_GROUP_ID, MOUNT).status).toBe('accepted');
      session.advanceTicks(30);
      expect(session.observe('reed').mounts).toMatchObject([{ phase: 'mounted' }]);
      const mounted = session.observe('reed');
      expect(calculateRoutePreview(mounted, MOUNTED_GROUP_ID, { x: 0, z: 0 })).toMatchObject({
        kind: 'formation',
      });
      expect(calculateRoutePreview(mounted, MOUNTED_GROUP_ID, { x: 10, z: 0 })).toMatchObject({
        kind: 'unreachable',
      });
      const mountedBankRoute = calculateRoutePreview(
        mounted,
        MOUNTED_GROUP_ID,
        MOUNTED_FORD_TARGET,
      )!;
      expect(mountedBankRoute.kind).toBe('formation');
      expect(Math.max(...mountedBankRoute.points.map(({ x }) => Math.abs(x)))).toBeLessThan(3);
      expect(
        submit(session, 'deep-channel', MOUNTED_GROUP_ID, {
          kind: 'move',
          destinationMeters: { x: 10, z: 0 },
        }),
      ).toMatchObject({ status: 'rejected', reason: 'impassable-terrain' });
      expect(
        submit(session, 'shelf', MOUNTED_GROUP_ID, {
          kind: 'move',
          destinationMeters: { x: 0, z: 0 },
        }),
      ).toMatchObject({ status: 'accepted' });
      session.advanceTicks(450);
      expect(horse(session).positionMeters.z).toBeCloseTo(0, 1);
      expect(
        submit(session, 'dismount-on-shelf', MOUNTED_GROUP_ID, {
          kind: 'dismount',
          riderEntityId: MOUNTED_RIDER_ID,
        }),
      ).toMatchObject({ status: 'rejected', reason: 'mount-unavailable' });
      expect(session.observe('reed').mounts).toMatchObject([{ phase: 'mounted' }]);
    } finally {
      session.dispose();
    }
  });

  it.each(['still', 'moderate'] as const)(
    'blocks a mixed group until the player splits its mounted and foot members (%s)',
    (current) => {
      const scenario = createMountedFordScenario(current);
      const footGroup = scenario.groups.find(
        ({ groupId }) => groupId === MOUNTED_FORD_FOOT_GROUP_ID,
      )!;
      const footId = footGroup.memberIds[0];
      scenario.groups = scenario.groups.filter(
        ({ groupId }) => groupId !== MOUNTED_FORD_FOOT_GROUP_ID,
      );
      scenario.groups.find(({ groupId }) => groupId === MOUNTED_GROUP_ID)!.memberIds.push(footId);
      const session = battle(scenario);
      try {
        expect(submit(session, 'mount', MOUNTED_GROUP_ID, MOUNT).status).toBe('accepted');
        session.advanceTicks(30);
        const before = {
          rider: { ...rider(session).positionMeters },
          horse: { ...horse(session).positionMeters },
          foot: {
            ...session.observe('reed').ownEntities.find(({ entityId }) => entityId === footId)!
              .positionMeters,
          },
        };
        expect(submit(session, 'mixed-move', MOUNTED_GROUP_ID, MOVE_ACROSS).status).toBe(
          'accepted',
        );
        session.advanceTicks(30);
        expect(
          session.observe('reed').ownGroups.find(({ groupId }) => groupId === MOUNTED_GROUP_ID)
            ?.movement,
        ).toMatchObject({ status: 'blocked', reason: 'no-route' });
        expect(rider(session).positionMeters).toEqual(before.rider);
        expect(horse(session).positionMeters).toEqual(before.horse);
        expect(
          session.observe('reed').ownEntities.find(({ entityId }) => entityId === footId)
            ?.positionMeters,
        ).toEqual(before.foot);

        const prefix = session.observe('reed').groupCreationPrefix!;
        const splitGroupId = `${prefix}ford-foot`;
        expect(
          submit(session, 'split-foot', MOUNTED_GROUP_ID, {
            kind: 'split',
            memberIds: [footId],
            newGroupId: splitGroupId,
          }).status,
        ).toBe('accepted');
        session.advanceTicks(1);
        expect(submit(session, 'mounted-after-split', MOUNTED_GROUP_ID, MOVE_ACROSS).status).toBe(
          'accepted',
        );
        expect(
          submit(session, 'foot-after-split', splitGroupId, {
            kind: 'move',
            destinationMeters: { x: -2, z: MOUNTED_FORD_TARGET.z },
          }).status,
        ).toBe('accepted');
        session.advanceTicks(900);
        expect(horse(session).positionMeters.z).toBeLessThan(-8);
        expect(
          session.observe('reed').ownEntities.find(({ entityId }) => entityId === footId)!
            .positionMeters.z,
        ).toBeLessThan(-8);
      } finally {
        session.dispose();
      }
    },
  );
});
