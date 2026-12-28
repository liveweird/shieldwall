import { describe, expect, it } from 'vitest';
import {
  ContractError,
  parseCommand,
  parseFactionObservation,
  parseScenario,
} from '../../packages/contracts/src/index.js';
import { createListeningYardScenario } from '../../packages/simulation/src/listeningYardScenario.js';
import {
  createVoiceYardScenario,
  VOICE_COMMANDER_GROUP_ID,
  VOICE_RECEIVER_GROUP_ID,
} from '../../packages/simulation/src/voiceYardScenario.js';

const scenario = createVoiceYardScenario();
const commander = scenario.commanders![0];
const delivery = {
  commandId: 'voice-request',
  recipientGroupId: VOICE_RECEIVER_GROUP_ID,
  recipientGroupRevision: 1,
  commanderEntityId: commander.entityId,
  receiverEntityId: 'reed-line-leader',
  startTick: 1,
  deadlineTick: 30,
  status: 'speaking',
};
const observation = {
  schemaVersion: 1,
  battleId: 'voice-contract',
  scenarioId: scenario.scenarioId,
  rulesetId: scenario.rulesetId,
  factionId: 'reed',
  tick: 20,
  tickHz: 30,
  ownEntities: scenario.entities.filter(({ factionId }) => factionId === 'reed'),
  ownGroups: [],
  enemyContacts: [],
  commander,
  orderDeliveries: [delivery],
};

describe('Voice Yard contracts', () => {
  it('requires two commander associations only in the voice ruleset', () => {
    const earlier = createListeningYardScenario();
    expect(parseScenario(scenario)).toEqual(scenario);
    expect(parseScenario(earlier)).toEqual(earlier);
    expect(() => parseScenario({ ...earlier, commanders: scenario.commanders })).toThrow(
      ContractError,
    );
    expect(() => parseScenario({ ...scenario, commanders: [commander] })).toThrow(ContractError);
    expect(() => parseScenario({ ...scenario, commanders: undefined })).toThrow(ContractError);
  });

  it('bounds lifecycle records and requires a finish tick only for terminal states', () => {
    expect(parseFactionObservation(observation)).toEqual(observation);
    const delivered = { ...delivery, status: 'delivered', finishedTick: 30 };
    expect(
      parseFactionObservation({ ...observation, tick: 30, orderDeliveries: [delivered] }),
    ).toMatchObject({ orderDeliveries: [delivered] });
    for (const invalid of [
      { ...delivery, finishedTick: 20 },
      { ...delivery, status: 'failed' },
      { ...delivery, obstacleId: 'other-side-wall' },
      { ...delivery, issuedOrder: { kind: 'hold' } },
    ]) {
      expect(() => parseFactionObservation({ ...observation, orderDeliveries: [invalid] })).toThrow(
        ContractError,
      );
    }
    expect(() =>
      parseFactionObservation({ ...observation, orderDeliveries: Array(9).fill(delivery) }),
    ).toThrow(ContractError);
    expect(() => parseFactionObservation({ ...observation, rulesetId: 'm3-weather-v2' })).toThrow(
      ContractError,
    );
  });

  it('accepts a bounded local cancellation order referencing an earlier command ID', () => {
    const command = {
      schemaVersion: 1,
      battleId: 'voice-contract',
      commandId: 'cancel-voice-request',
      issuerFactionId: 'reed',
      groupId: VOICE_COMMANDER_GROUP_ID,
      groupRevision: 1,
      order: { kind: 'cancel-delivery', targetCommandId: 'voice-request' },
    };
    expect(parseCommand(command)).toEqual(command);
    expect(() => parseCommand({ ...command, order: { kind: 'cancel-delivery' } })).toThrow(
      ContractError,
    );
  });
});
