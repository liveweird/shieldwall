import { describe, expect, it } from 'vitest';
import {
  ContractError,
  parseCommand,
  parseFactionObservation,
  parseScenario,
} from '../../packages/contracts/src/index.js';
import {
  COURIER_DRILL_DESTINATION,
  COURIER_RECEIVER_GROUP_ID,
  createCourierLifecycleScenario,
  createCourierPursuitScenario,
  createCourierRegroupScenario,
  createCourierSuccessionScenario,
  createCourierYardScenario,
} from '../../packages/simulation/src/courierYardScenario.js';
import { createVoiceYardScenario } from '../../packages/simulation/src/voiceYardScenario.js';

const scenario = createCourierYardScenario();
const commander = scenario.commanders![0];
const courier = scenario.couriers![0];
const outbound = {
  commandId: 'message-1',
  recipientGroupId: COURIER_RECEIVER_GROUP_ID,
  recipientGroupRevision: 1,
  commanderEntityId: commander.entityId,
  courierEntityId: courier.entityId,
  receiverEntityId: 'reed-gate-receiver',
  rendezvousMeters: { x: 0, y: 0, z: -10 },
  startTick: 1,
  deadlineTick: 900,
  status: 'outbound',
};
const observation = {
  schemaVersion: 1,
  battleId: 'courier-contract',
  scenarioId: scenario.scenarioId,
  rulesetId: scenario.rulesetId,
  factionId: 'reed',
  tick: 20,
  tickHz: 30,
  ownEntities: scenario.entities.filter(({ factionId }) => factionId === 'reed'),
  ownGroups: [],
  enemyContacts: [],
  commander,
  orderDeliveries: [],
  courier,
  courierDeliveries: [outbound],
};

