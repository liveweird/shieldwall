import { Quaternion, type Skeleton, type TransformNode, type Vector3 } from '@babylonjs/core';
import type { AnimalContact } from '../../packages/contracts/src/index.js';

const LEGS = ['FL', 'FR', 'HL', 'HR'] as const;
type LegSide = (typeof LEGS)[number];
const TAU = Math.PI * 2;
const MAX_LEG_EXTENSION = 1.09;
const MAX_FOOTING_ADJUSTMENT_METERS = 0.18;
const MAX_STANCE_TURN_RADIANS = 0.15;
const MAX_STANCE_LATERAL_METERS = 0.12;

interface HoofPoint {
  readonly x: number;
  readonly z: number;
}

interface HoofTrack {
  readonly cycle: number;
  anchor?: HoofPoint;
  swing?: { readonly start: HoofPoint; readonly travel: number };
}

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

function fromHorse(point: HoofPoint, contact: AnimalContact): HoofPoint {
  const { x, z } = contact.positionMeters;
  const cos = Math.cos(contact.facingRadians);
  const sin = Math.sin(contact.facingRadians);
  return { x: x + cos * point.x + sin * point.z, z: z - sin * point.x + cos * point.z };
}

function toHorse(point: HoofPoint, contact: AnimalContact): HoofPoint {
  const x = point.x - contact.positionMeters.x;
  const z = point.z - contact.positionMeters.z;
  const cos = Math.cos(contact.facingRadians);
  const sin = Math.sin(contact.facingRadians);
  return { x: cos * x - sin * z, z: sin * x + cos * z };
}

/** Drive the fitted hoof cycle by travel between observed ticks. */
export class HorseStepCycle {
  private last?: AnimalContact;
  private cycles = 0;
  private readonly hooves: HoofTrack[] = [];
  private travelPerStance?: number;
  private pivotStart?: AnimalContact;
  stepping = false;

  get phase(): number {
    return this.cycles % 1;
  }

  sample(contact: AnimalContact): number {
    const previous = this.last;
    this.last = contact;
    const advances = !!previous && contact.observedTick > previous.observedTick;
    const bearingDelta = advances ? contact.facingRadians - previous.facingRadians : 0;
    const turn = Math.abs(Math.atan2(Math.sin(bearingDelta), Math.cos(bearingDelta)));
    // Both assets can pose the same observation while the clock is paused.
    if (
      previous?.observedTick === contact.observedTick &&
      previous.positionMeters.x === contact.positionMeters.x &&
      previous.positionMeters.z === contact.positionMeters.z &&
      previous.facingRadians === contact.facingRadians &&
      previous.gait === contact.gait &&
      previous.activity === contact.activity &&
      previous.speedMetersPerSecond === contact.speedMetersPerSecond
    )
      return this.phase;
    const moving = isMoving(contact);
    const pivoting = contact.activity !== 'incapacitated' && !moving && turn > 1e-6;
    this.pivotStart =
      pivoting && !this.stepping && turn <= MAX_STANCE_TURN_RADIANS ? previous : undefined;
    this.stepping = moving || pivoting;
    if (!this.stepping || !advances) {
      this.cycles = 0;
      this.hooves.length = 0;
      this.travelPerStance = undefined;
    } else {
      const { x, z } = contact.positionMeters;
      const travel = Math.hypot(x - previous.positionMeters.x, z - previous.positionMeters.z);
      const gait = gaitFor(contact.gait);
      const fraction = Math.max(travel / gait.stanceTravel, turn / MAX_STANCE_TURN_RADIANS);
      // Replant as the body turns even if the group makes little forward progress.
      this.cycles += fraction * gait.stance;
      if (fraction > 0) this.travelPerStance = travel / fraction;
      if (contact.gait !== previous.gait) {
        this.hooves.length = 0;
        if (fraction === 0) this.travelPerStance = undefined;
      }
    }
    return this.phase;
  }

  stanceTravel(gait: Gait): number {
    return this.travelPerStance ?? gait.stanceTravel;
  }

