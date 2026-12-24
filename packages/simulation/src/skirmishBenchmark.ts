import { createSkirmishScenario } from './demoScenario.js';
import { initializeRapier } from './rapier.js';
import { createRapierSpatialQueries } from './rapierSpatial.js';
import { BattleSession } from './session.js';

await initializeRapier();
const results = [];
for (const size of [12, 40] as const) {
  for (const [seed, strategy] of [
    [12_615, 'engage'],
    [12_616, 'engage'],
    [12_617, 'hold'],
    [12_615, 'cpu-versus-cpu'],
  ] as const) {
    const scenario = createSkirmishScenario(size);
    scenario.seed = seed;
    if (strategy === 'cpu-versus-cpu') scenario.skirmish!.aiFactionIds = [...scenario.factionIds];
    const battle = new BattleSession('skirmish-benchmark', scenario, createRapierSpatialQueries);
    const samples: number[] = [];
    try {
      for (const group of scenario.groups.filter(
        ({ factionId }) => factionId === 'reed' && strategy === 'engage',
      )) {
        battle.submit('reed', {
          schemaVersion: 1,
          commandId: `engage-${group.groupId}`,
          battleId: battle.battleId,
          issuerFactionId: 'reed',
          groupId: group.groupId,
          groupRevision: 1,
          order: { kind: 'engage' },
        });
      }
      while (!battle.battleFinished) {
        const start = performance.now();
        battle.advanceTicks(1);
        samples.push(performance.now() - start);
      }
      samples.sort((a, b) => a - b);
      const trace = battle.exportTrace();
      const cpuOrders = trace.commands.filter(({ origin }) => origin === 'ai');
      const ordersByKind: Record<string, number> = {};
      for (const { command } of cpuOrders) {
        const kind =
          command.order.kind === 'move' && command.order.style === 'withdraw'
            ? 'withdraw'
            : command.order.kind;
        ordersByKind[kind] = (ordersByKind[kind] ?? 0) + 1;
      }
      const factions = scenario.factionIds.map((factionId) => {
        const observation = battle.observe(factionId);
        const warriors = observation.ownEntities;
        const conscious = warriors.filter((warrior) => !warrior.condition?.incapacitated);
        return {
          factionId,
          incapacitated: warriors.length - conscious.length,
          wounds: warriors.reduce(
            (sum, warrior) => sum + (warrior.condition?.wounds.length ?? 0),
            0,
          ),
          routing: conscious.filter((warrior) => warrior.moraleState?.status === 'routing').length,
          steady: conscious.filter((warrior) => warrior.moraleState?.status === 'steady').length,
          meanStamina: conscious.length
            ? conscious.reduce((sum, warrior) => sum + warrior.condition!.stamina, 0) /
              conscious.length
            : null,
        };
      });
      results.push({
        size,
        seed,
        strategy,
        outcome: battle.observe('reed').battleOutcome,
        factions,
        ordersByKind,
        cpuFailedOrders: cpuOrders.filter(
          ({ outcome }) => outcome.status === 'rejected' || outcome.status === 'cancelled',
        ).length,
        meanTickMs: samples.reduce((sum, value) => sum + value, 0) / samples.length,
        p95TickMs: samples[Math.ceil(samples.length * 0.95) - 1],
        p99TickMs: samples[Math.ceil(samples.length * 0.99) - 1],
        maxTickMs: samples.at(-1),
      });
    } finally {
      battle.dispose();
    }
  }
}
process.stdout.write(`${JSON.stringify(results, null, 2)}\n`);
