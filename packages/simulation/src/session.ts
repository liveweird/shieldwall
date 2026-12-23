import {
  ContractError,
  SCHEMA_VERSION,
  TICK_HZ,
  parseCommand,
  parseIdentifier,
  parseScenario,
  type Command,
  type CommandOutcome,
  type FactionObservation,
  type GroundPointMeters,
  type GroupMovementState,
  type GroupOrder,
  type Identifier,
  type LivingEntity,
  type ObservedGroup,
  type ReplayTrace,
  type Scenario,
  type Tick,
  type TraceCommand,
} from '../../contracts/src/index.js';
import { GROUP_SPEED_METERS_PER_SECOND, planFormationRoute, stepToward } from './movement.js';
import {
  CHARACTER_RADIUS_METERS,
  STATIC_SAFETY_METERS,
  distanceSquared,
  expandForFormation,
  pointInside,
  segmentEntersBounds,
  segmentsWithinDistance,
  type Segment,
} from './spatial.js';

export const LEGACY_SESSION_BUILD = 'm1-command-intent-v1';
export const MOVEMENT_SESSION_BUILD = 'm1-flat-movement-v1';
export const LEGACY_RULESET_ID = 'm1-command-v1';
export const MOVEMENT_RULESET_ID = 'm1-flat-movement-v1';
export const SESSION_BUILD = LEGACY_SESSION_BUILD;

interface GroupState {
  readonly groupId: Identifier;
  readonly factionId: Identifier;
  readonly memberIds: Identifier[];
  revision: number;
  activeOrder: GroupOrder;
  readonly offsets: GroundPointMeters[];
  centroid: GroundPointMeters;
  movement?: GroupMovementState;
  route: GroundPointMeters[];
}

interface CachedSubmission {
  readonly boundFactionId: Identifier;
  readonly canonicalCommand: string;
  readonly command: Command;
  outcome: CommandOutcome;
  readonly traceIndexes: number[];
}

