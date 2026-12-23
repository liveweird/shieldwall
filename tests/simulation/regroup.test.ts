import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  ContractError,
  parseFactionObservation,
  type Command,
  type CommandOrder,
  type Scenario,
} from '../../packages/contracts/src/index.js';
import { FixedTickScheduler } from '../../packages/simulation/src/clock.js';
import { createChokepointScenario } from '../../packages/simulation/src/demoScenario.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import {
  ADAPTIVE_MOVEMENT_RULESET_ID,
  DYNAMIC_GROUPS_RULESET_ID,
  LEGACY_RULESET_ID,
  MOVEMENT_RULESET_ID,
  BattleSession,
} from '../../packages/simulation/src/session.js';

const BATTLE_ID = 'regroup-battle';
const BLUE_MEMBERS = Array.from({ length: 8 }, (_, index) => `blue-${index}`);

function fixture(rulesetId = DYNAMIC_GROUPS_RULESET_ID): Scenario {
  return {
    schemaVersion: 1,
    scenarioId: 'regroup-fixture',
    rulesetId,
    seed: 10,
    tickHz: 30,
    arenaBoundsMeters: { minX: -20, maxX: 20, minZ: -20, maxZ: 20 },
    factionIds: ['blue', 'red'],
    entities: [
      ...BLUE_MEMBERS.map((entityId, index) => ({
        entityId,
        factionId: 'blue',
        speciesId: 'human',
        capabilities: ['group-movement' as const],
        positionMeters: { x: -7 + index * 2, y: 0, z: 8 },
        facingRadians: Math.PI,
      })),
      ...['red-0', 'red-1'].map((entityId, index) => ({
        entityId,
        factionId: 'red',
        speciesId: 'human',
        capabilities: ['group-movement' as const],
        positionMeters: { x: -2 + index * 4, y: 0, z: -10 },
        facingRadians: 0,
      })),
    ],
    groups: [
      { groupId: 'line', factionId: 'blue', memberIds: BLUE_MEMBERS.slice(0, 4) },
      { groupId: 'reserve', factionId: 'blue', memberIds: BLUE_MEMBERS.slice(4, 6) },
      { groupId: 'flank', factionId: 'blue', memberIds: BLUE_MEMBERS.slice(6, 8) },
      { groupId: 'enemy', factionId: 'red', memberIds: ['red-0', 'red-1'] },
    ],
    contactPolicy: 'all-visible-sandbox',
  };
}

function command(
  commandId: string,
  groupId: string,
  groupRevision: number,
  order: CommandOrder,
): Command {
  return {
    schemaVersion: 1,
    battleId: BATTLE_ID,
    commandId,
    issuerFactionId: 'blue',
    groupId,
    groupRevision,
    order,
  };
}

function split(
  commandId: string,
  groupId: string,
  groupRevision: number,
  memberIds: string[],
  newGroupId: string,
): Command {
  return command(commandId, groupId, groupRevision, { kind: 'split', memberIds, newGroupId });
}

function merge(
  commandId: string,
  groupId: string,
  groupRevision: number,
  sourceGroupId: string,
  sourceGroupRevision: number,
): Command {
  return command(commandId, groupId, groupRevision, {
    kind: 'merge',
    sourceGroupId,
    sourceGroupRevision,
  });
}

function group(session: BattleSession, groupId: string) {
  const found = session
    .observe('blue')
    .ownGroups.find((candidate) => candidate.groupId === groupId);
  if (!found) throw new Error(`Missing observed group ${groupId}.`);
  return found;
}

function expectPartition(session: BattleSession): void {
  const memberIds = session
    .observe('blue')
    .ownGroups.flatMap((observedGroup) => observedGroup.memberIds);
  expect(new Set(memberIds).size).toBe(BLUE_MEMBERS.length);
  expect([...memberIds].sort()).toEqual([...BLUE_MEMBERS].sort());
  expect(
    session.observe('blue').ownGroups.every((observedGroup) => observedGroup.memberIds.length > 0),
  ).toBe(true);
}

