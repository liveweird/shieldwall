import { beforeAll, describe, expect, it } from 'vitest';
import {
  parseFactionObservation,
  parseWorkerResponse,
  type CommandOrder,
  type EnvironmentForcing,
  type VelocityMetersPerSecond,
  type WorkerRequestPayload,
  type WorkerResponse,
} from '../../packages/contracts/src/index.js';
import { createAiCommanderState, decideAi } from '../../packages/simulation/src/ai.js';
import { lowArcVelocity } from '../../packages/simulation/src/ballistics.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { RANGED_PROFILE } from '../../packages/simulation/src/rangedProfiles.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { TERRAIN_TRAFFIC_RULESET_ID } from '../../packages/simulation/src/rulesets.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import {
  createWeatherDefinition,
  createWeatherScenario,
} from '../../packages/simulation/src/weatherScenario.js';
import { WorkerSession } from '../../packages/simulation/src/workerSession.js';

const battleId = 'weather-test';
const daylight = createWeatherDefinition('daylight').keyframes[0].forcing;
const rain = { ...daylight, rainMillimetersPerHour: 35, relativeHumidityFraction: 1 };

beforeAll(async () => initializeRapier());

function battle(scenario = createWeatherScenario()) {
  return new BattleSession(battleId, scenario, createRapierSpatialQueries);
}

function command(order: CommandOrder, commandId = order.kind) {
  return {
    schemaVersion: 1 as const,
    battleId,
    commandId,
    issuerFactionId: 'reed',
    groupId: 'reed-archers',
    groupRevision: 1,
    order,
  };
}

function march(wetness: number) {
  const scenario = createWeatherScenario('daylight');
  scenario.environment!.initialWetnessFraction = wetness;
  scenario.environment!.keyframes[0].forcing.relativeHumidityFraction = 1;
  const session = battle(scenario);
  try {
    const destinationMeters = { x: 0, z: 18 };
    expect(session.submit('reed', command({ kind: 'move', destinationMeters })).status).toBe(
      'accepted',
    );
    for (let tick = 0; tick < 600; tick++) {
      session.advanceTicks(1);
      const observation = session.observe('reed');
      if (observation.ownGroups[0].movement?.status === 'arrived') {
        expect(observation.ownEntities.every(({ positionMeters }) => positionMeters.z === 18)).toBe(
          true,
        );
        return { tick: observation.tick, stamina: observation.ownEntities[0].condition!.stamina };
      }
    }
    throw new Error('Warriors did not finish their exposed-ground route.');
  } finally {
    session.dispose();
  }
}

function deviation(a: VelocityMetersPerSecond, b: VelocityMetersPerSecond) {
  const normalizedDot =
    (a.x * b.x + a.y * b.y + a.z * b.z) / (Math.hypot(a.x, a.y, a.z) * Math.hypot(b.x, b.y, b.z));
  return Math.acos(Math.max(-1, Math.min(1, normalizedDot)));
}

function firstArrow(forcing: EnvironmentForcing, seed: number) {
  const scenario = createWeatherScenario('daylight');
  scenario.seed = seed;
  scenario.environment!.keyframes[0].forcing = forcing;
  const archer = scenario.entities.find(({ factionId }) => factionId === 'reed')!;
  const target = scenario.entities.find(({ factionId }) => factionId === 'hill')!;
  archer.positionMeters.x = 0;
  target.positionMeters.x = 0;
  scenario.entities = [archer, target];
  scenario.groups = [
    { groupId: 'reed-archers', factionId: 'reed', memberIds: [archer.entityId] },
    { groupId: 'hill-targets', factionId: 'hill', memberIds: [target.entityId] },
  ];
  const session = battle(scenario);
  try {
    session.submit('reed', command({ kind: 'shoot' }));
    for (let timer = 0; timer < 170; timer++) {
      session.advanceTicks(1);
      const observation = session.observe('reed');
      const projectile = observation.projectiles?.[0];
      if (!projectile) continue;
      const aim = { ...target.positionMeters, y: target.positionMeters.y + 1.18 };
      const ideal = lowArcVelocity(
        projectile.positionMeters,
        aim,
        RANGED_PROFILE.launchSpeedMetersPerSecond,
      )!;
      return {
        projectile,
        tick: observation.tick,
        deviation: deviation(projectile.velocityMetersPerSecond, ideal),
      };
    }
    throw new Error('No arrow release in the matched shooting fixture.');
  } finally {
    session.dispose();
  }
}

