import { Quaternion, type Skeleton, type TransformNode, type Vector3 } from '@babylonjs/core';
import type { AnimalContact } from '../../packages/contracts/src/index.js';

const LEGS = ['FL', 'FR', 'HL', 'HR'] as const;
type LegSide = (typeof LEGS)[number];
const TAU = Math.PI * 2;
const MAX_LEG_EXTENSION = 1.09;
const MAX_FOOTING_ADJUSTMENT_METERS = 0.18;

interface HorseLeg {
  readonly side: LegSide;
  readonly upper: TransformNode;
  readonly lower: TransformNode;
  readonly hoof: TransformNode;
  readonly lowerOffset: Vector3;
  readonly hoofOffset: Vector3;
  readonly upperLength: number;
  readonly lowerLength: number;
  readonly upperRest: number;
  readonly lowerRest: number;
  readonly restY: number;
  readonly restZ: number;
}

interface Gait {
  readonly offsets: readonly [number, number, number, number];
  readonly stance: number;
  readonly lift: number;
  readonly stanceTravel: number;
}

const WALK: Gait = { offsets: [0.25, 0.75, 0, 0.5], stance: 0.72, lift: 0.1, stanceTravel: 0.48 };
const TROT: Gait = { offsets: [0, 0.5, 0.5, 0], stance: 0.56, lift: 0.16, stanceTravel: 0.56 };
const CANTER: Gait = {
  offsets: [0.78, 0.56, 0, 0.78],
  stance: 0.43,
  lift: 0.23,
  stanceTravel: 0.63,
};
const PACE: Gait = { offsets: [0, 0.5, 0, 0.5], stance: 0.56, lift: 0.14, stanceTravel: 0.54 };

function gaitFor(gait: AnimalContact['gait']): Gait {
  if (gait === 'canter') return CANTER;
  if (gait === 'trot') return TROT;
  if (gait === 'pace') return PACE;
  return WALK;
}

function isMoving(contact: AnimalContact): boolean {
  return (
    contact.activity !== 'incapacitated' &&
    contact.gait !== 'stand' &&
    contact.speedMetersPerSecond > 0.01
  );
}

/** Drive the fitted hoof cycle by travel between observed ticks. */
export class HorseStepCycle {
  private last?: AnimalContact;
  phase = 0;

  sample(contact: AnimalContact): number {
    const previous = this.last;
    this.last = contact;
    if (!isMoving(contact) || !previous || contact.observedTick < previous.observedTick) {
      this.phase = 0;
    } else if (contact.observedTick > previous.observedTick) {
      const { x, z } = contact.positionMeters;
      const travel = Math.hypot(x - previous.positionMeters.x, z - previous.positionMeters.z);
      const gait = gaitFor(contact.gait);
      // Stance travels `stanceTravel` metres over the corresponding fraction
      // of the cycle. Acceleration changes cadence without resetting phase.
      this.phase = (this.phase + (travel * gait.stance) / gait.stanceTravel) % 1;
    }
    return this.phase;
  }
}

function pitch(node: TransformNode, x: number, y = 0, z = 0): void {
  Quaternion.FromEulerAnglesToRef(x, y, z, (node.rotationQuaternion ??= Quaternion.Identity()));
}

function legReach(leg: HorseLeg, scale: number): void {
  const { lowerOffset, hoofOffset } = leg;
  leg.lower.position.set(lowerOffset.x, lowerOffset.y * scale, lowerOffset.z * scale);
  leg.hoof.position.set(hoofOffset.x, hoofOffset.y * scale, hoofOffset.z * scale);
}

