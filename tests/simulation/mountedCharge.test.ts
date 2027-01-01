import { beforeAll, describe, expect, it } from 'vitest';

import {
  parseFactionObservation,
  parseReplayTrace,
  parseScenario,
  parseWorkerResponse,
  type FactionObservation,
  type WorkerRequestPayload,
} from '../../packages/contracts/src/index.js';
import { mountedChargeRun, runHeadless } from '../../packages/simulation/src/headless.js';
import type { MountedChargeLoad } from '../../packages/simulation/src/mountedChargeScenario.js';
import {
  MOUNTED_HORSE_ID,
  MOUNTED_RIDER_ID,
} from '../../packages/simulation/src/mountedScenario.js';
import { ObservationProjection } from '../../packages/simulation/src/observationProjection.js';
import { createVisualFrame } from '../../packages/simulation/src/perception.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { MOUNTED_COMBAT_RULESET_ID } from '../../packages/simulation/src/rulesets.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { WorkerSession } from '../../packages/simulation/src/workerSession.js';

beforeAll(initializeRapier);

function reedImpact(observation: FactionObservation) {
  return observation.meleeEvents?.find(({ attackerId }) => attackerId === MOUNTED_RIDER_ID);
}

function collect(...args: Parameters<typeof mountedChargeRun>) {
  const trace = parseReplayTrace(
    runHeadless(mountedChargeRun(...args), createRapierSpatialQueries),
  );
  const reed = trace.finalObservations!.find(({ factionId }) => factionId === 'reed')!;
  const hill = trace.finalObservations!.find(({ factionId }) => factionId === 'hill')!;
  return { trace, reed, hill, impact: reedImpact(reed) };
}

function brakeAtMatchedSpeed(load: MountedChargeLoad) {
  const input = mountedChargeRun('open', load);
  const session = new BattleSession(input.battleId, input.scenario, createRapierSpatialQueries);
  const observeHorse = () =>
    session.observe('reed').animalContacts!.find(({ entityId }) => entityId === MOUNTED_HORSE_ID)!;
  try {
    for (const { receivedTick, boundFactionId, command } of input.commands!) {
      session.advanceTicks(receivedTick - session.tick);
      expect(session.submit(boundFactionId, command).status).toBe('accepted');
    }
    while (session.tick < 150 && observeHorse().speedMetersPerSecond < 3.2) {
      session.advanceTicks(1);
    }
    const start = observeHorse();
    expect(start.speedMetersPerSecond).toBeGreaterThanOrEqual(3.2);
    const charge = input.commands![1].command;
    expect(
      session.submit('reed', {
        ...charge,
        commandId: 'brake-at-matched-speed',
        order: { kind: 'hold' },
      }).status,
    ).toBe('accepted');
    while (session.tick < 240 && observeHorse().speedMetersPerSecond > 0) {
      session.advanceTicks(1);
    }
    const stop = observeHorse();
    expect(stop.speedMetersPerSecond).toBe(0);
    expect(reedImpact(session.observe('reed'))).toBeUndefined();
    return {
      start,
      stop,
      brakingMeters: start.positionMeters.z - stop.positionMeters.z,
    };
  } finally {
    session.dispose();
  }
}

