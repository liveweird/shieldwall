import { beforeAll, describe, expect, it } from 'vitest';
import {
  parseWorkerResponse,
  TICK_HZ,
  type CommandOutcome,
  type FactionObservation,
  type HeadlessRun,
  type WorkerRequest,
} from '../../packages/contracts/src/index.js';
import {
  FERRY_CREW_ID,
  FERRY_ID,
  FERRY_NORTH_LANDING_ID,
  FERRY_SOUTH_LANDING_ID,
  type FerryLayout,
} from '../../packages/simulation/src/ferryScenario.js';
import { FERRY_CARGO_ID } from '../../packages/simulation/src/ferryCargoScenario.js';
import { FERRY_FIRE_IGNITION_TICK } from '../../packages/simulation/src/ferryFireScenario.js';
import {
  ferryCargoRun,
  ferryFireRun,
  ferryRouteRun,
  ferryRun,
  runHeadless,
} from '../../packages/simulation/src/headless.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { WorkerSession } from '../../packages/simulation/src/workerSession.js';

beforeAll(initializeRapier);

function throughTick(input: HeadlessRun, finalTick: number) {
  return runHeadless(
    {
      ...input,
      finalTick,
      commands: input.commands!.filter((item) => item.receivedTick <= finalTick),
    },
    createRapierSpatialQueries,
  );
}

const CHECKPOINTS = [19, 150, 225, 380, 590, 850, 885, 1_000, 1_250];

function runThroughWorker(input: HeadlessRun, rate: 1 | 2 | 4, ticks = CHECKPOINTS) {
  let now = 0;
  let requestId = 0;
  let observation: FactionObservation | undefined;
  const outcomes = new Map<string, CommandOutcome>();
  const snapshots = new Map<number, FactionObservation>();
  const checkpoints = new Set(ticks);
  const worker = new WorkerSession((message) => {
    const { payload } = message;
    if (payload.kind === 'error') throw new Error(payload.message);
    if (payload.kind === 'ready' || payload.kind === 'frame') {
      observation = payload.observation;
      if (checkpoints.has(observation.tick)) {
        parseWorkerResponse(message);
        snapshots.set(observation.tick, observation);
      }
    }
    if (payload.kind === 'command-outcome') {
      parseWorkerResponse(message);
      outcomes.set(payload.outcome.commandId, payload.outcome);
    }
  }, createRapierSpatialQueries);
  const send = (payload: WorkerRequest['payload']) => {
    worker.receive(
      {
        schemaVersion: 1,
        messageKind: 'request',
        requestId: `ferry-request-${++requestId}`,
        payload,
      },
      now,
    );
  };
  try {
    send({
      kind: 'initialize',
      scenario: input.scenario,
      battleId: input.battleId,
      initialRate: 0,
      playerFactionId: 'reed',
    });
    const commands = [...input.commands!];
    send({ kind: 'submit-command', command: commands.shift()!.command });
    now += 1_000;
    worker.pulse(now);
    send({ kind: 'observe' });
    expect(observation?.tick).toBe(0);
    expect(observation?.ferryContacts?.[0].ownState?.landingId).toBe(FERRY_SOUTH_LANDING_ID);
    send({ kind: 'set-rate', rate });

    const wallTimeLimit = now + (input.finalTick * 1_000) / (TICK_HZ * rate) + 1_000;
    for (let tick = 0; tick < input.finalTick;) {
      now += 5;
      if (now > wallTimeLimit) throw new Error(`The ferry Worker stopped at tick ${tick}.`);
      worker.pulse(now);
      tick = observation!.tick;
      while (commands[0]?.receivedTick === tick) {
        send({ kind: 'submit-command', command: commands.shift()!.command });
      }
    }
    expect(commands).toEqual([]);
    return { snapshots, outcomes };
  } finally {
    worker.dispose();
  }
}