function solveLeg(leg: HorseLeg, y: number, z: number, hoofPitch: number): void {
  // With translation-only bind joints, both links can be solved in the YZ plane.
  // The carpus bends forward and the hock bends back. Their signs must differ.
  const desired = Math.hypot(y, z);
  // Allow for the distal joints extending under load. This also accommodates
  // the existing rider and saddle bounce when the opposite hoof is in swing.
  const scale = Math.min(
    MAX_LEG_EXTENSION,
    Math.max(1, (desired + 0.00001) / (leg.upperLength + leg.lowerLength)),
  );
  legReach(leg, scale);
  const upperLength = leg.upperLength * scale;
  const lowerLength = leg.lowerLength * scale;
  const angle = Math.atan2(z, -y);
  const distance = Math.min(
    upperLength + lowerLength - 0.00001,
    Math.max(Math.abs(upperLength - lowerLength) + 0.00001, desired),
  );
  const cosine =
    (upperLength ** 2 + distance ** 2 - lowerLength ** 2) / (2 * upperLength * distance);
  const upperAngle =
    angle + (leg.side.startsWith('F') ? 1 : -1) * Math.acos(Math.max(-1, Math.min(1, cosine)));
  const lowerAngle = Math.atan2(
    distance * Math.sin(angle) - upperLength * Math.sin(upperAngle),
    distance * Math.cos(angle) - upperLength * Math.cos(upperAngle),
  );
  const upperTurn = leg.upperRest - upperAngle;
  const lowerTurn = leg.lowerRest - lowerAngle - upperTurn;
  pitch(leg.upper, upperTurn);
  pitch(leg.lower, lowerTurn);
  // Keep the sole parallel to the terrain in stance and allow the toe to trail in swing.
  pitch(leg.hoof, hoofPitch - upperTurn - lowerTurn);
}

type GroundHeight = (x: number, z: number) => number | undefined;

function hoofGroundOffset(
  leg: HorseLeg,
  forward: number,
  contact: AnimalContact,
  heightAt: GroundHeight | undefined,
): number {
  if (!heightAt) return 0;
  const { x, y, z } = contact.positionMeters;
  const cos = Math.cos(contact.facingRadians);
  const sin = Math.sin(contact.facingRadians);
  const lateral = leg.upper.position.x + leg.lowerOffset.x + leg.hoofOffset.x;
  const lengthwise = leg.upper.position.z + forward;
  const height = heightAt(
    x + cos * lateral + sin * lengthwise,
    z - sin * lateral + cos * lengthwise,
  );
  // A nearby vertical edge can be beyond the reach of this ground-only presentation.
  return Math.max(
    -MAX_FOOTING_ADJUSTMENT_METERS,
    Math.min(MAX_FOOTING_ADJUSTMENT_METERS, (height ?? y) - y),
  );
}

/** Poses the fitted skin from visible battle state and its own bind joints. */
export class HorseRig {
  private constructor(
    private readonly neck: TransformNode,
    private readonly head: TransformNode,
    private readonly tail: TransformNode,
    private readonly legs: readonly HorseLeg[],
  ) {}

  static bind(skeleton: Skeleton): HorseRig | undefined {
    const nodes = new Map(skeleton.bones.map((bone) => [bone.name, bone.getTransformNode()]));
    const root = nodes.get('Root');
    const neck = nodes.get('Neck');
    const head = nodes.get('Head');
    const tail = nodes.get('Tail');
    if (
      !root ||
      !neck ||
      !head ||
      !tail ||
      neck.parent !== root ||
      head.parent !== neck ||
      tail.parent !== root
    )
      return undefined;
    const legs: HorseLeg[] = [];
    for (const side of LEGS) {
      const upper = nodes.get(`Upper.${side}`);
      const lower = nodes.get(`Lower.${side}`);
      const hoof = nodes.get(`Hoof.${side}`);
      if (
        !upper ||
        !lower ||
        !hoof ||
        upper.parent !== root ||
        lower.parent !== upper ||
        hoof.parent !== lower
      )
        return undefined;
      const upperLength = Math.hypot(lower.position.y, lower.position.z);
      const lowerLength = Math.hypot(hoof.position.y, hoof.position.z);
      if (upperLength < 0.01 || lowerLength < 0.01 || !Number.isFinite(upperLength + lowerLength))
        return undefined;
      legs.push({
        side,
        upper,
        lower,
        hoof,
        lowerOffset: lower.position.clone(),
        hoofOffset: hoof.position.clone(),
        upperLength,
        lowerLength,
        upperRest: Math.atan2(lower.position.z, -lower.position.y),
        lowerRest: Math.atan2(hoof.position.z, -hoof.position.y),
        restY: lower.position.y + hoof.position.y,
        restZ: lower.position.z + hoof.position.z,
      });
    }
    return new HorseRig(neck, head, tail, legs);
  }

