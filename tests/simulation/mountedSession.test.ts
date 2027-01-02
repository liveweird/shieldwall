import fc from 'fast-check';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  parseFactionObservation,
  parseReplayTrace,
  type CommandOrder,
  type Scenario,
} from '../../packages/contracts/src/index.js';
import {
  createMountedScenario,
  MOUNTED_GROUP_ID,
  MOUNTED_HORSE_ID,
  MOUNTED_RIDER_ID,
  MOUNTED_TARGET,
} from '../../packages/simulation/src/mountedScenario.js';
import { createMountedChargeScenario } from '../../packages/simulation/src/mountedChargeScenario.js';
import { FixedTickScheduler } from '../../packages/simulation/src/clock.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { calculateRoutePreview } from '../../src/command/routePreview.js';

const BATTLE_ID = 'mounted-session';
const MOUNT = {
  kind: 'mount',
  riderEntityId: MOUNTED_RIDER_ID,
  horseEntityId: MOUNTED_HORSE_ID,
} as const;
const DISMOUNT = { kind: 'dismount', riderEntityId: MOUNTED_RIDER_ID } as const;
const CHARGE = { kind: 'move', destinationMeters: MOUNTED_TARGET, style: 'charge' } as const;

beforeAll(initializeRapier);

function command(
  session: BattleSession,
  order: CommandOrder,
  id: string,
  groupId = MOUNTED_GROUP_ID,
  factionId = 'reed',
) {
  const group = session.observe(factionId).ownGroups.find((group) => group.groupId === groupId)!;
  return session.submit(factionId, {
    schemaVersion: 1,
    battleId: BATTLE_ID,
    issuerFactionId: factionId,
    commandId: id,
    groupId,
    groupRevision: group.revision,
    order,
  });
}

function battle(scenario = createMountedScenario()) {
  return new BattleSession(BATTLE_ID, scenario, createRapierSpatialQueries);
}

function rider(session: BattleSession) {
  return session.observe('reed').ownEntities.find(({ entityId }) => entityId === MOUNTED_RIDER_ID)!;
}

function horse(session: BattleSession) {
  return session.exportTrace().finalAnimals!.find(({ entityId }) => entityId === MOUNTED_HORSE_ID)!;
}

function replay(session: BattleSession) {
  const trace = parseReplayTrace(session.exportTrace());
  const loaded = replayTrace(trace, createRapierSpatialQueries);
  try {
    expect(loaded.exportTrace()).toEqual(trace);
  } finally {
    loaded.dispose();
  }
}

function secondRider(scenario: Scenario, sameGroup = false) {
  scenario.entities.push({
    ...structuredClone(scenario.entities[0]),
    entityId: 'second-rider',
    positionMeters: { x: 2, y: 0, z: 9 },
    facingRadians: 1.5 * Math.PI,
  });
  if (sameGroup) scenario.groups[0].memberIds.push('second-rider');
  else
    scenario.groups.push({
      factionId: 'reed',
      groupId: 'second-group',
      memberIds: ['second-rider'],
    });
  return scenario;
}

