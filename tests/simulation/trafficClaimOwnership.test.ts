import { beforeAll, expect, it } from 'vitest';
import type { CommandOrder, GroundPointMeters } from '../../packages/contracts/src/index.js';
import { openingPassageRun, returnCrossingRun } from '../../packages/simulation/src/headless.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { sampleTerrain } from '../../packages/simulation/src/terrainScenario.js';
import {
  gateContainsPoint,
  gateEntriesOnRoutes,
  type NarrowGate,
} from '../../packages/simulation/src/traffic.js';

beforeAll(async () => {
  await initializeRapier();
});

interface TrafficGroupView {
  groupId: string;
}

interface TrafficState {
  physicalLayout: { gates: NarrowGate[] };
  trafficReservations: {
    gate: NarrowGate;
    winner: TrafficGroupView;
    loser: TrafficGroupView;
    routeAware?: true;
  }[];
  groups: Map<string, TrafficGroupView>;
  checkedTrafficRoutes(group: TrafficGroupView): readonly (readonly GroundPointMeters[])[];
}

function issue(battle: BattleSession, groupId: string, commandId: string, order: CommandOrder) {
  expect(
    battle.submit('reed', {
      schemaVersion: 1,
      battleId: battle.battleId,
      groupId,
      commandId,
      groupRevision: 1,
      issuerFactionId: 'reed',
      order,
    }).status,
  ).toBe('accepted');
}

function replayExactly(battle: BattleSession) {
  const trace = battle.exportTrace();
  const replay = replayTrace(trace, createRapierSpatialQueries);
  try {
    expect(replay.exportTrace()).toEqual(trace);
  } finally {
    replay.dispose();
  }
}

it('prevents a third line from parking inside a ford while the other returning lines own it', () => {
  const run = returnCrossingRun(true, true);
  const parker = 'reed-ford-parker';
  const start = { x: -12, y: 0, z: -7.5 };
  const park = { x: -12, z: -1 };
  run.scenario.entities.push({
    ...structuredClone(run.scenario.entities[0]),
    entityId: parker,
    positionMeters: start,
  });
  run.scenario.groups.push({ groupId: parker, factionId: 'reed', memberIds: [parker] });
  const session = new BattleSession(run.battleId, run.scenario, createRapierSpatialQueries);
  try {
    const internal = session as unknown as TrafficState;
    const westGate = internal.physicalLayout.gates[0];
    expect(gateContainsPoint(westGate, park)).toBe(true);
    let waited = false;
    let entered = false;
    for (let tick = 0; tick < run.finalTick; tick += 1) {
      for (const { boundFactionId, command } of run.commands!.filter(
        ({ receivedTick }) => receivedTick === tick,
      ))
        expect(session.submit(boundFactionId, command).status).toBe('accepted');
      if (tick === 12)
        issue(session, parker, 'park-in-ford', { kind: 'move', destinationMeters: park });
      session.advanceTicks(1);
      const view = session.observe('reed');
      if (tick < 12) continue;
      const group = view.ownGroups.find(({ groupId }) => groupId === parker)!;
      const body = view.ownEntities.find(({ entityId }) => entityId === parker)!;
      if (internal.trafficReservations.length > 0) {
        expect(group.movement).toMatchObject({ status: 'blocked', reason: 'occupied' });
        expect(body.positionMeters).toEqual(start);
        if (!waited) {
          expect(
            gateEntriesOnRoutes(internal.checkedTrafficRoutes(internal.groups.get(parker)!), [
              westGate,
            ]),
          ).toEqual([]);
          waited = true;
        }
      } else if (gateContainsPoint(westGate, body.positionMeters)) entered = true;
      if (view.ownGroups.every(({ movement }) => movement?.status === 'arrived')) break;
    }
    expect(waited).toBe(true);
    expect(entered).toBe(true);
    expect(
      session.observe('reed').ownGroups.every(({ movement }) => movement?.status === 'arrived'),
    ).toBe(true);
    replayExactly(session);
  } finally {
    session.dispose();
  }
}, 20_000);

it('retains the occupied static claim and lets its former waiter finish an unrelated replacement move', () => {
  const run = openingPassageRun('closed');
  const scenario = run.scenario;
  const lead = 'reed-west-lead';
  const waiter = 'reed-west-wait';
  const ends = new Map([
    [lead, -7.5],
    [waiter, 7.5],
  ]);
  scenario.groups = scenario.groups.filter(
    ({ groupId, factionId }) => factionId === 'hill' || ends.has(groupId),
  );
  scenario.entities = scenario.entities.filter(
    ({ entityId, factionId }) =>
      factionId === 'hill' || [...ends.keys()].some((groupId) => entityId.startsWith(groupId)),
  );
  for (const group of scenario.groups) {
    if (!ends.has(group.groupId)) continue;
    group.memberIds.forEach((entityId, index) => {
      const entity = scenario.entities.find((item) => item.entityId === entityId)!;
      entity.positionMeters = { x: (index - 0.5) * 0.85, y: 0, z: ends.get(group.groupId)! };
    });
  }
  scenario.terrain = sampleTerrain(
    scenario.arenaBoundsMeters,
    26,
    19,
    () => 0,
    () => ({ surface: 'grass' }),
  );
  scenario.obstacles = [
    {
      obstacleId: 'static-west',
      boundsMeters: { minX: -26, maxX: -1.2, minZ: -2, maxZ: 2 },
      heightMeters: 2.2,
    },
    {
      obstacleId: 'static-east',
      boundsMeters: { minX: 1.2, maxX: 26, minZ: -2, maxZ: 2 },
      heightMeters: 2.2,
    },
  ];
  scenario.structures![0].obstacleId = 'static-west';
  scenario.fire!.patches[0].positionMeters = { x: -4, z: -2.7 };
  delete scenario.fire!.patches[0].ignitionTick;
  const battle = new BattleSession(run.battleId, scenario, createRapierSpatialQueries);
  try {
    const internal = battle as unknown as TrafficState;
    const gate = internal.physicalLayout.gates[0];
    expect(gate.passage).toBeUndefined();
    issue(battle, lead, 'cross-static-lead', { kind: 'move', destinationMeters: { x: 0, z: 12 } });
    issue(battle, waiter, 'cross-static-waiter', {
      kind: 'move',
      destinationMeters: { x: 0, z: -12 },
    });
    const leadIsInside = () =>
      battle
        .observe('reed')
        .ownEntities.some(
          ({ entityId, positionMeters }) =>
            entityId.startsWith(lead) && gateContainsPoint(gate, positionMeters),
        );
    while (!leadIsInside() && battle.tick < 500) battle.advanceTicks(1);
    expect(leadIsInside()).toBe(true);
    const claim = internal.trafficReservations[0];
    expect(claim).toMatchObject({
      winner: { groupId: lead },
      loser: { groupId: waiter },
      routeAware: true,
    });
    issue(battle, lead, 'hold-static-lead', { kind: 'hold' });
    issue(battle, waiter, 'move-static-waiter-clear', {
      kind: 'move',
      destinationMeters: { x: 9, z: 8.5 },
    });
    battle.advanceTicks(400);
    expect(internal.trafficReservations).toContain(claim);
    expect(leadIsInside()).toBe(true);
    const moved = battle.observe('reed').ownGroups.find(({ groupId }) => groupId === waiter)!;
    expect(moved.movement).toMatchObject({
      commandId: 'move-static-waiter-clear',
      status: 'arrived',
    });
    replayExactly(battle);
  } finally {
    battle.dispose();
  }
}, 20_000);
