import { describe, expect, it } from 'vitest';
import {
  initialWarriorPoseState,
  poseTransitionTick,
  updateWarriorPose,
  type WarriorPoseState,
} from '../../src/battlefield/warriorPose.js';

it('keeps the authoritative defense pose and bearing when shield contact is reported', () => {
  const state = updateWarriorPose(initialWarriorPoseState(), {
    tick: 9,
    positionMeters: { x: 0, y: 0, z: 0 },
    facingRadians: 0,
    meleeState: {
      phase: 'shield-defense',
      phaseStartedTick: 2,
      phaseEndsTick: 16,
      contactStartTick: 5,
      contactEndTick: 12,
      bearingRadians: Math.PI * 2 - 0.45,
    },
    reaction: { tick: 9, kind: 'block' },
  });
  expect(state.pose.clip).toBe('Block');
  expect(state.pose.progress).toBeCloseTo(0.48);
  expect(state.pose.defenseYawRadians).toBeCloseTo(-0.45);
});

const position = (x: number, z = 0) => ({ x, y: 0, z });

function observe(
  previous: WarriorPoseState,
  tick: number,
  x: number,
  overrides: Partial<Parameters<typeof updateWarriorPose>[1]> = {},
) {
  return updateWarriorPose(previous, {
    tick,
    positionMeters: position(x),
    ...overrides,
  });
}

