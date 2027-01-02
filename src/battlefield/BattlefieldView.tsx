import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { ClockStatus, FactionObservation } from '../../packages/contracts/src/index.js';
import type { RoutePreview } from '../command/routePreview.js';
import {
  createObservedSightJob,
  type ObservedSightEstimate,
  type ObservedSightSelection,
} from '../../packages/simulation/src/observedSight.js';
import {
  createObservedHearingJob,
  REFERENCE_MELEE_CLASH_HEIGHT_METERS,
  supportsObservedHearing,
  type ObservedHearingEstimate,
} from '../../packages/simulation/src/observedHearing.js';
import { BattlefieldFoley, type FoleyListener } from './foley/index.js';
import {
  BattlefieldScene,
  type AnimalVisualTelemetry,
  type BattlefieldCameraPreset,
  type BattlefieldMoveGesture,
  type BattlefieldMoveTarget,
  type BattlefieldCommandInput,
  type ContactVisualTelemetry,
  type HeardSoundVisualTelemetry,
  type ProjectedOwnEntity,
  type ProjectileVisualTelemetry,
  type RoutePreviewTelemetry,
  type SightOverlayTelemetry,
  type StructureVisualTelemetry,
  type TerrainVisualTelemetry,
  type WalkableStructureVisualTelemetry,
  warriorCultureForObservation,
} from './scene.js';
import type { WeatherVisualTelemetry } from './weatherEffects.js';
import type { FireVisualTelemetry } from './fireEffects.js';
import { heardBearingLabel } from './heardSoundVisuals.js';
import { observedSightGeometryKey } from './sightOverlay.js';
import './battlefield.css';

type SightMode = 'off' | 'warrior' | 'group';
type SightStatus = 'off' | 'choose' | 'waiting' | 'computing' | 'refreshing' | 'ready' | 'empty';
type EstimateModality = 'sight' | 'hearing' | 'melee-clash';
interface TaggedObservedEstimate {
  readonly modality: EstimateModality;
  readonly estimate: ObservedSightEstimate | ObservedHearingEstimate;
}

const SIGHT_REFRESH_TICKS = 15;
const SIGHT_WORK_BUDGET = 192;

function estimateSampleCount(result?: TaggedObservedEstimate): number {
  if (!result) return 0;
  return 'audibleSamples' in result.estimate
    ? result.estimate.audibleSamples.length
    : result.estimate.visibleSamples.length;
}

function estimateOverlayInput(result?: TaggedObservedEstimate) {
  if (!result) return undefined;
  return 'audibleSamples' in result.estimate
    ? {
        kind: 'hearing' as const,
        spacingMeters: result.estimate.spacingMeters,
        audibleSamples: result.estimate.audibleSamples,
      }
    : result.estimate;
}

function observedHearingWeatherKey(observation: FactionObservation | null): string {
  const forcing = observation?.environment?.forcing;
  return forcing
    ? `${forcing.rainMillimetersPerHour}:${forcing.windMetersPerSecond.x}:${forcing.windMetersPerSecond.z}`
    : 'no-weather';
}

function heardFreshness(observedTick: number, expiresTick: number, tick: number): string {
  const lifetime = Math.max(1, expiresTick - observedTick);
  const ageFraction = Math.max(0, Math.min(1, (tick - observedTick) / lifetime));
  return ageFraction < 0.34 ? 'Fresh' : ageFraction < 0.72 ? 'Recent' : 'Fading';
}

export interface BattlefieldViewProps {
  observation: FactionObservation | null;
  clock: ClockStatus | null;
  selectedGroupId: string;
  selectedEntityId: string | null;
  moveDestination?: BattlefieldMoveTarget | null;
  routePreview?: RoutePreview | null;
  commandInput: BattlefieldCommandInput;
  initialSimplerDistantShadows?: boolean;
  spearmanArtPreview?: boolean;
  showHeardSoundClasses?: boolean;
  onSelectEntity(entityId: string): void;
  onSelectEntities(entityIds: readonly string[]): void;
  onAttackEntity(entityId: string, clickedAt: number): void;
  onMountEntity(entityId: string): void;
  onMove(destination: BattlefieldMoveTarget, gesture?: BattlefieldMoveGesture): void;
  onRemoveWaypoint?(index: number, preview: RoutePreview): void;
}

