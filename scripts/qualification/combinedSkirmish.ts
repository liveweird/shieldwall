import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { CommandOrder, FactionObservation } from '../../packages/contracts/src/index.js';
import {
  COMBINED_CART_TARGET,
  COMBINED_MOUNT_TARGET,
  COMBINED_REED_DOG_ID,
  COMBINED_REED_DRAFT_DRIVER_ID,
  COMBINED_REED_DRAFT_HORSE_ID,
  COMBINED_REED_HANDLER_ID,
  COMBINED_REED_MOUNT_ID,
  COMBINED_REED_RIDER_ID,
  COMBINED_REED_VEHICLE_ID,
  createCombinedSkirmishScenario,
} from '../../packages/simulation/src/combinedSkirmishScenario.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';

const populations = [24, 80, 200] as const;
const requested = process.argv[2];
const selected = populations.filter(
  (size) => requested === undefined || String(size) === requested,
);
if (!selected.length) throw new Error('Choose a combined population of 24, 80 or 200.');
const outputDirectory = process.argv[3] ?? '/tmp/shieldwall-combined';
await mkdir(outputDirectory, { recursive: true });

function timing(samples: number[]) {
  const sorted = [...samples].sort((left, right) => left - right);
  const at = (fraction: number) =>
    Number(sorted[Math.ceil(sorted.length * fraction) - 1].toFixed(3));
  return { samples: sorted.length, p50Ms: at(0.5), p95Ms: at(0.95), p99Ms: at(0.99) };
}

function submit(
  session: BattleSession,
  observation: FactionObservation,
  memberId: string,
  commandId: string,
  order: CommandOrder,
) {
  const group = observation.ownGroups.find(({ memberIds }) => memberIds.includes(memberId));
  assert.ok(group, `Missing group for ${memberId}`);
  const outcome = session.submit('reed', {
    schemaVersion: 1,
    battleId: observation.battleId,
    issuerFactionId: 'reed',
    commandId,
    groupId: group.groupId,
    groupRevision: group.revision,
    order,
  });
  assert.equal(outcome.status, 'accepted', JSON.stringify(outcome));
}

