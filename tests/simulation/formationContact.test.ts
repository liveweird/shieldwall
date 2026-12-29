import { beforeAll, describe, expect, it } from 'vitest';
import type { GroundPointMeters, LivingEntity } from '../../packages/contracts/src/index.js';
import {
  FORMATION_CONTACT_MAXIMUM_OFFSET_METERS,
  planFormationRelief,
  type FormationRelief,
} from '../../packages/simulation/src/formationContact.js';
import {
  FORMATION_CONTACT_GROUP_ID,
  FORMATION_RELIEF_FRONT_ID,
  FORMATION_RELIEF_RESERVE_ID,
} from '../../packages/simulation/src/formationContactScenario.js';
import { formationContactRun } from '../../packages/simulation/src/headless.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import {
  CHARACTER_RADIUS_METERS,
  distanceSquared,
  segmentsWithinDistance,
  type Segment,
} from '../../packages/simulation/src/spatial.js';

beforeAll(initializeRapier);

function positions(session: BattleSession): LivingEntity[] {
  return ['reed', 'hill'].flatMap((factionId) => session.observe(factionId).ownEntities);
}

function reliefAnchors(session: BattleSession) {
  const internal = session as unknown as {
    formationContactAnchors: Map<
      string,
      {
        relief?: FormationRelief;
        positions: Map<string, GroundPointMeters>;
      }
    >;
  };
  return internal.formationContactAnchors.get(FORMATION_CONTACT_GROUP_ID);
}

function reliefPair(session: BattleSession) {
  const observation = session.observe('reed');
  return [FORMATION_RELIEF_FRONT_ID, FORMATION_RELIEF_RESERVE_ID].map((id) =>
    observation.ownEntities.find(({ entityId }) => entityId === id)!,
  );
}

describe('relief path preflight', () => {
  function pair() {
    const scenario = formationContactRun('relief').scenario;
    const front = scenario.entities.find(({ entityId }) => entityId === FORMATION_RELIEF_FRONT_ID)!;
    const reserve = scenario.entities.find(
      ({ entityId }) => entityId === FORMATION_RELIEF_RESERVE_ID,
    )!;
    const formation = scenario.groups.find(
      ({ groupId }) => groupId === FORMATION_CONTACT_GROUP_ID,
    )!.initialFormation!;
    return { front, reserve, formation };
  }

  it('rejects a bypass that crosses the stationary partner and tries the other side', () => {
    const { front, reserve, formation } = pair();
    front.positionMeters = { x: 0.6, y: 0, z: -0.35 };
    reserve.positionMeters = { x: 0, y: 0, z: -0.68 };
    const plan = planFormationRelief(
      1,
      formation,
      [front, reserve],
      new Map([
        [front.entityId, { x: 0, z: 0 }],
        [reserve.entityId, { x: 0, z: -0.68 }],
      ]),
      () => true,
      () => true,
    );
    expect(plan?.steps[0].destination).toEqual({ x: 0.76, z: 0 });
  });

  it.each([false, true])(
    'tries reserve candidates from the nearest rank, with blocked nearest %s',
    (blocked) => {
      const { front, reserve, formation } = pair();
      front.positionMeters = { x: 0, y: 0, z: 0 };
      reserve.positionMeters = { x: blocked ? 0.7 : 0, y: 0, z: -0.7 };
      const further = {
        ...reserve,
        entityId: 'rear-reserve',
        positionMeters: { x: 0, y: 0, z: -1.55 },
      };
      const members = [front, further, reserve];
      const thirdPartiesClear = (sweeps: readonly Segment[], participants: ReadonlySet<string>) =>
        sweeps.every((sweep) =>
          members.every(
            ({ entityId, positionMeters }) =>
              participants.has(entityId) ||
              !segmentsWithinDistance(
                sweep,
                { from: positionMeters, to: positionMeters },
                CHARACTER_RADIUS_METERS * 2,
              ),
          ),
        );
      const attemptedReserves: string[] = [];
      const plan = planFormationRelief(
        1,
        formation,
        members,
        new Map([
          [front.entityId, { x: 0, z: 0 }],
          [reserve.entityId, { x: 0, z: -0.7 }],
          [further.entityId, { x: 0, z: -1.55 }],
        ]),
        () => true,
        (sweeps, participants) => {
          attemptedReserves.push(
            participants.has(reserve.entityId) ? reserve.entityId : further.entityId,
          );
          return (
            !(blocked && participants.has(reserve.entityId)) &&
            thirdPartiesClear(sweeps, participants)
          );
        },
      );
      expect(attemptedReserves[0]).toBe(reserve.entityId);
      expect(plan?.reserveId).toBe(blocked ? further.entityId : reserve.entityId);
    },
  );
});

