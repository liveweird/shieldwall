import { isDeepStrictEqual } from 'node:util';
import { formationContactRun } from '../../packages/simulation/src/headless.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';

await initializeRapier();

for (const footwork of [false, true]) {
  const run = formationContactRun('dense', footwork);
  const session = new BattleSession(run.battleId, run.scenario, createRapierSpatialQueries);
  try {
    for (const item of run.commands ?? []) session.submit(item.boundFactionId, item.command);
    const durations: number[] = [];
    for (let tick = 0; tick < run.finalTick; tick++) {
      const start = performance.now();
      session.advanceTicks(1);
      durations.push(performance.now() - start);
    }
    const sorted = [...durations].sort((left, right) => left - right);
    const trace = session.exportTrace();
    const replay = replayTrace(trace, createRapierSpatialQueries);
    try {
      process.stdout.write(
        `${JSON.stringify({
          layout: 'dense',
          footwork,
          actors: run.scenario.entities.length,
          ticks: durations.length,
          meanMilliseconds:
            durations.reduce((sum, duration) => sum + duration, 0) / durations.length,
          p95Milliseconds: sorted[Math.ceil(sorted.length * 0.95) - 1],
          maxMilliseconds: sorted[sorted.length - 1],
          exactReplay: isDeepStrictEqual(replay.exportTrace(), trace),
        })}\n`,
      );
    } finally {
      replay.dispose();
    }
  } finally {
    session.dispose();
  }
}