interface PendingCommand {
  readonly cacheKey: string;
  readonly executeTick: Tick;
  readonly sequence: Tick;
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

function invalidScenario(...details: string[]): never {
  throw new ContractError('invalid-payload', details);
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const object = value as Record<string, unknown>;
    return `{${Object.keys(object)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(object[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

function cacheKey(factionId: Identifier, commandId: Identifier): string {
  return `${factionId}\u0000${commandId}`;
}

function formationGeometry(members: readonly LivingEntity[]) {
  const centroid = {
    x: members.reduce((sum, member) => sum + member.positionMeters.x, 0) / members.length,
    z: members.reduce((sum, member) => sum + member.positionMeters.z, 0) / members.length,
  };
  const offsets = members.map((member) => ({
    x: member.positionMeters.x - centroid.x,
    z: member.positionMeters.z - centroid.z,
  }));
  return { centroid, offsets };
}

function rejected(
  commandId: Identifier,
  tick: Tick,
  reason: Extract<CommandOutcome, { status: 'rejected' }>['reason'],
): CommandOutcome {
  return {
    schemaVersion: SCHEMA_VERSION,
    commandId,
    status: 'rejected',
    rejectedTick: tick,
    reason,
  };
}

/** Authoritative fixed-tick battle state. The ruleset selects intent-only or flat movement behavior. */
export class BattleSession {
  readonly battleId: Identifier;
  private readonly scenario: Scenario;
  private readonly factionIds: Set<Identifier>;
  private readonly entities: LivingEntity[];
  private readonly entityById = new Map<Identifier, LivingEntity>();
  private readonly movementEnabled: boolean;
  private readonly groups = new Map<Identifier, GroupState>();
  private readonly submissions = new Map<string, CachedSubmission>();
  private readonly pending: PendingCommand[] = [];
  private readonly traceCommands: TraceCommand[] = [];
  private currentTick: Tick = 0;
  private nextSequence: Tick = 0;

  constructor(battleId: string, value: unknown) {
    this.battleId = parseIdentifier(battleId);
    const parsed = parseScenario(value);
    validateScenarioReferences(parsed);
    this.scenario = clone(parsed);
    this.movementEnabled = this.scenario.rulesetId === MOVEMENT_RULESET_ID;
    this.factionIds = new Set(this.scenario.factionIds);
    this.entities = clone(this.scenario.entities);
    for (const entity of this.entities) this.entityById.set(entity.entityId, entity);
    for (const group of this.scenario.groups) {
      const members = group.memberIds.map((memberId) => this.entityById.get(memberId)!);
      const { centroid, offsets } = formationGeometry(members);
      this.groups.set(group.groupId, {
        groupId: group.groupId,
        factionId: group.factionId,
        memberIds: clone(group.memberIds),
        revision: 1,
        activeOrder: { kind: 'hold' },
        centroid,
        offsets,
        movement: this.movementEnabled ? { status: 'holding', changedTick: 0 } : undefined,
        route: [],
      });
    }
  }

  get tick(): Tick {
    return this.currentTick;
  }

  submit(boundFactionId: string, value: unknown): CommandOutcome {
    const authority = parseIdentifier(boundFactionId);
    const command = parseCommand(value);
    const canonicalCommand = canonicalJson(command);
    const key = cacheKey(authority, command.commandId);
    const existing = this.submissions.get(key);
    if (existing !== undefined) {
      if (existing.canonicalCommand !== canonicalCommand) {
        const outcome = rejected(command.commandId, this.currentTick, 'id-conflict');
        this.recordTrace(authority, command, outcome);
        return clone(outcome);
      }
      const traceIndex = this.recordTrace(authority, command, existing.outcome);
      existing.traceIndexes.push(traceIndex);
      return clone(existing.outcome);
    }

    const outcome = this.validateCommand(authority, command);
    const entry: CachedSubmission = {
      boundFactionId: authority,
      canonicalCommand,
      command: clone(command),
      outcome,
      traceIndexes: [],
    };
    this.submissions.set(key, entry);
    entry.traceIndexes.push(this.recordTrace(authority, command, outcome));

    if (outcome.status === 'accepted') {
      this.cancelSuperseded(command.groupId);
      this.pending.push({
        cacheKey: key,
        executeTick: outcome.executeTick,
        sequence: outcome.sequence,
      });
    }
    return clone(outcome);
  }

  advanceTicks(count: number): readonly CommandOutcome[] {
    if (
      !Number.isSafeInteger(count) ||
      count < 0 ||
      this.currentTick + count > Number.MAX_SAFE_INTEGER
    ) {
      throw new RangeError(
        'Tick count must be a nonnegative safe integer within the supported tick range.',
      );
    }
    const terminalOutcomes: CommandOutcome[] = [];
    for (let step = 0; step < count; step += 1) {
      this.currentTick += 1;
      terminalOutcomes.push(...this.executeCurrentTick());
      if (this.movementEnabled) this.advanceMovement();
    }
    return clone(terminalOutcomes);
  }

  commandOutcomes(factionId: string): readonly CommandOutcome[] {
    const authority = parseIdentifier(factionId);
    if (!this.factionIds.has(authority)) {
      throw new ContractError('invalid-payload', [`Unknown faction ${JSON.stringify(authority)}.`]);
    }
    return clone(
      [...this.submissions.values()]
        .filter((entry) => entry.boundFactionId === authority)
        .map((entry) => entry.outcome),
    );
  }

  observe(factionId: string): FactionObservation {
    if (!this.factionIds.has(factionId)) {
      throw new ContractError('invalid-payload', [`Unknown faction ${JSON.stringify(factionId)}.`]);
    }
    const ownEntities = this.entities.filter((entity) => entity.factionId === factionId);
    const ownGroups: ObservedGroup[] = [...this.groups.values()]
      .filter((group) => group.factionId === factionId)
      .map((group) => ({
        groupId: group.groupId,
        revision: group.revision,
        memberIds: clone(group.memberIds),
        activeOrder: clone(group.activeOrder),
        ...(group.movement === undefined ? {} : { movement: clone(group.movement) }),
      }));
    const enemyContacts =
      this.scenario.contactPolicy === 'all-visible-sandbox'
        ? this.entities
            .filter((entity) => entity.factionId !== factionId)
            .map((entity) => ({
              entityId: entity.entityId,
              observedTick: this.currentTick,
              visibility: 'visible' as const,
              positionMeters: clone(entity.positionMeters),
              ...(this.movementEnabled ? { facingRadians: entity.facingRadians } : {}),
            }))
        : [];

    return clone({
      schemaVersion: SCHEMA_VERSION,
      battleId: this.battleId,
      scenarioId: this.scenario.scenarioId,
      factionId,
      tick: this.currentTick,
      tickHz: TICK_HZ,
      ownEntities,
      ownGroups,
      enemyContacts,
      ...(this.movementEnabled
        ? {
            arenaBoundsMeters: clone(this.scenario.arenaBoundsMeters),
            obstacles: clone(this.scenario.obstacles ?? []),
          }
        : {}),
    });
  }

  exportTrace(): ReplayTrace {
    return clone({
      schemaVersion: SCHEMA_VERSION,
      battleId: this.battleId,
      build: this.movementEnabled ? MOVEMENT_SESSION_BUILD : LEGACY_SESSION_BUILD,
      rulesetId: this.scenario.rulesetId,
      seed: this.scenario.seed,
      initialScenario: this.scenario,
      commands: this.traceCommands,
      finalTick: this.currentTick,
      ...(this.movementEnabled
        ? {
            finalObservations: this.scenario.factionIds.map((factionId) => this.observe(factionId)),
          }
        : {}),
    });
  }

  private validateCommand(boundFactionId: string, command: Command): CommandOutcome {
    if (!this.factionIds.has(boundFactionId))
      return rejected(command.commandId, this.currentTick, 'unknown-faction');
    if (command.battleId !== this.battleId)
      return rejected(command.commandId, this.currentTick, 'wrong-battle');
    if (command.issuerFactionId !== boundFactionId)
      return rejected(command.commandId, this.currentTick, 'issuer-mismatch');
    const group = this.groups.get(command.groupId);
    if (group === undefined || group.factionId !== boundFactionId) {
      return rejected(command.commandId, this.currentTick, 'recipient-unavailable');
    }
    if (group.revision !== command.groupRevision)
      return rejected(command.commandId, this.currentTick, 'stale-group');
    if (command.order.kind === 'move' && !this.isInsideArena(command.order.destinationMeters)) {
      return rejected(command.commandId, this.currentTick, 'outside-arena');
    }
    const sequence = this.nextSequence;
    this.nextSequence += 1;
    return {
      schemaVersion: SCHEMA_VERSION,
      commandId: command.commandId,
      status: 'accepted',
      acceptedTick: this.currentTick,
      executeTick: this.currentTick + 1,
      sequence,
    };
  }

  private isInsideArena(point: { x: number; z: number }): boolean {
    const bounds = this.scenario.arenaBoundsMeters;
    return (
      point.x >= bounds.minX &&
      point.x <= bounds.maxX &&
      point.z >= bounds.minZ &&
      point.z <= bounds.maxZ
    );
  }

  private cancelSuperseded(groupId: Identifier): void {
    for (let index = this.pending.length - 1; index >= 0; index -= 1) {
      const pending = this.pending[index];
      const entry = this.submissions.get(pending.cacheKey);
      if (entry?.outcome.status !== 'accepted' || entry.command.groupId !== groupId) continue;
      this.updateOutcome(entry, {
        schemaVersion: SCHEMA_VERSION,
        commandId: entry.command.commandId,
        status: 'cancelled',
        acceptedTick: entry.outcome.acceptedTick,
        cancelledTick: this.currentTick,
        sequence: entry.outcome.sequence,
        reason: 'superseded',
      });
      this.pending.splice(index, 1);
    }
  }

  private executeCurrentTick(): CommandOutcome[] {
    const terminalOutcomes: CommandOutcome[] = [];
    const due: PendingCommand[] = [];
    for (let index = this.pending.length - 1; index >= 0; index -= 1) {
      if (this.pending[index].executeTick !== this.currentTick) continue;
      due.push(...this.pending.splice(index, 1));
    }
    due.sort((left, right) => left.sequence - right.sequence);
    for (const pending of due) {
      const entry = this.submissions.get(pending.cacheKey);
      if (entry?.outcome.status !== 'accepted') continue;
      const group = this.groups.get(entry.command.groupId);
      if (group === undefined || group.revision !== entry.command.groupRevision) {
        const outcome: CommandOutcome = {
          schemaVersion: SCHEMA_VERSION,
          commandId: entry.command.commandId,
          status: 'cancelled',
          acceptedTick: entry.outcome.acceptedTick,
          cancelledTick: this.currentTick,
          sequence: entry.outcome.sequence,
          reason: 'stale-group',
        };
        this.updateOutcome(entry, outcome);
        terminalOutcomes.push(outcome);
        continue;
      }
      group.activeOrder = clone(entry.command.order);
      if (this.movementEnabled) this.installMovementOrder(group, entry.command);
      const outcome: CommandOutcome = {
        schemaVersion: SCHEMA_VERSION,
        commandId: entry.command.commandId,
        status: 'executed',
        acceptedTick: entry.outcome.acceptedTick,
        executeTick: this.currentTick,
        sequence: entry.outcome.sequence,
      };
      this.updateOutcome(entry, outcome);
      terminalOutcomes.push(outcome);
    }
    return terminalOutcomes;
  }

  private installMovementOrder(group: GroupState, command: Command): void {
    if (command.order.kind === 'hold') {
      group.route = [];
      group.movement = {
        status: 'holding',
        changedTick: this.currentTick,
        commandId: command.commandId,
      };
      return;
    }
    const route = planFormationRoute(
      group.centroid,
      command.order.destinationMeters,
      group.offsets,
      this.scenario.arenaBoundsMeters,
      this.scenario.obstacles ?? [],
    );
    group.route = route ?? [];
    group.movement = route
      ? {
          status: route.length === 0 ? 'arrived' : 'moving',
          changedTick: this.currentTick,
          commandId: command.commandId,
        }
      : {
          status: 'blocked',
          changedTick: this.currentTick,
          commandId: command.commandId,
          reason: 'no-route',
        };
  }

  private advanceMovement(): void {
    const startPositions = new Map(
      this.entities.map((entity) => [
        entity.entityId,
        { x: entity.positionMeters.x, z: entity.positionMeters.z },
      ]),
    );
    const accepted = new Map<Identifier, Segment>();
    const orderedGroups = [...this.groups.values()].sort((left, right) =>
      left.groupId < right.groupId ? -1 : left.groupId > right.groupId ? 1 : 0,
    );
    for (const group of orderedGroups) {
      if (
        group.activeOrder.kind !== 'move' ||
        group.movement?.reason === 'no-route' ||
        group.route.length === 0
      )
        continue;
      const candidateCentroid = stepToward(
        group.centroid,
        group.route[0],
        GROUP_SPEED_METERS_PER_SECOND / TICK_HZ,
      );
      const memberIds = new Set(group.memberIds);
      const sweeps = group.memberIds.map((memberId, index) => ({
        memberId,
        from: startPositions.get(memberId)!,
        to: {
          x: candidateCentroid.x + group.offsets[index].x,
          z: candidateCentroid.z + group.offsets[index].z,
        },
      }));
      const staticMargin = CHARACTER_RADIUS_METERS + STATIC_SAFETY_METERS;
      const staticSafe = sweeps.every(
        (sweep) =>
          pointInside(
            {
              minX: this.scenario.arenaBoundsMeters.minX + CHARACTER_RADIUS_METERS,
              maxX: this.scenario.arenaBoundsMeters.maxX - CHARACTER_RADIUS_METERS,
              minZ: this.scenario.arenaBoundsMeters.minZ + CHARACTER_RADIUS_METERS,
              maxZ: this.scenario.arenaBoundsMeters.maxZ - CHARACTER_RADIUS_METERS,
            },
            sweep.to,
          ) &&
          (this.scenario.obstacles ?? []).every((obstacle) => {
            const bounds = obstacle.boundsMeters;
            return !segmentEntersBounds(sweep, {
              minX: bounds.minX - staticMargin,
              maxX: bounds.maxX + staticMargin,
              minZ: bounds.minZ - staticMargin,
              maxZ: bounds.maxZ + staticMargin,
            });
          }),
      );
      if (!staticSafe) {
        group.route = [];
        group.movement = {
          status: 'blocked',
          changedTick: this.currentTick,
          commandId: group.movement?.commandId,
          reason: 'no-route',
        };
        continue;
      }
      let occupied = false;
      for (const sweep of sweeps) {
        for (const entity of this.entities) {
          if (memberIds.has(entity.entityId)) continue;
          const start = startPositions.get(entity.entityId)!;
          if (
            segmentsWithinDistance(sweep, { from: start, to: start }, CHARACTER_RADIUS_METERS * 2)
          ) {
            occupied = true;
            break;
          }
          const otherSweep = accepted.get(entity.entityId);
          if (
            otherSweep &&
            segmentsWithinDistance(sweep, otherSweep, CHARACTER_RADIUS_METERS * 2)
          ) {
            occupied = true;
            break;
          }
        }
        if (occupied) break;
      }
      if (occupied) {
        if (group.movement?.status !== 'blocked' || group.movement.reason !== 'occupied') {
          group.movement = {
            status: 'blocked',
            changedTick: this.currentTick,
            commandId: group.movement?.commandId,
            reason: 'occupied',
          };
        }
        continue;
      }
      const dx = candidateCentroid.x - group.centroid.x;
      const dz = candidateCentroid.z - group.centroid.z;
      const moved = dx !== 0 || dz !== 0;
      const rawFacing = Math.atan2(dx, dz);
      const facing = rawFacing < 0 ? rawFacing + Math.PI * 2 : rawFacing;
      for (const sweep of sweeps) {
        const entity = this.entityById.get(sweep.memberId)!;
        entity.positionMeters = { x: sweep.to.x, y: 0, z: sweep.to.z };
        if (moved) entity.facingRadians = facing;
        accepted.set(sweep.memberId, sweep);
      }
      group.centroid = candidateCentroid;
      if (distanceSquared(candidateCentroid, group.route[0]) <= 1e-16) group.route.shift();
      const nextStatus = group.route.length === 0 ? 'arrived' : 'moving';
      if (group.movement?.status !== nextStatus) {
        group.movement = {
          status: nextStatus,
          changedTick: this.currentTick,
          commandId: group.movement?.commandId,
        };
      }
    }
  }

  private updateOutcome(entry: CachedSubmission, outcome: CommandOutcome): void {
    entry.outcome = outcome;
    for (const traceIndex of entry.traceIndexes) {
      this.traceCommands[traceIndex] = {
        ...this.traceCommands[traceIndex],
        outcome: clone(outcome),
      };
    }
  }

  private recordTrace(boundFactionId: string, command: Command, outcome: CommandOutcome): number {
    const index = this.traceCommands.length;
    this.traceCommands.push({
      receivedTick: this.currentTick,
      boundFactionId,
      command: clone(command),
      outcome: clone(outcome),
    });
    return index;
  }
}

function validateScenarioReferences(scenario: Scenario): void {
  if (scenario.rulesetId !== LEGACY_RULESET_ID && scenario.rulesetId !== MOVEMENT_RULESET_ID)
    invalidScenario('Expected a supported M1 rulesetId.');
  const movementEnabled = scenario.rulesetId === MOVEMENT_RULESET_ID;
  const bounds = scenario.arenaBoundsMeters;
  if (!(bounds.minX < bounds.maxX) || !(bounds.minZ < bounds.maxZ)) {
    invalidScenario('Arena minimum bounds must be less than maximum bounds.');
  }
  if (
    movementEnabled &&
    Object.values(bounds).some((coordinate) => Math.abs(coordinate) > 10_000)
  ) {
    invalidScenario('Flat movement arena coordinates must be within 10,000 metres of the origin.');
  }

  const factions = new Set(scenario.factionIds);
  const entityIds = new Set<Identifier>();
  const entities = new Map<Identifier, LivingEntity>();
  for (const entity of scenario.entities) {
    if (entityIds.has(entity.entityId))
      invalidScenario(`Duplicate entityId ${JSON.stringify(entity.entityId)}.`);
    entityIds.add(entity.entityId);
    entities.set(entity.entityId, entity);
    if (!factions.has(entity.factionId))
      invalidScenario(`Entity ${entity.entityId} references an unknown faction.`);
    if (entity.speciesId !== 'human')
      invalidScenario(`Entity ${entity.entityId} must use the initial human profile.`);
    if (
      entity.positionMeters.x - (movementEnabled ? CHARACTER_RADIUS_METERS : 0) < bounds.minX ||
      entity.positionMeters.x + (movementEnabled ? CHARACTER_RADIUS_METERS : 0) > bounds.maxX ||
      entity.positionMeters.z - (movementEnabled ? CHARACTER_RADIUS_METERS : 0) < bounds.minZ ||
      entity.positionMeters.z + (movementEnabled ? CHARACTER_RADIUS_METERS : 0) > bounds.maxZ
    ) {
      invalidScenario(`Entity ${entity.entityId} is outside the arena.`);
    }
    if (movementEnabled && entity.positionMeters.y !== 0)
      invalidScenario(`Entity ${entity.entityId} must start on the flat arena plane.`);
    if (movementEnabled) {
      for (const other of entities.values()) {
        if (
          other.entityId !== entity.entityId &&
          distanceSquared(entity.positionMeters, other.positionMeters) <
            (CHARACTER_RADIUS_METERS * 2) ** 2
        )
          invalidScenario(`Entity ${entity.entityId} overlaps another initial character.`);
      }
    }
  }

  if (!movementEnabled && scenario.obstacles !== undefined)
    invalidScenario('Legacy command scenarios cannot define movement obstacles.');
  const obstacleIds = new Set<Identifier>();
  for (const obstacle of scenario.obstacles ?? []) {
    if (obstacleIds.has(obstacle.obstacleId))
      invalidScenario(`Duplicate obstacleId ${JSON.stringify(obstacle.obstacleId)}.`);
    obstacleIds.add(obstacle.obstacleId);
    const obstacleBounds = obstacle.boundsMeters;
    if (
      !(obstacleBounds.minX < obstacleBounds.maxX) ||
      !(obstacleBounds.minZ < obstacleBounds.maxZ)
    )
      invalidScenario(`Obstacle ${obstacle.obstacleId} has invalid bounds.`);
    if (
      obstacleBounds.minX < bounds.minX ||
      obstacleBounds.maxX > bounds.maxX ||
      obstacleBounds.minZ < bounds.minZ ||
      obstacleBounds.maxZ > bounds.maxZ
    )
      invalidScenario(`Obstacle ${obstacle.obstacleId} is outside the arena.`);
    for (const entity of scenario.entities) {
      const nearestX = Math.max(
        obstacleBounds.minX,
        Math.min(entity.positionMeters.x, obstacleBounds.maxX),
      );
      const nearestZ = Math.max(
        obstacleBounds.minZ,
        Math.min(entity.positionMeters.z, obstacleBounds.maxZ),
      );
      if (
        (entity.positionMeters.x - nearestX) ** 2 + (entity.positionMeters.z - nearestZ) ** 2 <
        (CHARACTER_RADIUS_METERS + STATIC_SAFETY_METERS) ** 2
      )
        invalidScenario(
          `Entity ${entity.entityId} lacks starting clearance from obstacle ${obstacle.obstacleId}.`,
        );
    }
  }

  const groupIds = new Set<Identifier>();
  const membership = new Map<Identifier, number>();
  for (const group of scenario.groups) {
    if (groupIds.has(group.groupId))
      invalidScenario(`Duplicate groupId ${JSON.stringify(group.groupId)}.`);
    groupIds.add(group.groupId);
    if (!factions.has(group.factionId))
      invalidScenario(`Group ${group.groupId} references an unknown faction.`);
    for (const memberId of group.memberIds) {
      const entity = entities.get(memberId);
      if (entity === undefined || entity.factionId !== group.factionId) {
        invalidScenario(`Group ${group.groupId} has an unavailable member.`);
      }
      if (!entity.capabilities.includes('group-movement')) {
        invalidScenario(`Entity ${memberId} lacks the group-movement capability.`);
      }
      membership.set(memberId, (membership.get(memberId) ?? 0) + 1);
    }
    if (movementEnabled) {
      const { centroid, offsets } = formationGeometry(
        group.memberIds.map((memberId) => entities.get(memberId)!),
      );
      for (const obstacle of scenario.obstacles ?? []) {
        if (pointInside(expandForFormation(obstacle.boundsMeters, offsets), centroid)) {
          invalidScenario(
            `Group ${group.groupId} starts inside the exclusion footprint of obstacle ${obstacle.obstacleId}.`,
          );
        }
      }
    }
  }
  for (const entity of scenario.entities) {
    const count = membership.get(entity.entityId) ?? 0;
    if (entity.capabilities.includes('group-movement') && count !== 1) {
      invalidScenario(`Entity ${entity.entityId} must belong to exactly one group.`);
    }
    if (!entity.capabilities.includes('group-movement') && count !== 0) {
      invalidScenario(`Entity ${entity.entityId} cannot belong to a group.`);
    }
  }
}
