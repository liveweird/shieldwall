import { beforeAll, expect, it } from 'vitest';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { gateContainsPoint, type NarrowGate } from '../../packages/simulation/src/traffic.js';
import { naturalTrafficRun } from '../../scripts/qualification/shiftingNaturalTrafficFixture.js';

beforeAll(async () => initializeRapier());

function enterAndArrive(current: boolean) {
  const run = naturalTrafficRun('double', current);
  const session = new BattleSession(run.battleId, run.scenario, createRapierSpatialQueries);
  try {
    const { gates } = (
      session as unknown as {
        physicalLayout: { gates: readonly NarrowGate[] };
      }
    ).physicalLayout;
    const shifted = gates.filter(({ passage }) => passage);
    expect(shifted).toHaveLength(2);
    const north = shifted.find(({ lengthwiseMax }) => lengthwiseMax > 0)!;
    const pending = [...run.commands!];
    const entered = new Map<string, number>();
    const arrived = new Map<string, number>();
    for (let tick = 0; tick < run.finalTick; tick += 1) {
      while (pending[0]?.receivedTick === tick) {
        const { command, boundFactionId } = pending.shift()!;
        expect(session.submit(boundFactionId, command).status).toBe('accepted');
      }
      session.advanceTicks(1);
      const observation = session.observe('reed');
      for (const { groupId, memberIds, movement } of observation.ownGroups) {
        if (movement?.status === 'arrived') arrived.set(groupId, movement.changedTick);
        if (
          !entered.has(groupId) &&
          observation.ownEntities.some(
            ({ entityId, positionMeters }) =>
              memberIds.includes(entityId) && gateContainsPoint(north, positionMeters),
          )
        )
          entered.set(groupId, tick + 1);
      }
      if (arrived.size === observation.ownGroups.length && !pending.length) break;
    }
    expect(arrived.size).toBe(4);
    return { entered, finish: session.tick };
  } finally {
    session.dispose();
  }
}

it('stages outside the yielding entry and hands off only after clearing the second neck', () => {
  const previous = enterAndArrive(false);
  const current = enterAndArrive(true);
  expect(previous.entered.get('reed-north-line')!).toBeLessThan(
    previous.entered.get('reed-south-line')!,
  );
  expect(current.entered.get('reed-south-line')!).toBeLessThan(
    current.entered.get('reed-north-line')!,
  );
  expect(current.finish).toBeLessThan(previous.finish);
}, 20_000);