  apply(
    contact: AnimalContact,
    phase: number,
    rootOffsetY: number,
    groundHeight?: GroundHeight,
  ): number {
    const down = contact.activity === 'incapacitated';
    const rest = contact.activity === 'resting';
    const moving = isMoving(contact);
    const gait = gaitFor(contact.gait);
    const amplitude = Math.min(1, Math.max(0, contact.speedMetersPerSecond) / 0.9);
    if (down) {
      for (const leg of this.legs) {
        const front = leg.side.startsWith('F');
        solveLeg(
          leg,
          leg.restY - rootOffsetY + 0.045,
          leg.restZ + (front ? 0.24 : -0.14),
          front ? -0.35 : 0.1,
        );
      }
    } else {
      const placements = this.legs.map((leg, index) => {
        const cycle = (phase + gait.offsets[index]) % 1;
        const swing = moving && cycle >= gait.stance;
        const swingPhase = (cycle - gait.stance) / (1 - gait.stance);
        const step = swing
          ? -0.5 + swingPhase ** 2 * (3 - 2 * swingPhase)
          : 0.5 - cycle / gait.stance;
        const forward = leg.restZ + (moving ? step * gait.stanceTravel : 0);
        const lift = swing ? Math.sin(Math.PI * swingPhase) : 0;
        const groundOffset = hoofGroundOffset(leg, forward, contact, groundHeight);
        return {
          leg,
          forward,
          lift,
          groundOffset,
          height: leg.restY + groundOffset + lift * gait.lift * amplitude,
        };
      });
      const hasUnevenFooting = placements.some(
        ({ groundOffset }) => Math.abs(groundOffset) > 0.001,
      );
      if (hasUnevenFooting) {
        // Settle the whole body slightly if a downhill hoof would otherwise hang in the air.
        // Tack, riders and draw shafts consume the same resulting offset.
        let reachableOffset = rootOffsetY;
        for (const { leg, forward, height } of placements) {
          const reach = MAX_LEG_EXTENSION * (leg.upperLength + leg.lowerLength);
          const vertical = Math.sqrt(Math.max(0, reach ** 2 - forward ** 2));
          reachableOffset = Math.min(reachableOffset, height + vertical - 0.00001);
        }
        rootOffsetY = Math.max(rootOffsetY - MAX_FOOTING_ADJUSTMENT_METERS, reachableOffset);
      }
      for (const { leg, forward, lift, height } of placements) {
        if (moving || hasUnevenFooting) solveLeg(leg, height - rootOffsetY, forward, lift * 0.28);
        else {
          legReach(leg, 1);
          pitch(leg.upper, 0);
          pitch(leg.lower, 0);
          pitch(leg.hoof, 0);
        }
      }
    }
    const headMotion = moving
      ? Math.sin(phase * TAU) * amplitude
      : Math.sin(contact.observedTick / 28) * 0.19;
    pitch(this.neck, down ? 0.33 : rest ? 0.22 : 0.045 * headMotion);
    pitch(this.head, down ? 0.19 : rest ? 0.12 : -0.022 * headMotion);
    pitch(this.tail, down ? 0.78 : 0, down || !moving ? 0 : Math.sin(phase * TAU + 0.7) * 0.14);
    return rootOffsetY;
  }
}
