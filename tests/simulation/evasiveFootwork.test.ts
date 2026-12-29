import { beforeAll, describe, expect, it } from 'vitest';
import {
  ContractError,
  parseScenario,
  type CommandOrder,
  type PositionMeters,
} from '../../packages/contracts/src/index.js';
import { getWeaponProfile } from '../../packages/simulation/src/equipment.js';
import { EVASIVE_STEP_DISTANCE_METERS } from '../../packages/simulation/src/evasiveFootwork.js';
import {
  createEvasiveFootworkScenario,
  EVASION_ATTACKER_ID,
  EVASION_DEFENDER_ID,
  EVASION_GROUP_ID,
  type EvasionLayout,
  type EvasionLoadout,
} from '../../packages/simulation/src/evasiveFootworkScenario.js';
import { evasiveFootworkRun, runHeadless } from '../../packages/simulation/src/headless.js';
import {
  clipSegmentToLength,
  firstBodyContact,
  handPosition,
} from '../../packages/simulation/src/meleeGeometry.js';
import { meleeProfile } from '../../packages/simulation/src/meleeProfiles.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { CHARACTER_RADIUS_METERS, distanceSquared } from '../../packages/simulation/src/spatial.js';

beforeAll(initializeRapier);

function battle(layout: EvasionLayout, profile: EvasionLoadout, hold = false) {
  const scenario = createEvasiveFootworkScenario(layout, profile, hold);
  return new BattleSession(scenario.scenarioId, scenario, createRapierSpatialQueries);
}

function defender(session: BattleSession) {
  return session
    .observe('reed')
    .ownEntities.find(({ entityId }) => entityId === EVASION_DEFENDER_ID)!;
}

function firstImpact(session: BattleSession) {
  return session
    .observe('reed')
    .meleeEvents?.find(
      ({ attackerId, targetId }) =>
        attackerId === EVASION_ATTACKER_ID && targetId === EVASION_DEFENDER_ID,
    );
}

function submit(session: BattleSession, order: CommandOrder) {
  return session.submit('reed', {
    schemaVersion: 1,
    battleId: session.battleId,
    commandId: order.kind,
    issuerFactionId: 'reed',
    groupId: EVASION_GROUP_ID,
    groupRevision: 1,
    order,
  });
}