describe('S25 mounted battle session', () => {
  it('previews open ground and the mounted clearance at the arena edge', () => {
    const session = battle();
    try {
      expect(command(session, MOUNT, 'mount').status).toBe('accepted');
      session.advanceTicks(25);
      const observed = session.observe('reed');
      expect(observed.mounts?.[0]?.phase).toBe('mounted');
      const edge = { x: 0, z: 15 };
      const clear = { x: 0, z: 0 };
      expect(calculateRoutePreview(observed, MOUNTED_GROUP_ID, edge)?.kind).toBe('unreachable');
      expect(calculateRoutePreview(observed, MOUNTED_GROUP_ID, clear)?.kind).toBe('formation');
      expect(command(session, { kind: 'move', destinationMeters: edge }, 'edge').status).toBe(
        'accepted',
      );
      session.advanceTicks(1);
      expect(session.observe('reed').ownGroups[0].movement).toMatchObject({
        status: 'blocked',
        reason: 'no-route',
      });
      expect(command(session, { kind: 'move', destinationMeters: clear }, 'clear').status).toBe(
        'accepted',
      );
      session.advanceTicks(180);
      expect(session.observe('reed').ownGroups[0].movement?.status).toBe('arrived');
    } finally {
      session.dispose();
    }
  });

  it.each([false, true])('clears explicit ranks when mounting in a mixed group (%s)', (mixed) => {
    const scenario = createMountedScenario();
    if (mixed) {
      secondRider(scenario, true);
      scenario.entities[2].positionMeters = { x: 1, y: 0, z: 11 };
      scenario.entities[2].facingRadians = Math.PI;
    }
    const session = battle(scenario);
    const rankedForm = {
      kind: 'form',
      formation: { filesPerRank: mixed ? 2 : 1, facingRadians: Math.PI, rankCount: 1 },
    } as const;
    try {
      expect(command(session, rankedForm, 'foot-ranks').status).toBe('accepted');
      session.advanceTicks(1);
      expect(session.observe('reed').ownGroups[0].formation).toEqual(rankedForm.formation);
      expect(command(session, MOUNT, 'mount-from-ranks').status).toBe('accepted');
      session.advanceTicks(1);
      expect(session.observe('reed').ownGroups[0].activeOrder).toEqual({ kind: 'hold' });
      expect(session.observe('reed').ownGroups[0].formation).toBeUndefined();
      expect(command(session, rankedForm, 'mounting-ranks')).toMatchObject({
        status: 'rejected',
        reason: 'unsupported-order',
      });
      session.advanceTicks(24);
      expect(session.observe('reed').mounts?.[0].phase).toBe('mounted');
      expect(command(session, rankedForm, 'mounted-ranks')).toMatchObject({
        status: 'rejected',
        reason: 'unsupported-order',
      });
    } finally {
      session.dispose();
    }
  });

  it('reserves an eligible nearby horse exclusively, seats the winner, then lands them after dismount', () => {
    const session = battle(secondRider(createMountedScenario()));
    try {
      expect(command(session, CHARGE, 'foot-charge')).toMatchObject({
        status: 'rejected',
        reason: 'unsupported-order',
      });
      expect(command(session, MOUNT, 'mount-first').status).toBe('accepted');
      expect(
        command(
          session,
          { ...MOUNT, riderEntityId: 'second-rider' },
          'mount-second',
          'second-group',
        ).status,
      ).toBe('accepted');
      expect(session.advanceTicks(1)).toMatchObject([
        { status: 'cancelled', reason: 'mount-unavailable' },
      ]);
      const observed = parseFactionObservation(session.observe('reed'));
      expect(observed.mounts).toEqual([
        {
          riderEntityId: MOUNTED_RIDER_ID,
          horseEntityId: MOUNTED_HORSE_ID,
          phase: 'mounting',
          completeTick: 25,
        },
      ]);
      expect(rider(session).positionMeters.y).toBe(0);
      expect(session.advanceTicks(24)).toMatchObject([{ status: 'executed', executeTick: 25 }]);
      expect(session.observe('reed').mounts?.[0].phase).toBe('mounted');
      expect(rider(session).positionMeters.y).toBeCloseTo(horse(session).positionMeters.y + 0.45);
      expect(command(session, DISMOUNT, 'dismount').status).toBe('accepted');
      session.advanceTicks(18);
      expect(session.observe('reed').mounts?.[0].phase).toBe('dismounting');
      session.advanceTicks(1);
      expect(session.observe('reed').mounts).toEqual([]);
      expect(rider(session).positionMeters.y).toBe(0);
      expect(
        Math.hypot(
          rider(session).positionMeters.x - horse(session).positionMeters.x,
          rider(session).positionMeters.z - horse(session).positionMeters.z,
        ),
      ).toBeGreaterThan(1.54);
      replay(session);
    } finally {
      session.dispose();
    }
  });

  it('tracks identities across generated mount, dismount, split and merge sequences', () => {
    fc.assert(
      fc.property(
        fc.array(fc.constantFrom('mount', 'dismount', 'split', 'merge'), {
          minLength: 4,
          maxLength: 14,
        }),
        (operations) => {
          const session = battle(secondRider(createMountedScenario(), true));
          try {
            for (const [index, operation] of operations.entries()) {
              const observation = session.observe('reed');
              const riderGroup = observation.ownGroups.find(({ memberIds }) =>
                memberIds.includes(MOUNTED_RIDER_ID),
              )!;
              const companionGroup = observation.ownGroups.find(({ memberIds }) =>
                memberIds.includes('second-rider'),
              )!;
              let order: CommandOrder | undefined;
              if (operation === 'mount') order = MOUNT;
              if (operation === 'dismount') order = DISMOUNT;
              if (operation === 'split' && riderGroup === companionGroup)
                order = {
                  kind: 'split',
                  memberIds: [MOUNTED_RIDER_ID],
                  newGroupId: `${observation.groupCreationPrefix}rider-${index}`,
                };
              if (operation === 'merge' && riderGroup !== companionGroup)
                order = {
                  kind: 'merge',
                  sourceGroupId: companionGroup.groupId,
                  sourceGroupRevision: companionGroup.revision,
                };
              if (order) command(session, order, `generated-${index}`, riderGroup.groupId);
              session.advanceTicks(13);
              const current = session.observe('reed');
              expect(current.ownGroups.flatMap(({ memberIds }) => memberIds).sort()).toEqual(
                [MOUNTED_RIDER_ID, 'second-rider'].sort(),
              );
              expect(current.mounts!.length).toBeLessThanOrEqual(1);
              expect(horse(session).entityId).toBe(MOUNTED_HORSE_ID);
              const seated = current.mounts?.[0] && current.mounts[0].phase !== 'mounting';
              expect(rider(session).positionMeters.y).toBeCloseTo(seated ? 0.45 : 0);
            }
            replay(session);
          } finally {
            session.dispose();
          }
        },
      ),
      { seed: 25, numRuns: 18 },
    );
  });

  it('rides around the solid barricade and delivers physical weapon contact in the open approach', () => {
    const samples = (layout: 'open' | 'barricaded') => {
      const session = battle(createMountedScenario(layout));
      try {
        expect(command(session, MOUNT, 'mount').status).toBe('accepted');
        session.advanceTicks(30);
        expect(command(session, CHARGE, 'charge').status).toBe('accepted');
        let peakSpeed = 0;
        let maximumSideTravel = 0;
        for (let tick = 0; tick < 360; tick++) {
          session.advanceTicks(1);
          const current = horse(session);
          peakSpeed = Math.max(peakSpeed, current.speedMetersPerSecond);
          maximumSideTravel = Math.max(maximumSideTravel, Math.abs(current.positionMeters.x));
          expect(rider(session).positionMeters).toMatchObject({
            x: current.positionMeters.x,
            z: current.positionMeters.z,
          });
        }
        expect(horse(session).positionMeters.z).toBeLessThan(-5);
        if (layout === 'open')
          expect(
            session
              .observe('reed')
              .meleeEvents?.some(
                (event) =>
                  event.attackerId === MOUNTED_RIDER_ID &&
                  (event.result === 'hit' || event.result === 'shield-block'),
              ),
          ).toBe(true);
        replay(session);
        return { peakSpeed, maximumSideTravel };
      } finally {
        session.dispose();
      }
    };
    const open = samples('open');
    const blocked = samples('barricaded');
    expect(open.maximumSideTravel).toBeLessThan(0.1);
    expect(blocked.maximumSideTravel).toBeGreaterThan(4.5);
    expect(open.peakSpeed).toBeGreaterThan(3);
    expect(blocked.peakSpeed).toBeGreaterThan(3);
  });

  it('shows only the rider above an intervening screen and keeps the horse condition private', () => {
    const scenario = createMountedScenario('barricaded');
    scenario.obstacles![0].heightMeters = 1.72;
    const session = battle(scenario);
    try {
      command(session, MOUNT, 'mount');
      session.advanceTicks(30);
      expect(session.observe('hill').enemyContacts).toMatchObject([
        { entityId: MOUNTED_RIDER_ID, visibility: 'visible' },
      ]);
      expect(session.observe('hill').mounts).toEqual([]);
      expect(session.observe('hill').animalContacts).toEqual([]);
      expect(session.observe('reed').animalContacts).toMatchObject([
        {
          entityId: MOUNTED_HORSE_ID,
          ownHorseCondition: { staminaFraction: 1, fearFraction: 0, injuryFraction: 0 },
        },
      ]);
    } finally {
      session.dispose();
    }
  });

  it('releases the horse and puts the incapacitated rider on the ground', () => {
    const scenario = createMountedScenario();
    const condition = scenario.entities[0].condition!;
    condition.bloodLossFraction = 0.41974;
    condition.wounds = [
      { woundId: 'old-wound', kind: 'puncture', region: 'left-arm', severity: 0.1 },
    ];
    const session = battle(scenario);
    try {
      command(session, MOUNT, 'mount');
      session.advanceTicks(30);
      expect(session.observe('reed').mounts?.[0].phase).toBe('mounted');
      session.advanceTicks(25);
      expect(rider(session).condition?.incapacitated).toBe(true);
      expect(rider(session).positionMeters.y).toBe(0);
      expect(session.observe('reed').mounts).toEqual([]);
      expect(session.observe('reed').ownGroups).toEqual([]);
      expect(horse(session).injuryFraction).toBe(0);
      replay(session);
    } finally {
      session.dispose();
    }
  });

  it('releases a frightened and injured horse while the rider remains commandable', () => {
    const scenario = createMountedScenario();
    const patch = scenario.fire!.patches[0];
    patch.positionMeters = { x: 0, z: 9 };
    patch.ignitionTick = 42;
    const session = battle(scenario);
    try {
      command(session, MOUNT, 'mount');
      session.advanceTicks(30);
      expect(session.observe('reed').mounts?.[0].phase).toBe('mounted');
      session.advanceTicks(60);
      expect(session.observe('reed').mounts).toEqual([]);
      expect(session.observe('reed').ownGroups[0].memberIds).toEqual([MOUNTED_RIDER_ID]);
      expect(horse(session).injuryFraction).toBeGreaterThan(0);
      expect(rider(session).positionMeters.y).toBe(0);
      replay(session);
    } finally {
      session.dispose();
    }
  });

  it('lands the rider when simultaneous melee contacts incapacitate the horse', () => {
    const scenario = createMountedScenario();
    const opponent = scenario.entities[1];
    delete opponent.ammunition;
    opponent.equipment = { weaponProfileId: 'norse-spear', shieldProfileId: 'norse-round-shield' };
    opponent.positionMeters = { x: 0, y: 0, z: 7.3 };
    for (const [index, x] of [-1.7, 1.7].entries()) {
      const entityId = `hill-side-${index}`;
      scenario.entities.push({
        ...structuredClone(opponent),
        entityId,
        positionMeters: { x, y: 0, z: 9 },
        facingRadians: x < 0 ? Math.PI / 2 : 1.5 * Math.PI,
      });
      scenario.groups[1].memberIds.push(entityId);
    }
    const session = battle(scenario);
    try {
      command(session, MOUNT, 'mount');
      session.advanceTicks(30);
      expect(command(session, { kind: 'engage' }, 'engage', 'hill-foot', 'hill').status).toBe(
        'accepted',
      );
      session.advanceTicks(40);
      expect(horse(session).activity).toBe('incapacitated');
      expect(session.observe('reed').mounts).toEqual([]);
      expect(session.observe('reed').ownGroups[0].memberIds).toEqual([MOUNTED_RIDER_ID]);
      expect(rider(session).positionMeters.y).toBe(0);
      expect(rider(session).condition?.wounds).toEqual([]);
      expect(
        session
          .observe('hill')
          .meleeEvents?.some(
            ({ result, targetId }) => result === 'hit' && targetId === MOUNTED_HORSE_ID,
          ),
      ).toBe(true);
      replay(session);
    } finally {
      session.dispose();
    }
  });

  it('produces the same mounted trace after pause at 1×, 2× and 4×', () => {
    const run = (rate: 1 | 2 | 4) => {
      const clock = new FixedTickScheduler(0, 0);
      const session = battle();
      try {
        command(session, MOUNT, 'mount');
        session.advanceTicks(clock.pulse(150).steps);
        expect(session.tick).toBe(0);
        clock.setRate(rate, 150);
        for (let now = 155; session.tick < 250; now += 5) {
          session.advanceTicks(clock.pulse(now).steps);
          if (session.tick === 30 && session.commandOutcomes('reed').length === 1)
            command(session, CHARGE, 'charge');
        }
        return session.exportTrace();
      } finally {
        session.dispose();
      }
    };
    const normal = run(1);
    expect(normal.commands).toHaveLength(2);
    expect(run(2)).toEqual(normal);
    expect(run(4)).toEqual(normal);
  });

  it('lets infantry pass through a narrow gap without reporting arrival for a blocked horse', () => {
    const scenario = secondRider(createMountedScenario(), true);
    scenario.obstacles = [
      {
        obstacleId: 'west',
        boundsMeters: { minX: -18, maxX: -0.75, minZ: 0, maxZ: 1 },
        heightMeters: 1.3,
      },
      {
        obstacleId: 'east',
        boundsMeters: { minX: 0.75, maxX: 18, minZ: 0, maxZ: 1 },
        heightMeters: 1.3,
      },
    ];
    const session = battle(scenario);
    try {
      command(session, MOUNT, 'mount');
      session.advanceTicks(30);
      expect(
        command(session, { kind: 'move', destinationMeters: { x: 0, z: -5 } }, 'cross').status,
      ).toBe('accepted');
      session.advanceTicks(450);
      const observation = session.observe('reed');
      expect(
        observation.ownEntities.find(({ entityId }) => entityId === 'second-rider')?.positionMeters
          .z,
      ).toBeLessThan(-4);
      expect(observation.ownGroups[0].movement).toMatchObject({ status: 'blocked' });
      expect(horse(session).positionMeters.z).toBeGreaterThan(1);
      expect(observation.mounts?.[0].phase).toBe('mounted');
    } finally {
      session.dispose();
    }
  });
});

