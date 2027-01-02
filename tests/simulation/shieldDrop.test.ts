import { beforeAll, expect, it } from 'vitest';
import {
  parseFactionObservation,
  parseScenario,
  type CommandOrder,
  type LivingEntity,
} from '../../packages/contracts/src/index.js';
import { characterReadiness } from '../../packages/simulation/src/characterCondition.js';
import { getShieldProfile } from '../../packages/simulation/src/equipment.js';
import {
  ENGAGEMENT_ATTACKER_ID,
  ENGAGEMENT_DEFENDER_ID,
} from '../../packages/simulation/src/engagementStanceScenario.js';
import {
  shieldContact,
  shieldCoverageRadius,
} from '../../packages/simulation/src/meleeGeometry.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import {
  createShieldDropScenario,
  type ShieldDropMode,
} from '../../packages/simulation/src/shieldDropScenario.js';

const battleId = 'shield-drop-test';
const attackerGroup = 'hill-stance-attacker';
const reserveGroup = 'hill-stance-reserve';

beforeAll(initializeRapier);

function battle(mode?: ShieldDropMode) {
  return new BattleSession(battleId, createShieldDropScenario(mode), createRapierSpatialQueries);
}

function defender(session: BattleSession) {
  return session
    .observe('reed')
    .ownEntities.find(({ entityId }) => entityId === ENGAGEMENT_DEFENDER_ID)!;
}

function submit(
  session: BattleSession,
  commandId: string,
  order: CommandOrder,
  groupId = attackerGroup,
) {
  return session.submit('hill', {
    schemaVersion: 1,
    battleId,
    issuerFactionId: 'hill',
    commandId,
    groupId,
    groupRevision: 1,
    order,
  });
}

function advanceUntil(session: BattleSession, condition: () => boolean, maxTicks = 400) {
  for (let elapsed = 0; elapsed < maxTicks && !condition(); elapsed++) session.advanceTicks(1);
  expect(condition()).toBe(true);
}

function hillArrived(session: BattleSession, groupId = attackerGroup) {
  return (
    session.observe('hill').ownGroups.find((group) => group.groupId === groupId)?.movement
      ?.status === 'arrived'
  );
}

function exactReplay(session: BattleSession) {
  const trace = session.exportTrace();
  const replay = replayTrace(trace, createRapierSpatialQueries);
  try {
    expect(JSON.stringify(replay.exportTrace())).toBe(JSON.stringify(trace));
  } finally {
    replay.dispose();
  }
}

