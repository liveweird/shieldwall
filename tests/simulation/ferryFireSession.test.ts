import { beforeAll, describe, expect, it } from 'vitest';
import type {
  Command,
  FerryReplayState,
  LivingEntity,
  Scenario,
} from '../../packages/contracts/src/index.js';
import { FERRY_CARGO_ID } from '../../packages/simulation/src/ferryCargoScenario.js';
import {
  createFerryFireScenario,
  FERRY_FIRE_GUARD_CLEAR,
} from '../../packages/simulation/src/ferryFireScenario.js';
import {
  FERRY_CREW_ID,
  FERRY_ID,
  FERRY_LANDING_GUARD_ID,
} from '../../packages/simulation/src/ferryScenario.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { FerryContactMemory } from '../../packages/simulation/src/ferries.js';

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

function immediateFireScenario(layout: 'clear' | 'occupied' = 'clear'): Scenario {
  const scenario = createFerryFireScenario(layout);
  scenario.fire!.patches[0].ignitionTick = 0;
  scenario.waterTransport!.vessels[0].initialIntegrityFraction = 1;
  const crew = scenario.groups.find(({ groupId }) => groupId === FERRY_CREW_ID)!;
  const slots = scenario.waterTransport!.landings[0].shoreSlotsMeters;
  crew.memberIds.forEach((id, index) => {
    scenario.entities.find(({ entityId }) => entityId === id)!.positionMeters = {
      ...slots[index],
    };
  });
  return scenario;
}

