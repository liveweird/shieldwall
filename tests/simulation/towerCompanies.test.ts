import { describe, expect, it } from 'vitest';
import {
  parseFactionObservation,
  type CommandOrder,
  type LivingEntity,
  type Scenario,
} from '../../packages/contracts/src/index.js';
import {
  RAISED_DECK_GROUND_ID,
  RAISED_DECK_PLATFORM_ID,
  RAISED_DECK_STAIRS_ID,
} from '../../packages/simulation/src/raisedDeckScenario.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { createTowerCompaniesScenario } from '../../packages/simulation/src/towerCompaniesScenario.js';
import {
  TOWER_INTERIOR_DESTINATION,
  TOWER_PLATFORM_DESTINATION,
  TOWER_VISITOR_ID,
} from '../../packages/simulation/src/towerScenario.js';

const BATTLE_ID = 'tower-company-test';
const WING_ID = `${TOWER_VISITOR_ID}-wing`;

const climb = {
  kind: 'move',
  destinationSurfaceId: RAISED_DECK_PLATFORM_ID,
  destinationMeters: TOWER_PLATFORM_DESTINATION,
} as const;

function issue(battle: BattleSession, order: CommandOrder, commandId: string = order.kind) {
  return battle.submit('reed', {
    schemaVersion: 1,
    battleId: BATTLE_ID,
    commandId,
    issuerFactionId: 'reed',
    groupId: TOWER_VISITOR_ID,
    groupRevision: 1,
    order,
  });
}

function member(scenario: Scenario, entityId: string): LivingEntity {
  return scenario.entities.find((entity) => entity.entityId === entityId)!;
}

function startsAtStair(): Scenario {
  const scenario = createTowerCompaniesScenario();
  member(scenario, TOWER_VISITOR_ID).positionMeters = { x: 1.8, y: 0, z: -9.75 };
  member(scenario, WING_ID).positionMeters = { x: 0.95, y: 0, z: -9.75 };
  return scenario;
}

function authoredBleeding(scenario: Scenario, entityId: string, deathTick: number) {
  const condition = member(scenario, entityId).condition!;
  condition.wounds = [{ woundId: 'existing-cut', severity: 0.2, kind: 'cut', region: 'left-arm' }];
  condition.bloodLossFraction = 0.42 - 0.2 * 0.00009 * (deathTick - 0.5);
}

function support(battle: BattleSession, entityId: string) {
  return battle
    .observe('reed')
    .ownSurfaceAssignments!.find((assignment) => assignment.entityId === entityId)?.supportId;
}