it('physically releases the shield once after the disabling wound and preserves the sword', () => {
  const session = battle();
  try {
    session.advanceTicks(8);
    const before = defender(session);
    const beforeReadiness = characterReadiness(
      before.equipment!,
      before.condition!,
      before.ammunition,
    );
    expect(beforeReadiness.shieldControl).toBeGreaterThan(0.4);
    expect(session.observe('reed').groundShields).toEqual([]);
    session.advanceTicks(1);
    const after = defender(session);
    const afterReadiness = characterReadiness(after.equipment!, after.condition!, after.ammunition);
    expect(after).toMatchObject({
      shieldBraced: false,
      equipment: {
        weaponProfileId: 'norse-sword',
        shieldProfileId: 'norse-round-shield',
        shieldMissing: true,
      },
    });
    expect(after.equipment?.weaponMissing).toBeUndefined();
    expect(afterReadiness.shieldControl).toBe(0);
    expect(beforeReadiness.totalMassKilograms - afterReadiness.totalMassKilograms).toBeCloseTo(
      getShieldProfile('norse-round-shield')!.massKilograms,
    );
    expect(after.condition?.wounds).toMatchObject([
      { kind: 'blunt', region: 'left-arm', severity: 0.34 },
      { kind: 'cut', region: 'left-arm' },
    ]);
    expect(after.condition!.wounds[1].severity).toBeCloseTo(0.582724341, 8);
    const observation = parseFactionObservation(session.observe('reed'));
    expect(observation.groundWeapons).toEqual([]);
    const shield = {
      shieldId: expect.stringMatching(/^battlefield-shield-\d+$/),
      shieldProfileId: 'norse-round-shield',
      positionMeters: { x: 0, y: 0, z: 0 },
      droppedTick: 9,
    };
    expect(observation.groundShields).toEqual([shield]);
    expect(session.observe('hill').groundShields).toEqual([shield]);
    session.observe('reed').groundShields![0].positionMeters.x = 7;
    expect(session.observe('reed').groundShields).toEqual([shield]);

    expect(
      submit(session, 'approach-front', { kind: 'move', destinationMeters: { x: 0, z: 2 } }).status,
    ).toBe('accepted');
    session.advanceTicks(1);
    advanceUntil(session, () => hillArrived(session));
    expect(
      submit(session, 'face-defender', { kind: 'move', destinationMeters: { x: 0, z: 0.95 } })
        .status,
    ).toBe('accepted');
    session.advanceTicks(1);
    advanceUntil(session, () => hillArrived(session));
    expect(
      submit(session, 'form-toward-defender', {
        kind: 'form',
        formation: { filesPerRank: 1, facingRadians: Math.PI },
      }).status,
    ).toBe('accepted');
    session.advanceTicks(1);
    advanceUntil(session, () => hillArrived(session));
    const engageTick = session.tick;
    expect(submit(session, 'engage-without-shield', { kind: 'engage' }).status).toBe('accepted');
    const laterStrike = () =>
      session
        .observe('hill')
        .meleeEvents?.find(
          ({ attackerId, targetId, tick }) =>
            attackerId === ENGAGEMENT_ATTACKER_ID &&
            targetId === ENGAGEMENT_DEFENDER_ID &&
            tick > engageTick,
        );
    advanceUntil(session, () => laterStrike() !== undefined, 60);
    expect(laterStrike()).toMatchObject({ result: 'hit' });
    expect(session.observe('hill').groundShields).toEqual([shield]);
    expect(defender(session).equipment?.weaponMissing).toBeUndefined();
    exactReplay(session);
  } finally {
    session.dispose();
  }
});

it.each([
  ['centered', 'shield-block'],
  ['healthy', 'hit'],
  ['legacy', 'hit'],
] as const)('retains the shield in the %s comparison', (mode, result) => {
  const session = battle(mode);
  try {
    session.advanceTicks(9);
    const view = parseFactionObservation(session.observe('reed'));
    expect(view.meleeEvents).toContainEqual(expect.objectContaining({ tick: 9, result }));
    expect(view.groundShields).toEqual(mode === 'legacy' ? undefined : []);
    expect(defender(session).equipment?.shieldMissing).toBeUndefined();
    expect(defender(session).shieldBraced).toBe(mode !== 'legacy');
    exactReplay(session);
  } finally {
    session.dispose();
  }
});

it('does not retain an observed shield as ground memory after the faction turns away', () => {
  const session = battle();
  try {
    session.advanceTicks(9);
    const visibleShields = session.observe('hill').groundShields!;
    expect(visibleShields).toHaveLength(1);
    for (const [groupId, destinationMeters] of [
      [attackerGroup, { x: -1, z: 6 }],
      [reserveGroup, { x: 8, z: 17 }],
    ] as const) {
      expect(
        submit(session, `away-${groupId}`, { kind: 'move', destinationMeters }, groupId).status,
      ).toBe('accepted');
    }
    advanceUntil(session, () => hillArrived(session) && hillArrived(session, reserveGroup));
    expect(session.observe('hill').groundShields).toEqual([]);
    expect(session.observe('reed').groundShields).toEqual(visibleShields);
    exactReplay(session);
  } finally {
    session.dispose();
  }
});

it('removes frontal and stowed centerline contacts completely', () => {
  const session = battle();
  try {
    session.advanceTicks(9);
    const unshielded = defender(session);
    const intact = { ...unshielded, equipment: { ...unshielded.equipment! } };
    delete intact.equipment.shieldMissing;
    for (const stowed of [false, true]) {
      const weaponState = stowed ? ({ mode: 'bow', changedTick: 0 } as const) : undefined;
      const from = { x: 0, y: stowed ? 1.16 : 1.15, z: stowed ? -0.5 : 0.5 };
      const to = { ...from, z: stowed ? -0.3 : 0.3 };
      expect(shieldContact({ from, to }, { ...intact, weaponState })).toBeDefined();
      const pose = { ...unshielded, weaponState };
      expect(shieldCoverageRadius(pose)).toBe(0);
      expect(shieldContact({ from, to }, pose)).toBeUndefined();
      expect(shieldContact({ from, to }, pose, 0)).toBeUndefined();
    }
  } finally {
    session.dispose();
  }
});