describe('L13e evasive footwork', () => {
  it.each([
    ['open', 'light', 'miss', -0.58],
    ['open', 'loaded', 'miss', -0.332],
    ['poor', 'light', 'miss', -0.437],
    ['poor', 'loaded', 'hit', -0.227],
    ['obstructed', 'light', 'hit', 0],
    ['obstructed', 'loaded', 'hit', 0],
    ['flank', 'light', 'miss', 0.58],
    ['flank', 'loaded', 'hit', 0.332],
  ] as const)(
    'matches a physical %s %s exchange and replays its exact state',
    (layout, loadout, result, x) => {
      const trace = runHeadless(evasiveFootworkRun(layout, loadout), createRapierSpatialQueries);
      const replay = replayTrace(trace, createRapierSpatialQueries);
      try {
        expect(firstImpact(replay)).toMatchObject({ tick: 11, result });
        expect(defender(replay).positionMeters.x).toBeCloseTo(x, 2);
        expect(replay.exportTrace()).toEqual(trace);
      } finally {
        replay.dispose();
      }
    },
  );

  it('physically leaves the original committed segment while Hold takes a wound', () => {
    const dodging = battle('open', 'light');
    const holding = battle('open', 'light', true);
    try {
      dodging.advanceTicks(1);
      const oldBody = defender(dodging);
      const attacker = dodging.observe('hill').ownEntities[0];
      const { meleeCombat } = dodging as unknown as {
        meleeCombat: {
          pending: ReadonlyMap<string, { aimPoint: PositionMeters; impactTick: number }>;
        };
      };
      const commitment = meleeCombat.pending.get(EVASION_ATTACKER_ID)!;
      const weapon = getWeaponProfile(attacker.equipment!.weaponProfileId)!;
      const segment = clipSegmentToLength(
        {
          from: handPosition(attacker, meleeProfile(weapon).handLateralOffsetMeters),
          to: commitment.aimPoint,
        },
        weapon.reachMeters,
      );
      expect(firstBodyContact(segment, oldBody)).toBeDefined();
      dodging.advanceTicks(5);
      expect(defender(dodging).positionMeters).toEqual(oldBody.positionMeters);
      for (let tick = dodging.tick + 1; tick <= commitment.impactTick; tick++) {
        const before = defender(dodging).positionMeters;
        dodging.advanceTicks(1);
        const after = defender(dodging);
        expect(Math.sqrt(distanceSquared(after.positionMeters, before))).toBeLessThan(0.15);
        expect(Math.abs(after.positionMeters.x)).toBeLessThanOrEqual(
          EVASIVE_STEP_DISTANCE_METERS + 1e-8,
        );
        expect(after.meleeState?.phase).toBe('ready');
      }
      holding.advanceTicks(commitment.impactTick);
      expect(firstBodyContact(segment, defender(dodging))).toBeUndefined();
      expect(firstImpact(dodging)?.result).toBe('miss');
      expect(firstImpact(holding)?.result).toBe('hit');
      expect(defender(holding).condition!.wounds).toHaveLength(1);
      expect(defender(dodging).condition!.wounds).toHaveLength(0);
    } finally {
      holding.dispose();
      dodging.dispose();
    }
  });

  it('requires personal detection of the actual commitment and preserves a committed attack', () => {
    const rear = createEvasiveFootworkScenario();
    const rearAttacker = rear.entities.find(({ entityId }) => entityId === EVASION_ATTACKER_ID)!;
    rearAttacker.positionMeters.z = -1.58;
    rearAttacker.facingRadians = 0;
    const unseen = new BattleSession('evasion-unseen', rear, createRapierSpatialQueries);
    const near = createEvasiveFootworkScenario();
    const nearAttacker = near.entities.find(({ entityId }) => entityId === EVASION_ATTACKER_ID)!;
    nearAttacker.positionMeters.z = 0.88;
    nearAttacker.equipment!.weaponProfileId = 'norse-sword';
    near.entities.find(
      ({ entityId }) => entityId === EVASION_DEFENDER_ID,
    )!.equipment!.weaponProfileId = 'norse-axe';
    const committed = new BattleSession('evasion-committed', near, createRapierSpatialQueries);
    try {
      unseen.advanceTicks(12);
      expect(unseen.observe('reed').enemyContacts).toEqual([]);
      expect(defender(unseen).positionMeters.x).toBe(0);
      committed.advanceTicks(1);
      expect(defender(committed).meleeState?.phase).toBe('wind-up');
      committed.advanceTicks(7);
      expect(defender(committed).meleeState?.phase).toBe('wind-up');
      expect(defender(committed).positionMeters.x).toBe(0);
    } finally {
      committed.dispose();
      unseen.dispose();
    }
  });

  it('starts on Engage and stops the physical step immediately when ordered to Hold', () => {
    const session = battle('open', 'light');
    try {
      session.advanceTicks(7);
      const partial = defender(session).positionMeters;
      expect(partial.x).toBeLessThan(-0.1);
      expect(submit(session, { kind: 'hold' })).toMatchObject({ status: 'accepted' });
      session.advanceTicks(6);
      expect(defender(session).positionMeters).toEqual(partial);
      expect(session.observe('reed').ownGroups[0].activeOrder.kind).toBe('hold');
      expect(firstImpact(session)?.result).toBe('hit');
    } finally {
      session.dispose();
    }
  });

  it('charges greater exertion per metre for armor or mud and reduces pace with fatigue and leg wounds', () => {
    const cases = [
      ['open', 'light'],
      ['open', 'loaded'],
      ['poor', 'loaded'],
      ['open', 'tired'],
      ['open', 'wounded'],
    ] as const;
    const results = cases.map(([layout, loadout]) => {
      const session = battle(layout, loadout);
      try {
        session.advanceTicks(6);
        const before = defender(session).condition!.stamina;
        session.advanceTicks(5);
        const after = defender(session);
        const distance = Math.abs(after.positionMeters.x);
        return { distance, exertionPerMeter: (before - after.condition!.stamina) / distance };
      } finally {
        session.dispose();
      }
    });
    const [light, loaded, muddy, tired, wounded] = results;
    expect(loaded.exertionPerMeter).toBeGreaterThan(light.exertionPerMeter);
    expect(muddy.exertionPerMeter).toBeGreaterThan(loaded.exertionPerMeter);
    expect(tired.distance).toBeLessThan(light.distance);
    expect(wounded.distance).toBeLessThan(light.distance);
  });

  it('clears an occupied flank without crossing the nearby ally capsule', () => {
    const session = battle('flank', 'light');
    try {
      for (let tick = 0; tick < 12; tick++) {
        session.advanceTicks(1);
        const ally = session
          .observe('reed')
          .ownEntities.find(({ entityId }) => entityId === 'reed-evasion-flank')!;
        expect(
          distanceSquared(defender(session).positionMeters, ally.positionMeters),
        ).toBeGreaterThan((2 * CHARACTER_RADIUS_METERS) ** 2);
      }
      expect(defender(session).positionMeters.x).toBeCloseTo(EVASIVE_STEP_DISTANCE_METERS);
    } finally {
      session.dispose();
    }
  });

  it('scopes authored armor mass to that ruleset and rejects duplicate actors', () => {
    const loaded = createEvasiveFootworkScenario('open', 'loaded');
    expect(parseScenario(loaded)).toEqual(loaded);
    expect(() => parseScenario({ ...loaded, rulesetId: 'l13-local-guard-v1' })).toThrow(
      ContractError,
    );
    loaded.evasionArmor!.push({ ...loaded.evasionArmor![0] });
    expect(
      () => new BattleSession('evasion-duplicate', loaded, createRapierSpatialQueries),
    ).toThrow(/one load per existing actor/);
  });
});
