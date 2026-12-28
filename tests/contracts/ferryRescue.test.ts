import { describe, expect, it } from 'vitest';
import {
  ContractError,
  parseCommand,
  parseFactionObservation,
  parseReplayTrace,
  parseScenario,
  type FerryManifest,
  type FerryReplayState,
  type FerryRescueDefinition,
  type Scenario,
} from '../../packages/contracts/src/index.js';
import { createFerryCargoScenario } from '../../packages/simulation/src/ferryCargoScenario.js';

const source = createFerryCargoScenario();
const sourceWater = source.waterTransport!;
const southRelief = {
  ...structuredClone(sourceWater.landings[0]),
  landingId: 'south-relief-landing',
  berthPositionMeters: { x: 8, y: 0, z: 3 },
  shoreSlotsMeters: sourceWater.landings[0].shoreSlotsMeters.map((point) => ({
    ...point,
    x: point.x + 8,
  })),
};
const northRelief = {
  ...structuredClone(sourceWater.landings[1]),
  landingId: 'north-relief-landing',
  berthPositionMeters: { x: 8, y: 0, z: -3 },
  shoreSlotsMeters: sourceWater.landings[1].shoreSlotsMeters.map((point) => ({
    ...point,
    x: point.x + 8,
  })),
};
const rescue = {
  disabledVesselId: sourceWater.vessels[0].vesselId,
  reliefVesselId: 'reed-relief-ferry',
  stationMeters: { x: 0, y: 0, z: 0 },
  reliefPositionMeters: { x: 3.2, y: 0, z: 0 },
  facingRadians: 0,
  lossTick: 180,
  approachWaypointsMeters: [{ x: 8, y: 0, z: 0 }],
} satisfies FerryRescueDefinition;
const scenario: Scenario = {
  ...source,
  scenarioId: 'ferry-rescue-contract',
  rulesetId: 'l02-ferry-rescue-v1',
  waterTransport: {
    landings: [...sourceWater.landings, southRelief, northRelief],
    corridors: [
      ...sourceWater.corridors,
      {
        corridorId: 'relief-channel',
        landingIds: [southRelief.landingId, northRelief.landingId],
      },
    ],
    vessels: [
      ...sourceWater.vessels,
      {
        vesselId: rescue.reliefVesselId,
        factionId: 'reed',
        profileId: 'shuttle-ferry-v1',
        corridorId: 'relief-channel',
        landingId: southRelief.landingId,
      },
    ],
    rescue,
  },
  ferryCargo: {
    ...source.ferryCargo!,
    shoreSlots: [
      ...source.ferryCargo!.shoreSlots,
      { landingId: southRelief.landingId, positionMeters: southRelief.shoreSlotsMeters[0] },
      { landingId: northRelief.landingId, positionMeters: northRelief.shoreSlotsMeters[0] },
    ],
  },
};

const strandedManifest = {
  groupId: scenario.groups[0].groupId,
  groupRevision: 1,
  memberIds: scenario.groups[0].memberIds,
  passengerMassKilograms: 156.7,
  deckSlotIndices: [0, 1],
  phase: 'aboard',
} satisfies FerryManifest;
const operatorManifest = {
  groupId: 'reed-relief-operator',
  groupRevision: 1,
  memberIds: ['reed-relief-operator-1'],
  passengerMassKilograms: 78,
  deckSlotIndices: [0],
  phase: 'aboard',
} satisfies FerryManifest;
const disabled: FerryReplayState = {
  vesselId: scenario.waterTransport!.vessels[0].vesselId,
  factionId: scenario.waterTransport!.vessels[0].factionId,
  profileId: scenario.waterTransport!.vessels[0].profileId,
  corridorId: scenario.waterTransport!.vessels[0].corridorId,
  positionMeters: rescue.stationMeters,
  facingRadians: Math.PI,
  speedMetersPerSecond: 0,
  phase: 'disabled',
  status: 'disabled',
  manifest: strandedManifest,
};
const relief: FerryReplayState = {
  vesselId: scenario.waterTransport!.vessels[1].vesselId,
  factionId: scenario.waterTransport!.vessels[1].factionId,
  profileId: scenario.waterTransport!.vessels[1].profileId,
  corridorId: scenario.waterTransport!.vessels[1].corridorId,
  positionMeters: rescue.reliefPositionMeters,
  facingRadians: rescue.facingRadians,
  speedMetersPerSecond: 0,
  phase: 'alongside',
  status: 'intact',
  manifest: operatorManifest,
  rescuedManifest: { ...strandedManifest, deckSlotIndices: [1, 2] },
};
const trace = {
  schemaVersion: 1,
  battleId: 'ferry-rescue-contract',
  build: scenario.rulesetId,
  rulesetId: scenario.rulesetId,
  seed: scenario.seed,
  initialScenario: scenario,
  commands: [],
  finalTick: 240,
  finalFerries: [disabled, relief],
  finalFerryCargo: {
    cargoId: scenario.ferryCargo!.cargoId,
    factionId: scenario.ferryCargo!.factionId,
    massKilograms: scenario.ferryCargo!.massKilograms,
    location: { kind: 'aboard', vesselId: rescue.disabledVesselId },
  },
};

