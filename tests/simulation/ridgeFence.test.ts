import { beforeAll, describe, expect, it } from 'vitest';
import {
  parseScenario,
  type CommandOrder,
  type FactionObservation,
  type LivingEntity,
  type PositionMeters,
  type Scenario,
} from '../../packages/contracts/src/index.js';
import { lowArcVelocity } from '../../packages/simulation/src/ballistics.js';
import { characterReadiness } from '../../packages/simulation/src/characterCondition.js';
import { ridgeFenceRun, runHeadless } from '../../packages/simulation/src/headless.js';
import {
  bodyAimPoint,
  shieldContact,
  shieldCoverageRadius,
} from '../../packages/simulation/src/meleeGeometry.js';
import { ProjectileSystem } from '../../packages/simulation/src/projectiles.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import {
  createRidgeFenceScenario,
  RIDGE_FENCE_OBSTACLE_ID,
  RIDGE_FENCE_LINE_PRESETS,
} from '../../packages/simulation/src/ridgeFenceScenario.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { TerrainModel } from '../../packages/simulation/src/terrain.js';
import { TerrainNavigation } from '../../packages/simulation/src/terrainNavigation.js';

const battleId = 'ridge-fence-qualification';
const gapId = 'reed-wall-2';
// Cover trials took up to 11 s and full replays up to 33 s on hosted Verify.
const coverTimeoutMs = 20_000;
const fullMatchTimeoutMs = 60_000;

beforeAll(async () => {
  await initializeRapier();
});

function makeSession(scenario: Scenario) {
  return new BattleSession(battleId, scenario, createRapierSpatialQueries);
}

function holdBothForces(scenario: Scenario) {
  scenario.skirmish!.aiFactionIds = [];
  for (const group of scenario.groups) group.initialOrder = { kind: 'hold' };
  return scenario;
}

function wall(observation: FactionObservation) {
  const group = observation.ownGroups.find(({ groupId }) => groupId === 'reed-wall');
  if (!group) throw new Error('Missing Reed wall.');
  return group;
}

function members(observation: FactionObservation) {
  const { memberIds } = wall(observation);
  return observation.ownEntities.filter(({ entityId }) => memberIds.includes(entityId));
}

function warrior(entities: readonly LivingEntity[], entityId: string) {
  const entity = entities.find((candidate) => candidate.entityId === entityId);
  if (!entity) throw new Error(`Missing warrior ${entityId}.`);
  return entity;
}

function positions(entities: readonly LivingEntity[]) {
  return Object.fromEntries(
    entities.map(({ entityId, positionMeters }) => [entityId, positionMeters]),
  );
}

function orderWall(battle: BattleSession, order: CommandOrder) {
  return battle.submit('reed', {
    schemaVersion: 1,
    battleId,
    commandId: 're-form-reed-wall',
    issuerFactionId: 'reed',
    groupId: 'reed-wall',
    groupRevision: wall(battle.observe('reed')).revision,
    order,
  });
}

function arrowImpact(
  scenario: Scenario,
  from: PositionMeters,
  to: PositionMeters,
  target: LivingEntity,
) {
  const terrain = new TerrainModel(scenario.arenaBoundsMeters, scenario.terrain!);
  const velocity = lowArcVelocity(from, to, 45);
  if (!velocity) throw new Error('The qualification shot is out of range.');
  const projectiles = new ProjectileSystem();
  projectiles.launch([
    {
      projectileId: 'qualification-arrow',
      shooterId: 'qualification-shooter',
      factionId: 'hill',
      arrowProfileId: 'norse-iron-arrow',
      sequence: 1,
      releasedTick: 0,
      positionMeters: from,
      velocityMetersPerSecond: velocity,
    },
  ]);
  for (let tick = 1; tick <= 60 && projectiles.observe().length > 0; tick += 1) {
    projectiles.advance(
      tick,
      [target],
      new Map(),
      scenario.obstacles ?? [],
      terrain.bounds,
      terrain,
    );
  }
  return projectiles.recentEvents().find(({ kind }) => kind === 'impact');
}