describe('targeted mounted Attack', () => {
  const attack = { kind: 'attack', targetEntityId: 'hill-foot-1' } as const;

  it('rejects a weapon too short for the mounted approach clearance', () => {
    const scenario = createMountedScenario();
    const rider = scenario.entities.find(({ entityId }) => entityId === MOUNTED_RIDER_ID)!;
    rider.equipment = { ...rider.equipment!, weaponProfileId: 'norse-axe' };
    const session = battle(scenario);
    try {
      expect(command(session, MOUNT, 'mount').status).toBe('accepted');
      session.advanceTicks(25);
      expect(session.observe('reed').mounts?.[0]?.phase).toBe('mounted');
      expect(command(session, attack, 'short-weapon')).toMatchObject({
        status: 'rejected',
        reason: 'unsupported-order',
      });
    } finally {
      session.dispose();
    }
  });

  it.each([createMountedScenario, createMountedChargeScenario])(
    'pursues a moving opponent past a nearer decoy in %s and makes ordinary weapon contact',
    (createScenario) => {
      const scenario = createScenario();
      const opponent = scenario.entities[1];
      scenario.entities.push({
        ...structuredClone(opponent),
        entityId: 'hill-decoy',
        positionMeters: { x: 2.4, y: 0, z: 1 },
      });
      scenario.groups.push({ factionId: 'hill', groupId: 'decoy', memberIds: ['hill-decoy'] });
      const session = battle(scenario);
      try {
        expect(command(session, attack, 'foot-attack')).toMatchObject({
          status: 'rejected',
          reason: 'unsupported-order',
        });
        expect(command(session, MOUNT, 'mount').status).toBe('accepted');
        session.advanceTicks(25);
        expect(
          command(
            session,
            { kind: 'queue-attack', targetEntityId: attack.targetEntityId },
            'legacy',
          ),
        ).toMatchObject({
          status: 'rejected',
          reason: 'unsupported-order',
        });
        expect(
          command(session, { ...attack, targetEntityId: MOUNTED_RIDER_ID }, 'friendly'),
        ).toMatchObject({
          status: 'rejected',
          reason: 'target-unavailable',
        });
        expect(command(session, attack, 'pursuit').status).toBe('accepted');
        expect(
          command(
            session,
            { kind: 'move', destinationMeters: { x: -5, z: -9 } },
            'evade',
            'hill-foot',
            'hill',
          ).status,
        ).toBe('accepted');
        session.advanceTicks(1);
        const { ownGroups } = parseFactionObservation(session.observe('reed'));
        expect(ownGroups[0]).toMatchObject({
          activeOrder: { kind: 'hold' },
          mountedAttackTargetId: attack.targetEntityId,
        });
        for (let index = 0; index < 410; index += 1) {
          if (
            session
              .observe('reed')
              .meleeEvents?.some(
                ({ attackerId, result }) => attackerId === MOUNTED_RIDER_ID && result === 'hit',
              )
          )
            break;
          session.advanceTicks(1);
        }
        const events = session
          .observe('reed')
          .meleeEvents?.filter(({ attackerId }) => attackerId === MOUNTED_RIDER_ID);
        expect(events).toContainEqual(
          expect.objectContaining({ result: 'hit', targetId: attack.targetEntityId }),
        );
        expect(
          events?.every(
            (event) =>
              event.targetId === attack.targetEntityId && event.mountedCharge === undefined,
          ),
        ).toBe(true);
        replay(session);
      } finally {
        session.dispose();
      }
    },
  );

  it('stops pursuit when the target is hidden, including on the execution tick', () => {
    for (const fogTick of [26, 40]) {
      const scenario = createMountedScenario();
      const { forcing } = scenario.environment!.keyframes[0];
      scenario.environment!.keyframes.push(
        { tick: fogTick - 1, forcing },
        {
          tick: fogTick,
          forcing: { ...forcing, meteorologicalOpticalRangeMeters: 5 },
        },
      );
      const session = battle(scenario);
      try {
        command(session, MOUNT, 'mount');
        session.advanceTicks(25);
        expect(command(session, attack, 'before-fog').status).toBe('accepted');
        const outcomes = session.advanceTicks(fogTick - 25);
        expect(outcomes.find(({ commandId }) => commandId === 'before-fog')).toMatchObject(
          fogTick === 26
            ? { status: 'cancelled', reason: 'target-unavailable' }
            : { status: 'executed' },
        );
        expect(session.observe('reed').ownGroups[0].mountedAttackTargetId).toBeUndefined();
        session.advanceTicks(35);
        expect(horse(session).routeMeters).toEqual([]);
        expect(horse(session).speedMetersPerSecond).toBe(0);
      } finally {
        session.dispose();
      }
    }
  });

  it('clears pursuit on a replacement and never transfers the horse path after dismount', () => {
    const session = battle();
    try {
      command(session, MOUNT, 'mount');
      session.advanceTicks(25);
      for (const [index, order] of (
        [
          { kind: 'hold' },
          CHARGE,
          { kind: 'move', destinationMeters: { x: 0, z: 5 } },
          DISMOUNT,
        ] as const
      ).entries()) {
        expect(command(session, attack, `pursue-${index}`).status).toBe('accepted');
        session.advanceTicks(12);
        expect(session.observe('reed').ownGroups[0].mountedAttackTargetId).toBe(
          attack.targetEntityId,
        );
        expect(command(session, order, `replace-${index}`).status).toBe('accepted');
        session.advanceTicks(1);
        expect(session.observe('reed').ownGroups[0].mountedAttackTargetId).toBeUndefined();
      }
      session.advanceTicks(60);
      expect(session.observe('reed').mounts ?? []).toEqual([]);
      const landed = rider(session).positionMeters;
      session.advanceTicks(35);
      expect(rider(session).positionMeters).toEqual(landed);
      expect(session.observe('reed').ownGroups[0].activeOrder.kind).toBe('hold');
    } finally {
      session.dispose();
    }
  });
});