describe('L13g mounted charge', () => {
  it('charges the observed enemy with the same mounted impact mechanics', () => {
    const input = mountedChargeRun('open', 'standard');
    input.commands![1].command.order = { kind: 'charge', targetEntityId: 'hill-foot-1' };
    const trace = parseReplayTrace(runHeadless(input, createRapierSpatialQueries));
    expect(trace.commands[1].outcome.status).toBe('executed');
    const reed = trace.finalObservations!.find(({ factionId }) => factionId === 'reed')!;
    expect(reedImpact(reed)).toMatchObject({
      targetId: 'hill-foot-1',
      result: 'hit',
      mountedCharge: { speedMetersPerSecond: expect.any(Number) },
    });
    const replay = replayTrace(trace, createRapierSpatialQueries);
    try {
      expect(replay.exportTrace()).toEqual(trace);
    } finally {
      replay.dispose();
    }
  });

  it('cancels a mounted enemy charge when fog hides the target on its execution tick', () => {
    const input = mountedChargeRun('open', 'standard');
    const [mount, charge] = input.commands!;
    const { keyframes } = input.scenario.environment!;
    const { forcing } = keyframes[0];
    keyframes.push(
      { tick: charge.receivedTick, forcing },
      {
        tick: charge.receivedTick + 1,
        forcing: { ...forcing, meteorologicalOpticalRangeMeters: 5 },
      },
    );
    const order = { kind: 'charge', targetEntityId: 'hill-foot-1' } as const;
    const battle = new BattleSession(input.battleId, input.scenario, createRapierSpatialQueries);
    try {
      expect(battle.submit(mount.boundFactionId, { ...charge.command, order })).toMatchObject({
        status: 'rejected',
        reason: 'unsupported-order',
      });
      expect(battle.submit(mount.boundFactionId, mount.command).status).toBe('accepted');
      battle.advanceTicks(charge.receivedTick);
      expect(battle.observe('reed').enemyContacts).toMatchObject([
        { entityId: 'hill-foot-1', visibility: 'visible' },
      ]);
      const command = { ...charge.command, commandId: 'charge-visible-enemy', order };
      expect(battle.submit('reed', command)).toMatchObject({
        status: 'accepted',
        executeTick: charge.receivedTick + 1,
      });
      expect(battle.advanceTicks(1)).toMatchObject([
        { commandId: command.commandId, status: 'cancelled', reason: 'target-unavailable' },
      ]);
      const reed = battle.observe('reed');
      expect(reed.enemyContacts).toMatchObject([
        { entityId: 'hill-foot-1', visibility: 'last-seen' },
      ]);
      expect(reed.ownGroups[0].activeOrder.kind).toBe('hold');
      expect(
        battle.submit('reed', { ...command, commandId: 'charge-last-seen-enemy' }),
      ).toMatchObject({
        status: 'rejected',
        reason: 'target-unavailable',
      });
    } finally {
      battle.dispose();
    }
  });

  it('measures body contact at speed, increased mass, and reduced rider control independently', () => {
    const standard = collect('open', 'standard');
    const ballast = collect('open', 'ballast');
    const strained = collect('open', 'strained');
    for (const { impact, hill } of [standard, ballast, strained]) {
      expect(impact).toMatchObject({ result: 'hit', targetId: 'hill-foot-1' });
      expect(impact?.mountedCharge).toBeDefined();
      expect(reedImpact(hill)?.mountedCharge).toBeUndefined();
    }
    const normal = standard.impact!.mountedCharge!;
    const heavy = ballast.impact!.mountedCharge!;
    const tired = strained.impact!.mountedCharge!;
    expect(heavy.speedMetersPerSecond).toBeLessThan(normal.speedMetersPerSecond);
    expect(heavy.effectiveMassKilograms - normal.effectiveMassKilograms).toBeCloseTo(38);
    expect(heavy.severityBonus).toBeGreaterThan(normal.severityBonus);
    expect(tired.effectiveMassKilograms).toBe(normal.effectiveMassKilograms);
    expect(tired.speedMetersPerSecond).toBeCloseTo(normal.speedMetersPerSecond, 3);
    expect(tired.riderWeaponControl).toBeLessThan(normal.riderWeaponControl);
    expect(tired.severityBonus).toBeLessThan(normal.severityBonus);
    for (const { trace } of [standard, ballast, strained]) {
      const replay = replayTrace(trace, createRapierSpatialQueries);
      try {
        expect(replay.exportTrace()).toEqual(trace);
      } finally {
        replay.dispose();
      }
    }
  });

  it('withholds the bonus at low-speed body contact, shield contact, or blocked approach', () => {
    const slow = collect('short', 'standard');
    expect(slow.impact?.result).toBe('hit');
    expect(slow.impact?.mountedCharge).toBeUndefined();

    const shield = collect('shield', 'standard');
    expect(shield.impact?.result).toBe('shield-block');
    expect(shield.impact?.mountedCharge).toBeUndefined();

    const blocked = collect('blocked', 'standard');
    expect(blocked.impact).toBeUndefined();
    expect(blocked.reed.animalContacts?.[0]).toMatchObject({
      positionMeters: { x: 0, z: 9 },
      speedMetersPerSecond: 0,
    });
  });

  it.each([45, 50])(
    'lands the reachable body strike when Charge is received at tick %i',
    (tick) => {
      const input = mountedChargeRun('open', 'ballast');
      input.commands![1].receivedTick = tick;
      const trace = runHeadless(input, createRapierSpatialQueries);
      const reed = trace.finalObservations!.find(({ factionId }) => factionId === 'reed')!;
      expect(reedImpact(reed)).toMatchObject({
        result: 'hit',
        tick: tick + 145,
        region: 'torso',
        mountedCharge: { speedMetersPerSecond: expect.any(Number) },
      });
      expect(reedImpact(reed)?.mountedCharge?.speedMetersPerSecond).toBeGreaterThan(4);
    },
  );

  it('still misses if the target steps clear of the committed mounted strike', () => {
    const input = mountedChargeRun('open', 'ballast');
    input.commands![1].receivedTick = 45;
    input.commands!.push({
      receivedTick: 180,
      boundFactionId: 'hill',
      command: {
        schemaVersion: 1,
        battleId: input.battleId,
        commandId: 'step-clear-of-charge',
        issuerFactionId: 'hill',
        groupId: 'hill-foot',
        groupRevision: 1,
        order: { kind: 'move', destinationMeters: { x: 5, z: -8 } },
      },
    });
    const trace = runHeadless({ ...input, finalTick: 190 }, createRapierSpatialQueries);
    const reed = trace.finalObservations!.find(({ factionId }) => factionId === 'reed')!;
    const hill = trace.finalObservations!.find(({ factionId }) => factionId === 'hill')!;
    expect(hill.ownEntities[0].positionMeters.x).toBeGreaterThan(0.35);
    expect(hill.ownEntities[0].condition?.wounds).toEqual([]);
    expect(reedImpact(reed)).toMatchObject({ result: 'miss', tick: 190 });
    expect(reedImpact(reed)?.mountedCharge).toBeUndefined();
  });

  it('makes carried load slower to accelerate and harder to brake at a matched speed', () => {
    const standard = brakeAtMatchedSpeed('standard');
    const ballast = brakeAtMatchedSpeed('ballast');
    expect(ballast.start.observedTick).toBeGreaterThan(standard.start.observedTick);
    expect(ballast.start.speedMetersPerSecond).toBeCloseTo(standard.start.speedMetersPerSecond, 1);
    expect(ballast.brakingMeters).toBeGreaterThan(standard.brakingMeters);
    expect(ballast.stop.ownHorseCondition?.staminaFraction).toBeLessThan(
      standard.stop.ownHorseCondition!.staminaFraction,
    );
  });

  it('keeps rider measurements private even when the opponent sees the contact', () => {
    const { trace, impact } = collect('open', 'standard');
    const event = impact!;
    const point = event.contactPositionMeters!;
    const entities = trace.initialScenario.entities.map((entity) => {
      const reed = entity.factionId === 'reed';
      return {
        ...entity,
        positionMeters: { x: point.x, y: 0, z: point.z + (reed ? 1 : -1) },
        facingRadians: reed ? Math.PI : 0,
      };
    });
    const frame = createVisualFrame(event.tick, entities, { blocksVision: () => false });
    expect(frame.factionSeesPoint('hill', point)).toBe(true);
    expect(frame.factionSeesEntity('hill', MOUNTED_RIDER_ID)).toBe(true);
    const projection = new ObservationProjection();
    projection.capture(event.tick, frame, entities, [event], []);
    expect(projection.observeMelee('reed')).toEqual([event]);
    const { mountedCharge, ...publicEvent } = event;
    expect(mountedCharge).toBeDefined();
    expect(projection.observeMelee('hill')).toEqual([publicEvent]);
  });

  it('constrains ballast and contact metadata to the authored rider and opted-in ruleset', () => {
    const { scenario } = mountedChargeRun('open', 'ballast');
    expect(parseScenario(scenario)).toEqual(scenario);
    expect(() => parseScenario({ ...scenario, rulesetId: MOUNTED_COMBAT_RULESET_ID })).toThrow();
    expect(
      () =>
        new BattleSession(
          'invalid-charge-load',
          {
            ...scenario,
            mountedChargeLoads: [...scenario.mountedChargeLoads!, ...scenario.mountedChargeLoads!],
          },
          createRapierSpatialQueries,
        ),
    ).toThrow();

    const { reed, impact } = collect('open', 'standard');
    expect(() =>
      parseFactionObservation({ ...reed, rulesetId: MOUNTED_COMBAT_RULESET_ID }),
    ).toThrow();
    expect(() =>
      parseFactionObservation({
        ...reed,
        meleeEvents: [{ ...impact, result: 'shield-block' }],
      }),
    ).toThrow();
  });

  it.each([1, 4] as const)('matches a %i× Worker to the same headless command ticks', (rate) => {
    const input = mountedChargeRun('open', 'ballast');
    const outcome = collect('open', 'ballast').reed.battleOutcome;
    expect(outcome).toMatchObject({ status: 'victory' });
    const finalTick = outcome?.status === 'victory' ? outcome.resolvedTick : input.finalTick;
    const expected = runHeadless(
      { ...input, finalTick },
      createRapierSpatialQueries,
    ).finalObservations!.find(({ factionId }) => factionId === 'reed')!;
    let latest: FactionObservation | undefined;
    let now = 0;
    let sequence = 0;
    const worker = new WorkerSession((message) => {
      const { payload } = parseWorkerResponse(message);
      if (payload.kind === 'error') throw new Error(payload.message);
      if (payload.kind === 'ready' || payload.kind === 'frame') latest = payload.observation;
    }, createRapierSpatialQueries);
    const send = (payload: WorkerRequestPayload) =>
      worker.receive(
        {
          schemaVersion: 1,
          messageKind: 'request',
          requestId: `mounted-charge-${++sequence}`,
          payload,
        },
        now,
      );
    const advanceTo = (tick: number) => {
      while (latest!.tick < tick && now < 10_000) worker.pulse((now += 5));
      expect(latest!.tick).toBe(tick);
    };
    try {
      send({
        kind: 'initialize',
        battleId: input.battleId,
        scenario: input.scenario,
        playerFactionId: 'reed',
        initialRate: 0,
      });
      send({ kind: 'set-rate', rate });
      for (const { receivedTick, command } of input.commands!) {
        advanceTo(receivedTick);
        send({ kind: 'submit-command', command });
      }
      advanceTo(expected.tick);
      expect(latest).toEqual(expected);
    } finally {
      worker.dispose();
    }
  });
});