await initializeRapier();
const results = [];
for (const population of selected) {
  const scenario = createCombinedSkirmishScenario(population);
  const session = new BattleSession(scenario.scenarioId, scenario, createRapierSpatialQueries);
  try {
    assert.equal(
      scenario.entities.length + scenario.animals!.length + scenario.vehicles!.length,
      population,
    );
    const riderId = COMBINED_REED_RIDER_ID;
    const driverId = COMBINED_REED_DRAFT_DRIVER_ID;
    const dog = { handlerEntityId: COMBINED_REED_HANDLER_ID, dogEntityId: COMBINED_REED_DOG_ID };
    const initial = session.observe('reed');
    submit(session, initial, riderId, 'mount', {
      kind: 'mount',
      riderEntityId: riderId,
      horseEntityId: COMBINED_REED_MOUNT_ID,
    });
    submit(session, initial, driverId, 'harness', {
      kind: 'harness',
      driverEntityId: driverId,
      horseEntityId: COMBINED_REED_DRAFT_HORSE_ID,
      vehicleId: COMBINED_REED_VEHICLE_ID,
    });
    const infantry = initial.ownEntities.find(({ entityId }) => entityId.startsWith('reed-line-'))!;
    const bow = initial.ownEntities.find(({ equipment }) => equipment?.ranged)!;
    submit(session, initial, infantry.entityId, 'infantry-advance', {
      kind: 'move',
      destinationMeters: { x: 5, z: 2 },
    });
    submit(session, initial, bow.entityId, 'bow-shoot', { kind: 'shoot' });
    submit(session, initial, dog.handlerEntityId, 'handler-advance', {
      kind: 'move',
      destinationMeters: { x: 9, z: 5 },
    });

    const tickSamples: number[] = [];
    const observationSamples: number[] = [];
    const vehicleDistance = new Map<string, number>();
    const associationModes = new Set<string>();
    const dogAttacks = new Set<string>();
    const dogWindups = new Set<string>();
    let final = initial;
    while (!session.battleFinished) {
      const beforeTick = performance.now();
      session.advanceTicks(1);
      const beforeObservation = performance.now();
      final = session.observe('reed');
      const observedAt = performance.now();
      if (session.tick > 60) {
        tickSamples.push(beforeObservation - beforeTick);
        observationSamples.push(observedAt - beforeObservation);
      }
      const observations = [final];
      if (session.tick % 10 === 0 || session.battleFinished) {
        observations.push(session.observe('hill'));
      }
      for (const observation of observations) {
        const { factionId } = observation;
        for (const pair of observation.mounts!) {
          if (observation.ownEntities.some(({ entityId }) => entityId === pair.riderEntityId))
            associationModes.add(`${factionId}:mount:${pair.phase}`);
        }
        for (const pair of observation.harnesses!) {
          if (observation.ownEntities.some(({ entityId }) => entityId === pair.driverEntityId))
            associationModes.add(`${factionId}:harness:${pair.phase}`);
        }
        for (const pair of observation.warDogs!) {
          associationModes.add(`${factionId}:dog:${pair.mode}`);
        }
        for (const contact of observation.animalContacts!) {
          if (
            contact.species === 'dog' &&
            contact.visibility === 'visible' &&
            contact.activity === 'attacking'
          )
            dogWindups.add(contact.entityId);
        }
        for (const event of observation.meleeEvents ?? []) {
          if (scenario.dogHandlers!.some(({ dogEntityId }) => dogEntityId === event.attackerId))
            dogAttacks.add(`${event.tick}:${event.attackerId}:${event.targetId}:${event.result}`);
        }
        for (const vehicle of observation.vehicleContacts!) {
          if (vehicle.factionId !== factionId || vehicle.visibility !== 'visible') continue;
          const start = scenario.vehicles!.find(
            ({ vehicleId }) => vehicleId === vehicle.vehicleId,
          )!;
          const travel = Math.hypot(
            vehicle.positionMeters.x - start.positionMeters.x,
            vehicle.positionMeters.z - start.positionMeters.z,
          );
          vehicleDistance.set(
            vehicle.vehicleId,
            Math.max(vehicleDistance.get(vehicle.vehicleId) ?? 0, travel),
          );
        }
      }
      if (session.tick === 75) {
        submit(session, final, riderId, 'charge', {
          kind: 'move',
          style: 'charge',
          destinationMeters: COMBINED_MOUNT_TARGET,
        });
        submit(session, final, driverId, 'drive', {
          kind: 'move',
          destinationMeters: COMBINED_CART_TARGET,
        });
      }
      if (session.tick === 240) {
        submit(session, final, riderId, 'dismount', { kind: 'dismount', riderEntityId: riderId });
      }
      if (session.tick === 420) {
        submit(session, final, dog.handlerEntityId, 'release', {
          kind: 'war-dog',
          action: 'release',
          ...dog,
        });
        submit(session, final, dog.handlerEntityId, 'handler-clear-lane', {
          kind: 'move',
          destinationMeters: { x: 16, z: 9 },
        });
      }
      if (session.tick === 640) {
        const status = final.warDogs!.find(({ dogEntityId }) => dogEntityId === dog.dogEntityId);
        if (status?.canCommand) {
          submit(session, final, dog.handlerEntityId, 'recall', {
            kind: 'war-dog',
            action: 'recall',
            ...dog,
          });
        }
      }
      if (session.tick === 740) {
        submit(session, final, driverId, 'unharness', {
          kind: 'unharness',
          driverEntityId: driverId,
        });
      }
    }

    const trace = session.exportTrace();
    const serialized = JSON.stringify(trace);
    await writeFile(join(outputDirectory, `combined-${population}.json`), `${serialized}\n`);
    const replay = replayTrace(JSON.parse(serialized), createRapierSpatialQueries);
    try {
      assert.equal(JSON.stringify(replay.exportTrace()), serialized);
    } finally {
      replay.dispose();
    }
    const playerOrders = trace.commands
      .filter(({ origin }) => origin !== 'ai')
      .map(({ outcome }) => outcome);
    for (const outcome of playerOrders) {
      assert.equal(outcome.status, 'executed', JSON.stringify(outcome));
    }
    const cpuSpecialistOrders = trace.commands
      .filter(
        ({ command, origin }) =>
          origin === 'ai' &&
          ['mount', 'dismount', 'harness', 'unharness', 'war-dog'].includes(command.order.kind),
      )
      .map(({ command, outcome }) => ({ order: command.order, outcome }));
    for (const kind of ['mount', 'harness', 'war-dog']) {
      assert.ok(
        cpuSpecialistOrders.some(
          ({ order, outcome }) => order.kind === kind && outcome.status === 'executed',
        ),
        `Hill did not execute a ${kind} order at ${population} actors.`,
      );
    }
    for (const { vehicleId } of scenario.vehicles!) {
      assert.ok((vehicleDistance.get(vehicleId) ?? 0) > 1, `${vehicleId} did not drive.`);
    }
    results.push({
      population,
      warriors: scenario.entities.length,
      animals: scenario.animals!.length,
      vehicles: scenario.vehicles!.length,
      seed: scenario.seed,
      finalTick: trace.finalTick,
      outcome: final.battleOutcome,
      associationModes: [...associationModes].sort(),
      dogsObservedAttacking: [...dogWindups].sort(),
      dogAttackEvents: dogAttacks.size,
      dogHits: [...dogAttacks].filter((event) => event.endsWith(':hit')).length,
      vehicleTravelMeters: Object.fromEntries(vehicleDistance),
      playerOrders,
      cpuSpecialistOrders,
      exactReplay: true,
      tick: timing(tickSamples),
      observation: timing(observationSamples),
      finalObservationBytes: Buffer.byteLength(JSON.stringify(final)),
    });
  } finally {
    session.dispose();
  }
}
console.log(
  JSON.stringify({ architecture: process.arch, runtime: process.version, results }, null, 2),
);
