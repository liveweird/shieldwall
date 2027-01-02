import {
  ContractError,
  MAX_MOVE_WAYPOINTS,
  SCHEMA_VERSION,
  TICK_HZ,
  parseCommand,
  parseIdentifier,
  parseScenario,
  type AiDecision,
  type AnimalReplayState,
  type ArenaObstacle,
  type Command,
  type CommandOutcome,
  type CommandOrder,
  type CourierOrderDelivery,
  type CommanderSuccession,
  type CombatFormationPolicy,
  type EngagementStance,
  type ShieldPickup,
  type WeaponPickup,
  type VoiceCommander,
  type MergeDeliveryReceiver,
  type EnemyContact,
  type FactionObservation,
  type FormationSpec,
  type FerryOrder,
  type FerryCargoOrder,
  type GroundPointMeters,
  type GroundShield,
  type OwnFatality,
  type OwnWoundResponse,
  type GroupMovementState,
  type GroupOrder,
  type Identifier,
  type LivingEntity,
  type MeleeEvent,
  type MountAssociation,
  type MoveWaypoint,
  type MoveWaypointRef,
  type PackGear,
  type HarnessAssociation,
  type VehicleReplayState,
  type ObservedGroup,
  type PositionMeters,
  type RangedEvent,
  type ReplayTrace,
  type RejectionCode,
  type Scenario,
  type SurfaceAssignment,
  type Tick,
  type TraceCommand,
  type Wound,
  type VoiceOrderDelivery,
} from '../../contracts/src/index.js';
import { AcousticSystem } from './acoustics.js';
import { qualifiesCriticalImpact } from './combatDamage.js';
import { AnimalSystem, type AnimalLeadInput, type AnimalRidingInput } from './animals.js';
import { AnimalContactMemory, animalSeenAt, animalSeesPoint } from './animalPerception.js';
import { animalProfile, DROMEDARY_LOADED_CLEARANCE_RADIUS_METERS } from './animalProfiles.js';
import { GroundPackContactMemory, PackDeliverySystem } from './packDelivery.js';
import { WarDogSystem } from './warDogs.js';
import {
  horseAcceptsRider,
  MAX_BOARDING_SPEED_METERS_PER_SECOND,
  MOUNT_DISTANCE_METERS,
  mountedSlot,
  mountTransition,
  riderCanMount,
  riderLoadKilograms,
  seatRider,
} from './mounts.js';
import {
  advancePassage,
  createAdaptivePlan,
  RECOVERY_AFTER_TICKS,
  remainingPassageRoute,
  remainingPassageMemberRoutes,
  type AdaptivePlan,
} from './adaptiveMovement.js';
import {
  acceptFormationStep,
  createFormationPlan,
  createFormationPlanFromOffsets,
  formationForRoster,
  nextFormationStep,
  formationTempo,
  usesExplicitFormationRanks,
  validFormationRanks,
  type FormationPlan,
} from './formation.js';
import {
  formationContactDestination,
  formationContactPressured,
  FORMATION_CONTACT_PACE_FACTOR,
  FORMATION_RELIEF_PACE_FACTOR,
  planFormationRelief,
  type FormationRelief,
} from './formationContact.js';
import {
  GROUP_SPEED_METERS_PER_SECOND,
  moveDestinationRejection,
  normalizedFacing,
  planFormationRoute,
  rotateOffset,
  shortestFacingTurn,
  stepToward,
} from './movement.js';
import { advanceCharacterCondition, characterReadiness } from './characterCondition.js';
import { NORSE_BELT_KNIFE_PROFILE_ID, resolveEquipment } from './equipment.js';
import { MeleeCombat } from './melee.js';
import { WoundTrails } from './woundTrails.js';
import { WOUND_RESPONSE_DURATION_TICKS, woundResponsePreparationTicks } from './woundResponse.js';
import {
  COMBAT_FORMATION_PACE_FACTOR,
  localCombatApproaches,
  localCombatDestinations,
  meleeLaneIsBlocked,
} from './combatFormation.js';
import { fallenBodyContact, firstBodyContact, shieldIsStowed } from './meleeGeometry.js';
import {
  hasMountedAttackWeapon,
  isObservedAttachedCombatTarget,
  MOUNTED_ATTACK_STANDOFF_METERS,
  type HorseCombatHit,
  type MountedCombatContext,
} from './mountedCombat.js';
import { ProjectileSystem } from './projectiles.js';
import { RangedCombat, type RangedDiagnosticEvent } from './ranged.js';
import { RANGED_PROFILE } from './rangedProfiles.js';
import {
  createBattleVisibilityGeometry,
  createVisualFrame,
  PerceptionMemory,
  TerrainSightCache,
  type DynamicSightConditions,
  type VisibilityGeometry,
  type VisualFrame,
} from './perception.js';
import {
  PERCEPTION_RULESET_ID,
  ENGAGEMENT_MODE_SKIRMISH_RULESET_ID,
  TERRAIN_RULESET_ID,
  TERRAIN_TRAFFIC_RULESET_ID,
  TERRAIN_GATES_RULESET_ID,
  TERRAIN_GATES_V2_RULESET_ID,
  TERRAIN_GATES_V3_RULESET_ID,
  TERRAIN_GATES_V4_RULESET_ID,
  TERRAIN_GATES_V5_RULESET_ID,
  TERRAIN_GATES_V6_RULESET_ID,
  TERRAIN_GATES_V7_RULESET_ID,
  TERRAIN_GATES_V8_RULESET_ID,
  TERRAIN_GATES_V9_RULESET_ID,
  TERRAIN_GATES_V10_RULESET_ID,
  TERRAIN_GATES_V11_RULESET_ID,
  WEATHER_RULESET_ID,
  WEATHER_V2_RULESET_ID,
  WINTER_RULESET_ID,
  COVER_ROUTING_RULESET_ID,
  FRANKISH_RULESET_ID,
  FRANKISH_ARCHERS_RULESET_ID,
  FOOTSTEPS_RULESET_ID,
  CLASHES_RULESET_ID,
  VOICE_ORDERS_RULESET_ID,
  COURIER_ORDERS_RULESET_ID,
  COURIER_PURSUIT_RULESET_ID,
  COURIER_LIFECYCLE_RULESET_ID,
  COURIER_REGROUP_RULESET_ID,
  COURIER_SUCCESSION_RULESET_ID,
  COURIER_CPU_RULESET_ID,
  FIRE_RULESET_ID,
  FREE_ANIMALS_RULESET_ID,
  MOUNTED_COMBAT_RULESET_ID,
  MOUNTED_CHARGE_RULESET_ID,
  DRAFT_TRANSPORT_RULESET_ID,
  WAR_DOG_RULESET_ID,
  COMBINED_SKIRMISH_RULESET_ID,
  COMBINED_SHARED_ATTACK_RULESET_ID,
  COMBINED_ENGAGEMENT_MODE_RULESET_ID,
  COMBINED_WOUND_RULESET_ID,
  BOW_COMMITMENT_RULESET_ID,
  supportsCombinedEngagementModes,
  supportsCombinedSkirmishRuleset,
  supportsHearing,
  supportsCombinedSharedAttack,
  supportsMountedAttack,
  MOUNTED_FORD_CURRENT_RULESET_ID,
  MOUNTED_FORD_RULESET_ID,
  FERRY_RULESET_ID,
  FERRY_CARGO_RULESET_ID,
  FERRY_ROUTE_RULESET_ID,
  FERRY_FIRE_RULESET_ID,
  FERRY_RESCUE_RULESET_ID,
  FERRY_CONTESTED_RULESET_ID,
  DROMEDARY_RULESET_ID,
  PACK_DELIVERY_RULESET_ID,
  OVERLAP_COMBAT_RULESET_ID,
  OVERLAP_RAMP_RULESET_ID,
  RAISED_BRIDGE_RULESET_ID,
  RAISED_BRIDGE_COMPANIES_RULESET_ID,
  RAISED_BRIDGE_COMPANY_WAYPOINTS_RULESET_ID,
  RAISED_BRIDGE_RANK_RULESET_ID,
  RAISED_BRIDGE_RANK_WAYPOINTS_RULESET_ID,
  RAISED_BRIDGE_RANK_SIZE,
  supportsRaisedBridgeCompaniesRuleset,
  supportsRaisedBridgeRankRuleset,
  supportsBridgeCompanyWaypointGroup,
  supportsRaisedBridgeRuleset,
  OVERLAP_RULESET_ID,
  RAISED_DECK_WAYPOINTS_RULESET_ID,
  supportsRaisedDeckSingletonRuleset,
  supportsSurfaceWaypointGroup,
  OVERLAP_V2_RULESET_ID,
  MELEE_CLEARANCE_RULESET_ID,
  MELEE_CADENCE_RULESET_ID,
  MELEE_CADENCE_V2_RULESET_ID,
  supportsMeleeCadence,
  FORMATION_CONTACT_RULESET_ID,
  supportsFormationContact,
  ACTIVE_DEFENSE_RULESET_ID,
  supportsActiveDefense,
  supportsMeleeClearance,
  ENGAGEMENT_STANCE_RULESET_ID,
  WOUND_INTERRUPTION_RULESET_ID,
  WOUND_RESPONSE_RULESET_ID,
  WOUND_RESPONSE_V2_RULESET_ID,
  supportsWoundInterruption,
  supportsWoundResponse,
  BOW_WOUND_INTERRUPTION_RULESET_ID,
  LOCAL_GUARD_RULESET_ID,
  EVASIVE_FOOTWORK_RULESET_ID,
  supportsLocalGuard,
  INFANTRY_CHARGE_RULESET_ID,
  TARGETED_CHARGE_SKIRMISH_RULESET_ID,
  FLAT_ENGAGEMENT_MODE_SKIRMISH_RULESET_ID,
  supportsTargetedChargeSkirmishRuleset,
  WEAPON_LOSS_RULESET_ID,
  SHIELD_GRIP_RULESET_ID,
  SHIELD_DROP_RULESET_ID,
  SHIELD_PICKUP_RULESET_ID,
  CRITICAL_IMPACT_RULESET_ID,
  WEAPON_PICKUP_RULESET_ID,
  SIDEARM_RULESET_ID,
  REORIENTATION_RULESET_ID,
  ARCHER_DISTRIBUTION_RULESET_ID,
  supportsEngagementStance,
  supportsEngagementModes,
  supportsReactiveBowReplies,
  supportsWeaponLoss,
  supportsWeaponPickup,
  supportsShieldPickup,
  STRUCTURES_RULESET_ID,
  STRUCTURES_V3_RULESET_ID,
  supportsFireRuleset,
  supportsCourierRuleset,
  supportsCourierLifecycle,
  supportsCourierRegroup,
  supportsCommanderSuccession,
  supportsFerryRuleset,
  supportsFerryCargoRuleset,
  supportsMountedFordRuleset,
  supportsMountedPassageWaypoints,
  supportsOverlapRuleset,
  supportsOverlapCombatRuleset,
  TOWER_RULESET_ID,
  TOWER_COMPANIES_RULESET_ID,
  TOWER_COMPANIES_RECOVERY_RULESET_ID,
  supportsTowerCompaniesRuleset,
  supportsWalkablePerimeterRuleset,
  ROCK_SHELTER_RULESET_ID,
  supportsPerceptionRuleset,
  supportsStructuresRuleset,
  supportsTerrainRuleset,
  supportsTerrainTrafficRuleset,
  supportsTailClearanceRuleset,
  supportsShiftingConvoyRuleset,
  supportsInteractingTerrainGateRuleset,
  supportsRouteAwareTerrainReservations,
  supportsWeatherRuleset,
  supportsMoveDestinationOffsets,
} from './rulesets.js';
import {
  WeaponPossession,
  weaponPickupHandPath,
  weaponPickupPositionUnavailable,
} from './weaponPossession.js';
import { ShieldPossession } from './shieldPossession.js';
import {
  automaticCombatIntent,
  observedBowThreat,
  DEFAULT_ENGAGEMENT_STANCE,
  ENGAGEMENT_MODES,
  isObservedMeleeThreat,
  type AutomaticCombatIntent,
} from './engagementStance.js';
import { LocalGuard } from './localGuard.js';
import { isDefensePhase, MINIMUM_SHIELD_CONTROL } from './activeDefense.js';
import {
  EVASIVE_STEP_LEAD_TICKS,
  EVASIVE_STEP_RECOVERY_TICKS,
  evasionDestination,
  evasionEffortMultiplier,
  evasionPaceFactor,
} from './evasiveFootwork.js';
import { InfantryCharges } from './infantryCharge.js';
import {
  VOICE_ORDER_FACING_HALF_ANGLE_RADIANS,
  VOICE_ORDER_MAXIMUM_RANGE_METERS,
  VOICE_ORDER_SAMPLE_HEIGHT_METERS,
  VoiceOrderDeliverySystem,
  type VoiceDeliveryCancellationReason,
  type DeliverableOrder,
} from './orderDelivery.js';
import {
  COURIER_PURSUIT_REPLAN_TICKS,
  COURIER_TRANSFER_DISTANCE_METERS,
  COURIER_TRANSFER_HEIGHT_METERS,
  CourierDeliverySystem,
  type CourierCancellationReason,
  type CourierDeliveryEvent,
} from './courierDelivery.js';
import { FerryContactMemory, FerrySystem, type FerryGroupInput } from './ferries.js';
import { FerryCargoContactMemory, FerryCargoSystem } from './ferryCargo.js';
import { VehicleContactMemory, vehicleSeenAt } from './vehiclePerception.js';
import { draftSeatPosition, VehicleSystem } from './vehicles.js';
import { vehicleProfile } from './vehicleProfiles.js';
import {
  draftRouteTraversalProfile,
  HARNESS_DISTANCE_METERS,
  observedParkedVehicleObstacles,
} from './vehiclePlanning.js';
import { vehicleSightConditions } from './vehicleSight.js';
import { EnvironmentSystem, weatherDispersionScale } from './environment.js';
import { FireSystem } from './fire.js';
import { evaluateFireExposure } from './fireExposure.js';
import {
  FireObservationProjection,
  fireSightConditions,
  fireSightSources,
  type FireSightSource,
} from './fireVision.js';
import { TerrainModel, type TerrainSweep } from './terrain.js';
import { terrainGatesForRuleset } from './terrainBottlenecks.js';
import { TerrainNavigation, type TerrainNavigationDiagnostics } from './terrainNavigation.js';
import { INFANTRY_TRAVERSAL_PROFILE } from './terrainProfiles.js';
import {
  advanceSupportedStep,
  StairReservationTable,
  supportedSweepsConflict,
  type SupportedSweep,
} from './surfaceMovement.js';
import {
  GROUND_SUPPORT_ID,
  SUPPORTED_BODY_HEIGHT_METERS,
  WalkableStructureGeometry,
  validateSurfaceAssignments,
  type SurfaceRouteStep,
} from './walkableStructure.js';
import { planBridgeCompanyLeg, planBridgeCompanyRoute } from './bridgeCompanyRoute.js';
import { planStairGroupTransfer, type StairGroupTransfer } from './surfaceGroups.js';
import { mountedFordTraversalProfile } from './mountedFordTraversal.js';
import { MountedPassageTraffic, type MountedPassageIntent } from './mountedPassageTraffic.js';
import { ObservationProjection } from './observationProjection.js';
import { StructureObservationProjection, StructureSystem } from './structures.js';
import { SkirmishOutcome } from './battleOutcome.js';
import { createAiCommanderState, decideAi, type AiCommanderState } from './ai.js';
import { AI_DECISION_INTERVAL_TICKS, AiRouteMemo } from './aiRouteMemo.js';
import { bracedShieldIds, SHIELDWALL_WITHDRAW_SPEED_FACTOR } from './shieldwall.js';
import {
  canEngage,
  canFollowOrders,
  formationCoordinationFactor,
  MoraleSystem,
  projectMorale,
  THREAT_RADIUS_METERS,
  type MoraleGroupInput,
  type MoraleProjection,
} from './morale.js';
import {
  CHARACTER_RADIUS_METERS,
  STATIC_SAFETY_METERS,
  distanceSquared,
  expandForFormation,
  insetBounds,
  pointInside,
  segmentEntersBounds,
  segmentsWithinDistance,
  staticSweepIsClear,
  type Segment,
  type SpatialQueryDiagnostics,
  type StaticSpatialQueries,
  type StaticSpatialFactory,
} from './spatial.js';
import {
  claimTrafficGates,
  findNarrowGates,
  firstGateAlongRoute,
  gateContainsPoint,
  gateDirection,
  gateEntriesOnRoutes,
  routesTouchGates,
  planTrafficYield,
  type NarrowGate,
  type TrafficGroup,
} from './traffic.js';

export const LEGACY_SESSION_BUILD = 'm1-command-intent-v1';
export const MOVEMENT_SESSION_BUILD = 'm1-flat-movement-v1';
export const ADAPTIVE_MOVEMENT_SESSION_BUILD = 'm1-adaptive-movement-v1';
export const DYNAMIC_GROUPS_SESSION_BUILD = 'm1-dynamic-groups-v1';
export const FORMATION_ORDERS_SESSION_BUILD = 'm1-formation-orders-v1';
export const RAPIER_SPATIAL_SESSION_BUILD = 'm1-rapier-spatial-v1';
export const CROWD_MOVEMENT_SESSION_BUILD = 'm1-crowd-movement-v1';
export const CHARACTER_CONDITION_SESSION_BUILD = 'm2-condition-v1';
export const MELEE_SESSION_BUILD = 'm2-melee-v1';
export const SHIELDWALL_SESSION_BUILD = 'm2-shieldwall-v1';
export const LEADERSHIP_MORALE_SESSION_BUILD = 'm2-leadership-morale-v1';
export const SKIRMISH_SESSION_BUILD = 'm2-ai-skirmish-v1';
export const RANGED_SESSION_BUILD = 'm3-ranged-v1';
export const PERCEPTION_SESSION_BUILD = 'm3-perception-v1';
export const TERRAIN_SESSION_BUILD = 'm3-terrain-v1';
export const TERRAIN_TRAFFIC_SESSION_BUILD = 'm3-terrain-traffic-v1';
export const TERRAIN_GATES_SESSION_BUILD = TERRAIN_GATES_RULESET_ID;
export const TERRAIN_GATES_V2_SESSION_BUILD = TERRAIN_GATES_V2_RULESET_ID;
export const TERRAIN_GATES_V3_SESSION_BUILD = TERRAIN_GATES_V3_RULESET_ID;
export const TERRAIN_GATES_V4_SESSION_BUILD = TERRAIN_GATES_V4_RULESET_ID;
export const TERRAIN_GATES_V5_SESSION_BUILD = TERRAIN_GATES_V5_RULESET_ID;
export const TERRAIN_GATES_V6_SESSION_BUILD = TERRAIN_GATES_V6_RULESET_ID;
export const TERRAIN_GATES_V7_SESSION_BUILD = TERRAIN_GATES_V7_RULESET_ID;
export const WEATHER_SESSION_BUILD = 'm3-weather-v1';
export const WEATHER_V2_SESSION_BUILD = 'm3-weather-v2';
export const WINTER_SESSION_BUILD = WINTER_RULESET_ID;
export const COVER_ROUTING_SESSION_BUILD = COVER_ROUTING_RULESET_ID;
export const FRANKISH_SESSION_BUILD = FRANKISH_RULESET_ID;
export const FOOTSTEPS_SESSION_BUILD = FOOTSTEPS_RULESET_ID;
export const VOICE_ORDERS_SESSION_BUILD = VOICE_ORDERS_RULESET_ID;
export const COURIER_ORDERS_SESSION_BUILD = COURIER_ORDERS_RULESET_ID;
export const COURIER_PURSUIT_SESSION_BUILD = COURIER_PURSUIT_RULESET_ID;
export const COURIER_LIFECYCLE_SESSION_BUILD = COURIER_LIFECYCLE_RULESET_ID;
export const FIRE_SESSION_BUILD = 'm3-fire-v1';
export const STRUCTURES_SESSION_BUILD = 'm3-structures-v1';
export const STRUCTURES_V3_SESSION_BUILD = 'm3-structures-v3';
export const FERRY_SESSION_BUILD = FERRY_RULESET_ID;
export const FERRY_CARGO_SESSION_BUILD = FERRY_CARGO_RULESET_ID;
export const FERRY_ROUTE_SESSION_BUILD = FERRY_ROUTE_RULESET_ID;
export const FERRY_FIRE_SESSION_BUILD = FERRY_FIRE_RULESET_ID;
export const FERRY_RESCUE_SESSION_BUILD = FERRY_RESCUE_RULESET_ID;
export const FERRY_CONTESTED_SESSION_BUILD = FERRY_CONTESTED_RULESET_ID;
export const DROMEDARY_SESSION_BUILD = DROMEDARY_RULESET_ID;
export const PACK_DELIVERY_SESSION_BUILD = PACK_DELIVERY_RULESET_ID;
export const OVERLAP_SESSION_BUILD = OVERLAP_RULESET_ID;
export const OVERLAP_V2_SESSION_BUILD = OVERLAP_V2_RULESET_ID;
export const MELEE_CLEARANCE_SESSION_BUILD = MELEE_CLEARANCE_RULESET_ID;
export const LEGACY_RULESET_ID = 'm1-command-v1';
export const MOVEMENT_RULESET_ID = 'm1-flat-movement-v1';
export const ADAPTIVE_MOVEMENT_RULESET_ID = 'm1-adaptive-movement-v1';
export const DYNAMIC_GROUPS_RULESET_ID = 'm1-dynamic-groups-v1';
export const FORMATION_ORDERS_RULESET_ID = 'm1-formation-orders-v1';
export const RAPIER_SPATIAL_RULESET_ID = 'm1-rapier-spatial-v1';
export const CROWD_MOVEMENT_RULESET_ID = 'm1-crowd-movement-v1';
export const CHARACTER_CONDITION_RULESET_ID = 'm2-condition-v1';
export const MELEE_RULESET_ID = 'm2-melee-v1';
export const SHIELDWALL_RULESET_ID = 'm2-shieldwall-v1';
export const LEADERSHIP_MORALE_RULESET_ID = 'm2-leadership-morale-v1';
export const SKIRMISH_RULESET_ID = 'm2-ai-skirmish-v1';
export const RANGED_RULESET_ID = 'm3-ranged-v1';
export {
  PERCEPTION_RULESET_ID,
  TERRAIN_RULESET_ID,
  TERRAIN_TRAFFIC_RULESET_ID,
  TERRAIN_GATES_RULESET_ID,
  TERRAIN_GATES_V2_RULESET_ID,
  TERRAIN_GATES_V3_RULESET_ID,
  TERRAIN_GATES_V4_RULESET_ID,
  TERRAIN_GATES_V5_RULESET_ID,
  TERRAIN_GATES_V6_RULESET_ID,
  TERRAIN_GATES_V7_RULESET_ID,
  TERRAIN_GATES_V8_RULESET_ID,
  TERRAIN_GATES_V9_RULESET_ID,
  TERRAIN_GATES_V10_RULESET_ID,
  TERRAIN_GATES_V11_RULESET_ID,
  WEATHER_RULESET_ID,
  WEATHER_V2_RULESET_ID,
  WINTER_RULESET_ID,
  COVER_ROUTING_RULESET_ID,
  FOOTSTEPS_RULESET_ID,
  CLASHES_RULESET_ID,
  VOICE_ORDERS_RULESET_ID,
  COURIER_ORDERS_RULESET_ID,
  COURIER_PURSUIT_RULESET_ID,
  COURIER_LIFECYCLE_RULESET_ID,
  COURIER_REGROUP_RULESET_ID,
  COURIER_SUCCESSION_RULESET_ID,
  FIRE_RULESET_ID,
  STRUCTURES_RULESET_ID,
  STRUCTURES_V3_RULESET_ID,
  OVERLAP_COMBAT_RULESET_ID,
  OVERLAP_RULESET_ID,
  OVERLAP_V2_RULESET_ID,
  MELEE_CLEARANCE_RULESET_ID,
};
export const SESSION_BUILD = LEGACY_SESSION_BUILD;

export function sessionBuildForRuleset(rulesetId: string): string | undefined {
  switch (rulesetId) {
    case LEGACY_RULESET_ID:
      return LEGACY_SESSION_BUILD;
    case MOVEMENT_RULESET_ID:
      return MOVEMENT_SESSION_BUILD;
    case ADAPTIVE_MOVEMENT_RULESET_ID:
      return ADAPTIVE_MOVEMENT_SESSION_BUILD;
    case DYNAMIC_GROUPS_RULESET_ID:
      return DYNAMIC_GROUPS_SESSION_BUILD;
    case FORMATION_ORDERS_RULESET_ID:
      return FORMATION_ORDERS_SESSION_BUILD;
    case RAPIER_SPATIAL_RULESET_ID:
      return RAPIER_SPATIAL_SESSION_BUILD;
    case CROWD_MOVEMENT_RULESET_ID:
      return CROWD_MOVEMENT_SESSION_BUILD;
    case CHARACTER_CONDITION_RULESET_ID:
      return CHARACTER_CONDITION_SESSION_BUILD;
    case MELEE_RULESET_ID:
      return MELEE_SESSION_BUILD;
    case SHIELDWALL_RULESET_ID:
      return SHIELDWALL_SESSION_BUILD;
    case LEADERSHIP_MORALE_RULESET_ID:
      return LEADERSHIP_MORALE_SESSION_BUILD;
    case SKIRMISH_RULESET_ID:
      return SKIRMISH_SESSION_BUILD;
    case TARGETED_CHARGE_SKIRMISH_RULESET_ID:
    case FLAT_ENGAGEMENT_MODE_SKIRMISH_RULESET_ID:
      return rulesetId;
    case RANGED_RULESET_ID:
      return RANGED_SESSION_BUILD;
    case PERCEPTION_RULESET_ID:
      return PERCEPTION_SESSION_BUILD;
    case ENGAGEMENT_MODE_SKIRMISH_RULESET_ID:
      return ENGAGEMENT_MODE_SKIRMISH_RULESET_ID;
    case TERRAIN_RULESET_ID:
      return TERRAIN_SESSION_BUILD;
    case ARCHER_DISTRIBUTION_RULESET_ID:
      return rulesetId;
    case TERRAIN_TRAFFIC_RULESET_ID:
      return TERRAIN_TRAFFIC_SESSION_BUILD;
    case TERRAIN_GATES_RULESET_ID:
      return TERRAIN_GATES_SESSION_BUILD;
    case TERRAIN_GATES_V2_RULESET_ID:
      return TERRAIN_GATES_V2_SESSION_BUILD;
    case TERRAIN_GATES_V3_RULESET_ID:
      return TERRAIN_GATES_V3_SESSION_BUILD;
    case TERRAIN_GATES_V4_RULESET_ID:
      return TERRAIN_GATES_V4_SESSION_BUILD;
    case TERRAIN_GATES_V5_RULESET_ID:
      return TERRAIN_GATES_V5_SESSION_BUILD;
    case TERRAIN_GATES_V6_RULESET_ID:
      return TERRAIN_GATES_V6_SESSION_BUILD;
    case TERRAIN_GATES_V7_RULESET_ID:
      return TERRAIN_GATES_V7_SESSION_BUILD;
    case TERRAIN_GATES_V8_RULESET_ID:
    case TERRAIN_GATES_V9_RULESET_ID:
    case TERRAIN_GATES_V10_RULESET_ID:
    case TERRAIN_GATES_V11_RULESET_ID:
      return rulesetId;
    case WEATHER_RULESET_ID:
      return WEATHER_SESSION_BUILD;
    case WEATHER_V2_RULESET_ID:
      return WEATHER_V2_SESSION_BUILD;
    case WINTER_RULESET_ID:
      return WINTER_SESSION_BUILD;
    case COVER_ROUTING_RULESET_ID:
      return COVER_ROUTING_SESSION_BUILD;
    case FRANKISH_RULESET_ID:
      return FRANKISH_SESSION_BUILD;
    case FRANKISH_ARCHERS_RULESET_ID:
      return FRANKISH_ARCHERS_RULESET_ID;
    case FOOTSTEPS_RULESET_ID:
      return FOOTSTEPS_SESSION_BUILD;
    case CLASHES_RULESET_ID:
      return CLASHES_RULESET_ID;
    case VOICE_ORDERS_RULESET_ID:
      return VOICE_ORDERS_SESSION_BUILD;
    case COURIER_ORDERS_RULESET_ID:
      return COURIER_ORDERS_SESSION_BUILD;
    case COURIER_PURSUIT_RULESET_ID:
      return COURIER_PURSUIT_SESSION_BUILD;
    case COURIER_LIFECYCLE_RULESET_ID:
      return COURIER_LIFECYCLE_SESSION_BUILD;
    case COURIER_REGROUP_RULESET_ID:
    case COURIER_SUCCESSION_RULESET_ID:
    case COURIER_CPU_RULESET_ID:
      return rulesetId;
    case FIRE_RULESET_ID:
      return FIRE_SESSION_BUILD;
    case FREE_ANIMALS_RULESET_ID:
      return FREE_ANIMALS_RULESET_ID;
    case MOUNTED_COMBAT_RULESET_ID:
    case MOUNTED_CHARGE_RULESET_ID:
      return rulesetId;
    case DRAFT_TRANSPORT_RULESET_ID:
      return DRAFT_TRANSPORT_RULESET_ID;
    case WAR_DOG_RULESET_ID:
      return WAR_DOG_RULESET_ID;
    case COMBINED_SKIRMISH_RULESET_ID:
    case COMBINED_SHARED_ATTACK_RULESET_ID:
    case COMBINED_ENGAGEMENT_MODE_RULESET_ID:
    case COMBINED_WOUND_RULESET_ID:
      return rulesetId;
    case BOW_COMMITMENT_RULESET_ID:
      return BOW_COMMITMENT_RULESET_ID;
    case MOUNTED_FORD_RULESET_ID:
      return MOUNTED_FORD_RULESET_ID;
    case MOUNTED_FORD_CURRENT_RULESET_ID:
      return MOUNTED_FORD_CURRENT_RULESET_ID;
    case FERRY_RULESET_ID:
      return FERRY_SESSION_BUILD;
    case FERRY_CARGO_RULESET_ID:
      return FERRY_CARGO_SESSION_BUILD;
    case FERRY_ROUTE_RULESET_ID:
      return FERRY_ROUTE_SESSION_BUILD;
    case FERRY_FIRE_RULESET_ID:
      return FERRY_FIRE_SESSION_BUILD;
    case FERRY_RESCUE_RULESET_ID:
      return FERRY_RESCUE_SESSION_BUILD;
    case FERRY_CONTESTED_RULESET_ID:
      return FERRY_CONTESTED_SESSION_BUILD;
    case DROMEDARY_RULESET_ID:
      return DROMEDARY_SESSION_BUILD;
    case PACK_DELIVERY_RULESET_ID:
      return PACK_DELIVERY_SESSION_BUILD;
    case OVERLAP_RULESET_ID:
      return OVERLAP_SESSION_BUILD;
    case OVERLAP_V2_RULESET_ID:
      return OVERLAP_V2_SESSION_BUILD;
    case RAISED_DECK_WAYPOINTS_RULESET_ID:
      return rulesetId;
    case OVERLAP_COMBAT_RULESET_ID:
      return OVERLAP_COMBAT_RULESET_ID;
    case OVERLAP_RAMP_RULESET_ID:
    case RAISED_BRIDGE_RULESET_ID:
    case RAISED_BRIDGE_COMPANIES_RULESET_ID:
    case RAISED_BRIDGE_COMPANY_WAYPOINTS_RULESET_ID:
    case RAISED_BRIDGE_RANK_RULESET_ID:
    case RAISED_BRIDGE_RANK_WAYPOINTS_RULESET_ID:
      return rulesetId;
    case ROCK_SHELTER_RULESET_ID:
      return ROCK_SHELTER_RULESET_ID;
    case TOWER_RULESET_ID:
    case TOWER_COMPANIES_RULESET_ID:
    case TOWER_COMPANIES_RECOVERY_RULESET_ID:
      return rulesetId;
    case MELEE_CLEARANCE_RULESET_ID:
      return MELEE_CLEARANCE_SESSION_BUILD;
    case FORMATION_CONTACT_RULESET_ID:
      return FORMATION_CONTACT_RULESET_ID;
    case ENGAGEMENT_STANCE_RULESET_ID:
    case WOUND_INTERRUPTION_RULESET_ID:
    case WOUND_RESPONSE_RULESET_ID:
    case WOUND_RESPONSE_V2_RULESET_ID:
    case BOW_WOUND_INTERRUPTION_RULESET_ID:
    case LOCAL_GUARD_RULESET_ID:
    case ACTIVE_DEFENSE_RULESET_ID:
    case EVASIVE_FOOTWORK_RULESET_ID:
    case INFANTRY_CHARGE_RULESET_ID:
    case WEAPON_LOSS_RULESET_ID:
    case SHIELD_GRIP_RULESET_ID:
    case SHIELD_DROP_RULESET_ID:
    case SHIELD_PICKUP_RULESET_ID:
    case CRITICAL_IMPACT_RULESET_ID:
    case WEAPON_PICKUP_RULESET_ID:
    case SIDEARM_RULESET_ID:
    case REORIENTATION_RULESET_ID:
    case MELEE_CADENCE_RULESET_ID:
    case MELEE_CADENCE_V2_RULESET_ID:
      return rulesetId;
    case STRUCTURES_RULESET_ID:
      return STRUCTURES_SESSION_BUILD;
    case STRUCTURES_V3_RULESET_ID:
      return STRUCTURES_V3_SESSION_BUILD;
  }
}

interface GroupState {
  readonly groupId: Identifier;
  readonly factionId: Identifier;
  readonly memberIds: Identifier[];
  readonly movementMemberIds: Identifier[];
  revision: number;
  activeOrder: GroupOrder;
  offsets: GroundPointMeters[];
  formation?: FormationSpec;
  engagementStance?: EngagementStance;
  combatFormation?: CombatFormationPolicy;
  centroid: GroundPointMeters;
  movement?: GroupMovementState;
  waypointCommandId?: Identifier;
  // An untouched route can derive its references from the movement command and stop indices.
  moveWaypointRefs?: MoveWaypointRef[];
  attackApproach?: { position: GroundPointMeters; ranged: boolean; memberId: Identifier };
  mountedAttackTargetId?: Identifier;
  mountedAttackFacingRadians?: number;
  pendingDestinationFacingRadians?: number;
  // March headings can change independently of the footprint's orientation.
  movementFrameFacingRadians: number;
  route: GroundPointMeters[];
  passage?: Extract<AdaptivePlan, { kind: 'passage' }>;
  reformation?: FormationPlan;
  reorientation?: ReorientationPlan;
  nextRecoveryTick?: Tick;
  trafficReadyTick?: Tick;
}

interface EquipmentPickupAssignment<View> {
  readonly view: View;
  readonly entry: CachedSubmission;
  readonly from: PositionMeters;
  readonly woundCount: number;
}

const EQUIPMENT_PICKUP_TICKS = 17;

interface ReorientationPlan {
  readonly center: GroundPointMeters;
  readonly facing: number;
  readonly target: number;
  readonly turn: number;
  readonly turnSpan: number;
  readonly members: readonly {
    id: Identifier;
    offset: GroundPointMeters;
    facing: number;
    turn: number;
    radius: number;
  }[];
  progress: number;
}

const MAX_TURN_STEP = Math.PI / 36;

function hasMoveStopPlan(order: CommandOrder): boolean {
  return (
    order.kind === 'move' &&
    (order.remainingWaypointsMeters !== undefined || order.destinationFacingRadians !== undefined)
  );
}

type MoveOrder = Extract<GroupOrder, { kind: 'move' }>;
type WaypointEdit = Extract<
  CommandOrder,
  { kind: 'queue-waypoint' | 'queue-attack' | 'remove-waypoint' }
>;

interface WaypointPlan {
  move?: MoveOrder;
  refs: MoveWaypointRef[];
  stopFacing?: number;
  surfaceQueue?: boolean;
}

type CombatIntent = AutomaticCombatIntent & { orderedTarget?: Identifier; bowReply?: true };

function orderedCombatTargets(
  intents?: ReadonlyMap<Identifier, CombatIntent>,
): ReadonlyMap<Identifier, Identifier> | undefined {
  if (!intents) return undefined;
  const targets = new Map<Identifier, Identifier>();
  for (const [id, intent] of intents) {
    if (intent.orderedTarget) targets.set(id, intent.orderedTarget);
  }
  return targets.size ? targets : undefined;
}

function isWaypointEdit(order: CommandOrder): order is WaypointEdit {
  return (
    order.kind === 'queue-waypoint' ||
    order.kind === 'queue-attack' ||
    order.kind === 'remove-waypoint'
  );
}

function moveToWaypoint({ x, z, facingRadians, surfaceId }: MoveWaypoint): MoveOrder {
  return {
    kind: 'move',
    destinationMeters: { x, z },
    ...(surfaceId !== undefined ? { destinationSurfaceId: surfaceId } : {}),
    ...(facingRadians !== undefined ? { destinationFacingRadians: facingRadians } : {}),
  };
}

function isSurfaceWaypoint(
  waypoint: MoveWaypoint,
): waypoint is MoveWaypoint & { surfaceId: string } {
  return waypoint.surfaceId !== undefined && waypoint.facingRadians === undefined;
}

function unfinishedMove(
  group: GroupState,
  executeTick: Tick,
  movement: GroupMovementState | undefined,
): MoveOrder | undefined {
  const { activeOrder } = group;
  if (
    activeOrder.kind === 'move' &&
    movement?.commandId !== undefined &&
    (movement.status !== 'arrived' ||
      movement.changedTick === executeTick ||
      group.pendingDestinationFacingRadians !== undefined ||
      group.attackApproach !== undefined ||
      activeOrder.remainingWaypointsMeters !== undefined)
  )
    return activeOrder;
}

function moveRefs(move: MoveOrder, commandId: Identifier): MoveWaypointRef[] {
  return Array.from({ length: 1 + (move.remainingWaypointsMeters?.length ?? 0) }, (_, index) => ({
    commandId,
    index,
  }));
}

function groupMoveRefs(group: GroupState, move: MoveOrder): MoveWaypointRef[] {
  return group.moveWaypointRefs ?? moveRefs(move, group.movement!.commandId!);
}

function waypointIndex(refs: readonly MoveWaypointRef[], target: MoveWaypointRef): number {
  return refs.findIndex(
    ({ commandId, index }) => commandId === target.commandId && index === target.index,
  );
}

function moveWithSuffix(move: MoveOrder, suffix: MoveWaypoint[]): MoveOrder {
  const updated = { ...move };
  if (suffix.length) updated.remainingWaypointsMeters = suffix;
  else delete updated.remainingWaypointsMeters;
  return updated;
}

interface FormationContactAnchors {
  orderCommandId: Identifier | undefined;
  positions: Map<Identifier, GroundPointMeters>;
  relief?: FormationRelief;
  nextReliefTick?: Tick;
}

interface AiController {
  state: AiCommanderState;
  lastCommandByGroup: Map<string, string>;
  routeMemo: AiRouteMemo;
}

interface TrafficReservation {
  readonly gate: NarrowGate;
  readonly claimedGateKeys?: ReadonlySet<string>;
  readonly winner: GroupState;
  readonly loser: GroupState;
  readonly winnerCommandId: Identifier;
  readonly loserCommandId: Identifier;
  readonly stageOffsets?: readonly GroundPointMeters[];
  readonly winnerDirection?: -1 | 1;
  readonly loserDirection?: -1 | 1;
  readonly occupiedGates?: readonly NarrowGate[];
  readonly routeAware?: true;
  readonly winnerExits?: readonly { gate: NarrowGate; direction: -1 | 1 }[];
  readonly loserExits?: readonly { gate: NarrowGate; direction: -1 | 1 }[];
  follower?: { readonly group: GroupState; readonly commandId: Identifier; withdrawn?: true };
  crossingStartedTick?: Tick;
  resumeStartedTick?: Tick;
  readonly waiters: Map<GroupState, Identifier | undefined>;
}

interface GateApproach {
  readonly group: GroupState;
  readonly intent: TrafficGroup;
  readonly gates: ReadonlyMap<string, -1 | 1>;
  readonly entryGateKey?: string;
  readonly occupiedGates: ReadonlySet<string>;
}

interface RoutingPlan {
  waypoints: GroundPointMeters[];
  retryTick: Tick;
  attempt: number;
  blockedSince?: Tick;
  lastThreatPosition?: GroundPointMeters;
}

interface ObstacleLayout {
  readonly obstacles: readonly ArenaObstacle[];
  readonly gates: readonly NarrowGate[];
  readonly navigation?: TerrainNavigation;
}

interface RetiringTrafficGate {
  readonly gate: NarrowGate;
  readonly moves: ReadonlyMap<GroupState, Identifier>;
}

function uniqueGates(...lists: readonly (readonly NarrowGate[])[]): NarrowGate[] {
  const gates = new Map<string, NarrowGate>();
  for (const list of lists)
    for (const gate of list) if (!gates.has(gate.key)) gates.set(gate.key, gate);
  return [...gates.values()];
}

const TRAFFIC_RETRY_LIMIT_TICKS = 300;
const TERRAIN_TRAFFIC_REPLAN_TICKS = 18;
const SHIFTING_CONVOY_HEADWAY_METERS = 1.2;
const MAXIMUM_TRAFFIC_STAGE_ATTEMPTS_PER_GATE = 4;
const ROUTING_RETRY_TICKS = 45;
const ROUTING_REPLAN_BUDGET = 4;
const STRUCTURE_REPLAN_BUDGET = 2;
const HARNESS_TRANSITION_TICKS = TICK_HZ * 2;
const UNHARNESS_TRANSITION_TICKS = TICK_HZ;

type RegroupOrder = Extract<CommandOrder, { kind: 'split' | 'merge' }>;
type MountOrder = Extract<CommandOrder, { kind: 'mount' | 'dismount' }>;
type HarnessOrder = Extract<CommandOrder, { kind: 'harness' | 'unharness' }>;
type DogOrder = Extract<CommandOrder, { kind: 'war-dog' }>;
type SessionFerryOrder = Extract<CommandOrder, FerryOrder>;
type SessionFerryCargoOrder = Extract<CommandOrder, FerryCargoOrder>;
type CancelDeliveryOrder = Extract<CommandOrder, { kind: 'cancel-delivery' }>;
type EquipmentOrder = Extract<
  CommandOrder,
  { kind: 'drop-weapon' | 'pick-up-weapon' | 'pick-up-shield' }
>;

function isEquipmentOrder(order: CommandOrder): order is EquipmentOrder {
  return (
    order.kind === 'drop-weapon' ||
    order.kind === 'pick-up-weapon' ||
    order.kind === 'pick-up-shield'
  );
}

function isMountOrder(order: CommandOrder): order is MountOrder {
  return order.kind === 'mount' || order.kind === 'dismount';
}

function isHarnessOrder(order: CommandOrder): order is HarnessOrder {
  return order.kind === 'harness' || order.kind === 'unharness';
}

function isDogOrder(order: CommandOrder): order is DogOrder {
  return order.kind === 'war-dog';
}

function isFerryOrder(order: CommandOrder): order is SessionFerryOrder {
  return (
    order.kind === 'board-ferry' ||
    order.kind === 'cross-ferry' ||
    order.kind === 'disembark-ferry' ||
    order.kind === 'cancel-ferry' ||
    order.kind === 'approach-ferry-rescue' ||
    order.kind === 'return-ferry-rescue' ||
    order.kind === 'transfer-ferry-rescue'
  );
}

function isFerryCargoOrder(order: CommandOrder): order is SessionFerryCargoOrder {
  return order.kind === 'load-ferry-cargo' || order.kind === 'unload-ferry-cargo';
}

function isCancelDeliveryOrder(order: CommandOrder): order is CancelDeliveryOrder {
  return order.kind === 'cancel-delivery';
}

function isGroupOrder(order: CommandOrder): order is GroupOrder {
  return (
    order.kind === 'move' ||
    order.kind === 'hold' ||
    order.kind === 'engage' ||
    order.kind === 'rally' ||
    order.kind === 'shoot' ||
    order.kind === 'form' ||
    order.kind === 'reorient'
  );
}

function harnessControlsHorse(harness: HarnessAssociation): boolean {
  return harness.phase !== 'awaiting-landing';
}

function isCharge(order: GroupOrder): boolean {
  return order.kind === 'move' && order.style === 'charge';
}

function isRegroupOrder(order: CommandOrder): order is RegroupOrder {
  return order.kind === 'split' || order.kind === 'merge';
}

function isWithdrawal(order: GroupOrder): boolean {
  return order.kind === 'move' && order.style === 'withdraw';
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

const GROUP_CREATION_PREFIXES = ['detachment-0-', 'detachment-1-'] as const;

export function usesRapierSpatialQueries(rulesetId: string): boolean {
  return (
    rulesetId === RAPIER_SPATIAL_RULESET_ID ||
    rulesetId === CROWD_MOVEMENT_RULESET_ID ||
    rulesetId === CHARACTER_CONDITION_RULESET_ID ||
    rulesetId === MELEE_RULESET_ID ||
    rulesetId === SHIELDWALL_RULESET_ID ||
    rulesetId === LEADERSHIP_MORALE_RULESET_ID ||
    supportsSkirmishRuleset(rulesetId)
  );
}

export function supportsSkirmishRuleset(rulesetId: string): boolean {
  return (
    rulesetId === SKIRMISH_RULESET_ID ||
    supportsTargetedChargeSkirmishRuleset(rulesetId) ||
    rulesetId === FERRY_CONTESTED_RULESET_ID ||
    (!supportsOverlapCombatRuleset(rulesetId) && supportsRangedRuleset(rulesetId))
  );
}

export function supportsRangedRuleset(rulesetId: string): boolean {
  return (
    rulesetId === RANGED_RULESET_ID ||
    supportsOverlapCombatRuleset(rulesetId) ||
    (!supportsOverlapRuleset(rulesetId) &&
      rulesetId !== FERRY_CONTESTED_RULESET_ID &&
      supportsPerceptionRuleset(rulesetId))
  );
}

function supportsDynamicGroups(rulesetId: string): boolean {
  return (
    rulesetId === DYNAMIC_GROUPS_RULESET_ID ||
    rulesetId === FORMATION_ORDERS_RULESET_ID ||
    usesRapierSpatialQueries(rulesetId)
  );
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

export function normalizedTravelFacing(from: GroundPointMeters, to: GroundPointMeters): number {
  const rawFacing = Math.atan2(to.x - from.x, to.z - from.z);
  const fullTurn = Math.PI * 2;
  const normalizedFacing = rawFacing < 0 ? rawFacing + fullTurn : rawFacing;
  return normalizedFacing === fullTurn ? 0 : normalizedFacing;
}

function sweepClearOfWarriors(
  sweep: Segment,
  excludedIds: ReadonlySet<Identifier>,
  starts: ReadonlyMap<Identifier, GroundPointMeters>,
  accepted: ReadonlyMap<Identifier, Segment>,
  animals?: AnimalSystem,
  vehicles?: VehicleSystem,
): boolean {
  const deviation = sweep.deviationMeters ?? 0;
  const sweepRadius = CHARACTER_RADIUS_METERS + deviation;
  const bodySeparation = CHARACTER_RADIUS_METERS * 2 + deviation;
  for (const [entityId, start] of starts) {
    if (excludedIds.has(entityId)) continue;
    if (segmentsWithinDistance(sweep, { from: start, to: start }, bodySeparation)) return false;
    const otherSweep = accepted.get(entityId);
    if (
      otherSweep &&
      segmentsWithinDistance(sweep, otherSweep, bodySeparation + (otherSweep.deviationMeters ?? 0))
    )
      return false;
  }
  return (
    !(animals?.blocksSweep(sweep, sweepRadius) ?? false) &&
    !(vehicles?.blocksSweep(sweep, sweepRadius) ?? false)
  );
}

function simultaneousSweepsAreSeparated(sweeps: readonly Segment[]): boolean {
  for (let left = 0; left < sweeps.length; left++) {
    for (let right = left + 1; right < sweeps.length; right++) {
      if (segmentsWithinDistance(sweeps[left], sweeps[right], CHARACTER_RADIUS_METERS * 2))
        return false;
    }
  }
  return true;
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
  private readonly adaptiveMovementEnabled: boolean;
  private readonly dynamicGroupsEnabled: boolean;
  private readonly formationOrdersEnabled: boolean;
  private readonly crowdMovementEnabled: boolean;
  private readonly characterConditionEnabled: boolean;
  private readonly shieldwallEnabled: boolean;
  private readonly rangedEnabled: boolean;
  private readonly localGuard?: LocalGuard;
  private readonly evasionArmorMass = new Map<Identifier, number>();
  private readonly evasionEffort = new Map<Identifier, number>();
  private readonly evasionSteps = new Map<
    Identifier,
    {
      attackerId: Identifier;
      impactTick: Tick;
      destination: GroundPointMeters;
    }
  >();
  private readonly evasionRecovery = new Map<Identifier, Tick>();
  private readonly infantryCharges?: InfantryCharges;
  private readonly terrain?: TerrainModel;
  private readonly walkableStructure?: WalkableStructureGeometry;
  private readonly surfaceAssignments?: Map<Identifier, SurfaceAssignment>;
  private readonly surfaceRoutes = new Map<Identifier, SurfaceRouteStep[]>();
  private readonly surfaceGroupRoutes = new Map<GroupState, SurfaceRouteStep[]>();
  private readonly stairReservations?: StairReservationTable;
  private readonly factionStairReservations = new Map<Identifier, StairReservationTable>();
  private readonly stairGroupTransfers = new Map<GroupState, StairGroupTransfer>();
  private readonly fallenSupportIds = new Map<Identifier, Identifier>();
  private physicalLayout: ObstacleLayout;
  private activeBowReplies = new Map<Identifier, Identifier>();
  private readonly knownLayouts = new Map<Identifier, ObstacleLayout>();
  private readonly retiringTrafficGates = new Map<Identifier, RetiringTrafficGate[]>();
  private readonly terrainSightCache?: TerrainSightCache;
  private readonly terrainSweeps = new WeakMap<Segment, TerrainSweep>();
  private readonly environment?: EnvironmentSystem;
  private readonly fire?: FireSystem;
  private readonly fireProjection?: FireObservationProjection;
  private readonly animals?: AnimalSystem;
  private readonly animalContacts?: AnimalContactMemory;
  private readonly packDelivery?: PackDeliverySystem;
  private readonly groundPackContacts?: GroundPackContactMemory;
  private readonly warDogs?: WarDogSystem;
  private readonly mounts?: Map<Identifier, MountAssociation>;
  private readonly mountedChargeLoads = new Map<Identifier, number>();
  private readonly mountOrders = new Map<Identifier, CachedSubmission>();
  private readonly mountedDestinations = new WeakMap<
    GroupState,
    ReadonlyMap<Identifier, GroundPointMeters>
  >();
  private readonly mountedProgress = new WeakMap<GroupState, GroupMovementState>();
  private readonly mountedPassageTraffic?: MountedPassageTraffic;
  private readonly changedMountRiders = new Set<Identifier>();
  private readonly vehicles?: VehicleSystem;
  private readonly vehicleContacts?: VehicleContactMemory;
  private readonly harnesses?: Map<Identifier, HarnessAssociation>;
  private readonly harnessOrders = new Map<Identifier, CachedSubmission>();
  private readonly ferries?: FerrySystem;
  private readonly ferryContacts?: FerryContactMemory;
  private readonly ferryOrders = new Map<Identifier, CachedSubmission>();
  private readonly ferryCargo?: FerryCargoSystem;
  private readonly ferryCargoContacts?: FerryCargoContactMemory;
  private readonly ferryCargoOrders = new Map<Identifier, CachedSubmission>();
  private readonly structures?: StructureSystem;
  private readonly structureProjection?: StructureObservationProjection;
  private readonly dirtyTerrainFactions = new Set<Identifier>();
  private readonly topologyReplans = new Map<GroupState, Identifier>();
  private fireSources: readonly FireSightSource[] = [];
  private fireSight?: DynamicSightConditions;
  private fireThreats?: ReadonlyMap<Identifier, GroundPointMeters>;
  private groundWetness = 0;
  private snowCover = 0;
  private visibilityGeometry?: VisibilityGeometry;
  private flatEngagementGeometry?: VisibilityGeometry;
  private readonly perceptionMemory?: PerceptionMemory;
  private readonly observationProjection?: ObservationProjection;
  private readonly acoustics?: AcousticSystem;
  private readonly voiceOrders?: VoiceOrderDeliverySystem;
  private readonly commanderSuccession = new Map<Identifier, CommanderSuccession>();
  private readonly voiceOrderEntries = new Map<Identifier, CachedSubmission>();
  private readonly courierOrders?: CourierDeliverySystem;
  private readonly courierOrderEntries = new Map<Identifier, CachedSubmission>();
  private perceptionFrame?: VisualFrame;
  private readonly formationContactAnchors = new Map<Identifier, FormationContactAnchors>();
  private readonly formationContactStepping = new Set<Identifier>();
  private readonly combatFormationLaneChecks = new Set<Identifier>();
  private readonly dispersedCombatMembers = new Set<Identifier>();
  private readonly combatFormationAnchors = new Map<
    Identifier,
    { orderCommandId: Identifier | undefined; positions: Map<Identifier, GroundPointMeters> }
  >();
  private readonly formationContactRelieving = new Set<Identifier>();
  private readonly currentMeleeEvents: MeleeEvent[] = [];
  private readonly currentRangedEvents: RangedEvent[] = [];
  private readonly moraleSystem?: MoraleSystem;
  private readonly skirmishOutcome?: SkirmishOutcome;
  private readonly aiCommanders = new Map<string, AiController>();
  private readonly aiDecisions: AiDecision[] = [];
  private moraleProjection?: MoraleProjection;
  private readonly routingPlans = new Map<string, RoutingPlan>();
  private readonly terrainTrafficEnabled: boolean;
  private naturalTerrainGates: readonly NarrowGate[] = [];
  private trafficPlanningDirty = false;
  private nextTerrainTrafficTick = 0;
  private readonly terrainTrafficWaiters = new Map<GroupState, Identifier | undefined>();
  private readonly meleeCombat?: MeleeCombat;
  private readonly woundTrails?: WoundTrails;
  private readonly rangedCombat?: RangedCombat;
  private readonly projectiles?: ProjectileSystem;
  private readonly trafficReservations: TrafficReservation[] = [];
  private staticQueries?: StaticSpatialQueries;
  private disposed = false;
  private readonly groups = new Map<Identifier, GroupState>();
  private readonly weaponPossession?: WeaponPossession;
  private readonly shieldPossession?: ShieldPossession;
  private readonly criticalFatalities?: Map<string, OwnFatality>;
  private readonly woundResponses?: Map<string, OwnWoundResponse>;
  private readonly weaponPickupOrders = new Map<
    Identifier,
    EquipmentPickupAssignment<WeaponPickup>
  >();
  private readonly shieldPickupOrders = new Map<
    Identifier,
    EquipmentPickupAssignment<ShieldPickup>
  >();
  private readonly usedGroupIds = new Set<Identifier>();
  private readonly submissions = new Map<string, CachedSubmission>();
  private readonly pending: PendingCommand[] = [];
  private readonly traceCommands: TraceCommand[] = [];
  private currentTick: Tick = 0;
  private nextSequence: Tick = 0;

  constructor(
    battleId: string,
    value: unknown,
    private readonly spatialFactory?: StaticSpatialFactory,
    onRangedDiagnostic?: (event: RangedDiagnosticEvent) => void,
  ) {
    this.battleId = parseIdentifier(battleId);
    const parsed = parseScenario(value);
    for (const { riderEntityId, extraLoadKilograms } of parsed.mountedChargeLoads ?? []) {
      const rider = parsed.entities.find(({ entityId }) => entityId === riderEntityId);
      if (
        !rider?.capabilities.includes('mount-horse') ||
        this.mountedChargeLoads.has(riderEntityId)
      )
        invalidScenario(
          'Mounted charge calibration requires one authored load per eligible rider.',
        );
      this.mountedChargeLoads.set(riderEntityId, extraLoadKilograms);
    }
    if (
      parsed.rulesetId !== DROMEDARY_RULESET_ID &&
      parsed.rulesetId !== PACK_DELIVERY_RULESET_ID &&
      parsed.animals?.some(({ profileId }) => profileId === 'dromedary-v1')
    )
      invalidScenario('The dromedary profile requires the dromedary ruleset.');
    const combined = supportsCombinedSkirmishRuleset(parsed.rulesetId);
    if (
      parsed.rulesetId === MOUNTED_COMBAT_RULESET_ID ||
      parsed.rulesetId === MOUNTED_CHARGE_RULESET_ID ||
      parsed.rulesetId === DRAFT_TRANSPORT_RULESET_ID ||
      supportsMountedFordRuleset(parsed.rulesetId) ||
      combined
    )
      this.mounts = new Map();
    else if (parsed.entities.some((entity) => entity.capabilities.includes('mount-horse')))
      invalidScenario('The mount-horse capability requires the mounted combat ruleset.');
    if (parsed.rulesetId === DRAFT_TRANSPORT_RULESET_ID || combined) this.harnesses = new Map();
    else if (parsed.entities.some((entity) => entity.capabilities.includes('drive-vehicle')))
      invalidScenario('The drive-vehicle capability requires the draft transport ruleset.');
    if (
      parsed.rulesetId !== WAR_DOG_RULESET_ID &&
      !combined &&
      parsed.entities.some((entity) => entity.capabilities.includes('handle-war-dog'))
    )
      invalidScenario('The handle-war-dog capability requires the war dog ruleset.');
    this.terrainTrafficEnabled = supportsTerrainTrafficRuleset(parsed.rulesetId);
    if (supportsStructuresRuleset(parsed.rulesetId) !== (parsed.structures !== undefined))
      invalidScenario(
        'The structures ruleset requires authored structures and earlier rulesets reject them.',
      );
    if (supportsFireRuleset(parsed.rulesetId) !== (parsed.fire !== undefined))
      invalidScenario(
        'The fire ruleset requires authored fire patches and earlier rulesets reject them.',
      );
    if (supportsWeatherRuleset(parsed.rulesetId) !== (parsed.environment !== undefined))
      invalidScenario(
        'The weather ruleset requires an environment timeline and earlier rulesets reject it.',
      );
    const obstacles = clone(parsed.obstacles ?? []);
    const terrainGates = this.terrainTrafficEnabled ? findNarrowGates(obstacles) : [];
    this.physicalLayout = { obstacles, gates: terrainGates };
    if (supportsTerrainRuleset(parsed.rulesetId) !== (parsed.terrain !== undefined))
      invalidScenario('The terrain ruleset requires terrain and earlier rulesets reject it.');
    if (supportsFerryRuleset(parsed.rulesetId) !== (parsed.waterTransport !== undefined))
      invalidScenario(
        'The ferry rulesets require authored water transport and earlier rulesets reject it.',
      );
    if (supportsFerryCargoRuleset(parsed.rulesetId) !== (parsed.ferryCargo !== undefined))
      invalidScenario(
        'The ferry cargo ruleset requires authored cargo and earlier rulesets reject it.',
      );
    if (
      supportsOverlapRuleset(parsed.rulesetId) &&
      !supportsRaisedBridgeRuleset(parsed.rulesetId) &&
      parsed.terrain &&
      (parsed.terrain.heightsMeters.some((height) => Math.abs(height) > 1e-9) ||
        parsed.terrain.cells.some(
          (cell) =>
            cell.waterSurfaceMeters !== undefined || cell.waterCurrentMetersPerSecond !== undefined,
        ))
    )
      invalidScenario('Raised deck terrain must remain flat, dry, and passable.');
    if (parsed.terrain) {
      if (
        parsed.rulesetId !== MOUNTED_FORD_CURRENT_RULESET_ID &&
        parsed.terrain.cells.some((cell) => cell.waterCurrentMetersPerSecond !== undefined)
      )
        invalidScenario('Authored water current requires the current-aware mounted ford ruleset.');
      try {
        this.terrain = new TerrainModel(parsed.arenaBoundsMeters, parsed.terrain);
      } catch (error) {
        invalidScenario(error instanceof Error ? error.message : 'Terrain data is invalid.');
      }
      if (
        parsed.rulesetId === TERRAIN_GATES_V10_RULESET_ID ||
        supportsMountedPassageWaypoints(parsed.rulesetId)
      )
        this.mountedPassageTraffic = new MountedPassageTraffic(this.terrain, obstacles);
      this.naturalTerrainGates = terrainGatesForRuleset(
        this.terrain,
        INFANTRY_TRAVERSAL_PROFILE,
        parsed.rulesetId,
      );
      this.physicalLayout = this.createObstacleLayout(
        obstacles,
        uniqueGates(terrainGates, this.naturalTerrainGates),
      );
      this.terrainSightCache = new TerrainSightCache();
    }
    if (
      supportsOverlapRuleset(parsed.rulesetId)
        ? parsed.walkableStructure === undefined || parsed.surfaceAssignments === undefined
        : parsed.walkableStructure !== undefined || parsed.surfaceAssignments !== undefined
    )
      invalidScenario(
        'The overlap ruleset requires a walkable structure and surface assignments, which earlier rulesets reject.',
      );
    if (supportsOverlapRuleset(parsed.rulesetId)) {
      try {
        this.walkableStructure = new WalkableStructureGeometry(
          parsed.walkableStructure!,
          parsed.arenaBoundsMeters,
          !supportsRaisedDeckSingletonRuleset(parsed.rulesetId),
          supportsWalkablePerimeterRuleset(parsed.rulesetId) ? obstacles : undefined,
          supportsRaisedBridgeRuleset(parsed.rulesetId) ? this.terrain : undefined,
          parsed.rulesetId === RAISED_DECK_WAYPOINTS_RULESET_ID ? 'stair-landing' : undefined,
        );
        this.surfaceAssignments = validateSurfaceAssignments(parsed, this.walkableStructure);
        if (
          parsed.rulesetId === OVERLAP_V2_RULESET_ID ||
          supportsTowerCompaniesRuleset(parsed.rulesetId) ||
          supportsRaisedBridgeCompaniesRuleset(parsed.rulesetId)
        ) {
          for (const group of parsed.groups) {
            if (group.memberIds.length < 2) continue;
            const supports = new Set(
              group.memberIds.map((id) => this.surfaceAssignments!.get(id)?.supportId),
            );
            const [support] = supports;
            if (supports.size !== 1 || !support || this.walkableStructure.connection(support))
              invalidScenario(`Raised deck group ${group.groupId} must share one resting support.`);
          }
        }
        const connectionIds = this.walkableStructure.connections.map(
          ({ connectionId }) => connectionId,
        );
        if (!supportsRaisedDeckSingletonRuleset(parsed.rulesetId)) {
          for (const factionId of parsed.factionIds)
            this.factionStairReservations.set(factionId, new StairReservationTable(connectionIds));
        } else {
          this.stairReservations = new StairReservationTable(connectionIds);
        }
      } catch (error) {
        if (error instanceof ContractError) throw error;
        invalidScenario(
          error instanceof Error ? error.message : 'Walkable structure initialization is invalid.',
        );
      }
    }
    if (parsed.waterTransport) {
      try {
        if (
          parsed.waterTransport.vessels.some(
            ({ factionId }) => !parsed.factionIds.includes(factionId),
          )
        )
          invalidScenario('Ferry ownership must reference a scenario faction.');
        this.ferries = new FerrySystem(
          parsed.waterTransport,
          this.terrain!,
          parsed.arenaBoundsMeters,
          obstacles,
          parsed.rulesetId === FERRY_CONTESTED_RULESET_ID,
        );
        if (
          parsed.entities.length +
            parsed.waterTransport.vessels.length +
            (parsed.ferryCargo ? 1 : 0) >
          200
        )
          invalidScenario(
            'The combined warrior, ferry, and cargo population cannot exceed 200 actors.',
          );
        const entityIds = new Set(parsed.entities.map(({ entityId }) => entityId));
        for (const ferry of this.ferries.states) {
          if (entityIds.has(ferry.vesselId))
            invalidScenario(`Ferry ${ferry.vesselId} conflicts with an entity ID.`);
          if (
            parsed.entities.some(({ positionMeters }) =>
              this.ferries!.blocksSweep(
                { from: positionMeters, to: positionMeters },
                CHARACTER_RADIUS_METERS,
              ),
            )
          )
            invalidScenario(`Ferry ${ferry.vesselId} overlaps an initial entity.`);
        }
        this.ferryContacts = new FerryContactMemory();
        if (parsed.ferryCargo) {
          if (!parsed.factionIds.includes(parsed.ferryCargo.factionId))
            invalidScenario('Ferry cargo ownership must reference a scenario faction.');
          if (
            this.ferries.states.some(({ factionId }) => factionId !== parsed.ferryCargo!.factionId)
          )
            invalidScenario('Ferry cargo and its ferry must share one faction authority.');
          if (
            entityIds.has(parsed.ferryCargo.cargoId) ||
            this.ferries.states.some(({ vesselId }) => vesselId === parsed.ferryCargo!.cargoId)
          )
            invalidScenario(`Ferry cargo ${parsed.ferryCargo.cargoId} conflicts with an actor ID.`);
          this.ferryCargo = new FerryCargoSystem(
            parsed.ferryCargo,
            this.ferries,
            this.terrain!,
            parsed.arenaBoundsMeters,
            obstacles,
          );
          if (
            parsed.entities.some(({ positionMeters }) =>
              this.ferryCargo!.blocksSweep(
                { from: positionMeters, to: positionMeters },
                CHARACTER_RADIUS_METERS,
              ),
            )
          )
            invalidScenario(`Ferry cargo ${parsed.ferryCargo.cargoId} overlaps an initial entity.`);
          this.ferryCargoContacts = new FerryCargoContactMemory();
        }
      } catch (error) {
        if (error instanceof ContractError) throw error;
        invalidScenario(
          error instanceof Error ? error.message : 'Ferry initialization is invalid.',
        );
      }
    }
    validateScenarioReferences(
      parsed,
      this.terrain,
      this.physicalLayout.navigation,
      this.walkableStructure,
    );
    if (parsed.environment) {
      try {
        this.environment = new EnvironmentSystem(
          parsed.environment,
          parsed.skirmish!.timeLimitTicks,
        );
      } catch (error) {
        invalidScenario(error instanceof Error ? error.message : 'Environment data is invalid.');
      }
      this.updateTerrainFooting();
    }
    this.scenario = clone(parsed);
    this.movementEnabled = this.scenario.rulesetId !== LEGACY_RULESET_ID;
    this.dynamicGroupsEnabled = supportsDynamicGroups(this.scenario.rulesetId);
    this.formationOrdersEnabled =
      this.scenario.rulesetId === FORMATION_ORDERS_RULESET_ID ||
      usesRapierSpatialQueries(this.scenario.rulesetId);
    this.rangedEnabled = supportsRangedRuleset(this.scenario.rulesetId);
    const skirmishEnabled = supportsSkirmishRuleset(this.scenario.rulesetId);
    const moraleEnabled =
      this.scenario.rulesetId === LEADERSHIP_MORALE_RULESET_ID ||
      supportsTowerCompaniesRuleset(this.scenario.rulesetId) ||
      skirmishEnabled;
    this.shieldwallEnabled =
      this.scenario.rulesetId === SHIELDWALL_RULESET_ID ||
      (moraleEnabled && !supportsTowerCompaniesRuleset(this.scenario.rulesetId));
    this.characterConditionEnabled =
      this.scenario.rulesetId === CHARACTER_CONDITION_RULESET_ID ||
      this.scenario.rulesetId === MELEE_RULESET_ID ||
      this.shieldwallEnabled;
    this.crowdMovementEnabled =
      this.scenario.rulesetId === CROWD_MOVEMENT_RULESET_ID || this.characterConditionEnabled;
    if (!this.terrainTrafficEnabled && this.crowdMovementEnabled)
      this.physicalLayout = { ...this.physicalLayout, gates: findNarrowGates(obstacles) };
    this.adaptiveMovementEnabled =
      this.dynamicGroupsEnabled || this.scenario.rulesetId === ADAPTIVE_MOVEMENT_RULESET_ID;
    this.factionIds = new Set(this.scenario.factionIds);
    this.entities = clone(this.scenario.entities);
    if (
      this.scenario.rulesetId === SHIELD_DROP_RULESET_ID ||
      supportsShieldPickup(this.scenario.rulesetId)
    )
      this.shieldPossession = new ShieldPossession(this.entities);
    if (
      this.scenario.rulesetId === CRITICAL_IMPACT_RULESET_ID ||
      this.scenario.rulesetId === COMBINED_WOUND_RULESET_ID
    )
      this.criticalFatalities = new Map();
    if (supportsWoundResponse(this.scenario.rulesetId)) this.woundResponses = new Map();
    if (supportsWeaponLoss(this.scenario.rulesetId))
      this.weaponPossession = new WeaponPossession(this.entities);
    if (supportsPerceptionRuleset(this.scenario.rulesetId)) {
      this.visibilityGeometry = createBattleVisibilityGeometry(
        [...obstacles, ...(this.walkableStructure?.solids ?? [])],
        this.terrain,
      );
      this.perceptionMemory = new PerceptionMemory();
      this.observationProjection = new ObservationProjection();
      if (supportsHearing(this.scenario.rulesetId))
        this.acoustics = new AcousticSystem(this.visibilityGeometry);
    }
    if (parsed.fire) {
      try {
        this.fire = new FireSystem(
          parsed.fire,
          this.terrain!,
          obstacles,
          parsed.seed,
          parsed.skirmish!.timeLimitTicks,
          this.environment!.current,
        );
      } catch (error) {
        invalidScenario(error instanceof Error ? error.message : 'Fire data is invalid.');
      }
      this.fireProjection = new FireObservationProjection();
      this.updateFireSight();
    }
    if (parsed.structures) {
      try {
        this.structures = new StructureSystem(
          parsed.structures,
          obstacles,
          parsed.fire!,
          this.terrain!,
          this.fire!.current,
        );
      } catch (error) {
        invalidScenario(error instanceof Error ? error.message : 'Structure data is invalid.');
      }
      this.structureProjection = new StructureObservationProjection(
        this.structures!.current,
        this.factionIds,
        this.terrain!,
      );
      for (const id of this.factionIds) this.knownLayouts.set(id, this.physicalLayout);
    }
    if (
      this.scenario.rulesetId === MELEE_RULESET_ID ||
      supportsOverlapCombatRuleset(this.scenario.rulesetId) ||
      this.shieldwallEnabled
    ) {
      this.meleeCombat = new MeleeCombat(
        this.scenario.seed,
        this.observationProjection ? (event) => this.currentMeleeEvents.push(event) : undefined,
        this.fire !== undefined,
        supportsMeleeClearance(this.scenario.rulesetId) ||
          supportsOverlapCombatRuleset(this.scenario.rulesetId),
        supportsMeleeCadence(this.scenario.rulesetId),
        (attacker, target) =>
          !this.combatFormationLaneChecks.has(attacker.entityId) ||
          !meleeLaneIsBlocked(
            attacker,
            target.positionMeters,
            this.entities,
            this.layoutFor(attacker.factionId).obstacles,
          ),
        this.woundResponses &&
          ((entityId, tick) =>
            woundResponsePreparationTicks(this.woundResponses!.get(entityId), tick)),
      );
      this.meleeCombat.initialize(this.entities);
      this.woundTrails = new WoundTrails(this.entities, (entity) => this.canLeaveBloodMark(entity));
    }
    if (this.rangedEnabled) {
      const distributeComparableTargets =
        this.scenario.rulesetId === ARCHER_DISTRIBUTION_RULESET_ID;
      this.rangedCombat = new RangedCombat(
        this.scenario.seed,
        distributeComparableTargets ||
          this.scenario.rulesetId === STRUCTURES_V3_RULESET_ID ||
          this.scenario.rulesetId === FRANKISH_ARCHERS_RULESET_ID
          ? {
              terrain: this.terrain,
              distributeComparableTargets,
              obstaclesForFaction: (factionId) =>
                distributeComparableTargets
                  ? this.layoutFor(factionId).obstacles
                  : (this.knownLayouts.get(factionId)?.obstacles ?? []),
            }
          : undefined,
        !supportsOverlapCombatRuleset(this.scenario.rulesetId) ||
          supportsTowerCompaniesRuleset(this.scenario.rulesetId),
        onRangedDiagnostic,
      );
      this.rangedCombat.initialize(this.entities);
      this.projectiles = new ProjectileSystem(
        this.observationProjection ? (event) => this.currentRangedEvents.push(event) : undefined,
      );
    }
    for (const entity of this.entities) this.entityById.set(entity.entityId, entity);
    if (moraleEnabled) {
      this.moraleSystem = supportsTowerCompaniesRuleset(this.scenario.rulesetId)
        ? new MoraleSystem(this.towerMoraleDistance, this.towerMoraleDistance)
        : new MoraleSystem();
      this.moraleSystem.initialize(
        this.entities,
        this.scenario.groups.map(({ groupId, memberIds }) => ({
          groupId,
          memberIds,
          rallying: false,
        })),
      );
    }
    for (const group of this.scenario.groups) {
      const state = this.makeGroupState(group.groupId, group.factionId, group.memberIds, 1);
      if (group.initialOrder?.kind === 'engage' || group.initialOrder?.kind === 'shoot')
        state.activeOrder = { kind: group.initialOrder.kind };
      if (group.initialFormation) state.formation = clone(group.initialFormation);
      if (group.initialEngagementStance) state.engagementStance = group.initialEngagementStance;
      this.groups.set(group.groupId, state);
      this.usedGroupIds.add(group.groupId);
    }
    if (this.scenario.rulesetId === FERRY_CONTESTED_RULESET_ID) {
      const contested = this.scenario.ferryContested!;
      const shuttleGroup = this.groups.get(contested.shuttleGroupId);
      const reliefGroup = this.groups.get(contested.reliefGroupId);
      const rescue = this.scenario.waterTransport!.rescue!;
      const shuttle = this.scenario.waterTransport!.vessels.find(
        ({ vesselId }) => vesselId === rescue.disabledVesselId,
      )!;
      const relief = this.scenario.waterTransport!.vessels.find(
        ({ vesselId }) => vesselId === rescue.reliefVesselId,
      )!;
      if (
        !shuttleGroup ||
        !reliefGroup ||
        shuttleGroup.groupId === reliefGroup.groupId ||
        reliefGroup.memberIds.length !== 1 ||
        shuttleGroup.factionId !== shuttle.factionId ||
        reliefGroup.factionId !== relief.factionId ||
        shuttle.factionId !== relief.factionId
      )
        invalidScenario(
          'Contested crossing requires owned shuttle and singleton relief groups for its vessels.',
        );
    }
    if (
      this.scenario.rulesetId === VOICE_ORDERS_RULESET_ID ||
      supportsCourierRuleset(this.scenario.rulesetId)
    ) {
      const commanders = this.scenario.commanders ?? [];
      if (
        commanders.length !== this.factionIds.size ||
        new Set(commanders.map(({ factionId }) => factionId)).size !== this.factionIds.size ||
        new Set(commanders.map(({ groupId }) => groupId)).size !== commanders.length ||
        new Set(commanders.map(({ entityId }) => entityId)).size !== commanders.length
      )
        invalidScenario('Voice orders require one unique commander per faction.');
      for (const commander of commanders) {
        const group = this.groups.get(commander.groupId);
        const entity = this.entityById.get(commander.entityId);
        if (
          !this.factionIds.has(commander.factionId) ||
          group?.factionId !== commander.factionId ||
          group.memberIds.length !== 1 ||
          group.memberIds[0] !== commander.entityId ||
          entity?.factionId !== commander.factionId ||
          entity.speciesId !== 'human' ||
          !canFollowOrders(entity)
        )
          invalidScenario(
            `Voice commander ${commander.entityId} must be a conscious owned singleton.`,
          );
      }
      this.voiceOrders = new VoiceOrderDeliverySystem(commanders);
      if (supportsCourierRuleset(this.scenario.rulesetId)) {
        const couriers = this.scenario.couriers ?? [];
        if (
          couriers.length !== this.factionIds.size ||
          new Set(couriers.map(({ factionId }) => factionId)).size !== this.factionIds.size ||
          new Set(couriers.map(({ groupId }) => groupId)).size !== couriers.length ||
          new Set(couriers.map(({ entityId }) => entityId)).size !== couriers.length
        )
          invalidScenario('Courier orders require one unique courier per faction.');
        for (const courier of couriers) {
          const group = this.groups.get(courier.groupId);
          const entity = this.entityById.get(courier.entityId);
          const commander = commanders.find(({ factionId }) => factionId === courier.factionId)!;
          if (
            !this.factionIds.has(courier.factionId) ||
            group?.factionId !== courier.factionId ||
            group.memberIds.length !== 1 ||
            group.memberIds[0] !== courier.entityId ||
            entity?.factionId !== courier.factionId ||
            entity.speciesId !== 'human' ||
            !canFollowOrders(entity) ||
            courier.groupId === commander.groupId ||
            courier.entityId === commander.entityId
          )
            invalidScenario(
              `Courier ${courier.entityId} must be a conscious owned singleton distinct from its commander.`,
            );
        }
        this.courierOrders = new CourierDeliverySystem(commanders, couriers);
      }
    } else if (this.scenario.commanders !== undefined)
      invalidScenario('Commanders require the voice-orders ruleset.');
    if (!supportsCourierRuleset(this.scenario.rulesetId) && this.scenario.couriers !== undefined)
      invalidScenario('Couriers require the courier-orders ruleset.');
    this.validateCommanderSuccessors();
    if (supportsLocalGuard(this.scenario.rulesetId)) this.localGuard = new LocalGuard();
    for (const { entityId, massKilograms } of this.scenario.evasionArmor ?? []) {
      if (!this.entityById.has(entityId) || this.evasionArmorMass.has(entityId))
        invalidScenario('Evasion armor requires one load per existing actor.');
      this.evasionArmorMass.set(entityId, massKilograms);
    }
    if (
      this.scenario.rulesetId === INFANTRY_CHARGE_RULESET_ID ||
      supportsTargetedChargeSkirmishRuleset(this.scenario.rulesetId)
    )
      this.infantryCharges = new InfantryCharges();
    this.refreshShieldBraces();
    this.refreshMoraleProjection();
    this.publishPerception();
    if (skirmishEnabled) {
      const spec = this.scenario.skirmish!;
      this.skirmishOutcome = new SkirmishOutcome(
        this.scenario.factionIds,
        spec,
        this.entities,
        this.scenario.rulesetId === FERRY_CONTESTED_RULESET_ID
          ? (entity) => !this.ferries!.hasEntityAboard(entity.entityId)
          : undefined,
      );
      for (const factionId of [...spec.aiFactionIds].sort()) {
        this.aiCommanders.set(factionId, {
          state: createAiCommanderState(),
          lastCommandByGroup: new Map(),
          routeMemo: new AiRouteMemo(),
        });
      }
    }
    if (usesRapierSpatialQueries(this.scenario.rulesetId)) {
      if (!spatialFactory)
        invalidScenario('The Rapier spatial ruleset requires an initialized spatial factory.');
      this.staticQueries = spatialFactory(this.scenario.arenaBoundsMeters, obstacles);
      if (this.terrain && !this.staticQueries.liftedSweepIsClear) {
        this.staticQueries.dispose();
        invalidScenario('The terrain ruleset requires elevation-aware obstacle sweeps.');
      }
    }
    if (this.scenario.animals) {
      try {
        this.animals = new AnimalSystem(
          this.scenario.animals,
          this.terrain!,
          obstacles,
          spatialFactory,
        );
        if (this.scenario.rulesetId === PACK_DELIVERY_RULESET_ID) {
          const definition = this.scenario.packDelivery!;
          const dromedaries = this.animals.states.filter(
            ({ profileId }) => profileId === 'dromedary-v1',
          );
          const camel = this.animals.states.find(({ entityId }) => entityId === definition.camelId);
          const handler = this.entityById.get(definition.handlerId);
          const allIds = new Set([
            ...this.entities.map(({ entityId }) => entityId),
            ...this.animals.states.map(({ entityId }) => entityId),
          ]);
          if (dromedaries.length !== 1 || camel?.profileId !== 'dromedary-v1')
            invalidScenario('Pack delivery requires exactly one referenced dromedary.');
          if (
            !handler ||
            handler.speciesId !== 'human' ||
            !canFollowOrders(handler) ||
            handler.entityId === definition.camelId
          )
            invalidScenario('Pack delivery requires one conscious human handler.');
          if (allIds.has(definition.cargoId))
            invalidScenario(`Pack cargo ${definition.cargoId} conflicts with an actor ID.`);
          if (
            distanceSquared(camel.positionMeters, definition.source.camelPositionMeters) > 1e-12 ||
            distanceSquared(handler.positionMeters, definition.source.handlerPositionMeters) > 1e-12
          )
            invalidScenario('Pack delivery actors must start at their authored source positions.');
          const handlerOffset = Math.sqrt(
            distanceSquared(
              definition.source.camelPositionMeters,
              definition.source.handlerPositionMeters,
            ),
          );
          const servicePoints = [definition.source, definition.destination];
          if (
            handlerOffset > 3 ||
            handlerOffset < DROMEDARY_LOADED_CLEARANCE_RADIUS_METERS + CHARACTER_RADIUS_METERS ||
            servicePoints.some((bay) => {
              const expected = {
                x: bay.camelPositionMeters.x - Math.sin(bay.facingRadians) * handlerOffset,
                z: bay.camelPositionMeters.z - Math.cos(bay.facingRadians) * handlerOffset,
              };
              return distanceSquared(expected, bay.handlerPositionMeters) > 1e-12;
            })
          )
            invalidScenario(
              'Pack delivery handler points must be aligned behind each camel bay within handling reach and physical clearance.',
            );
          if (
            [
              definition.source.camelPositionMeters,
              ...definition.routeMeters,
              definition.destination.camelPositionMeters,
            ].some(
              (point) =>
                !this.animals!.cargoPointIsValid(
                  definition.camelId,
                  point,
                  DROMEDARY_LOADED_CLEARANCE_RADIUS_METERS,
                ),
            )
          )
            invalidScenario(
              'Pack delivery loaded route points must fit terrain and static clearance.',
            );
          if (
            servicePoints.some(
              (bay) =>
                !this.physicalLayout.navigation!.sweepIsClear({
                  from: bay.handlerPositionMeters,
                  to: bay.handlerPositionMeters,
                }) ||
                !this.animals!.cargoPointIsValid(definition.camelId, bay.packPositionMeters, 0.82),
            )
          )
            invalidScenario('Pack delivery service and pack points must fit traversable terrain.');
          this.packDelivery = new PackDeliverySystem(definition);
          this.groundPackContacts = new GroundPackContactMemory();
        }
        for (const { entityId, positionMeters } of this.entities) {
          if (
            this.animals.blocksSweep(
              { from: positionMeters, to: positionMeters },
              CHARACTER_RADIUS_METERS,
            )
          ) {
            invalidScenario(`Entity ${entityId} overlaps an initial animal.`);
          }
        }
        this.animalContacts = new AnimalContactMemory();
        if (this.scenario.dogHandlers) {
          const associations = this.scenario.dogHandlers;
          const usedHandlers = new Set<string>();
          for (const { handlerEntityId, dogEntityId } of associations) {
            const handler = this.entityById.get(handlerEntityId);
            const dog = this.animals.states.find(({ entityId }) => entityId === dogEntityId);
            if (!handler) throw new RangeError(`Unknown war dog handler ${handlerEntityId}.`);
            if (!handler.capabilities.includes('handle-war-dog'))
              throw new RangeError(`War dog handler ${handlerEntityId} lacks handling capability.`);
            if (usedHandlers.has(handlerEntityId))
              throw new RangeError(`Handler ${handlerEntityId} has more than one war dog.`);
            if (dog?.profileId !== 'dog-v1')
              throw new RangeError(`War dog ${dogEntityId} must reference a dog profile.`);
            usedHandlers.add(handlerEntityId);
          }
          this.warDogs = new WarDogSystem(associations);
        }
        if (!this.scenario.vehicles) {
          const ownerByAnimal = this.warDogs
            ? new Map(
                this.warDogs.states.map(({ handlerEntityId, dogEntityId }) => [
                  dogEntityId,
                  this.entityById.get(handlerEntityId)!.factionId,
                ]),
              )
            : undefined;
          this.animalContacts.capture(
            this.factionIds,
            this.perceptionFrame!,
            this.animals.states,
            ownerByAnimal,
            this.packGearByAnimal(),
          );
          this.captureGroundPackContacts(this.perceptionFrame!);
        }
      } catch (error) {
        this.animals?.dispose();
        this.staticQueries?.dispose();
        if (error instanceof ContractError) throw error;
        invalidScenario(
          error instanceof Error ? error.message : 'Animal initialization is invalid.',
        );
      }
    }
    if (this.scenario.vehicles) {
      try {
        this.vehicles = new VehicleSystem(
          this.scenario.vehicles,
          this.terrain!,
          obstacles,
          spatialFactory,
        );
        for (const { entityId, positionMeters } of this.entities) {
          if (
            this.vehicles.blocksSweep(
              { from: positionMeters, to: positionMeters },
              CHARACTER_RADIUS_METERS,
            )
          )
            invalidScenario(`Entity ${entityId} overlaps an initial vehicle.`);
        }
        for (const animal of this.animals!.states) {
          if (
            this.vehicles.blocksSweep(
              { from: animal.positionMeters, to: animal.positionMeters },
              animalProfile(animal.profileId).body.clearanceRadiusMeters,
            )
          )
            invalidScenario(`Animal ${animal.entityId} overlaps an initial vehicle.`);
        }
        this.vehicleContacts = new VehicleContactMemory();
        this.publishPerception();
      } catch (error) {
        this.vehicles?.dispose();
        this.animals?.dispose();
        this.staticQueries?.dispose();
        if (error instanceof ContractError) throw error;
        invalidScenario(
          error instanceof Error ? error.message : 'Vehicle initialization is invalid.',
        );
      }
    }
    if (this.scenario.listeningPatrol) {
      const patrol = this.scenario.listeningPatrol;
      const group = this.groups.get(patrol.groupId)!;
      this.submitCommand(
        group.factionId,
        {
          schemaVersion: SCHEMA_VERSION,
          battleId: this.battleId,
          commandId: 'listening-patrol',
          issuerFactionId: group.factionId,
          groupId: group.groupId,
          groupRevision: group.revision,
          order: { kind: 'move', destinationMeters: patrol.destinationMeters },
        },
        'ai',
      );
    }
  }

  /** Headless diagnostics; query counts are excluded from faction observations and replay. */
  spatialDiagnostics(): SpatialQueryDiagnostics | undefined {
    return this.staticQueries?.diagnostics();
  }

  /** Headless diagnostics for costed terrain route searches. */
  terrainDiagnostics(): TerrainNavigationDiagnostics | undefined {
    return this.physicalLayout.navigation?.diagnostics();
  }

  private createObstacleLayout(
    obstacles: readonly ArenaObstacle[],
    gates?: readonly NarrowGate[],
  ): ObstacleLayout {
    const combinedGates =
      gates ?? uniqueGates(findNarrowGates(obstacles), this.naturalTerrainGates);
    const navigation = new TerrainNavigation(
      this.terrain!,
      obstacles,
      INFANTRY_TRAVERSAL_PROFILE,
      combinedGates,
    );
    navigation.setGroundWetness(this.groundWetness);
    navigation.setSnowDepth(this.environment?.current.snowDepthMillimeters);
    return { obstacles, gates: combinedGates, navigation };
  }

  private layoutFor(factionId: Identifier): ObstacleLayout {
    return this.knownLayouts.get(factionId) ?? this.physicalLayout;
  }

  private planningLayoutFor(factionId: Identifier, group?: GroupState): ObstacleLayout {
    const base = this.layoutFor(factionId);
    if (!this.vehicleContacts) return base;
    const attached = new Set(
      [...(this.harnesses?.values() ?? [])]
        .filter(({ driverEntityId }) => group?.memberIds.includes(driverEntityId) === true)
        .map(({ vehicleId }) => vehicleId),
    );
    const vehicles = observedParkedVehicleObstacles(
      this.vehicleContacts
        .contactsForFaction(factionId)
        .filter(({ vehicleId }) => !attached.has(vehicleId)),
    );
    return vehicles.length
      ? this.createObstacleLayout([...base.obstacles, ...vehicles], base.gates)
      : base;
  }

  private removePhysicalStructures(destroyed: readonly Identifier[]): void {
    const removed = new Set(destroyed);
    const obstacles = this.physicalLayout.obstacles.filter(
      ({ obstacleId }) => !removed.has(obstacleId),
    );
    const nextLayout = this.createObstacleLayout(obstacles);
    const nextVisibility = createBattleVisibilityGeometry(obstacles, this.terrain);
    let nextQueries: StaticSpatialQueries | undefined;
    try {
      nextQueries = this.spatialFactory!(this.scenario.arenaBoundsMeters, obstacles);
      if (!nextQueries.liftedSweepIsClear)
        throw new Error('The replacement terrain collision world requires elevation-aware sweeps.');
      this.fire!.updateObstacles(obstacles);
    } catch (error) {
      nextQueries?.dispose();
      this.dispose();
      throw error;
    }
    const previousQueries = this.staticQueries;
    this.physicalLayout = nextLayout;
    this.visibilityGeometry = nextVisibility;
    this.staticQueries = nextQueries;
    previousQueries?.dispose();
  }

  private clearFactionTraffic(factionId: Identifier): void {
    for (let index = this.trafficReservations.length - 1; index >= 0; index--) {
      if (this.trafficReservations[index].winner.factionId === factionId)
        this.trafficReservations.splice(index, 1);
    }
    this.clearFactionTrafficWaiters(factionId);
  }

  private clearFactionTrafficWaiters(factionId: Identifier): void {
    for (const group of this.terrainTrafficWaiters.keys()) {
      if (group.factionId === factionId) this.terrainTrafficWaiters.delete(group);
    }
  }

  /** An opening may improve pending routes but cannot withdraw ownership from an occupied lane. */
  private retainOccupiedTrafficForOpening(factionId: Identifier): ReadonlySet<GroupState> {
    const continuing = new Set<GroupState>();
    for (let index = this.trafficReservations.length - 1; index >= 0; index--) {
      const reservation = this.trafficReservations[index];
      const { winner, loser, follower } = reservation;
      if (winner.factionId !== factionId) continue;
      if (
        !this.trafficOccupiesClaim(reservation, winner) &&
        !this.trafficOccupiesClaim(reservation, loser) &&
        !(follower && this.trafficOccupiesClaim(reservation, follower.group))
      ) {
        this.trafficReservations.splice(index, 1);
        continue;
      }
      if (this.installedMoveMatches(winner, reservation.winnerCommandId)) continuing.add(winner);
      if (this.installedMoveMatches(loser, reservation.loserCommandId)) continuing.add(loser);
      if (
        follower &&
        !follower.withdrawn &&
        this.installedMoveMatches(follower.group, follower.commandId)
      )
        continuing.add(follower.group);
    }
    this.clearFactionTrafficWaiters(factionId);
    return continuing;
  }

  private markTrafficPlanningDirty(factionId: Identifier): void {
    if (this.structures) this.dirtyTerrainFactions.add(factionId);
    else this.trafficPlanningDirty = true;
  }

  /** Keep coordinating overlapping routes through the former opening until its active orders clear. */
  private retainTrafficDuringWidening(factionId: Identifier, next: ObstacleLayout): void {
    const previousGates = this.layoutFor(factionId).gates;
    const missingGates = previousGates.filter(
      (gate) => !next.gates.some(({ key }) => key === gate.key),
    );
    if (!missingGates.length) return;
    const retiring = this.retiringTrafficGates.get(factionId) ?? [];
    const movers = [...this.groups.values()].filter((group) => group.factionId === factionId);
    for (const gate of missingGates) {
      const moves = new Map<GroupState, Identifier>();
      for (const group of movers) {
        const commandId = group.movement?.commandId;
        const intent = this.trafficIntent(group);
        if (!commandId || !intent) continue;
        const crosses = intent.checkedRoutes
          ? gateEntriesOnRoutes(intent.checkedRoutes, [gate]).length > 0
          : gateDirection(intent, gate) !== 0;
        if (crosses) moves.set(group, commandId);
      }
      for (const reservation of this.trafficReservations) {
        if (
          reservation.winner.factionId !== factionId ||
          !reservation.claimedGateKeys?.has(gate.key)
        )
          continue;
        moves.set(reservation.winner, reservation.winnerCommandId);
        moves.set(reservation.loser, reservation.loserCommandId);
      }
      if (moves.size) retiring.push({ gate, moves });
    }
    if (retiring.length) this.retiringTrafficGates.set(factionId, retiring);
  }

  private trafficLayoutFor(factionId: Identifier): ObstacleLayout {
    const layout = this.layoutFor(factionId);
    const retired = this.retiringTrafficGates.get(factionId);
    if (!retired) return layout;
    const active = retired.filter(({ moves }) =>
      [...moves].some(
        ([group, commandId]) =>
          this.installedMoveMatches(group, commandId) &&
          group.movement?.status !== 'arrived' &&
          group.movement?.reason !== 'no-route',
      ),
    );
    if (!active.length) {
      this.retiringTrafficGates.delete(factionId);
      return layout;
    }
    this.retiringTrafficGates.set(factionId, active);
    return { ...layout, gates: [...layout.gates, ...active.map(({ gate }) => gate)] };
  }

  private learnClearedStructures(factionId: Identifier): void {
    const destroyed = new Set(
      this.structureProjection!.observe(factionId)
        .filter(({ status }) => status === 'destroyed')
        .map(({ obstacle }) => obstacle.obstacleId),
    );
    const obstacles = this.layoutFor(factionId).obstacles.filter(
      ({ obstacleId }) => !destroyed.has(obstacleId),
    );
    const layout =
      obstacles.length === this.physicalLayout.obstacles.length
        ? this.physicalLayout
        : this.createObstacleLayout(obstacles);
    this.retainTrafficDuringWidening(factionId, layout);
    this.knownLayouts.set(factionId, layout);
    const continuing =
      this.scenario.rulesetId === TERRAIN_GATES_V9_RULESET_ID
        ? this.retainOccupiedTrafficForOpening(factionId)
        : undefined;
    if (!continuing) this.clearFactionTraffic(factionId);
    this.markTrafficPlanningDirty(factionId);
    for (const entityId of this.routingPlans.keys()) {
      if (this.entityById.get(entityId)!.factionId === factionId)
        this.routingPlans.delete(entityId);
    }
    for (const group of this.groups.values()) {
      const { movement, activeOrder } = group;
      if (
        group.factionId === factionId &&
        !continuing?.has(group) &&
        group.movementMemberIds.length > 0 &&
        movement?.commandId !== undefined &&
        movement.status !== 'arrived' &&
        !group.reorientation &&
        (activeOrder.kind === 'move' || activeOrder.kind === 'form')
      )
        this.topologyReplans.set(group, movement.commandId);
    }
  }

  private replanKnownTopology(): void {
    let remaining = STRUCTURE_REPLAN_BUDGET;
    for (const [group, commandId] of this.topologyReplans) {
      this.topologyReplans.delete(group);
      if (
        this.groups.get(group.groupId) !== group ||
        group.movement?.commandId !== commandId ||
        group.reorientation
      )
        continue;
      this.installMovementOrder(group, group.activeOrder, commandId);
      this.markTrafficPlanningDirty(group.factionId);
      remaining--;
      if (remaining === 0) break;
    }
  }

  private awaitingTopologyReplan(group: GroupState): boolean {
    return (
      this.topologyReplans.has(group) &&
      this.topologyReplans.get(group) === group.movement?.commandId
    );
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const controller of this.aiCommanders.values()) controller.routeMemo.clear();
    this.animals?.dispose();
    this.vehicles?.dispose();
    this.staticQueries?.dispose();
  }

  private assertRunning(): void {
    if (this.disposed) throw new Error('Battle session has been disposed.');
  }

  private makeGroupState(
    groupId: Identifier,
    factionId: Identifier,
    memberIds: readonly Identifier[],
    revision: number,
    commandId?: Identifier,
  ): GroupState {
    const members = memberIds.map((id) => this.entityById.get(id)!);
    const movementMembers =
      this.moraleSystem && !supportsTowerCompaniesRuleset(this.scenario.rulesetId)
        ? members.filter((member) => this.canMoveOnFoot(member))
        : members;
    const { centroid, offsets } = formationGeometry(
      movementMembers.length ? movementMembers : members,
    );
    return {
      groupId,
      factionId,
      memberIds: [...memberIds],
      movementMemberIds: movementMembers.map((member) => member.entityId),
      revision,
      activeOrder: { kind: 'hold' },
      ...(supportsEngagementStance(this.scenario.rulesetId)
        ? { engagementStance: DEFAULT_ENGAGEMENT_STANCE }
        : {}),
      centroid,
      offsets: movementMembers.length ? offsets : [],
      movementFrameFacingRadians: (movementMembers[0] ?? members[0]).facingRadians,
      movement: this.movementEnabled
        ? {
            ...(movementMembers.length
              ? { status: 'holding' as const }
              : { status: 'blocked' as const, reason: 'morale' as const }),
            changedTick: this.currentTick,
            ...(commandId === undefined ? {} : { commandId }),
          }
        : undefined,
      route: [],
    };
  }

  get tick(): Tick {
    return this.currentTick;
  }

  get battleFinished(): boolean {
    return (
      this.skirmishOutcome !== undefined && this.skirmishOutcome.current().status !== 'ongoing'
    );
  }

  submit(boundFactionId: string, value: unknown): CommandOutcome {
    return this.submitCommand(boundFactionId, value);
  }

  private submitCommand(boundFactionId: string, value: unknown, origin?: 'ai'): CommandOutcome {
    this.assertRunning();
    const authority = parseIdentifier(boundFactionId);
    const command = parseCommand(value);
    const canonicalCommand = canonicalJson(command);
    const key = cacheKey(
      authority,
      origin === 'ai' ? `ai\u0000${command.commandId}` : command.commandId,
    );
    const existing = this.submissions.get(key);
    if (existing !== undefined) {
      if (existing.canonicalCommand !== canonicalCommand) {
        const outcome = rejected(command.commandId, this.currentTick, 'id-conflict');
        this.recordTrace(authority, command, outcome, origin);
        return clone(outcome);
      }
      const traceIndex = this.recordTrace(authority, command, existing.outcome, origin);
      existing.traceIndexes.push(traceIndex);
      return clone(existing.outcome);
    }

    const outcome =
      !origin && this.aiCommanders.has(authority)
        ? rejected(command.commandId, this.currentTick, 'ai-controlled-faction')
        : this.validateCommand(authority, command);
    const entry: CachedSubmission = {
      boundFactionId: authority,
      canonicalCommand,
      command: clone(command),
      outcome,
      traceIndexes: [],
    };
    this.submissions.set(key, entry);
    entry.traceIndexes.push(this.recordTrace(authority, command, outcome, origin));

    if (outcome.status === 'accepted') {
      if (this.isCourierCommand(command)) this.reserveCourierOrder(entry);
      else if (this.isRemoteVoiceCommand(command)) this.reserveVoiceOrder(entry);
      else if (!isCancelDeliveryOrder(command.order) && !isWaypointEdit(command.order))
        this.cancelSuperseded(command);
      this.pending.push({
        cacheKey: key,
        executeTick: outcome.executeTick,
        sequence: outcome.sequence,
      });
    }
    return clone(outcome);
  }

  private isDeliverableOrder(order: CommandOrder): order is DeliverableOrder {
    return (
      isGroupOrder(order) ||
      (supportsCourierRegroup(this.scenario.rulesetId) && isRegroupOrder(order))
    );
  }

  private isRemoteVoiceCommand(command: Command): command is Command & { order: DeliverableOrder } {
    return (
      command.delivery === undefined &&
      this.isDeliverableOrder(command.order) &&
      this.recipientNeedsVoiceDelivery(command)
    );
  }

  private recipientNeedsVoiceDelivery({
    issuerFactionId,
    groupId,
  }: Pick<Command, 'issuerFactionId' | 'groupId'>): boolean {
    return (
      this.voiceOrders !== undefined &&
      groupId !== this.voiceOrders.commander(issuerFactionId)?.groupId &&
      groupId !== this.courierOrders?.courier(issuerFactionId)?.groupId
    );
  }

  private isCourierCommand(
    command: Command,
  ): command is Command & { order: DeliverableOrder; delivery: 'courier' } {
    return command.delivery === 'courier' && this.isDeliverableOrder(command.order);
  }

  private reserveCourierOrder(entry: CachedSubmission): void {
    const command = entry.command as Command & { order: DeliverableOrder; delivery: 'courier' };
    this.courierOrders!.reserve(command);
    this.courierOrderEntries.set(cacheKey(entry.boundFactionId, command.commandId), entry);
  }

  private reserveVoiceOrder(entry: CachedSubmission): void {
    const command = entry.command as Command & { order: DeliverableOrder };
    const replaced = this.voiceOrders!.reserve(command);
    if (replaced) {
      this.voiceOrders!.cancel(
        entry.boundFactionId,
        replaced,
        this.currentTick,
        'delivery-cancelled',
      );
      this.cancelVoiceOrderEntry(entry.boundFactionId, replaced, 'superseded');
    }
    this.voiceOrderEntries.set(cacheKey(entry.boundFactionId, command.commandId), entry);
  }

  private cancelVoiceOrderEntry(
    factionId: Identifier,
    commandId: Identifier,
    reason: Extract<CommandOutcome, { status: 'cancelled' }>['reason'],
  ): void {
    const key = cacheKey(factionId, commandId);
    const entry = this.voiceOrderEntries.get(key);
    if (!entry) return;
    this.voiceOrderEntries.delete(key);
    if (entry.outcome.status !== 'accepted') return;
    for (let index = this.pending.length - 1; index >= 0; index--)
      if (this.submissions.get(this.pending[index].cacheKey) === entry)
        this.pending.splice(index, 1);
    this.updateOutcome(entry, {
      schemaVersion: SCHEMA_VERSION,
      commandId,
      status: 'cancelled',
      acceptedTick: entry.outcome.acceptedTick,
      cancelledTick: this.currentTick,
      sequence: entry.outcome.sequence,
      reason,
    });
  }

  advanceTicks(count: number, stopAtBattleEnd = false): readonly CommandOutcome[] {
    this.assertRunning();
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
      if (stopAtBattleEnd && this.battleFinished) break;
      this.currentTick += 1;
      if (this.battleFinished) continue;
      if (this.environment) {
        this.environment.advance(this.currentTick);
        this.updateTerrainFooting();
      }
      if (this.fire) {
        this.fire.advance(this.currentTick, this.environment!.current);
        this.vehicles?.advanceDamage(this.currentTick, this.fire.current);
        const destroyed = this.structures?.advance(this.fire.current);
        if (destroyed?.length) this.removePhysicalStructures(destroyed);
        const ferryDamage = this.ferries?.advanceFireDamage(this.currentTick, this.fire.current);
        for (const vesselId of ferryDamage?.newlyDestroyedVesselIds ?? []) {
          this.ferryCargo?.cancelTransfer(vesselId);
          this.completeFerryCargoOrder(vesselId, terminalOutcomes, 'ferry-unavailable');
          this.completeFerryOrder(vesselId, terminalOutcomes, 'ferry-unavailable');
        }
        if (ferryDamage?.movementAuthorityChanged) this.reconcileMovementParticipants();
        this.updateFireSight();
      }
      if (this.scenario.waterTransport?.rescue) {
        const loss = this.ferries!.advanceRescueLoss(this.currentTick);
        for (const vesselId of loss.newlyDisabledVesselIds) {
          this.ferryCargo?.cancelTransfer(vesselId);
          this.completeFerryCargoOrder(vesselId, terminalOutcomes, 'ferry-unavailable');
          this.completeFerryOrder(vesselId, terminalOutcomes, 'ferry-unavailable');
        }
      }
      const { outcomes, ordersExecuted, targetSight } = this.executeCurrentTick();
      terminalOutcomes.push(...outcomes);
      if (ordersExecuted) this.refreshMoraleProjection();
      if (this.ferries) {
        const ferryProgress = this.ferries.advance(this.currentTick, {
          entities: this.entityById,
          group: (groupId) => {
            const group = this.groups.get(groupId);
            return group && this.ferryGroupInput(group);
          },
          cargoMassKilograms: (vesselId) => this.ferryCargo?.massForVessel(vesselId) ?? 0,
          cargoBlocksTransfer: (sweep, radiusMeters) =>
            this.ferryCargo?.blocksTransferSweep(sweep, radiusMeters) ?? false,
          cargoBlocksHull: (sweep, radiusMeters) =>
            this.ferryCargo?.blocksSweep(sweep, radiusMeters) ?? false,
        });
        if (ferryProgress.movementAuthorityChanged) {
          if (this.scenario.rulesetId === FERRY_CONTESTED_RULESET_ID)
            this.removeIncapacitatedMembers(
              this.entities
                .filter(
                  (entity) =>
                    entity.condition?.incapacitated &&
                    !this.ferries!.controlsEntity(entity.entityId),
                )
                .map((entity) => entity.entityId),
            );
          this.reconcileMovementParticipants();
        }
        for (const vesselId of ferryProgress.completedVesselIds)
          this.completeFerryOrder(vesselId, terminalOutcomes);
        for (const vesselId of ferryProgress.cancelledVesselIds)
          this.completeFerryOrder(vesselId, terminalOutcomes, 'ferry-unavailable');
        if (this.ferryCargo) {
          const cargoProgress = this.ferryCargo.advance(
            this.currentTick,
            this.entityById,
            (groupId) => {
              const group = this.groups.get(groupId);
              return group && this.ferryGroupInput(group);
            },
          );
          for (const vesselId of cargoProgress.completedVesselIds)
            this.completeFerryCargoOrder(vesselId, terminalOutcomes);
          for (const vesselId of cargoProgress.cancelledVesselIds)
            this.completeFerryCargoOrder(vesselId, terminalOutcomes, 'ferry-unavailable');
        }
      }
      let approachSight = targetSight;
      if (this.mounts?.size) {
        this.advanceMountTransitions(terminalOutcomes);
        if (this.changedMountRiders.size) approachSight = undefined;
        this.reconcileMovementParticipants();
      }
      if (this.harnesses?.size) {
        this.advanceHarnessTransitions(terminalOutcomes);
        if (this.changedMountRiders.size) approachSight = undefined;
        this.reconcileMovementParticipants();
      }
      if (this.topologyReplans.size) this.replanKnownTopology();
      this.advanceAttackWaypoints(approachSight);
      const startPositions =
        this.rangedCombat || this.scenario.rulesetId === FERRY_CONTESTED_RULESET_ID
          ? new Map(
              this.entities.map(({ entityId, positionMeters }) => [
                entityId,
                { ...positionMeters },
              ]),
            )
          : undefined;
      const horseStarts =
        (this.mounts || this.warDogs) && this.animals!.states.length
          ? new Map(
              this.animals!.states.map(({ entityId, positionMeters }) => [
                entityId,
                positionMeters,
              ]),
            )
          : undefined;
      if (this.rangedCombat) {
        const automatic = this.automaticCombatIntents();
        this.rangedCombat.prepareEquipment(
          this.currentTick,
          this.entities,
          this.shootingEntityIds(automatic),
          this.meleeRequestedIds(automatic),
        );
        if (supportsReactiveBowReplies(this.scenario.rulesetId)) this.rememberBowReplies(automatic);
      }
      if (this.walkableStructure) {
        this.advanceSurfaceMovement();
        if (
          supportsSurfaceWaypointGroup(this.scenario.rulesetId, 1) ||
          supportsSurfaceWaypointGroup(this.scenario.rulesetId, 2) ||
          this.scenario.rulesetId === RAISED_BRIDGE_RANK_WAYPOINTS_RULESET_ID
        )
          this.advanceMoveWaypoints();
        if (!this.rangedCombat) this.publishPerception();
      } else if (this.movementEnabled) {
        this.advanceMovement(ordersExecuted);
        this.advanceMoveWaypoints();
      }
      this.woundTrails?.capture(this.currentTick);
      if (startPositions)
        this.advancePerceivedBattle(startPositions, horseStarts, terminalOutcomes);
      else if (this.meleeCombat) this.advanceMelee();
      if (this.weaponPickupOrders.size) this.advanceWeaponPickups(terminalOutcomes);
      if (this.skirmishOutcome) this.advanceSkirmish(terminalOutcomes);
      this.advanceCommanderSuccession(terminalOutcomes);
      if (this.courierOrders) this.advanceCourierOrders(terminalOutcomes);
      if (this.voiceOrders) this.advanceVoiceOrders(terminalOutcomes);
    }
    return clone(terminalOutcomes);
  }

  private validateCommanderSuccessors(): void {
    if (!supportsCommanderSuccession(this.scenario.rulesetId)) return;
    const roster = this.scenario.commanderSuccessors!;
    const existing = [...this.scenario.commanders!, ...this.scenario.couriers!];
    const occupiedGroups = new Set(existing.map(({ groupId }) => groupId));
    const occupiedEntities = new Set(existing.map(({ entityId }) => entityId));
    for (const candidate of roster) {
      if (
        occupiedGroups.has(candidate.groupId) ||
        occupiedEntities.has(candidate.entityId) ||
        !this.commanderIsEligible(candidate)
      ) {
        invalidScenario('Each commander successor must be a distinct conscious owned singleton.');
      }
      occupiedGroups.add(candidate.groupId);
      occupiedEntities.add(candidate.entityId);
    }
    for (const factionId of this.factionIds) {
      if (roster.filter((candidate) => candidate.factionId === factionId).length > 4)
        invalidScenario('Each faction can author at most four commander successors.');
    }
  }

  private advanceCommanderSuccession(terminalOutcomes: CommandOutcome[]): void {
    if (!supportsCommanderSuccession(this.scenario.rulesetId) || this.battleFinished) return;
    for (const factionId of this.factionIds) {
      const current = this.voiceOrders!.commander(factionId);
      const oldEntity = current && this.entityById.get(current.entityId);
      if (current && oldEntity && !oldEntity.condition?.incapacitated) continue;
      const previousLoss = this.commanderSuccession.get(factionId);
      const lostCommanderEntityId = current?.entityId ?? previousLoss?.lostCommanderEntityId;
      if (!lostCommanderEntityId) continue;
      const successor = this.scenario.commanderSuccessors!.find(
        (candidate) => candidate.factionId === factionId && this.commanderIsEligible(candidate),
      );
      if (!current && !successor) continue;

      const voiceId = this.voiceOrders!.activeForFaction(factionId);
      if (voiceId) {
        this.voiceOrders!.cancel(factionId, voiceId, this.currentTick, 'commander-unavailable');
        this.completeVoiceOrder(factionId, voiceId, terminalOutcomes, 'commander-unavailable');
      }
      const courierId = this.courierOrders!.activeForFaction(factionId);
      if (courierId && !this.courierOrders!.reservation(factionId, courierId)?.delivery) {
        this.courierOrders!.cancel(factionId, courierId, this.currentTick, 'delivery-unavailable');
        this.completeCourierOrder(factionId, courierId, terminalOutcomes, 'commander-unavailable');
      }

      this.voiceOrders!.replaceCommander(factionId, successor);
      this.courierOrders!.replaceCommander(factionId, successor);
      this.commanderSuccession.set(factionId, {
        status: successor ? 'assigned' : 'vacant',
        lostCommanderEntityId,
        changedTick: this.currentTick,
      });
    }
  }

  private advanceCourierOrders(terminalOutcomes: CommandOutcome[]): void {
    if (this.battleFinished) {
      for (const factionId of this.factionIds) {
        const returning = this.courierOrders!.returning(factionId);
        if (returning) {
          this.courierOrders!.finishReturn(factionId, 'cancelled', this.currentTick);
          this.finishCourierMovement(factionId, returning.state);
        }
        const commandId = this.courierOrders!.activeForFaction(factionId);
        if (!commandId) continue;
        const delivery = this.courierOrders!.reservation(factionId, commandId)?.delivery;
        this.courierOrders!.cancel(factionId, commandId, this.currentTick, 'delivery-unavailable');
        this.completeCourierOrder(factionId, commandId, terminalOutcomes, 'battle-ended');
        if (delivery) this.finishCourierMovement(factionId, delivery);
      }
      return;
    }
    const events = this.courierOrders!.advance(
      this.currentTick,
      (reservation) => this.courierDeliveryRejection(reservation),
      (delivery) => this.courierReceiptIsClear(delivery),
      this.scenario.rulesetId !== COURIER_ORDERS_RULESET_ID
        ? (delivery, groupId) => this.replanCourierPursuit(delivery, groupId)
        : undefined,
      (delivery, groupId) => {
        const position = this.entityById.get(delivery.sourceReceiver!.entityId)!.positionMeters;
        this.installCourierRoute(this.groups.get(groupId)!, position, delivery.commandId);
        return clone(position);
      },
    );
    for (const event of events) {
      if (event.status === 'delivered') {
        const entry = this.courierOrderEntries.get(cacheKey(event.factionId, event.commandId))!;
        this.applyDeliveredOrder(entry);
        this.completeCourierOrder(event.factionId, event.commandId, terminalOutcomes);
      } else {
        this.completeCourierOrder(
          event.factionId,
          event.commandId,
          terminalOutcomes,
          event.reason!,
        );
      }
      this.startCourierReturn(event);
    }
    if (supportsCourierLifecycle(this.scenario.rulesetId)) {
      for (const factionId of this.factionIds) this.advanceCourierReturn(factionId);
    }
  }

  private startCourierReturn(event: CourierDeliveryEvent): void {
    const { factionId, delivery, handoffMeters } = event;
    if (!handoffMeters) {
      this.finishCourierMovement(factionId, delivery);
      return;
    }
    const commander = this.eligibleCourierCommander(factionId);
    const destination = commander?.positionMeters ?? handoffMeters;
    this.courierOrders!.startReturn(
      event,
      destination,
      commander ? 'commander' : 'handoff-point',
      this.currentTick,
      supportsCommanderSuccession(this.scenario.rulesetId) ? commander?.entityId : undefined,
    );
    if (this.courierRejection(factionId)) {
      this.courierOrders!.finishReturn(factionId, 'failed', this.currentTick);
      this.finishCourierMovement(factionId, delivery);
      return;
    }
    const group = this.groups.get(this.courierOrders!.courier(factionId)!.groupId)!;
    this.installCourierRoute(group, destination, delivery.commandId);
  }

  private eligibleCourierCommander(factionId: Identifier): LivingEntity | undefined {
    return this.voiceCommanderRejection(factionId)
      ? undefined
      : this.entityById.get(this.voiceOrders!.commander(factionId)!.entityId);
  }

  private advanceCourierReturn(factionId: Identifier): void {
    const assignment = this.courierOrders!.returning(factionId);
    if (!assignment) return;
    const { state, handoffMeters } = assignment;
    if (this.courierRejection(factionId)) {
      this.courierOrders!.finishReturn(factionId, 'failed', this.currentTick);
      this.finishCourierMovement(factionId, state);
      return;
    }
    const commander = this.eligibleCourierCommander(factionId);
    const destination = commander?.positionMeters ?? handoffMeters;
    const target = commander ? 'commander' : 'handoff-point';
    const targetCommanderEntityId = supportsCommanderSuccession(this.scenario.rulesetId)
      ? commander?.entityId
      : undefined;
    const targetChanged =
      state.target !== target || state.targetCommanderEntityId !== targetCommanderEntityId;
    const courier = this.entityById.get(state.courierEntityId)!;
    if (this.courierTransferPathIsClear(courier.positionMeters, destination)) {
      if (targetChanged)
        this.courierOrders!.updateReturnPlan(
          factionId,
          destination,
          target,
          targetCommanderEntityId,
        );
      this.courierOrders!.finishReturn(factionId, 'returned', this.currentTick);
      this.finishCourierMovement(factionId, state);
    } else if (this.currentTick >= state.deadlineTick) {
      this.courierOrders!.finishReturn(factionId, 'failed', this.currentTick);
      this.finishCourierMovement(factionId, state);
    } else if (
      this.currentTick > state.startTick &&
      (this.currentTick - state.startTick) % COURIER_PURSUIT_REPLAN_TICKS === 0
    ) {
      const group = this.groups.get(this.courierOrders!.courier(factionId)!.groupId)!;
      if (
        targetChanged ||
        this.courierDestinationShifted(group, state.destinationMeters, destination)
      ) {
        this.installCourierRoute(group, destination, state.commandId);
        this.courierOrders!.updateReturnPlan(
          factionId,
          destination,
          target,
          targetCommanderEntityId,
        );
      }
    }
  }

  private applyDeliveredOrder(entry: CachedSubmission): void {
    const group = this.groups.get(entry.command.groupId)!;
    const order = entry.command.order as DeliverableOrder;
    if (isRegroupOrder(order)) {
      this.executeRegroup(group, order, entry.command.commandId);
      this.refreshMoraleProjection();
    } else {
      group.activeOrder = clone(order);
      if (this.movementEnabled)
        this.installMovementOrder(group, group.activeOrder, entry.command.commandId);
    }
    if (this.structures || hasMoveStopPlan(order))
      this.markTrafficPlanningDirty(entry.boundFactionId);
  }

  private courierDeliveryRejection(
    reservation: NonNullable<ReturnType<CourierDeliverySystem['reservation']>>,
  ): CourierCancellationReason | undefined {
    const delivery = reservation.delivery;
    if (!delivery || reservation.courierGroupRevision === undefined) return 'delivery-unavailable';
    const courierGroup = this.groups.get(reservation.courier.groupId);
    const courier = this.entityById.get(delivery.courierEntityId);
    if (
      courierGroup?.revision !== reservation.courierGroupRevision ||
      courierGroup.memberIds.length !== 1 ||
      courierGroup.memberIds[0] !== delivery.courierEntityId ||
      !courier ||
      !canFollowOrders(courier)
    )
      return 'courier-unavailable';
    const recipient = this.groups.get(delivery.recipientGroupId);
    const receiver = this.entityById.get(delivery.receiverEntityId);
    if (
      recipient?.revision !== delivery.recipientGroupRevision ||
      !recipient.memberIds.includes(delivery.receiverEntityId) ||
      !receiver ||
      !canFollowOrders(receiver) ||
      !this.mergeReceiverStillReady(delivery.sourceReceiver)
    )
      return 'receiver-unavailable';
    return this.commandRejection(
      reservation.command.issuerFactionId,
      reservation.command,
      'delivery',
    )
      ? 'delivery-unavailable'
      : undefined;
  }

  private courierTransferIsClear(first: LivingEntity, second: LivingEntity): boolean {
    return this.courierTransferPathIsClear(first.positionMeters, second.positionMeters);
  }

  private courierTransferPathIsClear(first: PositionMeters, second: PositionMeters): boolean {
    const firstPoint = {
      ...first,
      y: first.y + COURIER_TRANSFER_HEIGHT_METERS,
    };
    const secondPoint = {
      ...second,
      y: second.y + COURIER_TRANSFER_HEIGHT_METERS,
    };
    return (
      Math.hypot(
        secondPoint.x - firstPoint.x,
        secondPoint.y - firstPoint.y,
        secondPoint.z - firstPoint.z,
      ) <=
        COURIER_TRANSFER_DISTANCE_METERS + 1e-9 &&
      !this.visibilityGeometry!.blocksVision(firstPoint, secondPoint)
    );
  }

  private courierReceiptIsClear(delivery: CourierOrderDelivery): boolean {
    return this.courierTransferIsClear(
      this.entityById.get(delivery.courierEntityId)!,
      this.entityById.get(this.courierNextReceiver(delivery))!,
    );
  }

  private courierNextReceiver(delivery: CourierOrderDelivery): Identifier {
    return delivery.targetAcknowledgedTick === undefined
      ? delivery.receiverEntityId
      : delivery.sourceReceiver!.entityId;
  }

  private replanCourierPursuit(
    delivery: CourierOrderDelivery,
    courierGroupId: Identifier,
  ): PositionMeters | undefined {
    const group = this.groups.get(courierGroupId)!;
    const position = this.entityById.get(this.courierNextReceiver(delivery))!.positionMeters;
    if (!this.courierDestinationShifted(group, delivery.rendezvousMeters, position))
      return undefined;
    this.installCourierRoute(group, position, delivery.commandId);
    return { ...position };
  }

  private courierDestinationShifted(
    group: GroupState,
    previous: GroundPointMeters,
    next: GroundPointMeters,
  ): boolean {
    const drift = Math.hypot(next.x - previous.x, next.z - previous.z);
    const needsNewRoute =
      group.movement?.status === 'arrived' ||
      (group.movement?.status === 'blocked' && group.movement.reason === 'no-route');
    // Let a small receiver movement recover a finished or unreachable route.
    return drift >= 1 || (needsNewRoute && drift >= 1e-6);
  }

  private installCourierRoute(
    group: GroupState,
    destination: { x: number; z: number },
    commandId: Identifier,
  ): void {
    group.activeOrder = { kind: 'move', destinationMeters: { x: destination.x, z: destination.z } };
    this.installMovementOrder(group, group.activeOrder, commandId);
  }

  private finishCourierMovement(
    factionId: Identifier,
    delivery: Pick<CourierOrderDelivery, 'courierEntityId' | 'commandId'>,
  ): void {
    const courier = this.courierOrders!.courier(factionId)!;
    const group = this.groups.get(courier.groupId);
    const entity = this.entityById.get(courier.entityId);
    if (
      group?.memberIds.length !== 1 ||
      group.memberIds[0] !== delivery.courierEntityId ||
      !entity ||
      (!supportsCourierLifecycle(this.scenario.rulesetId) && !canFollowOrders(entity))
    )
      return;
    group.activeOrder = { kind: 'hold' };
    this.installMovementOrder(group, group.activeOrder, delivery.commandId);
  }

  private advanceVoiceOrders(terminalOutcomes: CommandOutcome[]): void {
    if (this.battleFinished) {
      for (const factionId of this.factionIds) {
        const commandId = this.voiceOrders!.activeForFaction(factionId);
        if (!commandId) continue;
        this.voiceOrders!.cancel(factionId, commandId, this.currentTick, 'delivery-cancelled');
        this.completeVoiceOrder(factionId, commandId, terminalOutcomes, 'battle-ended');
      }
      return;
    }
    const events = this.voiceOrders!.advance(
      this.currentTick,
      (reservation) => this.voiceDeliveryRejection(reservation),
      (delivery) => this.voiceDeliveryIsIntelligible(delivery),
    );
    for (const event of events) {
      if (event.status === 'delivered') {
        const entry = this.voiceOrderEntries.get(cacheKey(event.factionId, event.commandId))!;
        this.applyDeliveredOrder(entry);
        this.completeVoiceOrder(event.factionId, event.commandId, terminalOutcomes);
      } else {
        this.completeVoiceOrder(event.factionId, event.commandId, terminalOutcomes, event.reason!);
      }
    }
  }

  private voiceDeliveryRejection(
    reservation: NonNullable<ReturnType<VoiceOrderDeliverySystem['reservation']>>,
  ): VoiceDeliveryCancellationReason | undefined {
    const commanderGroup = this.groups.get(reservation.commander.groupId);
    const commander = this.entityById.get(reservation.commander.entityId);
    if (
      reservation.commanderGroupRevision === undefined ||
      commanderGroup?.revision !== reservation.commanderGroupRevision ||
      commanderGroup.memberIds.length !== 1 ||
      commanderGroup.memberIds[0] !== reservation.commander.entityId ||
      !commander ||
      !canFollowOrders(commander)
    )
      return 'commander-unavailable';
    const delivery = reservation.delivery;
    if (!delivery) return undefined;
    const recipient = this.groups.get(delivery.recipientGroupId);
    const receiver = this.entityById.get(delivery.receiverEntityId);
    if (
      recipient?.revision !== delivery.recipientGroupRevision ||
      !recipient.memberIds.includes(delivery.receiverEntityId) ||
      !receiver ||
      !canFollowOrders(receiver) ||
      !this.mergeReceiverStillReady(delivery.sourceReceiver)
    )
      return 'receiver-unavailable';
    const rejection = this.commandRejection(
      reservation.command.issuerFactionId,
      reservation.command,
    );
    return rejection === undefined
      ? undefined
      : rejection === 'commander-unavailable'
        ? 'commander-unavailable'
        : rejection === 'receiver-unavailable'
          ? 'receiver-unavailable'
          : 'delivery-unavailable';
  }

  private voiceDeliveryIsIntelligible(delivery: VoiceOrderDelivery): boolean {
    const commander = this.entityById.get(delivery.commanderEntityId)!;
    return (
      this.voiceReceiverHears(commander, this.entityById.get(delivery.receiverEntityId)!) &&
      (!delivery.sourceReceiver ||
        this.voiceReceiverHears(commander, this.entityById.get(delivery.sourceReceiver.entityId)!))
    );
  }

  private voiceReceiverHears(commander: LivingEntity, receiver: LivingEntity): boolean {
    const mouth = {
      ...commander.positionMeters,
      y: commander.positionMeters.y + VOICE_ORDER_SAMPLE_HEIGHT_METERS,
    };
    const ear = {
      ...receiver.positionMeters,
      y: receiver.positionMeters.y + VOICE_ORDER_SAMPLE_HEIGHT_METERS,
    };
    const dx = ear.x - mouth.x;
    const dz = ear.z - mouth.z;
    const distance = Math.hypot(dx, dz);
    const rain = this.environment!.current.forcing.rainMillimetersPerHour;
    const rainFactor = 1 - 0.25 * Math.min(1, rain / 35);
    const range = VOICE_ORDER_MAXIMUM_RANGE_METERS * rainFactor;
    const bearing = normalizedTravelFacing(mouth, ear);
    const facingDifference = Math.abs(
      Math.atan2(
        Math.sin(bearing - commander.facingRadians),
        Math.cos(bearing - commander.facingRadians),
      ),
    );
    return (
      distance <= range + 1e-9 &&
      facingDifference <= VOICE_ORDER_FACING_HALF_ANGLE_RADIANS + 1e-9 &&
      !this.visibilityGeometry!.blocksVision(mouth, ear)
    );
  }

  private advanceSkirmish(terminalOutcomes: CommandOutcome[]): void {
    this.skirmishOutcome!.advance(this.currentTick, this.entities);
    if (this.battleFinished) {
      const ferryTransferPending = this.ferryOrders.size > 0 || this.ferryCargoOrders.size > 0;
      for (const id of this.mountOrders.keys()) {
        const pair = this.mounts!.get(id)!;
        if (pair.phase === 'mounting') this.mounts!.delete(id);
        else
          this.mounts!.set(id, {
            riderEntityId: id,
            horseEntityId: pair.horseEntityId,
            phase: 'mounted',
          });
        this.completeMountOrder(id, terminalOutcomes, 'battle-ended');
        this.changedMountRiders.add(id);
      }
      for (const id of this.harnessOrders.keys()) {
        const harness = this.harnesses!.get(id)!;
        if (harness.phase === 'harnessing') this.harnesses!.delete(id);
        else
          this.harnesses!.set(id, {
            driverEntityId: id,
            horseEntityId: harness.horseEntityId,
            vehicleId: harness.vehicleId,
            phase: 'harnessed',
          });
        this.completeHarnessOrder(id, terminalOutcomes, 'battle-ended');
      }
      for (const vesselId of this.ferryOrders.keys()) {
        this.ferries!.cancelTransfer(vesselId, this.ferryOrders.get(vesselId)!.command.groupId);
        this.completeFerryOrder(vesselId, terminalOutcomes, 'battle-ended');
      }
      for (const vesselId of this.ferryCargoOrders.keys()) {
        this.ferryCargo!.cancelTransfer(vesselId);
        this.completeFerryCargoOrder(vesselId, terminalOutcomes, 'battle-ended');
      }
      for (const pickup of this.weaponPickupOrders.values())
        this.completeWeaponPickup(pickup, terminalOutcomes, 'battle-ended');
      for (const pickup of this.shieldPickupOrders.values())
        this.completeShieldPickup(pickup, terminalOutcomes, 'battle-ended');
      if (this.changedMountRiders.size || this.harnesses?.size || ferryTransferPending) {
        this.reconcileMovementParticipants();
        this.publishPerception();
      }
      for (const pending of this.pending.splice(0)) {
        const entry = this.submissions.get(pending.cacheKey);
        if (entry?.outcome.status !== 'accepted') continue;
        const outcome: CommandOutcome = {
          schemaVersion: SCHEMA_VERSION,
          commandId: entry.command.commandId,
          status: 'cancelled',
          acceptedTick: entry.outcome.acceptedTick,
          cancelledTick: this.currentTick,
          sequence: entry.outcome.sequence,
          reason: 'battle-ended',
        };
        this.updateOutcome(entry, outcome);
        terminalOutcomes.push(outcome);
      }
      return;
    }
    if ((this.currentTick - 1) % AI_DECISION_INTERVAL_TICKS !== 0) return;
    for (const [factionId, controller] of this.aiCommanders) {
      // The synchronous AI reads this faction-filtered view before any orders are submitted.
      const observation = this.assembleObservation(factionId);
      const activeGroupIds = new Set(observation.ownGroups.map((group) => group.groupId));
      const feedback: CommandOutcome[] = [];
      for (const [groupId, commandId] of controller.lastCommandByGroup) {
        if (!activeGroupIds.has(groupId)) {
          controller.lastCommandByGroup.delete(groupId);
          continue;
        }
        const entry = this.submissions.get(cacheKey(factionId, `ai\u0000${commandId}`));
        if (entry) feedback.push(clone(entry.outcome));
      }
      const { navigation } = this.planningLayoutFor(factionId);
      const memoNavigation =
        this.terrain && navigation
          ? controller.routeMemo.beginDecision(navigation, this.groundWetness, this.currentTick)
          : undefined;
      const decision = decideAi(
        observation,
        controller.state,
        feedback,
        this.terrain && memoNavigation
          ? { model: this.terrain, navigation: memoNavigation }
          : undefined,
        this.scenario.rulesetId === COURIER_CPU_RULESET_ID
          ? this.scenario
              .commanderSuccessors!.filter((candidate) => candidate.factionId === factionId)
              .map(({ groupId }) => groupId)
          : undefined,
        this.scenario.skirmish?.aiDoctrine,
      );
      controller.routeMemo.completeDecision(decision.decisions.length > 0);
      controller.state = decision.state;
      for (const command of decision.commands) {
        this.submitCommand(factionId, command, 'ai');
        controller.lastCommandByGroup.set(command.groupId, command.commandId);
      }
      this.aiDecisions.push(...decision.decisions);
      if (this.aiDecisions.length > 128) this.aiDecisions.splice(0, this.aiDecisions.length - 128);
    }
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

  observe(
    factionId: string,
    includeMoveFrameFacing = false,
    includeMoveWaypointRefs = false,
    includeOwnBloodMarks = false,
    includeMoveDestinationOffsets = false,
  ): FactionObservation {
    return clone(
      this.assembleObservation(
        factionId,
        includeMoveFrameFacing,
        includeMoveWaypointRefs,
        includeOwnBloodMarks,
        includeMoveDestinationOffsets,
      ),
    );
  }

  /** Borrows session data until the caller detaches it or finishes reading it synchronously. */
  private assembleObservation(
    factionId: string,
    includeMoveFrameFacing = false,
    includeMoveWaypointRefs = false,
    includeOwnBloodMarks = false,
    includeMoveDestinationOffsets = false,
  ): FactionObservation {
    if (!this.factionIds.has(factionId)) {
      throw new ContractError('invalid-payload', [`Unknown faction ${JSON.stringify(factionId)}.`]);
    }
    const ownEntities = this.entities.filter((entity) => entity.factionId === factionId);
    if (this.scenario.rulesetId === MELEE_CADENCE_V2_RULESET_ID) {
      for (const [index, entity] of ownEntities.entries()) {
        const meleeState = this.meleeCombat!.ownObservedMeleeState(entity.meleeState);
        if (meleeState !== entity.meleeState) ownEntities[index] = { ...entity, meleeState };
      }
    }
    const rescue = this.scenario.waterTransport?.rescue;
    const reliefVessel = this.scenario.waterTransport?.vessels.find(
      (ferry) => ferry.vesselId === rescue?.reliefVesselId && ferry.factionId === factionId,
    );
    const contestedShuttle = this.scenario.waterTransport?.vessels.find(
      ({ vesselId }) => vesselId === rescue?.disabledVesselId,
    );
    const includesMoveDestinationOffsets =
      includeMoveDestinationOffsets &&
      this.movementEnabled &&
      !!this.terrain &&
      !this.walkableStructure;
    const rulesetIncludesMoveDestinationOffsets = supportsMoveDestinationOffsets(
      this.scenario.rulesetId,
    );
    const mountedFord = supportsMountedFordRuleset(this.scenario.rulesetId);
    const ownGroups: ObservedGroup[] = [...this.groups.values()]
      .filter((group) => group.factionId === factionId)
      .map((group) => {
        const move =
          includeMoveWaypointRefs &&
          this.waypointEditingAllowed(group, { issuerFactionId: factionId, groupId: group.groupId })
            ? unfinishedMove(group, this.currentTick + 1, this.waypointMovement(group))
            : undefined;
        const refs =
          move &&
          !move.style &&
          (move.destinationSurfaceId === undefined || group.waypointCommandId !== undefined)
            ? groupMoveRefs(group, move)
            : undefined;
        const attacks = refs?.flatMap((ref) => {
          const targetEntityId = this.attackWaypointTarget(group, ref);
          return targetEntityId ? [{ ref, targetEntityId }] : [];
        });
        const transfer =
          this.scenario.rulesetId === TOWER_COMPANIES_RECOVERY_RULESET_ID
            ? this.stairGroupTransfers.get(group)
            : undefined;
        return {
          groupId: group.groupId,
          revision: group.revision,
          memberIds: group.memberIds,
          activeOrder: group.activeOrder,
          ...(group.mountedAttackTargetId
            ? { mountedAttackTargetId: group.mountedAttackTargetId }
            : {}),
          ...(group.movement === undefined ? {} : { movement: this.observedGroupMovement(group)! }),
          ...(group.formation === undefined ? {} : { formation: group.formation }),
          ...(group.engagementStance === undefined
            ? {}
            : { engagementStance: group.engagementStance }),
          ...(group.combatFormation === undefined
            ? {}
            : { combatFormation: group.combatFormation }),
          ...(rulesetIncludesMoveDestinationOffsets ||
          (includesMoveDestinationOffsets &&
            !(mountedFord && this.mountedOnlyGroupMembers(group).length > 0))
            ? { moveDestinationOffsetsMeters: group.offsets }
            : {}),
          ...(transfer && transfer.sourceId !== transfer.destinationId
            ? {
                stairRecovery: {
                  sourceSupportId: transfer.sourceId,
                  available: this.canRecoverStagedStairTransfer(group, transfer),
                },
              }
            : {}),
          ...(includeMoveFrameFacing && this.movementEnabled && !this.walkableStructure
            ? {
                moveFrameFacingRadians:
                  group.formation?.facingRadians ?? group.movementFrameFacingRadians,
              }
            : {}),
          ...(refs ? { moveWaypointRefs: refs } : {}),
          ...(attacks?.length ? { attackWaypoints: attacks } : {}),
          ...(this.moraleProjection
            ? {
                movementMemberIds: this.mounts
                  ? [...group.movementMemberIds, ...this.mountedGroupMembers(group)]
                  : group.movementMemberIds,
                cohesion: this.moraleProjection.cohesionByGroup.get(group.groupId) ?? 0,
                ...(this.moraleProjection.leaderByGroup.has(group.groupId)
                  ? { leaderEntityId: this.moraleProjection.leaderByGroup.get(group.groupId)! }
                  : {}),
              }
            : {}),
        };
      });
    const courierReturn = this.courierOrders?.returnObservation(factionId);
    const commander = this.voiceOrders?.commander(factionId);
    const commanderSuccession = this.commanderSuccession.get(factionId);
    const enemyContacts =
      this.perceptionMemory && this.perceptionFrame
        ? this.perceptionMemory.observeShared(factionId, this.perceptionFrame)
        : this.legacyEnemyContacts(factionId);
    return {
      schemaVersion: SCHEMA_VERSION,
      battleId: this.battleId,
      scenarioId: this.scenario.scenarioId,
      ...(this.perceptionFrame || supportsTargetedChargeSkirmishRuleset(this.scenario.rulesetId)
        ? { rulesetId: this.scenario.rulesetId }
        : {}),
      factionId,
      tick: this.currentTick,
      tickHz: TICK_HZ,
      ownEntities,
      ownGroups,
      ...(includesMoveDestinationOffsets ? { includesMoveDestinationOffsets: true as const } : {}),
      ...(this.voiceOrders
        ? {
            ...(commander ? { commander } : {}),
            ...(commanderSuccession ? { commanderSuccession: clone(commanderSuccession) } : {}),
            orderDeliveries: this.voiceOrders.deliveries(factionId),
          }
        : {}),
      ...(this.courierOrders
        ? {
            courier: this.courierOrders.courier(factionId)!,
            courierDeliveries: this.courierOrders.deliveries(factionId),
            ...(courierReturn ? { courierReturn } : {}),
          }
        : {}),
      ...(this.dynamicGroupsEnabled
        ? {
            groupCreationPrefix: this.groupCreationPrefix(factionId),
          }
        : {}),
      enemyContacts,
      ...(this.scenario.rulesetId === ARCHER_DISTRIBUTION_RULESET_ID ||
      this.scenario.rulesetId === BOW_COMMITMENT_RULESET_ID
        ? {
            archerFocus: this.rangedCombat!.observeFocus(
              ownEntities,
              new Set(
                enemyContacts
                  .filter(({ visibility }) => visibility === 'visible')
                  .map(({ entityId }) => entityId),
              ),
            ).filter(
              ({ archerId, targetId }) =>
                this.scenario.rulesetId !== BOW_COMMITMENT_RULESET_ID ||
                this.perceptionFrame?.canSeeEntity(archerId, targetId) === true,
            ),
          }
        : {}),
      ...(this.animalContacts
        ? { animalContacts: this.animalContacts.contactsForFaction(factionId) }
        : {}),
      ...(this.groundPackContacts
        ? { groundPackContacts: this.groundPackContacts.contactsForFaction(factionId) }
        : {}),
      ...(this.acoustics ? { heardSounds: [...this.acoustics.soundsForFaction(factionId)] } : {}),
      ...(this.mounts ? { mounts: this.observedMounts(factionId) } : {}),
      ...(this.vehicleContacts
        ? { vehicleContacts: this.vehicleContacts.contactsForFaction(factionId) }
        : {}),
      ...(this.ferries
        ? {
            ferryLandings: this.ferries.publicLandings,
            ferryCorridors: this.ferries.publicCorridors,
            ferryContacts: this.ferryContacts!.contactsForFaction(factionId),
          }
        : {}),
      ...(rescue && reliefVessel
        ? {
            ferryRescue: {
              disabledVesselId: rescue.disabledVesselId,
              reliefVesselId: rescue.reliefVesselId,
              reliefLandingId: reliefVessel.landingId,
              stationMeters: rescue.stationMeters,
              reliefPositionMeters: rescue.reliefPositionMeters,
              facingRadians: rescue.facingRadians,
              ...(rescue.approachWaypointsMeters
                ? { approachWaypointsMeters: rescue.approachWaypointsMeters }
                : {}),
            },
          }
        : {}),
      ...(this.scenario.ferryContested && contestedShuttle?.factionId === factionId
        ? { ferryContested: clone(this.scenario.ferryContested) }
        : {}),
      ...(this.ferryCargo
        ? {
            ferryCargoContacts: this.ferryCargoContacts!.contactsForFaction(factionId),
          }
        : {}),
      ...(this.harnesses ? { harnesses: this.observedHarnesses(factionId) } : {}),
      ...(this.warDogs
        ? {
            warDogs: [
              ...this.warDogs.observations(factionId, this.entityById, this.animals!.states),
            ],
          }
        : {}),
      ...(this.skirmishOutcome ? { battleOutcome: this.skirmishOutcome.current() } : {}),
      ...(this.infantryCharges
        ? { infantryCharges: this.infantryCharges.observe(factionId, this.currentTick) }
        : {}),
      ...(this.meleeCombat
        ? {
            meleeEvents: this.observationProjection
              ? this.observationProjection.observeMelee(factionId)
              : this.scenario.contactPolicy === 'all-visible-sandbox'
                ? [...this.meleeCombat.recentEvents()]
                : [],
          }
        : {}),
      ...(this.projectiles
        ? {
            projectiles: this.observationProjection
              ? this.observationProjection.observeProjectiles(factionId)
              : this.scenario.contactPolicy === 'all-visible-sandbox'
                ? this.projectiles.observe()
                : [],
            rangedEvents: this.observationProjection
              ? this.observationProjection.observeRanged(factionId)
              : this.scenario.contactPolicy === 'all-visible-sandbox'
                ? [...this.projectiles.recentEvents()]
                : [],
          }
        : {}),
      ...(this.movementEnabled
        ? {
            arenaBoundsMeters: clone(this.scenario.arenaBoundsMeters),
            obstacles: clone([...this.layoutFor(factionId).obstacles]),
            ...(this.terrain ? { terrain: this.scenario.terrain! } : {}),
            ...(this.walkableStructure
              ? {
                  walkableStructure: clone(this.scenario.walkableStructure!),
                  ownSurfaceAssignments: ownEntities.flatMap(({ entityId }) => {
                    const assignment = this.surfaceAssignments!.get(entityId);
                    return assignment ? [clone(assignment)] : [];
                  }),
                }
              : {}),
          }
        : {}),
      ...(this.environment ? { environment: this.environment.current } : {}),
      ...(includeOwnBloodMarks
        ? { ownBloodMarks: this.woundTrails?.marksFor(factionId) ?? [] }
        : {}),
      ...(this.criticalFatalities
        ? {
            ownFatalities: ownEntities.flatMap(({ entityId }) => {
              const fatality = this.criticalFatalities!.get(entityId);
              return fatality ? [fatality] : [];
            }),
          }
        : {}),
      ...(this.woundResponses
        ? {
            ownWoundResponses: ownEntities.flatMap(({ entityId }) => {
              const response = this.woundResponses!.get(entityId);
              return response ? [{ ...response }] : [];
            }),
          }
        : {}),
      ...(this.shieldPossession
        ? {
            groundShields: this.shieldPossession
              .dropped()
              .filter(({ positionMeters }) =>
                this.perceptionFrame?.factionSeesPoint(factionId, {
                  ...positionMeters,
                  y: positionMeters.y + 0.18,
                }),
              )
              .map((shield) => clone(shield)),
          }
        : {}),
      ...(this.weaponPossession
        ? {
            groundWeapons: this.weaponPossession
              .dropped()
              .filter(({ positionMeters }) =>
                this.perceptionFrame?.factionSeesPoint(factionId, {
                  ...positionMeters,
                  y: positionMeters.y + 0.18,
                }),
              )
              .map((weapon) => clone(weapon)),
          }
        : {}),
      ...(supportsWeaponPickup(this.scenario.rulesetId)
        ? {
            weaponPickups: [...this.weaponPickupOrders.values()]
              .filter(({ entry }) => entry.boundFactionId === factionId)
              .map(({ view }) => clone(view)),
          }
        : {}),
      ...(supportsShieldPickup(this.scenario.rulesetId)
        ? {
            shieldPickups: [...this.shieldPickupOrders.values()]
              .filter(({ entry }) => entry.boundFactionId === factionId)
              .map(({ view }) => clone(view)),
          }
        : {}),
      ...(this.fireProjection ? { fireEffects: [...this.fireProjection.observe(factionId)] } : {}),
      ...(this.structureProjection
        ? { structures: clone([...this.structureProjection.observe(factionId)]) }
        : {}),
    };
  }

  private legacyEnemyContacts(factionId: string): EnemyContact[] {
    return this.scenario.contactPolicy === 'all-visible-sandbox'
      ? this.entities
          .filter((entity) => entity.factionId !== factionId)
          .map((entity) => ({
            entityId: entity.entityId,
            observedTick: this.currentTick,
            visibility: 'visible' as const,
            positionMeters: clone(entity.positionMeters),
            ...(this.movementEnabled ? { facingRadians: entity.facingRadians } : {}),
            ...(this.characterConditionEnabled && entity.equipment
              ? { equipment: clone(entity.equipment) }
              : {}),
            ...(this.meleeCombat && entity.meleeState
              ? { meleeState: clone(entity.meleeState) }
              : {}),
            ...(this.shieldwallEnabled ? { shieldBraced: entity.shieldBraced } : {}),
            ...(this.moraleSystem && entity.moraleState
              ? { moraleStatus: entity.moraleState.status }
              : {}),
            ...(this.rangedEnabled && entity.weaponState
              ? { weaponState: clone(entity.weaponState) }
              : {}),
            ...(this.rangedEnabled && entity.rangedState
              ? { rangedState: clone(entity.rangedState) }
              : {}),
          }))
      : [];
  }

  exportTrace(): ReplayTrace {
    return clone({
      schemaVersion: SCHEMA_VERSION,
      battleId: this.battleId,
      build: sessionBuildForRuleset(this.scenario.rulesetId)!,
      rulesetId: this.scenario.rulesetId,
      seed: this.scenario.seed,
      initialScenario: this.scenario,
      commands: this.traceCommands,
      finalTick: this.currentTick,
      ...(this.animals ? { finalAnimals: [...this.animals.states] } : {}),
      ...(this.packDelivery ? { finalPackDelivery: this.packDelivery.current } : {}),
      ...(this.mounts ? { finalMounts: [...this.mounts.values()] } : {}),
      ...(this.vehicles ? { finalVehicles: [...this.vehicles.states] } : {}),
      ...(this.ferries ? { finalFerries: [...this.ferries.states] } : {}),
      ...(this.ferryCargo ? { finalFerryCargo: this.ferryCargo.current } : {}),
      ...(this.harnesses ? { finalHarnesses: [...this.harnesses.values()] } : {}),
      ...(this.warDogs ? { finalWarDogs: [...this.warDogs.states] } : {}),
      ...(this.skirmishOutcome ? { aiDecisions: this.aiDecisions } : {}),
      ...(this.movementEnabled
        ? {
            finalObservations: this.scenario.factionIds.map((factionId) => this.observe(factionId)),
          }
        : {}),
    });
  }

  private validateCommand(boundFactionId: string, command: Command): CommandOutcome {
    if (this.battleFinished) return rejected(command.commandId, this.currentTick, 'battle-ended');
    const reason = this.commandRejection(boundFactionId, command, 'submission');
    if (reason) return rejected(command.commandId, this.currentTick, reason);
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

  private commandRejection(
    boundFactionId: Identifier,
    command: Command,
    phase: 'submission' | 'execution' | 'delivery' = 'execution',
    chargeAtExecution?: MoveOrder | null,
    targetSight?: VisualFrame,
  ): RejectionCode | undefined {
    if (!this.factionIds.has(boundFactionId)) return 'unknown-faction';
    if (command.battleId !== this.battleId) return 'wrong-battle';
    if (command.issuerFactionId !== boundFactionId) return 'issuer-mismatch';
    const group = this.groups.get(command.groupId);
    if (group === undefined || group.factionId !== boundFactionId) {
      return 'recipient-unavailable';
    }
    if (group.revision !== command.groupRevision) return 'stale-group';
    const order = command.order;
    if (order.kind === 'attack') {
      if (
        !supportsMountedAttack(this.scenario.rulesetId) ||
        command.delivery !== undefined ||
        !this.mountedAttackRider(group)
      )
        return 'unsupported-order';
      const sight =
        phase === 'submission' ? this.perceptionFrame : (targetSight ?? this.makePerceptionFrame());
      return sight && this.visibleMountedAttackContact(boundFactionId, order.targetEntityId, sight)
        ? undefined
        : 'target-unavailable';
    }
    const surfaceWaypoints = this.supportsSurfaceWaypoints(group);
    if (
      order.kind === 'move' &&
      hasMoveStopPlan(order) &&
      (!this.movementEnabled ||
        order.style ||
        group.memberIds.some((id) => this.mounts?.has(id) || this.harnesses?.has(id)) ||
        (surfaceWaypoints
          ? order.destinationSurfaceId === undefined ||
            order.destinationFacingRadians !== undefined ||
            !order.remainingWaypointsMeters?.every(isSurfaceWaypoint)
          : this.walkableStructure ||
            order.destinationSurfaceId !== undefined ||
            order.remainingWaypointsMeters?.some(({ surfaceId }) => surfaceId !== undefined)))
    )
      return 'unsupported-order';
    if (order.kind === 'drop-weapon') {
      if (!this.weaponPossession || command.delivery !== undefined) return 'unsupported-order';
      const warrior = this.entityById.get(order.entityId);
      return warrior &&
        group.memberIds.includes(order.entityId) &&
        canFollowOrders(warrior) &&
        !this.shieldPickupOrders.has(order.entityId) &&
        this.weaponPossession.carries(order.entityId)
        ? undefined
        : 'weapon-unavailable';
    }
    if (order.kind === 'pick-up-weapon') {
      if (!supportsWeaponPickup(this.scenario.rulesetId) || command.delivery !== undefined)
        return 'unsupported-order';
      const warrior = this.entityById.get(order.entityId);
      return warrior &&
        group.memberIds.includes(order.entityId) &&
        !this.weaponPickupOrders.has(order.entityId) &&
        this.canPickUpWeapon(warrior, order.weaponId)
        ? undefined
        : 'weapon-unavailable';
    }
    if (order.kind === 'pick-up-shield') {
      if (!supportsShieldPickup(this.scenario.rulesetId) || command.delivery !== undefined)
        return 'unsupported-order';
      const warrior = this.entityById.get(order.entityId);
      const sight = phase === 'submission' ? this.perceptionFrame : targetSight;
      return warrior &&
        group.memberIds.includes(order.entityId) &&
        !this.shieldPickupOrders.has(order.entityId) &&
        this.canPickUpShield(warrior, order.shieldId, sight)
        ? undefined
        : 'shield-unavailable';
    }
    if (order.kind === 'set-engagement-stance') {
      return supportsEngagementStance(this.scenario.rulesetId) && command.delivery === undefined
        ? undefined
        : 'unsupported-order';
    }
    if (
      this.packDelivery &&
      (group.memberIds.includes(this.packDelivery.definition.handlerId) ||
        (order.kind === 'merge' &&
          this.groups
            .get(order.sourceGroupId)
            ?.memberIds.includes(this.packDelivery.definition.handlerId)))
    )
      return 'recipient-unavailable';
    const reliefGroupId = this.scenario.ferryContested?.reliefGroupId;
    if (
      reliefGroupId &&
      isRegroupOrder(order) &&
      (group.groupId === reliefGroupId ||
        (order.kind === 'merge' && order.sourceGroupId === reliefGroupId))
    )
      return 'unsupported-order';
    if (this.walkableStructure) {
      const supportIds = new Set(
        group.memberIds.map((id) => this.surfaceAssignments!.get(id)!.supportId),
      );
      const [supportId] = supportIds;
      const surfaceCombatOrder =
        supportsOverlapCombatRuleset(this.scenario.rulesetId) &&
        (order.kind === 'engage' ||
          order.kind === 'shoot' ||
          (order.kind === 'rally' && supportsTowerCompaniesRuleset(this.scenario.rulesetId))) &&
        supportIds.size === 1 &&
        !this.walkableStructure.connection(supportId);
      const surfaceWaypointEdit =
        surfaceWaypoints && (order.kind === 'queue-waypoint' || order.kind === 'remove-waypoint');
      if (
        order.kind !== 'move' &&
        order.kind !== 'hold' &&
        !surfaceCombatOrder &&
        !surfaceWaypointEdit
      )
        return 'unsupported-order';
      if (
        order.kind === 'move' &&
        !group.memberIds.every((id) => canFollowOrders(this.entityById.get(id)!))
      )
        return 'recipient-unavailable';
    } else if (order.kind === 'move' && order.destinationSurfaceId !== undefined) {
      return 'unsupported-order';
    }
    const courier = this.courierOrders?.courier(boundFactionId);
    const courierReturning = this.courierOrders?.returning(boundFactionId) !== undefined;
    if (command.delivery !== undefined && !this.courierOrders) return 'unsupported-order';
    if (
      courier?.groupId === group.groupId &&
      (courierReturning || this.courierOrders!.activeForFaction(boundFactionId) !== undefined) &&
      !this.isCourierCommand(command)
    )
      return 'courier-busy';
    if (order.kind === 'set-combat-formation' || order.kind === 'set-engagement-mode') {
      return command.delivery === undefined &&
        this.canSetCombatFormation(group) &&
        (order.kind !== 'set-engagement-mode' || supportsEngagementModes(this.scenario.rulesetId))
        ? undefined
        : 'unsupported-order';
    }
    if (isCancelDeliveryOrder(order)) {
      if (!this.voiceOrders) return 'unsupported-order';
      const commander = this.voiceOrders.commander(boundFactionId);
      if (commander?.groupId !== group.groupId) return 'commander-unavailable';
      if (
        !this.voiceOrders.reservation(boundFactionId, order.targetCommandId) &&
        !this.recallableCourierOrder(boundFactionId, order.targetCommandId)
      )
        return 'delivery-unavailable';
      return this.voiceCommanderRejection(boundFactionId);
    }
    if (
      isRegroupOrder(order) &&
      (this.scenario.rulesetId === VOICE_ORDERS_RULESET_ID ||
        supportsCourierRuleset(this.scenario.rulesetId))
    ) {
      if (!supportsCourierRegroup(this.scenario.rulesetId)) return 'unsupported-order';
      const commanderGroupId = this.voiceOrders!.commander(boundFactionId)?.groupId;
      const isServiceGroup = (groupId: Identifier) =>
        groupId === commanderGroupId ||
        groupId === courier!.groupId ||
        this.scenario.commanderSuccessors?.some(
          (candidate) => candidate.factionId === boundFactionId && candidate.groupId === groupId,
        );
      if (
        isServiceGroup(group.groupId) ||
        (order.kind === 'merge' && isServiceGroup(order.sourceGroupId))
      )
        return 'unsupported-order';
      const rejection = this.regroupRejection(group, order);
      if (rejection) return rejection;
      if (order.kind === 'merge' && !this.bindMergeReceiver(order)) return 'receiver-unavailable';
    }
    if (this.isCourierCommand(command) && phase !== 'delivery') {
      const commander = this.voiceOrders!.commander(boundFactionId);
      if (group.groupId === commander?.groupId || group.groupId === courier!.groupId)
        return 'unsupported-order';
      const commanderReason = this.voiceCommanderRejection(boundFactionId);
      if (commanderReason) return commanderReason;
      const courierReason = this.courierRejection(boundFactionId);
      if (courierReason) return courierReason;
      if (!this.voiceReceiver(group)) return 'receiver-unavailable';
      if (courierReturning) return 'courier-busy';
      if (this.voiceOrders!.activeForFaction(boundFactionId) !== undefined) return 'commander-busy';
      const activeCourier = this.courierOrders!.activeForFaction(boundFactionId);
      if (activeCourier !== undefined && activeCourier !== command.commandId) return 'courier-busy';
      if (this.pendingTargetsGroup(courier!.groupId)) return 'courier-busy';
    }
    if (this.isRemoteVoiceCommand(command)) {
      if (this.courierOrders?.activeForFaction(boundFactionId) !== undefined) return 'courier-busy';
      const commanderReason = this.voiceCommanderRejection(boundFactionId);
      if (commanderReason) return commanderReason;
      if (!this.voiceReceiver(group)) return 'receiver-unavailable';
      if (this.voiceOrders!.availability(boundFactionId, group.groupId) === 'busy')
        return 'commander-busy';
    }
    if (isFerryCargoOrder(order)) {
      if (!this.ferryCargo) return 'unsupported-order';
      if (
        this.scenario.ferryContested &&
        group.groupId !== this.scenario.ferryContested.shuttleGroupId
      )
        return 'ferry-unavailable';
      if (this.ferryOrders.has(order.vesselId)) return 'ferry-unavailable';
      if (
        !this.ferryCargo.commandAvailable(
          order.kind === 'load-ferry-cargo' ? 'load' : 'unload',
          order.vesselId,
          order.cargoId,
          this.ferryGroupInput(group),
          this.entityById,
        )
      )
        return 'ferry-unavailable';
      return undefined;
    }
    if (isFerryOrder(order)) {
      if (!this.ferries) return 'unsupported-order';
      if (this.scenario.ferryContested) {
        const { shuttleGroupId, reliefGroupId } = this.scenario.ferryContested;
        const rescue = this.scenario.waterTransport!.rescue!;
        const allowed =
          order.kind === 'approach-ferry-rescue' || order.kind === 'return-ferry-rescue'
            ? group.groupId === reliefGroupId && order.vesselId === rescue.reliefVesselId
            : order.kind === 'transfer-ferry-rescue'
              ? group.groupId === shuttleGroupId &&
                order.vesselId === rescue.disabledVesselId &&
                order.reliefVesselId === rescue.reliefVesselId
              : order.vesselId === rescue.disabledVesselId
                ? group.groupId === shuttleGroupId
                : order.vesselId === rescue.reliefVesselId &&
                  (order.kind === 'disembark-ferry' || order.kind === 'cancel-ferry'
                    ? group.groupId === shuttleGroupId || group.groupId === reliefGroupId
                    : group.groupId === reliefGroupId);
        if (!allowed) return 'ferry-unavailable';
      }
      if (this.scenario.waterTransport?.rescue) {
        const active = this.ferryOrders.get(order.vesselId);
        if (active && (order.kind !== 'cancel-ferry' || active.command.groupId !== group.groupId))
          return 'ferry-unavailable';
      }
      const rescueTarget =
        order.kind === 'transfer-ferry-rescue' ? order.reliefVesselId : undefined;
      if (rescueTarget && this.ferryCargo?.controlsVessel(rescueTarget)) return 'ferry-unavailable';
      if (this.ferryCargo?.controlsVessel(order.vesselId)) {
        if (order.kind === 'cancel-ferry' && this.ferryCargo.controlsGroup(group.groupId))
          return undefined;
        return 'ferry-unavailable';
      }
      const input = this.ferryGroupInput(group);
      if (
        (order.kind === 'board-ferry' &&
          group.memberIds.some((id) => !this.canMoveOnFoot(this.entityById.get(id)!))) ||
        !this.ferries.commandAvailable(
          order.kind,
          order.vesselId,
          input,
          order.kind === 'cross-ferry' ? order.landingId : undefined,
          this.entityById,
          this.ferryCargo?.massForVessel(rescueTarget ?? order.vesselId) ?? 0,
          (sweep, radiusMeters) =>
            this.ferryCargo?.blocksTransferSweep(sweep, radiusMeters) ?? false,
          rescueTarget,
        )
      )
        return 'ferry-unavailable';
      return undefined;
    }
    if (this.ferries?.controlsGroup(group.groupId) || this.ferryCargo?.controlsGroup(group.groupId))
      return 'ferry-unavailable';
    if (isWaypointEdit(order)) {
      if (command.delivery !== undefined || !this.waypointEditingAllowed(group, command))
        return 'unsupported-order';
      if (
        order.kind === 'queue-waypoint' &&
        (surfaceWaypoints
          ? !isSurfaceWaypoint(order.waypoint)
          : order.waypoint.surfaceId !== undefined)
      )
        return 'unsupported-order';
      return this.waypointEditRejection(group, order, phase === 'submission', targetSight);
    }
    if (isMountOrder(order)) {
      if (!this.mounts) return 'unsupported-order';
      if (!group.memberIds.includes(order.riderEntityId)) return 'invalid-membership';
      if (!this.mountOrderIsAvailable(group.factionId, order)) return 'mount-unavailable';
      return undefined;
    }
    if (isHarnessOrder(order)) {
      if (!this.harnesses) return 'unsupported-order';
      if (!group.memberIds.includes(order.driverEntityId)) return 'invalid-membership';
      if (!this.harnessOrderIsAvailable(group.factionId, order)) return 'harness-unavailable';
      return undefined;
    }
    if (isDogOrder(order)) {
      if (!this.warDogs) return 'unsupported-order';
      if (!group.memberIds.includes(order.handlerEntityId)) return 'invalid-membership';
      if (
        !this.warDogs.commandAvailable(
          order.handlerEntityId,
          order.dogEntityId,
          this.entityById,
          this.animals!.states,
        )
      )
        return 'war-dog-unavailable';
      return undefined;
    }
    if (command.order.kind === 'rally' && !this.moraleSystem) return 'unsupported-order';
    if (
      command.order.kind === 'shoot' &&
      (!this.rangedEnabled ||
        !group.memberIds.some(
          (id) =>
            !this.mounts?.has(id) &&
            !this.harnesses?.has(id) &&
            this.entityById.get(id)?.equipment?.ranged,
        ))
    )
      return 'unsupported-order';
    if (order.kind === 'form' && usesExplicitFormationRanks(order.formation)) {
      if (!this.formationOrdersEnabled) return 'unsupported-order';
      if (!validFormationRanks(order.formation, group.memberIds.length)) return 'invalid-formation';
      if (
        this.walkableStructure ||
        group.memberIds.some((id) => this.mounts?.has(id) || this.harnesses?.has(id))
      )
        return 'unsupported-order';
    }
    if (
      !this.shieldwallEnabled &&
      (order.kind === 'charge' ||
        (order.kind === 'move' && order.style) ||
        (order.kind === 'form' && order.formation.stance))
    )
      return 'unsupported-order';
    if (order.kind === 'move' || order.kind === 'charge') {
      if (this.walkableStructure) {
        if (order.kind !== 'move' || order.destinationSurfaceId === undefined)
          return 'unsupported-order';
        return this.surfaceMoveRejection(group, order);
      }
      if (order.kind === 'charge' || order.style === 'charge') {
        const eligible = supportsTargetedChargeSkirmishRuleset(this.scenario.rulesetId)
          ? order.kind === 'charge' &&
            group.movementMemberIds.length > 0 &&
            group.movementMemberIds.every(
              (id) =>
                this.canJoinSkirmishCharge(this.entityById.get(id)!) &&
                !this.infantryCharges?.hasActiveAttempt(id, this.currentTick),
            )
          : this.infantryCharges
            ? group.movementMemberIds.length > 0 &&
              group.movementMemberIds.every((id) => this.entityById.get(id)!.speciesId === 'human')
            : this.mounts && this.mountedOnlyGroupMembers(group).length === group.memberIds.length;
        if (!eligible) return 'unsupported-order';
      }
      if (
        order.kind === 'charge' &&
        (command.delivery !== undefined || this.recipientNeedsVoiceDelivery(command))
      )
        return 'unsupported-order';
      const move =
        order.kind === 'move'
          ? order
          : chargeAtExecution === undefined
            ? this.targetedChargeMove(boundFactionId, order.targetEntityId)
            : chargeAtExecution;
      if (!move) return 'target-unavailable';
      if (supportsMountedFordRuleset(this.scenario.rulesetId)) {
        const mounted = this.mountedOnlyGroupMembers(group);
        if (mounted.length > 0 && group.movementMemberIds.length > 0)
          return moveDestinationRejection(
            move.destinationMeters,
            [],
            this.scenario.arenaBoundsMeters,
          );
        if (mounted.length > 0)
          return this.mountedFordDestinationRejection(group, move.destinationMeters);
      }
      const rejection = this.ordinaryMoveDestinationRejection(
        move.destinationMeters,
        group.offsets,
      );
      if (rejection) return rejection;
      return this.moveSuffixRejection(
        group,
        move.remainingWaypointsMeters ?? [],
        move.destinationFacingRadians,
      );
    }
    if (command.order.kind === 'engage' && !this.meleeCombat) return 'unsupported-order';
    if (command.order.kind === 'reorient' && this.scenario.rulesetId !== REORIENTATION_RULESET_ID)
      return 'unsupported-order';
    if (command.order.kind === 'form') {
      if (!this.formationOrdersEnabled) return 'unsupported-order';
      if (command.order.formation.filesPerRank > group.memberIds.length) return 'invalid-formation';
      if (command.order.formation.stance === 'shieldwall' && this.mountedGroupMembers(group).length)
        return 'unsupported-order';
    }
    if (isRegroupOrder(command.order)) return this.regroupRejection(group, command.order);
  }

  private supportsSurfaceWaypoints(group: GroupState): boolean {
    return supportsSurfaceWaypointGroup(this.scenario.rulesetId, group.memberIds.length);
  }

  private supportsCompanyWaypoints(group: GroupState): boolean {
    return supportsBridgeCompanyWaypointGroup(this.scenario.rulesetId, group.memberIds.length);
  }

  private canEditMountedWaypoints(group: GroupState): boolean {
    return (
      supportsMountedPassageWaypoints(this.scenario.rulesetId) &&
      group.memberIds.length === 1 &&
      this.mounts?.get(group.memberIds[0])?.phase === 'mounted' &&
      canFollowOrders(this.entityById.get(group.memberIds[0])!)
    );
  }

  private waypointMovement(group: GroupState): GroupMovementState | undefined {
    if (!this.canEditMountedWaypoints(group)) return group.movement;
    const progress = this.mountedProgress.get(group);
    // An order installed this tick has not yet been sampled at the new destination.
    return progress?.commandId === group.movement?.commandId
      ? (progress ?? group.movement)
      : group.movement;
  }

  private waypointEditingAllowed(
    group: GroupState,
    recipient: Pick<Command, 'issuerFactionId' | 'groupId'>,
  ): boolean {
    return (
      this.movementEnabled &&
      (!this.walkableStructure || this.supportsSurfaceWaypoints(group)) &&
      !this.recipientNeedsVoiceDelivery(recipient) &&
      (this.canEditMountedWaypoints(group) ||
        !group.memberIds.some(
          (id) =>
            this.mounts?.has(id) || this.harnesses?.has(id) || this.ferries?.controlsEntity(id),
        ))
    );
  }

  private attackWaypointTarget(group: GroupState, ref: MoveWaypointRef): Identifier | undefined {
    if (ref.index !== 0) return undefined;
    const order = this.submissions.get(cacheKey(group.factionId, ref.commandId))?.command.order;
    return order?.kind === 'queue-attack' ? order.targetEntityId : undefined;
  }

  private activeAttackTarget(group: GroupState): Identifier | undefined {
    if (group.waypointCommandId === undefined || group.activeOrder.kind !== 'move')
      return undefined;
    const ref = group.moveWaypointRefs?.[0] ?? { commandId: group.waypointCommandId, index: 0 };
    return this.attackWaypointTarget(group, ref);
  }

  private visibleAttackContact(
    factionId: Identifier,
    targetId: Identifier,
    sight = this.perceptionFrame,
  ): EnemyContact | undefined {
    const visible = (
      sight?.contactsForFaction(factionId) ?? this.legacyEnemyContacts(factionId)
    ).find(({ entityId }) => entityId === targetId);
    if (!visible) return undefined;
    const target = this.entityById.get(targetId);
    return target?.speciesId === 'human' &&
      !target.condition?.incapacitated &&
      !this.contestedCrossingEntityIsAboard(targetId)
      ? visible
      : undefined;
  }

  private visibleMountedAttackContact(
    factionId: Identifier,
    targetId: Identifier,
    sight: VisualFrame,
  ): EnemyContact | undefined {
    const contact = this.visibleAttackContact(factionId, targetId, sight);
    if (!contact || !supportsCombinedSharedAttack(this.scenario.rulesetId)) return contact;

    // Match the observation's joint-visibility rule at this exact sight snapshot.
    // A concealed mount or vehicle must not change the order's public result.
    const mount = this.mounts?.get(targetId);
    const harness = this.harnesses?.get(targetId);
    const horseId = mount?.horseEntityId ?? harness?.horseEntityId;
    if (!horseId) return contact;
    const seesPoint = (point: PositionMeters) => sight.factionSeesPoint(factionId, point);
    const horse = this.animals!.states.find(({ entityId }) => entityId === horseId);
    if (!horse || !animalSeenAt(horse, seesPoint)) return contact;
    const vehicle =
      harness && this.vehicles!.states.find(({ vehicleId }) => vehicleId === harness.vehicleId);
    return isObservedAttachedCombatTarget(targetId, {
      mounts: mount ? [mount] : [],
      harnesses: harness && vehicle && vehicleSeenAt(vehicle, seesPoint) ? [harness] : [],
    })
      ? undefined
      : contact;
  }

  private targetedChargeMove(
    factionId: Identifier,
    targetId: Identifier,
    sight?: VisualFrame,
  ): MoveOrder | undefined {
    const position = this.visibleAttackContact(factionId, targetId, sight)?.positionMeters;
    if (!position) return undefined;
    return {
      kind: 'move',
      style: 'charge',
      destinationMeters: { x: position.x, z: position.z },
    };
  }

  private queuedWaypoint(
    group: GroupState,
    edit: WaypointEdit,
    targetSight?: VisualFrame,
  ): MoveWaypoint | undefined {
    if (edit.kind === 'queue-waypoint') return edit.waypoint;
    if (edit.kind !== 'queue-attack') return undefined;
    const position = this.visibleAttackContact(
      group.factionId,
      edit.targetEntityId,
      targetSight,
    )?.positionMeters;
    return position && { x: position.x, z: position.z };
  }

  private waypointEditRejection(
    group: GroupState,
    edit: WaypointEdit,
    submitting: boolean,
    targetSight?: VisualFrame,
  ): RejectionCode | undefined {
    const executeTick = this.currentTick + (submitting ? 1 : 0);
    const installedMove = unfinishedMove(group, executeTick, this.waypointMovement(group));
    let plan: WaypointPlan = installedMove
      ? {
          move: installedMove,
          refs: groupMoveRefs(group, installedMove),
          stopFacing: group.reorientation?.target ?? group.pendingDestinationFacingRadians,
          surfaceQueue: group.waypointCommandId !== undefined,
        }
      : { refs: [], surfaceQueue: group.waypointCommandId !== undefined };
    let deferFootprint = false;
    if (submitting) {
      for (const pending of this.pending) {
        const entry = this.submissions.get(pending.cacheKey);
        if (
          pending.executeTick !== executeTick ||
          entry?.outcome.status !== 'accepted' ||
          entry.command.groupId !== group.groupId ||
          entry.command.groupRevision !== group.revision
        )
          continue;
        const { order, commandId } = entry.command;
        if (order.kind === 'queue-waypoint' || order.kind === 'queue-attack') {
          const waypoint = this.queuedWaypoint(group, order);
          if (!waypoint) continue;
          const ref: MoveWaypointRef = { commandId, index: 0 };
          if (plan.move) {
            plan = {
              ...plan,
              move: moveWithSuffix(plan.move, [
                ...(plan.move.remainingWaypointsMeters ?? []),
                waypoint,
              ]),
              refs: [...plan.refs, ref],
              surfaceQueue: waypoint.surfaceId !== undefined,
            };
          } else {
            plan = {
              move: moveToWaypoint(waypoint),
              refs: [ref],
              stopFacing: waypoint.facingRadians,
              surfaceQueue: waypoint.surfaceId !== undefined,
            };
          }
        } else if (order.kind === 'remove-waypoint') {
          const index = waypointIndex(plan.refs, order.target);
          if (plan.move && index !== -1) plan = this.projectWaypointRemoval(plan, index);
        } else if (order.kind === 'charge') {
          const move = this.targetedChargeMove(group.factionId, order.targetEntityId);
          if (move) plan = { move, refs: moveRefs(move, commandId) };
        } else if (isGroupOrder(order)) {
          plan =
            order.kind === 'move'
              ? {
                  move: order,
                  refs: moveRefs(order, commandId),
                  stopFacing: order.destinationFacingRadians,
                  surfaceQueue: order.remainingWaypointsMeters?.[0]?.surfaceId !== undefined,
                }
              : { refs: [] };
          // Form and Reorient can change offsets when dispatched. Check the actual footprint then.
          deferFootprint ||= order.kind === 'form' || order.kind === 'reorient';
        }
      }
    }
    const { move, refs, stopFacing } = plan;
    if (this.canEditMountedWaypoints(group)) {
      if (move?.style || edit.kind === 'queue-attack') return 'unsupported-order';
      if (edit.kind === 'queue-waypoint') {
        if (edit.waypoint.facingRadians !== undefined || edit.waypoint.surfaceId !== undefined)
          return 'unsupported-order';
        if (refs.length >= MAX_MOVE_WAYPOINTS) return 'waypoint-queue-full';
        return this.mountedFordDestinationRejection(group, edit.waypoint);
      }
      const index = waypointIndex(refs, edit.target);
      if (!move || index === -1) return 'waypoint-unavailable';
      if (index !== 0) return undefined;
      const next = this.projectWaypointRemoval(plan, index).move;
      return next && this.mountedFordDestinationRejection(group, next.destinationMeters);
    }
    if (this.supportsSurfaceWaypoints(group)) {
      if (edit.kind !== 'queue-waypoint' && !plan.surfaceQueue) return 'unsupported-order';
      if (!group.memberIds.every((id) => canFollowOrders(this.entityById.get(id)!)))
        return 'recipient-unavailable';
      if (edit.kind === 'queue-waypoint') {
        if (refs.length >= MAX_MOVE_WAYPOINTS) return 'waypoint-queue-full';
        const next = move
          ? moveWithSuffix(move, [...(move.remainingWaypointsMeters ?? []), edit.waypoint])
          : moveToWaypoint(edit.waypoint);
        return this.surfaceWaypointRouteRejection(group, next);
      }
      if (edit.kind !== 'remove-waypoint') return 'unsupported-order';
      const index = waypointIndex(refs, edit.target);
      if (!move || index === -1) return 'waypoint-unavailable';
      const remaining = this.projectWaypointRemoval(plan, index).move;
      return remaining ? this.surfaceWaypointRouteRejection(group, remaining) : undefined;
    }
    if (move?.style || move?.destinationSurfaceId !== undefined) return 'unsupported-order';
    const suffix = move?.remainingWaypointsMeters ?? [];
    if (edit.kind === 'queue-attack') {
      if (!this.meleeCombat) return 'unsupported-order';
      if (suffix.length + 1 >= MAX_MOVE_WAYPOINTS) return 'waypoint-queue-full';
      if (!this.queuedWaypoint(group, edit, targetSight)) return 'target-unavailable';
      return this.attackWaypointMembers(group).length ? undefined : 'weapon-unavailable';
    }
    if (edit.kind === 'queue-waypoint') {
      if (suffix.length + 1 >= MAX_MOVE_WAYPOINTS) return 'waypoint-queue-full';
      if (deferFootprint) return this.ordinaryMoveDestinationRejection(edit.waypoint, []);
      return this.moveSuffixRejection(group, [...suffix, edit.waypoint], stopFacing, suffix.length);
    }

    const index = waypointIndex(refs, edit.target);
    if (index === -1) return 'waypoint-unavailable';
    const affectedStart = Math.max(0, index - 1);
    const survivors = index === 0 ? suffix : suffix.filter((_, offset) => offset !== index - 1);
    const survivorRefs = refs.filter((_, offset) => offset !== index).slice(index === 0 ? 0 : 1);
    if (
      affectedStart >= survivors.length ||
      (index !== 0 && suffix[index - 1].facingRadians === undefined)
    )
      return undefined;
    // The first surviving explicit turn restores the planned orientation for later stops.
    const nextTurn = survivors.findIndex(
      ({ facingRadians }, offset) => offset >= affectedStart && facingRadians !== undefined,
    );
    if (deferFootprint) return undefined;
    return this.moveSuffixRejection(
      group,
      nextTurn === -1 ? survivors : survivors.slice(0, nextTurn + 1),
      index === 0 ? undefined : stopFacing,
      affectedStart,
      true,
      survivorRefs,
    );
  }

  private projectWaypointRemoval(plan: WaypointPlan, index: number): WaypointPlan {
    const move = plan.move!;
    const suffix = move.remainingWaypointsMeters ?? [];
    const refs = plan.refs.filter((_, offset) => offset !== index);
    if (index > 0) {
      return {
        ...plan,
        move: moveWithSuffix(
          move,
          suffix.filter((_, offset) => offset !== index - 1),
        ),
        refs,
      };
    }
    const [next, ...remaining] = suffix;
    return next
      ? {
          move: moveWithSuffix(moveToWaypoint(next), remaining),
          refs,
          stopFacing: next.facingRadians,
          surfaceQueue: plan.surfaceQueue,
        }
      : { refs };
  }

  private moveSuffixRejection(
    group: GroupState,
    destinations: readonly MoveWaypoint[],
    stopFacing: number | undefined,
    validateFrom = 0,
    requireFootprintInArena = false,
    refs?: readonly MoveWaypointRef[],
  ): RejectionCode | undefined {
    let offsets = group.offsets;
    let frameFacing = group.formation?.facingRadians ?? group.movementFrameFacingRadians;
    for (const [index, destination] of destinations.entries()) {
      if (stopFacing !== undefined && stopFacing !== frameFacing) {
        const angle = shortestFacingTurn(frameFacing, stopFacing);
        const sine = Math.sin(angle);
        const cosine = Math.cos(angle);
        offsets = offsets.map((offset) => rotateOffset(offset, sine, cosine));
        frameFacing = stopFacing;
      }
      if (
        index >= validateFrom &&
        !(refs?.[index] && this.attackWaypointTarget(group, refs[index]))
      ) {
        const rejection = this.ordinaryMoveDestinationRejection(destination, offsets);
        if (rejection) return rejection;
        if (
          requireFootprintInArena &&
          offsets.length > 0 &&
          !pointInside(insetBounds(this.scenario.arenaBoundsMeters, offsets), destination)
        )
          return 'outside-arena';
      }
      stopFacing = destination.facingRadians;
    }
  }

  private ordinaryMoveDestinationRejection(
    destination: GroundPointMeters,
    offsets: readonly GroundPointMeters[],
  ): RejectionCode | undefined {
    return moveDestinationRejection(
      destination,
      offsets,
      this.scenario.arenaBoundsMeters,
      this.terrain,
    );
  }

  private voiceCommanderRejection(factionId: Identifier): RejectionCode | undefined {
    const commander = this.voiceOrders!.commander(factionId);
    return commander && this.commanderIsEligible(commander) ? undefined : 'commander-unavailable';
  }

  private commanderIsEligible(commander: VoiceCommander): boolean {
    const group = this.groups.get(commander.groupId);
    const entity = this.entityById.get(commander.entityId);
    return (
      group?.factionId === commander.factionId &&
      group.memberIds.length === 1 &&
      group.memberIds[0] === commander.entityId &&
      entity?.factionId === commander.factionId &&
      entity.speciesId === 'human' &&
      canFollowOrders(entity)
    );
  }

  private courierRejection(factionId: Identifier): RejectionCode | undefined {
    const courier = this.courierOrders!.courier(factionId)!;
    const group = this.groups.get(courier.groupId);
    const entity = this.entityById.get(courier.entityId);
    return group?.factionId === factionId &&
      group.memberIds.length === 1 &&
      group.memberIds[0] === courier.entityId &&
      entity?.factionId === factionId &&
      canFollowOrders(entity)
      ? undefined
      : 'courier-unavailable';
  }

  private recallableCourierOrder(factionId: Identifier, commandId: Identifier): boolean {
    return (
      supportsCourierLifecycle(this.scenario.rulesetId) &&
      this.courierOrders!.reservation(factionId, commandId) !== undefined
    );
  }

  private voiceReceiver(group: GroupState): LivingEntity | undefined {
    const leaderId = this.moraleProjection?.leaderByGroup.get(group.groupId);
    const candidates = [
      ...(leaderId && group.memberIds.includes(leaderId) ? [leaderId] : []),
      ...[...group.memberIds].sort().filter((id) => id !== leaderId),
    ];
    return candidates
      .map((id) => this.entityById.get(id)!)
      .find((entity) => canFollowOrders(entity));
  }

  private bindMergeReceiver(order: CommandOrder): MergeDeliveryReceiver | undefined {
    if (order.kind !== 'merge') return undefined;
    const source = this.groups.get(order.sourceGroupId);
    const receiver = source && this.voiceReceiver(source);
    if (!source || !receiver) return undefined;
    return { groupId: source.groupId, groupRevision: source.revision, entityId: receiver.entityId };
  }

  private mergeReceiverStillReady(binding: MergeDeliveryReceiver | undefined): boolean {
    if (!binding) return true;
    const group = this.groups.get(binding.groupId);
    const receiver = this.entityById.get(binding.entityId);
    return (
      group?.revision === binding.groupRevision &&
      group.memberIds.includes(binding.entityId) &&
      receiver !== undefined &&
      canFollowOrders(receiver)
    );
  }

  private regroupRejection(group: GroupState, order: RegroupOrder): RejectionCode | undefined {
    if (!this.dynamicGroupsEnabled) return 'unsupported-order';
    if (group.revision >= Number.MAX_SAFE_INTEGER) return 'stale-group';
    if (order.kind === 'split') {
      if (
        order.memberIds.length >= group.memberIds.length ||
        !order.memberIds.every((id) => group.memberIds.includes(id))
      )
        return 'invalid-membership';
      const prefix = this.groupCreationPrefix(group.factionId);
      if (
        !order.newGroupId.startsWith(prefix) ||
        order.newGroupId.length === prefix.length ||
        this.usedGroupIds.has(order.newGroupId)
      )
        return 'group-id-unavailable';
      return undefined;
    }
    const source = this.groups.get(order.sourceGroupId);
    if (source === undefined || source.factionId !== group.factionId)
      return 'recipient-unavailable';
    if (source.groupId === group.groupId) return 'invalid-membership';
    if (this.ferries?.controlsGroup(source.groupId)) return 'ferry-unavailable';
    if (this.ferryCargo?.controlsGroup(source.groupId)) return 'ferry-unavailable';
    if (source.revision !== order.sourceGroupRevision) return 'stale-group';
  }

  private surfaceMoveRejection(
    group: GroupState,
    order: Extract<GroupOrder, { kind: 'move' }>,
  ): RejectionCode | undefined {
    if (order.remainingWaypointsMeters && this.supportsSurfaceWaypoints(group))
      return this.surfaceWaypointRouteRejection(group, order);
    const outside = moveDestinationRejection(
      order.destinationMeters,
      [],
      this.scenario.arenaBoundsMeters,
    );
    if (outside) return outside;
    if (supportsRaisedBridgeCompaniesRuleset(this.scenario.rulesetId)) {
      if (hasMoveStopPlan(order)) return 'unsupported-order';
      return this.bridgeCompanyRoutes(group, order) ? undefined : 'impassable-terrain';
    }
    if (group.memberIds.length > 1 || this.stairGroupTransfers.has(group)) {
      const transfer = this.stairGroupTransfers.get(group);
      if (transfer) {
        if (transfer.destinationId !== order.destinationSurfaceId) {
          const recovery = this.planStagedStairRecovery(group, transfer, order);
          return typeof recovery === 'string' ? recovery : undefined;
        }
        return this.surfaceGroupDestinationSlots(group, order) ? undefined : 'impassable-terrain';
      }
      return this.surfaceGroupRoute(group, order) || this.planSurfaceGroupTransfer(group, order)
        ? undefined
        : 'impassable-terrain';
    }
    const entity = this.entityById.get(group.memberIds[0])!;
    const assignment = this.surfaceAssignments!.get(entity.entityId)!;
    const destination = this.walkableStructure!.supportPose(
      order.destinationSurfaceId!,
      order.destinationMeters,
      CHARACTER_RADIUS_METERS,
    );
    if (
      !destination ||
      this.walkableStructure!.connection(order.destinationSurfaceId!) !== undefined
    )
      return 'impassable-terrain';
    return this.walkableStructure!.route(
      { supportId: assignment.supportId, positionMeters: entity.positionMeters },
      { supportId: order.destinationSurfaceId!, positionMeters: destination },
      CHARACTER_RADIUS_METERS,
    )
      ? undefined
      : 'impassable-terrain';
  }

  private surfaceWaypointRouteRejection(
    group: GroupState,
    order: MoveOrder,
  ): RejectionCode | undefined {
    if (
      this.supportsCompanyWaypoints(group) &&
      (order.style || order.destinationFacingRadians !== undefined)
    )
      return 'unsupported-order';
    const geometry = this.walkableStructure!;
    let origins = this.bridgeCompanyOrigins(group);
    const stops = [
      { ...order.destinationMeters, surfaceId: order.destinationSurfaceId },
      ...(order.remainingWaypointsMeters ?? []),
    ];
    for (const stop of stops) {
      if (!isSurfaceWaypoint(stop)) return 'unsupported-order';
      const point = { x: stop.x, z: stop.z };
      const outside = moveDestinationRejection(point, [], this.scenario.arenaBoundsMeters);
      if (outside) return outside;
      if (this.supportsCompanyWaypoints(group)) {
        const leg = planBridgeCompanyLeg(
          geometry,
          origins,
          point,
          group.offsets,
          stop.surfaceId,
          CHARACTER_RADIUS_METERS,
        );
        if (!leg) return 'impassable-terrain';
        origins = leg.destinations;
        continue;
      }
      const positionMeters = geometry.supportPose(stop.surfaceId, point, CHARACTER_RADIUS_METERS);
      if (!positionMeters || geometry.connection(stop.surfaceId)) return 'impassable-terrain';
      const destination = { supportId: stop.surfaceId, positionMeters };
      if (!geometry.route(origins[0], destination, CHARACTER_RADIUS_METERS))
        return 'impassable-terrain';
      origins = [destination];
    }
  }

  private bridgeCompanyOrigins(group: GroupState) {
    return group.memberIds.map((id) => ({
      supportId: this.surfaceAssignments!.get(id)!.supportId,
      positionMeters: this.entityById.get(id)!.positionMeters,
    }));
  }

  private bridgeCompanyRoutes(
    group: GroupState,
    order: Extract<GroupOrder, { kind: 'move' }>,
  ): (readonly SurfaceRouteStep[])[] | undefined {
    if (
      this.supportsCompanyWaypoints(group) ||
      supportsRaisedBridgeRankRuleset(this.scenario.rulesetId)
    )
      return planBridgeCompanyLeg(
        this.walkableStructure!,
        this.bridgeCompanyOrigins(group),
        order.destinationMeters,
        group.offsets,
        order.destinationSurfaceId!,
        CHARACTER_RADIUS_METERS,
      )?.routes;
    const slots = this.surfaceGroupDestinationSlots(group, order);
    if (!slots) return undefined;
    const routes: (readonly SurfaceRouteStep[])[] = [];
    for (const [index, entityId] of group.memberIds.entries()) {
      const { supportId } = this.surfaceAssignments!.get(entityId)!;
      const { positionMeters } = this.entityById.get(entityId)!;
      const route = planBridgeCompanyRoute(
        this.walkableStructure!,
        { supportId, positionMeters },
        { supportId: order.destinationSurfaceId!, positionMeters: slots[index] },
        CHARACTER_RADIUS_METERS,
      );
      if (!route) return undefined;
      routes.push(route);
    }
    return routes;
  }

  private surfaceGroupRoute(
    group: GroupState,
    order: Extract<GroupOrder, { kind: 'move' }>,
  ): readonly SurfaceRouteStep[] | undefined {
    const supportId = order.destinationSurfaceId!;
    if (group.memberIds.some((id) => this.surfaceAssignments!.get(id)!.supportId !== supportId))
      return undefined;
    return this.walkableStructure!.restingTranslationRoute(
      supportId,
      group.centroid,
      order.destinationMeters,
      group.offsets,
      CHARACTER_RADIUS_METERS,
    );
  }

  private surfaceGroupDestinationSlots(
    group: GroupState,
    order: Extract<GroupOrder, { kind: 'move' }>,
  ): PositionMeters[] | undefined {
    const destinationId = order.destinationSurfaceId!;
    if (this.walkableStructure!.connection(destinationId)) return undefined;
    const slots: PositionMeters[] = [];
    for (const { x, z } of group.offsets) {
      const slot = this.walkableStructure!.supportPose(
        destinationId,
        { x: order.destinationMeters.x + x, z: order.destinationMeters.z + z },
        CHARACTER_RADIUS_METERS,
      );
      if (!slot) return undefined;
      slots.push(slot);
    }
    return slots;
  }

  private planSurfaceGroupTransfer(
    group: GroupState,
    order: Extract<GroupOrder, { kind: 'move' }>,
  ): StairGroupTransfer | undefined {
    const sourceId = this.surfaceAssignments!.get(group.memberIds[0])!.supportId;
    if (
      sourceId === order.destinationSurfaceId ||
      group.memberIds.some((id) => this.surfaceAssignments!.get(id)!.supportId !== sourceId)
    )
      return undefined;
    const slots = this.surfaceGroupDestinationSlots(group, order);
    return slots
      ? planStairGroupTransfer(
          this.walkableStructure!,
          sourceId,
          order.destinationSurfaceId!,
          group.memberIds.map((id) => this.entityById.get(id)!),
          slots,
        )
      : undefined;
  }

  private surfaceStairReservations(factionId: Identifier): StairReservationTable {
    return this.factionStairReservations.get(factionId) ?? this.stairReservations!;
  }

  private ferryGroupInput(group: GroupState): FerryGroupInput {
    const members = group.memberIds.map((id) => this.entityById.get(id)!);
    return {
      groupId: group.groupId,
      groupRevision: group.revision,
      factionId: group.factionId,
      memberIds: group.memberIds,
      passengerMassKilograms: group.memberIds.reduce(
        (mass, id) => mass + riderLoadKilograms(this.entityById.get(id)!),
        0,
      ),
      hasConsciousMember: members.some((member) => !member.condition?.incapacitated),
      canOperate: members.some(canFollowOrders),
    };
  }

  private groupCreationPrefix(factionId: Identifier): (typeof GROUP_CREATION_PREFIXES)[number] {
    return GROUP_CREATION_PREFIXES[this.scenario.factionIds.indexOf(factionId)];
  }

  private pendingTargetsGroup(groupId: Identifier): boolean {
    return this.pending.some((pending) => {
      const entry = this.submissions.get(pending.cacheKey);
      return entry?.outcome.status === 'accepted' && entry.command.groupId === groupId;
    });
  }

  private cancelSuperseded(command: Command): void {
    for (let index = this.pending.length - 1; index >= 0; index -= 1) {
      const pending = this.pending[index];
      const entry = this.submissions.get(pending.cacheKey);
      if (entry?.outcome.status !== 'accepted' || entry.command.groupId !== command.groupId)
        continue;
      if (
        (command.order.kind === 'set-combat-formation') !==
          (entry.command.order.kind === 'set-combat-formation') ||
        (command.order.kind === 'set-engagement-stance') !==
          (entry.command.order.kind === 'set-engagement-stance') ||
        (command.order.kind === 'set-engagement-mode') !==
          (entry.command.order.kind === 'set-engagement-mode')
      )
        continue;
      if (
        supportsCourierLifecycle(this.scenario.rulesetId) &&
        isCancelDeliveryOrder(entry.command.order)
      )
        continue;
      const incomingDog = isDogOrder(command.order) ? command.order : undefined;
      const pendingDog = isDogOrder(entry.command.order) ? entry.command.order : undefined;
      const incomingEquipment = isEquipmentOrder(command.order) ? command.order : undefined;
      const pendingEquipment = isEquipmentOrder(entry.command.order)
        ? entry.command.order
        : undefined;
      if (
        (incomingEquipment === undefined) !== (pendingEquipment === undefined) ||
        (incomingEquipment &&
          pendingEquipment &&
          incomingEquipment.entityId !== pendingEquipment.entityId)
      )
        continue;
      if ((incomingDog === undefined) !== (pendingDog === undefined)) continue;
      if (incomingDog && pendingDog && pendingDog.dogEntityId !== incomingDog.dogEntityId) continue;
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

  private executeCurrentTick(): {
    outcomes: CommandOutcome[];
    ordersExecuted: boolean;
    targetSight?: VisualFrame;
  } {
    const outcomes: CommandOutcome[] = [];
    let ordersExecuted = false;
    const sharedAttack = supportsCombinedSharedAttack(this.scenario.rulesetId);
    let targetSight: VisualFrame | undefined;
    const due: PendingCommand[] = [];
    for (let index = this.pending.length - 1; index >= 0; index -= 1) {
      if (this.pending[index].executeTick !== this.currentTick) continue;
      due.push(...this.pending.splice(index, 1));
    }
    due.sort((left, right) => left.sequence - right.sequence);
    for (const pending of due) {
      const entry = this.submissions.get(pending.cacheKey);
      if (entry?.outcome.status !== 'accepted') continue;
      const order = entry.command.order;
      const sharedAttackOrder =
        sharedAttack && (order.kind === 'attack' || order.kind === 'queue-attack');
      const requiresCurrentSight = sharedAttackOrder || order.kind === 'pick-up-shield';
      if (requiresCurrentSight) targetSight ??= this.makePerceptionFrame();
      // Weather and dynamic occluders may change before the tick dispatches orders.
      const chargeMove =
        order.kind === 'charge'
          ? (this.targetedChargeMove(
              entry.boundFactionId,
              order.targetEntityId,
              (targetSight ??= this.makePerceptionFrame()),
            ) ?? null)
          : undefined;
      const rejection = this.commandRejection(
        entry.boundFactionId,
        entry.command,
        'execution',
        chargeMove,
        requiresCurrentSight ? targetSight : undefined,
      );
      if (rejection) {
        const outcome: CommandOutcome = {
          schemaVersion: SCHEMA_VERSION,
          commandId: entry.command.commandId,
          status: 'cancelled',
          acceptedTick: entry.outcome.acceptedTick,
          cancelledTick: this.currentTick,
          sequence: entry.outcome.sequence,
          reason:
            ((order.kind === 'set-combat-formation' || order.kind === 'set-engagement-mode') &&
              (rejection === 'unsupported-order' || rejection === 'courier-busy')) ||
            ((isWaypointEdit(order) ||
              order.kind === 'charge' ||
              order.kind === 'attack' ||
              (order.kind === 'move' && order.remainingWaypointsMeters?.some(isSurfaceWaypoint))) &&
              (rejection === 'unsupported-order' ||
                rejection === 'waypoint-queue-full' ||
                rejection === 'waypoint-unavailable' ||
                rejection === 'target-unavailable' ||
                rejection === 'outside-arena' ||
                rejection === 'impassable-terrain' ||
                rejection === 'courier-busy')) ||
            rejection === 'mount-unavailable' ||
            rejection === 'harness-unavailable' ||
            rejection === 'weapon-unavailable' ||
            rejection === 'shield-unavailable' ||
            rejection === 'war-dog-unavailable' ||
            rejection === 'ferry-unavailable' ||
            rejection === 'commander-unavailable' ||
            rejection === 'courier-unavailable' ||
            rejection === 'receiver-unavailable' ||
            rejection === 'delivery-unavailable'
              ? rejection
              : 'stale-group',
        };
        const voiceKey = cacheKey(entry.boundFactionId, entry.command.commandId);
        if (this.voiceOrderEntries.has(voiceKey)) {
          this.voiceOrders!.cancel(
            entry.boundFactionId,
            entry.command.commandId,
            this.currentTick,
            rejection === 'commander-unavailable'
              ? 'commander-unavailable'
              : rejection === 'receiver-unavailable'
                ? 'receiver-unavailable'
                : 'delivery-unavailable',
          );
          this.voiceOrderEntries.delete(voiceKey);
        }
        const courierKey = cacheKey(entry.boundFactionId, entry.command.commandId);
        if (this.courierOrderEntries.has(courierKey)) {
          this.courierOrders!.cancel(
            entry.boundFactionId,
            entry.command.commandId,
            this.currentTick,
            rejection === 'courier-unavailable'
              ? 'courier-unavailable'
              : rejection === 'receiver-unavailable'
                ? 'receiver-unavailable'
                : 'delivery-unavailable',
          );
          this.courierOrderEntries.delete(courierKey);
        }
        this.updateOutcome(entry, outcome);
        outcomes.push(outcome);
        continue;
      }
      const group = this.groups.get(entry.command.groupId)!;
      let changedOrder = true;
      if (isCancelDeliveryOrder(order)) {
        const factionId = entry.boundFactionId;
        if (this.recallableCourierOrder(factionId, order.targetCommandId)) {
          const event = this.courierOrders!.cancel(
            factionId,
            order.targetCommandId,
            this.currentTick,
            'delivery-cancelled',
          );
          this.completeCourierOrder(
            factionId,
            order.targetCommandId,
            outcomes,
            'delivery-cancelled',
          );
          if (event) this.startCourierReturn(event);
        } else {
          this.voiceOrders!.cancel(
            factionId,
            order.targetCommandId,
            this.currentTick,
            'delivery-cancelled',
          );
          this.completeVoiceOrder(factionId, order.targetCommandId, outcomes, 'delivery-cancelled');
        }
      } else if (this.isCourierCommand(entry.command)) {
        const receiver = this.voiceReceiver(group);
        const commander = this.voiceOrders!.commander(entry.boundFactionId)!;
        const courier = this.courierOrders!.courier(entry.boundFactionId)!;
        const commanderEntity = this.entityById.get(commander.entityId)!;
        const courierEntity = this.entityById.get(courier.entityId)!;
        const courierGroup = this.groups.get(courier.groupId)!;
        if (!receiver || !this.courierTransferIsClear(commanderEntity, courierEntity)) {
          this.courierOrders!.cancel(
            entry.boundFactionId,
            entry.command.commandId,
            this.currentTick,
            receiver ? 'delivery-unavailable' : 'receiver-unavailable',
          );
          this.completeCourierOrder(
            entry.boundFactionId,
            entry.command.commandId,
            outcomes,
            receiver ? 'delivery-unavailable' : 'receiver-unavailable',
          );
          continue;
        }
        const delivery = this.courierOrders!.start(
          entry.boundFactionId,
          entry.command.commandId,
          courierGroup.revision,
          receiver.entityId,
          group.revision,
          receiver.positionMeters,
          this.currentTick,
          supportsCourierLifecycle(this.scenario.rulesetId)
            ? courierEntity.positionMeters
            : undefined,
          this.bindMergeReceiver(entry.command.order),
        );
        if (!delivery) {
          this.completeCourierOrder(
            entry.boundFactionId,
            entry.command.commandId,
            outcomes,
            'delivery-unavailable',
          );
          continue;
        }
        this.installCourierRoute(courierGroup, delivery.rendezvousMeters, entry.command.commandId);
        if (
          this.scenario.rulesetId === COURIER_ORDERS_RULESET_ID &&
          courierGroup.movement?.status === 'blocked' &&
          courierGroup.movement.reason === 'no-route'
        ) {
          this.courierOrders!.fail(entry.boundFactionId, entry.command.commandId, this.currentTick);
          this.completeCourierOrder(
            entry.boundFactionId,
            entry.command.commandId,
            outcomes,
            'delivery-failed',
          );
          this.finishCourierMovement(entry.boundFactionId, delivery);
        }
        continue;
      } else if (this.isRemoteVoiceCommand(entry.command)) {
        const receiver = this.voiceReceiver(group);
        const commander = this.voiceOrders!.commander(entry.boundFactionId)!;
        const commanderGroup = this.groups.get(commander.groupId)!;
        if (
          !receiver ||
          !this.voiceOrders!.start(
            entry.boundFactionId,
            entry.command.commandId,
            commanderGroup.revision,
            receiver.entityId,
            this.currentTick,
            this.bindMergeReceiver(entry.command.order),
          )
        ) {
          this.voiceOrders!.cancel(
            entry.boundFactionId,
            entry.command.commandId,
            this.currentTick,
            receiver ? 'delivery-unavailable' : 'receiver-unavailable',
          );
          this.completeVoiceOrder(
            entry.boundFactionId,
            entry.command.commandId,
            outcomes,
            receiver ? 'delivery-unavailable' : 'receiver-unavailable',
          );
        }
        continue;
      } else if (isFerryCargoOrder(order)) {
        this.ferryCargo!.execute(
          order.kind === 'load-ferry-cargo' ? 'load' : 'unload',
          order.vesselId,
          this.ferryGroupInput(group),
          this.currentTick,
        );
        group.activeOrder = { kind: 'hold' };
        if (this.movementEnabled)
          this.installMovementOrder(group, group.activeOrder, entry.command.commandId);
        this.reconcileMovementParticipants();
        this.ferryCargoOrders.set(order.vesselId, entry);
        continue;
      } else if (isFerryOrder(order)) {
        if (order.kind === 'cancel-ferry' && this.ferryCargo?.cancelTransfer(order.vesselId))
          this.completeFerryCargoOrder(order.vesselId, outcomes, 'superseded');
        this.ferries!.execute(
          order.kind,
          order.vesselId,
          this.ferryGroupInput(group),
          order.kind === 'cross-ferry' ? order.landingId : undefined,
          this.currentTick,
          order.kind === 'transfer-ferry-rescue' ? order.reliefVesselId : undefined,
        );
        group.activeOrder = { kind: 'hold' };
        if (this.movementEnabled)
          this.installMovementOrder(group, group.activeOrder, entry.command.commandId);
        this.reconcileMovementParticipants();
        if (order.kind === 'cancel-ferry')
          this.completeFerryOrder(order.vesselId, outcomes, 'superseded');
        else {
          this.ferryOrders.set(order.vesselId, entry);
          continue;
        }
      } else if (isRegroupOrder(order)) {
        this.executeRegroup(group, order, entry.command.commandId);
      } else if (isMountOrder(order)) {
        const horseId =
          order.kind === 'mount'
            ? order.horseEntityId
            : this.mounts!.get(order.riderEntityId)!.horseEntityId;
        this.mounts!.set(
          order.riderEntityId,
          mountTransition(
            order.riderEntityId,
            horseId,
            order.kind === 'mount' ? 'mounting' : 'dismounting',
            this.currentTick,
          ),
        );
        this.clearMountedWaypointPlan(group, entry.command.commandId);
        this.changedMountRiders.add(order.riderEntityId);
        this.mountOrders.set(order.riderEntityId, entry);
        continue;
      } else if (isHarnessOrder(order)) {
        const existing = this.harnesses!.get(order.driverEntityId);
        const horseId = order.kind === 'harness' ? order.horseEntityId : existing!.horseEntityId;
        const vehicleId = order.kind === 'harness' ? order.vehicleId : existing!.vehicleId;
        this.harnesses!.set(order.driverEntityId, {
          driverEntityId: order.driverEntityId,
          horseEntityId: horseId,
          vehicleId,
          phase: order.kind === 'harness' ? 'harnessing' : 'unharnessing',
          completeTick:
            this.currentTick +
            (order.kind === 'harness' ? HARNESS_TRANSITION_TICKS : UNHARNESS_TRANSITION_TICKS),
        });
        this.harnessOrders.set(order.driverEntityId, entry);
        continue;
      } else if (isDogOrder(order)) {
        this.warDogs!.command(order.action, order.handlerEntityId, order.dogEntityId);
      } else if (order.kind === 'set-engagement-stance') {
        group.engagementStance = order.stance;
      } else if (order.kind === 'set-combat-formation') {
        group.combatFormation = order.policy;
        changedOrder = false;
      } else if (order.kind === 'set-engagement-mode') {
        const { engagementStance, combatFormation } = ENGAGEMENT_MODES[order.mode];
        group.engagementStance = engagementStance;
        group.combatFormation = combatFormation;
        changedOrder = false;
      } else if (order.kind === 'drop-weapon') {
        this.releaseWarriorWeapon(this.entityById.get(order.entityId)!);
      } else if (order.kind === 'pick-up-weapon') {
        const warrior = this.entityById.get(order.entityId)!;
        this.weaponPickupOrders.set(warrior.entityId, {
          entry,
          from: clone(warrior.positionMeters),
          woundCount: warrior.condition?.wounds.length ?? 0,
          view: {
            entityId: warrior.entityId,
            weaponId: order.weaponId,
            startTick: this.currentTick,
            finishTick: this.currentTick + EQUIPMENT_PICKUP_TICKS,
          },
        });
        continue;
      } else if (order.kind === 'pick-up-shield') {
        const warrior = this.entityById.get(order.entityId)!;
        this.shieldPickupOrders.set(warrior.entityId, {
          entry,
          from: clone(warrior.positionMeters),
          woundCount: warrior.condition?.wounds.length ?? 0,
          view: {
            entityId: warrior.entityId,
            shieldId: order.shieldId,
            startTick: this.currentTick,
            finishTick: this.currentTick + EQUIPMENT_PICKUP_TICKS,
          },
        });
        continue;
      } else if (order.kind === 'attack') {
        this.meleeCombat!.interruptAttack(
          this.entityById.get(group.memberIds[0])!,
          this.currentTick,
        );
        group.activeOrder = { kind: 'hold' };
        this.installMovementOrder(group, group.activeOrder, entry.command.commandId);
        group.mountedAttackTargetId = order.targetEntityId;
      } else if (order.kind === 'queue-waypoint' || order.kind === 'queue-attack') {
        const waypoint = this.queuedWaypoint(
          group,
          order,
          sharedAttackOrder ? targetSight : undefined,
        )!;
        const move = unfinishedMove(group, this.currentTick, this.waypointMovement(group));
        if (move) {
          group.moveWaypointRefs = [
            ...groupMoveRefs(group, move),
            { commandId: entry.command.commandId, index: 0 },
          ];
          group.activeOrder = {
            ...move,
            remainingWaypointsMeters: [...(move.remainingWaypointsMeters ?? []), clone(waypoint)],
          };
          group.waypointCommandId = group.movement!.commandId;
          changedOrder = false;
        } else {
          group.activeOrder = moveToWaypoint(waypoint);
          if (order.kind === 'queue-attack') {
            group.moveWaypointRefs = undefined;
            this.waitForAttackApproach(group, entry.command.commandId);
          } else this.installMovementOrder(group, group.activeOrder, entry.command.commandId);
          group.waypointCommandId = entry.command.commandId;
        }
      } else if (order.kind === 'remove-waypoint') {
        const move = unfinishedMove(group, this.currentTick, this.waypointMovement(group))!;
        const refs = groupMoveRefs(group, move);
        const index = waypointIndex(refs, order.target);
        const remaining = this.projectWaypointRemoval({ move, refs }, index);
        if (!remaining.move) {
          group.activeOrder = { kind: 'hold' };
          this.installMovementOrder(group, group.activeOrder, entry.command.commandId);
        } else if (index === 0) {
          this.installNextMoveWaypoint(group, remaining.move, remaining.refs);
        } else {
          group.activeOrder = remaining.move;
          group.moveWaypointRefs = remaining.refs;
          changedOrder = false;
        }
      } else {
        const installed = order.kind === 'charge' ? chargeMove! : order;
        group.activeOrder = clone(installed);
        if (this.movementEnabled)
          this.installMovementOrder(group, installed, entry.command.commandId);
      }
      if (changedOrder) {
        ordersExecuted = true;
        // Other orders can alter facing or movement participation before the next order.
        if (sharedAttack && !sharedAttackOrder) targetSight = undefined;
        if (this.structures) this.markTrafficPlanningDirty(entry.boundFactionId);
      }
      const outcome: CommandOutcome = {
        schemaVersion: SCHEMA_VERSION,
        commandId: entry.command.commandId,
        status: 'executed',
        acceptedTick: entry.outcome.acceptedTick,
        executeTick: this.currentTick,
        sequence: entry.outcome.sequence,
      };
      this.updateOutcome(entry, outcome);
      outcomes.push(outcome);
    }
    return { outcomes, ordersExecuted, targetSight: sharedAttack ? targetSight : undefined };
  }

  private releaseWarriorWeapon(entity: LivingEntity): void {
    const from = entity.positionMeters;
    const { facingRadians } = entity;
    const to = {
      x: from.x + 0.27 * Math.sin(facingRadians) + 0.16 * Math.cos(facingRadians),
      z: from.z + 0.27 * Math.cos(facingRadians) - 0.16 * Math.sin(facingRadians),
    };
    const position = this.staticMovementSweepIsClear({ from, to }) ? this.groundPosition(to) : from;
    if (this.weaponPossession!.release(entity, position, this.currentTick))
      this.meleeCombat!.abandonWeapon(entity, this.currentTick);
  }

  private canPickUpWeapon(entity: LivingEntity, weaponId: Identifier): boolean {
    const weapon = this.weaponPossession!.onGround(weaponId);
    if (
      !weapon ||
      !canFollowOrders(entity) ||
      !this.weaponPossession!.canCollect(entity, weapon) ||
      weaponPickupPositionUnavailable(entity, weapon)
    )
      return false;
    return this.groundEquipmentReachIsClear(entity, weapon, this.perceptionFrame);
  }

  private canPickUpShield(
    entity: LivingEntity,
    shieldId: Identifier,
    sight?: VisualFrame,
  ): boolean {
    const shield = this.shieldPossession!.onGround(shieldId);
    return (
      shield !== undefined &&
      canFollowOrders(entity) &&
      this.shieldPossession!.canCollect(entity, shield) &&
      !weaponPickupPositionUnavailable(entity, shield) &&
      this.groundEquipmentReachIsClear(entity, shield, sight)
    );
  }

  private groundEquipmentReachIsClear(
    entity: LivingEntity,
    item: Pick<GroundShield, 'positionMeters'>,
    sight?: VisualFrame,
  ): boolean {
    const reach = weaponPickupHandPath(entity, item);
    return (
      sight?.factionSeesPoint(entity.factionId, reach.to) === true &&
      !this.visibilityGeometry!.blocksVision(reach.from, reach.to) &&
      !this.entities.some(
        (other) =>
          other !== entity &&
          (other.condition?.incapacitated
            ? fallenBodyContact(reach, other)
            : firstBodyContact(reach, other)),
      )
    );
  }

  private advanceShieldPickups(sight: VisualFrame, terminalOutcomes: CommandOutcome[]): boolean {
    let equipmentChanged = false;
    for (const pickup of this.shieldPickupOrders.values()) {
      const { view, from, entry, woundCount } = pickup;
      const group = this.groups.get(entry.command.groupId);
      const warrior = this.entityById.get(view.entityId)!;
      if (
        group?.revision !== entry.command.groupRevision ||
        !group.memberIds.includes(view.entityId)
      ) {
        this.completeShieldPickup(pickup, terminalOutcomes, 'stale-group');
      } else if (
        distanceSquared(warrior.positionMeters, from) > 0.025 ** 2 ||
        (warrior.condition?.wounds.length ?? 0) > woundCount ||
        !this.canPickUpShield(warrior, view.shieldId, sight)
      ) {
        this.completeShieldPickup(pickup, terminalOutcomes, 'shield-unavailable');
      } else if (this.currentTick >= view.finishTick) {
        const equipped = this.shieldPossession!.collect(warrior, view.shieldId);
        this.completeShieldPickup(
          pickup,
          terminalOutcomes,
          equipped ? undefined : 'shield-unavailable',
        );
        equipmentChanged ||= equipped;
      }
    }
    return equipmentChanged;
  }

  private advanceWeaponPickups(terminalOutcomes: CommandOutcome[]): void {
    for (const pickup of this.weaponPickupOrders.values()) {
      const { view, from, entry, woundCount } = pickup;
      const group = this.groups.get(entry.command.groupId);
      const warrior = this.entityById.get(view.entityId)!;
      if (
        group?.revision !== entry.command.groupRevision ||
        !group.memberIds.includes(view.entityId)
      ) {
        this.completeWeaponPickup(pickup, terminalOutcomes, 'stale-group');
      } else if (
        distanceSquared(warrior.positionMeters, from) > 0.025 ** 2 ||
        (warrior.condition?.wounds.length ?? 0) > woundCount ||
        !this.canPickUpWeapon(warrior, view.weaponId)
      ) {
        this.completeWeaponPickup(pickup, terminalOutcomes, 'weapon-unavailable');
      } else if (this.currentTick >= view.finishTick) {
        const equipped = this.weaponPossession!.collect(warrior, view.weaponId);
        this.completeWeaponPickup(
          pickup,
          terminalOutcomes,
          equipped ? undefined : 'weapon-unavailable',
        );
      }
    }
  }

  private completeWeaponPickup(
    pickup: EquipmentPickupAssignment<WeaponPickup>,
    terminalOutcomes: CommandOutcome[],
    reason?: 'weapon-unavailable' | 'stale-group' | 'battle-ended',
  ): void {
    this.weaponPickupOrders.delete(pickup.view.entityId);
    this.completeEquipmentPickup(pickup.entry, terminalOutcomes, reason);
  }

  private completeShieldPickup(
    pickup: EquipmentPickupAssignment<ShieldPickup>,
    terminalOutcomes: CommandOutcome[],
    reason?: 'shield-unavailable' | 'stale-group' | 'battle-ended',
  ): void {
    this.shieldPickupOrders.delete(pickup.view.entityId);
    this.completeEquipmentPickup(pickup.entry, terminalOutcomes, reason);
  }

  private completeEquipmentPickup(
    entry: CachedSubmission,
    terminalOutcomes: CommandOutcome[],
    reason?: 'weapon-unavailable' | 'shield-unavailable' | 'stale-group' | 'battle-ended',
  ): void {
    if (entry.outcome.status !== 'accepted') return;
    const before = entry.outcome;
    const base = {
      schemaVersion: before.schemaVersion,
      commandId: entry.command.commandId,
      acceptedTick: before.acceptedTick,
      sequence: before.sequence,
    };
    const outcome: CommandOutcome =
      reason === undefined
        ? { ...base, status: 'executed', executeTick: this.currentTick }
        : { ...base, status: 'cancelled', cancelledTick: this.currentTick, reason };
    this.updateOutcome(entry, outcome);
    terminalOutcomes.push(outcome);
  }

  private executeRegroup(group: GroupState, order: RegroupOrder, commandId: Identifier): void {
    if (order.kind === 'split') {
      const detached = new Set(order.memberIds);
      const retainedMembers = group.memberIds.filter((id) => !detached.has(id));
      const detachedMembers = group.memberIds.filter((id) => detached.has(id));
      const retained = this.makeGroupState(
        group.groupId,
        group.factionId,
        retainedMembers,
        group.revision + 1,
        commandId,
      );
      const created = this.makeGroupState(
        order.newGroupId,
        group.factionId,
        detachedMembers,
        1,
        commandId,
      );
      retained.engagementStance = group.engagementStance;
      created.engagementStance = group.engagementStance;
      retained.combatFormation = group.combatFormation;
      created.combatFormation = group.combatFormation;
      this.groups.set(retained.groupId, retained);
      this.groups.set(created.groupId, created);
      this.usedGroupIds.add(created.groupId);
    } else {
      const source = this.groups.get(order.sourceGroupId)!;
      const merged = this.makeGroupState(
        group.groupId,
        group.factionId,
        [...group.memberIds, ...source.memberIds],
        group.revision + 1,
        commandId,
      );
      merged.engagementStance = group.engagementStance;
      merged.combatFormation = group.combatFormation;
      this.groups.set(merged.groupId, merged);
      this.groups.delete(source.groupId);
    }
  }

  private installMovementOrder(group: GroupState, order: GroupOrder, commandId: Identifier): void {
    if (group.mountedAttackTargetId) {
      this.meleeCombat!.interruptAttack(this.entityById.get(group.memberIds[0])!, this.currentTick);
      group.mountedAttackTargetId = undefined;
      group.mountedAttackFacingRadians = undefined;
    }
    if (order.kind !== 'move' || group.movement?.commandId !== commandId) {
      group.moveWaypointRefs = undefined;
      group.attackApproach = undefined;
    }
    if (hasMoveStopPlan(order)) group.waypointCommandId = commandId;
    else if (order.kind !== 'move' || group.waypointCommandId !== commandId)
      group.waypointCommandId = undefined;
    group.pendingDestinationFacingRadians =
      order.kind === 'move' ? order.destinationFacingRadians : undefined;
    if (supportsTailClearanceRuleset(this.scenario.rulesetId))
      group.trafficReadyTick = order.kind === 'move' ? this.currentTick : undefined;
    if (this.walkableStructure) {
      this.installSurfaceMovementOrder(group, order, commandId);
      return;
    }
    if (
      supportsMountedFordRuleset(this.scenario.rulesetId) &&
      order.kind === 'move' &&
      group.movementMemberIds.length > 0 &&
      this.mountedOnlyGroupMembers(group).length > 0
    ) {
      this.mountedDestinations.delete(group);
      group.route = [];
      group.passage = undefined;
      group.reformation = undefined;
      group.nextRecoveryTick = undefined;
      group.movement = {
        status: 'blocked',
        reason: 'no-route',
        changedTick: this.currentTick,
        commandId,
      };
      return;
    }
    if (this.mounts) this.installMountedDestinations(group, order);
    group.passage = undefined;
    group.reformation = undefined;
    group.nextRecoveryTick = undefined;
    group.reorientation = undefined;
    if (order.kind === 'reorient') {
      this.installReorientation(group, order.facingRadians, commandId);
      return;
    }
    if (group.movementMemberIds.length === 0) {
      group.route = [];
      if (order.kind === 'form') group.formation = clone(order.formation);
      const mounted = this.mountedGroupMembers(group);
      group.movement = mounted.length
        ? {
            status: order.kind === 'move' || order.kind === 'form' ? 'moving' : 'holding',
            changedTick: this.currentTick,
            commandId,
          }
        : { status: 'blocked', reason: 'morale', changedTick: this.currentTick, commandId };
      return;
    }
    if (
      order.kind === 'hold' ||
      order.kind === 'engage' ||
      order.kind === 'rally' ||
      order.kind === 'shoot'
    ) {
      group.route = [];
      group.movement = {
        status: 'holding',
        changedTick: this.currentTick,
        commandId,
      };
      return;
    }
    if (order.kind === 'form') {
      this.installFormationOrder(group, order.formation, commandId);
      return;
    }
    if (this.adaptiveMovementEnabled) {
      this.installAdaptiveOrder(group, order.destinationMeters, commandId);
      return;
    }
    const { obstacles, navigation } = this.planningLayoutFor(group.factionId, group);
    const route = planFormationRoute(
      group.centroid,
      order.destinationMeters,
      group.offsets,
      this.scenario.arenaBoundsMeters,
      obstacles,
      navigation,
    );
    group.route = route ?? [];
    group.movement = route
      ? {
          status: route.length === 0 ? 'arrived' : 'moving',
          changedTick: this.currentTick,
          commandId,
        }
      : {
          status: 'blocked',
          changedTick: this.currentTick,
          commandId,
          reason: 'no-route',
        };
  }

  private installReorientation(group: GroupState, target: number, commandId: Identifier): void {
    group.route = [];
    const destinationTurn = group.activeOrder.kind === 'move';
    const ids = destinationTurn ? group.movementMemberIds : group.memberIds;
    if (ids.length === 0 || (!destinationTurn && group.movementMemberIds.length !== ids.length)) {
      group.movement = {
        status: 'blocked',
        reason: 'morale',
        changedTick: this.currentTick,
        commandId,
      };
      return;
    }
    const members = ids.map((id) => this.entityById.get(id)!);
    const { centroid, offsets } = formationGeometry(members);
    const facing =
      group.formation?.facingRadians ??
      (destinationTurn ? group.movementFrameFacingRadians : members[0].facingRadians);
    const turn = shortestFacingTurn(facing, target);
    const memberTurns = members.map((member, index) => {
      const offset = offsets[index];
      return {
        id: member.entityId,
        offset,
        radius: Math.hypot(offset.x, offset.z),
        facing: member.facingRadians,
        turn: shortestFacingTurn(member.facingRadians, target),
      };
    });
    const turnSpan = Math.max(Math.abs(turn), ...memberTurns.map(({ turn }) => Math.abs(turn)));
    group.centroid = centroid;
    group.offsets = offsets;
    group.movement = {
      status: turnSpan === 0 ? 'arrived' : 'moving',
      changedTick: this.currentTick,
      commandId,
    };
    if (turnSpan > 0) {
      group.reorientation = {
        center: centroid,
        facing,
        target,
        turn,
        turnSpan,
        progress: 0,
        members: memberTurns,
      };
    }
  }

  private surfaceTransferCanStop(group: GroupState): boolean {
    const supportIds = new Set(
      group.memberIds.map((id) => this.surfaceAssignments!.get(id)!.supportId),
    );
    const [supportId] = supportIds;
    return (
      supportIds.size === 1 &&
      !this.walkableStructure!.connection(supportId) &&
      !this.surfaceStairReservations(group.factionId).snapshot.some(({ entityId }) =>
        group.memberIds.includes(entityId),
      )
    );
  }

  private canRecoverStagedStairTransfer(group: GroupState, transfer: StairGroupTransfer): boolean {
    return (
      this.scenario.rulesetId === TOWER_COMPANIES_RECOVERY_RULESET_ID &&
      transfer.phase === 'stage' &&
      transfer.leg === 'approach' &&
      transfer.nextMember === 0 &&
      group.memberIds.every(
        (id) => this.surfaceAssignments!.get(id)?.supportId === transfer.sourceId,
      ) &&
      this.surfaceTransferCanStop(group)
    );
  }

  private planStagedStairRecovery(
    group: GroupState,
    transfer: StairGroupTransfer,
    order: MoveOrder,
  ): StairGroupTransfer | RejectionCode {
    if (
      order.destinationSurfaceId !== transfer.sourceId ||
      !this.canRecoverStagedStairTransfer(group, transfer)
    )
      return 'unsupported-order';

    const destinations = this.surfaceGroupDestinationSlots(group, order);
    if (
      !destinations ||
      !group.memberIds.every((id, index) =>
        this.walkableStructure!.restingPointRoute(
          transfer.sourceId,
          this.entityById.get(id)!.positionMeters,
          destinations[index],
          CHARACTER_RADIUS_METERS,
          [],
        ),
      )
    )
      return 'impassable-terrain';

    // A staged company is scattered, so reform each body into its own slot without translating a rigid rank.
    return {
      ...transfer,
      phase: 'reform',
      destinationId: transfer.sourceId,
      nextMember: transfer.members.length,
      members: transfer.members.map((member) => ({
        ...member,
        destination: destinations[group.memberIds.indexOf(member.entityId)],
      })),
    };
  }

  private installSurfaceMovementOrder(
    group: GroupState,
    order: GroupOrder,
    commandId: Identifier,
  ): void {
    const transfer = this.stairGroupTransfers.get(group);
    const recovery =
      order.kind === 'move' && transfer && transfer.destinationId !== order.destinationSurfaceId
        ? this.planStagedStairRecovery(group, transfer, order)
        : undefined;
    if (typeof recovery === 'string') return;
    group.route = [];
    group.passage = undefined;
    group.reformation = undefined;
    group.nextRecoveryTick = undefined;
    if (supportsRaisedBridgeCompaniesRuleset(this.scenario.rulesetId)) {
      const routes = order.kind === 'move' ? this.bridgeCompanyRoutes(group, order)! : [];
      for (const [index, entityId] of group.memberIds.entries()) {
        if (!this.walkableStructure!.connection(this.surfaceAssignments!.get(entityId)!.supportId))
          this.surfaceStairReservations(group.factionId).releaseEntity(entityId);
        if (order.kind === 'move') this.surfaceRoutes.set(entityId, [...routes[index]]);
        else this.surfaceRoutes.delete(entityId);
      }
      group.movement = {
        status:
          order.kind === 'hold'
            ? 'holding'
            : routes.some((route) => route.length > 0)
              ? 'moving'
              : 'arrived',
        changedTick: this.currentTick,
        commandId,
      };
      return;
    }
    if (group.memberIds.length > 1 || transfer) {
      this.surfaceGroupRoutes.delete(group);
      if (order.kind === 'move') {
        if (recovery) this.stairGroupTransfers.set(group, recovery);
        else if (transfer) {
          const slots = this.surfaceGroupDestinationSlots(group, order)!;
          for (const member of transfer.members)
            member.destination = slots[group.memberIds.indexOf(member.entityId)];
        } else {
          const route = this.surfaceGroupRoute(group, order);
          if (route) this.surfaceGroupRoutes.set(group, [...route]);
          else this.stairGroupTransfers.set(group, this.planSurfaceGroupTransfer(group, order)!);
        }
      } else if (transfer && order.kind !== 'hold' && this.surfaceTransferCanStop(group)) {
        this.stairGroupTransfers.delete(group);
        const { centroid, offsets } = formationGeometry(
          group.memberIds.map((id) => this.entityById.get(id)!),
        );
        group.centroid = centroid;
        group.offsets = offsets;
      }
      // A held file keeps any lease it acquired until its moving member clears the landing.
      group.movement = {
        status: order.kind === 'move' ? 'moving' : 'holding',
        changedTick: this.currentTick,
        commandId,
      };
      return;
    }
    const entityId = group.memberIds[0];
    if (order.kind !== 'move') {
      this.surfaceRoutes.delete(entityId);
      if (!this.walkableStructure!.connection(this.surfaceAssignments!.get(entityId)!.supportId))
        this.surfaceStairReservations(group.factionId).releaseEntity(entityId);
      group.movement = { status: 'holding', changedTick: this.currentTick, commandId };
      return;
    }
    const entity = this.entityById.get(entityId)!;
    const assignment = this.surfaceAssignments!.get(entityId)!;
    const destination = this.walkableStructure!.supportPose(
      order.destinationSurfaceId!,
      order.destinationMeters,
      CHARACTER_RADIUS_METERS,
    );
    const route = destination
      ? this.walkableStructure!.route(
          { supportId: assignment.supportId, positionMeters: entity.positionMeters },
          { supportId: order.destinationSurfaceId!, positionMeters: destination },
          CHARACTER_RADIUS_METERS,
        )
      : undefined;
    if (!this.walkableStructure!.connection(assignment.supportId))
      this.surfaceStairReservations(group.factionId).releaseEntity(entityId);
    this.surfaceRoutes.set(entityId, [...(route ?? [])]);
    group.movement = route
      ? {
          status: route.length === 0 ? 'arrived' : 'moving',
          changedTick: this.currentTick,
          commandId,
        }
      : {
          status: 'blocked',
          reason: 'no-route',
          changedTick: this.currentTick,
          commandId,
        };
  }

  private canMoveOnFoot(entity: LivingEntity): boolean {
    return canFollowOrders(entity) && this.isOnFoot(entity.entityId);
  }

  private isOnFoot(entityId: Identifier): boolean {
    return (
      !this.mounts?.has(entityId) &&
      !this.harnesses?.has(entityId) &&
      !this.ferries?.controlsEntity(entityId)
    );
  }

  private canLeaveBloodMark(entity: LivingEntity): boolean {
    if (!this.isOnFoot(entity.entityId)) return false;
    const support = this.surfaceAssignments?.get(entity.entityId)?.supportId;
    if (support && support !== GROUND_SUPPORT_ID)
      return this.walkableStructure?.connection(support) === undefined;
    return (this.terrain?.sample(entity.positionMeters)?.waterDepthMeters ?? 0) === 0;
  }

  private canSetCombatFormation(group: GroupState): boolean {
    return (
      this.movementEnabled &&
      !!this.meleeCombat &&
      !this.walkableStructure &&
      !this.recipientNeedsVoiceDelivery({
        issuerFactionId: group.factionId,
        groupId: group.groupId,
      }) &&
      !this.ferries?.controlsGroup(group.groupId) &&
      !this.ferryCargo?.controlsGroup(group.groupId) &&
      !group.memberIds.some(
        (id) => this.mounts?.has(id) || this.harnesses?.has(id) || this.ferries?.controlsEntity(id),
      )
    );
  }

  private mountedGroupMembers(group: GroupState): Identifier[] {
    return [
      ...this.mountedOnlyGroupMembers(group),
      ...group.memberIds.filter(
        (id) =>
          this.harnesses?.get(id)?.phase === 'harnessed' &&
          canFollowOrders(this.entityById.get(id)!),
      ),
    ];
  }

  private mountedOnlyGroupMembers(group: GroupState): Identifier[] {
    return group.memberIds.filter(
      (id) =>
        this.mounts?.get(id)?.phase === 'mounted' && canFollowOrders(this.entityById.get(id)!),
    );
  }

  private observedMounts(factionId: Identifier): MountAssociation[] {
    if (!this.mounts?.size) return [];
    const visibleHorses = new Set(
      this.animalContacts!.contactsForFaction(factionId)
        .filter((contact) => contact.visibility === 'visible')
        .map((contact) => contact.entityId),
    );
    const observed: MountAssociation[] = [];
    for (const mount of this.mounts.values()) {
      const { riderEntityId, horseEntityId, phase } = mount;
      if (this.entityById.get(riderEntityId)!.factionId === factionId) observed.push(mount);
      else if (
        phase !== 'mounting' &&
        visibleHorses.has(horseEntityId) &&
        this.perceptionFrame!.factionSeesEntity(factionId, riderEntityId)
      )
        observed.push({ riderEntityId, horseEntityId, phase: 'mounted' });
    }
    return observed;
  }

  private observedHarnesses(factionId: Identifier): HarnessAssociation[] {
    if (!this.harnesses?.size) return [];
    const visibleAnimals = new Set(
      this.animalContacts!.contactsForFaction(factionId)
        .filter(({ visibility }) => visibility === 'visible')
        .map(({ entityId }) => entityId),
    );
    const visibleVehicles = new Set(
      this.vehicleContacts!.contactsForFaction(factionId)
        .filter(({ visibility }) => visibility === 'visible')
        .map(({ vehicleId }) => vehicleId),
    );
    const observed: HarnessAssociation[] = [];
    for (const harness of this.harnesses.values()) {
      const driver = this.entityById.get(harness.driverEntityId)!;
      if (driver.factionId === factionId) observed.push(harness);
      else if (
        harness.phase !== 'harnessing' &&
        harness.phase !== 'awaiting-landing' &&
        visibleAnimals.has(harness.horseEntityId) &&
        visibleVehicles.has(harness.vehicleId) &&
        this.perceptionFrame!.factionSeesEntity(factionId, harness.driverEntityId)
      )
        observed.push({
          driverEntityId: harness.driverEntityId,
          horseEntityId: harness.horseEntityId,
          vehicleId: harness.vehicleId,
          phase: 'harnessed',
        });
    }
    return observed;
  }

  private mountOrderIsAvailable(factionId: Identifier, order: MountOrder): boolean {
    const rider = this.entityById.get(order.riderEntityId)!;
    if (this.harnesses?.has(rider.entityId)) return false;
    if (!riderCanMount(rider)) return false;
    const pair = this.mounts!.get(rider.entityId);
    if (order.kind === 'dismount') {
      if (pair?.phase !== 'mounted') return false;
      if (!supportsMountedFordRuleset(this.scenario.rulesetId)) return true;
      const horse = this.animals!.states.find(({ entityId }) => entityId === pair.horseEntityId)!;
      return !this.mountedFordHorseExceedsFootDepth(horse);
    }
    if (
      pair ||
      [...this.mounts!.values()].some(
        ({ horseEntityId }) => horseEntityId === order.horseEntityId,
      ) ||
      [...(this.harnesses?.values() ?? [])].some(
        (harness) => harnessControlsHorse(harness) && harness.horseEntityId === order.horseEntityId,
      )
    )
      return false;
    const horse = this.animals!.states.find(({ entityId }) => entityId === order.horseEntityId);
    return (
      !!horse &&
      this.animalContacts!.contactsForFaction(factionId).some(
        ({ entityId, visibility }) => entityId === horse.entityId && visibility === 'visible',
      ) &&
      this.canBoardHorse(rider, horse)
    );
  }

  private harnessOrderIsAvailable(factionId: Identifier, order: HarnessOrder): boolean {
    const driver = this.entityById.get(order.driverEntityId);
    if (
      !driver?.capabilities.includes('drive-vehicle') ||
      !canFollowOrders(driver) ||
      this.mounts?.has(driver.entityId)
    )
      return false;
    const existing = this.harnesses!.get(driver.entityId);
    if (order.kind === 'unharness') return existing?.phase === 'harnessed';
    if (
      existing ||
      [...this.mounts!.values()].some(
        ({ horseEntityId }) => horseEntityId === order.horseEntityId,
      ) ||
      [...this.harnesses!.values()].some(
        (harness) =>
          (harnessControlsHorse(harness) && harness.horseEntityId === order.horseEntityId) ||
          harness.vehicleId === order.vehicleId,
      )
    )
      return false;
    const horse = this.animals!.states.find(({ entityId }) => entityId === order.horseEntityId);
    const vehicle = this.vehicles!.states.find(({ vehicleId }) => vehicleId === order.vehicleId);
    if (
      !horse ||
      !vehicle ||
      vehicle.factionId !== factionId ||
      vehicle.status === 'destroyed' ||
      !horseAcceptsRider(horse) ||
      horse.speedMetersPerSecond > MAX_BOARDING_SPEED_METERS_PER_SECOND ||
      !this.vehicles!.isCoupledAt(vehicle.vehicleId, horse.positionMeters, horse.facingRadians)
    )
      return false;
    return (
      distanceSquared(driver.positionMeters, horse.positionMeters) <=
        HARNESS_DISTANCE_METERS ** 2 &&
      distanceSquared(driver.positionMeters, vehicle.positionMeters) <=
        HARNESS_DISTANCE_METERS ** 2 &&
      this.draftAccessIsClear(driver.entityId, horse.entityId, vehicle.vehicleId, {
        from: driver.positionMeters,
        to: vehicle.positionMeters,
      }) &&
      this.animalContacts!.contactsForFaction(factionId).some(
        ({ entityId, visibility }) => entityId === horse!.entityId && visibility === 'visible',
      ) &&
      this.vehicleContacts!.contactsForFaction(factionId).some(
        ({ vehicleId, visibility }) => vehicleId === vehicle!.vehicleId && visibility === 'visible',
      )
    );
  }

  private draftAccessIsClear(
    driverId: Identifier,
    horseId: Identifier,
    vehicleId: Identifier,
    sweep: Segment,
  ): boolean {
    return (
      this.staticMovementSweepIsClear(sweep) &&
      !this.animals!.blocksSweep(sweep, CHARACTER_RADIUS_METERS, horseId) &&
      !this.vehicles!.blocksSweep(sweep, CHARACTER_RADIUS_METERS, vehicleId) &&
      this.entities.every(
        ({ entityId, positionMeters }) =>
          entityId === driverId ||
          !segmentsWithinDistance(
            sweep,
            { from: positionMeters, to: positionMeters },
            CHARACTER_RADIUS_METERS * 2,
          ),
      )
    );
  }

  private canBoardHorse(rider: LivingEntity, horse: AnimalReplayState): boolean {
    return (
      riderCanMount(rider) &&
      horseAcceptsRider(horse) &&
      horse.speedMetersPerSecond <= MAX_BOARDING_SPEED_METERS_PER_SECOND &&
      distanceSquared(rider.positionMeters, horse.positionMeters) <= MOUNT_DISTANCE_METERS ** 2 &&
      this.mountAccessIsClear(rider.entityId, horse.entityId, {
        from: rider.positionMeters,
        to: horse.positionMeters,
      })
    );
  }

  private mountAccessIsClear(riderId: Identifier, horseId: Identifier, sweep: Segment): boolean {
    if (
      !this.staticMovementSweepIsClear(sweep) ||
      this.animals!.blocksSweep(sweep, CHARACTER_RADIUS_METERS, horseId) ||
      this.vehicles?.blocksSweep(sweep, CHARACTER_RADIUS_METERS)
    )
      return false;
    return !this.entities.some(
      ({ entityId, positionMeters }) =>
        entityId !== riderId &&
        (!this.mounts!.has(entityId) || this.mounts!.get(entityId)!.phase === 'mounting') &&
        segmentsWithinDistance(
          sweep,
          { from: positionMeters, to: positionMeters },
          CHARACTER_RADIUS_METERS * 2,
        ),
    );
  }

  private mountLanding(
    rider: LivingEntity,
    horse: AnimalReplayState,
    forced: boolean,
  ): PositionMeters | undefined {
    const radius =
      animalProfile(horse.profileId).body.clearanceRadiusMeters + CHARACTER_RADIUS_METERS + 0.06;
    const angles = [
      Math.PI / 2,
      -Math.PI / 2,
      Math.PI,
      0,
      Math.PI * 0.75,
      -Math.PI * 0.75,
      Math.PI * 0.25,
      -Math.PI * 0.25,
    ];
    for (const distance of forced ? [radius, radius + 0.5, radius + 1] : [radius]) {
      for (const angle of angles) {
        const facing = horse.facingRadians + angle;
        const point = {
          x: horse.positionMeters.x + Math.sin(facing) * distance,
          z: horse.positionMeters.z + Math.cos(facing) * distance,
        };
        if (
          this.mountAccessIsClear(rider.entityId, horse.entityId, {
            from: horse.positionMeters,
            to: point,
          })
        )
          return this.groundPosition(point);
      }
    }
  }

  private mountedFordHorseExceedsFootDepth(horse: AnimalReplayState): boolean {
    const point = { x: horse.positionMeters.x, z: horse.positionMeters.z };
    return !this.terrain!.inspectSweep(
      { from: point, to: point },
      INFANTRY_TRAVERSAL_PROFILE,
      this.groundWetness,
    ).traversable;
  }

  private strandedRiderPosition(
    rider: LivingEntity,
    horse: AnimalReplayState,
  ): PositionMeters | undefined {
    const radius =
      animalProfile(horse.profileId).body.clearanceRadiusMeters + CHARACTER_RADIUS_METERS + 0.06;
    const relaxedWaterProfile = {
      ...INFANTRY_TRAVERSAL_PROFILE,
      maxWadingDepthMeters: 10,
    };
    const angles = [
      Math.PI / 2,
      -Math.PI / 2,
      Math.PI,
      0,
      Math.PI * 0.75,
      -Math.PI * 0.75,
      Math.PI * 0.25,
      -Math.PI * 0.25,
    ];
    for (const distance of [radius, radius + 0.5, radius + 1]) {
      for (const angle of angles) {
        const facing = horse.facingRadians + angle;
        const point = {
          x: horse.positionMeters.x + Math.sin(facing) * distance,
          z: horse.positionMeters.z + Math.cos(facing) * distance,
        };
        const sweep = {
          from: { x: horse.positionMeters.x, z: horse.positionMeters.z },
          to: point,
        };
        if (!pointInside(this.scenario.arenaBoundsMeters, point)) continue;
        if (!this.physicalLayout.navigation!.sweepClearsObstacles(sweep)) continue;
        if (!this.terrain!.inspectSweep(sweep, relaxedWaterProfile, this.groundWetness).traversable)
          continue;
        if (
          this.staticQueries?.liftedSweepIsClear &&
          !this.staticQueries.liftedSweepIsClear(this.terrain!.splitGroundSegment(sweep))
        )
          continue;
        if (this.animals!.blocksSweep(sweep, CHARACTER_RADIUS_METERS, horse.entityId)) continue;
        if (this.vehicles?.blocksSweep(sweep, CHARACTER_RADIUS_METERS)) continue;
        if (
          this.entities.some(
            ({ entityId, positionMeters }) =>
              entityId !== rider.entityId &&
              segmentsWithinDistance(
                sweep,
                { from: positionMeters, to: positionMeters },
                CHARACTER_RADIUS_METERS * 2,
              ),
          )
        )
          continue;
        return this.groundPosition(point);
      }
    }
  }

  private completeMountOrder(
    riderId: Identifier,
    outcomes: CommandOutcome[],
    reason?: 'mount-unavailable' | 'battle-ended',
  ): void {
    const entry = this.mountOrders.get(riderId);
    if (entry?.outcome.status !== 'accepted') return;
    this.mountOrders.delete(riderId);
    const outcome: CommandOutcome = {
      schemaVersion: SCHEMA_VERSION,
      commandId: entry.command.commandId,
      acceptedTick: entry.outcome.acceptedTick,
      sequence: entry.outcome.sequence,
      ...(reason
        ? { status: 'cancelled', cancelledTick: this.currentTick, reason }
        : { status: 'executed', executeTick: this.currentTick }),
    };
    this.updateOutcome(entry, outcome);
    outcomes.push(outcome);
  }

  private completeVoiceOrder(
    factionId: Identifier,
    commandId: Identifier,
    outcomes: CommandOutcome[],
    reason?:
      | 'commander-unavailable'
      | 'receiver-unavailable'
      | 'delivery-unavailable'
      | 'delivery-failed'
      | 'delivery-cancelled'
      | 'battle-ended',
  ): void {
    const key = cacheKey(factionId, commandId);
    const entry = this.voiceOrderEntries.get(key);
    if (!entry) return;
    this.voiceOrderEntries.delete(key);
    if (entry.outcome.status !== 'accepted') return;
    const outcome: CommandOutcome = {
      schemaVersion: SCHEMA_VERSION,
      commandId,
      acceptedTick: entry.outcome.acceptedTick,
      sequence: entry.outcome.sequence,
      ...(reason
        ? { status: 'cancelled', cancelledTick: this.currentTick, reason }
        : { status: 'executed', executeTick: this.currentTick }),
    };
    this.updateOutcome(entry, outcome);
    outcomes.push(outcome);
  }

  private completeCourierOrder(
    factionId: Identifier,
    commandId: Identifier,
    outcomes: CommandOutcome[],
    reason?:
      | 'commander-unavailable'
      | 'courier-unavailable'
      | 'receiver-unavailable'
      | 'delivery-unavailable'
      | 'delivery-failed'
      | 'delivery-cancelled'
      | 'battle-ended',
  ): void {
    const key = cacheKey(factionId, commandId);
    const entry = this.courierOrderEntries.get(key);
    if (!entry) return;
    this.courierOrderEntries.delete(key);
    if (entry.outcome.status !== 'accepted') return;
    const outcome: CommandOutcome = {
      schemaVersion: SCHEMA_VERSION,
      commandId,
      acceptedTick: entry.outcome.acceptedTick,
      sequence: entry.outcome.sequence,
      ...(reason
        ? { status: 'cancelled', cancelledTick: this.currentTick, reason }
        : { status: 'executed', executeTick: this.currentTick }),
    };
    this.updateOutcome(entry, outcome);
    outcomes.push(outcome);
  }

  private completeFerryOrder(
    vesselId: Identifier,
    outcomes: CommandOutcome[],
    reason?: 'ferry-unavailable' | 'battle-ended' | 'superseded',
  ): void {
    const entry = this.ferryOrders.get(vesselId);
    if (entry?.outcome.status !== 'accepted') return;
    this.ferryOrders.delete(vesselId);
    const outcome: CommandOutcome = {
      schemaVersion: SCHEMA_VERSION,
      commandId: entry.command.commandId,
      acceptedTick: entry.outcome.acceptedTick,
      sequence: entry.outcome.sequence,
      ...(reason
        ? { status: 'cancelled', cancelledTick: this.currentTick, reason }
        : { status: 'executed', executeTick: this.currentTick }),
    };
    this.updateOutcome(entry, outcome);
    outcomes.push(outcome);
  }

  private completeFerryCargoOrder(
    vesselId: Identifier,
    outcomes: CommandOutcome[],
    reason?: 'ferry-unavailable' | 'battle-ended' | 'superseded',
  ): void {
    const entry = this.ferryCargoOrders.get(vesselId);
    if (entry?.outcome.status !== 'accepted') return;
    this.ferryCargoOrders.delete(vesselId);
    const outcome: CommandOutcome = {
      schemaVersion: SCHEMA_VERSION,
      commandId: entry.command.commandId,
      acceptedTick: entry.outcome.acceptedTick,
      sequence: entry.outcome.sequence,
      ...(reason
        ? { status: 'cancelled', cancelledTick: this.currentTick, reason }
        : { status: 'executed', executeTick: this.currentTick }),
    };
    this.updateOutcome(entry, outcome);
    outcomes.push(outcome);
  }

  private clearMountedWaypointPlan(group: GroupState, commandId: Identifier): void {
    if (!supportsMountedPassageWaypoints(this.scenario.rulesetId) || !group.waypointCommandId)
      return;
    group.activeOrder = { kind: 'hold' };
    this.installMovementOrder(group, group.activeOrder, commandId);
  }

  private advanceMountTransitions(outcomes: CommandOutcome[]): void {
    const horses = new Map(this.animals!.states.map((state) => [state.entityId, state]));
    const strandedRiders: Identifier[] = [];
    for (const [id, pair] of this.mounts!) {
      const rider = this.entityById.get(id)!;
      const horse = horses.get(pair.horseEntityId)!;
      const forced = !riderCanMount(rider) || !horseAcceptsRider(horse);
      const ready = pair.completeTick !== undefined && this.currentTick >= pair.completeTick;
      if (pair.phase === 'mounting') {
        if (forced || !this.canBoardHorse(rider, horse)) {
          this.mounts!.delete(id);
          this.completeMountOrder(id, outcomes, 'mount-unavailable');
        } else if (ready) {
          this.mounts!.set(id, {
            riderEntityId: id,
            horseEntityId: horse.entityId,
            phase: 'mounted',
          });
          seatRider(rider, horse);
          this.completeMountOrder(id, outcomes);
        }
      } else if (
        forced ||
        (pair.phase === 'dismounting' &&
          ready &&
          horse.speedMetersPerSecond <= MAX_BOARDING_SPEED_METERS_PER_SECOND)
      ) {
        if (forced && supportsMountedPassageWaypoints(this.scenario.rulesetId)) {
          const group = [...this.groups.values()].find(({ memberIds }) => memberIds.includes(id));
          if (group?.waypointCommandId)
            this.clearMountedWaypointPlan(group, group.waypointCommandId);
        }
        const landing = this.mountLanding(rider, horse, forced);
        if (landing) {
          this.mounts!.delete(id);
          rider.positionMeters = landing;
          this.completeMountOrder(id, outcomes, forced ? 'mount-unavailable' : undefined);
        } else if (
          forced &&
          supportsMountedFordRuleset(this.scenario.rulesetId) &&
          this.mountedFordHorseExceedsFootDepth(horse)
        ) {
          const strandedPosition = this.strandedRiderPosition(rider, horse);
          if (strandedPosition) {
            this.mounts!.delete(id);
            rider.positionMeters = strandedPosition;
            rider.condition = {
              ...(rider.condition ?? { stamina: 0, wounds: [] }),
              bloodLossFraction: rider.condition?.bloodLossFraction ?? 1,
              incapacitated: true,
            };
            strandedRiders.push(id);
            this.completeMountOrder(id, outcomes, 'mount-unavailable');
          } else {
            this.mounts!.set(id, {
              riderEntityId: id,
              horseEntityId: horse.entityId,
              phase: 'dismounting',
              completeTick: this.currentTick + 1,
            });
            this.completeMountOrder(id, outcomes, 'mount-unavailable');
          }
        } else if (forced) {
          this.mounts!.set(id, {
            riderEntityId: id,
            horseEntityId: horse.entityId,
            phase: 'dismounting',
            completeTick: this.currentTick + 1,
          });
          this.completeMountOrder(id, outcomes, 'mount-unavailable');
        } else {
          this.mounts!.set(id, {
            riderEntityId: id,
            horseEntityId: horse.entityId,
            phase: 'mounted',
          });
          this.completeMountOrder(id, outcomes, 'mount-unavailable');
        }
      }
      if (this.mounts!.get(id)?.phase !== pair.phase) this.changedMountRiders.add(id);
    }
    if (strandedRiders.length) this.removeIncapacitatedMembers(strandedRiders.sort());
  }

  private completeHarnessOrder(
    driverId: Identifier,
    outcomes: CommandOutcome[],
    reason?: 'harness-unavailable' | 'battle-ended',
  ): void {
    const entry = this.harnessOrders.get(driverId);
    if (entry?.outcome.status !== 'accepted') return;
    this.harnessOrders.delete(driverId);
    const outcome: CommandOutcome = {
      schemaVersion: SCHEMA_VERSION,
      commandId: entry.command.commandId,
      acceptedTick: entry.outcome.acceptedTick,
      sequence: entry.outcome.sequence,
      ...(reason
        ? { status: 'cancelled', cancelledTick: this.currentTick, reason }
        : { status: 'executed', executeTick: this.currentTick }),
    };
    this.updateOutcome(entry, outcome);
    outcomes.push(outcome);
  }

  private seatDraftDriver(driver: LivingEntity, vehicle: VehicleReplayState): void {
    driver.positionMeters = draftSeatPosition(vehicle);
    driver.facingRadians = vehicle.facingRadians;
  }

  private draftLanding(
    driver: LivingEntity,
    horse: AnimalReplayState,
    vehicle: VehicleReplayState,
  ): PositionMeters | undefined {
    const body = vehicleProfile(vehicle.profileId).body;
    const radius = Math.hypot(body.lengthMeters / 2, body.widthMeters / 2);
    for (const angle of [Math.PI / 2, -Math.PI / 2, Math.PI]) {
      const facing = vehicle.facingRadians + angle;
      const point = {
        x: vehicle.positionMeters.x + Math.sin(facing) * (radius + CHARACTER_RADIUS_METERS + 0.1),
        z: vehicle.positionMeters.z + Math.cos(facing) * (radius + CHARACTER_RADIUS_METERS + 0.1),
      };
      const sweep = { from: point, to: point };
      if (
        this.staticMovementSweepIsClear(sweep) &&
        !this.animals!.blocksSweep(sweep, CHARACTER_RADIUS_METERS, horse.entityId) &&
        !this.vehicles!.blocksSweep(sweep, CHARACTER_RADIUS_METERS, vehicle.vehicleId) &&
        this.entities.every(
          ({ entityId, positionMeters }) =>
            entityId === driver.entityId ||
            !segmentsWithinDistance(
              sweep,
              { from: positionMeters, to: positionMeters },
              CHARACTER_RADIUS_METERS * 2,
            ),
        )
      )
        return this.groundPosition(point);
    }
  }

  private advanceHarnessTransitions(outcomes: CommandOutcome[]): void {
    const horses = new Map(this.animals!.states.map((state) => [state.entityId, state]));
    const vehicles = new Map(this.vehicles!.states.map((state) => [state.vehicleId, state]));
    for (const [driverId, harness] of this.harnesses!) {
      const driver = this.entityById.get(driverId)!;
      const horse = horses.get(harness.horseEntityId)!;
      const vehicle = vehicles.get(harness.vehicleId)!;
      const forced =
        !driver.capabilities.includes('drive-vehicle') ||
        !canFollowOrders(driver) ||
        !horseAcceptsRider(horse) ||
        vehicle.status === 'destroyed';
      const ready = harness.completeTick !== undefined && this.currentTick >= harness.completeTick;
      if (harness.phase === 'awaiting-landing') {
        const landing = this.draftLanding(driver, horse, vehicle);
        if (landing) {
          this.harnesses!.delete(driverId);
          driver.positionMeters = landing;
          this.changedMountRiders.add(driverId);
        }
        continue;
      }
      if (harness.phase === 'harnessing') {
        const aligned = this.vehicles!.isCoupledAt(
          vehicle.vehicleId,
          horse.positionMeters,
          horse.facingRadians,
        );
        const access = this.draftAccessIsClear(driverId, horse.entityId, vehicle.vehicleId, {
          from: driver.positionMeters,
          to: vehicle.positionMeters,
        });
        const near =
          distanceSquared(driver.positionMeters, horse.positionMeters) <=
            HARNESS_DISTANCE_METERS ** 2 &&
          distanceSquared(driver.positionMeters, vehicle.positionMeters) <=
            HARNESS_DISTANCE_METERS ** 2;
        if (forced || !aligned || !access || !near) {
          this.harnesses!.delete(driverId);
          this.completeHarnessOrder(driverId, outcomes, 'harness-unavailable');
        } else if (ready) {
          this.harnesses!.set(driverId, {
            driverEntityId: driverId,
            horseEntityId: horse.entityId,
            vehicleId: vehicle.vehicleId,
            phase: 'harnessed',
          });
          this.seatDraftDriver(driver, vehicle);
          this.completeHarnessOrder(driverId, outcomes);
        }
        if (this.harnesses!.get(driverId)?.phase !== harness.phase)
          this.changedMountRiders.add(driverId);
        continue;
      }
      if (
        !forced &&
        !(
          harness.phase === 'unharnessing' &&
          ready &&
          horse.speedMetersPerSecond <= MAX_BOARDING_SPEED_METERS_PER_SECOND
        )
      )
        continue;
      const landing = this.draftLanding(driver, horse, vehicle);
      if (forced) this.vehicles!.stop(vehicle.vehicleId);
      if (landing) {
        this.harnesses!.delete(driverId);
        driver.positionMeters = landing;
        this.vehicles!.stop(vehicle.vehicleId);
        this.completeHarnessOrder(driverId, outcomes, forced ? 'harness-unavailable' : undefined);
      } else if (forced) {
        this.harnesses!.set(driverId, {
          driverEntityId: driverId,
          horseEntityId: horse.entityId,
          vehicleId: vehicle.vehicleId,
          phase: 'awaiting-landing',
        });
        this.completeHarnessOrder(driverId, outcomes, 'harness-unavailable');
      } else {
        this.harnesses!.set(driverId, {
          driverEntityId: driverId,
          horseEntityId: horse.entityId,
          vehicleId: vehicle.vehicleId,
          phase: 'harnessed',
        });
        this.completeHarnessOrder(driverId, outcomes, 'harness-unavailable');
      }
      if (this.harnesses!.get(driverId)?.phase !== harness.phase)
        this.changedMountRiders.add(driverId);
    }
  }

  private installMountedDestinations(group: GroupState, order: GroupOrder): void {
    this.mountedDestinations.delete(group);
    if (order.kind !== 'move' && order.kind !== 'form') return;
    const destinations = this.mountedDestinationSlots(group, order);
    if (destinations.size) this.mountedDestinations.set(group, destinations);
  }

  private mountedDestinationSlots(
    group: GroupState,
    order: Extract<GroupOrder, { kind: 'move' | 'form' }>,
  ): Map<Identifier, GroundPointMeters> {
    const ids = this.mountedGroupMembers(group);
    if (ids.length === 0) return new Map();
    const center = order.kind === 'move' ? order.destinationMeters : group.centroid;
    const facing =
      order.kind === 'form'
        ? order.formation.facingRadians
        : normalizedTravelFacing(group.centroid, center);
    const files = Math.min(
      ids.length,
      order.kind === 'form'
        ? order.formation.filesPerRank
        : (group.formation?.filesPerRank ?? Math.ceil(Math.sqrt(ids.length))),
    );
    const footDepth = group.offsets.reduce(
      (depth, offset) =>
        group.movementMemberIds.length > 0
          ? Math.max(depth, -offset.x * Math.sin(facing) - offset.z * Math.cos(facing))
          : 0,
      0,
    );
    return new Map(
      ids.map((id, index) => [
        id,
        mountedSlot(center, facing, index, files, group.movementMemberIds.length > 0, footDepth),
      ]),
    );
  }

  private mountedFordDestinationRejection(
    group: GroupState,
    destination: GroundPointMeters,
  ): RejectionCode | undefined {
    const slots = this.mountedDestinationSlots(group, {
      kind: 'move',
      destinationMeters: destination,
    });
    const horses = new Map(this.animals!.states.map((horse) => [horse.entityId, horse]));
    for (const [riderId, slot] of slots) {
      const rider = this.entityById.get(riderId)!;
      const horse = horses.get(this.mounts!.get(riderId)!.horseEntityId)!;
      const rejection = moveDestinationRejection(
        slot,
        [{ x: 0, z: 0 }],
        this.scenario.arenaBoundsMeters,
        this.terrain,
        mountedFordTraversalProfile(
          horse.profileId,
          riderLoadKilograms(rider),
          horse.injuryFraction,
        ),
      );
      if (rejection) return rejection;
    }
  }

  private mountedChargeRiderLoad(rider: LivingEntity): number {
    return riderLoadKilograms(rider) + (this.mountedChargeLoads.get(rider.entityId) ?? 0);
  }

  private mountedAttackRider(group: GroupState): LivingEntity | undefined {
    if (group.memberIds.length !== 1) return undefined;
    const rider = this.entityById.get(group.memberIds[0])!;
    const mount = this.mounts?.get(rider.entityId);
    if (
      mount?.phase !== 'mounted' ||
      rider.speciesId !== 'human' ||
      !canEngage(rider) ||
      !hasMountedAttackWeapon(rider) ||
      this.animals!.states.some(
        (horse) => horse.entityId === mount.horseEntityId && horse.activity === 'incapacitated',
      )
    )
      return undefined;
    return rider;
  }

  private refreshMountedAttacks(sight: VisualFrame | undefined, steer: boolean): void {
    for (const group of this.groups.values()) {
      if (!group.mountedAttackTargetId) continue;
      const rider = this.mountedAttackRider(group);
      const contact =
        rider &&
        sight &&
        this.visibleMountedAttackContact(group.factionId, group.mountedAttackTargetId, sight);
      if (!rider || !contact) {
        this.installMovementOrder(group, group.activeOrder, group.movement!.commandId!);
        this.updateMountedProgress(group, 'holding');
        continue;
      }
      if (!steer) continue;
      const target = contact.positionMeters;
      const direction =
        distanceSquared(target, rider.positionMeters) > 1e-8
          ? normalizedTravelFacing(target, rider.positionMeters)
          : rider.facingRadians + Math.PI;
      const horseRadius = animalProfile('horse-v1').body.clearanceRadiusMeters;
      const angles = [
        0,
        Math.PI / 6,
        -Math.PI / 6,
        Math.PI / 3,
        -Math.PI / 3,
        Math.PI / 2,
        -Math.PI / 2,
        Math.PI,
      ];
      const destination = angles
        .map((offset) => ({
          x: target.x + Math.sin(direction + offset) * MOUNTED_ATTACK_STANDOFF_METERS,
          z: target.z + Math.cos(direction + offset) * MOUNTED_ATTACK_STANDOFF_METERS,
        }))
        .find((point) =>
          staticSweepIsClear(
            { from: point, to: point, deviationMeters: horseRadius - CHARACTER_RADIUS_METERS },
            this.scenario.arenaBoundsMeters,
            this.physicalLayout.obstacles,
          ),
        );
      if (destination)
        this.mountedDestinations.set(group, new Map([[rider.entityId, destination]]));
      else this.mountedDestinations.delete(group);
      group.mountedAttackFacingRadians = normalizedTravelFacing(
        destination ?? rider.positionMeters,
        target,
      );
    }
  }

  private ridingInputs(): ReadonlyMap<Identifier, AnimalRidingInput> | undefined {
    if (!this.mounts?.size && !this.harnesses?.size && !this.warDogs) return undefined;
    const inputs = new Map<Identifier, AnimalRidingInput>();
    if (this.warDogs) {
      const ambientSightRange = this.environment!.current.ambientSightRangeMeters;
      const dynamicSight = vehicleSightConditions(this.vehicles?.states ?? [], this.fireSight);
      const dogControls = this.warDogs.controls(
        this.currentTick,
        this.entityById,
        this.animals!.states,
        this.entities,
        (dog, target) =>
          animalSeesPoint(
            dog,
            animalProfile(dog.profileId),
            { ...target.positionMeters, y: target.positionMeters.y + 1.1 },
            this.visibilityGeometry!,
            ambientSightRange,
            dynamicSight,
          ),
      );
      for (const [dogId, control] of dogControls) inputs.set(dogId, control);
    }
    for (const pair of this.mounts?.values() ?? []) {
      const rider = this.entityById.get(pair.riderEntityId)!;
      const horse = this.animals!.states.find(({ entityId }) => entityId === pair.horseEntityId)!;
      inputs.set(pair.horseEntityId, {
        gait: 'walk',
        riderLoadKg: pair.phase === 'mounting' ? 0 : this.mountedChargeRiderLoad(rider),
        holding: pair.phase !== 'mounted',
        ...(this.scenario.rulesetId === MOUNTED_CHARGE_RULESET_ID
          ? { loadSensitiveBraking: true }
          : {}),
        ...(supportsMountedFordRuleset(this.scenario.rulesetId) && pair.phase !== 'mounting'
          ? {
              traversalProfile: mountedFordTraversalProfile(
                horse.profileId,
                riderLoadKilograms(rider),
                horse.injuryFraction,
              ),
            }
          : {}),
      });
    }
    for (const harness of this.harnesses?.values() ?? []) {
      if (!harnessControlsHorse(harness)) continue;
      const driver = this.entityById.get(harness.driverEntityId)!;
      const vehicle = this.vehicles!.states.find(
        ({ vehicleId }) => vehicleId === harness.vehicleId,
      )!;
      const horse = this.animals!.states.find(
        ({ entityId }) => entityId === harness.horseEntityId,
      )!;
      const routeObstacles = observedParkedVehicleObstacles(
        this.vehicleContacts!.contactsForFaction(driver.factionId).filter(
          ({ vehicleId }) => vehicleId !== harness.vehicleId,
        ),
      );
      inputs.set(harness.horseEntityId, {
        gait: 'walk',
        riderLoadKg: harness.phase === 'harnessing' ? 0 : riderLoadKilograms(driver),
        holding: harness.phase !== 'harnessed',
        ...(harness.phase !== 'harnessing'
          ? {
              draft: {
                loadKg: this.vehicles!.totalDraftMassKilograms(harness.vehicleId),
                navigationKey: `${vehicle.profileId}:${canonicalJson(routeObstacles)}`,
                traversalProfile: draftRouteTraversalProfile(
                  vehicle.profileId,
                  animalProfile(horse.profileId).body.clearanceRadiusMeters,
                ),
                routeObstacles,
                ...this.vehicles!.draftLimits(harness.vehicleId),
                terrainSpeedFactor: (sweep, facingRadians) =>
                  this.vehicles!.coupledTerrainSpeedFactor(
                    harness.vehicleId,
                    sweep,
                    facingRadians,
                    this.groundWetness,
                  ),
                canCommit: (sweep, facingRadians, animalInputs) =>
                  this.vehicles!.canCommitCoupledSweep(harness.vehicleId, sweep, facingRadians, {
                    ignoredWarriorId: harness.driverEntityId,
                    ignoredHorseId: harness.horseEntityId,
                    groundWetnessFraction: animalInputs.groundWetnessFraction,
                    warriorStarts: animalInputs.warriorStarts,
                    warriorSweeps: animalInputs.warriorSweeps,
                    animalBlocksSweep: (candidate, radius, ignoredAnimalId) =>
                      this.animals!.blocksSweep(candidate, radius, ignoredAnimalId),
                  }),
                commit: (horsePosition, facingRadians, speedMetersPerSecond) =>
                  this.vehicles!.commitCoupledSweep(
                    harness.vehicleId,
                    horsePosition,
                    facingRadians,
                    speedMetersPerSecond,
                  ),
                stop: () => this.vehicles!.stop(harness.vehicleId),
              },
            }
          : {}),
      });
    }
    for (const group of this.groups.values()) {
      for (const id of this.mountedGroupMembers(group)) {
        const pair = this.mounts?.get(id) ?? this.harnesses?.get(id);
        if (!pair) continue;
        const destinationMeters = this.mountedDestinations.get(group)?.get(id);
        const order = group.activeOrder;
        inputs.set(pair.horseEntityId, {
          ...inputs.get(pair.horseEntityId)!,
          gait: this.harnesses?.has(id)
            ? order.kind === 'move' && !isWithdrawal(order)
              ? 'trot'
              : 'walk'
            : isCharge(order)
              ? 'canter'
              : group.mountedAttackTargetId || (order.kind === 'move' && !isWithdrawal(order))
                ? 'trot'
                : 'walk',
          destinationMeters,
          ...(order.kind === 'form' ? { facingRadians: order.formation.facingRadians } : {}),
          ...(group.mountedAttackFacingRadians !== undefined
            ? { facingRadians: group.mountedAttackFacingRadians }
            : {}),
        });
      }
    }
    if (this.mountedPassageTraffic) this.applyMountedPassageHolds(inputs);
    return inputs;
  }

  private applyMountedPassageHolds(inputs: Map<Identifier, AnimalRidingInput>): void {
    const horses = this.animals!.states;
    const horseById = new Map(horses.map((horse) => [horse.entityId, horse]));
    const activeFootFactions = new Set<Identifier>();
    const intents: MountedPassageIntent[] = [];
    for (const group of this.groups.values()) {
      if (group.activeOrder.kind !== 'move') continue;
      if (group.movementMemberIds.length && group.movement?.status !== 'arrived')
        activeFootFactions.add(group.factionId);
      const commandId =
        this.canEditMountedWaypoints(group) && group.waypointCommandId
          ? (group.moveWaypointRefs?.[0]?.commandId ?? group.movement?.commandId)
          : group.movement?.commandId;
      if (!commandId || group.memberIds.length !== 1) continue;
      const pair = this.mounts!.get(group.memberIds[0]);
      if (pair?.phase !== 'mounted') continue;
      const horse = horseById.get(pair.horseEntityId);
      const riding = inputs.get(pair.horseEntityId);
      if (!horse || riding?.holding || !riding?.traversalProfile || !riding.destinationMeters)
        continue;
      intents.push({
        factionId: group.factionId,
        horse,
        commandId,
        readyTick: group.trafficReadyTick ?? this.currentTick,
        destinationMeters: riding.destinationMeters,
        profile: riding.traversalProfile,
      });
    }
    const waiting = this.mountedPassageTraffic!.update(
      intents,
      horses,
      activeFootFactions,
      this.groundWetness,
    );
    for (const horseId of waiting) inputs.set(horseId, { ...inputs.get(horseId)!, holding: true });
  }

  private leadingInputs(
    starts: ReadonlyMap<Identifier, GroundPointMeters>,
    accepted: Map<Identifier, Segment>,
  ): ReadonlyMap<Identifier, AnimalLeadInput> | undefined {
    if (!this.packDelivery) return undefined;
    const camelId = this.packDelivery.definition.camelId;
    const handlerId = this.packDelivery.definition.handlerId;
    const handler = this.entityById.get(handlerId)!;
    const from = starts.get(handlerId)!;
    let pending: Segment | undefined;
    const input = this.packDelivery.leadingInput({
      maximumTurnRadiansPerSecond: 0.4,
      canCommit: (camelSweep, facingRadians) => {
        const to = this.packDelivery!.handlerPositionFor({
          positionMeters: this.groundPosition(camelSweep.to),
          facingRadians,
        });
        const handlerSweep = { from, to };
        const leadSegment = { from: to, to: camelSweep.to };
        const maximumStep =
          (this.characterConditionEnabled
            ? characterReadiness(handler.equipment!, handler.condition!, handler.ammunition)
                .movementSpeedMetersPerSecond
            : GROUP_SPEED_METERS_PER_SECOND) / TICK_HZ;
        if (
          Math.hypot(to.x - from.x, to.z - from.z) > maximumStep + 1e-9 ||
          !this.staticMovementSweepIsClear(handlerSweep) ||
          this.physicalLayout.obstacles.some(({ boundsMeters }) =>
            segmentEntersBounds(leadSegment, boundsMeters),
          ) ||
          this.entities.some(
            ({ entityId, positionMeters }) =>
              entityId !== handlerId &&
              segmentsWithinDistance(
                leadSegment,
                { from: positionMeters, to: positionMeters },
                0.1,
              ),
          ) ||
          !sweepClearOfWarriors(
            handlerSweep,
            new Set([handlerId]),
            starts,
            accepted,
            undefined,
            this.vehicles,
          ) ||
          this.animals!.blocksSweep(handlerSweep, CHARACTER_RADIUS_METERS, camelId)
        )
          return false;
        pending = handlerSweep;
        return true;
      },
      commit: (_position, facingRadians) => {
        if (!pending) return;
        handler.positionMeters = this.groundPosition(pending.to);
        handler.facingRadians = facingRadians;
        accepted.set(handlerId, pending);
        const group = [...this.groups.values()].find(({ memberIds }) =>
          memberIds.includes(handlerId),
        );
        if (group) group.centroid = { ...pending.to };
        pending = undefined;
      },
      stop: () => {
        pending = undefined;
      },
    });
    return input ? new Map([[camelId, input]]) : undefined;
  }

  private advancePackHandlerApproach(
    starts: ReadonlyMap<Identifier, GroundPointMeters>,
    accepted: Map<Identifier, Segment>,
  ): void {
    if (
      !this.packDelivery ||
      this.packDelivery.current.led ||
      this.packDelivery.current.phase === 'failed' ||
      this.packDelivery.current.phase === 'delivered'
    )
      return;
    const handlerId = this.packDelivery.definition.handlerId;
    const handler = this.entityById.get(handlerId)!;
    if (handler.condition?.incapacitated) return;
    const camel = this.animals!.states.find(
      ({ entityId }) => entityId === this.packDelivery!.definition.camelId,
    )!;
    const target = this.packDelivery.handlerPositionFor(camel);
    const from = starts.get(handlerId)!;
    const maximumStep =
      (this.characterConditionEnabled
        ? characterReadiness(handler.equipment!, handler.condition!, handler.ammunition)
            .movementSpeedMetersPerSecond
        : GROUP_SPEED_METERS_PER_SECOND) / TICK_HZ;
    const to = stepToward(from, target, maximumStep);
    const sweep = { from, to };
    if (
      !this.staticMovementSweepIsClear(sweep) ||
      !sweepClearOfWarriors(
        sweep,
        new Set([handlerId]),
        starts,
        accepted,
        this.animals,
        this.vehicles,
      )
    )
      return;
    handler.positionMeters = this.groundPosition(to);
    handler.facingRadians = normalizedTravelFacing(from, to);
    accepted.set(handlerId, sweep);
    const group = [...this.groups.values()].find(({ memberIds }) => memberIds.includes(handlerId));
    if (group) group.centroid = { ...to };
  }

  private advancePackDelivery(): void {
    if (!this.packDelivery) return;
    const camel = this.animals!.states.find(
      ({ entityId }) => entityId === this.packDelivery!.definition.camelId,
    )!;
    const handler = this.entityById.get(this.packDelivery.definition.handlerId)!;
    const phase = this.packDelivery.current.phase;
    const location = phase === 'loading' ? 'source' : 'destination';
    const packPoint = this.packDelivery.definition[location].packPositionMeters;
    const transferSweep = { from: packPoint, to: camel.positionMeters };
    const transferPathClear =
      this.staticMovementSweepIsClear(transferSweep) &&
      !this.entities.some(
        ({ entityId, positionMeters }) =>
          entityId !== handler.entityId &&
          segmentsWithinDistance(
            transferSweep,
            { from: positionMeters, to: positionMeters },
            CHARACTER_RADIUS_METERS * 2,
          ),
      ) &&
      !this.animals!.blocksSweep(transferSweep, CHARACTER_RADIUS_METERS, camel.entityId);
    const packFootprintClear =
      this.animals!.cargoPointIsValid(camel.entityId, packPoint, 0.82) &&
      !this.entities.some(
        ({ entityId, positionMeters }) =>
          entityId !== handler.entityId &&
          Math.hypot(positionMeters.x - packPoint.x, positionMeters.z - packPoint.z) <
            0.82 + CHARACTER_RADIUS_METERS,
      ) &&
      !this.animals!.blocksSweep({ from: packPoint, to: packPoint }, 0.82, camel.entityId);
    const loadedEnvelopeClear =
      phase !== 'loading' ||
      (this.animals!.cargoClearanceIsValid(
        camel.entityId,
        DROMEDARY_LOADED_CLEARANCE_RADIUS_METERS,
      ) &&
        !this.entities.some(({ positionMeters }) =>
          segmentsWithinDistance(
            { from: camel.positionMeters, to: camel.positionMeters },
            { from: positionMeters, to: positionMeters },
            DROMEDARY_LOADED_CLEARANCE_RADIUS_METERS + CHARACTER_RADIUS_METERS,
          ),
        ) &&
        !this.animals!.blocksSweep(
          { from: camel.positionMeters, to: camel.positionMeters },
          DROMEDARY_LOADED_CLEARANCE_RADIUS_METERS,
          camel.entityId,
        ));
    const transferClear = transferPathClear && packFootprintClear && loadedEnvelopeClear;
    const leadSegment = { from: handler.positionMeters, to: camel.positionMeters };
    const leadClear =
      !this.physicalLayout.obstacles.some(({ boundsMeters }) =>
        segmentEntersBounds(leadSegment, boundsMeters),
      ) &&
      !this.entities.some(
        ({ entityId, positionMeters }) =>
          entityId !== handler.entityId &&
          segmentsWithinDistance(leadSegment, { from: positionMeters, to: positionMeters }, 0.1),
      ) &&
      !this.animals!.blocksSweep(leadSegment, 0.1, camel.entityId);
    const profile = animalProfile(camel.profileId);
    this.packDelivery.advance(
      this.currentTick,
      camel,
      handler,
      transferClear,
      leadClear,
      profile.condition.flightFearFraction,
      profile.condition.forcedRestStaminaFraction,
    );
    this.animals!.setCargoLoad(camel.entityId, this.packDelivery.current.location === 'saddle');
  }

  private refreshMountedPoses(): void {
    if (!this.mounts?.size && !this.harnesses?.size) return;
    const horses = new Map(this.animals!.states.map((state) => [state.entityId, state]));
    for (const pair of this.mounts?.values() ?? []) {
      if (pair.phase === 'mounting') continue;
      seatRider(this.entityById.get(pair.riderEntityId)!, horses.get(pair.horseEntityId)!);
    }
    const vehicles = new Map(this.vehicles?.states.map((state) => [state.vehicleId, state]));
    for (const harness of this.harnesses?.values() ?? []) {
      if (harness.phase === 'harnessing') continue;
      this.seatDraftDriver(
        this.entityById.get(harness.driverEntityId)!,
        vehicles.get(harness.vehicleId)!,
      );
    }
    for (const group of this.groups.values()) {
      const ids = this.mountedGroupMembers(group);
      if (!ids.length) {
        this.mountedProgress.delete(group);
        continue;
      }
      if (group.movementMemberIds.length === 0)
        group.centroid = formationGeometry(ids.map((id) => this.entityById.get(id)!)).centroid;
      const destinations = this.mountedDestinations.get(group);
      if (!destinations) {
        this.updateMountedProgress(group, 'holding');
        continue;
      }
      const states = ids.map((id) => ({
        horse: horses.get((this.mounts?.get(id) ?? this.harnesses?.get(id))!.horseEntityId)!,
        destination: destinations.get(id),
      }));
      const arrived = states.every(
        ({ horse, destination }) =>
          destination !== undefined &&
          distanceSquared(horse.positionMeters, destination) <= 0.12 ** 2 &&
          horse.speedMetersPerSecond <= MAX_BOARDING_SPEED_METERS_PER_SECOND,
      );
      if (arrived) this.updateMountedProgress(group, 'arrived');
      else if (states.some(({ horse }) => this.mountedPassageTraffic?.isWaiting(horse.entityId)))
        this.updateMountedProgress(group, 'blocked', 'occupied');
      else if (states.some(({ horse }) => horse.speedMetersPerSecond > 0))
        this.updateMountedProgress(group, 'moving');
      else
        this.updateMountedProgress(
          group,
          'blocked',
          states.some(({ horse }) => horse.routeMeters.length > 0) ? 'occupied' : 'no-route',
        );
    }
  }

  private updateMountedProgress(
    group: GroupState,
    status: GroupMovementState['status'],
    reason?: GroupMovementState['reason'],
  ): void {
    const previous = this.mountedProgress.get(group);
    if (
      previous?.status === status &&
      previous.reason === reason &&
      previous.commandId === group.movement?.commandId
    )
      return;
    this.mountedProgress.set(group, {
      status,
      changedTick: this.currentTick,
      ...(group.movement?.commandId ? { commandId: group.movement.commandId } : {}),
      ...(reason ? { reason } : {}),
    });
  }

  private observedGroupMovement(group: GroupState): GroupMovementState | undefined {
    const mounted = this.mountedProgress.get(group);
    const foot = group.movement;
    if (!mounted || !foot) return foot;
    if (this.canEditMountedWaypoints(group) && mounted.commandId !== foot.commandId) return foot;
    if (!group.movementMemberIds.length) return mounted;
    if (foot.status === 'moving' || mounted.status === 'holding' || mounted.status === 'arrived')
      return foot;
    return mounted.status === 'moving' || foot.status === 'arrived' ? mounted : foot;
  }

  private installFormationOrder(
    group: GroupState,
    formation: FormationSpec,
    commandId: Identifier,
  ): void {
    group.route = [];
    const members = group.movementMemberIds.map((id) => this.entityById.get(id)!);
    group.centroid = formationGeometry(members).centroid;
    const { obstacles, navigation } = this.planningLayoutFor(group.factionId, group);
    const plan = createFormationPlan(
      members.map((member) => ({ entityId: member.entityId, position: member.positionMeters })),
      group.centroid,
      formationForRoster(formation, members.length),
      this.scenario.arenaBoundsMeters,
      obstacles,
      navigation,
    );
    if (!plan) {
      group.movement = {
        status: 'blocked',
        reason: 'no-route',
        changedTick: this.currentTick,
        commandId,
      };
      return;
    }
    group.offsets = plan.offsets;
    group.formation = clone(formation);
    if (nextFormationStep(plan) === undefined) {
      group.movement = { status: 'arrived', changedTick: this.currentTick, commandId };
      this.faceFormation(group);
      return;
    }
    group.reformation = plan;
    group.movement = {
      status: 'moving',
      phase: 'reforming',
      changedTick: this.currentTick,
      commandId,
    };
  }

  private faceFormation(group: GroupState): void {
    if (!group.formation || isWithdrawal(group.activeOrder)) return;
    if (
      group.activeOrder.kind === 'move' &&
      group.activeOrder.destinationFacingRadians !== undefined
    )
      return;
    for (const id of group.movementMemberIds)
      this.entityById.get(id)!.facingRadians = group.formation.facingRadians;
  }

  private adaptivePlan(group: GroupState, destination: GroundPointMeters, forcePassage = false) {
    const { obstacles, navigation } = this.planningLayoutFor(group.factionId, group);
    return createAdaptivePlan(
      group.movementMemberIds.map((entityId, index) => ({
        entityId,
        position: this.entityById.get(entityId)!.positionMeters,
        offset: group.offsets[index],
      })),
      destination,
      this.scenario.arenaBoundsMeters,
      obstacles,
      forcePassage,
      this.crowdMovementEnabled,
      navigation,
    );
  }

  private installAdaptiveOrder(
    group: GroupState,
    destination: GroundPointMeters,
    commandId: Identifier,
  ): void {
    if (group.formation && this.installInterruptedFormationMove(group, destination, commandId))
      return;
    const plan = this.adaptivePlan(group, destination);
    group.route = plan?.kind === 'rigid' ? plan.route : [];
    group.passage = plan?.kind === 'passage' ? plan : undefined;
    group.movement = !plan
      ? {
          status: 'blocked',
          changedTick: this.currentTick,
          commandId,
          reason: 'no-route',
        }
      : {
          status: plan.kind === 'rigid' && plan.route.length === 0 ? 'arrived' : 'moving',
          changedTick: this.currentTick,
          commandId,
          ...(plan.kind === 'passage' ? { phase: 'compressing' as const } : {}),
        };
    if (group.movement.status === 'arrived') this.faceFormation(group);
  }

  private installInterruptedFormationMove(
    group: GroupState,
    destination: GroundPointMeters,
    commandId: Identifier,
  ): boolean {
    const members = group.movementMemberIds.map((entityId) => ({
      entityId,
      position: this.entityById.get(entityId)!.positionMeters,
    }));
    const aligned = members.every(
      (member, index) =>
        distanceSquared(member.position, {
          x: group.centroid.x + group.offsets[index].x,
          z: group.centroid.z + group.offsets[index].z,
        }) <= 1e-18,
    );
    if (aligned) return false;
    const arena = this.scenario.arenaBoundsMeters;
    const { obstacles, navigation } = this.planningLayoutFor(group.factionId, group);
    const plan = createFormationPlanFromOffsets(
      members,
      destination,
      group.offsets,
      arena,
      obstacles,
      navigation,
    );
    if (plan) {
      group.route = [];
      if (nextFormationStep(plan)) {
        group.reformation = plan;
        group.movement = {
          status: 'moving',
          phase: 'reforming',
          changedTick: this.currentTick,
          commandId,
        };
      } else {
        group.movement = { status: 'arrived', changedTick: this.currentTick, commandId };
        this.faceFormation(group);
      }
      return true;
    }
    const directStaticClear = members.every((member, index) =>
      staticSweepIsClear(
        {
          from: member.position,
          to: {
            x: destination.x + group.offsets[index].x,
            z: destination.z + group.offsets[index].z,
          },
        },
        arena,
        obstacles,
        navigation,
      ),
    );
    // When the direct paths are statically clear but the synchronized motion is unsafe,
    // independent movement could create an internal deadlock. Wait for a replacement order.
    if (directStaticClear) {
      group.route = [];
      group.movement = {
        status: 'blocked',
        reason: 'no-route',
        changedTick: this.currentTick,
        commandId,
      };
      return true;
    }
    return false;
  }

  private updateMovement(
    group: GroupState,
    progress: Pick<GroupMovementState, 'status' | 'reason' | 'phase'>,
  ): void {
    const previous = group.movement;
    if (
      previous?.status === progress.status &&
      previous.reason === progress.reason &&
      previous.phase === progress.phase
    )
      return;
    group.movement = {
      status: progress.status,
      changedTick: this.currentTick,
      commandId: previous?.commandId,
      ...(progress.reason === undefined ? {} : { reason: progress.reason }),
      ...(progress.phase === undefined ? {} : { phase: progress.phase }),
    };
  }

  private staticMovementSweepIsClear(sweep: Segment): boolean {
    const { obstacles, navigation } = this.physicalLayout;
    if (this.terrain) {
      if (!navigation!.sweepClearsObstacles(sweep)) return false;
      const deviation = sweep.deviationMeters ?? 0;
      if (deviation > 0 && !staticSweepIsClear(sweep, this.scenario.arenaBoundsMeters, obstacles))
        return false;
      const sweepRadius = CHARACTER_RADIUS_METERS + deviation;
      if (this.ferries?.blocksSweep(sweep, sweepRadius)) return false;
      if (this.ferryCargo?.blocksSweep(sweep, sweepRadius)) return false;
      const evaluated = this.terrain.inspectSweep(
        sweep,
        deviation > 0
          ? { ...INFANTRY_TRAVERSAL_PROFILE, radiusMeters: sweepRadius }
          : INFANTRY_TRAVERSAL_PROFILE,
        this.groundWetness,
        this.snowCover,
      );
      if (!evaluated.traversable) return false;
      this.terrainSweeps.set(sweep, evaluated);
      return (
        !obstacles.length ||
        this.staticQueries!.liftedSweepIsClear!(this.terrain.splitGroundSegment(sweep))
      );
    }
    // Keep the conservative route clearance policy as well as the actual capsule sweep.
    return (
      staticSweepIsClear(sweep, this.scenario.arenaBoundsMeters, obstacles) &&
      (this.staticQueries?.sweepIsClear(sweep) ?? true)
    );
  }

  private groundPosition(point: GroundPointMeters): PositionMeters {
    return {
      x: point.x,
      y: this.terrain ? this.terrain.sample(point)!.heightMeters : 0,
      z: point.z,
    };
  }

  private terrainStepFraction(
    from: GroundPointMeters,
    to: GroundPointMeters,
    baseAllowance: number,
  ): number {
    if (!this.terrain) return 1;
    const intendedSquared = distanceSquared(from, to);
    if (intendedSquared === 0) return 1;
    const limited = this.terrain.limitStep(
      from,
      to,
      INFANTRY_TRAVERSAL_PROFILE,
      baseAllowance,
      this.groundWetness,
      this.snowCover,
    );
    return Math.min(1, Math.sqrt(distanceSquared(from, limited) / intendedSquared));
  }

  private movementStep(
    from: GroundPointMeters,
    destination: GroundPointMeters,
    allowance: number,
  ): GroundPointMeters {
    const proposed = stepToward(from, destination, allowance);
    return (
      this.terrain?.limitStep(
        from,
        proposed,
        INFANTRY_TRAVERSAL_PROFILE,
        allowance,
        this.groundWetness,
        this.snowCover,
      ) ?? proposed
    );
  }

  private updateTerrainFooting(): void {
    const { groundWetnessFraction: wetness, snowDepthMillimeters } = this.environment!.current;
    const next = this.physicalLayout.navigation!.setGroundWetness(wetness);
    const nextSnow = this.physicalLayout.navigation!.setSnowDepth(snowDepthMillimeters);
    const snowChanged = this.snowCover !== nextSnow;
    if (this.groundWetness === next && !snowChanged) return;
    this.groundWetness = next;
    this.snowCover = nextSnow;
    for (const layout of this.knownLayouts.values()) {
      layout.navigation!.setGroundWetness(wetness);
      layout.navigation!.setSnowDepth(snowDepthMillimeters);
    }
    if (snowChanged)
      for (const controller of this.aiCommanders.values()) controller.routeMemo.clear();
  }

  private advanceReformation(
    group: GroupState,
    startPositions: ReadonlyMap<Identifier, GroundPointMeters>,
    accepted: Map<Identifier, Segment>,
    maximumStepMeters: (entityId: Identifier) => number,
  ): void {
    const plan = group.reformation;
    if (!plan) return;
    const coordinatedAllowance = (id: Identifier) =>
      maximumStepMeters(id) *
      (this.moraleSystem ? formationCoordinationFactor(this.entityById.get(id)!) : 1);
    let tickFraction = this.characterConditionEnabled
      ? formationTempo(plan, group.movementMemberIds.map(coordinatedAllowance))
      : 1;
    if (this.terrain) {
      const currentStage = plan.stages[plan.stageIndex];
      if (currentStage)
        tickFraction = Math.min(tickFraction, currentStage.ticks - plan.acceptedTicks);
      const proposed = nextFormationStep(plan, tickFraction);
      if (!proposed) return;
      const terrainFraction = Math.min(
        ...group.movementMemberIds.map((id, index) =>
          this.terrainStepFraction(
            startPositions.get(id)!,
            proposed[index],
            coordinatedAllowance(id),
          ),
        ),
      );
      if (terrainFraction === 0) {
        group.reformation = undefined;
        this.updateMovement(group, { status: 'blocked', reason: 'no-route' });
        return;
      }
      tickFraction *= terrainFraction;
    }
    const positions = nextFormationStep(plan, tickFraction);
    if (!positions) return;
    const memberIds = new Set(group.movementMemberIds);
    const sweeps = group.movementMemberIds.map((id, index) => ({
      id,
      from: startPositions.get(id)!,
      to: positions[index],
    }));
    const staticSafe = sweeps.every(
      (sweep) =>
        !accepted.has(sweep.id) &&
        distanceSquared(sweep.from, sweep.to) <= (maximumStepMeters(sweep.id) + 1e-9) ** 2 &&
        this.staticMovementSweepIsClear(sweep),
    );
    const internallySafe = simultaneousSweepsAreSeparated(sweeps);
    if (!staticSafe || !internallySafe) {
      group.reformation = undefined;
      this.updateMovement(group, { status: 'blocked', reason: 'no-route' });
      return;
    }
    if (
      sweeps.some(
        (sweep) =>
          !sweepClearOfWarriors(
            sweep,
            memberIds,
            startPositions,
            accepted,
            this.animals,
            this.vehicles,
          ),
      )
    ) {
      this.updateMovement(group, { status: 'blocked', reason: 'occupied', phase: 'reforming' });
      return;
    }
    for (const sweep of sweeps) {
      const entity = this.entityById.get(sweep.id)!;
      entity.positionMeters = this.groundPosition(sweep.to);
      if (
        !isWithdrawal(group.activeOrder) &&
        (sweep.from.x !== sweep.to.x || sweep.from.z !== sweep.to.z)
      )
        entity.facingRadians = normalizedTravelFacing(sweep.from, sweep.to);
      accepted.set(sweep.id, sweep);
    }
    group.centroid = formationGeometry(
      group.movementMemberIds.map((id) => this.entityById.get(id)!),
    ).centroid;
    if (acceptFormationStep(plan, tickFraction)) {
      group.reformation = undefined;
      this.faceFormation(group);
      this.updateMovement(group, { status: 'arrived' });
    } else {
      this.updateMovement(group, { status: 'moving', phase: 'reforming' });
    }
  }

  private checkedTrafficRoutes(group: GroupState): readonly (readonly GroundPointMeters[])[] {
    const position = (id: Identifier) => this.entityById.get(id)!.positionMeters;
    if (group.passage) return remainingPassageMemberRoutes(group.passage, position);
    // A synchronized reformation first settles the footprint. Its later movement route is
    // installed separately once the formation is aligned.
    if (group.reformation) return [];
    return group.movementMemberIds.map((id, index) => {
      const offset = group.offsets[index];
      return [
        position(id),
        ...group.route.map((point) => ({ x: point.x + offset.x, z: point.z + offset.z })),
      ];
    });
  }

  private trafficIntent(group: GroupState): TrafficGroup | undefined {
    if (
      group.activeOrder.kind !== 'move' ||
      group.movementMemberIds.length === 0 ||
      group.reorientation ||
      this.awaitingTopologyReplan(group) ||
      (group.reformation && !this.terrainTrafficEnabled) ||
      group.movement?.status === 'arrived' ||
      group.movement?.reason === 'no-route'
    )
      return undefined;
    const destination = group.activeOrder.destinationMeters;
    const { obstacles, navigation } = this.planningLayoutFor(group.factionId, group);
    const route = this.terrainTrafficEnabled
      ? group.passage
        ? [...remainingPassageRoute(group.passage), destination]
        : group.reformation
          ? [destination]
          : group.route
      : planFormationRoute(
          group.centroid,
          destination,
          [{ x: 0, z: 0 }],
          this.scenario.arenaBoundsMeters,
          obstacles,
          navigation,
        );
    if (!route) return undefined;
    const actualOffsets = this.terrainTrafficEnabled
      ? group.movementMemberIds.map((id) => {
          const position = this.entityById.get(id)!.positionMeters;
          return { x: position.x - group.centroid.x, z: position.z - group.centroid.z };
        })
      : undefined;
    return {
      groupId: group.groupId,
      centroid: group.centroid,
      destination,
      offsets: group.offsets,
      memberIds: group.movementMemberIds,
      route,
      actualOffsets,
      ...(supportsRouteAwareTerrainReservations(this.scenario.rulesetId)
        ? { checkedRoutes: this.checkedTrafficRoutes(group) }
        : {}),
      aligned: group.movementMemberIds.every(
        (id, index) =>
          distanceSquared(this.entityById.get(id)!.positionMeters, {
            x: group.centroid.x + group.offsets[index].x,
            z: group.centroid.z + group.offsets[index].z,
          }) <= 1e-18,
      ),
    };
  }

  private installedMoveMatches(group: GroupState, commandId: Identifier | undefined): boolean {
    return (
      this.groups.get(group.groupId) === group &&
      group.activeOrder.kind === 'move' &&
      group.movement?.commandId === commandId
    );
  }

  private resumeYieldingMove(reservation: TrafficReservation): void {
    const { loser } = reservation;
    if (loser.activeOrder.kind !== 'move' || loser.reorientation) return;
    loser.nextRecoveryTick = undefined;
    this.installAdaptiveOrder(
      loser,
      loser.activeOrder.destinationMeters,
      reservation.loserCommandId,
    );
  }

  private trafficOccupiesClaim(reservation: TrafficReservation, group: GroupState): boolean {
    const ids =
      reservation.winnerDirection === undefined ? group.movementMemberIds : group.memberIds;
    return (
      (reservation.gate.passage !== undefined || reservation.routeAware === true) &&
      ids.some((id) =>
        (reservation.occupiedGates ?? [reservation.gate]).some((gate) =>
          gateContainsPoint(gate, this.entityById.get(id)!.positionMeters),
        ),
      )
    );
  }

  private continuesOccupiedWaypointClaim(
    group: GroupState,
    reservation: TrafficReservation,
  ): boolean {
    const commandId = group.waypointCommandId;
    if (commandId === undefined) return false;
    const occupiesPriorLeg = (previous: GroupState, previousCommandId: Identifier): boolean =>
      previous !== group &&
      previous.groupId === group.groupId &&
      previous.revision === group.revision &&
      previousCommandId === commandId &&
      this.trafficOccupiesClaim(reservation, previous);
    const { winner, winnerCommandId, loser, loserCommandId, follower } = reservation;
    return (
      occupiesPriorLeg(winner, winnerCommandId) ||
      occupiesPriorLeg(loser, loserCommandId) ||
      (follower !== undefined && occupiesPriorLeg(follower.group, follower.commandId))
    );
  }

  private releaseTrafficReservations(): void {
    for (let index = this.trafficReservations.length - 1; index >= 0; index--) {
      const reservation = this.trafficReservations[index];
      const { winner, loser } = reservation;
      const loserCurrent = this.installedMoveMatches(loser, reservation.loserCommandId);
      const winnerCurrent = this.installedMoveMatches(winner, reservation.winnerCommandId);
      const resuming = reservation.resumeStartedTick !== undefined;
      const staging = !resuming && loser.route.length > 0;
      if (!staging) reservation.crossingStartedTick ??= this.currentTick;
      const progressingGroup = staging || resuming ? loser : winner;
      const stalled =
        progressingGroup.movement?.status === 'blocked' &&
        this.currentTick -
          Math.max(
            progressingGroup.movement.changedTick,
            reservation.resumeStartedTick ?? reservation.crossingStartedTick ?? 0,
          ) >=
          TRAFFIC_RETRY_LIMIT_TICKS;
      const valid =
        loserCurrent &&
        (resuming || (winnerCurrent && winner.movement?.reason !== 'no-route')) &&
        loser.movement?.reason !== 'no-route' &&
        !stalled;
      const tailRelease = reservation.winnerDirection !== undefined;
      const occupiedIds = (group: GroupState) =>
        tailRelease ? group.memberIds : group.movementMemberIds;
      const tailInside = (group: GroupState) => this.trafficOccupiesClaim(reservation, group);
      const clearedExit = (group: GroupState, direction: -1 | 1 | undefined) => {
        if (reservation.routeAware)
          return (
            !group.reformation &&
            !routesTouchGates(this.checkedTrafficRoutes(group), reservation.occupiedGates!)
          );
        if (direction === undefined || group.passage || group.reformation) return false;
        const exits = (group === winner
          ? reservation.winnerExits
          : group === loser
            ? reservation.loserExits
            : undefined) ?? [{ gate: reservation.gate, direction }];
        return exits.every(({ gate, direction: exitDirection }) => {
          const { lengthwise, lengthwiseMin, lengthwiseMax } = gate;
          const exit = exitDirection === 1 ? lengthwiseMax : lengthwiseMin;
          const outside = (position: number) =>
            (position - exit) * exitDirection >= CHARACTER_RADIUS_METERS;
          return (
            occupiedIds(group).every((id) =>
              outside(this.entityById.get(id)!.positionMeters[lengthwise]),
            ) &&
            group.route.every((point) =>
              group.offsets.every((offset) => outside(point[lengthwise] + offset[lengthwise])),
            )
          );
        });
      };
      const follower = reservation.follower;
      const followerInside = follower && tailInside(follower.group);
      if (
        follower &&
        !follower.withdrawn &&
        !followerInside &&
        follower.group.movement?.status === 'blocked' &&
        this.currentTick - follower.group.movement.changedTick >= TRAFFIC_RETRY_LIMIT_TICKS
      ) {
        // A stalled follower that never entered no longer holds the turn open.
        follower.withdrawn = true;
        this.markTrafficPlanningDirty(follower.group.factionId);
      }
      const followerPending =
        follower &&
        (followerInside ||
          (!follower.withdrawn &&
            this.installedMoveMatches(follower.group, follower.commandId) &&
            follower.group.movement?.status !== 'arrived' &&
            follower.group.movement?.reason !== 'no-route' &&
            !clearedExit(follower.group, reservation.winnerDirection)));
      if (followerPending) continue;
      const winnerInside = tailInside(winner);
      const loserInside = tailInside(loser);
      if (
        !resuming &&
        !winnerInside &&
        !loserInside &&
        ((valid &&
          (winner.movement?.status === 'arrived' ||
            clearedExit(winner, reservation.winnerDirection))) ||
          (reservation.gate.passage && !valid && loserCurrent))
      ) {
        this.resumeYieldingMove(reservation);
        reservation.resumeStartedTick = this.currentTick;
        continue;
      }
      if (winnerInside || loserInside) continue;
      if (
        valid &&
        (!resuming ||
          (loser.movement?.status !== 'arrived' && !clearedExit(loser, reservation.loserDirection)))
      )
        continue;
      this.trafficReservations.splice(index, 1);
      if (loserCurrent && !resuming) this.resumeYieldingMove(reservation);
      if (this.terrainTrafficEnabled) this.markTrafficPlanningDirty(winner.factionId);
    }
  }

  private assignedTrafficGroups(): Set<GroupState> {
    return new Set(
      this.trafficReservations.flatMap((reservation) => {
        const { gate, winner, loser, resumeStartedTick, winnerCommandId, loserCommandId } =
          reservation;
        const staged = resumeStartedTick === undefined;
        if (!gate.passage && !reservation.routeAware) return staged ? [winner, loser] : [loser];
        return [
          ...(staged && this.installedMoveMatches(winner, winnerCommandId) ? [winner] : []),
          ...(this.installedMoveMatches(loser, loserCommandId) ? [loser] : []),
          ...(reservation.follower &&
          !reservation.follower.withdrawn &&
          this.installedMoveMatches(reservation.follower.group, reservation.follower.commandId)
            ? [reservation.follower.group]
            : []),
        ];
      }),
    );
  }

  private terrainGateApproach(
    group: GroupState,
    positions: ReadonlyMap<Identifier, GroundPointMeters>,
    knownGates: readonly NarrowGate[],
  ): GateApproach | undefined {
    const intent = this.trafficIntent(group);
    if (!intent) return undefined;
    if (intent.checkedRoutes) {
      const entries = gateEntriesOnRoutes(intent.checkedRoutes, knownGates);
      if (!entries.length) return undefined;
      const occupiedGates = new Set(
        knownGates
          .filter((gate) =>
            group.movementMemberIds.some((id) => gateContainsPoint(gate, positions.get(id)!)),
          )
          .map(({ key }) => key),
      );
      return {
        group,
        intent,
        gates: new Map(entries.map(({ gate, direction }) => [gate.key, direction])),
        occupiedGates,
        entryGateKey: entries[0].gate.key,
      };
    }
    const gates = new Map<string, -1 | 1>();
    const occupiedGates = new Set<string>();
    for (const gate of knownGates) {
      let direction = gateDirection(intent, gate);
      if (group.movementMemberIds.some((id) => gateContainsPoint(gate, positions.get(id)!))) {
        occupiedGates.add(gate.key);
        if (!direction) {
          const end = intent.destination[gate.lengthwise];
          direction = end > gate.lengthwiseMax ? 1 : end < gate.lengthwiseMin ? -1 : 0;
        }
      }
      if (direction) gates.set(gate.key, direction);
    }
    if (!gates.size) return undefined;
    const entryGateKey = firstGateAlongRoute(
      intent,
      knownGates.filter(({ key }) => gates.has(key)),
    )?.key;
    return { group, intent, gates, occupiedGates, entryGateKey };
  }

  private convoyHasHeadway(reservation: TrafficReservation, follower: GroupState): boolean {
    const direction = reservation.winnerDirection!;
    const axis = reservation.gate.lengthwise;
    const position = (id: Identifier) => this.entityById.get(id)!.positionMeters[axis] * direction;
    const leadTail = Math.min(...reservation.winner.memberIds.map(position));
    const followerHead = Math.max(...follower.movementMemberIds.map(position));
    return leadTail - followerHead >= SHIFTING_CONVOY_HEADWAY_METERS;
  }

  private convoyLeaderCleared(reservation: TrafficReservation): boolean {
    const { winner, winnerDirection, gate } = reservation;
    if (winnerDirection === undefined) return false;
    const exit = winnerDirection === 1 ? gate.lengthwiseMax : gate.lengthwiseMin;
    return winner.memberIds.every(
      (id) =>
        (this.entityById.get(id)!.positionMeters[gate.lengthwise] - exit) * winnerDirection >=
        CHARACTER_RADIUS_METERS,
    );
  }

  private admitTerrainConvoy(
    factionId: Identifier,
    approaches: readonly GateApproach[],
    assigned: Set<GroupState>,
  ): void {
    if (!supportsShiftingConvoyRuleset(this.scenario.rulesetId)) return;
    for (const reservation of this.trafficReservations) {
      const { winner, loser, gate, winnerDirection } = reservation;
      if (
        winner.factionId !== factionId ||
        winnerDirection === undefined ||
        reservation.follower ||
        reservation.resumeStartedTick !== undefined ||
        reservation.claimedGateKeys?.size !== 1 ||
        loser.route.length > 0 ||
        winner.passage ||
        winner.reformation ||
        winner.route.length === 0 ||
        !this.installedMoveMatches(winner, reservation.winnerCommandId) ||
        !this.installedMoveMatches(loser, reservation.loserCommandId)
      )
        continue;

      const ready = (group: GroupState) => group.trafficReadyTick ?? this.currentTick;
      const oldestOpposing = Math.min(
        ready(loser),
        ...approaches
          .filter(({ gates }) => gates.get(gate.key) === -winnerDirection)
          .map(({ group }) => ready(group)),
      );
      const candidate = approaches
        .filter(
          ({ group, intent, gates, occupiedGates }) =>
            !assigned.has(group) &&
            intent.aligned &&
            !group.passage &&
            !group.reformation &&
            gates.size === 1 &&
            gates.get(gate.key) === winnerDirection &&
            occupiedGates.size === 0 &&
            ready(group) < oldestOpposing &&
            this.convoyHasHeadway(reservation, group),
        )
        .sort((left, right) => ready(left.group) - ready(right.group))[0];
      const commandId = candidate?.group.movement?.commandId;
      if (candidate && commandId) {
        reservation.follower = { group: candidate.group, commandId };
        assigned.add(candidate.group);
      }
    }
  }

  /** Reserve all interacting openings for a transit pair before either side advances. */
  private reserveTerrainTraffic(
    orderedGroups: readonly GroupState[],
    startPositions: ReadonlyMap<Identifier, GroundPointMeters>,
    onlyFactions?: ReadonlySet<Identifier>,
  ): void {
    if (onlyFactions) {
      for (const group of this.terrainTrafficWaiters.keys()) {
        if (onlyFactions.has(group.factionId)) this.terrainTrafficWaiters.delete(group);
      }
    } else this.terrainTrafficWaiters.clear();
    const routeAware = supportsRouteAwareTerrainReservations(this.scenario.rulesetId);
    const assigned = this.assignedTrafficGroups();
    for (const factionId of this.factionIds) {
      if (onlyFactions && !onlyFactions.has(factionId)) continue;
      const layout = this.trafficLayoutFor(factionId);
      if (!layout.gates.length) continue;
      const factionGroups = orderedGroups.filter((group) => group.factionId === factionId);
      const approaches = factionGroups.flatMap((group) => {
        const approach = assigned.has(group)
          ? undefined
          : this.terrainGateApproach(group, startPositions, layout.gates);
        return approach ? [approach] : [];
      });
      if (!approaches.length && !routeAware) continue;
      const claimed = new Set(
        this.trafficReservations
          .filter(({ winner }) => winner.factionId === factionId)
          .flatMap(({ claimedGateKeys }) => [...claimedGateKeys!]),
      );
      const friendlyPositions = new Map(
        [...startPositions].filter(([id]) => this.entityById.get(id)!.factionId === factionId),
      );
      const occupied = new Map(
        layout.gates.map((gate) => [
          gate.key,
          factionGroups.filter((group) =>
            group.movementMemberIds.some((id) => gateContainsPoint(gate, startPositions.get(id)!)),
          ),
        ]),
      );
      const conflicting = new Set<string>();
      const entries = new Map<string, number>();
      for (const { entryGateKey } of approaches)
        if (entryGateKey) entries.set(entryGateKey, (entries.get(entryGateKey) ?? 0) + 1);
      const gatesInApproachOrder = [...layout.gates].sort(
        (a, b) => (entries.get(b.key) ?? 0) - (entries.get(a.key) ?? 0),
      );
      for (const gate of gatesInApproachOrder) {
        if (claimed.has(gate.key)) continue;
        const available = approaches.filter(
          ({ group, gates }) =>
            !assigned.has(group) &&
            gates.has(gate.key) &&
            ![...gates.keys()].some((key) => claimed.has(key)),
        );
        if (gate.passage && supportsTailClearanceRuleset(this.scenario.rulesetId))
          available.sort(
            (left, right) =>
              (left.group.trafficReadyTick ?? this.currentTick) -
              (right.group.trafficReadyTick ?? this.currentTick),
          );
        if (
          !available.some(({ gates }) => gates.get(gate.key) === 1) ||
          !available.some(({ gates }) => gates.get(gate.key) === -1)
        )
          continue;
        conflicting.add(gate.key);
        let attempts = 0;
        for (const [index, first] of available.entries()) {
          if (claimed.has(gate.key) || attempts >= MAXIMUM_TRAFFIC_STAGE_ATTEMPTS_PER_GATE) break;
          for (const second of available.slice(index + 1)) {
            if (first.gates.get(gate.key) === second.gates.get(gate.key)) continue;
            const routeGates = new Set([...first.gates.keys(), ...second.gates.keys()]);
            if (
              [...routeGates].some((key) =>
                occupied.get(key)!.some((group) => group !== first.group && group !== second.group),
              )
            )
              continue;
            attempts += 1;
            if (
              this.installTerrainTrafficReservation(
                first,
                second,
                gate,
                routeGates,
                claimed,
                friendlyPositions,
                assigned,
                layout,
              ) ||
              attempts >= MAXIMUM_TRAFFIC_STAGE_ATTEMPTS_PER_GATE
            )
              break;
          }
        }
      }
      this.admitTerrainConvoy(factionId, approaches, assigned);
      if (routeAware && claimed.size)
        this.waitForClaimedFootprints(factionId, factionGroups, assigned, startPositions);
      for (const { group, gates, occupiedGates } of approaches) {
        if (assigned.has(group) || occupiedGates.size > 0) continue;
        if ([...gates.keys()].some((key) => claimed.has(key) || conflicting.has(key)))
          this.terrainTrafficWaiters.set(group, group.movement?.commandId);
      }
    }
  }

  /** A future footprint can intrude into a claimed gate without crossing both its mouths. */
  private waitForClaimedFootprints(
    factionId: Identifier,
    groups: readonly GroupState[],
    assigned: ReadonlySet<GroupState>,
    positions: ReadonlyMap<Identifier, GroundPointMeters>,
  ): void {
    const claims = this.trafficReservations.filter(({ winner }) => winner.factionId === factionId);
    for (const group of groups) {
      if (assigned.has(group) || this.terrainTrafficWaiters.has(group)) continue;
      const routes = this.trafficIntent(group)?.checkedRoutes;
      if (!routes?.length) continue;
      // An occupant with a replacement order must be able to leave its present gate.
      const approachingGates = claims.flatMap((claim) => {
        // The previous leg still holds this claim until its tail clears. Its next leg can leave.
        if (this.continuesOccupiedWaypointClaim(group, claim)) return [];
        return (claim.occupiedGates ?? [claim.gate]).filter(
          (gate) =>
            !group.movementMemberIds.some((id) => gateContainsPoint(gate, positions.get(id)!)),
        );
      });
      if (routesTouchGates(routes, approachingGates))
        this.terrainTrafficWaiters.set(group, group.movement?.commandId);
    }
  }

  private installTerrainTrafficReservation(
    first: GateApproach,
    second: GateApproach,
    gate: NarrowGate,
    routeGates: ReadonlySet<string>,
    claimed: Set<string>,
    friendlyPositions: ReadonlyMap<Identifier, GroundPointMeters>,
    assigned: Set<GroupState>,
    layout: ObstacleLayout,
  ): boolean {
    const routeAware = supportsRouteAwareTerrainReservations(this.scenario.rulesetId);
    const tailRelease = gate.passage && supportsTailClearanceRuleset(this.scenario.rulesetId);
    const multiGate = routeGates.size > 1;
    const useTransitExits =
      !routeAware &&
      multiGate &&
      gate.passage &&
      supportsInteractingTerrainGateRuleset(this.scenario.rulesetId);
    const entries =
      useTransitExits || (routeAware && multiGate)
        ? new Map(
            [first, second].flatMap(({ group, entryGateKey }) => {
              const entry = layout.gates.find(({ key }) => key === entryGateKey);
              return entry ? [[group.groupId, entry] as const] : [];
            }),
          )
        : undefined;
    const plan = planTrafficYield(
      first.intent,
      second.intent,
      [gate],
      this.scenario.arenaBoundsMeters,
      layout.obstacles,
      friendlyPositions,
      layout.navigation,
      true,
      layout.gates,
      tailRelease &&
        (first.group.trafficReadyTick ?? this.currentTick) <
          (second.group.trafficReadyTick ?? this.currentTick),
      entries,
      routeAware
        ? new Map([
            [first.intent.groupId, first.gates],
            [second.intent.groupId, second.gates],
          ])
        : undefined,
    );
    if (!plan) return false;
    const winner = first.group.groupId === plan.winnerId ? first.group : second.group;
    const loser = first.group.groupId === plan.loserId ? first.group : second.group;
    const claims = claimTrafficGates(
      routeGates,
      {
        origin: loser.centroid,
        waypoints: plan.stageRoute,
        offsets: plan.stageOffsets ?? loser.offsets,
      },
      layout.gates,
      claimed,
    );
    if (!claims) return false;
    const winnerCommandId = winner.movement?.commandId;
    const loserCommandId = loser.movement?.commandId;
    if (!winnerCommandId || !loserCommandId) return false;
    loser.route = plan.stageRoute;
    loser.passage = undefined;
    loser.reformation = undefined;
    loser.nextRecoveryTick = undefined;
    this.updateMovement(loser, { status: 'moving' });
    const transitExits = (approach: GateApproach) =>
      layout.gates.flatMap((transitGate) => {
        const direction = approach.gates.get(transitGate.key);
        return direction === undefined ? [] : [{ gate: transitGate, direction }];
      });
    this.trafficReservations.push({
      gate,
      claimedGateKeys: claims,
      winner,
      loser,
      winnerCommandId,
      loserCommandId,
      stageOffsets: plan.stageOffsets,
      ...(tailRelease
        ? {
            winnerDirection: (winner === first.group ? first : second).gates.get(gate.key)!,
            loserDirection: (loser === first.group ? first : second).gates.get(gate.key)!,
          }
        : {}),
      ...(routeAware || useTransitExits
        ? { occupiedGates: layout.gates.filter(({ key }) => claims.has(key)) }
        : {}),
      ...(routeAware ? { routeAware: true as const } : {}),
      ...(useTransitExits
        ? {
            winnerExits: transitExits(winner === first.group ? first : second),
            loserExits: transitExits(loser === first.group ? first : second),
          }
        : {}),
      waiters: new Map(),
    });
    assigned.add(winner);
    assigned.add(loser);
    for (const key of claims) claimed.add(key);
    return true;
  }

  private reserveTraffic(
    orderedGroups: readonly GroupState[],
    startPositions: ReadonlyMap<Identifier, GroundPointMeters>,
  ): void {
    const { obstacles, gates, navigation } = this.physicalLayout;
    if (!gates.length) return;
    const assigned = new Set(
      this.trafficReservations.flatMap(({ winner, loser, resumeStartedTick }) =>
        resumeStartedTick === undefined ? [winner, loser] : [loser],
      ),
    );
    for (const factionId of this.factionIds) {
      const candidates = orderedGroups
        .filter((group) => group.factionId === factionId && !assigned.has(group))
        .flatMap((group) => {
          const intent = this.trafficIntent(group);
          return intent ? [{ group, intent }] : [];
        });
      const friendlyPositions = new Map(
        [...startPositions].filter(([id]) => this.entityById.get(id)!.factionId === factionId),
      );
      for (const gate of gates) {
        let reservation = this.trafficReservations.find(
          (item) => item.gate.key === gate.key && item.winner.factionId === factionId,
        );
        const transits = candidates
          .filter(({ group }) => !assigned.has(group))
          .map((candidate) => ({ ...candidate, direction: gateDirection(candidate.intent, gate) }))
          .filter(({ direction }) => direction !== 0);
        if (!reservation) {
          const occupants = orderedGroups.filter(
            (group) =>
              group.factionId === factionId &&
              group.movementMemberIds.some((id) =>
                gateContainsPoint(gate, startPositions.get(id)!),
              ),
          );
          let attempts = 0;
          for (let first = 0; first < transits.length && !reservation; first++) {
            for (let second = first + 1; second < transits.length && !reservation; second++) {
              const a = transits[first];
              const b = transits[second];
              if (
                a.direction === b.direction ||
                occupants.some((occupant) => occupant !== a.group && occupant !== b.group)
              )
                continue;
              if (attempts >= MAXIMUM_TRAFFIC_STAGE_ATTEMPTS_PER_GATE) break;
              attempts++;
              const plan = planTrafficYield(
                a.intent,
                b.intent,
                [gate],
                this.scenario.arenaBoundsMeters,
                obstacles,
                friendlyPositions,
                navigation,
              );
              if (!plan) continue;
              const winner = a.group.groupId === plan.winnerId ? a.group : b.group;
              const loser = a.group.groupId === plan.loserId ? a.group : b.group;
              const winnerCommandId = winner.movement?.commandId;
              const loserCommandId = loser.movement?.commandId;
              if (!winnerCommandId || !loserCommandId) continue;
              // A temporary translation uses the existing atomic rigid-formation movement path.
              loser.route = plan.stageRoute;
              loser.passage = undefined;
              loser.nextRecoveryTick = undefined;
              this.updateMovement(loser, { status: 'moving' });
              reservation = {
                gate: plan.gate,
                winner,
                loser,
                winnerCommandId,
                loserCommandId,
                waiters: new Map(),
              };
              this.trafficReservations.push(reservation);
              assigned.add(winner);
              assigned.add(loser);
            }
            if (attempts >= MAXIMUM_TRAFFIC_STAGE_ATTEMPTS_PER_GATE) break;
          }
        }
        if (!reservation) continue;
        // Friendly orders that also approach the opening wait behind an existing reservation.
        reservation.waiters.clear();
        for (const { group } of transits) {
          if (
            assigned.has(group) ||
            group.movementMemberIds.some((id) => gateContainsPoint(gate, startPositions.get(id)!))
          )
            continue;
          reservation.waiters.set(group, group.movement?.commandId);
        }
      }
    }
  }

  private trafficWaitingGroups(): {
    waiting: ReadonlySet<GroupState>;
    yielding: ReadonlySet<GroupState>;
    stagingOffsets: ReadonlyMap<GroupState, readonly GroundPointMeters[]>;
    followers: ReadonlySet<GroupState>;
  } {
    const waiting = new Set<GroupState>();
    const yielding = new Set<GroupState>();
    const followers = new Set<GroupState>();
    const stagingOffsets = new Map<GroupState, readonly GroundPointMeters[]>();
    const assigned = this.assignedTrafficGroups();
    for (const reservation of this.trafficReservations) {
      const { winner, loser, follower } = reservation;
      const guardedClaim = reservation.gate.passage !== undefined || reservation.routeAware;
      if (
        follower &&
        !follower.withdrawn &&
        follower.group.movement?.status !== 'arrived' &&
        this.installedMoveMatches(follower.group, follower.commandId)
      ) {
        followers.add(follower.group);
        if (
          !this.convoyLeaderCleared(reservation) &&
          !this.convoyHasHeadway(reservation, follower.group)
        )
          waiting.add(follower.group);
      }
      if (
        reservation.resumeStartedTick === undefined &&
        (!guardedClaim || this.installedMoveMatches(loser, reservation.loserCommandId))
      ) {
        yielding.add(loser);
        if (reservation.stageOffsets) stagingOffsets.set(loser, reservation.stageOffsets);
        if (loser.route.length === 0) waiting.add(loser);
        else if (!guardedClaim || this.installedMoveMatches(winner, reservation.winnerCommandId))
          waiting.add(winner);
      }
      for (const [group, commandId] of reservation.waiters)
        if (!assigned.has(group) && this.installedMoveMatches(group, commandId)) waiting.add(group);
    }
    for (const [group, commandId] of this.terrainTrafficWaiters)
      if (!assigned.has(group) && this.installedMoveMatches(group, commandId)) waiting.add(group);
    return { waiting, yielding, stagingOffsets, followers };
  }

  private surfaceGroupCanMove(group: GroupState): boolean {
    return (
      !supportsTowerCompaniesRuleset(this.scenario.rulesetId) ||
      group.memberIds.every((id) => canFollowOrders(this.entityById.get(id)!))
    );
  }

  private advanceSurfaceMovement(): void {
    const accepted = new Map<Identifier, SupportedSweep>();
    const sweepConflicts = (
      entityId: Identifier,
      sweep: SupportedSweep,
      groupMemberIds?: ReadonlySet<Identifier>,
    ) =>
      this.entities.some((other) => {
        if (other.entityId === entityId || groupMemberIds?.has(other.entityId)) return false;
        const otherSweep = accepted.get(other.entityId) ?? {
          from: other.positionMeters,
          to: other.positionMeters,
        };
        return supportedSweepsConflict(
          sweep,
          otherSweep,
          CHARACTER_RADIUS_METERS * 2,
          SUPPORTED_BODY_HEIGHT_METERS,
        );
      });
    const stepAllowance = (entity: LivingEntity) =>
      characterReadiness(entity.equipment!, entity.condition!, entity.ammunition)
        .movementSpeedMetersPerSecond / TICK_HZ;
    if (supportsTowerCompaniesRuleset(this.scenario.rulesetId)) {
      for (const group of this.groups.values()) {
        const travelPending =
          this.surfaceGroupRoutes.has(group) ||
          this.stairGroupTransfers.has(group) ||
          (group.memberIds.length === 1 &&
            (this.surfaceRoutes.get(group.memberIds[0])?.length ?? 0) > 0);
        if (group.activeOrder.kind === 'move' && travelPending && !this.surfaceGroupCanMove(group))
          this.updateMovement(group, { status: 'blocked', reason: 'morale' });
      }
    }
    const bridgeCompanies = supportsRaisedBridgeCompaniesRuleset(this.scenario.rulesetId);
    const moving = [...this.groups.values()]
      .filter(
        (group) =>
          group.activeOrder.kind === 'move' &&
          (bridgeCompanies || group.memberIds.length === 1) &&
          !this.stairGroupTransfers.has(group) &&
          this.surfaceGroupCanMove(group),
      )
      .sort((left, right) =>
        left.groupId < right.groupId ? -1 : left.groupId > right.groupId ? 1 : 0,
      );
    const movers = moving.flatMap((group) =>
      group.memberIds.map((entityId) => ({ group, entityId })),
    );
    const bridgeProgress = new Set<GroupState>();
    const updateStepMovement = (
      group: GroupState,
      progress: Pick<GroupMovementState, 'status' | 'reason'>,
    ) => {
      if (!bridgeCompanies) this.updateMovement(group, progress);
    };
    const stairCandidates = movers.flatMap(({ group, entityId }) => {
      const route = this.surfaceRoutes.get(entityId) ?? [];
      const assignment = this.surfaceAssignments!.get(entityId)!;
      const currentConnection = this.walkableStructure!.connection(assignment.supportId);
      const connection =
        currentConnection ??
        route
          .map(({ supportId }) => this.walkableStructure!.connection(supportId))
          .find((candidate) => candidate !== undefined);
      if (!connection) return [];
      const entity = this.entityById.get(entityId)!;
      const next = route[0];
      if (!currentConnection && next?.supportId === assignment.supportId) {
        const current = { supportId: assignment.supportId, positionMeters: entity.positionMeters };
        const approach = advanceSupportedStep(
          this.walkableStructure!,
          current,
          next,
          stepAllowance(entity),
        );
        if (
          sweepConflicts(entityId, {
            from: entity.positionMeters,
            to: approach.position.positionMeters,
          })
        ) {
          this.surfaceStairReservations(group.factionId).releaseEntity(entityId);
          return [];
        }
      }
      const stairTarget = [...route]
        .reverse()
        .find(({ supportId }) => supportId === connection.connectionId)?.positionMeters;
      const direction =
        (stairTarget?.y ?? entity.positionMeters.y) > connection.lowerLandingMeters.y
          ? ('up' as const)
          : ('down' as const);
      return [
        {
          entityId,
          connectionId: connection.connectionId,
          direction,
          table: this.surfaceStairReservations(group.factionId),
        },
      ];
    });
    const resolveStairIntents = (table: StairReservationTable) => {
      const forFaction = stairCandidates.filter((candidate) => candidate.table === table);
      const intents = [...new Set(forFaction.map(({ connectionId }) => connectionId))].flatMap(
        (connectionId) => {
          const candidates = forFaction.filter(
            (candidate) => candidate.connectionId === connectionId,
          );
          const holder = table.snapshot.find(
            (reservation) => reservation.connectionId === connectionId,
          );
          if (holder) return candidates.filter(({ entityId }) => entityId === holder.entityId);
          const connection = this.walkableStructure!.connection(connectionId)!;
          candidates.sort((left, right) => {
            const proximity = (entityId: Identifier) => {
              const position = this.entityById.get(entityId)!.positionMeters;
              return Math.min(
                Math.hypot(
                  position.x - connection.lowerLandingMeters.x,
                  position.y - connection.lowerLandingMeters.y,
                  position.z - connection.lowerLandingMeters.z,
                ),
                Math.hypot(
                  position.x - connection.upperLandingMeters.x,
                  position.y - connection.upperLandingMeters.y,
                  position.z - connection.upperLandingMeters.z,
                ),
              );
            };
            return (
              proximity(left.entityId) - proximity(right.entityId) ||
              (left.entityId < right.entityId ? -1 : left.entityId > right.entityId ? 1 : 0)
            );
          });
          return candidates.slice(0, 1);
        },
      );
      return table
        .resolve(this.currentTick, intents)
        .map((decision) => [decision.entityId, decision.status] as const);
    };
    const stairDecisions = new Map(
      [...new Set(stairCandidates.map(({ table }) => table))].flatMap(resolveStairIntents),
    );
    for (const { group, entityId } of movers) {
      const entity = this.entityById.get(entityId)!;
      const assignment = this.surfaceAssignments!.get(entityId)!;
      const route = this.surfaceRoutes.get(entityId) ?? [];
      if (route.length === 0) {
        updateStepMovement(group, { status: 'arrived' });
        continue;
      }

      let current = { supportId: assignment.supportId, positionMeters: entity.positionMeters };
      let target = route[0];
      const needsReservedStair = route.some(
        ({ supportId }) => this.walkableStructure!.connection(supportId) !== undefined,
      );
      if (
        needsReservedStair &&
        stairDecisions.get(entityId) !== 'advance' &&
        stairDecisions.get(entityId) !== 'reverse'
      ) {
        updateStepMovement(group, { status: 'blocked', reason: 'occupied' });
        continue;
      }
      while (target) {
        if (
          current.supportId !== target.supportId &&
          this.walkableStructure!.connection(target.supportId) &&
          stairDecisions.get(entityId) !== 'advance' &&
          stairDecisions.get(entityId) !== 'reverse'
        )
          break;
        const transition = advanceSupportedStep(this.walkableStructure!, current, target, 0);
        if (!transition.arrived) break;
        current = transition.position;
        route.shift();
        target = route[0];
      }
      if (current.supportId !== assignment.supportId) {
        if (bridgeCompanies) bridgeProgress.add(group);
        this.surfaceAssignments!.set(entityId, {
          entityId,
          supportId: current.supportId,
        });
        if (
          this.walkableStructure!.connection(assignment.supportId) &&
          !this.walkableStructure!.connection(current.supportId)
        )
          this.surfaceStairReservations(group.factionId).releaseEntity(entityId);
      }
      if (current.positionMeters !== entity.positionMeters)
        entity.positionMeters = clone(current.positionMeters);
      if (!target) {
        this.surfaceStairReservations(group.factionId).releaseEntity(entityId);
        updateStepMovement(group, { status: 'arrived' });
        continue;
      }
      if (
        current.supportId !== target.supportId ||
        (this.walkableStructure!.connection(current.supportId) &&
          stairDecisions.get(entityId) !== 'advance' &&
          stairDecisions.get(entityId) !== 'reverse')
      ) {
        updateStepMovement(group, { status: 'blocked', reason: 'occupied' });
        continue;
      }

      const result = advanceSupportedStep(
        this.walkableStructure!,
        current,
        target,
        stepAllowance(entity),
      );
      const sweep = { from: entity.positionMeters, to: result.position.positionMeters };
      if (sweepConflicts(entityId, sweep)) {
        updateStepMovement(group, { status: 'blocked', reason: 'occupied' });
        continue;
      }
      accepted.set(entityId, sweep);
      const dx = result.position.positionMeters.x - entity.positionMeters.x;
      const dz = result.position.positionMeters.z - entity.positionMeters.z;
      if (Math.hypot(dx, dz) > 1e-9)
        entity.facingRadians = normalizedTravelFacing(
          entity.positionMeters,
          result.position.positionMeters,
        );
      entity.positionMeters = clone(result.position.positionMeters);
      this.surfaceAssignments!.set(entityId, {
        entityId,
        supportId: result.position.supportId,
      });
      if (bridgeCompanies) {
        if (result.distanceMeters > 0) bridgeProgress.add(group);
      } else {
        group.centroid = { x: entity.positionMeters.x, z: entity.positionMeters.z };
      }
      if (result.arrived) route.shift();
      if (route.length === 0) {
        this.surfaceStairReservations(group.factionId).releaseEntity(entityId);
        updateStepMovement(group, { status: 'arrived' });
      } else {
        updateStepMovement(group, { status: 'moving' });
      }
    }
    if (bridgeCompanies) {
      for (const group of moving) {
        const members = group.memberIds.map((id) => this.entityById.get(id)!);
        group.centroid = formationGeometry(members).centroid;
        const pending = group.memberIds.some((id) => (this.surfaceRoutes.get(id)?.length ?? 0) > 0);
        if (!pending) {
          if (group.formation) {
            for (const member of members) member.facingRadians = group.formation.facingRadians;
          }
          this.updateMovement(group, { status: 'arrived' });
        } else if (bridgeProgress.has(group)) {
          this.updateMovement(group, { status: 'moving' });
        } else {
          this.updateMovement(group, { status: 'blocked', reason: 'occupied' });
        }
      }
    }
    for (const [group, route] of [...this.surfaceGroupRoutes].sort(([left], [right]) =>
      left.groupId < right.groupId ? -1 : left.groupId > right.groupId ? 1 : 0,
    )) {
      if (!this.surfaceGroupCanMove(group)) continue;
      const members = group.memberIds.map((id) => this.entityById.get(id)!);
      const target = route[0];
      const start = { ...group.centroid, y: members[0].positionMeters.y };
      const distance = Math.hypot(
        target.positionMeters.x - start.x,
        target.positionMeters.y - start.y,
        target.positionMeters.z - start.z,
      );
      const allowance = Math.min(...members.map(stepAllowance));
      const arrived = distance <= allowance;
      const fraction = arrived ? 1 : allowance / distance;
      const anchor = arrived
        ? target.positionMeters
        : {
            x: start.x + (target.positionMeters.x - start.x) * fraction,
            y: start.y + (target.positionMeters.y - start.y) * fraction,
            z: start.z + (target.positionMeters.z - start.z) * fraction,
          };
      const memberIds = new Set(group.memberIds);
      const sweeps = members.map(({ positionMeters }, index) => ({
        from: positionMeters,
        to: {
          x: anchor.x + group.offsets[index].x,
          y: anchor.y,
          z: anchor.z + group.offsets[index].z,
        },
      }));
      if (
        sweeps.some((sweep, index) => sweepConflicts(members[index].entityId, sweep, memberIds))
      ) {
        this.updateMovement(group, { status: 'blocked', reason: 'occupied' });
        continue;
      }
      for (const [index, entity] of members.entries()) {
        const sweep = sweeps[index];
        accepted.set(entity.entityId, sweep);
        if (Math.hypot(sweep.to.x - sweep.from.x, sweep.to.z - sweep.from.z) > 1e-9)
          entity.facingRadians = normalizedTravelFacing(sweep.from, sweep.to);
        entity.positionMeters = sweep.to;
      }
      group.centroid = { x: anchor.x, z: anchor.z };
      if (arrived) route.shift();
      if (route.length === 0) this.surfaceGroupRoutes.delete(group);
      this.updateMovement(group, { status: route.length === 0 ? 'arrived' : 'moving' });
    }
    if (this.stairGroupTransfers.size)
      this.advanceSurfaceGroupTransfers(accepted, sweepConflicts, stepAllowance);
    for (const entity of this.entities) {
      const condition = entity.condition!;
      if (condition.incapacitated) continue;
      const sweep = accepted.get(entity.entityId);
      const travelled = sweep
        ? Math.hypot(
            sweep.to.x - sweep.from.x,
            sweep.to.y - sweep.from.y,
            sweep.to.z - sweep.from.z,
          )
        : 0;
      entity.condition = {
        ...condition,
        stamina: advanceCharacterCondition(
          condition,
          entity.equipment!,
          travelled,
          entity.ammunition,
        ).stamina,
      };
    }
  }

  private advanceSurfaceGroupTransfers(
    accepted: Map<Identifier, SupportedSweep>,
    sweepConflicts: (entityId: Identifier, sweep: SupportedSweep) => boolean,
    stepAllowance: (entity: LivingEntity) => number,
  ): void {
    const moving = [...this.stairGroupTransfers]
      .filter(([group]) => group.activeOrder.kind === 'move' && this.surfaceGroupCanMove(group))
      .sort(([left], [right]) =>
        left.groupId < right.groupId ? -1 : left.groupId > right.groupId ? 1 : 0,
      );
    const geometry = this.walkableStructure!;
    for (const [group, transfer] of moving) {
      const members = transfer.members.map(({ entityId }) => this.entityById.get(entityId)!);
      const step = (entity: LivingEntity, to: PositionMeters): 'blocked' | 'moving' | 'arrived' => {
        const { entityId, positionMeters } = entity;
        const supportId = this.surfaceAssignments!.get(entityId)!.supportId;
        const result = advanceSupportedStep(
          geometry,
          { supportId, positionMeters },
          { supportId, positionMeters: to, kind: 'destination' },
          stepAllowance(entity),
        );
        const sweep = { from: positionMeters, to: result.position.positionMeters };
        if (sweepConflicts(entityId, sweep)) return 'blocked';
        accepted.set(entityId, sweep);
        if (Math.hypot(sweep.to.x - sweep.from.x, sweep.to.z - sweep.from.z) > 1e-9)
          entity.facingRadians = normalizedTravelFacing(sweep.from, sweep.to);
        entity.positionMeters = clone(sweep.to);
        return result.arrived ? 'arrived' : 'moving';
      };
      const rest = (
        entity: LivingEntity,
        target: PositionMeters,
      ): 'blocked' | 'moving' | 'arrived' => {
        const { entityId, positionMeters } = entity;
        const occupied = this.entities
          .filter(
            (other) =>
              other.entityId !== entityId &&
              other.factionId === entity.factionId &&
              Math.abs(other.positionMeters.y - positionMeters.y) < SUPPORTED_BODY_HEIGHT_METERS,
          )
          .map(({ positionMeters }) => positionMeters);
        const route = geometry.restingPointRoute(
          this.surfaceAssignments!.get(entityId)!.supportId,
          positionMeters,
          target,
          CHARACTER_RADIUS_METERS,
          occupied,
        );
        if (!route?.length) return 'blocked';
        const result = step(entity, route[0].positionMeters);
        return result === 'arrived' && route.length > 1 ? 'moving' : result;
      };
      const at = (entity: LivingEntity, point: PositionMeters) =>
        Math.hypot(
          entity.positionMeters.x - point.x,
          entity.positionMeters.y - point.y,
          entity.positionMeters.z - point.z,
        ) <= 1e-9;

      let status: 'blocked' | 'moving' | 'arrived' = 'blocked';
      const friendly = moving.filter(([other]) => other.factionId === group.factionId);
      const incomingFile = friendly.filter(([, plan]) => plan.phase === 'transfer');
      if (transfer.phase === 'stage') {
        const bankOwner = friendly.find(
          ([, plan]) => plan.sourceId === transfer.sourceId && plan.phase === 'stage',
        );
        if (
          bankOwner?.[0] !== group ||
          incomingFile.some(([, plan]) => plan.sourceId === transfer.sourceId)
        ) {
          this.updateMovement(group, { status: 'blocked', reason: 'occupied' });
          continue;
        }
      }
      if (transfer.phase === 'stage' || transfer.phase === 'reform') {
        const staging = transfer.phase === 'stage';
        const moves = transfer.members.map((member, index) => ({
          entity: members[index],
          point: staging ? member.departure : member.destination,
        }));
        for (const { entity, point } of moves) {
          if (at(entity, point)) continue;
          if (rest(entity, point) === 'blocked') continue;
          status = 'moving';
          break;
        }
        if (moves.every(({ entity, point }) => at(entity, point))) {
          if (staging) {
            transfer.phase = 'transfer';
            status = 'moving';
          } else {
            this.stairGroupTransfers.delete(group);
            status = 'arrived';
          }
        }
      } else {
        const reservations = this.surfaceStairReservations(group.factionId);
        const holder = reservations.snapshot.find(
          ({ connectionId }) => connectionId === transfer.connectionId,
        );
        const activeFriendly =
          incomingFile.find(
            ([, plan]) => plan.members[plan.nextMember]?.entityId === holder?.entityId,
          ) ?? incomingFile.find(([, plan]) => plan.nextMember > 0 || plan.leg !== 'approach');
        const nextFriendly = activeFriendly ?? incomingFile[0];
        if (nextFriendly?.[0] === group) {
          const entity = members[transfer.nextMember];
          const { entityId } = entity;
          const assign = (supportId: Identifier) =>
            this.surfaceAssignments!.set(entityId, { entityId, supportId });
          switch (transfer.leg) {
            case 'approach':
              status = rest(entity, transfer.entryGate);
              if (status === 'arrived') transfer.leg = 'enter';
              break;
            case 'enter': {
              const [decision] = reservations.resolve(this.currentTick, [
                {
                  entityId,
                  connectionId: transfer.connectionId,
                  direction: transfer.direction,
                },
              ]);
              if (decision.status !== 'advance') break;
              status = step(entity, transfer.entry);
              if (status === 'arrived') {
                assign(transfer.connectionId);
                transfer.leg = 'cross';
              }
              break;
            }
            case 'cross':
              status = step(entity, transfer.exit);
              if (status === 'arrived') {
                assign(transfer.destinationId);
                transfer.leg = 'clear';
              }
              break;
            case 'clear':
              status = step(entity, transfer.exitGate);
              if (status === 'arrived') {
                reservations.releaseEntity(entityId);
                transfer.leg = 'park';
              }
              break;
            case 'park':
              status = rest(entity, transfer.members[transfer.nextMember].arrival);
              if (status === 'arrived') {
                transfer.nextMember += 1;
                transfer.leg = 'approach';
                if (transfer.nextMember === members.length) transfer.phase = 'reform';
              }
          }
        }
        if (status === 'arrived') status = 'moving';
      }
      group.centroid =
        status === 'arrived' &&
        group.activeOrder.kind === 'move' &&
        !supportsTowerCompaniesRuleset(this.scenario.rulesetId)
          ? clone(group.activeOrder.destinationMeters)
          : formationGeometry(members).centroid;
      this.updateMovement(
        group,
        status === 'blocked' ? { status, reason: 'occupied' } : { status },
      );
    }
  }

  private canJoinSkirmishCharge(entity: LivingEntity): boolean {
    return (
      entity.speciesId === 'human' &&
      this.isOnFoot(entity.entityId) &&
      canEngage(entity) &&
      entity.equipment !== undefined &&
      !entity.equipment.weaponMissing
    );
  }

  private infantryChargeIntents(): ReadonlyMap<LivingEntity, string> {
    const intents = new Map<LivingEntity, string>();
    for (const group of this.groups.values()) {
      const commandId = group.movement?.commandId;
      if (!commandId || !isCharge(group.activeOrder) || group.passage || group.reformation)
        continue;
      for (const id of group.movementMemberIds) {
        const entity = this.entityById.get(id)!;
        if (
          supportsTargetedChargeSkirmishRuleset(this.scenario.rulesetId)
            ? this.canJoinSkirmishCharge(entity)
            : canEngage(entity)
        )
          intents.set(entity, commandId);
      }
    }
    return intents;
  }

  private advanceReorientation(
    group: GroupState,
    plan: ReorientationPlan,
    starts: ReadonlyMap<Identifier, GroundPointMeters>,
    accepted: Map<Identifier, Segment>,
    maximumStep: (id: Identifier) => number,
  ): void {
    if (plan.members.some(({ id }) => !group.movementMemberIds.includes(id) || accepted.has(id))) {
      group.reorientation = undefined;
      this.updateMovement(group, { status: 'blocked', reason: 'morale' });
      return;
    }

    if (plan.turn === 0) {
      // Changing only the body headings keeps the circular collision footprints stationary.
      this.applyReorientationStep(
        group,
        plan,
        Math.min(plan.turnSpan, plan.progress + MAX_TURN_STEP),
        0,
      );
      return;
    }

    // One progress value keeps the rigid frame and all headings synchronized, even
    // when an intervening march left some bodies facing away from the frame.
    const remaining = plan.turnSpan - plan.progress;
    const frameRate = plan.turn / plan.turnSpan;
    const ownIds = new Set(group.movementMemberIds);
    const destinationTurn = group.activeOrder.kind === 'move';
    const claimedGates = destinationTurn
      ? this.trafficReservations
          .filter(
            (claim) =>
              claim.winner.factionId === group.factionId &&
              claim.winner !== group &&
              claim.loser !== group &&
              claim.follower?.group !== group &&
              !this.continuesOccupiedWaypointClaim(group, claim),
          )
          .flatMap((claim) => claim.occupiedGates ?? [claim.gate])
          .filter(
            (gate) => !plan.members.some(({ id }) => gateContainsPoint(gate, starts.get(id)!)),
          )
      : [];
    let step = Math.min(
      remaining,
      MAX_TURN_STEP,
      ...plan.members.map(({ id, radius }) =>
        radius > 0 ? maximumStep(id) / (radius * Math.abs(frameRate)) : Infinity,
      ),
    );
    for (let attempt = 0; attempt < 8 && step > 0; attempt++) {
      const progress = step === remaining ? plan.turnSpan : plan.progress + step;
      const angle = progress === plan.turnSpan ? plan.turn : progress * frameRate;
      const frameStep = step * frameRate;
      const sine = Math.sin(angle);
      const cosine = Math.cos(angle);
      const sweeps = plan.members.map(({ id, offset, radius }) => {
        const nextOffset = rotateOffset(offset, sine, cosine);
        return {
          id,
          offset: nextOffset,
          from: starts.get(id)!,
          to: { x: plan.center.x + nextOffset.x, z: plan.center.z + nextOffset.z },
          // The second derivative bounds the departure from linear motion over the tick.
          deviationMeters: (radius * frameStep ** 2) / 8,
        };
      });
      if (!sweeps.every((sweep) => this.staticMovementSweepIsClear(sweep))) break;
      if (this.terrain) {
        const costRatio = Math.max(
          ...sweeps.map(
            (sweep) => this.terrainSweeps.get(sweep)!.travelCostMeters / maximumStep(sweep.id),
          ),
        );
        if (costRatio > 1 + 1e-8) {
          step /= costRatio * 1.001;
          continue;
        }
      }
      // Members travel on one rigid rotation. Their distances from each other are constant.
      if (
        sweeps.some(
          (sweep) =>
            !sweepClearOfWarriors(
              sweep,
              ownIds,
              starts,
              accepted,
              destinationTurn ? this.animals : undefined,
              destinationTurn ? this.vehicles : undefined,
            ) ||
            (claimedGates.length > 0 &&
              routesTouchGates(
                [[sweep.from, sweep.to]],
                claimedGates,
                CHARACTER_RADIUS_METERS + sweep.deviationMeters,
              )),
        )
      ) {
        this.updateMovement(group, { status: 'blocked', reason: 'occupied' });
        return;
      }
      for (const sweep of sweeps) {
        this.entityById.get(sweep.id)!.positionMeters = this.groundPosition(sweep.to);
        accepted.set(sweep.id, sweep);
      }
      group.offsets = sweeps.map(({ offset }) => offset);
      this.applyReorientationStep(group, plan, progress, angle);
      return;
    }
    this.updateMovement(group, { status: 'blocked', reason: 'no-route' });
  }

  private applyReorientationStep(
    group: GroupState,
    plan: ReorientationPlan,
    progress: number,
    angle: number,
  ): void {
    const arrived = progress === plan.turnSpan;
    for (const { id, facing, turn } of plan.members) {
      this.entityById.get(id)!.facingRadians = arrived
        ? plan.target
        : normalizedFacing(facing + (turn / plan.turnSpan) * progress);
    }
    plan.progress = progress;
    group.movementFrameFacingRadians = arrived
      ? plan.target
      : normalizedFacing(plan.facing + angle);
    if (group.formation) {
      group.formation.facingRadians = group.movementFrameFacingRadians;
    }
    if (arrived) group.reorientation = undefined;
    this.updateMovement(group, { status: arrived ? 'arrived' : 'moving' });
  }

  private advanceMovement(ordersExecuted: boolean): void {
    this.formationContactStepping.clear();
    const infantryCharges = this.infantryCharges;
    infantryCharges?.beginTick(this.currentTick, this.infantryChargeIntents());
    const startPositions = new Map(
      this.entities
        .filter(
          (entity) =>
            (!this.mounts?.has(entity.entityId) ||
              this.mounts.get(entity.entityId)!.phase === 'mounting') &&
            (!this.harnesses?.has(entity.entityId) ||
              this.harnesses.get(entity.entityId)!.phase === 'harnessing') &&
            !this.ferries?.hasEntityAboard(entity.entityId),
        )
        .map((entity) => [
          entity.entityId,
          { x: entity.positionMeters.x, z: entity.positionMeters.z },
        ]),
    );
    const accepted = new Map<Identifier, Segment>();
    const movementLimits = new Map<Identifier, number>();
    if (this.characterConditionEnabled) {
      for (const entity of this.entities) {
        if (entity.condition?.incapacitated) continue;
        const readinessStep =
          characterReadiness(entity.equipment!, entity.condition!, entity.ammunition)
            .movementSpeedMetersPerSecond / TICK_HZ;
        movementLimits.set(
          entity.entityId,
          infantryCharges?.stepAllowance(entity.entityId, readinessStep, this.currentTick) ??
            readinessStep,
        );
      }
      if (this.shieldwallEnabled) {
        for (const group of this.groups.values()) {
          if (!isWithdrawal(group.activeOrder)) continue;
          for (const id of group.movementMemberIds)
            movementLimits.set(id, movementLimits.get(id)! * SHIELDWALL_WITHDRAW_SPEED_FACTOR);
        }
      }
    }
    const maximumStep = (entityId: Identifier): number =>
      movementLimits.get(entityId) ?? GROUP_SPEED_METERS_PER_SECOND / TICK_HZ;
    const groupMaximumStep = (group: GroupState): number =>
      Math.min(...group.movementMemberIds.map(maximumStep));
    let recoveryAvailable = true;
    const tryRecovery = () => {
      if (!recoveryAvailable) return false;
      recoveryAvailable = false;
      return true;
    };
    const arena = this.scenario.arenaBoundsMeters;
    const orderedGroups = [...this.groups.values()].sort((left, right) =>
      left.groupId < right.groupId ? -1 : left.groupId > right.groupId ? 1 : 0,
    );
    if (this.moraleSystem) this.advanceRouting(startPositions, accepted, maximumStep);
    this.releaseTrafficReservations();
    if (this.terrainTrafficEnabled && (this.structures || this.physicalLayout.gates.length)) {
      if (
        this.currentTick >= this.nextTerrainTrafficTick ||
        (!this.structures && (ordersExecuted || this.trafficPlanningDirty))
      ) {
        this.reserveTerrainTraffic(orderedGroups, startPositions);
        this.nextTerrainTrafficTick = this.currentTick + TERRAIN_TRAFFIC_REPLAN_TICKS;
      } else if (this.dirtyTerrainFactions.size) {
        this.reserveTerrainTraffic(orderedGroups, startPositions, this.dirtyTerrainFactions);
      }
      this.dirtyTerrainFactions.clear();
    } else if (ordersExecuted || this.trafficPlanningDirty) {
      this.reserveTraffic(orderedGroups, startPositions);
    }
    this.trafficPlanningDirty = false;
    const traffic = this.trafficWaitingGroups();
    const planningPositionsByFaction = new Map<
      Identifier,
      ReadonlyMap<Identifier, GroundPointMeters>
    >();
    const movementOrder = traffic.followers.size
      ? [...orderedGroups.filter((group) => !traffic.followers.has(group)), ...traffic.followers]
      : orderedGroups;
    for (const group of movementOrder) {
      if (group.reorientation) {
        this.advanceReorientation(
          group,
          group.reorientation,
          startPositions,
          accepted,
          maximumStep,
        );
        continue;
      }
      if (group.movementMemberIds.length === 0 || this.awaitingTopologyReplan(group)) continue;
      if (traffic.waiting.has(group)) {
        this.updateMovement(group, {
          status: 'blocked',
          reason: 'occupied',
          phase: group.movement?.phase,
        });
        continue;
      }
      if (group.reformation) {
        this.advanceReformation(group, startPositions, accepted, maximumStep);
        continue;
      }
      if (group.activeOrder.kind !== 'move' || group.movement?.reason === 'no-route') continue;
      if (group.passage) {
        const { obstacles, navigation } = this.planningLayoutFor(group.factionId, group);
        if (this.terrainTrafficEnabled && !planningPositionsByFaction.has(group.factionId)) {
          planningPositionsByFaction.set(
            group.factionId,
            new Map(
              [...startPositions].filter(
                ([id]) => this.entityById.get(id)!.factionId === group.factionId,
              ),
            ),
          );
        }
        const progress = advancePassage(group.passage, {
          positions: startPositions,
          planningPositions: planningPositionsByFaction.get(group.factionId),
          arena,
          obstacles,
          planning: navigation,
          recoverFinalSlot:
            this.scenario.rulesetId === TERRAIN_GATES_V7_RULESET_ID ||
            supportsRouteAwareTerrainReservations(this.scenario.rulesetId),
          tryRecovery,
          maximumStepMeters: maximumStep,
          proposeStep: this.terrain
            ? (id, from, to) => this.movementStep(from, to, maximumStep(id))
            : undefined,
          tryMove: (entityId, to) => {
            if (!group.movementMemberIds.includes(entityId) || accepted.has(entityId)) return false;
            const from = startPositions.get(entityId)!;
            const sweep = { from, to };
            if (
              distanceSquared(from, to) > (maximumStep(entityId) + 1e-9) ** 2 ||
              !this.staticMovementSweepIsClear(sweep) ||
              !sweepClearOfWarriors(
                sweep,
                new Set([entityId]),
                startPositions,
                accepted,
                this.animals,
                this.vehicles,
              )
            )
              return false;
            const entity = this.entityById.get(entityId)!;
            const position = this.groundPosition(to);
            entity.positionMeters = this.terrain ? position : { ...to, y: position.y };
            if (!isWithdrawal(group.activeOrder) && (from.x !== to.x || from.z !== to.z))
              entity.facingRadians = normalizedTravelFacing(from, to);
            accepted.set(entityId, sweep);
            return true;
          },
        });
        group.centroid = formationGeometry(
          group.movementMemberIds.map((id) => this.entityById.get(id)!),
        ).centroid;
        this.updateMovement(group, progress);
        if (progress.status === 'arrived') {
          group.passage = undefined;
          group.centroid = { ...group.activeOrder.destinationMeters };
          this.faceFormation(group);
        }
        continue;
      }
      if (group.route.length === 0) continue;
      const movementOffsets = traffic.stagingOffsets.get(group) ?? group.offsets;
      let candidateCentroid = stepToward(group.centroid, group.route[0], groupMaximumStep(group));
      if (this.terrain) {
        const proposed = candidateCentroid;
        const terrainFraction = Math.min(
          ...group.movementMemberIds.map((id, index) =>
            this.terrainStepFraction(
              startPositions.get(id)!,
              {
                x: proposed.x + movementOffsets[index].x,
                z: proposed.z + movementOffsets[index].z,
              },
              maximumStep(id),
            ),
          ),
        );
        if (terrainFraction === 0) {
          group.route = [];
          this.updateMovement(group, { status: 'blocked', reason: 'no-route' });
          continue;
        }
        if (terrainFraction < 1) {
          candidateCentroid = {
            x: group.centroid.x + (proposed.x - group.centroid.x) * terrainFraction,
            z: group.centroid.z + (proposed.z - group.centroid.z) * terrainFraction,
          };
        }
      }
      const memberIds = new Set(group.movementMemberIds);
      const sweeps = group.movementMemberIds.map((memberId, index) => ({
        memberId,
        from: startPositions.get(memberId)!,
        to: {
          x: candidateCentroid.x + movementOffsets[index].x,
          z: candidateCentroid.z + movementOffsets[index].z,
        },
      }));
      const staticSafe = sweeps.every((sweep) => this.staticMovementSweepIsClear(sweep));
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
      const occupied = sweeps.some(
        (sweep) =>
          !sweepClearOfWarriors(
            sweep,
            memberIds,
            startPositions,
            accepted,
            this.animals,
            this.vehicles,
          ),
      );
      if (occupied) {
        if (group.movement?.status !== 'blocked' || group.movement.reason !== 'occupied') {
          group.movement = {
            status: 'blocked',
            changedTick: this.currentTick,
            commandId: group.movement?.commandId,
            reason: 'occupied',
          };
        }
        if (
          this.adaptiveMovementEnabled &&
          !traffic.yielding.has(group) &&
          this.currentTick - group.movement.changedTick >= RECOVERY_AFTER_TICKS &&
          this.currentTick >= (group.nextRecoveryTick ?? 0) &&
          tryRecovery()
        ) {
          group.nextRecoveryTick = this.currentTick + RECOVERY_AFTER_TICKS;
          const plan = this.adaptivePlan(group, group.activeOrder.destinationMeters, true);
          if (plan?.kind === 'passage') {
            group.route = [];
            group.passage = plan;
            this.updateMovement(group, {
              status: 'blocked',
              reason: 'occupied',
              phase: 'compressing',
            });
          }
        }
        continue;
      }
      const dx = candidateCentroid.x - group.centroid.x;
      const dz = candidateCentroid.z - group.centroid.z;
      const moved = dx !== 0 || dz !== 0;
      const facing = normalizedTravelFacing(group.centroid, candidateCentroid);
      for (const sweep of sweeps) {
        const entity = this.entityById.get(sweep.memberId)!;
        entity.positionMeters = this.groundPosition(sweep.to);
        if (moved && !isWithdrawal(group.activeOrder)) entity.facingRadians = facing;
        accepted.set(sweep.memberId, sweep);
      }
      group.centroid = candidateCentroid;
      if (distanceSquared(candidateCentroid, group.route[0]) <= 1e-16) group.route.shift();
      if (group.route.length === 0 && traffic.yielding.has(group)) {
        this.updateMovement(group, { status: 'blocked', reason: 'occupied' });
        continue;
      }
      const nextStatus = group.route.length === 0 ? 'arrived' : 'moving';
      if (nextStatus === 'arrived') this.faceFormation(group);
      if (group.movement?.status !== nextStatus) {
        group.movement = {
          status: nextStatus,
          changedTick: this.currentTick,
          commandId: group.movement?.commandId,
        };
      }
    }
    if (supportsFormationContact(this.scenario.rulesetId)) {
      this.advanceFormationContact(orderedGroups, startPositions, accepted, maximumStep);
    }
    if (this.scenario.rulesetId === EVASIVE_FOOTWORK_RULESET_ID)
      this.advanceEvasiveFootwork(orderedGroups, startPositions, accepted, maximumStep);
    this.advanceCombatFormation(orderedGroups, startPositions, accepted, maximumStep);
    if (this.animals?.states.length) {
      if (this.packDelivery) this.advancePackHandlerApproach(startPositions, accepted);
      this.vehicles?.beginMovementTick();
      const ambientSightRange = this.environment!.current.ambientSightRangeMeters;
      const dynamicSight = vehicleSightConditions(this.vehicles?.states ?? [], this.fireSight);
      if (orderedGroups.some((group) => group.mountedAttackTargetId))
        this.refreshMountedAttacks(this.makePerceptionFrame(), true);
      this.animals.advance(this.currentTick, {
        warriorStarts: startPositions,
        warriorSweeps: accepted,
        riding: this.ridingInputs(),
        ...(this.packDelivery ? { leading: this.leadingInputs(startPositions, accepted) } : {}),
        ...(this.vehicles
          ? {
              vehicleBlocksSweep: (sweep: Segment, radiusMeters: number, animalId: string) => {
                const attached = [...(this.harnesses?.values() ?? [])].find(
                  (harness) => harnessControlsHorse(harness) && harness.horseEntityId === animalId,
                );
                return this.vehicles!.blocksSweep(sweep, radiusMeters, attached?.vehicleId);
              },
            }
          : {}),
        groundWetnessFraction: this.groundWetness,
        fire: this.fire!.current,
        flames: this.fireSources.filter(({ kind }) => kind === 'flame'),
        canSeePoint: (animal, profile, point, ignoredVolumeId) =>
          animalSeesPoint(
            animal,
            profile,
            point,
            this.visibilityGeometry!,
            ambientSightRange,
            dynamicSight,
            ignoredVolumeId,
            this.packDelivery?.definition.camelId === animal.entityId
              ? this.packDelivery.packGear.posture
              : undefined,
          ),
      });
      this.refreshMountedPoses();
    }
    if (this.characterConditionEnabled) {
      for (const entity of this.entities) {
        const sweep = accepted.get(entity.entityId);
        const terrainSweep = sweep && this.terrain ? this.terrainSweeps.get(sweep)! : undefined;
        infantryCharges?.finishMovement(
          entity.entityId,
          sweep,
          this.currentTick,
          terrainSweep?.groundDistanceMeters,
        );
        const travelled = sweep
          ? (terrainSweep?.effortDistanceMeters ??
              Math.hypot(sweep.to.x - sweep.from.x, sweep.to.z - sweep.from.z)) *
            (infantryCharges?.effortDistanceMultiplier(entity.entityId) ?? 1)
          : 0;
        if (this.meleeCombat) {
          const condition = entity.condition!;
          if (condition.incapacitated) continue;
          const activeStrike =
            entity.meleeState?.phase === 'wind-up' ||
            entity.meleeState?.phase === 'recovery' ||
            isDefensePhase(entity.meleeState);
          const activeRanged =
            entity.weaponState?.mode === 'switching' ||
            (entity.rangedState !== undefined && entity.rangedState.phase !== 'ready');
          if (travelled === 0 && (activeStrike || activeRanged)) continue;
          entity.condition = {
            ...condition,
            stamina: advanceCharacterCondition(
              condition,
              entity.equipment!,
              travelled * (this.evasionEffort.get(entity.entityId) ?? 1),
              entity.ammunition,
              infantryCharges?.allowsRest(entity.entityId, this.currentTick),
            ).stamina,
          };
        } else {
          entity.condition = advanceCharacterCondition(
            entity.condition!,
            entity.equipment!,
            travelled,
          );
        }
      }
    }
  }

  private advanceMoveWaypoints(): void {
    for (const installed of this.groups.values()) {
      let group = installed;
      let movement = this.waypointMovement(group);
      while (
        group.activeOrder.kind === 'move' &&
        movement?.status === 'arrived' &&
        movement.commandId &&
        !this.activeAttackTarget(group)
      ) {
        const commandId = movement.commandId;
        const facing = group.pendingDestinationFacingRadians;
        if (facing !== undefined) {
          group.pendingDestinationFacingRadians = undefined;
          this.installReorientation(group, facing, commandId);
          if (group.movement?.status !== 'arrived') break;
        }
        const suffix = group.activeOrder.remainingWaypointsMeters;
        if (!suffix) break;
        const [waypoint, ...remainingWaypointsMeters] = suffix;
        group = this.installNextMoveWaypoint(
          group,
          moveWithSuffix(moveToWaypoint(waypoint), remainingWaypointsMeters),
          groupMoveRefs(group, group.activeOrder).slice(1),
        );
        movement = this.waypointMovement(group);
      }
      if (group !== installed) this.markTrafficPlanningDirty(group.factionId);
    }
  }

  private waitForAttackApproach(group: GroupState, commandId: Identifier): void {
    group.route = [];
    group.passage = undefined;
    group.reformation = undefined;
    group.reorientation = undefined;
    group.nextRecoveryTick = undefined;
    group.pendingDestinationFacingRadians = undefined;
    group.attackApproach = undefined;
    group.movement = { status: 'holding', changedTick: this.currentTick, commandId };
  }

  private advanceAttackWaypoints(targetSight?: VisualFrame): void {
    const sharedAttack = supportsCombinedSharedAttack(this.scenario.rulesetId);
    for (const installed of this.groups.values()) {
      let group = installed;
      while (group.activeOrder.kind === 'move') {
        const targetId = this.activeAttackTarget(group);
        if (!targetId) break;
        if (sharedAttack) targetSight ??= this.makePerceptionFrame();
        const contact = this.visibleAttackContact(group.factionId, targetId, targetSight);
        const members = this.attackWaypointMembers(group);
        if (contact && members.length) {
          this.updateAttackApproach(group, group.activeOrder, contact, members);
          break;
        }
        const remaining = this.projectWaypointRemoval(
          { move: group.activeOrder, refs: groupMoveRefs(group, group.activeOrder) },
          0,
        );
        if (!remaining.move) {
          group.activeOrder = { kind: 'hold' };
          this.installMovementOrder(group, group.activeOrder, group.movement!.commandId!);
          this.markTrafficPlanningDirty(group.factionId);
          break;
        }
        group = this.installNextMoveWaypoint(group, remaining.move, remaining.refs);
      }
      if (group !== installed) this.markTrafficPlanningDirty(group.factionId);
    }
  }

  private updateAttackApproach(
    group: GroupState,
    move: MoveOrder,
    contact: EnemyContact,
    members: readonly LivingEntity[],
  ): void {
    const target = contact.positionMeters;
    const melee = members.filter((member) => !this.canShootAttackTarget(member, contact));
    const ranged = melee.length === 0;
    const candidates = ranged ? members : melee;
    if (
      !group.attackApproach ||
      group.attackApproach.ranged !== ranged ||
      !candidates.some(({ entityId }) => entityId === group.attackApproach?.memberId) ||
      distanceSquared(group.attackApproach.position, target) >= 0.25 ** 2
    ) {
      const approach = candidates.reduce<LivingEntity | undefined>(
        (nearest, member) =>
          nearest &&
          distanceSquared(nearest.positionMeters, target) <=
            distanceSquared(member.positionMeters, target)
            ? nearest
            : member,
        undefined,
      );
      if (approach) {
        const position = approach.positionMeters;
        const distance = Math.sqrt(distanceSquared(position, target));
        const equipment = approach.equipment && resolveEquipment(approach.equipment);
        const minimumBowRange = RANGED_PROFILE.minimumAimRangeMeters;
        const range = ranged
          ? Math.min(18, Math.max(minimumBowRange + 0.5, distance))
          : Math.max(
              CHARACTER_RADIUS_METERS * 2 + 0.06,
              Math.min(equipment?.weapon.reachMeters ?? 0.8, 1.15),
            );
        const travel = distance && (ranged || distance > range) ? 1 - range / distance : 0;
        const bounds = insetBounds(this.scenario.arenaBoundsMeters, group.offsets);
        const destination = {
          x: Math.max(
            bounds.minX,
            Math.min(bounds.maxX, group.centroid.x + (target.x - position.x) * travel),
          ),
          z: Math.max(
            bounds.minZ,
            Math.min(bounds.maxZ, group.centroid.z + (target.z - position.z) * travel),
          ),
        };
        const commandId = group.movement!.commandId!;
        group.activeOrder = { ...move, destinationMeters: destination };
        this.installMovementOrder(group, group.activeOrder, commandId);
        group.attackApproach = {
          position: { x: target.x, z: target.z },
          ranged,
          memberId: approach.entityId,
        };
        this.markTrafficPlanningDirty(group.factionId);
      }
    }
    if (group.route.length || group.passage || group.reformation) return;
    for (const entity of members) {
      const rangedPhase = entity.rangedState?.phase;
      if (
        entity.meleeState?.phase !== 'ready' ||
        rangedPhase === 'drawing' ||
        rangedPhase === 'aiming'
      )
        continue;
      const targetFacing = normalizedTravelFacing(entity.positionMeters, target);
      const turn = shortestFacingTurn(entity.facingRadians, targetFacing);
      entity.facingRadians = normalizedFacing(
        entity.facingRadians + Math.max(-MAX_TURN_STEP, Math.min(MAX_TURN_STEP, turn)),
      );
    }
  }

  private hasAttackBow(entity: LivingEntity): boolean {
    return (
      this.rangedEnabled &&
      entity.equipment?.ranged !== undefined &&
      (entity.ammunition?.arrowsRemaining ?? 0) > 0
    );
  }

  private attackWaypointMembers(group: GroupState): LivingEntity[] {
    return group.movementMemberIds
      .map((id) => this.entityById.get(id)!)
      .filter(
        (member) =>
          canEngage(member) &&
          this.canMoveOnFoot(member) &&
          (this.hasAttackBow(member) ||
            (member.equipment !== undefined && !member.equipment.weaponMissing)),
      );
  }

  private canShootAttackTarget(entity: LivingEntity, contact: EnemyContact): boolean {
    return (
      this.hasAttackBow(entity) &&
      (entity.equipment!.weaponMissing === true ||
        distanceSquared(entity.positionMeters, contact.positionMeters) >=
          RANGED_PROFILE.minimumAimRangeMeters ** 2)
    );
  }

  private installNextMoveWaypoint(
    previous: GroupState,
    order: MoveOrder,
    refs: MoveWaypointRef[],
  ): GroupState {
    // Reservations can still belong to the previous leg after the active destination changes.
    const commandId = previous.movement!.commandId!;
    const group = {
      ...previous,
      activeOrder: order,
      waypointCommandId: commandId,
      moveWaypointRefs: refs,
      attackApproach: undefined,
    };
    this.groups.set(group.groupId, group);
    if (order.destinationSurfaceId !== undefined || this.canEditMountedWaypoints(group)) {
      this.installMovementOrder(group, order, commandId);
      return group;
    }
    if (this.attackWaypointTarget(group, refs[0])) {
      this.waitForAttackApproach(group, commandId);
      return group;
    }
    if (this.ordinaryMoveDestinationRejection(order.destinationMeters, group.offsets)) {
      group.route = [];
      group.movement = {
        status: 'blocked',
        reason: 'no-route',
        changedTick: this.currentTick,
        commandId,
      };
      return group;
    }
    this.installMovementOrder(group, order, commandId);
    const [stop] = group.route;
    if (
      group.route.length === 1 &&
      stop.x === group.centroid.x &&
      stop.z === group.centroid.z &&
      group.movementMemberIds.every((id, index) => {
        const position = this.entityById.get(id)!.positionMeters;
        return (
          position.x === stop.x + group.offsets[index].x &&
          position.z === stop.z + group.offsets[index].z
        );
      })
    ) {
      group.route = [];
      this.faceFormation(group);
      this.updateMovement(group, { status: 'arrived' });
    }
    return group;
  }

  private advanceFormationContact(
    groups: readonly GroupState[],
    startPositions: ReadonlyMap<Identifier, GroundPointMeters>,
    accepted: Map<Identifier, Segment>,
    maximumStep: (entityId: Identifier) => number,
  ): void {
    this.formationContactRelieving.clear();
    const activeGroups = new Set<Identifier>();
    for (const group of groups) {
      if (group.activeOrder.kind !== 'engage' || !group.formation || group.combatFormation)
        continue;
      activeGroups.add(group.groupId);
      const orderCommandId = group.movement?.commandId;
      let anchors = this.formationContactAnchors.get(group.groupId);
      if (!anchors || anchors.orderCommandId !== orderCommandId) {
        anchors = { orderCommandId, positions: new Map() };
        this.formationContactAnchors.set(group.groupId, anchors);
      }

      const members = group.movementMemberIds.map((id) => this.entityById.get(id)!);
      for (const { entityId, positionMeters } of members) {
        if (!anchors.positions.has(entityId)) anchors.positions.set(entityId, positionMeters);
      }
      const contacts = (id: Identifier) => this.perceptionFrame?.contactsFor(id) ?? [];
      if (anchors.relief) {
        const { frontId, reserveId, deadlineTick } = anchors.relief;
        if (
          this.currentTick >= deadlineTick ||
          [frontId, reserveId].some(
            (id) =>
              !group.movementMemberIds.includes(id) || !canFollowOrders(this.entityById.get(id)!),
          )
        ) {
          for (const id of [frontId, reserveId]) {
            const position = this.entityById.get(id)?.positionMeters;
            if (position) anchors.positions.set(id, position);
          }
          anchors.relief = undefined;
          anchors.nextReliefTick = this.currentTick + 90;
        }
      } else if (this.currentTick >= (anchors.nextReliefTick ?? 0)) {
        anchors.relief = planFormationRelief(
          this.currentTick,
          group.formation,
          members,
          anchors.positions,
          (id) => formationContactPressured(this.entityById.get(id)!, contacts(id)),
          (sweeps, participants) =>
            sweeps.every(
              (sweep) =>
                this.staticMovementSweepIsClear(sweep) &&
                sweepClearOfWarriors(
                  sweep,
                  participants,
                  startPositions,
                  accepted,
                  this.animals,
                  this.vehicles,
                ),
            ),
        );
      }

      let moved = false;
      const relief = anchors.relief;
      if (relief) {
        this.formationContactRelieving.add(relief.frontId);
        this.formationContactRelieving.add(relief.reserveId);
        const step = relief.steps[relief.nextStep];
        moved = this.moveFormationContactMember(
          step.entityId,
          step.destination,
          maximumStep(step.entityId) * FORMATION_RELIEF_PACE_FACTOR,
          startPositions,
          accepted,
        );
        if (
          distanceSquared(this.entityById.get(step.entityId)!.positionMeters, step.destination) <
          1e-12
        ) {
          relief.nextStep++;
          if (relief.nextStep === relief.steps.length) {
            anchors.positions.set(relief.frontId, relief.reserveAnchor);
            anchors.positions.set(relief.reserveId, relief.frontAnchor);
            anchors.relief = undefined;
          }
        }
      }

      for (const entity of members) {
        const { entityId } = entity;
        if (
          this.formationContactRelieving.has(entityId) ||
          !canEngage(entity) ||
          entity.meleeState?.phase === 'wind-up' ||
          (entity.weaponState !== undefined && entity.weaponState.mode !== 'melee')
        )
          continue;
        const goal = formationContactDestination(
          entity,
          anchors.positions.get(entityId)!,
          contacts(entityId),
        );
        moved =
          this.moveFormationContactMember(
            entityId,
            goal,
            maximumStep(entityId) * FORMATION_CONTACT_PACE_FACTOR,
            startPositions,
            accepted,
          ) || moved;
      }

      if (moved) Object.assign(group, formationGeometry(members));
    }
    for (const groupId of this.formationContactAnchors.keys()) {
      if (!activeGroups.has(groupId)) this.formationContactAnchors.delete(groupId);
    }
  }

  private moveFormationContactMember(
    entityId: Identifier,
    goal: GroundPointMeters,
    allowance: number,
    startPositions: ReadonlyMap<Identifier, GroundPointMeters>,
    accepted: Map<Identifier, Segment>,
  ): boolean {
    const from = startPositions.get(entityId);
    if (!from || accepted.has(entityId)) return false;
    const to = this.movementStep(from, goal, allowance);
    if (distanceSquared(from, to) < 1e-12) return false;
    const sweep = { from, to };
    if (
      !this.staticMovementSweepIsClear(sweep) ||
      !sweepClearOfWarriors(
        sweep,
        new Set([entityId]),
        startPositions,
        accepted,
        this.animals,
        this.vehicles,
      )
    )
      return false;
    this.entityById.get(entityId)!.positionMeters = this.groundPosition(to);
    accepted.set(entityId, sweep);
    this.formationContactStepping.add(entityId);
    return true;
  }

  private advanceCombatFormation(
    groups: readonly GroupState[],
    starts: ReadonlyMap<Identifier, GroundPointMeters>,
    accepted: Map<Identifier, Segment>,
    maximumStep: (entityId: Identifier) => number,
  ): void {
    this.dispersedCombatMembers.clear();
    this.combatFormationLaneChecks.clear();
    const engaging = groups.filter(
      (group) =>
        group.combatFormation === 'engage-at-will' &&
        group.activeOrder.kind === 'engage' &&
        this.canSetCombatFormation(group),
    );
    const engagingIds = new Set(engaging.map(({ groupId }) => groupId));
    for (const id of this.combatFormationAnchors.keys()) {
      if (!engagingIds.has(id)) this.combatFormationAnchors.delete(id);
    }
    if (!engaging.length) return;

    const sight = this.makePerceptionFrame();
    const personalSight = engaging.some((group) => this.usesFlatEngagementMode(group))
      ? this.makeFlatEngagementFrame()
      : undefined;
    for (const group of engaging) {
      const orderCommandId = group.movement?.commandId;
      let anchors = this.combatFormationAnchors.get(group.groupId);
      if (!anchors || anchors.orderCommandId !== orderCommandId) {
        anchors = { orderCommandId, positions: new Map() };
        this.combatFormationAnchors.set(group.groupId, anchors);
      }
      const members = group.movementMemberIds.map((id) => this.entityById.get(id)!);
      const { obstacles } = this.layoutFor(group.factionId);
      const groupSight = this.usesFlatEngagementMode(group) ? personalSight : sight;
      const visibleOpponents =
        !groupSight && this.scenario.contactPolicy === 'all-visible-sandbox'
          ? this.entities.filter(
              (entity) => entity.factionId !== group.factionId && !entity.condition?.incapacitated,
            )
          : [];
      let moved = false;
      for (const entity of members) {
        const { entityId, positionMeters } = entity;
        const anchor = anchors.positions.get(entityId) ?? positionMeters;
        anchors.positions.set(entityId, anchor);
        this.combatFormationLaneChecks.add(entityId);
        if (
          canEngage(entity) &&
          entity.meleeState?.phase === 'ready' &&
          (entity.weaponState === undefined || entity.weaponState.mode === 'melee') &&
          !this.infantryCharges?.isRecovering(entityId, this.currentTick) &&
          !this.evasionInRecovery(entityId) &&
          !accepted.has(entityId)
        ) {
          const approaches = localCombatApproaches(
            entity,
            groupSight?.contactsFor(entityId) ?? visibleOpponents,
            this.entities,
            obstacles,
          );
          const allowance = maximumStep(entityId) * COMBAT_FORMATION_PACE_FACTOR;
          for (const approach of approaches) {
            const destinations = localCombatDestinations(
              positionMeters,
              anchor,
              approach,
              allowance,
            );
            const stepped = destinations.some((goal) =>
              this.moveFormationContactMember(entityId, goal, allowance, starts, accepted),
            );
            if (!stepped && destinations.length > 0) continue;
            entity.facingRadians = normalizedTravelFacing(entity.positionMeters, approach.target);
            moved ||= stepped;
            break;
          }
        }
        if (distanceSquared(anchor, entity.positionMeters) > CHARACTER_RADIUS_METERS ** 2)
          this.dispersedCombatMembers.add(entityId);
      }
      if (moved) Object.assign(group, formationGeometry(members));
    }
  }

  private evasionInRecovery(entityId: Identifier): boolean {
    return this.currentTick < (this.evasionRecovery.get(entityId) ?? 0);
  }

  private advanceEvasiveFootwork(
    groups: readonly GroupState[],
    starts: ReadonlyMap<Identifier, GroundPointMeters>,
    accepted: Map<Identifier, Segment>,
    maximumStep: (entityId: Identifier) => number,
  ): void {
    this.evasionEffort.clear();
    const sight = this.perceptionFrame;
    if (!sight) return;
    for (const [id, step] of this.evasionSteps) {
      const observed = sight.contactFor(id, step.attackerId)?.meleeState;
      if (observed?.phase !== 'wind-up' || observed.phaseEndsTick !== step.impactTick)
        this.evasionSteps.delete(id);
    }
    for (const group of groups) {
      if (
        group.activeOrder.kind !== 'engage' ||
        group.formation?.stance === 'shieldwall' ||
        group.combatFormation
      ) {
        for (const id of group.memberIds) this.evasionSteps.delete(id);
        continue;
      }
      const members = group.movementMemberIds.map((id) => this.entityById.get(id)!);
      let moved = false;
      for (const entity of members) {
        const { entityId, condition } = entity;
        if (
          !canEngage(entity) ||
          !condition ||
          entity.meleeState?.phase !== 'ready' ||
          (entity.weaponState !== undefined && entity.weaponState.mode !== 'melee')
        ) {
          this.evasionSteps.delete(entityId);
          continue;
        }
        const from = starts.get(entityId);
        if (!from || accepted.has(entityId)) continue;
        const excluded = new Set([entityId]);
        const clear = (sweep: Segment): boolean =>
          this.staticMovementSweepIsClear(sweep) &&
          sweepClearOfWarriors(sweep, excluded, starts, accepted, this.animals, this.vehicles);
        let step = this.evasionSteps.get(entityId);
        if (!step && !this.evasionInRecovery(entityId) && condition.stamina >= 0.15) {
          const threats = sight
            .contactsFor(entityId)
            .flatMap((contact) =>
              contact.meleeState?.phase === 'wind-up' &&
              contact.meleeState.phaseEndsTick >= this.currentTick &&
              contact.meleeState.phaseEndsTick - this.currentTick <= EVASIVE_STEP_LEAD_TICKS &&
              isObservedMeleeThreat(entity, contact)
                ? [{ contact, impactTick: contact.meleeState.phaseEndsTick }]
                : [],
            )
            .sort(
              (a, b) =>
                a.impactTick - b.impactTick ||
                (a.contact.entityId < b.contact.entityId
                  ? -1
                  : a.contact.entityId > b.contact.entityId
                    ? 1
                    : 0),
            );
          for (const { contact, impactTick } of threats) {
            const destination = evasionDestination(entity, contact, (to) => clear({ from, to }));
            if (destination) {
              step = { attackerId: contact.entityId, impactTick, destination };
              this.evasionSteps.set(entityId, step);
              break;
            }
          }
        }
        if (!step) continue;
        const armorMass = this.evasionArmorMass.get(entityId) ?? 0;
        const allowance = maximumStep(entityId) * evasionPaceFactor(entity, armorMass);
        const to = this.movementStep(from, step.destination, allowance);
        const sweep = { from, to };
        if (distanceSquared(from, to) < 1e-12 || !clear(sweep)) continue;
        entity.positionMeters = this.groundPosition(to);
        accepted.set(entityId, sweep);
        this.evasionEffort.set(entityId, evasionEffortMultiplier(armorMass));
        this.evasionRecovery.set(entityId, this.currentTick + EVASIVE_STEP_RECOVERY_TICKS);
        moved = true;
      }
      if (moved) Object.assign(group, formationGeometry(members));
    }
  }

  private nearestRoutingThreat(entity: LivingEntity): GroundPointMeters | undefined {
    if (this.perceptionFrame) {
      return [...this.perceptionFrame.contactsFor(entity.entityId)]
        .filter(
          (contact) =>
            contact.meleeState?.phase !== 'incapacitated' &&
            distanceSquared(entity.positionMeters, contact.positionMeters) <=
              THREAT_RADIUS_METERS ** 2,
        )
        .sort(
          (a, b) =>
            distanceSquared(entity.positionMeters, a.positionMeters) -
              distanceSquared(entity.positionMeters, b.positionMeters) ||
            (a.entityId < b.entityId ? -1 : a.entityId > b.entityId ? 1 : 0),
        )[0]?.positionMeters;
    }
    if (this.scenario.contactPolicy !== 'all-visible-sandbox') return undefined;
    let nearest: LivingEntity | undefined;
    let nearestDistance = THREAT_RADIUS_METERS ** 2;
    for (const opponent of this.entities) {
      if (opponent.factionId === entity.factionId || opponent.condition?.incapacitated) continue;
      const distance = distanceSquared(entity.positionMeters, opponent.positionMeters);
      if (distance > nearestDistance) continue;
      if (
        !nearest ||
        distance < nearestDistance ||
        (distance === nearestDistance && opponent.entityId < nearest.entityId)
      ) {
        nearest = opponent;
        nearestDistance = distance;
      }
    }
    return nearest?.positionMeters;
  }

  private planRoutingRoute(
    entity: LivingEntity,
    threatPosition: GroundPointMeters,
    attempt: number,
  ): GroundPointMeters[] {
    const origin = entity.positionMeters;
    const heading = Math.atan2(origin.x - threatPosition.x, origin.z - threatPosition.z);
    const bounds = this.scenario.arenaBoundsMeters;
    const { obstacles, navigation } = this.planningLayoutFor(entity.factionId);
    const margin = CHARACTER_RADIUS_METERS + STATIC_SAFETY_METERS;
    const candidates = [0, Math.PI / 4, -Math.PI / 4, Math.PI / 2, -Math.PI / 2];
    for (let index = 0; index < candidates.length; index += 1) {
      const angle = heading + candidates[(index + attempt) % candidates.length];
      const destination = {
        x: Math.max(
          bounds.minX + margin,
          Math.min(bounds.maxX - margin, origin.x + Math.sin(angle) * 8),
        ),
        z: Math.max(
          bounds.minZ + margin,
          Math.min(bounds.maxZ - margin, origin.z + Math.cos(angle) * 8),
        ),
      };
      if (distanceSquared(origin, destination) <= 0.01) continue;
      if (distanceSquared(destination, threatPosition) <= distanceSquared(origin, threatPosition))
        continue;
      const route = planFormationRoute(
        origin,
        destination,
        [{ x: 0, z: 0 }],
        bounds,
        obstacles,
        navigation,
      );
      if (route?.length) return route;
    }
    return [];
  }

  private advanceRouting(
    starts: ReadonlyMap<Identifier, GroundPointMeters>,
    accepted: Map<Identifier, Segment>,
    maximumStep: (entityId: Identifier) => number,
  ): void {
    const routers = this.entities
      .filter(
        (entity) =>
          entity.moraleState?.status === 'routing' &&
          !entity.condition?.incapacitated &&
          !this.mounts?.has(entity.entityId) &&
          !this.harnesses?.has(entity.entityId) &&
          !this.ferries?.controlsEntity(entity.entityId),
      )
      .sort((a, b) => (a.entityId < b.entityId ? -1 : a.entityId > b.entityId ? 1 : 0));
    const routingIds = new Set(routers.map((entity) => entity.entityId));
    for (const id of this.routingPlans.keys())
      if (!routingIds.has(id)) this.routingPlans.delete(id);
    let remainingReplans = ROUTING_REPLAN_BUDGET;
    for (const entity of routers) {
      const threat = this.fireThreats?.get(entity.entityId) ?? this.nearestRoutingThreat(entity);
      if (!threat && !this.perceptionFrame) {
        this.routingPlans.delete(entity.entityId);
        continue;
      }
      const previousPlan = this.routingPlans.get(entity.entityId);
      // Once the last known escape leg finishes without another threat, rest and recover.
      if (this.perceptionFrame && !threat && previousPlan?.waypoints.length === 0) continue;
      const plan: RoutingPlan = previousPlan ?? {
        waypoints: [],
        retryTick: this.currentTick,
        attempt: 0,
      };
      if (this.perceptionFrame && threat) plan.lastThreatPosition = clone(threat);
      const threatPosition = threat ??
        plan.lastThreatPosition ?? {
          x: entity.positionMeters.x + Math.sin(entity.facingRadians) * 4,
          z: entity.positionMeters.z + Math.cos(entity.facingRadians) * 4,
        };
      if (this.perceptionFrame && !plan.lastThreatPosition)
        plan.lastThreatPosition = threatPosition;
      this.routingPlans.set(entity.entityId, plan);
      const currentDestination = plan.waypoints.at(-1);
      if (
        currentDestination &&
        threat &&
        distanceSquared(currentDestination, threat) <=
          distanceSquared(entity.positionMeters, threat)
      ) {
        plan.waypoints = [];
        plan.retryTick = this.currentTick;
        plan.blockedSince = undefined;
        plan.attempt += 1;
      }
      if (
        plan.blockedSince !== undefined &&
        this.currentTick - plan.blockedSince >= ROUTING_RETRY_TICKS
      ) {
        plan.waypoints = [];
        plan.retryTick = this.currentTick;
        plan.blockedSince = undefined;
        plan.attempt += 1;
      }
      if (
        plan.waypoints.length === 0 &&
        this.currentTick >= plan.retryTick &&
        remainingReplans > 0
      ) {
        remainingReplans -= 1;
        plan.waypoints = this.planRoutingRoute(entity, threatPosition, plan.attempt);
        plan.retryTick = this.currentTick + ROUTING_RETRY_TICKS;
      }
      if (!plan.waypoints.length) continue;
      const from = starts.get(entity.entityId)!;
      const allowance = maximumStep(entity.entityId);
      const to = this.movementStep(from, plan.waypoints[0], allowance);
      const sweep = { from, to };
      if (
        (this.terrain &&
          distanceSquared(from, to) === 0 &&
          distanceSquared(from, plan.waypoints[0]) > 1e-16) ||
        !this.staticMovementSweepIsClear(sweep) ||
        !sweepClearOfWarriors(
          sweep,
          new Set([entity.entityId]),
          starts,
          accepted,
          this.animals,
          this.vehicles,
        )
      ) {
        plan.blockedSince ??= this.currentTick;
        continue;
      }
      plan.blockedSince = undefined;
      const position = this.groundPosition(to);
      entity.positionMeters = this.terrain ? position : { ...to, y: position.y };
      if (distanceSquared(from, to) > 0) entity.facingRadians = normalizedTravelFacing(from, to);
      accepted.set(entity.entityId, sweep);
      if (distanceSquared(to, plan.waypoints[0]) <= 1e-16) plan.waypoints.shift();
    }
  }

  private automaticCombatIntents(
    sight = this.perceptionFrame,
    modeSight = sight,
  ): ReadonlyMap<string, CombatIntent> | undefined {
    const useStance = supportsEngagementModes(this.scenario.rulesetId) && modeSight !== undefined;
    const intents = new Map<string, CombatIntent>();
    for (const group of this.groups.values()) {
      const mountedTarget = group.mountedAttackTargetId;
      if (mountedTarget) {
        const rider = this.mountedAttackRider(group);
        if (
          rider &&
          sight &&
          this.visibleMountedAttackContact(group.factionId, mountedTarget, sight)
        )
          intents.set(rider.entityId, {
            kind: 'melee',
            targets: new Set([mountedTarget]),
            orderedTarget: mountedTarget,
          });
        continue;
      }
      const targetId = this.activeAttackTarget(group);
      if (targetId) {
        const contact =
          group.attackApproach && this.visibleAttackContact(group.factionId, targetId, sight);
        if (contact) {
          const targets = new Set([targetId]);
          for (const entity of this.attackWaypointMembers(group)) {
            const intent: CombatIntent = this.canShootAttackTarget(entity, contact)
              ? { kind: 'bow', orderedTarget: targetId }
              : { kind: 'melee', targets, orderedTarget: targetId };
            intents.set(entity.entityId, intent);
          }
        }
        continue;
      }
      if (!useStance) continue;
      const { activeOrder, engagementStance, movement } = group;
      if (!engagementStance || engagementStance === 'remain-passive') continue;
      const localEngage = this.usesFlatEngagementMode(group) && activeOrder.kind === 'engage';
      const mayDefend =
        localEngage ||
        activeOrder.kind === 'hold' ||
        activeOrder.kind === 'shoot' ||
        (movement?.status === 'arrived' &&
          (activeOrder.kind === 'form' ||
            activeOrder.kind === 'reorient' ||
            (activeOrder.kind === 'move' && !isWithdrawal(activeOrder) && !isCharge(activeOrder))));
      if (!mayDefend) continue;
      for (const id of group.movementMemberIds) {
        const entity = this.entityById.get(id)!;
        if (
          !canEngage(entity) ||
          (activeOrder.kind === 'shoot' && (entity.ammunition?.arrowsRemaining ?? 0) > 0)
        )
          continue;
        const contacts = modeSight.contactsFor(id);
        const intent: CombatIntent | undefined = localEngage
          ? { kind: 'melee', targets: new Set(contacts.map(({ entityId }) => entityId)) }
          : automaticCombatIntent(entity, engagementStance, contacts);
        if (intent) intents.set(id, intent);
        else if (
          supportsReactiveBowReplies(this.scenario.rulesetId) &&
          engagementStance === 'attack-when-engaged' &&
          this.hasAttackBow(entity)
        ) {
          const phase = entity.rangedState?.phase;
          const committed = this.activeBowReplies.get(id);
          // Pending switches still need a personal contact. The ranged resolver checks live draws.
          const canContinue =
            phase === 'drawing' ||
            phase === 'aiming' ||
            contacts.some((contact) => {
              if (
                contact.entityId !== committed ||
                contact.visibility !== 'visible' ||
                contact.meleeState?.phase === 'incapacitated'
              )
                return false;
              const range = Math.hypot(
                contact.positionMeters.x - entity.positionMeters.x,
                contact.positionMeters.z - entity.positionMeters.z,
              );
              return (
                range >= RANGED_PROFILE.minimumAimRangeMeters &&
                range <= RANGED_PROFILE.maximumAimRangeMeters
              );
            });
          const target =
            (canContinue ? committed : undefined) ?? observedBowThreat(entity, contacts)?.entityId;
          if (target) intents.set(id, { kind: 'bow', orderedTarget: target, bowReply: true });
        }
      }
    }
    return intents.size ? intents : undefined;
  }

  private rememberBowReplies(intents: ReadonlyMap<Identifier, CombatIntent> | undefined): void {
    const active = new Map<Identifier, Identifier>();
    for (const [id, intent] of intents ?? []) {
      if (!intent.bowReply || intent.orderedTarget === undefined) continue;
      const { rangedState, weaponState } = this.entityById.get(id)!;
      const switchingToBow = weaponState?.mode === 'switching' && weaponState.to === 'bow';
      const beganSwitch = switchingToBow && weaponState.phaseStartedTick === this.currentTick;
      const beganDraw =
        rangedState?.phase === 'drawing' && rangedState.phaseStartedTick === this.currentTick;
      const continuing =
        this.activeBowReplies.get(id) === intent.orderedTarget &&
        (switchingToBow ||
          rangedState?.phase === 'drawing' ||
          rangedState?.phase === 'aiming' ||
          (weaponState?.mode === 'bow' && weaponState.changedTick === this.currentTick));
      if (beganSwitch || beganDraw || continuing) active.set(id, intent.orderedTarget);
    }
    this.activeBowReplies = active;
  }

  private engagedEntityIds(
    automatic?: ReadonlyMap<string, CombatIntent>,
    acquiring = false,
  ): Set<string> {
    const ids = new Set(
      [...this.groups.values()]
        .flatMap((group) =>
          group.activeOrder.kind === 'engage'
            ? [...group.movementMemberIds, ...this.mountedGroupMembers(group)]
            : isCharge(group.activeOrder)
              ? this.infantryCharges
                ? group.movementMemberIds
                : this.mountedGroupMembers(group)
              : [],
        )
        .filter((id) => {
          const entity = this.entityById.get(id)!;
          return (
            (!acquiring || !this.formationContactRelieving.has(id)) &&
            !this.contestedCrossingEntityIsAboard(id) &&
            !this.infantryCharges?.isRecovering(id, this.currentTick) &&
            (!this.moraleSystem || canEngage(entity)) &&
            (!this.rangedEnabled ||
              entity.weaponState === undefined ||
              entity.weaponState.mode === 'melee')
          );
        }),
    );
    for (const [id, intent] of automatic ?? []) {
      const entity = this.entityById.get(id)!;
      if (
        intent.kind === 'melee' &&
        (this.scenario.rulesetId !== FLAT_ENGAGEMENT_MODE_SKIRMISH_RULESET_ID ||
          (!this.infantryCharges?.isRecovering(id, this.currentTick) &&
            (!acquiring || intent.orderedTarget !== undefined || canEngage(entity)))) &&
        (!acquiring || !this.formationContactRelieving.has(id)) &&
        (entity.weaponState === undefined || entity.weaponState.mode === 'melee')
      )
        ids.add(id);
    }
    return ids;
  }

  private shootingEntityIds(
    automatic?: ReadonlyMap<string, AutomaticCombatIntent>,
  ): ReadonlySet<string> {
    const ids = new Set(
      [...this.groups.values()]
        .filter((group) => group.activeOrder.kind === 'shoot')
        .flatMap((group) => group.memberIds)
        .filter((id) => !this.mounts?.has(id) && !this.harnesses?.has(id)),
    );
    for (const [id, intent] of automatic ?? []) {
      if (intent.kind === 'bow') ids.add(id);
    }
    return ids;
  }

  private meleeRequestedIds(
    automatic?: ReadonlyMap<string, AutomaticCombatIntent>,
  ): ReadonlySet<string> {
    const ids = new Set(
      [...this.groups.values()]
        .filter(
          (group) =>
            group.activeOrder.kind === 'engage' ||
            isCharge(group.activeOrder) ||
            (group.activeOrder.kind === 'form' &&
              group.activeOrder.formation.stance === 'shieldwall'),
        )
        .flatMap((group) => group.memberIds)
        .filter((id) => !this.harnesses?.has(id)),
    );
    for (const [id, intent] of automatic ?? []) {
      if (intent.kind === 'melee') ids.add(id);
    }
    return ids;
  }

  private contestedCrossingEntityIsAboard(entityId: Identifier): boolean {
    return (
      this.scenario.rulesetId === FERRY_CONTESTED_RULESET_ID &&
      this.ferries!.hasEntityAboard(entityId)
    );
  }

  private rangedContacts(): ReadonlyMap<string, readonly EnemyContact[]> {
    if (this.perceptionFrame) return new Map();
    return new Map(
      this.scenario.factionIds.map((factionId) => [factionId, this.legacyEnemyContacts(factionId)]),
    );
  }

  private usesFlatEngagementMode(group: GroupState): boolean {
    return (
      this.scenario.rulesetId === FLAT_ENGAGEMENT_MODE_SKIRMISH_RULESET_ID &&
      group.engagementStance !== undefined
    );
  }

  /** A private combat snapshot, separate from the public flat skirmish contact policy. */
  private makeFlatEngagementFrame(): VisualFrame {
    this.flatEngagementGeometry ??= createBattleVisibilityGeometry(this.physicalLayout.obstacles);
    return createVisualFrame(this.currentTick, this.entities, this.flatEngagementGeometry);
  }

  private makePerceptionFrame(): VisualFrame | undefined {
    if (!this.visibilityGeometry) return undefined;
    return createVisualFrame(
      this.currentTick,
      this.entities,
      this.visibilityGeometry,
      this.terrainSightCache,
      this.environment?.current.ambientSightRangeMeters,
      vehicleSightConditions(this.vehicles?.states ?? [], this.fireSight),
    );
  }

  private updateFireSight(): void {
    this.fireSources = fireSightSources(this.fire!.current);
    this.fireSight = fireSightConditions(
      this.fireSources,
      this.environment!.current,
      this.visibilityGeometry!,
    );
  }

  private publishPerception(frame = this.makePerceptionFrame()): void {
    if (!frame) return;
    this.perceptionFrame = frame;
    if (!this.scenario.vehicles || this.vehicles)
      this.perceptionMemory!.capture(frame, this.entities);
    if (this.animalContacts) {
      const ownerByAnimal =
        (this.mounts || this.harnesses || this.warDogs) &&
        new Map(
          [
            ...(this.mounts?.values() ?? []),
            ...[...(this.harnesses?.values() ?? [])].filter(harnessControlsHorse),
          ]
            .map((association) => {
              const personId =
                'riderEntityId' in association
                  ? association.riderEntityId
                  : association.driverEntityId;
              return [association.horseEntityId, this.entityById.get(personId)!.factionId] as const;
            })
            .concat(
              (this.warDogs?.states ?? []).map(
                ({ dogEntityId, handlerEntityId }) =>
                  [dogEntityId, this.entityById.get(handlerEntityId)!.factionId] as const,
              ),
            ),
        );
      if (!this.scenario.vehicles || this.vehicles)
        this.animalContacts.capture(
          this.factionIds,
          frame,
          this.animals!.states,
          ownerByAnimal,
          this.packGearByAnimal(),
        );
    }
    if (this.packDelivery) this.captureGroundPackContacts(frame);
    this.vehicleContacts?.capture(this.factionIds, frame, this.vehicles!.states);
    this.ferryContacts?.capture(this.factionIds, frame, this.ferries!.states);
    this.ferryCargoContacts?.capture(this.factionIds, frame, this.ferryCargo!);
    if (this.projectiles)
      this.observationProjection!.publishProjectiles(frame, this.projectiles.observe());
    this.fireProjection?.capture(frame, this.fireSources, this.factionIds);
    const learned = this.structureProjection?.capture(frame, this.structures!.current);
    for (const factionId of learned ?? []) this.learnClearedStructures(factionId);
  }

  private packGearByAnimal(): ReadonlyMap<string, PackGear> | undefined {
    return this.packDelivery
      ? new Map([[this.packDelivery.definition.camelId, this.packDelivery.packGear]])
      : undefined;
  }

  private captureGroundPackContacts(frame: VisualFrame): void {
    if (!this.packDelivery || !this.groundPackContacts) return;
    const bay =
      this.packDelivery.groundLocation === 'source'
        ? this.packDelivery.definition.source
        : this.packDelivery.groundLocation === 'destination'
          ? this.packDelivery.definition.destination
          : undefined;
    const position = bay ? this.groundPosition(bay.packPositionMeters) : undefined;
    const camel = this.animals!.states.find(
      ({ entityId }) => entityId === this.packDelivery!.definition.camelId,
    )!;
    this.groundPackContacts.capture(
      this.factionIds,
      frame,
      this.packDelivery.definition.cargoId,
      position,
      (factionId) =>
        animalSeenAt(
          camel,
          (point) => frame.factionSeesPoint(factionId, point),
          this.packDelivery!.packGear.posture,
        ),
    );
  }

  private mountedCombatContext(
    sight: VisualFrame,
    hits: HorseCombatHit[],
    startPositions?: ReadonlyMap<string, PositionMeters>,
  ): MountedCombatContext | undefined {
    if ((!this.mounts && !this.harnesses && !this.warDogs) || !this.animals!.states.length)
      return undefined;
    const riders = new Map(
      [...(this.mounts?.values() ?? [])]
        .filter(({ phase }) => phase !== 'mounting')
        .map(({ horseEntityId, riderEntityId }) => [
          horseEntityId,
          this.entityById.get(riderEntityId)!,
        ]),
    );
    const draftOwners = new Map(
      [...(this.harnesses?.values() ?? [])]
        .filter(harnessControlsHorse)
        .map(({ horseEntityId, driverEntityId }) => [
          horseEntityId,
          this.entityById.get(driverEntityId)!.factionId,
        ]),
    );
    const dogOwners = new Map(
      (this.warDogs?.states ?? []).map(({ dogEntityId, handlerEntityId }) => [
        dogEntityId,
        this.entityById.get(handlerEntityId)!.factionId,
      ]),
    );
    const calibratedCharge = this.scenario.rulesetId === MOUNTED_CHARGE_RULESET_ID;
    const chargingRiders = calibratedCharge
      ? new Set(
          [...this.groups.values()].flatMap((group) =>
            isCharge(group.activeOrder) ? this.mountedGroupMembers(group) : [],
          ),
        )
      : undefined;
    const controlledRiders = new Set(
      [...this.groups.values()].flatMap((group) =>
        group.mountedAttackTargetId ? group.memberIds : [],
      ),
    );
    return {
      ...(calibratedCharge ? { calibratedCharge } : {}),
      horses: this.animals!.states.flatMap((state) => {
        const rider = riders.get(state.entityId);
        const trainedDogFaction = dogOwners.get(state.entityId);
        return (state.profileId === 'horse-v1' && this.mounts) || trainedDogFaction !== undefined
          ? [
              {
                state,
                riderEntityId: rider?.entityId,
                ...(rider && controlledRiders.has(rider.entityId)
                  ? { controlledAttack: true }
                  : {}),
                ...(rider &&
                chargingRiders?.has(rider.entityId) &&
                this.mounts?.get(rider.entityId)?.phase === 'mounted'
                  ? { chargeLoadKilograms: this.mountedChargeRiderLoad(rider) }
                  : {}),
                factionId: rider?.factionId ?? draftOwners.get(state.entityId) ?? trainedDogFaction,
                startPositionMeters: startPositions?.get(state.entityId),
              },
            ]
          : [];
      }),
      canSeeHorse: (attackerId, horseId) => {
        const horse = this.animals!.states.find(({ entityId }) => entityId === horseId);
        return (
          horse !== undefined &&
          animalSeenAt(horse, (point) => sight.observerSeesPoint(attackerId, point))
        );
      },
      onHorseHit: (hit) => hits.push(hit),
    };
  }

  private advanceLocalGuard(sight: VisualFrame): boolean {
    const defenders: LivingEntity[] = [];
    for (const group of this.groups.values()) {
      if (
        group.activeOrder.kind !== 'engage' &&
        (group.activeOrder.kind !== 'hold' || group.engagementStance === 'remain-passive')
      )
        continue;
      for (const id of group.movementMemberIds) {
        const entity = this.entityById.get(id)!;
        if (
          entity.equipment?.shieldProfileId &&
          !entity.equipment.shieldMissing &&
          canFollowOrders(entity) &&
          !this.evasionInRecovery(entity.entityId) &&
          entity.meleeState?.phase !== 'wind-up' &&
          (entity.weaponState === undefined || entity.weaponState.mode === 'melee')
        )
          defenders.push(entity);
      }
    }
    return this.localGuard!.advance(sight, this.entities, defenders, this.visibilityGeometry!);
  }

  /** One combat snapshot and damage commit for mounted contact, melee and arrow flight. */
  private advancePerceivedBattle(
    startPositions: ReadonlyMap<string, PositionMeters>,
    horseStarts: ReadonlyMap<string, PositionMeters> | undefined,
    terminalOutcomes: CommandOutcome[],
  ): void {
    const melee = this.meleeCombat!;
    const ranged = this.rangedCombat;
    const projectiles = this.projectiles;
    const morale = this.moraleSystem;
    const tick = this.currentTick;
    const obstacles = this.walkableStructure
      ? [...this.physicalLayout.obstacles, ...this.walkableStructure.solids]
      : this.physicalLayout.obstacles;
    this.refreshShieldBraces();
    const previousGroups = morale ? this.moraleGroups() : [];
    const previousLeaders = this.moraleProjection?.leaderByGroup;
    const casualties = new Set(melee.damage.beginTick(tick, this.entities));
    const meleeEntities =
      this.scenario.rulesetId === FERRY_CONTESTED_RULESET_ID
        ? this.entities.filter(({ entityId }) => !this.ferries!.hasEntityAboard(entityId))
        : this.entities;
    this.acoustics?.advance(tick, this.entities, startPositions, this.environment!.current);
    const hasMountedAttacks = [...this.groups.values()].some(
      (group) => group.mountedAttackTargetId,
    );
    const freshMountedSight = hasMountedAttacks ? this.makePerceptionFrame() : undefined;
    if (hasMountedAttacks) this.refreshMountedAttacks(freshMountedSight, false);
    const priorAutomaticCombat = this.automaticCombatIntents(freshMountedSight);
    melee.prepareTick(
      tick,
      this.entities,
      this.engagedEntityIds(priorAutomaticCombat),
      orderedCombatTargets(priorAutomaticCombat),
    );
    let actionSight = this.makePerceptionFrame();
    if (this.localGuard && actionSight && this.advanceLocalGuard(actionSight)) {
      this.refreshShieldBraces();
      actionSight = this.makePerceptionFrame();
    }
    if (actionSight) this.perceptionMemory!.capture(actionSight, this.entities);
    if (actionSight && supportsActiveDefense(this.scenario.rulesetId)) {
      const defenders = new Set(
        [...this.groups.values()].flatMap((group) =>
          group.activeOrder.kind === 'engage' ||
          (group.activeOrder.kind === 'hold' && group.engagementStance !== 'remain-passive')
            ? group.movementMemberIds.filter(
                (id) => canEngage(this.entityById.get(id)!) && !this.evasionInRecovery(id),
              )
            : [],
        ),
      );
      melee.advanceDefenses(tick, meleeEntities, defenders, actionSight, obstacles, this.terrain);
    }
    const horseHits: HorseCombatHit[] = [];
    const mountedCombat =
      actionSight && this.mountedCombatContext(actionSight, horseHits, horseStarts);
    const fireExposure = this.fire
      ? evaluateFireExposure(
          this.fire.current,
          this.fireSources,
          this.entities,
          startPositions,
          obstacles,
          actionSight!,
        )
      : undefined;
    this.fireThreats = fireExposure?.threats;
    const releases = ranged?.resolveDueReleases(
      tick,
      this.entities,
      this.shootingEntityIds(priorAutomaticCombat),
      this.rangedContacts(),
      actionSight,
      this.environment ? weatherDispersionScale(this.environment.current) : undefined,
      orderedCombatTargets(priorAutomaticCombat),
    );
    const arrowDamage =
      projectiles?.advance(
        tick,
        this.entities,
        startPositions,
        obstacles,
        this.scenario.arenaBoundsMeters,
        this.terrain,
        mountedCombat,
      ) ?? [];
    const meleeDamage = melee.resolveDueImpacts(
      tick,
      meleeEntities,
      obstacles,
      actionSight !== undefined,
      this.terrain,
      mountedCombat,
      this.infantryCharges,
    );
    if (this.scenario.rulesetId === CLASHES_RULESET_ID)
      this.acoustics!.recordMeleeClashes(
        tick,
        this.entities,
        this.currentMeleeEvents,
        this.environment!.current,
      );
    if (releases) projectiles?.launch(releases);
    const dogDamage = this.warDogs?.resolveAttacks(
      tick,
      this.animals!.states,
      this.entityById,
      this.entities,
      obstacles,
      this.terrain,
      (dog, target) =>
        animalSeesPoint(
          dog,
          animalProfile(dog.profileId),
          { ...target.positionMeters, y: target.positionMeters.y + 1.1 },
          this.visibilityGeometry!,
          this.environment!.current.ambientSightRangeMeters,
          vehicleSightConditions(this.vehicles?.states ?? [], this.fireSight),
        ),
      (event) => this.currentMeleeEvents.push(event),
    );
    if (actionSight) {
      this.observationProjection!.capture(
        tick,
        actionSight,
        this.entities,
        this.currentMeleeEvents,
        this.currentRangedEvents,
        mountedCombat &&
          ((factionId, animalId) => {
            const horse = mountedCombat.horses.find(({ state }) => state.entityId === animalId);
            return (
              horse !== undefined &&
              (horse.factionId === factionId ||
                animalSeenAt(horse.state, (point) =>
                  actionSight.factionSeesPoint(factionId, point),
                ))
            );
          }),
      );
      this.currentMeleeEvents.length = 0;
      this.currentRangedEvents.length = 0;
    }
    const impacts = [
      ...meleeDamage,
      ...arrowDamage,
      ...(dogDamage ?? []),
      ...(fireExposure?.burns ?? []),
    ];
    const shieldWounds = this.shieldPossession && new Map<string, number>();
    if (shieldWounds) {
      for (const { targetId, region } of impacts) {
        if (region === 'left-arm')
          shieldWounds.set(targetId, this.entityById.get(targetId)!.condition!.wounds.length);
      }
    }
    const interruptionTargets = supportsWoundInterruption(this.scenario.rulesetId)
      ? new Set<LivingEntity>()
      : undefined;
    const woundResponses = this.woundResponses;
    const arrowWoundResponses =
      this.scenario.rulesetId === WOUND_RESPONSE_V2_RULESET_ID ||
      this.scenario.rulesetId === COMBINED_WOUND_RULESET_ID;
    const preImpactBowControl =
      this.scenario.rulesetId === BOW_WOUND_INTERRUPTION_RULESET_ID
        ? new Map<string, number>()
        : undefined;
    if (preImpactBowControl) {
      for (const { targetId, region } of arrowDamage) {
        if (region !== 'left-arm' && region !== 'right-arm') continue;
        if (preImpactBowControl.has(targetId)) continue;
        const target = this.entityById.get(targetId)!;
        const phase = target.rangedState?.phase;
        if ((phase !== 'drawing' && phase !== 'aiming') || !target.equipment || !target.condition)
          continue;
        const control = characterReadiness(
          target.equipment,
          target.condition,
          target.ammunition,
        ).bowControl;
        if (control !== undefined) preImpactBowControl.set(targetId, control);
      }
    }
    const arrowArmWoundsByArcher =
      preImpactBowControl && new Map<string, { priorControl: number; wounds: Set<Wound> }>();
    for (const id of melee.damage.applyImpacts(
      tick,
      this.entities,
      impacts,
      new Set(this.warDogs?.states.map(({ dogEntityId }) => dogEntityId) ?? []),
      (interruptionTargets || arrowArmWoundsByArcher || this.criticalFatalities) &&
        ((target, proposal, wound) => {
          if (
            this.criticalFatalities &&
            !this.criticalFatalities.has(target.entityId) &&
            qualifiesCriticalImpact(proposal.sourceKind, wound)
          ) {
            this.criticalFatalities.set(target.entityId, {
              entityId: target.entityId,
              woundId: wound.woundId,
              tick,
            });
          }
          const disruptiveMelee = proposal.sourceKind === 'melee' && proposal.severity >= 0.5;
          if (disruptiveMelee) interruptionTargets?.add(target);
          const qualifyingArrow =
            arrowWoundResponses &&
            proposal.sourceKind === 'arrow' &&
            wound.kind === 'puncture' &&
            wound.severity >= 0.5;
          // Damage visits wounds in deterministic order. Only the first new wound that
          // qualifies this tick restarts the single interval, with no accumulation.
          if (
            woundResponses &&
            (disruptiveMelee || qualifyingArrow) &&
            woundResponses.get(target.entityId)?.startedTick !== tick
          ) {
            woundResponses.set(target.entityId, {
              entityId: target.entityId,
              woundId: wound.woundId,
              startedTick: tick,
              expiresTick: tick + WOUND_RESPONSE_DURATION_TICKS,
            });
          }
          if (
            proposal.sourceKind === 'arrow' &&
            (proposal.region === 'left-arm' || proposal.region === 'right-arm')
          ) {
            const priorControl = preImpactBowControl?.get(target.entityId);
            if (priorControl !== undefined && arrowArmWoundsByArcher) {
              const previous = arrowArmWoundsByArcher.get(target.entityId);
              if (previous) previous.wounds.add(wound);
              else
                arrowArmWoundsByArcher.set(target.entityId, {
                  priorControl,
                  wounds: new Set([wound]),
                });
            }
          }
        }),
    ))
      casualties.add(id);
    if (woundResponses) {
      for (const [id, { expiresTick }] of woundResponses) {
        if (expiresTick <= tick || casualties.has(id)) woundResponses.delete(id);
      }
    }
    if (interruptionTargets) {
      for (const target of interruptionTargets) melee.interruptAttack(target, tick, true);
    }
    if (shieldWounds) this.releaseWoundedShields(shieldWounds);
    for (const hit of horseHits) {
      const threat =
        this.entityById.get(hit.attackerId)?.positionMeters ?? hit.contactPositionMeters;
      this.animals!.injure(hit.horseEntityId, hit.severity, threat);
    }
    const incapacitatedIds = [...casualties].sort();
    if (this.weaponPossession) {
      for (const entity of this.entities) {
        if (casualties.has(entity.entityId)) {
          while (this.weaponPossession.carries(entity.entityId)) this.releaseWarriorWeapon(entity);
        } else if (this.weaponPossession.lostGrip(entity)) {
          this.releaseWarriorWeapon(entity);
        }
      }
    }
    if (incapacitatedIds.length) this.removeIncapacitatedMembers(incapacitatedIds);
    this.refreshShieldBraces();
    if (morale && previousLeaders) {
      const reusableMoraleProjection = morale.advance(
        tick,
        this.entities,
        this.moraleGroups(),
        this.scenario.contactPolicy,
        { ids: incapacitatedIds, previousGroups, previousLeaders },
        actionSight,
        fireExposure?.pressure,
      );
      if (reusableMoraleProjection) this.moraleProjection = reusableMoraleProjection;
      else this.refreshMoraleProjection();
    }
    this.warDogs?.reconcileConditions(this.entityById, this.animals!.states);
    if (this.mounts?.size) this.advanceMountTransitions(terminalOutcomes);
    if (this.harnesses?.size) this.advanceHarnessTransitions(terminalOutcomes);
    const acquisitionSight = this.changedMountRiders.size
      ? this.makePerceptionFrame()
      : actionSight;
    if (hasMountedAttacks) this.refreshMountedAttacks(acquisitionSight, false);
    this.reconcileMovementParticipants();
    this.refreshShieldBraces();
    const automatic = this.automaticCombatIntents(acquisitionSight);
    const shooting = this.shootingEntityIds(automatic);
    const meleeTargets = automatic
      ? new Map(
          [...automatic].flatMap(([entityId, intent]) =>
            intent.kind === 'melee' ? [[entityId, intent.targets] as const] : [],
          ),
        )
      : undefined;
    ranged?.afterImpacts(tick, this.entities, shooting, arrowArmWoundsByArcher);
    const readyMelee = this.engagedEntityIds(automatic, true);
    for (const id of this.evasionRecovery.keys()) {
      if (this.evasionInRecovery(id)) readyMelee.delete(id);
    }
    melee.acquireAttacks(
      tick,
      meleeEntities,
      readyMelee,
      this.scenario.contactPolicy,
      acquisitionSight,
      acquisitionSight && this.mountedCombatContext(acquisitionSight, horseHits),
      meleeTargets,
      orderedCombatTargets(automatic),
      supportsCombinedEngagementModes(this.scenario.rulesetId),
    );
    ranged?.acquireAttacks(
      tick,
      this.entities,
      shooting,
      this.rangedContacts(),
      acquisitionSight,
      orderedCombatTargets(automatic),
    );
    if (supportsReactiveBowReplies(this.scenario.rulesetId)) this.rememberBowReplies(automatic);
    this.refreshShieldBraces();
    if (this.packDelivery) this.advancePackDelivery();
    const pickupSight = this.shieldPickupOrders.size > 0 ? this.makePerceptionFrame() : undefined;
    const shieldTransferred =
      pickupSight && this.advanceShieldPickups(pickupSight, terminalOutcomes);
    if (shieldTransferred) this.refreshShieldBraces();
    this.publishPerception(shieldTransferred ? undefined : pickupSight);
  }

  private advanceMelee(): void {
    this.refreshShieldBraces();
    const previousGroups = this.moraleSystem ? this.moraleGroups() : [];
    const previousLeaders = this.moraleProjection?.leaderByGroup;
    const modeSight =
      this.scenario.rulesetId === FLAT_ENGAGEMENT_MODE_SKIRMISH_RULESET_ID &&
      [...this.groups.values()].some((group) => this.usesFlatEngagementMode(group))
        ? this.makeFlatEngagementFrame()
        : undefined;
    const automatic = this.automaticCombatIntents(undefined, modeSight);
    const modeTargets =
      modeSight && automatic
        ? new Map(
            [...automatic].flatMap(([id, intent]) =>
              intent.kind === 'melee' ? [[id, intent.targets] as const] : [],
            ),
          )
        : undefined;
    this.meleeCombat!.advance(
      this.currentTick,
      this.entities,
      this.engagedEntityIds(automatic),
      this.scenario.contactPolicy,
      this.physicalLayout.obstacles,
      (incapacitatedIds) => {
        this.removeIncapacitatedMembers(incapacitatedIds);
        this.refreshShieldBraces();
        return this.engagedEntityIds(automatic, modeSight !== undefined);
      },
      this.moraleSystem && previousLeaders
        ? (incapacitatedIds) => {
            const reusableMoraleProjection = this.moraleSystem!.advance(
              this.currentTick,
              this.entities,
              this.moraleGroups(),
              this.scenario.contactPolicy,
              {
                ids: incapacitatedIds,
                previousGroups,
                previousLeaders,
              },
            );
            if (reusableMoraleProjection) this.moraleProjection = reusableMoraleProjection;
            else this.refreshMoraleProjection();
            this.reconcileMovementParticipants();
            this.refreshShieldBraces();
            return this.engagedEntityIds(automatic, modeSight !== undefined);
          }
        : undefined,
      orderedCombatTargets(automatic),
      this.infantryCharges,
      modeTargets,
    );
    this.refreshShieldBraces();
  }

  private moraleGroups(): MoraleGroupInput[] {
    return [...this.groups.values()].map((group) => ({
      groupId: group.groupId,
      memberIds: group.memberIds,
      rallying: group.activeOrder.kind === 'rally',
    }));
  }

  private readonly towerMoraleDistance = (left: LivingEntity, right: LivingEntity): number => {
    const support = (entityId: Identifier) =>
      this.surfaceAssignments!.get(entityId)?.supportId ?? this.fallenSupportIds.get(entityId);
    if (support(left.entityId) !== support(right.entityId)) return Number.POSITIVE_INFINITY;
    return Math.hypot(
      left.positionMeters.x - right.positionMeters.x,
      left.positionMeters.y - right.positionMeters.y,
      left.positionMeters.z - right.positionMeters.z,
    );
  };

  private refreshMoraleProjection(): void {
    if (!this.moraleSystem) return;
    this.moraleProjection = projectMorale(
      this.entities,
      this.moraleGroups(),
      supportsTowerCompaniesRuleset(this.scenario.rulesetId) ? this.towerMoraleDistance : undefined,
    );
    for (const entity of this.entities) {
      if (!entity.moraleState) continue;
      entity.moraleState = {
        ...entity.moraleState,
        leaderInfluence: this.moraleProjection.influenceByEntity.get(entity.entityId) ?? 0,
        support: this.moraleProjection.supportByEntity.get(entity.entityId) ?? 0,
      };
    }
  }

  private reconcileMovementParticipants(): void {
    if (supportsTowerCompaniesRuleset(this.scenario.rulesetId)) return;
    for (const group of [...this.groups.values()]) {
      const current = group.memberIds.filter((id) => this.canMoveOnFoot(this.entityById.get(id)!));
      if (
        !group.memberIds.some((id) => this.changedMountRiders.has(id)) &&
        current.length === group.movementMemberIds.length &&
        current.every((id, index) => id === group.movementMemberIds[index])
      )
        continue;
      const commandId = group.movement?.commandId;
      const rebuilt = this.makeGroupState(
        group.groupId,
        group.factionId,
        group.memberIds,
        group.revision,
        commandId,
      );
      const waypointOrder = commandId !== undefined && group.waypointCommandId === commandId;
      const transportAuthority = group.memberIds.some(
        (id) => this.mounts?.has(id) || this.harnesses?.has(id) || this.ferries?.controlsEntity(id),
      );
      const rankedFormOrder =
        group.activeOrder.kind === 'form' &&
        usesExplicitFormationRanks(group.activeOrder.formation);
      if (!transportAuthority || (!waypointOrder && !rankedFormOrder)) {
        rebuilt.activeOrder = clone(group.activeOrder);
        if (waypointOrder) rebuilt.waypointCommandId = commandId;
        rebuilt.moveWaypointRefs = group.moveWaypointRefs;
      }
      if (
        isCharge(rebuilt.activeOrder) &&
        !(this.infantryCharges
          ? rebuilt.movementMemberIds.length
          : this.mountedGroupMembers(rebuilt).length)
      )
        rebuilt.activeOrder = { kind: 'hold' };
      if (group.formation && (!transportAuthority || !usesExplicitFormationRanks(group.formation)))
        rebuilt.formation = clone(group.formation);
      rebuilt.movementFrameFacingRadians = group.movementFrameFacingRadians;
      rebuilt.engagementStance = group.engagementStance;
      rebuilt.combatFormation = group.combatFormation;
      if (commandId) this.installMovementOrder(rebuilt, rebuilt.activeOrder, commandId);
      this.groups.set(rebuilt.groupId, rebuilt);
      this.markTrafficPlanningDirty(group.factionId);
    }
    this.changedMountRiders.clear();
  }

  private releaseWoundedShields(woundCounts: ReadonlyMap<string, number>): void {
    for (const entityId of [...woundCounts.keys()].sort()) {
      const entity = this.entityById.get(entityId)!;
      const { equipment, condition, ammunition } = entity;
      if (!equipment || equipment.shieldMissing || !condition || shieldIsStowed(entity)) continue;
      const previousCount = woundCounts.get(entityId)!;
      if (!condition.wounds.slice(previousCount).some(({ region }) => region === 'left-arm'))
        continue;
      if (
        characterReadiness(equipment, condition, ammunition).shieldControl >= MINIMUM_SHIELD_CONTROL
      )
        continue;
      const withoutNewArmWounds = condition.wounds.filter(
        ({ region }, index) => index < previousCount || region !== 'left-arm',
      );
      if (
        characterReadiness(equipment, { ...condition, wounds: withoutNewArmWounds }, ammunition)
          .shieldControl < MINIMUM_SHIELD_CONTROL
      )
        continue;
      if (
        !this.shieldPossession!.release(
          entity,
          this.groundPosition(entity.positionMeters),
          this.currentTick,
        )
      )
        continue;
      entity.shieldBraced = false;
      if (entity.meleeState?.phase === 'shield-defense') {
        entity.meleeState = {
          phase: 'recovery',
          phaseStartedTick: this.currentTick,
          phaseEndsTick: entity.meleeState.phaseEndsTick,
        };
      }
    }
  }

  private refreshShieldBraces(): void {
    if (!this.shieldwallEnabled) return;
    const requireShieldGrip =
      this.scenario.rulesetId === SHIELD_GRIP_RULESET_ID || this.shieldPossession !== undefined;
    for (const entity of this.entities) entity.shieldBraced = false;
    for (const group of this.groups.values()) {
      if (group.formation?.stance !== 'shieldwall' || group.passage || group.reformation) continue;
      if (
        group.activeOrder.kind === 'move' &&
        group.movement?.status !== 'arrived' &&
        !isWithdrawal(group.activeOrder)
      )
        continue;
      if (
        (group.activeOrder.kind === 'form' || group.activeOrder.kind === 'reorient') &&
        group.movement?.status !== 'arrived'
      )
        continue;
      const members = group.movementMemberIds.map((id) => this.entityById.get(id)!);
      for (const id of bracedShieldIds(members, group.formation, requireShieldGrip)) {
        if (!this.formationContactStepping.has(id) && !this.dispersedCombatMembers.has(id))
          this.entityById.get(id)!.shieldBraced = true;
      }
    }
  }

  private removeIncapacitatedMembers(incapacitatedIds: readonly string[]): void {
    const incapacitated = new Set(incapacitatedIds);
    for (const group of [...this.groups.values()]) {
      if (
        this.scenario.rulesetId === FERRY_CONTESTED_RULESET_ID &&
        this.ferries!.controlsGroup(group.groupId)
      )
        continue;
      const remaining = group.memberIds.filter((id) => !incapacitated.has(id));
      if (remaining.length === group.memberIds.length) continue;
      if (supportsTowerCompaniesRuleset(this.scenario.rulesetId)) {
        this.reconcileTowerCasualties(group, remaining, incapacitated);
        continue;
      }
      if (remaining.length === 0) {
        if (supportsOverlapCombatRuleset(this.scenario.rulesetId)) {
          const [entityId] = group.memberIds;
          this.surfaceRoutes.delete(entityId);
          this.surfaceStairReservations(group.factionId).releaseEntity(entityId);
        }
        this.groups.delete(group.groupId);
      } else {
        const keepAttackRoute = this.activeAttackTarget(group) !== undefined;
        const keepStandingOrder =
          keepAttackRoute ||
          (group.combatFormation !== undefined && group.activeOrder.kind === 'engage') ||
          (this.skirmishOutcome !== undefined &&
            (group.activeOrder.kind === 'engage' ||
              group.activeOrder.kind === 'rally' ||
              (this.rangedEnabled && group.activeOrder.kind === 'shoot')));
        const survivors = this.makeGroupState(
          group.groupId,
          group.factionId,
          remaining,
          group.revision + 1,
          keepStandingOrder ? group.movement?.commandId : undefined,
        );
        if (keepStandingOrder) survivors.activeOrder = clone(group.activeOrder);
        if (keepAttackRoute) {
          survivors.waypointCommandId = group.waypointCommandId;
          survivors.moveWaypointRefs = group.moveWaypointRefs;
          this.waitForAttackApproach(survivors, group.movement!.commandId!);
        }
        survivors.engagementStance = group.engagementStance;
        survivors.combatFormation = group.combatFormation;
        if (
          group.formation &&
          (this.shieldwallEnabled || usesExplicitFormationRanks(group.formation))
        )
          survivors.formation = formationForRoster(group.formation, remaining.length);
        this.groups.set(group.groupId, survivors);
      }
      if (this.moraleSystem) this.markTrafficPlanningDirty(group.factionId);
    }
  }

  private reconcileTowerCasualties(
    group: GroupState,
    remaining: readonly Identifier[],
    incapacitated: ReadonlySet<Identifier>,
  ): void {
    for (const id of group.memberIds) {
      if (!incapacitated.has(id)) continue;
      this.fallenSupportIds.set(id, this.surfaceAssignments!.get(id)!.supportId);
      this.surfaceAssignments!.delete(id);
      this.surfaceRoutes.delete(id);
      this.surfaceStairReservations(group.factionId).releaseEntity(id);
    }
    const transfer = this.stairGroupTransfers.get(group);
    this.stairGroupTransfers.delete(group);
    this.surfaceGroupRoutes.delete(group);
    if (remaining.length === 0) {
      this.groups.delete(group.groupId);
      return;
    }

    const commandId = group.movement?.commandId;
    const survivors = this.makeGroupState(
      group.groupId,
      group.factionId,
      remaining,
      group.revision + 1,
      commandId,
    );
    survivors.activeOrder = clone(group.activeOrder);
    if (group.formation)
      survivors.formation = formationForRoster(group.formation, remaining.length);
    this.groups.set(group.groupId, survivors);
    if (transfer) {
      const current = transfer.members[transfer.nextMember];
      const next = transfer.members
        .slice(0, transfer.nextMember)
        .filter(({ entityId }) => !incapacitated.has(entityId)).length;
      const retained = transfer.members.filter(({ entityId }) => !incapacitated.has(entityId));
      const preferred = formationGeometry(
        remaining.map((id) => ({
          ...this.entityById.get(id)!,
          positionMeters: retained.find(({ entityId }) => entityId === id)!.destination,
        })),
      );
      survivors.offsets = preferred.offsets;
      this.stairGroupTransfers.set(survivors, {
        ...transfer,
        members: retained,
        nextMember: next,
        phase: next >= retained.length ? 'reform' : transfer.phase,
        leg: current && incapacitated.has(current.entityId) ? 'approach' : transfer.leg,
      });
      if (survivors.activeOrder.kind === 'move')
        this.updateMovement(survivors, { status: 'moving' });
    } else if (commandId && survivors.activeOrder.kind === 'move') {
      if (!this.surfaceMoveRejection(survivors, survivors.activeOrder))
        this.installSurfaceMovementOrder(survivors, survivors.activeOrder, commandId);
      else this.updateMovement(survivors, { status: 'blocked', reason: 'no-route' });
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

  private recordTrace(
    boundFactionId: string,
    command: Command,
    outcome: CommandOutcome,
    origin?: 'ai',
  ): number {
    const index = this.traceCommands.length;
    this.traceCommands.push({
      receivedTick: this.currentTick,
      boundFactionId,
      command: clone(command),
      outcome: clone(outcome),
      ...(origin ? { origin } : {}),
    });
    return index;
  }
}

function obstacleIsGrounded(
  terrain: TerrainModel,
  bounds: Scenario['arenaBoundsMeters'],
  base: number,
  height: number,
): boolean {
  const corners = [
    { x: bounds.minX, z: bounds.minZ },
    { x: bounds.maxX, z: bounds.minZ },
    { x: bounds.maxX, z: bounds.maxZ },
    { x: bounds.minX, z: bounds.maxZ },
  ];
  const elevations = corners.flatMap((from, index) =>
    terrain
      .splitGroundSegment({ from, to: corners[(index + 1) % corners.length] })
      .map(({ y }) => y),
  );
  const startX = Math.ceil((bounds.minX - terrain.bounds.minX) / terrain.spacingX);
  const endX = Math.floor((bounds.maxX - terrain.bounds.minX) / terrain.spacingX);
  const startZ = Math.ceil((bounds.minZ - terrain.bounds.minZ) / terrain.spacingZ);
  const endZ = Math.floor((bounds.maxZ - terrain.bounds.minZ) / terrain.spacingZ);
  for (let z = startZ; z <= endZ; z += 1) {
    for (let x = startX; x <= endX; x += 1) {
      const sample = terrain.sample({
        x: terrain.bounds.minX + x * terrain.spacingX,
        z: terrain.bounds.minZ + z * terrain.spacingZ,
      });
      if (sample) elevations.push(sample.heightMeters);
    }
  }
  return elevations.every((ground) => base <= ground + 1e-6 && base + height > ground + 1e-6);
}

function validateTerrainShorelines(terrain: TerrainModel): void {
  const { cells, heightsMeters } = terrain.terrain;
  const { cellsX, cellsZ } = terrain;
  const vertex = (x: number, z: number) => heightsMeters[z * (cellsX + 1) + x];
  const water = (x: number, z: number) => cells[z * cellsX + x].waterSurfaceMeters;
  const validateEdge = (first: number | undefined, second: number | undefined, lowBed: number) => {
    if (first === second) return;
    const higherWater = Math.max(
      first ?? Number.NEGATIVE_INFINITY,
      second ?? Number.NEGATIVE_INFINITY,
    );
    if (higherWater > lowBed + 1e-6)
      invalidScenario('Neighbouring water levels must meet at a dry shared bank.');
  };
  for (let z = 0; z < cellsZ; z += 1) {
    for (let x = 0; x < cellsX; x += 1) {
      if (x + 1 < cellsX)
        validateEdge(
          water(x, z),
          water(x + 1, z),
          Math.min(vertex(x + 1, z), vertex(x + 1, z + 1)),
        );
      if (z + 1 < cellsZ)
        validateEdge(
          water(x, z),
          water(x, z + 1),
          Math.min(vertex(x, z + 1), vertex(x + 1, z + 1)),
        );
    }
  }
}

function validateScenarioReferences(
  scenario: Scenario,
  terrain?: TerrainModel,
  terrainNavigation?: TerrainNavigation,
  walkableStructure?: WalkableStructureGeometry,
): void {
  if (sessionBuildForRuleset(scenario.rulesetId) === undefined)
    invalidScenario('Expected a supported battle rulesetId.');
  const movementEnabled = scenario.rulesetId !== LEGACY_RULESET_ID;
  const overlapEnabled = supportsOverlapRuleset(scenario.rulesetId);
  const rangedEnabled = supportsRangedRuleset(scenario.rulesetId);
  if (
    (scenario.contactPolicy === 'line-of-sight') !==
    supportsPerceptionRuleset(scenario.rulesetId)
  )
    invalidScenario('The perception ruleset requires line-of-sight contacts.');
  const skirmishEnabled = supportsSkirmishRuleset(scenario.rulesetId);
  if (skirmishEnabled !== (scenario.skirmish !== undefined))
    invalidScenario(
      'The skirmish ruleset requires skirmish objectives and earlier rulesets cannot define them.',
    );
  if (scenario.skirmish) {
    const { aiFactionIds, timeLimitTicks, breakGraceTicks } = scenario.skirmish;
    if (aiFactionIds.some((id) => !scenario.factionIds.includes(id)))
      invalidScenario('Skirmish AI must reference a scenario faction.');
    if (breakGraceTicks > timeLimitTicks)
      invalidScenario('Skirmish break grace cannot exceed the time limit.');
    for (const factionId of scenario.factionIds) {
      if (
        !scenario.entities.some(
          (entity) =>
            entity.factionId === factionId && entity.capabilities.includes('group-movement'),
        )
      )
        invalidScenario(`Skirmish faction ${factionId} requires at least one combatant.`);
    }
  }
  const moraleEnabled =
    scenario.rulesetId === LEADERSHIP_MORALE_RULESET_ID ||
    supportsTowerCompaniesRuleset(scenario.rulesetId) ||
    skirmishEnabled;
  const shieldwallEnabled =
    scenario.rulesetId === SHIELDWALL_RULESET_ID ||
    (moraleEnabled && !supportsTowerCompaniesRuleset(scenario.rulesetId));
  const meleeEnabled =
    scenario.rulesetId === MELEE_RULESET_ID ||
    supportsOverlapCombatRuleset(scenario.rulesetId) ||
    shieldwallEnabled;
  const bounds = scenario.arenaBoundsMeters;
  if (terrain) validateTerrainShorelines(terrain);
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
    if (entity.meleeState !== undefined)
      invalidScenario(`Entity ${entity.entityId} melee state is derived by the battle session.`);
    if (entity.shieldBraced !== undefined)
      invalidScenario(`Entity ${entity.entityId} shield bracing is derived by the battle session.`);
    if (entity.moraleState !== undefined)
      invalidScenario(`Entity ${entity.entityId} morale state is derived by the battle session.`);
    if (entity.weaponState !== undefined || entity.rangedState !== undefined)
      invalidScenario(
        `Entity ${entity.entityId} weapon and ranged state are derived by the battle session.`,
      );
    if (
      !rangedEnabled &&
      (entity.equipment?.ranged !== undefined || entity.ammunition !== undefined)
    )
      invalidScenario(
        `Entity ${entity.entityId} ranged equipment and ammunition require the ranged ruleset.`,
      );
    if (
      entity.equipment?.spareMeleeWeaponProfileId === NORSE_BELT_KNIFE_PROFILE_ID ||
      (entity.equipment?.weaponProfileId === NORSE_BELT_KNIFE_PROFILE_ID &&
        (scenario.rulesetId !== SIDEARM_RULESET_ID || !entity.equipment.ranged))
    )
      invalidScenario(`Entity ${entity.entityId} belt knife requires an opted-in bow loadout.`);
    if (rangedEnabled && Boolean(entity.equipment?.ranged) !== Boolean(entity.ammunition))
      invalidScenario(`Entity ${entity.entityId} must author ammunition with ranged equipment.`);
    if (moraleEnabled) {
      if (entity.leadershipExpertise === undefined || entity.condition?.morale === undefined)
        invalidScenario(
          `Entity ${entity.entityId} requires authored morale and leadership expertise.`,
        );
      if (entity.leadershipRoleId && entity.leadershipExpertise === 0)
        invalidScenario(`Entity ${entity.entityId} leadership role requires positive expertise.`);
    } else if (
      !overlapEnabled &&
      (entity.leadershipExpertise !== undefined ||
        entity.leadershipRoleId !== undefined ||
        entity.condition?.morale !== undefined)
    ) {
      invalidScenario(
        `Entity ${entity.entityId} morale and leadership require the morale ruleset.`,
      );
    }
    if (scenario.rulesetId === CHARACTER_CONDITION_RULESET_ID || meleeEnabled || overlapEnabled) {
      if (
        !entity.equipment ||
        !entity.condition ||
        !resolveEquipment(entity.equipment, entity.ammunition)
      )
        invalidScenario(
          `Entity ${entity.entityId} requires known equipment and initial character condition.`,
        );
      if (entity.condition.wounds.length > 32)
        invalidScenario(`Entity ${entity.entityId} has too many initial wounds.`);
      if (meleeEnabled) {
        if (
          entity.condition.bloodLossFraction === undefined ||
          entity.condition.incapacitated === undefined
        )
          invalidScenario(
            `Entity ${entity.entityId} requires initial blood loss and incapacity state.`,
          );
      } else if (
        !overlapEnabled &&
        (entity.condition.bloodLossFraction !== undefined ||
          entity.condition.incapacitated !== undefined)
      ) {
        invalidScenario(`Entity ${entity.entityId} melee condition requires the melee ruleset.`);
      }
      const woundIds = new Set(entity.condition.wounds.map((wound) => wound.woundId));
      if (woundIds.size !== entity.condition.wounds.length)
        invalidScenario(`Entity ${entity.entityId} has duplicate wound IDs.`);
    } else if (entity.equipment !== undefined || entity.condition !== undefined) {
      invalidScenario(
        `Entity ${entity.entityId} condition and equipment require the character condition ruleset.`,
      );
    }
    if (
      entity.positionMeters.x - (movementEnabled ? CHARACTER_RADIUS_METERS : 0) < bounds.minX ||
      entity.positionMeters.x + (movementEnabled ? CHARACTER_RADIUS_METERS : 0) > bounds.maxX ||
      entity.positionMeters.z - (movementEnabled ? CHARACTER_RADIUS_METERS : 0) < bounds.minZ ||
      entity.positionMeters.z + (movementEnabled ? CHARACTER_RADIUS_METERS : 0) > bounds.maxZ
    ) {
      invalidScenario(`Entity ${entity.entityId} is outside the arena.`);
    }
    if (terrain && !walkableStructure) {
      const sample = terrain.sample(entity.positionMeters);
      if (!sample || Math.abs(entity.positionMeters.y - sample.heightMeters) > 1e-6)
        invalidScenario(`Entity ${entity.entityId} must start at the terrain elevation.`);
      if (
        !terrain.inspectSweep(
          { from: entity.positionMeters, to: entity.positionMeters },
          INFANTRY_TRAVERSAL_PROFILE,
        ).traversable
      )
        invalidScenario(`Entity ${entity.entityId} starts on impassable terrain.`);
    } else if (!walkableStructure && movementEnabled && entity.positionMeters.y !== 0) {
      invalidScenario(`Entity ${entity.entityId} must start on the flat arena plane.`);
    }
    if (movementEnabled) {
      for (const other of entities.values()) {
        if (
          other.entityId !== entity.entityId &&
          (walkableStructure
            ? supportedSweepsConflict(
                { from: entity.positionMeters, to: entity.positionMeters },
                { from: other.positionMeters, to: other.positionMeters },
                CHARACTER_RADIUS_METERS * 2,
                SUPPORTED_BODY_HEIGHT_METERS,
              )
            : distanceSquared(entity.positionMeters, other.positionMeters) <
              (CHARACTER_RADIUS_METERS * 2) ** 2)
        )
          invalidScenario(`Entity ${entity.entityId} overlaps another initial character.`);
      }
    }
  }

  if (scenario.animals) {
    if (scenario.entities.length + scenario.animals.length + (scenario.vehicles?.length ?? 0) > 200)
      invalidScenario('The free-animal ruleset supports at most 200 combined actors.');
    for (const { entityId } of scenario.animals) {
      if (entityIds.has(entityId))
        invalidScenario(`Duplicate entityId ${JSON.stringify(entityId)}.`);
      entityIds.add(entityId);
    }
  }
  if (scenario.vehicles) {
    for (const { vehicleId, factionId } of scenario.vehicles) {
      if (entityIds.has(vehicleId))
        invalidScenario(`Duplicate entityId ${JSON.stringify(vehicleId)}.`);
      entityIds.add(vehicleId);
      if (!scenario.factionIds.includes(factionId))
        invalidScenario(`Vehicle ${vehicleId} has unknown faction ${JSON.stringify(factionId)}.`);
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
    if (!terrain && obstacle.baseElevationMeters !== undefined)
      invalidScenario(`Obstacle ${obstacle.obstacleId} elevation requires the terrain ruleset.`);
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
    if (
      terrain &&
      !obstacleIsGrounded(
        terrain,
        obstacleBounds,
        obstacle.baseElevationMeters ?? 0,
        obstacle.heightMeters,
      )
    )
      invalidScenario(
        `Obstacle ${obstacle.obstacleId} must be grounded and extend above its terrain footprint.`,
      );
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
  const initialSupportIds = new Map(
    scenario.surfaceAssignments?.map(({ entityId, supportId }) => [entityId, supportId]),
  );
  for (const group of scenario.groups) {
    if (
      walkableStructure &&
      group.initialOrder &&
      group.memberIds.some((id) => {
        const supportId = initialSupportIds.get(id);
        return supportId !== undefined && walkableStructure.connection(supportId) !== undefined;
      })
    )
      invalidScenario(`Group ${group.groupId} initial combat order requires a resting support.`);
    if (group.initialOrder !== undefined && !meleeEnabled)
      invalidScenario(`Group ${group.groupId} initial order requires the melee ruleset.`);
    if (
      group.initialOrder?.kind === 'shoot' &&
      (!rangedEnabled || !group.memberIds.some((id) => entities.get(id)?.equipment?.ranged))
    )
      invalidScenario(
        `Group ${group.groupId} initial shoot requires a ranged-equipped member under the ranged ruleset.`,
      );
    if (
      group.initialFormation !== undefined &&
      !shieldwallEnabled &&
      !(
        overlapEnabled &&
        (supportsRaisedDeckSingletonRuleset(scenario.rulesetId)
          ? group.memberIds.length === 1 && group.initialFormation.filesPerRank === 1
          : group.initialFormation.filesPerRank <= group.memberIds.length) &&
        group.initialFormation.stance === undefined
      )
    )
      invalidScenario(`Group ${group.groupId} initial formation requires the shieldwall ruleset.`);
    if (
      (supportsRaisedDeckSingletonRuleset(scenario.rulesetId) ||
        scenario.rulesetId === OVERLAP_COMBAT_RULESET_ID ||
        scenario.rulesetId === OVERLAP_RAMP_RULESET_ID ||
        scenario.rulesetId === RAISED_BRIDGE_RULESET_ID ||
        scenario.rulesetId === ROCK_SHELTER_RULESET_ID ||
        scenario.rulesetId === TOWER_RULESET_ID) &&
      group.memberIds.length !== 1
    )
      invalidScenario(`Raised deck group ${group.groupId} must remain a singleton.`);
    if (supportsRaisedBridgeCompaniesRuleset(scenario.rulesetId)) {
      if (supportsRaisedBridgeRankRuleset(scenario.rulesetId)) {
        if (group.memberIds.length > RAISED_BRIDGE_RANK_SIZE)
          invalidScenario(`Raised bridge group ${group.groupId} supports at most six warriors.`);
      } else if (group.memberIds.length > 2) {
        invalidScenario(`Raised bridge group ${group.groupId} supports at most two warriors.`);
      }
    }
    if (
      supportsDynamicGroups(scenario.rulesetId) &&
      GROUP_CREATION_PREFIXES.some((prefix) => group.groupId.startsWith(prefix))
    ) {
      invalidScenario(`Initial group ${group.groupId} uses a reserved detachment namespace.`);
    }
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
      if (entity.condition?.incapacitated)
        invalidScenario(`Entity ${memberId} is incapacitated and cannot belong to a group.`);
      membership.set(memberId, (membership.get(memberId) ?? 0) + 1);
    }
    if (movementEnabled) {
      const members = group.memberIds.map((memberId) => entities.get(memberId)!);
      const { centroid, offsets } = formationGeometry(members);
      for (const obstacle of scenario.obstacles ?? []) {
        if (pointInside(expandForFormation(obstacle.boundsMeters, offsets), centroid)) {
          invalidScenario(
            `Group ${group.groupId} starts inside the exclusion footprint of obstacle ${obstacle.obstacleId}.`,
          );
        }
      }
      if (group.initialFormation) {
        const formation = group.initialFormation;
        if (formation.filesPerRank > members.length)
          invalidScenario(`Group ${group.groupId} has too many initial formation files.`);
        if (!validFormationRanks(formation, members.length))
          invalidScenario(`Group ${group.groupId} has invalid initial formation ranks.`);
        const facingMatches = members.every((member) => {
          const difference = member.facingRadians - formation.facingRadians;
          return Math.abs(Math.atan2(Math.sin(difference), Math.cos(difference))) <= 1e-6;
        });
        let aligned = true;
        if (group.initialFormationSpacing !== 'authored') {
          const plan = createFormationPlan(
            members.map((member) => ({
              entityId: member.entityId,
              position: member.positionMeters,
            })),
            centroid,
            formation,
            bounds,
            scenario.obstacles ?? [],
            // The bridge support assignments already validate member footprints.
            supportsRaisedBridgeRuleset(scenario.rulesetId) ? undefined : terrainNavigation,
          );
          aligned =
            plan !== undefined &&
            offsets.every((offset, index) => distanceSquared(offset, plan.offsets[index]) <= 1e-12);
        }
        if (!aligned || !facingMatches)
          invalidScenario(
            `Group ${group.groupId} initial formation must match its authored positions and facing.`,
          );
      }
    }
  }
  if (scenario.listeningPatrol) {
    const patrolGroup = scenario.groups.find(
      ({ groupId }) => groupId === scenario.listeningPatrol!.groupId,
    );
    if (!patrolGroup) invalidScenario('The listening patrol must reference a scenario group.');
    const members = patrolGroup.memberIds.map((memberId) => entities.get(memberId)!);
    const { centroid, offsets } = formationGeometry(members);
    const rejection = moveDestinationRejection(
      scenario.listeningPatrol.destinationMeters,
      offsets,
      bounds,
      terrain,
    );
    const route = rejection
      ? undefined
      : planFormationRoute(
          centroid,
          scenario.listeningPatrol.destinationMeters,
          offsets,
          bounds,
          scenario.obstacles ?? [],
          terrainNavigation,
        );
    if (rejection || route === undefined)
      invalidScenario('The listening patrol destination must be viable for its group.');
  }
  for (const entity of scenario.entities) {
    const count = membership.get(entity.entityId) ?? 0;
    if (
      entity.capabilities.includes('group-movement') &&
      !entity.condition?.incapacitated &&
      count !== 1
    ) {
      invalidScenario(`Entity ${entity.entityId} must belong to exactly one group.`);
    }
    if (!entity.capabilities.includes('group-movement') && count !== 0) {
      invalidScenario(`Entity ${entity.entityId} cannot belong to a group.`);
    }
  }
}
