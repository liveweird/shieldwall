import { beforeAll, expect, it } from 'vitest';
import { createAiCommanderState, decideAi } from '../../packages/simulation/src/ai.js';
import { planCommandDelivery } from '../../packages/simulation/src/commanderCommunication.js';
import {
  COURIER_COMMANDER_ID,
  COURIER_RECEIVER_GROUP_ID,
  COURIER_RECEIVER_ID,
  COURIER_REGROUP_SOURCE_GROUP_ID,
  createCourierRegroupScenario,
} from '../../packages/simulation/src/courierYardScenario.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { COURIER_CPU_RULESET_ID } from '../../packages/simulation/src/rulesets.js';
import { BattleSession } from '../../packages/simulation/src/session.js';

beforeAll(initializeRapier);

function snapshot() {
  const session = new BattleSession(
    'cpu-staging',
    createCourierRegroupScenario(),
    createRapierSpatialQueries,
  );
  try {
    const observation = session.observe('reed');
    const commander = observation.ownEntities.find(
      ({ entityId }) => entityId === COURIER_COMMANDER_ID,
    )!;
    const commanderGroup = observation.ownGroups.find(
      ({ groupId }) => groupId === observation.commander!.groupId,
    )!;
    const recipient = observation.ownGroups.find(
      ({ groupId }) => groupId === COURIER_RECEIVER_GROUP_ID,
    )!;
    return { observation, commander, commanderGroup, recipient };
  } finally {
    session.dispose();
  }
}

it('keeps the staged recipient across decisions with a viable second candidate', () => {
  const { observation, commander, commanderGroup, recipient } = snapshot();
  observation.rulesetId = COURIER_CPU_RULESET_ID;
  observation.tick = 1;
  commander.facingRadians = 0;
  const second = observation.ownGroups.find(
    ({ groupId }) => groupId === COURIER_REGROUP_SOURCE_GROUP_ID,
  )!;
  second.activeOrder = { kind: 'move', destinationMeters: { x: 8, z: 2 } };
  const first = decideAi(observation, createAiCommanderState(), []);
  expect(first.state.communicationStage?.recipientGroupId).toBe(recipient.groupId);
  expect(first.commands).toHaveLength(1);
  const stage = first.commands[0];
  expect(stage.order.kind).toBe('form');
  if (stage.order.kind !== 'form') throw new Error('Expected a facing order.');
  commanderGroup.activeOrder = stage.order;
  commanderGroup.movement = { status: 'moving', changedTick: 2, commandId: stage.commandId };
  observation.tick = 11;
  expect(decideAi(observation, first.state, []).commands).toEqual([]);
  expect(decideAi(observation, first.state, []).state.communicationStage).toEqual(
    first.state.communicationStage,
  );

  const unstaged = structuredClone(observation);
  unstaged.ownGroups = unstaged.ownGroups.filter(({ groupId }) => groupId !== recipient.groupId);
  expect(decideAi(unstaged, createAiCommanderState(), []).commands).toHaveLength(1);
});

it('leaves occupied stages to movement recovery and chooses a different route after the grace period', () => {
  const { observation, commanderGroup, recipient } = snapshot();
  delete observation.courier;
  observation.ownEntities.find(
    ({ entityId }) => entityId === COURIER_RECEIVER_ID,
  )!.positionMeters.z = -10;
  const geometry = { blocksVision: () => false, canMove: () => true, elevationAt: () => 0 };
  const initial = planCommandDelivery(observation, recipient, geometry);
  if (initial.kind !== 'local') throw new Error('Expected an initial positioning move.');
  commanderGroup.activeOrder = initial.order;
  commanderGroup.movement = { status: 'blocked', reason: 'occupied', changedTick: 10 };
  observation.tick = 80;
  expect(planCommandDelivery(observation, recipient, geometry)).toEqual({ kind: 'staging' });
  observation.tick = 150;
  const recovery = planCommandDelivery(observation, recipient, geometry);
  expect(recovery).toMatchObject({ kind: 'local', order: { kind: 'move' } });
  if (recovery.kind !== 'local') return;
  expect(recovery.order).not.toEqual(initial.order);
});