describe('ferry drill', () => {
  it.each(['clear', 'occupied'] satisfies FerryLayout[])(
    'replays the complete %s round trip and its mid-transfer checkpoints exactly',
    (layout) => {
      const input = ferryRun(layout);
      const aboardIds = input.scenario.groups.find(
        ({ groupId }) => groupId === FERRY_CREW_ID,
      )!.memberIds;
      const checkpoints = [150, 225, 380, input.finalTick].map((tick) => throughTick(input, tick));
      const [boarding, crossing, unloading, final] = checkpoints.map(
        (trace) => trace.finalFerries![0],
      );
      expect(boarding.manifest).toMatchObject({ phase: 'boarding', memberIds: aboardIds });
      expect(crossing).toMatchObject({
        phase: 'crossing',
        destinationLandingId: FERRY_NORTH_LANDING_ID,
        manifest: { phase: 'aboard', memberIds: aboardIds },
      });
      expect(unloading.landingId).toBe(FERRY_NORTH_LANDING_ID);
      expect(unloading.manifest?.phase).toBe(
        layout === 'occupied' ? 'awaiting-landing' : undefined,
      );
      expect(
        checkpoints[0].commands.find(({ command }) => command.commandId === 'board-south')?.outcome
          .status,
      ).toBe('accepted');
      expect(
        checkpoints[2].commands.find(({ command }) => command.commandId === 'disembark-north')
          ?.outcome.status,
      ).toBe(layout === 'occupied' ? 'accepted' : 'executed');
      expect(checkpoints[2].finalObservations![1].ferryContacts).toMatchObject([
        { vesselId: unloading.vesselId, visibility: 'visible' },
      ]);
      expect(final).toMatchObject({ phase: 'docked', landingId: FERRY_SOUTH_LANDING_ID });
      expect(final.manifest).toBeUndefined();
      const completed = checkpoints.at(-1)!;
      for (const { command, outcome } of completed.commands.slice(1)) {
        expect(outcome.status, command.commandId).toBe('executed');
      }
      for (const trace of checkpoints) {
        const [reed, hill] = trace.finalObservations!;
        expect(reed.ownGroups.find(({ groupId }) => groupId === FERRY_CREW_ID)?.memberIds).toEqual(
          aboardIds,
        );
        expect(
          reed.ownEntities
            .filter(({ entityId }) => aboardIds.includes(entityId))
            .map(({ entityId }) => entityId),
        ).toEqual(aboardIds);
        expect(hill.ferryContacts?.every(({ ownState }) => ownState === undefined)).toBe(true);
        const replay = replayTrace(trace, createRapierSpatialQueries);
        try {
          expect(JSON.stringify(replay.exportTrace())).toBe(JSON.stringify(trace));
        } finally {
          replay.dispose();
        }
      }
      const passengers = completed.finalObservations![0].ownEntities.filter(({ entityId }) =>
        aboardIds.includes(entityId),
      );
      expect(passengers.every(({ positionMeters }) => positionMeters.z > 11)).toBe(true);
    },
  );

  it('preserves the occupied-landing sequence and command outcomes at equal Worker ticks', () => {
    const input = ferryRun('occupied');
    const normal = runThroughWorker(input, 1);
    const group = normal.snapshots
      .get(19)!
      .ownGroups.find(({ groupId }) => groupId === FERRY_CREW_ID);
    expect(group?.movement).toMatchObject({ status: 'blocked', reason: 'no-route' });
    expect(normal.snapshots.get(380)?.ferryContacts?.[0].ownState?.manifest?.phase).toBe(
      'awaiting-landing',
    );
    expect(normal.snapshots.get(590)?.ferryContacts?.[0].ownState?.manifest).toBeUndefined();
    expect(normal.outcomes.get('disembark-north')).toMatchObject({ status: 'executed' });
    expect(runThroughWorker(input, 2)).toEqual(normal);
    expect(runThroughWorker(input, 4)).toEqual(normal);
  }, 20_000);
});

