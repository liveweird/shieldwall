import type { CampaignSave, FactionObservation } from '../../packages/contracts/src/index.js';
import {
  beginAttempt,
  CampaignConflictError,
  CampaignRecoveryError,
  claimReadyAttempt,
  createNewRun,
  finishAttempt,
  type CampaignVersion,
  validateCampaignHistory,
} from './model.js';

const DATABASE_NAME = 'shieldwall-campaign';
const DATABASE_VERSION = 1;
const STORE_NAME = 'campaign-save';
const SAVE_KEY = 'current';

export type CampaignReadResult =
  | { readonly status: 'empty' }
  | { readonly status: 'ready'; readonly save: CampaignSave }
  | { readonly status: 'recovery'; readonly reason: string };

export class CampaignStorageError extends Error {
  readonly code = 'campaign-storage';

  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'CampaignStorageError';
  }
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.addEventListener('success', () => resolve(request.result), { once: true });
    request.addEventListener(
      'error',
      () => reject(request.error ?? new Error('IndexedDB request failed.')),
      { once: true },
    );
  });
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.addEventListener('complete', () => resolve(), { once: true });
    transaction.addEventListener(
      'abort',
      () => reject(transaction.error ?? new Error('IndexedDB transaction aborted.')),
      { once: true },
    );
    transaction.addEventListener(
      'error',
      () => reject(transaction.error ?? new Error('IndexedDB transaction failed.')),
      { once: true },
    );
  });
}

async function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined')
    throw new CampaignStorageError('Campaign storage is unavailable in this browser.');
  let request: IDBOpenDBRequest;
  try {
    request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
  } catch (error) {
    throw new CampaignStorageError('Could not open campaign storage.', { cause: error });
  }
  request.addEventListener('upgradeneeded', () => {
    if (!request.result.objectStoreNames.contains(STORE_NAME))
      request.result.createObjectStore(STORE_NAME);
  });
  return new Promise((resolve, reject) => {
    let settled = false;
    request.addEventListener(
      'success',
      () => {
        if (settled) request.result.close();
        else {
          settled = true;
          resolve(request.result);
        }
      },
      { once: true },
    );
    request.addEventListener(
      'error',
      () => {
        settled = true;
        reject(
          new CampaignStorageError('Could not open campaign storage.', { cause: request.error }),
        );
      },
      { once: true },
    );
    request.addEventListener(
      'blocked',
      () => {
        settled = true;
        reject(new CampaignStorageError('Campaign storage upgrade is blocked by another page.'));
      },
      { once: true },
    );
  });
}

function storageFailure(error: unknown): never {
  if (
    error instanceof CampaignConflictError ||
    error instanceof CampaignRecoveryError ||
    error instanceof CampaignStorageError
  )
    throw error;
  throw new CampaignStorageError('Campaign storage transaction failed.', { cause: error });
}

async function readRaw(): Promise<unknown> {
  const database = await openDatabase();
  try {
    const transaction = database.transaction(STORE_NAME, 'readonly');
    const [value] = await Promise.all([
      requestResult(transaction.objectStore(STORE_NAME).get(SAVE_KEY)),
      transactionDone(transaction),
    ]);
    return value;
  } catch (error) {
    storageFailure(error);
  } finally {
    database.close();
  }
}

async function mutate(
  update: (current: CampaignSave | undefined) => CampaignSave,
): Promise<CampaignSave> {
  const database = await openDatabase();
  let transaction: IDBTransaction | undefined;
  let done: Promise<void> | undefined;
  try {
    transaction = database.transaction(STORE_NAME, 'readwrite');
    done = transactionDone(transaction);
    const store = transaction.objectStore(STORE_NAME);
    const operation = new Promise<CampaignSave>((resolve, reject) => {
      const read = store.get(SAVE_KEY);
      read.addEventListener(
        'error',
        () => reject(read.error ?? new Error('IndexedDB campaign read failed.')),
        { once: true },
      );
      read.addEventListener(
        'success',
        () => {
          try {
            const current =
              read.result === undefined ? undefined : validateCampaignHistory(read.result);
            const next = validateCampaignHistory(update(current));
            const write = store.put(next, SAVE_KEY);
            write.addEventListener('success', () => resolve(next), { once: true });
            write.addEventListener(
              'error',
              () => reject(write.error ?? new Error('IndexedDB campaign write failed.')),
              { once: true },
            );
          } catch (error) {
            reject(error);
          }
        },
        { once: true },
      );
    });
    const [next] = await Promise.all([operation, done]);
    return structuredClone(next);
  } catch (error) {
    try {
      transaction?.abort();
    } catch {
      // The transaction may already have failed or completed.
    }
    await done?.catch(() => undefined);
    storageFailure(error);
  } finally {
    database.close();
  }
}

export async function readCampaign(): Promise<CampaignReadResult> {
  const raw = await readRaw();
  if (raw === undefined) return { status: 'empty' };
  try {
    return { status: 'ready', save: validateCampaignHistory(raw) };
  } catch (error) {
    if (error instanceof CampaignRecoveryError)
      return { status: 'recovery', reason: error.message };
    storageFailure(error);
  }
}

export function startNewRun(
  runId: string,
  expected: CampaignVersion | null,
): Promise<CampaignSave> {
  return mutate((current) => {
    if (!current) {
      if (expected !== null)
        throw new CampaignConflictError('The expected campaign no longer exists.');
      return createNewRun(runId);
    }
    if (
      expected === null ||
      current.runId !== expected.runId ||
      current.revision !== expected.revision
    )
      throw new CampaignConflictError('Campaign state changed before the new run started.');
    return createNewRun(runId, current.revision + 1);
  });
}

export function startAttempt(
  expected: CampaignVersion,
  attemptId: string,
  battleId: string,
): Promise<CampaignSave> {
  return mutate((current) => {
    if (!current) throw new CampaignConflictError('No campaign run exists.');
    return beginAttempt(current, expected, attemptId, battleId);
  });
}

export function claimAttempt(expected: CampaignVersion, attemptId: string): Promise<CampaignSave> {
  return mutate((current) => {
    if (!current) throw new CampaignConflictError('No campaign run exists.');
    return claimReadyAttempt(current, expected, attemptId);
  });
}

export function completeAttempt(
  expected: CampaignVersion,
  attemptId: string,
  observation: FactionObservation,
): Promise<CampaignSave> {
  return mutate((current) => {
    if (!current) throw new CampaignConflictError('No campaign run exists.');
    return finishAttempt(current, expected, attemptId, observation);
  });
}
