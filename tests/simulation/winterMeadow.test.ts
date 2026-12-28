import { beforeAll, describe, expect, it } from 'vitest';
import { parseFactionObservation } from '../../packages/contracts/src/index.js';
import { lowArcVelocity } from '../../packages/simulation/src/ballistics.js';
import { FixedTickScheduler } from '../../packages/simulation/src/clock.js';
import { weatherDispersionScale } from '../../packages/simulation/src/environment.js';
import { winterMeadowRun } from '../../packages/simulation/src/headless.js';
import { nominalArrowLane } from '../../packages/simulation/src/rangedLane.js';
import { RANGED_PROFILE } from '../../packages/simulation/src/rangedProfiles.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import {
  WINTER_ARCHER_GROUP_ID,
  WINTER_FAR_TARGET_ID,
  WINTER_MARCH_GROUP_ID,
  WINTER_NEAR_TARGET_ID,
  WINTER_SNOWFALL_TICK,
  type WinterLayout,
} from '../../packages/simulation/src/winterScenario.js';

function open(layout: WinterLayout) {
  const run = winterMeadowRun(layout);
  const session = new BattleSession(run.battleId, run.scenario, createRapierSpatialQueries);
  return { run, session };
}

function measure(layout: WinterLayout) {
  const { run, session } = open(layout);
  try {
    const orders = run.commands!;
    let arrivalTick = 0;
    let arrivalStamina = 0;
    let release;
    let settledObservation;
    const initial = parseFactionObservation(session.observe('reed'));
    const initialFarTarget = initial.enemyContacts.find(
      ({ entityId }) => entityId === WINTER_FAR_TARGET_ID,
    );
    for (let tick = 0; tick < 900; tick += 1) {
      for (const { boundFactionId, command } of orders.filter(
        (candidate) => candidate.receivedTick === tick,
      ))
        expect(session.submit(boundFactionId, command).status).toBe('accepted');
      session.advanceTicks(1);
      const observation = session.observe('reed');
      if (observation.tick === WINTER_SNOWFALL_TICK) settledObservation = observation;
      const group = observation.ownGroups.find(({ groupId }) => groupId === WINTER_MARCH_GROUP_ID)!;
      if (!arrivalTick && group.movement?.status === 'arrived') {
        arrivalTick = observation.tick;
        const members = observation.ownEntities.filter(({ entityId }) =>
          group.memberIds.includes(entityId),
        );
        arrivalStamina =
          members.reduce((sum, member) => sum + member.condition!.stamina, 0) / members.length;
      }
      const arrow = observation.projectiles?.find(
        ({ releasedTick }) => releasedTick === observation.tick,
      );
      if (!release && arrow) {
        const archer = observation.ownEntities.find(
          ({ entityId }) => entityId === WINTER_ARCHER_GROUP_ID,
        )!;
        const target = observation.enemyContacts.find(
          ({ entityId }) => entityId === WINTER_NEAR_TARGET_ID,
        )!;
        const lane = nominalArrowLane(
          archer.positionMeters,
          target.positionMeters,
          archer.facingRadians,
        );
        const nominal = lowArcVelocity(
          lane.from,
          lane.to,
          RANGED_PROFILE.launchSpeedMetersPerSecond,
        )!;
        const actual = arrow.velocityMetersPerSecond;
        const speed = Math.hypot(actual.x, actual.y, actual.z);
        const nominalSpeed = Math.hypot(nominal.x, nominal.y, nominal.z);
        const cosine =
          (actual.x * nominal.x + actual.y * nominal.y + actual.z * nominal.z) /
          (speed * nominalSpeed);
        release = {
          tick: arrow.releasedTick,
          speed,
          deviation: Math.acos(Math.max(-1, Math.min(1, cosine))),
          dispersionScale: weatherDispersionScale(observation.environment!),
        };
      }
      if (arrivalTick && release) break;
    }
    return {
      arrivalTick,
      arrivalStamina,
      initialFarTarget,
      nearTarget: settledObservation?.enemyContacts.find(
        ({ entityId }) => entityId === WINTER_NEAR_TARGET_ID,
      ),
      farTarget: settledObservation?.enemyContacts.find(
        ({ entityId }) => entityId === WINTER_FAR_TARGET_ID,
      ),
      environment: settledObservation?.environment,
      release,
    };
  } finally {
    session.dispose();
  }
}

beforeAll(async () => initializeRapier());

describe('L09 Winter Meadow integration', () => {
  it('isolates settled footing from snowfall sight and first-arrow dispersion', () => {
    const dry = measure('dry');
    const settled = measure('snow');
    const falling = measure('falling');
    expect(dry.arrivalTick).toBeGreaterThan(0);
    expect(settled.arrivalTick).toBeGreaterThan(dry.arrivalTick);
    expect(settled.arrivalStamina).toBeLessThan(dry.arrivalStamina);
    expect(falling.arrivalTick).toBe(settled.arrivalTick);
    expect(falling.arrivalStamina).toBe(settled.arrivalStamina);
    expect(settled.initialFarTarget?.visibility).toBe('visible');
    expect(falling.initialFarTarget?.visibility).toBe('visible');
    expect(settled.farTarget?.visibility).toBe('visible');
    expect(falling.farTarget).toMatchObject({ visibility: 'last-seen' });
    expect(falling.farTarget!.observedTick).toBeLessThan(WINTER_SNOWFALL_TICK);
    expect(falling.nearTarget?.visibility).toBe('visible');
    expect(falling.environment?.snowDepthMillimeters).toBeGreaterThan(20);
    expect(falling.environment?.ambientSightRangeMeters).toBeCloseTo(24.12);
    expect(dry.release?.tick).toBeGreaterThan(WINTER_SNOWFALL_TICK);
    expect(dry.release).toEqual(settled.release);
    expect(falling.release?.tick).toBe(settled.release?.tick);
    expect(falling.release!.speed).toBeCloseTo(settled.release!.speed, 10);
    expect(falling.release!.deviation).toBeGreaterThan(settled.release!.deviation);
    expect(falling.release!.deviation / settled.release!.deviation).toBeCloseTo(
      falling.release!.dispersionScale,
      2,
    );
  });

  it('keeps snowfall equal at equal ticks and freezes it during pause and after battle end', () => {
    const sample = (rate: 1 | 4) => {
      const { session } = open('falling');
      const clock = new FixedTickScheduler(0, rate);
      let now = 0;
      try {
        while (session.tick < 240) {
          now += 10;
          session.advanceTicks(clock.pulse(now).steps);
        }
        const running = session.observe('reed').environment;
        clock.setRate(0, now);
        for (let index = 0; index < 60; index += 1) {
          now += 20;
          session.advanceTicks(clock.pulse(now).steps);
        }
        expect(session.tick).toBe(240);
        expect(session.observe('reed').environment).toEqual(running);
        session.advanceTicks(3_000, true);
        const finished = session.observe('reed');
        expect(finished.battleOutcome?.status).toBe('draw');
        session.advanceTicks(100);
        expect(session.observe('reed').environment).toEqual(finished.environment);
        return running;
      } finally {
        session.dispose();
      }
    };
    expect(sample(1)).toEqual(sample(4));
  });
});