describe('quay fire ferry evacuation', () => {
  it.each(['clear', 'occupied'] satisfies FerryLayout[])(
    'retains the wreck and crate and evacuates the whole original crew with %s shore',
    (layout) => {
      const input = ferryFireRun(layout);
      const [beforeFire, heating, wreck, final] = [
        FERRY_FIRE_IGNITION_TICK - 10,
        FERRY_FIRE_IGNITION_TICK + 30,
        1_100,
        input.finalTick,
      ].map((tick) => throughTick(input, tick));
      const intact = beforeFire.finalFerries![0];
      expect(intact).toMatchObject({ moored: true, status: 'intact', phase: 'docked' });
      expect(intact.integrityFraction).toBe(
        input.scenario.waterTransport!.vessels[0].initialIntegrityFraction,
      );
      expect(heating.finalFerries![0].integrityFraction).toBeLessThan(intact.integrityFraction!);
      expect(heating.finalFerries![0].status).toBe('intact');
      expect(
        beforeFire.commands.find(({ command }) => command.commandId === 'try-moored-departure')
          ?.outcome,
      ).toMatchObject({ status: 'rejected', reason: 'ferry-unavailable' });
      const wrecked = wreck.finalFerries![0];
      expect(wrecked).toMatchObject({
        status: 'destroyed',
        integrityFraction: 0,
        landingId: FERRY_SOUTH_LANDING_ID,
        positionMeters: intact.positionMeters,
        speedMetersPerSecond: 0,
      });
      const originalCrew = input.scenario.groups[0].memberIds;
      if (layout === 'occupied') {
        expect(wrecked.manifest).toMatchObject({
          phase: 'awaiting-landing',
          memberIds: originalCrew,
        });
      } else {
        expect(wrecked.manifest).toBeUndefined();
      }
      expect(final.finalFerries![0].manifest).toBeUndefined();
      const crew = final.finalObservations![0].ownEntities.filter(({ entityId }) =>
        originalCrew.includes(entityId),
      );
      expect(crew.map(({ entityId }) => entityId)).toEqual(originalCrew);
      expect(crew.every(({ positionMeters }) => positionMeters.z > 11)).toBe(true);
      expect(
        final.commands.find(({ command }) => command.commandId === 'evacuated-crew-inland')?.outcome
          .status,
      ).toBe('executed');
      for (const trace of [beforeFire, heating, wreck, final]) {
        expect(trace.finalFerryCargo).toMatchObject({
          cargoId: FERRY_CARGO_ID,
          location: { kind: 'aboard', vesselId: FERRY_ID },
        });
        expect(trace.finalFerryCargo?.transfer).toBeUndefined();
        const replay = replayTrace(trace, createRapierSpatialQueries);
        try {
          expect(JSON.stringify(replay.exportTrace())).toBe(JSON.stringify(trace));
        } finally {
          replay.dispose();
        }
      }
    },
  );

  it('matches wreck, evacuation and cargo state at equal Worker ticks', () => {
    const input = ferryFireRun('occupied');
    const checkpoints = [590, 630, 1_100, 1_430, input.finalTick];
    const reference = runThroughWorker(input, 1, checkpoints);
    expect(reference.snapshots.get(1_100)?.ferryContacts?.[0].ownState).toMatchObject({
      status: 'destroyed',
      manifest: { phase: 'awaiting-landing' },
    });
    expect(reference.snapshots.get(1_430)?.ferryContacts?.[0].ownState?.manifest).toBeUndefined();
    expect(reference.outcomes.get('evacuated-crew-inland')).toMatchObject({ status: 'executed' });
    expect(runThroughWorker(input, 2, checkpoints)).toEqual(reference);
    expect(runThroughWorker(input, 4, checkpoints)).toEqual(reference);
  }, 35_000);
});

