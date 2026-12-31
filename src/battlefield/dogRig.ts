import { Quaternion, type Skeleton, type TransformNode } from '@babylonjs/core';
import { TICK_HZ, type AnimalContact } from '../../packages/contracts/src/index.js';
import { ANIMAL_LOW_POSE_DROP_FRACTION } from '../../packages/simulation/src/animalProfiles.js';

const LEGS = ['FL', 'FR', 'HL', 'HR'] as const;
const TAU = Math.PI * 2;
const DOWN_ROLL = 0.06;

interface Gait {
  readonly offsets: readonly [number, number, number, number];
  readonly stance: number;
  readonly stride: number;
  readonly lift: number;
}

const WALK: Gait = { offsets: [0.25, 0.75, 0, 0.5], stance: 0.71, stride: 0.24, lift: 0.052 };
const TROT: Gait = { offsets: [0, 0.5, 0.5, 0], stance: 0.54, stride: 0.32, lift: 0.083 };

function isMoving(contact: AnimalContact): boolean {
  return (
    contact.activity !== 'incapacitated' &&
    contact.gait !== 'stand' &&
    contact.speedMetersPerSecond > 0.01
  );
}

function gaitFor(contact: AnimalContact): Gait {
  return contact.gait === 'walk' ? WALK : TROT;
}

function attackPulse(contact: AnimalContact): number {
  return contact.activity === 'attacking'
    ? Math.max(0, Math.sin((contact.observedTick / TICK_HZ) * TAU * 2.8))
    : 0;
}

export function dogRootPose(
  contact: AnimalContact,
  phase: number,
): { offsetY: number; roll: number } {
  if (contact.activity === 'incapacitated')
    return {
      offsetY: -contact.body.withersHeightMeters * ANIMAL_LOW_POSE_DROP_FRACTION,
      roll: DOWN_ROLL,
    };
  return {
    offsetY: isMoving(contact)
      ? -0.008 + Math.abs(Math.sin(phase * TAU * 2)) * 0.018
      : -attackPulse(contact) * 0.024,
    roll: 0,
  };
}

/** Advance only by observed travel. Repeated renders of a paused tick share a pose. */
export class DogStepCycle {
  private last?: AnimalContact;
  phase = 0;

  sample(contact: AnimalContact): number {
    const previous = this.last;
    this.last = contact;
    if (!isMoving(contact) || !previous || contact.observedTick < previous.observedTick) {
      this.phase = 0;
    } else if (contact.observedTick > previous.observedTick) {
      const { x, z } = contact.positionMeters;
      const { stance, stride } = gaitFor(contact);
      this.phase =
        (this.phase +
          (Math.hypot(x - previous.positionMeters.x, z - previous.positionMeters.z) * stance) /
            stride) %
        1;
    }
    return this.phase;
  }
}

interface Segment {
  readonly node: TransformNode;
  readonly y: number;
  readonly z: number;
  readonly length: number;
  readonly angle: number;
}

