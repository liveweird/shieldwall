import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { FactionObservation } from '../../packages/contracts/src/index.js';
import { AiRouteMemo } from '../../packages/simulation/src/aiRouteMemo.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import {
  createWinterScenario,
  WINTER_MARCH_DESTINATION,
  WINTER_MARCH_GROUP_ID,
} from '../../packages/simulation/src/winterScenario.js';
import { calculateRoutePreview } from '../../src/command/routePreview.js';

interface WinterInternals {
  readonly physicalLayout: { readonly gates: readonly unknown[] };
  readonly environment: { advance(tick: number): void };
  readonly aiCommanders: Map<string, { readonly routeMemo: AiRouteMemo }>;
  readonly snowCover: number;
  updateTerrainFooting(): void;
}

function internals(session: BattleSession): WinterInternals {
  return session as unknown as WinterInternals;
}

function issueMarch(session: BattleSession, battleId: string): void {
  expect(
    session.submit('reed', {
      schemaVersion: 1,
      battleId,
      commandId: 'winter-march',
      issuerFactionId: 'reed',
      groupId: WINTER_MARCH_GROUP_ID,
      groupRevision: 1,
      order: { kind: 'move', destinationMeters: WINTER_MARCH_DESTINATION },
    }).status,
  ).toBe('accepted');
}

function marchGroup(observation: FactionObservation) {
  return observation.ownGroups.find(({ groupId }) => groupId === WINTER_MARCH_GROUP_ID)!;
}

function centroidZ(observation: FactionObservation): number {
  const memberIds = new Set(marchGroup(observation).memberIds);
  const members = observation.ownEntities.filter(({ entityId }) => memberIds.has(entityId));
  return members.reduce((total, entity) => total + entity.positionMeters.z, 0) / members.length;
}

function arrivalTick(session: BattleSession): number {
  for (let tick = session.tick; tick < 2_400; tick += 1) {
    session.advanceTicks(1);
    const movement = marchGroup(session.observe('reed')).movement;
    if (movement?.status === 'arrived') return movement.changedTick;
  }
  throw new Error('Winter march did not settle before the authored limit.');
}

beforeAll(async () => initializeRapier());

describe('L09 winter session footing', () => {
  it('settles matched snow movement deterministically while preserving the authored order', () => {
    const dryId = 'winter-session-dry';
    const snowId = 'winter-session-snow';
    const repeatId = 'winter-session-snow-repeat';
    const dry = new BattleSession(dryId, createWinterScenario('dry'), createRapierSpatialQueries);
    const snow = new BattleSession(
      snowId,
      createWinterScenario('snow'),
      createRapierSpatialQueries,
    );
    const repeat = new BattleSession(
      repeatId,
      createWinterScenario('snow'),
      createRapierSpatialQueries,
    );
    try {
      expect(internals(dry).physicalLayout.gates).toEqual([]);
      expect(internals(snow).physicalLayout.gates).toEqual([]);
      issueMarch(dry, dryId);
      issueMarch(snow, snowId);
      issueMarch(repeat, repeatId);

      dry.advanceTicks(180);
      snow.advanceTicks(180);
      repeat.advanceTicks(180);
      const dryProgress = 10 - centroidZ(dry.observe('reed'));
      const snowProgress = 10 - centroidZ(snow.observe('reed'));
      expect(snowProgress / dryProgress).toBeGreaterThan(0.69);
      expect(snowProgress / dryProgress).toBeLessThan(0.72);
      expect(snow.observe('reed').ownGroups).toEqual(repeat.observe('reed').ownGroups);
      expect(snow.observe('reed').ownEntities).toEqual(repeat.observe('reed').ownEntities);

      const dryArrival = arrivalTick(dry);
      const snowArrival = arrivalTick(snow);
      repeat.advanceTicks(snowArrival - repeat.tick);
      const settled = snow.observe('reed');
      expect(snowArrival).toBeGreaterThan(dryArrival);
      expect(snowArrival / dryArrival).toBeCloseTo(1 / 0.7, 2);
      expect(settled.ownGroups).toEqual(repeat.observe('reed').ownGroups);
      expect(settled.ownEntities).toEqual(repeat.observe('reed').ownEntities);
      expect(marchGroup(settled)).toMatchObject({
        formation: { filesPerRank: 4 },
        activeOrder: { kind: 'move', destinationMeters: WINTER_MARCH_DESTINATION },
        movement: { status: 'arrived', commandId: 'winter-march' },
      });
    } finally {
      dry.dispose();
      snow.dispose();
      repeat.dispose();
    }
  }, 20_000);

  it('previews identical geometry with the observed snow footing cost', () => {
    const dry = new BattleSession(
      'winter-preview-dry',
      createWinterScenario('dry'),
      createRapierSpatialQueries,
    );
    const snow = new BattleSession(
      'winter-preview-snow',
      createWinterScenario('snow'),
      createRapierSpatialQueries,
    );
    try {
      const dryPreview = calculateRoutePreview(
        dry.observe('reed'),
        WINTER_MARCH_GROUP_ID,
        WINTER_MARCH_DESTINATION,
      )!;
      const snowPreview = calculateRoutePreview(
        snow.observe('reed'),
        WINTER_MARCH_GROUP_ID,
        WINTER_MARCH_DESTINATION,
      )!;
      expect(snowPreview.kind).toBe(dryPreview.kind);
      expect(snowPreview.points).toEqual(dryPreview.points);
      expect(snowPreview.terrainCostMeters).toBeCloseTo(dryPreview.terrainCostMeters! / 0.7, 10);
    } finally {
      dry.dispose();
      snow.dispose();
    }
  });

  it('clears AI route snapshots when accumulated snow enters a new footing bucket', () => {
    const scenario = createWinterScenario('dry');
    scenario.environment!.keyframes[0].forcing.snowfallMillimetersPerHour = 120;
    const session = new BattleSession('winter-route-memo', scenario, createRapierSpatialQueries);
    try {
      const state = internals(session);
      const routeMemo = new AiRouteMemo();
      const clear = vi.spyOn(routeMemo, 'clear');
      state.aiCommanders.set('memo-probe', { routeMemo });
      for (let tick = 1; tick <= 400; tick += 1) state.environment.advance(tick);
      state.updateTerrainFooting();
      expect(state.snowCover).toBeGreaterThan(0);
      expect(clear).toHaveBeenCalledTimes(1);
      state.updateTerrainFooting();
      expect(clear).toHaveBeenCalledTimes(1);
    } finally {
      session.dispose();
    }
  });
});
