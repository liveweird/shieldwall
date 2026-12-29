import { beforeAll, describe, expect, it } from 'vitest';
import { parseFactionObservation, type HeadlessRun } from '../../packages/contracts/src/index.js';
import {
  VOLLEY_CENTER_GROUP_ID,
  type VolleyYardLayout,
} from '../../packages/simulation/src/archerDistributionScenario.js';
import { volleyYardRun } from '../../packages/simulation/src/headless.js';
import {
  nominalArrowLane,
  friendlyBlocksArrowLane,
  staticBlocksArrowLane,
} from '../../packages/simulation/src/rangedLane.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { TERRAIN_RULESET_ID } from '../../packages/simulation/src/rulesets.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { TerrainModel } from '../../packages/simulation/src/terrain.js';

beforeAll(async () => {
  await initializeRapier();
});

const CENTER = 'hill-volley-center-1';
const LEFT = 'hill-volley-left-1';
const RIGHT = 'hill-volley-right-1';
const SHOOTER = (number: number) => `reed-volley-line-${number}`;

function exercise(layout: VolleyYardLayout, alter?: (run: HeadlessRun) => void) {
  const run = volleyYardRun(layout);
  alter?.(run);
  const faction = layout === 'cpu' ? 'hill' : 'reed';
  const opponent = faction === 'hill' ? 'reed' : 'hill';
  const battle = new BattleSession(run.battleId, run.scenario, createRapierSpatialQueries);
  try {
    const frames = Array.from({ length: run.finalTick }, (_, tick) => {
      for (const { boundFactionId, command } of run.commands!.filter(
        ({ receivedTick }) => receivedTick === tick,
      ))
        expect(battle.submit(boundFactionId, command).status).toBe('accepted');
      battle.advanceTicks(1);
      const view = battle.observe(faction);
      const other = battle.observe(opponent);
      const visible = new Set(
        view.enemyContacts
          .filter(({ visibility }) => visibility === 'visible')
          .map(({ entityId }) => entityId),
      );
      const own = new Set(view.ownEntities.map(({ entityId }) => entityId));
      for (const { archerId, targetId } of view.archerFocus ?? []) {
        expect(own.has(archerId)).toBe(true);
        expect(visible.has(targetId)).toBe(true);
      }
      expect(other.archerFocus).toEqual(view.archerFocus === undefined ? undefined : []);
      if (
        tick === 0 ||
        view.ownEntities.some(({ rangedState }) => rangedState?.phaseStartedTick === view.tick)
      )
        parseFactionObservation(view);
      return {
        tick: view.tick,
        focus: view.archerFocus,
        archers: view.ownEntities,
        arrows: view.projectiles ?? [],
        contacts: view.enemyContacts,
        visible,
        releases:
          view.rangedEvents?.filter(({ kind, tick }) => kind === 'release' && tick === view.tick) ??
          [],
        otherActors: other.ownEntities,
      };
    });
    const trace = battle.exportTrace();
    const replay = replayTrace(trace, createRapierSpatialQueries);
    try {
      expect(replay.exportTrace()).toEqual(trace);
    } finally {
      replay.dispose();
    }
    return { frames, trace, scenario: run.scenario };
  } finally {
    battle.dispose();
  }
}

function addCenterMove(run: HeadlessRun, receivedTick: number, x: number, z: number) {
  run.commands!.push({
    receivedTick,
    boundFactionId: 'hill',
    command: {
      schemaVersion: 1,
      battleId: run.battleId,
      commandId: 'move-center',
      issuerFactionId: 'hill',
      groupId: VOLLEY_CENTER_GROUP_ID,
      groupRevision: 1,
      order: { kind: 'move', destinationMeters: { x, z } },
    },
  });
}

function targetCounts(focus: { targetId: string }[]) {
  const counts: Record<string, number> = {};
  for (const { targetId } of focus) counts[targetId] = (counts[targetId] ?? 0) + 1;
  return counts;
}