interface DogLeg {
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

function rotate(node: TransformNode, pitch: number, yaw = 0): void {
  Quaternion.FromEulerAnglesToRef(
    pitch,
    yaw,
    0,
    (node.rotationQuaternion ??= Quaternion.Identity()),
  );
}

function resetLeg({ upper, lower, ankle, paw }: DogLeg): void {
  lower.node.position.y = upper.y;
  lower.node.position.z = upper.z;
  ankle.node.position.y = lower.y;
  ankle.node.position.z = lower.z;
  rotate(upper.node, 0);
  rotate(lower.node, 0);
  rotate(ankle.node, 0);
  rotate(paw, 0);
}

function solveLeg(
  { front, upper, lower, ankle, paw }: DogLeg,
  y: number,
  z: number,
  ankleBend: number,
  pawPitch: number,
): void {
  // Place the ankle one distal link behind the paw target, then solve the
  // shoulder/elbow or hip/stifle pair. The fore elbow points back and the
  // rear stifle points forward, giving each hock room to fold in swing.
  const ankleAngle = ankle.angle + ankleBend;
  const ankleY = y + ankle.length * Math.cos(ankleAngle);
  const ankleZ = z - ankle.length * Math.sin(ankleAngle);
  const reach = Math.hypot(ankleY, ankleZ);
  // Skin at the shoulder and stifle yields slightly under extension.
  const extension = Math.max(1, Math.min(1.09, reach / (upper.length + lower.length)));
  lower.node.position.y = upper.y * extension;
  lower.node.position.z = upper.z * extension;
  ankle.node.position.y = lower.y * extension;
  ankle.node.position.z = lower.z * extension;
  const a = upper.length * extension;
  const b = lower.length * extension;
  const distance = Math.min(a + b - 1e-6, Math.max(Math.abs(a - b) + 1e-6, reach));
  const angle = Math.atan2(ankleZ, -ankleY);
  const elbowOffset = Math.acos(
    Math.max(-1, Math.min(1, (a * a + distance ** 2 - b * b) / (2 * a * distance))),
  );
  const upperAngle = angle + (front ? -elbowOffset : elbowOffset);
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

export class DogRig {
  private constructor(
    private readonly neck: TransformNode,
    private readonly head: TransformNode,
    private readonly tail: TransformNode,
    private readonly legs: readonly DogLeg[],
  ) {}

  static bind(skeleton: Skeleton): DogRig | undefined {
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
    const legs: DogLeg[] = [];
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
      const segments = [segment(upper, lower), segment(lower, ankle), segment(ankle, paw)] as const;
      if (segments.some(({ length }) => !Number.isFinite(length) || length < 0.01))
        return undefined;
      legs.push({
        front: side.startsWith('F'),
        upper: segments[0],
        lower: segments[1],
        ankle: segments[2],
        paw,
        restY: segments.reduce((sum, link) => sum + link.y, 0),
        restZ: segments.reduce((sum, link) => sum + link.z, 0),
      });
    }
    return new DogRig(neck, head, tail, legs);
  }

  apply(contact: AnimalContact, phase: number, rootOffsetY: number): void {
    const down = contact.activity === 'incapacitated';
    const resting = contact.activity === 'resting';
    const moving = isMoving(contact);
    const attacking = contact.activity === 'attacking';
    const gait = gaitFor(contact);
    for (const [index, leg] of this.legs.entries()) {
      if (down) {
        solveLeg(
          leg,
          leg.restY - rootOffsetY + 0.013,
          leg.restZ + (leg.front ? 0.13 : 0.08),
          leg.front ? 0.5 : 0.95,
          0.08,
        );
      } else if (moving) {
        const cycle = (phase + gait.offsets[index]) % 1;
        const swing = cycle >= gait.stance;
        const progress = (cycle - gait.stance) / (1 - gait.stance);
        const lift = swing ? Math.sin(Math.PI * progress) : 0;
        const step = swing
          ? -0.5 + progress * progress * (3 - 2 * progress)
          : 0.5 - cycle / gait.stance;
        solveLeg(
          leg,
          leg.restY - rootOffsetY + lift * gait.lift,
          leg.restZ + step * gait.stride,
          step * 0.28 + lift * (leg.front ? 0.24 : -0.24),
          lift * 0.24,
        );
      } else if (attacking) {
        // A stationary attack dips the shoulder and head while all paws bear weight.
        solveLeg(leg, leg.restY - rootOffsetY, leg.restZ, 0, 0);
      } else resetLeg(leg);
    }
    const idle = contact.observedTick / TICK_HZ;
    const swing = Math.sin(phase * TAU);
    const attack = attackPulse(contact);
    const neckPitch = -0.06 * attack + (moving ? swing * 0.065 : 0.018 * Math.sin(idle * 2));
    const headPitch = 0.11 * attack - (moving ? swing * 0.042 : 0);
    const tailYaw = Math.sin(moving ? phase * TAU + 0.7 : idle * 4) * (moving ? 0.26 : 0.11);
    rotate(this.neck, down ? 0.41 : resting ? 0.18 : neckPitch);
    rotate(
      this.head,
      down ? 0.25 : resting ? 0.08 : headPitch,
      down ? 0.17 : 0.055 * Math.sin(idle * 1.8),
    );
    rotate(
      this.tail,
      down ? -0.68 : resting ? -0.16 : moving ? 0.11 * swing : 0,
      down ? 0.26 : tailYaw,
    );
  }
}
