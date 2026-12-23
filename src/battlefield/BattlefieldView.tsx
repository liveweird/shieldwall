import { useEffect, useRef, useState } from 'react';
import type { FactionObservation, GroundPointMeters } from '../../packages/contracts/src/index.js';
import {
  BattlefieldScene,
  type BattlefieldCameraPreset,
  type ProjectedOwnEntity,
} from './scene.js';
import './battlefield.css';

export interface BattlefieldViewProps {
  observation: FactionObservation | null;
  selectedGroupId: string;
  selectedEntityId: string | null;
  moveDestination?: GroundPointMeters | null;
  onSelectEntity(entityId: string): void;
  onMove(destination: GroundPointMeters): void;
}

export function BattlefieldView({
  observation,
  selectedGroupId,
  selectedEntityId,
  moveDestination = null,
  onSelectEntity,
  onMove,
}: BattlefieldViewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<BattlefieldScene | null>(null);
  const observationRef = useRef(observation);
  const selectedGroupRef = useRef(selectedGroupId);
  const selectedEntityRef = useRef(selectedEntityId);
  const moveDestinationRef = useRef(moveDestination);
  const selectRef = useRef(onSelectEntity);
  const moveRef = useRef(onMove);
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);
  const [visibleCount, setVisibleCount] = useState(0);
  const [projectedOwnEntity, setProjectedOwnEntity] = useState<ProjectedOwnEntity | null>(null);
  const [projectedMoveDestination, setProjectedMoveDestination] =
    useState<GroundPointMeters | null>(null);

  useEffect(() => {
    observationRef.current = observation;
    sceneRef.current?.setObservation(observation);
  }, [observation]);

  useEffect(() => {
    selectedGroupRef.current = selectedGroupId;
    sceneRef.current?.setSelection(selectedGroupId, selectedEntityRef.current);
  }, [selectedGroupId]);

  useEffect(() => {
    selectedEntityRef.current = selectedEntityId;
    sceneRef.current?.setSelection(selectedGroupRef.current, selectedEntityId);
  }, [selectedEntityId]);

  useEffect(() => {
    moveDestinationRef.current = moveDestination;
    sceneRef.current?.setMoveDestination(moveDestination);
  }, [moveDestination]);

  useEffect(() => {
    selectRef.current = onSelectEntity;
  }, [onSelectEntity]);

  useEffect(() => {
    moveRef.current = onMove;
  }, [onMove]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let active = true;
    let battlefield: BattlefieldScene | undefined;

    void BattlefieldScene.create(canvas, {
      onSelectEntity: (entityId) => selectRef.current(entityId),
      onMove: (destination) => moveRef.current(destination),
      onVisibleCount: setVisibleCount,
      onProjectedOwnEntity: (next) =>
        setProjectedOwnEntity((current) =>
          current?.entityId === next?.entityId &&
          current?.xRatio === next?.xRatio &&
          current?.yRatio === next?.yRatio &&
          current?.cameraPosition.x === next?.cameraPosition.x &&
          current?.cameraPosition.y === next?.cameraPosition.y &&
          current?.cameraPosition.z === next?.cameraPosition.z
            ? current
            : next,
        ),
      onProjectedMoveDestination: (next) =>
        setProjectedMoveDestination((current) =>
          current?.x === next?.x && current?.z === next?.z ? current : next,
        ),
    })
      .then((created) => {
        if (!active) {
          created.dispose();
          return;
        }
        battlefield = created;
        sceneRef.current = created;
        created.setObservation(observationRef.current);
        created.setSelection(selectedGroupRef.current, selectedEntityRef.current);
        created.setMoveDestination(moveDestinationRef.current);
        setReady(true);
      })
      .catch((failure: unknown) => {
        if (active) setError(failure instanceof Error ? failure.message : String(failure));
      });

    return () => {
      active = false;
      if (sceneRef.current === battlefield) sceneRef.current = null;
      battlefield?.dispose();
    };
  }, []);

  function setCamera(preset: BattlefieldCameraPreset): void {
    sceneRef.current?.setCameraPreset(preset);
  }

  return (
    <section className="shieldwall-battlefield" aria-label="Battlefield view">
      <canvas ref={canvasRef} aria-label="Tactical battlefield" tabIndex={0} />
      <div className="shieldwall-battlefield__camera-controls" aria-label="Camera views">
        <button type="button" disabled={!ready} onClick={() => setCamera('overview')}>
          Overlook
        </button>
        <button type="button" disabled={!ready} onClick={() => setCamera('focus')}>
          Focus group
        </button>
        <button type="button" disabled={!ready} onClick={() => setCamera('close')}>
          Close inspection
        </button>
      </div>
      <p className="shieldwall-battlefield__status" role="status" aria-live="polite">
        {ready ? `Visible warriors: ${visibleCount}` : 'Preparing battlefield'}
      </p>
      <output
        className="shieldwall-battlefield__projection"
        aria-hidden="true"
        data-entity-id={projectedOwnEntity?.entityId}
        data-x-ratio={projectedOwnEntity?.xRatio}
        data-y-ratio={projectedOwnEntity?.yRatio}
        data-camera-x={projectedOwnEntity?.cameraPosition.x}
        data-camera-y={projectedOwnEntity?.cameraPosition.y}
        data-camera-z={projectedOwnEntity?.cameraPosition.z}
      >
        {projectedOwnEntity
          ? `${projectedOwnEntity.entityId} at ${(projectedOwnEntity.xRatio * 100).toFixed(1)}%, ${(projectedOwnEntity.yRatio * 100).toFixed(1)}%`
          : 'No own warrior projected'}
      </output>
      <output
        className="shieldwall-battlefield__destination"
        aria-hidden="true"
        data-x={projectedMoveDestination?.x}
        data-z={projectedMoveDestination?.z}
      >
        {projectedMoveDestination
          ? `Move destination at X ${projectedMoveDestination.x}, Z ${projectedMoveDestination.z}`
          : 'No move destination rendered'}
      </output>
      {error && (
        <p className="shieldwall-battlefield__error" role="alert">
          Battlefield renderer unavailable: {error}
        </p>
      )}
    </section>
  );
}
