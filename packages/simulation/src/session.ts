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
  type GroupOrder,
  type Identifier,
  type LivingEntity,
  type ObservedGroup,
  type ReplayTrace,
  type Scenario,
  type Tick,
  type TraceCommand,
} from '../../contracts/src/index.js';

export const SESSION_BUILD = 'm1-command-intent-v1';

interface GroupState {
  readonly groupId: Identifier;
  readonly factionId: Identifier;
  readonly memberIds: Identifier[];
  revision: number;
  activeOrder: GroupOrder;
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

/**
 * Authoritative deterministic S07 battle state. Commands install order intent;
 * this milestone intentionally performs no locomotion or physics integration.
 */
export class BattleSession {
  readonly battleId: Identifier;
  private readonly scenario: Scenario;
  private readonly factionIds: Set<Identifier>;
  private readonly entities: LivingEntity[];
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
    this.factionIds = new Set(this.scenario.factionIds);
    this.entities = clone(this.scenario.entities);
    for (const group of this.scenario.groups) {
      this.groups.set(group.groupId, {
        groupId: group.groupId,
        factionId: group.factionId,
        memberIds: clone(group.memberIds),
        revision: 1,
        activeOrder: { kind: 'hold' },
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
    });
  }

  exportTrace(): ReplayTrace {
    return clone({
      schemaVersion: SCHEMA_VERSION,
      battleId: this.battleId,
      build: SESSION_BUILD,
      rulesetId: this.scenario.rulesetId,
      seed: this.scenario.seed,
      initialScenario: this.scenario,
      commands: this.traceCommands,
      finalTick: this.currentTick,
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
  if (scenario.rulesetId !== 'm1-command-v1')
    invalidScenario('Expected rulesetId "m1-command-v1".');
  const bounds = scenario.arenaBoundsMeters;
  if (!(bounds.minX < bounds.maxX) || !(bounds.minZ < bounds.maxZ)) {
    invalidScenario('Arena minimum bounds must be less than maximum bounds.');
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
      entity.positionMeters.x < bounds.minX ||
      entity.positionMeters.x > bounds.maxX ||
      entity.positionMeters.z < bounds.minZ ||
      entity.positionMeters.z > bounds.maxZ
    ) {
      invalidScenario(`Entity ${entity.entityId} is outside the arena.`);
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
