import { beforeAll, expect, it } from 'vitest';
import type { FactionObservation } from '../../packages/contracts/src/index.js';
import { createAiCommanderState, decideAi } from '../../packages/simulation/src/ai.js';
import {
  COVER_ROUTE_ARCHER_STATES,
  createCoverRouteScenario,
} from '../../packages/simulation/src/coverRouteScenario.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { WEATHER_V2_RULESET_ID } from '../../packages/simulation/src/rulesets.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { measureCoverRouteTrial } from '../../scripts/qualification/coverRoutes.js';

beforeAll(async () => {
  await initializeRapier();
});

function comparableOpening(observation: FactionObservation) {
  return { ...observation, battleId: 'cover-test', scenarioId: 'cover-test' };
}

it('drops a committed screened march when the commander calls for recovery', () => {
  const scenario = createCoverRouteScenario('visible');
  const battle = new BattleSession(scenario.scenarioId, scenario, createRapierSpatialQueries);
  try {
    const initial = battle.observe('hill');
    const advance = decideAi({ ...initial, tick: 1 }, createAiCommanderState(), []);
    expect(advance.decisions[0].reason).toContain('screened by');
    const command = advance.commands[0];
    if (command?.order.kind !== 'move') throw new Error('Expected a screened move order.');
    const activeOrder = command.order;
    const depleted = {
      ...initial,
      tick: 31,
      enemyContacts: [],
      ownEntities: initial.ownEntities.map((warrior) => ({
        ...warrior,
        condition: { ...warrior.condition!, stamina: 0.4 },
      })),
      ownGroups: initial.ownGroups.map((group) => ({
        ...group,
        activeOrder,
        movement: { status: 'moving' as const, changedTick: 2, commandId: command.commandId },
      })),
    };

    const recovery = decideAi(depleted, advance.state, []);
    expect(recovery.state.plan).toBe('rally');
    expect(recovery.commands[0]?.order).toEqual({ kind: 'rally' });
  } finally {
    battle.dispose();
  }
});

it('picks a longer feasible approach with lower archer exposure and replays the matched trial', () => {
  const [visible, hidden, absent] = COVER_ROUTE_ARCHER_STATES.map((state) =>
    measureCoverRouteTrial(createCoverRouteScenario(state)),
  );
  const legacy = measureCoverRouteTrial({
    ...visible.trace.initialScenario,
    rulesetId: WEATHER_V2_RULESET_ID,
  });

  expect(visible.report.openingVisibleArchers).toBeGreaterThan(0);
  expect(hidden.report.openingVisibleArchers).toBe(0);
  expect(absent.report.openingVisibleArchers).toBe(0);
  for (const { openingHill } of [visible, hidden, absent]) {
    expect(
      openingHill?.enemyContacts.some(
        ({ entityId, visibility }) => visibility === 'visible' && entityId.startsWith('reed-wall-'),
      ),
    ).toBe(true);
  }
  expect(comparableOpening(hidden.openingHill!)).toEqual(comparableOpening(absent.openingHill!));
  expect(legacy.report.orders[0].command.order).toEqual(absent.report.orders[0].command.order);
  const equalObservationWindow = Math.min(
    hidden.report.firstVisibleArcherTick ?? Infinity,
    hidden.report.passedBuildingTick!,
  );
  const openingOrders = (report: typeof hidden.report) =>
    report.orders
      .filter(({ receivedTick }) => receivedTick < equalObservationWindow)
      .map(({ command, receivedTick }) => [receivedTick, command.order]);
  expect(openingOrders(hidden.report)).toEqual(openingOrders(absent.report));

  for (const { report, trace } of [visible, hidden, absent, legacy]) {
    expect(report.orders[0].outcome.status).toBe('executed');
    expect(report.passedBuildingTick).not.toBeNull();
    expect(report.side).not.toBeNull();
    const replay = replayTrace(trace, createRapierSpatialQueries);
    try {
      expect(JSON.stringify(replay.exportTrace()) === JSON.stringify(trace)).toBe(true);
    } finally {
      replay.dispose();
    }
  }

  expect(hidden.report.side).toBe(legacy.report.side);
  expect(absent.report.side).toBe(legacy.report.side);
  expect(visible.report.side).not.toBe(legacy.report.side);
  expect(visible.report.orders[1].receivedTick).toBeGreaterThan(91);
  expect(visible.report.approachDistanceMeters).toBeGreaterThan(
    legacy.report.approachDistanceMeters,
  );
  expect(visible.report.archerExposureTicks).toBeLessThan(legacy.report.archerExposureTicks);
}, 120_000);