describe('Watchtower company combat', () => {
  it.each(['engage', 'shoot', 'rally'] as const)(
    'clears a ground staging plan when %s executes',
    (kind) => {
      const battle = new BattleSession(BATTLE_ID, createTowerCompaniesScenario());
      try {
        expect(issue(battle, climb).status).toBe('accepted');
        battle.advanceTicks(1);
        expect(issue(battle, { kind }).status).toBe('accepted');
        battle.advanceTicks(1);
        expect(battle.observe('reed').ownGroups[0].activeOrder.kind).toBe(kind);
        expect(
          issue(
            battle,
            {
              kind: 'move',
              destinationSurfaceId: RAISED_DECK_GROUND_ID,
              destinationMeters: TOWER_INTERIOR_DESTINATION,
            },
            'ground-move',
          ).status,
        ).toBe('accepted');
        battle.advanceTicks(240);
        expect(battle.observe('reed').ownGroups[0].movement?.status).toBe('arrived');
      } finally {
        battle.dispose();
      }
    },
  );

  it('allows reassignment from the destination level after the file clears the landing', () => {
    const battle = new BattleSession(BATTLE_ID, startsAtStair());
    try {
      expect(issue(battle, climb).status).toBe('accepted');
      for (let tick = 0; tick < 600; tick += 1) {
        battle.advanceTicks(1);
        const current = battle.observe('reed');
        if (
          current.ownSurfaceAssignments!.every(
            ({ supportId }) => supportId === RAISED_DECK_PLATFORM_ID,
          ) &&
          current.ownEntities.every(({ positionMeters }) => positionMeters.x < -0.75)
        )
          break;
      }
      const current = battle.observe('reed');
      expect(current.ownGroups[0].movement?.status).toBe('moving');
      expect(
        current.ownSurfaceAssignments!.every(
          ({ supportId }) => supportId === RAISED_DECK_PLATFORM_ID,
        ),
      ).toBe(true);
      expect(issue(battle, { kind: 'rally' }).status).toBe('accepted');
      battle.advanceTicks(1);
      expect(
        issue(
          battle,
          {
            kind: 'move',
            destinationSurfaceId: RAISED_DECK_GROUND_ID,
            destinationMeters: { x: 0, z: -11 },
          },
          'downstairs',
        ).status,
      ).toBe('accepted');
    } finally {
      battle.dispose();
    }
  });

  it('retains the transfer while the last member still owns the exit lip', () => {
    const battle = new BattleSession(BATTLE_ID, startsAtStair());
    try {
      expect(issue(battle, climb).status).toBe('accepted');
      let atExit = false;
      for (let tick = 0; tick < 600 && !atExit; tick += 1) {
        battle.advanceTicks(1);
        const current = battle.observe('reed');
        atExit =
          current.ownSurfaceAssignments!.every(
            ({ supportId }) => supportId === RAISED_DECK_PLATFORM_ID,
          ) &&
          current.ownEntities.some(
            ({ positionMeters }) => positionMeters.x === 0 && positionMeters.z === -3,
          );
      }
      expect(atExit).toBe(true);
      expect(issue(battle, { kind: 'engage' }).status).toBe('accepted');
      battle.advanceTicks(1);
      expect(
        issue(
          battle,
          {
            kind: 'move',
            destinationSurfaceId: RAISED_DECK_GROUND_ID,
            destinationMeters: { x: 0, z: -11 },
          },
          'reverse-while-owning-lip',
        ),
      ).toMatchObject({ status: 'rejected', reason: 'unsupported-order' });
      expect(issue(battle, climb, 'resume-exit')).toMatchObject({ status: 'accepted' });
      battle.advanceTicks(180);
      expect(battle.observe('reed').ownGroups[0].movement?.status).toBe('arrived');
    } finally {
      battle.dispose();
    }
  });

  it('rejects authored shieldwall stances for companies', () => {
    const scenario = createTowerCompaniesScenario();
    scenario.groups[0].initialFormation = {
      filesPerRank: 2,
      facingRadians: Math.PI,
      stance: 'shieldwall',
    };
    expect(() => new BattleSession(BATTLE_ID, scenario)).toThrow(/requires the shieldwall ruleset/);
  });

  it('releases arrows from both archers in one company order on the fighting deck', () => {
    const scenario = createTowerCompaniesScenario();
    for (const [id, x] of [
      [TOWER_VISITOR_ID, -1.7],
      [WING_ID, -2.6],
    ] as const) {
      member(scenario, id).positionMeters = { x, y: 3, z: 0 };
      member(scenario, id).facingRadians = Math.PI / 2;
      scenario.surfaceAssignments!.find(({ entityId }) => entityId === id)!.supportId =
        RAISED_DECK_PLATFORM_ID;
    }
    const battle = new BattleSession(BATTLE_ID, scenario);
    try {
      expect(issue(battle, { kind: 'shoot' }).status).toBe('accepted');
      battle.advanceTicks(150);
      const reed = battle.observe('reed');
      expect(
        reed
          .rangedEvents!.filter(({ kind }) => kind === 'release')
          .map((event) => event.kind === 'release' && event.shooterId),
      ).toEqual(expect.arrayContaining([TOWER_VISITOR_ID, WING_ID]));
    } finally {
      battle.dispose();
    }
  });

  it('recomputes a same-level order when its wounded wing falls', () => {
    const scenario = createTowerCompaniesScenario();
    authoredBleeding(scenario, WING_ID, 10);
    const battle = new BattleSession(BATTLE_ID, scenario);
    try {
      expect(
        issue(battle, {
          kind: 'move',
          destinationSurfaceId: RAISED_DECK_GROUND_ID,
          destinationMeters: TOWER_INTERIOR_DESTINATION,
        }).status,
      ).toBe('accepted');
      battle.advanceTicks(230);
      const reed = battle.observe('reed');
      expect(reed.ownGroups[0]).toMatchObject({
        revision: 2,
        memberIds: [TOWER_VISITOR_ID],
        movement: { status: 'arrived', commandId: 'move' },
      });
      expect(
        reed.ownEntities.find(({ entityId }) => entityId === WING_ID)?.condition?.incapacitated,
      ).toBe(true);
      expect(support(battle, WING_ID)).toBeUndefined();
      expect(
        reed.ownEntities.find(({ entityId }) => entityId === TOWER_VISITOR_ID)?.positionMeters,
      ).toEqual({ ...TOWER_INTERIOR_DESTINATION, y: 0 });
    } finally {
      battle.dispose();
    }
  });

  it('publishes a valid empty support roster after the whole company falls', () => {
    const scenario = createTowerCompaniesScenario();
    authoredBleeding(scenario, TOWER_VISITOR_ID, 1);
    authoredBleeding(scenario, WING_ID, 1);
    const battle = new BattleSession(BATTLE_ID, scenario);
    try {
      battle.advanceTicks(2);
      const reed = parseFactionObservation(battle.observe('reed'));
      expect(reed.ownGroups).toEqual([]);
      expect(reed.ownSurfaceAssignments).toEqual([]);
      expect(reed.ownEntities.every(({ condition }) => condition?.incapacitated)).toBe(true);
    } finally {
      battle.dispose();
    }
  });

  it('keeps a completed destination arrived after the company loses its nerve', () => {
    const scenario = createTowerCompaniesScenario();
    for (const entity of scenario.entities) {
      if (entity.factionId === 'reed') {
        entity.positionMeters.z = 0.5;
        entity.facingRadians = Math.PI / 2;
        entity.condition!.morale = 0.205;
      } else {
        entity.positionMeters.y = 0;
        scenario.surfaceAssignments!.find(
          ({ entityId }) => entityId === entity.entityId,
        )!.supportId = RAISED_DECK_GROUND_ID;
      }
    }
    const battle = new BattleSession(BATTLE_ID, scenario);
    try {
      expect(
        issue(battle, {
          kind: 'move',
          destinationSurfaceId: RAISED_DECK_GROUND_ID,
          destinationMeters: { x: -0.45, z: 0.5 },
        }).status,
      ).toBe('accepted');
      battle.advanceTicks(1);
      expect(battle.observe('reed').ownGroups[0].movement?.status).toBe('arrived');
      battle.advanceTicks(90);
      const reed = battle.observe('reed');
      expect(reed.ownEntities.some(({ moraleState }) => moraleState?.status === 'routing')).toBe(
        true,
      );
      expect(reed.ownGroups[0].movement?.status).toBe('arrived');
    } finally {
      battle.dispose();
    }
  });

  it('drops physical-level morale support once the lead warrior enters the stair', () => {
    const battle = new BattleSession(BATTLE_ID, startsAtStair());
    try {
      const current = () =>
        battle.observe('reed').ownEntities.find(({ entityId }) => entityId === WING_ID)!;
      expect(current().moraleState!.support).toBe(0.5);
      expect(current().moraleState!.leaderInfluence).toBeGreaterThan(0);
      expect(issue(battle, climb).status).toBe('accepted');
      for (
        let tick = 0;
        tick < 220 && support(battle, TOWER_VISITOR_ID) !== RAISED_DECK_STAIRS_ID;
        tick += 1
      )
        battle.advanceTicks(1);
      expect(support(battle, TOWER_VISITOR_ID)).toBe(RAISED_DECK_STAIRS_ID);
      expect(support(battle, WING_ID)).toBe(RAISED_DECK_GROUND_ID);
      expect(current().moraleState).toMatchObject({ support: 0, leaderInfluence: 0 });
    } finally {
      battle.dispose();
    }
  });

  it('continues a mixed transfer after losing a waiting warrior and replays exactly', () => {
    const scenario = startsAtStair();
    authoredBleeding(scenario, WING_ID, 105);
    const battle = new BattleSession(BATTLE_ID, scenario);
    try {
      expect(issue(battle, climb).status).toBe('accepted');
      battle.advanceTicks(104);
      expect(support(battle, TOWER_VISITOR_ID)).toBe(RAISED_DECK_STAIRS_ID);
      expect(support(battle, WING_ID)).toBe(RAISED_DECK_GROUND_ID);
      battle.advanceTicks(400);
      expect(battle.observe('reed').ownGroups[0]).toMatchObject({
        revision: 2,
        memberIds: [TOWER_VISITOR_ID],
        movement: { status: 'arrived' },
      });
      expect(support(battle, TOWER_VISITOR_ID)).toBe(RAISED_DECK_PLATFORM_ID);
      expect(support(battle, WING_ID)).toBeUndefined();
      const trace = battle.exportTrace();
      const replayed = replayTrace(trace);
      try {
        expect(replayed.exportTrace()).toEqual(trace);
      } finally {
        replayed.dispose();
      }
    } finally {
      battle.dispose();
    }
  });

  it('releases the fallen stair holder and lets its successor approach the physical body', () => {
    const scenario = startsAtStair();
    authoredBleeding(scenario, TOWER_VISITOR_ID, 105);
    const battle = new BattleSession(BATTLE_ID, scenario);
    try {
      expect(issue(battle, climb).status).toBe('accepted');
      battle.advanceTicks(104);
      expect(support(battle, TOWER_VISITOR_ID)).toBe(RAISED_DECK_STAIRS_ID);
      battle.advanceTicks(400);
      expect(support(battle, TOWER_VISITOR_ID)).toBeUndefined();
      expect(support(battle, WING_ID)).toBe(RAISED_DECK_STAIRS_ID);
      expect(battle.observe('reed').ownGroups[0]).toMatchObject({
        revision: 2,
        memberIds: [WING_ID],
        movement: { status: 'blocked', reason: 'occupied' },
      });
    } finally {
      battle.dispose();
    }
  });
});
