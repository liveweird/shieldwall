import Ajv2020, { type ErrorObject, type ValidateFunction } from 'ajv/dist/2020.js';
import schema from '../schema/battle-v1.schema.json';
import type {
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

export type * from './generated.js';

export const SCHEMA_VERSION = 1 satisfies Scenario['schemaVersion'];
export const TICK_HZ = 30 satisfies Scenario['tickHz'];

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

function validator<T>(name: string): ValidateFunction<T> {
  return ajv.compile<T>({ $ref: `${schema.$id}#/$defs/${name}` });
}

const scenarioValidator = validator<Scenario>('Scenario');
const equipmentCatalogValidator = validator<EquipmentCatalog>('EquipmentCatalog');
const commandValidator = validator<Command>('Command');
const outcomeValidator = validator<CommandOutcome>('CommandOutcome');
const observationValidator = validator<FactionObservation>('FactionObservation');
const identifierValidator = validator<Identifier>('Identifier');
const requestValidator = validator<WorkerRequest>('WorkerRequest');
const responseValidator = validator<WorkerResponse>('WorkerResponse');
const replayValidator = validator<ReplayTrace>('ReplayTrace');
const headlessValidator = validator<HeadlessRun>('HeadlessRun');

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
