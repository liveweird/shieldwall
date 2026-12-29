import { beforeAll, expect, it } from 'vitest';
import { openingPassageRun } from '../../packages/simulation/src/headless.js';
import {
  type OpeningPassageCase,
  TIMBER_FORD_BARRIER_ID,
} from '../../packages/simulation/src/openingPassageScenario.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import {
  CHARACTER_RADIUS_METERS,
  segmentsWithinDistance,
} from '../../packages/simulation/src/spatial.js';
import { TerrainModel } from '../../packages/simulation/src/terrain.js';
import { INFANTRY_TRAVERSAL_PROFILE } from '../../packages/simulation/src/terrainProfiles.js';
import { TerrainNavigation } from '../../packages/simulation/src/terrainNavigation.js';
import { gateContainsPoint, type NarrowGate } from '../../packages/simulation/src/traffic.js';
import { calculateRoutePreview } from '../../src/command/routePreview.js';

beforeAll(async () => {
  await initializeRapier();
});

const westLead = 'reed-west-lead';
const westWaiter = 'reed-west-wait';
const eastLead = 'reed-east-lead';
const eastWaiter = 'reed-east-wait';
const leadDestination = { x: 16, z: 7.5 };

interface TrafficClaim {
  winner: { groupId: string };
  loser: { groupId: string };
  winnerCommandId: string;
  loserCommandId: string;
  resumeStartedTick?: number;
}

function exercise(control: OpeningPassageCase) {
  const run = openingPassageRun(control);
  const scenario = run.scenario;
  const session = new BattleSession(run.battleId, scenario, createRapierSpatialQueries);
  try {
    const internal = session as unknown as {
      physicalLayout: { gates: NarrowGate[]; navigation: TerrainNavigation };
      trafficReservations: TrafficClaim[];
    };
    const physicalBefore = internal.physicalLayout.navigation;
    const model = new TerrainModel(scenario.arenaBoundsMeters, scenario.terrain!);
    let previous = session.observe('reed');
    const before = calculateRoutePreview(previous, eastLead, leadDestination);
    expect(before?.kind).toBe('unreachable');
    const arrival = new Map<string, number>();
    const gateEntries = new Map<string, number>();
    let originalClaim: TrafficClaim | undefined;
    let opening: number | undefined;
    let openPreview: ReturnType<typeof calculateRoutePreview> = null;
    let hillAtChange: ReturnType<BattleSession['observe']> | undefined;
    let oldClaimReleased: number | undefined;
    let openedWhileOccupied = false;
    let retainedAtOpening = false;
    let replacedLoserStayed = false;

    for (let tick = 0; tick < run.finalTick; tick += 1) {
      for (const { boundFactionId, command } of run.commands!.filter(
        ({ receivedTick }) => receivedTick === tick,
      ))
        expect(session.submit(boundFactionId, command).status).toBe('accepted');
      session.advanceTicks(1);
      const view = session.observe('reed');
      if (view.tick === 134) hillAtChange = session.observe('hill');
      const sweeps = view.ownEntities.map(({ positionMeters }, index) => ({
        from: previous.ownEntities[index].positionMeters,
        to: positionMeters,
      }));
      for (const [index, sweep] of sweeps.entries()) {
        const { from, to } = sweep;
        const travelled = Math.hypot(to.x - from.x, to.z - from.z);
        expect(travelled).toBeLessThan(0.2);
        if (travelled > 0) {
          expect(model.inspectSweep(sweep, INFANTRY_TRAVERSAL_PROFILE).traversable).toBe(true);
          expect(internal.physicalLayout.navigation.sweepClearsObstacles(sweep)).toBe(true);
        }
        for (const other of sweeps.slice(index + 1))
          expect(segmentsWithinDistance(sweep, other, CHARACTER_RADIUS_METERS * 2 - 1e-8)).toBe(
            false,
          );
      }
      previous = view;

      const westClaim = internal.trafficReservations.find(
        ({ winner }) => winner.groupId === westLead,
      );
      originalClaim ??= westClaim;
      if (
        originalClaim &&
        !oldClaimReleased &&
        !internal.trafficReservations.includes(originalClaim)
      )
        oldClaimReleased = view.tick;

      const occupied = new Set<string>();
      for (const gate of internal.physicalLayout.gates.filter(({ passage }) => passage)) {
        const inGate = view.ownGroups.filter(({ memberIds }) =>
          view.ownEntities.some(
            ({ entityId, positionMeters }) =>
              memberIds.includes(entityId) && gateContainsPoint(gate, positionMeters),
          ),
        );
        expect(inGate.length).toBeLessThanOrEqual(1);
        for (const { groupId } of inGate) {
          occupied.add(groupId);
          if (!gateEntries.has(groupId)) gateEntries.set(groupId, view.tick);
        }
      }

      if (!opening && view.structures?.[0]?.status === 'destroyed') {
        opening = view.tick;
        openedWhileOccupied = occupied.has(westLead);
        retainedAtOpening = westClaim === originalClaim;
        expect(
          view.obstacles?.some(({ obstacleId }) => obstacleId === TIMBER_FORD_BARRIER_ID),
        ).toBe(false);
        expect(internal.physicalLayout.navigation).not.toBe(physicalBefore);
        openPreview = calculateRoutePreview(view, eastLead, leadDestination);
      }
      const held = view.ownGroups.find(({ groupId }) => groupId === westWaiter)!;
      if (control === 'held' && view.tick >= 156 && view.tick < 551) {
        expect(held.activeOrder.kind).toBe('hold');
        expect(held.movement?.commandId).toBe('hold-west-waiter');
        expect(occupied.has(westWaiter)).toBe(false);
        if (view.tick < 395) expect(westClaim).toBe(originalClaim);
        replacedLoserStayed = true;
      }
      for (const { groupId, movement } of view.ownGroups)
        if (movement?.status === 'arrived' && !arrival.has(groupId))
          arrival.set(groupId, view.tick);
      if (arrival.size === 4) break;
    }
    const trace = session.exportTrace();
    const replay = replayTrace(trace, createRapierSpatialQueries);
    try {
      expect(replay.exportTrace()).toEqual(trace);
    } finally {
      replay.dispose();
    }
    return {
      opening,
      openedWhileOccupied,
      retainedAtOpening,
      oldClaimReleased,
      hillAtChange,
      openPreview,
      arrival,
      gateEntries,
      replacedLoserStayed,
      previous,
      originalClaim,
    };
  } finally {
    session.dispose();
  }
}