describe('ferry cargo drill', () => {
  it.each(['clear', 'occupied'] satisfies FerryLayout[])(
    'retains the crate at its source until atomic transfer in the %s layout',
    (layout) => {
      const input = ferryCargoRun(layout);
      const ticks = [220, 280, 450, input.finalTick];
      const phases = ticks.map((tick) => throughTick(input, tick));
      expect(phases[0].finalFerryCargo).toMatchObject({
        location: { kind: 'shore', landingId: FERRY_SOUTH_LANDING_ID },
        transfer: { action: 'load', phase: 'transferring' },
      });
      expect(phases[1].finalFerryCargo).toMatchObject({
        location: { kind: 'aboard', vesselId: FERRY_ID },
      });
      expect(phases[1].finalFerries?.[0].phase).toBe('crossing');
      if (layout === 'occupied') {
        expect(phases[2].finalFerryCargo).toMatchObject({
          location: { kind: 'aboard' },
          transfer: { action: 'unload', phase: 'awaiting-shore' },
        });
        expect(
          phases[2].commands.find(({ command }) => command.commandId === 'unload-crate')?.outcome
            .status,
        ).toBe('accepted');
      } else {
        expect(phases[2].finalFerryCargo?.location).toEqual({
          kind: 'shore',
          landingId: FERRY_NORTH_LANDING_ID,
        });
      }
      const final = phases.at(-1)!;
      expect(final.finalFerryCargo).toEqual({
        cargoId: FERRY_CARGO_ID,
        factionId: 'reed',
        massKilograms: 96,
        location: { kind: 'shore', landingId: FERRY_NORTH_LANDING_ID },
      });
      expect(final.finalFerries?.[0].manifest).toBeUndefined();
      for (const { command, outcome } of final.commands) {
        expect(outcome.status, command.commandId).toBe('executed');
      }
      for (const trace of phases) {
        const [reed, hill] = trace.finalObservations!;
        expect(reed.ferryCargoContacts).toMatchObject([
          { cargoId: FERRY_CARGO_ID, ownState: trace.finalFerryCargo },
        ]);
        expect(hill.ferryCargoContacts?.every((contact) => contact.ownState === undefined)).toBe(
          true,
        );
        const replay = replayTrace(trace, createRapierSpatialQueries);
        try {
          expect(JSON.stringify(replay.exportTrace())).toBe(JSON.stringify(trace));
        } finally {
          replay.dispose();
        }
      }
    },
  );

  it('lets an explicit cancel keep a blocked crate aboard without changing passenger authority', () => {
    const input = ferryCargoRun('occupied');
    const prior = input.commands!.find(({ command }) => command.commandId === 'unload-crate')!;
    const cancelled = throughTick(
      {
        ...input,
        commands: [
          ...input.commands!.filter(({ receivedTick }) => receivedTick < 455),
          {
            ...prior,
            receivedTick: 455,
            command: {
              ...prior.command,
              commandId: 'cancel-cargo',
              order: { kind: 'cancel-ferry', vesselId: FERRY_ID },
            },
          },
        ],
      },
      470,
    );
    expect(cancelled.finalFerryCargo?.location).toEqual({ kind: 'aboard', vesselId: FERRY_ID });
    expect(cancelled.finalFerryCargo?.transfer).toBeUndefined();
    expect(cancelled.finalFerries?.[0].manifest).toMatchObject({
      groupId: FERRY_CREW_ID,
      phase: 'aboard',
    });
    expect(
      cancelled.commands.find(({ command }) => command.commandId === 'unload-crate')?.outcome,
    ).toMatchObject({ status: 'cancelled', reason: 'superseded' });
  });

  it('rejects a structurally valid replay with the wrong reserved vessel', () => {
    const trace = throughTick(ferryCargoRun('occupied'), 450);
    trace.finalFerryCargo!.transfer!.vesselId = 'other-vessel';
    expect(() => replayTrace(trace, createRapierSpatialQueries)).toThrow(
      'Trace outcomes do not match deterministic replay.',
    );
  });

  it('matches cargo locations and outcomes at equal Worker ticks at three rates', () => {
    const input = ferryCargoRun('occupied');
    const checkpoints = [220, 280, 450, 600, 875];
    const normal = runThroughWorker(input, 1, checkpoints);
    expect(normal.snapshots.get(450)?.ferryCargoContacts?.[0].ownState?.transfer?.phase).toBe(
      'awaiting-shore',
    );
    expect(normal.outcomes.get('unload-crate')).toMatchObject({ status: 'executed' });
    expect(runThroughWorker(input, 2, checkpoints)).toEqual(normal);
    expect(runThroughWorker(input, 4, checkpoints)).toEqual(normal);
  }, 20_000);
});