it('rejects authored missing shields and rejects new fields in the earlier observation', () => {
  for (const mode of ['injured', 'legacy'] as const) {
    const authored = createShieldDropScenario(mode);
    authored.entities[0].equipment!.shieldMissing = true;
    expect(() => parseScenario(authored)).toThrow();
  }
  const previous = battle('legacy');
  const enabled = battle();
  try {
    const view = previous.observe('reed');
    expect(() => parseFactionObservation({ ...view, groundShields: [] })).toThrow();
    view.ownEntities[0].equipment!.shieldMissing = true;
    expect(() => parseFactionObservation(view)).toThrow();
    const required = enabled.observe('reed');
    delete required.groundShields;
    expect(() => parseFactionObservation(required)).toThrow();
  } finally {
    previous.dispose();
    enabled.dispose();
  }
});

it('resolves a simultaneous centered strike against the shield before releasing it', () => {
  const scenario = createShieldDropScenario();
  const flank = scenario.entities.find(({ entityId }) => entityId === ENGAGEMENT_ATTACKER_ID)!;
  const center = {
    ...structuredClone(flank),
    entityId: 'hill-centered-striker',
    positionMeters: { x: 0, y: 0, z: 0.95 },
    facingRadians: Math.PI,
  };
  scenario.entities.push(center);
  scenario.groups.find(({ groupId }) => groupId === attackerGroup)!.memberIds.push(center.entityId);
  const session = new BattleSession(battleId, scenario, createRapierSpatialQueries);
  try {
    session.advanceTicks(9);
    expect(session.observe('reed').meleeEvents).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          tick: 9,
          attackerId: flank.entityId,
          result: 'hit',
          region: 'left-arm',
        }),
        expect.objectContaining({ tick: 9, attackerId: center.entityId, result: 'shield-block' }),
      ]),
    );
    expect(session.observe('reed').groundShields).toHaveLength(1);
    exactReplay(session);
  } finally {
    session.dispose();
  }
});

it('keeps the shield on a casualty without a newly disabling arm wound', () => {
  const scenario = createShieldDropScenario('healthy');
  const casualty = scenario.entities.find(({ entityId }) => entityId === ENGAGEMENT_DEFENDER_ID)!;
  casualty.condition!.wounds.push({
    woundId: 'old-torso-trauma',
    kind: 'blunt',
    region: 'torso',
    severity: 0.95,
  });
  const session = new BattleSession(battleId, scenario, createRapierSpatialQueries);
  try {
    session.advanceTicks(9);
    expect(defender(session).condition?.incapacitated).toBe(true);
    expect(defender(session).equipment?.shieldMissing).toBeUndefined();
    expect(session.observe('reed').groundShields).toEqual([]);
    exactReplay(session);
  } finally {
    session.dispose();
  }
});

