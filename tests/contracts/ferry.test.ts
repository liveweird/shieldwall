import { describe, expect, it } from 'vitest';
import {
  ContractError,
  parseCommand,
  parseFactionObservation,
  parseReplayTrace,
  parseScenario,
  type Command,
  type FerryReplayState,
} from '../../packages/contracts/src/index.js';
import { createMountedFordScenario } from '../../packages/simulation/src/mountedFordScenario.js';
import {
  createFerryScenario,
  FERRY_CREW_ID,
  FERRY_ID,
  FERRY_NORTH_LANDING_ID,
} from '../../packages/simulation/src/ferryScenario.js';

const scenario = createFerryScenario();
const water = scenario.waterTransport!;
const [landing] = water.landings;
const [corridor] = water.corridors;
const legacy = createMountedFordScenario();
const manifest = {
  groupId: FERRY_CREW_ID,
  groupRevision: 1,
  memberIds: scenario.groups[0].memberIds,
  passengerMassKilograms: 235.05,
  phase: 'boarding',
  completeTick: 31,
} as const;
const state: FerryReplayState = {
  ...water.vessels[0],
  positionMeters: landing.berthPositionMeters,
  facingRadians: landing.facingRadians,
  speedMetersPerSecond: 0,
  phase: 'docked',
  manifest,
};
const contact = {
  vesselId: state.vesselId,
  factionId: state.factionId,
  profileId: state.profileId,
  positionMeters: state.positionMeters,
  facingRadians: state.facingRadians,
  speedMetersPerSecond: state.speedMetersPerSecond,
  observedTick: 1,
  visibility: 'visible',
  ownState: state,
};
const observation = {
  schemaVersion: 1,
  battleId: 'ferry-test',
  scenarioId: scenario.scenarioId,
  rulesetId: scenario.rulesetId,
  factionId: 'reed',
  tick: 1,
  tickHz: 30,
  ownEntities: [],
  ownGroups: [],
  enemyContacts: [],
  ferryLandings: water.landings,
  ferryCorridors: water.corridors,
  ferryContacts: [contact],
};
const trace = {
  schemaVersion: 1,
  battleId: observation.battleId,
  build: scenario.rulesetId,
  rulesetId: scenario.rulesetId,
  seed: scenario.seed,
  initialScenario: scenario,
  commands: [],
  finalTick: 1,
  finalFerries: [state],
};

describe('ferry contracts', () => {
  it('requires two landings and one distinct-endpoint corridor in this ruleset', () => {
    expect(parseScenario(scenario)).toEqual(scenario);
    expect(parseScenario(legacy)).toEqual(legacy);
    expect(() => parseScenario({ ...scenario, waterTransport: undefined })).toThrow(ContractError);
    expect(() => parseScenario({ ...legacy, waterTransport: water })).toThrow(ContractError);
    for (const invalid of [
      { ...water, landings: [landing] },
      {
        ...water,
        landings: [{ ...landing, berthPositionMeters: { x: 0, z: 0 } }, water.landings[1]],
      },
      {
        ...water,
        corridors: [{ ...corridor, landingIds: [landing.landingId, landing.landingId] }],
      },
      { ...water, vessels: [{ ...water.vessels[0], profileId: 'cart-v1' }] },
    ]) {
      expect(() => parseScenario({ ...scenario, waterTransport: invalid })).toThrow(ContractError);
    }
  });

  it('requires the landing only when crossing and takes authority from the command envelope', () => {
    const board: Command = {
      schemaVersion: 1,
      battleId: observation.battleId,
      commandId: 'ferry-board',
      issuerFactionId: 'reed',
      groupId: FERRY_CREW_ID,
      groupRevision: 1,
      order: { kind: 'board-ferry', vesselId: FERRY_ID },
    };
    const cross = { kind: 'cross-ferry', vesselId: FERRY_ID, landingId: FERRY_NORTH_LANDING_ID };
    expect(parseCommand(board)).toEqual(board);
    expect(parseCommand({ ...board, order: cross }).order).toEqual(cross);
    for (const order of [
      { kind: 'cross-ferry', vesselId: FERRY_ID },
      { ...board.order, landingId: FERRY_NORTH_LANDING_ID },
      { ...cross, passengerGroupId: FERRY_CREW_ID },
    ]) {
      expect(() => parseCommand({ ...board, order })).toThrow(ContractError);
    }
  });

  it('rejects duplicate or over-capacity manifests and incompatible transfer phases', () => {
    expect(parseReplayTrace(trace)).toEqual(trace);
    for (const invalid of [
      { ...manifest, memberIds: ['reed-one', 'reed-one'] },
      { ...manifest, memberIds: ['one', 'two', 'three', 'four', 'five'] },
      { ...manifest, passengerMassKilograms: 321 },
      { ...manifest, completeTick: undefined },
      { ...manifest, phase: 'awaiting-landing' },
    ]) {
      expect(() =>
        parseReplayTrace({ ...trace, finalFerries: [{ ...state, manifest: invalid }] }),
      ).toThrow(ContractError);
    }
    expect(() =>
      parseReplayTrace({ ...trace, finalFerries: [{ ...state, phase: 'crossing' }] }),
    ).toThrow(ContractError);
    expect(() => parseReplayTrace({ ...trace, finalFerries: undefined })).toThrow(ContractError);
    expect(() => parseReplayTrace({ ...trace, rulesetId: legacy.rulesetId })).toThrow(
      ContractError,
    );
  });

  it('gates ferry observations and rejects a private manifest on a remembered hull', () => {
    expect(parseFactionObservation(observation)).toEqual(observation);
    expect(() => parseFactionObservation({ ...observation, rulesetId: legacy.rulesetId })).toThrow(
      ContractError,
    );
    expect(() =>
      parseFactionObservation({
        ...observation,
        ferryContacts: [{ ...contact, visibility: 'last-known' }],
      }),
    ).toThrow(ContractError);
  });
});
