import { enemyOrderLabels, enemySelectionKey, useEnemyTargeting } from './useEnemyTargeting.js';
import {
  BattlefieldCommandBar,
  type BattlefieldCommandAction,
  type BattlefieldCommandIcon,
} from './BattlefieldCommandBar';
import { ScenarioLibrary, type ScenarioGroup } from './ScenarioLibrary';
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  MAX_MOVE_WAYPOINTS,
  parseWorkerResponse,
  type AnimalContact,
  type BattleRate,
  type CampaignSave,
  type ClockStatus,
  type CombatFormationPolicy,
  type Command,
  type CommandOrder,
  type CommandOutcome,
  type EngagementMode,
  type FactionObservation,
  type FormationSpec,
  type GroundPointMeters,
  type GroupOrder,
  type LivingEntity,
  type MoveWaypoint,
  type MoveWaypointRef,
  type ObservedGroup,
  type SandboxConfiguration,
  type Scenario,
  type VehicleContact,
  type VehicleProfileId,
  type WarDogOrder,
  type WorkerRequest,
  type WorkerRequestPayload,
} from '../../packages/contracts/src/index.js';
import { formationRankWidths } from '../../packages/simulation/src/formationRanks.js';
import { animalProfile } from '../../packages/simulation/src/animalProfiles.js';
import {
  hasMountedAttackWeapon,
  isObservedAttachedCombatTarget,
} from '../../packages/simulation/src/mountedCombat.js';
import {
  CHARACTER_RADIUS_METERS,
  distanceSquared,
  segmentsWithinDistance,
  staticSweepIsClear,
} from '../../packages/simulation/src/spatial.js';
import {
  observedWeaponPickupIsBlocked,
  weaponPickupLoadout,
  weaponPickupPositionUnavailable,
} from '../../packages/simulation/src/weaponPossession.js';
import { shieldPickupLoadout } from '../../packages/simulation/src/shieldPossession.js';
import {
  moveDestinationRejection,
  rotateOffset,
  shortestFacingTurn,
} from '../../packages/simulation/src/movement.js';
import { canEngage, canFollowOrders } from '../../packages/simulation/src/morale.js';
import {
  DEFAULT_ENGAGEMENT_STANCE,
  ENGAGEMENT_MODES,
} from '../../packages/simulation/src/engagementStance.js';
import {
  DRAFT_TRANSPORT_RULESET_ID,
  FERRY_RULESET_ID,
  INFANTRY_CHARGE_RULESET_ID,
  MOUNTED_CHARGE_RULESET_ID,
  MOUNTED_COMBAT_RULESET_ID,
  RAISED_BRIDGE_RANK_RULESET_ID,
  RAISED_BRIDGE_RANK_WAYPOINTS_RULESET_ID,
  supportsCombinedSkirmishRuleset,
  supportsEngagementModes,
  supportsEngagementStance,
  supportsMountedAttack,
  supportsMountedFordRuleset,
  supportsMountedPassageWaypoints,
  supportsSurfaceWaypointGroup,
  supportsTargetedChargeSkirmishRuleset,
  supportsWeaponLoss,
  supportsShieldPickup,
  supportsWeaponPickup,
  supportsTerrainRuleset,
} from '../../packages/simulation/src/rulesets.js';
import { INFANTRY_TRAVERSAL_PROFILE } from '../../packages/simulation/src/terrainProfiles.js';
import { WATER_DELIVERY_HANDLER_QUERY } from '../battlefield/dromedaryHandlerArt.js';
import type { BattlefieldCommandInput, BattlefieldMoveGesture } from '../battlefield/scene.js';
import {
  createChokepointScenario,
  createConditionScenario,
  createEngagementModeSkirmishScenario,
  createFlatEngagementModeSkirmishScenario,
  createMeleeScenario,
  createMoraleScenario,
  createSkirmishScenario,
  createCpuSkirmishScenario,
  createTargetedChargeSkirmishScenario,
  createRangedScenario,
  createRangedSkirmishScenario,
  createPerceptionScenario,
  createPerceptionSkirmishScenario,
  createShieldwallScenario,
  createTrafficScenario,
} from '../../packages/simulation/src/demoScenario.js';
import {
  createFordScenario,
  createTerrainSightScenario,
} from '../../packages/simulation/src/terrainScenario.js';
import { createTerrainTrafficScenario } from '../../packages/simulation/src/terrainTrafficScenario.js';
import {
  createWoodedGorgeScenario,
  GORGE_APPROACHES,
  GORGE_ROUTE_DESTINATIONS,
  GORGE_ROUTE_GROUP,
} from '../../packages/simulation/src/woodedGorgeScenario.js';
import {
  createShiftingTrafficScenario,
  shiftingTrafficOrders,
} from '../../packages/simulation/src/shiftingTrafficScenario.js';
import {
  createShiftingCrossingScenario,
  shiftingCrossingOrders,
} from '../../packages/simulation/src/shiftingCrossingScenario.js';
import {
  createReturnCrossingScenario,
  RETURN_CROSSING_ORDERS,
} from '../../packages/simulation/src/returnCrossingScenario.js';
import {
  createOpeningPassageScenario,
  OPENING_PASSAGE_ORDERS,
  TIMBER_FORD_BARRIER_ID,
} from '../../packages/simulation/src/openingPassageScenario.js';
import {
  createTerrainGateScenario,
  TERRAIN_GATE_LAYOUTS,
  terrainGateOrders,
  type TerrainGateLayout,
} from '../../packages/simulation/src/terrainGateScenario.js';
import {
  createFreeAnimalScenario,
  type FreeAnimalDrill,
} from '../../packages/simulation/src/animalScenario.js';
import {
  createDromedaryScenario,
  type DromedaryLayout,
} from '../../packages/simulation/src/dromedaryScenario.js';
import {
  createPackDeliveryScenario,
  PACK_DELIVERY_CAMEL_ID,
  PACK_DELIVERY_GUARD_CLEAR,
  PACK_DELIVERY_GUARD_GROUP_ID,
  PACK_DELIVERY_HANDLER_ID,
  PACK_DELIVERY_LAYOUTS,
  PACK_DELIVERY_RECEIVING_POINT,
  PACK_DELIVERY_SIDE_MASS_KG,
  type PackDeliveryLayout,
} from '../../packages/simulation/src/packDeliveryScenario.js';
import {
  createMountedScenario,
  MOUNTED_LAYOUTS,
  MOUNTED_RIDER_ID,
  MOUNTED_TARGET,
  type MountedLayout,
} from '../../packages/simulation/src/mountedScenario.js';
import {
  createMountedChargeScenario,
  mountedChargeDestination,
  MOUNTED_CHARGE_LAYOUTS,
  MOUNTED_CHARGE_LOADS,
  type MountedChargeLayout,
  type MountedChargeLoad,
} from '../../packages/simulation/src/mountedChargeScenario.js';
import {
  createMountedFordScenario,
  MOUNTED_FORD_CURRENT_PRESETS,
  MOUNTED_FORD_TARGET,
  type MountedFordCurrentPreset,
} from '../../packages/simulation/src/mountedFordScenario.js';
import {
  createMountedPassageWaypointsScenario,
  MOUNTED_PASSAGE_RIDERS,
} from '../../packages/simulation/src/mountedPassageScenario.js';
import {
  createDraftScenario,
  DRAFT_LAYOUTS,
  DRAFT_TARGET,
  type DraftLayout,
} from '../../packages/simulation/src/draftScenario.js';
import {
  createFerryScenario,
  FERRY_LAYOUTS,
  type FerryLayout,
} from '../../packages/simulation/src/ferryScenario.js';
import { createFerryCargoScenario } from '../../packages/simulation/src/ferryCargoScenario.js';
import {
  createRiverbankPortScenario,
  RIVERBANK_PORT_SCENARIO_ID,
} from '../../packages/simulation/src/riverbankPortScenario.js';
import { createFerryRouteScenario } from '../../packages/simulation/src/ferryRouteScenario.js';
import { createFerryFireScenario } from '../../packages/simulation/src/ferryFireScenario.js';
import {
  createFerryRescueScenario,
  FERRY_RELIEF_GROUP_ID,
  FERRY_RELIEF_ID,
  FERRY_RESCUE_LAYOUTS,
  type FerryRescueLayout,
} from '../../packages/simulation/src/ferryRescueScenario.js';
import {
  createFerryContestedScenario,
  FERRY_CONTESTED_LAYOUTS,
  type FerryContestedLayout,
} from '../../packages/simulation/src/ferryContestedScenario.js';
import { SHUTTLE_FERRY_PROFILE } from '../../packages/simulation/src/ferryProfiles.js';
import { ferryDeckPosition } from '../../packages/simulation/src/ferryRescueGeometry.js';
import {
  createWarDogScenario,
  WAR_DOG_LAYOUTS,
  type WarDogLayout,
} from '../../packages/simulation/src/warDogScenario.js';
import {
  COMBINED_CARRIAGE_TARGET,
  COMBINED_CART_TARGET,
  COMBINED_MOUNT_TARGET,
  createCombinedEngagementModeScenario,
  createCombinedSkirmishScenario,
} from '../../packages/simulation/src/combinedSkirmishScenario.js';
import {
  MAX_BOARDING_SPEED_METERS_PER_SECOND,
  MOUNT_DISTANCE_METERS,
  riderCanMount,
  riderLoadKilograms,
} from '../../packages/simulation/src/mounts.js';
import {
  draftHitchIsAligned,
  HARNESS_DISTANCE_METERS,
} from '../../packages/simulation/src/vehiclePlanning.js';
import {
  createRidgeFenceScenario,
  RIDGE_FENCE_LINE_PRESETS,
  type RidgeFenceLinePreset,
} from '../../packages/simulation/src/ridgeFenceScenario.js';
import {
  createFlankingScenario,
  FLANKING_APPROACHES,
  FLANKING_CONTACT_POINT,
  FLANKING_WAYPOINTS,
  type FlankingApproach,
} from '../../packages/simulation/src/flankingScenario.js';
import {
  COVER_ROUTE_ARCHER_STATES,
  createCoverRouteScenario,
  type CoverRouteArcherState,
} from '../../packages/simulation/src/coverRouteScenario.js';
import {
  CLIFF_HAMLET_ASCENT_DESTINATION,
  createCliffHamletScenario,
} from '../../packages/simulation/src/cliffHamletScenario.js';
import {
  CLIFF_HAMLET_HILLSIDE_DESTINATION,
  CLIFF_HAMLET_HILLSIDE_GROUP_ID,
  CLIFF_HAMLET_HILLSIDE_ROUTES,
  CLIFF_HAMLET_HILLSIDE_SCENARIO_ID,
  createCliffHamletHillsideScenario,
} from '../../packages/simulation/src/cliffHamletHillsideScenario.js';
import {
  createHamletYardScenario,
  hamletYardGateDestination,
  hamletYardOpenDestination,
  HAMLET_YARD_SCENARIO_ID,
} from '../../packages/simulation/src/hamletYardScenario.js';
import {
  createCrossroadsInnScenario,
  CROSSROADS_INN_ROUTES,
  CROSSROADS_INN_SCENARIO_ID,
} from '../../packages/simulation/src/crossroadsInnScenario.js';
import {
  BRIDGE_FORD_SCENARIO_ID,
  createBridgeFordScenario,
} from '../../packages/simulation/src/bridgeFordScenario.js';
import {
  createMarshBasinScenario,
  MARSH_BASIN_ASSEMBLY,
  MARSH_BASIN_GROUP_ID,
  MARSH_BASIN_ROUTES,
  MARSH_BASIN_SCENARIO_ID,
} from '../../packages/simulation/src/marshBasinScenario.js';
import {
  ABANDONED_VILLAGE_GREEN,
  ABANDONED_VILLAGE_GROUP_ID,
  ABANDONED_VILLAGE_ROUTES,
  ABANDONED_VILLAGE_SCENARIO_ID,
  createAbandonedVillageScenario,
} from '../../packages/simulation/src/abandonedVillageScenario.js';
import {
  createOldCemeteryScenario,
  OLD_CEMETERY_DESTINATION,
  OLD_CEMETERY_GROUP_ID,
  OLD_CEMETERY_ROUTES,
  OLD_CEMETERY_SCENARIO_ID,
} from '../../packages/simulation/src/oldCemeteryScenario.js';
import {
  createInhabitedVillageScenario,
  INHABITED_VILLAGE_DESTINATION,
  INHABITED_VILLAGE_GROUP_ID,
  INHABITED_VILLAGE_ROUTES,
  INHABITED_VILLAGE_SCENARIO_ID,
} from '../../packages/simulation/src/inhabitedVillageScenario.js';
import {
  createRaisedBridgeCompanyWaypointsScenario,
  createRaisedBridgeRankScenario,
  createRaisedBridgeRankWaypointsScenario,
  createRaisedBridgeScenario,
  RAISED_BRIDGE_COMPANY_SCENARIO_ID,
  RAISED_BRIDGE_DECK_DESTINATION,
  RAISED_BRIDGE_NORTH_DESTINATION,
  RAISED_BRIDGE_NORTH_RAMP_ID,
  RAISED_BRIDGE_RANK_NORTH_DESTINATION,
  RAISED_BRIDGE_RANK_SCENARIO_ID,
  RAISED_BRIDGE_RANK_WAYPOINTS_SCENARIO_ID,
  RAISED_BRIDGE_SCENARIO_ID,
  RAISED_BRIDGE_SOUTH_RAMP_ID,
} from '../../packages/simulation/src/raisedBridgeScenario.js';
import {
  BARRICADE_DESTINATION,
  BARRICADE_LAYOUTS,
  createBarricadeScenario,
} from '../../packages/simulation/src/barricadeScenario.js';
import {
  createWeatherFordScenario,
  createWeatherScenario,
  WEATHER_PRESETS,
  type WeatherPreset,
} from '../../packages/simulation/src/weatherScenario.js';
import {
  createWinterScenario,
  WINTER_LAYOUTS,
  WINTER_MARCH_DESTINATION,
  type WinterLayout,
} from '../../packages/simulation/src/winterScenario.js';
import {
  createRaisedDeckGroupsScenario,
  createRaisedDeckWaypointsScenario,
  createRaisedDeckStairGroupsScenario,
  RAISED_DECK_DESTINATION,
  RAISED_DECK_PLATFORM_ID,
  RAISED_DECK_STAIRS_ID,
} from '../../packages/simulation/src/raisedDeckScenario.js';
import {
  createRaisedDeckCombatScenario,
  RAISED_DECK_COMBAT_LAYOUTS,
} from '../../packages/simulation/src/raisedDeckCombatScenario.js';
import {
  createRaisedDeckRampScenario,
  RAISED_DECK_RAMP_ID,
} from '../../packages/simulation/src/raisedDeckRampScenario.js';
import { createTowerCompaniesScenario } from '../../packages/simulation/src/towerCompaniesScenario.js';
import { createRockShelterScenario } from '../../packages/simulation/src/rockShelterScenario.js';
import {
  createTowerScenario,
  TOWER_INTERIOR_DESTINATION,
  TOWER_PLATFORM_DESTINATION,
} from '../../packages/simulation/src/towerScenario.js';
import {
  createKnightsTowerScenario,
  KNIGHTS_TOWER_COMPANY_ID,
  KNIGHTS_TOWER_SCENARIO_ID,
  KNIGHTS_TOWER_YARD_DESTINATION,
} from '../../packages/simulation/src/knightsTowerScenario.js';
import {
  CLEARANCE_TRIAL_LAYOUTS,
  createClearanceTrialScenario,
  type ClearanceTrialLayout,
} from '../../packages/simulation/src/clearanceTrialScenario.js';
import {
  createFormationContactScenario,
  FORMATION_CONTACT_LAYOUTS,
  type FormationContactLayout,
} from '../../packages/simulation/src/formationContactScenario.js';
import { createReorientationScenario } from '../../packages/simulation/src/reorientationScenario.js';
import {
  createEngagementStanceScenario,
  ENGAGEMENT_DEFENDER_GROUP_ID,
  ENGAGEMENT_DEFENDER_ID,
  ENGAGEMENT_STANCE_LAYOUTS,
  ENGAGEMENT_STANCES,
  type EngagementStanceLayout,
} from '../../packages/simulation/src/engagementStanceScenario.js';
import {
  createWeaponLossScenario,
  WEAPON_LOSS_LAYOUTS,
  type WeaponLossLayout,
} from '../../packages/simulation/src/weaponLossScenario.js';
import {
  createWoundTimingScenario,
  WOUND_TIMINGS,
} from '../../packages/simulation/src/woundTimingScenario.js';
import {
  createFreshLegWoundScenario,
  FRESH_LEG_WOUND_DESTINATION,
  FRESH_LEG_WOUND_MODES,
  FRESH_LEG_WOUND_OPENING_TICK,
  FRESH_LEG_WOUND_SCENARIO_ID,
} from '../../packages/simulation/src/freshLegWoundScenario.js';
import {
  createWoundInterruptionScenario,
  WOUND_INTERRUPTION_CHECKPOINTS,
  WOUND_INTERRUPTION_MODES,
  WOUND_INTERRUPTION_SCENARIO_ID,
} from '../../packages/simulation/src/woundInterruptionScenario.js';
import {
  createWoundResponseScenario,
  WOUND_RESPONSE_CHECKPOINTS,
  WOUND_RESPONSE_MODES,
  WOUND_RESPONSE_SCENARIO_ID,
} from '../../packages/simulation/src/woundResponseScenario.js';
import {
  createWoundMoraleScenario,
  WOUND_MORALE_CHECKPOINTS,
  WOUND_MORALE_MODES,
  WOUND_MORALE_SCENARIO_ID,
} from '../../packages/simulation/src/woundMoraleScenario.js';
import {
  createBowWoundInterruptionScenario,
  BOW_WOUND_INTERRUPTION_CHECKPOINTS,
  BOW_WOUND_INTERRUPTION_MODES,
  BOW_WOUND_INTERRUPTION_SCENARIO_ID,
} from '../../packages/simulation/src/bowWoundInterruptionScenario.js';
import {
  createCriticalImpactScenario,
  CRITICAL_IMPACT_MODES,
  CRITICAL_IMPACT_OPENING_TICK,
  CRITICAL_IMPACT_SCENARIO_ID,
} from '../../packages/simulation/src/criticalImpactScenario.js';
import {
  createShieldGripScenario,
  SHIELD_GRIP_MODES,
  SHIELD_GRIP_SCENARIO_ID,
} from '../../packages/simulation/src/shieldGripScenario.js';
import {
  createShieldDropScenario,
  SHIELD_DROP_MODES,
  SHIELD_DROP_SCENARIO_ID,
} from '../../packages/simulation/src/shieldDropScenario.js';
import {
  createShieldPickupScenario,
  SHIELD_PICKUP_CHECKPOINTS,
  SHIELD_PICKUP_LAYOUTS,
  SHIELD_PICKUP_RESERVE_ID,
  SHIELD_PICKUP_SCENARIO_ID,
} from '../../packages/simulation/src/shieldPickupScenario.js';
import { createWeaponPickupScenario } from '../../packages/simulation/src/weaponPickupScenario.js';
import {
  createSidearmScenario,
  SIDEARM_LOADOUTS,
} from '../../packages/simulation/src/sidearmScenario.js';
import {
  createLocalGuardScenario,
  LOCAL_GUARD_DEFENDER_ID,
  LOCAL_GUARD_LAYOUTS,
  LOCAL_GUARD_LEFT_ID,
  LOCAL_GUARD_RIGHT_ID,
  type LocalGuardLayout,
} from '../../packages/simulation/src/localGuardScenario.js';
import { createMeleeCadenceScenario } from '../../packages/simulation/src/meleeCadenceScenario.js';
import {
  ACTIVE_DEFENSE_LAYOUTS,
  createActiveDefenseScenario,
  type ActiveDefenseLayout,
} from '../../packages/simulation/src/activeDefenseScenario.js';
import {
  createEvasiveFootworkScenario,
  EVASION_ATTACKER_ID,
  EVASION_DEFENDER_ID,
  EVASION_LAYOUTS,
  EVASION_LOADOUTS,
  type EvasionLayout,
  type EvasionLoadout,
} from '../../packages/simulation/src/evasiveFootworkScenario.js';
import {
  createInfantryChargeScenario,
  INFANTRY_CHARGE_DESTINATION,
  INFANTRY_CHARGE_GROUP_ID,
  INFANTRY_CHARGE_LAYOUTS,
  INFANTRY_CHARGER_ID,
  type InfantryChargeLayout,
} from '../../packages/simulation/src/infantryChargeScenario.js';
import {
  createVolleyYardScenario,
  VOLLEY_YARD_LAYOUTS,
  type VolleyYardLayout,
} from '../../packages/simulation/src/archerDistributionScenario.js';
import {
  createFireScenario,
  FIRE_PRESETS,
  type FirePreset,
} from '../../packages/simulation/src/fireScenario.js';
import {
  createStructureScenario,
  STRUCTURE_PRESETS,
  type StructurePreset,
} from '../../packages/simulation/src/structureScenario.js';
import {
  createFireLightingScenario,
  FIRE_LIGHTING_PRESETS,
  type FireLightingPreset,
} from '../../packages/simulation/src/fireLightingScenario.js';
import {
  createFrankishArchersScenario,
  createFrankishEstateScenario,
} from '../../packages/simulation/src/frankishEstateScenario.js';
import {
  createListeningYardClashScenario,
  createListeningYardScenario,
  LISTENING_YARD_LAYOUTS,
  type ListeningYardLayout,
} from '../../packages/simulation/src/listeningYardScenario.js';
import {
  createVoiceYardScenario,
  VOICE_APPROACH_DESTINATION,
  VOICE_DRILL_DESTINATION,
  VOICE_YARD_LAYOUTS,
  type VoiceYardLayout,
} from '../../packages/simulation/src/voiceYardScenario.js';
import {
  COURIER_COMMANDER_ID,
  COURIER_DRILL_DESTINATION,
  COURIER_MUSTER_DESTINATION,
  COURIER_PURSUIT_DELIVERY_DESTINATION,
  COURIER_PURSUIT_MARCH_DESTINATION,
  COURIER_REASSIGN_DESTINATION,
  COURIER_SUCCESSION_STATION,
  COURIER_SUCCESSOR_GROUP_ID,
  COURIER_CPU_LAYOUTS,
  COURIER_YARD_LAYOUTS,
  createCourierCpuScenario,
  createCourierLifecycleScenario,
  createCourierPursuitScenario,
  createCourierRegroupScenario,
  createCourierSuccessionScenario,
  createCourierYardScenario,
  type CourierCpuLayout,
  type CourierYardLayout,
} from '../../packages/simulation/src/courierYardScenario.js';
import {
  createSandboxScenario,
  SANDBOX_ARENAS,
  SANDBOX_CONDITIONS,
} from '../../packages/simulation/src/sandboxScenario.js';
import { TerrainModel } from '../../packages/simulation/src/terrain.js';
import { snowCoverFraction } from '../../packages/simulation/src/environment.js';
import { characterReadiness } from '../../packages/simulation/src/characterCondition.js';
import {
  getArrowProfile,
  getBowProfile,
  getShieldProfile,
  getWeaponProfile,
} from '../../packages/simulation/src/equipment.js';
import {
  calculateRoutePreview,
  calculateWaypointRoutePreview,
  mountedWaypointAssociation,
  type RoutePreview,
} from './routePreview.js';
import { readActiveSandbox, sandboxErrorDetails, sandboxHref } from '../sandbox/storage.js';
import { campaignChapter, createCampaignScenario } from '../campaign/manifest.js';
import { claimAttempt, completeAttempt, readCampaign } from '../campaign/storage.js';
import { CriticalImpactComparison, criticalCasualties } from './CriticalImpactComparison.js';
import { WoundResponseComparison } from './WoundResponseComparison.js';
import './command.css';

type ConnectionStatus = 'initializing' | 'ready' | 'error';

interface LifecycleEntry {
  command: Command;
  outcome?: CommandOutcome;
  attackContact?: GroundPointMeters;
}

interface FormationDraft {
  groupId: string;
  groupRevision: number;
  filesPerRank: string;
  rankCount: string;
  shape?: 'wedge';
  facingDegrees: string;
  stance: 'shieldwall' | 'standard';
  submittedCommandId?: string;
}

interface DisplayedRoutePreview {
  preview: RoutePreview;
  groupId: string;
  groupRevision: number;
  source: 'draft' | 'move';
  commandId?: string;
  waypointRoute?: boolean;
}

interface WaypointDraft {
  groupId: string;
  groupRevision: number;
  destinations: MoveWaypoint[];
  preview: RoutePreview | null;
  submittedCommandId?: string;
}

function calculateMovePreview(
  observation: FactionObservation,
  groupId: string,
  destination: GroundPointMeters,
  destinationSurfaceId?: string,
  remainingWaypoints?: readonly MoveWaypoint[],
  destinationFacingRadians?: number,
): RoutePreview | null {
  return remainingWaypoints?.length || destinationFacingRadians !== undefined
    ? calculateWaypointRoutePreview(observation, groupId, [
        {
          ...destination,
          ...(destinationSurfaceId ? { surfaceId: destinationSurfaceId } : {}),
          ...(destinationFacingRadians !== undefined
            ? { facingRadians: destinationFacingRadians }
            : {}),
        },
        ...(remainingWaypoints ?? []),
      ])
    : calculateRoutePreview(observation, groupId, destination, destinationSurfaceId);
}

function movementRosterChanged(current?: ObservedGroup, previous?: ObservedGroup): boolean {
  const members = current?.movementMemberIds;
  const prior = previous?.movementMemberIds;
  return (
    members !== undefined &&
    (prior?.length !== members.length || members.some((id, index) => prior[index] !== id))
  );
}

function battlefieldDestinations(
  observation: FactionObservation,
  groups: readonly ObservedGroup[],
  point: GroundPointMeters,
) {
  if (groups.length < 2) return groups.map((group) => ({ group, destination: point }));
  const positions = new Map(
    observation.ownEntities.map(({ entityId, positionMeters }) => [entityId, positionMeters]),
  );
  const placements = groups.flatMap((group) => {
    const members = (group.movementMemberIds ?? group.memberIds).flatMap((id) => {
      const position = positions.get(id);
      return position ? [position] : [];
    });
    if (!members.length) return [];
    const x = members.reduce((sum, member) => sum + member.x, 0) / members.length;
    const z = members.reduce((sum, member) => sum + member.z, 0) / members.length;
    return [{ group, x, z }];
  });
  if (!placements.length) return [];
  const centerX = placements.reduce((sum, group) => sum + group.x, 0) / placements.length;
  const centerZ = placements.reduce((sum, group) => sum + group.z, 0) / placements.length;
  return placements.map(({ group, x, z }) => ({
    group,
    destination: {
      x: Math.round((point.x + x - centerX) * 100) / 100,
      z: Math.round((point.z + z - centerZ) * 100) / 100,
    },
  }));
}

const OUTSIDE_SELECTION_DESTINATION = 'A selected group’s destination is outside the arena.';

const IMPASSABLE_SELECTION_DESTINATION = 'A selected group’s destination is in impassable terrain.';
const BRIDGE_RANK_DESTINATION_UNAVAILABLE = 'Choose a bank with enough room for the whole rank.';

function bridgeRankDestinationUnavailable(
  observation: FactionObservation,
  group: ObservedGroup | undefined,
  destination: GroundPointMeters,
  surfaceId: string,
): string | undefined {
  if (
    !group ||
    (observation.rulesetId !== RAISED_BRIDGE_RANK_RULESET_ID &&
      observation.rulesetId !== RAISED_BRIDGE_RANK_WAYPOINTS_RULESET_ID)
  )
    return;
  const preview = calculateMovePreview(observation, group.groupId, destination, surfaceId);
  return preview?.kind === 'unreachable' ? BRIDGE_RANK_DESTINATION_UNAVAILABLE : undefined;
}

function bridgeRankWaypointPlanUnavailable(
  observation: FactionObservation,
  group: ObservedGroup | undefined,
  waypoints: readonly MoveWaypoint[],
): string | undefined {
  if (
    observation.rulesetId !== RAISED_BRIDGE_RANK_WAYPOINTS_RULESET_ID ||
    !group ||
    !waypoints.length
  )
    return;
  const preview = calculateWaypointRoutePreview(observation, group.groupId, waypoints);
  return preview?.kind === 'unreachable' ? BRIDGE_RANK_DESTINATION_UNAVAILABLE : undefined;
}

function sharedMoveDestinationUnavailable(
  observation: FactionObservation,
  placements: ReturnType<typeof battlefieldDestinations>,
  terrain: TerrainModel | null,
  queuedOrders?: readonly LifecycleEntry[],
): string | undefined {
  const bounds = observation.arenaBoundsMeters;
  if (placements.length < 2 || !bounds) return;
  for (const { group, destination } of placements) {
    const offsets =
      terrain && canPlanGroundWaypoints(observation, group)
        ? queuedOrders
          ? queuedMoveDestinationOffsets(group, queuedOrders, observation.tick)
          : group.moveDestinationOffsetsMeters
        : undefined;
    const rejection = moveDestinationRejection(
      destination,
      offsets ?? [],
      bounds,
      terrain ?? undefined,
    );
    if (rejection === 'outside-arena') return OUTSIDE_SELECTION_DESTINATION;
    if (rejection === 'impassable-terrain') return IMPASSABLE_SELECTION_DESTINATION;
  }
}

function ferryControlsGroup(observation: FactionObservation, groupId: string): boolean {
  return (
    observation.ferryContacts?.some(
      ({ ownState }) =>
        ownState?.manifest?.groupId === groupId || ownState?.rescuedManifest?.groupId === groupId,
    ) === true ||
    observation.ferryCargoContacts?.some(
      ({ ownState }) => ownState?.transfer?.groupId === groupId,
    ) === true
  );
}

function canPlanGroundWaypoints(
  observation: FactionObservation,
  group: ObservedGroup,
  transitioningMembers?: ReadonlySet<string>,
): boolean {
  const usesTransport = (id: string) =>
    group.memberIds.includes(id) && !transitioningMembers?.has(id);
  return (
    !observation.walkableStructure &&
    !observation.mounts?.some(({ riderEntityId }) => usesTransport(riderEntityId)) &&
    !observation.harnesses?.some(({ driverEntityId }) => usesTransport(driverEntityId)) &&
    !ferryControlsGroup(observation, group.groupId)
  );
}

function canPlanSupportedWaypoints(observation: FactionObservation, group: ObservedGroup): boolean {
  const memberCount = group.memberIds.length;
  return (
    supportsSurfaceWaypointGroup(observation.rulesetId, memberCount) &&
    (group.movementMemberIds ?? group.memberIds).length === memberCount
  );
}

function skirmishFootChargeUnavailable(
  observation: FactionObservation,
  group: ObservedGroup,
  warriors: ReadonlyMap<string, LivingEntity>,
): string | undefined {
  const members = group.movementMemberIds ?? group.memberIds;
  if (
    !canPlanGroundWaypoints(observation, group) ||
    !members.length ||
    members.some((id) => {
      const warrior = warriors.get(id);
      return (
        warrior?.speciesId !== 'human' ||
        !warrior.equipment ||
        warrior.equipment.weaponMissing ||
        !canEngage(warrior)
      );
    })
  ) {
    return 'All advancing warriors in the selected group must be armed and ready to charge on foot.';
  }
  if (
    observation.infantryCharges?.some(
      ({ entityId, phase }) => phase === 'approach' && members.includes(entityId),
    )
  ) {
    return 'The selected group is already charging.';
  }
  if (
    observation.infantryCharges?.some(
      ({ entityId, phase }) => phase === 'recovery' && members.includes(entityId),
    )
  ) {
    return 'Wait for the selected group to recover from its charge.';
  }
  return undefined;
}

function pendingGroupCommand(
  group: ObservedGroup | undefined,
  lifecycles: LifecycleEntry[],
  commanderGroupId?: string,
  courierGroupId?: string,
) {
  return lifecycles.find(
    ({ command, outcome }) =>
      outcome?.status === 'accepted' &&
      command.order.kind !== 'queue-waypoint' &&
      command.order.kind !== 'queue-attack' &&
      command.order.kind !== 'remove-waypoint' &&
      command.order.kind !== 'set-combat-formation' &&
      command.order.kind !== 'set-engagement-stance' &&
      command.order.kind !== 'set-engagement-mode' &&
      command.groupId === group?.groupId &&
      (commanderGroupId === undefined ||
        command.groupId === commanderGroupId ||
        command.groupId === courierGroupId) &&
      command.groupRevision === group.revision,
  );
}

function pendingRideOrder(
  riderId: string,
  lifecycles: readonly LifecycleEntry[],
  currentTick: number,
): 'mount' | 'dismount' | undefined {
  for (const { command, outcome } of lifecycles) {
    const { order } = command;
    if (
      (order.kind === 'mount' || order.kind === 'dismount') &&
      order.riderEntityId === riderId &&
      (!outcome ||
        outcome.status === 'accepted' ||
        (outcome.status === 'executed' && outcome.executeTick > currentTick))
    ) {
      return order.kind;
    }
  }
}

function horseUnavailable(horse: AnimalContact): boolean {
  const horseCondition = horse.ownHorseCondition;
  const limits = animalProfile(horse.profileId).condition;
  return (
    horse.activity === 'fleeing' ||
    horse.activity === 'incapacitated' ||
    horse.speedMetersPerSecond > MAX_BOARDING_SPEED_METERS_PER_SECOND ||
    (horseCondition !== undefined &&
      (horseCondition.injuryFraction >= limits.incapacityInjuryFraction ||
        horseCondition.fearFraction >= limits.flightFearFraction))
  );
}

function pendingHorseReservations(
  current: FactionObservation,
  lifecycles: readonly LifecycleEntry[],
): Set<string> {
  const currentRevisions = new Map(
    current.ownGroups.map(({ groupId, revision }) => [groupId, revision]),
  );
  return new Set(
    lifecycles.flatMap(({ command: { groupId, groupRevision, order }, outcome }) =>
      (order.kind === 'mount' || order.kind === 'harness') &&
      currentRevisions.get(groupId) === groupRevision &&
      (!outcome ||
        outcome.status === 'accepted' ||
        (outcome.status === 'executed' && outcome.executeTick > current.tick))
        ? [order.horseEntityId]
        : [],
    ),
  );
}

function mountTargets(
  current: FactionObservation,
  rider: LivingEntity,
  lifecycles: readonly LifecycleEntry[],
) {
  const occupied = new Set([
    ...(current.mounts?.map(({ horseEntityId }) => horseEntityId) ?? []),
    ...(current.harnesses
      ?.filter(({ phase }) => phase !== 'awaiting-landing')
      .map(({ horseEntityId }) => horseEntityId) ?? []),
  ]);
  const reserved = pendingHorseReservations(current, lifecycles);
  return (current.animalContacts ?? [])
    .filter(({ profileId, visibility }) => profileId === 'horse-v1' && visibility === 'visible')
    .map((horse) => {
      const distance = Math.hypot(
        horse.positionMeters.x - rider.positionMeters.x,
        horse.positionMeters.z - rider.positionMeters.z,
      );
      const unavailable =
        occupied.has(horse.entityId) || horse.activity === 'ridden' || horse.activity === 'pulling'
          ? 'This horse already has a rider or is harnessed.'
          : reserved.has(horse.entityId)
            ? 'A mount or harness order for this horse is pending.'
            : distance > MOUNT_DISTANCE_METERS
              ? `Move the rider within ${MOUNT_DISTANCE_METERS} m of the horse.`
              : horseUnavailable(horse)
                ? 'The horse is moving or unable to carry a rider.'
                : undefined;
      return { horse, distance, unavailable };
    })
    .sort((left, right) => left.distance - right.distance);
}

function canDrive({ capabilities }: Pick<LivingEntity, 'capabilities'>): boolean {
  return capabilities.includes('drive-vehicle');
}

function observedDraftVehicles(observation: FactionObservation | null) {
  return (
    observation?.vehicleContacts?.filter(
      ({ factionId, visibility }) =>
        factionId === observation.factionId && visibility === 'visible',
    ) ?? []
  );
}

function observedDraftAccessIsBlocked(
  observation: FactionObservation,
  driver: LivingEntity,
  horseId: string,
  vehicle: VehicleContact,
  terrain: TerrainModel | null,
): boolean {
  const sweep = { from: driver.positionMeters, to: vehicle.positionMeters };
  const blocks = (point: GroundPointMeters, radius: number) =>
    segmentsWithinDistance(sweep, { from: point, to: point }, CHARACTER_RADIUS_METERS + radius);
  return (
    (observation.arenaBoundsMeters !== undefined &&
      !staticSweepIsClear(sweep, observation.arenaBoundsMeters, observation.obstacles ?? [])) ||
    terrain?.inspectSweep(
      sweep,
      INFANTRY_TRAVERSAL_PROFILE,
      observation.environment?.groundWetnessFraction,
    ).traversable === false ||
    observation.ownEntities.some(
      ({ entityId, positionMeters }) =>
        entityId !== driver.entityId && blocks(positionMeters, CHARACTER_RADIUS_METERS),
    ) ||
    observation.enemyContacts.some(
      ({ visibility, positionMeters }) =>
        visibility === 'visible' && blocks(positionMeters, CHARACTER_RADIUS_METERS),
    ) ||
    observation.animalContacts?.some(
      ({ entityId, visibility, positionMeters, body }) =>
        entityId !== horseId &&
        visibility === 'visible' &&
        blocks(positionMeters, body.clearanceRadiusMeters),
    ) === true ||
    observation.vehicleContacts?.some(
      ({ vehicleId, visibility, positionMeters, body }) =>
        vehicleId !== vehicle.vehicleId &&
        visibility === 'visible' &&
        blocks(positionMeters, Math.hypot(body.lengthMeters, body.widthMeters) / 2),
    ) === true
  );
}

function draftSetup(
  observation: FactionObservation,
  group: ObservedGroup,
  driver: LivingEntity,
  lifecycles: readonly LifecycleEntry[],
  terrain: TerrainModel | null,
) {
  const orders = observation.ownGroups.flatMap((ownGroup) =>
    pendingGroupLifecycles(ownGroup, lifecycles, observation.tick).map(
      ({ command }) => command.order,
    ),
  );
  const pending = orders.find(
    (order) =>
      (order.kind === 'harness' || order.kind === 'unharness') &&
      order.driverEntityId === driver.entityId,
  );
  const association = observation.harnesses?.find(
    ({ driverEntityId }) => driverEntityId === driver.entityId,
  );
  const kind: 'harness' | 'unharness' =
    association && association.phase !== 'harnessing' ? 'unharness' : 'harness';
  let unavailable = pending ? 'A harness or unharness order is pending.' : undefined;
  if (!unavailable && association?.phase === 'awaiting-landing')
    unavailable = 'Waiting for clear footing.';
  if (!unavailable && association && association.phase !== 'harnessed')
    unavailable =
      association.phase === 'harnessing'
        ? 'The driver is harnessing.'
        : 'The driver is unharnessing.';
  if (!unavailable && !canFollowOrders(driver))
    unavailable = 'The selected driver is unable to follow orders.';
  if (
    !unavailable &&
    (observation.mounts?.some(({ riderEntityId }) => riderEntityId === driver.entityId) ||
      orders.some(
        (order) =>
          (order.kind === 'mount' || order.kind === 'dismount') &&
          order.riderEntityId === driver.entityId,
      ))
  )
    unavailable = 'The selected driver must be on foot.';
  if (!unavailable && isRemoteOrderForGroup(observation, group.groupId, { kind: 'hold' }))
    unavailable = 'Give this order to the driver directly.';
  const horses =
    observation.animalContacts?.filter(
      ({ profileId, visibility }) => profileId === 'horse-v1' && visibility === 'visible',
    ) ?? [];
  if (association)
    return {
      association,
      pending,
      kind,
      unavailable,
      horse: horses.find(({ entityId }) => entityId === association.horseEntityId),
      vehicle: observation.vehicleContacts?.find(
        ({ vehicleId }) => vehicleId === association.vehicleId,
      ),
      order: { kind: 'unharness', driverEntityId: driver.entityId } as const,
    };

  const vehicles = observedDraftVehicles(observation);
  const reservedHorses = pendingHorseReservations(observation, lifecycles);
  const reservedVehicles = new Set(
    orders.flatMap((order) => (order.kind === 'harness' ? [order.vehicleId] : [])),
  );
  const occupiedHorses = new Set([
    ...(observation.mounts?.map(({ horseEntityId }) => horseEntityId) ?? []),
    ...(observation.harnesses
      ?.filter(({ phase }) => phase !== 'awaiting-landing')
      .map(({ horseEntityId }) => horseEntityId) ?? []),
  ]);
  const distanceFromDriver = ({ positionMeters }: Pick<LivingEntity, 'positionMeters'>) =>
    Math.hypot(
      positionMeters.x - driver.positionMeters.x,
      positionMeters.z - driver.positionMeters.z,
    );
  const candidates = vehicles
    .filter(({ status }) => status === 'intact')
    .flatMap((vehicle) =>
      horses
        .filter((horse) => draftHitchIsAligned(horse, vehicle, vehicle.body.hitchOffsetMeters))
        .map((horse) => {
          const reserved =
            reservedHorses.has(horse.entityId) || reservedVehicles.has(vehicle.vehicleId);
          const occupied =
            occupiedHorses.has(horse.entityId) ||
            horse.activity === 'ridden' ||
            horse.activity === 'pulling' ||
            observation.harnesses?.some(({ vehicleId }) => vehicleId === vehicle.vehicleId);
          const reason = occupied
            ? 'The horse or vehicle is already in use.'
            : reserved
              ? 'A mount or harness order has reserved this horse or vehicle.'
              : horseUnavailable(horse)
                ? 'The horse is moving or unable to pull the vehicle.'
                : Math.max(distanceFromDriver(horse), distanceFromDriver(vehicle)) >
                    HARNESS_DISTANCE_METERS
                  ? `Move the driver within ${HARNESS_DISTANCE_METERS} m of the horse and vehicle.`
                  : observedDraftAccessIsBlocked(
                        observation,
                        driver,
                        horse.entityId,
                        vehicle,
                        terrain,
                      )
                    ? 'The path from the driver to the vehicle is blocked.'
                    : undefined;
          return { horse, vehicle, reason };
        }),
    )
    .sort((left, right) => distanceFromDriver(left.horse) - distanceFromDriver(right.horse));
  const pair = candidates.find(({ reason }) => reason === undefined) ?? candidates[0];
  const vehicle =
    pair?.vehicle ??
    vehicles.sort((left, right) => distanceFromDriver(left) - distanceFromDriver(right))[0];
  return {
    association,
    pending,
    kind,
    unavailable:
      unavailable ??
      pair?.reason ??
      (!pair
        ? !vehicle
          ? 'No owned vehicle in view.'
          : vehicle.status === 'destroyed'
            ? 'Vehicle destroyed.'
            : 'No free horse aligned with the vehicle.'
        : undefined),
    horse: pair?.horse,
    vehicle,
    order: pair
      ? ({
          kind: 'harness',
          driverEntityId: driver.entityId,
          horseEntityId: pair.horse.entityId,
          vehicleId: pair.vehicle.vehicleId,
        } as const)
      : undefined,
  };
}

function groupMoveIntent(
  group: ObservedGroup | undefined,
  lifecycles: LifecycleEntry[],
  commanderGroupId?: string,
  courierGroupId?: string,
) {
  const pending = pendingGroupCommand(group, lifecycles, commanderGroupId, courierGroupId);
  if (pending) {
    return pending.command.order.kind === 'move'
      ? {
          destination: pending.command.order.destinationMeters,
          destinationSurfaceId: pending.command.order.destinationSurfaceId,
          remainingWaypoints: pending.command.order.remainingWaypointsMeters,
          destinationFacingRadians: pending.command.order.destinationFacingRadians,
          commandId: pending.command.commandId,
        }
      : null;
  }
  return group?.activeOrder.kind === 'move' && group.movement?.status !== 'arrived'
    ? {
        destination: group.activeOrder.destinationMeters,
        destinationSurfaceId: group.activeOrder.destinationSurfaceId,
        remainingWaypoints: group.activeOrder.remainingWaypointsMeters,
        destinationFacingRadians: group.activeOrder.destinationFacingRadians,
        commandId: group.movement?.commandId,
      }
    : null;
}

interface ReferencedWaypoint {
  point: MoveWaypoint;
  ref: MoveWaypointRef;
  attackTarget?: string;
}

function ordinaryMoveStops(
  order: CommandOrder,
  commandId: string,
  refs?: readonly MoveWaypointRef[],
  includeSurface = false,
): ReferencedWaypoint[] {
  if (order.kind !== 'move' || order.style || (!includeSurface && order.destinationSurfaceId))
    return [];
  const points = [
    {
      ...order.destinationMeters,
      ...(order.destinationSurfaceId ? { surfaceId: order.destinationSurfaceId } : {}),
      ...(order.destinationFacingRadians !== undefined
        ? { facingRadians: order.destinationFacingRadians }
        : {}),
    },
    ...(order.remainingWaypointsMeters ?? []),
  ];
  return points.map((point, index) => ({ point, ref: refs?.[index] ?? { commandId, index } }));
}

function installedWaypointStops(
  group: ObservedGroup,
  includeSurface = false,
): ReferencedWaypoint[] {
  const commandId = group.movement?.commandId;
  if (!commandId || (group.movement?.status === 'arrived' && !group.attackWaypoints?.length)) {
    return [];
  }
  return ordinaryMoveStops(
    group.activeOrder,
    commandId,
    group.moveWaypointRefs,
    includeSurface,
  ).map((stop) => {
    const attack = group.attackWaypoints?.find(
      ({ ref }) => ref.commandId === stop.ref.commandId && ref.index === stop.ref.index,
    );
    return attack ? { ...stop, attackTarget: attack.targetEntityId } : stop;
  });
}

function orderPendingInObservation({ outcome }: LifecycleEntry, observedTick: number): boolean {
  return (
    !outcome ||
    outcome.status === 'accepted' ||
    (outcome.status === 'executed' && outcome.executeTick > observedTick)
  );
}

const PENDING_REGROUP_UNAVAILABLE = 'Wait for the selected group change to finish.';

function selectionHasPendingRegroup(
  observation: FactionObservation,
  groups: readonly ObservedGroup[],
  lifecycles: readonly LifecycleEntry[],
): boolean {
  const selectedRevisions = new Map(groups.map(({ groupId, revision }) => [groupId, revision]));
  return lifecycles.some((entry) => {
    const { groupId, groupRevision, order } = entry.command;
    if (
      (order.kind !== 'split' && order.kind !== 'merge') ||
      !orderPendingInObservation(entry, observation.tick) ||
      !observation.ownGroups.some(
        (group) => group.groupId === groupId && group.revision === groupRevision,
      )
    )
      return false;
    return (
      selectedRevisions.get(groupId) === groupRevision ||
      (order.kind === 'merge' &&
        selectedRevisions.get(order.sourceGroupId) === order.sourceGroupRevision)
    );
  });
}

function pendingGroupLifecycles(
  group: ObservedGroup,
  lifecycles: readonly LifecycleEntry[],
  observedTick: number,
): LifecycleEntry[] {
  return lifecycles.filter(
    (entry) =>
      entry.command.groupId === group.groupId &&
      entry.command.groupRevision === group.revision &&
      orderPendingInObservation(entry, observedTick),
  );
}

function pendingWaypointStops(
  group: ObservedGroup,
  lifecycles: readonly LifecycleEntry[],
  observedTick: number,
  includePendingMove: boolean,
  includeEmptyReplacement = false,
  includeSurface = false,
): ReferencedWaypoint[] | null {
  const pending = pendingGroupLifecycles(group, lifecycles, observedTick);
  if (!pending.length) return null;

  let stops = installedWaypointStops(group, includeSurface);
  let showPending = false;
  for (const {
    command: { order, commandId },
    attackContact,
  } of pending.reverse()) {
    if (order.kind === 'queue-waypoint') {
      if (stops.length < MAX_MOVE_WAYPOINTS) {
        stops.push({ point: order.waypoint, ref: { commandId, index: 0 } });
      }
      showPending = true;
    } else if (order.kind === 'queue-attack' && attackContact) {
      if (stops.length < MAX_MOVE_WAYPOINTS) {
        stops.push({
          point: attackContact,
          ref: { commandId, index: 0 },
          attackTarget: order.targetEntityId,
        });
      }
      showPending = true;
    } else if (order.kind === 'remove-waypoint') {
      stops = stops.filter(
        ({ ref }) => ref.commandId !== order.target.commandId || ref.index !== order.target.index,
      );
      showPending = true;
    } else if (replacesMovePreview(order)) {
      stops = ordinaryMoveStops(order, commandId, undefined, includeSurface);
      showPending = includePendingMove && (stops.length > 0 || includeEmptyReplacement);
    }
  }
  return showPending ? stops : null;
}

function queuedMoveDestinationOffsets(
  group: ObservedGroup,
  lifecycles: readonly LifecycleEntry[],
  tick: number,
): readonly GroundPointMeters[] | undefined {
  let offsets = group.moveDestinationOffsetsMeters;
  if (!offsets?.length) return offsets;
  const pendingFormation = pendingGroupLifecycles(group, lifecycles, tick).some(
    ({ command: { order } }) => order.kind === 'form' || order.kind === 'reorient',
  );
  if (pendingFormation) return;
  const stops =
    pendingWaypointStops(group, lifecycles, tick, true, true) ?? installedWaypointStops(group);
  let facing = group.moveFrameFacingRadians;
  if (facing === undefined) return;
  for (const { point } of stops) {
    if (point.facingRadians === undefined || point.facingRadians === facing) continue;
    const turn = shortestFacingTurn(facing, point.facingRadians);
    const sine = Math.sin(turn);
    const cosine = Math.cos(turn);
    offsets = offsets.map((offset) => rotateOffset(offset, sine, cosine));
    facing = point.facingRadians;
  }
  return offsets;
}

function waypointQueueUnavailable(
  group: ObservedGroup,
  lifecycles: readonly LifecycleEntry[],
  tick: number,
  action: 'Attack' | 'Move',
  includeSurface = false,
): string | undefined {
  const pendingReplacement = pendingGroupLifecycles(group, lifecycles, tick).find(
    ({ command: { order } }) => isGroupOrder(order) || order.kind === 'charge',
  )?.command.order;
  const order =
    pendingReplacement ??
    (group.movement?.commandId && group.movement.status !== 'arrived'
      ? group.activeOrder
      : undefined);
  if (order?.kind === 'charge' || (order?.kind === 'move' && order.style)) {
    return `${action} cannot be queued during a charge or withdrawal.`;
  }
  const stops =
    pendingWaypointStops(group, lifecycles, tick, true, true, includeSurface) ??
    installedWaypointStops(group, includeSurface);
  return stops.length >= MAX_MOVE_WAYPOINTS
    ? 'A selected group’s waypoint queue is full.'
    : undefined;
}

function reservesSplitId(entry: LifecycleEntry): boolean {
  return (
    entry.command.order.kind === 'split' &&
    (entry.outcome === undefined ||
      entry.outcome.status === 'accepted' ||
      entry.outcome.status === 'executed')
  );
}

const WAYPOINT_PLAN_UNAVAILABLE = 'Finish or cancel the waypoint plan.';

const rates: BattleRate[] = [0, 1, 2, 4];
const query = new URLSearchParams(location.search);
const campaignRunId = query.get('campaignRun');
const campaignAttemptId = query.get('campaignAttempt');
const hasCampaignQuery = campaignRunId !== null || campaignAttemptId !== null;
const isChokepointArena = query.get('arena') === 'chokepoint';
const isTrafficArena = query.get('arena') === 'traffic';
const isDuelArena = query.get('arena') === 'duel';
const isShieldwallArena = query.get('arena') === 'shieldwall';
const isMoraleArena = query.get('arena') === 'morale';
const isSkirmishArena = query.get('arena') === 'skirmish';
const isRangedSkirmish = query.get('arena') === 'ranged-skirmish';
const isCombinedSkirmishArena = query.get('arena') === 'combined-skirmish';
const isMessengerCpuArena = query.get('arena') === 'messenger-cpu';
const isSpectatorMode =
  !hasCampaignQuery &&
  (isMessengerCpuArena ||
    ((isSkirmishArena || isRangedSkirmish || isCombinedSkirmishArena) &&
      query.get('spectate') === '1'));
const isRangedDrill = query.get('arena') === 'ranged';
const isPerceptionDrill = query.get('arena') === 'perception';
const isPerceptionSkirmish = query.get('arena') === 'perception-skirmish';
const isFordArena = query.get('arena') === 'ford';
const isTerrainSightArena = query.get('arena') === 'terrain-sight';
const isRidgeFenceArena = query.get('arena') === 'ridge-fence';
const isWoodedGorgeArena = query.get('arena') === 'wooded-gorge';
const isFlankingTrial = query.get('arena') === 'flanking-trial';
const isCoverRouteTrial = query.get('arena') === 'cover-route';
const isCliffHamletArena = query.get('arena') === 'cliff-hamlet';
const isCliffHamletHillsideArena = query.get('arena') === CLIFF_HAMLET_HILLSIDE_SCENARIO_ID;
const isHamletYardArena = query.get('arena') === HAMLET_YARD_SCENARIO_ID;
const isCrossroadsInnArena = query.get('arena') === CROSSROADS_INN_SCENARIO_ID;
const isBridgeFordArena = query.get('arena') === BRIDGE_FORD_SCENARIO_ID;
const isMarshBasinArena = query.get('arena') === MARSH_BASIN_SCENARIO_ID;
const isAbandonedVillageArena = query.get('arena') === ABANDONED_VILLAGE_SCENARIO_ID;
const isOldCemeteryArena = query.get('arena') === OLD_CEMETERY_SCENARIO_ID;
const isInhabitedVillageArena = query.get('arena') === INHABITED_VILLAGE_SCENARIO_ID;
const isBarricadeTrial = query.get('arena') === 'barricade-trial';
const isTerrainTrafficArena = query.get('arena') === 'terrain-traffic';
const isShallowCrossingArena = query.get('arena') === 'shallow-crossing';
const isShiftingCrossingArena = query.get('arena') === 'shifting-crossing';
const isShiftingTrafficArena = query.get('arena') === 'shifting-traffic';
const isReturnCrossingArena = query.get('arena') === 'return-crossing';
const isTimberFordArena = query.get('arena') === 'timber-ford';
const shiftingTrafficModes = ['tail', 'convoy', 'opposing-first'] as const;
const shiftingTrafficMode =
  shiftingTrafficModes.find((mode) => mode === query.get('traffic-policy')) ?? 'tail';
const shiftingTrafficLabels = {
  tail: 'Tail clearance',
  convoy: 'Same-direction follower first',
  'opposing-first': 'Opposing line first',
} as const;
const isShiftingConvoyDrill = isShiftingTrafficArena && shiftingTrafficMode !== 'tail';
const isBendingFordArena =
  isShiftingCrossingArena || isShiftingTrafficArena || isReturnCrossingArena || isTimberFordArena;
const isCrossingArena = isShallowCrossingArena || isBendingFordArena;
const crossingTitle = isTimberFordArena
  ? 'Timber Ford'
  : isReturnCrossingArena
    ? 'Return Crossing'
    : isShiftingTrafficArena
      ? 'Shifting Traffic'
      : isShiftingCrossingArena
        ? 'Shifting Crossing'
        : 'Shallow Crossing';
const shiftingOrderLabels: Record<string, string> = {
  'reed-north-line': 'Prepare north line',
  'reed-south-line': 'Prepare south line',
  'reed-south-followers': 'Prepare south followers',
  'reed-west-return': 'Prepare west line',
  'reed-east-return': 'Prepare east line',
  ...Object.fromEntries(
    OPENING_PASSAGE_ORDERS.map(({ groupId, label }) => [groupId, `Prepare ${label}`]),
  ),
};
const isWeatherArena = query.get('arena') === 'weather';
const isWeatherFordArena = query.get('arena') === 'weather-ford';
const isWinterMeadowArena = query.get('arena') === 'winter-meadow';
const isRaisedDeckGroupsArena = query.get('arena') === 'raised-deck-groups';
const isRaisedDeckStairArena = query.get('arena') === 'raised-deck-stair-exchange';
const isRaisedDeckRampArena = query.get('arena') === 'raised-deck-ramp';
const isRaisedBridgeCompanyArena = query.get('arena') === RAISED_BRIDGE_COMPANY_SCENARIO_ID;
const isRaisedBridgeRankWaypointsArena =
  query.get('arena') === RAISED_BRIDGE_RANK_WAYPOINTS_SCENARIO_ID;
const isRaisedBridgeRankArena =
  query.get('arena') === RAISED_BRIDGE_RANK_SCENARIO_ID || isRaisedBridgeRankWaypointsArena;
const isRaisedBridgeArena =
  query.get('arena') === RAISED_BRIDGE_SCENARIO_ID ||
  isRaisedBridgeCompanyArena ||
  isRaisedBridgeRankArena;
const bridgeBriefing = isBridgeFordArena
  ? 'Select the line and click the near and far ends of the timber causeway or the shallow ford to place Move waypoints. Then click the far bank.'
  : isRaisedBridgeRankWaypointsArena
    ? 'Queue stops on the banks. The six-warrior rank settles into formation at each stop before continuing.'
    : isRaisedBridgeRankArena
      ? 'Select the six-warrior rank and click the far bank. They cross the ramps in single file and reform on arrival.'
      : isRaisedBridgeCompanyArena
        ? 'Select the rank and click the far bank. Move takes both ramps and reforms the line on arrival.'
        : isRaisedBridgeArena
          ? 'Select the walker and click the deck. Once the walker reaches it, click the far bank to descend the opposite ramp. From the starting bank, clicking ground on the far bank takes the ford.'
          : undefined;
const useRaisedDeckRamp = query.get('connection') !== 'stair';
const isTowerCompaniesArena = query.get('arena') === 'watchtower-companies';
const isKnightsTowerArena = query.get('arena') === KNIGHTS_TOWER_SCENARIO_ID;
const isTowerArena =
  query.get('arena') === 'watchtower' || isTowerCompaniesArena || isKnightsTowerArena;
const isRockShelterArena = query.get('arena') === 'split-rock-shelter';
const isRaisedDeckCombatArena =
  isTowerArena || isRockShelterArena || query.get('arena') === 'raised-deck-combat';
const raisedDeckCombatLayout =
  RAISED_DECK_COMBAT_LAYOUTS.find((layout) => layout === query.get('overlap-layout')) ?? 'deck';
const isRaisedDeckArena =
  query.get('arena') === 'raised-deck' ||
  isRaisedBridgeArena ||
  isRaisedDeckGroupsArena ||
  isRaisedDeckStairArena ||
  isRaisedDeckRampArena ||
  isRaisedDeckCombatArena;
const isClearanceTrial = query.get('arena') === 'clearance-trial';
const isFormationContactArena = query.get('arena') === 'formation-contact';
const isTurningYard = query.get('arena') === 'turning-yard';
const isEngagementStanceArena = query.get('arena') === 'engagement-stance';
const isLocalGuardArena = query.get('arena') === 'guard-trial';
const isActiveDefenseArena = query.get('arena') === 'active-defense';
const isEvasionArena = query.get('arena') === 'evasion-trial';
const isInfantryChargeArena = query.get('arena') === 'infantry-charge';
const isWeaponLossArena = query.get('arena') === 'weapon-loss';
const isWoundTimingArena = query.get('arena') === 'wound-timing';
const isFreshLegWoundArena = query.get('arena') === FRESH_LEG_WOUND_SCENARIO_ID;
const isWoundInterruptionArena = query.get('arena') === WOUND_INTERRUPTION_SCENARIO_ID;
const isWoundResponseArena = query.get('arena') === WOUND_RESPONSE_SCENARIO_ID;
const isWoundMoraleArena = query.get('arena') === WOUND_MORALE_SCENARIO_ID;
const isBowWoundInterruptionArena = query.get('arena') === BOW_WOUND_INTERRUPTION_SCENARIO_ID;
const isCriticalImpactArena = query.get('arena') === CRITICAL_IMPACT_SCENARIO_ID;
const isShieldGripArena = query.get('arena') === SHIELD_GRIP_SCENARIO_ID;
const isShieldDropArena = query.get('arena') === SHIELD_DROP_SCENARIO_ID;
const isShieldPickupArena = query.get('arena') === SHIELD_PICKUP_SCENARIO_ID;
const isShieldComparisonArena = isShieldGripArena || isShieldDropArena;
const isWeaponPickupArena = query.get('arena') === 'weapon-pickup';
const isLastArrowArena = query.get('arena') === 'last-arrow';
const sidearmLoadout = query.get('sidearm') === 'sword' ? 'sword' : 'knife';
const sidearmLabels = { knife: 'Belt knife', sword: 'Sword control' } as const;
const isVolleyYardArena = query.get('arena') === 'volley-yard';
const isMeleeCadenceArena = query.get('arena') === 'melee-cadence';
const meleeCadence = query.get('cadence') === 'fixed' ? 'fixed' : 'varied';
const isWeatherPresentation = isWeatherArena || isWeatherFordArena;
const isFireArena = query.get('arena') === 'fire';
const isStructuresArena = query.get('arena') === 'structures';
const isFireLightingArena = query.get('arena') === 'fire-lighting';
const isCustomArena = query.get('arena') === 'custom';
const isFreeAnimalsArena = query.get('arena') === 'free-animals';
const isDromedaryArena = query.get('arena') === 'dromedary';
const isPackDeliveryArena = query.get('arena') === 'water-delivery';
const isMountedHorsesArena = query.get('arena') === 'mounted-horses';
const isMountedChargeArena = query.get('arena') === 'mounted-charge';
const isMountedFordArena = query.get('arena') === 'mounted-ford';
const isMountedPassageArena = query.get('arena') === 'mounted-passage';
const isDraftTransportArena = query.get('arena') === 'draft-transport';
const isPassengerFerryArena = query.get('arena') === 'ferry';
const isFerryCargoArena = query.get('arena') === 'ferry-cargo';
const isRiverbankPortArena = query.get('arena') === RIVERBANK_PORT_SCENARIO_ID;
const hasCargoLandingVariant = isFerryCargoArena || isRiverbankPortArena;
const isFerryRouteArena = query.get('arena') === 'ferry-route';
const isFerryFireArena = query.get('arena') === 'ferry-fire';
const isFerryRescueArena = query.get('arena') === 'ferry-rescue';
const isFerryContestedArena = query.get('arena') === 'ferry-contested';
const isFerryRescuePresentation = isFerryRescueArena || isFerryContestedArena;
const isFerryCargoPresentation =
  hasCargoLandingVariant ||
  isFerryRouteArena ||
  isFerryFireArena ||
  isFerryRescueArena ||
  isFerryContestedArena;
const isFerryArena = isPassengerFerryArena || isFerryCargoPresentation;
const isWarDogsArena = query.get('arena') === 'war-dogs';
const isFrankishArchersArena = query.get('arena') === 'frankish-archers';
const isFrankishEstateArena = query.get('arena') === 'frankish-estate' || isFrankishArchersArena;
const frankishDoctrine = query.get('doctrine') === 'shared' ? 'shared' : 'bow-support';
const isListeningYardArena = query.get('arena') === 'listening-yard';
const isVoiceYardArena = query.get('arena') === 'voice-yard';
const isMessengerGateArena = query.get('arena') === 'messenger-gate';
const isMessengerPursuitArena = query.get('arena') === 'messenger-pursuit';
const isMessengerLifecycleArena = query.get('arena') === 'messenger-lifecycle';
const isMessengerRegroupArena = query.get('arena') === 'messenger-regroup';
const isMessengerSuccessionArena = query.get('arena') === 'messenger-succession';
const hasMessengerRegroup = isMessengerRegroupArena || isMessengerSuccessionArena;
const hasMessengerReturn = isMessengerLifecycleArena || hasMessengerRegroup;
const isMessengerArena = isMessengerGateArena || isMessengerPursuitArena || hasMessengerReturn;
const messengerArenaTitle = isMessengerPursuitArena
  ? 'Messenger Pursuit'
  : isMessengerLifecycleArena
    ? 'Messenger Return'
    : isMessengerRegroupArena
      ? 'Messenger Regroup'
      : isMessengerSuccessionArena
        ? 'Messenger Succession'
        : 'Messenger Gate';
const messengerOpeningDestination = isMessengerPursuitArena
  ? COURIER_PURSUIT_MARCH_DESTINATION
  : COURIER_DRILL_DESTINATION;
const showsMountedControls =
  isMountedHorsesArena || isMountedChargeArena || isMountedFordArena || isCombinedSkirmishArena;
const combinedSkirmishSize =
  query.get('size') === '200' ? 200 : query.get('size') === '80' ? 80 : 24;
const combinedBowCommitment = isCombinedSkirmishArena && query.get('bow-commitment') === '1';
const combinedSeedArgument = query.get('seed');
const combinedSeed =
  isCombinedSkirmishArena &&
  combinedSeedArgument !== null &&
  /^\d{1,10}$/.test(combinedSeedArgument) &&
  Number(combinedSeedArgument) <= 0xffff_ffff
    ? Number(combinedSeedArgument)
    : undefined;
const animalDrill: FreeAnimalDrill = query.get('animal-drill') === 'hazard' ? 'hazard' : 'yard';
const dromedaryLayout: DromedaryLayout =
  query.get('dromedary-layout') === 'wide' ? 'wide' : 'narrow';
const packDeliveryLayout: PackDeliveryLayout =
  PACK_DELIVERY_LAYOUTS.find((layout) => layout === query.get('water-delivery-layout')) ?? 'narrow';
const listeningYardLayout: ListeningYardLayout =
  query.get('listening-layout') === 'rain' ? 'rain' : 'quiet';
const listeningYardClashes = query.get('listening-source') === 'clashes';
const terrainGateLayout: TerrainGateLayout =
  TERRAIN_GATE_LAYOUTS.find((layout) => layout === query.get('crossing-layout')) ?? 'narrow';
const terrainGateLayoutLabels: Record<TerrainGateLayout, string> = {
  narrow: 'Narrow ford',
  wide: 'Wide shallows',
  single: 'Single lane',
};
const terrainGateOpeningOrders = isTimberFordArena
  ? OPENING_PASSAGE_ORDERS
  : isReturnCrossingArena
    ? RETURN_CROSSING_ORDERS
    : isShiftingTrafficArena
      ? shiftingTrafficOrders(shiftingTrafficMode)
      : isShiftingCrossingArena
        ? shiftingCrossingOrders()
        : terrainGateOrders();
const voiceYardLayout: VoiceYardLayout =
  VOICE_YARD_LAYOUTS.find((layout) => layout === query.get('voice-layout')) ?? 'clear';
const courierYardLayout: CourierYardLayout =
  COURIER_YARD_LAYOUTS.find((layout) => layout === query.get('courier-layout')) ?? 'clear';
const courierCpuLayout =
  COURIER_CPU_LAYOUTS.find((layout) => layout === query.get('cpu-layout')) ?? 'clear';
const courierCpuLayoutLabels: Record<CourierCpuLayout, string> = {
  clear: 'Clear call',
  rain: 'Heavy rain',
  screen: 'Screened receiver',
};
const messengerArenaSubtitle = isMessengerPursuitArena
  ? 'Marching recipient'
  : isMessengerLifecycleArena
    ? 'Recall and reassignment'
    : isMessengerRegroupArena
      ? 'Two-stop orders'
      : isMessengerSuccessionArena
        ? 'Field command'
        : courierYardLayout === 'guarded'
          ? 'Guarded passage'
          : 'Clear passage';
const mountedChargeLayout =
  MOUNTED_CHARGE_LAYOUTS.find((layout) => layout === query.get('charge-layout')) ?? 'open';
const mountedChargeLoad =
  MOUNTED_CHARGE_LOADS.find((load) => load === query.get('charge-load')) ?? 'standard';
const mountedChargeTarget = mountedChargeDestination(mountedChargeLayout);
const mountedChargeLayoutLabels: Record<MountedChargeLayout, string> = {
  open: 'Long run-up',
  short: 'Short run-up',
  shield: 'Frontal shield',
  blocked: 'Blocked lane',
};
const mountedChargeLoadLabels: Record<MountedChargeLoad, string> = {
  standard: 'Standard rider',
  ballast: 'Extra load',
  strained: 'Arm injury and fatigue',
};
const mountedLayout: MountedLayout =
  query.get('mounted-layout') === 'barricaded' ? 'barricaded' : 'open';
const mountedFordCurrent: MountedFordCurrentPreset =
  MOUNTED_FORD_CURRENT_PRESETS.find((preset) => preset === query.get('current')) ?? 'still';
const draftProfile: VehicleProfileId =
  query.get('draft-profile') === 'carriage-v1' ? 'carriage-v1' : 'cart-v1';
const draftLoaded = query.get('draft-load') !== 'empty';
const draftLayout: DraftLayout =
  DRAFT_LAYOUTS.find((layout) => layout === query.get('draft-layout')) ?? 'lane';
const ferryLayout: FerryLayout =
  FERRY_LAYOUTS.find((layout) => layout === query.get('ferry-layout')) ?? 'clear';
const ferryRescueLayout: FerryRescueLayout =
  FERRY_RESCUE_LAYOUTS.find((layout) => layout === query.get('ferry-rescue-layout')) ?? 'disabled';
const ferryContestedLayout: FerryContestedLayout =
  FERRY_CONTESTED_LAYOUTS.find((layout) => layout === query.get('ferry-contested-layout')) ??
  'disabled';
const warDogLayout: WarDogLayout = query.get('war-dog-layout') === 'screened' ? 'screened' : 'open';
const requestedWeather = query.get('weather');
const weatherPreset: WeatherPreset = WEATHER_PRESETS.includes(requestedWeather as WeatherPreset)
  ? (requestedWeather as WeatherPreset)
  : 'front';
const winterLayout: WinterLayout =
  WINTER_LAYOUTS.find((layout) => layout === query.get('winter-layout')) ?? 'dry';
const clearanceLayout: ClearanceTrialLayout =
  CLEARANCE_TRIAL_LAYOUTS.find((layout) => layout === query.get('clearance-layout')) ?? 'posts';
const CLEARANCE_LABELS: Readonly<Record<ClearanceTrialLayout, string>> = {
  open: 'Open ground',
  posts: 'Side posts',
  gap: 'Axe lane open',
};
const formationContactLayout =
  FORMATION_CONTACT_LAYOUTS.find((layout) => layout === query.get('contact-layout')) ?? 'open';
const formationContactFootwork = query.get('footwork') !== 'fixed';
const formationContactLabels: Record<FormationContactLayout, string> = {
  open: 'Open frontage',
  posts: 'Constrained frontage',
  dense: '100 versus 100',
  relief: 'Wounded flank',
  'relief-blocked': 'Wounded flank with blocked relief',
};
const engagementStanceLayout =
  ENGAGEMENT_STANCE_LAYOUTS.find((layout) => layout === query.get('defense-layout')) ?? 'front';
const engagementLayoutLabels: Record<EngagementStanceLayout, string> = {
  front: 'Frontal attack',
  idle: 'Idle opponent',
  rear: 'Unseen rear attack',
  screen: 'Screened opponent',
  depleted: 'Out of arrows',
  bow: 'Bow range',
};
const infantryChargeLayout =
  INFANTRY_CHARGE_LAYOUTS.find((layout) => layout === query.get('charge-layout')) ?? 'rested';
const infantryChargeLabels: Record<InfantryChargeLayout, string> = {
  'walk-in': 'Walk-in',
  rested: 'Rested charge',
  fatigued: 'Fatigued charge',
  blocked: 'Occupied lane',
  interrupted: 'Interrupted approach',
  prepared: 'Prepared shield',
  mud: 'Muddy lane',
  screen: 'Low screen',
};
const playableVolleyLayouts = VOLLEY_YARD_LAYOUTS.filter((layout) => layout !== 'loss');
const volleyYardLayout =
  playableVolleyLayouts.find((layout) => layout === query.get('volley-layout')) ?? 'equal';
const volleyYardLabels: Record<Exclude<VolleyYardLayout, 'loss'>, string> = {
  equal: 'Comparable shots',
  'one-clear': 'One clear lane',
  'split-cover': 'Split cover',
  closer: 'One closer target',
  cpu: 'Hill archers',
};
const guardLayout =
  LOCAL_GUARD_LAYOUTS.find((layout) => layout === query.get('guard-layout')) ?? 'side-lone';
const guardLayoutLabels: Record<LocalGuardLayout, string> = {
  'front-lone': 'Front, lone defender',
  'side-lone': 'Side, lone defender',
  'rear-lone': 'Rear, lone defender',
  'front-line': 'Front, shield line',
  'side-line': 'Side, shield line',
  'rear-line': 'Rear, shield line',
  'rear-warning': 'Rear, ally warning',
};
const guardWarriors = new Map([
  [LOCAL_GUARD_DEFENDER_ID, 'Defender'],
  [LOCAL_GUARD_LEFT_ID, 'Left ally'],
  [LOCAL_GUARD_RIGHT_ID, 'Right ally'],
]);
const evasionLayout =
  EVASION_LAYOUTS.find((layout) => layout === query.get('evasion-ground')) ?? 'open';
const evasionLoadout =
  EVASION_LOADOUTS.find((loadout) => loadout === query.get('evasion-load')) ?? 'light';
const evasionHold = query.get('evasion-hold') === '1';
const evasionLayoutLabels: Record<EvasionLayout, string> = {
  open: 'Level grass',
  poor: 'Sloping mud',
  obstructed: 'Close posts',
  flank: 'Occupied flank',
};
const evasionLoadoutLabels: Record<EvasionLoadout, string> = {
  light: 'Light',
  loaded: 'Armor load',
  tired: 'Fatigued',
  wounded: 'Leg wound',
};
const engagementStanceLabels = {
  'attack-on-sight': 'Attack on sight',
  'attack-when-engaged': 'Attack when engaged',
  'remain-passive': 'Remain passive',
} as const;
const engagementModeLabels = {
  'engage-at-will': 'Engage at will',
  'engage-when-attacked': 'Engage when attacked',
  'preserve-formation': 'Preserve formation',
} satisfies Record<EngagementMode, string>;
const engagementModeOptions = Object.keys(engagementModeLabels) as EngagementMode[];
const combatFormationPolicies: readonly CombatFormationPolicy[] = [
  'preserve-formation',
  'engage-at-will',
];
const combatFormationLabels = {
  'preserve-formation': 'Preserve formation',
  'engage-at-will': 'Engage at will',
} as const;
const activeDefenseLayout =
  ACTIVE_DEFENSE_LAYOUTS.find((layout) => layout === query.get('defense-side')) ?? 'shield';
const activeDefenseEnabled = query.get('defense') !== 'fixed';
const activeDefenseLabels: Record<ActiveDefenseLayout, string> = {
  shield: 'Shield-side attack',
  weapon: 'Weapon-side attack',
  'hurt-shield': 'Impaired shield arm',
  'hurt-weapon': 'Impaired weapon arm',
  crowded: 'Side post',
};
const weaponLossLayout =
  WEAPON_LOSS_LAYOUTS.find((layout) => layout === query.get('weapon-layout')) ?? 'spare';
const woundTiming = WOUND_TIMINGS.find((timing) => timing === query.get('timing')) ?? 'immediate';
const woundTimingLabels = {
  immediate: 'Heavier earlier bruise',
  delayed: 'Lighter earlier bruise',
};
const freshLegWoundMode =
  FRESH_LEG_WOUND_MODES.find((mode) => mode === query.get('leg')) ?? 'injured';
const freshLegWoundLabels = { injured: 'Flank cut', blocked: 'Shield block' };
const woundInterruptionMode =
  WOUND_INTERRUPTION_MODES.find((mode) => mode === query.get('interruption')) ?? 'interrupted';
const woundInterruptionLabels = {
  interrupted: 'Flank cut with interruption',
  legacy: 'Flank cut under the previous rule',
  blocked: 'Shield block',
};
const woundResponseMode =
  WOUND_RESPONSE_MODES.find((mode) => mode === query.get('wound-response')) ?? 'response';
const woundMoraleMode =
  WOUND_MORALE_MODES.find((mode) => mode === query.get('wound-morale')) ?? 'rout';
const woundMoraleLabels = {
  rout: 'Low morale, flank cut',
  steady: 'Steady morale, flank cut',
  blocked: 'Low morale, shield block',
};
const bowWoundInterruptionMode =
  BOW_WOUND_INTERRUPTION_MODES.find((mode) => mode === query.get('bow-wound')) ?? 'interrupted';
const bowWoundInterruptionLabels = {
  interrupted: 'Left arm, interruption',
  control: 'Right arm bruise',
  legacy: 'Left arm, previous rule',
  'same-tick': 'Release on the hit tick',
  'in-flight': 'Arrow in flight before the hit',
};
const criticalImpactMode =
  CRITICAL_IMPACT_MODES.find((mode) => mode === query.get('critical')) ?? 'fatal';
const trialPlaybackStops = new Map<string, readonly number[]>([
  [BOW_WOUND_INTERRUPTION_SCENARIO_ID, BOW_WOUND_INTERRUPTION_CHECKPOINTS],
  [WOUND_INTERRUPTION_SCENARIO_ID, WOUND_INTERRUPTION_CHECKPOINTS],
  [WOUND_RESPONSE_SCENARIO_ID, WOUND_RESPONSE_CHECKPOINTS],
  [WOUND_MORALE_SCENARIO_ID, WOUND_MORALE_CHECKPOINTS],
  [FRESH_LEG_WOUND_SCENARIO_ID, [FRESH_LEG_WOUND_OPENING_TICK]],
  [CRITICAL_IMPACT_SCENARIO_ID, [CRITICAL_IMPACT_OPENING_TICK]],
  [SHIELD_PICKUP_SCENARIO_ID, SHIELD_PICKUP_CHECKPOINTS],
]);
const trialPauseTicks =
  isListeningYardArena && listeningYardClashes
    ? [11, 89]
    : (trialPlaybackStops.get(query.get('arena') ?? '') ?? []);
const shieldGripMode = SHIELD_GRIP_MODES.find((mode) => mode === query.get('grip')) ?? 'injured';
const shieldDropMode = SHIELD_DROP_MODES.find((mode) => mode === query.get('grip')) ?? 'injured';
const shieldPickupLayout =
  SHIELD_PICKUP_LAYOUTS.find((layout) => layout === query.get('shield-pickup')) ?? 'friendly';
const shieldPickupLabels = {
  friendly: 'Clear reach',
  blocked: 'Obstructed reach',
  'weak-grip': 'Wounded shield arm',
};
const shieldDropLabels = {
  injured: 'Injured arm on the flank',
  centered: 'Injured arm behind the shield',
  healthy: 'Uninjured arm on the flank',
  legacy: 'Injured flank under the previous rule',
};
const shieldGripLabels = {
  healthy: 'Uninjured shield arm',
  injured: 'Injured shield arm',
  legacy: 'Injured arm under the previous rule',
};
const weaponLossLabels: Record<WeaponLossLayout, string> = {
  spare: 'Release with a spare',
  empty: 'Release the only weapon',
  grip: 'Impaired grip',
  post: 'Restricted clearance',
};
const requestedFire = query.get('fire');
const firePreset: FirePreset = FIRE_PRESETS.includes(requestedFire as FirePreset)
  ? (requestedFire as FirePreset)
  : 'dry';
const fireLightingPreset =
  FIRE_LIGHTING_PRESETS.find((preset) => preset === query.get('light')) ?? 'day';
const fireLightingLabels: Record<FireLightingPreset, string> = {
  day: 'Daylight',
  dusk: 'Dusk',
  night: 'Moonlight',
};
const requestedStructures = query.get('structures');
const structurePreset: StructurePreset = STRUCTURE_PRESETS.includes(
  requestedStructures as StructurePreset,
)
  ? (requestedStructures as StructurePreset)
  : 'dry';
const requestedRidgeFenceLine = query.get('line');
const ridgeFenceLinePreset: RidgeFenceLinePreset = RIDGE_FENCE_LINE_PRESETS.includes(
  requestedRidgeFenceLine as RidgeFenceLinePreset,
)
  ? (requestedRidgeFenceLine as RidgeFenceLinePreset)
  : 'intact';
const requestedFlankingApproach = query.get('approach');
const flankingApproach: FlankingApproach = FLANKING_APPROACHES.includes(
  requestedFlankingApproach as FlankingApproach,
)
  ? (requestedFlankingApproach as FlankingApproach)
  : 'open';
const requestedCoverRouteArchers = query.get('archers');
const coverRouteArchers: CoverRouteArcherState = COVER_ROUTE_ARCHER_STATES.includes(
  requestedCoverRouteArchers as CoverRouteArcherState,
)
  ? (requestedCoverRouteArchers as CoverRouteArcherState)
  : 'visible';
const barricadeLayout =
  BARRICADE_LAYOUTS.find((layout) => layout === query.get('layout')) ?? 'barricaded';
const barricadeLayoutLabels = {
  open: 'Open ground',
  barricaded: 'Timber barricade',
} as const;
const hasTerrain =
  isFordArena ||
  isTerrainSightArena ||
  isRidgeFenceArena ||
  isWoodedGorgeArena ||
  isTerrainTrafficArena ||
  isCrossingArena ||
  isWeatherArena ||
  isWeatherFordArena ||
  isWinterMeadowArena ||
  isRaisedDeckArena ||
  isClearanceTrial ||
  isFormationContactArena ||
  isTurningYard ||
  isEngagementStanceArena ||
  isLocalGuardArena ||
  isActiveDefenseArena ||
  isEvasionArena ||
  isInfantryChargeArena ||
  isWeaponLossArena ||
  isWoundTimingArena ||
  isFreshLegWoundArena ||
  isWoundInterruptionArena ||
  isWoundResponseArena ||
  isWoundMoraleArena ||
  isBowWoundInterruptionArena ||
  isCriticalImpactArena ||
  isShieldComparisonArena ||
  isShieldPickupArena ||
  isWeaponPickupArena ||
  isLastArrowArena ||
  isVolleyYardArena ||
  isMeleeCadenceArena ||
  isFireArena ||
  isStructuresArena ||
  isFireLightingArena ||
  isFlankingTrial ||
  isCoverRouteTrial ||
  isCliffHamletArena ||
  isCliffHamletHillsideArena ||
  isHamletYardArena ||
  isCrossroadsInnArena ||
  isBridgeFordArena ||
  isMarshBasinArena ||
  isAbandonedVillageArena ||
  isOldCemeteryArena ||
  isInhabitedVillageArena ||
  isBarricadeTrial ||
  isFreeAnimalsArena ||
  isDromedaryArena ||
  isPackDeliveryArena ||
  isMountedHorsesArena ||
  isMountedChargeArena ||
  isMountedFordArena ||
  isMountedPassageArena ||
  isDraftTransportArena ||
  isFerryArena ||
  isWarDogsArena ||
  isCombinedSkirmishArena ||
  isFrankishEstateArena ||
  isListeningYardArena ||
  isVoiceYardArena ||
  isMessengerArena ||
  isMessengerCpuArena ||
  isCustomArena;
const supportsPerception = isPerceptionDrill || isPerceptionSkirmish || hasTerrain;
const supportsRanged =
  isRangedDrill ||
  isRangedSkirmish ||
  isRaisedDeckCombatArena ||
  (isRaisedBridgeArena && !isRaisedBridgeCompanyArena && !isRaisedBridgeRankArena) ||
  (supportsPerception && !isRaisedDeckArena);
const skirmishSize = query.get('size') === '40' ? 40 : 12;
const isSpearmanArtPreview =
  query.get('warriorArt') === 'spearman' &&
  (isShieldwallArena ||
    (isSkirmishArena && skirmishSize === 12 && !isSpectatorMode && !hasCampaignQuery));
const supportsMorale =
  isTowerCompaniesArena ||
  isMoraleArena ||
  isSkirmishArena ||
  (supportsRanged && !isRaisedDeckCombatArena);
const supportsShieldwall = isShieldwallArena || (supportsMorale && !isTowerCompaniesArena);
const isCombatArena = isDuelArena || supportsShieldwall || isRaisedDeckCombatArena;
const contactPolicy = query.get('vision') === 'hidden' ? 'hidden' : 'all-visible-sandbox';
const commandArenas = [
  'chokepoint',
  'traffic',
  'duel',
  'shieldwall',
  'morale',
  'skirmish',
  'ranged',
  'ranged-skirmish',
  'perception',
  'perception-skirmish',
  'ford',
  'terrain-sight',
  'ridge-fence',
  'wooded-gorge',
  'flanking-trial',
  'cover-route',
  'cliff-hamlet',
  CLIFF_HAMLET_HILLSIDE_SCENARIO_ID,
  HAMLET_YARD_SCENARIO_ID,
  CROSSROADS_INN_SCENARIO_ID,
  BRIDGE_FORD_SCENARIO_ID,
  MARSH_BASIN_SCENARIO_ID,
  ABANDONED_VILLAGE_SCENARIO_ID,
  OLD_CEMETERY_SCENARIO_ID,
  INHABITED_VILLAGE_SCENARIO_ID,
  'barricade-trial',
  'terrain-traffic',
  'shallow-crossing',
  'shifting-crossing',
  'return-crossing',
  'timber-ford',
  'shifting-traffic',
  'weather',
  'weather-ford',
  'winter-meadow',
  'raised-deck',
  RAISED_BRIDGE_SCENARIO_ID,
  RAISED_BRIDGE_COMPANY_SCENARIO_ID,
  RAISED_BRIDGE_RANK_SCENARIO_ID,
  RAISED_BRIDGE_RANK_WAYPOINTS_SCENARIO_ID,
  'raised-deck-groups',
  'raised-deck-stair-exchange',
  'raised-deck-ramp',
  'raised-deck-combat',
  'watchtower',
  'split-rock-shelter',
  'watchtower-companies',
  KNIGHTS_TOWER_SCENARIO_ID,
  'clearance-trial',
  'formation-contact',
  'turning-yard',
  'engagement-stance',
  'guard-trial',
  'active-defense',
  'evasion-trial',
  'infantry-charge',
  'weapon-loss',
  'wound-timing',
  FRESH_LEG_WOUND_SCENARIO_ID,
  WOUND_INTERRUPTION_SCENARIO_ID,
  WOUND_RESPONSE_SCENARIO_ID,
  WOUND_MORALE_SCENARIO_ID,
  BOW_WOUND_INTERRUPTION_SCENARIO_ID,
  CRITICAL_IMPACT_SCENARIO_ID,
  SHIELD_GRIP_SCENARIO_ID,
  SHIELD_DROP_SCENARIO_ID,
  SHIELD_PICKUP_SCENARIO_ID,
  'weapon-pickup',
  'last-arrow',
  'volley-yard',
  'melee-cadence',
  'fire',
  'structures',
  'fire-lighting',
  'custom',
  'free-animals',
  'dromedary',
  'water-delivery',
  'mounted-horses',
  'mounted-charge',
  'mounted-ford',
  'mounted-passage',
  'draft-transport',
  'ferry',
  'ferry-cargo',
  RIVERBANK_PORT_SCENARIO_ID,
  'ferry-route',
  'ferry-fire',
  'ferry-rescue',
  'ferry-contested',
  'war-dogs',
  'combined-skirmish',
  'frankish-estate',
  'frankish-archers',
  'listening-yard',
  'voice-yard',
  'messenger-gate',
  'messenger-pursuit',
  'messenger-lifecycle',
  'messenger-regroup',
  'messenger-succession',
  'messenger-cpu',
] as const;
type CommandArena = (typeof commandArenas)[number];
const currentArena = commandArenas.find((arena) => arena === query.get('arena'));

function scenario(
  title: string,
  arena: CommandArena,
  active: boolean,
  restart = `Restart ${title}`,
) {
  const href = commandArenaHref(arena);
  return {
    title,
    href:
      active && arena === 'shieldwall' && isSpearmanArtPreview
        ? `${href}&warriorArt=spearman`
        : href,
    restart: active ? restart : undefined,
  };
}

function commandArenaHref(
  arena?: CommandArena,
  size: 12 | 40 = 12,
  selectedWeather: WeatherPreset = weatherPreset,
  selectedFire: FirePreset = firePreset,
  selectedStructures: StructurePreset = structurePreset,
  selectedRidgeFenceLine: RidgeFenceLinePreset = ridgeFenceLinePreset,
  selectedFlankingApproach: FlankingApproach = flankingApproach,
): string {
  const params = new URLSearchParams({ mode: 'command' });
  if (arena) params.set('arena', arena);
  if (arena === 'skirmish' && size === 40) params.set('size', '40');
  if (
    (arena === 'skirmish' || arena === 'ranged-skirmish' || arena === 'combined-skirmish') &&
    isSpectatorMode
  )
    params.set('spectate', '1');
  if (arena === 'weather' || arena === 'weather-ford') params.set('weather', selectedWeather);
  if (arena === 'winter-meadow' && winterLayout !== 'dry')
    params.set('winter-layout', winterLayout);
  if (arena === 'clearance-trial' && clearanceLayout !== 'posts')
    params.set('clearance-layout', clearanceLayout);
  if (arena === 'formation-contact') {
    if (formationContactLayout !== 'open') params.set('contact-layout', formationContactLayout);
    if (!formationContactFootwork) params.set('footwork', 'fixed');
  }
  if (arena === 'evasion-trial') {
    params.set('evasion-ground', evasionLayout);
    params.set('evasion-load', evasionLoadout);
    if (evasionHold) params.set('evasion-hold', '1');
  }
  if (arena === 'infantry-charge' && infantryChargeLayout !== 'rested')
    params.set('charge-layout', infantryChargeLayout);
  if (arena === 'volley-yard' && volleyYardLayout !== 'equal')
    params.set('volley-layout', volleyYardLayout);
  if (arena === 'guard-trial' && guardLayout !== 'side-lone')
    params.set('guard-layout', guardLayout);
  if (arena === 'last-arrow' && sidearmLoadout === 'sword') params.set('sidearm', sidearmLoadout);
  if (arena === 'weapon-loss' && weaponLossLayout !== 'spare')
    params.set('weapon-layout', weaponLossLayout);
  if (arena === 'wound-timing' && woundTiming !== 'immediate') params.set('timing', woundTiming);
  if (arena === FRESH_LEG_WOUND_SCENARIO_ID && freshLegWoundMode !== 'injured')
    params.set('leg', freshLegWoundMode);
  if (arena === WOUND_INTERRUPTION_SCENARIO_ID && woundInterruptionMode !== 'interrupted')
    params.set('interruption', woundInterruptionMode);
  if (arena === WOUND_RESPONSE_SCENARIO_ID && woundResponseMode !== 'response')
    params.set('wound-response', woundResponseMode);
  if (arena === WOUND_MORALE_SCENARIO_ID && woundMoraleMode !== 'rout')
    params.set('wound-morale', woundMoraleMode);
  if (arena === BOW_WOUND_INTERRUPTION_SCENARIO_ID && bowWoundInterruptionMode !== 'interrupted')
    params.set('bow-wound', bowWoundInterruptionMode);
  if (arena === CRITICAL_IMPACT_SCENARIO_ID && criticalImpactMode !== 'fatal')
    params.set('critical', criticalImpactMode);
  if (arena === SHIELD_GRIP_SCENARIO_ID && shieldGripMode !== 'injured')
    params.set('grip', shieldGripMode);
  if (arena === SHIELD_DROP_SCENARIO_ID && shieldDropMode !== 'injured')
    params.set('grip', shieldDropMode);
  if (arena === SHIELD_PICKUP_SCENARIO_ID && shieldPickupLayout !== 'friendly')
    params.set('shield-pickup', shieldPickupLayout);
  if (arena === 'melee-cadence' && meleeCadence === 'fixed') params.set('cadence', meleeCadence);
  if (arena === 'engagement-stance' && engagementStanceLayout !== 'front')
    params.set('defense-layout', engagementStanceLayout);
  if (arena === 'active-defense') {
    if (activeDefenseLayout !== 'shield') params.set('defense-side', activeDefenseLayout);
    if (!activeDefenseEnabled) params.set('defense', 'fixed');
  }
  if (arena === 'fire') params.set('fire', selectedFire);
  if (arena === 'structures') params.set('structures', selectedStructures);
  if (arena === 'fire-lighting' && fireLightingPreset !== 'day')
    params.set('light', fireLightingPreset);
  if (arena === 'ridge-fence') params.set('line', selectedRidgeFenceLine);
  if (arena === 'flanking-trial') params.set('approach', selectedFlankingApproach);
  if (arena === 'cover-route') params.set('archers', coverRouteArchers);
  if (arena === 'frankish-archers' && isFrankishArchersArena && frankishDoctrine === 'shared')
    params.set('doctrine', frankishDoctrine);
  if (arena === 'barricade-trial') params.set('layout', barricadeLayout);
  if (arena === 'shifting-traffic' && shiftingTrafficMode !== 'tail')
    params.set('traffic-policy', shiftingTrafficMode);
  if (arena === 'shallow-crossing' && terrainGateLayout !== 'narrow')
    params.set('crossing-layout', terrainGateLayout);
  if (arena === 'dromedary' && dromedaryLayout === 'wide') params.set('dromedary-layout', 'wide');
  if (arena === 'water-delivery') {
    if (packDeliveryLayout !== 'narrow') params.set('water-delivery-layout', packDeliveryLayout);
    if (query.get(WATER_DELIVERY_HANDLER_QUERY) === 'red')
      params.set(WATER_DELIVERY_HANDLER_QUERY, 'red');
  }
  if (arena === 'mounted-horses') params.set('mounted-layout', mountedLayout);
  if (arena === 'mounted-charge') {
    params.set('charge-layout', mountedChargeLayout);
    params.set('charge-load', mountedChargeLoad);
  }
  if (arena === 'mounted-ford' && mountedFordCurrent !== 'still')
    params.set('current', mountedFordCurrent);
  if (arena === 'draft-transport') {
    params.set('draft-profile', draftProfile);
    params.set('draft-load', draftLoaded ? 'loaded' : 'empty');
    params.set('draft-layout', draftLayout);
  }
  if (
    (arena === 'ferry' ||
      arena === 'ferry-cargo' ||
      arena === 'ferry-fire' ||
      arena === RIVERBANK_PORT_SCENARIO_ID) &&
    ferryLayout !== 'clear'
  )
    params.set('ferry-layout', ferryLayout);
  if (arena === 'ferry-rescue' && ferryRescueLayout !== 'disabled')
    params.set('ferry-rescue-layout', ferryRescueLayout);
  if (arena === 'ferry-contested' && ferryContestedLayout !== 'disabled')
    params.set('ferry-contested-layout', ferryContestedLayout);
  if (arena === 'war-dogs') params.set('war-dog-layout', warDogLayout);
  if (arena === 'combined-skirmish') {
    params.set('size', String(combinedSkirmishSize));
    if (combinedSeed !== undefined) params.set('seed', String(combinedSeed));
    if (combinedBowCommitment) params.set('bow-commitment', '1');
  }
  if (arena === 'listening-yard') {
    if (listeningYardLayout === 'rain') params.set('listening-layout', 'rain');
    if (listeningYardClashes) params.set('listening-source', 'clashes');
  }
  if (arena === 'voice-yard' && voiceYardLayout !== 'clear')
    params.set('voice-layout', voiceYardLayout);
  if (arena === 'messenger-gate' && courierYardLayout !== 'clear')
    params.set('courier-layout', courierYardLayout);
  if (arena === 'messenger-cpu' && courierCpuLayout !== 'clear')
    params.set('cpu-layout', courierCpuLayout);
  for (const name of ['renderer', 'vision']) {
    const value = query.get(name);
    if (value !== null) params.set(name, value);
  }
  return `/?${params.toString()}`;
}

function freeAnimalHref(drill: FreeAnimalDrill): string {
  const params = new URLSearchParams({
    mode: 'command',
    arena: 'free-animals',
  });
  if (drill === 'hazard') params.set('animal-drill', drill);
  for (const name of ['renderer', 'vision']) {
    const value = query.get(name);
    if (value !== null) params.set(name, value);
  }
  return `/?${params.toString()}`;
}

function combinedSkirmishHref(size: 24 | 80 | 200, bowCommitment = combinedBowCommitment): string {
  const params = new URLSearchParams({
    mode: 'command',
    arena: 'combined-skirmish',
    size: String(size),
  });
  if (isSpectatorMode) params.set('spectate', '1');
  if (combinedSeed !== undefined) params.set('seed', String(combinedSeed));
  if (bowCommitment) params.set('bow-commitment', '1');
  for (const name of ['renderer', 'vision']) {
    const value = query.get(name);
    if (value !== null) params.set(name, value);
  }
  return `/?${params.toString()}`;
}

function createCommandScenario() {
  switch (currentArena) {
    case 'raised-deck':
      return createRaisedDeckWaypointsScenario();
    case RAISED_BRIDGE_SCENARIO_ID:
      return createRaisedBridgeScenario();
    case RAISED_BRIDGE_COMPANY_SCENARIO_ID:
      return createRaisedBridgeCompanyWaypointsScenario();
    case RAISED_BRIDGE_RANK_SCENARIO_ID:
      return createRaisedBridgeRankScenario();
    case RAISED_BRIDGE_RANK_WAYPOINTS_SCENARIO_ID:
      return createRaisedBridgeRankWaypointsScenario();
    case 'raised-deck-groups':
      return createRaisedDeckGroupsScenario();
    case 'raised-deck-stair-exchange':
      return createRaisedDeckStairGroupsScenario(true);
    case 'raised-deck-ramp':
      return createRaisedDeckRampScenario(useRaisedDeckRamp);
    case 'raised-deck-combat':
      return createRaisedDeckCombatScenario(raisedDeckCombatLayout);
    case 'watchtower':
      return createTowerScenario();
    case 'split-rock-shelter':
      return createRockShelterScenario();
    case 'watchtower-companies':
      return createTowerCompaniesScenario();
    case KNIGHTS_TOWER_SCENARIO_ID:
      return createKnightsTowerScenario();
    case 'winter-meadow':
      return createWinterScenario(winterLayout);
    case 'clearance-trial':
      return createClearanceTrialScenario(clearanceLayout);
    case 'turning-yard':
      return createReorientationScenario();
    case 'formation-contact':
      return createFormationContactScenario(formationContactLayout, formationContactFootwork);
    case 'engagement-stance':
      return createEngagementStanceScenario(undefined, engagementStanceLayout);
    case 'infantry-charge':
      return createInfantryChargeScenario(infantryChargeLayout);
    case 'volley-yard':
      return createVolleyYardScenario(volleyYardLayout);
    case 'guard-trial':
      return createLocalGuardScenario(guardLayout);
    case 'active-defense':
      return createActiveDefenseScenario(activeDefenseLayout, activeDefenseEnabled);
    case 'evasion-trial':
      return createEvasiveFootworkScenario(evasionLayout, evasionLoadout, evasionHold);
    case 'last-arrow':
      return createSidearmScenario(sidearmLoadout);
    case 'weapon-loss':
      return createWeaponLossScenario(weaponLossLayout);
    case 'wound-timing':
      return createWoundTimingScenario(woundTiming);
    case FRESH_LEG_WOUND_SCENARIO_ID:
      return createFreshLegWoundScenario(freshLegWoundMode);
    case WOUND_INTERRUPTION_SCENARIO_ID:
      return createWoundInterruptionScenario(woundInterruptionMode);
    case WOUND_RESPONSE_SCENARIO_ID:
      return createWoundResponseScenario(woundResponseMode);
    case WOUND_MORALE_SCENARIO_ID:
      return createWoundMoraleScenario(woundMoraleMode);
    case BOW_WOUND_INTERRUPTION_SCENARIO_ID:
      return createBowWoundInterruptionScenario(bowWoundInterruptionMode);
    case CRITICAL_IMPACT_SCENARIO_ID:
      return createCriticalImpactScenario(criticalImpactMode);
    case SHIELD_GRIP_SCENARIO_ID:
      return createShieldGripScenario(shieldGripMode);
    case SHIELD_DROP_SCENARIO_ID:
      return createShieldDropScenario(shieldDropMode);
    case SHIELD_PICKUP_SCENARIO_ID:
      return createShieldPickupScenario(shieldPickupLayout);
    case 'weapon-pickup':
      return createWeaponPickupScenario();
    case 'melee-cadence':
      return createMeleeCadenceScenario(meleeCadence, 8, true);
    case 'shallow-crossing':
      return createTerrainGateScenario(terrainGateLayout);
    case 'timber-ford':
      return createOpeningPassageScenario();
    case 'return-crossing':
      return createReturnCrossingScenario();
    case 'shifting-crossing':
      return createShiftingCrossingScenario();
    case 'shifting-traffic':
      return createShiftingTrafficScenario(shiftingTrafficMode);
    case 'listening-yard':
      return listeningYardClashes
        ? createListeningYardClashScenario(listeningYardLayout)
        : createListeningYardScenario(listeningYardLayout);
    case 'voice-yard':
      return createVoiceYardScenario(voiceYardLayout);
    case 'messenger-gate':
      return createCourierYardScenario(courierYardLayout);
    case 'messenger-pursuit':
      return createCourierPursuitScenario();
    case 'messenger-lifecycle':
      return createCourierLifecycleScenario();
    case 'messenger-regroup':
      return createCourierRegroupScenario();
    case 'messenger-succession':
      return createCourierSuccessionScenario();
    case 'messenger-cpu':
      return createCourierCpuScenario(courierCpuLayout);
    case 'frankish-estate':
      return createFrankishEstateScenario();
    case 'frankish-archers':
      return createFrankishArchersScenario(frankishDoctrine);
    case 'combined-skirmish': {
      const scenario =
        combinedSkirmishSize === 24 && !combinedBowCommitment && !isSpectatorMode
          ? createCombinedEngagementModeScenario({ seed: combinedSeed })
          : createCombinedSkirmishScenario(combinedSkirmishSize, {
              bowCommitment: combinedBowCommitment,
            });
      if (combinedSeed !== undefined) scenario.seed = combinedSeed;
      if (isSpectatorMode && scenario.skirmish) {
        return {
          ...scenario,
          skirmish: { ...scenario.skirmish, aiFactionIds: [...scenario.factionIds] },
        };
      }
      return scenario;
    }
    case 'war-dogs':
      return createWarDogScenario(warDogLayout);
    case 'draft-transport':
      return createDraftScenario(draftProfile, draftLoaded, draftLayout);
    case 'ferry':
      return createFerryScenario(ferryLayout);
    case 'ferry-cargo':
      return createFerryCargoScenario(ferryLayout);
    case RIVERBANK_PORT_SCENARIO_ID:
      return createRiverbankPortScenario(ferryLayout);
    case 'ferry-route':
      return createFerryRouteScenario();
    case 'ferry-fire':
      return createFerryFireScenario(ferryLayout);
    case 'ferry-rescue':
      return createFerryRescueScenario(ferryRescueLayout);
    case 'ferry-contested':
      return createFerryContestedScenario(ferryContestedLayout);
    case 'mounted-horses':
      return createMountedScenario(mountedLayout);
    case 'mounted-charge':
      return createMountedChargeScenario(mountedChargeLayout, mountedChargeLoad);
    case 'mounted-passage':
      return createMountedPassageWaypointsScenario();
    case 'mounted-ford':
      return createMountedFordScenario(mountedFordCurrent);
    case 'free-animals':
      return createFreeAnimalScenario(animalDrill);
    case 'dromedary':
      return createDromedaryScenario(dromedaryLayout);
    case 'water-delivery':
      return createPackDeliveryScenario(packDeliveryLayout);
    case 'barricade-trial':
      return createBarricadeScenario(barricadeLayout);
    case 'cliff-hamlet':
      return createCliffHamletScenario();
    case CLIFF_HAMLET_HILLSIDE_SCENARIO_ID:
      return createCliffHamletHillsideScenario();
    case HAMLET_YARD_SCENARIO_ID:
      return createHamletYardScenario();
    case CROSSROADS_INN_SCENARIO_ID:
      return createCrossroadsInnScenario();
    case BRIDGE_FORD_SCENARIO_ID:
      return createBridgeFordScenario();
    case MARSH_BASIN_SCENARIO_ID:
      return createMarshBasinScenario();
    case ABANDONED_VILLAGE_SCENARIO_ID:
      return createAbandonedVillageScenario();
    case OLD_CEMETERY_SCENARIO_ID:
      return createOldCemeteryScenario();
    case INHABITED_VILLAGE_SCENARIO_ID:
      return createInhabitedVillageScenario();
    case 'cover-route':
      return createCoverRouteScenario(coverRouteArchers);
    case 'flanking-trial':
      return createFlankingScenario(flankingApproach);
    case 'structures':
      return createStructureScenario(structurePreset);
    case 'fire-lighting':
      return createFireLightingScenario(fireLightingPreset);
    case 'fire':
      return createFireScenario(firePreset);
    case 'weather':
      return createWeatherScenario(weatherPreset);
    case 'weather-ford':
      return createWeatherFordScenario(weatherPreset);
    case 'terrain-traffic':
      return createTerrainTrafficScenario();
    case 'wooded-gorge':
      return createWoodedGorgeScenario();
    case 'ridge-fence':
      return createRidgeFenceScenario(ridgeFenceLinePreset);
    case 'ford':
      return createFordScenario();
    case 'terrain-sight':
      return createTerrainSightScenario();
    case 'perception':
      return createPerceptionScenario();
    case 'perception-skirmish':
      return isSpectatorMode
        ? createPerceptionSkirmishScenario()
        : createEngagementModeSkirmishScenario();
    case 'ranged':
      return createRangedScenario();
    case 'ranged-skirmish': {
      const scenario = createRangedSkirmishScenario();
      if (isSpectatorMode && scenario.skirmish) {
        return {
          ...scenario,
          skirmish: { ...scenario.skirmish, aiFactionIds: [...scenario.factionIds] },
        };
      }
      return scenario;
    }
    case 'skirmish':
      if (isSpearmanArtPreview || isSpectatorMode) return createSkirmishScenario(skirmishSize);
      if (contactPolicy === 'hidden')
        return skirmishSize === 12
          ? createTargetedChargeSkirmishScenario()
          : createSkirmishScenario(skirmishSize);
      return createFlatEngagementModeSkirmishScenario(skirmishSize);
    case 'morale':
      return createMoraleScenario();
    case 'shieldwall':
      return createShieldwallScenario();
    case 'duel':
      return createMeleeScenario();
    case 'traffic':
      return createTrafficScenario();
    case 'chokepoint':
      return createChokepointScenario();
    default:
      return createConditionScenario();
  }
}
const BattlefieldView = lazy(() =>
  import('../battlefield').then(({ BattlefieldView }) => ({
    default: BattlefieldView,
  })),
);

function outcomeReason(
  reason:
    | 'opponent-broken'
    | 'opponent-incapacitated'
    | 'mutual-break'
    | 'mutual-incapacity'
    | 'time-limit',
): string {
  const descriptions = {
    'opponent-broken': 'The defeated force lost combat cohesion',
    'opponent-incapacitated': 'The defeated force was incapacitated',
    'mutual-break': 'Both forces broke',
    'mutual-incapacity': 'Both forces were incapacitated',
    'time-limit': 'The battle reached its time limit',
  };
  return descriptions[reason];
}

function describeOrder(order: GroupOrder): string {
  if (order.kind === 'hold') return 'Holding position';
  if (order.kind === 'engage') return 'Engaging nearby';
  if (order.kind === 'rally') return 'Rallying';
  if (order.kind === 'shoot') return 'Shooting visible targets';
  if (order.kind === 'reorient')
    return `Reorient facing ${displayDegrees(radiansToDegrees(order.facingRadians))}`;
  if (order.kind === 'form') {
    return `Form ${describeFormation(order.formation)} facing ${displayDegrees(
      radiansToDegrees(order.formation.facingRadians),
    )}`;
  }
  const action =
    order.style === 'withdraw' ? 'Withdraw to' : order.style === 'charge' ? 'Charge to' : 'Move to';
  const destination = `X ${order.destinationMeters.x}, Z ${order.destinationMeters.z}`;
  const surface = order.destinationSurfaceId
    ? ` on ${destinationLevelLabel(order.destinationSurfaceId)}`
    : '';
  const queued = order.remainingWaypointsMeters?.length;
  const facing =
    order.destinationFacingRadians !== undefined
      ? ` · face ${displayDegrees(radiansToDegrees(order.destinationFacingRadians))} on arrival`
      : '';
  return `${action} ${destination}${surface}${facing}${queued ? ` · ${queued} ${queued === 1 ? 'waypoint' : 'waypoints'} queued` : ''}`;
}

function destinationLevelLabel(surfaceId: string): string {
  if (isRaisedBridgeArena) {
    if (surfaceId === RAISED_DECK_PLATFORM_ID) return 'Bridge deck';
    if (surfaceId === RAISED_BRIDGE_NORTH_RAMP_ID) return 'North ramp';
    if (surfaceId === RAISED_BRIDGE_SOUTH_RAMP_ID) return 'South ramp';
  }
  return surfaceId === RAISED_DECK_PLATFORM_ID
    ? isRockShelterArena
      ? 'Upper rock shelf'
      : 'Raised platform'
    : surfaceId === 'ground'
      ? 'Ground'
      : surfaceId === RAISED_DECK_STAIRS_ID
        ? 'Stair'
        : surfaceId === RAISED_DECK_RAMP_ID
          ? 'Ramp'
          : surfaceId;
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

function isRemoteGroupOrder(order: CommandOrder): boolean {
  return (
    isGroupOrder(order) ||
    (hasMessengerRegroup && (order.kind === 'split' || order.kind === 'merge'))
  );
}

function isPendingCourierOrder(
  { command, outcome }: LifecycleEntry,
  deliveries: NonNullable<FactionObservation['courierDeliveries']>,
): boolean {
  return (
    command.delivery === 'courier' &&
    (!outcome || outcome.status === 'accepted') &&
    !deliveries.some(({ commandId }) => commandId === command.commandId)
  );
}

function isRemoteOrderForGroup(
  observation: FactionObservation | null,
  groupId: string,
  order: CommandOrder,
): boolean {
  return (
    observation?.orderDeliveries !== undefined &&
    groupId !== observation.commander?.groupId &&
    groupId !== observation.courier?.groupId &&
    isRemoteGroupOrder(order)
  );
}

function replacesMovePreview(order: CommandOrder): boolean {
  return (
    order.kind !== 'queue-waypoint' &&
    order.kind !== 'queue-attack' &&
    order.kind !== 'remove-waypoint' &&
    order.kind !== 'set-engagement-stance' &&
    order.kind !== 'set-combat-formation' &&
    order.kind !== 'set-engagement-mode' &&
    order.kind !== 'war-dog' &&
    order.kind !== 'drop-weapon' &&
    order.kind !== 'pick-up-weapon' &&
    order.kind !== 'pick-up-shield' &&
    order.kind !== 'cancel-delivery'
  );
}

type EngagementPolicy = Pick<ObservedGroup, 'engagementStance' | 'combatFormation'>;

function projectedEngagementPolicy(
  group: ObservedGroup,
  lifecycles: readonly LifecycleEntry[],
  observedTick: number,
): EngagementPolicy {
  let stance: EngagementPolicy['engagementStance'];
  let formation: EngagementPolicy['combatFormation'];
  // Lifecycle entries are newest first. The first pending write to each axis wins.
  for (const { command, outcome } of lifecycles) {
    if (
      command.groupId !== group.groupId ||
      command.groupRevision !== group.revision ||
      (outcome &&
        outcome.status !== 'accepted' &&
        (outcome.status !== 'executed' || outcome.executeTick <= observedTick))
    )
      continue;
    const { order } = command;
    if (order.kind === 'set-engagement-stance') stance ??= order.stance;
    if (order.kind === 'set-combat-formation') formation ??= order.policy;
    if (order.kind === 'set-engagement-mode') {
      stance ??= ENGAGEMENT_MODES[order.mode].engagementStance;
      formation ??= ENGAGEMENT_MODES[order.mode].combatFormation;
    }
    if (stance && formation) break;
  }
  return {
    engagementStance: stance ?? group.engagementStance,
    combatFormation: formation ?? group.combatFormation,
  };
}

function engagementModeValue(
  policies: readonly EngagementPolicy[],
): EngagementMode | 'default' | 'custom' | 'mixed' {
  const [first, ...others] = policies;
  if (!first) return 'default';
  const { engagementStance, combatFormation } = first;
  if (
    others.some(
      (policy) =>
        policy.engagementStance !== engagementStance || policy.combatFormation !== combatFormation,
    )
  )
    return 'mixed';
  if (!combatFormation && (!engagementStance || engagementStance === DEFAULT_ENGAGEMENT_STANCE))
    return 'default';
  return (
    engagementModeOptions.find(
      (mode) =>
        ENGAGEMENT_MODES[mode].engagementStance === engagementStance &&
        ENGAGEMENT_MODES[mode].combatFormation === combatFormation,
    ) ?? 'custom'
  );
}

function engagementModePendingReason(
  observation: FactionObservation,
  groups: readonly ObservedGroup[],
  lifecycles: readonly LifecycleEntry[],
): string | undefined {
  if (selectionHasPendingRegroup(observation, groups, lifecycles))
    return PENDING_REGROUP_UNAVAILABLE;
  if (selectedTransportTransitions(observation, groups, lifecycles).size)
    return 'Wait for mounting, dismounting, or harnessing to finish.';
}

function canSetGroupEngagementMode(observation: FactionObservation, group: ObservedGroup): boolean {
  return (
    supportsEngagementModes(observation.rulesetId) &&
    (group.engagementStance !== undefined || !supportsEngagementStance(observation.rulesetId)) &&
    canPlanGroundWaypoints(observation, group) &&
    !isRemoteOrderForGroup(observation, group.groupId, { kind: 'hold' })
  );
}

function isSelectableEnemy(enemy: FactionObservation['enemyContacts'][number]): boolean {
  return enemy.visibility === 'visible' && enemy.meleeState?.phase !== 'incapacitated';
}

function canRide({ capabilities }: Pick<LivingEntity, 'capabilities'>): boolean {
  return capabilities.includes('mount-horse') && !capabilities.includes('drive-vehicle');
}

function selectedTransportTransitions(
  observation: FactionObservation,
  groups: readonly ObservedGroup[],
  lifecycles: readonly LifecycleEntry[],
): ReadonlySet<string> {
  const members = new Set(groups.flatMap(({ memberIds }) => memberIds));
  const transitioning = new Set<string>();
  for (const { riderEntityId, phase } of observation.mounts ?? []) {
    if (phase !== 'mounted' && members.has(riderEntityId)) transitioning.add(riderEntityId);
  }
  for (const { driverEntityId, phase } of observation.harnesses ?? []) {
    if (phase !== 'harnessed' && members.has(driverEntityId)) transitioning.add(driverEntityId);
  }
  for (const group of groups) {
    for (const {
      command: { order },
    } of pendingGroupLifecycles(group, lifecycles, observation.tick)) {
      if (order.kind === 'mount' || order.kind === 'dismount')
        transitioning.add(order.riderEntityId);
      if (order.kind === 'harness' || order.kind === 'unharness')
        transitioning.add(order.driverEntityId);
    }
  }
  return transitioning;
}

function groundWithdrawal(
  observation: FactionObservation,
  groups: readonly ObservedGroup[],
  lifecycles: readonly LifecycleEntry[],
  destination: GroundPointMeters,
  terrain: TerrainModel | null,
  coordinateUnavailable?: string,
) {
  // Only withdrawal-enabled simulations publish shield stance, including unbraced warriors.
  if (
    !groups.length ||
    !observation.ownEntities.some(({ shieldBraced }) => shieldBraced !== undefined)
  )
    return undefined;
  const transitioning = selectedTransportTransitions(observation, groups, lifecycles);
  if (groups.some((group) => !canPlanGroundWaypoints(observation, group, transitioning)))
    return undefined;

  const placements = battlefieldDestinations(observation, groups, destination);
  const warriors = new Map(observation.ownEntities.map((entity) => [entity.entityId, entity]));
  let unavailable = coordinateUnavailable;
  if (!unavailable && transitioning.size)
    unavailable = 'Wait for mounting, dismounting, or harnessing to finish.';
  if (
    !unavailable &&
    (placements.length !== groups.length ||
      groups.some(
        (group) =>
          !(group.movementMemberIds ?? group.memberIds).some((id) => {
            const warrior = warriors.get(id);
            return warrior !== undefined && canFollowOrders(warrior);
          }),
      ))
  )
    unavailable = 'A selected group has no warriors available to move.';

  const bounds = observation.arenaBoundsMeters;
  const terrainRequired = supportsTerrainRuleset(observation.rulesetId);
  if (!unavailable && groups.length > 1) {
    if (!bounds) unavailable = 'Waiting for battlefield destination data.';
    else if (
      terrainRequired &&
      (!terrain ||
        groups.some(({ moveDestinationOffsetsMeters }) => !moveDestinationOffsetsMeters?.length))
    )
      unavailable =
        'This terrain requires formation footprints to check a shared withdrawal. Order each group individually.';
  }
  if (!unavailable && bounds) {
    for (const { group, destination } of placements) {
      const rejection = moveDestinationRejection(
        destination,
        group.moveDestinationOffsetsMeters ?? [],
        bounds,
        terrain ?? undefined,
      );
      if (rejection) {
        unavailable =
          rejection === 'outside-arena'
            ? OUTSIDE_SELECTION_DESTINATION
            : IMPASSABLE_SELECTION_DESTINATION;
        break;
      }
    }
  }
  return { placements, unavailable };
}

function attackForGroup(
  observation: FactionObservation,
  group: ObservedGroup,
  warriors: ReadonlyMap<string, LivingEntity>,
  lifecycles: readonly LifecycleEntry[],
  transitioning: ReadonlySet<string>,
): { kind: 'attack' | 'queue-attack'; unavailable?: string } | undefined {
  const rider = group.memberIds.length === 1 ? warriors.get(group.memberIds[0]!) : undefined;
  const transportUnavailable = group.memberIds.some((id) => transitioning.has(id))
    ? 'Wait for mounting, dismounting, or harnessing to finish.'
    : undefined;
  if (
    rider &&
    canRide(rider) &&
    supportsMountedAttack(observation.rulesetId) &&
    observation.mounts?.some(
      ({ riderEntityId, phase }) => riderEntityId === rider.entityId && phase === 'mounted',
    )
  ) {
    let unavailable = transportUnavailable;
    if (!unavailable && !canEngage(rider)) unavailable = 'The rider is unable to attack.';
    if (!unavailable && !hasMountedAttackWeapon(rider))
      unavailable = 'The rider needs a melee weapon with enough reach to attack from the saddle.';
    return { kind: 'attack', unavailable };
  }
  if (
    !canPlanGroundWaypoints(observation, group, transitioning) ||
    !group.memberIds.some((id) => warriors.get(id)?.meleeState !== undefined)
  )
    return undefined;
  const ready = (group.movementMemberIds ?? group.memberIds).some((id) => {
    const warrior = warriors.get(id);
    return (
      warrior?.meleeState !== undefined &&
      canEngage(warrior) &&
      Boolean(
        warrior.equipment &&
        (!warrior.equipment.weaponMissing ||
          (warrior.equipment.ranged && warrior.ammunition?.arrowsRemaining)),
      )
    );
  });
  return {
    kind: 'queue-attack',
    unavailable:
      transportUnavailable ??
      (ready
        ? waypointQueueUnavailable(group, lifecycles, observation.tick, 'Attack')
        : 'A selected group has no warriors ready to attack.'),
  };
}

function selectionForEnemyOrder(
  current: FactionObservation,
  ids: readonly string[],
  currentLifecycles: readonly LifecycleEntry[],
  canPlaceGroupMove: (current: FactionObservation, group: ObservedGroup) => boolean,
) {
  const groups = current.ownGroups.filter(({ groupId }) => ids.includes(groupId));
  if (
    !groups.length ||
    groups.length !== ids.length ||
    groups.some((group) => isRemoteOrderForGroup(current, group.groupId, { kind: 'hold' }))
  )
    return undefined;
  const warriors = new Map(current.ownEntities.map((entity) => [entity.entityId, entity]));
  const transitioning = selectedTransportTransitions(current, groups, currentLifecycles);
  const rulesetId = current.rulesetId;
  const attackActions = new Map<string, 'attack' | 'queue-attack'>();
  let attackUnavailable: string | undefined;
  for (const group of groups) {
    const action = attackForGroup(current, group, warriors, currentLifecycles, transitioning);
    if (!action) continue;
    attackActions.set(group.groupId, action.kind);
    attackUnavailable ??= action.unavailable;
  }
  const attackSupported = attackActions.size === groups.length;
  const containsMountedAttack = [...attackActions.values()].includes('attack');
  const groupBusy = groups.some((group) => !canPlaceGroupMove(current, group))
    ? 'A selected group is busy with an assigned task.'
    : undefined;
  attackUnavailable = groupBusy ?? attackUnavailable;
  const mountedRiders = new Set(
    current.mounts
      ?.filter(({ phase }) => phase === 'mounted')
      .map(({ riderEntityId }) => riderEntityId),
  );
  const skirmishFootCharge = supportsTargetedChargeSkirmishRuleset(rulesetId);
  const infantryChargeRules = skirmishFootCharge || rulesetId === INFANTRY_CHARGE_RULESET_ID;
  const mountedChargeRules =
    rulesetId === MOUNTED_COMBAT_RULESET_ID ||
    rulesetId === MOUNTED_CHARGE_RULESET_ID ||
    rulesetId === DRAFT_TRANSPORT_RULESET_ID ||
    supportsMountedFordRuleset(rulesetId) ||
    supportsCombinedSkirmishRuleset(rulesetId);
  const chargeSupported =
    !current.walkableStructure &&
    groups.every((group) =>
      infantryChargeRules
        ? group.memberIds.every((id) => warriors.get(id)?.speciesId === 'human')
        : mountedChargeRules &&
          group.memberIds.every((id) => {
            const warrior = warriors.get(id);
            return warrior !== undefined && canRide(warrior);
          }),
    );
  const chargeUnavailable =
    groupBusy ??
    groups
      .map((group) => {
        if (skirmishFootCharge) return skirmishFootChargeUnavailable(current, group, warriors);
        if (infantryChargeRules) {
          const members = group.movementMemberIds ?? group.memberIds;
          if (!members.length) return 'A selected group has no warriors ready to charge.';
          if (
            current.infantryCharges?.some(
              ({ entityId, phase }) => phase === 'recovery' && members.includes(entityId),
            )
          ) {
            return 'Wait for the selected group to recover from its charge.';
          }
          return undefined;
        }
        if (group.memberIds.some((id) => !mountedRiders.has(id)))
          return 'The selected riders must be mounted to charge.';
        if (
          group.memberIds.some((id) => {
            const rider = warriors.get(id);
            return !rider || !canFollowOrders(rider);
          })
        )
          return 'A selected rider is unable to follow orders.';
        return undefined;
      })
      .find((reason) => reason !== undefined);
  return {
    groups,
    selection: enemySelectionKey(current, groups),
    attackActions,
    containsMountedAttack,
    attack: { supported: attackSupported, unavailable: attackUnavailable },
    charge: { supported: chargeSupported, unavailable: chargeUnavailable },
    canAttack: attackSupported && !attackUnavailable,
    canCharge: chargeSupported && !chargeUnavailable,
  };
}

const dogCommandIcons = ['dog-follow', 'dog-hold', 'dog-release', 'dog-recall'] as const;
const dogCommands = {
  'dog-follow': { action: 'follow', label: 'Follow dog' },
  'dog-hold': { action: 'hold', label: 'Hold dog' },
  'dog-release': { action: 'release', label: 'Release dog' },
  'dog-recall': { action: 'recall', label: 'Recall dog' },
} as const;

function isDogCommandIcon(icon: BattlefieldCommandIcon): icon is keyof typeof dogCommands {
  return Object.hasOwn(dogCommands, icon);
}

function selectionForDogCommands(
  observation: FactionObservation,
  groups: readonly ObservedGroup[],
  lifecycles: readonly LifecycleEntry[],
) {
  if (!groups.length || !observation.warDogs?.length) return undefined;
  const handlers = new Set(
    observation.ownEntities
      .filter(({ capabilities }) => capabilities.includes('handle-war-dog'))
      .map(({ entityId }) => entityId),
  );
  const pairs = [];
  for (const group of groups) {
    const dogs = observation.warDogs.filter(
      ({ handlerEntityId }) =>
        handlers.has(handlerEntityId) && group.memberIds.includes(handlerEntityId),
    );
    if (!dogs.length) return undefined;
    pairs.push(...dogs.map((dog) => ({ group, dog })));
  }
  return {
    pairs,
    unavailable: selectionHasPendingRegroup(observation, groups, lifecycles)
      ? PENDING_REGROUP_UNAVAILABLE
      : pairs.some(({ dog }) => !dog.canCommand)
        ? 'A selected dog is out of command.'
        : undefined,
  };
}

type WeaponCommand = Extract<CommandOrder, { kind: 'drop-weapon' | 'pick-up-weapon' }>;
interface WeaponChoice {
  selection: string;
  weaponId: string;
}

type ShieldPickupCommand = Extract<CommandOrder, { kind: 'pick-up-shield' }>;
interface ShieldChoice {
  selection: string;
  shieldId: string;
}

function fieldWeaponAction(
  observation: FactionObservation,
  group: ObservedGroup,
  selectedEntityId: string | null,
  lifecycles: readonly LifecycleEntry[],
  choice: WeaponChoice | null,
  terrain: TerrainModel | null,
) {
  if (!supportsWeaponLoss(observation.rulesetId)) return undefined;
  const warrior = observation.ownEntities.find(
    ({ entityId }) => entityId === selectedEntityId && group.memberIds.includes(entityId),
  );
  const selection = JSON.stringify([
    observation.battleId,
    group.groupId,
    group.revision,
    warrior?.entityId,
  ]);
  const orders = observation.ownGroups.flatMap((ownGroup) =>
    pendingGroupLifecycles(ownGroup, lifecycles, observation.tick).map(
      ({ command }) => command.order,
    ),
  );
  const pending = orders.filter(
    (order) => order.kind === 'drop-weapon' || order.kind === 'pick-up-weapon',
  );
  const pickingUp = observation.weaponPickups ?? [];
  let unavailable: string | undefined;
  if (selectionHasPendingRegroup(observation, [group], lifecycles))
    unavailable = PENDING_REGROUP_UNAVAILABLE;
  else if (!warrior?.equipment) unavailable = 'Inspect a warrior to handle a weapon.';
  else if (!canFollowOrders(warrior))
    unavailable = 'The selected warrior is unable to follow orders.';
  else if (pickingUp.some(({ entityId }) => entityId === warrior.entityId))
    unavailable = 'The selected warrior is picking up a weapon.';
  else if (pending.some(({ entityId }) => entityId === warrior.entityId))
    unavailable = 'A weapon order is pending.';

  const action: BattlefieldCommandAction = {
    slot: 'weapon',
    icon: 'drop-weapon',
    label: 'Drop weapon',
    unavailable,
  };
  const noTarget = { order: undefined, targetId: undefined, selection };
  if (!warrior?.equipment) return { ...noTarget, action };
  const entityId = warrior.entityId;
  if (!warrior.equipment.weaponMissing)
    return { ...noTarget, action, order: { kind: 'drop-weapon', entityId } as const };
  if (!supportsWeaponPickup(observation.rulesetId))
    return {
      ...noTarget,
      action: { ...action, unavailable: unavailable ?? 'The selected warrior is unarmed.' },
    };

  const candidates = (observation.groundWeapons ?? []).map((weapon) => {
    const { weaponId } = weapon;
    const position = weaponPickupPositionUnavailable(warrior, weapon);
    const reason =
      position === 'height'
        ? 'The weapon is at a different height.'
        : position === 'distance'
          ? 'Move the warrior within reach of the weapon.'
          : !weaponPickupLoadout(warrior, weapon)
            ? 'The selected warrior cannot grip this weapon.'
            : observedWeaponPickupIsBlocked(observation, warrior, weapon, terrain ?? undefined)
              ? 'The path to the weapon is blocked.'
              : undefined;
    return { weaponId, reason };
  });
  const chosenId = choice?.selection === selection ? choice.weaponId : undefined;
  const eligible = candidates.filter(({ reason }) => reason === undefined);
  const candidate = chosenId
    ? candidates.find(({ weaponId }) => weaponId === chosenId)
    : eligible.length === 1
      ? eligible[0]
      : candidates.length === 1
        ? candidates[0]
        : undefined;
  const targetId = candidate?.weaponId;
  const order: WeaponCommand | undefined = targetId
    ? { kind: 'pick-up-weapon', entityId, weaponId: targetId }
    : undefined;
  return {
    action: {
      ...action,
      icon: 'pick-up-weapon' as const,
      label: 'Pick up weapon',
      unavailable:
        unavailable ??
        (warrior.weaponState && warrior.weaponState.mode !== 'melee'
          ? 'Switch to melee before picking up a weapon.'
          : undefined) ??
        candidate?.reason ??
        (!candidate
          ? chosenId
            ? 'The selected weapon is no longer visible.'
            : candidates.length
              ? 'Select a visible weapon to pick up.'
              : 'No visible weapon to pick up.'
          : undefined),
    },
    order,
    targetId,
    selection,
  };
}

function fieldShieldPickup(
  observation: FactionObservation,
  group: ObservedGroup,
  selectedEntityId: string | null,
  lifecycles: readonly LifecycleEntry[],
  choice: ShieldChoice | null,
  terrain: TerrainModel | null,
) {
  if (!supportsShieldPickup(observation.rulesetId)) return undefined;
  const warrior = observation.ownEntities.find(
    ({ entityId }) => entityId === selectedEntityId && group.memberIds.includes(entityId),
  );
  const selection = JSON.stringify([
    observation.battleId,
    group.groupId,
    group.revision,
    warrior?.entityId,
  ]);
  const action: BattlefieldCommandAction = {
    slot: 'shield',
    icon: 'pick-up-shield',
    label: 'Pick up shield',
  };
  let unavailable: string | undefined;
  if (selectionHasPendingRegroup(observation, [group], lifecycles)) {
    unavailable = PENDING_REGROUP_UNAVAILABLE;
  } else if (!warrior?.equipment) {
    unavailable = 'Inspect one warrior to pick up a shield.';
  } else if (!canFollowOrders(warrior)) {
    unavailable = 'The selected warrior is unable to follow orders.';
  } else if (!warrior.equipment.shieldMissing) {
    unavailable = 'The selected warrior already carries a shield.';
  } else if (observation.shieldPickups?.some(({ entityId }) => entityId === warrior.entityId)) {
    unavailable = 'The selected warrior is picking up a shield.';
  } else if (
    pendingGroupLifecycles(group, lifecycles, observation.tick).some(({ command }) => {
      const order = command.order;
      return order.kind === 'pick-up-shield' && order.entityId === warrior.entityId;
    })
  ) {
    unavailable = 'A shield pickup is pending.';
  } else if (warrior.weaponState && warrior.weaponState.mode !== 'melee') {
    unavailable = 'Switch to melee before picking up a shield.';
  } else if (warrior.meleeState && warrior.meleeState.phase !== 'ready') {
    unavailable = 'Wait for the selected warrior to finish their attack or recovery.';
  }
  if (!warrior || unavailable) {
    return { action: { ...action, unavailable }, selection, order: undefined, targetId: undefined };
  }

  const candidates = (observation.groundShields ?? []).map((shield) => {
    const position = weaponPickupPositionUnavailable(warrior, shield);
    const reason =
      position === 'height'
        ? 'The shield is at a different height.'
        : position === 'distance'
          ? 'Move the warrior within reach of the shield.'
          : !shieldPickupLoadout(warrior, shield)
            ? 'The selected warrior cannot grip this shield.'
            : observedWeaponPickupIsBlocked(observation, warrior, shield, terrain ?? undefined)
              ? 'The path to the shield is blocked.'
              : undefined;
    return { shieldId: shield.shieldId, reason };
  });
  const chosenId = choice?.selection === selection ? choice.shieldId : undefined;
  const eligible = candidates.filter(({ reason }) => reason === undefined);
  const candidate = chosenId
    ? candidates.find(({ shieldId }) => shieldId === chosenId)
    : eligible.length === 1
      ? eligible[0]
      : candidates.length === 1
        ? candidates[0]
        : undefined;
  const targetId = candidate?.shieldId;
  const order: ShieldPickupCommand | undefined = targetId
    ? { kind: 'pick-up-shield', entityId: warrior.entityId, shieldId: targetId }
    : undefined;
  return {
    action: {
      ...action,
      unavailable: candidate
        ? candidate.reason
        : chosenId
          ? 'The selected shield is no longer visible.'
          : candidates.length
            ? 'Select a visible shield to pick up.'
            : 'No visible shield to pick up.',
    },
    order,
    targetId,
    selection,
  };
}

type PassengerFerryCommand = 'board-ferry' | 'disembark-ferry' | 'cross-ferry' | 'cancel-ferry';

export function stockFerryControls(
  observation: FactionObservation,
  selectedIds: readonly string[],
  lifecycles: readonly LifecycleEntry[],
) {
  if (observation.rulesetId !== FERRY_RULESET_ID) return undefined;
  const vessel = observation.ferryContacts?.find(
    ({ visibility, factionId }) => visibility === 'visible' && factionId === observation.factionId,
  )?.ownState;
  const manifest = vessel?.manifest;
  const selectingPassengers = manifest && selectedIds.includes(manifest.groupId);
  const disembarking = selectingPassengers && manifest.phase !== 'boarding';
  const group =
    selectedIds.length === 1
      ? observation.ownGroups.find(({ groupId }) => groupId === selectedIds[0])
      : undefined;
  const pending = new Set(
    lifecycles.flatMap((entry) => {
      const { groupId, groupRevision, order } = entry.command;
      if (
        order.kind !== 'board-ferry' &&
        order.kind !== 'disembark-ferry' &&
        order.kind !== 'cross-ferry' &&
        order.kind !== 'cancel-ferry'
      )
        return [];
      return order.vesselId === vessel?.vesselId &&
        orderPendingInObservation(entry, observation.tick) &&
        observation.ownGroups.some(
          (candidate) => candidate.groupId === groupId && candidate.revision === groupRevision,
        )
        ? [order.kind]
        : [];
    }),
  );
  const landings = observation.ferryLandings ?? [];
  const corridor = observation.ferryCorridors?.find(
    ({ corridorId }) => corridorId === vessel?.corridorId,
  );
  const landing = landings.find(({ landingId }) => landingId === vessel?.landingId);
  const destination = landings.find(
    ({ landingId }) => landingId !== vessel?.landingId && corridor?.landingIds.includes(landingId),
  );
  const allSettled =
    group &&
    manifest?.groupId === group.groupId &&
    manifest.groupRevision === group.revision &&
    manifest.memberIds.length === group.memberIds.length &&
    manifest.memberIds.every((id, index) => id === group.memberIds[index]);
  const selectionUnavailable = !group
    ? 'Select one group to use the ferry.'
    : selectionHasPendingRegroup(observation, [group], lifecycles)
      ? PENDING_REGROUP_UNAVAILABLE
      : !vessel
        ? 'No owned ferry in view.'
        : vessel.status === 'destroyed'
          ? 'The ferry is wrecked.'
          : undefined;
  const dockUnavailable = pending.size
    ? 'A ferry order is pending.'
    : vessel?.phase !== 'docked' || !landing
      ? 'Wait for the ferry to dock.'
      : undefined;
  let unavailable = selectionUnavailable ?? dockUnavailable;
  let crossUnavailable = unavailable;
  if (!crossUnavailable && (manifest?.groupId !== group?.groupId || manifest?.phase !== 'aboard'))
    crossUnavailable = 'Select the group aboard the ferry.';
  if (!crossUnavailable && !allSettled) crossUnavailable = 'The passenger roster has changed.';
  if (!crossUnavailable && vessel?.moored) crossUnavailable = 'The ferry is moored.';
  if (!crossUnavailable && !destination) crossUnavailable = 'No other landing is available.';
  const cancelUnavailable =
    selectionUnavailable ??
    (!group || manifest?.groupId !== group.groupId || manifest.phase === 'aboard'
      ? 'No passenger transfer is active.'
      : pending.has('cancel-ferry')
        ? 'A cancel order is pending.'
        : undefined);

  if (!unavailable && disembarking && manifest.phase !== 'aboard')
    unavailable = 'Wait for the passenger transfer to finish.';
  if (!unavailable && !disembarking && group && vessel && landing) {
    unavailable = manifest
      ? 'The ferry already has a passenger group.'
      : !destination
        ? 'No other landing is available.'
        : ferryBoardingUnavailable(observation, group, vessel, landing, destination);
  }
  const action: BattlefieldCommandAction = {
    slot: 'passenger-ferry',
    icon: disembarking ? 'disembark-ferry' : 'board-ferry',
    label: disembarking ? 'Disembark' : 'Board ferry',
    unavailable,
  };
  const aboardUnavailable = disembarking ? unavailable : crossUnavailable;
  return {
    action,
    group,
    vessel,
    destination,
    crossUnavailable,
    cancelUnavailable,
    aboardUnavailable,
  };
}

function ferryBoardingUnavailable(
  observation: FactionObservation,
  group: ObservedGroup,
  vessel: NonNullable<NonNullable<FactionObservation['ferryContacts']>[number]['ownState']>,
  landing: NonNullable<FactionObservation['ferryLandings']>[number],
  destination: NonNullable<FactionObservation['ferryLandings']>[number],
): string | undefined {
  const profile = SHUTTLE_FERRY_PROFILE;
  if (
    group.memberIds.length >
    Math.min(
      profile.capacityPassengers,
      landing.shoreSlotsMeters.length,
      destination.shoreSlotsMeters.length,
    )
  )
    return 'The selected group will not fit at both landings.';
  const actors = new Map(observation.ownEntities.map((entity) => [entity.entityId, entity]));
  const members: LivingEntity[] = [];
  for (const id of group.memberIds) {
    const member = actors.get(id);
    if (!member || !canFollowOrders(member))
      return 'Every selected passenger must be able to follow orders.';
    members.push(member);
  }
  if (
    members.reduce((mass, member) => mass + riderLoadKilograms(member), 0) >
    profile.capacityMassKilograms + 1e-9
  )
    return 'The selected group exceeds the ferry’s load limit.';
  if (
    members.some(
      ({ positionMeters }, index) =>
        distanceSquared(positionMeters, landing.shoreSlotsMeters[index]) >
        profile.stagingDistanceMeters ** 2 + 1e-9,
    )
  )
    return 'Move the selected group onto the landing slots to board.';

  const memberIds = new Set(group.memberIds);
  const blockers = [
    ...observation.ownEntities.filter(({ entityId }) => !memberIds.has(entityId)),
    ...observation.enemyContacts.filter(({ visibility }) => visibility === 'visible'),
  ];
  if (
    members.some((member, index) => {
      const sweep = {
        from: member.positionMeters,
        to: ferryDeckPosition(vessel.positionMeters, vessel.facingRadians, profile, index),
      };
      return (
        (observation.arenaBoundsMeters !== undefined &&
          !staticSweepIsClear(sweep, observation.arenaBoundsMeters, observation.obstacles ?? [])) ||
        blockers.some(({ positionMeters }) =>
          segmentsWithinDistance(
            sweep,
            { from: positionMeters, to: positionMeters },
            2 * CHARACTER_RADIUS_METERS,
          ),
        )
      );
    })
  )
    return 'A passenger’s path to the ferry is blocked.';
}

function prepareBattlefieldCommandActions({
  observation,
  commandGroups,
  commandWarriors,
  selectedMemberCount,
  commandUnavailable,
  coordinateMoveUnavailable,
  withdrawal,
  combatUnavailable,
  commandTransportUnavailable,
  boardingUnavailable,
  draftAction,
  weaponAction,
  ferryAction,
  dogSelection,
  combatSelection,
  activeEnemyAim,
  hasWaypointDraft,
  armedBowmen,
  armedBowmenWithArrows,
  lifecycles,
  terrainModel,
  visibleHorses,
}: {
  observation: FactionObservation | null;
  commandGroups: ObservedGroup[];
  commandWarriors: LivingEntity[];
  selectedMemberCount: number;
  commandUnavailable?: string;
  coordinateMoveUnavailable?: string;
  withdrawal: ReturnType<typeof groundWithdrawal>;
  combatUnavailable?: string;
  commandTransportUnavailable?: string;
  boardingUnavailable?: string;
  draftAction?: BattlefieldCommandAction;
  weaponAction?: BattlefieldCommandAction;
  ferryAction?: BattlefieldCommandAction;
  dogSelection: ReturnType<typeof selectionForDogCommands>;
  combatSelection: ReturnType<typeof selectionForEnemyOrder>;
  activeEnemyAim?: keyof typeof enemyOrderLabels;
  hasWaypointDraft: boolean;
  armedBowmen: ReadonlySet<string>;
  armedBowmenWithArrows: ReadonlySet<string>;
  lifecycles: readonly LifecycleEntry[];
  terrainModel: TerrainModel | null;
  visibleHorses: NonNullable<FactionObservation['animalContacts']>;
}): BattlefieldCommandAction[] {
  const commandActions: BattlefieldCommandAction[] = [];

  if (!isSpectatorMode && commandGroups.length > 0) {
    commandActions.push(
      {
        slot: 'move',
        icon: 'move',
        label: 'Issue move',
        unavailable: coordinateMoveUnavailable,
        form: hasWaypointDraft ? undefined : 'battlefield-move-order',
      },
      {
        slot: 'hold',
        icon: 'hold',
        label: 'Hold position',
        unavailable: commandUnavailable ?? commandTransportUnavailable,
      },
    );
    if (withdrawal) {
      commandActions.push({
        slot: 'withdraw',
        icon: 'withdraw',
        label: 'Withdraw facing held',
        unavailable: withdrawal.unavailable,
      });
    }
    if (draftAction) commandActions.push(draftAction);
    if (weaponAction) commandActions.push(weaponAction);
    if (ferryAction) commandActions.push(ferryAction);
    if (dogSelection) {
      for (const icon of dogCommandIcons) {
        commandActions.push({
          slot: icon,
          icon,
          label: dogCommands[icon].label,
          unavailable:
            commandUnavailable ?? commandTransportUnavailable ?? dogSelection.unavailable,
        });
      }
    }
    for (const kind of ['attack', 'charge'] as const) {
      const eligibility = combatSelection?.[kind];
      if (!eligibility?.supported) continue;
      const needsFootTarget = kind === 'attack' && combatSelection?.containsMountedAttack;
      const visibleTarget =
        observation !== null &&
        observation.enemyContacts.some(
          (enemy) =>
            isSelectableEnemy(enemy) &&
            (!needsFootTarget || !isObservedAttachedCombatTarget(enemy.entityId, observation)),
        );
      commandActions.push({
        slot: kind,
        icon: kind,
        label: enemyOrderLabels[kind],
        pressed: activeEnemyAim === kind,
        unavailable:
          commandUnavailable ??
          (hasWaypointDraft ? WAYPOINT_PLAN_UNAVAILABLE : undefined) ??
          eligibility.unavailable ??
          (visibleTarget
            ? undefined
            : needsFootTarget
              ? 'No visible enemy on foot can be targeted.'
              : 'No visible enemy can be targeted.'),
      });
    }
    if (isCombatArena) {
      commandActions.push({
        slot: 'engage',
        icon: 'engage',
        label: 'Engage nearby',
        unavailable: combatUnavailable,
      });
      if (supportsMorale) {
        commandActions.push({
          slot: 'rally',
          icon: 'rally',
          label: 'Rally group',
          unavailable: combatUnavailable,
        });
      }
      if (
        supportsRanged &&
        commandGroups.every(({ memberIds }) => memberIds.some((id) => armedBowmen.has(id)))
      ) {
        commandActions.push({
          slot: 'shoot',
          icon: 'shoot',
          label: 'Shoot visible targets',
          unavailable:
            combatUnavailable ??
            (commandGroups.some(
              ({ memberIds }) => !memberIds.some((id) => armedBowmenWithArrows.has(id)),
            )
              ? 'A selected group has no arrows remaining.'
              : undefined),
        });
      }
    }

    if (
      observation?.mounts &&
      commandWarriors.length === selectedMemberCount &&
      commandWarriors.every(canRide)
    ) {
      const pairs = new Map(
        observation.mounts.map((association) => [association.riderEntityId, association]),
      );
      const allSeated = commandWarriors.every(({ entityId }) => {
        const phase = pairs.get(entityId)?.phase;
        return phase === 'mounted' || phase === 'dismounting';
      });
      const allOnFoot = commandWarriors.every(({ entityId }) => {
        const phase = pairs.get(entityId)?.phase;
        return phase === undefined || phase === 'mounting';
      });
      if (allOnFoot) {
        commandActions.push({
          slot: 'ride',
          icon: 'mount',
          label: 'Mount horse',
          unavailable:
            commandUnavailable ??
            commandTransportUnavailable ??
            (hasWaypointDraft ? WAYPOINT_PLAN_UNAVAILABLE : undefined) ??
            boardingUnavailable,
        });
      } else if (allSeated) {
        const unavailable =
          commandUnavailable ??
          commandTransportUnavailable ??
          (commandWarriors.some(
            ({ entityId }) =>
              pendingRideOrder(entityId, lifecycles, observation.tick) !== undefined,
          )
            ? 'A mount or dismount order is pending.'
            : undefined) ??
          (commandWarriors.some((warrior) => !riderCanMount(warrior))
            ? 'A selected rider is unable to follow orders.'
            : undefined);
        commandActions.push({
          slot: 'ride',
          icon: 'dismount',
          label: 'Dismount',
          unavailable:
            unavailable ??
            (commandGroups.some(({ memberIds }) => memberIds.length > 1)
              ? 'Split grouped riders before dismounting.'
              : undefined) ??
            (commandWarriors.some(({ entityId }) => pairs.get(entityId)?.phase === 'dismounting')
              ? 'A selected rider is dismounting.'
              : undefined) ??
            (supportsMountedFordRuleset(observation.rulesetId) &&
            terrainModel &&
            commandWarriors.some(({ entityId, positionMeters }) => {
              const horseId = pairs.get(entityId)?.horseEntityId;
              const point =
                visibleHorses.find(({ entityId }) => entityId === horseId)?.positionMeters ??
                positionMeters;
              return !terrainModel.inspectSweep(
                { from: point, to: point },
                INFANTRY_TRAVERSAL_PROFILE,
                observation.environment?.groundWetnessFraction,
              ).traversable;
            })
              ? 'Ride to footing suitable for dismounting.'
              : undefined),
        });
      }
    }
  }
  return commandActions;
}

function describeCommand(command: Command): string {
  const target = `${command.groupId} r${command.groupRevision}`;
  if (command.order.kind === 'queue-waypoint') {
    const { x, z, facingRadians, surfaceId } = command.order.waypoint;
    const facing =
      facingRadians === undefined
        ? ''
        : ` · face ${displayDegrees(radiansToDegrees(facingRadians))} on arrival`;
    const level = surfaceId ? ` · ${destinationLevelLabel(surfaceId)}` : '';
    return `Queue waypoint X ${x}, Z ${z}${level}${facing} · ${target}`;
  }
  if (command.order.kind === 'queue-attack') {
    return `Queue attack on ${command.order.targetEntityId} · ${target}`;
  }
  if (command.order.kind === 'attack') {
    return `Attack ${command.order.targetEntityId} · ${target}`;
  }
  if (command.order.kind === 'charge') {
    return `Charge ${command.order.targetEntityId} · ${target}`;
  }
  if (command.order.kind === 'remove-waypoint') return `Remove waypoint · ${target}`;
  if (command.order.kind === 'split') {
    return `Split ${command.order.memberIds.length} members from ${target} into ${command.order.newGroupId}`;
  }
  if (command.order.kind === 'merge') {
    return `Merge ${command.order.sourceGroupId} r${command.order.sourceGroupRevision} into ${target}`;
  }
  if (command.order.kind === 'mount') {
    return `Mount ${command.order.riderEntityId} on ${command.order.horseEntityId} · ${target}`;
  }
  if (command.order.kind === 'dismount') {
    return `Dismount ${command.order.riderEntityId} · ${target}`;
  }
  if (command.order.kind === 'harness') {
    return `Harness ${command.order.horseEntityId} to ${command.order.vehicleId} · ${target}`;
  }
  if (command.order.kind === 'unharness') {
    return `Unharness ${command.order.driverEntityId} · ${target}`;
  }
  if (command.order.kind === 'war-dog') {
    return `${command.order.action[0].toUpperCase() + command.order.action.slice(1)} ${command.order.dogEntityId} · ${target}`;
  }
  if (
    command.order.kind === 'board-ferry' ||
    command.order.kind === 'disembark-ferry' ||
    command.order.kind === 'cancel-ferry' ||
    command.order.kind === 'load-ferry-cargo' ||
    command.order.kind === 'unload-ferry-cargo'
  ) {
    const action = {
      'board-ferry': 'Board',
      'disembark-ferry': 'Disembark from',
      'cancel-ferry': 'Cancel transfer on',
      'load-ferry-cargo': 'Load cargo on',
      'unload-ferry-cargo': 'Unload cargo from',
    }[command.order.kind];
    const cargo =
      command.order.kind === 'load-ferry-cargo' || command.order.kind === 'unload-ferry-cargo'
        ? ` (${command.order.cargoId})`
        : '';
    return `${action} ${command.order.vesselId}${cargo} · ${target}`;
  }
  if (command.order.kind === 'cross-ferry') {
    return `Cross on ${command.order.vesselId} to ${command.order.landingId} · ${target}`;
  }
  if (command.order.kind === 'approach-ferry-rescue') {
    return `Approach disabled ferry on ${command.order.vesselId} · ${target}`;
  }
  if (command.order.kind === 'return-ferry-rescue') {
    return `Return rescue ferry ${command.order.vesselId} · ${target}`;
  }
  if (command.order.kind === 'transfer-ferry-rescue') {
    return `Transfer from ${command.order.vesselId} to ${command.order.reliefVesselId} · ${target}`;
  }
  if (command.order.kind === 'cancel-delivery') {
    return `Cancel voice delivery ${command.order.targetCommandId} · ${target}`;
  }
  if (command.order.kind === 'set-engagement-stance') {
    return `${engagementStanceLabels[command.order.stance]} · ${target}`;
  }
  if (command.order.kind === 'set-combat-formation') {
    return `${combatFormationLabels[command.order.policy]} · ${target}`;
  }
  if (command.order.kind === 'set-engagement-mode') {
    return `Set engagement mode to ${engagementModeLabels[command.order.mode]} · ${target}`;
  }
  if (command.order.kind === 'drop-weapon') {
    return `Drop weapon · ${command.order.entityId}`;
  }
  if (command.order.kind === 'pick-up-weapon') {
    return `Pick up ${command.order.weaponId} · ${command.order.entityId}`;
  }
  if (command.order.kind === 'pick-up-shield') {
    return `Pick up ${command.order.shieldId} · ${command.order.entityId}`;
  }
  return `${describeOrder(command.order)} · ${target}`;
}

type VoiceDelivery = NonNullable<FactionObservation['orderDeliveries']>[number];
type CourierDelivery = NonNullable<FactionObservation['courierDeliveries']>[number];

function MessengerDeliveryList({
  lifecycles,
  pendingVoiceOrders,
  pendingCourierOrders,
  voiceDeliveries,
  courierDeliveries,
  rejectedCourierOrders,
}: {
  lifecycles: LifecycleEntry[];
  pendingVoiceOrders: LifecycleEntry[];
  pendingCourierOrders: LifecycleEntry[];
  voiceDeliveries: VoiceDelivery[];
  courierDeliveries: CourierDelivery[];
  rejectedCourierOrders: LifecycleEntry[];
}) {
  if (
    !pendingVoiceOrders.length &&
    !pendingCourierOrders.length &&
    !voiceDeliveries.length &&
    !courierDeliveries.length &&
    !rejectedCourierOrders.length
  ) {
    return isMessengerGateArena ? (
      <p className="command-preview__field-help">
        Try the voice call, then choose Courier and send the runner through the gate.
      </p>
    ) : null;
  }
  const commandDescription = (commandId: string, fallback: string) => {
    const lifecycle = lifecycles.find(({ command }) => command.commandId === commandId);
    return lifecycle ? describeCommand(lifecycle.command) : fallback;
  };
  return (
    <ol
      className="command-preview__voice-deliveries"
      aria-label="Own messenger deliveries"
      aria-live="polite"
    >
      {pendingVoiceOrders.map(({ command, outcome }) => (
        <li
          key={command.commandId}
          data-command-id={command.commandId}
          data-delivery-kind="voice"
          data-delivery-status="pending"
        >
          <strong>Voice pending</strong>
          <span>
            Accepted remotely · call starts at scheduled tick{' '}
            {outcome?.status === 'accepted' ? outcome.executeTick : '—'}
          </span>
          <small>{describeCommand(command)}</small>
        </li>
      ))}
      {pendingCourierOrders.map(({ command, outcome }) => (
        <li
          key={command.commandId}
          data-command-id={command.commandId}
          data-delivery-kind="courier"
          data-delivery-status="pending"
        >
          <strong>Courier pending</strong>
          <span>
            Accepted remotely · runner starts at scheduled tick{' '}
            {outcome?.status === 'accepted' ? outcome.executeTick : '—'}
          </span>
          <small>{describeCommand(command)}</small>
        </li>
      ))}
      {[...voiceDeliveries].reverse().map((delivery) => (
        <li
          key={`voice-${delivery.commandId}`}
          data-command-id={delivery.commandId}
          data-delivery-kind="voice"
          data-delivery-status={delivery.status}
          data-delivery-finished-tick={delivery.finishedTick}
        >
          <strong>Voice {delivery.status}</strong>
          <span>
            {delivery.status === 'speaking'
              ? `Speaking through tick ${delivery.deadlineTick}`
              : `${delivery.status === 'delivered' ? 'Delivered' : delivery.status === 'failed' ? 'Failed' : 'Cancelled'} at tick ${delivery.finishedTick ?? '—'}`}
          </span>
          <small>{commandDescription(delivery.commandId, delivery.commandId)}</small>
          {delivery.sourceReceiver && <span>Merge source · {delivery.sourceReceiver.groupId}</span>}
        </li>
      ))}
      {[...courierDeliveries].reverse().map((delivery) => (
        <li
          key={`courier-${delivery.commandId}`}
          data-command-id={delivery.commandId}
          data-delivery-kind="courier"
          data-delivery-status={delivery.status}
          data-courier-commander-id={delivery.commanderEntityId}
          data-delivery-finished-tick={delivery.finishedTick}
          data-target-acknowledged-tick={delivery.targetAcknowledgedTick}
        >
          <strong>
            {delivery.status === 'outbound' ? 'Courier outbound' : `Courier ${delivery.status}`}
          </strong>
          <span>
            {delivery.status === 'outbound'
              ? `Left at tick ${delivery.startTick} · deadline ${delivery.deadlineTick}`
              : `${delivery.status[0].toUpperCase() + delivery.status.slice(1)} at tick ${delivery.finishedTick ?? '—'}`}
          </span>
          {!isMessengerGateArena && (
            <span
              data-rendezvous-x={delivery.rendezvousMeters.x}
              data-rendezvous-z={delivery.rendezvousMeters.z}
            >
              Rendezvous · X {delivery.rendezvousMeters.x.toFixed(1)}, Z{' '}
              {delivery.rendezvousMeters.z.toFixed(1)}
            </span>
          )}
          {delivery.sourceReceiver && (
            <span>
              {delivery.targetAcknowledgedTick === undefined
                ? `First stop · ${delivery.recipientGroupId}`
                : `First receipt at tick ${delivery.targetAcknowledgedTick}`}{' '}
              · Merge source {delivery.sourceReceiver.groupId}
            </span>
          )}
          <small>
            {commandDescription(
              delivery.commandId,
              `${delivery.recipientGroupId} r${delivery.recipientGroupRevision}`,
            )}
          </small>
        </li>
      ))}
      {rejectedCourierOrders.map(({ command, outcome }) => (
        <li
          key={`rejected-${command.commandId}`}
          data-command-id={command.commandId}
          data-delivery-kind="courier"
          data-delivery-status="rejected"
        >
          <strong>Courier rejected</strong>
          <span>{outcome?.status === 'rejected' ? outcome.reason : 'delivery-unavailable'}</span>
          <small>{describeCommand(command)}</small>
        </li>
      ))}
    </ol>
  );
}

function nextFriendlyGroupSuffix(
  observation: FactionObservation | null,
  lifecycles: readonly LifecycleEntry[],
): string {
  const prefix = observation?.groupCreationPrefix;
  if (!prefix) return '';
  const reserved = new Set(observation?.ownGroups.map((group) => group.groupId) ?? []);
  for (const entry of lifecycles) {
    if (reservesSplitId(entry) && entry.command.order.kind === 'split') {
      reserved.add(entry.command.order.newGroupId);
    }
  }
  for (let suffix = 1; suffix <= 9999; suffix += 1) {
    const candidate = `group-${suffix}`;
    if (!reserved.has(`${prefix}${candidate}`)) return candidate;
  }
  return '';
}

const identifierPattern = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/;

function outcomeDetail(outcome: CommandOutcome): string {
  switch (outcome.status) {
    case 'accepted':
      return `Accepted at tick ${outcome.acceptedTick}; scheduled for ${outcome.executeTick}.`;
    case 'executed':
      return `Executed at tick ${outcome.executeTick}.`;
    case 'cancelled':
      return `Cancelled at tick ${outcome.cancelledTick}: ${outcome.reason}.`;
    case 'rejected':
      return `Rejected at tick ${outcome.rejectedTick}: ${outcome.reason}.`;
  }
}

function displayPoint(point: GroundPointMeters): string {
  return `X ${point.x.toFixed(2)}, Z ${point.z.toFixed(2)} m`;
}

function normalizedDegrees(degrees: number): number {
  return ((degrees % 360) + 360) % 360;
}

function radiansToDegrees(radians: number): number {
  return normalizedDegrees((radians * 180) / Math.PI);
}

function roundedDegrees(degrees: number): number {
  return (Math.round(normalizedDegrees(degrees) * 1000) / 1000) % 360;
}

function displayDegrees(degrees: number): string {
  return `${roundedDegrees(degrees)}°`;
}

function describeFormation(formation: FormationSpec, capitalize = false): string {
  const { filesPerRank, rankCount, shape, stance } = formation;
  const dimensions =
    rankCount === undefined
      ? `${filesPerRank} ${filesPerRank === 1 ? 'file' : 'files'}`
      : `${rankCount} ${rankCount === 1 ? 'row' : 'rows'}`;
  const name = shape === 'wedge' ? 'wedge' : stance;
  if (!name) return dimensions;
  return `${capitalize ? name[0].toUpperCase() + name.slice(1) : name} · ${dimensions}`;
}

function displayPercent(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

function describeLight(lux: number): string {
  if (lux < 1) return 'Moonlight';
  if (lux < 3_000) return 'Storm-darkened day';
  return 'Daylight';
}

function describeRain(millimetersPerHour: number): string {
  if (millimetersPerHour < 0.1) return 'None';
  if (millimetersPerHour < 10) return 'Light';
  if (millimetersPerHour < 25) return 'Steady';
  return 'Heavy';
}

function describeWind(metersPerSecond: number): string {
  if (metersPerSecond < 1) return 'Calm';
  if (metersPerSecond < 4) return 'Breeze';
  if (metersPerSecond < 8) return 'Fresh';
  return 'Strong';
}

function displayWoundPart(value: string): string {
  return value.replaceAll('-', ' ');
}

function leadershipTitle(role: string | undefined): string {
  if (role === 'norse-hersir') return 'Hersir';
  if (role === 'norse-retinue-leader' || role === 'frankish-retinue-leader')
    return 'Retinue leader';
  return 'Leader';
}

const scenarioGroups: ScenarioGroup[] = [
  {
    title: 'Skirmishes',
    links: [
      {
        title: '12v12 skirmish',
        href: `${commandArenaHref('skirmish', 12)}${isSkirmishArena && isSpearmanArtPreview ? '&warriorArt=spearman' : ''}`,
        restart: isSkirmishArena && skirmishSize === 12 ? 'Restart 12v12' : undefined,
      },
      {
        title: '40v40 skirmish',
        href: commandArenaHref('skirmish', 40),
        restart: isSkirmishArena && skirmishSize === 40 ? 'Restart 40v40' : undefined,
      },
      ...(!isSpectatorMode
        ? [
            {
              title: 'Watch CPU vs CPU',
              href: '/?mode=command&arena=skirmish&spectate=1',
            },
          ]
        : []),
      {
        title: 'Combined skirmish',
        href: combinedSkirmishHref(combinedSkirmishSize),
        restart: isCombinedSkirmishArena ? 'Restart combined skirmish' : undefined,
      },
      scenario('Mixed skirmish', 'ranged-skirmish', isRangedSkirmish, 'Restart mixed skirmish'),
      scenario('Fog skirmish', 'perception-skirmish', isPerceptionSkirmish, 'Restart fog skirmish'),
      scenario(
        'Frankish Estate',
        'frankish-estate',
        isFrankishEstateArena && !isFrankishArchersArena,
      ),
      scenario('Frankish Estate Archers', 'frankish-archers', isFrankishArchersArena),
      scenario('Cliff Hamlet', 'cliff-hamlet', isCliffHamletArena),
      scenario(
        'Cliff Hamlet Hillside',
        CLIFF_HAMLET_HILLSIDE_SCENARIO_ID,
        isCliffHamletHillsideArena,
      ),
      scenario('Hamlet Yard', HAMLET_YARD_SCENARIO_ID, isHamletYardArena),
      scenario('Crossroads Inn', CROSSROADS_INN_SCENARIO_ID, isCrossroadsInnArena),
      scenario('Causeway and Ford', BRIDGE_FORD_SCENARIO_ID, isBridgeFordArena),
      scenario('Marsh Basin', MARSH_BASIN_SCENARIO_ID, isMarshBasinArena),
      scenario('Abandoned Village', ABANDONED_VILLAGE_SCENARIO_ID, isAbandonedVillageArena),
      scenario('Old Cemetery', OLD_CEMETERY_SCENARIO_ID, isOldCemeteryArena),
      scenario('Inhabited Village', INHABITED_VILLAGE_SCENARIO_ID, isInhabitedVillageArena),
      scenario('Reedwater ford', 'ford', isFordArena),
      scenario('Timber Gate', 'structures', isStructuresArena),
      scenario('Firelight at Timber Gate', 'fire-lighting', isFireLightingArena),
    ],
  },
  {
    title: 'Training grounds',
    links: [
      { title: 'Tactical sandbox', href: commandArenaHref() },
      scenario('Chokepoint training', 'chokepoint', isChokepointArena),
      scenario('Traffic training', 'traffic', isTrafficArena),
      scenario('Melee duel', 'duel', isDuelArena, 'Restart duel'),
      scenario('Shieldwall drill', 'shieldwall', isShieldwallArena, 'Restart shieldwall drill'),
      scenario('Morale drill', 'morale', isMoraleArena, 'Restart morale drill'),
      scenario('Archery drill', 'ranged', isRangedDrill, 'Restart archery drill'),
      scenario('Sight drill', 'perception', isPerceptionDrill, 'Restart sight drill'),
      scenario('Listening Yard', 'listening-yard', isListeningYardArena),
      scenario('Voice Yard', 'voice-yard', isVoiceYardArena),
      scenario('Messenger Gate', 'messenger-gate', isMessengerGateArena),
      scenario('Messenger Pursuit', 'messenger-pursuit', isMessengerPursuitArena),
      scenario('Messenger Return', 'messenger-lifecycle', isMessengerLifecycleArena),
      scenario('Messenger Regroup', 'messenger-regroup', isMessengerRegroupArena),
      scenario('Messenger Succession', 'messenger-succession', isMessengerSuccessionArena),
      scenario('CPU Messenger', 'messenger-cpu', isMessengerCpuArena),
      scenario('Clearance Trial', 'clearance-trial', isClearanceTrial),
      scenario('Formation Contact', 'formation-contact', isFormationContactArena),
      scenario('Turning Yard', 'turning-yard', isTurningYard),
      scenario('Engagement Stances', 'engagement-stance', isEngagementStanceArena),
      scenario('Guard Trial', 'guard-trial', isLocalGuardArena),
      scenario('Active Defense', 'active-defense', isActiveDefenseArena),
      scenario('Evasion Trial', 'evasion-trial', isEvasionArena),
      scenario('Charge Trial', 'infantry-charge', isInfantryChargeArena),
      scenario('Weapon Loss', 'weapon-loss', isWeaponLossArena),
      scenario('Wound Timing', 'wound-timing', isWoundTimingArena),
      scenario('Leg Wound', FRESH_LEG_WOUND_SCENARIO_ID, isFreshLegWoundArena),
      scenario('Wound Interruption', WOUND_INTERRUPTION_SCENARIO_ID, isWoundInterruptionArena),
      scenario('Wound Response', WOUND_RESPONSE_SCENARIO_ID, isWoundResponseArena),
      scenario('Wound Morale', WOUND_MORALE_SCENARIO_ID, isWoundMoraleArena),
      scenario(
        'Bow Wound Interruption',
        BOW_WOUND_INTERRUPTION_SCENARIO_ID,
        isBowWoundInterruptionArena,
      ),
      scenario('Critical Impact', CRITICAL_IMPACT_SCENARIO_ID, isCriticalImpactArena),
      scenario('Shield Grip', SHIELD_GRIP_SCENARIO_ID, isShieldGripArena),
      scenario('Shield Drop', SHIELD_DROP_SCENARIO_ID, isShieldDropArena),
      scenario('Shield Recovery', SHIELD_PICKUP_SCENARIO_ID, isShieldPickupArena),
      scenario('Weapon Recovery', 'weapon-pickup', isWeaponPickupArena),
      scenario('Last Arrow', 'last-arrow', isLastArrowArena),
      scenario('Volley Yard', 'volley-yard', isVolleyYardArena),
      scenario('Melee Timing', 'melee-cadence', isMeleeCadenceArena),
    ],
  },
  {
    title: 'Terrain and weather',
    links: [
      scenario('Ridge and Grove', 'terrain-sight', isTerrainSightArena),
      scenario('Ridge and Fence', 'ridge-fence', isRidgeFenceArena),
      scenario('Wooded Gorge', 'wooded-gorge', isWoodedGorgeArena),
      scenario('Split Rock Shelter', 'split-rock-shelter', isRockShelterArena),
      scenario('Flanking Trial', 'flanking-trial', isFlankingTrial),
      scenario('Cover Route Trial', 'cover-route', isCoverRouteTrial),
      scenario('Barricade Trial', 'barricade-trial', isBarricadeTrial),
      scenario('Stone Gates', 'terrain-traffic', isTerrainTrafficArena),
      scenario('Shallow Crossing', 'shallow-crossing', isShallowCrossingArena),
      scenario('Shifting Crossing', 'shifting-crossing', isShiftingCrossingArena),
      scenario('Return Crossing', 'return-crossing', isReturnCrossingArena),
      scenario('Timber Ford', 'timber-ford', isTimberFordArena),
      scenario('Shifting Traffic', 'shifting-traffic', isShiftingTrafficArena),
      scenario('Weather field', 'weather', isWeatherArena, 'Restart weather field'),
      scenario('Weather ford', 'weather-ford', isWeatherFordArena, 'Restart weather ford'),
      scenario('Winter Meadow', 'winter-meadow', isWinterMeadowArena),
      scenario(
        'Raised Deck',
        'raised-deck',
        isRaisedDeckArena &&
          !isRaisedBridgeArena &&
          !isRaisedDeckGroupsArena &&
          !isRaisedDeckStairArena &&
          !isRaisedDeckRampArena &&
          !isRaisedDeckCombatArena,
      ),
      scenario('Raised Deck formations', 'raised-deck-groups', isRaisedDeckGroupsArena),
      scenario('Raised Deck stair exchange', 'raised-deck-stair-exchange', isRaisedDeckStairArena),
      scenario('Raised Deck ramp', 'raised-deck-ramp', isRaisedDeckRampArena),
      scenario(
        'Raised Bridge',
        RAISED_BRIDGE_SCENARIO_ID,
        isRaisedBridgeArena && !isRaisedBridgeCompanyArena && !isRaisedBridgeRankArena,
      ),
      scenario(
        'Raised Bridge formation',
        RAISED_BRIDGE_COMPANY_SCENARIO_ID,
        isRaisedBridgeCompanyArena,
      ),
      scenario(
        'Raised Bridge rank',
        RAISED_BRIDGE_RANK_SCENARIO_ID,
        isRaisedBridgeRankArena && !isRaisedBridgeRankWaypointsArena,
      ),
      scenario(
        'Raised Bridge rank waypoints',
        RAISED_BRIDGE_RANK_WAYPOINTS_SCENARIO_ID,
        isRaisedBridgeRankWaypointsArena,
      ),
      scenario(
        'Raised Deck combat',
        'raised-deck-combat',
        isRaisedDeckCombatArena && !isTowerArena && !isRockShelterArena,
      ),
      scenario(
        'Watchtower',
        'watchtower',
        isTowerArena && !isTowerCompaniesArena && !isKnightsTowerArena,
      ),
      scenario('Watchtower companies', 'watchtower-companies', isTowerCompaniesArena),
      scenario('Knight’s Tower', KNIGHTS_TOWER_SCENARIO_ID, isKnightsTowerArena),
      scenario('Ember Meadow', 'fire', isFireArena),
    ],
  },
  {
    title: 'Animals and transport',
    links: [
      {
        title: 'Free animals drill',
        href: freeAnimalHref(animalDrill),
        restart: isFreeAnimalsArena ? 'Restart free animals drill' : undefined,
      },
      scenario('Dromedary Yard', 'dromedary', isDromedaryArena),
      scenario('Nile water delivery', 'water-delivery', isPackDeliveryArena),
      scenario('Mounted trial', 'mounted-horses', isMountedHorsesArena, 'Restart mounted trial'),
      scenario('Mounted Charge', 'mounted-charge', isMountedChargeArena),
      scenario('Mounted ford', 'mounted-ford', isMountedFordArena, 'Restart mounted ford'),
      scenario('Mounted Passage', 'mounted-passage', isMountedPassageArena),
      scenario('Draft transport', 'draft-transport', isDraftTransportArena, 'Restart draft trial'),
      scenario('Ferry drill', 'ferry', isPassengerFerryArena, 'Restart ferry drill'),
      scenario('Cargo shuttle', 'ferry-cargo', isFerryCargoArena, 'Restart cargo shuttle'),
      scenario('Riverbank Port', RIVERBANK_PORT_SCENARIO_ID, isRiverbankPortArena),
      scenario('Reed Shoal passage', 'ferry-route', isFerryRouteArena, 'Restart Reed Shoal'),
      scenario('Quay Fire evacuation', 'ferry-fire', isFerryFireArena, 'Restart Quay Fire'),
      scenario('Midchannel Rescue', 'ferry-rescue', isFerryRescueArena),
      scenario(
        'Contested crossing',
        'ferry-contested',
        isFerryContestedArena,
        'Restart contested crossing',
      ),
      scenario('War dog trial', 'war-dogs', isWarDogsArena, 'Restart war dog trial'),
    ],
  },
];
const activeScenario = isCustomArena
  ? { href: commandArenaHref('custom'), restart: 'Restart scenario' }
  : (scenarioGroups.flatMap(({ links }) => links).find(({ restart }) => restart) ?? {
      href: commandArenaHref(),
      restart: 'Restart drill',
    });

function groupTitle(groupId: string): string {
  if (!isFrankishEstateArena) return groupId;
  const faction = groupId.startsWith('hill-') ? 'Hill' : 'Reed';
  const role = groupId.endsWith('-reserve')
    ? isFrankishArchersArena
      ? 'archers'
      : 'reserve'
    : 'wall';
  return `${faction} retinue · ${role}`;
}

type CustomBattle = { configuration: SandboxConfiguration; scenario: Scenario };

interface CampaignBattleContext {
  save: CampaignSave;
  attemptId: string;
  battleId: string;
  scenario: Scenario;
}

type CampaignPersistence =
  | { status: 'idle' }
  | { status: 'saving' }
  | { status: 'saved' }
  | { status: 'error'; message: string };

function campaignVersion(save: CampaignSave) {
  return { runId: save.runId, revision: save.revision };
}

function CampaignLaunchError({ message }: { message: string }) {
  return (
    <main className="command-preview">
      <header className="command-preview__header">
        <div>
          <a className="command-preview__back" href="/?mode=campaign">
            ← Reed March
          </a>
          <h1>Campaign battle unavailable</h1>
        </div>
      </header>
      <div className="command-preview__error" role="alert">
        <p>{message}</p>
        <p>Return to the campaign journal to continue with the current chapter.</p>
      </div>
    </main>
  );
}

function validateCampaignUrl(save: CampaignSave, attemptId: string): CampaignBattleContext {
  const allowed = new Set(['mode', 'arena', 'campaignRun', 'campaignAttempt', 'renderer']);
  for (const [name] of query) {
    if (!allowed.has(name)) throw new Error(`Campaign battles do not accept the “${name}” option.`);
  }
  for (const name of ['mode', 'arena', 'campaignRun', 'campaignAttempt', 'renderer']) {
    if (query.getAll(name).length > 1)
      throw new Error(`Campaign battle option “${name}” must appear only once.`);
  }
  if (query.get('mode') !== 'command') throw new Error('Campaign battles require command mode.');
  const renderer = query.get('renderer');
  if (renderer !== null && renderer !== 'webgl')
    throw new Error('Campaign battles accept only the WebGL renderer override.');
  if (save.runId !== campaignRunId) throw new Error('This campaign run is no longer current.');
  const attempt = save.attempt;
  if (!attempt || attempt.attemptId !== attemptId)
    throw new Error('This chapter attempt is stale or no longer available.');
  if (attempt.status !== 'ready')
    throw new Error('This chapter attempt is already active. Restart it from Reed March.');
  const chapter = campaignChapter(attempt.chapterId);
  if (query.get('arena') !== chapter.arena)
    throw new Error('The campaign arena was changed from its authored chapter.');
  const scenario = createCampaignScenario(attempt.chapterId);
  if (scenario.scenarioId !== chapter.scenarioId || scenario.rulesetId !== chapter.rulesetId)
    throw new Error('The authored campaign scenario no longer matches its manifest.');
  return { save, attemptId, battleId: attempt.battleId, scenario };
}

function CampaignBattleLaunch({ runId, attemptId }: { runId: string; attemptId: string }) {
  const [context, setContext] = useState<CampaignBattleContext | null>(null);
  const [launchError, setLaunchError] = useState('');
  const [persistence, setPersistence] = useState<CampaignPersistence>({
    status: 'idle',
  });
  const terminalObservationRef = useRef<FactionObservation | null>(null);
  const completingRef = useRef(false);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const stored = await readCampaign();
        if (stored.status !== 'ready')
          throw new Error(
            stored.status === 'recovery'
              ? stored.reason
              : 'No Reed March campaign is available for this battle.',
          );
        if (stored.save.runId !== runId) throw new Error('This campaign run has been replaced.');
        const prepared = validateCampaignUrl(stored.save, attemptId);
        const claimed = await claimAttempt(campaignVersion(stored.save), attemptId);
        if (!active) return;
        setContext({ ...prepared, save: claimed });
      } catch (failure) {
        if (active)
          setLaunchError(failure instanceof Error ? failure.message : 'Campaign claim failed.');
      }
    })();
    return () => {
      active = false;
    };
  }, [attemptId, runId]);

  const persistTerminal = useCallback(
    async (observation?: FactionObservation) => {
      const terminal = observation ?? terminalObservationRef.current;
      if (!context || !terminal || completingRef.current) return;
      terminalObservationRef.current = terminal;
      completingRef.current = true;
      setPersistence({ status: 'saving' });
      try {
        await completeAttempt(campaignVersion(context.save), context.attemptId, terminal);
        setPersistence({ status: 'saved' });
      } catch (failure) {
        setPersistence({
          status: 'error',
          message:
            failure instanceof Error ? failure.message : 'The campaign result was not saved.',
        });
      } finally {
        completingRef.current = false;
      }
    },
    [context],
  );

  if (launchError) return <CampaignLaunchError message={launchError} />;
  if (!context)
    return (
      <main className="command-preview">
        <p role="status">Claiming the Reed March chapter…</p>
      </main>
    );
  return (
    <CommandBattle
      customBattle={null}
      campaignBattle={context}
      campaignPersistence={persistence}
      onCampaignTerminal={persistTerminal}
      onRetryCampaign={() => void persistTerminal()}
    />
  );
}

function loadCustomBattle(): CustomBattle | { errors: readonly string[] } | null {
  if (!isCustomArena) return null;
  try {
    const configuration = readActiveSandbox();
    if (!configuration)
      return {
        errors: ['Choose Play battle in Scenario setup to start a custom battle in this tab.'],
      };
    return { configuration, scenario: createSandboxScenario(configuration) };
  } catch (error) {
    return { errors: sandboxErrorDetails(error) };
  }
}

export function CommandPreview() {
  const [customBattle] = useState(loadCustomBattle);
  if (hasCampaignQuery) {
    if (!campaignRunId || !campaignAttemptId)
      return <CampaignLaunchError message="The campaign battle link is incomplete." />;
    return <CampaignBattleLaunch runId={campaignRunId} attemptId={campaignAttemptId} />;
  }
  if (customBattle && 'errors' in customBattle) {
    return (
      <main className="command-preview">
        <header className="command-preview__header">
          <div>
            <h1>Custom battle unavailable</h1>
            <a className="command-preview__back" href={sandboxHref('setup')}>
              Open Scenario setup
            </a>
          </div>
        </header>
        <div className="command-preview__error" role="alert">
          <p>Return to Scenario setup to edit or import a valid setup.</p>
          <ul>
            {customBattle.errors.map((error, index) => (
              <li key={index}>{error}</li>
            ))}
          </ul>
        </div>
      </main>
    );
  }
  return <CommandBattle customBattle={customBattle} />;
}

function CommandBattle({
  customBattle,
  campaignBattle,
  campaignPersistence = { status: 'idle' },
  onCampaignTerminal,
  onRetryCampaign,
}: {
  customBattle: CustomBattle | null;
  campaignBattle?: CampaignBattleContext;
  campaignPersistence?: CampaignPersistence;
  onCampaignTerminal?: (observation: FactionObservation) => void;
  onRetryCampaign?: () => void;
}) {
  const customConfiguration = customBattle?.configuration;
  const workerRef = useRef<Worker | null>(null);
  const requestIdRef = useRef(0);
  const battleIdRef = useRef('');
  const rateRef = useRef<BattleRate | null>(null);
  const resumeRateRef = useRef<Exclude<BattleRate, 0>>(1);
  const selectedGroupIdRef = useRef('');
  const selectedEntityIdRef = useRef<string | null>(null);
  const selectionClearedRef = useRef(false);
  const additionalGroupIdsRef = useRef<string[]>([]);
  const spearmanSelectionPendingRef = useRef(isSpearmanArtPreview);
  const observationRef = useRef<FactionObservation | null>(null);
  const {
    enemyAim,
    fieldOrderNotice,
    setFieldOrderNotice,
    cancelEnemyClick,
    flushPendingEnemyClick,
    clearEnemyAim,
    reconcileEnemyAim,
    toggleEnemyAim,
    clickEnemy,
  } = useEnemyTargeting();
  const routePreviewRef = useRef<DisplayedRoutePreview | null>(null);
  const lifecyclesRef = useRef<LifecycleEntry[]>([]);
  const campaignTerminalSentRef = useRef(false);
  const [status, setStatus] = useState<ConnectionStatus>('initializing');
  const [error, setError] = useState('');
  const [observation, setObservation] = useState<FactionObservation | null>(null);
  const [terrainModel, setTerrainModel] = useState<TerrainModel | null>(null);
  const [clock, setClock] = useState<ClockStatus | null>(null);
  const [viewFactionId, setViewFactionId] = useState<'reed' | 'hill'>('reed');
  const [selectedGroupId, setSelectedGroupId] = useState('');
  const [selectedEntityId, setSelectedEntityId] = useState<string | null>(null);
  const [weaponChoice, setWeaponChoice] = useState<WeaponChoice | null>(null);
  const [shieldChoice, setShieldChoice] = useState<ShieldChoice | null>(null);
  const [additionalGroupIds, setAdditionalGroupIds] = useState<string[]>([]);
  const [measuredRate, setMeasuredRate] = useState<number | null>(null);
  const [remoteDelivery, setRemoteDelivery] = useState<'voice' | 'courier'>('voice');
  const [destinationX, setDestinationX] = useState(
    isRaisedBridgeArena
      ? String(RAISED_BRIDGE_DECK_DESTINATION.x)
      : isRaisedDeckArena
        ? String(RAISED_DECK_DESTINATION.x)
        : isWinterMeadowArena
          ? String(WINTER_MARCH_DESTINATION.x)
          : isCrossingArena
            ? String(terrainGateOpeningOrders[0].destinationMeters.x)
            : isMessengerArena
              ? String(messengerOpeningDestination.x)
              : isVoiceYardArena
                ? String(VOICE_DRILL_DESTINATION.x)
                : isDraftTransportArena
                  ? String(DRAFT_TARGET.x)
                  : isMountedChargeArena
                    ? String(mountedChargeTarget.x)
                    : isMountedHorsesArena
                      ? String(MOUNTED_TARGET.x)
                      : isMountedFordArena
                        ? String(MOUNTED_FORD_TARGET.x)
                        : isBarricadeTrial
                          ? String(BARRICADE_DESTINATION.x)
                          : String(isFreshLegWoundArena ? FRESH_LEG_WOUND_DESTINATION.x : 0),
  );
  const [destinationZ, setDestinationZ] = useState(
    isRaisedBridgeArena
      ? String(
          (isRaisedBridgeRankArena
            ? RAISED_BRIDGE_RANK_NORTH_DESTINATION
            : isRaisedBridgeCompanyArena
              ? RAISED_BRIDGE_NORTH_DESTINATION
              : RAISED_BRIDGE_DECK_DESTINATION
          ).z,
        )
      : isRaisedDeckArena
        ? String(RAISED_DECK_DESTINATION.z)
        : isWinterMeadowArena
          ? String(WINTER_MARCH_DESTINATION.z)
          : isCrossingArena
            ? String(terrainGateOpeningOrders[0].destinationMeters.z)
            : isMessengerArena
              ? String(messengerOpeningDestination.z)
              : isVoiceYardArena
                ? String(VOICE_DRILL_DESTINATION.z)
                : isDraftTransportArena
                  ? String(DRAFT_TARGET.z)
                  : isMountedChargeArena
                    ? String(mountedChargeTarget.z)
                    : isMountedHorsesArena
                      ? String(MOUNTED_TARGET.z)
                      : isMountedFordArena
                        ? String(MOUNTED_FORD_TARGET.z)
                        : isBarricadeTrial
                          ? String(BARRICADE_DESTINATION.z)
                          : String(isFreshLegWoundArena ? FRESH_LEG_WOUND_DESTINATION.z : 0),
  );
  const [destinationSurfaceId, setDestinationSurfaceId] = useState('ground');
  const [lifecycles, setLifecycles] = useState<LifecycleEntry[]>([]);
  const [splitSelection, setSplitSelection] = useState<{
    groupId: string;
    groupRevision: number;
    memberIds: string[];
  } | null>(null);
  const [newGroupSuffixInput, setNewGroupSuffixInput] = useState<string | null>(null);
  const [mergeSourceGroupIdInput, setMergeSourceGroupIdInput] = useState('');
  const [formationDraft, setFormationDraft] = useState<FormationDraft | null>(null);
  const [displayedRoutePreview, setDisplayedRoutePreview] = useState<DisplayedRoutePreview | null>(
    null,
  );
  const [waypointDraft, setWaypointDraft] = useState<WaypointDraft | null>(null);

  const clearGroupSelection = useCallback(() => {
    cancelEnemyClick();
    clearEnemyAim();
    setFieldOrderNotice('');
    selectionClearedRef.current = true;
    selectedGroupIdRef.current = '';
    selectedEntityIdRef.current = null;
    additionalGroupIdsRef.current = [];
    routePreviewRef.current = null;
    setSelectedGroupId('');
    setSelectedEntityId(null);
    setAdditionalGroupIds([]);
    setDisplayedRoutePreview(null);
    setWaypointDraft(null);
    setSplitSelection(null);
  }, [cancelEnemyClick, clearEnemyAim, setFieldOrderNotice]);

  const send = useCallback(
    (payload: WorkerRequestPayload) => {
      const worker = workerRef.current;
      if (!worker) return;
      if (payload.kind === 'set-rate' && rateRef.current === 0 && payload.rate !== 0) {
        flushPendingEnemyClick();
      }
      if (!isSpectatorMode && payload.kind === 'set-rate' && payload.rate !== 0) {
        const tick = observationRef.current?.tick ?? 0;
        const pauseAtTick = trialPauseTicks.find((checkpoint) => checkpoint > tick);
        if (pauseAtTick !== undefined) payload = { ...payload, pauseAtTick };
      }
      requestIdRef.current += 1;
      const request: WorkerRequest = {
        schemaVersion: 1,
        messageKind: 'request',
        requestId: `ui-${requestIdRef.current}`,
        payload,
      };
      worker.postMessage(request);
    },
    [flushPendingEnemyClick],
  );

  useEffect(() => {
    const previousTitle = document.title;
    document.title = `Shieldwall — ${customConfiguration?.name ?? 'Training skirmish'}`;
    const worker = new Worker(new URL('../simulation.worker.ts', import.meta.url), {
      type: 'module',
    });
    workerRef.current = worker;
    const battleId = campaignBattle?.battleId ?? crypto.randomUUID();
    battleIdRef.current = battleId;
    let rateSample: {
      tick: number;
      timeMs: number;
      requestedRate: BattleRate;
    } | null = null;

    const applySnapshot = (nextObservation: FactionObservation, nextClock: ClockStatus) => {
      const previousObservation = observationRef.current;
      if (nextObservation.battleId !== previousObservation?.battleId) {
        setTerrainModel(
          nextObservation.terrain && nextObservation.arenaBoundsMeters
            ? new TerrainModel(nextObservation.arenaBoundsMeters, nextObservation.terrain)
            : null,
        );
      }
      observationRef.current = nextObservation;
      setObservation(nextObservation);
      setClock(nextClock);
      if (
        onCampaignTerminal &&
        nextObservation.battleOutcome?.status !== undefined &&
        nextObservation.battleOutcome.status !== 'ongoing' &&
        !campaignTerminalSentRef.current
      ) {
        campaignTerminalSentRef.current = true;
        onCampaignTerminal(nextObservation);
      }
      rateRef.current =
        nextObservation.battleOutcome && nextObservation.battleOutcome.status !== 'ongoing'
          ? null
          : nextClock.requestedRate;
      if (nextClock.requestedRate !== 0) resumeRateRef.current = nextClock.requestedRate;
      const selectedEntityGroup = nextObservation.ownGroups.find((group) =>
        group.memberIds.includes(selectedEntityIdRef.current ?? ''),
      );
      const retainedGroup = nextObservation.ownGroups.find(
        ({ groupId }) => groupId === selectedGroupIdRef.current,
      );
      const additionalGroups = additionalGroupIdsRef.current.filter((id) =>
        nextObservation.ownGroups.some(({ groupId }) => groupId === id),
      );
      const fallbackGroup = nextObservation.ownGroups.find(
        ({ groupId }) =>
          groupId !== nextObservation.commander?.groupId &&
          groupId !== nextObservation.courier?.groupId,
      );
      const nextSelectedGroupId = selectionClearedRef.current
        ? ''
        : (selectedEntityGroup?.groupId ??
          retainedGroup?.groupId ??
          additionalGroups[0] ??
          fallbackGroup?.groupId ??
          nextObservation.ownGroups[0]?.groupId ??
          '');
      const nextAdditionalGroups = additionalGroups.filter((id) => id !== nextSelectedGroupId);
      reconcileEnemyAim(nextObservation, nextSelectedGroupId, nextAdditionalGroups);
      if (nextAdditionalGroups.length !== additionalGroupIdsRef.current.length) {
        additionalGroupIdsRef.current = nextAdditionalGroups;
        setAdditionalGroupIds(nextAdditionalGroups);
      }
      const selectSpearman =
        spearmanSelectionPendingRef.current &&
        nextObservation.ownEntities.some((entity) => entity.entityId === 'reed-wall-1');
      if (selectSpearman) spearmanSelectionPendingRef.current = false;
      const nextSelectedEntityId = selectedEntityGroup
        ? selectedEntityIdRef.current
        : selectSpearman
          ? 'reed-wall-1'
          : null;
      selectedGroupIdRef.current = nextSelectedGroupId;
      selectedEntityIdRef.current = nextSelectedEntityId;
      setSelectedGroupId(nextSelectedGroupId);
      setSelectedEntityId(nextSelectedEntityId);
      const currentPreview = routePreviewRef.current;
      const currentGroup = nextObservation.ownGroups.find(
        ({ groupId }) => groupId === nextSelectedGroupId,
      );
      setWaypointDraft((draft) =>
        draft &&
        currentGroup?.groupId === draft.groupId &&
        currentGroup.revision === draft.groupRevision &&
        (!nextObservation.battleOutcome || nextObservation.battleOutcome.status === 'ongoing') &&
        (canPlanGroundWaypoints(nextObservation, currentGroup) ||
          (!nextAdditionalGroups.length &&
            canPlanSupportedWaypoints(nextObservation, currentGroup)))
          ? draft
          : null,
      );
      const previousSelectedGroup = previousObservation?.ownGroups.find(
        ({ groupId }) => groupId === nextSelectedGroupId,
      );
      const currentMove = currentGroup?.activeOrder;
      const previousSelectedOrder = previousSelectedGroup?.activeOrder;
      const moveCommandId = currentGroup?.movement?.commandId;
      const previousWaypoints =
        previousSelectedOrder?.kind === 'move' &&
        moveCommandId === previousSelectedGroup?.movement?.commandId
          ? previousSelectedOrder.remainingWaypointsMeters
          : undefined;
      const continuedAtNewStop =
        moveCommandId !== undefined &&
        moveCommandId === previousSelectedGroup?.movement?.commandId &&
        currentMove?.kind === 'move' &&
        previousSelectedOrder?.kind === 'move' &&
        nextObservation.courier?.groupId !== currentGroup?.groupId &&
        (currentMove.destinationMeters.x !== previousSelectedOrder.destinationMeters.x ||
          currentMove.destinationMeters.z !== previousSelectedOrder.destinationMeters.z ||
          currentMove.destinationFacingRadians !== previousSelectedOrder.destinationFacingRadians ||
          currentMove.destinationSurfaceId !== previousSelectedOrder.destinationSurfaceId);
      const queuedStopsChanged =
        currentMove?.kind === 'move' &&
        (previousWaypoints?.length !== currentMove.remainingWaypointsMeters?.length ||
          previousWaypoints?.some(({ x, z, facingRadians, surfaceId }, index) => {
            const stop = currentMove.remainingWaypointsMeters?.[index];
            return (
              !stop ||
              x !== stop.x ||
              z !== stop.z ||
              facingRadians !== stop.facingRadians ||
              surfaceId !== stop.surfaceId
            );
          }));
      const currentPreviewIsWaypointRoute =
        currentPreview?.waypointRoute && currentPreview.commandId === moveCommandId;
      const liveWaypointRoute = lifecyclesRef.current.some(
        ({ command }) =>
          command.commandId === moveCommandId &&
          (command.order.kind === 'queue-waypoint' || command.order.kind === 'queue-attack'),
      );
      if (
        currentGroup &&
        currentMove?.kind === 'move' &&
        moveCommandId &&
        currentGroup.movement?.status !== 'arrived' &&
        (currentMove.remainingWaypointsMeters ||
          currentMove.destinationFacingRadians !== undefined ||
          previousWaypoints ||
          continuedAtNewStop ||
          liveWaypointRoute ||
          currentPreviewIsWaypointRoute) &&
        currentPreview?.source !== 'draft' &&
        (currentPreview?.commandId !== moveCommandId ||
          currentPreview.groupRevision !== currentGroup.revision ||
          continuedAtNewStop ||
          queuedStopsChanged ||
          movementRosterChanged(currentGroup, previousSelectedGroup)) &&
        !lifecyclesRef.current.some(
          ({ command, outcome }) =>
            command.groupId === currentGroup.groupId &&
            command.groupRevision === currentGroup.revision &&
            command.commandId !== moveCommandId &&
            (!outcome || outcome.status === 'accepted') &&
            replacesMovePreview(command.order) &&
            !isRemoteOrderForGroup(nextObservation, currentGroup.groupId, command.order),
        )
      ) {
        const preview = calculateMovePreview(
          nextObservation,
          currentGroup.groupId,
          currentMove.destinationMeters,
          currentMove.destinationSurfaceId,
          currentMove.remainingWaypointsMeters,
          currentMove.destinationFacingRadians,
        );
        const display: DisplayedRoutePreview | null = preview
          ? {
              preview,
              groupId: currentGroup.groupId,
              groupRevision: currentGroup.revision,
              source: 'move',
              commandId: moveCommandId,
              waypointRoute: true,
            }
          : null;
        routePreviewRef.current = display;
        setDisplayedRoutePreview(display);
      } else if (currentPreview) {
        const previewedGroup = nextObservation.ownGroups.find(
          (group) => group.groupId === currentPreview.groupId,
        );
        const previousGroup = previousObservation?.ownGroups.find(
          (group) => group.groupId === currentPreview.groupId,
        );
        const activeMove = previewedGroup?.activeOrder;
        const arrivedAtPreviewDestination =
          currentPreview.source === 'move' &&
          previewedGroup?.movement?.status === 'arrived' &&
          (activeMove?.kind !== 'move' || !activeMove.remainingWaypointsMeters) &&
          (currentPreview.commandId === undefined ||
            previewedGroup.movement.commandId === currentPreview.commandId);
        const runnerRouteChanged =
          nextObservation.courier?.groupId === currentPreview.groupId &&
          previousGroup?.activeOrder.kind === 'move' &&
          (previewedGroup?.activeOrder.kind === 'hold' ||
            (previewedGroup?.activeOrder.kind === 'move' &&
              (previousGroup.activeOrder.destinationMeters.x !==
                previewedGroup.activeOrder.destinationMeters.x ||
                previousGroup.activeOrder.destinationMeters.z !==
                  previewedGroup.activeOrder.destinationMeters.z)));
        const deliveryChangedPreview =
          nextObservation.commander !== undefined &&
          currentPreview.source === 'move' &&
          currentPreview.commandId !== undefined &&
          currentPreview.commandId === previousGroup?.movement?.commandId &&
          (previousGroup.movement.commandId !== previewedGroup?.movement?.commandId ||
            runnerRouteChanged);
        const installedPreviewWasReplaced =
          currentPreview.source === 'move' &&
          currentPreview.commandId !== undefined &&
          currentPreview.commandId === previousGroup?.movement?.commandId &&
          (currentPreview.commandId !== previewedGroup?.movement?.commandId ||
            (supportsMountedPassageWaypoints(nextObservation.rulesetId) &&
              previousGroup.activeOrder.kind === 'move' &&
              activeMove?.kind !== 'move'));
        if (deliveryChangedPreview && previewedGroup) {
          const replacementIntent =
            previewedGroup.activeOrder.kind === 'move' &&
            previewedGroup.movement?.status !== 'arrived'
              ? previewedGroup.activeOrder.destinationMeters
              : null;
          const replacementPreview = replacementIntent
            ? calculateMovePreview(
                nextObservation,
                previewedGroup.groupId,
                replacementIntent,
                activeMove?.kind === 'move' ? activeMove.destinationSurfaceId : undefined,
                activeMove?.kind === 'move' ? activeMove.remainingWaypointsMeters : undefined,
                activeMove?.kind === 'move' ? activeMove.destinationFacingRadians : undefined,
              )
            : null;
          const replacementDisplay = replacementPreview
            ? {
                preview: replacementPreview,
                groupId: previewedGroup.groupId,
                groupRevision: previewedGroup.revision,
                source: 'move' as const,
                commandId: previewedGroup.movement?.commandId,
                waypointRoute:
                  activeMove?.kind === 'move' &&
                  (Boolean(activeMove.remainingWaypointsMeters) ||
                    activeMove.destinationFacingRadians !== undefined),
              }
            : null;
          routePreviewRef.current = replacementDisplay;
          setDisplayedRoutePreview(replacementDisplay);
        } else if (
          (nextObservation.battleOutcome !== undefined &&
            nextObservation.battleOutcome.status !== 'ongoing') ||
          nextSelectedGroupId !== currentPreview.groupId ||
          previewedGroup?.revision !== currentPreview.groupRevision ||
          movementRosterChanged(previewedGroup, previousGroup) ||
          installedPreviewWasReplaced ||
          arrivedAtPreviewDestination
        ) {
          routePreviewRef.current = null;
          setDisplayedRoutePreview(null);
        }
      }
      const nowMs = performance.now();
      if (nextClock.requestedRate === 0 || nextClock.suspended) {
        rateSample = null;
        setMeasuredRate(0);
      } else if (
        rateSample === null ||
        rateSample.requestedRate !== nextClock.requestedRate ||
        nextClock.discontinuity
      ) {
        rateSample = {
          tick: nextObservation.tick,
          timeMs: nowMs,
          requestedRate: nextClock.requestedRate,
        };
        setMeasuredRate(null);
      } else if (nowMs - rateSample.timeMs >= 500) {
        setMeasuredRate(
          ((nextObservation.tick - rateSample.tick) * 1000) /
            (nextObservation.tickHz * (nowMs - rateSample.timeMs)),
        );
        rateSample = {
          tick: nextObservation.tick,
          timeMs: nowMs,
          requestedRate: nextClock.requestedRate,
        };
      }
    };

    worker.onmessage = (event: MessageEvent<unknown>) => {
      try {
        const response = parseWorkerResponse(event.data);
        const { payload } = response;
        if (payload.kind === 'ready') {
          setStatus('ready');
          applySnapshot(payload.observation, payload.clock);
          return;
        }
        if (payload.kind === 'frame') {
          applySnapshot(payload.observation, payload.clock);
          return;
        }
        if (payload.kind === 'command-outcome') {
          const updated = lifecyclesRef.current.map((entry) =>
            entry.command.commandId === payload.outcome.commandId
              ? { ...entry, outcome: payload.outcome }
              : entry,
          );
          lifecyclesRef.current = updated;
          setLifecycles(updated);
          if (payload.outcome.status === 'executed') {
            const commandId = payload.outcome.commandId;
            setFormationDraft((draft) => (draft?.submittedCommandId === commandId ? null : draft));
          }
          if (payload.outcome.status !== 'accepted') {
            const outcome = payload.outcome;
            setWaypointDraft((draft) =>
              draft?.submittedCommandId === outcome.commandId
                ? outcome.status === 'rejected'
                  ? { ...draft, submittedCommandId: undefined }
                  : null
                : draft,
            );
          }
          const currentPreview = routePreviewRef.current;
          if (
            currentPreview?.commandId === payload.outcome.commandId &&
            (payload.outcome.status === 'cancelled' || payload.outcome.status === 'rejected')
          ) {
            const currentObservation = observationRef.current;
            const currentGroup = currentObservation?.ownGroups.find(
              (group) => group.groupId === currentPreview.groupId,
            );
            const restoredIntent = groupMoveIntent(
              currentGroup,
              updated,
              currentObservation?.commander?.groupId,
              currentObservation?.courier?.groupId,
            );
            const restored =
              currentObservation && restoredIntent
                ? calculateMovePreview(
                    currentObservation,
                    currentPreview.groupId,
                    restoredIntent.destination,
                    restoredIntent.destinationSurfaceId,
                    restoredIntent.remainingWaypoints,
                    restoredIntent.destinationFacingRadians,
                  )
                : null;
            const restoredDisplay =
              restored && currentGroup
                ? {
                    preview: restored,
                    groupId: currentGroup.groupId,
                    groupRevision: currentGroup.revision,
                    source: 'move' as const,
                    commandId: restoredIntent?.commandId,
                    waypointRoute:
                      Boolean(restoredIntent?.remainingWaypoints) ||
                      restoredIntent?.destinationFacingRadians !== undefined,
                  }
                : null;
            routePreviewRef.current = restoredDisplay;
            setDisplayedRoutePreview(restoredDisplay);
          }
          return;
        }
        setError(`${payload.code}: ${payload.message}`);
        rateRef.current = null;
        setStatus('error');
      } catch (failure) {
        setError(
          `Invalid worker response: ${failure instanceof Error ? failure.message : String(failure)}`,
        );
        rateRef.current = null;
        setStatus('error');
      }
    };

    worker.onerror = (event) => {
      setError(event.message || 'The simulation worker stopped unexpectedly.');
      rateRef.current = null;
      setStatus('error');
    };

    const scenario =
      campaignBattle?.scenario ??
      customBattle?.scenario ??
      (isSpectatorMode && isSkirmishArena
        ? createCpuSkirmishScenario(skirmishSize)
        : createCommandScenario());
    const preparedScenario = campaignBattle
      ? scenario
      : {
          ...scenario,
          contactPolicy:
            isSpectatorMode || supportsPerception ? scenario.contactPolicy : contactPolicy,
        };
    if (isSpectatorMode) {
      send({
        kind: 'initialize-spectator',
        battleId,
        scenario: preparedScenario,
        viewFactionId: 'reed',
        includeOwnBloodMarks: true,
        initialRate: 0,
      });
    } else {
      send({
        kind: 'initialize',
        battleId,
        scenario: preparedScenario,
        playerFactionId: 'reed',
        includeMoveFrameFacing: true,
        includeMoveWaypointRefs: true,
        includeOwnBloodMarks: true,
        includeMoveDestinationOffsets: true,
        initialRate: 0,
      });
    }
    if (document.hidden) send({ kind: 'set-suspended', suspended: true });

    const handleVisibilityChange = () => {
      send({ kind: 'set-suspended', suspended: document.hidden });
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.code !== 'Space' || event.repeat || rateRef.current === null) return;
      if (
        event.target instanceof HTMLElement &&
        (event.target.isContentEditable ||
          event.target.closest('dialog[open], summary') ||
          ['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON', 'A'].includes(event.target.tagName))
      )
        return;
      event.preventDefault();
      send({
        kind: 'set-rate',
        rate: rateRef.current === 0 ? resumeRateRef.current : 0,
      });
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('keydown', handleKeyDown);
      workerRef.current = null;
      worker.terminate();
      document.title = previousTitle;
    };
  }, [
    campaignBattle,
    customBattle,
    customConfiguration,
    onCampaignTerminal,
    reconcileEnemyAim,
    send,
  ]);

  const selectedGroup = observation?.ownGroups.find((group) => group.groupId === selectedGroupId);
  const evasionDefender = isEvasionArena
    ? observation?.ownEntities.find(({ entityId }) => entityId === EVASION_DEFENDER_ID)
    : undefined;
  const evasionImpact = isEvasionArena
    ? observation?.meleeEvents?.find(
        ({ attackerId, targetId }) =>
          attackerId === EVASION_ATTACKER_ID && targetId === EVASION_DEFENDER_ID,
      )
    : undefined;
  const woundDefender =
    isWoundTimingArena ||
    isFreshLegWoundArena ||
    isWoundInterruptionArena ||
    isWoundMoraleArena ||
    isBowWoundInterruptionArena ||
    isShieldComparisonArena
      ? observation?.ownEntities.find(({ entityId }) => entityId === ENGAGEMENT_DEFENDER_ID)
      : undefined;
  const woundImpact = woundDefender
    ? observation?.meleeEvents?.find(
        ({ targetId, result, region }) =>
          targetId === woundDefender.entityId && result === 'hit' && region === 'torso',
      )
    : undefined;
  const earlierBruise = woundDefender?.condition?.wounds.find(
    ({ woundId }) => woundId === 'earlier-torso-bruise',
  );
  const woundIncapacity =
    woundDefender?.meleeState?.phase === 'incapacitated'
      ? woundDefender.meleeState.phaseStartedTick
      : undefined;
  const firstWoundTrialContact =
    (isShieldComparisonArena ||
      isFreshLegWoundArena ||
      isWoundInterruptionArena ||
      isWoundMoraleArena) &&
    woundDefender
      ? observation?.meleeEvents?.find(({ targetId }) => targetId === woundDefender.entityId)
      : undefined;
  const woundTrialContactLabel = firstWoundTrialContact
    ? `Tick ${firstWoundTrialContact.tick} · ${firstWoundTrialContact.result.replaceAll('-', ' ')}${firstWoundTrialContact.region ? ` · ${firstWoundTrialContact.region.replaceAll('-', ' ')}` : ''}`
    : '—';
  const firstSpearContact =
    isWoundInterruptionArena && woundDefender
      ? observation?.meleeEvents?.find(({ attackerId }) => attackerId === woundDefender.entityId)
      : undefined;
  const woundMoraleGroup = isWoundMoraleArena
    ? observation?.ownGroups.find(({ groupId }) => groupId === ENGAGEMENT_DEFENDER_GROUP_ID)
    : undefined;
  const bowWoundTrialEvents =
    isBowWoundInterruptionArena && woundDefender ? observation?.rangedEvents : undefined;
  const bowWoundImpact = bowWoundTrialEvents?.find(
    (event) => event.kind === 'impact' && event.targetId === woundDefender?.entityId,
  );
  const bowWoundFirstRelease = bowWoundTrialEvents?.find(
    (event) => event.kind === 'release' && event.shooterId === woundDefender?.entityId,
  );
  const bowWoundReadiness =
    isBowWoundInterruptionArena && woundDefender?.equipment && woundDefender.condition
      ? characterReadiness(
          woundDefender.equipment,
          woundDefender.condition,
          woundDefender.ammunition,
        )
      : undefined;
  const shieldGripReadiness =
    isShieldComparisonArena && woundDefender?.equipment && woundDefender.condition
      ? characterReadiness(
          woundDefender.equipment,
          woundDefender.condition,
          woundDefender.ammunition,
        )
      : undefined;
  const selectedEntity = observation?.ownEntities.find(
    (entity) =>
      entity.entityId === selectedEntityId && selectedGroup?.memberIds.includes(entity.entityId),
  );
  const selectedCadenceImpact =
    isMeleeCadenceArena && selectedEntity
      ? observation?.meleeEvents
          ?.filter(({ attackerId }) => attackerId === selectedEntity.entityId)
          .at(-1)
      : undefined;
  const selectedMembers =
    observation?.ownEntities.filter((entity) =>
      selectedGroup?.memberIds.includes(entity.entityId),
    ) ?? [];
  const mountedRider = selectedMembers.find(canRide);
  const mountedAssociation = observation?.mounts?.find(
    ({ riderEntityId }) => riderEntityId === mountedRider?.entityId,
  );
  const draftDriver = selectedMembers.find(canDrive);
  const visibleHorses =
    observation?.animalContacts?.filter(
      ({ profileId, visibility }) => profileId === 'horse-v1' && visibility === 'visible',
    ) ?? [];
  const riderPending = mountedRider
    ? pendingRideOrder(mountedRider.entityId, lifecycles, observation?.tick ?? 0)
    : undefined;
  function groupWithMember(eligible: (entity: LivingEntity) => boolean): string | undefined {
    if (!observation) return;
    const memberIds = new Set(
      observation.ownEntities.filter(eligible).map(({ entityId }) => entityId),
    );
    return observation.ownGroups.find((group) => group.memberIds.some((id) => memberIds.has(id)))
      ?.groupId;
  }
  const showRiderPanel = showsMountedControls && (!isCombinedSkirmishArena || !!mountedRider);
  const additionalDraftDriver = observation?.ownGroups.some(
    ({ groupId, memberIds }) =>
      additionalGroupIds.includes(groupId) &&
      observation.ownEntities.some(
        (entity) => memberIds.includes(entity.entityId) && canDrive(entity),
      ),
  );
  const showDraftPanel =
    isDraftTransportArena || (isCombinedSkirmishArena && (!!draftDriver || additionalDraftDriver));
  const riderGroupShortcut =
    !isSpectatorMode && showsMountedControls && !mountedRider
      ? groupWithMember(canRide)
      : undefined;
  const driverGroupShortcut =
    !isSpectatorMode && (isDraftTransportArena || isCombinedSkirmishArena) && !draftDriver
      ? groupWithMember(canDrive)
      : undefined;
  const draft =
    observation && selectedGroup && draftDriver
      ? draftSetup(observation, selectedGroup, draftDriver, lifecycles, terrainModel)
      : undefined;
  const draftHarness = draft?.association;
  const draftHorse = draft?.horse;
  const draftVehicle =
    draft?.vehicle ?? (!draftDriver ? observedDraftVehicles(observation)[0] : undefined);
  const ownedFerry = observation?.ferryContacts?.find(
    ({ vesselId, factionId, visibility }) =>
      factionId === observation.factionId &&
      visibility === 'visible' &&
      (!observation.ferryRescue || vesselId === observation.ferryRescue.disabledVesselId),
  );
  const ferryState = ownedFerry?.ownState;
  const ferryManifest = ferryState?.manifest;
  const ferryCondition = ferryState?.status ?? ownedFerry?.status ?? 'intact';
  const ferryDestroyed = ferryCondition === 'destroyed';
  const selectedGroupOwnsFerry = ferryManifest?.groupId === selectedGroup?.groupId;
  const ferryCurrentLanding = observation?.ferryLandings?.find(
    ({ landingId }) => landingId === ferryState?.landingId,
  );
  const ferryCorridor = observation?.ferryCorridors?.find(
    ({ corridorId }) => corridorId === ferryState?.corridorId,
  );
  const ferryPassengerCapacity = Math.min(
    SHUTTLE_FERRY_PROFILE.capacityPassengers,
    ...(observation?.ferryLandings
      ?.filter(({ landingId }) => ferryCorridor?.landingIds.includes(landingId))
      .map(({ shoreSlotsMeters }) => shoreSlotsMeters.length) ?? []),
  );
  const canBoardFerry =
    selectedMembers.length > 0 &&
    selectedMembers.length <= ferryPassengerCapacity &&
    selectedMembers.every((member, index) => {
      const slot = ferryCurrentLanding?.shoreSlotsMeters[index];
      return (
        slot !== undefined &&
        Math.hypot(member.positionMeters.x - slot.x, member.positionMeters.z - slot.z) <=
          SHUTTLE_FERRY_PROFILE.stagingDistanceMeters
      );
    });
  const ferryDestinationLanding = observation?.ferryLandings?.find(
    ({ landingId }) =>
      landingId !== ferryState?.landingId && ferryCorridor?.landingIds.includes(landingId),
  );
  const ferryRouteLegCount = (ferryCorridor?.waypointsMeters?.length ?? 0) + 1;
  const ferryRouteMotion =
    ferryState?.phase === 'blocked'
      ? 'blocked'
      : ferryState?.phase === 'crossing'
        ? ferryState.speedMetersPerSecond <= 0.05
          ? 'turning'
          : 'sailing'
        : 'docked';
  const ferryTransferActive =
    ferryManifest?.phase === 'boarding' ||
    ferryManifest?.phase === 'disembarking' ||
    ferryManifest?.phase === 'awaiting-landing';
  const ownedFerryCargo = observation?.ferryCargoContacts?.find(
    ({ factionId, visibility }) => factionId === observation.factionId && visibility === 'visible',
  );
  const ferryCargoState = ownedFerryCargo?.ownState;
  const ferryCargoTransfer = ferryCargoState?.transfer;
  const ferryCargoTransferActive = ferryCargoTransfer !== undefined;
  const ferryCargoAtLanding =
    ferryCargoState?.location.kind === 'shore' &&
    ferryCargoState.location.landingId === ferryState?.landingId;
  const ferryCargoAboard =
    ferryCargoState?.location.kind === 'aboard' &&
    ferryCargoState.location.vesselId === ownedFerry?.vesselId;
  const ferryCargoCombinedMass =
    (ferryManifest?.passengerMassKilograms ?? 0) +
    (ferryState?.rescuedManifest?.passengerMassKilograms ?? 0) +
    (ferryCargoState?.massKilograms ?? 0);
  const rescueSource = observation?.ferryContacts?.find(
    ({ vesselId }) => vesselId === observation.ferryRescue?.disabledVesselId,
  );
  const rescueRelief = observation?.ferryContacts?.find(
    ({ vesselId }) => vesselId === observation.ferryRescue?.reliefVesselId,
  );
  const rescueSourceState = rescueSource?.ownState;
  const rescueReliefState = rescueRelief?.ownState;
  const rescueReliefManifest = rescueReliefState?.manifest;
  const rescueReliefLanding = observation?.ferryLandings?.find(
    ({ landingId }) => landingId === rescueReliefState?.landingId,
  );
  const rescueReliefPassengerCapacity = Math.min(
    SHUTTLE_FERRY_PROFILE.capacityPassengers,
    rescueReliefLanding?.shoreSlotsMeters.length ?? SHUTTLE_FERRY_PROFILE.capacityPassengers,
  );
  const canBoardRelief =
    selectedMembers.length > 0 &&
    selectedMembers.length <= rescueReliefPassengerCapacity &&
    selectedMembers.every((member, index) => {
      const slot = rescueReliefLanding?.shoreSlotsMeters[index];
      return (
        slot !== undefined &&
        Math.hypot(member.positionMeters.x - slot.x, member.positionMeters.z - slot.z) <=
          SHUTTLE_FERRY_PROFILE.stagingDistanceMeters
      );
    });
  const selectedGroupOwnsRelief = rescueReliefManifest?.groupId === selectedGroup?.groupId;
  const selectedGroupIsStranded = rescueSourceState?.manifest?.groupId === selectedGroup?.groupId;
  const selectedGroupIsRescued =
    rescueReliefState?.rescuedManifest?.groupId === selectedGroup?.groupId;
  const selectedGroupOnFerry =
    isFerryRescuePresentation &&
    selectedGroup !== undefined &&
    observation?.ferryContacts?.some(
      ({ ownState }) =>
        ownState?.manifest?.groupId === selectedGroup.groupId ||
        ownState?.rescuedManifest?.groupId === selectedGroup.groupId,
    );
  const reliefCargoMass =
    ferryCargoState?.location.kind === 'aboard' &&
    ferryCargoState.location.vesselId === rescueRelief?.vesselId
      ? ferryCargoState.massKilograms
      : 0;
  const rescuePassengerCount =
    (rescueReliefManifest?.memberIds.length ?? 0) +
    (rescueSourceState?.manifest?.memberIds.length ?? 0);
  const rescueLoadMass =
    (rescueReliefManifest?.passengerMassKilograms ?? 0) +
    (rescueSourceState?.manifest?.passengerMassKilograms ??
      rescueReliefState?.rescuedManifest?.passengerMassKilograms ??
      0) +
    reliefCargoMass;
  const canLoadFerryCargo =
    !ferryDestroyed &&
    selectedGroupOwnsFerry &&
    ferryManifest?.phase === 'aboard' &&
    ferryState?.phase === 'docked' &&
    ferryCargoAtLanding &&
    !ferryTransferActive &&
    !ferryCargoTransferActive &&
    ferryCargoCombinedMass <= SHUTTLE_FERRY_PROFILE.capacityMassKilograms;
  const canUnloadFerryCargo =
    !ferryDestroyed &&
    selectedGroupOwnsFerry &&
    ferryManifest?.phase === 'aboard' &&
    ferryState?.phase === 'docked' &&
    ferryCargoAboard &&
    !ferryTransferActive &&
    !ferryCargoTransferActive;
  const mountedTarget = isCombinedSkirmishArena
    ? COMBINED_MOUNT_TARGET
    : isMountedChargeArena
      ? mountedChargeTarget
      : MOUNTED_TARGET;
  const mountedChargeImpacts = isMountedChargeArena
    ? observation?.meleeEvents?.filter(({ attackerId }) => attackerId === MOUNTED_RIDER_ID)
    : undefined;
  const mountedChargeImpact =
    mountedChargeImpacts?.filter(({ mountedCharge }) => mountedCharge).at(-1) ??
    mountedChargeImpacts?.at(-1);
  const draftTarget = isCombinedSkirmishArena
    ? draftVehicle?.profileId === 'carriage-v1'
      ? COMBINED_CARRIAGE_TARGET
      : COMBINED_CART_TARGET
    : DRAFT_TARGET;
  const selectedWarDog = observation?.warDogs?.find(({ handlerEntityId }) =>
    selectedGroup?.memberIds.includes(handlerEntityId),
  );
  const voiceCommander = observation?.commander;
  const voiceCommanderGroup = observation?.ownGroups.find(
    ({ groupId }) => groupId === voiceCommander?.groupId,
  );
  const voiceCommanderEntity = observation?.ownEntities.find(
    ({ entityId }) => entityId === voiceCommander?.entityId,
  );
  const voiceRecipientGroup = observation?.ownGroups.find(
    ({ groupId }) =>
      groupId !== voiceCommander?.groupId && groupId !== observation?.courier?.groupId,
  );
  const voiceDeliveries = observation?.orderDeliveries ?? [];
  const pendingVoiceOrders = lifecycles.filter(
    ({ command, outcome }) =>
      outcome?.status === 'accepted' &&
      command.delivery === undefined &&
      command.groupId !== voiceCommander?.groupId &&
      command.groupId !== observation?.courier?.groupId &&
      isRemoteGroupOrder(command.order) &&
      !voiceDeliveries.some(({ commandId }) => commandId === command.commandId),
  );
  const activeVoiceCommandId =
    voiceDeliveries.find(({ status }) => status === 'speaking')?.commandId ??
    pendingVoiceOrders[0]?.command.commandId;
  const courier = observation?.courier;
  const courierGroup = observation?.ownGroups.find(({ groupId }) => groupId === courier?.groupId);
  const courierEntity = observation?.ownEntities.find(
    ({ entityId }) => entityId === courier?.entityId,
  );
  const courierDeliveries = observation?.courierDeliveries ?? [];
  const pendingCourierOrders = lifecycles.filter((entry) =>
    isPendingCourierOrder(entry, courierDeliveries),
  );
  const rejectedCourierOrders = lifecycles.filter(
    ({ command, outcome }) => command.delivery === 'courier' && outcome?.status === 'rejected',
  );
  const activeCourierDelivery = courierDeliveries.find(({ status }) => status === 'outbound');
  const activeCourierCommandId =
    activeCourierDelivery?.commandId ?? pendingCourierOrders[0]?.command.commandId;
  const courierReturn = observation?.courierReturn;
  const courierAvailable =
    courierEntity !== undefined &&
    courierEntity.meleeState?.phase !== 'incapacitated' &&
    courierGroup?.memberIds.length === 1 &&
    courierGroup.memberIds[0] === courierEntity.entityId;
  const courierAtMuster =
    courierEntity !== undefined &&
    Math.hypot(
      courierEntity.positionMeters.x - COURIER_MUSTER_DESTINATION.x,
      courierEntity.positionMeters.z - COURIER_MUSTER_DESTINATION.z,
    ) <= 0.75;
  const courierReturningToMuster =
    courierGroup?.movement?.status === 'moving' &&
    courierGroup.activeOrder.kind === 'move' &&
    Math.hypot(
      courierGroup.activeOrder.destinationMeters.x - COURIER_MUSTER_DESTINATION.x,
      courierGroup.activeOrder.destinationMeters.z - COURIER_MUSTER_DESTINATION.z,
    ) <= 0.01;
  const courierRunnerState = !courierAvailable
    ? 'Runner unavailable'
    : activeCourierDelivery
      ? 'Carrying message outbound'
      : courierReturn?.status === 'returning'
        ? courierReturn.target === 'commander'
          ? 'Returning to the commander'
          : 'Returning to the handoff point'
        : courierReturningToMuster
          ? 'Returning to muster'
          : courierGroup?.movement?.status === 'moving'
            ? 'Moving independently'
            : courierAtMuster
              ? 'Ready at muster'
              : 'Idle away from muster';
  const movementMembers = selectedMembers.filter((entity) =>
    (selectedGroup?.movementMemberIds ?? selectedGroup?.memberIds)?.includes(entity.entityId),
  );
  const selectedLeader = selectedMembers.find(
    (entity) => entity.entityId === selectedGroup?.leaderEntityId,
  );
  const conditionedMembers = selectedMembers.filter(
    (entity) => entity.equipment !== undefined && entity.condition !== undefined,
  );
  const groupReadiness =
    conditionedMembers.length === selectedMembers.length && conditionedMembers.length > 0
      ? {
          averageStamina:
            conditionedMembers.reduce((sum, entity) => sum + entity.condition!.stamina, 0) /
            conditionedMembers.length,
          woundedCount: conditionedMembers.filter((entity) => entity.condition!.wounds.length > 0)
            .length,
          pace: movementMembers.length
            ? Math.min(
                ...movementMembers.map(
                  (entity) =>
                    characterReadiness(entity.equipment!, entity.condition!, entity.ammunition)
                      .movementSpeedMetersPerSecond,
                ),
              )
            : null,
        }
      : null;
  const selectedReadiness =
    selectedEntity?.equipment && selectedEntity.condition
      ? characterReadiness(
          selectedEntity.equipment,
          selectedEntity.condition,
          selectedEntity.ammunition,
        )
      : null;
  const selectedFooting = selectedEntity
    ? terrainModel?.sample(selectedEntity.positionMeters)
    : undefined;
  const bridgeFooting =
    isRaisedBridgeArena &&
    observation?.ownSurfaceAssignments?.find(
      ({ entityId, supportId }) => entityId === selectedEntity?.entityId && supportId !== 'ground',
    )?.supportId;
  const raisedDeckPlatform = observation?.walkableStructure?.platforms.find(
    ({ surfaceId }) => surfaceId === RAISED_DECK_PLATFORM_ID,
  );
  function groupSupportCounts(group?: ObservedGroup): Map<string, number> {
    const counts = new Map<string, number>();
    for (const { entityId, supportId } of observation?.ownSurfaceAssignments ?? []) {
      if (group?.memberIds.includes(entityId))
        counts.set(supportId, (counts.get(supportId) ?? 0) + 1);
    }
    return counts;
  }
  const selectedSupportCounts = groupSupportCounts(selectedGroup);
  const selectedSupportId =
    selectedSupportCounts.size === 1 ? selectedSupportCounts.keys().next().value : undefined;
  function canFightOnSupport(group: ObservedGroup): boolean {
    if (!(isRaisedDeckCombatArena || isRaisedBridgeArena)) return true;
    const supports = groupSupportCounts(group);
    const supportId = supports.size === 1 ? supports.keys().next().value : undefined;
    return (
      supportId !== undefined &&
      !observation?.walkableStructure?.stairs.some(({ connectionId }) => connectionId === supportId)
    );
  }
  const selectedWeapon = selectedEntity?.equipment
    ? getWeaponProfile(selectedEntity.equipment.weaponProfileId)
    : undefined;
  const selectedShield = selectedEntity?.equipment
    ? getShieldProfile(selectedEntity.equipment.shieldProfileId)
    : undefined;
  const selectedRanged = selectedEntity?.equipment?.ranged;
  const selectedBow = selectedRanged ? getBowProfile(selectedRanged.bowProfileId) : undefined;
  const selectedArrow = selectedRanged ? getArrowProfile(selectedRanged.arrowProfileId) : undefined;
  const groupArrows = selectedMembers.reduce(
    (sum, member) => sum + (member.ammunition?.arrowsRemaining ?? 0),
    0,
  );
  const groupPosition =
    movementMembers.length > 0
      ? {
          x:
            movementMembers.reduce((sum, entity) => sum + entity.positionMeters.x, 0) /
            movementMembers.length,
          y:
            movementMembers.reduce((sum, entity) => sum + entity.positionMeters.y, 0) /
            movementMembers.length,
          z:
            movementMembers.reduce((sum, entity) => sum + entity.positionMeters.z, 0) /
            movementMembers.length,
        }
      : null;
  const observedFacingRadians =
    selectedGroup?.formation?.facingRadians ??
    selectedEntity?.facingRadians ??
    selectedMembers[0]?.facingRadians ??
    0;
  const formationMemberCount = selectedGroup?.memberIds.length ?? 1;
  const canSetFormationRows =
    observation !== null &&
    selectedGroup !== undefined &&
    canPlanGroundWaypoints(observation, selectedGroup);
  const formationDefaults = {
    filesPerRank: String(
      Math.min(
        formationMemberCount,
        selectedGroup?.formation?.filesPerRank ?? formationMemberCount,
      ),
    ),
    rankCount: String(selectedGroup?.formation?.rankCount ?? ''),
    facingDegrees: String(roundedDegrees(radiansToDegrees(observedFacingRadians))),
  };
  const currentFormationDraft =
    selectedGroup &&
    formationDraft?.groupId === selectedGroup.groupId &&
    formationDraft.groupRevision === selectedGroup.revision &&
    (canSetFormationRows || (!formationDraft.rankCount && !formationDraft.shape))
      ? formationDraft
      : null;
  const formationWidthInput = currentFormationDraft?.filesPerRank ?? formationDefaults.filesPerRank;
  const formationRowsInput = canSetFormationRows
    ? (currentFormationDraft?.rankCount ?? formationDefaults.rankCount)
    : '';
  const formationShape = canSetFormationRows
    ? currentFormationDraft
      ? currentFormationDraft.shape
      : selectedGroup?.formation?.shape
    : undefined;
  const formationFacingInput =
    currentFormationDraft?.facingDegrees ?? formationDefaults.facingDegrees;
  const formationStance =
    currentFormationDraft?.stance ?? selectedGroup?.formation?.stance ?? 'standard';
  const hasFormationRows = formationRowsInput.trim() !== '' || formationShape === 'wedge';
  const formationRows = Number(formationRowsInput);
  const minFormationRows = formationShape === 'wedge' ? 2 : 1;
  const maxFormationRows = formationMemberCount - (formationShape === 'wedge' ? 1 : 0);
  const formationRowsValid =
    canSetFormationRows &&
    Number.isInteger(formationRows) &&
    formationRows >= minFormationRows &&
    formationRows <= maxFormationRows;
  const formationFiles = formationRowsValid
    ? Math.max(...formationRankWidths(formationMemberCount, formationRows, formationShape))
    : Number(formationWidthInput);
  const formationFilesInput = formationRowsValid ? String(formationFiles) : formationWidthInput;
  const formationFacingDegrees = Number(formationFacingInput);
  const formationFacingValid =
    formationFacingInput.trim() !== '' &&
    Number.isFinite(formationFacingDegrees) &&
    formationFacingDegrees >= 0 &&
    formationFacingDegrees <= 360;
  const formationInputValid =
    selectedGroup !== undefined &&
    formationFacingValid &&
    (!hasFormationRows || formationRowsValid) &&
    Number.isInteger(formationFiles) &&
    formationFiles >= 1 &&
    formationFiles <= selectedGroup.memberIds.length;
  const splitMemberIds =
    selectedGroup &&
    splitSelection?.groupId === selectedGroup.groupId &&
    splitSelection.groupRevision === selectedGroup.revision
      ? splitSelection.memberIds.filter((entityId) => selectedGroup.memberIds.includes(entityId))
      : [];
  const isMessengerSpecialistGroup = (groupId: string) =>
    hasMessengerRegroup &&
    (groupId === voiceCommander?.groupId ||
      groupId === courier?.groupId ||
      (isMessengerSuccessionArena && groupId === COURIER_SUCCESSOR_GROUP_ID));
  const sourceGroups =
    observation?.ownGroups.filter(
      (group) => group.groupId !== selectedGroupId && !isMessengerSpecialistGroup(group.groupId),
    ) ?? [];
  const mergeSourceGroup =
    sourceGroups.find((group) => group.groupId === mergeSourceGroupIdInput) ?? sourceGroups[0];
  const mergeSourceGroupId = mergeSourceGroup?.groupId ?? '';
  const groupCreationPrefix = observation?.groupCreationPrefix;
  const newGroupSuffix = newGroupSuffixInput ?? nextFriendlyGroupSuffix(observation, lifecycles);
  const normalizedNewGroupSuffix = newGroupSuffix.trim();
  const newGroupId = groupCreationPrefix ? `${groupCreationPrefix}${normalizedNewGroupSuffix}` : '';
  const newGroupIdError = !groupCreationPrefix
    ? 'Waiting for the faction group namespace.'
    : !identifierPattern.test(normalizedNewGroupSuffix)
      ? 'Use letters, numbers, dots, underscores or hyphens; start with a letter or number.'
      : newGroupId.length > 64
        ? `Keep the name to ${64 - groupCreationPrefix.length} characters or fewer.`
        : observation.ownGroups.some((group) => group.groupId === newGroupId) ||
            lifecycles.some(
              (entry) =>
                reservesSplitId(entry) &&
                entry.command.order.kind === 'split' &&
                entry.command.order.newGroupId === newGroupId,
            )
          ? 'That group ID is already in use.'
          : '';
  const canSplit =
    selectedGroup !== undefined &&
    splitMemberIds.length > 0 &&
    splitMemberIds.length < selectedGroup.memberIds.length &&
    newGroupIdError === '';
  const pendingStructuralCommand = lifecycles.find(
    ({ command, outcome }) =>
      outcome?.status === 'accepted' &&
      (command.order.kind === 'split' || command.order.kind === 'merge') &&
      (command.groupId === selectedGroupId ||
        (command.order.kind === 'merge' && command.order.sourceGroupId === selectedGroupId)),
  );
  const selectedMoveIntent = groupMoveIntent(
    selectedGroup,
    lifecycles,
    observation?.commander?.groupId,
    observation?.courier?.groupId,
  );
  const selectedMovePreview =
    observation && selectedGroup && selectedMoveIntent && !selectedMoveIntent.remainingWaypoints
      ? calculateRoutePreview(
          observation,
          selectedGroup.groupId,
          selectedMoveIntent.destination,
          selectedMoveIntent.destinationSurfaceId,
        )
      : null;
  const moveDestination = selectedMoveIntent
    ? {
        ...(selectedMovePreview?.destination ?? selectedMoveIntent.destination),
        ...(selectedMoveIntent.destinationSurfaceId
          ? { surfaceId: selectedMoveIntent.destinationSurfaceId }
          : {}),
      }
    : null;

  function setRoutePreview(next: DisplayedRoutePreview | null) {
    routePreviewRef.current = next;
    setDisplayedRoutePreview(next);
  }

  function previewFor(
    groupId: string,
    groupRevision: number,
    destination: GroundPointMeters,
    source: DisplayedRoutePreview['source'],
    commandId?: string,
    destinationSurface?: string,
    remainingWaypoints?: readonly MoveWaypoint[],
    destinationFacingRadians?: number,
  ) {
    if (!observation) return null;
    const preview = calculateMovePreview(
      observation,
      groupId,
      destination,
      destinationSurface,
      remainingWaypoints,
      destinationFacingRadians,
    );
    return preview
      ? {
          preview,
          groupId,
          groupRevision,
          source,
          commandId,
          waypointRoute: Boolean(remainingWaypoints) || destinationFacingRadians !== undefined,
        }
      : null;
  }

  function clearDraftRoutePreview() {
    if (routePreviewRef.current?.source === 'draft') setRoutePreview(null);
  }

  function selectGroupRoute(group: ObservedGroup | undefined) {
    const intent = groupMoveIntent(
      group,
      lifecycles,
      observation?.commander?.groupId,
      observation?.courier?.groupId,
    );
    if (!group || !intent) {
      setRoutePreview(null);
      return;
    }
    const preview = previewFor(
      group.groupId,
      group.revision,
      intent.destination,
      'move',
      intent.commandId,
      intent.destinationSurfaceId,
      intent.remainingWaypoints,
      intent.destinationFacingRadians,
    );
    const activeCommandId = group.movement?.commandId;
    const lastWaypointOfRoute =
      activeCommandId !== undefined &&
      activeCommandId === intent.commandId &&
      (group.moveWaypointRefs?.some(
        ({ commandId, index }) => commandId !== activeCommandId || index > 0,
      ) ||
        lifecycles.some(
          ({ command }) =>
            command.commandId === activeCommandId &&
            (command.order.kind === 'queue-waypoint' ||
              command.order.kind === 'queue-attack' ||
              (command.order.kind === 'move' && command.order.remainingWaypointsMeters?.length)),
        ));
    setRoutePreview(preview && lastWaypointOfRoute ? { ...preview, waypointRoute: true } : preview);
  }

  function chooseGroup(groupId: string) {
    cancelEnemyClick();
    clearEnemyAim();
    setFieldOrderNotice('');
    if (!groupId) {
      clearGroupSelection();
      return;
    }
    setWaypointDraft(null);
    selectionClearedRef.current = false;
    additionalGroupIdsRef.current = [];
    selectedGroupIdRef.current = groupId;
    selectedEntityIdRef.current = null;
    setSplitSelection(null);
    setAdditionalGroupIds([]);
    setSelectedGroupId(groupId);
    setSelectedEntityId(null);
    selectGroupRoute(observation?.ownGroups.find((candidate) => candidate.groupId === groupId));
  }

  function chooseEntities(entityIds: readonly string[]) {
    const entities = new Set(entityIds);
    const groups = observationRef.current?.ownGroups.filter((group) =>
      group.memberIds.some((id) => entities.has(id)),
    );
    const [first, ...others] = groups ?? [];
    if (!first) return;
    chooseGroup(first.groupId);
    const ids = others.map(({ groupId }) => groupId);
    additionalGroupIdsRef.current = ids;
    setAdditionalGroupIds(ids);
  }

  function chooseEntity(entityId: string) {
    const group = observationRef.current?.ownGroups.find((candidate) =>
      candidate.memberIds.includes(entityId),
    );
    if (!group) return;
    cancelEnemyClick();
    clearEnemyAim();
    setFieldOrderNotice('');
    if (group.groupId !== selectedGroupIdRef.current) {
      setWaypointDraft(null);
      setSplitSelection(null);
      selectGroupRoute(group);
    }
    selectionClearedRef.current = false;
    additionalGroupIdsRef.current = [];
    setAdditionalGroupIds([]);
    selectedGroupIdRef.current = group.groupId;
    selectedEntityIdRef.current = entityId;
    setSelectedGroupId(group.groupId);
    setSelectedEntityId(entityId);
  }

  const infantryCharge = observation?.infantryCharges?.find(
    ({ entityId }) => entityId === INFANTRY_CHARGER_ID,
  );
  const battleOutcome = observation?.battleOutcome;
  const ownCriticalCasualties = criticalCasualties(observation);
  const ownCriticalCasualtyLabel = ownCriticalCasualties
    ? `${observation?.factionId === 'hill' ? 'Hill' : 'Reed'} fatalities ${ownCriticalCasualties.fatal} · incapacitated ${ownCriticalCasualties.incapacitated}`
    : undefined;
  const battleEnded = battleOutcome !== undefined && battleOutcome.status !== 'ongoing';
  const battleLost =
    battleOutcome?.status === 'victory' && battleOutcome.winnerFactionId !== observation?.factionId;
  const ordersDisabled = status !== 'ready' || battleEnded || isSpectatorMode;
  const supportedWaypoints =
    observation !== null &&
    selectedGroup !== undefined &&
    additionalGroupIds.length === 0 &&
    canPlanSupportedWaypoints(observation, selectedGroup);
  const canPlanWaypoints =
    supportedWaypoints ||
    (observation !== null &&
      selectedGroup !== undefined &&
      canPlanGroundWaypoints(observation, selectedGroup));
  const canQueueWaypoints =
    canPlanWaypoints &&
    selectedGroup !== undefined &&
    !isRemoteOrderForGroup(observation, selectedGroup.groupId, { kind: 'hold' });
  const canQueueMountedWaypoints = Boolean(
    observation &&
    selectedGroup &&
    additionalGroupIds.length === 0 &&
    mountedWaypointAssociation(observation, selectedGroup) &&
    selectedTransportTransitions(observation, [selectedGroup], lifecycles).size === 0,
  );
  const canQueueBattlefieldWaypoints = canQueueWaypoints || canQueueMountedWaypoints;
  const minimumDraftStops = canQueueWaypoints ? 2 : 1;
  const activeWaypointDraft =
    canPlanWaypoints &&
    !ordersDisabled &&
    !waypointDraft?.submittedCommandId &&
    waypointDraft?.groupId === selectedGroup?.groupId &&
    waypointDraft?.groupRevision === selectedGroup?.revision
      ? waypointDraft
      : null;
  const contextualControls = !isSpectatorMode && !isSpearmanArtPreview;
  function canPlaceGroupMove(
    current: FactionObservation,
    group: ObservedGroup,
    orderHistory: readonly LifecycleEntry[] = lifecycles,
  ): boolean {
    const deliveries = current.courierDeliveries ?? [];
    return (
      !ferryControlsGroup(current, group.groupId) &&
      !(isPackDeliveryArena && group.memberIds.includes(PACK_DELIVERY_HANDLER_ID)) &&
      !(
        group.groupId === current.courier?.groupId &&
        (deliveries.some(({ status }) => status === 'outbound') ||
          orderHistory.some((entry) => isPendingCourierOrder(entry, deliveries)) ||
          current.courierReturn?.status === 'returning')
      )
    );
  }

  function selectionForMove(
    current: FactionObservation,
    selection: readonly string[],
    orderHistory: readonly LifecycleEntry[],
  ) {
    const ids = new Set(selection);
    const groups = current.ownGroups.filter(({ groupId }) => ids.has(groupId));
    const hasRemoteGroup =
      groups.length > 1 &&
      groups.some(({ groupId }) => isRemoteOrderForGroup(current, groupId, { kind: 'hold' }));
    const selectionUnavailable =
      groups.length !== ids.size
        ? 'The selection has changed.'
        : hasRemoteGroup
          ? 'Order remote groups individually.'
          : undefined;
    const transportUnavailable = groups.some(({ groupId }) => ferryControlsGroup(current, groupId))
      ? 'Disembark the selected groups to give this order.'
      : groups.some((group) => !canPlaceGroupMove(current, group, orderHistory))
        ? 'A selected group is busy with its assigned task.'
        : undefined;
    let movementUnavailable: string | undefined;
    if (selectionHasPendingRegroup(current, groups, orderHistory))
      movementUnavailable = PENDING_REGROUP_UNAVAILABLE;
    else if (
      groups.some((group) =>
        pendingGroupLifecycles(group, orderHistory, current.tick).some(
          ({ command: { order } }) =>
            order.kind === 'board-ferry' ||
            order.kind === 'load-ferry-cargo' ||
            order.kind === 'unload-ferry-cargo' ||
            order.kind === 'transfer-ferry-rescue',
        ),
      )
    ) {
      movementUnavailable = 'Wait for the ferry transfer order to start.';
    } else if (selectedTransportTransitions(current, groups, orderHistory).size) {
      movementUnavailable = 'Wait for mounting, dismounting, or harnessing to finish.';
    } else if (
      groups.some(
        ({ movementMemberIds, memberIds }) => (movementMemberIds ?? memberIds).length === 0,
      )
    ) {
      movementUnavailable = 'A selected group has no warriors available to move.';
    }
    return {
      groups,
      hasRemoteGroup,
      selectionUnavailable,
      transportUnavailable,
      movementUnavailable,
    };
  }
  const canPlaceMove = Boolean(
    observation &&
    selectedGroup &&
    !ordersDisabled &&
    canPlaceGroupMove(observation, selectedGroup),
  );
  const battlefieldGroupIds = selectedGroup ? [selectedGroup.groupId, ...additionalGroupIds] : [];
  const selectedForMove = observation
    ? selectionForMove(observation, battlefieldGroupIds, lifecycles)
    : undefined;
  const selectedCommandIds = new Set(battlefieldGroupIds);
  const commandGroups = selectedForMove?.groups ?? [];
  const selectedCommandMembers = new Set(commandGroups.flatMap(({ memberIds }) => memberIds));
  const commandWarriors =
    observation?.ownEntities.filter(({ entityId }) => selectedCommandMembers.has(entityId)) ?? [];
  const commandUnavailable =
    status !== 'ready'
      ? 'Waiting for the battlefield.'
      : battleEnded
        ? 'The battle has ended.'
        : selectedForMove?.selectionUnavailable;
  const commandTransportUnavailable = selectedForMove?.transportUnavailable;
  const fieldMoveUnavailable =
    commandUnavailable ?? commandTransportUnavailable ?? selectedForMove?.movementUnavailable;
  const canMoveSelection = !ordersDisabled && commandGroups.length > 0 && !fieldMoveUnavailable;
  const facingGroups =
    observation && canMoveSelection
      ? commandGroups.filter((group) => canPlanGroundWaypoints(observation, group))
      : [];
  const enteredDestination = { x: Number(destinationX), z: Number(destinationZ) };
  const draftRankPlanUnavailable =
    observation && activeWaypointDraft
      ? bridgeRankWaypointPlanUnavailable(
          observation,
          commandGroups[0],
          activeWaypointDraft.destinations,
        )
      : undefined;
  const draftRankAppendUnavailable =
    observation && activeWaypointDraft
      ? bridgeRankWaypointPlanUnavailable(observation, commandGroups[0], [
          ...activeWaypointDraft.destinations,
          { ...enteredDestination, surfaceId: destinationSurfaceId },
        ])
      : undefined;
  const coordinateMoveUnavailable =
    fieldMoveUnavailable ??
    (activeWaypointDraft ? WAYPOINT_PLAN_UNAVAILABLE : undefined) ??
    (!destinationX.trim() ||
    !destinationZ.trim() ||
    !Number.isFinite(enteredDestination.x) ||
    !Number.isFinite(enteredDestination.z)
      ? 'Enter destination coordinates.'
      : observation
        ? commandGroups.length > 1
          ? sharedMoveDestinationUnavailable(
              observation,
              battlefieldDestinations(observation, commandGroups, enteredDestination),
              terrainModel,
            )
          : bridgeRankDestinationUnavailable(
              observation,
              commandGroups[0],
              enteredDestination,
              destinationSurfaceId,
            )
        : undefined);
  const combatUnavailable =
    commandUnavailable ??
    commandTransportUnavailable ??
    (commandGroups.some((group) => !canFightOnSupport(group))
      ? 'Move each selected group onto a stable combat surface.'
      : undefined);
  const armedBowmen = new Set(
    commandWarriors
      .filter(
        ({ entityId, equipment }) =>
          equipment?.ranged &&
          !observation?.mounts?.some(({ riderEntityId }) => riderEntityId === entityId) &&
          !observation?.harnesses?.some(({ driverEntityId }) => driverEntityId === entityId),
      )
      .map(({ entityId }) => entityId),
  );
  const armedBowmenWithArrows = new Set(
    commandWarriors
      .filter(
        ({ entityId, ammunition }) => armedBowmen.has(entityId) && !!ammunition?.arrowsRemaining,
      )
      .map(({ entityId }) => entityId),
  );
  function mountSelection(
    current: FactionObservation,
    selectedIds: readonly string[],
    currentLifecycles: readonly LifecycleEntry[],
  ) {
    if (!current.mounts || selectedIds.length !== 1) return undefined;
    const group = current.ownGroups.find(({ groupId }) => groupId === selectedIds[0]);
    if (group?.memberIds.length !== 1) return undefined;
    const rider = current.ownEntities.find(({ entityId }) => entityId === group.memberIds[0]);
    if (
      !rider ||
      !canRide(rider) ||
      isRemoteOrderForGroup(current, group.groupId, { kind: 'hold' })
    )
      return undefined;
    const association = current.mounts.find(
      ({ riderEntityId }) => riderEntityId === rider.entityId,
    );
    if (association?.phase === 'mounted' || association?.phase === 'dismounting') return undefined;
    const unavailable = pendingRideOrder(rider.entityId, currentLifecycles, current.tick)
      ? 'A mount or dismount order is pending.'
      : association?.phase === 'mounting'
        ? 'The rider is mounting.'
        : !riderCanMount(rider)
          ? 'The selected rider is unable to follow orders.'
          : !canPlaceGroupMove(current, group)
            ? 'The selected rider is busy with an assigned task.'
            : undefined;
    const targets = mountTargets(current, rider, currentLifecycles);
    return { group, rider, unavailable, targets };
  }
  const mountContext = observation
    ? mountSelection(observation, battlefieldGroupIds, lifecycles)
    : undefined;
  const preferredMount = mountContext?.targets.find(({ unavailable }) => !unavailable);
  const nearestMount = preferredMount ?? mountContext?.targets[0];
  const mountedHorse = mountedAssociation
    ? visibleHorses.find(({ entityId }) => entityId === mountedAssociation.horseEntityId)
    : nearestMount?.horse;
  const boardingUnavailable = mountContext
    ? (mountContext.unavailable ??
      (nearestMount ? nearestMount.unavailable : 'No free horse in view.'))
    : 'Select a single rider to mount a horse.';
  const combatSelection =
    contextualControls && observation
      ? selectionForEnemyOrder(observation, battlefieldGroupIds, lifecycles, canPlaceGroupMove)
      : undefined;
  const activeEnemyAim =
    !ordersDisabled && !activeWaypointDraft && enemyAim?.selection === combatSelection?.selection
      ? enemyAim?.kind
      : undefined;
  const dogSelection = observation
    ? selectionForDogCommands(observation, commandGroups, lifecycles)
    : undefined;
  const fieldWeapon =
    (isWeaponLossArena || isWeaponPickupArena) &&
    observation &&
    selectedGroup &&
    battlefieldGroupIds.length === 1
      ? fieldWeaponAction(
          observation,
          selectedGroup,
          selectedEntityId,
          lifecycles,
          weaponChoice,
          terrainModel,
        )
      : undefined;
  const fieldShield =
    isShieldPickupArena && observation && selectedGroup && battlefieldGroupIds.length === 1
      ? fieldShieldPickup(
          observation,
          selectedGroup,
          selectedEntityId,
          lifecycles,
          shieldChoice,
          terrainModel,
        )
      : undefined;
  const fieldEquipment = fieldWeapon ?? fieldShield;
  const visibleGroundShields = observation?.groundShields ?? [];
  const showShieldChoices =
    fieldShield &&
    visibleGroundShields.length > 0 &&
    (visibleGroundShields.length > 1 || shieldChoice?.selection === fieldShield.selection);
  const shieldPickupReserve = isShieldPickupArena
    ? observation?.ownEntities.find(({ entityId }) => entityId === SHIELD_PICKUP_RESERVE_ID)
    : undefined;
  const passengerFerry = observation
    ? stockFerryControls(observation, battlefieldGroupIds, lifecycles)
    : undefined;
  const passengerCrossUnavailable = passengerFerry
    ? (commandUnavailable ?? passengerFerry.crossUnavailable)
    : undefined;
  const commandActions = prepareBattlefieldCommandActions({
    observation,
    commandGroups,
    commandWarriors,
    selectedMemberCount: selectedCommandMembers.size,
    commandUnavailable,
    coordinateMoveUnavailable,
    withdrawal: observation
      ? groundWithdrawal(
          observation,
          commandGroups,
          lifecycles,
          enteredDestination,
          terrainModel,
          coordinateMoveUnavailable,
        )
      : undefined,
    combatUnavailable,
    commandTransportUnavailable,
    boardingUnavailable,
    draftAction:
      draft &&
      observation?.harnesses &&
      battlefieldGroupIds.length === 1 &&
      selectedGroup?.memberIds.length === 1
        ? {
            slot: 'draft',
            icon: draft.kind,
            label: draft.kind === 'harness' ? 'Harness horse' : 'Unharness',
            unavailable:
              commandUnavailable ??
              commandTransportUnavailable ??
              (activeWaypointDraft ? WAYPOINT_PLAN_UNAVAILABLE : undefined) ??
              draft.unavailable,
          }
        : undefined,
    weaponAction: fieldEquipment
      ? {
          ...fieldEquipment.action,
          unavailable:
            commandUnavailable ?? commandTransportUnavailable ?? fieldEquipment.action.unavailable,
        }
      : undefined,
    ferryAction: passengerFerry
      ? {
          ...passengerFerry.action,
          unavailable: commandUnavailable ?? passengerFerry.action.unavailable,
        }
      : undefined,
    dogSelection,
    combatSelection,
    activeEnemyAim,
    hasWaypointDraft: Boolean(activeWaypointDraft),
    armedBowmen,
    armedBowmenWithArrows,
    lifecycles,
    terrainModel,
    visibleHorses,
  });

  function issueBattlefieldCommand(icon: BattlefieldCommandIcon) {
    if (icon === 'move') return;
    if (icon === 'withdraw') {
      issueWithdrawal();
      return;
    }
    if (icon === 'attack' || icon === 'charge') {
      if (combatSelection && !ordersDisabled) toggleEnemyAim(icon, combatSelection.selection);
      return;
    }
    if (icon === 'harness' || icon === 'unharness') {
      issueDraftCommand(icon);
      return;
    }
    if (isDogCommandIcon(icon)) {
      issueDogCommand(dogCommands[icon].action);
      return;
    }
    if (icon === 'drop-weapon' || icon === 'pick-up-weapon') {
      issueWeaponCommand(icon);
      return;
    }
    if (icon === 'pick-up-shield') {
      issueShieldPickup();
      return;
    }
    if (icon === 'board-ferry' || icon === 'disembark-ferry') {
      issuePassengerFerryOrder(icon);
      return;
    }
    if (icon === 'mount') {
      mountWithSelection();
      return;
    }
    if (icon === 'dismount') {
      for (const { entityId } of commandWarriors) {
        issueRideOrder({ kind: 'dismount', riderEntityId: entityId });
      }
      return;
    }
    const current = observationRef.current;
    const groups = commandGroups.map((group) =>
      current?.ownGroups.find(
        ({ groupId, revision }) => groupId === group.groupId && revision === group.revision,
      ),
    );
    if (groups.some((group) => !group)) return;
    for (const group of groups) submitOrder({ kind: icon }, group);
  }

  function issuePassengerFerryOrder(kind: PassengerFerryCommand) {
    const current = observationRef.current;
    if (
      !current ||
      ordersDisabled ||
      additionalGroupIdsRef.current.length ||
      (current.battleOutcome && current.battleOutcome.status !== 'ongoing')
    )
      return;
    const ferry = stockFerryControls(current, [selectedGroupIdRef.current], lifecyclesRef.current);
    if (
      !ferry?.group ||
      !ferry.vessel ||
      ferry.group.groupId !== selectedGroup?.groupId ||
      ferry.group.revision !== selectedGroup.revision ||
      ferry.vessel.vesselId !== passengerFerry?.vessel?.vesselId
    )
      return;
    const { vesselId } = ferry.vessel;
    if (kind === 'cross-ferry') {
      if (!ferry.crossUnavailable && ferry.destination)
        submitOrder({ kind, vesselId, landingId: ferry.destination.landingId }, ferry.group);
    } else if (kind === 'cancel-ferry') {
      if (!ferry.cancelUnavailable) submitOrder({ kind, vesselId }, ferry.group);
    } else if (ferry.action.icon === kind && !ferry.action.unavailable) {
      submitOrder({ kind, vesselId }, ferry.group);
    }
  }

  function issueWeaponCommand(kind: WeaponCommand['kind']) {
    const current = observationRef.current;
    if (
      !current ||
      !fieldWeapon?.order ||
      ordersDisabled ||
      commandUnavailable ||
      commandTransportUnavailable ||
      additionalGroupIdsRef.current.length
    )
      return;
    const group = current.ownGroups.find(
      ({ groupId, revision }) =>
        groupId === selectedGroupIdRef.current &&
        groupId === selectedGroup?.groupId &&
        revision === selectedGroup.revision,
    );
    if (!group || !canPlaceGroupMove(current, group, lifecyclesRef.current)) return;
    const weapon = fieldWeaponAction(
      current,
      group,
      selectedEntityIdRef.current,
      lifecyclesRef.current,
      weaponChoice,
      terrainModel,
    );
    if (
      !weapon?.order ||
      weapon.action.unavailable ||
      weapon.order.kind !== kind ||
      weapon.selection !== fieldWeapon.selection ||
      weapon.targetId !== fieldWeapon.targetId
    )
      return;
    submitOrder(weapon.order, group);
  }

  function issueShieldPickup() {
    const current = observationRef.current;
    if (
      !current ||
      !fieldShield?.order ||
      ordersDisabled ||
      commandUnavailable ||
      commandTransportUnavailable ||
      additionalGroupIdsRef.current.length
    )
      return;
    const group = current.ownGroups.find(
      ({ groupId, revision }) =>
        groupId === selectedGroupIdRef.current &&
        groupId === selectedGroup?.groupId &&
        revision === selectedGroup.revision,
    );
    if (!group || !canPlaceGroupMove(current, group, lifecyclesRef.current)) return;
    const shield = fieldShieldPickup(
      current,
      group,
      selectedEntityIdRef.current,
      lifecyclesRef.current,
      shieldChoice,
      terrainModel,
    );
    if (
      !shield?.order ||
      shield.action.unavailable ||
      shield.selection !== fieldShield.selection ||
      shield.targetId !== fieldShield.targetId
    )
      return;
    submitOrder(shield.order, group);
  }

  function issueDogCommand(action: WarDogOrder['action']) {
    const current = observationRef.current;
    if (
      !current ||
      !dogSelection ||
      ordersDisabled ||
      commandUnavailable ||
      commandTransportUnavailable
    )
      return;
    const ids = new Set([selectedGroupIdRef.current, ...additionalGroupIdsRef.current]);
    const groups = current.ownGroups.filter(({ groupId }) => ids.has(groupId));
    if (
      groups.length !== ids.size ||
      groups.length !== commandGroups.length ||
      groups.some(
        (group) =>
          !commandGroups.some(
            ({ groupId, revision }) => groupId === group.groupId && revision === group.revision,
          ) || !canPlaceGroupMove(current, group, lifecyclesRef.current),
      )
    )
      return;
    const selection = selectionForDogCommands(current, groups, lifecyclesRef.current);
    if (
      !selection ||
      selection.unavailable ||
      selection.pairs.length !== dogSelection.pairs.length ||
      selection.pairs.some(
        ({ group, dog }) =>
          !dogSelection.pairs.some(
            (previous) =>
              previous.group.groupId === group.groupId &&
              previous.dog.handlerEntityId === dog.handlerEntityId &&
              previous.dog.dogEntityId === dog.dogEntityId,
          ),
      )
    )
      return;
    for (const { group, dog } of selection.pairs) {
      submitOrder(
        {
          kind: 'war-dog',
          action,
          handlerEntityId: dog.handlerEntityId,
          dogEntityId: dog.dogEntityId,
        },
        group,
      );
    }
  }

  function issueDraftCommand(kind: 'harness' | 'unharness') {
    if (activeWaypointDraft) {
      setFieldOrderNotice(WAYPOINT_PLAN_UNAVAILABLE);
      return;
    }
    const current = observationRef.current;
    if (!current?.harnesses || ordersDisabled || additionalGroupIdsRef.current.length) return;
    const group = current.ownGroups.find(
      ({ groupId, revision }) =>
        groupId === selectedGroupIdRef.current &&
        groupId === selectedGroup?.groupId &&
        revision === selectedGroup.revision,
    );
    if (group?.memberIds.length !== 1 || !canPlaceGroupMove(current, group)) return;
    const driver = current.ownEntities.find(({ entityId }) => entityId === group.memberIds[0]);
    if (!driver || !canDrive(driver)) return;
    const setup = draftSetup(current, group, driver, lifecyclesRef.current, terrainModel);
    if (setup.unavailable || setup.order?.kind !== kind) return;
    if (
      setup.order.kind === 'harness' &&
      (draft?.order?.kind !== 'harness' ||
        draft.order.horseEntityId !== setup.order.horseEntityId ||
        draft.order.vehicleId !== setup.order.vehicleId)
    )
      return;
    submitOrder(setup.order, group);
  }

  function mountWithSelection(horseId?: string) {
    clearEnemyAim();
    if (activeWaypointDraft) {
      setFieldOrderNotice(WAYPOINT_PLAN_UNAVAILABLE);
      return;
    }
    const current = observationRef.current;
    if (
      !current ||
      ordersDisabled ||
      (current.battleOutcome && current.battleOutcome.status !== 'ongoing') ||
      (horseId !== undefined && !contextualControls)
    )
      return;
    const context = mountSelection(
      current,
      [selectedGroupIdRef.current, ...additionalGroupIdsRef.current],
      lifecyclesRef.current,
    );
    if (!context) return;
    const target =
      horseId === undefined
        ? context.targets.find(({ unavailable }) => !unavailable)
        : context.targets.find(({ horse }) => horse.entityId === horseId);
    const unavailable =
      context.unavailable ??
      target?.unavailable ??
      (!target
        ? horseId === undefined
          ? 'No free horse in view.'
          : 'The horse is no longer visible.'
        : undefined);
    if (unavailable || !target) {
      flushPendingEnemyClick();
      setFieldOrderNotice(unavailable ?? 'The selected horse is unavailable.');
      return;
    }
    setFieldOrderNotice('');
    submitOrder(
      {
        kind: 'mount',
        riderEntityId: context.rider.entityId,
        horseEntityId: target.horse.entityId,
      },
      context.group,
    );
  }

  function issueRideOrder(order: Extract<CommandOrder, { kind: 'dismount' }>) {
    const current = observationRef.current;
    const group = commandGroups.find(({ memberIds }) => memberIds.includes(order.riderEntityId));
    if (
      !current ||
      !group ||
      !current.ownGroups.some(
        ({ groupId, revision }) => groupId === group.groupId && revision === group.revision,
      ) ||
      pendingRideOrder(order.riderEntityId, lifecyclesRef.current, current.tick)
    )
      return;
    submitOrder(order, group);
  }

  function fieldWaypointUnavailable(
    current: FactionObservation,
    groups: readonly ObservedGroup[],
    orderHistory: readonly LifecycleEntry[],
  ): string | undefined {
    const supportedStop = groups.length === 1 && canPlanSupportedWaypoints(current, groups[0]);
    const mountedStop = groups.length === 1 && mountedWaypointAssociation(current, groups[0]);
    for (const group of groups) {
      if (
        (!supportedStop && !mountedStop && !canPlanGroundWaypoints(current, group)) ||
        isRemoteOrderForGroup(current, group.groupId, { kind: 'hold' })
      )
        continue;
      const unavailable = waypointQueueUnavailable(
        group,
        orderHistory,
        current.tick,
        'Move',
        supportedStop,
      );
      if (unavailable) return unavailable;
    }
  }

  const fieldWaypointReason =
    observation && canMoveSelection && !activeWaypointDraft
      ? fieldWaypointUnavailable(observation, commandGroups, lifecycles)
      : undefined;
  const canPlaceFieldWaypoint = canMoveSelection && fieldWaypointReason === undefined;
  const contextualCombat = !ordersDisabled && !activeWaypointDraft ? combatSelection : undefined;
  const contextualMount =
    contextualControls && !ordersDisabled && !activeWaypointDraft && !activeEnemyAim
      ? mountContext
      : undefined;
  const commandInput: BattlefieldCommandInput = {
    contextual: contextualControls,
    selectedGroupIds: battlefieldGroupIds,
    canPlaceWaypoint: activeEnemyAim !== undefined || canPlaceFieldWaypoint,
    canSetFacing: facingGroups.length > 0,
    canTargetEnemy: Boolean(
      activeEnemyAim || contextualCombat?.canAttack || contextualCombat?.canCharge,
    ),
    canTargetMount: contextualMount !== undefined,
    availableMountIds:
      contextualMount && !contextualMount.unavailable
        ? contextualMount.targets.flatMap(({ horse, unavailable }) =>
            unavailable ? [] : [horse.entityId],
          )
        : [],
  };

  useEffect(() => {
    if (!contextualControls || !selectedGroupId) return;
    const deselectOnEscape = (event: KeyboardEvent) => {
      if (
        event.key === 'Escape' &&
        !event.defaultPrevented &&
        !(event.target instanceof HTMLElement && event.target.closest('dialog[open], select'))
      ) {
        event.preventDefault();
        if (clearEnemyAim()) setFieldOrderNotice('');
        else clearGroupSelection();
      }
    };
    window.addEventListener('keydown', deselectOnEscape);
    return () => window.removeEventListener('keydown', deselectOnEscape);
  }, [
    clearGroupSelection,
    clearEnemyAim,
    contextualControls,
    selectedGroupId,
    setFieldOrderNotice,
  ]);
  const displayedWaypointRoute =
    displayedRoutePreview?.source === 'move' &&
    displayedRoutePreview.waypointRoute === true &&
    displayedRoutePreview.groupId === selectedGroup?.groupId &&
    displayedRoutePreview.groupRevision === selectedGroup?.revision;
  const attackWaypointsInstalled = Boolean(selectedGroup?.attackWaypoints?.length);
  const usesDedicatedWaypointRoute = supportedWaypoints || canQueueMountedWaypoints;
  const pendingWaypointOrder =
    usesDedicatedWaypointRoute && selectedGroup && observation
      ? pendingGroupLifecycles(selectedGroup, lifecycles, observation.tick).find(
          ({ command: { order } }) =>
            isGroupOrder(order) ||
            order.kind === 'queue-waypoint' ||
            order.kind === 'remove-waypoint',
        )?.command.order
      : undefined;
  const hasQueuedWaypointRoute =
    usesDedicatedWaypointRoute &&
    (pendingWaypointOrder
      ? pendingWaypointOrder.kind === 'queue-waypoint' ||
        pendingWaypointOrder.kind === 'remove-waypoint' ||
        (pendingWaypointOrder.kind === 'move' &&
          Boolean(pendingWaypointOrder.remainingWaypointsMeters?.length))
      : Boolean(selectedGroup?.moveWaypointRefs?.length));
  const includePendingWaypointMove = usesDedicatedWaypointRoute
    ? hasQueuedWaypointRoute
    : displayedWaypointRoute || attackWaypointsInstalled;
  const canEditWaypointMarkers = contextualControls && canPlaceMove;
  const liveWaypointStops =
    !ordersDisabled && canQueueBattlefieldWaypoints && selectedGroup && observation
      ? pendingWaypointStops(
          selectedGroup,
          lifecycles,
          observation.tick,
          hasQueuedWaypointRoute,
          hasQueuedWaypointRoute,
          supportedWaypoints,
        )
      : null;
  const removableWaypointStops =
    canQueueBattlefieldWaypoints && selectedGroup && observation
      ? (liveWaypointStops ??
        (includePendingWaypointMove
          ? pendingWaypointStops(
              selectedGroup,
              lifecycles,
              observation.tick,
              true,
              supportedWaypoints,
              supportedWaypoints,
            )
          : null) ??
        installedWaypointStops(selectedGroup, supportedWaypoints))
      : [];
  const activeAttackTarget =
    selectedGroup?.mountedAttackTargetId ??
    selectedGroup?.attackWaypoints?.find(
      ({ ref }) =>
        ref.commandId === selectedGroup.moveWaypointRefs?.[0]?.commandId &&
        ref.index === selectedGroup.moveWaypointRefs[0].index,
    )?.targetEntityId;
  const displayedStops = displayedRoutePreview?.preview.stops;
  const showWaypointMarkers =
    canEditWaypointMarkers &&
    includePendingWaypointMove &&
    removableWaypointStops.length > 0 &&
    (displayedStops?.length !== removableWaypointStops.length ||
      removableWaypointStops.some(({ point }, index) => {
        const displayed = displayedStops?.[index];
        return (
          !displayed ||
          point.x !== displayed.x ||
          point.z !== displayed.z ||
          point.facingRadians !== displayed.facingRadians ||
          point.surfaceId !== displayed.surfaceId
        );
      }));
  const liveWaypointPreview =
    (liveWaypointStops || showWaypointMarkers) && selectedGroup && observation
      ? calculateWaypointRoutePreview(
          observation,
          selectedGroup.groupId,
          removableWaypointStops.map(({ point }) => point),
        )
      : null;
  const routePreviewForOrders = activeWaypointDraft
    ? activeWaypointDraft.preview
    : liveWaypointStops || showWaypointMarkers
      ? liveWaypointPreview
      : (displayedRoutePreview?.preview ?? null);
  const waypointEditKeys =
    canEditWaypointMarkers && routePreviewForOrders?.stops?.length
      ? activeWaypointDraft
        ? activeWaypointDraft.destinations.map((_, index) =>
            JSON.stringify(['draft', activeWaypointDraft.destinations, index]),
          )
        : liveWaypointStops || includePendingWaypointMove
          ? removableWaypointStops.map(({ ref }) => `issued:${ref.commandId}:${ref.index}`)
          : []
      : [];
  const visibleRoutePreview =
    routePreviewForOrders && waypointEditKeys.length
      ? {
          ...routePreviewForOrders,
          waypointEditKeys,
          ...(activeWaypointDraft
            ? {}
            : {
                waypointKinds: removableWaypointStops.map(({ attackTarget }) =>
                  attackTarget ? ('attack' as const) : ('move' as const),
                ),
              }),
        }
      : routePreviewForOrders;
  const blockedWaypointIndex = visibleRoutePreview?.blockedWaypointIndex;
  const blockedWaypoint =
    blockedWaypointIndex === undefined
      ? undefined
      : visibleRoutePreview?.stops?.[blockedWaypointIndex];
  const blockedWaypointLabel =
    blockedWaypoint && blockedWaypointIndex !== undefined
      ? visibleRoutePreview?.reason === 'unaligned-formation'
        ? `Route estimate unavailable for waypoint ${blockedWaypointIndex + 1} while the group is re-forming.`
        : `No route to waypoint ${blockedWaypointIndex + 1} at ${displayPoint(blockedWaypoint)} in known terrain.`
      : undefined;
  const canSetEngagementMode =
    observation !== null &&
    commandGroups.length > 0 &&
    commandGroups.length === selectedCommandIds.size &&
    commandGroups.every((group) => canSetGroupEngagementMode(observation, group));
  const engagementModeUnavailable =
    commandUnavailable ??
    commandTransportUnavailable ??
    (canSetEngagementMode
      ? engagementModePendingReason(observation, commandGroups, lifecycles)
      : undefined);
  const engagementMode = canSetEngagementMode
    ? engagementModeValue(
        commandGroups.map((group) =>
          projectedEngagementPolicy(group, lifecycles, observation.tick),
        ),
      )
    : undefined;
  const selectedEngagementPolicy =
    selectedGroup && observation
      ? projectedEngagementPolicy(selectedGroup, lifecycles, observation.tick)
      : undefined;
  const canSetCombatFormation =
    isCombatArena && canQueueWaypoints && !supportedWaypoints && battlefieldGroupIds.length === 1;
  const combatFormation =
    selectedEngagementPolicy?.combatFormation ??
    (observation?.battleOutcome &&
    !(isFormationContactArena && formationContactFootwork) &&
    !isEvasionArena
      ? 'preserve-formation'
      : undefined);

  function issueEngagementMode(mode: EngagementMode): void {
    const current = observationRef.current;
    if (
      !current ||
      !canSetEngagementMode ||
      ordersDisabled ||
      (current.battleOutcome && current.battleOutcome.status !== 'ongoing')
    )
      return;
    const ids = new Set([selectedGroupIdRef.current, ...additionalGroupIdsRef.current]);
    if (ids.size !== commandGroups.length) return;
    const groups = current.ownGroups.filter((group) => ids.has(group.groupId));
    if (
      groups.length !== ids.size ||
      engagementModePendingReason(current, groups, lifecyclesRef.current) ||
      groups.some(
        (group) =>
          !canSetGroupEngagementMode(current, group) ||
          !canPlaceGroupMove(current, group, lifecyclesRef.current) ||
          !commandGroups.some(
            ({ groupId, revision }) => groupId === group.groupId && revision === group.revision,
          ),
      )
    )
      return;
    for (const group of groups) submitOrder({ kind: 'set-engagement-mode', mode }, group);
  }

  function submitOrder(
    order: CommandOrder,
    group = selectedGroup,
    attackContact?: GroundPointMeters,
  ): Command | null {
    const current = observationRef.current;
    if (!group || !current || ordersDisabled) return null;
    clearEnemyAim();
    flushPendingEnemyClick();
    const remoteDeliveredOrder = isRemoteOrderForGroup(current, group.groupId, order);
    const command: Command = {
      schemaVersion: 1,
      commandId: `command-${crypto.randomUUID()}`,
      issuerFactionId: 'reed',
      groupId: group.groupId,
      groupRevision: group.revision,
      order,
      ...(isMessengerArena && remoteDeliveredOrder && remoteDelivery === 'courier'
        ? { delivery: 'courier' as const }
        : {}),
      battleId: battleIdRef.current,
    };
    const updated = [{ command, attackContact }, ...lifecyclesRef.current];
    lifecyclesRef.current = updated;
    setLifecycles(updated);
    if (!remoteDeliveredOrder && group.groupId === selectedGroupIdRef.current) {
      if (order.kind === 'move') {
        setRoutePreview(
          previewFor(
            group.groupId,
            group.revision,
            order.destinationMeters,
            'move',
            command.commandId,
            order.destinationSurfaceId,
            order.remainingWaypointsMeters,
            order.destinationFacingRadians,
          ),
        );
      } else if (replacesMovePreview(order)) {
        setRoutePreview(null);
      }
    }
    send({ kind: 'submit-command', command });
    return command;
  }

  function cancelRemoteDelivery(targetCommandId: string) {
    if (!voiceCommanderGroup || ordersDisabled) return;
    const command: Command = {
      schemaVersion: 1,
      commandId: `command-${crypto.randomUUID()}`,
      issuerFactionId: 'reed',
      groupId: voiceCommanderGroup.groupId,
      groupRevision: voiceCommanderGroup.revision,
      order: { kind: 'cancel-delivery', targetCommandId },
      battleId: battleIdRef.current,
    };
    const updated = [{ command }, ...lifecyclesRef.current];
    lifecyclesRef.current = updated;
    setLifecycles(updated);
    send({ kind: 'submit-command', command });
  }

  function clearMoveDestinationNotice() {
    if (
      fieldOrderNotice === OUTSIDE_SELECTION_DESTINATION ||
      fieldOrderNotice === IMPASSABLE_SELECTION_DESTINATION ||
      fieldOrderNotice === BRIDGE_RANK_DESTINATION_UNAVAILABLE
    )
      setFieldOrderNotice('');
  }

  function issueMove(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const current = observationRef.current;
    if (!current || ordersDisabled) return;
    const { groups, unavailable } = currentMoveSelection(current);
    if (unavailable || !groups.length) return;
    if (activeWaypointDraft) {
      const unavailable = bridgeRankWaypointPlanUnavailable(
        current,
        groups[0],
        activeWaypointDraft.destinations,
      );
      if (unavailable) {
        setFieldOrderNotice(unavailable);
        return;
      }
      const [first, ...remainingWaypointsMeters] = activeWaypointDraft.destinations;
      if (first && activeWaypointDraft.destinations.length >= minimumDraftStops) {
        const { facingRadians, surfaceId, ...destinationMeters } = first;
        const command = submitOrder(
          {
            kind: 'move',
            destinationMeters,
            ...(surfaceId ? { destinationSurfaceId: surfaceId } : {}),
            ...(remainingWaypointsMeters.length ? { remainingWaypointsMeters } : {}),
            ...(facingRadians !== undefined ? { destinationFacingRadians: facingRadians } : {}),
          },
          groups[0],
        );
        if (command) {
          setWaypointDraft({ ...activeWaypointDraft, submittedCommandId: command.commandId });
        }
      }
      return;
    }
    if (coordinateMoveUnavailable) return;
    const placements = battlefieldDestinations(current, groups, enteredDestination);
    if (
      placements.length !== groups.length ||
      sharedMoveDestinationUnavailable(current, placements, terrainModel) ||
      bridgeRankDestinationUnavailable(current, groups[0], enteredDestination, destinationSurfaceId)
    )
      return;
    clearMoveDestinationNotice();
    for (const { group, destination } of placements) {
      submitOrder(
        {
          kind: 'move',
          destinationMeters: destination,
          ...(isRaisedDeckArena ? { destinationSurfaceId } : {}),
        },
        group,
      );
    }
  }

  function issueWithdrawal() {
    const current = observationRef.current;
    if (!current || coordinateMoveUnavailable || ordersDisabled) return;
    const { groups, unavailable } = currentMoveSelection(current);
    if (unavailable || !groups.length) return;
    const withdrawal = groundWithdrawal(
      current,
      groups,
      lifecyclesRef.current,
      enteredDestination,
      terrainModel,
    );
    if (!withdrawal || withdrawal.unavailable) return;
    for (const { group, destination } of withdrawal.placements) {
      submitOrder({ kind: 'move', style: 'withdraw', destinationMeters: destination }, group);
    }
  }

  function previewDraftRoute() {
    const x = Number(destinationX);
    const z = Number(destinationZ);
    if (!selectedGroup || !Number.isFinite(x) || !Number.isFinite(z)) return;
    setRoutePreview(
      previewFor(
        selectedGroup.groupId,
        selectedGroup.revision,
        { x, z },
        'draft',
        undefined,
        isRaisedDeckArena ? destinationSurfaceId : undefined,
      ),
    );
  }

  function updateWaypointDraft(destinations: MoveWaypoint[]) {
    if (!selectedGroup || !observation || !canPlanWaypoints || ordersDisabled) return;
    const unavailable = bridgeRankWaypointPlanUnavailable(
      observationRef.current ?? observation,
      selectedGroup,
      destinations,
    );
    if (unavailable) {
      setFieldOrderNotice(unavailable);
      return;
    }
    cancelEnemyClick();
    clearEnemyAim();
    setFieldOrderNotice('');
    setWaypointDraft({
      groupId: selectedGroup.groupId,
      groupRevision: selectedGroup.revision,
      destinations,
      preview: calculateWaypointRoutePreview(observation, selectedGroup.groupId, destinations),
    });
  }

  function removeWaypointOnBattlefield(index: number, preview: RoutePreview) {
    if (clearEnemyAim()) {
      setFieldOrderNotice('');
      return;
    }
    const key = preview.waypointEditKeys?.[index];
    if (!canEditWaypointMarkers || !key || key !== waypointEditKeys[index]) return;
    const currentObservation = observationRef.current;
    const currentGroup = currentObservation?.ownGroups.find(
      (group) => group.groupId === selectedGroupIdRef.current,
    );
    if (
      !currentObservation ||
      !currentGroup ||
      currentGroup.groupId !== selectedGroup?.groupId ||
      currentGroup.revision !== selectedGroup.revision ||
      (currentObservation.battleOutcome && currentObservation.battleOutcome.status !== 'ongoing') ||
      (!canPlanGroundWaypoints(currentObservation, currentGroup) &&
        !(
          additionalGroupIdsRef.current.length === 0 &&
          (canPlanSupportedWaypoints(currentObservation, currentGroup) ||
            (mountedWaypointAssociation(currentObservation, currentGroup) &&
              selectedTransportTransitions(
                currentObservation,
                [currentGroup],
                lifecyclesRef.current,
              ).size === 0))
        ))
    )
      return;
    if (activeWaypointDraft) {
      updateWaypointDraft(activeWaypointDraft.destinations.filter((_, stop) => stop !== index));
      return;
    }
    if (isRemoteOrderForGroup(currentObservation, currentGroup.groupId, { kind: 'hold' })) return;
    const stops =
      pendingWaypointStops(
        currentGroup,
        lifecyclesRef.current,
        currentObservation.tick,
        includePendingWaypointMove,
        supportedWaypoints,
        supportedWaypoints,
      ) ?? installedWaypointStops(currentGroup, supportedWaypoints);
    const waypoint = stops[index];
    if (waypoint && key === `issued:${waypoint.ref.commandId}:${waypoint.ref.index}`) {
      const unavailable = bridgeRankWaypointPlanUnavailable(
        currentObservation,
        currentGroup,
        stops.filter((_, offset) => offset !== index).map(({ point }) => point),
      );
      if (unavailable) {
        setFieldOrderNotice(unavailable);
        return;
      }
      clearMoveDestinationNotice();
      submitOrder({ kind: 'remove-waypoint', target: waypoint.ref });
    }
  }

  function appendWaypoint(point: MoveWaypoint) {
    const destinations = activeWaypointDraft?.destinations ?? [];
    if (destinations.length < MAX_MOVE_WAYPOINTS) updateWaypointDraft([...destinations, point]);
  }

  function addWaypointFromCoordinates() {
    const x = Number(destinationX);
    const z = Number(destinationZ);
    if (destinationX.trim() && destinationZ.trim() && Number.isFinite(x) && Number.isFinite(z))
      appendWaypoint({ x, z, ...(supportedWaypoints ? { surfaceId: destinationSurfaceId } : {}) });
  }

  function moveOnBattlefield(
    point: GroundPointMeters & { surfaceId?: string },
    gesture?: BattlefieldMoveGesture,
  ) {
    if (clearEnemyAim()) {
      setFieldOrderNotice('');
      return;
    }
    const current = observationRef.current;
    if (
      !current ||
      ordersDisabled ||
      (current.battleOutcome && current.battleOutcome.status !== 'ongoing')
    ) {
      return;
    }
    setFieldOrderNotice('');
    const { groups, unavailable } = currentMoveSelection(current);
    if (unavailable || !groups.length) return;
    if (
      gesture?.appendWaypoint &&
      !activeWaypointDraft &&
      fieldWaypointUnavailable(current, groups, lifecyclesRef.current)
    )
      return;
    const x = Math.round(point.x * 100) / 100;
    const z = Math.round(point.z * 100) / 100;
    const placements = battlefieldDestinations(current, groups, { x, z });
    if (placements.length !== groups.length) return;
    const surfaceId = point.surfaceId ?? 'ground';
    const rank = groups[0];
    const rankWaypoint =
      current.rulesetId === RAISED_BRIDGE_RANK_WAYPOINTS_RULESET_ID &&
      (gesture?.appendWaypoint || activeWaypointDraft);
    const earlierPoints = rankWaypoint
      ? (activeWaypointDraft?.destinations ??
        (
          pendingWaypointStops(rank, lifecyclesRef.current, current.tick, true, true, true) ??
          installedWaypointStops(rank, true)
        ).map(({ point }) => point))
      : undefined;
    const destinationUnavailable =
      sharedMoveDestinationUnavailable(
        current,
        placements,
        terrainModel,
        gesture?.appendWaypoint ? lifecyclesRef.current : undefined,
      ) ??
      (earlierPoints
        ? bridgeRankWaypointPlanUnavailable(current, rank, [...earlierPoints, { x, z, surfaceId }])
        : bridgeRankDestinationUnavailable(current, rank, { x, z }, surfaceId));
    if (destinationUnavailable) {
      setFieldOrderNotice(destinationUnavailable);
      return;
    }
    const facingRadians = gesture?.facingRadians;
    setDestinationX(String(x));
    setDestinationZ(String(z));
    if (isRaisedDeckArena) setDestinationSurfaceId(point.surfaceId ?? 'ground');
    const appendSupportedStop =
      groups.length === 1 &&
      additionalGroupIdsRef.current.length === 0 &&
      canPlanSupportedWaypoints(current, groups[0]);
    const appendMountedStop =
      groups.length === 1 &&
      additionalGroupIdsRef.current.length === 0 &&
      mountedWaypointAssociation(current, groups[0]);
    const waypoint = {
      x,
      z,
      ...(appendSupportedStop
        ? { surfaceId: point.surfaceId ?? 'ground' }
        : !appendMountedStop && facingRadians !== undefined
          ? { facingRadians }
          : {}),
    };
    if (
      activeWaypointDraft ||
      (additionalGroupIdsRef.current.length === 0 &&
        gesture?.appendWaypoint &&
        canPlanWaypoints &&
        !canQueueWaypoints)
    ) {
      appendWaypoint(waypoint);
      return;
    }
    if (gesture?.appendWaypoint) clearDraftRoutePreview();
    for (const { group, destination } of placements) {
      const supportsWaypoints = canPlanGroundWaypoints(current, group);
      if (
        gesture?.appendWaypoint &&
        (supportsWaypoints || appendSupportedStop || appendMountedStop)
      ) {
        submitOrder({ kind: 'queue-waypoint', waypoint: { ...waypoint, ...destination } }, group);
      } else {
        submitOrder(
          {
            kind: 'move',
            destinationMeters: destination,
            ...(isRaisedDeckArena ? { destinationSurfaceId: point.surfaceId ?? 'ground' } : {}),
            ...(facingRadians !== undefined && supportsWaypoints
              ? { destinationFacingRadians: facingRadians }
              : {}),
          },
          group,
        );
      }
    }
  }

  function currentMoveSelection(current: FactionObservation) {
    const primary = selectedGroupIdRef.current;
    const selection = primary ? [primary, ...additionalGroupIdsRef.current] : [];
    const { groups, selectionUnavailable, transportUnavailable, movementUnavailable } =
      selectionForMove(current, selection, lifecyclesRef.current);
    const stale =
      groups.length !== commandGroups.length ||
      groups.some(
        (group) =>
          !commandGroups.some(
            ({ groupId, revision }) => groupId === group.groupId && revision === group.revision,
          ),
      );
    const unavailable = stale
      ? 'The selection has changed.'
      : (selectionUnavailable ?? transportUnavailable ?? movementUnavailable);
    return { groups, unavailable };
  }

  function enemyOrderContext(entityId: string) {
    const current = observationRef.current;
    if (
      !current ||
      ordersDisabled ||
      !contextualControls ||
      activeWaypointDraft ||
      (current.battleOutcome && current.battleOutcome.status !== 'ongoing')
    )
      return undefined;
    const target = current.enemyContacts.find(
      (enemy) => enemy.entityId === entityId && isSelectableEnemy(enemy),
    );
    if (!target) return undefined;
    const selection = selectionForEnemyOrder(
      current,
      [selectedGroupIdRef.current, ...additionalGroupIdsRef.current],
      lifecyclesRef.current,
      canPlaceGroupMove,
    );
    if (selection) {
      if (selection.containsMountedAttack && isObservedAttachedCombatTarget(entityId, current)) {
        return {
          ...selection,
          target,
          attack: {
            ...selection.attack,
            unavailable:
              selection.attack.unavailable ?? 'Mounted riders can Attack enemies on foot.',
          },
          canAttack: false,
        };
      }
      return {
        ...selection,
        target,
      };
    }
  }

  function attackOnBattlefield(entityId: string, clickedAt: number) {
    clickEnemy(
      entityId,
      clickedAt,
      enemyOrderContext,
      (kind, { target, groups, attackActions }) => {
        clearDraftRoutePreview();
        for (const group of groups) {
          const order = kind === 'charge' ? 'charge' : attackActions.get(group.groupId);
          if (order === 'charge' || order === 'attack') {
            submitOrder({ kind: order, targetEntityId: target.entityId }, group);
          } else if (order === 'queue-attack') {
            const { x, z } = target.positionMeters;
            submitOrder({ kind: 'queue-attack', targetEntityId: target.entityId }, group, { x, z });
          }
        }
      },
    );
  }

  function toggleSplitMember(entityId: string) {
    if (!selectedGroup) return;
    cancelEnemyClick();
    clearEnemyAim();
    setFieldOrderNotice('');
    selectedEntityIdRef.current = entityId;
    setSelectedEntityId(entityId);
    setSplitSelection((current) => {
      const currentMemberIds =
        current?.groupId === selectedGroup.groupId &&
        current.groupRevision === selectedGroup.revision
          ? current.memberIds
          : [];
      return {
        groupId: selectedGroup.groupId,
        groupRevision: selectedGroup.revision,
        memberIds: currentMemberIds.includes(entityId)
          ? currentMemberIds.filter((candidate) => candidate !== entityId)
          : [...currentMemberIds, entityId],
      };
    });
  }

  function issueSplit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSplit) return;
    const command = submitOrder({
      kind: 'split',
      memberIds: splitMemberIds,
      newGroupId,
    });
    if (!command) return;
    setSplitSelection(null);
    setNewGroupSuffixInput(null);
  }

  function issueMerge() {
    if (!mergeSourceGroup) return;
    submitOrder({
      kind: 'merge',
      sourceGroupId: mergeSourceGroup.groupId,
      sourceGroupRevision: mergeSourceGroup.revision,
    });
  }

  function updateFormationDraft(
    update: Partial<Omit<FormationDraft, 'groupId' | 'groupRevision' | 'submittedCommandId'>>,
  ) {
    if (!selectedGroup) return;
    setFormationDraft({
      groupId: selectedGroup.groupId,
      groupRevision: selectedGroup.revision,
      filesPerRank: formationFilesInput,
      rankCount: formationRowsInput,
      shape: formationShape,
      facingDegrees: formationFacingInput,
      stance: formationStance,
      ...update,
    });
  }

  function issueFormation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!formationInputValid) return;
    const command = submitOrder({
      kind: 'form',
      formation: {
        filesPerRank: formationFiles,
        ...(hasFormationRows ? { rankCount: formationRows } : {}),
        ...(formationShape === 'wedge' ? { shape: 'wedge' as const } : {}),
        facingRadians: ((formationFacingDegrees * Math.PI) / 180) % (2 * Math.PI),
        ...(formationStance === 'shieldwall' ? { stance: 'shieldwall' as const } : {}),
      },
    });
    if (command && currentFormationDraft)
      setFormationDraft({ ...currentFormationDraft, submittedCommandId: command.commandId });
  }

  const controlsDisabled = status !== 'ready' || battleEnded || !clock;
  const tick = observation?.tick;
  const gameSeconds = observation ? observation.tick / observation.tickHz : null;
  const environment = observation?.environment;
  const observedGate = observation?.structures?.find(
    ({ obstacle }) => obstacle.obstacleId === 'timber-gate',
  );
  const dromedaryObservation = observation?.animalContacts?.find(
    ({ entityId }) => entityId === 'yard-dromedary',
  );
  const deliveryCamel = observation?.animalContacts?.find(
    ({ entityId }) => entityId === PACK_DELIVERY_CAMEL_ID,
  );
  const deliveryPack = observation?.groundPackContacts?.[0];
  const deliveryPackAtDestination =
    deliveryPack?.positionMeters.x === PACK_DELIVERY_RECEIVING_POINT.x &&
    deliveryPack.positionMeters.z === PACK_DELIVERY_RECEIVING_POINT.z;
  const groundPackStatus = deliveryPackAtDestination
    ? deliveryPack.visibility === 'visible'
      ? 'pair delivered'
      : 'pair last seen at receiving yard'
    : deliveryPack?.visibility === 'visible'
      ? 'pair at filling yard'
      : deliveryPack
        ? 'pair last seen at filling yard'
        : undefined;
  const deliveryLoadStatus = deliveryCamel?.packGear?.loaded
    ? `${PACK_DELIVERY_SIDE_MASS_KG * 2} kg pair loaded`
    : 'empty saddle';
  const windSpeed = environment
    ? Math.hypot(
        environment.forcing.windMetersPerSecond.x,
        environment.forcing.windMetersPerSecond.z,
      )
    : null;

  return (
    <main className="command-preview">
      <header className="command-preview__header command-preview__hud">
        <div className="command-preview__identity">
          <a className="command-preview__crest" href="/" aria-label="Shieldwall main menu">
            <i aria-hidden="true" />
          </a>
          <div className="command-preview__battle-name">
            <h1>
              {customConfiguration?.name ??
                (isSpectatorMode
                  ? 'CPU vs CPU'
                  : isSkirmishArena ||
                      isRangedSkirmish ||
                      isPerceptionSkirmish ||
                      isFordArena ||
                      isWeatherPresentation ||
                      isWinterMeadowArena ||
                      isRaisedDeckArena ||
                      isClearanceTrial ||
                      isFormationContactArena ||
                      isEngagementStanceArena ||
                      isLocalGuardArena ||
                      isActiveDefenseArena ||
                      isEvasionArena ||
                      isInfantryChargeArena ||
                      isWeaponLossArena ||
                      isWoundTimingArena ||
                      isFreshLegWoundArena ||
                      isWoundInterruptionArena ||
                      isWoundResponseArena ||
                      isWoundMoraleArena ||
                      isBowWoundInterruptionArena ||
                      isCriticalImpactArena ||
                      isShieldComparisonArena ||
                      isShieldPickupArena ||
                      isWeaponPickupArena ||
                      isVolleyYardArena ||
                      isFireArena ||
                      isStructuresArena ||
                      isFireLightingArena ||
                      isRidgeFenceArena ||
                      isWoodedGorgeArena ||
                      isFlankingTrial ||
                      isCoverRouteTrial ||
                      isCliffHamletArena ||
                      isCliffHamletHillsideArena ||
                      isHamletYardArena ||
                      isCrossroadsInnArena ||
                      isBridgeFordArena ||
                      isMarshBasinArena ||
                      isAbandonedVillageArena ||
                      isOldCemeteryArena ||
                      isInhabitedVillageArena ||
                      isFerryArena ||
                      isCombinedSkirmishArena ||
                      isFrankishEstateArena ||
                      isListeningYardArena ||
                      isVoiceYardArena ||
                      isMessengerArena ||
                      isCrossingArena
                    ? 'Shieldwall'
                    : 'Training grounds')}
            </h1>
            <p>
              {customConfiguration ? (
                <>
                  {SANDBOX_ARENAS.find(({ id }) => id === customConfiguration.arenaId)?.label} ·{' '}
                  {
                    SANDBOX_CONDITIONS.find(({ id }) => id === customConfiguration.conditions)
                      ?.label
                  }{' '}
                  · Seed {customConfiguration.seed}
                </>
              ) : isFireLightingArena ? (
                `Firelight at Timber Gate · ${fireLightingLabels[fireLightingPreset]}`
              ) : isStructuresArena ? (
                `Timber Gate · ${structurePreset === 'dry' ? 'Dry timber' : 'Saturated timber'}`
              ) : isFireArena ? (
                `Ember Meadow · ${firePreset === 'dry' ? 'Dry wind' : firePreset === 'wet' ? 'Steady rain' : 'Moonlit fire'}`
              ) : isWeatherFordArena ? (
                'Reedwater Ford · Weather observation'
              ) : isWeatherArena ? (
                'Weather field · Stationary sight line'
              ) : isWinterMeadowArena ? (
                `Winter Meadow · ${winterLayout === 'dry' ? 'Dry meadow' : winterLayout === 'snow' ? 'Settled snow' : 'Falling snow'}`
              ) : isRaisedBridgeRankWaypointsArena ? (
                'Raised Bridge · Bank waypoints'
              ) : isRaisedBridgeRankArena ? (
                'Raised Bridge · Six-warrior rank'
              ) : isRaisedBridgeArena ? (
                isRaisedBridgeCompanyArena ? (
                  'Raised Bridge · Formation crossing'
                ) : (
                  'Raised Bridge · Bridge deck and shallow ford'
                )
              ) : isRaisedDeckArena ? (
                isRockShelterArena ? (
                  'Split Rock Shelter'
                ) : isKnightsTowerArena ? (
                  'Knight’s Tower · Fortified courtyard'
                ) : isTowerCompaniesArena ? (
                  'Watchtower · Company combat'
                ) : isTowerArena ? (
                  'Watchtower · Entrance and fighting deck'
                ) : isRaisedDeckCombatArena ? (
                  'Raised Deck · Combat'
                ) : isRaisedDeckRampArena ? (
                  `Raised Deck · ${useRaisedDeckRamp ? 'Ramp approach' : 'Stair control'}`
                ) : isRaisedDeckStairArena ? (
                  'Raised Deck · Stair exchange'
                ) : isRaisedDeckGroupsArena ? (
                  'Raised Deck · Overlapping formations'
                ) : (
                  'Raised Deck · Overlapping destinations'
                )
              ) : isClearanceTrial ? (
                `Clearance Trial · ${CLEARANCE_LABELS[clearanceLayout]}`
              ) : isTurningYard ? (
                'Turning Yard · Formation reorientation'
              ) : isFormationContactArena ? (
                `Formation Contact · ${formationContactLabels[formationContactLayout]}`
              ) : isEngagementStanceArena ? (
                `Engagement Stances · ${engagementLayoutLabels[engagementStanceLayout]}`
              ) : isInfantryChargeArena ? (
                `Charge Trial · ${infantryChargeLabels[infantryChargeLayout]}`
              ) : isVolleyYardArena ? (
                `Volley Yard · ${volleyYardLabels[volleyYardLayout]}`
              ) : isLocalGuardArena ? (
                `Guard Trial · ${guardLayoutLabels[guardLayout]}`
              ) : isActiveDefenseArena ? (
                `Active Defense · ${activeDefenseLabels[activeDefenseLayout]}`
              ) : isEvasionArena ? (
                `Evasion Trial · ${evasionLayoutLabels[evasionLayout]}`
              ) : isLastArrowArena ? (
                `Last Arrow · ${sidearmLabels[sidearmLoadout]}`
              ) : isWeaponLossArena ? (
                `Weapon Loss · ${weaponLossLabels[weaponLossLayout]}`
              ) : isWoundTimingArena ? (
                'Wound Timing'
              ) : isFreshLegWoundArena ? (
                'Leg Wound'
              ) : isWoundInterruptionArena ? (
                'Wound Interruption'
              ) : isWoundResponseArena ? (
                'Wound Response'
              ) : isWoundMoraleArena ? (
                'Wound Morale'
              ) : isBowWoundInterruptionArena ? (
                'Bow Wound Interruption'
              ) : isCriticalImpactArena ? (
                'Critical Impact'
              ) : isShieldDropArena ? (
                'Shield Drop'
              ) : isShieldPickupArena ? (
                'Shield Recovery'
              ) : isShieldGripArena ? (
                'Shield Grip'
              ) : isWeaponPickupArena ? (
                'Weapon Recovery · Shared equipment'
              ) : isMeleeCadenceArena ? (
                'Melee Timing · Matched shieldwalls'
              ) : isTerrainTrafficArena ? (
                'Stone Gates · Coordinated passage drill'
              ) : isCrossingArena ? (
                `${crossingTitle} · ${isTimberFordArena ? 'Opening passage' : isReturnCrossingArena ? 'Two fords' : isShiftingConvoyDrill ? shiftingTrafficLabels[shiftingTrafficMode] : isBendingFordArena ? 'Bending ford' : terrainGateLayoutLabels[terrainGateLayout]}`
              ) : isFordArena ? (
                'Reedwater Ford · CPU skirmish'
              ) : isTerrainSightArena ? (
                'Ridge and Grove · Terrain sight drill'
              ) : isWoodedGorgeArena ? (
                'Wooded Gorge · 8 versus 16'
              ) : isRidgeFenceArena ? (
                `Ridge and Fence · ${ridgeFenceLinePreset === 'intact' ? 'Intact line' : ridgeFenceLinePreset === 'wounded' ? 'Wounded line' : 'Gap in the line'} · ${ridgeFenceLinePreset === 'gap' ? '11' : '12'} versus 12`
              ) : isFlankingTrial ? (
                `Flanking Trial · ${flankingApproach === 'open' ? 'Open approach' : 'Sheltered approach'}`
              ) : isCoverRouteTrial ? (
                `Cover Route Trial · Reed archers ${coverRouteArchers === 'visible' ? 'visible to Hill at opening' : coverRouteArchers === 'hidden' ? 'hidden from Hill at opening' : 'absent at Hill opening'}`
              ) : isCliffHamletHillsideArena ? (
                'Cliff Hamlet Hillside'
              ) : isCliffHamletArena ? (
                'Cliff Hamlet'
              ) : isHamletYardArena ? (
                'Hamlet Yard'
              ) : isCrossroadsInnArena ? (
                'Crossroads Inn'
              ) : isBridgeFordArena ? (
                'Causeway and Ford'
              ) : isMarshBasinArena ? (
                'Marsh Basin'
              ) : isInhabitedVillageArena ? (
                'Inhabited Village'
              ) : isOldCemeteryArena ? (
                'Old Cemetery'
              ) : isAbandonedVillageArena ? (
                'Abandoned Village'
              ) : isFrankishArchersArena ? (
                'Frankish Estate Archers · Reed retinue versus Hill retinue'
              ) : isFrankishEstateArena ? (
                'Frankish Estate · Reed retinue versus Hill retinue'
              ) : isListeningYardArena ? (
                `Listening Yard · ${listeningYardClashes ? 'Melee clashes · ' : ''}${listeningYardLayout === 'quiet' ? 'Quiet ground' : 'Heavy rain'}`
              ) : isVoiceYardArena ? (
                `Voice Yard · ${voiceYardLayout === 'clear' ? 'Clear call' : voiceYardLayout === 'rain' ? 'Heavy rain' : 'Screened receiver'}`
              ) : isMessengerArena ? (
                `${messengerArenaTitle} · ${messengerArenaSubtitle}`
              ) : isMessengerCpuArena ? (
                `CPU Messenger · ${courierCpuLayoutLabels[courierCpuLayout]}`
              ) : isBarricadeTrial ? (
                `Barricade Trial · ${barricadeLayoutLabels[barricadeLayout]}`
              ) : isDromedaryArena ? (
                `Dromedary Yard · ${dromedaryLayout === 'narrow' ? 'Narrow passage' : 'Wide yard'}`
              ) : isPackDeliveryArena ? (
                `Nile water delivery · ${packDeliveryLayout === 'narrow' ? 'Loaded detour' : packDeliveryLayout === 'wide' ? 'Wide gate' : 'Occupied receiving yard'}`
              ) : isFreeAnimalsArena ? (
                animalDrill === 'yard' ? (
                  'Free animals · Observation lifecycle drill'
                ) : (
                  'Free animals · Fire reaction and injury drill'
                )
              ) : isMountedChargeArena ? (
                `Mounted Charge · ${mountedChargeLayoutLabels[mountedChargeLayout]}`
              ) : isMountedHorsesArena ? (
                `Mounted approach · ${mountedLayout === 'open' ? 'Open lane' : 'Solid barricade'}`
              ) : isMountedPassageArena ? (
                'Mounted Passage · Two riders'
              ) : isMountedFordArena ? (
                `Mounted ford · ${mountedFordCurrent === 'still' ? 'Crossing drill' : mountedFordCurrent === 'moderate' ? 'Moderate cross-current' : 'Strong cross-current'}`
              ) : isDraftTransportArena ? (
                `Draft transport · ${draftProfile === 'cart-v1' ? 'Cart' : 'Carriage'} · ${draftLoaded ? 'Loaded' : 'Empty'} · ${draftLayout === 'lane' ? 'Level lane' : draftLayout === 'grade' ? 'Muddy grade' : draftLayout === 'gate' ? 'Width gate' : 'Fire yard'}`
              ) : isFerryFireArena ? (
                `Quay Fire · ${ferryLayout === 'clear' ? 'Clear evacuation landing' : 'Occupied evacuation landing'}`
              ) : isFerryRescueArena ? (
                `Midchannel Rescue · ${ferryRescueLayout === 'intact' ? 'Intact control' : ferryRescueLayout === 'occupied' ? 'Occupied receiving shore' : 'Disabled shuttle'}`
              ) : isFerryContestedArena ? (
                `Contested Crossing · ${ferryContestedLayout === 'intact' ? 'Intact crossing' : 'Disabled shuttle'}`
              ) : isFerryRouteArena ? (
                'Reed Shoal · Cargo passage'
              ) : hasCargoLandingVariant ? (
                `${isRiverbankPortArena ? 'Riverbank Port' : 'Ferry cargo'} · ${ferryLayout === 'clear' ? 'Clear cargo slot' : 'Occupied cargo slot'}`
              ) : isPassengerFerryArena ? (
                `Ferry drill · ${ferryLayout === 'clear' ? 'Clear landings' : 'Occupied receiving landing'}`
              ) : isWarDogsArena ? (
                `War dog handling · ${warDogLayout === 'open' ? 'Open approach' : 'Sight screen'}`
              ) : isCombinedSkirmishArena ? (
                `M5 combined skirmish · ${combinedSkirmishSize} actors · ${isSpectatorMode ? 'CPU vs CPU' : 'CPU opponent'}${combinedSeed === undefined ? '' : ` · Seed ${combinedSeed}`}`
              ) : isPerceptionDrill ? (
                'Sight drill · Scout around cover'
              ) : isPerceptionSkirmish ? (
                'Reed versus Hill · Directional visibility'
              ) : isRangedDrill ? (
                'Archery drill · 4 versus 6'
              ) : isRangedSkirmish ? (
                'Reed versus Hill · 12 versus 12 · Bows and melee'
              ) : isSkirmishArena ? (
                `Reed versus Hill · ${skirmishSize} versus ${skirmishSize} · ${isSpectatorMode ? 'CPU vs CPU' : 'CPU opponent'}`
              ) : isMoraleArena ? (
                'Morale drill · 12 versus 12'
              ) : isShieldwallArena ? (
                'Shieldwall drill · 12 versus 12'
              ) : isDuelArena ? (
                'Melee duel · 1 versus 1'
              ) : isTrafficArena ? (
                <>
                  <strong>Traffic training arena</strong> · 12 versus 12
                </>
              ) : isChokepointArena ? (
                <>
                  <strong>Chokepoint training arena</strong> · 12 versus 12
                </>
              ) : (
                'Condition drill · 12 versus 12'
              )}
            </p>
          </div>
        </div>
        <section className="command-preview__rates" aria-labelledby="battle-rate-label">
          <div className="command-preview__time">
            <h2 id="battle-rate-label" className="command-preview__sr-only">
              Battle rate
            </h2>
            <strong>{gameSeconds == null ? '—' : `${gameSeconds.toFixed(1)} s`}</strong>
            <span>
              {battleEnded
                ? 'Finished'
                : clock?.suspended
                  ? 'Suspended'
                  : clock?.requestedRate === 0
                    ? 'Paused'
                    : 'Battle time'}
            </span>
          </div>
          {isSpectatorMode && (
            <label className="command-preview__view-selector">
              View faction
              <select
                value={viewFactionId}
                disabled={status !== 'ready'}
                onChange={(event) => {
                  const factionId = event.target.value === 'hill' ? 'hill' : 'reed';
                  setViewFactionId(factionId);
                  selectedGroupIdRef.current = '';
                  selectedEntityIdRef.current = null;
                  send({ kind: 'set-view-faction', factionId });
                }}
              >
                <option value="reed">Reed</option>
                <option value="hill">Hill</option>
              </select>
            </label>
          )}
          <div className="command-preview__rate-buttons">
            {rates.map((rate) => (
              <button
                key={rate}
                type="button"
                aria-pressed={clock?.requestedRate === rate}
                disabled={controlsDisabled}
                title={rate === 0 ? 'Pause or resume with Space' : undefined}
                onClick={() => send({ kind: 'set-rate', rate })}
              >
                {rate === 0 ? 'Pause' : `${rate}×`}
              </button>
            ))}
          </div>
        </section>
        <div className="command-preview__menu">
          {campaignBattle ? (
            <a className="command-preview__back" href="/?mode=campaign">
              Reed March
            </a>
          ) : (
            <>
              {isCustomArena && (
                <a className="command-preview__back" href={sandboxHref('setup')}>
                  Edit scenario
                </a>
              )}
              <a className="command-preview__back" href={activeScenario.href}>
                {activeScenario.restart}
              </a>
            </>
          )}
          {isFreeAnimalsArena && (
            <a
              className="command-preview__back"
              href={freeAnimalHref(animalDrill === 'yard' ? 'hazard' : 'yard')}
            >
              {animalDrill === 'yard' ? 'Hazard reaction drill →' : '← Yard observation drill'}
            </a>
          )}
          <ScenarioLibrary groups={scenarioGroups} setupHref={sandboxHref('setup')} />
        </div>
      </header>

      {error && (
        <div className="command-preview__error" role="alert">
          <strong>Simulation unavailable.</strong> {error}
        </div>
      )}

      {battleOutcome && (
        <section
          className={`command-preview__outcome is-${battleLost ? 'defeat' : battleOutcome.status}`}
          aria-label="Battle objective"
        >
          {battleOutcome.status === 'ongoing' ? (
            <>
              <strong>
                {isDromedaryArena
                  ? 'Observe the neutral dromedary and compare the matched yard layouts'
                  : isFreeAnimalsArena
                    ? 'Observe the animals as they move and react'
                    : isListeningYardArena
                      ? listeningYardClashes
                        ? 'Listen for weapon clashes from behind the storehouse'
                        : 'Listen for the hidden patrol without revealing its position'
                      : isRaisedDeckArena
                        ? 'Move both Reed walkers to the same X and Z on separate levels'
                        : isWinterMeadowArena
                          ? 'March the Reed line across the meadow and observe the winter footing'
                          : isCrossingArena
                            ? isBendingFordArena
                              ? 'Exchange Reed lines through the bending ford'
                              : 'Exchange both Reed lines across the shallow river shelf'
                            : isMessengerArena
                              ? isMessengerPursuitArena
                                ? 'Deliver the movement order to the marching line'
                                : isMessengerLifecycleArena
                                  ? 'Bring the messenger back for a fresh assignment'
                                  : isMessengerRegroupArena
                                    ? 'Deliver a regroup order to the groups involved'
                                    : isMessengerSuccessionArena
                                      ? 'Keep the order moving through a change of command'
                                      : 'Carry the movement order through the gate to the receiver'
                              : isVoiceYardArena
                                ? 'Deliver the movement order from commander to receiver'
                                : isFrankishEstateArena
                                  ? 'Command the Reed retinue around the estate and break the Hill retinue'
                                  : isCombinedSkirmishArena
                                    ? 'Coordinate the mixed force and break the opposing line'
                                    : isDraftTransportArena
                                      ? 'Harness the horse and drive the vehicle to the marker'
                                      : isMountedHorsesArena
                                        ? 'Mount, charge and resolve contact'
                                        : isMountedFordArena
                                          ? 'Reach the north bank on foot and on horseback'
                                          : isFerryContestedArena
                                            ? ferryContestedLayout === 'intact'
                                              ? 'Cross the channel and reinforce the north bank'
                                              : 'Hold the north bank and recover the stranded reinforcements'
                                            : isPackDeliveryArena
                                              ? 'Observe the handler deliver the balanced water packs'
                                              : 'Break the opposing force'}
              </strong>
              <span>
                Time remaining{' '}
                {Math.ceil((battleOutcome.timeLimitTick - observation!.tick) / observation!.tickHz)}{' '}
                s
              </span>
            </>
          ) : (
            <>
              <div role="status">
                <h2>
                  {isFreeAnimalsArena || isDromedaryArena || isPackDeliveryArena
                    ? 'Drill complete'
                    : battleOutcome.status === 'draw'
                      ? 'Draw'
                      : isSpectatorMode
                        ? `${battleOutcome.winnerFactionId === 'reed' ? 'Reed' : 'Hill'} victory`
                        : battleOutcome.winnerFactionId === observation!.factionId
                          ? 'Victory'
                          : 'Defeat'}
                </h2>
                <p>
                  {outcomeReason(battleOutcome.reason)} ·{' '}
                  {(battleOutcome.resolvedTick / observation!.tickHz).toFixed(1)} s
                </p>
                {ownCriticalCasualtyLabel && <p>{ownCriticalCasualtyLabel}</p>}
              </div>
              {campaignBattle ? (
                <div>
                  {campaignPersistence.status === 'saving' && (
                    <p role="status">Recording the chapter in the campaign journal…</p>
                  )}
                  {campaignPersistence.status === 'saved' && (
                    <a className="command-preview__back" href="/?mode=campaign">
                      Continue Reed March
                    </a>
                  )}
                  {campaignPersistence.status === 'error' && (
                    <div className="command-preview__error" role="alert">
                      <p>{campaignPersistence.message}</p>
                      <button type="button" onClick={onRetryCampaign}>
                        Retry saving result
                      </button>
                      <a className="command-preview__back" href="/?mode=campaign">
                        Return to Reed March
                      </a>
                    </div>
                  )}
                </div>
              ) : (
                <a
                  className="command-preview__back"
                  href={
                    isFreeAnimalsArena
                      ? freeAnimalHref(animalDrill)
                      : isDromedaryArena
                        ? commandArenaHref('dromedary')
                        : commandArenaHref(currentArena ?? 'skirmish', skirmishSize)
                  }
                >
                  Restart battle
                </a>
              )}
            </>
          )}
        </section>
      )}
      <div className="command-preview__tactical">
        <section
          className="command-preview__arena"
          aria-label={
            isCustomArena
              ? 'Custom tactical arena'
              : isVoiceYardArena
                ? 'Voice Yard tactical arena'
                : isMessengerArena
                  ? `${messengerArenaTitle} tactical arena`
                  : isWinterMeadowArena
                    ? 'Winter Meadow tactical arena'
                    : isRaisedDeckArena
                      ? 'Raised Deck tactical arena'
                      : isClearanceTrial
                        ? 'Clearance Trial tactical arena'
                        : isFormationContactArena || isTurningYard
                          ? `${isTurningYard ? 'Turning Yard' : 'Formation Contact'} tactical arena`
                          : isEngagementStanceArena
                            ? 'Engagement Stances tactical arena'
                            : isLocalGuardArena
                              ? 'Guard Trial tactical arena'
                              : isMeleeCadenceArena
                                ? 'Melee Timing tactical arena'
                                : isVolleyYardArena
                                  ? 'Volley Yard tactical arena'
                                  : isActiveDefenseArena
                                    ? 'Active Defense tactical arena'
                                    : isEvasionArena
                                      ? 'Evasion Trial tactical arena'
                                      : isInfantryChargeArena
                                        ? 'Charge Trial tactical arena'
                                        : isCrossingArena
                                          ? `${crossingTitle} tactical arena`
                                          : isListeningYardArena
                                            ? 'Listening Yard tactical arena'
                                            : isFrankishEstateArena
                                              ? 'Frankish Estate tactical arena'
                                              : isStructuresArena || isFireLightingArena
                                                ? 'Timber Gate tactical arena'
                                                : isFireArena
                                                  ? 'Fire tactical arena'
                                                  : supportsRanged
                                                    ? 'Ranged tactical arena'
                                                    : isCombinedSkirmishArena
                                                      ? 'Combined skirmish tactical arena'
                                                      : isSkirmishArena
                                                        ? 'Skirmish tactical arena'
                                                        : isMoraleArena
                                                          ? 'Morale tactical arena'
                                                          : isShieldwallArena
                                                            ? 'Shieldwall tactical arena'
                                                            : isDuelArena
                                                              ? 'Melee duel tactical arena'
                                                              : isTrafficArena
                                                                ? 'Traffic tactical arena'
                                                                : isChokepointArena
                                                                  ? 'Chokepoint tactical arena'
                                                                  : isCliffHamletHillsideArena
                                                                    ? 'Cliff Hamlet Hillside tactical arena'
                                                                    : 'Condition drill tactical arena'
          }
        >
          <Suspense fallback={<p role="status">Preparing the tactical arena…</p>}>
            <BattlefieldView
              observation={observation}
              clock={clock}
              selectedGroupId={selectedGroupId}
              selectedEntityId={selectedEntityId}
              spearmanArtPreview={isSpearmanArtPreview}
              showHeardSoundClasses={isListeningYardArena && listeningYardClashes}
              moveDestination={
                battleEnded || isSpectatorMode
                  ? null
                  : activeWaypointDraft
                    ? (activeWaypointDraft.destinations.at(-1) ?? null)
                    : hasQueuedWaypointRoute
                      ? (removableWaypointStops.at(-1)?.point ?? null)
                      : liveWaypointStops
                        ? (liveWaypointStops.at(-1)?.point ?? null)
                        : moveDestination
              }
              routePreview={battleEnded ? null : visibleRoutePreview}
              commandInput={commandInput}
              initialSimplerDistantShadows={isCombinedSkirmishArena && combinedSkirmishSize === 200}
              onSelectEntity={chooseEntity}
              onSelectEntities={chooseEntities}
              onAttackEntity={attackOnBattlefield}
              onMountEntity={mountWithSelection}
              onMove={moveOnBattlefield}
              onRemoveWaypoint={removeWaypointOnBattlefield}
            />
          </Suspense>
          <p className="command-preview__field-hints">
            <span role="status">
              {activeEnemyAim
                ? `Choose a visible enemy to ${enemyOrderLabels[activeEnemyAim]}. Esc cancels.`
                : fieldOrderNotice}
            </span>
            {!activeEnemyAim &&
              !fieldOrderNotice &&
              (isSpearmanArtPreview
                ? 'Norse spearman preview · drag to orbit · scroll to zoom'
                : isSpectatorMode
                  ? 'Click to inspect · Space to pause'
                  : !selectedGroup
                    ? 'Click or drag a box to select · Shift-drag to rotate'
                    : supportedWaypoints && commandInput.canPlaceWaypoint
                      ? 'Click a walkable surface to add a stop · Click a stop to remove · Esc to deselect'
                      : [
                          canPlaceFieldWaypoint
                            ? commandInput.canSetFacing
                              ? 'Click ground to add a stop · Shift-drag to face · Click a stop to remove'
                              : canQueueMountedWaypoints
                                ? 'Click ground to add a stop · Click a stop to remove'
                                : 'Click ground to move'
                            : fieldWaypointReason
                              ? `${fieldWaypointReason} Right-click ground to replace the route.`
                              : (fieldMoveUnavailable ?? 'Click a friendly unit to select'),
                          contextualCombat?.canAttack
                            ? contextualCombat.containsMountedAttack
                              ? 'Click an enemy to Attack'
                              : 'Click an enemy to queue Attack'
                            : undefined,
                          contextualCombat?.canCharge
                            ? 'Double-click an enemy to Charge'
                            : undefined,
                          contextualMount ? 'Click a horse to Mount' : undefined,
                          'Esc to deselect',
                        ]
                          .filter(Boolean)
                          .join(' · '))}
          </p>
        </section>
        <div
          className={`command-preview__workspace${showsMountedControls || isDraftTransportArena || isFerryArena ? ' has-mount-controls' : ''}`}
        >
          <section className="command-preview__panel" aria-labelledby="groups-title">
            <div className="command-preview__panel-heading">
              <div>
                <span className="command-preview__eyebrow">
                  {observation?.factionId === 'hill' ? 'Hill' : 'Reed'} faction
                </span>
                <h2 id="groups-title">Warband</h2>
              </div>
              <span>{observation?.ownGroups.length ?? 0} groups</span>
            </div>

            <label htmlFor="command-group">Selected group</label>
            <select
              id="command-group"
              value={selectedGroupId}
              disabled={status !== 'ready' || !observation?.ownGroups.length}
              onChange={(event) => chooseGroup(event.target.value)}
            >
              <option value="">
                {status !== 'ready'
                  ? 'Waiting for frame…'
                  : observation?.ownGroups.length
                    ? 'No group selected'
                    : 'No active groups'}
              </option>
              {observation?.ownGroups.map((group) => (
                <option key={group.groupId} value={group.groupId}>
                  {groupTitle(group.groupId)} · {group.memberIds.length} members
                </option>
              ))}
            </select>
            {battlefieldGroupIds.length > 1 && <p>{battlefieldGroupIds.length} groups selected</p>}
            {selectedForMove?.hasRemoteGroup && <p>Order remote groups individually.</p>}
            {commandActions.length > 0 && (
              <BattlefieldCommandBar actions={commandActions} onExecute={issueBattlefieldCommand} />
            )}
            {(riderGroupShortcut || driverGroupShortcut) && (
              <div className="command-preview__order-actions">
                {riderGroupShortcut && (
                  <button type="button" onClick={() => chooseGroup(riderGroupShortcut)}>
                    Select rider
                  </button>
                )}
                {driverGroupShortcut && (
                  <button type="button" onClick={() => chooseGroup(driverGroupShortcut)}>
                    Select driver
                  </button>
                )}
              </div>
            )}
          </section>
          {isCliffHamletHillsideArena && (
            <section className="command-preview__panel" aria-labelledby="hillside-approach-title">
              <div className="command-preview__panel-heading">
                <h2 id="hillside-approach-title">Approach to the tower</h2>
              </div>
              <p id="cliff-hamlet-hillside-help">
                The switchback climbs gently in the open. Trees screen the shorter, steeper climb.
                Both approaches lead to the tower courtyard.
              </p>
              {[
                {
                  label: 'Take the switchback',
                  route: CLIFF_HAMLET_HILLSIDE_ROUTES.switchback,
                },
                {
                  label: 'Take the screened climb',
                  route: CLIFF_HAMLET_HILLSIDE_ROUTES.screened,
                },
              ].map(({ label, route: [first, ...remainingWaypointsMeters] }) => (
                <button
                  key={label}
                  type="button"
                  aria-describedby="cliff-hamlet-hillside-help"
                  disabled={
                    ordersDisabled || selectedGroup?.groupId !== CLIFF_HAMLET_HILLSIDE_GROUP_ID
                  }
                  onClick={() => {
                    setDestinationX(String(CLIFF_HAMLET_HILLSIDE_DESTINATION.x));
                    setDestinationZ(String(CLIFF_HAMLET_HILLSIDE_DESTINATION.z));
                    submitOrder({
                      kind: 'move',
                      destinationMeters: { x: first.x, z: first.z },
                      remainingWaypointsMeters,
                    });
                  }}
                >
                  {label}
                </button>
              ))}
            </section>
          )}
          {showRiderPanel && (
            <section className="command-preview__panel" aria-labelledby="mount-title">
              <div className="command-preview__panel-heading">
                <h2 id="mount-title">Horse and rider</h2>
              </div>
              <p
                role="status"
                aria-live="polite"
                data-mount-phase={mountedAssociation?.phase ?? 'separate'}
              >
                {!mountedRider
                  ? 'Select the rider group to mount.'
                  : riderPending === 'mount' && !mountedAssociation && clock?.requestedRate === 0
                    ? 'Mount order queued. Choose 1× to start.'
                    : mountedAssociation
                      ? `${mountedAssociation.phase[0].toUpperCase()}${mountedAssociation.phase.slice(1)}`
                      : (boardingUnavailable ?? 'Ready to mount.')}
              </p>
              {mountedHorse?.ownHorseCondition && (
                <p>
                  Horse stamina {Math.round(mountedHorse.ownHorseCondition.staminaFraction * 100)}%
                  {' · '}Fear {Math.round(mountedHorse.ownHorseCondition.fearFraction * 100)}%
                  {' · '}Injury {Math.round(mountedHorse.ownHorseCondition.injuryFraction * 100)}%
                </p>
              )}
              <div className="command-preview__order-actions" hidden={isSpectatorMode}>
                {!isMountedFordArena && (
                  <button
                    type="button"
                    disabled={
                      ordersDisabled ||
                      !mountedRider ||
                      battlefieldGroupIds.length !== 1 ||
                      selectedGroup?.memberIds.length !== 1 ||
                      mountedAssociation?.phase !== 'mounted'
                    }
                    onClick={() =>
                      submitOrder({
                        kind: 'move',
                        destinationMeters: mountedTarget,
                        style: 'charge',
                      })
                    }
                  >
                    Charge target
                  </button>
                )}
              </div>
            </section>
          )}
          {showDraftPanel && (
            <section className="command-preview__panel" aria-labelledby="draft-title">
              <div className="command-preview__panel-heading">
                <h2 id="draft-title">Horse and vehicle</h2>
              </div>
              <p
                role="status"
                aria-label="Draft harness status"
                aria-live="polite"
                data-harness-phase={draftHarness?.phase ?? 'separate'}
              >
                {!draftDriver ||
                selectedGroup?.memberIds.length !== 1 ||
                additionalGroupIds.length > 0
                  ? 'Select the driver group alone to harness.'
                  : draft?.pending?.kind === 'harness' && clock?.requestedRate === 0
                    ? 'Harness order queued. Choose 1× to start.'
                    : draftHarness?.phase === 'awaiting-landing'
                      ? 'Waiting for clear footing.'
                      : draftHarness
                        ? draftHarness.phase[0].toUpperCase() + draftHarness.phase.slice(1)
                        : (draft?.unavailable ?? 'Ready to harness.')}
              </p>
              {draftHorse?.ownHorseCondition && (
                <p>
                  Horse stamina {Math.round(draftHorse.ownHorseCondition.staminaFraction * 100)}%
                  {' · '}Fear {Math.round(draftHorse.ownHorseCondition.fearFraction * 100)}%{' · '}
                  Injury {Math.round(draftHorse.ownHorseCondition.injuryFraction * 100)}%
                </p>
              )}
              {draftVehicle?.ownVehicleCondition && (
                <p
                  role="status"
                  aria-label="Vehicle condition"
                  data-vehicle-status={draftVehicle.status}
                >
                  Vehicle integrity{' '}
                  {Math.round(draftVehicle.ownVehicleCondition.integrityFraction * 100)}%{' · '}
                  Cargo {Math.round(draftVehicle.ownVehicleCondition.cargoMassKilograms)} kg
                  {' · '}Cargo condition{' '}
                  {Math.round(draftVehicle.ownVehicleCondition.cargoConditionFraction * 100)}%
                </p>
              )}
              <div className="command-preview__order-actions">
                <button
                  type="button"
                  disabled={
                    ordersDisabled ||
                    !draftDriver ||
                    !selectedGroup?.memberIds.includes(draftDriver.entityId) ||
                    draftHarness?.phase !== 'harnessed'
                  }
                  onClick={() =>
                    submitOrder({
                      kind: 'move',
                      destinationMeters: draftTarget,
                    })
                  }
                >
                  Drive to marker
                </button>
              </div>
            </section>
          )}
          <section
            className="command-preview__panel"
            aria-labelledby="orders-title"
            hidden={isSpectatorMode}
          >
            <div className="command-preview__panel-heading">
              <div>
                <h2 id="orders-title">Orders</h2>
              </div>
            </div>

            {engagementMode !== undefined && (
              <>
                <label>
                  Engagement mode
                  <select
                    value={engagementMode}
                    disabled={ordersDisabled || engagementModeUnavailable !== undefined}
                    aria-describedby={
                      engagementModeUnavailable ? 'engagement-mode-unavailable' : undefined
                    }
                    onChange={(event) => {
                      const mode = engagementModeOptions.find(
                        (candidate) => candidate === event.target.value,
                      );
                      if (mode) issueEngagementMode(mode);
                    }}
                  >
                    <option value="default" disabled>
                      Scenario default
                    </option>
                    <option value="custom" disabled>
                      Custom
                    </option>
                    <option value="mixed" disabled>
                      Mixed
                    </option>
                    {engagementModeOptions.map((mode) => (
                      <option key={mode} value={mode}>
                        {engagementModeLabels[mode]}
                      </option>
                    ))}
                  </select>
                </label>
                {engagementModeUnavailable && (
                  <p className="command-preview__field-help" id="engagement-mode-unavailable">
                    {engagementModeUnavailable}
                  </p>
                )}
              </>
            )}

            {canSetCombatFormation && (
              <div role="group" aria-labelledby="combat-formation-label">
                <p id="combat-formation-label" className="command-preview__field-help">
                  Combat formation during Engage nearby
                </p>
                <div className="command-preview__order-actions">
                  {combatFormationPolicies.map((policy) => (
                    <button
                      key={policy}
                      type="button"
                      aria-pressed={combatFormation === policy}
                      disabled={ordersDisabled}
                      onClick={() => submitOrder({ kind: 'set-combat-formation', policy })}
                    >
                      {combatFormationLabels[policy]}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {battlefieldGroupIds.length === 1 &&
              supportsEngagementStance(observation?.rulesetId) &&
              selectedGroup?.engagementStance && (
                <label>
                  Engagement stance
                  <select
                    value={
                      selectedEngagementPolicy?.engagementStance ?? selectedGroup.engagementStance
                    }
                    disabled={ordersDisabled}
                    onChange={(event) => {
                      const stance = ENGAGEMENT_STANCES.find(
                        (candidate) => candidate === event.target.value,
                      );
                      if (stance) submitOrder({ kind: 'set-engagement-stance', stance });
                    }}
                  >
                    {ENGAGEMENT_STANCES.map((stance) => (
                      <option key={stance} value={stance}>
                        {engagementStanceLabels[stance]}
                      </option>
                    ))}
                  </select>
                </label>
              )}

            {isFlankingTrial && (
              <div className="command-preview__notice">
                <p id="flanking-opening-help">
                  Send Reed wall by the {flankingApproach} approach to X{' '}
                  {FLANKING_WAYPOINTS[flankingApproach].x}, Z{' '}
                  {FLANKING_WAYPOINTS[flankingApproach].z}. From there, use the normal movement form
                  to reach the shared contact point at X {FLANKING_CONTACT_POINT.x}, Z{' '}
                  {FLANKING_CONTACT_POINT.z}.
                </p>
                <button
                  type="button"
                  aria-describedby="flanking-opening-help"
                  disabled={
                    !selectedGroup || selectedGroup.groupId !== 'reed-wall' || ordersDisabled
                  }
                  onClick={() => {
                    const destination = FLANKING_WAYPOINTS[flankingApproach];
                    setDestinationX(String(destination.x));
                    setDestinationZ(String(destination.z));
                    submitOrder({
                      kind: 'move',
                      destinationMeters: destination,
                    });
                  }}
                >
                  Issue {flankingApproach} opening order
                </button>
                {selectedGroup && selectedGroup.groupId !== 'reed-wall' && (
                  <p className="command-preview__field-help">
                    Select reed-wall to issue this order.
                  </p>
                )}
              </div>
            )}

            {isCliffHamletArena && selectedGroup?.groupId === 'reed-wall' && (
              <div className="command-preview__notice">
                <p id="cliff-path-help">
                  Reed wall starts at the foot of the path to the tower. Advance to the courtyard
                  and reform on the high ground.
                </p>
                <button
                  type="button"
                  aria-describedby="cliff-path-help"
                  disabled={ordersDisabled}
                  onClick={() => {
                    const destination = CLIFF_HAMLET_ASCENT_DESTINATION;
                    setDestinationX(String(destination.x));
                    setDestinationZ(String(destination.z));
                    submitOrder({
                      kind: 'move',
                      destinationMeters: destination,
                    });
                  }}
                >
                  Advance up the path
                </button>
              </div>
            )}

            {isHamletYardArena && selectedGroup?.groupId === 'reed-wall' && (
              <div className="command-preview__notice">
                <p id="hamlet-yard-help">
                  The open approach has room to form up. The fenced yard offers cover through a
                  narrower gate.
                </p>
                {[
                  { label: 'Take the open approach', destination: hamletYardOpenDestination },
                  { label: 'Go through the yard gate', destination: hamletYardGateDestination },
                ].map(({ label, destination }) => (
                  <button
                    key={label}
                    type="button"
                    aria-describedby="hamlet-yard-help"
                    disabled={ordersDisabled}
                    onClick={() => {
                      setDestinationX(String(destination.x));
                      setDestinationZ(String(destination.z));
                      submitOrder({ kind: 'move', destinationMeters: destination });
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}

            {isCrossroadsInnArena && selectedGroup?.groupId === 'reed-wall' && (
              <div className="command-preview__notice">
                <p id="crossroads-inn-help">
                  The main road gives the rank room. The stable yard screens the approach and
                  funnels the rank through the exit onto the junction.
                </p>
                {[
                  { label: 'Take the main road', route: CROSSROADS_INN_ROUTES.road },
                  { label: 'Use the stable yard', route: CROSSROADS_INN_ROUTES.yard },
                ].map(({ label, route: [destination, ...remaining] }) => (
                  <button
                    key={label}
                    type="button"
                    aria-describedby="crossroads-inn-help"
                    disabled={ordersDisabled}
                    onClick={() => {
                      const finalDestination = remaining.at(-1) ?? destination;
                      setDestinationX(String(finalDestination.x));
                      setDestinationZ(String(finalDestination.z));
                      submitOrder({
                        kind: 'move',
                        destinationMeters: destination,
                        ...(remaining.length > 0 ? { remainingWaypointsMeters: remaining } : {}),
                      });
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}

            {isKnightsTowerArena && selectedGroup?.groupId === KNIGHTS_TOWER_COMPANY_ID && (
              <div className="command-preview__notice">
                {[
                  {
                    label: 'Move into the courtyard',
                    point: KNIGHTS_TOWER_YARD_DESTINATION,
                    surface: 'ground',
                  },
                  {
                    label: 'Enter the tower room',
                    point: TOWER_INTERIOR_DESTINATION,
                    surface: 'ground',
                  },
                  {
                    label: 'Climb to the fighting deck',
                    point: TOWER_PLATFORM_DESTINATION,
                    surface: RAISED_DECK_PLATFORM_ID,
                  },
                ].map(({ label, point, surface }) => (
                  <button
                    key={label}
                    type="button"
                    disabled={ordersDisabled}
                    onClick={() => {
                      setDestinationX(String(point.x));
                      setDestinationZ(String(point.z));
                      setDestinationSurfaceId(surface);
                      submitOrder({
                        kind: 'move',
                        destinationMeters: point,
                        destinationSurfaceId: surface,
                      });
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}

            {isMarshBasinArena && selectedGroup?.groupId === MARSH_BASIN_GROUP_ID && (
              <div className="command-preview__notice">
                <p id="marsh-basin-help">
                  The west ridge bends around the water with scrub for cover. The east channel is
                  shallower than the surrounding pools and leaves the line exposed.
                </p>
                {[
                  { label: 'Take the firm ridge', route: MARSH_BASIN_ROUTES.firm },
                  { label: 'Wade through the mud', route: MARSH_BASIN_ROUTES.mud },
                ].map(({ label, route: [destination, ...remaining] }) => (
                  <button
                    key={label}
                    type="button"
                    aria-describedby="marsh-basin-help"
                    disabled={ordersDisabled}
                    onClick={() => {
                      setDestinationX(String(MARSH_BASIN_ASSEMBLY.x));
                      setDestinationZ(String(MARSH_BASIN_ASSEMBLY.z));
                      submitOrder({
                        kind: 'move',
                        destinationMeters: destination,
                        destinationFacingRadians: 0,
                        remainingWaypointsMeters: remaining,
                      });
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}

            {isAbandonedVillageArena && selectedGroup?.groupId === ABANDONED_VILLAGE_GROUP_ID && (
              <div className="command-preview__notice">
                <p id="abandoned-village-help">
                  The old lane leads straight to the green. The ruined yard screens the approach and
                  leaves two narrow breaks through its walls.
                </p>
                {[
                  { label: 'Advance along the village lane', route: ABANDONED_VILLAGE_ROUTES.lane },
                  { label: 'Slip through the ruined yard', route: ABANDONED_VILLAGE_ROUTES.yard },
                ].map(({ label, route: [destination, ...remaining] }) => (
                  <button
                    key={label}
                    type="button"
                    aria-describedby="abandoned-village-help"
                    disabled={ordersDisabled}
                    onClick={() => {
                      setDestinationX(String(ABANDONED_VILLAGE_GREEN.x));
                      setDestinationZ(String(ABANDONED_VILLAGE_GREEN.z));
                      submitOrder({
                        kind: 'move',
                        destinationMeters: destination,
                        destinationFacingRadians: 0,
                        ...(remaining.length ? { remainingWaypointsMeters: remaining } : {}),
                      });
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}

            {isOldCemeteryArena && selectedGroup?.groupId === OLD_CEMETERY_GROUP_ID && (
              <div className="command-preview__notice">
                <p id="old-cemetery-help">
                  Both paths use the south gate. The chapel screens the west path. The east aisle is
                  shorter, and a standing scout can see over the graves.
                </p>
                {[
                  { label: 'Follow the chapel path', route: OLD_CEMETERY_ROUTES.chapel },
                  { label: 'Walk between the graves', route: OLD_CEMETERY_ROUTES.graves },
                ].map(({ label, route: [destination, ...remaining] }) => (
                  <button
                    key={label}
                    type="button"
                    aria-describedby="old-cemetery-help"
                    disabled={ordersDisabled}
                    onClick={() => {
                      setDestinationX(String(OLD_CEMETERY_DESTINATION.x));
                      setDestinationZ(String(OLD_CEMETERY_DESTINATION.z));
                      submitOrder({
                        kind: 'move',
                        destinationMeters: destination,
                        destinationFacingRadians: OLD_CEMETERY_DESTINATION.facingRadians,
                        remainingWaypointsMeters: remaining,
                      });
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}

            {isInhabitedVillageArena && selectedGroup?.groupId === INHABITED_VILLAGE_GROUP_ID && (
              <div className="command-preview__notice">
                <p id="inhabited-village-help">
                  The south gate admits Reed's full line. The west lane is screened by the chapel
                  and takes the rank through the gate one warrior at a time.
                </p>
                {[
                  { label: 'Enter through the south gate', route: INHABITED_VILLAGE_ROUTES.south },
                  { label: 'Take the west chapel lane', route: INHABITED_VILLAGE_ROUTES.west },
                ].map(({ label, route: [destination, ...remaining] }) => (
                  <button
                    key={label}
                    type="button"
                    aria-describedby="inhabited-village-help"
                    disabled={ordersDisabled}
                    onClick={() => {
                      setDestinationX(String(INHABITED_VILLAGE_DESTINATION.x));
                      setDestinationZ(String(INHABITED_VILLAGE_DESTINATION.z));
                      submitOrder({
                        kind: 'move',
                        destinationMeters: { x: destination.x, z: destination.z },
                        destinationFacingRadians: destination.facingRadians,
                        ...(remaining.length ? { remainingWaypointsMeters: remaining } : {}),
                      });
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}

            <form
              id="battlefield-move-order"
              className="command-preview__order-form"
              onSubmit={issueMove}
            >
              {isRaisedDeckArena && (
                <label>
                  Destination level
                  <select
                    value={destinationSurfaceId}
                    disabled={ordersDisabled || selectedGroupOnFerry}
                    onChange={(event) => {
                      setDestinationSurfaceId(event.target.value);
                      clearMoveDestinationNotice();
                      clearDraftRoutePreview();
                    }}
                  >
                    <option value="ground">
                      {isRaisedBridgeArena ? 'Ground' : 'Ground · Y 0 m'}
                    </option>
                    <option value={RAISED_DECK_PLATFORM_ID}>
                      {destinationLevelLabel(RAISED_DECK_PLATFORM_ID)} · Y{' '}
                      {raisedDeckPlatform?.elevationMeters ?? (isRaisedBridgeArena ? 2.5 : 3)} m
                    </option>
                  </select>
                </label>
              )}
              <div className="command-preview__coordinates">
                <label>
                  Destination X
                  <input
                    type="number"
                    step="any"
                    required={!activeWaypointDraft}
                    disabled={ordersDisabled || selectedGroupOnFerry}
                    value={destinationX}
                    onChange={(event) => {
                      setDestinationX(event.target.value);
                      clearMoveDestinationNotice();
                      clearDraftRoutePreview();
                    }}
                  />
                </label>
                <label>
                  Destination Z
                  <input
                    type="number"
                    step="any"
                    required={!activeWaypointDraft}
                    disabled={ordersDisabled || selectedGroupOnFerry}
                    value={destinationZ}
                    onChange={(event) => {
                      setDestinationZ(event.target.value);
                      clearMoveDestinationNotice();
                      clearDraftRoutePreview();
                    }}
                  />
                </label>
              </div>
              {activeWaypointDraft ? (
                <>
                  {activeWaypointDraft.destinations.length > 0 && (
                    <ol className="command-preview__waypoints" aria-label="Planned waypoints">
                      {activeWaypointDraft.destinations.map(
                        ({ x, z, surfaceId, facingRadians }, index) => (
                          <li key={`${index}:${x}:${z}`}>
                            X {x}, Z {z}
                            {surfaceId && ` · ${destinationLevelLabel(surfaceId)}`}
                            {facingRadians !== undefined &&
                              ` · Face ${displayDegrees(radiansToDegrees(facingRadians))}`}
                            {activeWaypointDraft.preview?.blockedWaypointIndex === index &&
                              ' · Unreachable in known terrain'}
                          </li>
                        ),
                      )}
                    </ol>
                  )}
                  <div className="command-preview__order-actions">
                    <button
                      type="button"
                      disabled={
                        !canMoveSelection ||
                        activeWaypointDraft.destinations.length >= MAX_MOVE_WAYPOINTS ||
                        Boolean(draftRankAppendUnavailable)
                      }
                      title={draftRankAppendUnavailable}
                      aria-description={draftRankAppendUnavailable}
                      onClick={addWaypointFromCoordinates}
                    >
                      Add waypoint
                    </button>
                    <button
                      type="button"
                      disabled={activeWaypointDraft.destinations.length === 0}
                      onClick={() =>
                        updateWaypointDraft(activeWaypointDraft.destinations.slice(0, -1))
                      }
                    >
                      Undo waypoint
                    </button>
                    <button
                      type="submit"
                      disabled={
                        !canMoveSelection ||
                        activeWaypointDraft.destinations.length < minimumDraftStops ||
                        Boolean(draftRankPlanUnavailable)
                      }
                      title={draftRankPlanUnavailable}
                      aria-description={draftRankPlanUnavailable}
                    >
                      Issue route
                    </button>
                    <button type="button" onClick={() => setWaypointDraft(null)}>
                      Cancel plan
                    </button>
                  </div>
                </>
              ) : (
                <div className="command-preview__order-actions">
                  <button
                    type="button"
                    disabled={!selectedGroup || ordersDisabled || selectedGroupOnFerry}
                    onClick={previewDraftRoute}
                  >
                    Preview route
                  </button>
                  {canPlanWaypoints && (
                    <button
                      type="button"
                      disabled={!canMoveSelection || battlefieldGroupIds.length > 1}
                      onClick={() => updateWaypointDraft([])}
                    >
                      Plan waypoints
                    </button>
                  )}
                </div>
              )}
              {!activeWaypointDraft &&
                liveWaypointStops &&
                (blockedWaypointLabel || clock?.requestedRate === 0) && (
                  <p className="command-preview__field-help" role="status">
                    {blockedWaypointLabel ??
                      (liveWaypointStops.length
                        ? 'Route queued. Resume to move.'
                        : 'Route cleared.')}
                  </p>
                )}
              {!activeWaypointDraft &&
                !liveWaypointStops &&
                displayedRoutePreview &&
                !battleEnded && (
                  <div
                    className={`command-preview__route-status is-${displayedRoutePreview.preview.kind}`}
                    role="status"
                    aria-live="polite"
                    data-destination-surface={displayedRoutePreview.preview.destinationSurfaceId}
                    data-destination-y={displayedRoutePreview.preview.destination.y}
                  >
                    <div>
                      <strong>
                        {displayedRoutePreview.preview.destinationSurfaceId
                          ? 'Three-dimensional route estimate'
                          : 'Terrain route estimate'}
                      </strong>
                      <span>
                        {blockedWaypointLabel ??
                          (displayedRoutePreview.preview.reason === 'in-transit'
                            ? 'Formation spread across supports'
                            : displayedRoutePreview.preview.kind === 'formation'
                              ? 'Formation-width route'
                              : displayedRoutePreview.preview.kind === 'single-file'
                                ? 'Single-file corridor'
                                : displayedRoutePreview.preview.reason === 'mixed-mounts'
                                  ? 'Split mounted riders from infantry to issue a move'
                                  : displayedRoutePreview.preview.reason === 'unaligned-formation'
                                    ? 'Reformation route preview unavailable'
                                    : 'Unreachable in known terrain')}
                      </span>
                    </div>
                    {displayedRoutePreview.preview.destinationSurfaceId ? (
                      <p>
                        Route to{' '}
                        {destinationLevelLabel(displayedRoutePreview.preview.destinationSurfaceId)}{' '}
                        at Y {(displayedRoutePreview.preview.destination.y ?? 0).toFixed(1)} m. The
                        actual route may still change with occupied space.
                      </p>
                    ) : (
                      <p>
                        Terrain only, from the time of the preview. The actual adaptive route may
                        change with occupied space, compression and reformation.
                      </p>
                    )}
                    {displayedRoutePreview.preview.terrainCostMeters !== undefined && (
                      <p>
                        Travel cost {displayedRoutePreview.preview.terrainCostMeters.toFixed(1)}{' '}
                        dry-ground equivalent metres.
                      </p>
                    )}
                    {displayedRoutePreview.source === 'draft' && (
                      <button type="button" onClick={() => setRoutePreview(null)}>
                        Clear preview
                      </button>
                    )}
                  </div>
                )}
            </form>

            <details className="command-preview__formation" hidden={isRaisedDeckArena}>
              <summary>Formation</summary>
              <form className="command-preview__formation-form" onSubmit={issueFormation}>
                <p className="command-preview__field-help">
                  Facing is measured in degrees. 0° points toward +Z and 90° toward +X.
                  {canSetFormationRows && ' Set the number of rows or files per rank.'}
                </p>
                <div className="command-preview__formation-presets" aria-label="Formation presets">
                  <button
                    type="button"
                    disabled={!selectedGroup || ordersDisabled}
                    onClick={() =>
                      updateFormationDraft({
                        filesPerRank: '1',
                        rankCount: '',
                        shape: undefined,
                        stance: 'standard',
                      })
                    }
                  >
                    Column
                  </button>
                  <button
                    type="button"
                    disabled={!selectedGroup || ordersDisabled}
                    onClick={() =>
                      updateFormationDraft({
                        filesPerRank: String(formationMemberCount),
                        rankCount: '',
                        shape: undefined,
                        stance: 'standard',
                      })
                    }
                  >
                    Line
                  </button>
                  {canSetFormationRows && formationMemberCount >= 3 && (
                    <button
                      type="button"
                      aria-pressed={formationShape === 'wedge'}
                      disabled={ordersDisabled}
                      onClick={() =>
                        updateFormationDraft({
                          rankCount: String(
                            Math.min(
                              formationMemberCount - 1,
                              Math.max(
                                2,
                                Math.round((Math.sqrt(9 + 8 * formationMemberCount) - 3) / 2),
                              ),
                            ),
                          ),
                          shape: 'wedge',
                          stance: 'standard',
                        })
                      }
                    >
                      Wedge
                    </button>
                  )}
                  {supportsShieldwall && (
                    <button
                      type="button"
                      aria-pressed={formationStance === 'shieldwall'}
                      disabled={!selectedGroup || ordersDisabled}
                      onClick={() =>
                        updateFormationDraft({
                          filesPerRank: String(formationMemberCount),
                          rankCount: '',
                          shape: undefined,
                          stance: 'shieldwall',
                        })
                      }
                    >
                      Shieldwall
                    </button>
                  )}
                </div>
                <div className="command-preview__coordinates">
                  <label htmlFor="formation-files">
                    Files per rank
                    <input
                      id="formation-files"
                      type="number"
                      min="1"
                      max={selectedGroup?.memberIds.length ?? 1}
                      step="1"
                      required
                      value={formationFilesInput}
                      disabled={!selectedGroup || ordersDisabled}
                      readOnly={formationShape === 'wedge'}
                      onChange={(event) =>
                        updateFormationDraft({
                          filesPerRank: event.target.value,
                          rankCount: '',
                        })
                      }
                    />
                  </label>
                  {canSetFormationRows && (
                    <label htmlFor="formation-rows">
                      Rows
                      <input
                        id="formation-rows"
                        type="number"
                        min={minFormationRows}
                        max={maxFormationRows}
                        step="1"
                        placeholder="Auto"
                        required={formationShape === 'wedge'}
                        value={formationRowsInput}
                        disabled={ordersDisabled}
                        onChange={(event) =>
                          updateFormationDraft({ rankCount: event.target.value })
                        }
                      />
                    </label>
                  )}
                  <label htmlFor="formation-facing">
                    Facing (degrees)
                    <input
                      id="formation-facing"
                      type="number"
                      min="0"
                      max="360"
                      step="any"
                      required
                      value={formationFacingInput}
                      disabled={!selectedGroup || ordersDisabled}
                      onChange={(event) =>
                        updateFormationDraft({
                          facingDegrees: event.target.value,
                        })
                      }
                    />
                  </label>
                </div>
                <button type="submit" disabled={!formationInputValid || ordersDisabled}>
                  Form formation
                </button>
                {isTurningYard && (
                  <button
                    type="button"
                    disabled={!selectedGroup || !formationFacingValid || ordersDisabled}
                    onClick={() =>
                      submitOrder({
                        kind: 'reorient',
                        facingRadians: ((formationFacingDegrees * Math.PI) / 180) % (2 * Math.PI),
                      })
                    }
                  >
                    Reorient formation
                  </button>
                )}
              </form>
            </details>

            <details
              className="command-preview__group-management"
              hidden={isRaisedDeckArena || isMessengerSpecialistGroup(selectedGroupId)}
            >
              <summary>Manage groups</summary>
              <div className="command-preview__group-orders">
                <form className="command-preview__group-order" onSubmit={issueSplit}>
                  <fieldset disabled={!selectedGroup || ordersDisabled}>
                    <legend>Split selected group</legend>
                    <p className="command-preview__field-help">
                      Choose a proper subset. Warriors keep their exact positions.
                    </p>
                    <div className="command-preview__member-list">
                      {selectedMembers.map((entity) => (
                        <label key={entity.entityId}>
                          <input
                            type="checkbox"
                            checked={splitMemberIds.includes(entity.entityId)}
                            onChange={() => toggleSplitMember(entity.entityId)}
                          />
                          <span>{entity.entityId}</span>
                          <small>{displayPoint(entity.positionMeters)}</small>
                        </label>
                      ))}
                    </div>
                    <label htmlFor="new-group-name">
                      New group name
                      <input
                        id="new-group-name"
                        type="text"
                        maxLength={groupCreationPrefix ? 64 - groupCreationPrefix.length : 64}
                        pattern="[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}"
                        value={newGroupSuffix}
                        aria-describedby="new-group-id-help"
                        aria-invalid={newGroupIdError !== ''}
                        disabled={!groupCreationPrefix}
                        onChange={(event) => setNewGroupSuffixInput(event.target.value)}
                      />
                    </label>
                    <p id="new-group-id-help" className="command-preview__field-help">
                      {newGroupIdError ||
                        `${splitMemberIds.length} of ${selectedGroup?.memberIds.length ?? 0} members selected · Full ID: ${newGroupId}`}
                    </p>
                    <button type="submit" disabled={!canSplit}>
                      Split selected members
                    </button>
                  </fieldset>
                </form>

                <div className="command-preview__group-order">
                  <fieldset disabled={!selectedGroup || ordersDisabled}>
                    <legend>Merge friendly group</legend>
                    <p className="command-preview__field-help">
                      The selected group is primary and absorbs the source group.
                    </p>
                    <label htmlFor="merge-source-group">
                      Source group
                      <select
                        id="merge-source-group"
                        value={mergeSourceGroupId}
                        disabled={!mergeSourceGroup}
                        onChange={(event) => setMergeSourceGroupIdInput(event.target.value)}
                      >
                        {!mergeSourceGroup && <option value="">No other friendly group</option>}
                        {sourceGroups.map((group) => (
                          <option key={group.groupId} value={group.groupId}>
                            {group.groupId} · revision {group.revision} · {group.memberIds.length}{' '}
                            members
                          </option>
                        ))}
                      </select>
                    </label>
                    <button type="button" disabled={!mergeSourceGroup} onClick={issueMerge}>
                      Merge into selected group
                    </button>
                  </fieldset>
                </div>
              </div>

              {pendingStructuralCommand?.outcome?.status === 'accepted' && (
                <p className="command-preview__pending" role="status">
                  {hasMessengerRegroup
                    ? 'Group change awaiting delivery. The roster changes after receipt.'
                    : `Pending group change for tick ${pendingStructuralCommand.outcome.executeTick}. The roster remains authoritative until execution.`}
                </p>
              )}
            </details>
          </section>
          <details className="command-preview__briefing">
            <summary>Field briefing</summary>
            <p className="command-preview__notice">
              {isDromedaryArena
                ? 'Use either Reed observer and Inspect animal to follow the neutral dromedary. Compare its paced movement through the narrow passage with the wide yard.'
                : isFreeAnimalsArena
                  ? 'Move the Reed observer to reveal animals around cover. Use Inspect animal to view a visible animal up close.'
                  : isDraftTransportArena
                    ? 'Harness while paused, resume until the association completes, then drive to the marker. Change vehicle, load and route above for matched trials.'
                    : isMountedHorsesArena
                      ? mountedLayout === 'open'
                        ? 'Mount while paused, resume until the association completes, then charge the foot opponent across the open lane.'
                        : 'Mount while paused, then compare the planned detour around the solid barricade. A direct high-speed approach is stopped by authoritative collision.'
                      : isBarricadeTrial
                        ? 'Select Reed wall and preview the plotted destination. Issue the move, then resume to see how each line handles the approach.'
                        : isCliffHamletArena
                          ? 'The cliff blocks direct movement and sight. Use the cottages for cover on the lower approach and scout the crest before committing the reserve.'
                          : isCustomArena
                            ? 'Select a Reed group to issue orders. Hill is controlled by the CPU.'
                            : isFlankingTrial
                              ? "The simulation's authored cover cells determine sight. Rendered shade is cosmetic."
                              : isRidgeFenceArena
                                ? ridgeFenceLinePreset === 'gap'
                                  ? 'Seven braced Reed wall warriors hold the ridge in their authored shieldwall with the original slot left open. Use Form formation to close the gap, while Reed reserve shoots from behind the low timber fence.'
                                  : ridgeFenceLinePreset === 'wounded'
                                    ? 'Inspect the wounded fighter in Reed wall to see their reduced readiness. Keep the line on the ridge and use Reed reserve to shoot visible targets from behind the fence.'
                                    : 'Use Reed wall to hold the ridge. Reed reserve can shoot visible targets from behind the low timber fence.'
                                : isRaisedDeckArena || isBridgeFordArena
                                  ? (bridgeBriefing ??
                                    'Issue the ground walker and stair walker separate moves to X 0, Z 0. Choose the destination level explicitly, preview the three-dimensional route, and inspect both warriors after they overlap vertically.')
                                  : isWinterMeadowArena
                                    ? 'Issue the matched march while paused, preview the route cost, then compare dry ground, settled cover and active snowfall. Use wide and close views without treating hidden contacts as visible.'
                                    : isCrossingArena
                                      ? isShiftingTrafficArena
                                        ? isShiftingConvoyDrill
                                          ? 'Compare which line gets the next turn. Order age and room between warriors determine whether a following line can share the ford.'
                                          : 'Prepare and issue the three moves while paused. Once the south line clears the ford, the north line can cross while the south line continues inland.'
                                        : isShiftingCrossingArena
                                          ? 'Prepare and issue both moves while paused. Preview the route through the bend, then start the clock so the lines can cross in turn.'
                                          : 'Issue both authored bank-to-bank moves while paused. Preview either route to inspect the shallow approach; the narrow shelf requires friendly yielding, while the wide shelf provides separate lanes.'
                                      : isTerrainTrafficArena
                                        ? 'Send Reed lines 0 and 1 to X 6, Z -15 and X -6, Z 15. Send lines 2 and 3 to X -5, Z -19 and X 5, Z 19. Advance at 4× to watch them exchange sides through both gates.'
                                        : isFordArena
                                          ? 'The water is shallow at the central gravel ford. Preview a move across to see the route around deeper water. Mud, slopes and wading slow travel and increase fatigue.'
                                          : isTerrainSightArena
                                            ? 'The ridge and grove conceal the two enemy groups. Scout around the western ridge to X -15, Z -7, then face 180°. Near camera inspection fades the foliage.'
                                            : isPerceptionDrill
                                              ? 'Move the archers around the tall screen to X 13, Z 6 and face south (180°). Newly sighted enemies become visible to Reed. Turn away or return behind cover to retain only their last known positions.'
                                              : isPerceptionSkirmish
                                                ? 'Scout the approaches around the central wall, then engage or shoot using visible contacts. The CPU has its own directional observations.'
                                                : isRangedDrill
                                                  ? 'Select Reed archers, issue Shoot visible targets and resume. Inspect the weapon switch, draw, aim and finite quivers. Hold cancels preparations while a released arrow continues in flight.'
                                                  : isRangedSkirmish
                                                    ? isSpectatorMode
                                                      ? 'Choose a faction and inspect an archer in its reserve. Resume to watch both commanders issue orders. Pause during a volley to see the draw and release.'
                                                      : 'Use Shoot visible targets with the bow-equipped reserve and Engage nearby with the shieldwall. Arrows can hit intervening allies, shields or terrain. Orders and exhaustion affect both forces.'
                                                    : isSkirmishArena
                                                      ? 'Reduce Hill to a quarter of its starting combat-ready warriors for 15 seconds while keeping your own force above that threshold, or incapacitate all of its warriors. Use Engage nearby to fight and rally in safety.'
                                                      : isMoraleArena
                                                        ? 'One Reed warrior starts routing. Inspect their morale and the group leader. Withdraw the wall toward X 0, Z 6.5 to seek safety, then rally the group. Routing and recovering warriors remain in the roster.'
                                                        : isShieldwallArena
                                                          ? 'Engage Reed wall for close combat. To withdraw while facing Hill, enter X 0, Z 3.5 in the order form and choose Withdraw facing held. Form the reserve into its own shieldwall or maneuver around the flank.'
                                                          : isDuelArena
                                                            ? 'Order Engage nearby while paused, then resume. Move or hold to stop attacking. Use the close camera and watch the combat log.'
                                                            : isTrafficArena
                                                              ? 'While paused, move Reed line to X -7, Z -9 and Reed reserve to X -7, Z 8. Resume to see the formations exchange positions with controlled yielding.'
                                                              : isChokepointArena
                                                                ? 'Move Reed line to X -7, Z -6 through the 1.9 m gate centered at X -7. Orders may be prepared while paused.'
                                                                : isMountedFordArena
                                                                  ? 'Preview the north-bank destination on foot, then mount and preview it again.'
                                                                  : isMessengerArena
                                                                    ? isMessengerPursuitArena
                                                                      ? 'Watch the rendezvous shift while the runner is outbound. The line keeps marching until the runner reaches it.'
                                                                      : isMessengerLifecycleArena
                                                                        ? 'Send an assignment through the gate. Recall the runner while outbound or let the runner deliver and return. Wait for the return before dispatching again.'
                                                                        : 'Try the voice call across the gate, then choose Courier and send the same order. Pause while the runner is outbound to inspect the authoritative pose; the guarded passage can intercept the message before receipt.'
                                                                    : isVoiceYardArena
                                                                      ? 'Select the drill line and issue its move while paused. Advance one tick to begin the call. Rain and the timber screen can mask delivery, while moving the commander closer restores the rain trial.'
                                                                      : isFerryFireArena
                                                                        ? 'Stage and load the moored ferry before ignition. If the hull is lost, clear the passenger landing so the crew can evacuate automatically, then move them inland.'
                                                                        : isFerryRouteArena
                                                                          ? 'Stage and board the ferry crew, load the crate, navigate the marked east channel around Reed Shoal, deliver it, then reload and return.'
                                                                          : isRiverbankPortArena
                                                                            ? 'Carry the crate from the south quay to the north landing. Then take the crew inland along the sand track toward the warehouse frontage. In the occupied layout, move the landing guard to X 6, Z -11 to clear the unloading slot.'
                                                                            : isFerryCargoArena
                                                                              ? 'Stage and board the ferry crew, load the crate, cross the deep channel, unload it and disembark. The occupied trial reserves the cargo aboard until its shore slot clears.'
                                                                              : isPassengerFerryArena
                                                                                ? 'Stage the ferry crew at the departure landing, board as one group, cross the deep channel and disembark. The occupied trial keeps passengers aboard until the receiving shore clears.'
                                                                                : isPackDeliveryArena
                                                                                  ? packDeliveryLayout ===
                                                                                    'occupied'
                                                                                    ? 'Start the clock, then clear the receiving yard with reed-water-yard-guard. The scripted handler retains the load until the bay is clear.'
                                                                                    : 'Start the clock and follow the scripted handler. Compare the loaded detour around the 3.8 m opening with the direct route through the 4.4 m gate.'
                                                                                  : isTurningYard
                                                                                    ? 'Use Reorient formation to turn the open wall to 90° and the gapped wall to 180°. Try 90° beside the post and watch where the group runs out of room.'
                                                                                    : 'Compare the fresh Reed line with the fatigued reserve. Move either group, then order Hold position and let them rest to recover stamina; wounds remain.'}
            </p>
          </details>
          {isWeatherPresentation && (
            <section className="command-preview__weather-bar" aria-label="Weather controls">
              <label htmlFor="weather-setting">
                Weather setting
                <select
                  id="weather-setting"
                  value={weatherPreset}
                  onChange={(event) =>
                    window.location.assign(
                      commandArenaHref(
                        currentArena,
                        skirmishSize,
                        event.target.value as WeatherPreset,
                      ),
                    )
                  }
                >
                  <option value="daylight">Clear daylight</option>
                  <option value="front">Moving front</option>
                  <option value="night">Moonlit night</option>
                </select>
              </label>
              <span>Changing the setting restarts this fixed battlefield.</span>
            </section>
          )}

          {isWinterMeadowArena && (
            <section className="command-preview__weather-bar" aria-label="Winter Meadow controls">
              <label htmlFor="winter-layout-setting">
                Winter conditions
                <select
                  id="winter-layout-setting"
                  value={winterLayout}
                  onChange={(event) => {
                    const next = new URL(commandArenaHref('winter-meadow'), window.location.origin);
                    const layout = event.target.value as WinterLayout;
                    if (layout === 'dry') next.searchParams.delete('winter-layout');
                    else next.searchParams.set('winter-layout', layout);
                    window.location.assign(next);
                  }}
                >
                  <option value="dry">Dry meadow</option>
                  <option value="snow">Settled snow</option>
                  <option value="falling">Falling snow</option>
                </select>
              </label>
              <span>Changing conditions restarts the same march, archers and sight line.</span>
            </section>
          )}

          {isRaisedDeckArena && !isRaisedBridgeArena && (
            <section
              className="command-preview__weather-bar command-preview__structure-bar"
              aria-label="Raised Deck guidance"
            >
              <strong>Two levels, one horizontal destination</strong>
              <span>
                {isRockShelterArena
                  ? 'Order the north walker to Ground at X 0, Z 0.6. Use X 5.75, Z 0.6 for the open control. The south ramp leads to the upper rock shelf.'
                  : isKnightsTowerArena
                    ? 'Move through the courtyard gateway, then use the north doorway or the stair on the south side of the tower.'
                    : isTowerArena
                      ? 'Use the north doorway to enter the ground room. Choose Raised platform to climb the south stair.'
                      : isRaisedDeckCombatArena
                        ? 'Issue Shoot along the same level. Move on the current support or cross the stair to engage from the other level.'
                        : isRaisedDeckStairArena
                          ? 'Send the ground formation to Raised platform and the deck formation to Ground near X −2.35, Z −11.25. Friendly warriors cross single file.'
                          : isRaisedDeckGroupsArena
                            ? 'Send both formations to X 0, Z 0 on their current levels. Right-clicking the deck selects its level.'
                            : 'Send the ground walker and stair walker to X 0, Z 0. Choose Ground or Raised platform explicitly; right-clicking the deck selects its level.'}
              </span>
            </section>
          )}

          {isClearanceTrial && (
            <section className="command-preview__weather-bar" aria-label="Clearance Trial controls">
              <label>
                Clearance layout
                <select
                  value={clearanceLayout}
                  onChange={(event) => {
                    const next = new URL(
                      commandArenaHref('clearance-trial'),
                      window.location.origin,
                    );
                    const layout = event.target.value as ClearanceTrialLayout;
                    if (layout === 'posts') next.searchParams.delete('clearance-layout');
                    else next.searchParams.set('clearance-layout', layout);
                    window.location.assign(next);
                  }}
                >
                  {CLEARANCE_TRIAL_LAYOUTS.map((layout) => (
                    <option key={layout} value={layout}>
                      {CLEARANCE_LABELS[layout]}
                    </option>
                  ))}
                </select>
              </label>
              <span>Select a spear, sword or axe group and choose Engage nearby.</span>
            </section>
          )}

          {isFormationContactArena && (
            <section className="command-preview__weather-bar" aria-label="Formation contact">
              <label>
                Frontage
                <select
                  value={formationContactLayout}
                  onChange={(event) => {
                    const next = new URL(
                      commandArenaHref('formation-contact'),
                      window.location.origin,
                    );
                    next.searchParams.set('contact-layout', event.target.value);
                    window.location.assign(next);
                  }}
                >
                  {FORMATION_CONTACT_LAYOUTS.map((layout) => (
                    <option key={layout} value={layout}>
                      {formationContactLabels[layout]}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Footwork
                <select
                  value={formationContactFootwork ? 'local' : 'fixed'}
                  onChange={(event) => {
                    const next = new URL(
                      commandArenaHref('formation-contact'),
                      window.location.origin,
                    );
                    next.searchParams.set('footwork', event.target.value);
                    window.location.assign(next);
                  }}
                >
                  <option value="local">Local steps</option>
                  <option value="fixed">Fixed places</option>
                </select>
              </label>
              <span>Choose Engage nearby to let the Reed line fight. Hold fixes its position.</span>
            </section>
          )}

          {isEvasionArena && (
            <section className="command-preview__weather-bar" aria-label="Evasion inspection">
              <label>
                Footing
                <select
                  value={evasionLayout}
                  onChange={(event) => {
                    const next = new URL(commandArenaHref('evasion-trial'), window.location.origin);
                    next.searchParams.set('evasion-ground', event.target.value);
                    window.location.assign(next);
                  }}
                >
                  {EVASION_LAYOUTS.map((layout) => (
                    <option key={layout} value={layout}>
                      {evasionLayoutLabels[layout]}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Load and condition
                <select
                  value={evasionLoadout}
                  onChange={(event) => {
                    const next = new URL(commandArenaHref('evasion-trial'), window.location.origin);
                    next.searchParams.set('evasion-load', event.target.value);
                    window.location.assign(next);
                  }}
                >
                  {EVASION_LOADOUTS.map((loadout) => (
                    <option key={loadout} value={loadout}>
                      {evasionLoadoutLabels[loadout]}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Starting order
                <select
                  value={evasionHold ? 'hold' : 'engage'}
                  onChange={(event) => {
                    const next = new URL(commandArenaHref('evasion-trial'), window.location.origin);
                    if (event.target.value === 'hold') next.searchParams.set('evasion-hold', '1');
                    else next.searchParams.delete('evasion-hold');
                    window.location.assign(next);
                  }}
                >
                  <option value="engage">Engage</option>
                  <option value="hold">Hold</option>
                </select>
              </label>
              {evasionDefender && (
                <span data-evasion-x={evasionDefender.positionMeters.x}>
                  X {evasionDefender.positionMeters.x.toFixed(2)} m
                  {evasionDefender.condition &&
                    ` · Stamina ${(evasionDefender.condition.stamina * 100).toFixed(2)}%`}
                </span>
              )}
              {evasionImpact && (
                <span data-evasion-result={evasionImpact.result}>
                  Strike {evasionImpact.result} · Tick {evasionImpact.tick}
                </span>
              )}
            </section>
          )}

          {isInfantryChargeArena && (
            <section className="command-preview__weather-bar" aria-label="Charge Trial controls">
              <label>
                Approach
                <select
                  value={infantryChargeLayout}
                  onChange={(event) => {
                    const next = new URL(
                      commandArenaHref('infantry-charge'),
                      window.location.origin,
                    );
                    if (event.target.value === 'rested') next.searchParams.delete('charge-layout');
                    else next.searchParams.set('charge-layout', event.target.value);
                    window.location.assign(next);
                  }}
                >
                  {INFANTRY_CHARGE_LAYOUTS.map((layout) => (
                    <option key={layout} value={layout}>
                      {infantryChargeLabels[layout]}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                disabled={ordersDisabled || selectedGroup?.groupId !== INFANTRY_CHARGE_GROUP_ID}
                onClick={() =>
                  submitOrder({
                    kind: 'move',
                    destinationMeters: INFANTRY_CHARGE_DESTINATION,
                    ...(infantryChargeLayout === 'walk-in' ? {} : { style: 'charge' }),
                  })
                }
              >
                {infantryChargeLayout === 'walk-in' ? 'Walk in' : 'Charge lane'}
              </button>
              <output data-charge-phase={infantryCharge?.phase ?? 'ready'}>
                {infantryCharge?.phase === 'approach'
                  ? `Approach · ${infantryCharge.speedMetersPerSecond.toFixed(2)} m/s`
                  : infantryCharge?.phase === 'recovery'
                    ? 'Recovering'
                    : 'Ready'}
              </output>
              {infantryCharge?.bodyContact && (
                <span>
                  Body hit at {infantryCharge.bodyContact.speedMetersPerSecond.toFixed(2)} m/s
                </span>
              )}
              {infantryChargeLayout === 'walk-in' && (
                <span>Choose Engage nearby when the warrior reaches the marker.</span>
              )}
              {infantryChargeLayout === 'interrupted' && (
                <span>Choose Hold position while the warrior is approaching.</span>
              )}
            </section>
          )}

          {isVolleyYardArena && (
            <section className="command-preview__weather-bar" aria-label="Volley Yard controls">
              <label>
                Shooting lanes
                <select
                  value={volleyYardLayout}
                  onChange={(event) => {
                    const next = new URL(commandArenaHref('volley-yard'), window.location.origin);
                    if (event.target.value === 'equal') next.searchParams.delete('volley-layout');
                    else next.searchParams.set('volley-layout', event.target.value);
                    window.location.assign(next);
                  }}
                >
                  {playableVolleyLayouts.map((layout) => (
                    <option key={layout} value={layout}>
                      {volleyYardLabels[layout]}
                    </option>
                  ))}
                </select>
              </label>
              {volleyYardLayout !== 'cpu' && (
                <ul aria-label="Archer focus">
                  {observation?.ownEntities
                    .filter(({ equipment }) => equipment?.ranged)
                    .map(({ entityId, rangedState }) => {
                      const focus = observation.archerFocus?.find(
                        ({ archerId }) => archerId === entityId,
                      );
                      const lane = focus?.targetId.split('-').at(-2);
                      return (
                        <li
                          key={entityId}
                          data-archer-id={entityId}
                          data-focus-target={focus?.targetId}
                        >
                          Archer {entityId.split('-').at(-1)}
                          {lane && rangedState?.phase === 'drawing'
                            ? ` drawing on the ${lane} target`
                            : lane && rangedState?.phase === 'aiming'
                              ? ` aiming at the ${lane} target`
                              : ' waiting'}
                        </li>
                      );
                    })}
                </ul>
              )}
            </section>
          )}

          {isMeleeCadenceArena && (
            <section
              className="command-preview__weather-bar command-preview__structure-bar"
              aria-label="Melee timing trial"
            >
              <label>
                Attack timing
                <select
                  value={meleeCadence}
                  onChange={(event) => {
                    const next = new URL(commandArenaHref('melee-cadence'), window.location.origin);
                    next.searchParams.set('cadence', event.target.value);
                    window.location.assign(next);
                  }}
                >
                  <option value="varied">Varied</option>
                  <option value="fixed">Fixed</option>
                </select>
              </label>
            </section>
          )}

          {isLocalGuardArena && (
            <section className="command-preview__weather-bar" aria-label="Guard inspection">
              <label>
                Encounter
                <select
                  value={guardLayout}
                  onChange={(event) => {
                    const next = new URL(commandArenaHref('guard-trial'), window.location.origin);
                    next.searchParams.set('guard-layout', event.target.value);
                    window.location.assign(next);
                  }}
                >
                  {LOCAL_GUARD_LAYOUTS.map((layout) => (
                    <option key={layout} value={layout}>
                      {guardLayoutLabels[layout]}
                    </option>
                  ))}
                </select>
              </label>
              <ul>
                {observation?.ownEntities
                  .filter(({ entityId }) => guardWarriors.has(entityId))
                  .map((entity) => (
                    <li
                      key={entity.entityId}
                      data-guard-warrior={entity.entityId}
                      data-facing-radians={entity.facingRadians}
                      data-shield-braced={entity.shieldBraced === true}
                    >
                      {guardWarriors.get(entity.entityId)} · Facing{' '}
                      {Math.round((entity.facingRadians * 180) / Math.PI) % 360}°{' · '}
                      {entity.shieldBraced ? 'Braced in shieldwall' : 'Unbraced'}
                    </li>
                  ))}
              </ul>
            </section>
          )}

          {isLastArrowArena && (
            <section className="command-preview__weather-bar" aria-label="Last Arrow trial">
              <label>
                Bowman sidearm
                <select
                  value={sidearmLoadout}
                  onChange={(event) => {
                    const next = new URL(commandArenaHref('last-arrow'), window.location.origin);
                    next.searchParams.set('sidearm', event.target.value);
                    window.location.assign(next);
                  }}
                >
                  {SIDEARM_LOADOUTS.map((loadout) => (
                    <option key={loadout} value={loadout}>
                      {sidearmLabels[loadout]}
                    </option>
                  ))}
                </select>
              </label>
              <p>
                Shoot the last arrow and let the bowman draw his sidearm. Move to X 0, Z 3.9 and
                Engage nearby to test reach. Try again at X 0, Z 4.28.
              </p>
            </section>
          )}

          {isActiveDefenseArena && (
            <section className="command-preview__weather-bar" aria-label="Active defense trial">
              <label>
                Attack lane
                <select
                  value={activeDefenseLayout}
                  onChange={(event) => {
                    const next = new URL(
                      commandArenaHref('active-defense'),
                      window.location.origin,
                    );
                    next.searchParams.set('defense-side', event.target.value);
                    window.location.assign(next);
                  }}
                >
                  {ACTIVE_DEFENSE_LAYOUTS.map((layout) => (
                    <option key={layout} value={layout}>
                      {activeDefenseLabels[layout]}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Defense actions
                <select
                  value={activeDefenseEnabled ? 'active' : 'fixed'}
                  onChange={(event) => {
                    const next = new URL(
                      commandArenaHref('active-defense'),
                      window.location.origin,
                    );
                    next.searchParams.set('defense', event.target.value);
                    window.location.assign(next);
                  }}
                >
                  <option value="active">Timed defenses</option>
                  <option value="fixed">Held shield only</option>
                </select>
              </label>
            </section>
          )}

          {isWoundTimingArena && (
            <section className="command-preview__weather-bar" aria-label="Wound timing comparison">
              <label>
                Earlier injury
                <select
                  value={woundTiming}
                  onChange={(event) => {
                    const next = new URL(commandArenaHref('wound-timing'), window.location.origin);
                    next.searchParams.set('timing', event.target.value);
                    window.location.assign(next);
                  }}
                >
                  {WOUND_TIMINGS.map((timing) => (
                    <option key={timing} value={timing}>
                      {woundTimingLabels[timing]}
                    </option>
                  ))}
                </select>
              </label>
              {woundDefender && (
                <dl>
                  <div>
                    <dt>Earlier torso bruise</dt>
                    <dd>{earlierBruise ? displayPercent(earlierBruise.severity) : '—'}</dd>
                  </div>
                  <div>
                    <dt>Torso impact tick</dt>
                    <dd>{woundImpact?.tick ?? '—'}</dd>
                  </div>
                  <div>
                    <dt>Blood loss</dt>
                    <dd>{((woundDefender.condition?.bloodLossFraction ?? 0) * 100).toFixed(3)}%</dd>
                  </div>
                  <div>
                    <dt>Incapacity tick</dt>
                    <dd>{woundIncapacity ?? '—'}</dd>
                  </div>
                </dl>
              )}
              {!!observation?.groundWeapons?.length && (
                <ul aria-label="Visible weapons on the ground">
                  {observation.groundWeapons.map((weapon) => (
                    <li key={weapon.weaponId} data-ground-weapon-id={weapon.weaponId}>
                      {getWeaponProfile(weapon.weaponProfileId)?.label ?? weapon.weaponProfileId}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {isFreshLegWoundArena && (
            <section className="command-preview__weather-bar" aria-label="Leg wound comparison">
              <label>
                Opening strike
                <select
                  value={freshLegWoundMode}
                  onChange={(event) => {
                    const next = new URL(
                      commandArenaHref(FRESH_LEG_WOUND_SCENARIO_ID),
                      window.location.origin,
                    );
                    next.searchParams.set('leg', event.target.value);
                    window.location.assign(next);
                  }}
                >
                  {FRESH_LEG_WOUND_MODES.map((mode) => (
                    <option key={mode} value={mode}>
                      {freshLegWoundLabels[mode]}
                    </option>
                  ))}
                </select>
              </label>
              <p>
                Play the opening. The battle pauses at the first contact. Issue Move and resume.
              </p>
              {woundDefender && (
                <dl>
                  <div>
                    <dt>First contact</dt>
                    <dd>{woundTrialContactLabel}</dd>
                  </div>
                  <div>
                    <dt>Position Z</dt>
                    <dd>{woundDefender.positionMeters.z.toFixed(2)} m</dd>
                  </div>
                  <div>
                    <dt>Wounds</dt>
                    <dd>{woundDefender.condition?.wounds.length ?? 0}</dd>
                  </div>
                  <div>
                    <dt>Blood loss</dt>
                    <dd>{((woundDefender.condition?.bloodLossFraction ?? 0) * 100).toFixed(3)}%</dd>
                  </div>
                </dl>
              )}
            </section>
          )}

          {isWoundInterruptionArena && (
            <section
              className="command-preview__weather-bar"
              aria-label="Wound interruption comparison"
            >
              <label>
                Attack comparison
                <select
                  value={woundInterruptionMode}
                  onChange={(event) => {
                    const next = new URL(
                      commandArenaHref(WOUND_INTERRUPTION_SCENARIO_ID),
                      window.location.origin,
                    );
                    next.searchParams.set('interruption', event.target.value);
                    window.location.assign(next);
                  }}
                >
                  {WOUND_INTERRUPTION_MODES.map((mode) => (
                    <option key={mode} value={mode}>
                      {woundInterruptionLabels[mode]}
                    </option>
                  ))}
                </select>
              </label>
              <p>
                Resume to inspect the opening hit, the scheduled spear contact and the next wind-up.
              </p>
              {woundDefender && (
                <dl>
                  <div>
                    <dt>Incoming strike</dt>
                    <dd>{woundTrialContactLabel}</dd>
                  </div>
                  <div>
                    <dt>Spear phase</dt>
                    <dd>
                      {woundDefender.meleeState?.phase === 'recovery' &&
                      woundDefender.meleeState.attackInterrupted
                        ? 'Interrupted recovery'
                        : (woundDefender.meleeState?.phase.replaceAll('-', ' ') ?? '—')}
                    </dd>
                  </div>
                  <div>
                    <dt>First spear contact</dt>
                    <dd>
                      {firstSpearContact
                        ? `Tick ${firstSpearContact.tick} · ${firstSpearContact.result.replaceAll('-', ' ')}`
                        : '—'}
                    </dd>
                  </div>
                </dl>
              )}
            </section>
          )}

          {isWoundResponseArena && (
            <WoundResponseComparison
              observation={observation}
              mode={woundResponseMode}
              onChange={(mode) => {
                const next = new URL(
                  commandArenaHref(WOUND_RESPONSE_SCENARIO_ID),
                  window.location.origin,
                );
                next.searchParams.set('wound-response', mode);
                window.location.assign(next);
              }}
            />
          )}

          {isWoundMoraleArena && (
            <section className="command-preview__weather-bar" aria-label="Wound morale comparison">
              <label>
                Morale comparison
                <select
                  value={woundMoraleMode}
                  onChange={(event) => {
                    const next = new URL(
                      commandArenaHref(WOUND_MORALE_SCENARIO_ID),
                      window.location.origin,
                    );
                    next.searchParams.set('wound-morale', event.target.value);
                    window.location.assign(next);
                  }}
                >
                  {WOUND_MORALE_MODES.map((mode) => (
                    <option key={mode} value={mode}>
                      {woundMoraleLabels[mode]}
                    </option>
                  ))}
                </select>
              </label>
              <p>Resume to compare the opening hit and the defender’s response.</p>
              {woundDefender && (
                <dl>
                  <div>
                    <dt>Incoming strike</dt>
                    <dd>{woundTrialContactLabel}</dd>
                  </div>
                  <div>
                    <dt>Morale state</dt>
                    <dd>{woundDefender.moraleState?.status ?? '—'}</dd>
                  </div>
                  <div>
                    <dt>Morale</dt>
                    <dd>
                      {woundDefender.condition?.morale === undefined
                        ? '—'
                        : `${(woundDefender.condition.morale * 100).toFixed(2)}%`}
                    </dd>
                  </div>
                  <div>
                    <dt>Available to move</dt>
                    <dd>
                      {woundMoraleGroup
                        ? (woundMoraleGroup.movementMemberIds ?? woundMoraleGroup.memberIds).length
                        : '—'}
                    </dd>
                  </div>
                  <div>
                    <dt>Defender position</dt>
                    <dd>{displayPoint(woundDefender.positionMeters)}</dd>
                  </div>
                </dl>
              )}
            </section>
          )}

          {isBowWoundInterruptionArena && (
            <section
              className="command-preview__weather-bar"
              aria-label="Bow wound interruption comparison"
            >
              <label>
                Bow comparison
                <select
                  value={bowWoundInterruptionMode}
                  onChange={(event) => {
                    const next = new URL(
                      commandArenaHref(BOW_WOUND_INTERRUPTION_SCENARIO_ID),
                      window.location.origin,
                    );
                    next.searchParams.set('bow-wound', event.target.value);
                    window.location.assign(next);
                  }}
                >
                  {BOW_WOUND_INTERRUPTION_MODES.map((mode) => (
                    <option key={mode} value={mode}>
                      {bowWoundInterruptionLabels[mode]}
                    </option>
                  ))}
                </select>
              </label>
              <p>Resume to compare the incoming hit, the planned release and the next draw.</p>
              {woundDefender && (
                <dl>
                  <div>
                    <dt>Incoming arrow</dt>
                    <dd>
                      {bowWoundImpact?.kind === 'impact'
                        ? `Tick ${bowWoundImpact.tick} · ${bowWoundImpact.result.replaceAll('-', ' ')}${bowWoundImpact.region ? ` · ${bowWoundImpact.region.replaceAll('-', ' ')}` : ''}`
                        : '—'}
                    </dd>
                  </div>
                  <div>
                    <dt>Bow phase</dt>
                    <dd>
                      {woundDefender.rangedState?.phase === 'recovery' &&
                      woundDefender.rangedState.drawInterrupted
                        ? 'Interrupted draw'
                        : (woundDefender.rangedState?.phase ?? '—')}
                    </dd>
                  </div>
                  <div>
                    <dt>First Reed release</dt>
                    <dd>{bowWoundFirstRelease?.tick ?? '—'}</dd>
                  </div>
                  <div>
                    <dt>Arrows left</dt>
                    <dd>{woundDefender.ammunition?.arrowsRemaining ?? '—'}</dd>
                  </div>
                  <div>
                    <dt>Bow control</dt>
                    <dd>
                      {bowWoundReadiness?.bowControl === undefined
                        ? '—'
                        : displayPercent(bowWoundReadiness.bowControl)}
                    </dd>
                  </div>
                </dl>
              )}
            </section>
          )}

          {isCriticalImpactArena && (
            <CriticalImpactComparison
              observation={observation}
              mode={criticalImpactMode}
              onChange={(mode) => {
                const next = new URL(
                  commandArenaHref(CRITICAL_IMPACT_SCENARIO_ID),
                  window.location.origin,
                );
                next.searchParams.set('critical', mode);
                window.location.assign(next);
              }}
            />
          )}

          {isShieldComparisonArena && (
            <section
              className="command-preview__weather-bar"
              aria-label={isShieldDropArena ? 'Shield drop comparison' : 'Shield grip comparison'}
            >
              <label>
                {isShieldDropArena ? 'Trial comparison' : 'Shield arm'}
                <select
                  value={isShieldDropArena ? shieldDropMode : shieldGripMode}
                  onChange={(event) => {
                    const arena = isShieldDropArena
                      ? SHIELD_DROP_SCENARIO_ID
                      : SHIELD_GRIP_SCENARIO_ID;
                    const next = new URL(commandArenaHref(arena), window.location.origin);
                    next.searchParams.set('grip', event.target.value);
                    window.location.assign(next);
                  }}
                >
                  {Object.entries(isShieldDropArena ? shieldDropLabels : shieldGripLabels).map(
                    ([mode, label]) => (
                      <option key={mode} value={mode}>
                        {label}
                      </option>
                    ),
                  )}
                </select>
              </label>
              {woundDefender && (
                <dl>
                  <div>
                    <dt>Shield hold</dt>
                    <dd>
                      {woundDefender.equipment?.shieldMissing
                        ? 'Dropped'
                        : woundDefender.shieldBraced
                          ? 'Braced'
                          : 'Held unbraced'}
                    </dd>
                  </div>
                  <div>
                    <dt>Shield control</dt>
                    <dd>
                      {shieldGripReadiness && !woundDefender.equipment?.shieldMissing
                        ? displayPercent(shieldGripReadiness.shieldControl)
                        : '—'}
                    </dd>
                  </div>
                  <div>
                    <dt>Carried shield</dt>
                    <dd>
                      {woundDefender.equipment?.shieldMissing
                        ? 'None'
                        : woundDefender.equipment &&
                          getShieldProfile(woundDefender.equipment.shieldProfileId)?.label}
                    </dd>
                  </div>
                  <div>
                    <dt>First contact</dt>
                    <dd>{woundTrialContactLabel}</dd>
                  </div>
                </dl>
              )}
              {!!observation?.groundShields?.length && (
                <ul aria-label="Visible shields on the ground">
                  {observation.groundShields.map(({ shieldId, shieldProfileId, droppedTick }) => (
                    <li key={shieldId} data-ground-shield-id={shieldId}>
                      {getShieldProfile(shieldProfileId)?.label ?? shieldProfileId} · Dropped at
                      tick {droppedTick}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {isShieldPickupArena && (
            <section
              className="command-preview__weather-bar command-preview__structure-bar"
              aria-label="Shield recovery trial"
            >
              <label>
                Recovery conditions
                <select
                  value={shieldPickupLayout}
                  onChange={(event) => {
                    const next = new URL(
                      commandArenaHref(SHIELD_PICKUP_SCENARIO_ID),
                      window.location.origin,
                    );
                    next.searchParams.set('shield-pickup', event.target.value);
                    window.location.assign(next);
                  }}
                >
                  {SHIELD_PICKUP_LAYOUTS.map((layout) => (
                    <option key={layout} value={layout}>
                      {shieldPickupLabels[layout]}
                    </option>
                  ))}
                </select>
              </label>
              <span>
                Play to the first pause, inspect the Reed reserve behind the defender, and use Pick
                up shield. Resume to check the pickup in progress and its outcome.
              </span>
              {shieldPickupReserve?.equipment && (
                <dl>
                  <div>
                    <dt>Reserve shield</dt>
                    <dd>
                      {shieldPickupReserve.equipment.shieldMissing
                        ? 'None'
                        : getShieldProfile(shieldPickupReserve.equipment.shieldProfileId)?.label}
                    </dd>
                  </div>
                </dl>
              )}
              {showShieldChoices && (
                <label>
                  Shield to pick up
                  <select
                    value={fieldShield.targetId ?? ''}
                    onChange={(event) =>
                      setShieldChoice(
                        event.target.value
                          ? { selection: fieldShield.selection, shieldId: event.target.value }
                          : null,
                      )
                    }
                  >
                    <option value="">Select a visible shield</option>
                    {visibleGroundShields.map(({ shieldId, shieldProfileId, positionMeters }) => (
                      <option key={shieldId} value={shieldId}>
                        {getShieldProfile(shieldProfileId)?.label ?? shieldProfileId} ·{' '}
                        {displayPoint(positionMeters)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {!!observation?.groundShields?.length && (
                <ul aria-label="Visible shields on the ground">
                  {observation.groundShields.map(({ shieldId, shieldProfileId, droppedTick }) => (
                    <li key={shieldId} data-ground-shield-id={shieldId}>
                      {getShieldProfile(shieldProfileId)?.label ?? shieldProfileId} · Dropped at
                      tick {droppedTick}
                    </li>
                  ))}
                </ul>
              )}
              {observation?.shieldPickups?.map(({ entityId, finishTick }) => (
                <p key={entityId} role="status">
                  {entityId} picking up a shield · Finishes at tick {finishTick}
                </p>
              ))}
            </section>
          )}

          {(isWeaponLossArena || isWeaponPickupArena) && (
            <section className="command-preview__weather-bar" aria-label="Field equipment">
              {isWeaponLossArena && (
                <label>
                  Weapon trial
                  <select
                    value={weaponLossLayout}
                    onChange={(event) => {
                      const next = new URL(commandArenaHref('weapon-loss'), window.location.origin);
                      next.searchParams.set('weapon-layout', event.target.value);
                      window.location.assign(next);
                    }}
                  >
                    {WEAPON_LOSS_LAYOUTS.map((layout) => (
                      <option key={layout} value={layout}>
                        {weaponLossLabels[layout]}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {fieldWeapon?.action.icon === 'pick-up-weapon' &&
                !!observation?.groundWeapons?.length && (
                  <label>
                    Weapon to pick up
                    <select
                      value={fieldWeapon.targetId ?? ''}
                      onChange={(event) =>
                        setWeaponChoice(
                          event.target.value
                            ? { selection: fieldWeapon.selection, weaponId: event.target.value }
                            : null,
                        )
                      }
                    >
                      <option value="">Select a visible weapon</option>
                      {observation.groundWeapons.map((weapon) => (
                        <option key={weapon.weaponId} value={weapon.weaponId}>
                          {getWeaponProfile(weapon.weaponProfileId)?.label ??
                            weapon.weaponProfileId}{' '}
                          · {displayPoint(weapon.positionMeters)} · {weapon.weaponId}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              {!!observation?.groundWeapons?.length && (
                <ul aria-label="Visible weapons on the ground">
                  {observation.groundWeapons.map((weapon) => (
                    <li key={weapon.weaponId} data-ground-weapon-id={weapon.weaponId}>
                      {getWeaponProfile(weapon.weaponProfileId)?.label ?? weapon.weaponProfileId}
                      {' · '}
                      {displayPoint(weapon.positionMeters)}
                    </li>
                  ))}
                </ul>
              )}
              {observation?.weaponPickups?.map(({ entityId, finishTick }) => (
                <p key={entityId} role="status">
                  {entityId} picking up a weapon · Finishes at tick {finishTick}
                </p>
              ))}
            </section>
          )}

          {isEngagementStanceArena && (
            <section className="command-preview__weather-bar" aria-label="Engagement drill">
              <label>
                Encounter
                <select
                  value={engagementStanceLayout}
                  onChange={(event) => {
                    const next = new URL(
                      commandArenaHref('engagement-stance'),
                      window.location.origin,
                    );
                    next.searchParams.set('defense-layout', event.target.value);
                    window.location.assign(next);
                  }}
                >
                  {ENGAGEMENT_STANCE_LAYOUTS.map((layout) => (
                    <option key={layout} value={layout}>
                      {engagementLayoutLabels[layout]}
                    </option>
                  ))}
                </select>
              </label>
            </section>
          )}

          {isFireArena && (
            <section
              className="command-preview__weather-bar command-preview__fire-bar"
              aria-label="Fire controls"
            >
              <label htmlFor="fire-setting">
                Fire conditions
                <select
                  id="fire-setting"
                  value={firePreset}
                  onChange={(event) =>
                    window.location.assign(
                      commandArenaHref(
                        'fire',
                        skirmishSize,
                        weatherPreset,
                        event.target.value as FirePreset,
                      ),
                    )
                  }
                >
                  <option value="dry">Dry meadow</option>
                  <option value="wet">Steady rain</option>
                  <option value="night">Moonlit meadow</option>
                </select>
              </label>
              <span>Changing conditions restarts Ember Meadow with the selected preset.</span>
            </section>
          )}

          {isStructuresArena && (
            <section
              className="command-preview__weather-bar command-preview__structure-bar"
              aria-label="Timber Gate controls"
            >
              <label htmlFor="structure-setting">
                Gate conditions
                <select
                  id="structure-setting"
                  value={structurePreset}
                  onChange={(event) =>
                    window.location.assign(
                      commandArenaHref(
                        'structures',
                        skirmishSize,
                        weatherPreset,
                        firePreset,
                        event.target.value as StructurePreset,
                      ),
                    )
                  }
                >
                  <option value="dry">Dry timber</option>
                  <option value="wet">Saturated timber</option>
                </select>
              </label>
              <span>Changing conditions restarts Timber Gate with the selected preset.</span>
            </section>
          )}

          {isFireLightingArena && (
            <section
              className="command-preview__weather-bar command-preview__structure-bar"
              aria-label="Firelight trial controls"
            >
              <label htmlFor="fire-lighting-setting">
                Ambient light
                <select
                  id="fire-lighting-setting"
                  value={fireLightingPreset}
                  onChange={(event) => {
                    const next = new URL(commandArenaHref('fire-lighting'), window.location.origin);
                    if (event.target.value === 'day') next.searchParams.delete('light');
                    else next.searchParams.set('light', event.target.value);
                    window.location.assign(next);
                  }}
                >
                  {FIRE_LIGHTING_PRESETS.map((preset) => (
                    <option key={preset} value={preset}>
                      {fireLightingLabels[preset]}
                    </option>
                  ))}
                </select>
              </label>
              <span>
                Compare the same fires in each light. Advance the clock to watch the stubble fade
                and the gate collapse.
              </span>
            </section>
          )}

          {isWoodedGorgeArena && (
            <section
              className="command-preview__weather-bar command-preview__structure-bar"
              aria-label="Wooded Gorge routes"
            >
              <span>
                Defend the dry floor from the narrow bend or bring the wall across to the east
                ridge. Use the higher ground to watch Hill before committing the wall.
              </span>
              <div className="command-preview__order-actions">
                {GORGE_APPROACHES.map((approach) => (
                  <button
                    key={approach}
                    type="button"
                    disabled={
                      !observation?.ownGroups.some(({ groupId }) => groupId === GORGE_ROUTE_GROUP)
                    }
                    onClick={() => {
                      chooseGroup(GORGE_ROUTE_GROUP);
                      setDestinationX(String(GORGE_ROUTE_DESTINATIONS[approach].x));
                      setDestinationZ(String(GORGE_ROUTE_DESTINATIONS[approach].z));
                    }}
                  >
                    {approach === 'floor' ? 'Prepare floor defense' : 'Prepare ridge defense'}
                  </button>
                ))}
              </div>
            </section>
          )}
          {isRidgeFenceArena && (
            <section
              className="command-preview__weather-bar command-preview__structure-bar"
              aria-label="Ridge and Fence controls"
            >
              <label htmlFor="ridge-fence-line-setting">
                Reed line
                <select
                  id="ridge-fence-line-setting"
                  value={ridgeFenceLinePreset}
                  onChange={(event) =>
                    window.location.assign(
                      commandArenaHref(
                        'ridge-fence',
                        skirmishSize,
                        weatherPreset,
                        firePreset,
                        structurePreset,
                        event.target.value as RidgeFenceLinePreset,
                      ),
                    )
                  }
                >
                  <option value="intact">Intact shieldwall</option>
                  <option value="wounded">Wounded shieldwall</option>
                  <option value="gap">Gap · 7 wall warriors</option>
                </select>
              </label>
              <span>Changing the line restarts the fixed Ridge and Fence drill.</span>
            </section>
          )}

          {isFlankingTrial && (
            <section
              className="command-preview__weather-bar command-preview__structure-bar"
              aria-label="Flanking Trial controls"
            >
              <label htmlFor="flanking-approach-setting">
                Opening approach
                <select
                  id="flanking-approach-setting"
                  value={flankingApproach}
                  onChange={(event) =>
                    window.location.assign(
                      commandArenaHref(
                        'flanking-trial',
                        skirmishSize,
                        weatherPreset,
                        firePreset,
                        structurePreset,
                        ridgeFenceLinePreset,
                        event.target.value as FlankingApproach,
                      ),
                    )
                  }
                >
                  <option value="open">Open ground</option>
                  <option value="sheltered">Sheltered route</option>
                </select>
              </label>
              <span>
                Changing approach restarts the same forces and conditions with its suggested first
                waypoint.
              </span>
            </section>
          )}

          {isCoverRouteTrial && (
            <section
              className="command-preview__weather-bar command-preview__structure-bar"
              aria-label="Cover Route Trial controls"
            >
              <label htmlFor="cover-route-archers-setting">
                Reed archers at Hill opening
                <select
                  id="cover-route-archers-setting"
                  value={coverRouteArchers}
                  onChange={(event) => {
                    const next = new URL(commandArenaHref('cover-route'), window.location.origin);
                    next.searchParams.set('archers', event.target.value);
                    window.location.assign(next);
                  }}
                >
                  <option value="visible">Visible to Hill</option>
                  <option value="hidden">Hidden from Hill</option>
                  <option value="absent">Absent</option>
                </select>
              </label>
              <span>Changing the archer state restarts the fixed battle for Hill's approach.</span>
            </section>
          )}

          {isBarricadeTrial && (
            <section
              className="command-preview__weather-bar command-preview__structure-bar"
              aria-label="Barricade Trial controls"
            >
              <label htmlFor="barricade-layout-setting">
                Approach layout
                <select
                  id="barricade-layout-setting"
                  value={barricadeLayout}
                  onChange={(event) => {
                    const next = new URL(
                      commandArenaHref('barricade-trial'),
                      window.location.origin,
                    );
                    next.searchParams.set('layout', event.target.value);
                    window.location.assign(next);
                  }}
                >
                  {BARRICADE_LAYOUTS.map((layout) => (
                    <option key={layout} value={layout}>
                      {barricadeLayoutLabels[layout]}
                    </option>
                  ))}
                </select>
              </label>
              <span>
                Changing the layout restarts the skirmish with the same forces and deployment.
              </span>
            </section>
          )}

          {isMountedChargeArena && (
            <section
              className="command-preview__weather-bar command-preview__structure-bar"
              aria-label="Mounted charge calibration"
            >
              <label>
                Approach
                <select
                  value={mountedChargeLayout}
                  onChange={(event) => {
                    const next = new URL(
                      commandArenaHref('mounted-charge'),
                      window.location.origin,
                    );
                    next.searchParams.set('charge-layout', event.target.value);
                    window.location.assign(next);
                  }}
                >
                  {MOUNTED_CHARGE_LAYOUTS.map((layout) => (
                    <option key={layout} value={layout}>
                      {mountedChargeLayoutLabels[layout]}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Rider load and condition
                <select
                  value={mountedChargeLoad}
                  onChange={(event) => {
                    const next = new URL(
                      commandArenaHref('mounted-charge'),
                      window.location.origin,
                    );
                    next.searchParams.set('charge-load', event.target.value);
                    window.location.assign(next);
                  }}
                >
                  {MOUNTED_CHARGE_LOADS.map((load) => (
                    <option key={load} value={load}>
                      {mountedChargeLoadLabels[load]}
                    </option>
                  ))}
                </select>
              </label>
              {mountedChargeImpact && (
                <span data-mounted-charge-result={mountedChargeImpact.result}>
                  {mountedChargeImpact.result} · Tick {mountedChargeImpact.tick}
                  {mountedChargeImpact.mountedCharge && (
                    <>
                      {' · '}
                      {mountedChargeImpact.mountedCharge.speedMetersPerSecond.toFixed(2)} m/s
                      {' · '}
                      {mountedChargeImpact.mountedCharge.effectiveMassKilograms.toFixed(1)} kg
                      {' · Control '}
                      {mountedChargeImpact.mountedCharge.riderWeaponControl.toFixed(2)}
                      {' · Bonus +'}
                      {mountedChargeImpact.mountedCharge.severityBonus.toFixed(3)}
                    </>
                  )}
                </span>
              )}
            </section>
          )}

          {isMountedHorsesArena && (
            <section
              className="command-preview__weather-bar command-preview__structure-bar"
              aria-label="Mounted approach controls"
            >
              <label htmlFor="mounted-layout-setting">
                Approach layout
                <select
                  id="mounted-layout-setting"
                  value={mountedLayout}
                  onChange={(event) => {
                    const next = new URL(
                      commandArenaHref('mounted-horses'),
                      window.location.origin,
                    );
                    next.searchParams.set('mounted-layout', event.target.value);
                    window.location.assign(next);
                  }}
                >
                  {MOUNTED_LAYOUTS.map((layout) => (
                    <option key={layout} value={layout}>
                      {layout === 'open' ? 'Open lane' : 'Solid barricade'}
                    </option>
                  ))}
                </select>
              </label>
              <span>The same rider, horse and target restart in each matched layout.</span>
            </section>
          )}

          {isMountedPassageArena && (
            <section
              className="command-preview__weather-bar command-preview__structure-bar"
              aria-label="Mounted Passage orders"
            >
              <span>
                Mount both riders. Issue the first move and advance briefly before issuing the
                second. The riders take turns through the ford.
              </span>
              <output>
                {observation?.mounts?.filter(({ phase }) => phase === 'mounted').length ?? 0} riders
                mounted
              </output>
              <div className="command-preview__order-actions">
                {MOUNTED_PASSAGE_RIDERS.map(({ bank, groupId, destinationMeters }) => (
                  <button
                    key={groupId}
                    type="button"
                    disabled={!observation?.ownGroups.some((group) => group.groupId === groupId)}
                    onClick={() => {
                      chooseGroup(groupId);
                      setDestinationX(String(destinationMeters.x));
                      setDestinationZ(String(destinationMeters.z));
                    }}
                  >
                    Prepare {bank} rider
                  </button>
                ))}
              </div>
            </section>
          )}
          {isMountedFordArena && (
            <section
              className="command-preview__weather-bar command-preview__structure-bar"
              aria-label="Mounted ford controls"
            >
              <label htmlFor="mounted-ford-current-setting">
                River current
                <select
                  id="mounted-ford-current-setting"
                  value={mountedFordCurrent}
                  onChange={(event) => {
                    const next = new URL(commandArenaHref('mounted-ford'), window.location.origin);
                    const selected = event.target.value as MountedFordCurrentPreset;
                    if (selected === 'still') next.searchParams.delete('current');
                    else next.searchParams.set('current', selected);
                    window.location.assign(next);
                  }}
                >
                  {MOUNTED_FORD_CURRENT_PRESETS.map((preset) => (
                    <option key={preset} value={preset}>
                      {preset === 'still'
                        ? 'Still water'
                        : preset === 'moderate'
                          ? 'Moderate · 0.25 m/s'
                          : 'Strong · 0.85 m/s'}
                    </option>
                  ))}
                </select>
              </label>
              <span>
                The same rider, horse, riverbed and destination restart in each matched condition.
              </span>
            </section>
          )}

          {isDraftTransportArena && (
            <section
              className="command-preview__weather-bar command-preview__structure-bar"
              aria-label="Draft transport controls"
            >
              <label htmlFor="draft-profile-setting">
                Vehicle
                <select
                  id="draft-profile-setting"
                  value={draftProfile}
                  onChange={(event) => {
                    const next = new URL(
                      commandArenaHref('draft-transport'),
                      window.location.origin,
                    );
                    next.searchParams.set('draft-profile', event.target.value);
                    window.location.assign(next);
                  }}
                >
                  <option value="cart-v1">Two-wheel cart</option>
                  <option value="carriage-v1">Four-wheel carriage</option>
                </select>
              </label>
              <label htmlFor="draft-load-setting">
                Load
                <select
                  id="draft-load-setting"
                  value={draftLoaded ? 'loaded' : 'empty'}
                  onChange={(event) => {
                    const next = new URL(
                      commandArenaHref('draft-transport'),
                      window.location.origin,
                    );
                    next.searchParams.set('draft-load', event.target.value);
                    window.location.assign(next);
                  }}
                >
                  <option value="loaded">Loaded</option>
                  <option value="empty">Empty</option>
                </select>
              </label>
              <label htmlFor="draft-layout-setting">
                Route
                <select
                  id="draft-layout-setting"
                  value={draftLayout}
                  onChange={(event) => {
                    const next = new URL(
                      commandArenaHref('draft-transport'),
                      window.location.origin,
                    );
                    next.searchParams.set('draft-layout', event.target.value);
                    window.location.assign(next);
                  }}
                >
                  <option value="lane">Level lane</option>
                  <option value="grade">Muddy grade</option>
                  <option value="gate">Width gate</option>
                  <option value="fire">Fire yard</option>
                </select>
              </label>
              <span>The same driver, horse and destination restart in each matched trial.</span>
            </section>
          )}

          {(isPassengerFerryArena || hasCargoLandingVariant || isFerryFireArena) && (
            <section
              className="command-preview__weather-bar command-preview__structure-bar"
              aria-label="Ferry drill controls"
            >
              <label htmlFor="ferry-layout-setting">
                {isFerryFireArena
                  ? 'Evacuation landing'
                  : hasCargoLandingVariant
                    ? 'Receiving cargo slot'
                    : 'Receiving landing'}
                <select
                  id="ferry-layout-setting"
                  value={ferryLayout}
                  onChange={(event) => {
                    const next = new URL(commandArenaHref(currentArena), window.location.origin);
                    const selected = event.target.value as FerryLayout;
                    if (selected === 'clear') next.searchParams.delete('ferry-layout');
                    else next.searchParams.set('ferry-layout', selected);
                    window.location.assign(next);
                  }}
                >
                  {FERRY_LAYOUTS.map((layout) => (
                    <option key={layout} value={layout}>
                      {layout === 'clear' ? 'Clear' : 'Occupied'}
                    </option>
                  ))}
                </select>
              </label>
            </section>
          )}

          {isFerryRescueArena && (
            <section
              className="command-preview__weather-bar command-preview__structure-bar"
              aria-label="Ferry rescue drill controls"
            >
              <label htmlFor="ferry-rescue-layout-setting">
                Rescue trial
                <select
                  id="ferry-rescue-layout-setting"
                  value={ferryRescueLayout}
                  onChange={(event) => {
                    const next = new URL(commandArenaHref('ferry-rescue'), window.location.origin);
                    const selected = event.target.value as FerryRescueLayout;
                    if (selected === 'disabled') next.searchParams.delete('ferry-rescue-layout');
                    else next.searchParams.set('ferry-rescue-layout', selected);
                    window.location.assign(next);
                  }}
                >
                  <option value="disabled">Disabled shuttle</option>
                  <option value="intact">Intact control</option>
                  <option value="occupied">Occupied receiving shore</option>
                </select>
              </label>
              <span>The matched control uses the same hulls, crews, route and current.</span>
            </section>
          )}

          {isFerryContestedArena && (
            <section
              className="command-preview__weather-bar command-preview__structure-bar"
              aria-label="Contested crossing controls"
            >
              <label htmlFor="ferry-contested-layout-setting">
                Crossing trial
                <select
                  id="ferry-contested-layout-setting"
                  value={ferryContestedLayout}
                  onChange={(event) => {
                    const next = new URL(
                      commandArenaHref('ferry-contested'),
                      window.location.origin,
                    );
                    const selected = event.target.value as FerryContestedLayout;
                    if (selected === 'disabled') next.searchParams.delete('ferry-contested-layout');
                    else next.searchParams.set('ferry-contested-layout', selected);
                    window.location.assign(next);
                  }}
                >
                  <option value="disabled">Disabled shuttle</option>
                  <option value="intact">Intact crossing</option>
                </select>
              </label>
              <span>The shore fight continues while the crossing or rescue is underway.</span>
            </section>
          )}

          {isWarDogsArena && (
            <section
              className="command-preview__weather-bar command-preview__structure-bar"
              aria-label="War dog trial controls"
            >
              <label htmlFor="war-dog-layout-setting">
                Trial layout
                <select
                  id="war-dog-layout-setting"
                  value={warDogLayout}
                  onChange={(event) => {
                    const next = new URL(commandArenaHref('war-dogs'), window.location.origin);
                    next.searchParams.set('war-dog-layout', event.target.value);
                    window.location.assign(next);
                  }}
                >
                  {WAR_DOG_LAYOUTS.map((layout) => (
                    <option key={layout} value={layout}>
                      {layout === 'open' ? 'Open approach' : 'Sight screen'}
                    </option>
                  ))}
                </select>
              </label>
              <span>The same handler, dog and opponent restart in each matched layout.</span>
            </section>
          )}

          {isCombinedSkirmishArena && (
            <section
              className="command-preview__weather-bar command-preview__structure-bar"
              aria-label="Combined skirmish controls"
            >
              <label htmlFor="combined-size-setting">
                Mixed population
                <select
                  id="combined-size-setting"
                  value={String(combinedSkirmishSize)}
                  onChange={(event) =>
                    window.location.assign(
                      combinedSkirmishHref(Number(event.target.value) as 24 | 80 | 200),
                    )
                  }
                >
                  <option value="24">24 actors</option>
                  <option value="80">80 actors</option>
                  <option value="200">200 actors</option>
                </select>
              </label>
              <label htmlFor="combined-bow-setting">
                CPU archer orders
                <select
                  id="combined-bow-setting"
                  value={combinedBowCommitment ? 'finish' : 'standard'}
                  onChange={(event) =>
                    window.location.assign(
                      combinedSkirmishHref(combinedSkirmishSize, event.target.value === 'finish'),
                    )
                  }
                >
                  <option value="standard">Standard orders</option>
                  <option value="finish">Finish viable draws</option>
                </select>
              </label>
              <span>Mounted, draft, dog-supported and foot units share one observed battle.</span>
            </section>
          )}

          {isDromedaryArena && (
            <section
              className="command-preview__weather-bar command-preview__structure-bar"
              aria-label="Dromedary Yard controls"
            >
              <label htmlFor="dromedary-layout-setting">
                Yard layout
                <select
                  id="dromedary-layout-setting"
                  value={dromedaryLayout}
                  onChange={(event) => {
                    const next = new URL(commandArenaHref('dromedary'), window.location.origin);
                    const selected = event.target.value as DromedaryLayout;
                    if (selected === 'narrow') next.searchParams.delete('dromedary-layout');
                    else next.searchParams.set('dromedary-layout', selected);
                    window.location.assign(next);
                  }}
                >
                  <option value="narrow">Narrow passage</option>
                  <option value="wide">Wide yard</option>
                </select>
              </label>
              <span
                role="status"
                aria-label="Dromedary observation"
                data-dromedary-visibility={dromedaryObservation?.visibility ?? 'unobserved'}
                data-dromedary-gait={dromedaryObservation?.gait ?? 'unknown'}
              >
                {dromedaryObservation
                  ? `Neutral dromedary · ${dromedaryObservation.visibility === 'visible' ? 'Visible' : 'Last seen'} · ${dromedaryObservation.gait}`
                  : 'Neutral dromedary · Not observed'}
              </span>
            </section>
          )}

          {isPackDeliveryArena && (
            <section
              className="command-preview__weather-bar command-preview__structure-bar"
              aria-label="Nile water delivery controls"
            >
              <label htmlFor="water-delivery-layout-setting">
                Delivery layout
                <select
                  id="water-delivery-layout-setting"
                  value={packDeliveryLayout}
                  onChange={(event) => {
                    const next = new URL(
                      commandArenaHref('water-delivery'),
                      window.location.origin,
                    );
                    const selected = event.target.value as PackDeliveryLayout;
                    if (selected === 'narrow') next.searchParams.delete('water-delivery-layout');
                    else next.searchParams.set('water-delivery-layout', selected);
                    window.location.assign(next);
                  }}
                >
                  <option value="narrow">Loaded detour · 3.8 m gate</option>
                  <option value="wide">Wide gate · 4.4 m</option>
                  <option value="occupied">Occupied receiving yard</option>
                </select>
              </label>
              <span
                role="status"
                aria-label="Water delivery status"
                data-camel-visibility={deliveryCamel?.visibility ?? 'unobserved'}
                data-camel-posture={deliveryCamel?.packGear?.posture ?? 'unknown'}
                data-camel-loaded={String(deliveryCamel?.packGear?.loaded ?? false)}
                data-ground-pack-location={
                  deliveryPackAtDestination ? 'destination' : deliveryPack ? 'source' : 'none'
                }
                data-ground-pack-x={deliveryPack?.positionMeters.x ?? ''}
                data-ground-pack-z={deliveryPack?.positionMeters.z ?? ''}
              >
                {deliveryCamel
                  ? `Water camel · ${deliveryCamel.visibility === 'visible' ? 'Visible' : 'Last seen'} · ${deliveryCamel.packGear?.posture ?? 'standing'} · ${groundPackStatus ?? deliveryLoadStatus}`
                  : (groundPackStatus ?? 'Water delivery · Outside current sight')}
              </span>
              {packDeliveryLayout === 'occupied' && (
                <span>
                  Move {PACK_DELIVERY_GUARD_GROUP_ID} to X {PACK_DELIVERY_GUARD_CLEAR.x}, Z{' '}
                  {PACK_DELIVERY_GUARD_CLEAR.z} to clear the receiving bay.
                </span>
              )}
            </section>
          )}

          {isFrankishEstateArena && (
            <section
              className="command-preview__weather-bar command-preview__structure-bar"
              aria-label="Frankish Estate forces"
            >
              <span>Reed retinue · {observation?.ownEntities.length ?? 0} warriors</span>
              <span>Hill retinue · {observation?.enemyContacts.length ?? 0} observed warriors</span>
              {isFrankishArchersArena ? (
                <label htmlFor="frankish-doctrine">
                  Hill CPU doctrine
                  <select
                    id="frankish-doctrine"
                    value={frankishDoctrine}
                    onChange={(event) => {
                      const next = new URL(
                        commandArenaHref('frankish-archers'),
                        window.location.origin,
                      );
                      if (event.target.value === 'shared')
                        next.searchParams.set('doctrine', 'shared');
                      else next.searchParams.delete('doctrine');
                      window.location.assign(next);
                    }}
                  >
                    <option value="bow-support">Bow support</option>
                    <option value="shared">Shared CPU</option>
                  </select>
                </label>
              ) : (
                <span>Open west approach · sheltered barn route</span>
              )}
            </section>
          )}

          {isListeningYardArena && (
            <section
              className="command-preview__weather-bar command-preview__structure-bar"
              aria-label="Listening Yard conditions"
            >
              <label htmlFor="listening-layout-setting">
                Listening conditions
                <select
                  id="listening-layout-setting"
                  value={listeningYardLayout}
                  onChange={(event) => {
                    const next = new URL(
                      commandArenaHref('listening-yard'),
                      window.location.origin,
                    );
                    const layout = event.target.value as ListeningYardLayout;
                    if (layout === 'quiet') next.searchParams.delete('listening-layout');
                    else next.searchParams.set('listening-layout', layout);
                    window.location.assign(next);
                  }}
                >
                  {LISTENING_YARD_LAYOUTS.map((layout) => (
                    <option key={layout} value={layout}>
                      {layout === 'quiet' ? 'Quiet ground' : 'Heavy rain'}
                    </option>
                  ))}
                </select>
              </label>
              <label htmlFor="listening-source-setting">
                Listening drill
                <select
                  id="listening-source-setting"
                  value={listeningYardClashes ? 'clashes' : 'footsteps'}
                  onChange={(event) => {
                    const next = new URL(
                      commandArenaHref('listening-yard'),
                      window.location.origin,
                    );
                    if (event.target.value === 'clashes') {
                      next.searchParams.set('listening-source', 'clashes');
                    } else {
                      next.searchParams.delete('listening-source');
                    }
                    window.location.assign(next);
                  }}
                >
                  <option value="footsteps">Footsteps</option>
                  <option value="clashes">Melee clashes</option>
                </select>
              </label>
              <span>
                {listeningYardClashes
                  ? 'The clock pauses at the first clash, then again at tick 89. In rain, move the listener from X 0, Z 5 toward X 0, Z 2 after the first pause and resume to listen from cover.'
                  : 'Reports give direction only: nearby footsteps may come from either side, with allegiance and range unknown. Move the listener from X 0, Z 5 toward X 0, Z 2 while remaining behind the storehouse.'}
              </span>
            </section>
          )}

          {isVoiceYardArena && (
            <section
              className="command-preview__weather-bar command-preview__structure-bar"
              aria-label="Voice Yard conditions"
            >
              <label htmlFor="voice-layout-setting">
                Voice conditions
                <select
                  id="voice-layout-setting"
                  value={voiceYardLayout}
                  onChange={(event) => {
                    const next = new URL(commandArenaHref('voice-yard'), window.location.origin);
                    const layout = event.target.value as VoiceYardLayout;
                    if (layout === 'clear') next.searchParams.delete('voice-layout');
                    else next.searchParams.set('voice-layout', layout);
                    window.location.assign(next);
                  }}
                >
                  {VOICE_YARD_LAYOUTS.map((layout) => (
                    <option key={layout} value={layout}>
                      {layout === 'clear'
                        ? 'Clear yard'
                        : layout === 'rain'
                          ? 'Heavy rain · 36 mm/h'
                          : 'Screened receiver'}
                    </option>
                  ))}
                </select>
              </label>
              <span>
                Orders to another group begin on their scheduled tick, then require a complete
                audible call. The recipient keeps its current order until delivery.
              </span>
            </section>
          )}

          {isMessengerGateArena && (
            <section
              className="command-preview__weather-bar command-preview__structure-bar"
              aria-label="Messenger Gate conditions"
            >
              <label htmlFor="courier-layout-setting">
                Gate conditions
                <select
                  id="courier-layout-setting"
                  value={courierYardLayout}
                  onChange={(event) => {
                    const next = new URL(
                      commandArenaHref('messenger-gate'),
                      window.location.origin,
                    );
                    const layout = event.target.value as CourierYardLayout;
                    if (layout === 'clear') next.searchParams.delete('courier-layout');
                    else next.searchParams.set('courier-layout', layout);
                    window.location.assign(next);
                  }}
                >
                  {COURIER_YARD_LAYOUTS.map((layout) => (
                    <option key={layout} value={layout}>
                      {layout === 'clear' ? 'Clear gate' : 'Guarded gate'}
                    </option>
                  ))}
                </select>
              </label>
              <span>
                Compare a blocked voice call with a physical runner. The recipient keeps its current
                order until the messenger reaches the receiver.
              </span>
            </section>
          )}

          {isShallowCrossingArena && (
            <section
              className="command-preview__weather-bar command-preview__structure-bar"
              aria-label="Shallow Crossing conditions"
              data-authored-bed-width-meters={
                terrainGateLayout === 'narrow' ? '1.4' : terrainGateLayout === 'wide' ? '9' : '0.8'
              }
            >
              <label htmlFor="crossing-layout-setting">
                Shallow crossing
                <select
                  id="crossing-layout-setting"
                  value={terrainGateLayout}
                  onChange={(event) => {
                    const next = new URL(
                      commandArenaHref('shallow-crossing'),
                      window.location.origin,
                    );
                    const layout = event.target.value as TerrainGateLayout;
                    if (layout === 'narrow') next.searchParams.delete('crossing-layout');
                    else next.searchParams.set('crossing-layout', layout);
                    window.location.assign(next);
                  }}
                >
                  {TERRAIN_GATE_LAYOUTS.map((layout) => (
                    <option key={layout} value={layout}>
                      {terrainGateLayoutLabels[layout]}
                    </option>
                  ))}
                </select>
              </label>
              <span>
                Send {terrainGateOpeningOrders[0].groupId} to X{' '}
                {terrainGateOpeningOrders[0].destinationMeters.x}, Z{' '}
                {terrainGateOpeningOrders[0].destinationMeters.z}; send{' '}
                {terrainGateOpeningOrders[1].groupId} to X{' '}
                {terrainGateOpeningOrders[1].destinationMeters.x}, Z{' '}
                {terrainGateOpeningOrders[1].destinationMeters.z}.{' '}
                {terrainGateLayout === 'single'
                  ? 'The shifted shallow bed leaves one shared lane, so the lines must cross in turn.'
                  : 'The shallow terrain itself defines the available lanes.'}
              </span>
            </section>
          )}
          {isBendingFordArena && (
            <section
              className="command-preview__weather-bar command-preview__structure-bar"
              aria-label={`${crossingTitle} orders`}
            >
              {isShiftingTrafficArena && (
                <label htmlFor="shifting-traffic-mode">
                  Passage drill
                  <select
                    id="shifting-traffic-mode"
                    value={shiftingTrafficMode}
                    onChange={(event) => {
                      const next = new URL(
                        commandArenaHref('shifting-traffic'),
                        window.location.origin,
                      );
                      if (event.target.value === 'tail') next.searchParams.delete('traffic-policy');
                      else next.searchParams.set('traffic-policy', event.target.value);
                      window.location.assign(next);
                    }}
                  >
                    {shiftingTrafficModes.map((mode) => (
                      <option key={mode} value={mode}>
                        {shiftingTrafficLabels[mode]}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <span>
                {isTimberFordArena
                  ? 'Issue the crossing moves while paused. The east lines wait for the timber barrier to fall. The open west ford keeps its turn.'
                  : isReturnCrossingArena
                    ? 'Issue either line’s move first. Advance briefly, pause, then issue the other move. Both routes return to the south bank through the second ford.'
                    : isShiftingConvoyDrill
                      ? `While paused, issue the south line's move. Play briefly at 1× and pause before issuing the ${shiftingTrafficMode === 'convoy' ? 'south followers' : 'north line'} move. Repeat for the last line, then resume.`
                      : isShiftingTrafficArena
                        ? 'Prepare and issue the three moves while paused, then start the clock.'
                        : 'Prepare both bank-to-bank moves while paused, then start the clock.'}
              </span>
              {isTimberFordArena && (
                <output>
                  {observation?.structures?.some(
                    ({ obstacle, status }) =>
                      obstacle.obstacleId === TIMBER_FORD_BARRIER_ID && status === 'destroyed',
                  )
                    ? 'East ford open'
                    : 'East ford blocked by timber'}
                </output>
              )}
              <div className="command-preview__order-actions">
                {terrainGateOpeningOrders.map(({ groupId, destinationMeters }) => (
                  <button
                    key={groupId}
                    type="button"
                    disabled={!observation?.ownGroups.some((group) => group.groupId === groupId)}
                    onClick={() => {
                      chooseGroup(groupId);
                      setDestinationX(String(destinationMeters.x));
                      setDestinationZ(String(destinationMeters.z));
                    }}
                  >
                    {shiftingOrderLabels[groupId]}
                  </button>
                ))}
              </div>
            </section>
          )}
          {isMessengerCpuArena && (
            <section
              className="command-preview__panel command-preview__voice-channel"
              aria-label="CPU messenger orders"
            >
              <div className="command-preview__panel-heading">
                <h2>Messenger orders</h2>
                <span>Tick {observation?.tick ?? '—'}</span>
              </div>
              <label htmlFor="courier-cpu-layout">
                Order conditions
                <select
                  id="courier-cpu-layout"
                  value={courierCpuLayout}
                  onChange={(event) => {
                    const next = new URL(commandArenaHref('messenger-cpu'), window.location.origin);
                    next.searchParams.set('cpu-layout', event.target.value);
                    window.location.assign(next);
                  }}
                >
                  {COURIER_CPU_LAYOUTS.map((layout) => (
                    <option key={layout} value={layout}>
                      {courierCpuLayoutLabels[layout]}
                    </option>
                  ))}
                </select>
              </label>
              {courierReturn && (
                <p data-courier-return-status={courierReturn.status}>
                  Runner {courierReturn.status}
                </p>
              )}
              <MessengerDeliveryList
                lifecycles={lifecycles}
                pendingVoiceOrders={pendingVoiceOrders}
                pendingCourierOrders={pendingCourierOrders}
                voiceDeliveries={voiceDeliveries}
                courierDeliveries={courierDeliveries}
                rejectedCourierOrders={rejectedCourierOrders}
              />
            </section>
          )}
          {isMessengerArena && (
            <section
              className="command-preview__panel command-preview__voice-channel"
              role="region"
              aria-label="Messenger order channel"
              data-active-delivery={activeCourierDelivery?.commandId ?? 'none'}
            >
              <div className="command-preview__panel-heading">
                <div>
                  <span className="command-preview__eyebrow">Own command channel</span>
                  <h2>Messenger orders</h2>
                </div>
                <span>Tick {observation?.tick ?? '—'}</span>
              </div>
              {courier &&
              (hasMessengerReturn ||
                (voiceCommander && voiceCommanderEntity && voiceCommanderGroup)) ? (
                <>
                  <dl className="command-preview__conditions">
                    {isMessengerSuccessionArena && (
                      <div>
                        <dt>Commander</dt>
                        <dd data-commander-id={voiceCommander?.entityId}>
                          {voiceCommander?.entityId ?? 'Command vacant'}
                        </dd>
                      </div>
                    )}
                    <div>
                      <dt>Runner</dt>
                      <dd
                        data-runner-x={courierEntity?.positionMeters.x}
                        data-runner-z={courierEntity?.positionMeters.z}
                      >
                        {courier.entityId} · X {courierEntity?.positionMeters.x.toFixed(1) ?? '—'},
                        Z {courierEntity?.positionMeters.z.toFixed(1) ?? '—'}
                      </dd>
                    </div>
                    <div>
                      <dt>Runner state</dt>
                      <dd>{courierRunnerState}</dd>
                    </div>
                    {courierReturn && (
                      <div>
                        <dt>Latest return</dt>
                        <dd
                          data-courier-return-status={courierReturn.status}
                          data-courier-return-commander-id={courierReturn.targetCommanderEntityId}
                        >
                          {courierReturn.status === 'returning'
                            ? `Due by tick ${courierReturn.deadlineTick}`
                            : `${courierReturn.status} at tick ${courierReturn.finishedTick ?? '—'}`}
                          {courierReturn.targetCommanderEntityId &&
                            ` · ${courierReturn.targetCommanderEntityId}`}
                        </dd>
                      </div>
                    )}
                    <div>
                      <dt>Recipient order</dt>
                      <dd>
                        {voiceRecipientGroup
                          ? describeOrder(voiceRecipientGroup.activeOrder)
                          : 'No available recipient'}
                      </dd>
                    </div>
                  </dl>
                  <label htmlFor="messenger-delivery-method">
                    Delivery method
                    <select
                      id="messenger-delivery-method"
                      value={remoteDelivery}
                      onChange={(event) =>
                        setRemoteDelivery(event.target.value === 'courier' ? 'courier' : 'voice')
                      }
                    >
                      <option value="voice">Voice call</option>
                      <option value="courier">Courier</option>
                    </select>
                  </label>
                  <p className="command-preview__field-help">
                    Applies to the recipient only. Commander and runner orders remain immediate.
                  </p>
                  {isMessengerPursuitArena && (
                    <p className="command-preview__field-help">
                      Prepare the march by voice, choose Issue move, and start the clock. Once the
                      line is marching, prepare the redirect by courier and choose Issue move again.
                    </p>
                  )}
                  {isMessengerRegroupArena && (
                    <p className="command-preview__field-help">
                      Choose a delivery method, then open Manage groups. A courier visits both
                      groups before they merge. The first receipt leaves both groups unchanged.
                    </p>
                  )}
                  {isMessengerSuccessionArena && (
                    <p className="command-preview__field-help">
                      While paused, issue the courier assignment, then the commander approach.
                      Resume to see who takes command and where the runner returns.
                    </p>
                  )}
                  {observation?.commanderSuccession && (
                    <p
                      role="status"
                      data-commander-succession={observation.commanderSuccession.status}
                      data-commander-succession-tick={observation.commanderSuccession.changedTick}
                    >
                      {observation.commanderSuccession.status === 'assigned'
                        ? 'Command passed to the successor'
                        : 'No eligible successor'}{' '}
                      at tick {observation.commanderSuccession.changedTick}.
                    </p>
                  )}
                  <div
                    className="command-preview__order-actions"
                    aria-label={`${messengerArenaTitle} focus`}
                  >
                    <button
                      type="button"
                      disabled={!voiceRecipientGroup || !voiceCommanderGroup}
                      onClick={() => {
                        if (!voiceRecipientGroup) return;
                        chooseGroup(voiceRecipientGroup.groupId);
                        if (isMessengerPursuitArena) setRemoteDelivery('voice');
                        if (hasMessengerReturn) setRemoteDelivery('courier');
                        setDestinationX(String(messengerOpeningDestination.x));
                        setDestinationZ(String(messengerOpeningDestination.z));
                      }}
                    >
                      {isMessengerPursuitArena
                        ? 'Prepare march by voice'
                        : isMessengerLifecycleArena || isMessengerSuccessionArena
                          ? 'Prepare assignment by courier'
                          : 'Select recipient'}
                    </button>
                    {isMessengerPursuitArena && (
                      <button
                        type="button"
                        disabled={!voiceRecipientGroup}
                        onClick={() => {
                          if (!voiceRecipientGroup) return;
                          chooseGroup(voiceRecipientGroup.groupId);
                          setRemoteDelivery('courier');
                          setDestinationX(String(COURIER_PURSUIT_DELIVERY_DESTINATION.x));
                          setDestinationZ(String(COURIER_PURSUIT_DELIVERY_DESTINATION.z));
                        }}
                      >
                        Prepare redirect by courier
                      </button>
                    )}
                    {hasMessengerReturn && (
                      <button
                        type="button"
                        disabled={ordersDisabled || !voiceCommanderGroup || !activeCourierCommandId}
                        onClick={() => {
                          if (activeCourierCommandId) cancelRemoteDelivery(activeCourierCommandId);
                        }}
                      >
                        Recall runner
                      </button>
                    )}
                    {isMessengerSuccessionArena && (
                      <button
                        type="button"
                        disabled={
                          ordersDisabled || voiceCommander?.entityId !== COURIER_COMMANDER_ID
                        }
                        onClick={() => {
                          if (!voiceCommander) return;
                          chooseGroup(voiceCommander.groupId);
                          setDestinationX(String(COURIER_SUCCESSION_STATION.x));
                          setDestinationZ(String(COURIER_SUCCESSION_STATION.z));
                        }}
                      >
                        Prepare commander approach
                      </button>
                    )}
                    {(isMessengerLifecycleArena || isMessengerSuccessionArena) && (
                      <button
                        type="button"
                        disabled={
                          ordersDisabled ||
                          !voiceRecipientGroup ||
                          !voiceCommanderGroup ||
                          !!activeCourierCommandId ||
                          courierReturn?.status !== 'returned'
                        }
                        onClick={() => {
                          if (!voiceRecipientGroup) return;
                          chooseGroup(voiceRecipientGroup.groupId);
                          setRemoteDelivery('courier');
                          setDestinationX(String(COURIER_REASSIGN_DESTINATION.x));
                          setDestinationZ(String(COURIER_REASSIGN_DESTINATION.z));
                        }}
                      >
                        Prepare reassignment by courier
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={!voiceCommander || !voiceCommanderGroup}
                      onClick={() => {
                        if (!voiceCommander || !voiceCommanderGroup) return;
                        chooseEntity(voiceCommander.entityId);
                        setDestinationX('0');
                        setDestinationZ('9');
                      }}
                    >
                      Select commander
                    </button>
                    <button
                      type="button"
                      disabled={!courierAvailable}
                      onClick={() => {
                        if (!courierEntity) return;
                        chooseEntity(courierEntity.entityId);
                        setDestinationX(String(COURIER_MUSTER_DESTINATION.x));
                        setDestinationZ(String(COURIER_MUSTER_DESTINATION.z));
                      }}
                    >
                      Select runner
                    </button>
                  </div>
                  <MessengerDeliveryList
                    lifecycles={lifecycles}
                    pendingVoiceOrders={pendingVoiceOrders}
                    pendingCourierOrders={pendingCourierOrders}
                    voiceDeliveries={voiceDeliveries}
                    courierDeliveries={courierDeliveries}
                    rejectedCourierOrders={rejectedCourierOrders}
                  />
                </>
              ) : (
                <p>Waiting for the own-faction commander and runner observation.</p>
              )}
            </section>
          )}
          {isVoiceYardArena && (
            <section
              className="command-preview__panel command-preview__voice-channel"
              role="region"
              aria-label="Voice order channel"
              data-active-delivery={activeVoiceCommandId ?? 'none'}
            >
              <div className="command-preview__panel-heading">
                <div>
                  <span className="command-preview__eyebrow">Own command channel</span>
                  <h2 id="voice-channel-title">Voice orders</h2>
                </div>
                <span>Tick {observation?.tick ?? '—'}</span>
              </div>
              {voiceCommander && voiceCommanderEntity && voiceCommanderGroup ? (
                <>
                  <dl className="command-preview__conditions">
                    <div>
                      <dt>Commander</dt>
                      <dd>
                        {voiceCommander.entityId} · X{' '}
                        {voiceCommanderEntity.positionMeters.x.toFixed(1)}, Z{' '}
                        {voiceCommanderEntity.positionMeters.z.toFixed(1)}
                      </dd>
                    </div>
                    <div>
                      <dt>Recipient order</dt>
                      <dd>
                        {voiceRecipientGroup
                          ? describeOrder(voiceRecipientGroup.activeOrder)
                          : 'No available recipient'}
                      </dd>
                    </div>
                  </dl>
                  <div className="command-preview__order-actions" aria-label="Voice Yard focus">
                    <button
                      type="button"
                      disabled={!voiceRecipientGroup}
                      onClick={() => {
                        if (!voiceRecipientGroup) return;
                        chooseGroup(voiceRecipientGroup.groupId);
                        setDestinationX(String(VOICE_DRILL_DESTINATION.x));
                        setDestinationZ(String(VOICE_DRILL_DESTINATION.z));
                      }}
                    >
                      Select recipient
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        chooseEntity(voiceCommander.entityId);
                        setDestinationX(String(VOICE_APPROACH_DESTINATION.x));
                        setDestinationZ(String(VOICE_APPROACH_DESTINATION.z));
                      }}
                    >
                      Select commander
                    </button>
                    <button
                      type="button"
                      disabled={!activeVoiceCommandId || ordersDisabled}
                      onClick={() => {
                        if (activeVoiceCommandId) cancelRemoteDelivery(activeVoiceCommandId);
                      }}
                    >
                      Cancel delivery
                    </button>
                  </div>
                  {pendingVoiceOrders.length || voiceDeliveries.length ? (
                    <ol
                      className="command-preview__voice-deliveries"
                      aria-label="Own voice deliveries"
                      aria-live="polite"
                    >
                      {pendingVoiceOrders.map(({ command, outcome }) => (
                        <li
                          key={command.commandId}
                          data-command-id={command.commandId}
                          data-delivery-status="pending"
                        >
                          <strong>Pending</strong>
                          <span>
                            Accepted remotely · call starts at scheduled tick{' '}
                            {outcome?.status === 'accepted' ? outcome.executeTick : '—'}
                          </span>
                          <small>
                            {isGroupOrder(command.order)
                              ? describeOrder(command.order)
                              : command.commandId}
                          </small>
                        </li>
                      ))}
                      {[...voiceDeliveries].reverse().map((delivery) => {
                        const lifecycle = lifecycles.find(
                          ({ command }) => command.commandId === delivery.commandId,
                        );
                        return (
                          <li
                            key={delivery.commandId}
                            data-command-id={delivery.commandId}
                            data-delivery-status={delivery.status}
                          >
                            <strong>
                              {delivery.status[0].toUpperCase() + delivery.status.slice(1)}
                            </strong>
                            <span>
                              {delivery.status === 'speaking'
                                ? `Speaking from tick ${delivery.startTick} through ${delivery.deadlineTick}`
                                : `${delivery.status === 'delivered' ? 'Delivered' : delivery.status === 'failed' ? 'Failed' : 'Cancelled'} at tick ${delivery.finishedTick ?? '—'}`}
                            </span>
                            <small>
                              {lifecycle && isGroupOrder(lifecycle.command.order)
                                ? describeOrder(lifecycle.command.order)
                                : `${delivery.recipientGroupId} r${delivery.recipientGroupRevision}`}
                            </small>
                          </li>
                        );
                      })}
                    </ol>
                  ) : (
                    <p className="command-preview__field-help">
                      Select the recipient and issue an order to begin a voice delivery.
                    </p>
                  )}
                </>
              ) : (
                <p>Waiting for the own-faction commander observation.</p>
              )}
            </section>
          )}
          {(isWeatherPresentation ||
            isWinterMeadowArena ||
            isFireArena ||
            isStructuresArena ||
            isFireLightingArena ||
            isCustomArena) && (
            <section className="command-preview__panel" aria-labelledby="conditions-title">
              <div className="command-preview__panel-heading">
                <h2 id="conditions-title">Observed conditions</h2>
                <span>Tick {tick ?? '—'}</span>
              </div>
              {environment ? (
                <dl className="command-preview__conditions">
                  <div>
                    <dt>Light</dt>
                    <dd>
                      {isFireLightingArena
                        ? fireLightingLabels[fireLightingPreset]
                        : describeLight(environment.forcing.illuminanceLux)}{' '}
                      ·{' '}
                      {environment.forcing.illuminanceLux < 1
                        ? environment.forcing.illuminanceLux.toFixed(3)
                        : environment.forcing.illuminanceLux.toFixed(0)}{' '}
                      lx
                    </dd>
                  </div>
                  <div>
                    <dt>Ambient sight limit</dt>
                    <dd>{environment.ambientSightRangeMeters.toFixed(1)} m estimated</dd>
                  </div>
                  <div>
                    <dt>Rain</dt>
                    <dd>
                      {describeRain(environment.forcing.rainMillimetersPerHour)} ·{' '}
                      {environment.forcing.rainMillimetersPerHour.toFixed(1)} mm/h
                    </dd>
                  </div>
                  {isWinterMeadowArena && (
                    <>
                      <div>
                        <dt>Snowfall</dt>
                        <dd>
                          {(environment.forcing.snowfallMillimetersPerHour ?? 0).toFixed(1)} mm/h
                        </dd>
                      </div>
                      <div>
                        <dt>Snow depth</dt>
                        <dd>{(environment.snowDepthMillimeters ?? 0).toFixed(1)} mm</dd>
                      </div>
                      <div>
                        <dt>Snow cover</dt>
                        <dd>
                          {displayPercent(snowCoverFraction(environment.snowDepthMillimeters))}
                        </dd>
                      </div>
                    </>
                  )}
                  <div>
                    <dt>Wind</dt>
                    <dd>
                      {describeWind(windSpeed ?? 0)} · {(windSpeed ?? 0).toFixed(1)} m/s
                    </dd>
                  </div>
                  <div>
                    <dt>Air</dt>
                    <dd>{displayPercent(environment.forcing.relativeHumidityFraction)} humidity</dd>
                  </div>
                  <div>
                    <dt>Ground</dt>
                    <dd>{displayPercent(environment.groundWetnessFraction)} wet</dd>
                  </div>
                  {(isFireArena || isStructuresArena || observation?.fireEffects !== undefined) && (
                    <>
                      <div>
                        <dt>Observed fire</dt>
                        <dd>{observation?.fireEffects?.length ?? 0} visible effects</dd>
                      </div>
                      <div>
                        <dt>Flame / smoke</dt>
                        <dd>
                          {observation?.fireEffects?.filter(({ kind }) => kind === 'flame')
                            .length ?? 0}
                          {' / '}
                          {observation?.fireEffects?.filter(({ kind }) => kind === 'smoke')
                            .length ?? 0}
                        </dd>
                      </div>
                    </>
                  )}
                </dl>
              ) : (
                <p>Waiting for observed conditions.</p>
              )}
            </section>
          )}
          {(isStructuresArena || isFireLightingArena || observedGate !== undefined) && (
            <section
              className="command-preview__panel command-preview__structure-status"
              aria-labelledby="structure-status-title"
              data-gate-state={observedGate?.status}
              data-gate-visibility={observedGate?.visibility}
              data-gate-observed-tick={observedGate?.observedTick}
            >
              <div className="command-preview__panel-heading">
                <h2 id="structure-status-title">Timber gate</h2>
                <span>Faction observation</span>
              </div>
              {observedGate ? (
                <dl className="command-preview__conditions">
                  <div>
                    <dt>Gate state</dt>
                    <dd className={`is-${observedGate.status}`}>
                      {observedGate.status[0].toUpperCase() + observedGate.status.slice(1)}
                    </dd>
                  </div>
                  <div>
                    <dt>Sighting</dt>
                    <dd>
                      {observedGate.visibility === 'visible'
                        ? `Visible now · tick ${observedGate.observedTick}`
                        : `Last seen · tick ${observedGate.observedTick}`}
                    </dd>
                  </div>
                  <div>
                    <dt>Known passage</dt>
                    <dd>
                      {observation?.obstacles?.some(
                        ({ obstacleId }) => obstacleId === observedGate.obstacle.obstacleId,
                      )
                        ? 'Blocked'
                        : 'Open'}
                    </dd>
                  </div>
                </dl>
              ) : (
                <p>Waiting for a faction observation of the gate.</p>
              )}
              {isStructuresArena && (
                <p className="command-preview__structure-guidance">
                  Reed crossing begins at X −0.5, Z 10. Preview X −0.5, Z −9 to inspect the known
                  passage before and after the gate falls.
                </p>
              )}
            </section>
          )}
          {isFireArena && (
            <section
              className="command-preview__panel command-preview__fire-status"
              aria-labelledby="fire-status-title"
            >
              <div className="command-preview__panel-heading">
                <h2 id="fire-status-title">Fire line</h2>
                <span>Observed only</span>
              </div>
              <dl className="command-preview__conditions">
                <div>
                  <dt>Burn injuries</dt>
                  <dd>
                    {observation?.ownEntities.reduce(
                      (count, entity) =>
                        count +
                        (entity.condition?.wounds.some(({ kind }) => kind === 'burn') ? 1 : 0),
                      0,
                    ) ?? 0}{' '}
                    Reed warriors
                  </dd>
                </div>
                <div>
                  <dt>Shaken / routing</dt>
                  <dd>
                    {observation?.ownEntities.filter(
                      ({ moraleState }) =>
                        moraleState?.status === 'shaken' || moraleState?.status === 'routing',
                    ).length ?? 0}
                  </dd>
                </div>
              </dl>
              <p className="command-preview__fire-guidance">
                Withdraw Reed archers to X 0, Z 17 before the flame front takes hold, or hold and
                observe how panic spreads through the line.
              </p>
              <button
                type="button"
                disabled={!observation?.ownGroups.some(({ groupId }) => groupId === 'reed-archers')}
                onClick={() => {
                  chooseGroup('reed-archers');
                  setDestinationX('0');
                  setDestinationZ('17');
                }}
              >
                Prepare archer withdrawal
              </button>
            </section>
          )}
          {supportsPerception && (
            <section className="command-preview__panel" aria-labelledby="contacts-title">
              <div className="command-preview__panel-heading">
                <h2 id="contacts-title">Scouted contacts</h2>
              </div>
              {observation?.enemyContacts.length ? (
                <ul className="command-preview__lifecycles" aria-label="Enemy sightings">
                  {observation.enemyContacts.map((contact) => (
                    <li key={contact.entityId}>
                      <div>
                        <strong>{contact.entityId}</strong>
                        <span>{contact.visibility === 'visible' ? 'Visible' : 'Last seen'}</span>
                      </div>
                      <p>
                        X {contact.positionMeters.x.toFixed(1)}, Z{' '}
                        {contact.positionMeters.z.toFixed(1)} m · Tick {contact.observedTick}
                      </p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>No enemies sighted.</p>
              )}
            </section>
          )}
          {isFerryArena && ownedFerry && (
            <section className="command-preview__panel" aria-labelledby="ferry-title">
              <div className="command-preview__panel-heading">
                <h2 id="ferry-title">Ferry transfer</h2>
                <span>
                  {ferryState?.landingId ?? ferryState?.destinationLandingId ?? 'In channel'}
                </span>
              </div>
              <p
                role="status"
                aria-label="Ferry transfer status"
                aria-live="polite"
                data-ferry-phase={ferryState?.phase ?? 'unavailable'}
                data-transfer-phase={ferryManifest?.phase ?? 'empty'}
              >
                {ferryDestroyed && ferryManifest?.phase === 'awaiting-landing'
                  ? 'Ferry wrecked. Evacuation is blocked until the passenger landing clears.'
                  : ferryDestroyed && ferryManifest
                    ? 'Ferry wrecked. Passengers are evacuating automatically.'
                    : ferryDestroyed
                      ? 'Ferry wrecked and unavailable.'
                      : ferryManifest?.phase === 'boarding'
                        ? 'Boarding the whole group.'
                        : ferryManifest?.phase === 'disembarking'
                          ? 'Disembarking the whole group.'
                          : ferryManifest?.phase === 'awaiting-landing'
                            ? 'Receiving shore is occupied. Passengers remain aboard.'
                            : ferryState?.phase === 'crossing'
                              ? `Crossing to ${ferryState.destinationLandingId ?? 'the other landing'}.`
                              : ferryState?.phase === 'blocked'
                                ? 'The ferry is waiting for its channel route to clear.'
                                : ferryManifest?.phase === 'aboard'
                                  ? passengerFerry
                                    ? passengerFerry.aboardUnavailable
                                      ? `Passengers aboard. ${passengerFerry.aboardUnavailable}`
                                      : passengerCrossUnavailable
                                        ? 'Passengers aboard. Ready to disembark.'
                                        : 'Passengers aboard. Ready to cross or disembark.'
                                    : ferryCargoTransfer
                                      ? 'Passengers aboard.'
                                      : 'Passengers aboard. Ready to cross or disembark.'
                                  : passengerFerry
                                    ? (passengerFerry.action.unavailable ??
                                      'Ferry docked and ready to board.')
                                    : canBoardFerry
                                      ? 'Ferry docked and ready to board.'
                                      : 'Move the selected group onto the landing slots to board.'}
              </p>
              {isFerryFireArena && ferryState && (
                <p
                  role="status"
                  aria-label="Ferry condition status"
                  aria-live="polite"
                  data-ferry-status={ferryCondition}
                  data-ferry-moored={ferryState.moored === true ? 'true' : 'false'}
                  data-ferry-integrity={ferryState.integrityFraction ?? 1}
                >
                  {ferryDestroyed
                    ? 'Hull destroyed · Ferry controls unavailable'
                    : ferryState.moored
                      ? 'Moored for evacuation · Crossing unavailable'
                      : 'Ferry available'}
                </p>
              )}
              {isFerryFireArena && ferryState && (
                <p aria-label="Ferry integrity">
                  Integrity {Math.round((ferryState.integrityFraction ?? 1) * 100)}%
                </p>
              )}
              {isFerryRouteArena && ferryState && (
                <>
                  <p
                    role="status"
                    aria-label="Ferry route status"
                    aria-live="polite"
                    data-route-motion={ferryRouteMotion}
                    data-route-leg={ferryState.routeLegIndex ?? 'docked'}
                    data-route-progress={
                      ferryState.routeLegIndex
                        ? `${ferryState.routeLegIndex}/${ferryRouteLegCount}`
                        : 'docked'
                    }
                  >
                    {ferryRouteMotion === 'blocked'
                      ? `Channel blocked on leg ${ferryState.routeLegIndex ?? '—'} of ${ferryRouteLegCount}.`
                      : ferryRouteMotion === 'turning'
                        ? `Turning for channel leg ${ferryState.routeLegIndex ?? '—'} of ${ferryRouteLegCount}.`
                        : ferryRouteMotion === 'sailing'
                          ? `Sailing channel leg ${ferryState.routeLegIndex ?? '—'} of ${ferryRouteLegCount}.`
                          : `Docked at ${ferryState.landingId ?? 'landing'}.`}
                  </p>
                  <p aria-label="Ferry route telemetry">
                    Heading {displayDegrees(radiansToDegrees(ferryState.facingRadians))} ·{' '}
                    {ferryState.speedMetersPerSecond.toFixed(1)} m/s
                  </p>
                </>
              )}
              {ferryManifest && (
                <p>
                  Manifest {ferryManifest.memberIds.length}/{ferryPassengerCapacity} passengers ·{' '}
                  {Math.round(ferryManifest.passengerMassKilograms)}/
                  {SHUTTLE_FERRY_PROFILE.capacityMassKilograms} kg
                </p>
              )}
              <div className="command-preview__order-actions" aria-label="Ferry commands">
                {!passengerFerry && (
                  <button
                    type="button"
                    disabled={
                      ordersDisabled ||
                      ferryDestroyed ||
                      !selectedGroup ||
                      !canBoardFerry ||
                      ferryState?.phase !== 'docked' ||
                      ferryManifest !== undefined
                    }
                    onClick={() =>
                      submitOrder({
                        kind: 'board-ferry',
                        vesselId: ownedFerry.vesselId,
                      })
                    }
                  >
                    Board ferry
                  </button>
                )}
                <button
                  type="button"
                  aria-describedby={
                    passengerCrossUnavailable ? 'stock-ferry-cross-unavailable' : undefined
                  }
                  disabled={
                    passengerFerry
                      ? ordersDisabled || !!passengerCrossUnavailable
                      : ordersDisabled ||
                        ferryDestroyed ||
                        !selectedGroupOwnsFerry ||
                        ferryManifest?.phase !== 'aboard' ||
                        ferryState?.phase !== 'docked' ||
                        ferryState?.moored === true ||
                        ferryCargoTransferActive ||
                        !ferryDestinationLanding
                  }
                  onClick={() =>
                    passengerFerry
                      ? issuePassengerFerryOrder('cross-ferry')
                      : submitOrder({
                          kind: 'cross-ferry',
                          vesselId: ownedFerry.vesselId,
                          landingId: ferryDestinationLanding!.landingId,
                        })
                  }
                >
                  Cross to other landing
                </button>
                {passengerCrossUnavailable && (
                  <span id="stock-ferry-cross-unavailable" hidden>
                    {passengerCrossUnavailable}
                  </span>
                )}
                {!passengerFerry && (
                  <button
                    type="button"
                    disabled={
                      ordersDisabled ||
                      ferryDestroyed ||
                      !selectedGroupOwnsFerry ||
                      ferryManifest?.phase !== 'aboard' ||
                      ferryState?.phase !== 'docked' ||
                      ferryCargoTransferActive
                    }
                    onClick={() =>
                      submitOrder({
                        kind: 'disembark-ferry',
                        vesselId: ownedFerry.vesselId,
                      })
                    }
                  >
                    Disembark
                  </button>
                )}
                <button
                  type="button"
                  disabled={
                    passengerFerry
                      ? ordersDisabled || !!passengerFerry.cancelUnavailable
                      : ordersDisabled ||
                        ferryDestroyed ||
                        !selectedGroupOwnsFerry ||
                        (!ferryTransferActive && !ferryCargoTransferActive)
                  }
                  onClick={() =>
                    passengerFerry
                      ? issuePassengerFerryOrder('cancel-ferry')
                      : submitOrder({
                          kind: 'cancel-ferry',
                          vesselId: ownedFerry.vesselId,
                        })
                  }
                >
                  Cancel transfer
                </button>
              </div>
            </section>
          )}
          {isFerryRescuePresentation && rescueSourceState && rescueReliefState && (
            <section className="command-preview__panel" aria-labelledby="ferry-rescue-title">
              <div className="command-preview__panel-heading">
                <h2 id="ferry-rescue-title">Underway rescue</h2>
              </div>
              <p
                role="status"
                aria-label="Ferry rescue status"
                aria-live="polite"
                data-wreck-status={rescueSourceState.status}
                data-relief-phase={rescueReliefState.phase}
                data-transfer-ticks={rescueSourceState.rescueTransfer?.clearTicks ?? 'idle'}
                data-rescued-phase={rescueReliefState.rescuedManifest?.phase ?? 'empty'}
                data-relief-operator-phase={rescueReliefManifest?.phase ?? 'empty'}
              >
                {rescueSourceState.rescueTransfer
                  ? `Plank clear for ${rescueSourceState.rescueTransfer.clearTicks}/30 ticks.`
                  : rescueReliefState.rescuedManifest?.phase === 'awaiting-landing'
                    ? 'Receiving shore is occupied. The rescued group remains aboard.'
                    : rescueReliefState.rescuedManifest?.phase === 'disembarking'
                      ? 'The rescued group is disembarking as one unit.'
                      : rescueReliefState.rescuedManifest?.phase === 'aboard'
                        ? rescueReliefState.phase === 'docked'
                          ? 'Rescued group alongside the relief operator at the landing.'
                          : 'Rescued group aboard. Return to the relief landing.'
                        : rescueReliefState.phase === 'alongside'
                          ? 'Relief ferry alongside. Transfer the stranded group.'
                          : rescueSourceState.status === 'disabled'
                            ? !rescueSourceState.manifest
                              ? 'Rescued group ashore.'
                              : rescueReliefState.phase === 'blocked'
                                ? 'Relief approach blocked. Waiting for clearance.'
                                : rescueReliefState.phase === 'crossing'
                                  ? 'Relief ferry approaching the disabled shuttle.'
                                  : 'Shuttle disabled in deep water. Approach with the relief ferry.'
                            : 'Stage and load the shuttle for departure.'}
              </p>
              <p>
                Relief load {Math.round(rescueLoadMass)}/
                {SHUTTLE_FERRY_PROFILE.capacityMassKilograms} kg
                {rescueSourceState.status === 'disabled' && ferryCargoAboard
                  ? ' · Crate remains aboard the wreck'
                  : ''}
              </p>
              <div className="command-preview__order-actions" aria-label="Ferry rescue commands">
                <button
                  type="button"
                  disabled={
                    ordersDisabled ||
                    !selectedGroup ||
                    selectedGroup.groupId !== FERRY_RELIEF_GROUP_ID ||
                    !canBoardRelief ||
                    rescueReliefState.phase !== 'docked' ||
                    rescueReliefManifest !== undefined
                  }
                  onClick={() =>
                    submitOrder({
                      kind: 'board-ferry',
                      vesselId: FERRY_RELIEF_ID,
                    })
                  }
                >
                  Board relief ferry
                </button>
                <button
                  type="button"
                  disabled={
                    ordersDisabled ||
                    !selectedGroupOwnsRelief ||
                    rescueReliefManifest?.phase !== 'aboard' ||
                    rescueSourceState.status !== 'disabled' ||
                    !rescueSourceState.manifest ||
                    rescueReliefState.phase !== 'docked'
                  }
                  onClick={() =>
                    submitOrder({
                      kind: 'approach-ferry-rescue',
                      vesselId: FERRY_RELIEF_ID,
                    })
                  }
                >
                  Approach disabled ferry
                </button>
                <button
                  type="button"
                  disabled={
                    ordersDisabled ||
                    !selectedGroupIsStranded ||
                    rescueReliefState.phase !== 'alongside' ||
                    rescueSourceState.rescueTransfer !== undefined ||
                    rescueReliefState.rescuedManifest !== undefined ||
                    rescuePassengerCount > SHUTTLE_FERRY_PROFILE.capacityPassengers ||
                    rescueLoadMass > SHUTTLE_FERRY_PROFILE.capacityMassKilograms
                  }
                  onClick={() =>
                    submitOrder({
                      kind: 'transfer-ferry-rescue',
                      vesselId: rescueSource!.vesselId,
                      reliefVesselId: rescueRelief!.vesselId,
                    })
                  }
                >
                  Transfer stranded group
                </button>
                <button
                  type="button"
                  disabled={
                    ordersDisabled ||
                    !selectedGroupOwnsRelief ||
                    rescueReliefState.rescuedManifest?.phase !== 'aboard' ||
                    rescueReliefState.phase !== 'alongside'
                  }
                  onClick={() =>
                    submitOrder({
                      kind: 'return-ferry-rescue',
                      vesselId: FERRY_RELIEF_ID,
                    })
                  }
                >
                  Return to relief landing
                </button>
                <button
                  type="button"
                  disabled={
                    ordersDisabled ||
                    !selectedGroupIsRescued ||
                    rescueReliefState.rescuedManifest?.phase !== 'aboard' ||
                    rescueReliefState.phase !== 'docked'
                  }
                  onClick={() =>
                    submitOrder({
                      kind: 'disembark-ferry',
                      vesselId: FERRY_RELIEF_ID,
                    })
                  }
                >
                  Disembark rescued group
                </button>
                <button
                  type="button"
                  disabled={
                    ordersDisabled ||
                    !selectedGroupIsStranded ||
                    rescueSourceState.rescueTransfer === undefined
                  }
                  onClick={() =>
                    submitOrder({
                      kind: 'cancel-ferry',
                      vesselId: rescueSource!.vesselId,
                    })
                  }
                >
                  Cancel rescue transfer
                </button>
              </div>
            </section>
          )}
          {isFerryCargoPresentation && ownedFerry && ownedFerryCargo && ferryCargoState && (
            <section className="command-preview__panel" aria-labelledby="ferry-cargo-title">
              <div className="command-preview__panel-heading">
                <h2 id="ferry-cargo-title">Ferry cargo</h2>
                <span>{ownedFerryCargo.cargoId}</span>
              </div>
              <p
                role="status"
                aria-label="Ferry cargo status"
                aria-live="polite"
                data-cargo-id={ownedFerryCargo.cargoId}
                data-cargo-location={`${ferryCargoState.location.kind}:${
                  ferryCargoState.location.kind === 'shore'
                    ? ferryCargoState.location.landingId
                    : ferryCargoState.location.vesselId
                }`}
                data-transfer-phase={ferryCargoTransfer?.phase ?? 'idle'}
              >
                {ferryCargoTransfer?.phase === 'awaiting-shore'
                  ? `Receiving cargo slot at ${ferryCargoTransfer.landingId} is occupied. Cargo remains aboard.`
                  : ferryCargoTransfer?.action === 'load'
                    ? `Loading onto ${ferryCargoTransfer.vesselId}.`
                    : ferryCargoTransfer?.action === 'unload'
                      ? `Unloading at ${ferryCargoTransfer.landingId}.`
                      : ferryCargoState.location.kind === 'aboard'
                        ? `Aboard ${ferryCargoState.location.vesselId}.`
                        : `Staged at ${ferryCargoState.location.landingId}.`}
              </p>
              <p>
                Cargo {Math.round(ferryCargoState.massKilograms)} kg ·{' '}
                {ferryCargoAboard ? 'Combined load' : 'Load with crate'}{' '}
                {Math.round(ferryCargoCombinedMass)}/{SHUTTLE_FERRY_PROFILE.capacityMassKilograms}{' '}
                kg
              </p>
              <p>
                {ferryCargoTransfer
                  ? `Reserved by ${ferryCargoTransfer.groupId} r${ferryCargoTransfer.groupRevision} · ${ferryCargoTransfer.phase === 'awaiting-shore' ? 'Blocked by occupied shore slot' : 'Transfer in progress'}`
                  : 'Cargo unreserved'}
              </p>
              <div className="command-preview__order-actions" aria-label="Ferry cargo commands">
                <button
                  type="button"
                  disabled={ordersDisabled || !canLoadFerryCargo}
                  onClick={() =>
                    submitOrder({
                      kind: 'load-ferry-cargo',
                      vesselId: ownedFerry.vesselId,
                      cargoId: ownedFerryCargo.cargoId,
                    })
                  }
                >
                  Load cargo
                </button>
                <button
                  type="button"
                  disabled={ordersDisabled || !canUnloadFerryCargo}
                  onClick={() =>
                    submitOrder({
                      kind: 'unload-ferry-cargo',
                      vesselId: ownedFerry.vesselId,
                      cargoId: ownedFerryCargo.cargoId,
                    })
                  }
                >
                  Unload cargo
                </button>
              </div>
            </section>
          )}
          {(isWarDogsArena || isCombinedSkirmishArena) && (
            <section className="command-preview__panel" aria-labelledby="war-dog-title">
              <div className="command-preview__panel-heading">
                <h2 id="war-dog-title">Handler and dog</h2>
              </div>
              {selectedWarDog ? (
                <>
                  <p
                    role="status"
                    aria-label="War dog status"
                    aria-live="polite"
                    data-war-dog-mode={selectedWarDog.mode}
                  >
                    {selectedWarDog.mode[0].toUpperCase() + selectedWarDog.mode.slice(1)}
                    {selectedWarDog.canCommand ? ' · Listening to handler' : ' · Out of command'}
                  </p>
                  <p>
                    Dog stamina {Math.round(selectedWarDog.staminaFraction * 100)}%{' · '}
                    Fear {Math.round(selectedWarDog.fearFraction * 100)}%{' · '}
                    Injury {Math.round(selectedWarDog.injuryFraction * 100)}%
                  </p>
                </>
              ) : isSpectatorMode ? (
                <p>Select the handler's group to inspect the dog.</p>
              ) : (
                <p>Select the handler's group to issue dog commands.</p>
              )}
            </section>
          )}
          {isCombatArena && (
            <section className="command-preview__panel" aria-labelledby="melee-title">
              <div className="command-preview__panel-heading">
                <h2 id="melee-title">Combat log</h2>
              </div>
              {supportsShieldwall && (
                <p>
                  Braced shields (selected group):{' '}
                  {selectedMembers.filter((member) => member.shieldBraced).length} /{' '}
                  {selectedMembers.length}
                </p>
              )}
              {supportsRanged && (
                <div className="command-preview__ranged-summary">
                  <p>
                    <span>Group arrows remaining</span> <strong>{groupArrows}</strong>
                  </p>
                  <p>
                    <span>Arrows in flight</span>{' '}
                    <strong>{observation?.projectiles?.length ?? 0}</strong>
                  </p>
                  {observation?.rangedEvents?.length ? (
                    <ol className="command-preview__lifecycles" aria-label="Recent ranged events">
                      {[...observation.rangedEvents]
                        .reverse()
                        .slice(0, 4)
                        .map((event) => (
                          <li key={event.eventId}>
                            <div>
                              <strong>
                                {event.kind === 'release'
                                  ? 'Arrow released'
                                  : event.friendlyFire
                                    ? 'Friendly fire'
                                    : displayWoundPart(event.result)}
                              </strong>
                              <span>Tick {event.tick}</span>
                            </div>
                            <p>
                              {event.kind === 'release'
                                ? (event.shooterId ?? 'Observed arrow')
                                : `${event.targetId ?? 'Observed contact'}${event.region ? ` · ${displayWoundPart(event.region)}` : ''}`}
                            </p>
                          </li>
                        ))}
                    </ol>
                  ) : (
                    <p>No observed arrows yet.</p>
                  )}
                </div>
              )}
              {supportsMorale && (
                <p>
                  {observation?.factionId === 'hill' ? 'Hill' : 'Reed'} routing:{' '}
                  {observation?.ownEntities.filter(
                    (entity) =>
                      entity.moraleState?.status === 'routing' && !entity.condition?.incapacitated,
                  ).length ?? 0}
                </p>
              )}
              {ownCriticalCasualtyLabel ? (
                <p>{ownCriticalCasualtyLabel}</p>
              ) : (
                <p>
                  {observation?.factionId === 'hill' ? 'Hill' : 'Reed'} incapacitated:{' '}
                  {observation?.ownEntities.filter((entity) => entity.condition?.incapacitated)
                    .length ?? 0}
                </p>
              )}
              <p>
                {observation?.factionId === 'hill' ? 'Reed' : 'Hill'} incapacitated (observed):{' '}
                {observation?.enemyContacts.filter(
                  (contact) => contact.meleeState?.phase === 'incapacitated',
                ).length ?? 0}
              </p>
              {observation?.ownEntities
                .filter((entity) => entity.condition?.incapacitated)
                .map((entity) => (
                  <p key={entity.entityId}>
                    {entity.entityId} ·{' '}
                    {observation.ownFatalities &&
                      (observation.ownFatalities.some(
                        ({ entityId }) => entityId === entity.entityId,
                      )
                        ? 'Fatal · '
                        : 'Incapacitated · ')}
                    {entity.condition?.wounds.length ?? 0} wounds ·{' '}
                    {displayPercent(entity.condition?.bloodLossFraction ?? 0)} blood loss
                  </p>
                ))}
              {observation?.meleeEvents?.length ? (
                <ol className="command-preview__lifecycles" aria-label="Recent melee impacts">
                  {[...observation.meleeEvents]
                    .reverse()
                    .slice(0, 4)
                    .map((event) => (
                      <li
                        key={`${event.tick}:${event.attackerId}`}
                        data-melee-result={event.result}
                      >
                        <div>
                          <strong>{displayWoundPart(event.result)}</strong>
                          <span>Tick {event.tick}</span>
                        </div>
                        <p>
                          {event.attackerId} → {event.targetId}
                          {event.region ? ` · ${displayWoundPart(event.region)}` : ''}
                        </p>
                      </li>
                    ))}
                </ol>
              ) : (
                <p>
                  {supportsRanged ? 'No observed melee impacts yet.' : 'No observed impacts yet.'}
                </p>
              )}
            </section>
          )}
          <section className="command-preview__panel" aria-label="Group and warrior details">
            {selectedGroup ? (
              <dl className="command-preview__group-detail">
                <div>
                  <dt>Members</dt>
                  <dd>{selectedGroup.memberIds.length}</dd>
                </div>
                {selectedGroup.movementMemberIds !== undefined && (
                  <>
                    <div>
                      <dt>Ordered members</dt>
                      <dd>
                        {selectedGroup.movementMemberIds.length} / {selectedGroup.memberIds.length}
                      </dd>
                    </div>
                    <div>
                      <dt>Group leader</dt>
                      <dd>
                        {selectedLeader
                          ? `${leadershipTitle(selectedLeader.leadershipRoleId)} · ${selectedLeader.entityId}`
                          : 'None available'}
                      </dd>
                    </div>
                    <div>
                      <dt>Cohesion</dt>
                      <dd>{displayPercent(selectedGroup.cohesion ?? 0)}</dd>
                    </div>
                  </>
                )}
                <div>
                  <dt>Revision</dt>
                  <dd>{selectedGroup.revision}</dd>
                </div>
                <div>
                  <dt>Active intent</dt>
                  <dd>
                    {activeAttackTarget
                      ? `Attack ${activeAttackTarget}`
                      : describeOrder(selectedGroup.activeOrder)}
                  </dd>
                </div>
                <div>
                  <dt>Movement</dt>
                  <dd className="command-preview__movement-status">
                    {selectedGroup.movement?.status ?? 'Holding'}
                    {selectedGroup.movement?.reason &&
                      ` · ${selectedGroup.movement.reason.replace('-', ' ')}`}
                  </dd>
                </div>
                <div>
                  <dt>Formation phase</dt>
                  <dd>{selectedGroup.movement?.phase ?? '—'}</dd>
                </div>
                <div>
                  <dt>Preferred formation</dt>
                  <dd>
                    {selectedGroup.formation
                      ? `${describeFormation(selectedGroup.formation, true)} · facing ${displayDegrees(
                          radiansToDegrees(selectedGroup.formation.facingRadians),
                        )}`
                      : '—'}
                  </dd>
                </div>
                <div>
                  <dt>Group position</dt>
                  <dd>
                    {groupPosition
                      ? `${displayPoint(groupPosition)}${isRaisedDeckArena ? ` · Y ${groupPosition.y.toFixed(2)} m` : ''}`
                      : '—'}
                  </dd>
                </div>
                {isRaisedDeckArena && selectedSupportCounts.size > 0 && (
                  <div>
                    <dt>Current level</dt>
                    <dd data-support-id={selectedSupportId}>
                      {selectedSupportId
                        ? destinationLevelLabel(selectedSupportId)
                        : [...selectedSupportCounts]
                            .map(([id, count]) => `${destinationLevelLabel(id)} · ${count}`)
                            .join(', ')}
                    </dd>
                  </div>
                )}
                {selectedEntity && (
                  <div>
                    <dt>Selected warrior</dt>
                    <dd>
                      {selectedEntity.entityId} · {displayPoint(selectedEntity.positionMeters)}
                    </dd>
                  </div>
                )}
                {groupReadiness && (
                  <>
                    <div>
                      <dt>Average stamina</dt>
                      <dd>{displayPercent(groupReadiness.averageStamina)}</dd>
                    </div>
                    <div>
                      <dt>Wounded</dt>
                      <dd>{groupReadiness.woundedCount}</dd>
                    </div>
                    <div>
                      <dt>{hasTerrain ? 'Dry-ground pace' : 'Pace'}</dt>
                      <dd>
                        {groupReadiness.pace === null
                          ? '—'
                          : `${groupReadiness.pace.toFixed(2)} m/s`}
                      </dd>
                    </div>
                  </>
                )}
              </dl>
            ) : (
              <p className="command-preview__empty">
                {status === 'ready'
                  ? 'No active group available.'
                  : 'No authoritative group frame yet.'}
              </p>
            )}

            {selectedGroup && (
              <label className="command-preview__inspect" htmlFor="inspect-warrior">
                Inspect warrior
                <select
                  id="inspect-warrior"
                  value={selectedEntityId ?? ''}
                  onChange={(event) => {
                    if (event.target.value) chooseEntity(event.target.value);
                    else {
                      selectedEntityIdRef.current = null;
                      setSelectedEntityId(null);
                    }
                  }}
                >
                  <option value="">Choose a member…</option>
                  {selectedMembers.map((entity) => (
                    <option key={entity.entityId} value={entity.entityId}>
                      {entity.entityId}
                    </option>
                  ))}
                </select>
              </label>
            )}

            {selectedEntity?.condition && selectedEntity.equipment && (
              <section className="command-preview__warrior" aria-labelledby="warrior-title">
                <h3 id="warrior-title">Warrior readiness</h3>
                <dl className="command-preview__warrior-detail">
                  <div>
                    <dt>{selectedRanged ? 'Sidearm' : 'Weapon'}</dt>
                    <dd>
                      {selectedEntity.equipment.weaponMissing
                        ? 'No melee weapon'
                        : (selectedWeapon?.label ?? selectedEntity.equipment.weaponProfileId)}
                    </dd>
                  </div>
                  <div>
                    <dt>Shield</dt>
                    <dd>
                      {selectedEntity.equipment.shieldMissing
                        ? 'No shield'
                        : (selectedShield?.label ??
                          selectedEntity.equipment.shieldProfileId ??
                          '—')}
                    </dd>
                  </div>
                  {selectedEntity.shieldBraced !== undefined &&
                    !selectedEntity.equipment.shieldMissing && (
                      <div>
                        <dt>Shield stance</dt>
                        <dd>{selectedEntity.shieldBraced ? 'Braced' : 'Free'}</dd>
                      </div>
                    )}
                  {selectedEntity.moraleState && selectedEntity.condition.morale !== undefined && (
                    <>
                      <div>
                        <dt>Morale</dt>
                        <dd>{displayPercent(selectedEntity.condition.morale)}</dd>
                      </div>
                      <div>
                        <dt>Morale status</dt>
                        <dd>{selectedEntity.moraleState.status}</dd>
                      </div>
                      <div>
                        <dt>Leader influence</dt>
                        <dd>{displayPercent(selectedEntity.moraleState.leaderInfluence)}</dd>
                      </div>
                      <div>
                        <dt>Nearby support</dt>
                        <dd>{displayPercent(selectedEntity.moraleState.support)}</dd>
                      </div>
                      {(selectedEntity.leadershipExpertise ?? 0) > 0 && (
                        <div>
                          <dt>Leadership</dt>
                          <dd>
                            {leadershipTitle(selectedEntity.leadershipRoleId)} ·{' '}
                            {displayPercent(selectedEntity.leadershipExpertise!)}
                          </dd>
                        </div>
                      )}
                    </>
                  )}
                  <div>
                    <dt>Stamina</dt>
                    <dd>
                      {selectedEntity.condition
                        ? displayPercent(selectedEntity.condition.stamina)
                        : '—'}
                    </dd>
                  </div>
                  <div>
                    <dt>{hasTerrain ? 'Dry-ground readiness' : 'Movement readiness'}</dt>
                    <dd>
                      {selectedReadiness
                        ? `${selectedReadiness.movementSpeedMetersPerSecond.toFixed(2)} m/s`
                        : '—'}
                    </dd>
                  </div>
                  {bridgeFooting && selectedEntity ? (
                    <>
                      <div>
                        <dt>Footing</dt>
                        <dd>{destinationLevelLabel(bridgeFooting)}</dd>
                      </div>
                      <div>
                        <dt>Support elevation</dt>
                        <dd>{selectedEntity.positionMeters.y.toFixed(2)} m</dd>
                      </div>
                    </>
                  ) : (
                    selectedFooting && (
                      <>
                        <div>
                          <dt>Footing</dt>
                          <dd>
                            {selectedFooting.surface}
                            {selectedFooting.vegetation ? ` · ${selectedFooting.vegetation}` : ''}
                          </dd>
                        </div>
                        <div>
                          <dt>Ground elevation</dt>
                          <dd>{selectedFooting.heightMeters.toFixed(2)} m</dd>
                        </div>
                        <div>
                          <dt>Water depth</dt>
                          <dd>{selectedFooting.waterDepthMeters.toFixed(2)} m</dd>
                        </div>
                      </>
                    )
                  )}
                  <div>
                    <dt>Weapon control</dt>
                    <dd>
                      {selectedReadiness ? displayPercent(selectedReadiness.weaponControl) : '—'}
                    </dd>
                  </div>
                  {selectedEntity.meleeState && (
                    <div>
                      <dt>Combat phase</dt>
                      <dd
                        data-melee-phase-start={selectedEntity.meleeState.phaseStartedTick}
                        data-melee-phase-end={
                          'phaseEndsTick' in selectedEntity.meleeState
                            ? selectedEntity.meleeState.phaseEndsTick
                            : undefined
                        }
                      >
                        {selectedEntity.meleeState.phase}
                      </dd>
                    </div>
                  )}
                  {selectedCadenceImpact && (
                    <div>
                      <dt>Latest strike</dt>
                      <dd>
                        {displayWoundPart(selectedCadenceImpact.result)} · Tick{' '}
                        {selectedCadenceImpact.tick}
                      </dd>
                    </div>
                  )}
                  {selectedEntity.condition.bloodLossFraction !== undefined && (
                    <div>
                      <dt>Blood loss</dt>
                      <dd>{displayPercent(selectedEntity.condition.bloodLossFraction)}</dd>
                    </div>
                  )}
                  <div>
                    <dt>Shield control</dt>
                    <dd>
                      {selectedReadiness ? displayPercent(selectedReadiness.shieldControl) : '—'}
                    </dd>
                  </div>
                  {selectedRanged && selectedEntity.ammunition && (
                    <>
                      <div>
                        <dt>Bow</dt>
                        <dd>{selectedBow?.label ?? selectedRanged.bowProfileId}</dd>
                      </div>
                      <div>
                        <dt>Arrow</dt>
                        <dd>
                          {selectedArrow?.label ?? selectedRanged.arrowProfileId} ·{' '}
                          {selectedArrow
                            ? `${Math.round(selectedArrow.massKilograms * 1000)} g`
                            : '—'}
                        </dd>
                      </div>
                      <div>
                        <dt>Arrows remaining</dt>
                        <dd>{selectedEntity.ammunition.arrowsRemaining}</dd>
                      </div>
                      <div>
                        <dt>Weapon mode</dt>
                        <dd>
                          {selectedEntity.weaponState?.mode === 'switching'
                            ? `Switching to ${selectedEntity.weaponState.to}`
                            : (selectedEntity.weaponState?.mode ?? '—')}
                        </dd>
                      </div>
                      <div>
                        <dt>Ranged phase</dt>
                        <dd>{selectedEntity.rangedState?.phase ?? '—'}</dd>
                      </div>
                      <div>
                        <dt>Bow control</dt>
                        <dd>
                          {selectedReadiness?.bowControl === undefined
                            ? '—'
                            : displayPercent(selectedReadiness.bowControl)}
                        </dd>
                      </div>
                    </>
                  )}
                  <div>
                    <dt>{selectedRanged ? 'Carried equipment mass' : 'Weapon + shield mass'}</dt>
                    <dd>
                      {selectedReadiness
                        ? `${selectedReadiness.totalMassKilograms.toFixed(2)} kg`
                        : '—'}
                    </dd>
                  </div>
                  <div className="command-preview__wounds">
                    <dt>Wounds</dt>
                    <dd>
                      {selectedEntity.condition?.wounds.length ? (
                        <ul>
                          {selectedEntity.condition.wounds.map((wound) => (
                            <li key={wound.woundId}>
                              {displayWoundPart(wound.region)} · {displayWoundPart(wound.kind)} ·{' '}
                              {displayPercent(wound.severity)} severity
                            </li>
                          ))}
                        </ul>
                      ) : (
                        'None'
                      )}
                    </dd>
                  </div>
                </dl>
              </section>
            )}
          </section>
        </div>
      </div>

      <div className="command-preview__after-action">
        <section
          className="command-preview__panel"
          aria-labelledby="lifecycle-title"
          hidden={isSpectatorMode}
        >
          <div className="command-preview__panel-heading">
            <div>
              <span className="command-preview__eyebrow">Worker responses</span>
              <h2 id="lifecycle-title">Command lifecycle</h2>
            </div>
          </div>
          {lifecycles.length ? (
            <ol className="command-preview__lifecycles" aria-live="polite">
              {lifecycles.slice(0, 8).map(({ command, outcome }) => (
                <li key={command.commandId}>
                  <div>
                    <strong>{outcome?.status ?? 'submitted'}</strong>
                    <code>{command.commandId}</code>
                  </div>
                  <p>
                    {describeCommand(command)} ·{' '}
                    {outcome ? outcomeDetail(outcome) : 'Awaiting worker response.'}
                  </p>
                </li>
              ))}
            </ol>
          ) : (
            <p className="command-preview__empty">No commands submitted in this battle.</p>
          )}
        </section>

        <section
          className={`command-preview__telemetry${supportsPerception ? ' has-perception' : ''}`}
          aria-label="Battle clock"
        >
          <div>
            <span>Battle tick</span>
            <strong>{tick ?? '—'}</strong>
          </div>
          <div>
            <span>Game time</span>
            <strong>{gameSeconds == null ? '—' : `${gameSeconds.toFixed(1)} s`}</strong>
          </div>
          <div>
            <span>Requested rate</span>
            <strong>{clock ? `${clock.requestedRate}×` : '—'}</strong>
          </div>
          <div>
            <span>Measured rate</span>
            <strong>{measuredRate === null ? '—' : `${measuredRate.toFixed(1)}×`}</strong>
          </div>
          <div>
            <span>Enemy contacts</span>
            <strong>{observation?.enemyContacts.length ?? '—'}</strong>
          </div>
          {supportsPerception && (
            <>
              <div>
                <span>Visible enemies</span>
                <strong>
                  {observation?.enemyContacts.filter(({ visibility }) => visibility === 'visible')
                    .length ?? '—'}
                </strong>
              </div>
              <div>
                <span>Last-seen enemies</span>
                <strong>
                  {observation?.enemyContacts.filter(({ visibility }) => visibility === 'last-seen')
                    .length ?? '—'}
                </strong>
              </div>
            </>
          )}
          <div>
            <span>Clock status</span>
            <strong>{battleEnded ? 'Finished' : clock?.suspended ? 'Suspended' : 'Active'}</strong>
          </div>
          <div>
            <span>Worker load</span>
            <strong>{clock?.overloaded ? 'Overloaded' : 'Normal'}</strong>
          </div>
          <div>
            <span>Continuity</span>
            <strong>{clock?.discontinuity ? 'Interrupted' : 'Continuous'}</strong>
          </div>
        </section>

        <p className={`command-preview__connection is-${status}`} role="status">
          <span aria-hidden="true" />
          {status === 'initializing' ? 'Initializing worker' : status}
        </p>
        <aside className="command-preview__policy" aria-label="Observation policy">
          {supportsPerception ? (
            <strong>Battlefield policy: directional line of sight</strong>
          ) : contactPolicy === 'hidden' && !isSpectatorMode ? (
            <strong>Training policy: enemy contacts withheld</strong>
          ) : (
            <strong>Training policy: all units visible</strong>
          )}
          <span>
            {supportsPerception
              ? 'Friendly eyes reveal contacts. Last-seen markers retain the position and tick of the last sighting.'
              : 'Directional battlefield perception is available in the sight and fog skirmish arenas.'}
          </span>
        </aside>
      </div>
    </main>
  );
}
