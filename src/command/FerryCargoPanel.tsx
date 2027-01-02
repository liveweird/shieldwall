import type { FerryCargoState } from '../../packages/contracts/src/index.js';
import { SHUTTLE_FERRY_PROFILE } from '../../packages/simulation/src/ferryProfiles.js';

export type FerryCargoCommand = 'load-ferry-cargo' | 'unload-ferry-cargo';

interface FerryCargoPanelProps {
  cargoId: string;
  state: FerryCargoState;
  aboard: boolean;
  combinedMassKilograms: number;
  legacy?: {
    canLoad: boolean;
    canUnload: boolean;
    onOrder: (kind: FerryCargoCommand) => void;
  };
}

export function FerryCargoPanel({
  cargoId,
  state,
  aboard,
  combinedMassKilograms,
  legacy,
}: FerryCargoPanelProps) {
  const { location, transfer, massKilograms } = state;
  return (
    <section className="command-preview__panel" aria-labelledby="ferry-cargo-title">
      <div className="command-preview__panel-heading">
        <h2 id="ferry-cargo-title">Ferry cargo</h2>
        <span>{cargoId}</span>
      </div>
      <p
        role="status"
        aria-label="Ferry cargo status"
        aria-live="polite"
        data-cargo-id={cargoId}
        data-cargo-location={`${location.kind}:${
          location.kind === 'shore' ? location.landingId : location.vesselId
        }`}
        data-transfer-phase={transfer?.phase ?? 'idle'}
      >
        {transfer?.phase === 'awaiting-shore'
          ? `Receiving cargo slot at ${transfer.landingId} is occupied. Cargo remains aboard.`
          : transfer?.action === 'load'
            ? `Loading onto ${transfer.vesselId}.`
            : transfer?.action === 'unload'
              ? `Unloading at ${transfer.landingId}.`
              : location.kind === 'aboard'
                ? `Aboard ${location.vesselId}.`
                : `Staged at ${location.landingId}.`}
      </p>
      <p>
        Cargo {Math.round(massKilograms)} kg · {aboard ? 'Combined load' : 'Load with crate'}{' '}
        {Math.round(combinedMassKilograms)}/{SHUTTLE_FERRY_PROFILE.capacityMassKilograms} kg
      </p>
      <p>
        {transfer
          ? `Reserved by ${transfer.groupId} r${transfer.groupRevision} · ${transfer.phase === 'awaiting-shore' ? 'Blocked by occupied shore slot' : 'Transfer in progress'}`
          : 'Cargo unreserved'}
      </p>
      {legacy && (
        <div className="command-preview__order-actions" aria-label="Ferry cargo commands">
          <button
            type="button"
            disabled={!legacy.canLoad}
            onClick={() => legacy.onOrder('load-ferry-cargo')}
          >
            Load cargo
          </button>
          <button
            type="button"
            disabled={!legacy.canUnload}
            onClick={() => legacy.onOrder('unload-ferry-cargo')}
          >
            Unload cargo
          </button>
        </div>
      )}
    </section>
  );
}
