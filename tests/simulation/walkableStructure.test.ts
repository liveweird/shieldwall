import { describe, expect, it } from 'vitest';
import { createRaisedDeckScenario } from '../../packages/simulation/src/raisedDeckScenario.js';
import {
  GROUND_SUPPORT_ID,
  validateSurfaceAssignments,
  WalkableStructureGeometry,
} from '../../packages/simulation/src/walkableStructure.js';

function geometry() {
  const scenario = createRaisedDeckScenario();
  return new WalkableStructureGeometry(scenario.walkableStructure!, scenario.arenaBoundsMeters);
}

describe('L10 walkable structure geometry', () => {
  it('derives frozen compact platform and stair solids below the continuous support', () => {
    const model = geometry();
    expect(model.solids).toHaveLength(12);
    expect(model.solids[0]).toEqual({
      obstacleId: 'solid-p0',
      boundsMeters: { minX: -3, maxX: 3, minZ: -3, maxZ: 3 },
      baseElevationMeters: 2.75,
      heightMeters: 0.25,
    });
    expect(model.solids.slice(1).map(({ obstacleId }) => obstacleId)).toEqual(
      Array.from({ length: 11 }, (_, index) => `solid-s0-${index + 1}`),
    );
    const stair = model.connection('raised-stairs')!;
    for (let index = 1; index < stair.stepCount; index += 1) {
      const progress = index / stair.stepCount;
      const point = {
        x:
          stair.lowerLandingMeters.x +
          (stair.upperLandingMeters.x - stair.lowerLandingMeters.x) * progress,
        z:
          stair.lowerLandingMeters.z +
          (stair.upperLandingMeters.z - stair.lowerLandingMeters.z) * progress,
      };
      const solid = model.solids[index];
      const top = solid.baseElevationMeters! + solid.heightMeters;
      expect(top).toBe(model.supportPose(stair.connectionId, point)!.y);
      const nextProgress = (index + 1) / stair.stepCount;
      const nextPoint = {
        x:
          stair.lowerLandingMeters.x +
          (stair.upperLandingMeters.x - stair.lowerLandingMeters.x) * nextProgress,
        z:
          stair.lowerLandingMeters.z +
          (stair.upperLandingMeters.z - stair.lowerLandingMeters.z) * nextProgress,
      };
      expect(top).toBeLessThan(model.supportPose(stair.connectionId, nextPoint)!.y);
    }
    expect(model.supportPose(stair.connectionId, stair.upperLandingMeters)?.y).toBe(3);
    expect(model.supportPose('raised-platform', stair.upperLandingMeters)?.y).toBe(3);
    expect(Object.isFrozen(model.solids)).toBe(true);
    expect(Object.isFrozen(model.solids[1].boundsMeters)).toBe(true);
  });

  it('allows the same horizontal point on ground and deck while enforcing footprints', () => {
    const model = geometry();
    expect(model.supportPose(GROUND_SUPPORT_ID, { x: 0, z: 0 }, 0.32)).toEqual({
      x: 0,
      y: 0,
      z: 0,
    });
    expect(model.supportPose('raised-platform', { x: 0, z: 0 }, 0.32)).toEqual({
      x: 0,
      y: 3,
      z: 0,
    });
    expect(model.supportContainsFootprint('raised-platform', { x: 2.67, z: 0 }, 0.32)).toBe(true);
    expect(model.supportContainsFootprint('raised-platform', { x: 2.69, z: 0 }, 0.32)).toBe(false);
    expect(model.supportPose('raised-stairs', { x: 0, z: -6 })).toEqual({
      x: 0,
      y: 1.5,
      z: -6,
    });
    expect(model.supportPose('raised-stairs', { x: 0.38, z: -6 }, 0.32)).toBeDefined();
    expect(model.supportPose('raised-stairs', { x: 0.39, z: -6 }, 0.32)).toBeUndefined();
    expect(model.supportPose(GROUND_SUPPORT_ID, { x: 0, z: -6 }, 0.32)).toBeUndefined();
  });

  it('detours ground travel around tread columns but permits travel beneath the deck', () => {
    const model = geometry();
    const acrossStairs = model.route(
      { supportId: GROUND_SUPPORT_ID, positionMeters: { x: -2, y: 0, z: -6 } },
      { supportId: GROUND_SUPPORT_ID, positionMeters: { x: 2, y: 0, z: -6 } },
      0.32,
    )!;
    expect(acrossStairs.length).toBeGreaterThan(1);
    expect(acrossStairs.at(-1)).toMatchObject({
      supportId: GROUND_SUPPORT_ID,
      positionMeters: { x: 2, y: 0, z: -6 },
      kind: 'destination',
    });
    expect(acrossStairs.some(({ positionMeters }) => Math.abs(positionMeters.x) >= 1.02)).toBe(
      true,
    );

    const beneathDeck = model.route(
      { supportId: GROUND_SUPPORT_ID, positionMeters: { x: -2, y: 0, z: 0 } },
      { supportId: GROUND_SUPPORT_ID, positionMeters: { x: 2, y: 0, z: 0 } },
      0.32,
    );
    expect(beneathDeck).toEqual([
      {
        supportId: GROUND_SUPPORT_ID,
        positionMeters: { x: 2, y: 0, z: 0 },
        kind: 'destination',
      },
    ]);
  });

  it('uses the same tread-column detour for a ground approach to the lower landing', () => {
    const model = geometry();
    const route = model.route(
      { supportId: GROUND_SUPPORT_ID, positionMeters: { x: 0, y: 0, z: 0 } },
      { supportId: 'raised-platform', positionMeters: { x: 0, y: 3, z: 0 } },
      0.32,
    )!;
    const transition = route.findIndex(({ supportId }) => supportId === 'raised-stairs');
    expect(transition).toBeGreaterThan(1);
    expect(route.slice(0, transition).every(({ supportId }) => supportId === 'ground')).toBe(true);
    expect(route[transition - 1].positionMeters).toEqual({ x: 0, y: 0, z: -9 });
  });

  it('validates complete unique initial support assignments and exact feet elevation', () => {
    const scenario = createRaisedDeckScenario();
    const model = new WalkableStructureGeometry(
      scenario.walkableStructure!,
      scenario.arenaBoundsMeters,
    );
    expect(validateSurfaceAssignments(scenario, model).size).toBe(scenario.entities.length);
    expect(() =>
      validateSurfaceAssignments({ ...scenario, surfaceAssignments: [] }, model),
    ).toThrow(/exactly one/);
    const raised = structuredClone(scenario);
    raised.entities[0].positionMeters.y = 3;
    expect(() => validateSurfaceAssignments(raised, model)).toThrow(/supported entity/);
  });

  it('routes both directions through exact shared landing poses', () => {
    const model = geometry();
    const ground = { supportId: GROUND_SUPPORT_ID, positionMeters: { x: 0, y: 0, z: -11 } };
    const deck = { supportId: 'raised-platform', positionMeters: { x: 0, y: 3, z: 0 } };
    const ascending = model.route(ground, deck, 0.32)!;
    expect(ascending.map(({ supportId, kind }) => [supportId, kind])).toEqual([
      [GROUND_SUPPORT_ID, 'approach'],
      ['raised-stairs', 'transition'],
      ['raised-stairs', 'traverse'],
      ['raised-platform', 'transition'],
      ['raised-platform', 'destination'],
    ]);
    expect(ascending[0].positionMeters).toEqual({ x: 0, y: 0, z: -9 });
    expect(ascending[2].positionMeters).toEqual({ x: 0, y: 3, z: -3 });

    const descending = model.route(deck, ground, 0.32)!;
    expect(descending.map(({ supportId }) => supportId)).toEqual([
      'raised-platform',
      'raised-stairs',
      'raised-stairs',
      GROUND_SUPPORT_ID,
      GROUND_SUPPORT_ID,
    ]);
    expect(descending[2].positionMeters).toEqual({ x: 0, y: 0, z: -9 });
  });

  it('rejects unknown, non-rectilinear, and support-mismatched authorship', () => {
    const scenario = createRaisedDeckScenario();
    const definition = scenario.walkableStructure!;
    expect(
      () =>
        new WalkableStructureGeometry(
          {
            ...definition,
            platforms: [{ ...definition.platforms[0], surfaceId: GROUND_SUPPORT_ID }],
          },
          scenario.arenaBoundsMeters,
        ),
    ).toThrow(/unique and non-reserved/);
    expect(
      () =>
        new WalkableStructureGeometry(
          {
            ...definition,
            stairs: [
              {
                ...definition.stairs[0],
                upperLandingMeters: { x: 1, z: -3 },
              },
            ],
          },
          scenario.arenaBoundsMeters,
        ),
    ).toThrow(/rectilinear/);
    expect(
      () =>
        new WalkableStructureGeometry(
          {
            ...definition,
            stairs: [{ ...definition.stairs[0], toSurfaceId: 'missing' }],
          },
          scenario.arenaBoundsMeters,
        ),
    ).toThrow(/known distinct surfaces/);
  });

  it('requires an exterior stair landing with full width and bounded rises', () => {
    const scenario = createRaisedDeckScenario();
    const definition = scenario.walkableStructure!;
    const stair = definition.stairs[0];
    const layout = (changes: Partial<typeof stair>) =>
      new WalkableStructureGeometry(
        { ...definition, stairs: [{ ...stair, ...changes }] },
        scenario.arenaBoundsMeters,
      );
    expect(() => layout({ upperLandingMeters: { x: 0, z: 0 } })).toThrow(/exterior deck edge/);
    expect(() =>
      layout({
        lowerLandingMeters: { x: 2.8, z: -9 },
        upperLandingMeters: { x: 2.8, z: -3 },
      }),
    ).toThrow(/full width/);
    expect(() => layout({ lowerLandingMeters: { x: 0, z: -4 } })).toThrow(/grade/);
    expect(() => layout({ stepCount: 6 })).toThrow(/tread rise/);
  });
});
