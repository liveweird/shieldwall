// Generated from battle-v1.schema.json. Run pnpm contracts:generate. Do not edit.

/**
 * Shieldwall version 1 local simulation messages and scenario data.
 */
export type BattleProtocol =
  | Scenario
  | Command
  | CommandOutcome
  | FactionObservation
  | WorkerRequest
  | WorkerResponse
  | ReplayTrace
  | HeadlessRun
  | EquipmentCatalog
  | CampaignSave;
export type Scenario = {
  schemaVersion: 1;
  scenarioId: Identifier;
  /**
   * @maxItems 200
   */
  evasionArmor?: {
    entityId: Identifier;
    massKilograms: number;
  }[];
  /**
   * @maxItems 200
   */
  mountedChargeLoads?: {
    riderEntityId: Identifier;
    extraLoadKilograms: number;
  }[];
  rulesetId: Identifier;
  seed: number;
  tickHz: 30;
  arenaBoundsMeters: ArenaBoundsMeters;
  /**
   * @minItems 2
   * @maxItems 2
   */
  factionIds: Identifier[];
  /**
   * @minItems 2
   * @maxItems 200
   */
  entities: LivingEntity[];
  /**
   * @maxItems 198
   */
  animals?: AnimalInitialization[];
  packDelivery?: PackDeliveryDefinition;
  /**
   * @maxItems 198
   */
  dogHandlers?: DogHandlerAssociation[];
  /**
   * @maxItems 198
   */
  vehicles?: VehicleInitialization[];
  waterTransport?: WaterTransportDefinition;
  ferryCargo?: FerryCargoDefinition;
  ferryContested?: FerryContestedGroups;
  listeningPatrol?: ListeningPatrol;
  /**
   * @maxItems 8
   */
  commanderSuccessors?: VoiceCommander[];
  /**
   * @minItems 2
   * @maxItems 2
   */
  commanders?: VoiceCommander[];
  /**
   * @minItems 2
   * @maxItems 2
   */
  couriers?: CourierAssociation[];
  /**
   * @maxItems 200
   */
  groups: GroupDefinition[];
  contactPolicy: 'hidden' | 'all-visible-sandbox' | 'line-of-sight';
  skirmish?: SkirmishSpec;
  terrain?: Terrain;
  walkableStructure?: WalkableStructure;
  surfaceAssignments?: SurfaceAssignments;
  environment?: EnvironmentDefinition;
  fire?: FireDefinition;
  /**
   * @minItems 1
   * @maxItems 12
   */
  structures?: StructureDefinition[];
  /**
   * @maxItems 20
   */
  obstacles?: ArenaObstacle[];
};
export type Identifier = string;
export type Capability = 'group-movement' | 'mount-horse' | 'drive-vehicle' | 'handle-war-dog';
export type FacingRadians = number;
export type WoundRegion = 'head' | 'torso' | 'left-arm' | 'right-arm' | 'left-leg' | 'right-leg';
export type WoundKind = 'cut' | 'puncture' | 'blunt' | 'burn';
export type MeleeState =
  | {
      phase: 'ready' | 'incapacitated';
      phaseStartedTick: Tick;
    }
  | {
      phase: 'wind-up';
      phaseStartedTick: Tick;
      phaseEndsTick: Tick;
    }
  | {
      phase: 'shield-defense' | 'weapon-parry';
      phaseStartedTick: Tick;
      phaseEndsTick: Tick;
      contactStartTick: Tick;
      contactEndTick: Tick;
      bearingRadians: FacingRadians;
    }
  | {
      phase: 'recovery';
      phaseStartedTick: Tick;
      phaseEndsTick: Tick;
      strikeResolved?: true;
      attackInterrupted?: true;
    };
export type Tick = number;
export type LeadershipRoleId = 'norse-retinue-leader' | 'norse-hersir' | 'frankish-retinue-leader';
export type MoraleStatus = 'steady' | 'shaken' | 'routing' | 'recovering';
export type WeaponState =
  | {
      mode: 'melee' | 'bow';
      changedTick: Tick;
    }
  | {
      mode: 'switching';
      from: 'melee' | 'bow';
      to: 'melee' | 'bow';
      phaseStartedTick: Tick;
      phaseEndsTick: Tick;
    };
export type RangedState =
  | {
      phase: 'ready' | 'incapacitated';
      phaseStartedTick: Tick;
    }
  | {
      phase: 'drawing' | 'aiming' | 'recovery';
      phaseStartedTick: Tick;
      phaseEndsTick: Tick;
      drawInterrupted?: true;
    };
export type AnimalProfileId = 'horse-v1' | 'dog-v1' | 'dromedary-v1';
export type VehicleProfileId = 'cart-v1' | 'carriage-v1';
export type EngagementStance = 'attack-on-sight' | 'attack-when-engaged' | 'remain-passive';
/**
 * @minItems 1
 * @maxItems 12
 */
export type SurfaceAssignments = SurfaceAssignment[];
export type SnowDepthMillimeters = number;
export type FireMaterialId = 'grass' | 'brush' | 'timber';
export type CommandOrder =
  | GroupOrder
  | FerryOrder
  | FerryCargoOrder
  | WarDogOrder
  | {
      kind: 'queue-waypoint';
      waypoint: MoveWaypoint;
    }
  | {
      kind: 'queue-attack';
      targetEntityId: Identifier;
    }
  | {
      kind: 'charge';
      targetEntityId: Identifier;
    }
  | {
      kind: 'attack';
      targetEntityId: Identifier;
    }
  | {
      kind: 'remove-waypoint';
      target: MoveWaypointRef;
    }
  | {
      kind: 'drop-weapon';
      entityId: Identifier;
    }
  | {
      kind: 'pick-up-weapon';
      entityId: Identifier;
      weaponId: Identifier;
    }
  | {
      kind: 'pick-up-shield';
      entityId: Identifier;
      shieldId: Identifier;
    }
  | {
      kind: 'set-engagement-stance';
      stance: EngagementStance;
    }
  | {
      kind: 'set-combat-formation';
      policy: CombatFormationPolicy;
    }
  | {
      kind: 'set-engagement-mode';
      mode: EngagementMode;
    }
  | {
      kind: 'cancel-delivery';
      targetCommandId: Identifier;
    }
  | {
      kind: 'harness';
      driverEntityId: Identifier;
      horseEntityId: Identifier;
      vehicleId: Identifier;
    }
  | {
      kind: 'unharness';
      driverEntityId: Identifier;
    }
  | {
      kind: 'mount';
      riderEntityId: Identifier;
      horseEntityId: Identifier;
    }
  | {
      kind: 'dismount';
      riderEntityId: Identifier;
    }
  | {
      kind: 'split';
      /**
       * @minItems 1
       * @maxItems 199
       */
      memberIds: Identifier[];
      newGroupId: Identifier;
    }
  | {
      kind: 'merge';
      sourceGroupId: Identifier;
      sourceGroupRevision: number;
    };