  placeHoof(
    contact: AnimalContact,
    gait: Gait,
    index: number,
    neutral: HoofPoint,
    nominal: HoofPoint,
    swing: number | undefined,
  ): HoofPoint {
    const cycle = Math.floor(this.cycles + gait.offsets[index]);
    const previous = this.hooves[index];
    let track = previous;
    if (track?.cycle !== cycle) {
      track = { cycle };
      this.hooves[index] = track;
    }
    const travel = this.stanceTravel(gait);
    if (!track.anchor && this.pivotStart) track.anchor = fromHorse(neutral, this.pivotStart);
    if (swing !== undefined) {
      // Keep the release and touchdown targets through the swing even if the
      // next observed turn changes cadence and the predicted forward stride.
      track.swing ??= {
        start: track.anchor
          ? toHorse(track.anchor, contact)
          : { x: neutral.x, z: neutral.z - 0.5 * travel },
        travel,
      };
      const { start } = track.swing;
      const finishZ = neutral.z + 0.5 * track.swing.travel;
      const blend = swing ** 2 * (3 - 2 * swing);
      return {
        x: start.x + (neutral.x - start.x) * blend,
        z: start.z + (finishZ - start.z) * blend,
      };
    }
    if (!track.anchor) {
      const completedTravel = previous?.cycle === cycle - 1 ? previous.swing?.travel : undefined;
      const touchdown =
        completedTravel === undefined
          ? nominal
          : { x: nominal.x, z: nominal.z + 0.5 * (completedTravel - travel) };
      track.anchor = fromHorse(touchdown, contact);
    }
    const anchor = toHorse(track.anchor, contact);
    const maxForward = gait.stanceTravel * 0.5 + MAX_STANCE_LATERAL_METERS;
    const x = Math.max(
      neutral.x - MAX_STANCE_LATERAL_METERS,
      Math.min(neutral.x + MAX_STANCE_LATERAL_METERS, anchor.x),
    );
    const z = Math.max(neutral.z - maxForward, Math.min(neutral.z + maxForward, anchor.z));
    // Let an unreachable anchor slip to the reach boundary instead of stretching the limb.
    if (x !== anchor.x || z !== anchor.z) track.anchor = fromHorse({ x, z }, contact);
    return { x, z };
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

function solveLeg(leg: HorseLeg, y: number, z: number, hoofPitch: number, lateral = 0): void {
  // With translation-only bind joints, both links can be solved in the YZ plane.
  // The carpus bends forward and the hock bends back. Their signs must differ.
  const sagittalY = lateral === 0 ? y : -Math.hypot(y, lateral);
  const desired = Math.hypot(sagittalY, z);
  // Allow for the distal joints extending under load. This also accommodates
  // the existing rider and saddle bounce when the opposite hoof is in swing.
  const scale = Math.min(
    MAX_LEG_EXTENSION,
    Math.max(1, (desired + 0.00001) / (leg.upperLength + leg.lowerLength)),
  );
  legReach(leg, scale);
  const upperLength = leg.upperLength * scale;
  const lowerLength = leg.lowerLength * scale;
  const angle = Math.atan2(z, -sagittalY);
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
  pitch(leg.lower, lowerTurn);
  if (Math.abs(lateral) < 1e-8) {
    pitch(leg.upper, upperTurn);
    pitch(leg.hoof, hoofPitch - upperTurn - lowerTurn);
  } else {
    // Roll the leg's sagittal plane about its hip. Undo that roll at the hoof
    // to keep a level sole in stance and preserve the toe's swing pitch.
    const roll = Quaternion.FromEulerAngles(0, 0, Math.atan2(lateral, -y));
    const upperPitch = Quaternion.FromEulerAngles(upperTurn, 0, 0);
    const totalPitch = Quaternion.FromEulerAngles(upperTurn + lowerTurn, 0, 0);
    leg.upper.rotationQuaternion = roll.multiply(upperPitch);
    leg.hoof.rotationQuaternion = roll
      .multiply(totalPitch)
      .conjugate()
      .multiply(Quaternion.FromEulerAngles(hoofPitch, 0, 0));
  }
}

type GroundHeight = (x: number, z: number) => number | undefined;

function hoofGroundOffset(
  foot: HoofPoint,
  contact: AnimalContact,
  heightAt: GroundHeight | undefined,
): number {
  if (!heightAt) return 0;
  const { x, z } = fromHorse(foot, contact);
  const y = contact.positionMeters.y;
  const height = heightAt(x, z);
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
        hoof.parent !== lower ||
        Math.abs(lower.position.x) > 0.001 ||
        Math.abs(hoof.position.x) > 0.001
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
    steps?: HorseStepCycle,
  ): number {
    const down = contact.activity === 'incapacitated';
    const rest = contact.activity === 'resting';
    const moving = steps?.stepping ?? isMoving(contact);
    const gait = gaitFor(contact.gait);
    const stride = steps?.stanceTravel(gait) ?? gait.stanceTravel;
    const amplitude = Math.min(
      1,
      Math.max(contact.speedMetersPerSecond / 0.9, 1 - stride / gait.stanceTravel),
    );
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
        const neutral = {
          x: leg.upper.position.x + leg.lowerOffset.x + leg.hoofOffset.x,
          z: leg.upper.position.z + leg.restZ,
        };
        const nominal = { x: neutral.x, z: neutral.z + (moving ? step * stride : 0) };
        const foot =
          moving && steps
            ? steps.placeHoof(
                contact,
                gait,
                index,
                neutral,
                nominal,
                swing ? swingPhase : undefined,
              )
            : nominal;
        const forward = foot.z - leg.upper.position.z;
        const lateral = foot.x - neutral.x;
        const lift = swing ? Math.sin(Math.PI * swingPhase) : 0;
        const groundOffset = hoofGroundOffset(foot, contact, groundHeight);
        return {
          leg,
          forward,
          lateral,
          lift,
          groundOffset,
          height: leg.restY + groundOffset + lift * gait.lift * amplitude,
        };
      });
      const hasUnevenFooting = placements.some(
        ({ groundOffset }) => Math.abs(groundOffset) > 0.001,
      );
      if (hasUnevenFooting || placements.some(({ lateral }) => Math.abs(lateral) > 0.001)) {
        // Settle the whole body slightly if a downhill hoof would otherwise hang in the air.
        // Tack, riders and draw shafts consume the same resulting offset.
        let reachableOffset = rootOffsetY;
        for (const { leg, forward, lateral, height } of placements) {
          const reach = MAX_LEG_EXTENSION * (leg.upperLength + leg.lowerLength);
          const vertical = Math.sqrt(Math.max(0, reach ** 2 - forward ** 2 - lateral ** 2));
          reachableOffset = Math.min(reachableOffset, height + vertical - 0.00001);
        }
        rootOffsetY = Math.max(rootOffsetY - MAX_FOOTING_ADJUSTMENT_METERS, reachableOffset);
      }
      for (const { leg, forward, lateral, lift, height } of placements) {
        if (moving || hasUnevenFooting)
          solveLeg(leg, height - rootOffsetY, forward, lift * 0.28, lateral);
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
