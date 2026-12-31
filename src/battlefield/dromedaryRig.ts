import { Quaternion, type Skeleton, type TransformNode } from '@babylonjs/core';
import { TICK_HZ, type AnimalContact } from '../../packages/contracts/src/index.js';

const LEGS = ['FL', 'FR', 'HL', 'HR'] as const;
const TAU = Math.PI * 2;
const FOLD_TICKS = 12;
const FOLD_DEPTH_RATIO = 0.41;

interface Gait {
  readonly offsets: readonly [number, number, number, number];
  readonly stance: number;
  readonly stride: number;
  readonly lift: number;
}

const WALK: Gait = { offsets: [0.25, 0.75, 0, 0.5], stance: 0.74, stride: 0.51, lift: 0.1 };
const PACE: Gait = { offsets: [0, 0.5, 0, 0.5], stance: 0.56, stride: 0.7, lift: 0.17 };

function isFolded(contact: AnimalContact): boolean {
  return contact.activity === 'incapacitated' || contact.packGear?.posture === 'kneeling';
}

function isMoving(contact: AnimalContact): boolean {
  return !isFolded(contact) && contact.gait !== 'stand' && contact.speedMetersPerSecond > 0.01;
}

function gaitFor(contact: AnimalContact): Gait {
  return contact.gait === 'pace' ? PACE : WALK;
}

interface DromedaryPose {
  readonly phase: number;
  readonly fold: number;
  readonly offsetY: number;
}

/** Drive the stride by observed distance and kneeling by observed time. */
export class DromedaryStepCycle {
  private last?: AnimalContact;
  private progress = 0;
  phase = 0;

  sample(contact: AnimalContact): DromedaryPose {
    const previous = this.last;
    this.last = contact;
    const folded = isFolded(contact);
    const moving = isMoving(contact);
    if (!previous || contact.observedTick < previous.observedTick) {
      this.phase = 0;
      this.progress = folded ? 1 : 0;
    } else if (contact.observedTick > previous.observedTick) {
      const elapsed = contact.observedTick - previous.observedTick;
      this.progress = Math.max(
        0,
        Math.min(1, this.progress + (elapsed / FOLD_TICKS) * (folded ? 1 : -1)),
      );
      if (moving) {
        const { x, z } = contact.positionMeters;
        const { stance, stride } = gaitFor(contact);
        const travel = Math.hypot(x - previous.positionMeters.x, z - previous.positionMeters.z);
        this.phase = (this.phase + (travel * stance) / stride) % 1;
      } else {
        this.phase = 0;
      }
    }
    const fold = this.progress * this.progress * (3 - 2 * this.progress);
    // Keep the folded carpus and hock above the ground under the shaped body.
    const drop = contact.body.withersHeightMeters * FOLD_DEPTH_RATIO;
    const bob = moving ? (Math.abs(Math.sin(this.phase * TAU)) - 0.5) * 0.038 : 0;
    return { phase: this.phase, fold, offsetY: bob * (1 - fold) - drop * fold };
  }
}

interface Segment {
  readonly node: TransformNode;
  readonly y: number;
  readonly z: number;
  readonly length: number;
  readonly angle: number;
}

interface Leg {
  readonly front: boolean;
  readonly upper: Segment;
  readonly lower: Segment;
  readonly ankle: Segment;
  readonly paw: TransformNode;
  readonly restY: number;
  readonly restZ: number;
}

function segment(node: TransformNode, child: TransformNode): Segment {
  const { y, z } = child.position;
  return { node, y, z, length: Math.hypot(y, z), angle: Math.atan2(z, -y) };
}

function rotate(node: TransformNode, pitch: number, yaw = 0, roll = 0): void {
  Quaternion.FromEulerAnglesToRef(
    pitch,
    yaw,
    roll,
    (node.rotationQuaternion ??= Quaternion.Identity()),
  );
}

function extension({ upper, lower, ankle }: Leg, scale: number): void {
  lower.node.position.y = upper.y * scale;
  lower.node.position.z = upper.z * scale;
  ankle.node.position.y = lower.y * scale;
  ankle.node.position.z = lower.z * scale;
}

function resetLeg(leg: Leg): void {
  extension(leg, 1);
  rotate(leg.upper.node, 0);
  rotate(leg.lower.node, 0);
  rotate(leg.ankle.node, 0);
  rotate(leg.paw, 0);
}

