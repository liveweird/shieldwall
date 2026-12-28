import { beforeAll, describe, expect, it } from 'vitest';
import type {
  ArenaObstacle,
  Command,
  Identifier,
  LivingEntity,
  MeleeEvent,
} from '../../packages/contracts/src/index.js';
import {
  CLEARANCE_STATIONS,
  createClearanceTrialScenario,
  type ClearanceTrialLayout,
} from '../../packages/simulation/src/clearanceTrialScenario.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { MeleeCombat } from '../../packages/simulation/src/melee.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { TerrainModel } from '../../packages/simulation/src/terrain.js';
import { sampleTerrain } from '../../packages/simulation/src/terrainScenario.js';

const BATTLE_ID = 'melee-clearance-test';
const LATERAL_POST: ArenaObstacle = {
  obstacleId: 'lateral-post',
  boundsMeters: { minX: 0.278, maxX: 0.284, minZ: 0.55, maxZ: 0.68 },
  heightMeters: 1.75,
};

beforeAll(async () => {
  await initializeRapier();
});

function engage(commandId: Identifier, groupId: Identifier): Command {
  return {
    schemaVersion: 1,
    battleId: BATTLE_ID,
    commandId,
    issuerFactionId: 'reed',
    groupId,
    groupRevision: 1,
    order: { kind: 'engage' },
  };
}

function firstStationEvents(layout: ClearanceTrialLayout) {
  const battle = new BattleSession(
    BATTLE_ID,
    createClearanceTrialScenario(layout),
    createRapierSpatialQueries,
  );
  for (const station of CLEARANCE_STATIONS)
    expect(battle.submit('reed', engage(`engage-${station.kind}`, station.groupId)).status).toBe(
      'accepted',
    );
  battle.advanceTicks(20);
  const events = battle.observe('reed').meleeEvents ?? [];
  return {
    battle,
    events: new Map(
      CLEARANCE_STATIONS.map(({ kind }) => [
        kind,
        events.find(({ attackerId }) => attackerId === `reed-clearance-${kind}-1`),
      ]),
    ),
  };
}

function expectNotObstructed(event: MeleeEvent | undefined): void {
  expect(event).toBeDefined();
  expect(event?.result).not.toBe('obstructed');
}

function warrior(
  entityId: string,
  factionId: string,
  x: number,
  y: number,
  z: number,
  weaponProfileId = 'norse-spear',
): LivingEntity {
  return {
    entityId,
    factionId,
    speciesId: 'human',
    capabilities: ['group-movement'],
    positionMeters: { x, y, z },
    facingRadians: 0,
    equipment: { weaponProfileId, shieldProfileId: 'norse-round-shield' },
    condition: { stamina: 1, wounds: [], bloodLossFraction: 0, incapacitated: false },
  };
}

function directEvents(
  clearance: boolean | undefined,
  obstacles: readonly ArenaObstacle[],
  friends: readonly LivingEntity[] = [],
  terrain?: TerrainModel,
): readonly MeleeEvent[] {
  const entities = [
    warrior('attacker', 'reed', 0, 0, 0, 'norse-sword'),
    warrior('target', 'hill', 0, 0, 1.04),
    ...friends,
  ];
  const combat =
    clearance === undefined
      ? new MeleeCombat(131_301)
      : new MeleeCombat(131_301, undefined, false, clearance);
  combat.initialize(entities);
  for (let tick = 1; tick <= 30; tick += 1) {
    if (!terrain) {
      combat.advance(tick, entities, new Set(['attacker']), 'all-visible-sandbox', obstacles);
      continue;
    }
    combat.damage.beginTick(tick, entities);
    combat.prepareTick(tick, entities, new Set(['attacker']));
    combat.damage.applyImpacts(
      tick,
      entities,
      combat.resolveDueImpacts(tick, entities, obstacles, false, terrain),
    );
    combat.acquireAttacks(tick, entities, new Set(['attacker']), 'all-visible-sandbox');
  }
  return combat.recentEvents();
}