describe('Reed Shoal ferry route', () => {
  it('replays the loaded detour, turning at the ordered waypoints on both legs', () => {
    const input = ferryRouteRun();
    const traces = [360, 500, 1_150, 1_290, input.finalTick].map((tick) =>
      throughTick(input, tick),
    );
    for (const [index, trace] of traces.entries()) {
      const ferry = trace.finalFerries![0];
      const cargo = trace.finalFerryCargo!;
      if (index < 4) {
        expect(ferry).toMatchObject({ phase: 'crossing', routeLegIndex: 2 });
        expect(ferry.positionMeters.x).toBe(7);
        expect(cargo.location).toEqual({ kind: 'aboard', vesselId: FERRY_ID });
        expect(ferry.manifest?.memberIds).toEqual(input.scenario.groups[0].memberIds);
        const cargoPosition = trace.finalObservations![0].ferryCargoContacts![0].positionMeters;
        expect(
          Math.hypot(
            cargoPosition.x - ferry.positionMeters.x,
            cargoPosition.z - ferry.positionMeters.z,
          ),
        ).toBeCloseTo(Math.hypot(0.6, 1.55));
      }
      if (index === 0 || index === 2) {
        expect(ferry.speedMetersPerSecond).toBe(0);
        expect(ferry.positionMeters.z).toBe(index === 0 ? 10 : -10);
        expect(ferry.facingRadians).toBeGreaterThan(index === 0 ? Math.PI / 2 : 0);
        expect(ferry.facingRadians).toBeLessThan(index === 0 ? Math.PI : Math.PI / 2);
      }
      if (index === 1 || index === 3) {
        expect(ferry.speedMetersPerSecond).toBe(2.4);
        expect(Math.abs(ferry.positionMeters.z)).toBeLessThan(3);
      }
      const replay = replayTrace(trace, createRapierSpatialQueries);
      try {
        expect(JSON.stringify(replay.exportTrace())).toBe(JSON.stringify(trace));
      } finally {
        replay.dispose();
      }
    }
    const completed = traces.at(-1)!;
    for (const { command, outcome } of completed.commands) {
      expect(outcome.status, command.commandId).toBe('executed');
    }
    expect(completed.finalFerries![0]).toMatchObject({
      phase: 'docked',
      landingId: FERRY_SOUTH_LANDING_ID,
      facingRadians: Math.PI / 2,
    });
    expect(completed.finalFerries![0].routeLegIndex).toBeUndefined();
    expect(completed.finalFerryCargo?.location).toEqual({
      kind: 'shore',
      landingId: FERRY_SOUTH_LANDING_ID,
    });
  });

  it('keeps the loaded turns and both deliveries identical at equal Worker ticks', () => {
    const input = ferryRouteRun();
    const checkpoints = [320, 360, 500, 790, 1_150, 1_290, input.finalTick];
    const reference = runThroughWorker(input, 1, checkpoints);
    expect(reference.snapshots.get(360)?.ferryContacts?.[0].ownState?.routeLegIndex).toBe(2);
    expect(reference.outcomes.get('sail-north')).toMatchObject({ status: 'executed' });
    expect(reference.outcomes.get('sail-south')).toMatchObject({ status: 'executed' });
    expect(runThroughWorker(input, 2, checkpoints)).toEqual(reference);
    expect(runThroughWorker(input, 4, checkpoints)).toEqual(reference);
  }, 35_000);
});
