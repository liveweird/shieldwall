import { beforeAll, expect, it } from 'vitest';
import { parseScenario } from '../../packages/contracts/src/index.js';
import {
  createCombinedSkirmishScenario,
  type CombinedBowPosition,
} from '../../packages/simulation/src/combinedSkirmishScenario.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';

const seed = 13_120;
const bowGroupId = 'reed-bow-1';

beforeAll(initializeRapier);

it('moves only the eight Reed bow slots, with the original formation and standard rules', () => {
  const standard = createCombinedSkirmishScenario(80);
  expect(createCombinedSkirmishScenario(80, { bowPosition: 'standard' })).toEqual(standard);
  for (const size of [24, 200] as const) {
    expect(createCombinedSkirmishScenario(size, { bowPosition: 'wide' })).toEqual(
      createCombinedSkirmishScenario(size),
    );
  }
  expect(createCombinedSkirmishScenario(80, { bowPosition: 'wide', bowCommitment: true })).toEqual(
    createCombinedSkirmishScenario(80, { bowCommitment: true }),
  );

  const memberIds = standard.groups.find(({ groupId }) => groupId === bowGroupId)!.memberIds;
  expect(memberIds).toHaveLength(8);
  expect(parseScenario(createCombinedSkirmishScenario(80, { bowPosition: 'wide' }))).toEqual({
    ...standard,
    scenarioId: 'm5-combined-skirmish-80-wide-bows',
    entities: standard.entities.map((entity) =>
      memberIds.includes(entity.entityId)
        ? {
            ...entity,
            positionMeters: { ...entity.positionMeters, x: entity.positionMeters.x + 10 },
          }
        : entity,
    ),
  });
});

function runOpening(bowPosition: CombinedBowPosition, player: boolean) {
  const scenario = createCombinedSkirmishScenario(80, { bowPosition });
  scenario.seed = seed;
  if (!player) scenario.skirmish!.aiFactionIds = [...scenario.factionIds];
  const battleId = 'combined-bow-frontage';
  const session = new BattleSession(battleId, scenario, createRapierSpatialQueries);
  try {
    function order(kind: 'shoot' | 'hold') {
      expect(
        session.submit('reed', {
          schemaVersion: 1,
          commandId: `player-${kind}`,
          battleId,
          issuerFactionId: 'reed',
          groupId: bowGroupId,
          groupRevision: 1,
          order: { kind },
        }).status,
      ).toBe('accepted');
    }
    if (player) order('shoot');
    session.advanceTicks(150);
    if (player) order('hold');
    session.advanceTicks(30);
    const trace = session.exportTrace();
    const replay = replayTrace(trace, createRapierSpatialQueries);
    try {
      expect(JSON.stringify(replay.exportTrace())).toBe(JSON.stringify(trace));
    } finally {
      replay.dispose();
    }
    const reed = session.observe('reed');
    const hill = session.observe('hill');
    const bowmen = new Set(
      scenario.groups.find(({ groupId }) => groupId === bowGroupId)!.memberIds,
    );
    const releaseTicks = reed.rangedEvents!.flatMap((event) =>
      event.kind === 'release' && event.shooterId && bowmen.has(event.shooterId)
        ? [event.tick]
        : [],
    );
    const arrowWounds = [reed, hill].map(
      ({ ownEntities }) =>
        ownEntities.flatMap(
          ({ condition }) =>
            condition?.wounds.filter(({ woundId }) => woundId.startsWith('arrow-')) ?? [],
        ).length,
    );
    return { trace, releaseTicks, arrowWounds };
  } finally {
    session.dispose();
  }
}

it('lets the standard CPU issue Shoot and release one volley in the wider placement', () => {
  const standard = runOpening('standard', false);
  const wide = runOpening('wide', false);
  expect(standard.releaseTicks).toEqual([]);
  expect(wide.releaseTicks).toEqual(Array(8).fill(92));
  expect(wide.arrowWounds).toEqual([0, 1]);
  expect(
    wide.trace.commands.filter(
      ({ command }) => command.groupId === bowGroupId && command.order.kind === 'shoot',
    ),
  ).toMatchObject([
    { origin: 'ai', receivedTick: 1, outcome: { status: 'executed', executeTick: 2 } },
  ]);
});

it('retains the ordinary player Shoot and Hold orders with no allied arrow wounds in the wider placement', () => {
  const standard = runOpening('standard', true);
  const wide = runOpening('wide', true);
  expect(standard.releaseTicks).toEqual(Array(8).fill(91));
  expect(wide.releaseTicks).toEqual(standard.releaseTicks);
  expect(standard.arrowWounds).toEqual([2, 1]);
  expect(wide.arrowWounds).toEqual([0, 1]);
  expect(wide.trace.commands.filter(({ origin }) => origin !== 'ai')).toMatchObject([
    { command: { order: { kind: 'shoot' } }, outcome: { status: 'executed', executeTick: 1 } },
    { command: { order: { kind: 'hold' } }, outcome: { status: 'executed', executeTick: 151 } },
  ]);
});