export function BattlefieldView({
  observation,
  clock,
  selectedGroupId,
  selectedEntityId,
  moveDestination = null,
  routePreview = null,
  commandInput,
  initialSimplerDistantShadows = false,
  spearmanArtPreview = false,
  showHeardSoundClasses = false,
  onSelectEntity,
  onSelectEntities,
  onAttackEntity,
  onMountEntity,
  onMove,
  onRemoveWaypoint,
}: BattlefieldViewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const keyboardHelpId = useId();
  const sceneRef = useRef<BattlefieldScene | null>(null);
  const foleyRef = useRef<BattlefieldFoley | null>(null);
  const foleyListenerRef = useRef<FoleyListener | null>(null);
  const foleyEnableRequestRef = useRef(0);
  const soundRequestedRef = useRef(false);
  const observationRef = useRef(observation);
  const clockRef = useRef(clock);
  const selectedGroupRef = useRef(selectedGroupId);
  const selectedEntityRef = useRef(selectedEntityId);
  const moveDestinationRef = useRef(moveDestination);
  const routePreviewRef = useRef(routePreview);
  const commandInputRef = useRef(commandInput);
  const selectRef = useRef(onSelectEntity);
  const selectEntitiesRef = useRef(onSelectEntities);
  const attackRef = useRef(onAttackEntity);
  const mountRef = useRef(onMountEntity);
  const moveRef = useRef(onMove);
  const removeWaypointRef = useRef(onRemoveWaypoint);
  const [reducedEffects, setReducedEffects] = useState(
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  const [simplerDistantShadows, setSimplerDistantShadows] = useState(initialSimplerDistantShadows);
  const [soundStatus, setSoundStatus] = useState<'off' | 'enabling' | 'on' | 'retry'>('off');
  const [soundVolume, setSoundVolume] = useState(30);
  const soundVolumeRef = useRef(0.3);
  const reducedEffectsRef = useRef(reducedEffects);
  const simplerDistantShadowsRef = useRef(simplerDistantShadows);
  const sightGenerationRef = useRef(0);
  const sightJobActiveRef = useRef(false);
  const sightLastStartRef = useRef<{ key: string; tick: number } | undefined>(undefined);
  const sightEstimateRef = useRef<TaggedObservedEstimate | undefined>(undefined);
  const heardSoundsVisibleRef = useRef(true);
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);
  const [visibleCount, setVisibleCount] = useState(0);
  const [contactVisual, setContactVisual] = useState<ContactVisualTelemetry>({
    lastSeen: 0,
    enemyMeshes: 0,
    enemyShadowCasters: 0,
    pickableContacts: 0,
    friendlyCloaks: 0,
    lowDetailWarriors: 0,
    highDetailWarriors: 0,
    fallenWarriors: 0,
  });
  const [projectileVisual, setProjectileVisual] = useState<ProjectileVisualTelemetry>({ count: 0 });
  const [projectedOwnEntity, setProjectedOwnEntity] = useState<ProjectedOwnEntity | null>(null);
  const [projectedMoveDestination, setProjectedMoveDestination] =
    useState<BattlefieldMoveTarget | null>(null);
  const [routePreviewTelemetry, setRoutePreviewTelemetry] = useState<RoutePreviewTelemetry | null>(
    null,
  );
  const [terrainVisual, setTerrainVisual] = useState<TerrainVisualTelemetry | null>(null);
  const [weatherVisual, setWeatherVisual] = useState<WeatherVisualTelemetry | null>(null);
  const [fireVisual, setFireVisual] = useState<FireVisualTelemetry>({
    effects: 0,
    flames: 0,
    smoke: 0,
    meshes: 0,
    warmLights: 0,
    phase: 0,
  });
  const [structureVisual, setStructureVisual] = useState<StructureVisualTelemetry>({
    structures: 0,
    meshes: 0,
    pickableMeshes: 0,
    shadowCasters: 0,
    debrisMeshes: 0,
  });
  const [walkableStructureVisual, setWalkableStructureVisual] =
    useState<WalkableStructureVisualTelemetry>({
      platforms: 0,
      stairs: 0,
      meshes: 0,
      pickableMeshes: 0,
      shadowCasters: 0,
    });
  const [animalVisual, setAnimalVisual] = useState<AnimalVisualTelemetry>({
    visible: 0,
    lastSeen: 0,
    meshes: 0,
    liveMeshes: 0,
    markerMeshes: 0,
    shadowCasters: 0,
    pickableMeshes: 0,
  });
  const [heardSoundVisual, setHeardSoundVisual] = useState<HeardSoundVisualTelemetry>({
    reports: 0,
    meshes: 0,
  });
  const [heardSoundsVisible, setHeardSoundsVisible] = useState(true);
  const warriorCulture = warriorCultureForObservation(observation);
  const [sightMode, setSightMode] = useState<SightMode>('off');
  const [selectedEstimateModality, setEstimateModality] = useState<EstimateModality>('sight');
  const [sightStatus, setSightStatus] = useState<SightStatus>('off');
  const [sightEstimate, setSightEstimate] = useState<TaggedObservedEstimate>();
  const [sightVisual, setSightVisual] = useState<SightOverlayTelemetry>({
    meshes: 0,
    samples: 0,
  });

  const sightSelection = useMemo<ObservedSightSelection | undefined>(
    () =>
      sightMode === 'warrior'
        ? selectedEntityId
          ? { kind: 'warrior', entityId: selectedEntityId }
          : undefined
        : sightMode === 'group'
          ? selectedGroupId
            ? { kind: 'group', groupId: selectedGroupId }
            : undefined
          : undefined,
    [selectedEntityId, selectedGroupId, sightMode],
  );
  const sightSelectionKey = sightSelection
    ? sightSelection.kind === 'warrior'
      ? `warrior:${sightSelection.entityId}`
      : `group:${sightSelection.groupId}`
    : '';
  const supportsReferenceHearing =
    observation?.scenarioId.startsWith('listening-yard-') === true &&
    supportsObservedHearing(observation.rulesetId, 'footsteps');
  const supportsReferenceClash =
    supportsReferenceHearing && supportsObservedHearing(observation?.rulesetId, 'melee-clash');
  const estimateModality =
    (selectedEstimateModality === 'hearing' && supportsReferenceHearing) ||
    (selectedEstimateModality === 'melee-clash' && supportsReferenceClash)
      ? selectedEstimateModality
      : 'sight';
  const referenceSoundClass =
    estimateModality === 'hearing'
      ? 'footsteps'
      : estimateModality === 'melee-clash'
        ? 'melee-clash'
        : undefined;
  const sightObserverKey = (() => {
    if (!observation || !sightSelection) return '';
    if (sightSelection.kind === 'warrior') {
      const entity = observation.ownEntities.find(
        ({ entityId }) => entityId === sightSelection.entityId,
      );
      return entity
        ? `${entity.entityId}:${entity.condition?.incapacitated === true ? 'unable' : 'conscious'}`
        : 'missing';
    }
    const group = observation.ownGroups.find(({ groupId }) => groupId === sightSelection.groupId);
    if (!group) return 'missing';
    const entities = new Map(observation.ownEntities.map((entity) => [entity.entityId, entity]));
    return `${group.groupId}:${group.revision}:${group.memberIds
      .map(
        (entityId) =>
          `${entityId}:${entities.get(entityId)?.condition?.incapacitated === true ? 'unable' : 'conscious'}`,
      )
      .join(',')}`;
  })();
  const pausedHearingWeatherKey =
    referenceSoundClass && (clock?.requestedRate === 0 || clock?.suspended === true)
      ? observedHearingWeatherKey(observation)
      : 'live-weather';
  const sightInvalidationKey = `${estimateModality}:${observation?.battleId ?? ''}:${observation?.factionId ?? ''}:${sightSelectionKey}:${sightObserverKey}:${observedSightGeometryKey(observation)}:${pausedHearingWeatherKey}`;
  const hasSightObservation = observation !== null;

  useEffect(() => {
    const foley = new BattlefieldFoley();
    foleyRef.current = foley;
    foley.setVolume(soundVolumeRef.current);
    foley.setHidden(document.hidden);
    foley.setObservation(observationRef.current, clockRef.current, foleyListenerRef.current);
    const onVisibilityChange = () => foley.setHidden(document.hidden);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      soundRequestedRef.current = false;
      foleyEnableRequestRef.current += 1;
      if (foleyRef.current === foley) foleyRef.current = null;
      foley.mute();
      foley.dispose();
    };
  }, []);

  useEffect(() => {
    observationRef.current = observation;
    clockRef.current = clock;
    sceneRef.current?.setObservation(observation);
    foleyRef.current?.setObservation(observation, clock, foleyListenerRef.current);
  }, [clock, observation]);

  useEffect(() => {
    reducedEffectsRef.current = reducedEffects;
    sceneRef.current?.setReducedEffects(reducedEffects);
  }, [reducedEffects]);

  useEffect(() => {
    simplerDistantShadowsRef.current = simplerDistantShadows;
    sceneRef.current?.setSimplerDistantShadows(simplerDistantShadows);
  }, [simplerDistantShadows]);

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
    routePreviewRef.current = routePreview;
    sceneRef.current?.setRoutePreview(routePreview);
  }, [routePreview]);

  useEffect(() => {
    commandInputRef.current = commandInput;
    sceneRef.current?.setCommandInput(commandInput);
  }, [commandInput]);

  useEffect(() => {
    const generation = sightGenerationRef.current + 1;
    sightGenerationRef.current = generation;
    sightJobActiveRef.current = false;
    sightLastStartRef.current = undefined;
    sightEstimateRef.current = undefined;
    sceneRef.current?.setSightEstimate(undefined);
    queueMicrotask(() => {
      if (generation !== sightGenerationRef.current) return;
      setSightEstimate(undefined);
      if (sightMode === 'off') setSightStatus('off');
      else if (!sightSelectionKey) setSightStatus('choose');
      else if (!hasSightObservation) setSightStatus('waiting');
      else setSightStatus('computing');
    });
  }, [hasSightObservation, sightInvalidationKey, sightMode, sightSelectionKey]);

  useEffect(() => {
    if (sightMode === 'off' || !observation || !sightSelection) return;
    if (sightJobActiveRef.current) return;
    const lastStart = sightLastStartRef.current;
    if (lastStart?.key === sightInvalidationKey) {
      const elapsedTicks = observation.tick - lastStart.tick;
      if (elapsedTicks >= 0 && elapsedTicks < SIGHT_REFRESH_TICKS) return;
    }
    const job = referenceSoundClass
      ? createObservedHearingJob(observation, sightSelection, referenceSoundClass)
      : createObservedSightJob(observation, sightSelection);
    sightLastStartRef.current = { key: sightInvalidationKey, tick: observation.tick };
    if (!job) {
      const generation = sightGenerationRef.current;
      queueMicrotask(() => {
        if (generation === sightGenerationRef.current) setSightStatus('empty');
      });
      return;
    }

    const generation = sightGenerationRef.current;
    sightJobActiveRef.current = true;
    const step = () => {
      if (generation !== sightGenerationRef.current) return;
      const estimate = job.step(SIGHT_WORK_BUDGET);
      if (!estimate) {
        window.requestAnimationFrame(step);
        return;
      }
      sightJobActiveRef.current = false;
      const result: TaggedObservedEstimate = { modality: estimateModality, estimate };
      sightEstimateRef.current = result;
      setSightEstimate(result);
      setSightStatus('ready');
      sceneRef.current?.setSightEstimate(estimateOverlayInput(result));
    };
    window.requestAnimationFrame(() => {
      if (generation !== sightGenerationRef.current) return;
      setSightStatus(sightEstimateRef.current ? 'refreshing' : 'computing');
      step();
    });
  }, [
    estimateModality,
    observation,
    referenceSoundClass,
    sightInvalidationKey,
    sightMode,
    sightSelection,
    sightEstimate?.estimate.tick,
  ]);

  useEffect(
    () => () => {
      sightGenerationRef.current += 1;
      sightJobActiveRef.current = false;
    },
    [],
  );

  useEffect(() => {
    selectRef.current = onSelectEntity;
    selectEntitiesRef.current = onSelectEntities;
    attackRef.current = onAttackEntity;
    mountRef.current = onMountEntity;
  }, [onSelectEntity, onSelectEntities, onAttackEntity, onMountEntity]);

  useEffect(() => {
    moveRef.current = onMove;
  }, [onMove]);

  useEffect(() => {
    removeWaypointRef.current = onRemoveWaypoint;
  }, [onRemoveWaypoint]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || warriorCulture === null) return;
    let active = true;
    let battlefield: BattlefieldScene | undefined;
    setReady(false);
    setError('');

    void BattlefieldScene.create(
      canvas,
      {
        onSelectEntity: (entityId) => selectRef.current(entityId),
        onSelectEntities: (entityIds) => selectEntitiesRef.current(entityIds),
        onAttackEntity: (entityId, clickedAt) => attackRef.current(entityId, clickedAt),
        onMountEntity: (entityId) => mountRef.current(entityId),
        onMove: (destination, gesture) => moveRef.current(destination, gesture),
        onRemoveWaypoint: (index, preview) => removeWaypointRef.current?.(index, preview),
        onVisibleCount: setVisibleCount,
        onTerrainVisual: setTerrainVisual,
        onWeatherVisual: setWeatherVisual,
        onFireVisual: setFireVisual,
        onStructureVisual: (next) =>
          setStructureVisual((current) =>
            current.structures === next.structures &&
            current.meshes === next.meshes &&
            current.pickableMeshes === next.pickableMeshes &&
            current.shadowCasters === next.shadowCasters &&
            current.debrisMeshes === next.debrisMeshes &&
            current.status === next.status &&
            current.visibility === next.visibility &&
            current.solidBounds === next.solidBounds &&
            current.observedTick === next.observedTick
              ? current
              : next,
          ),
        onWalkableStructureVisual: (next) =>
          setWalkableStructureVisual((current) =>
            current.platforms === next.platforms &&
            current.stairs === next.stairs &&
            current.meshes === next.meshes &&
            current.pickableMeshes === next.pickableMeshes &&
            current.shadowCasters === next.shadowCasters &&
            current.raisedSurfaceId === next.raisedSurfaceId &&
            current.raisedElevationMeters === next.raisedElevationMeters &&
            current.raisedXRatio === next.raisedXRatio &&
            current.raisedYRatio === next.raisedYRatio
              ? current
              : next,
          ),
        onAnimalVisual: (next) =>
          setAnimalVisual((current) =>
            current.visible === next.visible &&
            current.lastSeen === next.lastSeen &&
            current.meshes === next.meshes &&
            current.liveMeshes === next.liveMeshes &&
            current.markerMeshes === next.markerMeshes &&
            current.shadowCasters === next.shadowCasters &&
            current.pickableMeshes === next.pickableMeshes &&
            current.horseDetail === next.horseDetail &&
            current.horseTack === next.horseTack &&
            current.draftHarness === next.draftHarness &&
            current.first?.entityId === next.first?.entityId &&
            current.first?.species === next.first?.species &&
            current.first?.gait === next.first?.gait &&
            current.first?.activity === next.first?.activity &&
            current.first?.observedTick === next.first?.observedTick &&
            current.first?.gaitPhase === next.first?.gaitPhase
              ? current
              : next,
          ),
        onSightVisual: (next) =>
          setSightVisual((current) =>
            current.meshes === next.meshes && current.samples === next.samples ? current : next,
          ),
        onHeardSoundVisual: (next) =>
          setHeardSoundVisual((current) =>
            current.reports === next.reports &&
            current.meshes === next.meshes &&
            current.first?.heardId === next.first?.heardId &&
            current.first?.soundClass === next.first?.soundClass &&
            current.first?.observedTick === next.first?.observedTick &&
            current.first?.expiresTick === next.first?.expiresTick &&
            current.first?.bearingSector === next.first?.bearingSector &&
            current.first?.listenerX === next.first?.listenerX &&
            current.first?.listenerZ === next.first?.listenerZ
              ? current
              : next,
          ),
        onFoleyListener: (listener) => {
          foleyListenerRef.current = listener;
        },
        onContactVisual: (next) =>
          setContactVisual((current) =>
            current.lastSeen === next.lastSeen &&
            current.enemyMeshes === next.enemyMeshes &&
            current.enemyShadowCasters === next.enemyShadowCasters &&
            current.friendlyCloaks === next.friendlyCloaks &&
            current.lowDetailWarriors === next.lowDetailWarriors &&
            current.highDetailWarriors === next.highDetailWarriors &&
            current.fallenWarriors === next.fallenWarriors &&
            current.pickableContacts === next.pickableContacts &&
            current.firstVisibleEnemy?.entityId === next.firstVisibleEnemy?.entityId &&
            current.firstVisibleEnemy?.xRatio === next.firstVisibleEnemy?.xRatio &&
            current.firstVisibleEnemy?.yRatio === next.firstVisibleEnemy?.yRatio &&
            current.inspectedHorse?.entityId === next.inspectedHorse?.entityId &&
            current.inspectedHorse?.xRatio === next.inspectedHorse?.xRatio &&
            current.inspectedHorse?.yRatio === next.inspectedHorse?.yRatio
              ? current
              : next,
          ),
        onProjectileVisual: (next) =>
          setProjectileVisual((current) =>
            current.count === next.count &&
            current.observedTick === next.observedTick &&
            current.first?.projectileId === next.first?.projectileId &&
            current.first?.x === next.first?.x &&
            current.first?.y === next.first?.y &&
            current.first?.z === next.first?.z
              ? current
              : next,
          ),
        onProjectedOwnEntity: (next) =>
          setProjectedOwnEntity((current) =>
            current?.entityId === next?.entityId &&
            current?.weaponKind === next?.weaponKind &&
            current?.daggerMeshVisible === next?.daggerMeshVisible &&
            current?.warriorArt === next?.warriorArt &&
            current?.xRatio === next?.xRatio &&
            current?.yRatio === next?.yRatio &&
            current?.cameraPosition.x === next?.cameraPosition.x &&
            current?.cameraPosition.y === next?.cameraPosition.y &&
            current?.cameraPosition.z === next?.cameraPosition.z &&
            current?.pose?.clip === next?.pose?.clip &&
            current?.pose?.progress === next?.pose?.progress &&
            current?.pose?.pitch === next?.pose?.pitch &&
            current?.pose?.tick === next?.pose?.tick &&
            current?.pose?.detail === next?.pose?.detail
              ? current
              : next,
          ),
        onProjectedMoveDestination: (next) =>
          setProjectedMoveDestination((current) =>
            current?.x === next?.x &&
            current?.y === next?.y &&
            current?.z === next?.z &&
            current?.surfaceId === next?.surfaceId
              ? current
              : next,
          ),
        onRoutePreviewTelemetry: (next) =>
          setRoutePreviewTelemetry((current) =>
            current?.kind === next?.kind &&
            current?.waypointCount === next?.waypointCount &&
            current?.facingArrowCount === next?.facingArrowCount &&
            current?.endpoint.x === next?.endpoint.x &&
            current?.endpoint.y === next?.endpoint.y &&
            current?.endpoint.z === next?.endpoint.z
              ? current
              : next,
          ),
      },
      warriorCulture,
      spearmanArtPreview,
    )
      .then((created) => {
        if (!active) {
          created.dispose();
          return;
        }
        battlefield = created;
        sceneRef.current = created;
        created.setReducedEffects(reducedEffectsRef.current);
        created.setSimplerDistantShadows(simplerDistantShadowsRef.current);
        created.setHeardSoundsVisible(heardSoundsVisibleRef.current);
        created.setObservation(observationRef.current);
        created.setSelection(selectedGroupRef.current, selectedEntityRef.current);
        created.setMoveDestination(moveDestinationRef.current);
        created.setRoutePreview(routePreviewRef.current);
        created.setCommandInput(commandInputRef.current);
        created.setSightEstimate(estimateOverlayInput(sightEstimateRef.current));
        setReady(true);
      })
      .catch((failure: unknown) => {
        if (active) setError(failure instanceof Error ? failure.message : String(failure));
      });

    return () => {
      active = false;
      if (sceneRef.current === battlefield) sceneRef.current = null;
      setReady(false);
      foleyListenerRef.current = null;
      foleyRef.current?.setObservation(observationRef.current, clockRef.current, null);
      battlefield?.dispose();
    };
  }, [warriorCulture, spearmanArtPreview]);

  useEffect(() => {
    if (!ready || !spearmanArtPreview || selectedEntityRef.current !== 'reed-wall-1') return;
    sceneRef.current?.setCameraPreset('close');
  }, [ready, spearmanArtPreview, observation?.battleId]);

  function setCamera(preset: BattlefieldCameraPreset): void {
    sceneRef.current?.setCameraPreset(preset);
  }

  function toggleSound(): void {
    const foley = foleyRef.current;
    if (!foley) return;
    if (soundRequestedRef.current) {
      soundRequestedRef.current = false;
      foleyEnableRequestRef.current += 1;
      foley.mute();
      setSoundStatus('off');
      return;
    }

    soundRequestedRef.current = true;
    const request = ++foleyEnableRequestRef.current;
    setSoundStatus('enabling');
    let enableResult: Promise<boolean>;
    try {
      enableResult = foley.enable();
    } catch {
      soundRequestedRef.current = false;
      foley.mute();
      setSoundStatus('retry');
      return;
    }
    void enableResult
      .then((enabled) => {
        if (foleyRef.current !== foley || request !== foleyEnableRequestRef.current) return;
        if (!soundRequestedRef.current) return;
        if (!enabled) {
          soundRequestedRef.current = false;
          foley.mute();
          setSoundStatus('retry');
          return;
        }
        foley.setVolume(soundVolumeRef.current);
        foley.setHidden(document.hidden);
        foley.setObservation(observationRef.current, clockRef.current, foleyListenerRef.current);
        setSoundStatus('on');
      })
      .catch(() => {
        if (foleyRef.current !== foley || request !== foleyEnableRequestRef.current) return;
        soundRequestedRef.current = false;
        foley.mute();
        setSoundStatus('retry');
      });
  }

  function changeSoundVolume(nextVolume: number): void {
    const fraction = nextVolume / 100;
    soundVolumeRef.current = fraction;
    setSoundVolume(nextVolume);
    foleyRef.current?.setVolume(fraction);
  }

  const visibleAnimals = observation?.animalContacts?.filter(
    ({ visibility }) => visibility === 'visible',
  );
  const activeEstimate = sightEstimate?.modality === estimateModality ? sightEstimate : undefined;
  const estimateSamples = estimateSampleCount(activeEstimate);
  const estimate = activeEstimate?.estimate;
  const estimateSubject = referenceSoundClass ? 'listeners' : 'observers';
  const referenceSoundLabel = referenceSoundClass === 'footsteps' ? 'footsteps' : 'melee clash';
  const sightMessage = estimate
    ? estimateSamples > 0
      ? `Sampled tick ${estimate.tick} · ${estimate.observerCount} conscious ${estimate.observerCount === 1 ? estimateSubject.slice(0, -1) : estimateSubject}`
      : referenceSoundClass
        ? `No reference ${referenceSoundLabel} audible at tick ${estimate.tick}. Choose another conscious listener.`
        : `No estimated ground visible at tick ${estimate.tick}. Choose another conscious observer.`
    : sightStatus === 'off'
      ? 'Overlay off.'
      : sightStatus === 'choose'
        ? `Choose a ${sightMode === 'warrior' ? 'warrior' : 'group'} to estimate ${referenceSoundClass ? 'hearing' : 'sight'}.`
        : sightStatus === 'empty'
          ? `The selected ${sightMode} has no conscious ${estimateSubject}. Choose another selection.`
          : sightStatus === 'waiting'
            ? 'Waiting for an observed battlefield frame.'
            : referenceSoundClass
              ? `Estimating reference ${referenceSoundLabel} coverage for the selected listeners…`
              : 'Estimating from the selected observers…';
  const heardSounds = observation?.heardSounds
    ?.filter(({ expiresTick }) => expiresTick > observation.tick)
    .sort((left, right) => right.observedTick - left.observedTick);
  const heardReportType = showHeardSoundClasses ? 'sound' : 'footstep';

  const firstVisibleEnemy = contactVisual.firstVisibleEnemy;
  const projectedEnemy =
    commandInput.contextual &&
    observation?.enemyContacts.some(
      ({ entityId, visibility }) =>
        visibility === 'visible' && entityId === firstVisibleEnemy?.entityId,
    )
      ? firstVisibleEnemy
      : undefined;
  const inspectedHorse = contactVisual.inspectedHorse;
  const projectedHorse =
    commandInput.contextual &&
    observation?.animalContacts?.some(
      ({ entityId, species, visibility }) =>
        species === 'horse' && visibility === 'visible' && entityId === inspectedHorse?.entityId,
    )
      ? inspectedHorse
      : undefined;

  return (
    <section className="shieldwall-battlefield" aria-label="Battlefield view">
      <canvas
        ref={canvasRef}
        aria-label="Tactical battlefield"
        aria-describedby={keyboardHelpId}
        tabIndex={0}
      />
      <div className="shieldwall-battlefield__view-tools">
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
          {selectedEntityId && (
            <select
              aria-label="Warrior angle"
              disabled={!ready}
              value=""
              onChange={(event) => sceneRef.current?.inspectWarrior(event.currentTarget.value)}
            >
              <option value="" disabled>
                Warrior angle
              </option>
              <option value="face">Face</option>
              <option value="front">Front</option>
              <option value="three-quarter">Three-quarter</option>
              <option value="spear">Right side</option>
              <option value="shield">Left side</option>
              <option value="back">Back</option>
              <option value="grip">Right hand</option>
            </select>
          )}
          {visibleAnimals !== undefined && (
            <select
              aria-label="Inspect animal"
              value=""
              disabled={!ready || visibleAnimals.length === 0}
              onChange={(event) =>
                sceneRef.current?.inspectVisibleAnimal(event.currentTarget.value)
              }
            >
              <option value="" disabled>
                Inspect animal
              </option>
              {visibleAnimals.map(({ entityId, species }) => (
                <option key={entityId} value={entityId}>
                  {species === 'horse' ? 'Horse' : species === 'dromedary' ? 'Dromedary' : 'Dog'} ·{' '}
                  {entityId}
                </option>
              ))}
            </select>
          )}
        </div>
        <p id={keyboardHelpId} className="shieldwall-battlefield__camera-help">
          Click or Tab into the battlefield. <kbd>WASD</kbd> pans. <kbd>Q</kbd> rotates left and{' '}
          <kbd>E</kbd> rotates right.
        </p>
        <details className="shieldwall-battlefield__sight">
          <summary>Perception</summary>
          <section
            className="shieldwall-battlefield__sight-panel"
            aria-labelledby="estimated-sight-title"
          >
            {supportsReferenceHearing ? (
              <div className="shieldwall-battlefield__estimate-controls">
                <strong id="estimated-sight-title">
                  {referenceSoundClass === 'footsteps'
                    ? 'Estimated reference footsteps · walking person'
                    : referenceSoundClass === 'melee-clash'
                      ? `Estimated reference melee clash · ${REFERENCE_MELEE_CLASH_HEIGHT_METERS} m above ground`
                      : 'Estimated sight · standing person'}
                </strong>
                <label>
                  <span>Modality</span>
                  <select
                    aria-label="Estimate modality"
                    value={estimateModality}
                    onChange={(event) =>
                      setEstimateModality(event.currentTarget.value as EstimateModality)
                    }
                  >
                    <option value="sight">Sight</option>
                    <option value="hearing">Reference footsteps</option>
                    {supportsReferenceClash && (
                      <option value="melee-clash">Reference melee clash</option>
                    )}
                  </select>
                </label>
                <label>
                  <span>Observers</span>
                  <select
                    aria-label="Estimated overlay mode"
                    value={sightMode}
                    onChange={(event) => setSightMode(event.currentTarget.value as SightMode)}
                  >
                    <option value="off">Off</option>
                    <option value="warrior">Warrior</option>
                    <option value="group">Group</option>
                  </select>
                </label>
              </div>
            ) : (
              <label htmlFor="estimated-sight-mode">
                <strong id="estimated-sight-title">Estimated sight · standing person</strong>
                <select
                  id="estimated-sight-mode"
                  aria-label="Estimated sight mode"
                  value={sightMode}
                  onChange={(event) => setSightMode(event.currentTarget.value as SightMode)}
                >
                  <option value="off">Off</option>
                  <option value="warrior">Warrior</option>
                  <option value="group">Group</option>
                </select>
              </label>
            )}
            <p>
              {referenceSoundClass === 'footsteps'
                ? 'Reference walking footsteps over known terrain and weather'
                : referenceSoundClass === 'melee-clash'
                  ? 'Hypothetical chest-height contact over known terrain and weather'
                  : 'Based on known terrain and observed effects'}
            </p>
            <p
              className="shieldwall-battlefield__sight-status"
              role={estimate ? undefined : 'status'}
              aria-live={estimate ? 'off' : 'polite'}
              data-sight-mode={sightMode}
              data-estimate-kind={referenceSoundClass ? 'hearing' : 'sight'}
              data-estimate-sound-class={referenceSoundClass}
              data-sight-status={sightStatus}
              data-sight-sampled-tick={estimate?.tick}
              data-sight-observers={estimate?.observerCount ?? 0}
              data-estimate-samples={estimateSamples}
              data-sight-samples={estimateModality === 'sight' ? estimateSamples : 0}
              data-hearing-samples={referenceSoundClass ? estimateSamples : 0}
              data-sight-meshes={sightVisual.meshes}
            >
              {sightMessage}
            </p>
          </section>
        </details>
      </div>
      {heardSounds !== undefined && (
        <section
          className="shieldwall-battlefield__heard-sounds"
          aria-labelledby="heard-sounds-title"
          data-heard-report-count={heardSoundVisual.reports}
          data-heard-marker-meshes={heardSoundVisual.meshes}
          data-heard-sound-class={heardSoundVisual.first?.soundClass}
          data-heard-bearing-sector={heardSoundVisual.first?.bearingSector}
          data-heard-observed-tick={heardSoundVisual.first?.observedTick}
          data-heard-expires-tick={heardSoundVisual.first?.expiresTick}
          data-heard-listener-x={heardSoundVisual.first?.listenerX}
          data-heard-listener-z={heardSoundVisual.first?.listenerZ}
        >
          <div>
            <span>
              <strong id="heard-sounds-title">
                {showHeardSoundClasses ? 'Heard sounds' : 'Heard footsteps'}
              </strong>
              <small>Direction only · side and range unknown</small>
            </span>
            <label>
              <input
                type="checkbox"
                checked={heardSoundsVisible}
                onChange={(event) => {
                  const visible = event.target.checked;
                  heardSoundsVisibleRef.current = visible;
                  setHeardSoundsVisible(visible);
                  sceneRef.current?.setHeardSoundsVisible(visible);
                }}
              />
              Show {heardReportType} reports
            </label>
          </div>
          {!heardSoundsVisible ? (
            <p>{showHeardSoundClasses ? 'Sound' : 'Footstep'} reports hidden.</p>
          ) : heardSounds.length > 0 ? (
            <ol aria-label={`Heard ${heardReportType} reports`}>
              {heardSounds.map((report) => {
                const ageSeconds =
                  ((observation?.tick ?? report.observedTick) - report.observedTick) /
                  (observation?.tickHz ?? 1);
                return (
                  <li
                    key={report.heardId}
                    data-heard-sound-class={report.soundClass}
                    data-heard-listener-x={report.listenerPositionMeters.x}
                    data-heard-listener-z={report.listenerPositionMeters.z}
                    data-heard-observed-tick={report.observedTick}
                  >
                    <strong>
                      {showHeardSoundClasses &&
                        (report.soundClass === 'footsteps' ? 'Footsteps · ' : 'Melee clash · ')}
                      {heardBearingLabel(report.bearingSector)}
                    </strong>
                    <span>
                      {heardFreshness(
                        report.observedTick,
                        report.expiresTick,
                        observation?.tick ?? report.observedTick,
                      )}{' '}
                      · {ageSeconds < 0.1 ? 'now' : `${ageSeconds.toFixed(1)} s ago`}
                    </span>
                    <small>Listener {report.listenerEntityId}</small>
                  </li>
                );
              })}
            </ol>
          ) : (
            <p role="status">
              No {showHeardSoundClasses ? 'sounds' : 'footsteps'} heard. Move a listener closer
              while staying in cover.
            </p>
          )}
        </section>
      )}
      <details className="shieldwall-battlefield__settings">
        <summary>Display & sound</summary>
        <div className="shieldwall-battlefield__settings-panel">
          <button
            className="shieldwall-battlefield__effects-toggle"
            type="button"
            aria-pressed={simplerDistantShadows}
            onClick={() => setSimplerDistantShadows((value) => !value)}
          >
            Simpler distant shadows
          </button>
          <button
            className="shieldwall-battlefield__effects-toggle"
            type="button"
            aria-pressed={reducedEffects}
            onClick={() => setReducedEffects((value) => !value)}
          >
            Reduced effects
          </button>
          <div className="shieldwall-battlefield__sound-controls">
            <button
              className="shieldwall-battlefield__sound-toggle"
              type="button"
              aria-pressed={soundStatus === 'on'}
              aria-describedby={soundStatus === 'retry' ? 'battlefield-sound-status' : undefined}
              onClick={toggleSound}
            >
              Sound
            </button>
            <label className="shieldwall-battlefield__volume">
              <span>Volume</span>
              <input
                type="range"
                aria-label="Volume"
                aria-valuetext={`${soundVolume}%`}
                min="0"
                max="100"
                step="5"
                value={soundVolume}
                onChange={(event) => changeSoundVolume(Number(event.currentTarget.value))}
              />
              <output aria-hidden="true">{soundVolume}%</output>
            </label>
            {soundStatus === 'enabling' && (
              <p className="shieldwall-battlefield__sound-status" role="status">
                Starting sound…
              </p>
            )}
            {soundStatus === 'retry' && (
              <p
                id="battlefield-sound-status"
                className="shieldwall-battlefield__sound-status"
                role="status"
              >
                Sound unavailable. Select Sound to retry.
              </p>
            )}
          </div>
        </div>
      </details>
      <p
        className="shieldwall-battlefield__status"
        role="status"
        aria-live="polite"
        data-last-seen-count={contactVisual.lastSeen}
        data-enemy-meshes={contactVisual.enemyMeshes}
        data-enemy-entity-id={projectedEnemy?.entityId}
        data-enemy-x-ratio={projectedEnemy?.xRatio}
        data-enemy-y-ratio={projectedEnemy?.yRatio}
        data-mount-entity-id={projectedHorse?.entityId}
        data-mount-x-ratio={projectedHorse?.xRatio}
        data-mount-y-ratio={projectedHorse?.yRatio}
        data-enemy-shadow-casters={contactVisual.enemyShadowCasters}
        data-pickable-contacts={contactVisual.pickableContacts}
        data-friendly-cloaks={contactVisual.friendlyCloaks}
        data-low-detail-warriors={contactVisual.lowDetailWarriors}
        data-high-detail-warriors={contactVisual.highDetailWarriors}
        data-fallen-warriors={contactVisual.fallenWarriors}
        data-arena-art={terrainVisual?.art}
        data-terrain-ground-vertices={terrainVisual?.groundVertices}
        data-terrain-water-triangles={terrainVisual?.waterTriangles}
        data-terrain-vegetation-meshes={terrainVisual?.vegetationMeshes}
        data-terrain-snow-cover={terrainVisual?.snowCoverFraction}
        data-estate-buildings={terrainVisual?.estateBuildings}
        data-warrior-culture={warriorCulture ?? undefined}
        data-fog-end-meters={weatherVisual?.fogEndMeters}
        data-rain-streaks={weatherVisual?.rainStreaks}
        data-rain-phase={weatherVisual?.rainPhase}
        data-snowflakes={weatherVisual?.snowflakes}
        data-snow-phase={weatherVisual?.snowPhase}
        data-snow-cover={weatherVisual?.snowCoverFraction}
        data-moonlit={weatherVisual?.moonlit}
        data-fire-effects={fireVisual.effects}
        data-fire-flames={fireVisual.flames}
        data-fire-smoke={fireVisual.smoke}
        data-fire-meshes={fireVisual.meshes}
        data-fire-warm-lights={fireVisual.warmLights}
        data-fire-phase={fireVisual.phase}
        data-fire-observed-tick={fireVisual.latestObservedTick}
        data-structure-count={structureVisual.structures}
        data-structure-meshes={structureVisual.meshes}
        data-structure-pickable-meshes={structureVisual.pickableMeshes}
        data-structure-shadow-casters={structureVisual.shadowCasters}
        data-structure-debris-meshes={structureVisual.debrisMeshes}
        data-gate-status={structureVisual.status}
        data-gate-visibility={structureVisual.visibility}
        data-gate-solid-bounds={structureVisual.solidBounds}
        data-gate-observed-tick={structureVisual.observedTick}
        data-walkable-platforms={walkableStructureVisual.platforms}
        data-walkable-stairs={walkableStructureVisual.stairs}
        data-walkable-ramps={walkableStructureVisual.ramps}
        data-walkable-rock={walkableStructureVisual.rock}
        data-walkable-meshes={walkableStructureVisual.meshes}
        data-walkable-pickable-meshes={walkableStructureVisual.pickableMeshes}
        data-walkable-shadow-casters={walkableStructureVisual.shadowCasters}
        data-raised-surface-id={walkableStructureVisual.raisedSurfaceId}
        data-raised-elevation-meters={walkableStructureVisual.raisedElevationMeters}
        data-raised-x-ratio={walkableStructureVisual.raisedXRatio}
        data-raised-y-ratio={walkableStructureVisual.raisedYRatio}
      >
        {ready ? `Visible warriors: ${visibleCount}` : 'Preparing battlefield'}
      </p>
      {observation?.animalContacts !== undefined && (
        <p
          className="shieldwall-battlefield__projection"
          role="status"
          aria-label="Observed animal status"
          data-animal-visible={animalVisual.visible}
          data-animal-last-seen={animalVisual.lastSeen}
          data-animal-meshes={animalVisual.meshes}
          data-animal-live-meshes={animalVisual.liveMeshes}
          data-animal-marker-meshes={animalVisual.markerMeshes}
          data-animal-shadow-casters={animalVisual.shadowCasters}
          data-animal-pickable-meshes={animalVisual.pickableMeshes}
          data-animal-entity-id={animalVisual.first?.entityId}
          data-animal-species={animalVisual.first?.species}
          data-animal-gait={animalVisual.first?.gait}
          data-animal-activity={animalVisual.first?.activity}
          data-animal-observed-tick={animalVisual.first?.observedTick}
          data-animal-gait-phase={animalVisual.first?.gaitPhase}
          data-animal-horse-detail={animalVisual.horseDetail}
          data-animal-horse-tack={animalVisual.horseTack}
          data-animal-draft-harness={animalVisual.draftHarness}
        >
          Observed animals: {animalVisual.visible} visible, {animalVisual.lastSeen} last seen
        </p>
      )}
      {observation?.projectiles !== undefined && (
        <output
          className="shieldwall-battlefield__projection"
          aria-hidden="true"
          data-projectile-count={projectileVisual.count}
          data-projectile-observed-tick={projectileVisual.observedTick}
          data-projectile-id={projectileVisual.first?.projectileId}
          data-projectile-x={projectileVisual.first?.x}
          data-projectile-y={projectileVisual.first?.y}
          data-projectile-z={projectileVisual.first?.z}
        >
          Rendered arrows: {projectileVisual.count}
        </output>
      )}
      <output
        className="shieldwall-battlefield__projection"
        aria-hidden="true"
        data-entity-id={projectedOwnEntity?.entityId}
        data-weapon-kind={projectedOwnEntity?.weaponKind}
        data-dagger-mesh-visible={projectedOwnEntity?.daggerMeshVisible}
        data-pose-clip={projectedOwnEntity?.pose?.clip}
        data-pose-progress={projectedOwnEntity?.pose?.progress}
        data-pose-pitch={projectedOwnEntity?.pose?.pitch}
        data-pose-tick={projectedOwnEntity?.pose?.tick}
        data-warrior-detail={projectedOwnEntity?.pose?.detail}
        data-warrior-art={projectedOwnEntity?.warriorArt}
        data-x-ratio={projectedOwnEntity?.xRatio}
        data-y-ratio={projectedOwnEntity?.yRatio}
        data-camera-x={projectedOwnEntity?.cameraPosition.x}
        data-camera-y={projectedOwnEntity?.cameraPosition.y}
        data-camera-z={projectedOwnEntity?.cameraPosition.z}
      >
        {projectedOwnEntity
          ? `${projectedOwnEntity.entityId} with ${projectedOwnEntity.weaponKind} at ${(projectedOwnEntity.xRatio * 100).toFixed(1)}%, ${(projectedOwnEntity.yRatio * 100).toFixed(1)}%`
          : 'No own warrior projected'}
      </output>
      <output
        className="shieldwall-battlefield__destination"
        aria-hidden="true"
        data-x={projectedMoveDestination?.x}
        data-y={projectedMoveDestination?.y}
        data-z={projectedMoveDestination?.z}
        data-surface-id={projectedMoveDestination?.surfaceId}
      >
        {projectedMoveDestination
          ? `Move destination at X ${projectedMoveDestination.x}, Y ${projectedMoveDestination.y ?? 0}, Z ${projectedMoveDestination.z}${projectedMoveDestination.surfaceId ? ` on ${projectedMoveDestination.surfaceId}` : ''}`
          : 'No move destination rendered'}
      </output>
      <output
        className="shieldwall-battlefield__route-preview"
        aria-hidden="true"
        data-route-preview-scene
        data-kind={routePreviewTelemetry?.kind}
        data-waypoint-count={routePreviewTelemetry?.waypointCount}
        data-stop-count={routePreview?.stops?.length}
        data-facing-arrow-count={routePreviewTelemetry?.facingArrowCount}
        data-endpoint-x={routePreviewTelemetry?.endpoint.x}
        data-endpoint-y={routePreviewTelemetry?.endpoint.y}
        data-endpoint-z={routePreviewTelemetry?.endpoint.z}
        data-endpoint-surface={routePreview?.destinationSurfaceId}
      >
        {routePreviewTelemetry
          ? `${routePreviewTelemetry.kind} route with ${routePreviewTelemetry.waypointCount} waypoints to X ${routePreviewTelemetry.endpoint.x}, Y ${routePreviewTelemetry.endpoint.y ?? 0}, Z ${routePreviewTelemetry.endpoint.z}`
          : 'No route preview rendered'}
      </output>
      {error && (
        <p className="shieldwall-battlefield__error" role="alert">
          Battlefield renderer unavailable: {error}
        </p>
      )}
    </section>
  );
}
