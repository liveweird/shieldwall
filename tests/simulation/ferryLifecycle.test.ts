import { beforeAll, describe, expect, it } from 'vitest';
import type { Command, LivingEntity, Scenario } from '../../packages/contracts/src/index.js';
import {
  createFerryScenario,
  FERRY_CREW_ID,
  FERRY_ID,
  FERRY_LANDING_GUARD_ID,
} from '../../packages/simulation/src/ferryScenario.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { BattleSession } from '../../packages/simulation/src/session.js';

beforeAll(initializeRapier);

function boardCommand(battleId: string, commandId: string, groupId: string): Command {
  return {
    schemaVersion: 1,
    battleId,
    commandId,
    issuerFactionId: 'reed',
    groupId,
    groupRevision: 1,
    order: { kind: 'board-ferry', vesselId: FERRY_ID },
  };
}

function session(battleId: string, scenario: Scenario): BattleSession {
  return new BattleSession(battleId, scenario, createRapierSpatialQueries);
}

function stageCrew(scenario: Scenario): void {
  const crew = scenario.groups.find(({ groupId }) => groupId === FERRY_CREW_ID)!;
  crew.memberIds.forEach((id, index) => {
    const entity = scenario.entities.find(({ entityId }) => entityId === id)!;
    entity.positionMeters = { x: -0.85 + index * 0.85, y: 0.25, z: 10.7 };
  });
}

function forceRout(battle: BattleSession, id: string): void {
  const { entityById } = battle as unknown as { entityById: Map<string, LivingEntity> };
  const entity = entityById.get(id)!;
  entity.moraleState = { ...entity.moraleState!, status: 'routing' };
  entity.condition!.morale = 0;
}

