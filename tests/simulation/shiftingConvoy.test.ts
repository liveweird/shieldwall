import { beforeAll, expect, it } from 'vitest';
import { shiftingTrafficRun } from '../../packages/simulation/src/headless.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { TERRAIN_GATES_V7_RULESET_ID } from '../../packages/simulation/src/rulesets.js';
import { footingWetnessFraction } from '../../packages/simulation/src/environment.js';
import { createWeatherDefinition } from '../../packages/simulation/src/weatherScenario.js';
import { CHARACTER_RADIUS_METERS } from '../../packages/simulation/src/spatial.js';
import type { ShiftingTrafficPolicy } from '../../packages/simulation/src/shiftingTrafficScenario.js';
import { gateContainsPoint, type NarrowGate } from '../../packages/simulation/src/traffic.js';
import { TerrainModel } from '../../packages/simulation/src/terrain.js';
import { INFANTRY_TRAVERSAL_PROFILE } from '../../packages/simulation/src/terrainProfiles.js';

const LEAD = 'reed-south-line';
const FOLLOWER = 'reed-south-followers';
const OPPOSING = 'reed-north-line';
const EXTRA_FOLLOWER = 'reed-south-reserve';

beforeAll(async () => initializeRapier());

function qualify(
  policy: ShiftingTrafficPolicy,
  addReserve = false,
  landing: 'clear' | 'previous' | 'daylight' | 'front' = 'clear',
) {
  const run = shiftingTrafficRun(policy);
  if (landing === 'daylight' || landing === 'front') {
    run.scenario.rulesetId = TERRAIN_GATES_V7_RULESET_ID;
    run.scenario.environment = createWeatherDefinition(landing);
  }
  if (addReserve) {
    const source = run.scenario.groups.find(({ groupId }) => groupId === FOLLOWER)!;
    const reserve = source.memberIds.map((id, index) => {
      const member = run.scenario.entities.find(({ entityId }) => entityId === id)!;
      return {
        ...member,
        entityId: `${EXTRA_FOLLOWER}-${index + 1}`,
        positionMeters: { x: -7.5 + (index === 0 ? -0.425 : 0.425), y: 0, z: -11 },
      };
    });
    run.scenario.entities.push(...reserve);
    run.scenario.groups.push({
      ...source,
      groupId: EXTRA_FOLLOWER,
      memberIds: reserve.map(({ entityId }) => entityId),
    });
    run.commands!.splice(2, 0, {
      receivedTick: 4,
      boundFactionId: 'reed',
      command: {
        schemaVersion: 1,
        battleId: run.battleId,
        commandId: 'cross-reserve',
        issuerFactionId: 'reed',
        groupId: EXTRA_FOLLOWER,
        groupRevision: 1,
        order: {
          kind: 'move',
          destinationMeters: landing === 'clear' ? { x: 0.5, z: 12 } : { x: 7, z: 17.5 },
        },
      },
    });
  }
  const session = new BattleSession(run.battleId, run.scenario, createRapierSpatialQueries);
  try {
    const internals = session as unknown as {
      physicalLayout: { gates: readonly NarrowGate[] };
      trafficReservations: readonly { winner: { groupId: string } }[];
    };
    const terrain =
      landing === 'clear'
        ? undefined
        : new TerrainModel(run.scenario.arenaBoundsMeters, run.scenario.terrain!);
    const previousPositions = new Map(
      session
        .observe('reed')
        .ownEntities.map(({ entityId, positionMeters }) => [entityId, positionMeters]),
    );
    const wetFootingInClaim = new Set<number>();
    const { gates } = internals.physicalLayout;
    const gate = gates.find(({ passage }) => passage)!;
    expect(gate).toBeDefined();
    const commands = [...run.commands!];
    const entered = new Map<string, number>();
    const exit = new Map<string, number>();
    const arrived = new Map<string, number>();
    let peak = 0;
    let minimumSpacing = Number.POSITIVE_INFINITY;
    let minimumSharedHeadway = Number.POSITIVE_INFINITY;
    for (let tick = 0; tick < run.finalTick; tick += 1) {
      while (commands[0]?.receivedTick === tick) {
        const { command, boundFactionId } = commands.shift()!;
        expect(session.submit(boundFactionId, command).status).toBe('accepted');
      }
      session.advanceTicks(1);
      const observation = session.observe('reed');
      if (terrain)
        for (const { entityId, positionMeters: to } of observation.ownEntities) {
          const from = previousPositions.get(entityId)!;
          if (from.x === to.x && from.z === to.z) continue;
          expect(Math.hypot(to.x - from.x, to.z - from.z)).toBeLessThanOrEqual(0.2);
          expect(terrain.inspectSweep({ from, to }, INFANTRY_TRAVERSAL_PROFILE).traversable).toBe(
            true,
          );
          previousPositions.set(entityId, to);
        }
      if (observation.environment && internals.trafficReservations.length)
        wetFootingInClaim.add(
          footingWetnessFraction(observation.environment.groundWetnessFraction),
        );
      const together = new Set<string>();
      const trails = new Map<string, number>();
      const heads = new Map<string, number>();
      for (const { groupId, memberIds, movement } of observation.ownGroups) {
        const members = observation.ownEntities.filter(({ entityId }) =>
          memberIds.includes(entityId),
        );
        const points = members.map(({ positionMeters }) => positionMeters);
        trails.set(groupId, Math.min(...points.map(({ z }) => z)));
        heads.set(groupId, Math.max(...points.map(({ z }) => z)));
        if (points.some((point) => gateContainsPoint(gate, point))) {
          together.add(groupId);
          if (!entered.has(groupId)) entered.set(groupId, observation.tick);
        } else if (entered.has(groupId) && !exit.has(groupId)) {
          exit.set(groupId, observation.tick);
        }
        if (movement?.status === 'arrived') arrived.set(groupId, movement.changedTick);
      }
      if (together.size > 1) {
        expect(together).toEqual(new Set([LEAD, FOLLOWER]));
        minimumSharedHeadway = Math.min(
          minimumSharedHeadway,
          trails.get(LEAD)! - heads.get(FOLLOWER)!,
        );
      }
      peak = Math.max(peak, together.size);
      for (const [index, entity] of observation.ownEntities.entries()) {
        for (const other of observation.ownEntities.slice(index + 1)) {
          minimumSpacing = Math.min(
            minimumSpacing,
            Math.hypot(
              entity.positionMeters.x - other.positionMeters.x,
              entity.positionMeters.z - other.positionMeters.z,
            ),
          );
        }
      }
      if (arrived.size === observation.ownGroups.length && !commands.length) break;
    }
    expect(arrived.size).toBe(addReserve && landing !== 'previous' ? 4 : 3);
    expect(minimumSpacing).toBeGreaterThanOrEqual(2 * CHARACTER_RADIUS_METERS - 1e-8);
    const trace = session.exportTrace();
    const replay = replayTrace(trace, createRapierSpatialQueries);
    try {
      expect(replay.exportTrace()).toEqual(trace);
    } finally {
      replay.dispose();
    }
    return {
      entered,
      exit,
      arrived,
      peak,
      minimumSpacing,
      minimumSharedHeadway,
      tick: session.tick,
      wetFootingInClaim,
      terminal: session.observe('reed'),
    };
  } finally {
    session.dispose();
  }
}