describe('Messenger Gate contracts', () => {
  it('requires exactly two courier assignments only in the courier ruleset', () => {
    const voice = createVoiceYardScenario();
    const pursuit = createCourierPursuitScenario();
    expect(parseScenario(scenario)).toEqual(scenario);
    expect(parseScenario(pursuit)).toEqual(pursuit);
    expect(parseScenario(voice)).toEqual(voice);
    expect(() => parseScenario({ ...voice, couriers: scenario.couriers })).toThrow(ContractError);
    expect(() => parseScenario({ ...scenario, couriers: undefined })).toThrow(ContractError);
    expect(() => parseScenario({ ...scenario, couriers: [courier] })).toThrow(ContractError);
    expect(() => parseScenario({ ...pursuit, couriers: undefined })).toThrow(ContractError);
  });

  it('keeps courier records scoped to the new observation and bounds terminal projections', () => {
    expect(parseFactionObservation(observation)).toEqual(observation);
    const pursuit = { ...observation, rulesetId: createCourierPursuitScenario().rulesetId };
    expect(parseFactionObservation(pursuit)).toEqual(pursuit);
    expect(() => parseFactionObservation({ ...pursuit, courierDeliveries: undefined })).toThrow(
      ContractError,
    );
    const delivered = { ...outbound, status: 'delivered', finishedTick: 300 };
    expect(
      parseFactionObservation({ ...observation, tick: 300, courierDeliveries: [delivered] }),
    ).toMatchObject({ courierDeliveries: [delivered] });
    for (const invalid of [
      { ...outbound, finishedTick: 20 },
      { ...outbound, status: 'failed' },
      { ...outbound, blockerId: 'hidden-other-actor' },
      { ...outbound, order: { kind: 'hold' } },
    ]) {
      expect(() =>
        parseFactionObservation({ ...observation, courierDeliveries: [invalid] }),
      ).toThrow(ContractError);
    }
    expect(() =>
      parseFactionObservation({ ...observation, courierDeliveries: Array(9).fill(outbound) }),
    ).toThrow(ContractError);
    expect(() =>
      parseFactionObservation({ ...observation, rulesetId: 'l06-voice-orders-v1' }),
    ).toThrow(ContractError);
  });

  it('lets an ordinary tactical order explicitly select courier delivery', () => {
    const command = {
      schemaVersion: 1,
      battleId: 'courier-contract',
      commandId: 'message-1',
      issuerFactionId: 'reed',
      groupId: COURIER_RECEIVER_GROUP_ID,
      groupRevision: 1,
      order: { kind: 'move', destinationMeters: COURIER_DRILL_DESTINATION },
    };
    expect(parseCommand(command)).toEqual(command);
    expect(parseCommand({ ...command, delivery: 'courier' })).toEqual({
      ...command,
      delivery: 'courier',
    });
    expect(() => parseCommand({ ...command, delivery: 'voice' })).toThrow(ContractError);
    expect(() =>
      parseCommand({
        ...command,
        delivery: 'courier',
        order: { kind: 'cancel-delivery', targetCommandId: 'message-1' },
      }),
    ).toThrow(ContractError);
  });

  it('gates the bounded return record on the lifecycle ruleset', () => {
    const lifecycle = createCourierLifecycleScenario();
    expect(parseScenario(lifecycle)).toEqual(lifecycle);
    const lifecycleObservation = {
      ...observation,
      rulesetId: lifecycle.rulesetId,
      scenarioId: lifecycle.scenarioId,
    };
    const courierReturn = {
      commandId: outbound.commandId,
      courierEntityId: courier.entityId,
      commanderEntityId: commander.entityId,
      destinationMeters: { x: 0, y: 0, z: 9 },
      target: 'commander',
      startTick: 290,
      deadlineTick: 1_189,
      status: 'returning',
    };
    expect(parseFactionObservation(lifecycleObservation)).toEqual(lifecycleObservation);
    expect(parseFactionObservation({ ...lifecycleObservation, courierReturn })).toMatchObject({
      courierReturn,
    });
    expect(() => parseFactionObservation({ ...observation, courierReturn })).toThrow(ContractError);
    expect(() =>
      parseFactionObservation({
        ...lifecycleObservation,
        courierReturn: { ...courierReturn, status: 'returned' },
      }),
    ).toThrow(ContractError);
    expect(() =>
      parseFactionObservation({
        ...lifecycleObservation,
        courierReturn: { ...courierReturn, finishedTick: 300 },
      }),
    ).toThrow(ContractError);
  });

  it('accepts regroup packets and exposes a first acknowledgement only in the regroup ruleset', () => {
    const regroup = createCourierRegroupScenario();
    expect(parseScenario(regroup)).toEqual(regroup);
    const sourceReceiver = { groupId: 'merge-source', groupRevision: 1, entityId: 'source-leader' };
    const packet = { ...outbound, sourceReceiver, targetAcknowledgedTick: 19 };
    const observationWithPacket = { ...observation, courierDeliveries: [packet] };
    expect(
      parseFactionObservation({ ...observationWithPacket, rulesetId: regroup.rulesetId }),
    ).toMatchObject({ courierDeliveries: [packet] });
    expect(() => parseFactionObservation(observationWithPacket)).toThrow(ContractError);
    expect(() =>
      parseFactionObservation({
        ...observationWithPacket,
        rulesetId: regroup.rulesetId,
        courierDeliveries: [{ ...packet, sourceReceiver: undefined }],
      }),
    ).toThrow(ContractError);
    const delivered = { ...packet, status: 'delivered', finishedTick: 21 };
    expect(
      parseFactionObservation({
        ...observationWithPacket,
        rulesetId: regroup.rulesetId,
        tick: 21,
        courierDeliveries: [delivered],
      }),
    ).toMatchObject({ courierDeliveries: [delivered] });
    expect(() =>
      parseFactionObservation({
        ...observationWithPacket,
        rulesetId: regroup.rulesetId,
        tick: 21,
        courierDeliveries: [{ ...delivered, targetAcknowledgedTick: undefined }],
      }),
    ).toThrow(ContractError);
    const merge = {
      schemaVersion: 1,
      battleId: observation.battleId,
      commandId: outbound.commandId,
      issuerFactionId: 'reed',
      groupId: outbound.recipientGroupId,
      groupRevision: 1,
      delivery: 'courier',
      order: { kind: 'merge', sourceGroupId: sourceReceiver.groupId, sourceGroupRevision: 1 },
    };
    expect(parseCommand(merge)).toEqual(merge);
  });

  it('scopes the authored roster and vacant command to the succession ruleset', () => {
    const succession = createCourierSuccessionScenario();
    expect(parseScenario(succession)).toEqual(succession);
    expect(() => parseScenario({ ...succession, commanderSuccessors: undefined })).toThrow(
      ContractError,
    );
    expect(() => parseScenario({ ...scenario, commanderSuccessors: [] })).toThrow(ContractError);
    const vacant = {
      ...observation,
      rulesetId: succession.rulesetId,
      commanderSuccession: {
        status: 'vacant',
        lostCommanderEntityId: commander.entityId,
        changedTick: 20,
      },
    };
    expect(parseFactionObservation({ ...vacant, commander: undefined })).toMatchObject({
      commanderSuccession: vacant.commanderSuccession,
    });
    expect(() => parseFactionObservation(vacant)).toThrow(ContractError);
    expect(() =>
      parseFactionObservation({ ...vacant, rulesetId: scenario.rulesetId, commander: undefined }),
    ).toThrow(ContractError);
  });
});