it('opens a hard-blocked natural ford after it is observed and preserves the adjacent occupied claim', () => {
  const opened = exercise('opening');
  const closed = exercise('closed');
  expect(opened.opening).toBe(134);
  expect(opened.openedWhileOccupied).toBe(true);
  expect(opened.retainedAtOpening).toBe(true);
  expect(opened.hillAtChange).toEqual({
    ...closed.hillAtChange,
    battleId: opened.hillAtChange?.battleId,
    scenarioId: opened.hillAtChange?.scenarioId,
  });
  expect(opened.hillAtChange?.structures?.[0]?.status).toBe('intact');
  expect(opened.openPreview?.kind).toMatch(/formation|single-file/);
  expect(opened.gateEntries.get(eastLead)).toBeGreaterThan(opened.opening!);
  expect(opened.gateEntries.get(eastWaiter)).toBeGreaterThan(opened.gateEntries.get(eastLead)!);
  expect(opened.arrival.size).toBe(4);
  expect(closed.opening).toBeUndefined();
  expect(closed.arrival.size).toBe(2);
  expect(closed.arrival.get(westLead)).toBe(opened.arrival.get(westLead));
  expect(closed.arrival.get(westWaiter)).toBe(opened.arrival.get(westWaiter));
  for (const groupId of [eastLead, eastWaiter])
    expect(
      closed.previous.ownGroups.find((group) => group.groupId === groupId)?.movement,
    ).toMatchObject({
      status: 'blocked',
      reason: 'no-route',
    });
}, 20_000);

it('keeps a held occupant’s physical claim through collapse without reviving an obsolete move', () => {
  const result = exercise('held');
  expect(result.openedWhileOccupied).toBe(true);
  expect(result.retainedAtOpening).toBe(true);
  expect(result.replacedLoserStayed).toBe(true);
  expect(result.oldClaimReleased).toBe(395);
  expect(result.originalClaim?.resumeStartedTick).toBeUndefined();
  expect(result.gateEntries.get(westWaiter)).toBeGreaterThan(551);
  expect(result.arrival.size).toBe(4);
}, 20_000);
