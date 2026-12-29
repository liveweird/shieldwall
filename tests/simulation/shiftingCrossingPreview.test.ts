import { beforeAll, expect, it } from 'vitest';
import { createAiCommanderState, decideAi } from '../../packages/simulation/src/ai.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import {
  createShiftingCrossingScenario,
  shiftingCrossingOrders,
} from '../../packages/simulation/src/shiftingCrossingScenario.js';
import { TerrainModel } from '../../packages/simulation/src/terrain.js';
import { terrainGatesForRuleset } from '../../packages/simulation/src/terrainBottlenecks.js';
import { TerrainNavigation } from '../../packages/simulation/src/terrainNavigation.js';
import { INFANTRY_TRAVERSAL_PROFILE } from '../../packages/simulation/src/terrainProfiles.js';
import { findNarrowGates } from '../../packages/simulation/src/traffic.js';
import { calculateRoutePreview } from '../../src/command/routePreview.js';

beforeAll(async () => initializeRapier());

it('plots the checked V3 spine and preserves the group destination marker', () => {
  const scenario = createShiftingCrossingScenario();
  const battle = new BattleSession(
    'preview-shifting-crossing',
    scenario,
    createRapierSpatialQueries,
  );
  try {
    const observation = battle.observe('reed');
    const terrain = new TerrainModel(observation.arenaBoundsMeters!, observation.terrain!);
    const obstacles = observation.obstacles ?? [];
    const terrainGates = terrainGatesForRuleset(
      terrain,
      INFANTRY_TRAVERSAL_PROFILE,
      observation.rulesetId,
    );
    const navigation = new TerrainNavigation(terrain, obstacles, INFANTRY_TRAVERSAL_PROFILE, [
      ...findNarrowGates(obstacles),
      ...terrainGates,
    ]);
    expect(terrainGates.some(({ passage }) => passage)).toBe(true);
    for (const { groupId, destinationMeters } of shiftingCrossingOrders()) {
      const session = new BattleSession('preview-authority', scenario, createRapierSpatialQueries);
      try {
        const preview = calculateRoutePreview(observation, groupId, destinationMeters)!;
        const group = observation.ownGroups.find((candidate) => candidate.groupId === groupId)!;
        const offsets = group.moveDestinationOffsetsMeters!;
        expect(offsets).toHaveLength(2);
        expect(preview.kind).toBe('formation');
        expect(preview.destination).toEqual(destinationMeters);
        expect(preview.points.length).toBeGreaterThan(2);

        expect(
          session.submit('reed', {
            schemaVersion: 1,
            battleId: 'preview-authority',
            commandId: `check-preview-${groupId}`,
            issuerFactionId: 'reed',
            groupId,
            groupRevision: group.revision,
            order: { kind: 'move', destinationMeters },
          }).status,
        ).toBe('accepted');
        session.advanceTicks(1);
        const installed = session as unknown as {
          readonly groups: ReadonlyMap<
            string,
            { readonly route: readonly { x: number; z: number }[] }
          >;
        };
        expect(preview.points.slice(1)).toEqual(installed.groups.get(groupId)!.route);

        for (let point = 1; point < preview.points.length; point += 1) {
          const from = preview.points[point - 1];
          const to = preview.points[point];
          for (const offset of offsets) {
            expect(
              navigation.sweepIsClear({
                from: { x: from.x + offset.x, z: from.z + offset.z },
                to: { x: to.x + offset.x, z: to.z + offset.z },
              }),
            ).toBe(true);
          }
        }
      } finally {
        session.dispose();
      }
    }

    expect(observation.enemyContacts).toEqual([]);
    expect(decideAi(observation, createAiCommanderState(), [])).toEqual(
      decideAi(observation, createAiCommanderState(), [], { model: terrain, navigation }),
    );
  } finally {
    battle.dispose();
  }
});

it('does not certify a V3 route for an unaligned authored formation', () => {
  const scenario = createShiftingCrossingScenario();
  const battle = new BattleSession('preview-reforming', scenario, createRapierSpatialQueries);
  try {
    const observation = battle.observe('reed');
    const { groupId, destinationMeters } = shiftingCrossingOrders()[0];
    const group = observation.ownGroups.find((candidate) => candidate.groupId === groupId)!;
    const members = group.memberIds.map((id) =>
      observation.ownEntities.find(({ entityId }) => entityId === id)!,
    );
    [members[0].positionMeters, members[1].positionMeters] = [
      members[1].positionMeters,
      members[0].positionMeters,
    ];
    expect(calculateRoutePreview(observation, groupId, destinationMeters)).toEqual({
      kind: 'unreachable',
      reason: 'unaligned-formation',
      destination: destinationMeters,
      points: [],
    });
  } finally {
    battle.dispose();
  }
});
