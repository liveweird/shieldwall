import Ajv2020, { type ErrorObject, type ValidateFunction } from 'ajv/dist/2020.js';
import schema from '../schema/battle-v1.schema.json';
import sandboxSchema from '../schema/sandbox-v1.schema.json';
import type {
  CampaignSave,
  Command,
  CommandOutcome,
  FactionObservation,
  EquipmentCatalog,
  HeadlessRun,
  Identifier,
  ReplayTrace,
  Scenario,
  WorkerRequest,
  WorkerResponse,
} from './generated.js';
import type { SandboxConfiguration, SandboxForce } from './sandboxGenerated.js';

export type * from './generated.js';
export type * from './sandboxGenerated.js';

export const SCHEMA_VERSION = 1 satisfies Scenario['schemaVersion'];
export const TICK_HZ = 30 satisfies Scenario['tickHz'];
export const MAX_MOVE_WAYPOINTS = 8;

export type ContractErrorCode = 'invalid-payload' | 'unsupported-version';

export class ContractError extends Error {
  constructor(
    readonly code: ContractErrorCode,
    readonly details: readonly string[],
  ) {
    super(details.join('; '));
    this.name = 'ContractError';
  }
}

const ajv = new Ajv2020({ allErrors: true, strict: true, ownProperties: true });
ajv.addSchema(schema);
ajv.addSchema(sandboxSchema);

function validator<T>(name: string): ValidateFunction<T> {
  return ajv.compile<T>({ $ref: `${schema.$id}#/$defs/${name}` });
}

const scenarioValidator = validator<Scenario>('Scenario');
const campaignSaveValidator = validator<CampaignSave>('CampaignSave');
const equipmentCatalogValidator = validator<EquipmentCatalog>('EquipmentCatalog');
const commandValidator = validator<Command>('Command');
const outcomeValidator = validator<CommandOutcome>('CommandOutcome');
const observationValidator = validator<FactionObservation>('FactionObservation');
const identifierValidator = validator<Identifier>('Identifier');
const requestValidator = validator<WorkerRequest>('WorkerRequest');
const responseValidator = validator<WorkerResponse>('WorkerResponse');
const replayValidator = validator<ReplayTrace>('ReplayTrace');
const headlessValidator = validator<HeadlessRun>('HeadlessRun');
const sandboxValidator = ajv.getSchema<SandboxConfiguration>(sandboxSchema.$id)!;

function describeError(error: ErrorObject): string {
  return `${error.instancePath || '/'} ${error.message ?? error.keyword}`;
}

function parse<T>(validate: ValidateFunction<T>, value: unknown, versioned = true): T {
  if (
    versioned &&
    typeof value === 'object' &&
    value !== null &&
    Object.hasOwn(value, 'schemaVersion') &&
    (value as { schemaVersion: unknown }).schemaVersion !== SCHEMA_VERSION
  ) {
    throw new ContractError('unsupported-version', [`Expected schemaVersion ${SCHEMA_VERSION}.`]);
  }
  if (validate(value)) return value;
  throw new ContractError(
    'invalid-payload',
    validate.errors?.map(describeError) ?? ['Invalid contract.'],
  );
}

export const parseEquipmentCatalog = (value: unknown): EquipmentCatalog =>
  parse(equipmentCatalogValidator, value, false);
export const parseScenario = (value: unknown): Scenario => parse(scenarioValidator, value);
export const parseCampaignSave = (value: unknown): CampaignSave =>
  parse(campaignSaveValidator, value);
export const parseCommand = (value: unknown): Command => parse(commandValidator, value);
export const parseCommandOutcome = (value: unknown): CommandOutcome =>
  parse(outcomeValidator, value);
export const parseFactionObservation = (value: unknown): FactionObservation =>
  parse(observationValidator, value);
export const parseIdentifier = (value: unknown): Identifier =>
  parse(identifierValidator, value, false);
export const parseWorkerRequest = (value: unknown): WorkerRequest => parse(requestValidator, value);
export const parseWorkerResponse = (value: unknown): WorkerResponse =>
  parse(responseValidator, value);
export const parseReplayTrace = (value: unknown): ReplayTrace => parse(replayValidator, value);
export const parseHeadlessRun = (value: unknown): HeadlessRun => parse(headlessValidator, value);

export function sandboxForceTotal({ spearmen, axemen, bowmen }: SandboxForce): number {
  return spearmen + axemen + bowmen;
}

export function parseSandboxConfiguration(value: unknown): SandboxConfiguration {
  const configuration = parse(sandboxValidator, value);
  const errors: string[] = [];
  for (const [name, force] of [
    ['Reed', configuration.forces.reed],
    ['Hill', configuration.forces.hill],
  ] as const) {
    const total = sandboxForceTotal(force);
    if (total < 1 || total > 100) {
      errors.push(`${name} must field between 1 and 100 warriors. The current total is ${total}.`);
    }
  }
  if (errors.length) throw new ContractError('invalid-payload', errors);
  return configuration;
}