describe('L13 formation contact', () => {
  it.each(['open', 'posts'] as const)(
    'keeps bounded, individual steps on the %s frontage and replays them',
    (layout) => {
      const drill = formationContactRun(layout);
      const session = new BattleSession(drill.battleId, drill.scenario, createRapierSpatialQueries);
      const initial = new Map(
        drill.scenario.entities.map((entity) => [entity.entityId, entity.positionMeters]),
      );
      try {
        session.submit('reed', drill.commands![0].command);
        const distanceByWarrior = new Map<string, number>();
        for (let tick = 0; tick < 30; tick++) {
          session.advanceTicks(1);
          const current = positions(session);
          for (const [index, entity] of current.entries()) {
            for (const other of current.slice(index + 1)) {
              expect(
                distanceSquared(entity.positionMeters, other.positionMeters),
              ).toBeGreaterThanOrEqual((CHARACTER_RADIUS_METERS * 2) ** 2 - 1e-8);
            }
            const distance = Math.sqrt(
              distanceSquared(entity.positionMeters, initial.get(entity.entityId)!),
            );
            expect(distance).toBeLessThanOrEqual(FORMATION_CONTACT_MAXIMUM_OFFSET_METERS + 1e-8);
            distanceByWarrior.set(entity.entityId, distance);
          }
        }
        const distances = [...distanceByWarrior.values()];
        expect(Math.max(...distances)).toBeGreaterThan(0.1);
        expect(new Set(distances.map((distance) => distance.toFixed(2))).size).toBeGreaterThan(4);
        const trace = session.exportTrace();
        const replay = replayTrace(trace, createRapierSpatialQueries);
        try {
          expect(replay.exportTrace()).toEqual(trace);
        } finally {
          replay.dispose();
        }
      } finally {
        session.dispose();
      }
    },
  );

  it('leaves the standing frontage fixed in the control and after a Hold', () => {
    const control = formationContactRun('open', false);
    const trial = formationContactRun('open');
    const fixed = new BattleSession(control.battleId, control.scenario, createRapierSpatialQueries);
    const active = new BattleSession(trial.battleId, trial.scenario, createRapierSpatialQueries);
    const reedPositions = (session: BattleSession) =>
      session.observe('reed').ownEntities.map(({ positionMeters }) => positionMeters);
    try {
      const initial = reedPositions(fixed);
      fixed.submit('reed', control.commands![0].command);
      active.submit('reed', trial.commands![0].command);
      fixed.advanceTicks(12);
      active.advanceTicks(12);
      expect(reedPositions(fixed)).toEqual(initial);
      const stopped = reedPositions(active);
      expect(stopped).not.toEqual(initial);
      expect(
        active.submit('reed', {
          ...trial.commands![0].command,
          commandId: 'hold-the-frontage',
          order: { kind: 'hold' },
        }),
      ).toMatchObject({ status: 'accepted' });
      active.advanceTicks(8);
      expect(reedPositions(active)).toEqual(stopped);
    } finally {
      fixed.dispose();
      active.dispose();
    }
  });

  it('rotates a pressured wounded flank only after the physical exchange completes', () => {
    const drill = formationContactRun('relief');
    const session = new BattleSession(drill.battleId, drill.scenario, createRapierSpatialQueries);
    try {
      session.submit('reed', drill.commands![0].command);
      const originalAnchors = reliefPair(session).map(({ positionMeters }) => positionMeters);
      let started = false;
      let completed = false;
      let maxOutward = 0;
      for (let tick = 1; tick <= 240; tick++) {
        session.advanceTicks(1);
        const state = reliefAnchors(session);
        const pair = reliefPair(session);
        maxOutward = Math.max(maxOutward, originalAnchors[0].x - pair[0].positionMeters.x);
        expect(
          distanceSquared(pair[0].positionMeters, pair[1].positionMeters),
        ).toBeGreaterThanOrEqual((2 * CHARACTER_RADIUS_METERS) ** 2 - 1e-8);
        if (state?.relief) {
          started = true;
          expect(state.positions.get(FORMATION_RELIEF_FRONT_ID)).toMatchObject(originalAnchors[0]);
          expect(state.positions.get(FORMATION_RELIEF_RESERVE_ID)).toMatchObject(
            originalAnchors[1],
          );
          expect(pair.every(({ meleeState }) => meleeState?.phase !== 'wind-up')).toBe(true);
        } else if (started) {
          expect(state?.positions.get(FORMATION_RELIEF_FRONT_ID)).toMatchObject(originalAnchors[1]);
          expect(state?.positions.get(FORMATION_RELIEF_RESERVE_ID)).toMatchObject(
            originalAnchors[0],
          );
          expect(pair[0].positionMeters).toMatchObject(originalAnchors[1]);
          expect(pair[1].positionMeters).toMatchObject(originalAnchors[0]);
          completed = true;
          break;
        }
      }
      expect(maxOutward).toBeCloseTo(0.76, 8);
      expect(completed).toBe(true);
      const trace = session.exportTrace();
      const replay = replayTrace(trace, createRapierSpatialQueries);
      try {
        expect(replay.exportTrace()).toEqual(trace);
      } finally {
        replay.dispose();
      }
    } finally {
      session.dispose();
    }
  });

  it('does not rotate when the outside is blocked and the adjacent file occupies the inside', () => {
    const drill = formationContactRun('relief-blocked');
    const session = new BattleSession(drill.battleId, drill.scenario, createRapierSpatialQueries);
    try {
      const original = reliefPair(session).map(({ positionMeters }) => positionMeters);
      session.submit('reed', drill.commands![0].command);
      for (let tick = 1; tick <= 120; tick++) {
        session.advanceTicks(1);
        expect(reliefAnchors(session)?.relief).toBeUndefined();
      }
      expect(reliefPair(session)[1].positionMeters).toEqual(original[1]);
      expect(reliefAnchors(session)?.positions.get(FORMATION_RELIEF_FRONT_ID)).toEqual(original[0]);
    } finally {
      session.dispose();
    }
  });

  it('stops a partial rotation on Hold and keeps the positions actually occupied', () => {
    const drill = formationContactRun('relief', true, true);
    const session = new BattleSession(drill.battleId, drill.scenario, createRapierSpatialQueries);
    const [engage, hold] = drill.commands!;
    try {
      session.submit('reed', engage.command);
      session.advanceTicks(hold.receivedTick);
      expect(reliefAnchors(session)?.relief).toBeDefined();
      const occupied = reliefPair(session).map(({ positionMeters }) => positionMeters);
      session.submit('reed', hold.command);
      session.advanceTicks(60);
      expect(reliefAnchors(session)).toBeUndefined();
      expect(reliefPair(session).map(({ positionMeters }) => positionMeters)).toEqual(occupied);
    } finally {
      session.dispose();
    }
  });

  it('transfers a partial rotation to ordinary movement without a formation snap', () => {
    const drill = formationContactRun('relief', true, true);
    const session = new BattleSession(drill.battleId, drill.scenario, createRapierSpatialQueries);
    const [engage, interrupt] = drill.commands!;
    try {
      session.submit('reed', engage.command);
      session.advanceTicks(interrupt.receivedTick);
      const occupied = reliefPair(session).map(({ positionMeters }) => positionMeters);
      expect(reliefAnchors(session)?.relief).toBeDefined();
      expect(
        session.submit('reed', {
          ...interrupt.command,
          commandId: 'leave-the-frontage',
          order: { kind: 'move', destinationMeters: { x: 0, z: -3 } },
        }),
      ).toMatchObject({ status: 'accepted' });
      const outcomes = session.advanceTicks(1);
      expect(outcomes[0]).toMatchObject({ commandId: 'leave-the-frontage', status: 'executed' });
      expect(reliefAnchors(session)).toBeUndefined();
      for (const [index, actor] of reliefPair(session).entries()) {
        expect(distanceSquared(actor.positionMeters, occupied[index])).toBeLessThan(0.1 ** 2);
      }
    } finally {
      session.dispose();
    }
  });

  it.each(['rout', 'incapacitation'])('aborts and rebases the exchange on %s', (loss) => {
    const drill = formationContactRun('relief');
    const session = new BattleSession(drill.battleId, drill.scenario, createRapierSpatialQueries);
    try {
      session.submit('reed', drill.commands![0].command);
      session.advanceTicks(20);
      const occupied = reliefPair(session)[0].positionMeters;
      const state = reliefAnchors(session)!;
      expect(state.relief).toBeDefined();
      const { entityById } = session as unknown as { entityById: Map<string, LivingEntity> };
      const reserve = entityById.get(FORMATION_RELIEF_RESERVE_ID)!;
      if (loss === 'rout') reserve.moraleState!.status = 'routing';
      else reserve.condition!.incapacitated = true;
      session.advanceTicks(1);
      expect(state.relief).toBeUndefined();
      expect(state.positions.get(FORMATION_RELIEF_FRONT_ID)).toMatchObject(occupied);
    } finally {
      session.dispose();
    }
  });

  it('rebases an expired rotation on its unfinished physical positions', () => {
    const drill = formationContactRun('relief');
    const session = new BattleSession(drill.battleId, drill.scenario, createRapierSpatialQueries);
    try {
      session.submit('reed', drill.commands![0].command);
      session.advanceTicks(20);
      const occupied = reliefPair(session).map(({ positionMeters }) => positionMeters);
      const state = reliefAnchors(session)!;
      expect(state.relief).toBeDefined();
      state.relief!.deadlineTick = 21;
      session.advanceTicks(1);
      expect(state.relief).toBeUndefined();
      expect(state.positions.get(FORMATION_RELIEF_FRONT_ID)).toMatchObject(occupied[0]);
      expect(state.positions.get(FORMATION_RELIEF_RESERVE_ID)).toMatchObject(occupied[1]);
    } finally {
      session.dispose();
    }
  });
});
