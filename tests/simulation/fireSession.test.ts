import { beforeAll, describe, expect, it } from 'vitest';
import {
  parseFactionObservation,
  parseWorkerResponse,
  type CommandOrder,
  type WorkerRequestPayload,
  type WorkerResponse,
} from '../../packages/contracts/src/index.js';
import { createAiCommanderState, decideAi } from '../../packages/simulation/src/ai.js';
import { createFireScenario } from '../../packages/simulation/src/fireScenario.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { WEATHER_RULESET_ID } from '../../packages/simulation/src/rulesets.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { WorkerSession } from '../../packages/simulation/src/workerSession.js';

const battleId = 'fire-session-test';

beforeAll(async () => initializeRapier());

function battle(scenario = createFireScenario()) {
  return new BattleSession(battleId, scenario, createRapierSpatialQueries);
}

function command(order: CommandOrder) {
  return {
    schemaVersion: 1 as const,
    battleId,
    commandId: `reed-${order.kind}`,
    issuerFactionId: 'reed',
    groupId: 'reed-archers',
    groupRevision: 1,
    order,
  };
}

describe('S19a fire integration', () => {
  it('validates authored patches and publishes only detached faction-local effects', () => {
    const scenario = createFireScenario();
    expect(() => battle({ ...scenario, fire: undefined })).toThrow();
    expect(() => battle({ ...scenario, rulesetId: WEATHER_RULESET_ID })).toThrow();
    const duplicate = structuredClone(scenario);
    duplicate.fire!.patches[1].patchId = duplicate.fire!.patches[0].patchId;
    expect(() => battle(duplicate)).toThrow(/unique/);
    const invalidTick = structuredClone(scenario);
    invalidTick.fire!.patches[0].ignitionTick = 3_601;
    expect(() => battle(invalidTick)).toThrow(/ignition/i);
    const session = battle(scenario);
    try {
      const observation = session.observe('reed');
      expect(parseFactionObservation(observation)).toEqual(observation);
      expect(observation.fireEffects?.map(({ kind }) => kind)).toEqual(['flame', 'smoke']);
      expect(JSON.stringify(observation.fireEffects)).not.toContain('reed-heap');
      const stage = observation.fireEffects![0].radiusMeters;
      observation.fireEffects![0].radiusMeters = 0;
      expect(session.observe('reed').fireEffects![0].radiusMeters).toBe(stage);
    } finally {
      session.dispose();
    }
  });

  it('burns and panics the exposed line, then retreats with its wounds and ownership retained', () => {
    const session = battle();
    try {
      session.advanceTicks(60);
      const line = session.observe('reed');
      expect(
        line.ownEntities
          .slice(0, 4)
          .every((entity) => entity.condition!.wounds.some(({ kind }) => kind === 'burn')),
      ).toBe(true);
      expect(
        line.ownEntities.slice(0, 4).every((entity) => entity.moraleState?.status === 'shaken'),
      ).toBe(true);
      session.advanceTicks(90);
      const panic = session.observe('reed');
      expect(panic.ownGroups[0]).toMatchObject({ revision: 1, movementMemberIds: [] });
      expect(
        panic.ownEntities.slice(0, 4).every((entity) => entity.moraleState?.status === 'routing'),
      ).toBe(true);
      session.advanceTicks(180);
      const withdrawn = session.observe('reed');
      expect(
        withdrawn.ownEntities.slice(0, 4).every(({ positionMeters }) => positionMeters.z > 13),
      ).toBe(true);
      expect(
        withdrawn.ownEntities
          .slice(0, 4)
          .every(
            (entity) => entity.condition!.wounds.filter(({ kind }) => kind === 'burn').length === 1,
          ),
      ).toBe(true);
      expect(
        withdrawn.ownEntities
          .slice(0, 4)
          .every((entity) => entity.condition!.bloodLossFraction === 0),
      ).toBe(true);
      expect(withdrawn.ownGroups[0].memberIds).toEqual(line.ownGroups[0].memberIds);
      expect(
        session
          .exportTrace()
          .aiDecisions?.some(
            ({ action, reason }) => action === 'withdraw' && reason === 'nearby observed fire',
          ),
      ).toBe(true);
    } finally {
      session.dispose();
    }
  });

  it('holds the wet fixture fit for combat while the same authored fuel stays damp', () => {
    const scenario = createFireScenario('wet');
    scenario.skirmish!.aiFactionIds = [];
    const session = battle(scenario);
    try {
      session.advanceTicks(540);
      const wet = session.observe('reed');
      expect(wet.environment!.forcing.rainMillimetersPerHour).toBe(48);
      expect(wet.fireEffects).toEqual([]);
      expect(
        wet.ownEntities.every((entity) =>
          entity.condition?.wounds.every(({ kind }) => kind !== 'burn'),
        ),
      ).toBe(true);
      expect(wet.ownEntities.every((entity) => entity.moraleState?.status === 'steady')).toBe(true);
    } finally {
      session.dispose();
    }
  });

  it('latches the last active fire, weather and wounds at the battle outcome', () => {
    const session = battle();
    try {
      session.advanceTicks(720);
      const resolved = session.observe('reed');
      expect(resolved.battleOutcome?.status).toBe('victory');
      expect(resolved.fireEffects?.length).toBeGreaterThan(0);
      session.advanceTicks(90);
      const later = session.observe('reed');
      expect(later.battleOutcome).toEqual(resolved.battleOutcome);
      expect(later.fireEffects).toEqual(resolved.fireEffects);
      expect(later.environment).toEqual(resolved.environment);
      expect(later.ownEntities).toEqual(resolved.ownEntities);
    } finally {
      session.dispose();
    }
  });

  it('overrides a committed group advance into observed fire', () => {
    const base = createFireScenario('wet');
    base.skirmish!.aiFactionIds = [];
    for (const entity of base.entities) {
      if (entity.ammunition) entity.ammunition.arrowsRemaining = 0;
      if (entity.factionId === 'reed') entity.condition!.morale = 0.95;
    }
    const session = battle(base);
    try {
      session.advanceTicks(1);
      const observable = session.observe('reed');
      const prior = decideAi(observable, createAiCommanderState(), []);
      const issued = prior.commands.find(
        ({ groupId, order }) => groupId === 'reed-archers' && order.kind === 'move',
      );
      if (!issued || issued.order.kind !== 'move')
        throw new Error('Expected the prior infantry advance.');
      const danger = structuredClone(observable);
      danger.tick = 2;
      const group = danger.ownGroups.find(({ groupId }) => groupId === 'reed-archers')!;
      group.activeOrder = issued.order;
      group.movement = { commandId: issued.commandId, changedTick: 1, status: 'moving' };
      danger.fireEffects = [
        {
          effectId: 'fire-effect-1',
          kind: 'flame',
          positionMeters: { x: 0, y: 0, z: 5.5 },
          radiusMeters: 3,
          heightMeters: 2,
          strengthFraction: 1,
          firstObservedTick: 2,
          observedTick: 2,
        },
      ];
      const decision = decideAi(danger, prior.state, []);
      expect(decision.decisions.find(({ groupId }) => groupId === group.groupId)).toMatchObject({
        action: 'withdraw',
        reason: 'nearby observed fire',
      });
      const escape = decision.commands.find(({ groupId }) => groupId === group.groupId)?.order;
      expect(escape?.kind).toBe('move');
      if (escape?.kind === 'move') expect(escape.destinationMeters.z).toBeGreaterThan(8);
    } finally {
      session.dispose();
    }
  });

  it('keeps hidden fuel placement outside CPU knowledge and validation', () => {
    const first = createFireScenario('wet');
    first.skirmish!.aiFactionIds = [];
    const second = structuredClone(first);
    second.fire!.patches[0].positionMeters.x = 2;
    const left = battle(first);
    const right = battle(second);
    try {
      left.advanceTicks(1);
      right.advanceTicks(1);
      const observable = left.observe('reed');
      expect(observable.fireEffects).toEqual([]);
      expect(observable).toEqual(right.observe('reed'));
      expect(decideAi(observable, createAiCommanderState(), [])).toEqual(
        decideAi(right.observe('reed'), createAiCommanderState(), []),
      );
      const move = command({ kind: 'move', destinationMeters: { x: 2, z: 5.5 } });
      expect(left.submit('reed', move).status).toBe('accepted');
      expect(right.submit('reed', move).status).toBe('accepted');
    } finally {
      left.dispose();
      right.dispose();
    }
  });

  it.each([1, 2, 4] as const)(
    'matches a paused fire drill at equal ticks through the %i× Worker',
    (rate) => {
      const scenario = createFireScenario();
      const session = battle(scenario);
      const responses: WorkerResponse[] = [];
      const worker = new WorkerSession(
        (value) => responses.push(parseWorkerResponse(value)),
        createRapierSpatialQueries,
      );
      let sequence = 0;
      function send(payload: WorkerRequestPayload, now = 0) {
        const requestId = `fire-${++sequence}`;
        worker.receive({ schemaVersion: 1, requestId, messageKind: 'request', payload }, now);
        return responses.find((message) => message.requestId === requestId)?.payload;
      }
      try {
        const withdraw = command({ kind: 'move', destinationMeters: { x: 0, z: 17 } });
        const initial = session.observe('reed');
        session.submit('reed', withdraw);
        session.advanceTicks(150);
        send({ kind: 'initialize', battleId, scenario, playerFactionId: 'reed', initialRate: 0 });
        send({ kind: 'submit-command', command: withdraw });
        worker.pulse(150);
        expect(send({ kind: 'observe' }, 150)).toMatchObject({ observation: initial });
        send({ kind: 'set-rate', rate }, 150);
        let now = 150;
        let tick = 0;
        while (tick < 150 && now < 5_300) {
          now += 5;
          worker.pulse(now);
          const frame = responses.at(-1)?.payload;
          if (frame?.kind === 'frame') tick = frame.observation.tick;
        }
        expect(tick).toBe(150);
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