describe('dynamic group regrouping', () => {
  it('advertises faction namespaces and rejects reserved initial group IDs', () => {
    const session = new BattleSession(BATTLE_ID, fixture());
    expect(parseFactionObservation(session.observe('blue')).groupCreationPrefix).toBe(
      'detachment-0-',
    );
    expect(parseFactionObservation(session.observe('red')).groupCreationPrefix).toBe(
      'detachment-1-',
    );

    const reserved = fixture();
    reserved.groups[0].groupId = 'detachment-0-preallocated';
    expect(() => new BattleSession(BATTLE_ID, reserved)).toThrow(ContractError);
    reserved.groups[0].groupId = 'detachment-1-enemy-looking';
    expect(() => new BattleSession(BATTLE_ID, reserved)).toThrow(ContractError);
  });

  it('splits a proper subset in original order without moving entities and is idempotent', () => {
    const session = new BattleSession(BATTLE_ID, fixture());
    const before = session.observe('blue').ownEntities;
    const splitCommand = split(
      'split-line',
      'line',
      1,
      ['blue-3', 'blue-1'],
      'detachment-0-screen',
    );

    const accepted = session.submit('blue', splitCommand);
    expect(accepted).toMatchObject({ status: 'accepted', executeTick: 1 });
    expect(session.submit('blue', splitCommand)).toEqual(accepted);
    expect(session.advanceTicks(1)).toEqual([
      expect.objectContaining({ commandId: 'split-line', status: 'executed', executeTick: 1 }),
    ]);
    expect(group(session, 'line')).toMatchObject({
      revision: 2,
      memberIds: ['blue-0', 'blue-2'],
      activeOrder: { kind: 'hold' },
      movement: { status: 'holding', changedTick: 1, commandId: 'split-line' },
    });
    expect(group(session, 'detachment-0-screen')).toMatchObject({
      revision: 1,
      memberIds: ['blue-1', 'blue-3'],
      activeOrder: { kind: 'hold' },
      movement: { status: 'holding', changedTick: 1, commandId: 'split-line' },
    });
    expect(session.observe('blue').ownEntities).toEqual(before);

    expect(session.submit('blue', splitCommand)).toMatchObject({ status: 'executed' });
    expect(session.observe('blue').ownGroups).toHaveLength(4);
    expectPartition(session);
  });

  it('does not disclose foreign IDs or members and rejects stale primary and source revisions', () => {
    const session = new BattleSession(BATTLE_ID, fixture());
    const unavailableIds = [
      'detachment-1-wrong-prefix',
      'enemy',
      'detachment-1-nonexistent',
      'detachment-0-',
    ];
    for (const [index, newGroupId] of unavailableIds.entries()) {
      expect(
        session.submit('blue', split(`namespace-${index}`, 'line', 1, ['blue-0'], newGroupId)),
      ).toMatchObject({ status: 'rejected', reason: 'group-id-unavailable' });
    }

    for (const [index, memberId] of ['missing-member', 'red-0'].entries()) {
      expect(
        session.submit(
          'blue',
          split(`member-${index}`, 'line', 1, [memberId], `detachment-0-member-${index}`),
        ),
      ).toMatchObject({ status: 'rejected', reason: 'invalid-membership' });
    }
    for (const [index, sourceGroupId] of ['missing-group', 'enemy'].entries()) {
      expect(
        session.submit('blue', merge(`source-${index}`, 'line', 1, sourceGroupId, 1)),
      ).toMatchObject({ status: 'rejected', reason: 'recipient-unavailable' });
    }
    expect(
      session.submit('blue', split('stale-primary', 'line', 2, ['blue-0'], 'detachment-0-stale')),
    ).toMatchObject({ status: 'rejected', reason: 'stale-group' });
    expect(session.submit('blue', merge('stale-source', 'line', 1, 'reserve', 2))).toMatchObject({
      status: 'rejected',
      reason: 'stale-group',
    });
  });

  it('tombstones a removed detachment ID so it can never be reused', () => {
    const session = new BattleSession(BATTLE_ID, fixture());
    session.submit('blue', split('detach', 'line', 1, ['blue-0'], 'detachment-0-tombstone'));
    session.advanceTicks(1);
    session.submit('blue', merge('reattach', 'line', 2, 'detachment-0-tombstone', 1));
    session.advanceTicks(1);

    expect(group(session, 'line')).toMatchObject({
      revision: 3,
      memberIds: ['blue-1', 'blue-2', 'blue-3', 'blue-0'],
    });
    expect(session.observe('blue').ownGroups.map(({ groupId }) => groupId)).not.toContain(
      'detachment-0-tombstone',
    );
    expect(
      session.submit('blue', split('reuse', 'line', 3, ['blue-0'], 'detachment-0-tombstone')),
    ).toMatchObject({ status: 'rejected', reason: 'group-id-unavailable' });
    expect(
      session.submit(
        'blue',
        command('address-removed', 'detachment-0-tombstone', 1, { kind: 'hold' }),
      ),
    ).toMatchObject({ status: 'rejected', reason: 'recipient-unavailable' });
  });

  it('keeps pending and active movement when a regroup order is rejected', () => {
    const session = new BattleSession(BATTLE_ID, fixture());
    session.submit(
      'blue',
      command('move-line', 'line', 1, {
        kind: 'move',
        destinationMeters: { x: -4, z: 0 },
      }),
    );
    expect(
      session.submit(
        'blue',
        split('invalid-full-split', 'line', 1, BLUE_MEMBERS.slice(0, 4), 'detachment-0-all'),
      ),
    ).toMatchObject({ status: 'rejected', reason: 'invalid-membership' });
    expect(session.advanceTicks(1)).toEqual([
      expect.objectContaining({ commandId: 'move-line', status: 'executed' }),
    ]);

    session.advanceTicks(10);
    const moving = session.observe('blue').ownEntities;
    expect(group(session, 'line').movement?.status).toBe('moving');
    expect(
      session.submit(
        'blue',
        split('invalid-namespace', 'line', 1, ['blue-0'], 'detachment-1-nope'),
      ),
    ).toMatchObject({ status: 'rejected', reason: 'group-id-unavailable' });
    session.advanceTicks(5);
    expect(session.observe('blue').ownEntities).not.toEqual(moving);
    expect(group(session, 'line')).toMatchObject({
      revision: 1,
      activeOrder: { kind: 'move' },
      movement: { status: 'moving', commandId: 'move-line' },
    });
  });

  it('splits during single-file passage from actual state and leaves both groups holding', () => {
    const scenario = createChokepointScenario();
    scenario.rulesetId = DYNAMIC_GROUPS_RULESET_ID;
    const session = new BattleSession(BATTLE_ID, scenario);
    session.submit('reed', {
      ...command('enter-passage', 'reed-line', 1, {
        kind: 'move',
        destinationMeters: { x: -7, z: -6 },
      }),
      issuerFactionId: 'reed',
    });
    session.advanceTicks(90);
    expect(session.observe('reed').ownGroups[0].movement?.phase).toBeDefined();
    const before = session.observe('reed').ownEntities;

    session.submit('reed', {
      ...split('passage-split', 'reed-line', 1, ['reed-2', 'reed-5'], 'detachment-0-passage'),
      issuerFactionId: 'reed',
    });
    session.advanceTicks(1);

    expect(session.observe('reed').ownEntities).toEqual(before);
    expect(session.observe('reed').ownGroups).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          groupId: 'reed-line',
          revision: 2,
          activeOrder: { kind: 'hold' },
          movement: expect.objectContaining({ status: 'holding' }),
        }),
        expect.objectContaining({
          groupId: 'detachment-0-passage',
          revision: 1,
          memberIds: ['reed-2', 'reed-5'],
          activeOrder: { kind: 'hold' },
          movement: expect.objectContaining({ status: 'holding' }),
        }),
      ]),
    );
  });

  it('revalidates simultaneous split IDs and source revisions without cross-primary supersession', () => {
    const competingIds = new BattleSession(BATTLE_ID, fixture());
    expect(
      competingIds.submit(
        'blue',
        split('first-id', 'line', 1, ['blue-0'], 'detachment-0-contested'),
      ),
    ).toMatchObject({ status: 'accepted' });
    expect(
      competingIds.submit(
        'blue',
        split('second-id', 'reserve', 1, ['blue-4'], 'detachment-0-contested'),
      ),
    ).toMatchObject({ status: 'accepted' });
    expect(competingIds.advanceTicks(1)).toEqual([
      expect.objectContaining({ commandId: 'first-id', status: 'executed' }),
      expect.objectContaining({
        commandId: 'second-id',
        status: 'cancelled',
        reason: 'stale-group',
      }),
    ]);

    const competingSource = new BattleSession(BATTLE_ID, fixture());
    expect(
      competingSource.submit(
        'blue',
        split('change-source', 'line', 1, ['blue-0'], 'detachment-0-source-change'),
      ),
    ).toMatchObject({ status: 'accepted' });
    expect(
      competingSource.submit('blue', merge('consume-source', 'reserve', 1, 'line', 1)),
    ).toMatchObject({ status: 'accepted' });
    expect(competingSource.advanceTicks(1)).toEqual([
      expect.objectContaining({ commandId: 'change-source', status: 'executed' }),
      expect.objectContaining({
        commandId: 'consume-source',
        status: 'cancelled',
        reason: 'stale-group',
      }),
    ]);

    const competingMerges = new BattleSession(BATTLE_ID, fixture());
    expect(
      competingMerges.submit('blue', merge('first-merge', 'line', 1, 'flank', 1)),
    ).toMatchObject({ status: 'accepted' });
    expect(
      competingMerges.submit('blue', merge('second-merge', 'reserve', 1, 'flank', 1)),
    ).toMatchObject({ status: 'accepted' });
    expect(competingMerges.advanceTicks(1)).toEqual([
      expect.objectContaining({ commandId: 'first-merge', status: 'executed' }),
      expect.objectContaining({
        commandId: 'second-merge',
        status: 'cancelled',
        reason: 'stale-group',
      }),
    ]);
  });

  it('recomputes subgroup formation geometry for ordinary movement after regrouping', () => {
    const scenario = fixture();
    scenario.entities = scenario.entities.filter((entity) =>
      ['blue-0', 'blue-1', 'blue-2', 'blue-3', 'red-0', 'red-1'].includes(entity.entityId),
    );
    scenario.groups = [scenario.groups[0], scenario.groups[3]];
    const session = new BattleSession(BATTLE_ID, scenario);
    session.submit(
      'blue',
      split('split-for-moves', 'line', 1, ['blue-3', 'blue-1'], 'detachment-0-movers'),
    );
    session.advanceTicks(1);
    session.submit(
      'blue',
      command('move-retained', 'line', 2, {
        kind: 'move',
        destinationMeters: { x: -5, z: 0 },
      }),
    );
    session.submit(
      'blue',
      command('move-detached', 'detachment-0-movers', 1, {
        kind: 'move',
        destinationMeters: { x: 5, z: 0 },
      }),
    );
    session.advanceTicks(900);

    expect(group(session, 'line').movement?.status).toBe('arrived');
    expect(group(session, 'detachment-0-movers').movement?.status).toBe('arrived');
    const positions = new Map(
      session
        .observe('blue')
        .ownEntities.map((entity) => [entity.entityId, entity.positionMeters] as const),
    );
    expect(positions.get('blue-0')).toEqual({ x: -7, y: 0, z: 0 });
    expect(positions.get('blue-2')).toEqual({ x: -3, y: 0, z: 0 });
    expect(positions.get('blue-1')).toEqual({ x: 3, y: 0, z: 0 });
    expect(positions.get('blue-3')).toEqual({ x: 7, y: 0, z: 0 });
  });

  it('allows a wall-spanning merge without changing or overlapping entity state', () => {
    const scenario = fixture();
    scenario.entities = scenario.entities.filter((entity) =>
      ['blue-0', 'blue-1', 'red-0', 'red-1'].includes(entity.entityId),
    );
    scenario.entities[0].positionMeters = { x: -2, y: 0, z: 0 };
    scenario.entities[1].positionMeters = { x: 2, y: 0, z: 0 };
    scenario.groups = [
      { groupId: 'west', factionId: 'blue', memberIds: ['blue-0'] },
      { groupId: 'east', factionId: 'blue', memberIds: ['blue-1'] },
      scenario.groups[3],
    ];
    scenario.obstacles = [
      {
        obstacleId: 'dividing-wall',
        boundsMeters: { minX: -0.5, maxX: 0.5, minZ: -4, maxZ: 4 },
        heightMeters: 1,
      },
    ];
    const session = new BattleSession(BATTLE_ID, scenario);
    const before = session.observe('blue').ownEntities;

    expect(session.submit('blue', merge('span-wall', 'west', 1, 'east', 1))).toMatchObject({
      status: 'accepted',
    });
    expect(session.advanceTicks(1)).toEqual([
      expect.objectContaining({ commandId: 'span-wall', status: 'executed' }),
    ]);
    expect(group(session, 'west')).toMatchObject({
      revision: 2,
      memberIds: ['blue-0', 'blue-1'],
      activeOrder: { kind: 'hold' },
      movement: { status: 'holding' },
    });
    const after = session.observe('blue').ownEntities;
    expect(after).toEqual(before);
    session.advanceTicks(30);
    expect(session.observe('blue').ownEntities).toEqual(before);
    expect(
      Math.hypot(
        after[0].positionMeters.x - after[1].positionMeters.x,
        after[0].positionMeters.z - after[1].positionMeters.z,
      ),
    ).toBe(4);
  });

  it('preserves partition and deterministic replay across fixed-seed generated regroup sequences', () => {
    fc.assert(
      fc.property(fc.array(fc.integer(), { minLength: 1, maxLength: 18 }), (choices) => {
        const session = new BattleSession(BATTLE_ID, fixture());
        for (const [step, choice] of choices.entries()) {
          const groups = session.observe('blue').ownGroups;
          const splittable = groups.filter((candidate) => candidate.memberIds.length > 1);
          const shouldSplit = splittable.length > 0 && (choice % 2 === 0 || groups.length === 1);
          const regroup = shouldSplit
            ? (() => {
                const primary = splittable[Math.abs(choice) % splittable.length];
                const memberId =
                  primary.memberIds[Math.abs(choice + step) % primary.memberIds.length];
                return split(
                  `generated-${step}`,
                  primary.groupId,
                  primary.revision,
                  [memberId],
                  `detachment-0-generated-${step}`,
                );
              })()
            : (() => {
                const primaryIndex = Math.abs(choice) % groups.length;
                const sourceIndex =
                  (primaryIndex + 1 + (Math.abs(choice) % (groups.length - 1))) % groups.length;
                const primary = groups[primaryIndex];
                const source = groups[sourceIndex];
                return merge(
                  `generated-${step}`,
                  primary.groupId,
                  primary.revision,
                  source.groupId,
                  source.revision,
                );
              })();

          expect(session.submit('blue', regroup)).toMatchObject({ status: 'accepted' });
          expect(session.advanceTicks(1)).toEqual([
            expect.objectContaining({ commandId: `generated-${step}`, status: 'executed' }),
          ]);
          expectPartition(session);
        }
        expect(replayTrace(session.exportTrace()).exportTrace()).toEqual(session.exportTrace());
      }),
      { seed: 10_010, numRuns: 30 },
    );
  });

  it('matches regroup traces at equal ticks across supported battle rates', () => {
    const direct = new BattleSession(BATTLE_ID, fixture());
    direct.submit(
      'blue',
      split('scheduled-split', 'line', 1, ['blue-0'], 'detachment-0-scheduled'),
    );
    direct.advanceTicks(1);
    direct.submit(
      'blue',
      command('scheduled-move', 'detachment-0-scheduled', 1, {
        kind: 'move',
        destinationMeters: { x: 0, z: 0 },
      }),
    );
    direct.advanceTicks(119);

    for (const rate of [1, 2, 4] as const) {
      const scheduled = new BattleSession(BATTLE_ID, fixture());
      const clock = new FixedTickScheduler(0, rate);
      scheduled.submit(
        'blue',
        split('scheduled-split', 'line', 1, ['blue-0'], 'detachment-0-scheduled'),
      );
      let wallMs = 0;
      while (scheduled.tick < 120) {
        wallMs += 5;
        const { steps } = clock.pulse(wallMs);
        if (steps === 0) continue;
        scheduled.advanceTicks(steps);
        if (scheduled.tick === 1) {
          scheduled.submit(
            'blue',
            command('scheduled-move', 'detachment-0-scheduled', 1, {
              kind: 'move',
              destinationMeters: { x: 0, z: 0 },
            }),
          );
        }
      }
      expect(scheduled.exportTrace()).toEqual(direct.exportTrace());
    }
  });

  it('rejects regroup orders under every prior ruleset', () => {
    for (const rulesetId of [
      LEGACY_RULESET_ID,
      MOVEMENT_RULESET_ID,
      ADAPTIVE_MOVEMENT_RULESET_ID,
    ]) {
      const session = new BattleSession(BATTLE_ID, fixture(rulesetId));
      expect(
        session.submit(
          'blue',
          split('unsupported', 'line', 1, ['blue-0'], 'detachment-0-unsupported'),
        ),
      ).toMatchObject({ status: 'rejected', reason: 'unsupported-order' });
    }
  });
});
