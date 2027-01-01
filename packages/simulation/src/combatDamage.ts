import type {
  CharacterCondition,
  LivingEntity,
  OwnFatality,
  Wound,
  WoundKind,
  WoundRegion,
} from '../../contracts/src/index.js';

const WOUND_LIMIT = 256;
const HEAD_INCAPACITY_THRESHOLD = 0.72;
const IDENTIFIER = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/;
const REGIONS = new Set<WoundRegion>([
  'head',
  'torso',
  'left-arm',
  'right-arm',
  'left-leg',
  'right-leg',
]);
const KINDS = new Set<WoundKind>(['cut', 'puncture', 'blunt', 'burn']);

interface DamageProposalBase {
  readonly sourceId: string;
  readonly targetId: string;
  readonly sequence: number;
  readonly region: WoundRegion;
  readonly severity: number;
}

export type DamageProposal = DamageProposalBase &
  (
    | {
        readonly sourceKind: 'melee' | 'arrow';
        readonly attackerId: string;
        readonly kind: WoundKind;
      }
    | {
        readonly sourceKind: 'animal';
        readonly attackerId: string;
        readonly kind: WoundKind;
      }
    | {
        readonly sourceKind: 'fire';
        readonly attackerId?: never;
        readonly kind: 'burn';
        readonly region: 'torso';
      }
  );

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