it('admits one compatible older follower with headway and serves opposition once both tails clear', () => {
  const serial = qualify('serial');
  const convoy = qualify('convoy');
  expect(serial.peak).toBe(1);
  expect(convoy.peak).toBe(2);
  expect(convoy.minimumSharedHeadway).toBeGreaterThanOrEqual(1.1);
  expect([...convoy.entered.keys()]).toEqual([LEAD, FOLLOWER, OPPOSING]);
  expect(convoy.entered.get(OPPOSING)!).toBeGreaterThan(convoy.exit.get(FOLLOWER)!);
  expect(convoy.entered.get(FOLLOWER)!).toBeLessThan(serial.entered.get(FOLLOWER)!);
  expect(convoy.tick).toBeLessThan(serial.tick);
}, 20_000);

it('closes the convoy to a newer follower when an older opposing line is ready', () => {
  const result = qualify('opposing-first');
  expect(result.peak).toBe(1);
  expect([...result.entered.keys()]).toEqual([LEAD, OPPOSING, FOLLOWER]);
}, 20_000);

it('caps an opposed convoy at two groups even with another older compatible order', () => {
  const result = qualify('convoy', true);
  expect(result.peak).toBe(2);
  expect([...result.entered.keys()]).toEqual([LEAD, FOLLOWER, OPPOSING, EXTRA_FOLLOWER]);
}, 20_000);

it('retains the mixed-direction claim when the lead halts with a follower inside', () => {
  const run = shiftingTrafficRun('convoy');
  const session = new BattleSession(run.battleId, run.scenario, createRapierSpatialQueries);
  try {
    const { gates } = (session as unknown as { physicalLayout: { gates: readonly NarrowGate[] } })
      .physicalLayout;
    const gate = gates.find(({ passage }) => passage)!;
    const inPassage = (id: string) => {
      const observation = session.observe('reed');
      const group = observation.ownGroups.find(({ groupId }) => groupId === id)!;
      return observation.ownEntities.some(
        ({ entityId, positionMeters }) =>
          group.memberIds.includes(entityId) && gateContainsPoint(gate, positionMeters),
      );
    };
    for (const { command, boundFactionId, receivedTick } of run.commands!) {
      session.advanceTicks(receivedTick - session.tick);
      expect(session.submit(boundFactionId, command).status).toBe('accepted');
    }
    for (let tick = 0; tick < 500 && !inPassage(FOLLOWER); tick += 1) session.advanceTicks(1);
    expect(inPassage(LEAD)).toBe(true);
    expect(inPassage(FOLLOWER)).toBe(true);
    expect(
      session.submit('reed', {
        schemaVersion: 1,
        battleId: run.battleId,
        commandId: 'hold-leading-convoy-line',
        issuerFactionId: 'reed',
        groupId: LEAD,
        groupRevision: 1,
        order: { kind: 'hold' },
      }).status,
    ).toBe('accepted');
    session.advanceTicks(60);
    const observation = session.observe('reed');
    expect(observation.ownGroups.find(({ groupId }) => groupId === LEAD)?.movement?.status).toBe(
      'holding',
    );
    expect(inPassage(LEAD)).toBe(true);
    expect(inPassage(FOLLOWER)).toBe(true);
    expect(inPassage(OPPOSING)).toBe(false);
  } finally {
    session.dispose();
  }
});