function setFerryIntegrity(battle: BattleSession, integrityFraction: number): void {
  const authority = battle as unknown as {
    ferries: {
      ferries: Map<string, { integrityFraction: number }>;
    };
  };
  authority.ferries.ferries.get(FERRY_ID)!.integrityFraction = integrityFraction;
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

function startLoading(battle: BattleSession, commandId = 'load'): void {
  expect(
    battle.submit(
      'reed',
      command(battle.battleId, commandId, {
        kind: 'load-ferry-cargo',
        vesselId: FERRY_ID,
        cargoId: FERRY_CARGO_ID,
      }),
    ),
  ).toMatchObject({ status: 'accepted' });
}

describe('dockside ferry fire authority', () => {
  it('lets destruction win the tick of an atomic boarding commit', () => {
    const scenario = immediateFireScenario();
    const shorePositions = scenario.groups
      .find(({ groupId }) => groupId === FERRY_CREW_ID)!
      .memberIds.map(
        (id) => scenario.entities.find(({ entityId }) => entityId === id)!.positionMeters,
      );
    const battle = session('fire-boarding-order', scenario);
    try {
      battle.submit(
        'reed',
        command(battle.battleId, 'board-at-destruction', {
          kind: 'board-ferry',
          vesselId: FERRY_ID,
        }),
      );
      battle.advanceTicks(30);
      setFerryIntegrity(battle, 1e-8);
      battle.advanceTicks(1);
      expect(battle.commandOutcomes('reed')).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            commandId: 'board-at-destruction',
            status: 'cancelled',
            reason: 'ferry-unavailable',
          }),
        ]),
      );
      expect(battle.exportTrace().finalFerries?.[0]).toMatchObject({
        status: 'destroyed',
        integrityFraction: 0,
      });
      expect(battle.exportTrace().finalFerries?.[0].manifest).toBeUndefined();
      expect(
        battle
          .observe('reed')
          .ownEntities.filter(({ entityId }) => scenario.groups[0].memberIds.includes(entityId))
          .map(({ positionMeters }) => positionMeters),
      ).toEqual(shorePositions);
    } finally {
      battle.dispose();
    }
  });

  it('compensates an active cargo load without changing its shore source', () => {
    const scenario = immediateFireScenario();
    const battle = session('fire-cargo-order', scenario);
    try {
      boardCrew(battle);
      startLoading(battle, 'load-at-destruction');
      battle.advanceTicks(30);
      setFerryIntegrity(battle, 1e-8);
      battle.advanceTicks(1);
      expect(battle.commandOutcomes('reed')).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            commandId: 'load-at-destruction',
            status: 'cancelled',
            reason: 'ferry-unavailable',
          }),
        ]),
      );
      expect(battle.exportTrace().finalFerryCargo).toEqual({
        cargoId: FERRY_CARGO_ID,
        factionId: 'reed',
        massKilograms: 96,
        location: { kind: 'shore', landingId: scenario.ferryCargo!.initialLandingId },
      });
    } finally {
      battle.dispose();
    }
  });

  it('waits for a blocked evacuation, then moves passengers ashore while cargo stays aboard', () => {
    const scenario = immediateFireScenario('occupied');
    const battle = session('fire-evacuation', scenario);
    try {
      boardCrew(battle);
      startLoading(battle);
      battle.advanceTicks(31);
      const internals = battle as unknown as { entityById: Map<string, LivingEntity> };
      const guardId = scenario.groups.find(({ groupId }) => groupId === FERRY_LANDING_GUARD_ID)!
        .memberIds[0];
      const firstSlot = scenario.waterTransport!.landings[0].shoreSlotsMeters[0];
      internals.entityById.get(guardId)!.positionMeters = { ...firstSlot };
      setFerryIntegrity(battle, 1e-8);
      battle.advanceTicks(1);
      expect(battle.exportTrace().finalFerries?.[0]).toMatchObject({
        status: 'destroyed',
        manifest: { phase: 'awaiting-landing' },
      });
      expect(battle.exportTrace().finalFerryCargo?.location).toEqual({
        kind: 'aboard',
        vesselId: FERRY_ID,
      });
      expect(battle.observe('reed').ferryContacts?.[0]).toMatchObject({
        status: 'destroyed',
        ownState: { integrityFraction: 0, status: 'destroyed' },
      });
      expect(battle.observe('hill').ferryContacts?.[0]).toMatchObject({ status: 'destroyed' });
      expect(battle.observe('hill').ferryContacts?.[0].ownState).toBeUndefined();

      internals.entityById.get(guardId)!.positionMeters = {
        ...FERRY_FIRE_GUARD_CLEAR,
        y: firstSlot.y,
      };
      battle.advanceTicks(1);
      expect(battle.exportTrace().finalFerries?.[0].manifest).toBeUndefined();
      expect(battle.exportTrace().finalFerryCargo?.location).toEqual({
        kind: 'aboard',
        vesselId: FERRY_ID,
      });
      const wreck = battle.exportTrace().finalFerries![0];
      const ferryAuthority = battle as unknown as {
        ferries: {
          blocksSweep: (
            sweep: { from: typeof wreck.positionMeters; to: typeof wreck.positionMeters },
            radiusMeters: number,
          ) => boolean;
        };
      };
      expect(
        ferryAuthority.ferries.blocksSweep(
          { from: wreck.positionMeters, to: wreck.positionMeters },
          0,
        ),
      ).toBe(true);
    } finally {
      battle.dispose();
    }
  });

  it('retains coarse intact memory while hidden and replaces it when the wreck is seen', () => {
    const memory = new FerryContactMemory();
    const intact: FerryReplayState = {
      vesselId: FERRY_ID,
      factionId: 'reed',
      profileId: 'shuttle-ferry-v1',
      corridorId: 'ford-channel',
      positionMeters: { x: 0, y: 0, z: 3 },
      facingRadians: Math.PI,
      speedMetersPerSecond: 0,
      phase: 'docked',
      landingId: 'south-landing',
      moored: true,
      integrityFraction: 0.2,
      status: 'intact',
    };
    const frame = (tick: number, visible: boolean) =>
      ({ tick, factionSeesPoint: () => visible }) as unknown as Parameters<
        FerryContactMemory['capture']
      >[1];
    memory.capture(['hill'], frame(1, true), [intact]);
    expect(memory.contactsForFaction('hill')[0]).toMatchObject({
      visibility: 'visible',
      status: 'intact',
    });

    const destroyed: FerryReplayState = {
      ...intact,
      integrityFraction: 0,
      status: 'destroyed',
    };
    memory.capture(['hill'], frame(2, false), [destroyed]);
    expect(memory.contactsForFaction('hill')[0]).toMatchObject({
      visibility: 'last-known',
      observedTick: 1,
      status: 'intact',
    });
    expect(memory.contactsForFaction('hill')[0].ownState).toBeUndefined();

    memory.capture(['hill'], frame(3, true), [destroyed]);
    expect(memory.contactsForFaction('hill')[0]).toMatchObject({
      visibility: 'visible',
      observedTick: 3,
      status: 'destroyed',
    });
    expect(memory.contactsForFaction('hill')[0].ownState).toBeUndefined();
  });
});