export type GroupOrder =
  | {
      kind: 'move';
      destinationMeters: GroundPointMeters;
      destinationFacingRadians?: FacingRadians;
      /**
       * @minItems 1
       * @maxItems 7
       */
      remainingWaypointsMeters?: MoveWaypoint[];
      destinationSurfaceId?: Identifier;
      style?: 'withdraw' | 'charge';
    }
  | {
      kind: 'hold';
    }
  | {
      kind: 'engage';
    }
  | {
      kind: 'rally';
    }
  | {
      kind: 'shoot';
    }
  | {
      kind: 'reorient';
      facingRadians: FacingRadians;
    }
  | {
      kind: 'form';
      formation: FormationSpec;
    };
export type FerryOrder =
  | {
      kind: 'board-ferry';
      vesselId: Identifier;
    }
  | {
      kind: 'disembark-ferry';
      vesselId: Identifier;
    }
  | {
      kind: 'cancel-ferry';
      vesselId: Identifier;
    }
  | {
      kind: 'cross-ferry';
      vesselId: Identifier;
      landingId: Identifier;
    }
  | {
      kind: 'approach-ferry-rescue';
      vesselId: Identifier;
    }
  | {
      kind: 'return-ferry-rescue';
      vesselId: Identifier;
    }
  | {
      kind: 'transfer-ferry-rescue';
      vesselId: Identifier;
      reliefVesselId: Identifier;
    };
export type FerryCargoOrder =
  | {
      kind: 'load-ferry-cargo';
      vesselId: Identifier;
      cargoId: Identifier;
    }
  | {
      kind: 'unload-ferry-cargo';
      vesselId: Identifier;
      cargoId: Identifier;
    };
export type CombatFormationPolicy = 'preserve-formation' | 'engage-at-will';
export type EngagementMode = 'engage-at-will' | 'engage-when-attacked' | 'preserve-formation';
export type CommandOutcome =
  | {
      commandId: Identifier;
      status: 'accepted';
      acceptedTick: Tick;
      executeTick: Tick;
      sequence: Tick;
      schemaVersion: 1;
    }
  | {
      commandId: Identifier;
      status: 'executed';
      acceptedTick: Tick;
      executeTick: Tick;
      sequence: Tick;
      schemaVersion: 1;
    }
  | {
      commandId: Identifier;
      status: 'cancelled';
      acceptedTick: Tick;
      cancelledTick: Tick;
      sequence: Tick;
      reason:
        | 'superseded'
        | 'stale-group'
        | 'battle-ended'
        | 'mount-unavailable'
        | 'harness-unavailable'
        | 'weapon-unavailable'
        | 'shield-unavailable'
        | 'war-dog-unavailable'
        | 'ferry-unavailable'
        | 'commander-unavailable'
        | 'courier-unavailable'
        | 'receiver-unavailable'
        | 'delivery-unavailable'
        | 'delivery-failed'
        | 'delivery-cancelled'
        | 'unsupported-order'
        | 'waypoint-queue-full'
        | 'waypoint-unavailable'
        | 'target-unavailable'
        | 'outside-arena'
        | 'impassable-terrain'
        | 'courier-busy';
      schemaVersion: 1;
    }
  | {
      commandId: Identifier;
      status: 'rejected';
      rejectedTick: Tick;
      reason: RejectionCode;
      schemaVersion: 1;
    };
export type RejectionCode =
  | 'recipient-unavailable'
  | 'stale-group'
  | 'outside-arena'
  | 'impassable-terrain'
  | 'id-conflict'
  | 'issuer-mismatch'
  | 'wrong-battle'
  | 'unknown-faction'
  | 'unsupported-order'
  | 'waypoint-queue-full'
  | 'waypoint-unavailable'
  | 'target-unavailable'
  | 'invalid-membership'
  | 'group-id-unavailable'
  | 'invalid-formation'
  | 'battle-ended'
  | 'ai-controlled-faction'
  | 'mount-unavailable'
  | 'harness-unavailable'
  | 'weapon-unavailable'
  | 'shield-unavailable'
  | 'war-dog-unavailable'
  | 'ferry-unavailable'
  | 'commander-busy'
  | 'commander-unavailable'
  | 'courier-busy'
  | 'courier-unavailable'
  | 'receiver-unavailable'
  | 'delivery-unavailable';
