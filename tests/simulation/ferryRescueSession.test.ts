import { beforeAll, describe, expect, it } from 'vitest';
import type { BattleRate, Command, LivingEntity } from '../../packages/contracts/src/index.js';
import { FixedTickScheduler } from '../../packages/simulation/src/clock.js';
import { FERRY_CARGO_ID } from '../../packages/simulation/src/ferryCargoScenario.js';
import { FerryContactMemory } from '../../packages/simulation/src/ferries.js';
import {
  createFerryRescueScenario,
  FERRY_RELIEF_GROUP_ID,
  FERRY_RELIEF_ID,
} from '../../packages/simulation/src/ferryRescueScenario.js';
import { FERRY_CREW_ID, FERRY_ID } from '../../packages/simulation/src/ferryScenario.js';
import { ferryRescueRun, runHeadless } from '../../packages/simulation/src/headless.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { ferryHullSweepOverlaps } from '../../packages/simulation/src/ferryRescueGeometry.js';
import { SHUTTLE_FERRY_PROFILE } from '../../packages/simulation/src/ferryProfiles.js';
import { STATIC_SAFETY_METERS } from '../../packages/simulation/src/spatial.js';

beforeAll(initializeRapier);

const transfer: Command['order'] = {
  kind: 'transfer-ferry-rescue',
  vesselId: FERRY_ID,
  reliefVesselId: FERRY_RELIEF_ID,
};

function send(
  battle: BattleSession,
  commandId: string,
  order: Command['order'],
  groupId = FERRY_CREW_ID,
) {
  return battle.submit('reed', {
    schemaVersion: 1,
    battleId: battle.battleId,
    commandId,
    issuerFactionId: 'reed',
    groupId,
    groupRevision: 1,
    order,
  });
}

function vessel(battle: BattleSession, vesselId = FERRY_ID) {
  return battle.observe('reed').ferryContacts!.find((contact) => contact.vesselId === vesselId)!
    .ownState!;
}

function stationBattle(reverseVesselOrder = false) {
  const run = ferryRescueRun('disabled');
  if (reverseVesselOrder) run.scenario.waterTransport!.vessels.reverse();
  const battle = new BattleSession(run.battleId, run.scenario, createRapierSpatialQueries);
  for (const { receivedTick, boundFactionId, command } of run.commands!) {
    if (receivedTick >= 500) break;
    battle.advanceTicks(receivedTick - battle.tick);
    expect(battle.submit(boundFactionId, command)).toMatchObject({ status: 'accepted' });
  }
  battle.advanceTicks(500 - battle.tick);
  return battle;
}