function solveLeg(leg: Leg, y: number, z: number, ankleBend: number, pawPitch: number): void {
  const { front, upper, lower, ankle, paw } = leg;
  // Hold the foot level in stance. Position the ankle from the foot target,
  // then solve the shoulder and carpus or hip and hock in the sagittal plane.
  const ankleAngle = ankle.angle + ankleBend;
  const ankleY = y + ankle.length * Math.cos(ankleAngle);
  const ankleZ = z - ankle.length * Math.sin(ankleAngle);
  const reach = Math.hypot(ankleY, ankleZ);
  const scale = Math.max(1, Math.min(1.055, reach / (upper.length + lower.length)));
  extension(leg, scale);
  const a = upper.length * scale;
  const b = lower.length * scale;
  const distance = Math.min(a + b - 1e-6, Math.max(Math.abs(a - b) + 1e-6, reach));
  const angle = Math.atan2(ankleZ, -ankleY);
  const kneeOffset = Math.acos(
    Math.max(-1, Math.min(1, (a * a + distance ** 2 - b * b) / (2 * a * distance))),
  );
  const upperAngle = angle + (front ? kneeOffset : -kneeOffset);
  const lowerAngle = Math.atan2(
    distance * Math.sin(angle) - a * Math.sin(upperAngle),
    distance * Math.cos(angle) - a * Math.cos(upperAngle),
  );
  const upperTurn = upper.angle - upperAngle;
  const lowerTurn = lower.angle - lowerAngle;
  const ankleTurn = ankle.angle - ankleAngle;
  rotate(upper.node, upperTurn);
  rotate(lower.node, lowerTurn - upperTurn);
  rotate(ankle.node, ankleTurn - lowerTurn);
  rotate(paw, pawPitch - ankleTurn);
}

export class DromedaryRig {
  private constructor(
    private readonly neck: TransformNode,
    private readonly head: TransformNode,
    private readonly tail: TransformNode,
    private readonly legs: readonly Leg[],
  ) {}

  static bind(skeleton: Skeleton): DromedaryRig | undefined {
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
    const legs: Leg[] = [];
    for (const side of LEGS) {
      const upper = nodes.get(`Upper.${side}`);
      const lower = nodes.get(`Lower.${side}`);
      const ankle = nodes.get(`Ankle.${side}`);
      const paw = nodes.get(`Paw.${side}`);
      if (
        !upper ||
        !lower ||
        !ankle ||
        !paw ||
        upper.parent !== root ||
        lower.parent !== upper ||
        ankle.parent !== lower ||
        paw.parent !== ankle
      )
        return undefined;
      const links = [segment(upper, lower), segment(lower, ankle), segment(ankle, paw)] as const;
      if (links.some(({ length }) => !Number.isFinite(length) || length < 0.01)) return undefined;
      legs.push({
        front: side.startsWith('F'),
        upper: links[0],
        lower: links[1],
        ankle: links[2],
        paw,
        restY: links.reduce((sum, link) => sum + link.y, 0),
        restZ: links.reduce((sum, link) => sum + link.z, 0),
      });
    }
    return new DromedaryRig(neck, head, tail, legs);
  }

  apply(contact: AnimalContact, { phase, fold, offsetY }: DromedaryPose): void {
    const moving = isMoving(contact);
    const gait = gaitFor(contact);
    for (const [index, leg] of this.legs.entries()) {
      if (!moving && !fold) {
        resetLeg(leg);
        continue;
      }
      const cycle = (phase + gait.offsets[index]) % 1;
      const swingProgress = (cycle - gait.stance) / (1 - gait.stance);
      const swing = cycle >= gait.stance;
      const swingLift = moving && swing ? Math.sin(Math.PI * swingProgress) : 0;
      const travel = moving
        ? swing
          ? (-0.5 + swingProgress ** 2 * (3 - 2 * swingProgress)) * gait.stride
          : (0.5 - cycle / gait.stance) * gait.stride
        : 0;
      const tuck = leg.front ? -0.35 : 0.18;
      solveLeg(
        leg,
        leg.restY - offsetY + swingLift * gait.lift * (1 - fold),
        leg.restZ + travel * (1 - fold) + tuck * fold,
        swingLift * (leg.front ? -0.31 : 0.25) * (1 - fold) + (leg.front ? -1.35 : 1.28) * fold,
        swingLift * 0.2 * (1 - fold),
      );
    }
    const time = contact.observedTick / TICK_HZ;
    const cycle = phase * TAU;
    const resting = contact.activity === 'resting';
    const down = contact.activity === 'incapacitated';
    const neckPitch = moving ? Math.sin(cycle * 2) * 0.041 : Math.sin(time * 1.65) * 0.018;
    rotate(
      this.neck,
      (neckPitch + (resting ? 0.1 : 0)) * (1 - fold) + 0.105 * fold,
      moving ? Math.sin(cycle) * 0.04 : 0,
      moving ? Math.sin(cycle) * 0.03 : 0,
    );
    rotate(this.head, -neckPitch * (1 - fold) + (down ? 0.22 : -0.04) * fold);
    rotate(
      this.tail,
      0.06 * fold,
      Math.sin(moving ? cycle + 0.7 : time * 1.8) * (moving ? 0.16 : 0.05) * (1 - fold) -
        0.1 * fold,
      0.69 * fold,
    );
  }
}