describe('observed warrior pose reducer', () => {
  it('freezes repeated observations and ignores tiny position noise', () => {
    const initial = observe(initialWarriorPoseState(), 10, 0);
    const noisy = observe(initial, 11, 0.005);
    const paused = observe(noisy, 11, 4);

    expect(noisy.pose).toEqual({
      clip: 'Idle',
      progress: 11 / 72,
      fallPitchRadians: 0,
      heightMeters: 0,
    });
    expect(paused).toBe(noisy);
  });

  it('drives normal and guarded gait from distance using different stride lengths', () => {
    const normalStart = observe(initialWarriorPoseState(), 1, 0);
    const guardedStart = observe(initialWarriorPoseState(), 1, 0, { shieldBraced: true });
    const normal = observe(normalStart, 2, 0.25);
    const guarded = observe(guardedStart, 2, 0.25, { shieldBraced: true });

    expect(normal.pose.clip).toBe('March');
    expect(normal.pose.progress).toBeCloseTo(0.25);
    expect(guarded.pose.clip).toBe('GuardMarch');
    expect(guarded.pose.progress).toBeCloseTo(0.25 / 0.58);

    const normalAgain = observe(normal, 3, 0.5);
    expect(normalAgain.pose.progress).toBeCloseTo(0.5);

    const slowedInWater = observe(normalAgain, 4, 0.511);
    expect(slowedInWater.pose).toMatchObject({ clip: 'March' });
    expect(slowedInWater.pose.progress).toBeCloseTo(0.511);
  });

  it('maps authoritative melee and bow intervals through their clip anchors', () => {
    const base = observe(initialWarriorPoseState(), 1, 0);
    const windUp = observe(base, 15, 0, {
      meleeState: { phase: 'wind-up', phaseStartedTick: 10, phaseEndsTick: 20 },
    });
    const recovery = observe(windUp, 25, 0, {
      meleeState: { phase: 'recovery', phaseStartedTick: 20, phaseEndsTick: 30 },
    });
    const drawing = observe(recovery, 35, 0, {
      weaponState: { mode: 'bow', changedTick: 1 },
      rangedState: { phase: 'drawing', phaseStartedTick: 30, phaseEndsTick: 40 },
    });
    const aiming = observe(drawing, 45, 0, {
      weaponState: { mode: 'bow', changedTick: 1 },
      rangedState: { phase: 'aiming', phaseStartedTick: 40, phaseEndsTick: 50 },
    });
    const bowRecovery = observe(aiming, 55, 0, {
      weaponState: { mode: 'bow', changedTick: 1 },
      rangedState: { phase: 'recovery', phaseStartedTick: 50, phaseEndsTick: 60 },
    });

    expect(windUp.pose).toMatchObject({ clip: 'Melee', progress: 0.325 });
    expect(recovery.pose).toMatchObject({ clip: 'Melee', progress: 0.825 });
    expect(drawing.pose).toMatchObject({ clip: 'Bow', progress: 0.225 });
    expect(aiming.pose).toMatchObject({ clip: 'Bow', progress: 0.585 });
    expect(bowRecovery.pose).toMatchObject({ clip: 'Bow', progress: 0.86 });

    const guardedThrust = observe(bowRecovery, 65, 0, {
      meleeState: { phase: 'wind-up', phaseStartedTick: 60, phaseEndsTick: 70 },
      weaponKind: 'spear',
      shieldBraced: true,
    });
    expect(guardedThrust.pose).toMatchObject({ clip: 'GuardThrust', progress: 0.325 });
  });

  it('prioritizes body hits, suppresses blocks during attacks, and expires reactions', () => {
    const base = observe(initialWarriorPoseState(), 10, 0);
    const blockedAttack = observe(base, 12, 0, {
      meleeState: { phase: 'wind-up', phaseStartedTick: 10, phaseEndsTick: 20 },
      reaction: { tick: 12, kind: 'block' },
    });
    const hitAttack = observe(blockedAttack, 13, 0, {
      meleeState: { phase: 'wind-up', phaseStartedTick: 10, phaseEndsTick: 20 },
      reaction: { tick: 12, kind: 'hit' },
    });
    const expired = observe(hitAttack, 21, 0, { reaction: { tick: 12, kind: 'hit' } });

    expect(blockedAttack.pose.clip).toBe('Melee');
    expect(hitAttack.pose.clip).toBe('Hit');
    expect(hitAttack.pose.progress).toBeGreaterThan(0);
    expect(expired.pose.clip).toBe('Idle');
  });

  it('reacts to an interrupted wind-up without showing the canceled thrust', () => {
    const windUp = observe(initialWarriorPoseState(), 8, 0, {
      meleeState: { phase: 'wind-up', phaseStartedTick: 1, phaseEndsTick: 11 },
      weaponKind: 'spear',
      shieldBraced: true,
    });
    const recovery = {
      phase: 'recovery',
      phaseStartedTick: 9,
      phaseEndsTick: 27,
      attackInterrupted: true,
    } as const;
    const interrupted = observe(windUp, 9, 0, {
      meleeState: recovery,
      weaponKind: 'spear',
      shieldBraced: true,
      reaction: { tick: 9, kind: 'hit' },
      preserveMeleeMotion: true,
    });
    expect(windUp.pose.clip).toBe('GuardThrust');
    expect(interrupted.pose.clip).toBe('Hit');

    const recovering = observe(interrupted, 18, 0, {
      meleeState: recovery,
      weaponKind: 'spear',
      shieldBraced: true,
      reaction: { tick: 9, kind: 'hit' },
    });
    expect(recovering.pose.clip).toBe('Guard');
    expect(observe(recovering, 19, 0.1, { meleeState: recovery }).pose.clip).toBe('March');
  });

  it('shows a real same-tick arrow release and suppresses an interrupted draw pose', () => {
    const weaponState = { mode: 'bow', changedTick: 0 } as const;
    const reaction = { kind: 'hit', tick: 110 } as const;
    const aiming = observe(initialWarriorPoseState(), 109, 0, {
      weaponState,
      rangedState: { phase: 'aiming', phaseStartedTick: 100, phaseEndsTick: 110 },
    });
    const recovery = { phase: 'recovery', phaseStartedTick: 110, phaseEndsTick: 140 } as const;
    const released = observe(aiming, 110, 0, {
      weaponState,
      rangedState: recovery,
      observedArrowReleaseTick: 110,
      reaction,
    });
    const interruptedState = { ...recovery, drawInterrupted: true } as const;
    const interrupted = observe(aiming, 110, 0, {
      weaponState,
      rangedState: interruptedState,
      reaction,
    });
    const laterHit = observe(observe(initialWarriorPoseState(), 108, 0), 110, 0, {
      weaponState,
      rangedState: { ...recovery, phaseStartedTick: 109, phaseEndsTick: 139 },
      observedArrowReleaseTick: 109,
      reaction,
    });
    expect(released.pose).toMatchObject({ clip: 'Bow', progress: 0.72 });
    expect(laterHit.pose.clip).toBe('Hit');
    expect(interrupted.pose.clip).toBe('Hit');
    expect(
      observe(interrupted, 120, 0, { weaponState, rangedState: interruptedState, reaction }).pose
        .clip,
    ).toBe('Idle');
  });

  it('starts a late reaction blend at the impact tick even when the Worker batches ticks', () => {
    const first = observe(initialWarriorPoseState(), 99, 0);
    const impact = { tick: 100, kind: 'hit' } as const;
    const batchedInput = { tick: 105, positionMeters: position(0), reaction: impact };
    const hit = updateWarriorPose(first, batchedInput);
    expect(hit.pose).toMatchObject({ clip: 'Hit', progress: 5 / 8 });
    expect(batchedInput.tick - poseTransitionTick(hit, batchedInput)).toBe(5);
    expect(observe(hit, 109, 0, { reaction: impact }).pose.clip).toBe('Idle');
  });

  it('uses the observed wound tick for a smooth clamped fall and final root offset', () => {
    const base = observe(initialWarriorPoseState(), 50, 0);
    const start = observe(base, 51, 0, { incapacitated: true });
    const middle = observe(start, 59, 0, { incapacitated: true });
    const settled = observe(middle, 90, 0, { incapacitated: true });

    expect(start.pose).toMatchObject({ clip: 'Fall', progress: 0 });
    expect(middle.pose.fallPitchRadians).toBeLessThan(0);
    expect(middle.pose.fallPitchRadians).toBeGreaterThan(-Math.PI / 2);
    expect(middle.pose.heightMeters).toBeGreaterThan(0);
    expect(settled.pose.progress).toBe(1);
    expect(settled.pose.fallPitchRadians).toBeCloseTo(-Math.PI / 2);
    expect(settled.pose.heightMeters).toBeCloseTo(0.2);
  });

  it('settles an incapacitated pose immediately on a terminal snapshot', () => {
    const falling = observe(initialWarriorPoseState(), 200, 0, {
      incapacitated: true,
    });
    const terminal = observe(falling, 200, 0, {
      incapacitated: true,
      settled: true,
    });

    expect(terminal.pose).toEqual({
      clip: 'Fall',
      progress: 1,
      fallPitchRadians: -Math.PI / 2,
      heightMeters: 0.2,
    });
  });

  it('rebases on a rewound tick without adding skipped distance on resume', () => {
    const base = observe(initialWarriorPoseState(), 100, 0);
    const walking = observe(base, 101, 0.25);
    const rewound = observe(walking, 20, 20);
    const resumed = observe(rewound, 21, 20.25);

    expect(rewound.pose.clip).toBe('Idle');
    expect(resumed.pose.clip).toBe('March');
    expect(resumed.pose.progress).toBeCloseTo(0.5);
  });
});