describe('Ridge and Fence skirmish qualification', () => {
  it('isolates the front-rank injury and vacancy across the authored versions', () => {
    const intact = makeSession(createRidgeFenceScenario());
    const wounded = makeSession(createRidgeFenceScenario('wounded'));
    const gap = makeSession(createRidgeFenceScenario('gap'));
    try {
      const intactView = intact.observe('reed');
      const woundedView = wounded.observe('reed');
      const gapView = gap.observe('reed');
      expect(
        [intactView, woundedView, gapView].map(({ ownEntities }) => ownEntities.length),
      ).toEqual([12, 12, 11]);
      expect(positions(woundedView.ownEntities)).toEqual(positions(intactView.ownEntities));
      expect(positions(gapView.ownEntities)).toEqual(
        positions(intactView.ownEntities.filter(({ entityId }) => entityId !== gapId)),
      );
      for (const battle of [intact, wounded, gap]) {
        expect(battle.observe('hill').ownEntities).toEqual(intact.observe('hill').ownEntities);
      }
      expect(wall(intactView).formation?.stance).toBe('shieldwall');
      expect(wall(woundedView).formation).toEqual(wall(intactView).formation);
      expect(wall(gapView).formation).toMatchObject({ filesPerRank: 7, stance: 'shieldwall' });
      expect(wall(gapView).memberIds).not.toContain(gapId);
      expect(members(gapView).every(({ shieldBraced }) => shieldBraced)).toBe(true);

      const healthy = warrior(members(intactView), gapId);
      const hurt = warrior(members(woundedView), gapId);
      expect(hurt.condition?.wounds.length).toBeGreaterThan(0);
      expect({ ...hurt.condition, wounds: [] }).toEqual(healthy.condition);
      expect(shieldCoverageRadius(hurt)).toBeLessThan(shieldCoverageRadius(healthy));
      expect(
        characterReadiness(hurt.equipment!, hurt.condition!).movementSpeedMetersPerSecond,
      ).toBeLessThan(
        characterReadiness(healthy.equipment!, healthy.condition!).movementSpeedMetersPerSecond,
      );
    } finally {
      intact.dispose();
      wounded.dispose();
      gap.dispose();
    }
  });

  it('only preserves irregular formation spacing when explicitly authored with a valid bearing', () => {
    const gap = createRidgeFenceScenario('gap');
    const withoutFormation = structuredClone(gap);
    delete withoutFormation.groups.find(({ groupId }) => groupId === 'reed-wall')!.initialFormation;
    expect(() => parseScenario(withoutFormation)).toThrow(/initialFormation/);

    const wrongBearing = structuredClone(gap);
    warrior(wrongBearing.entities, 'reed-wall-1').facingRadians = 0;
    expect(() => makeSession(wrongBearing)).toThrow(/initial formation must match/);

    delete gap.groups.find(({ groupId }) => groupId === 'reed-wall')!.initialFormationSpacing;
    expect(() => makeSession(gap)).toThrow(/initial formation must match/);
  });

  it('physically intercepts a low arrow that would reach an exposed archer', () => {
    const scenario = createRidgeFenceScenario();
    const archer = warrior(scenario.entities, 'reed-reserve-2');
    const fence = scenario.obstacles!.find(
      ({ obstacleId }) => obstacleId === RIDGE_FENCE_OBSTACLE_ID,
    )!;
    const aim = bodyAimPoint(archer, 'left-leg');
    const onSouthSide = archer.positionMeters.z > fence.boundsMeters.maxZ;
    const release = {
      x: aim.x,
      y: aim.y,
      z: onSouthSide ? fence.boundsMeters.minZ - 0.75 : fence.boundsMeters.maxZ + 0.75,
    };
    const covered = arrowImpact(scenario, release, aim, archer);
    const exposed = arrowImpact(
      {
        ...scenario,
        obstacles: scenario.obstacles!.filter(
          ({ obstacleId }) => obstacleId !== RIDGE_FENCE_OBSTACLE_ID,
        ),
      },
      release,
      aim,
      archer,
    );

    expect(covered).toMatchObject({ result: 'terrain-hit' });
    expect(covered!.positionMeters.z).toBeCloseTo(
      onSouthSide ? fence.boundsMeters.minZ : fence.boundsMeters.maxZ,
      6,
    );
    expect(exposed).toMatchObject({ result: 'body-hit', targetId: archer.entityId });
  });

  it('routes the full reserve around the fence instead of through the solid', () => {
    const scenario = createRidgeFenceScenario();
    const model = new TerrainModel(scenario.arenaBoundsMeters, scenario.terrain!);
    const from = { x: 8.5, z: 12.5 };
    const to = { x: 8.5, z: 6.5 };
    const offsets = scenario.entities
      .filter(({ entityId }) => entityId.startsWith('reed-reserve-'))
      .map(({ positionMeters }) => ({
        x: positionMeters.x - from.x,
        z: positionMeters.z - from.z,
      }));
    const cover = new TerrainNavigation(model, scenario.obstacles!);
    const exposed = new TerrainNavigation(model, []);
    const route = cover.route(from, to, offsets)!;
    expect(cover.sweepIsClear({ from, to })).toBe(false);
    expect(route.at(-1)).toEqual(to);
    expect(route.some(({ x }) => x < 5.3 || x > 11.7)).toBe(true);
    expect(exposed.route(from, to, offsets)).toEqual([to]);
  });

  it(
    'lets the CPU shoot from cover only when its warriors can see a target',
    () => {
      function trial(fenceHeight: number) {
        const scenario = holdBothForces(createRidgeFenceScenario());
        scenario.skirmish!.aiFactionIds = ['reed'];
        scenario.obstacles!.find(
          ({ obstacleId }) => obstacleId === RIDGE_FENCE_OBSTACLE_ID,
        )!.heightMeters = fenceHeight;
        const battle = makeSession(scenario);
        try {
          const opening = battle.observe('reed');
          battle.advanceTicks(1);
          const decision = battle
            .exportTrace()
            .aiDecisions?.find(({ groupId }) => groupId === 'reed-reserve');
          battle.advanceTicks(109);
          const releases = battle
            .observe('reed')
            .rangedEvents?.filter(
              (event) => event.kind === 'release' && event.shooterId?.startsWith('reed-reserve-'),
            );
          return { opening, decision, releases };
        } finally {
          battle.dispose();
        }
      }

      const cover = trial(0.9);
      const screen = trial(2.8);
      expect(cover.opening.enemyContacts.length).toBeGreaterThan(0);
      expect(cover.opening.enemyContacts.length).toBeLessThan(12);
      expect(cover.decision?.action).toBe('shoot');
      expect(cover.releases?.length).toBeGreaterThan(0);
      expect(cover.releases?.every(({ positionMeters }) => positionMeters.z > 9.6)).toBe(true);
      expect(screen.opening.enemyContacts).toEqual([]);
      expect(screen.decision?.action).toBe('hold');
    },
    coverTimeoutMs,
  );

  it('changes the same committed spear attacks when the two slope positions are reversed', () => {
    const authored = createRidgeFenceScenario();
    const terrain = new TerrainModel(authored.arenaBoundsMeters, authored.terrain!);
    const groundPoint = (z: number) => ({
      x: -4,
      z,
      y: terrain.sample({ x: -4, z })!.heightMeters,
    });
    const low = groundPoint(-6);
    const high = groundPoint(-4);
    expect(high.y - low.y).toBeGreaterThan(0.5);

    function trial(from: PositionMeters, to: PositionMeters) {
      const scenario = holdBothForces(structuredClone(authored));
      const attacker = warrior(scenario.entities, 'reed-wall-1');
      const target = warrior(scenario.entities, 'hill-wall-1');
      attacker.positionMeters = from;
      target.positionMeters = to;
      attacker.facingRadians = from.z > to.z ? Math.PI : 0;
      target.facingRadians = attacker.facingRadians;
      scenario.entities = [attacker, target];
      scenario.groups = [
        {
          groupId: 'reed-wall',
          factionId: 'reed',
          memberIds: [attacker.entityId],
          initialOrder: { kind: 'engage' },
        },
        {
          groupId: 'hill-wall',
          factionId: 'hill',
          memberIds: [target.entityId],
          initialOrder: { kind: 'hold' },
        },
      ];
      const battle = makeSession(scenario);
      try {
        battle.advanceTicks(85);
        return battle.observe('reed').meleeEvents?.map(({ result }) => result);
      } finally {
        battle.dispose();
      }
    }

    expect(trial(low, high)).toEqual(['miss', 'hit', 'miss']);
    expect(trial(high, low)).toEqual(['hit', 'hit', 'hit']);
  });

  it('opens a real shield gap after a casualty at the same authored ground elevation', () => {
    const intact = holdBothForces(createRidgeFenceScenario());
    const casualty = structuredClone(intact);
    warrior(casualty.entities, gapId).condition = {
      stamina: 1,
      morale: 0.85,
      wounds: [{ woundId: 'existing-leg-cut', region: 'left-leg', kind: 'cut', severity: 0.6 }],
      bloodLossFraction: 0.41999,
      incapacitated: false,
    };
    const control = makeSession(intact);
    const depleted = makeSession(casualty);
    try {
      control.advanceTicks(1);
      depleted.advanceTicks(1);
      const before = control.observe('reed');
      const after = depleted.observe('reed');
      const original = warrior(members(before), gapId);
      const { x, y, z } = original.positionMeters;
      const ray = { from: { x, y: y + 1.16, z: z - 2 }, to: { x, y: y + 1.16, z: z + 1 } };
      const shieldsAcrossGap = (line: FactionObservation) =>
        members(line)
          .filter((member) => shieldContact(ray, member, shieldCoverageRadius(member)))
          .map(({ entityId }) => entityId);

      expect(original.shieldBraced).toBe(true);
      expect(wall(after).memberIds).not.toContain(gapId);
      expect(warrior(after.ownEntities, gapId)).toMatchObject({
        positionMeters: original.positionMeters,
        condition: { incapacitated: true },
        shieldBraced: false,
      });
      expect(members(after).every(({ shieldBraced }) => shieldBraced)).toBe(true);
      expect(shieldsAcrossGap(before)).toEqual([gapId]);
      expect(shieldsAcrossGap(after)).toEqual([]);
      depleted.advanceTicks(30);
      expect(positions(members(depleted.observe('reed')))).toEqual(positions(members(after)));
    } finally {
      control.dispose();
      depleted.dispose();
    }
  });

  it('closes the empty position with a checked formation order over multiple ticks', () => {
    const battle = makeSession(holdBothForces(createRidgeFenceScenario('gap')));
    try {
      const start = battle.observe('reed');
      expect(
        orderWall(battle, {
          kind: 'form',
          formation: { filesPerRank: 7, facingRadians: Math.PI, stance: 'shieldwall' },
        }).status,
      ).toBe('accepted');
      expect(positions(members(battle.observe('reed')))).toEqual(positions(members(start)));
      battle.advanceTicks(1);
      const moving = battle.observe('reed');
      expect(wall(moving).movement?.phase).toBe('reforming');
      expect(members(moving).every(({ shieldBraced }) => !shieldBraced)).toBe(true);

      while (battle.tick < 240 && wall(battle.observe('reed')).movement?.status !== 'arrived') {
        battle.advanceTicks(1);
      }
      const formed = battle.observe('reed');
      expect(battle.tick).toBeGreaterThan(1);
      expect(wall(formed).movement?.status).toBe('arrived');
      const rank = members(formed).sort((a, b) => a.positionMeters.x - b.positionMeters.x);
      expect(rank).toHaveLength(7);
      expect(rank.every(({ shieldBraced }) => shieldBraced)).toBe(true);
      for (let index = 1; index < rank.length; index += 1) {
        expect(rank[index].positionMeters.x - rank[index - 1].positionMeters.x).toBeCloseTo(0.75);
      }
    } finally {
      battle.dispose();
    }
  });

  it(
    'lets Reed win the intact match by moving up the ridge before engaging',
    () => {
      const run = ridgeFenceRun();
      const [engage, shoot] = run.commands!;
      const trace = runHeadless(
        {
          ...run,
          commands: [
            shoot,
            {
              ...engage,
              command: {
                ...engage.command,
                commandId: 'take-the-crest',
                order: { kind: 'move', destinationMeters: { x: -4, z: 4 } },
              },
            },
            { ...engage, receivedTick: 80 },
          ],
        },
        createRapierSpatialQueries,
      );
      expect(
        trace.commands.filter(({ origin }) => origin !== 'ai').map(({ outcome }) => outcome.status),
      ).toEqual(['executed', 'executed', 'executed']);
      expect(trace.finalObservations?.[0].battleOutcome).toMatchObject({
        status: 'victory',
        winnerFactionId: 'reed',
        reason: 'opponent-broken',
      });
      replayTrace(trace, createRapierSpatialQueries).dispose();
    },
    fullMatchTimeoutMs,
  );

  it.each(RIDGE_FENCE_LINE_PRESETS)(
    'finishes and exactly replays the %s match',
    (line) => {
      const trace = runHeadless(ridgeFenceRun(line), createRapierSpatialQueries);
      expect(
        trace.commands.some(
          ({ origin, outcome }) => origin === 'ai' && outcome.status === 'executed',
        ),
      ).toBe(true);
      expect(trace.finalObservations?.map(({ battleOutcome }) => battleOutcome?.status)).toEqual([
        expect.stringMatching(/^(victory|draw)$/),
        expect.stringMatching(/^(victory|draw)$/),
      ]);
      const hill = trace.finalObservations!.find(({ factionId }) => factionId === 'hill')!;
      const fence = hill.obstacles!.find(
        ({ obstacleId }) => obstacleId === RIDGE_FENCE_OBSTACLE_ID,
      )!;
      const events = hill.rangedEvents ?? [];
      const hillArrows = new Set(
        events
          .filter(
            (event) => event.kind === 'release' && event.shooterId?.startsWith('hill-reserve-'),
          )
          .map(({ projectileId }) => projectileId),
      );
      const { minX, maxX, minZ } = fence.boundsMeters;
      const base = fence.baseElevationMeters ?? 0;
      expect(
        events.some((event) => {
          if (
            event.kind !== 'impact' ||
            event.result !== 'terrain-hit' ||
            !hillArrows.has(event.projectileId)
          )
            return false;
          const { x, y, z } = event.positionMeters;
          return (
            x >= minX &&
            x <= maxX &&
            Math.abs(z - minZ) < 1e-6 &&
            y >= base &&
            y <= base + fence.heightMeters
          );
        }),
      ).toBe(true);
      const replay = replayTrace(trace, createRapierSpatialQueries);
      try {
        expect(replay.exportTrace()).toEqual(trace);
      } finally {
        replay.dispose();
      }
    },
    fullMatchTimeoutMs,
  );
});