export type FactionObservation = {
  schemaVersion: 1;
  rulesetId?: Identifier;
  includesMoveDestinationOffsets?: true;
  scenarioId: Identifier;
  factionId: Identifier;
  tick: Tick;
  tickHz: 30;
  ownEntities: LivingEntity[];
  /**
   * @maxItems 200
   */
  ownWoundResponses?: OwnWoundResponse[];
  /**
   * @maxItems 200
   */
  ownFatalities?: OwnFatality[];
  /**
   * @maxItems 256
   */
  ownBloodMarks?: OwnBloodMark[];
  /**
   * @maxItems 200
   */
  groundShields?: GroundShield[];
  /**
   * @maxItems 400
   */
  groundWeapons?: GroundWeapon[];
  /**
   * @maxItems 200
   */
  shieldPickups?: ShieldPickup[];
  /**
   * @maxItems 200
   */
  weaponPickups?: WeaponPickup[];
  ownGroups: ObservedGroup[];
  groupCreationPrefix?: 'detachment-0-' | 'detachment-1-';
  enemyContacts: EnemyContact[];
  /**
   * @maxItems 198
   */
  animalContacts?: AnimalContact[];
  /**
   * @maxItems 1
   */
  groundPackContacts?: GroundPackContact[];
  /**
   * @maxItems 16
   */
  heardSounds?: HeardSound[];
  commanderSuccession?: CommanderSuccession;
  commander?: VoiceCommander;
  courier?: CourierAssociation;
  /**
   * @maxItems 8
   */
  courierDeliveries?: CourierOrderDelivery[];
  courierReturn?: CourierReturn;
  /**
   * @maxItems 8
   */
  orderDeliveries?: VoiceOrderDelivery[];
  /**
   * @minItems 2
   * @maxItems 4
   */
  ferryLandings?: FerryLanding[];
  /**
   * @minItems 1
   * @maxItems 2
   */
  ferryCorridors?: FerryCorridor[];
  /**
   * @maxItems 2
   */
  ferryContacts?: FerryContact[];
  ferryRescue?: FerryRescueObservation;
  ferryContested?: FerryContestedGroups;
  /**
   * @maxItems 1
   */
  ferryCargoContacts?: FerryCargoContact[];
  /**
   * @maxItems 198
   */
  warDogs?: WarDogObservation[];
  /**
   * @maxItems 198
   */
  mounts?: MountAssociation[];
  /**
   * @maxItems 198
   */
  vehicleContacts?: VehicleContact[];
  /**
   * @maxItems 198
   */
  harnesses?: HarnessAssociation[];
  /**
   * @maxItems 200
   */
  infantryCharges?: InfantryChargeObservation[];
  /**
   * @maxItems 64
   */
  meleeEvents?: MeleeEvent[];
  battleOutcome?: BattleOutcome;
  battleId: Identifier;
  arenaBoundsMeters?: ArenaBoundsMeters;
  terrain?: Terrain;
  walkableStructure?: WalkableStructure;
  /**
   * @maxItems 12
   */
  ownSurfaceAssignments?: SurfaceAssignment[];
  environment?: ObservedEnvironment;
  /**
   * @maxItems 128
   */
  fireEffects?: ObservedFireEffect[];
  /**
   * @maxItems 12
   */
  structures?: ObservedStructure[];
  /**
   * @maxItems 20
   */
  obstacles?: ArenaObstacle[];
  /**
   * @maxItems 12800
   */
  projectiles?: ObservedProjectile[];
  /**
   * @maxItems 200
   */
  archerFocus?: ArcherFocus[];
  /**
   * @maxItems 128
   */
  rangedEvents?: RangedEvent[];
};
export type GroupMovementState = {
  status: 'holding' | 'moving' | 'arrived' | 'blocked';
  changedTick: Tick;
  commandId?: Identifier;
  reason?: 'no-route' | 'occupied' | 'morale';
  phase?: 'compressing' | 'traversing' | 'reforming';
};
export type AnimalSpecies = 'horse' | 'dog' | 'dromedary';
export type AnimalActivity =
  'resting' | 'roaming' | 'fleeing' | 'incapacitated' | 'ridden' | 'pulling' | 'attacking';
export type AnimalGait = 'stand' | 'walk' | 'trot' | 'canter' | 'pace';
export type PackPosture = 'standing' | 'kneeling';
export type CourierOrderDelivery = {
  commandId: Identifier;
  recipientGroupId: Identifier;
  recipientGroupRevision: number;
  commanderEntityId: Identifier;
  courierEntityId: Identifier;
  receiverEntityId: Identifier;
  sourceReceiver?: MergeDeliveryReceiver;
  targetAcknowledgedTick?: Tick;
  rendezvousMeters: PositionMeters;
  startTick: Tick;
  deadlineTick: Tick;
  status: 'outbound' | 'delivered' | 'failed' | 'cancelled';
  finishedTick?: Tick;
};
export type FerryHullStatus = 'intact' | 'disabled' | 'destroyed';
export type FerryCargoLocation =
  | {
      kind: 'shore';
      landingId: Identifier;
    }
  | {
      kind: 'aboard';
      vesselId: Identifier;
    };
export type WarDogMode = 'following' | 'holding' | 'released' | 'recalling' | 'separated';
export type VehicleStatus = 'intact' | 'destroyed';
export type BattleOutcome =
  | {
      status: 'ongoing';
      timeLimitTick: Tick;
    }
  | TerminalBattleOutcome;
export type TerminalBattleOutcome =
  | {
      status: 'victory';
      timeLimitTick: Tick;
      resolvedTick: Tick;
      winnerFactionId: Identifier;
      reason: 'opponent-broken' | 'opponent-incapacitated';
    }
  | {
      status: 'draw';
      timeLimitTick: Tick;
      resolvedTick: Tick;
      reason: 'mutual-break' | 'mutual-incapacity' | 'time-limit';
    };
export type StructureStatus = 'intact' | 'burning' | 'damaged' | 'destroyed';
export type ObservedProjectile = ObservedProjectile1 & {
  projectileId: Identifier;
  arrowProfileId: Identifier;
  releasedTick?: Tick;
  observedTick?: Tick;
  firstObservedTick?: Tick;
  positionMeters: PositionMeters;
  velocityMetersPerSecond: VelocityMetersPerSecond;
};
export type ObservedProjectile1 =
  | {
      releasedTick: Tick;
      [k: string]: unknown;
    }
  | {
      observedTick: Tick;
      firstObservedTick: Tick;
      [k: string]: unknown;
    };