function compareIdentifiers(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function hash32(input: string): number {
  let value = 0x811c9dc5;
  for (let index = 0; index < input.length; index += 1) {
    value ^= input.charCodeAt(index);
    value = Math.imul(value, 0x01000193);
  }
  return value >>> 0;
}

export function woundBleedingRate(wound: Pick<Wound, 'kind' | 'severity'>): number {
  if (wound.kind === 'cut') return wound.severity * 0.00009;
  if (wound.kind === 'puncture') return wound.severity * 0.000065;
  return 0;
}

function bleedingRate(condition: CharacterCondition): number {
  let rate = 0;
  for (const wound of condition.wounds) {
    rate += woundBleedingRate(wound);
  }
  return rate;
}

function traumaIncapacitating(condition: CharacterCondition): boolean {
  let systemic = 0;
  let head = 0;
  let torso = 0;
  for (const wound of condition.wounds) {
    systemic += wound.severity;
    if (wound.region === 'head') head += wound.severity;
    if (wound.region === 'torso') torso += wound.severity;
  }
  return (
    head >= HEAD_INCAPACITY_THRESHOLD ||
    torso >= 0.9 ||
    systemic >= 1.8 ||
    (condition.bloodLossFraction ?? 0) >= 0.42
  );
}

/** Incapacity is explicit and latched; older conditions remain valid and active. */
export function isIncapacitated(condition: CharacterCondition): boolean {
  return condition.incapacitated === true;
}

function proposalKey(proposal: DamageProposal): string {
  return `${proposal.sourceKind}|${proposal.sourceId}|${proposal.sequence}`;
}

function proposalFingerprint(proposal: DamageProposal): string {
  return [
    proposal.attackerId,
    proposal.targetId,
    proposal.region,
    proposal.kind,
    proposal.severity,
  ].join('|');
}

function compareProposals(a: DamageProposal, b: DamageProposal): number {
  return (
    compareIdentifiers(a.attackerId ?? a.sourceId, b.attackerId ?? b.sourceId) ||
    compareIdentifiers(a.targetId, b.targetId) ||
    compareIdentifiers(a.sourceKind, b.sourceKind) ||
    compareIdentifiers(a.sourceId, b.sourceId) ||
    a.sequence - b.sequence
  );
}

function validateIdentifier(value: string, name: string): void {
  if (!IDENTIFIER.test(value)) throw new RangeError(`${name} must be a valid identifier.`);
}

function validateProposal(proposal: DamageProposal): void {
  validateIdentifier(proposal.sourceId, 'Damage sourceId');
  if (proposal.sourceKind === 'fire') {
    if (
      proposal.attackerId !== undefined ||
      proposal.kind !== 'burn' ||
      proposal.region !== 'torso'
    )
      throw new RangeError('Fire damage requires a torso burn without an attacker.');
  } else {
    if (
      proposal.sourceKind !== 'melee' &&
      proposal.sourceKind !== 'arrow' &&
      proposal.sourceKind !== 'animal'
    )
      throw new RangeError('Damage source kind must be melee, arrow, animal or fire.');
    validateIdentifier(proposal.attackerId, 'Damage attackerId');
  }
  validateIdentifier(proposal.targetId, 'Damage targetId');
  if (!Number.isSafeInteger(proposal.sequence) || proposal.sequence < 0) {
    throw new RangeError('Damage sequence must be a non-negative safe integer.');
  }
  if (!REGIONS.has(proposal.region)) throw new RangeError('Damage region must be valid.');
  if (!KINDS.has(proposal.kind)) throw new RangeError('Damage kind must be valid.');
  if (!Number.isFinite(proposal.severity) || proposal.severity <= 0 || proposal.severity > 1) {
    throw new RangeError('Damage severity must be greater than zero and at most one.');
  }
}

function uniqueWoundId(
  existing: ReadonlySet<string>,
  seed: number,
  proposal: DamageProposal,
  tick: number,
): string {
  const stem = `${proposal.sourceKind}-${hash32(
    `${seed}|${proposal.sourceId}|${proposal.targetId}|${tick}|${proposal.sequence}`,
  ).toString(36)}`;
  if (!existing.has(stem)) return stem;
  for (let collision = 1; collision < 1_000_000; collision += 1) {
    const candidate = `${stem}-${collision.toString(36)}`;
    if (!existing.has(candidate)) return candidate;
  }
  throw new RangeError('Unable to allocate a unique damage wound identifier.');
}

/** Shared deterministic wound, bleeding, and incapacity authority. */
export class CombatDamage {
  private readonly lastConditionTick = new Map<string, number>();
  private readonly committed = new Map<string, string>();
  private readonly fireWounds = new Map<string, string>();
  private readonly fatalities?: Map<string, OwnFatality>;

  constructor(
    private readonly seed: number,
    private readonly reserveFireWound = false,
    classifyCriticalImpacts = false,
  ) {
    if (!Number.isSafeInteger(seed)) throw new RangeError('Damage seed must be a safe integer.');
    if (classifyCriticalImpacts) this.fatalities = new Map();
  }

  initialize(entities: readonly LivingEntity[]): void {
    this.lastConditionTick.clear();
    this.committed.clear();
    this.fireWounds.clear();
    this.fatalities?.clear();
    for (const entity of entities) this.lastConditionTick.set(entity.entityId, 0);
  }

  fatalityFor(entityId: string): Readonly<OwnFatality> | undefined {
    return this.fatalities?.get(entityId);
  }

  beginTick(tick: number, entities: readonly LivingEntity[]): readonly string[] {
    this.validateTick(tick);
    const newlyIncapacitated = new Set<string>();
    for (const entity of [...entities].sort((a, b) => compareIdentifiers(a.entityId, b.entityId))) {
      const condition = entity.condition;
      if (!condition || isIncapacitated(condition)) continue;
      const previousTick = this.lastConditionTick.get(entity.entityId) ?? tick;
      if (tick <= previousTick) continue;
      condition.bloodLossFraction = clamp(
        (condition.bloodLossFraction ?? 0) + bleedingRate(condition) * (tick - previousTick),
        0,
        1,
      );
      this.lastConditionTick.set(entity.entityId, tick);
      if (traumaIncapacitating(condition)) {
        this.incapacitate(entity, tick, newlyIncapacitated);
      }
    }
    return [...newlyIncapacitated].sort(compareIdentifiers);
  }

  applyImpacts(
    tick: number,
    entities: readonly LivingEntity[],
    proposals: readonly DamageProposal[],
    animalAttackerIds: ReadonlySet<string> = new Set(),
  ): readonly string[] {
    this.validateTick(tick);
    const byId = new Map<string, LivingEntity>();
    for (const entity of entities) {
      if (byId.has(entity.entityId)) {
        throw new RangeError(`Duplicate damage entity ${entity.entityId}.`);
      }
      byId.set(entity.entityId, entity);
    }

    const pending = new Map<string, DamageProposal>();
    for (const proposal of proposals) {
      validateProposal(proposal);
      if (proposal.sourceKind === 'fire' && !this.reserveFireWound)
        throw new RangeError('Fire damage requires the fire ruleset.');
      if (
        proposal.sourceKind !== 'fire' &&
        !byId.has(proposal.attackerId) &&
        !(proposal.sourceKind === 'animal' && animalAttackerIds.has(proposal.attackerId))
      ) {
        throw new RangeError(`Unknown damage attacker ${proposal.attackerId}.`);
      }
      const target = byId.get(proposal.targetId);
      if (!target?.condition) throw new RangeError(`Unknown damage target ${proposal.targetId}.`);
      const key = proposalKey(proposal);
      const fingerprint = proposalFingerprint(proposal);
      const priorFingerprint = this.committed.get(key);
      if (priorFingerprint !== undefined) {
        if (priorFingerprint !== fingerprint) {
          throw new RangeError(`Conflicting committed damage proposal ${key}.`);
        }
        continue;
      }
      const duplicate = pending.get(key);
      if (duplicate && proposalFingerprint(duplicate) !== fingerprint) {
        throw new RangeError(`Conflicting damage proposal ${key}.`);
      }
      pending.set(key, proposal);
    }

    const ordered = [...pending.values()].sort(compareProposals);
    const counts = new Map<string, number>();
    const newFireWounds = new Set<string>();
    for (const proposal of ordered) {
      const target = byId.get(proposal.targetId)!;
      if (isIncapacitated(target.condition!)) continue;
      if (proposal.sourceKind === 'fire') {
        if (this.fireWounds.has(proposal.targetId) || newFireWounds.has(proposal.targetId))
          continue;
        newFireWounds.add(proposal.targetId);
      }
      counts.set(proposal.targetId, (counts.get(proposal.targetId) ?? 0) + 1);
    }
    for (const [targetId, count] of counts) {
      const woundCount = byId.get(targetId)!.condition!.wounds.length;
      const reserved =
        this.reserveFireWound && !this.fireWounds.has(targetId) && !newFireWounds.has(targetId)
          ? 1
          : 0;
      if (woundCount + count > WOUND_LIMIT - reserved) {
        throw new RangeError(`Damage wounds for ${targetId} exceed the authoritative limit.`);
      }
    }

    for (const proposal of ordered) {
      this.committed.set(proposalKey(proposal), proposalFingerprint(proposal));
    }
    const newlyIncapacitated = new Set<string>();
    const byTarget = new Map<string, DamageProposal[]>();
    for (const proposal of ordered) {
      const target = byId.get(proposal.targetId)!;
      if (isIncapacitated(target.condition!)) continue;
      const targetProposals = byTarget.get(proposal.targetId) ?? [];
      targetProposals.push(proposal);
      byTarget.set(proposal.targetId, targetProposals);
    }
    for (const [targetId, targetProposals] of [...byTarget].sort(([a], [b]) =>
      compareIdentifiers(a, b),
    )) {
      const target = byId.get(targetId)!;
      const condition = target.condition!;
      const ids = new Set(condition.wounds.map(({ woundId }) => woundId));
      for (const proposal of targetProposals) {
        if (proposal.sourceKind === 'fire') {
          const burn = condition.wounds.find(
            ({ woundId }) => woundId === this.fireWounds.get(targetId),
          );
          if (burn) {
            burn.severity = clamp(burn.severity + proposal.severity, 0, 1);
            continue;
          }
        }
        const woundId = uniqueWoundId(ids, this.seed, proposal, tick);
        ids.add(woundId);
        if (proposal.sourceKind === 'fire') this.fireWounds.set(targetId, woundId);
        condition.wounds.push({
          woundId,
          region: proposal.region,
          kind: proposal.kind,
          severity: proposal.severity,
        });
        // Classify only a fresh qualifying impact. The first in canonical order owns the record.
        if (
          this.fatalities &&
          (proposal.sourceKind === 'melee' || proposal.sourceKind === 'arrow') &&
          proposal.region === 'head' &&
          (proposal.kind === 'cut' || proposal.kind === 'puncture') &&
          proposal.severity >= HEAD_INCAPACITY_THRESHOLD &&
          !this.fatalities.has(targetId)
        ) {
          this.fatalities.set(targetId, { entityId: targetId, woundId, tick });
        }
      }
      if (traumaIncapacitating(condition)) {
        this.incapacitate(target, tick, newlyIncapacitated);
      }
    }
    return [...newlyIncapacitated].sort(compareIdentifiers);
  }

  private validateTick(tick: number): void {
    if (!Number.isSafeInteger(tick) || tick < 0) throw new RangeError('Damage tick must be valid.');
  }

  private incapacitate(entity: LivingEntity, tick: number, newly: Set<string>): void {
    if (!entity.condition || entity.condition.incapacitated) return;
    entity.condition.incapacitated = true;
    entity.meleeState = { phase: 'incapacitated', phaseStartedTick: tick };
    newly.add(entity.entityId);
  }
}
