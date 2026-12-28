import { beforeAll, expect, it } from 'vitest';
import {
  parseWorkerResponse,
  type FactionObservation,
  type WorkerRequestPayload,
} from '../../packages/contracts/src/index.js';
import { createPackDeliveryScenario } from '../../packages/simulation/src/packDeliveryScenario.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { WorkerSession } from '../../packages/simulation/src/workerSession.js';

beforeAll(initializeRapier);

it.each([1, 2, 4] as const)('publishes the same water delivery contacts at %i×', (rate) => {
  const battleId = 'water-delivery-worker';
  const scenario = createPackDeliveryScenario('wide');
  const session = new BattleSession(battleId, scenario, createRapierSpatialQueries);
  let latest: FactionObservation | undefined;
  const worker = new WorkerSession((message) => {
    const { payload } = parseWorkerResponse(message);
    if (payload.kind === 'error') throw new Error(payload.message);
    if (payload.kind === 'ready' || payload.kind === 'frame') latest = payload.observation;
  }, createRapierSpatialQueries);
  let now = 0;
  let sequence = 0;
  const send = (payload: WorkerRequestPayload) =>
    worker.receive(
      {
        schemaVersion: 1,
        messageKind: 'request',
        requestId: `water-delivery-worker-${++sequence}`,
        payload,
      },
      now,
    );
  try {
    send({ kind: 'initialize', battleId, scenario, playerFactionId: 'reed', initialRate: 0 });
    worker.pulse((now += 1_000));
    send({ kind: 'observe' });
    expect(latest).toEqual(session.observe('reed'));

    send({ kind: 'set-rate', rate });
    for (const tick of [60, 160, 400, 900, 1_200]) {
      while (latest!.tick < tick && now < 60_000) worker.pulse((now += 5));
      expect(latest!.tick).toBe(tick);
      session.advanceTicks(tick - session.tick);
      expect(latest).toEqual(session.observe('reed'));

      if (tick === 160) {
        const beforePause = latest;
        send({ kind: 'set-rate', rate: 0 });
        worker.pulse((now += 2_000));
        send({ kind: 'observe' });
        expect(latest).toEqual(beforePause);
        send({ kind: 'set-rate', rate });
      }
    }
    expect(session.exportTrace().finalPackDelivery).toMatchObject({
      phase: 'delivered',
      location: 'destination',
    });
  } finally {
    worker.dispose();
    session.dispose();
  }
});