export type RangedEvent =
  | {
      kind: 'release';
      eventId: Identifier;
      projectileId: Identifier;
      tick: Tick;
      positionMeters: PositionMeters;
      shooterId?: Identifier;
    }
  | {
      kind: 'impact';
      eventId: Identifier;
      projectileId: Identifier;
      tick: Tick;
      positionMeters: PositionMeters;
      result:
        | 'body-hit'
        | 'shield-block'
        | 'terrain-hit'
        | 'corpse-hit'
        | 'ground-hit'
        | 'out-of-bounds'
        | 'expired';
      targetId?: Identifier;
      region?: WoundRegion;
      friendlyFire?: boolean;
    };
export type WorkerRequestPayload =
  | {
      kind: 'initialize';
      battleId: Identifier;
      scenario: Scenario;
      playerFactionId: Identifier;
      includeMoveFrameFacing?: true;
      includeMoveWaypointRefs?: true;
      includeMoveDestinationOffsets?: true;
      includeOwnBloodMarks?: true;
      initialRate: BattleRate;
    }
  | {
      kind: 'initialize-spectator';
      battleId: Identifier;
      scenario: Scenario;
      viewFactionId: Identifier;
      includeOwnBloodMarks?: true;
      initialRate: BattleRate;
    }
  | {
      kind: 'set-view-faction';
      factionId: Identifier;
    }
  | {
      kind: 'submit-command';
      command: Command;
    }
  | {
      kind: 'set-rate';
      rate: BattleRate;
      pauseAtTick?: Tick;
    }
  | {
      kind: 'set-suspended';
      suspended: boolean;
    }
  | {
      kind: 'observe';
    };
export type BattleRate = 0 | 1 | 2 | 4;
export type WorkerResponsePayload =
  | {
      kind: 'ready';
      observation: FactionObservation;
      clock: ClockStatus;
    }
  | {
      kind: 'command-outcome';
      outcome: CommandOutcome;
    }
  | {
      kind: 'frame';
      observation: FactionObservation;
      clock: ClockStatus;
    }
  | {
      kind: 'error';
      code: WorkerErrorCode;
      message: string;
    };
export type WorkerErrorCode =
  | 'invalid-payload'
  | 'unsupported-version'
  | 'not-initialized'
  | 'already-initialized'
  | 'invalid-scenario'
  | 'invalid-faction'
  | 'read-only'
  | 'internal-error';
export type ReplayTrace = {
  schemaVersion: 1;
  battleId: Identifier;
  build: Identifier;
  rulesetId: Identifier;
  seed: number;
  initialScenario: Scenario;
  commands: TraceCommand[];
  finalTick: Tick;
  /**
   * @minItems 1
   * @maxItems 2
   */
  finalFerries?: FerryReplayState[];
  finalFerryCargo?: FerryCargoState;
  /**
   * @maxItems 198
   */
  finalAnimals?: AnimalReplayState[];
  finalPackDelivery?: PackDeliveryReplayState;
  /**
   * @maxItems 198
   */
  finalWarDogs?: WarDogReplayState[];
  /**
   * @maxItems 198
   */
  finalMounts?: MountAssociation[];
  /**
   * @maxItems 198
   */
  finalVehicles?: VehicleReplayState[];
  /**
   * @maxItems 198
   */
  finalHarnesses?: HarnessAssociation[];
  /**
   * @maxItems 128
   */
  aiDecisions?: AiDecision[];
  /**
   * @minItems 2
   * @maxItems 2
   */
  finalObservations?: FactionObservation[];
};
export type AiPlan = 'advance' | 'hold' | 'withdraw' | 'rally';
export type AiAction = 'hold' | 'advance' | 'engage' | 'form' | 'withdraw' | 'rally' | 'shoot';
export type CampaignChapterId = 'meadow' | 'cliff-hamlet' | 'reedwater-ford';