describe('L13 committed melee weapon clearance', () => {
  it('keeps the legacy constructor path byte-identical when clearance is explicitly disabled', () => {
    expect(directEvents(false, [])).toEqual(directEvents(undefined, []));
  });

  it('leaves the legacy terminal ray clear while the opt-in staged sword arc hits the post', () => {
    expectNotObstructed(directEvents(false, [LATERAL_POST])[0]);
    expect(directEvents(true, [LATERAL_POST])[0]).toMatchObject({
      result: 'obstructed',
      contactPositionMeters: { x: expect.any(Number) },
    });
    const contact = directEvents(true, [LATERAL_POST])[0].contactPositionMeters!;
    expect(contact.x).toBeGreaterThanOrEqual(0.278 - 1e-8);
    expect(contact.x).toBeLessThanOrEqual(0.284 + 1e-8);
  });

  it('blocks the staged arc on friendly standing and elevated fallen bodies', () => {
    const standing = warrior('friend', 'reed', 0.6, 0, 0.6);
    expectNotObstructed(directEvents(false, [], [standing])[0]);
    expect(directEvents(true, [], [standing])[0]).toMatchObject({
      result: 'obstructed',
      targetId: 'target',
    });

    const fallen = warrior('fallen-friend', 'reed', 0.56, 0.9, 0.6);
    fallen.condition!.incapacitated = true;
    expectNotObstructed(directEvents(false, [], [fallen])[0]);
    expect(directEvents(true, [], [fallen])[0]).toMatchObject({
      result: 'obstructed',
      targetId: 'target',
    });
  });

  it('uses the terrain surface along clearance chords without blocking the central delivery', () => {
    const bounds = { minX: -1.3, maxX: 1.7, minZ: -1.3, maxZ: 1.7 };
    const terrain = new TerrainModel(
      bounds,
      sampleTerrain(
        bounds,
        6,
        6,
        (x, z) => (x >= 0.2 && z >= 0.2 && z <= 0.7 ? 8 : 0),
        () => ({ surface: 'grass' }),
      ),
    );
    expectNotObstructed(directEvents(false, [], [], terrain)[0]);
    expect(directEvents(true, [], [], terrain)[0]).toMatchObject({ result: 'obstructed' });
  });

  it('keeps spear and sword clear while the matched lateral post stops the wider axe arc', () => {
    const open = firstStationEvents('open');
    const posts = firstStationEvents('posts');
    const gap = firstStationEvents('gap');
    try {
      for (const station of CLEARANCE_STATIONS) expectNotObstructed(open.events.get(station.kind));

      expectNotObstructed(posts.events.get('spear'));
      expectNotObstructed(posts.events.get('sword'));
      const event = posts.events.get('axe');
      expect(event).toMatchObject({ result: 'obstructed' });
      const station = CLEARANCE_STATIONS.find((candidate) => candidate.kind === 'axe')!;
      expect(event!.contactPositionMeters!.x).toBeGreaterThanOrEqual(station.x + 0.65 - 1e-8);
      expect(event!.contactPositionMeters!.x).toBeLessThanOrEqual(station.x + 0.97 + 1e-8);
      expect(event!.contactPositionMeters!.z).toBeGreaterThanOrEqual(0.3 - 1e-8);
      expect(event!.contactPositionMeters!.z).toBeLessThanOrEqual(0.68 + 1e-8);
      expectNotObstructed(gap.events.get('axe'));
    } finally {
      open.battle.dispose();
      posts.battle.dispose();
      gap.battle.dispose();
    }
  });

  it('exports and exactly replays the fixed-seed posts trial', () => {
    const { battle } = firstStationEvents('posts');
    try {
      const trace = battle.exportTrace();
      const replayed = replayTrace(trace, createRapierSpatialQueries);
      try {
        expect(replayed.exportTrace()).toEqual(trace);
      } finally {
        replayed.dispose();
      }
    } finally {
      battle.dispose();
    }
  });
});
