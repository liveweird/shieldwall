import { describe, expect, it } from 'vitest';
import type { FactionObservation, LivingEntity } from '../../packages/contracts/src/index.js';
import { createAiCommanderState, decideAi } from '../../packages/simulation/src/ai.js';
import {
  FRANKISH_ARCHERS_RULESET_ID,
  FRANKISH_RULESET_ID,
} from '../../packages/simulation/src/rulesets.js';

function member(entityId: string, x: number, z: number, archer = false): LivingEntity {
  return {
    entityId,
    factionId: 'blue',
    speciesId: 'human',
    capabilities: ['group-movement'],
    positionMeters: { x, y: 0, z },
    facingRadians: 0,
    equipment: {
      weaponProfileId: archer ? 'frankish-sword-v1' : 'frankish-spear-v1',
      shieldProfileId: 'frankish-round-shield-v1',
      ...(archer
        ? {
            ranged: {
              bowProfileId: 'frankish-yew-bow-v1',
              arrowProfileId: 'norse-iron-arrow',
              quiverProfileId: 'frankish-quiver-v1',
            },
          }
        : {}),
    },
    condition: { stamina: 0.9, morale: 0.85, wounds: [] },
    moraleState: { status: 'steady', changedTick: 0, leaderInfluence: 0.5, support: 0.5 },
    ...(archer ? { ammunition: { arrowsRemaining: 12 } } : {}),
  };
}

function observation(tick = 1): FactionObservation {
  const wall = Array.from({ length: 8 }, (_, index) => member(`wall-${index}`, index - 4, 0));
  const bows = Array.from({ length: 3 }, (_, index) => member(`bow-${index}`, 5 + index, -4, true));
  const leader = member('bow-leader', 8, -4);
  return {
    schemaVersion: 1,
    rulesetId: FRANKISH_ARCHERS_RULESET_ID,
    scenarioId: 'bow-support-test',
    battleId: 'bow-support-battle',
    factionId: 'blue',
    tick,
    tickHz: 30,
    ownEntities: [...wall, ...bows, leader],
    ownGroups: [
      {
        groupId: 'wall',
        revision: 1,
        memberIds: wall.map(({ entityId }) => entityId),
        activeOrder: { kind: 'hold' },
        movement: { status: 'holding', changedTick: 0 },
        formation: { filesPerRank: 8, facingRadians: 0 },
      },
      {
        groupId: 'bows',
        revision: 1,
        memberIds: [...bows, leader].map(({ entityId }) => entityId),
        activeOrder: { kind: 'shoot' },
        movement: { status: 'holding', changedTick: 0 },
        formation: { filesPerRank: 4, facingRadians: 0 },
      },
    ],
    enemyContacts: [
      {
        entityId: 'enemy',
        observedTick: tick,
        visibility: 'visible',
        positionMeters: { x: 6, y: 0, z: 20 },
        facingRadians: Math.PI,
      },
    ],
    projectiles: [],
    arenaBoundsMeters: { minX: -30, maxX: 30, minZ: -30, maxZ: 30 },
    obstacles: [],
  };
}

function wallAction(input: FactionObservation, doctrine?: 'bow-support') {
  return decideAi(input, createAiCommanderState(), [], undefined, [], doctrine).decisions.find(
    ({ groupId }) => groupId === 'wall',
  );
}

describe('L04 observation-bound bow support doctrine', () => {
  it('holds a melee line while nearby archers have a visible clear shot, only when selected', () => {
    const input = observation();
    const common = decideAi(input, createAiCommanderState(), []);
    const supported = decideAi(input, createAiCommanderState(), [], undefined, [], 'bow-support');
    expect(common.decisions.find(({ groupId }) => groupId === 'wall')?.action).not.toBe('hold');
    expect(supported.decisions.find(({ groupId }) => groupId === 'wall')).toMatchObject({
      action: 'hold',
      reason: expect.stringContaining('nearby archers'),
    });
    expect(supported.decisions.find(({ groupId }) => groupId === 'bows')?.action).toBe('shoot');
    expect(wallAction({ ...input, rulesetId: FRANKISH_RULESET_ID }, 'bow-support')).toEqual(
      wallAction({ ...input, rulesetId: FRANKISH_RULESET_ID }),
    );
  });

  it('releases the hold when arrows, a visible lane, or safety disappear', () => {
    const first = decideAi(
      observation(),
      createAiCommanderState(),
      [],
      undefined,
      [],
      'bow-support',
    );
    expect(first.decisions.find(({ groupId }) => groupId === 'wall')?.action).toBe('hold');
    const empty = observation(2);
    for (const entity of empty.ownEntities)
      if (entity.ammunition) entity.ammunition.arrowsRemaining = 0;
    expect(
      decideAi(empty, first.state, [], undefined, [], 'bow-support').decisions.find(
        ({ groupId }) => groupId === 'wall',
      )?.action,
    ).not.toBe('hold');

    const blocked = observation(2);
    blocked.obstacles = [
      {
        obstacleId: 'screen',
        boundsMeters: { minX: 4, maxX: 9, minZ: 8, maxZ: 9 },
        heightMeters: 3,
      },
    ];
    expect(
      decideAi(blocked, first.state, [], undefined, [], 'bow-support').decisions.find(
        ({ groupId }) => groupId === 'wall',
      )?.action,
    ).not.toBe('hold');

    const close = observation(2);
    close.enemyContacts[0].positionMeters = { x: 0, y: 0, z: 7 };
    expect(
      decideAi(close, first.state, [], undefined, [], 'bow-support').decisions.find(
        ({ groupId }) => groupId === 'wall',
      )?.action,
    ).not.toBe('hold');
  });

  it('does not turn a last-seen contact into a bow support opportunity', () => {
    const fog = observation();
    fog.enemyContacts[0].visibility = 'last-seen';
    expect(wallAction(fog, 'bow-support')).toEqual(wallAction(fog));
  });

  it('keeps shared wall decisions until the bow group is on a Shoot order', () => {
    const marching = observation();
    marching.ownGroups[1].activeOrder = { kind: 'move', destinationMeters: { x: 8, z: 2 } };
    expect(wallAction(marching, 'bow-support')).toEqual(wallAction(marching));
  });

  it('keeps shared wall decisions when the bow group needs to rally', () => {
    const tired = observation(11);
    for (const entity of tired.ownEntities) {
      if (entity.entityId.startsWith('bow-')) entity.condition!.stamina = 0.4;
    }
    // The commander has not reached the next scheduled update of its advance plan.
    const previous = { ...createAiCommanderState(), plan: 'advance' as const };
    const result = decideAi(tired, previous, [], undefined, [], 'bow-support');
    expect(result.decisions.find(({ groupId }) => groupId === 'bows')?.action).toBe('rally');
    expect(result.decisions).toEqual(decideAi(tired, previous, []).decisions);
  });

  it('ends a support pause after two seconds before considering another pause', () => {
    const first = decideAi(
      observation(),
      createAiCommanderState(),
      [],
      undefined,
      [],
      'bow-support',
    );
    const expired = decideAi(observation(61), first.state, [], undefined, [], 'bow-support');
    expect(expired.decisions.find(({ groupId }) => groupId === 'wall')?.action).not.toBe('hold');
    const cooling = decideAi(observation(71), expired.state, [], undefined, [], 'bow-support');
    expect(cooling.decisions.find(({ groupId }) => groupId === 'wall')?.action).not.toBe('hold');
  });
});