export interface ArenaBoundsMeters {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}
export interface LivingEntity {
  entityId: Identifier;
  factionId: Identifier;
  speciesId: Identifier;
  capabilities: Capability[];
  positionMeters: PositionMeters;
  facingRadians: FacingRadians;
  equipment?: EquipmentLoadout;
  condition?: CharacterCondition;
  meleeState?: MeleeState;
  shieldBraced?: boolean;
  leadershipExpertise?: number;
  leadershipRoleId?: LeadershipRoleId;
  moraleState?: MoraleState;
  ammunition?: AmmunitionState;
  weaponState?: WeaponState;
  rangedState?: RangedState;
}
export interface PositionMeters {
  x: number;
  y: number;
  z: number;
}
export interface EquipmentLoadout {
  weaponProfileId: Identifier;
  shieldProfileId: Identifier;
  spareMeleeWeaponProfileId?: Identifier;
  weaponMissing?: true;
  shieldMissing?: true;
  ranged?: RangedLoadout;
}
export interface RangedLoadout {
  bowProfileId: Identifier;
  arrowProfileId: Identifier;
  quiverProfileId: Identifier;
}
export interface CharacterCondition {
  stamina: number;
  /**
   * @maxItems 256
   */
  wounds: Wound[];
  bloodLossFraction?: number;
  incapacitated?: boolean;
  morale?: number;
}
export interface Wound {
  woundId: Identifier;
  region: WoundRegion;
  kind: WoundKind;
  severity: number;
}
export interface MoraleState {
  status: MoraleStatus;
  changedTick: Tick;
  leaderInfluence: number;
  support: number;
}
export interface AmmunitionState {
  arrowsRemaining: number;
}
export interface AnimalInitialization {
  entityId: Identifier;
  profileId: AnimalProfileId;
  positionMeters: PositionMeters;
  facingRadians: FacingRadians;
  roamGait?: 'walk' | 'trot' | 'pace';
  /**
   * @minItems 1
   * @maxItems 8
   */
  roamWaypointsMeters?: GroundPointMeters[];
}
export interface GroundPointMeters {
  x: number;
  z: number;
}
export interface PackDeliveryDefinition {
  camelId: Identifier;
  handlerId: Identifier;
  cargoId: Identifier;
  leftMassKg: number;
  rightMassKg: number;
  source: PackDeliveryBay;
  destination: PackDeliveryBay;
  /**
   * @maxItems 16
   */
  routeMeters: GroundPointMeters[];
}
export interface PackDeliveryBay {
  camelPositionMeters: GroundPointMeters;
  handlerPositionMeters: GroundPointMeters;
  packPositionMeters: GroundPointMeters;
  facingRadians: FacingRadians;
}
export interface DogHandlerAssociation {
  handlerEntityId: Identifier;
  dogEntityId: Identifier;
}
export interface VehicleInitialization {
  vehicleId: Identifier;
  factionId: Identifier;
  profileId: VehicleProfileId;
  positionMeters: PositionMeters;
  facingRadians: FacingRadians;
  cargoMassKilograms: number;
}
export interface WaterTransportDefinition {
  /**
   * @minItems 2
   * @maxItems 4
   */
  landings: FerryLanding[];
  /**
   * @minItems 1
   * @maxItems 2
   */
  corridors: FerryCorridor[];
  /**
   * @minItems 1
   * @maxItems 2
   */
  vessels: FerryInitialization[];
  rescue?: FerryRescueDefinition;
}
export interface FerryLanding {
  landingId: Identifier;
  berthPositionMeters: PositionMeters;
  facingRadians: FacingRadians;
  /**
   * @minItems 1
   * @maxItems 4
   */
  shoreSlotsMeters: PositionMeters[];
}
export interface FerryCorridor {
  corridorId: Identifier;
  /**
   * @minItems 2
   * @maxItems 2
   */
  landingIds: Identifier[];
  /**
   * @minItems 1
   * @maxItems 8
   */
  waypointsMeters?: PositionMeters[];
}
export interface FerryInitialization {
  vesselId: Identifier;
  factionId: Identifier;
  profileId: 'shuttle-ferry-v1';
  corridorId: Identifier;
  landingId: Identifier;
  moored?: true;
  initialIntegrityFraction?: number;
}
export interface FerryRescueDefinition {
  disabledVesselId: Identifier;
  reliefVesselId: Identifier;
  stationMeters: PositionMeters;
  reliefPositionMeters: PositionMeters;
  facingRadians: FacingRadians;
  lossTick?: Tick;
  /**
   * @minItems 1
   * @maxItems 8
   */
  approachWaypointsMeters?: PositionMeters[];
}
export interface FerryCargoDefinition {
  cargoId: Identifier;
  factionId: Identifier;
  massKilograms: number;
  initialLandingId: Identifier;
  /**
   * @minItems 2
   * @maxItems 4
   */
  shoreSlots: {
    landingId: Identifier;
    positionMeters: PositionMeters;
  }[];
}
export interface FerryContestedGroups {
  shuttleGroupId: Identifier;
  reliefGroupId: Identifier;
}
export interface ListeningPatrol {
  groupId: Identifier;
  destinationMeters: GroundPointMeters;
}
export interface VoiceCommander {
  factionId: Identifier;
  groupId: Identifier;
  entityId: Identifier;
}
export interface CourierAssociation {
  factionId: Identifier;
  groupId: Identifier;
  entityId: Identifier;
}
export interface GroupDefinition {
  groupId: Identifier;
  factionId: Identifier;
  /**
   * @minItems 1
   * @maxItems 200
   */
  memberIds: Identifier[];
  initialOrder?: InitialGroupOrder;
  initialFormation?: FormationSpec;
  initialFormationSpacing?: 'authored';
  initialEngagementStance?: EngagementStance;
}
export interface InitialGroupOrder {
  kind: 'hold' | 'engage' | 'shoot';
}
export interface FormationSpec {
  filesPerRank: number;
  facingRadians: FacingRadians;
  rankCount?: number;
  shape?: 'wedge';
  stance?: 'shieldwall';
}
export interface SkirmishSpec {
  /**
   * @maxItems 2
   */
  aiFactionIds: Identifier[];
  timeLimitTicks: number;
  breakGraceTicks: number;
  breakSteadyFraction: number;
  aiDoctrine?: 'bow-support' | 'listening-post';
}
export interface Terrain {
  cellsX: number;
  cellsZ: number;
  /**
   * @minItems 4
   * @maxItems 4225
   */
  heightsMeters: number[];
  /**
   * @minItems 1
   * @maxItems 4096
   */
  cells: TerrainCell[];
}
export interface TerrainCell {
  surface: 'grass' | 'earth' | 'mud' | 'stone';
  waterSurfaceMeters?: number;
  waterCurrentMetersPerSecond?: {
    x: number;
    z: number;
  };
  vegetation?: 'scrub' | 'woodland';
}
export interface WalkableStructure {
  /**
   * @minItems 1
   * @maxItems 1
   */
  platforms: WalkablePlatform[];
  /**
   * @minItems 1
   * @maxItems 2
   */
  stairs: WalkableStair[];
}
export interface WalkablePlatform {
  surfaceId: Identifier;
  boundsMeters: ArenaBoundsMeters;
  elevationMeters: number;
  thicknessMeters: number;
}
export interface WalkableStair {
  connectionId: Identifier;
  fromSurfaceId: Identifier;
  toSurfaceId: Identifier;
  lowerLandingMeters: GroundPointMeters;
  upperLandingMeters: GroundPointMeters;
  widthMeters: number;
  stepCount?: number;
  surfaceKind?: 'ramp';
}
export interface SurfaceAssignment {
  entityId: Identifier;
  supportId: Identifier;
}
export interface EnvironmentDefinition {
  initialWetnessFraction: number;
  initialSnowDepthMillimeters?: SnowDepthMillimeters;
  /**
   * @minItems 1
   * @maxItems 24
   */
  keyframes: EnvironmentKeyframe[];
}
export interface EnvironmentKeyframe {
  tick: Tick;
  forcing: EnvironmentForcing;
}
export interface EnvironmentForcing {
  illuminanceLux: number;
  meteorologicalOpticalRangeMeters: number;
  rainMillimetersPerHour: number;
  snowfallMillimetersPerHour?: number;
  relativeHumidityFraction: number;
  windMetersPerSecond: {
    x: number;
    z: number;
  };
}
export interface FireDefinition {
  /**
   * @minItems 1
   * @maxItems 64
   */
  patches: FirePatchDefinition[];
}
export interface FirePatchDefinition {
  patchId: Identifier;
  positionMeters: GroundPointMeters;
  radiusMeters: number;
  materialId: FireMaterialId;
  initialFuelFraction: number;
  initialMoistureFraction: number;
  ignitionTick?: Tick;
}
export interface StructureDefinition {
  obstacleId: Identifier;
  fuelPatchId: Identifier;
  integritySecondsAtFullFlame: number;
}
export interface ArenaObstacle {
  obstacleId: Identifier;
  boundsMeters: ArenaBoundsMeters;
  heightMeters: number;
  baseElevationMeters?: number;
}
export interface Command {
  schemaVersion: 1;
  commandId: Identifier;
  issuerFactionId: Identifier;
  groupId: Identifier;
  groupRevision: number;
  order: CommandOrder;
  delivery?: 'courier';
  battleId: Identifier;
}
export interface MoveWaypoint {
  x: number;
  z: number;
  facingRadians?: FacingRadians;
  surfaceId?: Identifier;
}
export interface WarDogOrder {
  kind: 'war-dog';
  handlerEntityId: Identifier;
  dogEntityId: Identifier;
  action: 'follow' | 'hold' | 'release' | 'recall';
}
export interface MoveWaypointRef {
  commandId: Identifier;
  index: number;
}
export interface OwnWoundResponse {
  entityId: Identifier;
  woundId: Identifier;
  startedTick: Tick;
  expiresTick: Tick;
}
export interface OwnFatality {
  entityId: Identifier;
  woundId: Identifier;
  tick: Tick;
}
export interface OwnBloodMark {
  tick: Tick;
  positionMeters: PositionMeters;
  intensity: number;
}
export interface GroundShield {
  shieldId: Identifier;
  shieldProfileId: Identifier;
  positionMeters: PositionMeters;
  droppedTick: Tick;
}
export interface GroundWeapon {
  weaponId: Identifier;
  weaponProfileId: Identifier;
  positionMeters: PositionMeters;
  droppedTick: Tick;
  condition: number;
}
export interface ShieldPickup {
  entityId: Identifier;
  shieldId: Identifier;
  startTick: Tick;
  finishTick: Tick;
}
export interface WeaponPickup {
  entityId: Identifier;
  weaponId: Identifier;
  startTick: Tick;
  finishTick: Tick;
}
export interface ObservedGroup {
  groupId: Identifier;
  revision: number;
  /**
   * @minItems 1
   */
  memberIds: Identifier[];
  activeOrder: GroupOrder;
  mountedAttackTargetId?: Identifier;
  movement?: GroupMovementState;
  formation?: FormationSpec;
  engagementStance?: EngagementStance;
  combatFormation?: CombatFormationPolicy;
  moveFrameFacingRadians?: FacingRadians;
  /**
   * @minItems 1
   * @maxItems 8
   */
  moveWaypointRefs?: MoveWaypointRef[];
  /**
   * @minItems 1
   * @maxItems 8
   */
  attackWaypoints?: {
    ref: MoveWaypointRef;
    targetEntityId: Identifier;
  }[];
  leaderEntityId?: Identifier;
  /**
   * @maxItems 200
   */
  movementMemberIds?: Identifier[];
  /**
   * Owned formation endpoint offsets relative to the move destination, empty when no members can move.
   *
   * @maxItems 200
   */
  moveDestinationOffsetsMeters?: GroundPointMeters[];
  /**
   * Owned active cross-support transfer readiness for recovery on its source support.
   */
  stairRecovery?: {
    sourceSupportId: Identifier;
    available: boolean;
  };
  cohesion?: number;
}
export interface EnemyContact {
  entityId: Identifier;
  observedTick: Tick;
  visibility: 'visible' | 'last-seen';
  positionMeters: PositionMeters;
  facingRadians?: FacingRadians;
  equipment?: EquipmentLoadout;
  meleeState?: MeleeState;
  shieldBraced?: boolean;
  moraleStatus?: MoraleStatus;
  weaponState?: WeaponState;
  rangedState?: RangedState;
}
export interface AnimalContact {
  entityId: Identifier;
  profileId: AnimalProfileId;
  species: AnimalSpecies;
  body: AnimalBodyDimensions;
  positionMeters: PositionMeters;
  facingRadians: FacingRadians;
  activity: AnimalActivity;
  gait: AnimalGait;
  speedMetersPerSecond: number;
  packGear?: PackGear;
  ownHorseCondition?: {
    staminaFraction: number;
    fearFraction: number;
    injuryFraction: number;
  };
  observedTick: Tick;
  visibility: 'visible' | 'last-seen';
}
export interface AnimalBodyDimensions {
  withersHeightMeters: number;
  torsoLengthMeters: number;
  shoulderWidthMeters: number;
  pelvisWidthMeters: number;
  clearanceRadiusMeters: number;
}
export interface PackGear {
  posture: PackPosture;
  loaded: boolean;
}
export interface GroundPackContact {
  cargoId: Identifier;
  positionMeters: PositionMeters;
  observedTick: Tick;
  visibility: 'visible' | 'last-seen';
}
export interface HeardSound {
  heardId: Identifier;
  soundClass: 'footsteps' | 'melee-clash';
  observedTick: Tick;
  expiresTick: Tick;
  listenerEntityId: Identifier;
  listenerPositionMeters: PositionMeters;
  bearingSector: number;
}
export interface CommanderSuccession {
  status: 'assigned' | 'vacant';
  lostCommanderEntityId: Identifier;
  changedTick: Tick;
}
export interface MergeDeliveryReceiver {
  groupId: Identifier;
  groupRevision: number;
  entityId: Identifier;
}
export interface CourierReturn {
  commandId: Identifier;
  courierEntityId: Identifier;
  commanderEntityId: Identifier;
  destinationMeters: PositionMeters;
  target: 'commander' | 'handoff-point';
  targetCommanderEntityId?: Identifier;
  startTick: Tick;
  deadlineTick: Tick;
  status: 'returning' | 'returned' | 'failed' | 'cancelled';
  finishedTick?: Tick;
}
export interface VoiceOrderDelivery {
  commandId: Identifier;
  recipientGroupId: Identifier;
  recipientGroupRevision: number;
  commanderEntityId: Identifier;
  receiverEntityId: Identifier;
  sourceReceiver?: MergeDeliveryReceiver;
  startTick: Tick;
  deadlineTick: Tick;
  status: 'speaking' | 'delivered' | 'failed' | 'cancelled';
  finishedTick?: Tick;
}
export interface FerryContact {
  vesselId: Identifier;
  factionId: Identifier;
  profileId: 'shuttle-ferry-v1';
  positionMeters: PositionMeters;
  facingRadians: FacingRadians;
  speedMetersPerSecond: number;
  observedTick: Tick;
  visibility: 'visible' | 'last-known';
  status?: FerryHullStatus;
  ownState?: FerryReplayState;
}
export interface FerryReplayState {
  vesselId: Identifier;
  factionId: Identifier;
  profileId: 'shuttle-ferry-v1';
  corridorId: Identifier;
  positionMeters: PositionMeters;
  facingRadians: FacingRadians;
  speedMetersPerSecond: number;
  phase: 'docked' | 'crossing' | 'blocked' | 'disabled' | 'alongside';
  landingId?: Identifier;
  destinationLandingId?: Identifier;
  routeLegIndex?: number;
  moored?: true;
  integrityFraction?: number;
  status?: FerryHullStatus;
  manifest?: FerryManifest;
  rescuedManifest?: FerryManifest;
  rescueTransfer?: FerryRescueTransfer;
}
export interface FerryManifest {
  groupId: Identifier;
  groupRevision: number;
  /**
   * @minItems 1
   * @maxItems 4
   */
  memberIds: Identifier[];
  passengerMassKilograms: number;
  /**
   * @minItems 1
   * @maxItems 4
   */
  deckSlotIndices?: number[];
  phase: 'boarding' | 'aboard' | 'disembarking' | 'awaiting-landing';
  completeTick?: Tick;
}
export interface FerryRescueTransfer {
  groupId: Identifier;
  groupRevision: number;
  reliefVesselId: Identifier;
  clearTicks: number;
}
export interface FerryRescueObservation {
  disabledVesselId: Identifier;
  reliefVesselId: Identifier;
  stationMeters: PositionMeters;
  reliefPositionMeters: PositionMeters;
  facingRadians: FacingRadians;
  reliefLandingId: Identifier;
  /**
   * @minItems 1
   * @maxItems 8
   */
  approachWaypointsMeters?: PositionMeters[];
}
export interface FerryCargoContact {
  cargoId: Identifier;
  factionId: Identifier;
  positionMeters: PositionMeters;
  observedTick: Tick;
  visibility: 'visible' | 'last-known';
  ownState?: FerryCargoState;
}
export interface FerryCargoState {
  cargoId: Identifier;
  factionId: Identifier;
  massKilograms: number;
  location: FerryCargoLocation;
  transfer?: FerryCargoTransfer;
}
export interface FerryCargoTransfer {
  action: 'load' | 'unload';
  phase: 'transferring' | 'awaiting-shore';
  vesselId: Identifier;
  landingId: Identifier;
  groupId: Identifier;
  groupRevision: number;
  completeTick?: Tick;
}
export interface WarDogObservation {
  handlerEntityId: Identifier;
  dogEntityId: Identifier;
  mode: WarDogMode;
  canCommand: boolean;
  staminaFraction: number;
  fearFraction: number;
  injuryFraction: number;
}
export interface MountAssociation {
  riderEntityId: Identifier;
  horseEntityId: Identifier;
  phase: 'mounting' | 'mounted' | 'dismounting';
  completeTick?: Tick;
}
export interface VehicleContact {
  vehicleId: Identifier;
  factionId: Identifier;
  profileId: VehicleProfileId;
  body: VehicleBodyDimensions;
  positionMeters: PositionMeters;
  facingRadians: FacingRadians;
  speedMetersPerSecond: number;
  status: VehicleStatus;
  ownVehicleCondition?: {
    integrityFraction: number;
    cargoMassKilograms: number;
    cargoConditionFraction: number;
  };
  observedTick: Tick;
  visibility: 'visible' | 'last-seen';
}
export interface VehicleBodyDimensions {
  lengthMeters: number;
  widthMeters: number;
  heightMeters: number;
  wheelRadiusMeters: number;
  hitchOffsetMeters: number;
}
export interface HarnessAssociation {
  driverEntityId: Identifier;
  horseEntityId: Identifier;
  vehicleId: Identifier;
  phase: 'harnessing' | 'harnessed' | 'unharnessing' | 'awaiting-landing';
  completeTick?: Tick;
}
export interface InfantryChargeObservation {
  entityId: Identifier;
  phase: 'approach' | 'recovery';
  distanceMeters: number;
  speedMetersPerSecond: number;
  readiness: number;
  effectiveMassKilograms: number;
  recoveryUntilTick?: Tick;
  bodyContact?: {
    speedMetersPerSecond: number;
    severityBonus: number;
  };
}
export interface MeleeEvent {
  tick: Tick;
  attackerId: Identifier;
  targetId: Identifier;
  result: 'hit' | 'shield-block' | 'shield-deflect' | 'weapon-parry' | 'miss' | 'obstructed';
  mountedCharge?: MountedChargeContact;
  region?: WoundRegion;
  contactPositionMeters?: PositionMeters;
}
export interface MountedChargeContact {
  speedMetersPerSecond: number;
  effectiveMassKilograms: number;
  riderWeaponControl: number;
  alignmentRadians: number;
  severityBonus: number;
}
export interface ObservedEnvironment {
  forcing: EnvironmentForcing;
  groundWetnessFraction: number;
  snowDepthMillimeters?: SnowDepthMillimeters;
  ambientSightRangeMeters: number;
}
export interface ObservedFireEffect {
  effectId: Identifier;
  kind: 'flame' | 'smoke';
  positionMeters: PositionMeters;
  radiusMeters: number;
  heightMeters: number;
  strengthFraction: number;
  firstObservedTick: Tick;
  observedTick: Tick;
}
export interface ObservedStructure {
  obstacle: ArenaObstacle;
  status: StructureStatus;
  visibility: 'visible' | 'last-seen';
  observedTick: Tick;
}
export interface VelocityMetersPerSecond {
  x: number;
  y: number;
  z: number;
}
export interface ArcherFocus {
  archerId: Identifier;
  targetId: Identifier;
}
export interface WorkerRequest {
  schemaVersion: 1;
  messageKind: 'request';
  requestId: Identifier;
  payload: WorkerRequestPayload;
}
export interface WorkerResponse {
  schemaVersion: 1;
  messageKind: 'response';
  requestId: Identifier | null;
  payload: WorkerResponsePayload;
}
export interface ClockStatus {
  requestedRate: BattleRate;
  suspended: boolean;
  steps: number;
  elapsedWallMicroseconds: Tick;
  overloaded: boolean;
  discontinuity: boolean;
}
export interface TraceCommand {
  receivedTick: Tick;
  boundFactionId: Identifier;
  command: Command;
  outcome: CommandOutcome;
  origin?: 'ai';
}
export interface AnimalReplayState {
  entityId: Identifier;
  profileId: AnimalProfileId;
  positionMeters: PositionMeters;
  facingRadians: FacingRadians;
  activity: AnimalActivity;
  gait: AnimalGait;
  speedMetersPerSecond: number;
  staminaFraction: number;
  fearFraction: number;
  injuryFraction: number;
  nextWaypointIndex: number;
  restUntilTick: Tick;
  threatPositionMeters?: GroundPointMeters;
  routeThreatPositionMeters?: GroundPointMeters;
  routeDestinationMeters?: GroundPointMeters;
  routeMeters?: GroundPointMeters[];
  replanAfterTick?: Tick;
}
export interface PackDeliveryReplayState {
  phase: 'approach' | 'loading' | 'delivering' | 'unloading' | 'delivered' | 'failed';
  location: 'source' | 'saddle' | 'destination';
  led: boolean;
  posture: PackPosture;
  clearTicks: number;
  routeIndex: number;
}
export interface WarDogReplayState {
  handlerEntityId: Identifier;
  dogEntityId: Identifier;
  mode: WarDogMode;
  attackSequence: Tick;
  targetEntityId?: Identifier;
  impactTick?: Tick;
  recoveryUntilTick?: Tick;
}
export interface VehicleReplayState {
  vehicleId: Identifier;
  factionId: Identifier;
  profileId: VehicleProfileId;
  positionMeters: PositionMeters;
  facingRadians: FacingRadians;
  speedMetersPerSecond: number;
  integrityFraction: number;
  cargoMassKilograms: number;
  cargoConditionFraction: number;
  status: VehicleStatus;
}
export interface AiDecision {
  tick: Tick;
  factionId: Identifier;
  groupId: Identifier;
  groupRevision: number;
  plan: AiPlan;
  action: AiAction;
  score: number;
  reason: string;
  committedUntilTick: Tick;
  /**
   * @maxItems 7
   */
  candidates: {
    action: AiAction;
    score: number;
    feasible: boolean;
  }[];
  commandId?: Identifier;
}
export interface HeadlessRun {
  schemaVersion: 1;
  battleId: Identifier;
  scenario: Scenario;
  commands?: HeadlessCommand[];
  finalTick: Tick;
}
export interface HeadlessCommand {
  receivedTick: Tick;
  boundFactionId: Identifier;
  command: Command;
}
export interface EquipmentCatalog {
  /**
   * @minItems 1
   * @maxItems 100
   */
  weapons: MeleeWeaponProfile[];
  /**
   * @minItems 1
   * @maxItems 100
   */
  shields: ShieldProfile[];
  /**
   * @maxItems 100
   */
  bows?: BowProfile[];
  /**
   * @maxItems 100
   */
  arrows?: ArrowProfile[];
  /**
   * @maxItems 100
   */
  quivers?: QuiverProfile[];
}
export interface MeleeWeaponProfile {
  profileId: Identifier;
  label: string;
  kind: 'spear' | 'sword' | 'axe' | 'dagger';
  lengthMeters: number;
  massKilograms: number;
  reachMeters: number;
  headLengthMeters: number;
  hands: 1;
}
export interface ShieldProfile {
  profileId: Identifier;
  label: string;
  kind: 'round-shield';
  diameterMeters: number;
  massKilograms: number;
  boardThicknessMeters: number;
  grip: 'center-grip';
}
export interface BowProfile {
  profileId: Identifier;
  label: string;
  kind: 'self-bow';
  lengthMeters: number;
  massKilograms: number;
  hands: 2;
  drawForceNewtons: number;
  drawLengthMeters: number;
}
export interface ArrowProfile {
  profileId: Identifier;
  label: string;
  kind: 'iron-point';
  lengthMeters: number;
  massKilograms: number;
}
export interface QuiverProfile {
  profileId: Identifier;
  label: string;
  emptyMassKilograms: number;
  capacity: number;
}
export interface CampaignSave {
  schemaVersion: 1;
  campaignId: 'l07-reed-march-v1';
  runId: Identifier;
  revision: number;
  /**
   * @maxItems 2
   */
  results: CampaignResult[];
  attempt?: CampaignAttempt;
}
export interface CampaignResult {
  chapterId: CampaignChapterId;
  battleId: Identifier;
  outcome: TerminalBattleOutcome;
}
export interface CampaignAttempt {
  attemptId: Identifier;
  battleId: Identifier;
  chapterId: CampaignChapterId;
  status: 'ready' | 'running';
}
