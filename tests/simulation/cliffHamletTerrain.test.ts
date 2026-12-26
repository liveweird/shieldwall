import { beforeAll, describe, expect, it } from 'vitest';
import { parseScenario } from '../../packages/contracts/src/index.js';
import {
  CLIFF_HAMLET_ASCENT_DESTINATION,
  CLIFF_HAMLET_REED_START,
  createCliffHamletScenario,
} from '../../packages/simulation/src/cliffHamletScenario.js';
import { cliffHamletRun } from '../../packages/simulation/src/headless.js';
import { createBattleVisibilityGeometry } from '../../packages/simulation/src/perception.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { TerrainModel } from '../../packages/simulation/src/terrain.js';
import { TerrainNavigation } from '../../packages/simulation/src/terrainNavigation.js';

beforeAll(async () => {
  await initializeRapier();
});

describe('Cliff Hamlet terrain qualification', () => {
  it('authors the playable roster and stable exterior solids', () => {
    const scenario = createCliffHamletScenario(130_221);
    expect(parseScenario(scenario)).toEqual(scenario);
    expect(scenario.scenarioId).toBe('cliff-hamlet');
    expect(scenario.seed).toBe(130_221);
    expect(scenario.skirmish?.aiFactionIds).toEqual(['hill']);
    expect(scenario.groups.find(({ groupId }) => groupId === 'reed-wall')?.memberIds).toHaveLength(
      6,
    );
    expect(
      scenario.entities
        .filter(({ entityId }) => entityId.startsWith('reed-wall-'))
        .map(({ equipment }) => equipment?.weaponProfileId),
    ).toEqual(Array(6).fill('norse-spear'));
    expect(new Set(scenario.entities.map(({ equipment }) => equipment?.weaponProfileId))).toEqual(
      new Set(['norse-spear', 'norse-axe', 'norse-sword']),
    );
    expect(scenario.entities.some(({ leadershipRoleId }) => leadershipRoleId)).toBe(true);

    const obstacleIds = scenario.obstacles!.map(({ obstacleId }) => obstacleId);
    expect(obstacleIds).toContain('cliff-hamlet-tower');
    expect(
      obstacleIds.filter((obstacleId) => obstacleId.startsWith('cliff-hamlet-house-')),
    ).toHaveLength(4);
  });

  it('blocks the direct cliff and its sightline while retaining the centered ascent', () => {
    const scenario = createCliffHamletScenario();
    const terrain = new TerrainModel(scenario.arenaBoundsMeters, scenario.terrain!);
    const navigation = new TerrainNavigation(terrain, scenario.obstacles!);
    const directLow = { x: 10, z: -6 };
    const directHigh = { x: 10, z: 10 };
    const ascent = new TerrainNavigation(terrain, []);

    expect(navigation.sweepIsClear({ from: directLow, to: directHigh })).toBe(false);
    expect(
      ascent.sweepIsClear({
        from: CLIFF_HAMLET_REED_START,
        to: CLIFF_HAMLET_ASCENT_DESTINATION,
      }),
    ).toBe(true);

    const lowGround = terrain.sample(directLow)!.heightMeters;
    const highGround = terrain.sample(directHigh)!.heightMeters;
    expect(highGround - lowGround).toBeGreaterThan(7);
    const visibility = createBattleVisibilityGeometry(scenario.obstacles!, terrain);
    expect(
      visibility.blocksVision(
        { ...directLow, y: lowGround + 1.55 },
        { ...directHigh, y: highGround + 1.55 },
      ),
    ).toBe(true);
    expect(visibility.blocksVision({ x: 0, y: 2.15, z: -20 }, { x: 0, y: 10.15, z: 6 })).toBe(
      false,
    );
    expect(visibility.blocksVision({ x: -21, y: 2.15, z: -3 }, { x: -6, y: 2.15, z: -3 })).toBe(
      true,
    );
    expect(visibility.blocksVision({ x: -21, y: 2.15, z: -11 }, { x: -6, y: 2.15, z: -11 })).toBe(
      false,
    );
  });

  it('casts authored house and tower shadows beside clear ground-level sightlines', () => {
    const scenario = createCliffHamletScenario();
    const terrain = new TerrainModel(scenario.arenaBoundsMeters, scenario.terrain!);
    const visibility = createBattleVisibilityGeometry(scenario.obstacles!, terrain);

    expect(
      visibility.blocksVision({ x: -15.5, y: 2.15, z: -27 }, { x: -15.5, y: 2.15, z: -17 }),
    ).toBe(true);
    expect(visibility.blocksVision({ x: -19, y: 2.15, z: -27 }, { x: -19, y: 2.15, z: -17 })).toBe(
      false,
    );

    expect(visibility.blocksVision({ x: -10, y: 10.15, z: 12 }, { x: -10, y: 10.15, z: 24 })).toBe(
      true,
    );
    expect(visibility.blocksVision({ x: -5, y: 10.15, z: 12 }, { x: -5, y: 10.15, z: 24 })).toBe(
      false,
    );
  });

  it('compresses, traverses, and reforms the six-warrior rank in a normal move order', () => {
    const { battleId, scenario, commands, finalTick } = cliffHamletRun('ascent');
    const opening = commands![0];
    const battle = new BattleSession(battleId, scenario, createRapierSpatialQueries);
    try {
      battle.advanceTicks(opening.receivedTick);
      const command = battle.submit(opening.boundFactionId, opening.command);
      expect(command.status).toBe('accepted');

      const phases = new Set<string>();
      while (battle.tick < finalTick) {
        battle.advanceTicks(1);
        const group = battle
          .observe('reed')
          .ownGroups.find(({ groupId }) => groupId === 'reed-wall')!;
        if (group.movement?.phase) phases.add(group.movement.phase);
        if (group.movement?.status === 'arrived') break;
      }

      const final = battle.observe('reed');
      const wall = final.ownGroups.find(({ groupId }) => groupId === 'reed-wall')!;
      const members = final.ownEntities.filter(({ entityId }) => wall.memberIds.includes(entityId));
      const terrain = new TerrainModel(scenario.arenaBoundsMeters, scenario.terrain!);
      const courtyardHeight = terrain.sample(CLIFF_HAMLET_ASCENT_DESTINATION)!.heightMeters;

      expect([...phases]).toEqual(['compressing', 'traversing', 'reforming']);
      expect(wall.movement?.status).toBe('arrived');
      expect(members).toHaveLength(6);
      expect(members.map(({ positionMeters }) => positionMeters.y)).toEqual(
        Array(6).fill(courtyardHeight),
      );
      expect(courtyardHeight - terrain.sample(CLIFF_HAMLET_REED_START)!.heightMeters).toBe(8);
    } finally {
      battle.dispose();
    }
  }, 30_000);
});
