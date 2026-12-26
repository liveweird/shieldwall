import { describe, expect, it } from 'vitest';

import type { EnemyContact } from '../../packages/contracts/src/index.js';
import { selectCoverRoute } from '../../packages/simulation/src/aiRoutes.js';
import { createCoverRouteScenario } from '../../packages/simulation/src/coverRouteScenario.js';
import { TerrainModel } from '../../packages/simulation/src/terrain.js';
import { TerrainNavigation } from '../../packages/simulation/src/terrainNavigation.js';
import { INFANTRY_TRAVERSAL_PROFILE } from '../../packages/simulation/src/terrainProfiles.js';

function fixture() {
  const scenario = createCoverRouteScenario('visible');
  if (!scenario.terrain) throw new Error('Expected cover-route terrain');
  const terrain = new TerrainModel(scenario.arenaBoundsMeters, scenario.terrain);
  const navigation = new TerrainNavigation(
    terrain,
    scenario.obstacles ?? [],
    INFANTRY_TRAVERSAL_PROFILE,
  );
  const hill = scenario.entities.filter(({ factionId }) => factionId === 'hill');
  const centerX = hill.reduce((sum, entity) => sum + entity.positionMeters.x, 0) / hill.length;
  const centerZ = hill.reduce((sum, entity) => sum + entity.positionMeters.z, 0) / hill.length;
  const contacts: EnemyContact[] = scenario.entities
    .filter(({ factionId, equipment }) => factionId === 'reed' && equipment?.ranged)
    .map((entity) => ({
      entityId: entity.entityId,
      observedTick: 1,
      visibility: 'visible',
      positionMeters: entity.positionMeters,
      equipment: entity.equipment,
    }));
  return {
    scenario,
    terrain,
    navigation,
    start: { x: centerX, z: centerZ },
    offsets: hill.map((entity) => ({
      x: entity.positionMeters.x - centerX,
      z: entity.positionMeters.z - centerZ,
    })),
    contacts,
  };
}

describe('bounded AI cover routes', () => {
  it('selects the screened west side against visible eastern bows', () => {
    const input = fixture();
    const selection = selectCoverRoute({
      start: input.start,
      destination: { x: 0, z: 14.4 },
      formationOffsets: input.offsets,
      obstacles: input.scenario.obstacles ?? [],
      contacts: input.contacts,
      navigation: input.navigation,
      terrain: input.terrain,
    });
    expect(selection).toBeDefined();
    expect(selection!.waypoints[0].x).toBeLessThan(-5);
    expect(selection!.waypoints[1].x).toBeLessThan(-5);
    expect(selection!.travelMeters).toBeGreaterThan(selection!.directTravelMeters);
    expect(selection!.exposedMeters).toBeLessThan(selection!.directExposedMeters);
    expect(selection!.reason).toContain('less observed ranged exposure');
    expect(input.navigation.diagnostics().routeCalls).toBeLessThanOrEqual(7);
  });

  it('does not infer a screened route from last-seen bows', () => {
    const input = fixture();
    const selection = selectCoverRoute({
      start: input.start,
      destination: { x: 0, z: 14.4 },
      formationOffsets: input.offsets,
      obstacles: input.scenario.obstacles ?? [],
      contacts: input.contacts.map((contact) => ({ ...contact, visibility: 'last-seen' })),
      navigation: input.navigation,
      terrain: input.terrain,
    });

    expect(selection).toBeUndefined();
    expect(input.navigation.diagnostics().routeCalls).toBe(0);
  });
});
