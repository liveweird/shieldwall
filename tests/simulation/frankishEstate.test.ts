import { beforeAll, describe, expect, it } from 'vitest';
import {
  ContractError,
  parseFactionObservation,
  parseScenario,
} from '../../packages/contracts/src/index.js';
import { createCliffHamletScenario } from '../../packages/simulation/src/cliffHamletScenario.js';
import { getWeaponProfile } from '../../packages/simulation/src/equipment.js';
import {
  createFrankishEstateScenario,
  FRANKISH_RESERVE_DESTINATION,
  FRANKISH_WALL_DESTINATION,
} from '../../packages/simulation/src/frankishEstateScenario.js';
import {
  frankishArchersRun,
  frankishEstateRun,
  runHeadless,
} from '../../packages/simulation/src/headless.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';

beforeAll(initializeRapier);

describe('Frankish Estate', () => {
  it('gates the role and kit in scenario and observation contracts', () => {
    const scenario = createFrankishEstateScenario();
    const norse = createCliffHamletScenario();
    expect(parseScenario(scenario)).toEqual(scenario);
    expect(parseScenario(norse)).toEqual(norse);
    const leader = scenario.entities.find(({ leadershipRoleId }) => leadershipRoleId)!;
    expect(leader.leadershipRoleId).toBe('frankish-retinue-leader');
    expect(getWeaponProfile(leader.equipment!.weaponProfileId)).toMatchObject({
      label: 'Carolingian sword',
      lengthMeters: 0.933,
      headLengthMeters: 0.806,
      massKilograms: 1.0489,
    });
    expect(() => parseScenario({ ...scenario, rulesetId: norse.rulesetId })).toThrow(ContractError);

    const mixedRole = structuredClone(scenario);
    mixedRole.entities[2].leadershipRoleId = 'norse-hersir';
    expect(() => parseScenario(mixedRole)).toThrow(ContractError);
    const mixedKit = structuredClone(scenario);
    mixedKit.entities[0].equipment!.shieldProfileId = 'norse-round-shield';
    expect(() => parseScenario(mixedKit)).toThrow(ContractError);

    const session = new BattleSession('estate-kit-gate', scenario, createRapierSpatialQueries);
    try {
      const observation = session.observe('reed');
      expect(parseFactionObservation(observation)).toEqual(observation);
      expect(observation.ownEntities).toHaveLength(12);
      expect(() => parseFactionObservation({ ...observation, rulesetId: norse.rulesetId })).toThrow(
        ContractError,
      );
    } finally {
      session.dispose();
    }
  });

  it('blocks sight across the hall with the same authored obstacle', () => {
    const scenario = createFrankishEstateScenario();
    scenario.entities = scenario.factionIds.map((factionId, index) => ({
      ...scenario.entities.find((entity) => entity.factionId === factionId)!,
      positionMeters: { x: 4.5, y: 0, z: index === 0 ? 10 : -10 },
      facingRadians: index === 0 ? Math.PI : 0,
    }));
    scenario.groups = scenario.entities.map(({ factionId, entityId }) => ({
      factionId,
      groupId: `${factionId}-hall-observer`,
      memberIds: [entityId],
    }));
    const covered = new BattleSession('estate-covered', scenario, createRapierSpatialQueries);
    const open = new BattleSession(
      'estate-open',
      { ...scenario, obstacles: [] },
      createRapierSpatialQueries,
    );
    try {
      expect(covered.observe('reed').enemyContacts).toEqual([]);
      expect(open.observe('reed').enemyContacts).toMatchObject([
        { entityId: scenario.entities[1].entityId, visibility: 'visible' },
      ]);
    } finally {
      covered.dispose();
      open.dispose();
    }
  });

  it('moves both retinues through the opening and replays a complete CPU skirmish', () => {
    const opening = runHeadless(frankishEstateRun('opening'), createRapierSpatialQueries);
    const { ownEntities, ownGroups } = opening.finalObservations![0];
    for (const [groupId, destination] of [
      ['reed-wall', FRANKISH_WALL_DESTINATION],
      ['reed-reserve', FRANKISH_RESERVE_DESTINATION],
    ] as const) {
      const group = ownGroups.find((candidate) => candidate.groupId === groupId)!;
      expect(group.movement?.status, groupId).toBe('arrived');
      const members = ownEntities.filter(({ entityId }) => group.memberIds.includes(entityId));
      expect(
        members.reduce((sum, { positionMeters }) => sum + positionMeters.x, 0) / members.length,
      ).toBeCloseTo(destination.x);
      for (const { positionMeters } of members) expect(positionMeters.z).toBeCloseTo(destination.z);
    }

    const battle = runHeadless(frankishEstateRun('skirmish', 84_002), createRapierSpatialQueries);
    expect(battle.commands.some(({ origin }) => origin === 'ai')).toBe(true);
    expect(battle.finalObservations![0].battleOutcome).toMatchObject({
      status: 'victory',
      winnerFactionId: 'reed',
      reason: 'opponent-broken',
    });
    expect(
      battle
        .finalObservations!.flatMap(({ ownEntities: warriors }) => warriors)
        .some(({ condition }) => (condition?.wounds.length ?? 0) > 0),
    ).toBe(true);

    const replay = replayTrace(battle, createRapierSpatialQueries);
    try {
      expect(replay.exportTrace()).toEqual(battle);
    } finally {
      replay.dispose();
    }
  }, 30_000);

  it('pauses the Hill wall for a clear shooting window in the matched archer opening', () => {
    const shared = frankishArchersRun('shared');
    const support = frankishArchersRun('bow-support');
    expect(support).toEqual({
      ...shared,
      scenario: {
        ...shared.scenario,
        skirmish: { ...shared.scenario.skirmish, aiDoctrine: 'bow-support' },
      },
    });
    const sharedTrace = runHeadless({ ...shared, finalTick: 300 }, createRapierSpatialQueries);
    const supportTrace = runHeadless({ ...support, finalTick: 300 }, createRapierSpatialQueries);
    const coveringHold = supportTrace.aiDecisions!.find(
      ({ groupId, action, reason, commandId }) =>
        groupId === 'hill-wall' && action === 'hold' && reason.includes('clear shot') && commandId,
    );
    expect(coveringHold).toBeDefined();
    expect(supportTrace.commands).toContainEqual(
      expect.objectContaining({
        origin: 'ai',
        command: expect.objectContaining({ commandId: coveringHold!.commandId }),
        outcome: expect.objectContaining({ status: 'executed' }),
      }),
    );
    expect(sharedTrace.aiDecisions).not.toContainEqual(
      expect.objectContaining({ groupId: 'hill-wall', tick: coveringHold!.tick, action: 'hold' }),
    );
    expect(
      supportTrace.commands.some(
        ({ origin, command, receivedTick, outcome }) =>
          origin === 'ai' &&
          receivedTick > coveringHold!.tick &&
          command.groupId === 'hill-wall' &&
          command.order.kind === 'move' &&
          outcome.status === 'executed',
      ),
    ).toBe(true);
  });
});
