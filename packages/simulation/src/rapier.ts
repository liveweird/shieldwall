import RAPIER from '@dimforge/rapier3d-compat';

let initialization: Promise<typeof RAPIER> | undefined;
let initialized = false;
let initializationError: unknown;

/** Initialize once per worker or headless process before creating Rapier geometry. */
export function initializeRapier(): Promise<typeof RAPIER> {
  initialization ??= RAPIER.init()
    .then(() => {
      initialized = true;
      return RAPIER;
    })
    .catch((error: unknown) => {
      initializationError = error;
      throw error;
    });
  return initialization;
}

export function requireInitializedRapier(): typeof RAPIER {
  if (initializationError !== undefined) {
    const reason =
      initializationError instanceof Error
        ? initializationError.message
        : String(initializationError);
    throw new Error(`Rapier initialization failed: ${reason}`, { cause: initializationError });
  }
  if (!initialized) throw new Error('Rapier must initialize before starting a spatial battle.');
  return RAPIER;
}