describe('S19 weather through authoritative battles', () => {
  it('validates versioned timelines and publishes a detached observation', () => {
    const source = createWeatherScenario();
    const missing = { ...source, environment: undefined };
    const legacy = { ...source, rulesetId: TERRAIN_TRAFFIC_RULESET_ID };
    expect(() => battle(missing)).toThrow();
    expect(() => battle(legacy)).toThrow();
    for (const ticks of [[1], [0, 0], [0, 20, 19], [0, 3601]]) {
      const malformed = structuredClone(source);
      malformed.environment!.keyframes = ticks.map((tick) => ({ tick, forcing: daylight }));
      expect(() => battle(malformed)).toThrow();
    }
    const session = battle(source);
    try {
      const observation = session.observe('reed');
      expect(parseFactionObservation(observation)).toEqual(observation);
      expect(observation.environment).toEqual(session.observe('hill').environment);
      observation.environment!.forcing.illuminanceLux = 0;
      expect(session.observe('reed').environment!.forcing.illuminanceLux).toBe(24_000);
    } finally {
      session.dispose();
    }
  });

  it('loses stationary visible contacts in fog and reacquires them as it lifts', () => {
    const session = battle();
    try {
      const open = session.observe('reed');
      expect(open.enemyContacts.every(({ visibility }) => visibility === 'visible')).toBe(true);
      expect(open.enemyContacts).toHaveLength(6);
      session.advanceTicks(72);
      const fog = session.observe('reed');
      expect(fog.environment!.forcing.rainMillimetersPerHour).toBe(32);
      expect(fog.environment!.ambientSightRangeMeters).toBeCloseTo(12.73, 8);
      expect(fog.enemyContacts).toHaveLength(6);
      expect(
        fog.enemyContacts.every(
          ({ visibility, observedTick }) => visibility === 'last-seen' && observedTick < fog.tick,
        ),
      ).toBe(true);
      expect(fog.ownEntities.map(({ positionMeters }) => positionMeters)).toEqual(
        open.ownEntities.map(({ positionMeters }) => positionMeters),
      );
      expect(
        new Set(fog.enemyContacts.map(({ observedTick }) => observedTick)).size,
      ).toBeLessThanOrEqual(2);
      session.advanceTicks(588);
      const clearing = session.observe('reed');
      expect(clearing.tick).toBe(660);
      expect(
        clearing.enemyContacts.every(
          ({ visibility, observedTick }) => visibility === 'visible' && observedTick === 660,
        ),
      ).toBe(true);
      expect(clearing.environment!.groundWetnessFraction).toBeGreaterThan(
        open.environment!.groundWetnessFraction,
      );
    } finally {
      session.dispose();
    }
  });

  it('limits personal and faction sight on a clear moonlit night', () => {
    const scenario = createWeatherScenario('night');
    const session = battle(scenario);
    try {
      expect(session.observe('reed').enemyContacts).toEqual([]);
      session.submit('reed', command({ kind: 'shoot' }));
      session.advanceTicks(160);
      expect(session.observe('reed').rangedEvents).toEqual([]);
      expect(
        session
          .observe('reed')
          .ownEntities.every((entity) => entity.ammunition?.arrowsRemaining === 3),
      ).toBe(true);
    } finally {
      session.dispose();
    }
  });

  it('gives the CPU identical decisions when the moonlit observer has identical knowledge', () => {
    const first = createWeatherScenario('night');
    const second = structuredClone(first);
    for (const entity of second.entities)
      if (entity.factionId === 'hill') entity.positionMeters.z -= 5;
    const left = battle(first);
    const right = battle(second);
    try {
      left.advanceTicks(1);
      right.advanceTicks(1);
      const observedLeft = left.observe('reed');
      const observedRight = right.observe('reed');
      expect(observedLeft.enemyContacts).toEqual([]);
      expect(observedLeft).toEqual(observedRight);
      const state = createAiCommanderState();
      const decision = decideAi(observedLeft, state, []);
      expect(decision).toEqual(decideAi(observedRight, state, []));
      expect(
        decision.commands.every(({ order }) => order.kind !== 'engage' && order.kind !== 'shoot'),
      ).toBe(true);
    } finally {
      left.dispose();
      right.dispose();
    }
  });

  it('keeps a scout sighting separate from an archer’s weather-limited targeting', () => {
    const scenario = createWeatherScenario('night');
    const archer = scenario.entities.find(({ factionId }) => factionId === 'reed')!;
    const target = scenario.entities.find(({ factionId }) => factionId === 'hill')!;
    archer.positionMeters.x = 0;
    target.positionMeters = { x: 0, y: 0, z: -7 };
    const scout = {
      ...target,
      entityId: 'reed-scout',
      factionId: 'reed',
      positionMeters: { x: -3, y: 0, z: 0 },
      facingRadians: Math.PI,
    };
    scenario.entities = [archer, scout, target];
    scenario.groups = [
      { groupId: 'reed-archers', factionId: 'reed', memberIds: [archer.entityId] },
      { groupId: 'reed-scout', factionId: 'reed', memberIds: [scout.entityId] },
      { groupId: 'hill-targets', factionId: 'hill', memberIds: [target.entityId] },
    ];
    const session = battle(scenario);
    try {
      expect(session.observe('reed').enemyContacts).toMatchObject([
        { entityId: target.entityId, visibility: 'visible' },
      ]);
      session.submit('reed', command({ kind: 'shoot' }));
      session.advanceTicks(180);
      const observed = session.observe('reed');
      expect(observed.enemyContacts[0].visibility).toBe('visible');
      expect(observed.rangedEvents).toEqual([]);
      expect(observed.ownEntities[0].ammunition?.arrowsRemaining).toBe(3);
    } finally {
      session.dispose();
    }
  });

  it('projects a moonlit release only for observers that can see the arrow or its shooter', () => {
    const scenario = createWeatherScenario('night');
    const reedArcher = scenario.entities.find(({ factionId }) => factionId === 'reed')!;
    const defender = scenario.entities.find(({ factionId }) => factionId === 'hill')!;
    reedArcher.positionMeters = { x: 0, y: 0, z: 6 };
    const reedShield = {
      ...defender,
      entityId: 'reed-shield',
      factionId: 'reed',
      positionMeters: { x: 0, y: 0, z: 0 },
      facingRadians: 0,
    };
    const hillArcher = {
      ...structuredClone(reedArcher),
      entityId: 'hill-archer',
      factionId: 'hill',
      positionMeters: { x: 0, y: 0, z: -10 },
      facingRadians: 0,
    };
    scenario.entities = [reedArcher, reedShield, hillArcher];
    scenario.groups = [
      { groupId: 'reed-archers', factionId: 'reed', memberIds: [reedArcher.entityId] },
      { groupId: 'reed-shield', factionId: 'reed', memberIds: [reedShield.entityId] },
      {
        groupId: 'hill-archers',
        factionId: 'hill',
        memberIds: [hillArcher.entityId],
        initialOrder: { kind: 'shoot' },
      },
    ];
    const session = battle(scenario);
    try {
      for (let ticks = 0; ticks < 130; ticks++) {
        session.advanceTicks(1);
        if (session.observe('hill').rangedEvents?.some(({ kind }) => kind === 'release')) break;
      }
      const hill = session.observe('hill');
      expect(hill.rangedEvents?.some(({ kind }) => kind === 'release')).toBe(true);
      expect(hill.projectiles).toHaveLength(1);
      const reed = session.observe('reed');
      expect(reed.enemyContacts).toEqual([]);
      expect(reed.rangedEvents).toEqual([]);
      expect(reed.projectiles).toEqual([]);
    } finally {
      session.dispose();
    }
  });

  it('takes longer and expends more stamina over the same exposed ground when wet', () => {
    const dry = march(0);
    const wet = march(0.9);
    expect(wet.tick).toBeGreaterThan(dry.tick);
    expect(wet.stamina).toBeLessThan(dry.stamina);
  });

  it('widens the same seeded release in rain without altering its timing or launch speed', () => {
    for (const seed of [6, 43, 101, 130_190]) {
      const dry = firstArrow(daylight, seed);
      const wet = firstArrow(rain, seed);
      expect(wet.tick).toBe(dry.tick);
      expect(wet.projectile.positionMeters).toEqual(dry.projectile.positionMeters);
      expect(wet.deviation / dry.deviation).toBeCloseTo(1.35, 2);
      const speed = ({ x, y, z }: VelocityMetersPerSecond) => Math.hypot(x, y, z);
      expect(speed(wet.projectile.velocityMetersPerSecond)).toBeCloseTo(
        speed(dry.projectile.velocityMetersPerSecond),
        9,
      );
    }
  });

  it('holds the last live conditions after the battle resolves', () => {
    const scenario = createWeatherScenario();
    scenario.skirmish!.timeLimitTicks = 120;
    scenario.skirmish!.breakGraceTicks = 120;
    scenario.environment!.keyframes = scenario.environment!.keyframes.slice(0, 2);
    const session = battle(scenario);
    try {
      session.advanceTicks(120);
      const resolved = session.observe('reed');
      expect(resolved.battleOutcome).toMatchObject({ status: 'draw', resolvedTick: 120 });
      session.advanceTicks(80);
      expect(session.observe('reed').environment).toEqual(resolved.environment);
    } finally {
      session.dispose();
    }
  });

  it.each([1, 2, 4] as const)(
    'matches a headless front through active pause and %i× Worker scheduling',
    (rate) => {
      const scenario = createWeatherScenario();
      const session = battle(scenario);
      const responses: WorkerResponse[] = [];
      const worker = new WorkerSession(
        (value) => responses.push(parseWorkerResponse(value)),
        createRapierSpatialQueries,
      );
      let sequence = 0;
      function send(payload: WorkerRequestPayload, now = 0) {
        const requestId = `weather-${++sequence}`;
        worker.receive({ schemaVersion: 1, requestId, messageKind: 'request', payload }, now);
        return responses.find((message) => message.requestId === requestId)?.payload;
      }
      try {
        const order = command({ kind: 'move', destinationMeters: { x: 0, z: 18 } });
        const initial = session.observe('reed');
        session.submit('reed', order);
        session.advanceTicks(130);
        send({ kind: 'initialize', battleId, scenario, playerFactionId: 'reed', initialRate: 0 });
        send({ kind: 'submit-command', command: order });
        worker.pulse(150);
        expect(send({ kind: 'observe' }, 150)).toMatchObject({ observation: initial });
        send({ kind: 'set-rate', rate }, 150);
        let now = 150;
        let tick = 0;
        while (tick < 130 && now < 4_700) {
          now += 5;
          worker.pulse(now);
          const frame = responses.at(-1)?.payload;
          if (frame?.kind === 'frame') tick = frame.observation.tick;
        }
        expect(tick).toBe(130);
        expect(send({ kind: 'observe' }, now)).toMatchObject({
          observation: session.observe('reed'),
        });
        if (rate === 1) {
          const trace = session.exportTrace();
          const replayed = replayTrace(trace, createRapierSpatialQueries);
          try {
            expect(replayed.exportTrace()).toEqual(trace);
          } finally {
            replayed.dispose();
          }
        }
      } finally {
        session.dispose();
        worker.dispose();
      }
    },
  );
});
