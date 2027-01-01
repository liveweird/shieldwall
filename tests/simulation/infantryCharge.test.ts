import { beforeAll, describe, expect, it } from 'vitest';
import { parseFactionObservation, TICK_HZ } from '../../packages/contracts/src/index.js';
import { infantryChargeRun } from '../../packages/simulation/src/headless.js';
import { InfantryCharges } from '../../packages/simulation/src/infantryCharge.js';
import {
  createInfantryChargeScenario,
  INFANTRY_CHARGER_ID,
  INFANTRY_CHARGE_TARGET_ID,
  type InfantryChargeLayout,
} from '../../packages/simulation/src/infantryChargeScenario.js';
import { initializeRapier } from '../../packages/simulation/src/rapier.js';
import { createRapierSpatialQueries } from '../../packages/simulation/src/rapierSpatial.js';
import { replayTrace } from '../../packages/simulation/src/replay.js';
import { MELEE_CLEARANCE_RULESET_ID } from '../../packages/simulation/src/rulesets.js';
import { BattleSession } from '../../packages/simulation/src/session.js';
import { TerrainModel } from '../../packages/simulation/src/terrain.js';
import { TerrainNavigation } from '../../packages/simulation/src/terrainNavigation.js';

beforeAll(async () => {
  await initializeRapier();
});

function exercise(layout: InfantryChargeLayout) {
  const run = infantryChargeRun(layout);
  const battle = new BattleSession(run.battleId, run.scenario, createRapierSpatialQueries);
  try {
    const navigation = new TerrainNavigation(
      new TerrainModel(run.scenario.arenaBoundsMeters, run.scenario.terrain!),
      run.scenario.obstacles ?? [],
    );
    let previous = run.scenario.entities.find(
      ({ entityId }) => entityId === INFANTRY_CHARGER_ID,
    )!.positionMeters;
    const frames = Array.from({ length: run.finalTick }, (_, tick) => {
      for (const { boundFactionId, command } of run.commands!.filter(
        ({ receivedTick }) => receivedTick === tick,
      ))
        expect(battle.submit(boundFactionId, command).status).toBe('accepted');
      battle.advanceTicks(1);
      const reed = battle.observe('reed');
      const hill = battle.observe('hill');
      const attacker = reed.ownEntities.find(({ entityId }) => entityId === INFANTRY_CHARGER_ID)!;
      const charge = reed.infantryCharges?.[0];
      const position = attacker.positionMeters;
      const displacement = Math.hypot(position.x - previous.x, position.z - previous.z);
      if (displacement > 0)
        expect(navigation.sweepIsClear({ from: previous, to: position })).toBe(true);
      const speed = displacement * TICK_HZ;
      if (charge?.phase === 'approach') expect(charge.speedMetersPerSecond).toBeCloseTo(speed, 9);
      if (charge?.bodyContact && reed.meleeEvents?.[0]?.tick === reed.tick)
        expect(charge.bodyContact.speedMetersPerSecond).toBeCloseTo(speed, 9);
      expect(hill.infantryCharges).toEqual([]);
      previous = position;
      return {
        tick: reed.tick,
        speed,
        charge,
        position,
        meleePhase: attacker.meleeState?.phase,
        event: reed.meleeEvents?.find(({ tick }) => tick === reed.tick),
        stamina: attacker.condition!.stamina,
        woundCount: hill.ownEntities[0].condition!.wounds.length,
        braced: hill.ownEntities[0].shieldBraced,
        movement: reed.ownGroups.find(({ memberIds }) => memberIds.includes(INFANTRY_CHARGER_ID))
          ?.movement,
      };
    });
    const trace = battle.exportTrace();
    for (const observation of trace.finalObservations!) parseFactionObservation(observation);
    const replay = replayTrace(trace, createRapierSpatialQueries);
    try {
      expect(replay.exportTrace()).toEqual(trace);
    } finally {
      replay.dispose();
    }
    return {
      frames,
      maximumSpeed: Math.max(...frames.map(({ speed }) => speed)),
      firstHit: frames.find(({ event }) => event?.result === 'hit'),
    };
  } finally {
    battle.dispose();
  }
}