it('does not disclose a prior hidden release through the later visible shield ID', () => {
  const run = (withEarlierDrop: boolean) => {
    const scenario = createShieldDropScenario();
    const reserveId = 'reed-stance-reserve-1';
    scenario.obstacles!.push({
      obstacleId: 'screen-hidden-shield',
      boundsMeters: { minX: -9.5, maxX: -4.5, minZ: -7, maxZ: -6.5 },
      heightMeters: 3,
    });
    const session = new BattleSession(battleId, scenario, createRapierSpatialQueries);
    try {
      if (withEarlierDrop) {
        // Set an off-screen wound so both runs keep the same stock visible strike at tick nine.
        const authority = session as unknown as {
          entityById: ReadonlyMap<string, LivingEntity>;
          releaseWoundedShields(woundCounts: ReadonlyMap<string, number>): void;
        };
        const reserve = authority.entityById.get(reserveId)!;
        const wounds = reserve.condition!.wounds;
        const previousCount = wounds.length;
        wounds.push({ woundId: 'unseen-arm-cut', kind: 'cut', region: 'left-arm', severity: 1 });
        authority.releaseWoundedShields(new Map([[reserveId, previousCount]]));
        expect(reserve.equipment?.shieldMissing).toBe(true);
        expect(session.observe('hill').groundShields).toEqual([]);
      }
      session.advanceTicks(9);
      const seen = session.observe('hill').groundShields!;
      expect(seen).toHaveLength(1);
      expect(seen[0]).toMatchObject({ droppedTick: 9, positionMeters: { x: 0, y: 0, z: 0 } });
      return seen;
    } finally {
      session.dispose();
    }
  };
  expect(run(true)).toEqual(run(false));
});

it('retains a protective stowed shield through a disabling arm cut in bow mode', () => {
  const scenario = createShieldDropScenario();
  scenario.seed = 136_617;
  scenario.groups.find(({ groupId }) => groupId === attackerGroup)!.initialOrder = { kind: 'hold' };
  const bowGroup = scenario.groups.find(({ groupId }) => groupId === 'reed-stance-defender')!;
  bowGroup.initialOrder = { kind: 'shoot' };
  const archer = scenario.entities.find(({ entityId }) => entityId === ENGAGEMENT_DEFENDER_ID)!;
  archer.equipment!.ranged = {
    bowProfileId: 'norse-yew-bow',
    arrowProfileId: 'norse-iron-arrow',
    quiverProfileId: 'norse-quiver',
  };
  archer.ammunition = { arrowsRemaining: 18 };
  const session = new BattleSession(battleId, scenario, createRapierSpatialQueries);
  try {
    session.advanceTicks(32);
    const before = defender(session);
    const readiness = (defender: LivingEntity) =>
      characterReadiness(defender.equipment!, defender.condition!, defender.ammunition);
    expect(before.weaponState?.mode).toBe('bow');
    expect(readiness(before).shieldControl).toBeGreaterThan(0.4);
    expect(submit(session, 'flank-while-stowed', { kind: 'engage' }).status).toBe('accepted');
    session.advanceTicks(9);
    const wounded = defender(session);
    expect(session.observe('reed').meleeEvents).toContainEqual(
      expect.objectContaining({
        tick: 41,
        attackerId: ENGAGEMENT_ATTACKER_ID,
        targetId: ENGAGEMENT_DEFENDER_ID,
        result: 'hit',
        region: 'left-arm',
      }),
    );
    expect(wounded.weaponState?.mode).toBe('bow');
    expect(wounded.condition!.wounds.at(-1)?.severity).toBeCloseTo(0.5503043036, 8);
    expect(readiness(wounded).shieldControl).toBeLessThan(0.4);
    expect(wounded.equipment?.shieldMissing).toBeUndefined();
    expect(readiness(wounded).totalMassKilograms).toBe(readiness(before).totalMassKilograms);
    expect(session.observe('reed').groundShields).toEqual([]);
    expect(
      shieldContact({ from: { x: 0, y: 1.16, z: -0.5 }, to: { x: 0, y: 1.16, z: -0.3 } }, wounded),
    ).toBeDefined();

    expect(submit(session, 'stop-flanking', { kind: 'hold' }).status).toBe('accepted');
    expect(
      session.submit('reed', {
        schemaVersion: 1,
        battleId,
        commandId: 'return-to-melee',
        groupId: bowGroup.groupId,
        groupRevision: 1,
        issuerFactionId: 'reed',
        order: { kind: 'engage' },
      }).status,
    ).toBe('accepted');
    advanceUntil(session, () => defender(session).weaponState?.mode === 'melee', 120);
    expect(defender(session).condition!.wounds).toEqual(wounded.condition!.wounds);
    expect(defender(session).equipment?.shieldMissing).toBeUndefined();
    expect(session.observe('reed').groundShields).toEqual([]);
    exactReplay(session);
  } finally {
    session.dispose();
  }
});