describe('L16 authoritative targeting distribution', () => {
  it('splits comparable shots 2/2/2 while the matched legacy line concentrates 6/6', () => {
    const distributed = exercise('equal');
    const legacy = exercise('equal', (run) => {
      run.scenario.rulesetId = TERRAIN_RULESET_ID;
    });

    const first = distributed.frames.find(({ focus }) => focus?.length === 6)!;
    expect(targetCounts(first.focus!)).toEqual({ [CENTER]: 2, [LEFT]: 2, [RIGHT]: 2 });
    const volley = distributed.frames.find(({ releases }) => releases.length > 0)!;
    expect(volley.releases).toHaveLength(6);
    for (const frame of distributed.frames.slice(first.tick - 1, volley.tick - 1))
      expect(frame.focus).toEqual(first.focus);
    expect(volley.focus).toEqual([]);

    const legacyAim = legacy.frames.find(({ archers }) =>
      archers.every(({ rangedState }) => rangedState?.phase === 'aiming'),
    )!;
    const center = legacyAim.visible.has(CENTER)
      ? legacyAim.contacts.find(({ entityId }) => entityId === CENTER)!
      : undefined;
    expect(center).toBeDefined();
    for (const { positionMeters, facingRadians } of legacyAim.archers) {
      const expected = Math.atan2(-positionMeters.x, center!.positionMeters.z - positionMeters.z);
      expect(Math.sin(facingRadians)).toBeCloseTo(Math.sin(expected), 9);
      expect(Math.cos(facingRadians)).toBeCloseTo(Math.cos(expected), 9);
    }
    expect(legacy.frames[0].focus).toBeUndefined();
    expect(() =>
      parseFactionObservation({ ...legacy.trace.finalObservations![0], archerFocus: [] }),
    ).toThrow();
  });

  it('converges on a single viable lane or a materially nearer shot', () => {
    for (const layout of ['one-clear', 'closer'] as const) {
      const { frames } = exercise(layout);
      const first = frames.find(({ focus }) => focus?.length === 6)!;
      expect(first.visible.size).toBe(3);
      expect(targetCounts(first.focus!)).toEqual({ [CENTER]: 6 });
      expect(frames.find(({ releases }) => releases.length > 0)?.releases).toHaveLength(6);
    }
  });

  it('respects genuinely different visible lanes from each side of a low screen', () => {
    const { frames, scenario } = exercise('split-cover');
    const first = frames.find(({ focus }) => focus?.length === 6)!;
    expect(first.visible.size).toBe(3);
    const terrain = new TerrainModel(scenario.arenaBoundsMeters, scenario.terrain!);
    const clear = (archerId: string, targetId: string) => {
      const archer = first.archers.find(({ entityId }) => entityId === archerId)!;
      const target = first.contacts.find(({ entityId }) => entityId === targetId)!;
      return !staticBlocksArrowLane(
        nominalArrowLane(archer.positionMeters, target.positionMeters),
        scenario.obstacles ?? [],
        terrain,
      );
    };

    expect(clear(SHOOTER(1), LEFT)).toBe(true);
    expect(clear(SHOOTER(1), RIGHT)).toBe(false);
    expect(clear(SHOOTER(6), LEFT)).toBe(false);
    expect(clear(SHOOTER(6), RIGHT)).toBe(true);
    expect(first.focus!.every(({ archerId, targetId }) => clear(archerId, targetId))).toBe(true);
    expect(first.focus!.some(({ targetId }) => targetId === LEFT)).toBe(true);
    expect(first.focus!.some(({ targetId }) => targetId === RIGHT)).toBe(true);
  });

  it('reserves the only viable shot for a constrained archer before a flexible archer draws', () => {
    const roster = [SHOOTER(1), SHOOTER(2), CENTER, LEFT];
    const { frames, scenario } = exercise('equal', (run) => {
      const setup = run.scenario;
      setup.entities = setup.entities.filter(({ entityId }) => roster.includes(entityId));
      setup.groups = setup.groups.filter(({ groupId }) => groupId !== 'hill-volley-right');
      setup.groups[0].memberIds = [SHOOTER(1), SHOOTER(2)];
      setup.groups[0].initialFormation!.filesPerRank = 2;
      setup.entities.find(({ entityId }) => entityId === SHOOTER(1))!.positionMeters.x = -1;
      setup.entities.find(({ entityId }) => entityId === SHOOTER(2))!.positionMeters.x = 1;
      setup.obstacles = [
        {
          obstacleId: 'constrained-archer-low-screen',
          boundsMeters: { minX: -0.75, maxX: -0.63, minZ: -0.15, maxZ: 0.15 },
          heightMeters: 1.35,
        },
      ];
    });
    const first = frames.find(({ focus }) => focus?.length === 2)!;
    expect(first.visible).toEqual(new Set([CENTER, LEFT]));
    const laneIsBlocked = (archer: string, target: string) => {
      const start = first.archers.find(({ entityId }) => entityId === archer)!.positionMeters;
      const end = first.contacts.find(({ entityId }) => entityId === target)!.positionMeters;
      return staticBlocksArrowLane(nominalArrowLane(start, end), scenario.obstacles ?? []);
    };
    expect(laneIsBlocked(SHOOTER(1), CENTER)).toBe(false);
    expect(laneIsBlocked(SHOOTER(1), LEFT)).toBe(false);
    expect(laneIsBlocked(SHOOTER(2), LEFT)).toBe(true);
    expect(first.focus).toEqual([
      { archerId: SHOOTER(1), targetId: LEFT },
      { archerId: SHOOTER(2), targetId: CENTER },
    ]);
  });

  it('leaves a visible center target to allies when a friendly body occupies the first archer’s lane', () => {
    const { frames } = exercise('equal', (run) => {
      const friendly = structuredClone(
        run.scenario.entities.find(({ entityId }) => entityId === CENTER)!,
      );
      friendly.entityId = 'reed-volley-friendly-screen';
      friendly.factionId = 'reed';
      friendly.positionMeters = { x: -1.67, y: 0, z: -5 };
      run.scenario.entities.push(friendly);
      run.scenario.groups.push({
        groupId: 'reed-volley-screen',
        factionId: 'reed',
        memberIds: [friendly.entityId],
      });
    });
    const first = frames.find(({ focus }) =>
      focus?.some(({ archerId }) => archerId === SHOOTER(1)),
    )!;
    const archer = first.archers.find(({ entityId }) => entityId === SHOOTER(1))!;
    const chosen = first.focus!.find(({ archerId }) => archerId === SHOOTER(1))!;
    const laneBlocked = (targetId: string) => {
      const target = first.contacts.find(({ entityId }) => entityId === targetId)!;
      return friendlyBlocksArrowLane(
        nominalArrowLane(archer.positionMeters, target.positionMeters),
        archer,
        first.archers,
      );
    };
    expect(first.visible.has(CENTER)).toBe(true);
    expect(laneBlocked(CENTER)).toBe(true);
    expect(chosen.targetId).not.toBe(CENTER);
    expect(laneBlocked(chosen.targetId)).toBe(false);
  });

  it('counts allied draw commitments from a separately commanded group', () => {
    const { frames } = exercise('equal', (run) => {
      const group = run.scenario.groups[0];
      const delayed = group.memberIds.splice(2);
      const groupId = 'reed-volley-second';
      group.initialFormation!.filesPerRank = group.memberIds.length;
      run.scenario.groups.push({
        ...group,
        groupId,
        memberIds: delayed,
        initialFormation: { filesPerRank: delayed.length, facingRadians: 0 },
      });
      const lead = run.commands![0];
      run.commands!.push({
        ...lead,
        receivedTick: 15,
        command: { ...lead.command, commandId: 'shoot-second', groupId },
      });
    });
    const first = frames[30];
    expect(targetCounts(first.focus!)).toEqual({ [CENTER]: 1, [LEFT]: 1 });
    const combined = frames[45];
    expect(combined.focus).toContainEqual({ archerId: SHOOTER(3), targetId: RIGHT });
    expect(targetCounts(combined.focus!)).toEqual({ [CENTER]: 2, [LEFT]: 2, [RIGHT]: 2 });
  });

  it('keeps viable commitments while another target improves and releases only unaffected shots on personal target loss', () => {
    const moved = exercise('equal', (run) => addCenterMove(run, 34, 0, 5));
    const first = moved.frames[30];
    const aiming = moved.frames[85];
    expect(
      aiming.contacts.find(({ entityId }) => entityId === CENTER)!.positionMeters.z,
    ).toBeLessThan(8);
    expect(aiming.focus).toEqual(first.focus);

    const { frames } = exercise('loss');
    const canceled = frames.find(({ focus }) => focus?.length === 5)!;
    expect(canceled.visible.has(CENTER)).toBe(true);
    expect(canceled.archers[0].rangedState?.phase).toBe('recovery');
    expect(canceled.archers[0].ammunition?.arrowsRemaining).toBe(3);
    const volley = frames.find(({ releases }) => releases.length > 0)!;
    expect(volley.releases).toHaveLength(4);
    expect(volley.archers[0].ammunition?.arrowsRemaining).toBe(3);
    expect(volley.archers[3].ammunition?.arrowsRemaining).toBe(3);
    const next = frames
      .slice(volley.tick)
      .find(({ focus }) => focus?.some(({ archerId }) => archerId === SHOOTER(1)));
    expect(next?.focus?.find(({ archerId }) => archerId === SHOOTER(1))?.targetId).not.toBe(CENTER);
    expect(next).toBeDefined();
  });

  it('keeps released trajectories identical when their previous target moves', () => {
    const reference = exercise('equal');
    const release = reference.frames.find(({ releases }) => releases.length === 6)!;
    const displaced = exercise('equal', (run) => addCenterMove(run, release.tick, 0, 13));
    for (let index = release.tick; index <= release.tick + 5; index += 1) {
      const before = reference.frames[index];
      const after = displaced.frames[index];
      expect(
        after.otherActors.find(({ entityId }) => entityId === CENTER)?.positionMeters,
      ).not.toEqual(before.otherActors.find(({ entityId }) => entityId === CENTER)?.positionMeters);
      expect(after.arrows).toHaveLength(6);
      expect(after.arrows).toEqual(before.arrows);
    }
  });

  it('applies the same choices to an actual CPU Shoot command', () => {
    const { frames, trace } = exercise('cpu');
    expect(
      trace.commands.some(
        ({ origin, command }) => origin === 'ai' && command.order.kind === 'shoot',
      ),
    ).toBe(true);
    const volley = frames.find(({ focus }) => focus?.length === 6)!;
    expect(targetCounts(volley.focus!)).toEqual({
      'reed-volley-center-1': 2,
      'reed-volley-left-1': 2,
      'reed-volley-right-1': 2,
    });
    expect(frames.find(({ releases }) => releases.length > 0)?.releases).toHaveLength(6);
  });
});
