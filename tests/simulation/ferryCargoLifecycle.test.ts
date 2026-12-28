import { beforeAll, describe, expect, it } from 'vitest';
import { ContractError, type Command, type Scenario } from '../../packages/contracts/src/index.js';
import {
  createFerryCargoScenario,
  FERRY_CARGO_ID,
} from '../../packages/simulation/src/ferryCargoScenario.js';
import { FERRY_CREW_ID, FERRY_ID } from '../../packages/simulation/src/ferryScenario.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { BattleSession } from '../../packages/simulation/src/session.js';

beforeAll(initializeRapier);

function session(battleId: string, scenario: Scenario): BattleSession {
  return new BattleSession(battleId, scenario, createRapierSpatialQueries);
}

function command(battleId: string, commandId: string, order: Command['order']): Command {
  return {
    schemaVersion: 1,
    battleId,
    commandId,
    issuerFactionId: 'reed',
    groupId: FERRY_CREW_ID,
    groupRevision: 1,
    order,
  };
}

function stageCrew(scenario: Scenario): void {
  const crew = scenario.groups.find(({ groupId }) => groupId === FERRY_CREW_ID)!;
  const slots = scenario.waterTransport!.landings[0].shoreSlotsMeters;
  crew.memberIds.forEach((id, index) => {
    scenario.entities.find(({ entityId }) => entityId === id)!.positionMeters = {
      ...slots[index],
    };
  });
}

function boardCrew(battle: BattleSession): void {
  expect(
    battle.submit(
      'reed',
      command(battle.battleId, 'board', { kind: 'board-ferry', vesselId: FERRY_ID }),
    ),
  ).toMatchObject({ status: 'accepted' });
  battle.advanceTicks(31);
  expect(battle.exportTrace().finalFerries?.[0].manifest?.phase).toBe('aboard');
}

describe('ferry cargo lifecycle', () => {
  it('rejects cargo authority that differs from its ferry owner', () => {
    const scenario = createFerryCargoScenario();
    scenario.ferryCargo!.factionId = 'hill';
    expect(() => session('cargo-owner-mismatch', scenario)).toThrow(ContractError);
  });

  it('reserves loading mass against the shared 320 kg ferry capacity', () => {
    const scenario = createFerryCargoScenario();
    const crew = scenario.groups.find(({ groupId }) => groupId === FERRY_CREW_ID)!;
    const template = scenario.entities.find(({ entityId }) => entityId === crew.memberIds[0])!;
    for (const suffix of [4, 5]) {
      const passenger = structuredClone(template);
      passenger.entityId = `reed-passenger-${suffix}`;
      scenario.entities.push(passenger);
      crew.memberIds.push(passenger.entityId);
    }
    stageCrew(scenario);
    const battle = session('cargo-capacity', scenario);
    try {
      boardCrew(battle);
      expect(
        battle.submit(
          'reed',
          command(battle.battleId, 'overweight-load', {
            kind: 'load-ferry-cargo',
            vesselId: FERRY_ID,
            cargoId: FERRY_CARGO_ID,
          }),
        ),
      ).toMatchObject({ status: 'rejected', reason: 'ferry-unavailable' });
      expect(battle.exportTrace().finalFerryCargo?.location).toMatchObject({ kind: 'shore' });
      expect(battle.exportTrace().finalFerryCargo?.transfer).toBeUndefined();
    } finally {
      battle.dispose();
    }
  });

  it('releases cargo, vessel, and group reservations after cancellation', () => {
    const scenario = createFerryCargoScenario();
    stageCrew(scenario);
    const battle = session('cargo-cancel-compensation', scenario);
    try {
      boardCrew(battle);
      expect(
        battle.submit(
          'reed',
          command(battle.battleId, 'first-load', {
            kind: 'load-ferry-cargo',
            vesselId: FERRY_ID,
            cargoId: FERRY_CARGO_ID,
          }),
        ),
      ).toMatchObject({ status: 'accepted' });
      battle.advanceTicks(1);
      expect(
        battle.submit(
          'reed',
          command(battle.battleId, 'cancel-load', {
            kind: 'cancel-ferry',
            vesselId: FERRY_ID,
          }),
        ),
      ).toMatchObject({ status: 'accepted' });
      battle.advanceTicks(1);
      expect(battle.commandOutcomes('reed')).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            commandId: 'first-load',
            status: 'cancelled',
            reason: 'superseded',
          }),
          expect.objectContaining({ commandId: 'cancel-load', status: 'executed' }),
        ]),
      );
      expect(battle.exportTrace().finalFerryCargo?.location).toMatchObject({ kind: 'shore' });
      expect(battle.exportTrace().finalFerryCargo?.transfer).toBeUndefined();
      expect(
        battle.submit(
          'reed',
          command(battle.battleId, 'second-load', {
            kind: 'load-ferry-cargo',
            vesselId: FERRY_ID,
            cargoId: FERRY_CARGO_ID,
          }),
        ),
      ).toMatchObject({ status: 'accepted' });
      battle.advanceTicks(31);
      expect(battle.exportTrace().finalFerryCargo).toEqual({
        cargoId: FERRY_CARGO_ID,
        factionId: 'reed',
        massKilograms: 96,
        location: { kind: 'aboard', vesselId: FERRY_ID },
      });
    } finally {
      battle.dispose();
    }
  });

  it('lets the crew disembark and reboard while cargo remains in its distinct deck bay', () => {
    const scenario = createFerryCargoScenario();
    stageCrew(scenario);
    const battle = session('cargo-passenger-transfer', scenario);
    try {
      boardCrew(battle);
      battle.submit(
        'reed',
        command(battle.battleId, 'load', {
          kind: 'load-ferry-cargo',
          vesselId: FERRY_ID,
          cargoId: FERRY_CARGO_ID,
        }),
      );
      battle.advanceTicks(31);
      const cargoPosition = battle.observe('reed').ferryCargoContacts![0].positionMeters;
      const cargoAuthority = (
        battle as unknown as {
          ferryCargo: {
            blocksSweep: (
              sweep: { from: typeof cargoPosition; to: typeof cargoPosition },
              radius: number,
            ) => boolean;
            blocksTransferSweep: (
              sweep: { from: typeof cargoPosition; to: typeof cargoPosition },
              radius: number,
            ) => boolean;
          };
        }
      ).ferryCargo;
      const atBay = { from: cargoPosition, to: cargoPosition };
      expect(cargoAuthority.blocksSweep(atBay, 0)).toBe(false);
      expect(cargoAuthority.blocksTransferSweep(atBay, 0)).toBe(true);

      expect(
        battle.submit(
          'reed',
          command(battle.battleId, 'disembark-with-cargo', {
            kind: 'disembark-ferry',
            vesselId: FERRY_ID,
          }),
        ),
      ).toMatchObject({ status: 'accepted' });
      battle.advanceTicks(31);
      expect(battle.exportTrace().finalFerries?.[0].manifest).toBeUndefined();
      expect(battle.exportTrace().finalFerryCargo?.location).toEqual({
        kind: 'aboard',
        vesselId: FERRY_ID,
      });
      expect(
        battle.submit(
          'reed',
          command(battle.battleId, 'reboard-with-cargo', {
            kind: 'board-ferry',
            vesselId: FERRY_ID,
          }),
        ),
      ).toMatchObject({ status: 'accepted' });
      battle.advanceTicks(31);
      expect(battle.exportTrace().finalFerries?.[0].manifest).toMatchObject({
        groupId: FERRY_CREW_ID,
        phase: 'aboard',
      });
    } finally {
      battle.dispose();
    }
  });
});
