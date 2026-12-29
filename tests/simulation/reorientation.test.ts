import { beforeAll, expect, it } from 'vitest';

import type { CommandOrder, GroundPointMeters } from '../../packages/contracts/src/index.js';
import { createShieldwallScenario } from '../../packages/simulation/src/demoScenario.js';
import { reorientationRun, runHeadless } from '../../packages/simulation/src/headless.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { createReorientationScenario } from '../../packages/simulation/src/reorientationScenario.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { sampleTerrain } from '../../packages/simulation/src/terrainScenario.js';

beforeAll(initializeRapier);
const battleId = 'l15-test';
const open = 'reed-open-wall';
const gap = 'reed-gapped-wall';
const post = 'reed-post-wall';

function submit(session: BattleSession, groupId: string, commandId: string, order: CommandOrder) {
  return session.submit('reed', {
    schemaVersion: 1,
    battleId,
    commandId,
    issuerFactionId: 'reed',
    groupId,
    groupRevision: 1,
    order,
  });
}

function formation(session: BattleSession, groupId: string) {
  const { ownGroups, ownEntities } = session.observe('reed');
  const group = ownGroups.find((candidate) => candidate.groupId === groupId)!;
  const members = group.memberIds.map((id) => ownEntities.find(({ entityId }) => entityId === id)!);
  return {
    group,
    positions: members.map(({ positionMeters }) => positionMeters),
    headings: members.map(({ facingRadians }) => facingRadians),
  };
}

function centroid(points: readonly GroundPointMeters[]) {
  return {
    x: points.reduce((sum, point) => sum + point.x, 0) / points.length,
    z: points.reduce((sum, point) => sum + point.z, 0) / points.length,
  };
}

function expectTurn(
  origin: ReturnType<typeof formation>,
  next: ReturnType<typeof formation>,
  angle: number,
) {
  const center = centroid(origin.positions);
  expect(centroid(next.positions).x).toBeCloseTo(center.x, 10);
  expect(centroid(next.positions).z).toBeCloseTo(center.z, 10);
  expect(next.group.memberIds).toEqual(origin.group.memberIds);
  expect(next.group.revision).toBe(origin.group.revision);
  expect(next.group.formation?.filesPerRank).toBe(origin.group.formation?.filesPerRank);
  expect(next.group.formation?.stance).toBe(origin.group.formation?.stance);
  expect(next.group.engagementStance).toBe(origin.group.engagementStance);
  for (const [index, point] of origin.positions.entries()) {
    const x = point.x - center.x;
    const z = point.z - center.z;
    expect(next.positions[index].x).toBeCloseTo(
      center.x + x * Math.cos(angle) + z * Math.sin(angle),
      10,
    );
    expect(next.positions[index].z).toBeCloseTo(
      center.z + z * Math.cos(angle) - x * Math.sin(angle),
      10,
    );
  }
}

it('keeps every actual offset and engagement setting during quarter and half turns and at a post', () => {
  const session = new BattleSession(
    battleId,
    createReorientationScenario(),
    createRapierSpatialQueries,
  );
  try {
    const targets = [
      { id: open, target: Math.PI / 2 },
      { id: gap, target: Math.PI },
      { id: post, target: Math.PI / 2 },
    ].map(({ id, target }) => ({ id, target, original: formation(session, id) }));
    for (const { id, target } of targets)
      expect(
        submit(session, id, `turn-${id}`, { kind: 'reorient', facingRadians: target }).status,
      ).toBe('accepted');
    expect(formation(session, gap)).toEqual(targets[1].original);
    for (let tick = 1; tick <= 120; tick++) {
      session.advanceTicks(1);
      for (const { id, original } of targets) {
        const next = formation(session, id);
        expectTurn(original, next, next.group.formation!.facingRadians);
      }
    }

    expect(formation(session, open).group).toMatchObject({
      formation: { facingRadians: Math.PI / 2 },
      movement: { status: 'arrived' },
    });
    expect(formation(session, gap).group).toMatchObject({
      formation: { facingRadians: Math.PI },
      movement: { status: 'arrived' },
    });
    const blocked = formation(session, post);
    expect(blocked.group.movement).toMatchObject({ status: 'blocked', reason: 'no-route' });
    expect(blocked.group.formation!.facingRadians).toBeGreaterThan(0);
    expect(blocked.group.formation!.facingRadians).toBeLessThan(Math.PI / 2);
    session.advanceTicks(10);
    expect(formation(session, post)).toEqual(blocked);
    expect(
      submit(session, post, 'return-from-post', { kind: 'reorient', facingRadians: 0 }).status,
    ).toBe('accepted');
    session.advanceTicks(60);
    expect(formation(session, post).group.movement?.status).toBe('arrived');
    expectTurn(targets[2].original, formation(session, post), 0);
  } finally {
    session.dispose();
  }
});

