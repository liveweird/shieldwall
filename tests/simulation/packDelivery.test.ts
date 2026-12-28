import { beforeAll, describe, expect, it } from 'vitest';

import type { AnimalReplayState, LivingEntity } from '../../packages/contracts/src/index.js';
import { createPackDeliveryScenario } from '../../packages/simulation/src/packDeliveryScenario.js';
import { PackDeliverySystem } from '../../packages/simulation/src/packDelivery.js';
import { AnimalSystem } from '../../packages/simulation/src/animals.js';
import type { FireFrame } from '../../packages/simulation/src/fire.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { TerrainModel } from '../../packages/simulation/src/terrain.js';

beforeAll(initializeRapier);

describe('L03 pack delivery authority', () => {
  function actors() {
    const scenario = createPackDeliveryScenario('wide');
    const initial = scenario.animals![0];
    const camel: AnimalReplayState = {
      entityId: initial.entityId,
      profileId: initial.profileId,
      positionMeters: { ...initial.positionMeters },
      facingRadians: initial.facingRadians,
      activity: 'resting',
      gait: 'stand',
      speedMetersPerSecond: 0,
      staminaFraction: 1,
      fearFraction: 0,
      injuryFraction: 0,
      nextWaypointIndex: 0,
      restUntilTick: 0,
    };
    const handler = structuredClone(
      scenario.entities.find(({ entityId }) => entityId === scenario.packDelivery!.handlerId)!,
    ) as LivingEntity;
    return { scenario, camel, handler };
  }

  it('rejects unequal or excessive side loads at the simulation boundary', () => {
    const definition = createPackDeliveryScenario('wide').packDelivery!;
    expect(
      () => new PackDeliverySystem({ ...definition, rightMassKg: definition.leftMassKg - 1 }),
    ).toThrow(/equal positive side loads/i);
    expect(
      () => new PackDeliverySystem({ ...definition, leftMassKg: 46, rightMassKg: 46 }),
    ).toThrow(/45 kg side and 100 kg total/i);
  });

  it('does not commit a load when the future loaded body envelope is occupied', () => {
    const scenario = createPackDeliveryScenario('wide');
    const observer = scenario.entities.find(({ entityId }) => entityId === 'reed-water-observer')!;
    observer.positionMeters = { x: 0, y: 0, z: -7.3 };
    const session = new BattleSession('pack-body-occupied', scenario, createRapierSpatialQueries);
    try {
      session.advanceTicks(120);
      expect(session.exportTrace().finalPackDelivery).toMatchObject({
        phase: 'loading',
        location: 'source',
        clearTicks: 0,
      });
    } finally {
      session.dispose();
    }
  });

  it('keeps the camel standing at the destination until the pair aligns for unloading', () => {
    const { scenario, camel, handler } = actors();
    const definition = scenario.packDelivery!;
    const system = new PackDeliverySystem(definition);
    for (let tick = 1; tick <= 61; tick += 1)
      system.advance(tick, camel, handler, true, true, 0.32, 0.15);

    camel.positionMeters = { ...definition.destination.camelPositionMeters, y: 0 };
    handler.positionMeters = { ...definition.destination.handlerPositionMeters, y: 0 };
    camel.facingRadians = definition.destination.facingRadians + 0.1;
    system.advance(62, camel, handler, true, true, 0.32, 0.15);
    expect(system.current).toMatchObject({ phase: 'delivering', posture: 'standing' });

    camel.facingRadians = definition.destination.facingRadians;
    system.advance(63, camel, handler, true, true, 0.32, 0.15);
    expect(system.current).toMatchObject({
      phase: 'unloading',
      posture: 'kneeling',
      clearTicks: 0,
    });
  });

  it('cancels a dwell before commit and resumes the same cargo leg after recoverable panic', () => {
    const { scenario, camel, handler } = actors();
    const system = new PackDeliverySystem(scenario.packDelivery!);
    system.advance(1, camel, handler, true, true, 0.32, 0.15);
    for (let tick = 2; tick <= 60; tick += 1)
      system.advance(tick, camel, handler, true, true, 0.32, 0.15);
    expect(system.current).toMatchObject({ phase: 'loading', clearTicks: 59 });

    camel.restUntilTick = 50;
    camel.staminaFraction = 0.3;
    system.advance(61, camel, handler, true, true, 0.32, 0.15);
    expect(system.current).toMatchObject({
      phase: 'loading',
      location: 'source',
      led: true,
      clearTicks: 0,
    });

    camel.restUntilTick = 0;
    for (let tick = 62; tick <= 120; tick += 1)
      system.advance(tick, camel, handler, true, true, 0.32, 0.15);
    expect(system.current).toMatchObject({ phase: 'loading', clearTicks: 59 });

    camel.fearFraction = 0.32;
    system.advance(121, camel, handler, true, true, 0.32, 0.15);
    expect(system.current).toMatchObject({
      phase: 'approach',
      location: 'source',
      led: false,
      clearTicks: 0,
    });

    camel.fearFraction = 0;
    camel.positionMeters = { x: 2, y: 0, z: -9.5 };
    const approach = system.handlerPositionFor(camel);
    handler.positionMeters = { ...approach, y: 0 };
    system.advance(122, camel, handler, true, true, 0.32, 0.15);
    expect(system.current).toMatchObject({ phase: 'approach', location: 'source', led: true });
    expect(
      system.leadingInput({
        maximumTurnRadiansPerSecond: 0.4,
        canCommit: () => true,
        commit: () => {},
        stop: () => {},
      })?.destinationMeters,
    ).toEqual(scenario.packDelivery!.source.camelPositionMeters);
  });

  it('retains a secured pair and cancels transfer progress through rest and panic', () => {
    const { scenario, camel, handler } = actors();
    const system = new PackDeliverySystem(scenario.packDelivery!);
    system.advance(1, camel, handler, true, true, 0.32, 0.15);
    for (let tick = 2; tick <= 61; tick += 1)
      system.advance(tick, camel, handler, true, true, 0.32, 0.15);
    expect(system.current).toMatchObject({ phase: 'delivering', location: 'saddle' });

    camel.fearFraction = 0.32;
    system.advance(62, camel, handler, true, true, 0.32, 0.15);
    expect(system.current).toMatchObject({ phase: 'delivering', location: 'saddle', led: false });

    camel.fearFraction = 0;
    const approach = system.handlerPositionFor(camel);
    handler.positionMeters = { ...approach, y: 0 };
    system.advance(63, camel, handler, true, true, 0.32, 0.15);
    expect(system.current).toMatchObject({ phase: 'delivering', location: 'saddle', led: true });
  });

  it('retains loaded mixed-body clearance while the camel flees without a lead', () => {
    const terrain = new TerrainModel(
      { minX: -16, maxX: 16, minZ: -16, maxZ: 16 },
      {
        cellsX: 1,
        cellsZ: 1,
        heightsMeters: [0, 0, 0, 0],
        cells: [{ surface: 'earth' }],
      },
    );
    const animals = new AnimalSystem(
      [
        {
          entityId: 'loaded-camel',
          profileId: 'dromedary-v1',
          positionMeters: { x: 0, y: 0, z: 0 },
          facingRadians: 0,
          roamGait: 'walk',
        },
      ],
      terrain,
      [],
    );
    const emptyFire: FireFrame = { tick: 1, patches: [] };
    try {
      animals.setCargoLoad('loaded-camel', true);
      animals.injure('loaded-camel', 0.01, { x: 0, z: -2 });
      animals.advance(1, {
        warriorStarts: new Map(),
        warriorSweeps: new Map(),
        groundWetnessFraction: 0,
        fire: emptyFire,
        flames: [],
        canSeePoint: () => false,
      });
      const position = animals.states[0].positionMeters;
      expect(animals.states[0].activity).toBe('fleeing');
      expect(
        animals.blocksSweep(
          {
            from: { x: position.x + 2.2, z: position.z },
            to: { x: position.x + 2.2, z: position.z },
          },
          0.32,
        ),
      ).toBe(true);
    } finally {
      animals.dispose();
    }
  });
});