describe('ferry rescue contracts', () => {
  it('gates two vessels, four landings and authored rescue geometry to the rescue ruleset', () => {
    expect(parseScenario(scenario)).toEqual(scenario);
    expect(
      parseScenario({
        ...scenario,
        waterTransport: {
          ...scenario.waterTransport!,
          rescue: { ...rescue, lossTick: undefined },
        },
      }),
    ).toBeDefined();

    for (const invalid of [
      { ...scenario.waterTransport!, rescue: undefined },
      { ...scenario.waterTransport!, vessels: sourceWater.vessels },
      { ...scenario.waterTransport!, landings: sourceWater.landings },
      { ...scenario.waterTransport!, corridors: sourceWater.corridors },
    ]) {
      expect(() => parseScenario({ ...scenario, waterTransport: invalid })).toThrow(ContractError);
    }
    expect(() =>
      parseScenario({
        ...source,
        waterTransport: scenario.waterTransport,
        ferryCargo: scenario.ferryCargo,
      }),
    ).toThrow(ContractError);
  });

  it('accepts the rescue orders and keeps both vessel authorities explicit', () => {
    const envelope = {
      schemaVersion: 1,
      battleId: trace.battleId,
      commandId: 'rescue-order',
      issuerFactionId: 'reed',
      groupId: scenario.groups[0].groupId,
      groupRevision: 1,
    } as const;
    for (const order of [
      { kind: 'approach-ferry-rescue', vesselId: rescue.reliefVesselId },
      { kind: 'return-ferry-rescue', vesselId: rescue.reliefVesselId },
      {
        kind: 'transfer-ferry-rescue',
        vesselId: rescue.disabledVesselId,
        reliefVesselId: rescue.reliefVesselId,
      },
    ] as const) {
      expect(parseCommand({ ...envelope, order }).order).toEqual(order);
    }
    expect(() =>
      parseCommand({
        ...envelope,
        order: { kind: 'transfer-ferry-rescue', vesselId: rescue.disabledVesselId },
      }),
    ).toThrow(ContractError);
  });

  it('records disabled, alongside and atomic manifest-transfer state only in rescue traces', () => {
    expect(parseReplayTrace(trace)).toEqual(trace);
    expect(
      parseReplayTrace({
        ...trace,
        finalFerries: [
          {
            ...disabled,
            rescueTransfer: {
              groupId: strandedManifest.groupId,
              groupRevision: 1,
              reliefVesselId: rescue.reliefVesselId,
              clearTicks: 29,
            },
          },
          { ...relief, rescuedManifest: undefined },
        ],
      }),
    ).toBeDefined();
    for (const finalFerries of [
      [disabled],
      [{ ...disabled, status: 'intact' }, relief],
      [{ ...disabled, speedMetersPerSecond: 0.1 }, relief],
      [disabled, { ...relief, status: 'destroyed' }],
      [
        disabled,
        { ...relief, rescuedManifest: { ...strandedManifest, deckSlotIndices: undefined } },
      ],
    ]) {
      expect(() => parseReplayTrace({ ...trace, finalFerries })).toThrow(ContractError);
    }
  });

  it('rejects rescue phases in shipped ferry replays and observations', () => {
    const initialization = sourceWater.vessels[0];
    const legacyDisabled = {
      vesselId: initialization.vesselId,
      factionId: initialization.factionId,
      profileId: initialization.profileId,
      corridorId: initialization.corridorId,
      positionMeters: rescue.stationMeters,
      facingRadians: Math.PI,
      speedMetersPerSecond: 0,
      phase: 'disabled',
    };
    const legacyTrace = {
      ...trace,
      build: source.rulesetId,
      rulesetId: source.rulesetId,
      initialScenario: source,
      finalFerries: [legacyDisabled],
      finalFerryCargo: {
        cargoId: source.ferryCargo!.cargoId,
        factionId: source.ferryCargo!.factionId,
        massKilograms: source.ferryCargo!.massKilograms,
        location: { kind: 'shore', landingId: source.ferryCargo!.initialLandingId },
      },
    };
    expect(() => parseReplayTrace(legacyTrace)).toThrow(ContractError);

    expect(() =>
      parseFactionObservation({
        schemaVersion: 1,
        battleId: trace.battleId,
        scenarioId: source.scenarioId,
        rulesetId: source.rulesetId,
        factionId: 'reed',
        tick: 240,
        tickHz: 30,
        ownEntities: [],
        ownGroups: [],
        enemyContacts: [],
        ferryLandings: sourceWater.landings,
        ferryCorridors: sourceWater.corridors,
        ferryContacts: [
          {
            vesselId: initialization.vesselId,
            factionId: initialization.factionId,
            profileId: initialization.profileId,
            positionMeters: rescue.stationMeters,
            facingRadians: Math.PI,
            speedMetersPerSecond: 0,
            observedTick: 240,
            visibility: 'visible',
            ownState: legacyDisabled,
          },
        ],
        ferryCargoContacts: [],
      }),
    ).toThrow(ContractError);
  });

  it('publishes the owner route without the scripted loss tick', () => {
    const ferryRescue = {
      disabledVesselId: rescue.disabledVesselId,
      reliefVesselId: rescue.reliefVesselId,
      stationMeters: rescue.stationMeters,
      reliefPositionMeters: rescue.reliefPositionMeters,
      facingRadians: rescue.facingRadians,
      reliefLandingId: southRelief.landingId,
      approachWaypointsMeters: rescue.approachWaypointsMeters,
    };
    const observation = {
      schemaVersion: 1,
      battleId: trace.battleId,
      scenarioId: scenario.scenarioId,
      rulesetId: scenario.rulesetId,
      factionId: 'reed',
      tick: 240,
      tickHz: 30,
      ownEntities: [],
      ownGroups: [],
      enemyContacts: [],
      ferryLandings: scenario.waterTransport!.landings,
      ferryCorridors: scenario.waterTransport!.corridors,
      ferryContacts: [
        {
          vesselId: disabled.vesselId,
          factionId: disabled.factionId,
          profileId: disabled.profileId,
          positionMeters: disabled.positionMeters,
          facingRadians: disabled.facingRadians,
          speedMetersPerSecond: 0,
          observedTick: 240,
          visibility: 'visible',
          status: disabled.status,
          ownState: disabled,
        },
      ],
      ferryCargoContacts: [],
      ferryRescue,
    };
    expect(parseFactionObservation(observation)).toEqual(observation);
    expect(() => parseFactionObservation({ ...observation, ferryRescue: rescue })).toThrow(
      ContractError,
    );
    const incompleteOwner = structuredClone(observation) as Record<string, unknown>;
    const incompleteRoute = structuredClone(ferryRescue) as Record<string, unknown>;
    delete incompleteRoute.reliefLandingId;
    incompleteOwner.ferryRescue = incompleteRoute;
    expect(() => parseFactionObservation(incompleteOwner)).toThrow(ContractError);
    const opposingObservation = structuredClone(observation) as Record<string, unknown>;
    opposingObservation.factionId = 'hill';
    opposingObservation.ferryContacts = [];
    delete opposingObservation.ferryRescue;
    expect(parseFactionObservation(opposingObservation)).toEqual(opposingObservation);
    expect(
      parseReplayTrace({
        ...trace,
        finalObservations: [observation, opposingObservation],
      }),
    ).toBeDefined();
  });
});