it('lets the follower exit and hand off when its two-abreast lead holds beyond the release face', () => {
  const run = shiftingTrafficRun('convoy');
  const lead = run.commands!.find(({ command }) => command.groupId === LEAD)!.command;
  lead.order = { kind: 'move', destinationMeters: { x: 8.5, z: 3.88 } };
  const session = new BattleSession(run.battleId, run.scenario, createRapierSpatialQueries);
  try {
    const internals = session as unknown as {
      physicalLayout: { gates: readonly NarrowGate[] };
      trafficReservations: readonly { follower?: unknown; resumeStartedTick?: number }[];
    };
    const gate = internals.physicalLayout.gates.find(({ passage }) => passage)!;
    const positions = (id: string) => {
      const observation = session.observe('reed');
      const group = observation.ownGroups.find(({ groupId }) => groupId === id)!;
      return observation.ownEntities
        .filter(({ entityId }) => group.memberIds.includes(entityId))
        .map(({ positionMeters }) => positionMeters);
    };
    const inside = (id: string) => positions(id).some((point) => gateContainsPoint(gate, point));
    for (const { command, boundFactionId, receivedTick } of run.commands!) {
      session.advanceTicks(receivedTick - session.tick);
      expect(session.submit(boundFactionId, command).status).toBe('accepted');
    }
    const leadAtHold = () => positions(LEAD).every(({ x, z }) => x > 6 && z >= 3.32 && z < 4.1);
    for (let tick = 0; tick < 600 && !leadAtHold(); tick += 1) session.advanceTicks(1);
    expect(leadAtHold()).toBe(true);
    expect(inside(LEAD)).toBe(false);
    expect(inside(FOLLOWER)).toBe(true);
    const claim = internals.trafficReservations[0];
    expect(claim?.follower).toBeDefined();
    expect(claim.resumeStartedTick).toBeUndefined();
    expect(
      session.submit('reed', {
        schemaVersion: 1,
        battleId: run.battleId,
        commandId: 'hold-after-convoy-lead-exits',
        issuerFactionId: 'reed',
        groupId: LEAD,
        groupRevision: 1,
        order: { kind: 'hold' },
      }).status,
    ).toBe('accepted');
    session.advanceTicks(1);
    expect(inside(FOLLOWER)).toBe(true);
    expect(internals.trafficReservations).toContain(claim);
    session.advanceTicks(350);
    const observation = session.observe('reed');
    expect(observation.ownGroups.find(({ groupId }) => groupId === LEAD)?.movement?.status).toBe(
      'holding',
    );
    expect(inside(FOLLOWER)).toBe(false);
    expect(claim.resumeStartedTick).toBeDefined();
    expect(
      observation.ownGroups.find(({ groupId }) => groupId === OPPOSING)?.movement?.reason,
    ).not.toBe('no-route');
  } finally {
    session.dispose();
  }
}, 20_000);

it('reaches unchanged reserved slots after the reserve clears an occupied landing', () => {
  const previous = qualify('convoy', true, 'previous');
  expect(previous.exit.has(EXTRA_FOLLOWER)).toBe(true);
  expect(previous.arrived.has(EXTRA_FOLLOWER)).toBe(false);

  const recovered = qualify('convoy', true, 'daylight');
  expect(recovered.arrived.has(EXTRA_FOLLOWER)).toBe(true);
  expect(recovered.tick).toBeLessThan(previous.tick);
  const reserve = recovered.terminal.ownEntities.filter(({ entityId }) =>
    entityId.startsWith(EXTRA_FOLLOWER),
  );
  expect(reserve.map(({ positionMeters }) => positionMeters)).toEqual([
    { x: 6.575, y: 0, z: 17.5 },
    { x: 7.425, y: 0, z: 17.5 },
  ]);
}, 20_000);

it('maintains legal handoffs and arrival while rain changes footing under the claim', () => {
  const day = qualify('convoy', false, 'daylight');
  const rain = qualify('convoy', false, 'front');
  expect(day.wetFootingInClaim).toEqual(new Set([0]));
  expect(rain.wetFootingInClaim.size).toBeGreaterThan(1);
  expect([...rain.entered.keys()]).toEqual([...day.entered.keys()]);
  expect(rain.tick).toBeGreaterThan(day.tick);
}, 20_000);