it('blocks all members together on terrain or nearby occupancy and resumes when the warrior moves', () => {
  const steep = createReorientationScenario();
  steep.terrain = sampleTerrain(
    steep.arenaBoundsMeters,
    26,
    18,
    (_x, z) => (z < -1 ? 2 : 0),
    () => ({ surface: 'grass' }),
  );
  const obstructed = createReorientationScenario();
  const blockerId = 'reed-turn-blocker';
  obstructed.entities.push({
    ...structuredClone(obstructed.entities[0]),
    entityId: blockerId,
    positionMeters: { x: 1, y: 0, z: -0.95 },
  });
  obstructed.groups.push({ groupId: blockerId, factionId: 'reed', memberIds: [blockerId] });
  for (const { scenario, reason } of [
    { scenario: steep, reason: 'no-route' },
    { scenario: obstructed, reason: 'occupied' },
  ] as const) {
    const session = new BattleSession(battleId, scenario, createRapierSpatialQueries);
    try {
      const original = formation(session, open);
      submit(session, open, 'quarter-turn', { kind: 'reorient', facingRadians: Math.PI / 2 });
      session.advanceTicks(80);
      const blocked = formation(session, open);
      expect(blocked.group.movement).toMatchObject({ status: 'blocked', reason });
      expectTurn(original, blocked, blocked.group.formation!.facingRadians);
      if (reason === 'occupied') {
        expect(
          submit(session, blockerId, 'make-room', {
            kind: 'move',
            destinationMeters: { x: 3, z: -4 },
          }).status,
        ).toBe('accepted');
        session.advanceTicks(120);
        const finished = formation(session, open);
        expect(finished.group.movement?.status).toBe('arrived');
        expectTurn(original, finished, Math.PI / 2);
      }
    } finally {
      session.dispose();
    }
  }
});

it.each([
  { bearing: 'north with stationary positions', target: 0 },
  { bearing: 'south with rotated offsets', target: Math.PI },
  { bearing: '15 degrees with a larger individual turn', target: Math.PI / 12 },
])('turns the actual bodies $bearing after a sideways move and hold', ({ target }) => {
  const session = new BattleSession(
    battleId,
    createReorientationScenario(),
    createRapierSpatialQueries,
  );
  try {
    const center = centroid(formation(session, open).positions);
    expect(
      submit(session, open, 'move-east', {
        kind: 'move',
        destinationMeters: { x: center.x + 2, z: center.z },
      }).status,
    ).toBe('accepted');
    session.advanceTicks(12);
    expect(formation(session, open).group.movement?.status).toBe('moving');
    expect(submit(session, open, 'hold-east', { kind: 'hold' }).status).toBe('accepted');
    session.advanceTicks(1);
    const original = formation(session, open);
    expect(original.group).toMatchObject({
      formation: { facingRadians: 0 },
      movement: { status: 'holding' },
    });
    for (const heading of original.headings) expect(heading).toBeCloseTo(Math.PI / 2, 8);
    expect(
      submit(session, open, 'turn-after-march', {
        kind: 'reorient',
        facingRadians: target,
      }).status,
    ).toBe('accepted');
    let previous = original;
    for (let elapsed = 0; elapsed < 120; elapsed += 1) {
      session.advanceTicks(1);
      const next = formation(session, open);
      for (const [index, heading] of next.headings.entries()) {
        const delta = heading - previous.headings[index];
        expect(Math.abs(Math.atan2(Math.sin(delta), Math.cos(delta)))).toBeLessThanOrEqual(
          Math.PI / 36 + 1e-10,
        );
      }
      expectTurn(original, next, next.group.formation!.facingRadians);
      if (target === 0) expect(next.positions).toEqual(original.positions);
      if (elapsed === 0) expect(next.group.movement?.status).toBe('moving');
      previous = next;
      if (next.group.movement?.status === 'arrived') break;
    }
    expect(previous.group.movement?.status).toBe('arrived');
    expect(previous.headings).toEqual(original.headings.map(() => target));
    const trace = session.exportTrace();
    const replay = replayTrace(trace, createRapierSpatialQueries);
    try {
      expect(replay.exportTrace()).toEqual(trace);
    } finally {
      replay.dispose();
    }
  } finally {
    session.dispose();
  }
});

it('gates the new order off the legacy shieldwall and replays the matched drill exactly', () => {
  const legacy = new BattleSession(
    battleId,
    createShieldwallScenario(),
    createRapierSpatialQueries,
  );
  try {
    expect(
      submit(legacy, 'reed-wall', 'legacy-turn', { kind: 'reorient', facingRadians: 1 }),
    ).toMatchObject({ status: 'rejected', reason: 'unsupported-order' });
  } finally {
    legacy.dispose();
  }
  const trace = runHeadless(reorientationRun(), createRapierSpatialQueries);
  const replay = replayTrace(trace, createRapierSpatialQueries);
  try {
    expect(replay.exportTrace()).toEqual(trace);
  } finally {
    replay.dispose();
  }
});
