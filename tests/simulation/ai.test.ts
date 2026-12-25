import { describe, expect, it, vi } from 'vitest';

import {
  parseCommand,
  type CommandOutcome,
  type FactionObservation,
  type LivingEntity,
} from '../../packages/contracts/src/index.js';
import { createAiCommanderState, decideAi } from '../../packages/simulation/src/ai.js';
import { TerrainModel } from '../../packages/simulation/src/terrain.js';

function warrior(
  entityId: string,
  factionId: string,
  x: number,
  z: number,
  overrides: Partial<LivingEntity> = {},
): LivingEntity {
  return {
    entityId,
    factionId,
    speciesId: 'human',
    capabilities: ['group-movement'],
    positionMeters: { x, y: 0, z },
    facingRadians: factionId === 'blue' ? 0 : Math.PI,
    equipment: {
      weaponProfileId: 'norse-spear',
      shieldProfileId: 'norse-round-shield',
    },
    condition: { stamina: 0.9, morale: 0.8, wounds: [] },
    moraleState: { status: 'steady', changedTick: 0, leaderInfluence: 0.5, support: 0.5 },
    ...overrides,
  };
}

function observation(tick = 1): FactionObservation {
  const ownEntities = [
    warrior('blue-1', 'blue', -1.2, 0),
    warrior('blue-2', 'blue', -0.4, 0),
    warrior('blue-3', 'blue', 0.4, 0),
    warrior('blue-4', 'blue', 1.2, 0),
    warrior('blue-5', 'blue', -0.4, -4),
    warrior('blue-6', 'blue', 0.4, -4),
  ];
  return {
    schemaVersion: 1,
    scenarioId: 'ai-test',
    factionId: 'blue',
    tick,
    tickHz: 30,
    ownEntities,
    ownGroups: [
      {
        groupId: 'blue-front',
        revision: 3,
        memberIds: ['blue-1', 'blue-2', 'blue-3', 'blue-4'],
        movementMemberIds: ['blue-1', 'blue-2', 'blue-3', 'blue-4'],
        activeOrder: { kind: 'hold' },
        movement: { status: 'holding', changedTick: 0 },
        formation: { filesPerRank: 4, facingRadians: 0 },
        cohesion: 0.9,
      },
      {
        groupId: 'blue-reserve',
        revision: 2,
        memberIds: ['blue-5', 'blue-6'],
        movementMemberIds: ['blue-5', 'blue-6'],
        activeOrder: { kind: 'hold' },
        movement: { status: 'holding', changedTick: 0 },
        formation: { filesPerRank: 2, facingRadians: 0 },
        cohesion: 0.9,
      },
    ],
    enemyContacts: [
      {
        entityId: 'red-1',
        observedTick: tick,
        visibility: 'visible',
        positionMeters: { x: 0, y: 0, z: 20 },
        facingRadians: Math.PI,
        equipment: {
          weaponProfileId: 'norse-spear',
          shieldProfileId: 'norse-round-shield',
        },
        moraleStatus: 'steady',
      },
    ],
    battleId: 'battle-ai',
    arenaBoundsMeters: { minX: -30, maxX: 30, minZ: -30, maxZ: 30 },
    obstacles: [],
  };
}

function atTick(value: FactionObservation, tick: number): FactionObservation {
  const next = structuredClone(value);
  next.tick = tick;
  for (const contact of next.enemyContacts) contact.observedTick = tick;
  return next;
}