describe('underway ferry rescue', () => {
  it('detects an empty hull anywhere along a fixed-heading rescue-ruleset crossing', () => {
    expect(
      ferryHullSweepOverlaps(
        { x: 0, y: 0, z: 3 },
        { x: 0, y: 0, z: -3 },
        Math.PI,
        SHUTTLE_FERRY_PROFILE,
        { x: 0, y: 0, z: 0 },
        0,
        SHUTTLE_FERRY_PROFILE,
        STATIC_SAFETY_METERS,
      ),
    ).toBe(true);
    expect(
      ferryHullSweepOverlaps(
        { x: 2.5, y: 0, z: 3 },
        { x: 2.5, y: 0, z: -3 },
        Math.PI,
        SHUTTLE_FERRY_PROFILE,
        { x: 0, y: 0, z: 0 },
        Math.PI,
        SHUTTLE_FERRY_PROFILE,
        STATIC_SAFETY_METERS,
      ),
    ).toBe(false);
  });

  it('cancels the failed crossing once while the matched intact shuttle arrives', () => {
    const intact = runHeadless(ferryRescueRun('intact'), createRapierSpatialQueries);
    expect(
      intact.commands.find(({ command }) => command.commandId === 'cross-shuttle')?.outcome,
    ).toMatchObject({ status: 'executed' });
    expect(intact.finalFerries!.find(({ vesselId }) => vesselId === FERRY_ID)).toMatchObject({
      phase: 'docked',
      landingId: 'north-landing',
    });

    const battle = stationBattle();
    try {
      const source = vessel(battle);
      expect(source).toMatchObject({
        phase: 'disabled',
        status: 'disabled',
        speedMetersPerSecond: 0,
        manifest: { groupId: FERRY_CREW_ID, phase: 'aboard' },
      });
      expect(source.landingId).toBeUndefined();
      expect(source.destinationLandingId).toBeUndefined();
      expect(Math.abs(source.positionMeters.z)).toBeLessThan(0.1);
      expect(
        battle.commandOutcomes('reed').filter(({ commandId }) => commandId === 'cross-shuttle'),
      ).toEqual([expect.objectContaining({ status: 'cancelled', reason: 'ferry-unavailable' })]);
      expect(battle.observe('reed').ferryCargoContacts![0].ownState?.location).toEqual({
        kind: 'aboard',
        vesselId: FERRY_ID,
      });
      expect(battle.observe('reed').ferryRescue).not.toHaveProperty('lossTick');
      expect(battle.observe('hill').ferryRescue).toBeUndefined();
    } finally {
      battle.dispose();
    }
  });

  it('keeps both vessels stationary while a blocked plank consumes no transfer time', () => {
    const battle = stationBattle();
    try {
      const entities = (battle as unknown as { entityById: Map<string, LivingEntity> }).entityById;
      const lookout = entities.get('hill-lookout-1')!;
      const saved = lookout.positionMeters;
      lookout.positionMeters = { x: 1.75, y: 0.35, z: 0 };
      expect(send(battle, 'blocked-rescue', transfer)).toMatchObject({ status: 'accepted' });
      battle.advanceTicks(35);
      expect(vessel(battle).rescueTransfer).toMatchObject({ clearTicks: 0 });
      expect(vessel(battle).manifest?.memberIds).toHaveLength(2);
      expect(vessel(battle, FERRY_RELIEF_ID).rescuedManifest).toBeUndefined();
      expect(
        send(
          battle,
          'leave-during-rescue',
          {
            kind: 'return-ferry-rescue',
            vesselId: FERRY_RELIEF_ID,
          },
          FERRY_RELIEF_GROUP_ID,
        ),
      ).toMatchObject({ status: 'rejected' });

      lookout.positionMeters = saved;
      battle.advanceTicks(29);
      expect(vessel(battle).rescueTransfer?.clearTicks).toBe(29);
      expect(
        send(battle, 'cancel-before-commit', { kind: 'cancel-ferry', vesselId: FERRY_ID }),
      ).toMatchObject({ status: 'accepted' });
      battle.advanceTicks(1);
      expect(vessel(battle).rescueTransfer).toBeUndefined();
      expect(vessel(battle).manifest?.memberIds).toHaveLength(2);
      expect(vessel(battle, FERRY_RELIEF_ID).rescuedManifest).toBeUndefined();

      expect(send(battle, 'retry-rescue', transfer)).toMatchObject({ status: 'accepted' });
      battle.advanceTicks(31);
      const relief = vessel(battle, FERRY_RELIEF_ID);
      expect(vessel(battle).manifest).toBeUndefined();
      expect(relief.rescuedManifest).toMatchObject({ groupId: FERRY_CREW_ID, phase: 'aboard' });
      expect(
        new Set([...relief.manifest!.deckSlotIndices!, ...relief.rescuedManifest!.deckSlotIndices!])
          .size,
      ).toBe(3);
    } finally {
      battle.dispose();
    }
  });

  it('keeps a hidden loss out of the opponent’s last-seen hull contact', () => {
    const battle = stationBattle();
    try {
      const disabled = vessel(battle);
      const intact = {
        ...disabled,
        phase: 'crossing' as const,
        status: 'intact' as const,
        speedMetersPerSecond: 2.4,
        destinationLandingId: 'north-landing',
        positionMeters: { x: 0, y: 0, z: 1.5 },
      };
      const memory = new FerryContactMemory();
      const frame = (tick: number, visible: boolean) =>
        ({ tick, factionSeesPoint: () => visible }) as unknown as Parameters<
          FerryContactMemory['capture']
        >[1];
      memory.capture(['hill'], frame(1, true), [intact]);
      memory.capture(['hill'], frame(2, false), [disabled]);
      expect(memory.contactsForFaction('hill')[0]).toMatchObject({
        observedTick: 1,
        visibility: 'last-known',
        status: 'intact',
        positionMeters: intact.positionMeters,
      });
      expect(memory.contactsForFaction('hill')[0].ownState).toBeUndefined();
      memory.capture(['hill'], frame(3, true), [disabled]);
      expect(memory.contactsForFaction('hill')[0]).toMatchObject({
        observedTick: 3,
        visibility: 'visible',
        status: 'disabled',
        positionMeters: disabled.positionMeters,
      });
      expect(memory.contactsForFaction('hill')[0].ownState).toBeUndefined();
    } finally {
      battle.dispose();
    }
  });

  it('updates both passenger poses on the commit tick regardless of vessel iteration order', () => {
    const battle = stationBattle(true);
    try {
      const crew = vessel(battle).manifest!;
      expect(send(battle, 'reverse-order-rescue', transfer)).toMatchObject({ status: 'accepted' });
      battle.advanceTicks(29);
      expect(vessel(battle).rescueTransfer?.clearTicks).toBe(29);
      battle.advanceTicks(1);
      expect(vessel(battle).manifest).toBeUndefined();
      const relief = vessel(battle, FERRY_RELIEF_ID);
      expect(relief.rescuedManifest?.memberIds).toEqual(crew.memberIds);
      const passengers = battle
        .observe('reed')
        .ownEntities.filter(({ entityId }) => crew.memberIds.includes(entityId));
      expect(passengers).toHaveLength(2);
      for (const { positionMeters } of passengers) {
        expect(Math.abs(positionMeters.x - relief.positionMeters.x)).toBeLessThan(0.5);
        expect(positionMeters.y).toBeCloseTo(0.35);
      }
    } finally {
      battle.dispose();
    }
  });

  it('releases the reservation if relief authority is lost immediately before commit', () => {
    const battle = stationBattle();
    try {
      const crew = vessel(battle).manifest!;
      expect(send(battle, 'rescue-before-relief-loss', transfer)).toMatchObject({
        status: 'accepted',
      });
      battle.advanceTicks(29);
      const { ferries } = battle as unknown as {
        ferries: { ferries: Map<string, { phase: string; status: string }> };
      };
      const relief = ferries.ferries.get(FERRY_RELIEF_ID)!;
      relief.phase = 'disabled';
      relief.status = 'disabled';
      battle.advanceTicks(1);
      expect(vessel(battle).manifest).toEqual(crew);
      expect(vessel(battle).rescueTransfer).toBeUndefined();
      expect(vessel(battle, FERRY_RELIEF_ID).rescuedManifest).toBeUndefined();
      expect(battle.commandOutcomes('reed')).toContainEqual(
        expect.objectContaining({
          commandId: 'rescue-before-relief-loss',
          status: 'cancelled',
          reason: 'ferry-unavailable',
        }),
      );
    } finally {
      battle.dispose();
    }
  });

  it('rejects a rescue when the relief operator capacity cannot take the whole crew', () => {
    const scenario = createFerryRescueScenario();
    const group = scenario.groups.find(({ groupId }) => groupId === FERRY_RELIEF_GROUP_ID)!;
    const operator = scenario.entities.find(({ entityId }) => entityId === group.memberIds[0])!;
    const slots = scenario.waterTransport!.landings[2].shoreSlotsMeters;
    slots.push({ x: 6, y: 0.25, z: 8 });
    scenario.waterTransport!.landings[3].shoreSlotsMeters.push({ x: 6, y: 0.25, z: -8 });
    scenario.ferryCargo!.shoreSlots[2].positionMeters = { x: 6.75, y: 0.25, z: 7.8 };
    scenario.ferryCargo!.shoreSlots[3].positionMeters = { x: 6.75, y: 0.25, z: -7.8 };
    const extras = [slots[1], slots[2]].map((positionMeters, index) => ({
      ...structuredClone(operator),
      entityId: `reed-relief-extra-${index}`,
      positionMeters,
    }));
    operator.positionMeters = slots[0];
    group.memberIds.push(...extras.map(({ entityId }) => entityId));
    scenario.entities.push(...extras);
    const run = ferryRescueRun('disabled');
    const result = runHeadless(
      {
        ...run,
        scenario,
        finalTick: 510,
        commands: run.commands!.filter(
          ({ command, receivedTick }) =>
            command.commandId !== 'stage-relief' && receivedTick <= 500,
        ),
      },
      createRapierSpatialQueries,
    );
    expect(
      result.commands.find(({ command }) => command.commandId === 'approach-wreck')?.outcome,
    ).toMatchObject({ status: 'executed' });
    expect(
      result.commands.find(({ command }) => command.commandId === 'transfer-crew')?.outcome,
    ).toMatchObject({ status: 'rejected', reason: 'ferry-unavailable' });
    expect(
      result.finalFerries?.find(({ vesselId }) => vesselId === FERRY_ID)?.manifest?.memberIds,
    ).toHaveLength(2);
  });

  it('replays each checkpoint exactly and waits for the occupied landing at either rate', () => {
    const run = ferryRescueRun('occupied');
    const atRate = (rate: BattleRate) => {
      const battle = new BattleSession(run.battleId, run.scenario, createRapierSpatialQueries);
      const clock = new FixedTickScheduler(0, rate);
      let wallMs = 0;
      const stepTo = (tick: number) => {
        while (battle.tick < tick) {
          const { steps } = clock.pulse((wallMs += 16));
          battle.advanceTicks(Math.min(steps, tick - battle.tick));
        }
      };
      const checkpoints = [];
      try {
        for (const { receivedTick, boundFactionId, command } of run.commands!) {
          stepTo(receivedTick);
          if (command.commandId === 'cross-shuttle') checkpoints.push(battle.exportTrace());
          if (command.commandId === 'transfer-crew') checkpoints.push(battle.exportTrace());
          if (command.commandId === 'return-relief') {
            expect(vessel(battle, FERRY_RELIEF_ID).rescuedManifest?.memberIds).toHaveLength(2);
          }
          if (command.commandId === 'land-rescued-crew') {
            expect(
              send(
                battle,
                'operator-must-stay-aboard',
                {
                  kind: 'disembark-ferry',
                  vesselId: FERRY_RELIEF_ID,
                },
                FERRY_RELIEF_GROUP_ID,
              ),
            ).toMatchObject({ status: 'rejected', reason: 'ferry-unavailable' });
            expect(
              send(battle, 'rescued-crew-cannot-steer', {
                kind: 'cross-ferry',
                vesselId: FERRY_RELIEF_ID,
                landingId: 'relief-north-landing',
              }),
            ).toMatchObject({ status: 'rejected', reason: 'ferry-unavailable' });
          }
          if (command.commandId === 'clear-relief-shore') {
            expect(vessel(battle, FERRY_RELIEF_ID).rescuedManifest?.phase).toBe('awaiting-landing');
          }
          expect(battle.submit(boundFactionId, command), command.commandId).toMatchObject({
            status: 'accepted',
          });
          if (command.commandId === 'transfer-crew') {
            stepTo(receivedTick + 10);
            const beforePause = battle.observe('reed');
            clock.setRate(0, wallMs);
            battle.advanceTicks(clock.pulse((wallMs += 100)).steps);
            expect(battle.observe('reed')).toEqual(beforePause);
            clock.setRate(rate, wallMs);
            checkpoints.push(battle.exportTrace());
          }
        }
        stepTo(run.finalTick);
        expect(vessel(battle, FERRY_RELIEF_ID)).toMatchObject({
          phase: 'docked',
          manifest: { groupId: FERRY_RELIEF_GROUP_ID, phase: 'aboard' },
        });
        expect(vessel(battle, FERRY_RELIEF_ID).rescuedManifest).toBeUndefined();
        expect(battle.observe('reed').ferryCargoContacts![0].ownState).toMatchObject({
          cargoId: FERRY_CARGO_ID,
          location: { kind: 'aboard', vesselId: FERRY_ID },
        });
        return [...checkpoints, battle.exportTrace()];
      } finally {
        battle.dispose();
      }
    };
    const checkpoints = atRate(1);
    expect(atRate(4)).toEqual(checkpoints);
    for (const trace of checkpoints) {
      const replay = replayTrace(trace, createRapierSpatialQueries);
      try {
        expect(JSON.stringify(replay.exportTrace())).toBe(JSON.stringify(trace));
      } finally {
        replay.dispose();
      }
    }
  });
});
