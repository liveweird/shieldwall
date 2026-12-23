/// <reference lib="webworker" />
import { WorkerSession } from '../packages/simulation/src/workerSession.js';

const worker = self as unknown as DedicatedWorkerGlobalScope;
const battle = new WorkerSession((message) => worker.postMessage(message));

worker.addEventListener('message', (event: MessageEvent<unknown>) => {
  battle.receive(event.data, performance.now());
});

worker.setInterval(() => battle.pulse(performance.now()), 10);