describe('S15 observation-based tactical commander', () => {
  it('is deterministic, order-stable and emits faction-scoped legal commands on tick one', () => {
    const input = observation();
    const reordered = structuredClone(input);
    reordered.ownGroups.reverse();
    reordered.ownEntities.reverse();
    const first = decideAi(input, createAiCommanderState(), []);
    const second = decideAi(reordered, createAiCommanderState(), []);

    expect(second).toEqual(first);
    expect(first.decisions.map((decision) => decision.groupId)).toEqual([
      'blue-front',
      'blue-reserve',
    ]);
    expect(first.decisions).toHaveLength(2);
    expect(new Set(first.decisions.map((decision) => decision.groupId)).size).toBe(2);
    expect(first.decisions.every((decision) => decision.tick === 1)).toBe(true);
    expect(
      first.decisions.every((decision) =>
        decision.candidates.every((candidate) => candidate.score >= 0 && candidate.score <= 1),
      ),
    ).toBe(true);
    expect(first.commands.map((command) => command.commandId)).toEqual(['ai-1-0']);
    expect(first.commands[0]).toMatchObject({
      battleId: 'battle-ai',
      issuerFactionId: 'blue',
      groupId: 'blue-front',
      groupRevision: 3,
      order: { kind: 'move' },
    });
    expect(parseCommand(first.commands[0])).toEqual(first.commands[0]);
    if (first.commands[0].order.kind !== 'move') throw new Error('Expected advance move');
    expect(first.commands[0].order.destinationMeters.z).toBeGreaterThan(0);
    expect(first.commands[0].order.destinationMeters.z).toBeLessThan(20);
  });

  it('approaches a stable local contact cluster instead of averaging a distant wing', () => {
    const input = observation();
    input.enemyContacts.push({
      ...input.enemyContacts[0],
      entityId: 'red-wing',
      positionMeters: { x: 20, y: 0, z: 20 },
    });

    const result = decideAi(input, createAiCommanderState(), []);
    const order = result.commands.find(({ groupId }) => groupId === 'blue-front')?.order;
    if (order?.kind !== 'move') throw new Error('Expected advance move');
    expect(Math.abs(order.destinationMeters.x)).toBeLessThan(2);
  });

  it('honors the 1+10n cadence and commitment without repeating an identical order', () => {
    const initial = decideAi(observation(), createAiCommanderState(), []);

    const offCadence = decideAi(atTick(observation(), 2), initial.state, []);
    expect(offCadence.commands).toEqual([]);
    expect(offCadence.decisions).toEqual([]);

    const nextEvaluation = decideAi(atTick(observation(), 11), offCadence.state, []);
    expect(nextEvaluation.commands).toEqual([]);
    expect(nextEvaluation.decisions.find(({ groupId }) => groupId === 'blue-front')).toMatchObject({
      action: 'advance',
      committedUntilTick: 91,
    });
  });

  it('overrides commitment to withdraw from pressure within the seven metre safety radius', () => {
    const initial = decideAi(observation(), createAiCommanderState(), []);
    const pressured = atTick(observation(), 2);
    pressured.enemyContacts[0].positionMeters.z = 6.5;
    pressured.enemyContacts[0].moraleStatus = 'routing';
    for (const entity of pressured.ownEntities.slice(0, 4)) {
      entity.condition = { stamina: 0.15, morale: 0.8, wounds: [] };
      entity.moraleState = {
        status: 'steady',
        changedTick: 2,
        leaderInfluence: 0.2,
        support: 0.2,
      };
    }

    const result = decideAi(pressured, initial.state, []);
    const front = result.decisions.find(({ groupId }) => groupId === 'blue-front');
    expect(front).toMatchObject({ plan: 'advance', action: 'withdraw' });
    expect(front?.reason).toContain('pressure');
    const command = result.commands.find(({ groupId }) => groupId === 'blue-front');
    expect(command?.order).toMatchObject({ kind: 'move', style: 'withdraw' });
    if (command?.order.kind !== 'move') throw new Error('Expected withdrawal move');
    expect(command.order.destinationMeters.z).toBeLessThan(0);
    expect(result.decisions.some(({ groupId }) => groupId === 'blue-reserve')).toBe(false);
    expect(result.commands.some(({ groupId }) => groupId === 'blue-reserve')).toBe(false);
  });

  it('invalidates a failed command immediately and retries with the current observation', () => {
    const initial = decideAi(observation(), createAiCommanderState(), []);
    const failed: CommandOutcome = {
      schemaVersion: 1,
      commandId: 'ai-1-0',
      status: 'rejected',
      rejectedTick: 1,
      reason: 'outside-arena',
    };

    const result = decideAi(atTick(observation(), 2), initial.state, [failed]);
    expect(result.commands).toHaveLength(1);
    expect(result.commands[0]).toMatchObject({
      commandId: 'ai-2-0',
      groupId: 'blue-front',
    });
    expect(result.decisions[0].reason).toContain('failed');
  });

  it('invalidates commitment when group revision or participation changes', () => {
    const initial = decideAi(observation(), createAiCommanderState(), []);
    const changed = atTick(observation(), 2);
    changed.ownGroups[0].revision = 4;
    changed.ownGroups[0].movementMemberIds = ['blue-1', 'blue-2', 'blue-3'];

    const result = decideAi(changed, initial.state, []);
    expect(result.decisions.map(({ groupId }) => groupId)).toContain('blue-front');
    expect(result.decisions.find(({ groupId }) => groupId === 'blue-front')?.reason).toContain(
      'changed',
    );
    expect(result.commands[0]?.groupRevision).toBe(4);
  });

  it('reassesses a revision change without reissuing a still-appropriate standing engage', () => {
    const close = observation();
    close.enemyContacts[0].positionMeters.z = 1.4;
    const initial = decideAi(close, createAiCommanderState(), []);
    const revised = atTick(close, 2);
    revised.ownGroups[0].revision = 4;
    revised.ownGroups[0].activeOrder = { kind: 'engage' };

    const result = decideAi(revised, initial.state, []);
    expect(result.decisions.find(({ groupId }) => groupId === 'blue-front')).toMatchObject({
      action: 'engage',
      groupRevision: 4,
    });
    expect(result.commands.filter(({ groupId }) => groupId === 'blue-front')).toEqual([]);
  });

  it('observes arrival and engages a visible target in plausible weapon reach', () => {
    const initial = decideAi(observation(), createAiCommanderState(), []);
    const arrived = atTick(observation(), 11);
    arrived.enemyContacts[0].positionMeters.z = 1.4;
    const advance = initial.commands[0].order;
    if (advance.kind !== 'move') throw new Error('Expected advance move');
    arrived.ownGroups[0].activeOrder = advance;
    arrived.ownGroups[0].movement = {
      status: 'arrived',
      changedTick: 10,
      commandId: 'ai-1-0',
    };

    const result = decideAi(arrived, initial.state, []);
    expect(result.decisions.find(({ groupId }) => groupId === 'blue-front')).toMatchObject({
      action: 'engage',
    });
    expect(result.commands.find(({ groupId }) => groupId === 'blue-front')?.order).toEqual({
      kind: 'engage',
    });
  });

  it('ignores incapacitated contacts and preserves an in-progress matching move', () => {
    const initial = decideAi(observation(), createAiCommanderState(), []);
    const moving = atTick(observation(), 11);
    const advance = initial.commands[0].order;
    if (advance.kind !== 'move') throw new Error('Expected advance move');
    moving.ownGroups[0].activeOrder = advance;
    moving.ownGroups[0].movement = {
      status: 'moving',
      changedTick: 2,
      commandId: 'ai-1-0',
    };
    moving.enemyContacts[0].positionMeters.z = 19;
    moving.enemyContacts.push({
      entityId: 'red-fallen',
      observedTick: 11,
      visibility: 'visible',
      positionMeters: { x: 0, y: 0, z: 2 },
      meleeState: { phase: 'incapacitated', phaseStartedTick: 10 },
      moraleStatus: 'routing',
    });

    const result = decideAi(moving, initial.state, []);
    expect(result.commands.filter(({ groupId }) => groupId === 'blue-front')).toEqual([]);
    expect(result.decisions.find(({ groupId }) => groupId === 'blue-front')?.action).toBe(
      'advance',
    );
  });

  it('finishes a committed withdrawal after crossing out of immediate danger', () => {
    const threatened = observation();
    threatened.enemyContacts[0].positionMeters.z = 6.5;
    for (const entity of threatened.ownEntities.slice(0, 4)) {
      entity.condition = { stamina: 0.15, morale: 0.8, wounds: [] };
    }
    const withdrawing = decideAi(threatened, createAiCommanderState(), []);
    const order = withdrawing.commands.find(({ groupId }) => groupId === 'blue-front')?.order;
    if (order?.kind !== 'move' || order.style !== 'withdraw') {
      throw new Error('Expected withdrawal move');
    }
    const safer = atTick(observation(), 31);
    safer.enemyContacts[0].positionMeters.z = 20;
    safer.ownGroups[0].activeOrder = order;
    safer.ownGroups[0].movement = {
      status: 'moving',
      changedTick: 2,
      commandId: 'ai-1-0',
    };

    const result = decideAi(safer, withdrawing.state, []);
    expect(result.decisions.find(({ groupId }) => groupId === 'blue-front')?.action).toBe(
      'withdraw',
    );
    expect(result.commands.filter(({ groupId }) => groupId === 'blue-front')).toEqual([]);
  });

  it('requires both body reach and facing before issuing engage', () => {
    const input = observation();
    input.enemyContacts[0].positionMeters.z = 1.4;
    for (const entity of input.ownEntities.slice(0, 4)) entity.facingRadians = Math.PI;

    const result = decideAi(input, createAiCommanderState(), []);
    expect(result.decisions.find(({ groupId }) => groupId === 'blue-front')?.action).toBe('form');
    expect(result.commands.find(({ groupId }) => groupId === 'blue-front')?.order.kind).toBe(
      'form',
    );
  });

  it('engages an adjacent formation when one steady fighter is eligible', () => {
    const input = observation();
    input.enemyContacts[0].positionMeters = { x: -1.2, y: 0, z: 1 };
    for (const entity of input.ownEntities.slice(0, 4)) {
      entity.equipment = {
        weaponProfileId: 'norse-axe',
        shieldProfileId: 'norse-round-shield',
      };
    }

    const result = decideAi(input, createAiCommanderState(), []);
    expect(result.decisions.find(({ groupId }) => groupId === 'blue-front')?.action).toBe('engage');
  });

  it('skips only the infeasible advance route query when an adjacent target can be engaged', () => {
    const input = observation();
    input.ownEntities = input.ownEntities.slice(0, 4);
    input.ownGroups = input.ownGroups.slice(0, 1);
    input.enemyContacts[0].positionMeters.z = 1.4;
    input.terrain = {
      cellsX: 1,
      cellsZ: 1,
      heightsMeters: [0, 0, 0, 0],
      cells: [{ surface: 'grass' }],
    };
    const route = vi.fn((_start, destination: { x: number; z: number }) => [destination]);
    const knownTerrain = {
      model: new TerrainModel(input.arenaBoundsMeters!, input.terrain),
      navigation: { sweepIsClear: vi.fn(() => true), route },
    };

    const engaging = decideAi(input, createAiCommanderState(), [], knownTerrain);

    expect(route).not.toHaveBeenCalled();
    expect(engaging.decisions[0]).toMatchObject({ action: 'engage' });
    expect(
      engaging.decisions[0].candidates.find(({ action }) => action === 'advance'),
    ).toMatchObject({ feasible: false });
    expect(
      engaging.decisions[0].candidates.find(({ action }) => action === 'engage'),
    ).toMatchObject({ feasible: true });
    expect(engaging.commands[0]?.order).toEqual({ kind: 'engage' });

    route.mockClear();
    input.enemyContacts[0].positionMeters.z = 20;
    const advancing = decideAi(input, createAiCommanderState(), [], knownTerrain);

    expect(route).toHaveBeenCalledTimes(1);
    expect(advancing.decisions[0]).toMatchObject({ action: 'advance' });
    expect(advancing.commands[0]?.order.kind).toBe('move');
  });

  it('resumes approach when an engage order no longer has enough eligible targets', () => {
    const close = observation();
    close.enemyContacts[0].positionMeters.z = 1.4;
    const engaging = decideAi(close, createAiCommanderState(), []);
    expect(engaging.decisions.find(({ groupId }) => groupId === 'blue-front')?.action).toBe(
      'engage',
    );

    const separated = atTick(observation(), 11);
    separated.ownGroups[0].activeOrder = { kind: 'engage' };
    const result = decideAi(separated, engaging.state, []);
    expect(result.decisions.find(({ groupId }) => groupId === 'blue-front')).toMatchObject({
      action: 'advance',
    });
    expect(result.decisions.find(({ groupId }) => groupId === 'blue-front')?.reason).toContain(
      'no eligible target',
    );
    expect(result.commands.find(({ groupId }) => groupId === 'blue-front')?.order.kind).toBe(
      'move',
    );
  });

  it('keeps the smaller group in reserve, then releases it when contact causes damage', () => {
    const initial = decideAi(observation(), createAiCommanderState(), []);
    expect(initial.decisions.find(({ groupId }) => groupId === 'blue-reserve')).toMatchObject({
      action: 'hold',
    });
    expect(initial.commands.some(({ groupId }) => groupId === 'blue-reserve')).toBe(false);

    const contact = atTick(observation(), 11);
    contact.enemyContacts[0].positionMeters.z = 1.4;
    contact.meleeEvents = [
      { tick: 10, attackerId: 'red-1', targetId: 'blue-1', result: 'hit', region: 'torso' },
    ];
    const released = decideAi(contact, initial.state, []);
    expect(released.decisions.find(({ groupId }) => groupId === 'blue-reserve')?.action).not.toBe(
      'hold',
    );
    expect(released.commands.some(({ groupId }) => groupId === 'blue-reserve')).toBe(true);
  });

  it('rallies in safety until the documented recovery threshold is observed', () => {
    const shaken = observation();
    shaken.enemyContacts = [];
    for (const entity of shaken.ownEntities.slice(0, 4)) {
      entity.condition = { stamina: 0.55, morale: 0.5, wounds: [] };
      entity.moraleState = {
        status: entity.entityId === 'blue-1' ? 'steady' : 'recovering',
        changedTick: 1,
        leaderInfluence: 0.4,
        support: 0.4,
      };
    }
    const rallying = decideAi(shaken, createAiCommanderState(), []);
    expect(rallying.decisions.find(({ groupId }) => groupId === 'blue-front')).toMatchObject({
      plan: 'rally',
      action: 'rally',
    });

    const recovered = atTick(shaken, 11);
    for (const entity of recovered.ownEntities.slice(0, 4)) {
      entity.condition = { stamina: 0.7, morale: 0.7, wounds: [] };
      entity.moraleState = {
        status: 'steady',
        changedTick: 10,
        leaderInfluence: 0.5,
        support: 0.5,
      };
    }
    const result = decideAi(recovered, rallying.state, []);
    expect(result.decisions.find(({ groupId }) => groupId === 'blue-front')?.action).toBe('hold');
  });

  it('rallies exhausted troops with distant visible enemies instead of immediately reapproaching', () => {
    const input = observation();
    for (const entity of input.ownEntities.slice(0, 4))
      entity.condition = { stamina: 0.3, morale: 0.55, wounds: [] };
    const result = decideAi(input, createAiCommanderState(), []);
    expect(result.decisions.find(({ groupId }) => groupId === 'blue-front')).toMatchObject({
      plan: 'rally',
      action: 'rally',
    });
    expect(result.commands.find(({ groupId }) => groupId === 'blue-front')?.order).toEqual({
      kind: 'rally',
    });
  });

  it('reissues a still-valid approach after a casualty revision resets the active order', () => {
    const initial = decideAi(observation(), createAiCommanderState(), []);
    const revised = atTick(observation(), 11);
    revised.ownGroups[0].revision += 1;
    const feedback: CommandOutcome = {
      schemaVersion: 1,
      commandId: initial.commands[0].commandId,
      status: 'executed',
      acceptedTick: 1,
      executeTick: 2,
      sequence: 0,
    };
    const result = decideAi(revised, initial.state, [feedback]);
    expect(result.commands.find(({ groupId }) => groupId === 'blue-front')).toMatchObject({
      groupRevision: 4,
      order: initial.commands[0].order,
    });
  });

  it('releases the reserve toward a locally reachable unbraced enemy', () => {
    const input = observation();
    input.enemyContacts[0].positionMeters.z = 3;
    input.enemyContacts[0].shieldBraced = true;
    input.enemyContacts.push({
      ...input.enemyContacts[0],
      entityId: 'red-exposed',
      positionMeters: { x: 4, y: 0, z: 5 },
      shieldBraced: false,
    });
    const result = decideAi(input, createAiCommanderState(), []);
    const order = result.commands.find(({ groupId }) => groupId === 'blue-reserve')?.order;
    expect(order?.kind).toBe('move');
    if (order?.kind !== 'move') throw new Error('Expected reserve approach');
    expect(order.destinationMeters.x).toBeGreaterThan(2);
  });
});
