/// <reference lib="webworker" />
import { WorkerSession } from '../packages/simulation/src/workerSession.js';
import { initializeRapier } from '../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../packages/simulation/src/rapierSpatial.js';

const worker = self as unknown as DedicatedWorkerGlobalScope;
const battle = new WorkerSession(
  (message) => worker.postMessage(message),
  createRapierSpatialQueries,
);
// Queue incoming commands until the WASM runtime is ready. Sampling wall time
// at delivery ensures initialization time never becomes simulation debt.
const physicsReady = initializeRapier().catch(() => undefined);

worker.addEventListener('message', (event: MessageEvent<unknown>) => {
  void physicsReady.then(() => battle.receive(event.data, performance.now()));
});

worker.setInterval(() => battle.pulse(performance.now()), 10);