describe('L13f infantry charge through the authoritative movement and combat loop', () => {
  it('replaces queued movement with a visible enemy charge and lands the body hit', () => {
    const run = infantryChargeRun('rested');
    const battle = new BattleSession(run.battleId, run.scenario, createRapierSpatialQueries);
    try {
      const { command } = run.commands![0];
      const submit = (commandId: string, order: typeof command.order) =>
        battle.submit('reed', { ...command, commandId, order });
      expect(
        submit('charge-own-warrior', { kind: 'charge', targetEntityId: INFANTRY_CHARGER_ID }),
      ).toMatchObject({ status: 'rejected', reason: 'target-unavailable' });
      const waypoint = { kind: 'queue-waypoint', waypoint: { x: 2, z: -4 } } as const;
      expect(submit('earlier-waypoint', waypoint).status).toBe('accepted');
      expect(
        submit('charge-visible-warrior', {
          kind: 'charge',
          targetEntityId: INFANTRY_CHARGE_TARGET_ID,
        }).status,
      ).toBe('accepted');
      expect(submit('later-waypoint', waypoint)).toMatchObject({
        status: 'rejected',
        reason: 'unsupported-order',
      });
      expect(battle.advanceTicks(1)).toMatchObject([
        { commandId: 'charge-visible-warrior', status: 'executed' },
      ]);
      expect(battle.observe('reed').ownGroups[0]).toMatchObject({
        activeOrder: { kind: 'move', style: 'charge', destinationMeters: { x: 0, z: 0 } },
        movement: { commandId: 'charge-visible-warrior' },
      });
      const contact = Array.from({ length: 95 }, () => {
        battle.advanceTicks(1);
        return battle.observe('reed').infantryCharges?.[0]?.bodyContact;
      }).find(Boolean);
      expect(contact?.severityBonus).toBeGreaterThan(0.1);

      const trace = battle.exportTrace();
      expect(
        trace.commands.find(({ command }) => command.commandId === 'earlier-waypoint'),
      ).toMatchObject({ outcome: { status: 'cancelled', reason: 'superseded' } });
      const replay = replayTrace(trace, createRapierSpatialQueries);
      try {
        expect(replay.exportTrace()).toEqual(trace);
      } finally {
        replay.dispose();
      }
    } finally {
      battle.dispose();
    }
  });

  it('accelerates actual accepted steps, spends more stamina, and applies a bounded body-hit contribution', () => {
    const walk = exercise('walk-in');
    const rested = exercise('rested');
    const fatigued = exercise('fatigued');
    const mud = exercise('mud');
    expect(walk.frames.every(({ charge }) => !charge)).toBe(true);
    expect(walk.firstHit?.woundCount).toBe(1);
    expect(rested.frames[0].speed).toBeLessThan(rested.frames[25].speed);
    expect(rested.maximumSpeed).toBeGreaterThan(walk.maximumSpeed * 1.65);
    expect(rested.frames[25].stamina).toBeLessThan(walk.frames[25].stamina - 0.045);
    expect(
      rested.frames
        .filter(({ charge }) => charge?.phase === 'approach')
        .every(({ woundCount }) => woundCount === 0),
    ).toBe(true);

    const fullContact = rested.firstHit?.charge?.bodyContact;
    const tiredContact = fatigued.firstHit?.charge?.bodyContact;
    const muddyContact = mud.firstHit?.charge?.bodyContact;
    expect(rested.firstHit?.woundCount).toBe(1);
    expect(fatigued.firstHit?.woundCount).toBe(1);
    expect(fullContact?.severityBonus).toBeGreaterThan(0.1);
    expect(fullContact?.severityBonus).toBeLessThanOrEqual(0.18);
    expect(tiredContact?.severityBonus).toBeGreaterThan(0);
    expect(tiredContact?.severityBonus).toBeLessThan(fullContact!.severityBonus);
    expect(muddyContact?.severityBonus).toBeLessThan(fullContact!.severityBonus);
    expect(tiredContact?.speedMetersPerSecond).toBeLessThan(fullContact!.speedMetersPerSecond);
    expect(muddyContact?.speedMetersPerSecond).toBeLessThan(fullContact!.speedMetersPerSecond);
    expect(fatigued.firstHit?.charge?.effectiveMassKilograms).toBe(
      rested.firstHit?.charge?.effectiveMassKilograms,
    );
    expect(fatigued.firstHit?.charge?.readiness).toBeLessThan(rested.firstHit!.charge!.readiness);

    const recoverUntil = rested.firstHit!.charge!.recoveryUntilTick!;
    expect(recoverUntil - rested.firstHit!.tick).toBe(24);
    const recoveryFrames = rested.frames.slice(rested.firstHit!.tick, recoverUntil - 1);
    expect(
      recoveryFrames.every(
        ({ charge, meleePhase }) => charge?.phase === 'recovery' && meleePhase !== 'wind-up',
      ),
    ).toBe(true);
    expect(rested.frames[recoverUntil - 1].charge).toBeUndefined();
  });

  it('spends a blocked run-up before ordinary path recovery and cancels an interrupted wind-up', () => {
    const blocked = exercise('blocked');
    const obstruction = blocked.frames.find(({ movement }) => movement?.status === 'blocked');
    expect(obstruction?.charge).toMatchObject({ phase: 'recovery', speedMetersPerSecond: 0 });
    expect(obstruction?.charge?.distanceMeters).toBeGreaterThan(1.8);
    expect(obstruction?.woundCount).toBe(0);
    expect(blocked.firstHit?.tick).toBeGreaterThan(obstruction!.charge!.recoveryUntilTick!);
    expect(blocked.frames.every(({ charge }) => !charge?.bodyContact)).toBe(true);

    const interrupted = exercise('interrupted');
    const [before, after] = interrupted.frames.slice(43, 45);
    expect(before).toMatchObject({ charge: { phase: 'approach' }, meleePhase: 'wind-up' });
    expect(after).toMatchObject({
      charge: { phase: 'recovery', speedMetersPerSecond: 0 },
      meleePhase: 'recovery',
      movement: { status: 'holding' },
      position: before.position,
    });
    expect(interrupted.frames.every(({ woundCount, event }) => woundCount === 0 && !event)).toBe(
      true,
    );
  });

  it('leaves prepared shields and real geometry in charge of interception', () => {
    const prepared = exercise('prepared');
    const screened = exercise('screen');
    const block = prepared.frames.find(({ event }) => event !== undefined);
    expect(block).toMatchObject({
      braced: true,
      charge: { phase: 'recovery' },
      event: { result: 'shield-block' },
    });
    expect(screened.frames.some(({ event }) => event?.result === 'obstructed')).toBe(true);
    for (const trial of [prepared, screened]) {
      expect(
        trial.frames.every(({ woundCount, charge }) => woundCount === 0 && !charge?.bodyContact),
      ).toBe(true);
    }
  });

  it('scales effective gear mass and readiness independently at equal forward speed', () => {
    const fit = createInfantryChargeScenario().entities[0];
    const loaded = structuredClone(fit);
    loaded.equipment!.ranged = {
      bowProfileId: 'norse-yew-bow',
      arrowProfileId: 'norse-iron-arrow',
      quiverProfileId: 'norse-quiver',
    };
    loaded.ammunition = { arrowsRemaining: 18 };
    const tired = structuredClone(fit);
    tired.condition!.stamina = 0.44;

    const atEqualSpeed = (entity: typeof fit) => {
      const charges = new InfantryCharges();
      const direction = { x: 0, y: 0, z: 1 };
      charges.beginTick(1, new Map([[entity, 'test-charge']]));
      for (let tick = 1; tick <= 15; tick += 1) {
        const from = { x: 0, z: (tick - 1) / 10 };
        const to = { ...from, z: tick / 10 };
        charges.finishMovement(entity.entityId, { from, to }, tick);
      }
      entity.positionMeters = { x: 0, y: 0, z: 1.5 };
      return {
        observation: charges.observe('reed', 15)[0],
        bodyContact: charges.bodyContact(entity, { ...direction, z: 2 }),
        sideContact: charges.bodyContact(entity, { ...direction, x: 1, z: 1.5 }),
      };
    };
    const fitContact = atEqualSpeed(fit);
    const loadedContact = atEqualSpeed(loaded);
    const tiredContact = atEqualSpeed(tired);
    expect(loadedContact.observation.readiness).toBe(fitContact.observation.readiness);
    expect(loadedContact.observation.effectiveMassKilograms).toBeGreaterThan(
      fitContact.observation.effectiveMassKilograms,
    );
    expect(loadedContact.bodyContact?.severityBonus).toBeGreaterThan(
      fitContact.bodyContact!.severityBonus,
    );
    expect(tiredContact.observation.effectiveMassKilograms).toBe(
      fitContact.observation.effectiveMassKilograms,
    );
    expect(tiredContact.observation.readiness).toBeLessThan(fitContact.observation.readiness);
    expect(tiredContact.bodyContact?.severityBonus).toBeLessThan(
      fitContact.bodyContact!.severityBonus,
    );
    expect(fitContact.sideContact?.severityBonus).toBe(0);
  });

  it('moves a two-file charge with the shared formation step and preserves its spacing', () => {
    const run = infantryChargeRun('rested');
    for (const [index, group] of run.scenario.groups.entries()) {
      const first = run.scenario.entities.find(({ entityId }) => entityId === group.memberIds[0])!;
      first.positionMeters.x = -0.46;
      const second = structuredClone(first);
      second.entityId = `${first.entityId}-wing`;
      second.positionMeters.x = 0.46;
      run.scenario.entities.push(second);
      group.memberIds.push(second.entityId);
      group.initialFormation = { filesPerRank: 2, facingRadians: 0 };
      group.initialFormationSpacing = 'authored';
      expect(group.factionId).toBe(index === 0 ? 'reed' : 'hill');
    }
    const battle = new BattleSession(run.battleId, run.scenario, createRapierSpatialQueries);
    try {
      expect(battle.submit('reed', run.commands![0].command).status).toBe('accepted');
      let landed = false;
      for (let tick = 1; tick <= 62; tick += 1) {
        battle.advanceTicks(1);
        const view = battle.observe('reed');
        const [left, right] = view.ownEntities.map(({ positionMeters }) => positionMeters);
        expect(right.x - left.x).toBeCloseTo(0.92, 9);
        expect(right.z).toBeCloseTo(left.z, 9);
        landed ||= view.infantryCharges!.some(
          ({ bodyContact }) => (bodyContact?.severityBonus ?? 0) > 0,
        );
      }
      expect(landed).toBe(true);
      const trace = battle.exportTrace();
      const replay = replayTrace(trace, createRapierSpatialQueries);
      try {
        expect(replay.exportTrace()).toEqual(trace);
      } finally {
        replay.dispose();
      }
    } finally {
      battle.dispose();
    }
  });

  it('keeps the previous clearance ruleset free of a foot charge and its observation fields', () => {
    const run = infantryChargeRun('rested');
    const scenario = { ...run.scenario, rulesetId: MELEE_CLEARANCE_RULESET_ID };
    const battle = new BattleSession(run.battleId, scenario, createRapierSpatialQueries);
    try {
      expect(battle.submit('reed', run.commands![0].command)).toMatchObject({
        status: 'rejected',
        reason: 'unsupported-order',
      });
      const view = battle.observe('reed');
      expect(view).not.toHaveProperty('infantryCharges');
      expect(() => parseFactionObservation({ ...view, infantryCharges: [] })).toThrow();
    } finally {
      battle.dispose();
    }
  });
});