describe('ferry command lifecycle', () => {
  it('rejects a blocked boarding path while the shore staging group is in range', () => {
    const scenario = createFerryScenario();
    stageCrew(scenario);
    scenario.entities.at(-1)!.positionMeters = { x: -0.4, y: 0.25, z: 8 };
    const battle = session('ferry-board-obstruction', scenario);
    try {
      expect(
        battle.submit('reed', boardCommand(battle.battleId, 'obstructed', FERRY_CREW_ID)),
      ).toMatchObject({ status: 'rejected', reason: 'ferry-unavailable' });
      expect(battle.exportTrace().finalFerries?.[0].manifest).toBeUndefined();
    } finally {
      battle.dispose();
    }
  });

  it.each([0, 24])(
    'counts arrows in the mass of four staged passengers (%s arrows each)',
    (arrowsRemaining) => {
      const scenario = createFerryScenario();
      const crew = scenario.groups[0];
      const fourth = { ...structuredClone(scenario.entities[0]), entityId: 'reed-passenger-4' };
      scenario.entities.push(fourth);
      crew.memberIds.push(fourth.entityId);
      const slots = scenario.waterTransport!.landings[0].shoreSlotsMeters;
      crew.memberIds.forEach((id, index) => {
        const entity = scenario.entities.find(({ entityId }) => entityId === id)!;
        entity.positionMeters = slots[index];
        entity.equipment!.ranged = {
          bowProfileId: 'norse-yew-bow',
          arrowProfileId: 'norse-iron-arrow',
          quiverProfileId: 'norse-quiver',
        };
        entity.ammunition = { arrowsRemaining };
      });
      const battle = session('ferry-mass-boundary', scenario);
      try {
        const outcome = battle.submit(
          'reed',
          boardCommand(battle.battleId, 'load-limit', FERRY_CREW_ID),
        );
        if (arrowsRemaining === 0) {
          expect(outcome).toMatchObject({ status: 'accepted' });
          battle.advanceTicks(31);
          expect(
            battle.exportTrace().finalFerries?.[0].manifest?.passengerMassKilograms,
          ).toBeCloseTo(318.6);
        } else {
          expect(outcome).toMatchObject({ status: 'rejected', reason: 'ferry-unavailable' });
        }
      } finally {
        battle.dispose();
      }
    },
  );

  it('checks remaining shore capacity before boarding a group', () => {
    const scenario = createFerryScenario();
    stageCrew(scenario);
    scenario.waterTransport!.landings[1].shoreSlotsMeters.pop();
    scenario.waterTransport!.landings[1].shoreSlotsMeters.pop();
    const battle = session('ferry-shore-capacity', scenario);
    try {
      expect(
        battle.submit('reed', boardCommand(battle.battleId, 'exceeds-shore-room', FERRY_CREW_ID)),
      ).toMatchObject({ status: 'rejected', reason: 'ferry-unavailable' });
    } finally {
      battle.dispose();
    }
  });

  it.each([1, 31])('applies exclusive ferry movement when a passenger routs at tick %s', (tick) => {
    const scenario = createFerryScenario();
    stageCrew(scenario);
    const battle = session('ferry-routing', scenario);
    const first = scenario.groups[0].memberIds[0];
    try {
      battle.submit('reed', boardCommand(battle.battleId, 'board-before-rout', FERRY_CREW_ID));
      battle.advanceTicks(tick);
      const position = battle
        .observe('reed')
        .ownEntities.find(({ entityId }) => entityId === first)!.positionMeters;
      forceRout(battle, first);
      battle.advanceTicks(1);
      expect(
        battle.observe('reed').ownEntities.find(({ entityId }) => entityId === first)
          ?.positionMeters,
      ).toEqual(position);
      battle.advanceTicks(29);
      if (tick === 1) {
        expect(battle.commandOutcomes('reed')[0]).toMatchObject({
          status: 'cancelled',
          reason: 'ferry-unavailable',
        });
        expect(battle.exportTrace().finalFerries?.[0].manifest).toBeUndefined();
      } else {
        expect(battle.exportTrace().finalFerries?.[0].manifest?.phase).toBe('aboard');
        expect(
          battle.observe('reed').ownEntities.find(({ entityId }) => entityId === first)
            ?.positionMeters,
        ).toEqual(position);
      }
    } finally {
      battle.dispose();
    }
  });

  it('keeps boarding accepted until its atomic commit and rejects a same-tick competitor', () => {
    const scenario = createFerryScenario('occupied');
    const crew = scenario.groups.find(({ groupId }) => groupId === FERRY_CREW_ID)!;
    const guards = scenario.groups.find(({ groupId }) => groupId === FERRY_LANDING_GUARD_ID)!;
    crew.memberIds.forEach((id, index) => {
      const entity = scenario.entities.find(({ entityId }) => entityId === id)!;
      entity.positionMeters = { x: 0.5 + index * 0.7, y: 0.25, z: 10 };
    });
    const competingGuardId = guards.memberIds[0];
    guards.memberIds = [competingGuardId];
    scenario.entities = scenario.entities.filter(
      ({ entityId }) => !entityId.startsWith('reed-guard-') || entityId === competingGuardId,
    );
    scenario.entities.find(({ entityId }) => entityId === competingGuardId)!.positionMeters = {
      x: -1.5,
      y: 0.25,
      z: 10,
    };
    const battle = session('ferry-competition', scenario);
    try {
      expect(
        battle.submit('reed', boardCommand(battle.battleId, 'crew-board', FERRY_CREW_ID)),
      ).toMatchObject({
        status: 'accepted',
      });
      expect(
        battle.submit('reed', boardCommand(battle.battleId, 'guard-board', FERRY_LANDING_GUARD_ID)),
      ).toMatchObject({ status: 'accepted' });
      battle.advanceTicks(1);
      expect(battle.commandOutcomes('reed')).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ commandId: 'crew-board', status: 'accepted' }),
          expect.objectContaining({
            commandId: 'guard-board',
            status: 'cancelled',
            reason: 'ferry-unavailable',
          }),
        ]),
      );
      battle.advanceTicks(30);
      expect(battle.commandOutcomes('reed')).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ commandId: 'crew-board', status: 'executed', executeTick: 31 }),
        ]),
      );
    } finally {
      battle.dispose();
    }
  });

  it('clears an unfinished boarding reservation when the battle ends', () => {
    const scenario = createFerryScenario('clear');
    stageCrew(scenario);
    scenario.skirmish = { ...scenario.skirmish!, timeLimitTicks: 30, breakGraceTicks: 30 };
    const battle = session('ferry-battle-end', scenario);
    try {
      battle.submit('reed', boardCommand(battle.battleId, 'late-board', FERRY_CREW_ID));
      battle.advanceTicks(30);
      expect(battle.commandOutcomes('reed')).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            commandId: 'late-board',
            status: 'cancelled',
            reason: 'battle-ended',
          }),
        ]),
      );
      expect(battle.exportTrace().finalFerries?.[0].manifest).toBeUndefined();
      expect(
        battle
          .exportTrace()
          .finalObservations?.[0].ownGroups.find(({ groupId }) => groupId === FERRY_CREW_ID)
          ?.movementMemberIds,
      ).toEqual(scenario.groups[0].memberIds);
    } finally {
      battle.dispose();
    }
  });

  it('lets an explicit cancel supersede a pending boarding transfer', () => {
    const scenario = createFerryScenario('clear');
    stageCrew(scenario);
    const battle = session('ferry-cancel', scenario);
    try {
      battle.submit('reed', boardCommand(battle.battleId, 'board-before-cancel', FERRY_CREW_ID));
      battle.advanceTicks(1);
      battle.submit('reed', {
        ...boardCommand(battle.battleId, 'cancel-board', FERRY_CREW_ID),
        order: { kind: 'cancel-ferry', vesselId: FERRY_ID },
      });
      battle.advanceTicks(1);
      expect(battle.commandOutcomes('reed')).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            commandId: 'board-before-cancel',
            status: 'cancelled',
            reason: 'superseded',
          }),
          expect.objectContaining({ commandId: 'cancel-board', status: 'executed' }),
        ]),
      );
      expect(battle.exportTrace().finalFerries?.[0].manifest).toBeUndefined();
      expect(
        battle.observe('reed').ownGroups.find(({ groupId }) => groupId === FERRY_CREW_ID)
          ?.movementMemberIds,
      ).toEqual(scenario.groups[0].memberIds);
    } finally {
      battle.dispose();
    }
  });
});
