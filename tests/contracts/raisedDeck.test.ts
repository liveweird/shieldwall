import { describe, expect, it } from 'vitest';
import {
  ContractError,
  parseCommand,
  parseFactionObservation,
  parseScenario,
} from '../../packages/contracts/src/index.js';
import {
  createRaisedDeckGroupsScenario,
  createRaisedDeckScenario,
  RAISED_DECK_GROUND_WALKER_ID,
  RAISED_DECK_PLATFORM_ID,
} from '../../packages/simulation/src/raisedDeckScenario.js';
import { createTerrainGateScenario } from '../../packages/simulation/src/terrainGateScenario.js';

const scenario = createRaisedDeckScenario();
const structure = scenario.walkableStructure!;
const move = {
  kind: 'move',
  destinationMeters: { x: 0, z: 0 },
  destinationSurfaceId: RAISED_DECK_PLATFORM_ID,
};
const ownGroup = {
  groupId: RAISED_DECK_GROUND_WALKER_ID,
  revision: 1,
  memberIds: [RAISED_DECK_GROUND_WALKER_ID],
  activeOrder: move,
};
const observationBase = {
  schemaVersion: 1,
  scenarioId: scenario.scenarioId,
  battleId: 'raised-deck-contract',
  factionId: 'reed',
  tick: 0,
  tickHz: 30,
  ownGroups: [ownGroup],
  ownEntities: scenario.entities.filter(({ factionId }) => factionId === 'reed'),
  enemyContacts: [],
};
const observation = {
  ...observationBase,
  rulesetId: scenario.rulesetId,
  walkableStructure: structure,
  ownSurfaceAssignments: scenario.surfaceAssignments!.filter(({ entityId }) =>
    entityId.startsWith('reed-'),
  ),
};

describe('Raised Deck surface contracts', () => {
  it('requires a bounded public structure and entity assignments only for the overlap ruleset', () => {
    expect(parseScenario(scenario)).toEqual(scenario);
    for (const invalid of [
      { ...scenario, walkableStructure: undefined },
      { ...scenario, surfaceAssignments: undefined },
      { ...scenario, walkableStructure: { ...structure, stairs: [] } },
      {
        ...scenario,
        walkableStructure: {
          ...structure,
          stairs: [{ ...structure.stairs[0], stepCount: 17 }],
        },
      },
    ])
      expect(() => parseScenario(invalid)).toThrow(ContractError);
    const earlier = createTerrainGateScenario();
    expect(parseScenario(earlier)).toEqual(earlier);
    expect(() => parseScenario({ ...earlier, walkableStructure: structure })).toThrow(
      ContractError,
    );
    expect(() =>
      parseScenario({ ...earlier, surfaceAssignments: scenario.surfaceAssignments }),
    ).toThrow(ContractError);
  });

  it('requires the same support fields for the group ruleset', () => {
    const groups = createRaisedDeckGroupsScenario();
    expect(parseScenario(groups)).toEqual(groups);
    expect(() => parseScenario({ ...groups, surfaceAssignments: undefined })).toThrow(
      ContractError,
    );
    const groupObservation = { ...observation, rulesetId: groups.rulesetId };
    expect(parseFactionObservation(groupObservation)).toEqual(groupObservation);
    expect(() =>
      parseFactionObservation({ ...groupObservation, ownSurfaceAssignments: undefined }),
    ).toThrow(ContractError);
  });

  it('accepts a surface-specific move and keeps earlier observations free of surface fields', () => {
    const command = {
      schemaVersion: 1,
      commandId: 'climb',
      battleId: observation.battleId,
      issuerFactionId: observation.factionId,
      groupId: ownGroup.groupId,
      groupRevision: ownGroup.revision,
      order: move,
    };
    expect(parseCommand(command)).toEqual(command);
    expect(parseFactionObservation(observation)).toEqual(observation);
    expect(() =>
      parseFactionObservation({ ...observation, ownSurfaceAssignments: undefined }),
    ).toThrow(ContractError);
    expect(() =>
      parseFactionObservation({ ...observationBase, rulesetId: 'l08-terrain-gates-v1' }),
    ).toThrow(ContractError);
    const predecessor = {
      ...observationBase,
      rulesetId: 'l08-terrain-gates-v1',
      ownGroups: [{ ...ownGroup, activeOrder: { kind: 'hold' } }],
    };
    expect(parseFactionObservation(predecessor)).toEqual(predecessor);
  });
});
