import { beforeAll, describe, expect, it } from 'vitest';
import { createAiCommanderState, decideAi } from '../../packages/simulation/src/ai.js';
import {
  createRangedSkirmishScenario,
  createSkirmishScenario,
} from '../../packages/simulation/src/demoScenario.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { BattleSession } from '../../packages/simulation/src/session.js';

beforeAll(async () => {
  await initializeRapier();
});

function observed(ranged = true) {
  const battle = new BattleSession(
    'ai-shoot-test',
    ranged ? createRangedSkirmishScenario() : createSkirmishScenario(),
    createRapierSpatialQueries,
  );
  try {
    const observation = battle.observe('hill');
    observation.tick = 1;
    for (const contact of observation.enemyContacts) contact.observedTick = 1;
    return observation;
  } finally {
    battle.dispose();
  }
}

describe('S16 observation-bound ranged AI', () => {
  it('uses its own quiver count and visible firing opportunities to choose an ordinary Shoot', () => {
    const input = observed();
    const first = decideAi(input, createAiCommanderState(), []);
    expect(
      first.commands.some(
        (command) => command.groupId === 'hill-reserve' && command.order.kind === 'shoot',
      ),
    ).toBe(true);
    expect(
      first.decisions.find((decision) => decision.groupId === 'hill-reserve')!.candidates,
    ).toHaveLength(7);
    for (const entity of input.ownEntities)
      if (entity.ammunition) entity.ammunition.arrowsRemaining = 0;
    const empty = decideAi(input, createAiCommanderState(), []);
    expect(empty.commands.some(({ order }) => order.kind === 'shoot')).toBe(false);
    expect(
      empty.decisions
        .find((decision) => decision.groupId === 'hill-reserve')!
        .candidates.find(({ action }) => action === 'shoot')?.feasible,
    ).toBe(false);
  });

  it('avoids a visible friendly in the selected firing lane and ignores hidden contacts', () => {
    const input = observed();
    const archer = input.ownEntities.find(({ entityId }) => entityId === 'hill-reserve-1')!;
    const target = [...input.enemyContacts].sort(
      (a, b) =>
        Math.hypot(
          a.positionMeters.x - archer.positionMeters.x,
          a.positionMeters.z - archer.positionMeters.z,
        ) -
        Math.hypot(
          b.positionMeters.x - archer.positionMeters.x,
          b.positionMeters.z - archer.positionMeters.z,
        ),
    )[0];
    const friend = input.ownEntities.find(({ entityId }) => entityId === 'hill-wall-1')!;
    friend.positionMeters = {
      x: (archer.positionMeters.x + target.positionMeters.x) / 2,
      y: 0,
      z: (archer.positionMeters.z + target.positionMeters.z) / 2,
    };
    const blocked = decideAi(input, createAiCommanderState(), []);
    expect(
      blocked.commands.some(
        (command) => command.groupId === 'hill-reserve' && command.order.kind === 'shoot',
      ),
    ).toBe(false);
    input.enemyContacts = [];
    const hidden = decideAi(input, createAiCommanderState(), []);
    expect(hidden.commands.some(({ order }) => order.kind === 'shoot')).toBe(false);
  });

  it('does not alter the six historical utility candidates in S15 observations', () => {
    const result = decideAi(observed(false), createAiCommanderState(), []);
    expect(
      result.decisions.every(
        (decision) => decision.candidates.length === 6 && decision.action !== 'shoot',
      ),
    ).toBe(true);
  });
});
