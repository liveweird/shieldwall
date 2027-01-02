import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

import {
  ContractError,
  parseHeadlessRun,
  parseReplayTrace,
  type CommandOrder,
  type FactionObservation,
  type GroundPointMeters,
  type HeadlessRun,
  type Identifier,
  type ReplayTrace,
  type Scenario,
  type Tick,
} from '../../contracts/src/index.js';
import {
  createChokepointScenario,
  createDemoScenario,
  createTacticalScenario,
  createTrafficScenario,
  createConditionScenario,
  createMeleeScenario,
  createShieldwallScenario,
  createMoraleScenario,
  createSkirmishScenario,
  createRangedScenario,
  createRangedSkirmishScenario,
  createPerceptionScenario,
  createPerceptionSkirmishScenario,
} from './demoScenario.js';
import { createFordScenario, createTerrainSightScenario } from './terrainScenario.js';
import { createReorientationScenario, REORIENTATION_STATIONS } from './reorientationScenario.js';
import {
  createMountedFordScenario,
  MOUNTED_FORD_CURRENT_PRESETS,
  MOUNTED_FORD_TARGET,
} from './mountedFordScenario.js';
import {
  createFerryScenario,
  FERRY_CREW_ID,
  FERRY_GUARD_CLEAR,
  FERRY_ID,
  FERRY_LANDING_GUARD_ID,
  FERRY_LAYOUTS,
  FERRY_NORTH_INLAND,
  FERRY_NORTH_LANDING_ID,
  FERRY_SOUTH_LANDING_ID,
  FERRY_STAGE,
  type FerryLayout,
} from './ferryScenario.js';
import { createFerryCargoScenario, FERRY_CARGO_ID } from './ferryCargoScenario.js';
import { createRiverbankPortScenario } from './riverbankPortScenario.js';
import {
  createFerryContestedScenario,
  FERRY_CONTESTED_LAYOUTS,
  type FerryContestedLayout,
} from './ferryContestedScenario.js';
import { createFerryRouteScenario, FERRY_ROUTE_STAGE } from './ferryRouteScenario.js';
import {
  createFerryFireScenario,
  FERRY_FIRE_CREW_INLAND,
  FERRY_FIRE_GUARD_BLOCK,
  FERRY_FIRE_GUARD_CLEAR,
} from './ferryFireScenario.js';
import {
  createFerryRescueScenario,
  FERRY_RELIEF_GROUP_ID,
  FERRY_RELIEF_GUARD_BLOCK,
  FERRY_RELIEF_GUARD_CLEAR,
  FERRY_RELIEF_ID,
  FERRY_RELIEF_INLAND,
  FERRY_RELIEF_STAGE,
  FERRY_RESCUE_LAYOUTS,
  type FerryRescueLayout,
} from './ferryRescueScenario.js';
import { createTerrainTrafficScenario, terrainTrafficOrders } from './terrainTrafficScenario.js';
import {
  createFlankingScenario,
  FLANKING_APPROACHES,
  FLANKING_CONTACT_POINT,
  FLANKING_WAYPOINTS,
  type FlankingApproach,
} from './flankingScenario.js';
import { COVER_ROUTE_ARCHER_STATES, createCoverRouteScenario } from './coverRouteScenario.js';
import {
  CLIFF_HAMLET_ASCENT_DESTINATION,
  createCliffHamletScenario,
} from './cliffHamletScenario.js';
import {
  CLIFF_HAMLET_HILLSIDE_GROUP_ID,
  CLIFF_HAMLET_HILLSIDE_ROUTES,
  createCliffHamletHillsideScenario,
} from './cliffHamletHillsideScenario.js';
import {
  createHamletYardScenario,
  hamletYardGateDestination,
  hamletYardOpenDestination,
} from './hamletYardScenario.js';
import { createCrossroadsInnScenario, CROSSROADS_INN_ROUTES } from './crossroadsInnScenario.js';
import {
  BRIDGE_FORD_GROUP_ID,
  BRIDGE_FORD_ROUTES,
  createBridgeFordScenario,
} from './bridgeFordScenario.js';
import {
  createMarshBasinRankScenario,
  createMarshBasinScenario,
  MARSH_BASIN_GROUP_ID,
  MARSH_BASIN_ROUTES,
} from './marshBasinScenario.js';
import {
  ABANDONED_VILLAGE_GROUP_ID,
  ABANDONED_VILLAGE_ROUTES,
  createAbandonedVillageScenario,
} from './abandonedVillageScenario.js';
import {
  createOldCemeteryScenario,
  OLD_CEMETERY_GROUP_ID,
  OLD_CEMETERY_ROUTES,
} from './oldCemeteryScenario.js';
import {
  createInhabitedVillageScenario,
  INHABITED_VILLAGE_GROUP_ID,
  INHABITED_VILLAGE_ROUTES,
} from './inhabitedVillageScenario.js';
import {
  createRaisedBridgeCompanyScenario,
  createRaisedBridgeScenario,
  RAISED_BRIDGE_COMPANY_GROUP_ID,
  RAISED_BRIDGE_DECK_DESTINATION,
  RAISED_BRIDGE_GROUND_ID,
  RAISED_BRIDGE_NORTH_DESTINATION,
  RAISED_BRIDGE_PLATFORM_ID,
  RAISED_BRIDGE_WALKER_ID,
} from './raisedBridgeScenario.js';
import {
  createFrankishArchersScenario,
  createFrankishEstateScenario,
  FRANKISH_ARCHERS_DESTINATION,
  FRANKISH_FLANK_DESTINATION,
  FRANKISH_RESERVE_DESTINATION,
  FRANKISH_WALL_DESTINATION,
} from './frankishEstateScenario.js';
import {
  createRidgeFenceScenario,
  RIDGE_FENCE_LINE_PRESETS,
  type RidgeFenceLinePreset,
} from './ridgeFenceScenario.js';
import { createWeatherFordScenario, createWeatherScenario } from './weatherScenario.js';
import { createFireScenario } from './fireScenario.js';
import { createFreeAnimalScenario } from './animalScenario.js';
import {
  COMBINED_REED_MOUNT_ID,
  COMBINED_REED_RIDER_GROUP_ID,
  COMBINED_REED_RIDER_ID,
  createCombinedEngagementModeScenario,
  createCombinedWoundScenario,
} from './combinedSkirmishScenario.js';
import { createDromedaryScenario, DROMEDARY_LAYOUTS } from './dromedaryScenario.js';
import {
  createPackDeliveryScenario,
  PACK_DELIVERY_GUARD_CLEAR,
  PACK_DELIVERY_GUARD_GROUP_ID,
  PACK_DELIVERY_LAYOUTS,
  type PackDeliveryLayout,
} from './packDeliveryScenario.js';
import {
  CPU_LISTENING_POST_TERMINAL_TICK,
  createCpuListeningPostScenario,
  createListeningYardScenario,
  createListeningYardClashScenario,
  LISTENING_CLASH_SPEARMAN_GROUP_ID,
  LISTENING_NEAR_SCREEN,
  LISTENING_SCOUT_GROUP_ID,
  LISTENING_YARD_LAYOUTS,
  type ListeningYardLayout,
} from './listeningYardScenario.js';
import {
  createVoiceYardScenario,
  VOICE_APPROACH_DESTINATION,
  VOICE_COMMANDER_GROUP_ID,
  VOICE_DRILL_DESTINATION,
  VOICE_RECEIVER_GROUP_ID,
  VOICE_YARD_LAYOUTS,
  type VoiceYardLayout,
} from './voiceYardScenario.js';
import {
  createCourierLifecycleScenario,
  createCourierPursuitScenario,
  createCourierRegroupScenario,
  createCourierSuccessionScenario,
  createCourierCpuScenario,
  createCourierYardScenario,
  COURIER_DRILL_DESTINATION,
  COURIER_COMMANDER_GROUP_ID,
  COURIER_LIFECYCLE_RESERVE_GROUP_ID,
  COURIER_PURSUIT_DELIVERY_DESTINATION,
  COURIER_PURSUIT_MARCH_DESTINATION,
  COURIER_REASSIGN_DESTINATION,
  COURIER_REGROUP_SOURCE_GROUP_ID,
  COURIER_REGROUP_SPLIT_GROUP_ID,
  COURIER_REGROUP_SPLIT_MEMBER_ID,
  COURIER_SUCCESSION_STATION,
  COURIER_CPU_LAYOUTS,
  type CourierCpuLayout,
  COURIER_RECEIVER_GROUP_ID,
  COURIER_YARD_LAYOUTS,
  type CourierYardLayout,
} from './courierYardScenario.js';
import {
  createWoodedGorgeScenario,
  GORGE_APPROACHES,
  GORGE_ROUTE_DESTINATIONS,
  GORGE_ROUTE_GROUP,
  type GorgeApproach,
} from './woodedGorgeScenario.js';
import {
  createShiftingTrafficScenario,
  shiftingTrafficOrders,
  SHIFTING_TRAFFIC_POLICIES,
  type ShiftingTrafficPolicy,
} from './shiftingTrafficScenario.js';
import {
  createShiftingCrossingScenario,
  SHIFTING_CROSSING_LAYOUTS,
  shiftingCrossingOrders,
  type ShiftingCrossingLayout,
} from './shiftingCrossingScenario.js';
import {
  createTerrainGateScenario,
  TERRAIN_GATE_LAYOUTS,
  terrainGateOrders,
  type TerrainGateLayout,
} from './terrainGateScenario.js';
import {
  createWinterScenario,
  WINTER_ARCHER_GROUP_ID,
  WINTER_LAYOUTS,
  WINTER_MARCH_DESTINATION,
  WINTER_MARCH_GROUP_ID,
  WINTER_SNOWFALL_TICK,
  type WinterLayout,
} from './winterScenario.js';
import {
  createRaisedDeckGroupsScenario,
  createRaisedDeckScenario,
  createRaisedDeckStairGroupsScenario,
  RAISED_DECK_DESTINATION,
  RAISED_DECK_GROUND_GROUP_ID,
  RAISED_DECK_PLATFORM_GROUP_ID,
  RAISED_DECK_GROUND_ID,
  RAISED_DECK_GROUND_WALKER_ID,
  RAISED_DECK_PLATFORM_ID,
  RAISED_DECK_STAIR_WALKER_ID,
  STAIR_GROUP_DECK_DESTINATION,
  STAIR_GROUP_GROUND_DESTINATION,
} from './raisedDeckScenario.js';
import {
  createRaisedDeckCombatScenario,
  RAISED_DECK_COMBAT_LAYOUTS,
  RAISED_DECK_COMBAT_REED_ID,
} from './raisedDeckCombatScenario.js';
import { createRaisedDeckRampScenario } from './raisedDeckRampScenario.js';
import {
  createRockShelterScenario,
  ROCK_SHELTER_COVER_DESTINATION,
  ROCK_SHELTER_OPEN_DESTINATION,
} from './rockShelterScenario.js';
import { createTowerCompaniesScenario } from './towerCompaniesScenario.js';
import {
  createTowerScenario,
  TOWER_INTERIOR_DESTINATION,
  TOWER_PLATFORM_DESTINATION,
  TOWER_VISITOR_ID,
} from './towerScenario.js';
import {
  createKnightsTowerRankScenario,
  createKnightsTowerScenario,
  KNIGHTS_TOWER_COMPANY_ID,
  KNIGHTS_TOWER_RECOVERY_DESTINATION,
  KNIGHTS_TOWER_SOUTH_DECK_DESTINATION,
  KNIGHTS_TOWER_YARD_DESTINATION,
} from './knightsTowerScenario.js';
import {
  CLEARANCE_STATIONS,
  CLEARANCE_TRIAL_LAYOUTS,
  createClearanceTrialScenario,
  type ClearanceTrialLayout,
} from './clearanceTrialScenario.js';
import {
  createFormationContactScenario,
  FORMATION_CONTACT_GROUP_ID,
  FORMATION_CONTACT_LAYOUTS,
  type FormationContactLayout,
} from './formationContactScenario.js';
import {
  createEngagementStanceScenario,
  ENGAGEMENT_ATTACKER_ID,
  ENGAGEMENT_DEFENDER_GROUP_ID,
  ENGAGEMENT_DEFENDER_ID,
  ENGAGEMENT_STANCE_LAYOUTS,
  ENGAGEMENT_STANCES,
  type EngagementStanceLayout,
} from './engagementStanceScenario.js';
import { ACTIVE_DEFENSE_LAYOUTS, createActiveDefenseScenario } from './activeDefenseScenario.js';
import {
  createWeaponLossScenario,
  WEAPON_LOSS_LAYOUTS,
  type WeaponLossLayout,
} from './weaponLossScenario.js';
import {
  createWoundTimingScenario,
  WOUND_TIMINGS,
  type WoundTiming,
} from './woundTimingScenario.js';
import {
  createShieldGripScenario,
  SHIELD_GRIP_MODES,
  type ShieldGripMode,
} from './shieldGripScenario.js';
import {
  createShieldPickupScenario,
  SHIELD_PICKUP_FINISH_TICK,
  SHIELD_PICKUP_LAYOUTS,
  SHIELD_PICKUP_OPENING_TICK,
  SHIELD_PICKUP_RESERVE_GROUP_ID,
  SHIELD_PICKUP_RESERVE_ID,
  type ShieldPickupLayout,
} from './shieldPickupScenario.js';
import {
  createCriticalImpactScenario,
  CRITICAL_IMPACT_MODES,
  type CriticalImpactMode,
} from './criticalImpactScenario.js';
import { WOUND_RESPONSE_DURATION_TICKS } from './woundResponse.js';
import {
  createWoundResponseScenario,
  WOUND_RESPONSE_ATTACKER_GROUP_ID,
  WOUND_RESPONSE_CHECKPOINTS,
  WOUND_RESPONSE_MODES,
  type WoundResponseMode,
} from './woundResponseScenario.js';
import {
  ARROW_WOUND_RESPONSE_CHECKPOINTS,
  ARROW_WOUND_RESPONSE_MODES,
  createArrowWoundResponseScenario,
  type ArrowWoundResponseMode,
} from './arrowWoundResponseScenario.js';
import {
  createWeaponPickupScenario,
  PICKUP_ENEMY_GROUP_ID,
  PICKUP_LAYOUTS,
  PICKUP_RESERVE_GROUP_ID,
  PICKUP_RESERVE_ID,
  type WeaponPickupLayout,
} from './weaponPickupScenario.js';
import {
  createSidearmScenario,
  SIDEARM_ARCHER_GROUP_ID,
  SIDEARM_INNER_POSITION,
  SIDEARM_LOADOUTS,
  SIDEARM_OUTER_POSITION,
  type SidearmLoadout,
} from './sidearmScenario.js';
import {
  createLocalGuardScenario,
  LOCAL_GUARD_LAYOUTS,
  type LocalGuardLayout,
} from './localGuardScenario.js';
import {
  createEvasiveFootworkScenario,
  EVASION_LAYOUTS,
  EVASION_LOADOUTS,
  type EvasionLayout,
  type EvasionLoadout,
} from './evasiveFootworkScenario.js';
import {
  createMeleeCadenceScenario,
  MELEE_CADENCE_VARIANTS,
  type MeleeCadenceVariant,
} from './meleeCadenceScenario.js';
import {
  createMountedScenario,
  MOUNTED_GROUP_ID,
  MOUNTED_HORSE_ID,
  MOUNTED_LAYOUTS,
  MOUNTED_RIDER_ID,
  MOUNTED_TARGET,
} from './mountedScenario.js';
import {
  createMountedChargeScenario,
  mountedChargeDestination,
  MOUNTED_CHARGE_LAYOUTS,
  MOUNTED_CHARGE_LOADS,
  type MountedChargeLayout,
  type MountedChargeLoad,
} from './mountedChargeScenario.js';
import {
  createDraftScenario,
  DRAFT_DRIVER_ID,
  DRAFT_GROUP_ID,
  DRAFT_HORSE_ID,
  DRAFT_LAYOUTS,
  DRAFT_TARGET,
  DRAFT_VEHICLE_ID,
} from './draftScenario.js';
import { createStructureScenario } from './structureScenario.js';
import { createFireLightingScenario, FIRE_LIGHTING_PRESETS } from './fireLightingScenario.js';
import { createSandboxScenario } from './sandboxScenario.js';
import {
  createWarDogScenario,
  WAR_DOG_GROUP_ID,
  WAR_DOG_HANDLER_ID,
  WAR_DOG_ID,
  WAR_DOG_LAYOUTS,
} from './warDogScenario.js';
import {
  createInfantryChargeScenario,
  INFANTRY_CHARGE_DESTINATION,
  INFANTRY_CHARGE_GROUP_ID,
  INFANTRY_CHARGE_LAYOUTS,
  type InfantryChargeLayout,
} from './infantryChargeScenario.js';
import {
  createVolleyYardScenario,
  VOLLEY_ARCHER_GROUP_ID,
  VOLLEY_CENTER_GROUP_ID,
  VOLLEY_LOSS_DESTINATION,
  VOLLEY_YARD_LAYOUTS,
  type VolleyYardLayout,
} from './archerDistributionScenario.js';
import { createReturnCrossingScenario, RETURN_CROSSING_ORDERS } from './returnCrossingScenario.js';
import {
  createOpeningPassageScenario,
  OPENING_PASSAGE_CASES,
  OPENING_PASSAGE_ORDERS,
  type OpeningPassageCase,
} from './openingPassageScenario.js';
import {
  createMountedPassageScenario,
  MOUNTED_PASSAGE_CASES,
  MOUNTED_PASSAGE_RIDERS,
  type MountedPassageCase,
} from './mountedPassageScenario.js';
import { MAX_HEADLESS_TICKS, replayTrace } from './replay.js';
import {
  BattleSession,
  DYNAMIC_GROUPS_RULESET_ID,
  FORMATION_ORDERS_RULESET_ID,
  RAPIER_SPATIAL_RULESET_ID,
  usesRapierSpatialQueries,
} from './session.js';
import { initializeRapier } from './rapier.js';
import { createRapierSpatialQueries } from './rapierSpatial.js';
import { WEATHER_V2_RULESET_ID } from './rulesets.js';
import type { StaticSpatialFactory } from './spatial.js';

export function runHeadless(value: unknown, spatialFactory?: StaticSpatialFactory): ReplayTrace {
  const input = parseHeadlessRun(value);
  if (input.finalTick > MAX_HEADLESS_TICKS) {
    throw new ContractError('invalid-payload', [
      `finalTick must be a nonnegative safe integer no greater than ${MAX_HEADLESS_TICKS}.`,
    ]);
  }
  let previousTick = 0;
  for (const item of input.commands ?? []) {
    if (
      item.receivedTick < previousTick ||
      item.receivedTick > input.finalTick ||
      item.receivedTick > MAX_HEADLESS_TICKS
    ) {
      throw new ContractError('invalid-payload', [
        'Command ticks must be nondecreasing and no greater than finalTick.',
      ]);
    }
    previousTick = item.receivedTick;
  }
  const session = new BattleSession(input.battleId, input.scenario, spatialFactory);
  try {
    for (const item of input.commands ?? []) {
      session.advanceTicks(item.receivedTick - session.tick);
      session.submit(item.boundFactionId, item.command);
    }
    session.advanceTicks(input.finalTick - session.tick);
    return session.exportTrace();
  } finally {
    session.dispose();
  }
}

function exampleRun(): HeadlessRun {
  const scenario = createDemoScenario();
  return {
    schemaVersion: 1,
    battleId: 'demo-battle',
    scenario,
    commands: [
      {
        receivedTick: 0,
        boundFactionId: 'reed',
        command: {
          schemaVersion: 1,
          battleId: 'demo-battle',
          commandId: 'demo-move',
          issuerFactionId: 'reed',
          groupId: 'reed-line',
          groupRevision: 1,
          order: { kind: 'move', destinationMeters: { x: 0, z: 0 } },
        },
      },
      {
        receivedTick: 15,
        boundFactionId: 'reed',
        command: {
          schemaVersion: 1,
          battleId: 'demo-battle',
          commandId: 'demo-hold',
          issuerFactionId: 'reed',
          groupId: 'reed-reserve',
          groupRevision: 1,
          order: { kind: 'hold' },
        },
      },
    ],
    finalTick: 60,
  };
}

function tacticalExampleRun(): HeadlessRun {
  return {
    schemaVersion: 1,
    battleId: 'tactical-battle',
    scenario: createTacticalScenario(),
    commands: [
      {
        receivedTick: 0,
        boundFactionId: 'reed',
        command: {
          schemaVersion: 1,
          battleId: 'tactical-battle',
          commandId: 'route-around-wall',
          issuerFactionId: 'reed',
          groupId: 'reed-line',
          groupRevision: 1,
          order: { kind: 'move', destinationMeters: { x: -7, z: -6 } },
        },
      },
      {
        receivedTick: 0,
        boundFactionId: 'reed',
        command: {
          schemaVersion: 1,
          battleId: 'tactical-battle',
          commandId: 'advance-reserve',
          issuerFactionId: 'reed',
          groupId: 'reed-reserve',
          groupRevision: 1,
          order: { kind: 'move', destinationMeters: { x: -5, z: 20 } },
        },
      },
    ],
    finalTick: 600,
  };
}

function chokepointExampleRun(): HeadlessRun {
  return {
    schemaVersion: 1,
    battleId: 'chokepoint-battle',
    scenario: createChokepointScenario(),
    commands: [
      {
        receivedTick: 0,
        boundFactionId: 'reed',
        command: {
          schemaVersion: 1,
          battleId: 'chokepoint-battle',
          commandId: 'move-through-chokepoint',
          issuerFactionId: 'reed',
          groupId: 'reed-line',
          groupRevision: 1,
          order: { kind: 'move', destinationMeters: { x: -7, z: -6 } },
        },
      },
    ],
    finalTick: 3_000,
  };
}

function trainingCommander(battleId: string) {
  return (
    receivedTick: number,
    commandId: string,
    groupId: string,
    groupRevision: number,
    order: CommandOrder,
  ) => ({
    receivedTick,
    boundFactionId: 'reed',
    command: {
      schemaVersion: 1 as const,
      battleId,
      commandId,
      issuerFactionId: 'reed',
      groupId,
      groupRevision,
      order,
    },
  });
}

export function ferryRun(layout: FerryLayout): HeadlessRun {
  const scenario = createFerryScenario(layout);
  const battleId = `${scenario.scenarioId}-battle`;
  const issue = trainingCommander(battleId);
  const passengerOrder = (tick: number, id: string, order: CommandOrder) =>
    issue(tick, id, FERRY_CREW_ID, 1, order);
  const board = { kind: 'board-ferry', vesselId: FERRY_ID } as const;
  const disembark = { kind: 'disembark-ferry', vesselId: FERRY_ID } as const;
  const commands = [
    passengerOrder(0, 'try-on-foot', { kind: 'move', destinationMeters: FERRY_NORTH_INLAND }),
    passengerOrder(20, 'stage-south', { kind: 'move', destinationMeters: FERRY_STAGE }),
    passengerOrder(140, 'board-south', board),
    passengerOrder(200, 'cross-north', {
      kind: 'cross-ferry',
      vesselId: FERRY_ID,
      landingId: FERRY_NORTH_LANDING_ID,
    }),
    passengerOrder(300, 'disembark-north', disembark),
    ...(layout === 'occupied'
      ? [
          issue(410, 'clear-north-landing', FERRY_LANDING_GUARD_ID, 1, {
            kind: 'move',
            destinationMeters: FERRY_GUARD_CLEAR,
          }),
        ]
      : []),
    passengerOrder(600, 'move-inland-north', {
      kind: 'move',
      destinationMeters: FERRY_NORTH_INLAND,
    }),
    passengerOrder(730, 'stage-north', { kind: 'move', destinationMeters: { x: 0, z: -8 } }),
    passengerOrder(870, 'board-north', board),
    passengerOrder(930, 'cross-south', {
      kind: 'cross-ferry',
      vesselId: FERRY_ID,
      landingId: FERRY_SOUTH_LANDING_ID,
    }),
    passengerOrder(1_030, 'disembark-south', disembark),
    passengerOrder(1_110, 'move-inland-south', {
      kind: 'move',
      destinationMeters: { x: 0, z: 12 },
    }),
  ];
  return { schemaVersion: 1, scenario, battleId, commands, finalTick: 1_250 };
}

export function ferryCargoRun(
  layout: FerryLayout,
  scenario = createFerryCargoScenario(layout),
): HeadlessRun {
  const battleId = `${scenario.scenarioId}-battle`;
  const issue = trainingCommander(battleId);
  const crewOrder = (tick: number, id: string, order: CommandOrder) =>
    issue(tick, id, FERRY_CREW_ID, 1, order);
  const commands = [
    crewOrder(0, 'stage-crew', { kind: 'move', destinationMeters: FERRY_STAGE }),
    crewOrder(140, 'board-crew', { kind: 'board-ferry', vesselId: FERRY_ID }),
    crewOrder(200, 'load-crate', {
      kind: 'load-ferry-cargo',
      vesselId: FERRY_ID,
      cargoId: FERRY_CARGO_ID,
    }),
    crewOrder(260, 'cross-loaded', {
      kind: 'cross-ferry',
      vesselId: FERRY_ID,
      landingId: FERRY_NORTH_LANDING_ID,
    }),
    crewOrder(360, 'unload-crate', {
      kind: 'unload-ferry-cargo',
      vesselId: FERRY_ID,
      cargoId: FERRY_CARGO_ID,
    }),
    ...(layout === 'occupied'
      ? [
          issue(480, 'clear-cargo-slot', FERRY_LANDING_GUARD_ID, 1, {
            kind: 'move',
            destinationMeters: FERRY_GUARD_CLEAR,
          }),
        ]
      : []),
    crewOrder(650, 'disembark-crew', { kind: 'disembark-ferry', vesselId: FERRY_ID }),
    crewOrder(720, 'move-inland', { kind: 'move', destinationMeters: FERRY_NORTH_INLAND }),
  ];
  return { schemaVersion: 1, scenario, battleId, commands, finalTick: 875 };
}

export function ferryRouteRun(): HeadlessRun {
  const scenario = createFerryRouteScenario();
  const battleId = `${scenario.scenarioId}-battle`;
  const issue = trainingCommander(battleId);
  const crewOrder = (tick: number, id: string, order: CommandOrder) =>
    issue(tick, id, FERRY_CREW_ID, 1, order);
  const load = { kind: 'load-ferry-cargo', vesselId: FERRY_ID, cargoId: FERRY_CARGO_ID } as const;
  const unload = {
    kind: 'unload-ferry-cargo',
    vesselId: FERRY_ID,
    cargoId: FERRY_CARGO_ID,
  } as const;
  const commands = [
    crewOrder(0, 'stage-crew', { kind: 'move', destinationMeters: FERRY_ROUTE_STAGE }),
    crewOrder(140, 'board-crew', { kind: 'board-ferry', vesselId: FERRY_ID }),
    crewOrder(200, 'load-south', load),
    crewOrder(260, 'sail-north', {
      kind: 'cross-ferry',
      vesselId: FERRY_ID,
      landingId: FERRY_NORTH_LANDING_ID,
    }),
    crewOrder(900, 'unload-north', unload),
    crewOrder(990, 'load-north', load),
    crewOrder(1_050, 'sail-south', {
      kind: 'cross-ferry',
      vesselId: FERRY_ID,
      landingId: FERRY_SOUTH_LANDING_ID,
    }),
    crewOrder(1_660, 'unload-south', unload),
    crewOrder(1_720, 'disembark-crew', { kind: 'disembark-ferry', vesselId: FERRY_ID }),
    crewOrder(1_830, 'move-inland', { kind: 'move', destinationMeters: { x: 0, z: 19 } }),
  ];
  return { schemaVersion: 1, scenario, battleId, commands, finalTick: 1_950 };
}

export function ferryFireRun(layout: FerryLayout): HeadlessRun {
  const scenario = createFerryFireScenario(layout);
  const battleId = `${scenario.scenarioId}-battle`;
  const issue = trainingCommander(battleId);
  const crewOrder = (tick: number, id: string, order: CommandOrder) =>
    issue(tick, id, FERRY_CREW_ID, 1, order);
  const commands = [
    crewOrder(0, 'stage-crew', { kind: 'move', destinationMeters: FERRY_STAGE }),
    crewOrder(140, 'board-crew', { kind: 'board-ferry', vesselId: FERRY_ID }),
    crewOrder(200, 'load-crate', {
      kind: 'load-ferry-cargo',
      vesselId: FERRY_ID,
      cargoId: FERRY_CARGO_ID,
    }),
    crewOrder(260, 'try-moored-departure', {
      kind: 'cross-ferry',
      vesselId: FERRY_ID,
      landingId: FERRY_NORTH_LANDING_ID,
    }),
    ...(layout === 'occupied'
      ? [
          issue(280, 'occupy-shore', FERRY_LANDING_GUARD_ID, 1, {
            kind: 'move',
            destinationMeters: FERRY_FIRE_GUARD_BLOCK,
          }),
          issue(1_250, 'clear-shore', FERRY_LANDING_GUARD_ID, 1, {
            kind: 'move',
            destinationMeters: FERRY_FIRE_GUARD_CLEAR,
          }),
        ]
      : []),
    crewOrder(1_450, 'evacuated-crew-inland', {
      kind: 'move',
      destinationMeters: FERRY_FIRE_CREW_INLAND,
    }),
  ];
  return { schemaVersion: 1, scenario, battleId, commands, finalTick: 1_600 };
}

export function ferryRescueRun(layout: FerryRescueLayout): HeadlessRun {
  const scenario = createFerryRescueScenario(layout);
  const battleId = `${scenario.scenarioId}-battle`;
  const issue = trainingCommander(battleId);
  const crew = (tick: number, id: string, order: CommandOrder) =>
    issue(tick, id, FERRY_CREW_ID, 1, order);
  const relief = (tick: number, id: string, order: CommandOrder) =>
    issue(tick, id, FERRY_RELIEF_GROUP_ID, 1, order);
  const commands = [
    crew(0, 'stage-crew', { kind: 'move', destinationMeters: FERRY_STAGE }),
    relief(0, 'stage-relief', { kind: 'move', destinationMeters: FERRY_RELIEF_STAGE }),
    crew(140, 'board-shuttle', { kind: 'board-ferry', vesselId: FERRY_ID }),
    relief(140, 'board-relief', { kind: 'board-ferry', vesselId: FERRY_RELIEF_ID }),
    crew(200, 'load-crate', {
      kind: 'load-ferry-cargo',
      vesselId: FERRY_ID,
      cargoId: FERRY_CARGO_ID,
    }),
    crew(260, 'cross-shuttle', {
      kind: 'cross-ferry',
      vesselId: FERRY_ID,
      landingId: FERRY_NORTH_LANDING_ID,
    }),
    ...(layout === 'intact'
      ? [
          crew(470, 'land-shuttle-crew', { kind: 'disembark-ferry', vesselId: FERRY_ID }),
          crew(780, 'crew-inland', { kind: 'move', destinationMeters: FERRY_NORTH_INLAND }),
        ]
      : [
          relief(380, 'approach-wreck', {
            kind: 'approach-ferry-rescue',
            vesselId: FERRY_RELIEF_ID,
          }),
          ...(layout === 'occupied'
            ? [
                issue(440, 'occupy-relief-shore', FERRY_LANDING_GUARD_ID, 1, {
                  kind: 'move',
                  destinationMeters: FERRY_RELIEF_GUARD_BLOCK,
                }),
              ]
            : []),
          crew(500, 'transfer-crew', {
            kind: 'transfer-ferry-rescue',
            vesselId: FERRY_ID,
            reliefVesselId: FERRY_RELIEF_ID,
          }),
          relief(550, 'return-relief', { kind: 'return-ferry-rescue', vesselId: FERRY_RELIEF_ID }),
          crew(680, 'land-rescued-crew', { kind: 'disembark-ferry', vesselId: FERRY_RELIEF_ID }),
          ...(layout === 'occupied'
            ? [
                issue(770, 'clear-relief-shore', FERRY_LANDING_GUARD_ID, 1, {
                  kind: 'move',
                  destinationMeters: FERRY_RELIEF_GUARD_CLEAR,
                }),
              ]
            : []),
          crew(940, 'crew-inland', { kind: 'move', destinationMeters: FERRY_RELIEF_INLAND }),
        ]),
  ];
  return { schemaVersion: 1, scenario, battleId, commands, finalTick: 1_100 };
}

export function ferryContestedRun(layout: FerryContestedLayout): HeadlessRun {
  const scenario = createFerryContestedScenario(layout, true);
  return {
    schemaVersion: 1,
    scenario,
    battleId: `${scenario.scenarioId}-cpu`,
    finalTick: scenario.skirmish!.timeLimitTicks,
  };
}

export function packDeliveryRun(layout: PackDeliveryLayout): HeadlessRun {
  const scenario = createPackDeliveryScenario(layout);
  const battleId = `${scenario.scenarioId}-battle`;
  const issue = trainingCommander(battleId);
  return {
    schemaVersion: 1,
    scenario,
    battleId,
    commands:
      layout === 'occupied'
        ? [
            issue(900, 'clear-water-yard', PACK_DELIVERY_GUARD_GROUP_ID, 1, {
              kind: 'move',
              destinationMeters: PACK_DELIVERY_GUARD_CLEAR,
            }),
          ]
        : [],
    finalTick: layout === 'narrow' ? 1_750 : 1_500,
  };
}

export function cliffHamletRun(mode: 'ascent' | 'skirmish'): HeadlessRun {
  const scenario = createCliffHamletScenario();
  const battleId = `cliff-hamlet-${mode}-battle`;
  return {
    schemaVersion: 1,
    battleId,
    scenario:
      mode === 'skirmish'
        ? scenario
        : {
            ...scenario,
            scenarioId: 'cliff-hamlet-ascent',
            groups: scenario.groups.map((group) => ({ ...group, initialOrder: { kind: 'hold' } })),
            skirmish: { ...scenario.skirmish!, aiFactionIds: [] },
          },
    commands: [
      trainingCommander(battleId)(0, 'climb-to-courtyard', 'reed-wall', 1, {
        kind: 'move',
        destinationMeters: CLIFF_HAMLET_ASCENT_DESTINATION,
      }),
    ],
    finalTick: mode === 'skirmish' ? scenario.skirmish!.timeLimitTicks : 1_800,
  };
}

export function cliffHamletHillsideRun(
  approach: keyof typeof CLIFF_HAMLET_HILLSIDE_ROUTES,
): HeadlessRun {
  const scenario = createCliffHamletHillsideScenario();
  const battleId = `cliff-hamlet-hillside-${approach}-battle`;
  const [first, ...remainingWaypointsMeters] = CLIFF_HAMLET_HILLSIDE_ROUTES[approach];
  return {
    schemaVersion: 1,
    battleId,
    scenario,
    commands: [
      trainingCommander(battleId)(0, `climb-${approach}`, CLIFF_HAMLET_HILLSIDE_GROUP_ID, 1, {
        kind: 'move',
        destinationMeters: { x: first.x, z: first.z },
        remainingWaypointsMeters,
      }),
    ],
    finalTick: scenario.skirmish?.timeLimitTicks ?? 3_000,
  };
}

export function hamletYardRun(approach: 'open' | 'yard'): HeadlessRun {
  const scenario = createHamletYardScenario();
  const battleId = `hamlet-yard-${approach}-battle`;
  return {
    schemaVersion: 1,
    battleId,
    scenario,
    commands: [
      trainingCommander(battleId)(0, `approach-${approach}`, 'reed-wall', 1, {
        kind: 'move',
        destinationMeters:
          approach === 'open' ? hamletYardOpenDestination : hamletYardGateDestination,
      }),
    ],
    finalTick: 750,
  };
}

export function crossroadsInnRun(approach: 'road' | 'yard'): HeadlessRun {
  const scenario = createCrossroadsInnScenario();
  const battleId = `crossroads-inn-${approach}-battle`;
  const [destinationMeters, ...remainingWaypointsMeters] = CROSSROADS_INN_ROUTES[approach];
  return {
    schemaVersion: 1,
    battleId,
    scenario,
    commands: [
      trainingCommander(battleId)(0, `approach-${approach}`, 'reed-wall', 1, {
        kind: 'move',
        destinationMeters,
        ...(remainingWaypointsMeters.length > 0 ? { remainingWaypointsMeters } : {}),
      }),
    ],
    finalTick: 1_500,
  };
}

export function bridgeFordRun(crossing: keyof typeof BRIDGE_FORD_ROUTES): HeadlessRun {
  const scenario = createBridgeFordScenario();
  const battleId = `bridge-and-ford-${crossing}`;
  const [destinationMeters, ...remainingWaypointsMeters] = BRIDGE_FORD_ROUTES[crossing];
  return {
    schemaVersion: 1,
    battleId,
    scenario,
    commands: [
      trainingCommander(battleId)(0, `cross-${crossing}`, BRIDGE_FORD_GROUP_ID, 1, {
        kind: 'move',
        destinationMeters,
        destinationFacingRadians: 0,
        remainingWaypointsMeters,
      }),
    ],
    finalTick: 650,
  };
}

export function raisedBridgeRun(crossing: 'bridge' | 'ford'): HeadlessRun {
  const scenario = createRaisedBridgeScenario();
  const battleId = `raised-bridge-${crossing}`;
  const issue = trainingCommander(battleId);
  const commands = [];
  if (crossing === 'bridge') {
    commands.push(
      issue(0, 'climb-to-bridge-deck', RAISED_BRIDGE_WALKER_ID, 1, {
        kind: 'move',
        destinationMeters: RAISED_BRIDGE_DECK_DESTINATION,
        destinationSurfaceId: RAISED_BRIDGE_PLATFORM_ID,
      }),
    );
  }
  commands.push(
    issue(crossing === 'bridge' ? 250 : 0, 'cross-to-north-bank', RAISED_BRIDGE_WALKER_ID, 1, {
      kind: 'move',
      destinationMeters: RAISED_BRIDGE_NORTH_DESTINATION,
      destinationSurfaceId: RAISED_BRIDGE_GROUND_ID,
    }),
  );
  return { schemaVersion: 1, battleId, scenario, commands, finalTick: 900 };
}

export function raisedBridgeCompanyRun(): HeadlessRun {
  const scenario = createRaisedBridgeCompanyScenario();
  const battleId = 'raised-bridge-company';
  return {
    schemaVersion: 1,
    battleId,
    scenario,
    commands: [
      trainingCommander(battleId)(0, 'take-the-bridge', RAISED_BRIDGE_COMPANY_GROUP_ID, 1, {
        kind: 'move',
        destinationMeters: RAISED_BRIDGE_NORTH_DESTINATION,
        destinationSurfaceId: RAISED_BRIDGE_GROUND_ID,
      }),
    ],
    finalTick: 1_200,
  };
}

export function marshBasinRun(
  crossing: keyof typeof MARSH_BASIN_ROUTES,
  rank = false,
): HeadlessRun {
  const scenario = rank ? createMarshBasinRankScenario() : createMarshBasinScenario();
  const battleId = `${scenario.scenarioId}-${crossing}`;
  const route = MARSH_BASIN_ROUTES[crossing];
  const [destinationMeters, ...remainingWaypointsMeters] = rank
    ? route.map(({ x, z }) => ({ x, z }))
    : route;
  return {
    schemaVersion: 1,
    battleId,
    scenario,
    commands: [
      trainingCommander(battleId)(0, `cross-${crossing}`, MARSH_BASIN_GROUP_ID, 1, {
        kind: 'move',
        destinationMeters,
        ...(rank ? {} : { destinationFacingRadians: 0 }),
        remainingWaypointsMeters,
      }),
    ],
    finalTick: rank ? 800 : 750,
  };
}

export function abandonedVillageRun(approach: keyof typeof ABANDONED_VILLAGE_ROUTES): HeadlessRun {
  const scenario = createAbandonedVillageScenario();
  const battleId = `abandoned-village-${approach}`;
  const [destinationMeters, ...remainingWaypointsMeters] = ABANDONED_VILLAGE_ROUTES[approach];
  return {
    schemaVersion: 1,
    battleId,
    scenario,
    commands: [
      trainingCommander(battleId)(0, `approach-${approach}`, ABANDONED_VILLAGE_GROUP_ID, 1, {
        kind: 'move',
        destinationMeters,
        destinationFacingRadians: 0,
        ...(remainingWaypointsMeters.length ? { remainingWaypointsMeters } : {}),
      }),
    ],
    finalTick: 800,
  };
}

export function oldCemeteryRun(approach: keyof typeof OLD_CEMETERY_ROUTES): HeadlessRun {
  const scenario = createOldCemeteryScenario();
  const battleId = `old-cemetery-${approach}`;
  const [destinationMeters, ...remainingWaypointsMeters] = OLD_CEMETERY_ROUTES[approach];
  return {
    schemaVersion: 1,
    battleId,
    scenario,
    commands: [
      trainingCommander(battleId)(0, `path-${approach}`, OLD_CEMETERY_GROUP_ID, 1, {
        kind: 'move',
        destinationMeters,
        destinationFacingRadians: 0,
        remainingWaypointsMeters,
      }),
    ],
    finalTick: 1_200,
  };
}

export function inhabitedVillageRun(approach: keyof typeof INHABITED_VILLAGE_ROUTES): HeadlessRun {
  const scenario = createInhabitedVillageScenario();
  const battleId = `inhabited-village-${approach}`;
  const [destination, ...remainingWaypointsMeters] = INHABITED_VILLAGE_ROUTES[approach];
  return {
    schemaVersion: 1,
    battleId,
    scenario,
    commands: [
      trainingCommander(battleId)(0, `enter-${approach}`, INHABITED_VILLAGE_GROUP_ID, 1, {
        kind: 'move',
        destinationMeters: { x: destination.x, z: destination.z },
        destinationFacingRadians: destination.facingRadians,
        ...(remainingWaypointsMeters.length ? { remainingWaypointsMeters } : {}),
      }),
    ],
    finalTick: 1_600,
  };
}

export function frankishEstateRun(mode: 'opening' | 'skirmish', seed?: number): HeadlessRun {
  const scenario = createFrankishEstateScenario(seed);
  const battleId = `frankish-estate-${mode}-${scenario.seed}`;
  const issue = trainingCommander(battleId);
  const commands = [
    issue(0, 'advance-west-track', 'reed-wall', 1, {
      kind: 'move',
      destinationMeters: FRANKISH_WALL_DESTINATION,
    }),
    issue(0, 'advance-east-track', 'reed-reserve', 1, {
      kind: 'move',
      destinationMeters: FRANKISH_RESERVE_DESTINATION,
    }),
  ];
  if (mode === 'skirmish') {
    commands.push(
      issue(420, 'engage-west-track', 'reed-wall', 1, { kind: 'engage' }),
      issue(450, 'continue-around-barn', 'reed-reserve', 1, {
        kind: 'move',
        destinationMeters: FRANKISH_FLANK_DESTINATION,
      }),
      issue(900, 'engage-from-east', 'reed-reserve', 1, { kind: 'engage' }),
    );
  } else {
    scenario.skirmish!.aiFactionIds = [];
  }
  return {
    schemaVersion: 1,
    battleId,
    scenario,
    commands,
    finalTick: mode === 'opening' ? 510 : scenario.skirmish!.timeLimitTicks,
  };
}

export function frankishArchersRun(doctrine: 'shared' | 'bow-support', seed?: number): HeadlessRun {
  const scenario = createFrankishArchersScenario(doctrine, seed);
  const battleId = `frankish-archers-${scenario.seed}`;
  const issue = trainingCommander(battleId);
  return {
    schemaVersion: 1,
    battleId,
    scenario,
    commands: [
      issue(0, 'advance-west-track', 'reed-wall', 1, {
        kind: 'move',
        destinationMeters: FRANKISH_WALL_DESTINATION,
      }),
      issue(0, 'advance-archers', 'reed-reserve', 1, {
        kind: 'move',
        destinationMeters: FRANKISH_ARCHERS_DESTINATION,
      }),
      issue(215, 'shoot-from-the-flank', 'reed-reserve', 1, { kind: 'shoot' }),
      issue(260, 'engage-west-track', 'reed-wall', 1, { kind: 'engage' }),
    ],
    finalTick: scenario.skirmish!.timeLimitTicks,
  };
}

export function listeningYardRun(
  layout: ListeningYardLayout,
  exercise: 'listen' | 'approach' | 'investigate',
): HeadlessRun {
  const scenario = createListeningYardScenario(layout);
  const battleId = `${scenario.scenarioId}-${exercise}`;
  const issue = trainingCommander(battleId);
  const commands: NonNullable<HeadlessRun['commands']> = [];
  if (exercise === 'approach' || exercise === 'investigate') {
    commands.push(
      issue(0, 'listen-near-storehouse', LISTENING_SCOUT_GROUP_ID, 1, {
        kind: 'move',
        destinationMeters: LISTENING_NEAR_SCREEN,
      }),
    );
  }
  if (exercise === 'investigate') {
    commands.push(
      issue(180, 'move-to-storehouse-end', LISTENING_SCOUT_GROUP_ID, 1, {
        kind: 'move',
        destinationMeters: { x: -8, z: 2 },
      }),
      issue(360, 'round-storehouse', LISTENING_SCOUT_GROUP_ID, 1, {
        kind: 'move',
        destinationMeters: { x: -8, z: -5 },
      }),
      issue(530, 'look-along-patrol-route', LISTENING_SCOUT_GROUP_ID, 1, {
        kind: 'move',
        destinationMeters: { x: -4, z: -6 },
      }),
    );
  }
  return {
    schemaVersion: 1,
    battleId,
    scenario,
    commands,
    finalTick: exercise === 'investigate' ? 700 : 210,
  };
}

const LISTENING_CLASH_EXERCISES = ['listen', 'approach', 'expire'] as const;
type ListeningClashExercise = (typeof LISTENING_CLASH_EXERCISES)[number];

export function listeningClashesRun(
  layout: ListeningYardLayout,
  exercise: ListeningClashExercise,
): HeadlessRun {
  const scenario = createListeningYardClashScenario(layout);
  const battleId = `${scenario.scenarioId}-${exercise}`;
  const commands: NonNullable<HeadlessRun['commands']> = [];
  let finalTick = 11;
  if (exercise === 'approach') {
    commands.push(
      trainingCommander(battleId)(11, 'approach-screen', LISTENING_SCOUT_GROUP_ID, 1, {
        kind: 'move',
        destinationMeters: LISTENING_NEAR_SCREEN,
      }),
    );
    finalTick = 89;
  }
  if (exercise === 'expire') {
    commands.push({
      receivedTick: 11,
      boundFactionId: 'hill',
      command: {
        schemaVersion: 1,
        battleId,
        commandId: 'stop-clashes',
        issuerFactionId: 'hill',
        groupId: LISTENING_CLASH_SPEARMAN_GROUP_ID,
        groupRevision: 1,
        order: { kind: 'hold' },
      },
    });
    finalTick = 161;
  }
  return { schemaVersion: 1, battleId, scenario, commands, finalTick };
}

export function cpuListeningPostRun(layout: ListeningYardLayout): HeadlessRun {
  const scenario = createCpuListeningPostScenario(layout);
  return {
    schemaVersion: 1,
    battleId: scenario.scenarioId,
    scenario,
    commands: [],
    finalTick: CPU_LISTENING_POST_TERMINAL_TICK,
  };
}

const VOICE_YARD_EXERCISES = ['attempt', 'approach', 'cancel', 'interrupt'] as const;
type VoiceYardExercise = (typeof VOICE_YARD_EXERCISES)[number];

export function voiceYardRun(layout: VoiceYardLayout, exercise: VoiceYardExercise): HeadlessRun {
  const scenario = createVoiceYardScenario(layout);
  const battleId = `${scenario.scenarioId}-${exercise}`;
  const issue = trainingCommander(battleId);
  const commands = [
    issue(0, 'voice-drill-move', VOICE_RECEIVER_GROUP_ID, 1, {
      kind: 'move',
      destinationMeters: VOICE_DRILL_DESTINATION,
    }),
  ];
  if (exercise === 'approach') {
    commands.push(
      issue(40, 'approach-the-line', VOICE_COMMANDER_GROUP_ID, 1, {
        kind: 'move',
        destinationMeters: VOICE_APPROACH_DESTINATION,
      }),
      issue(260, 'voice-drill-retry', VOICE_RECEIVER_GROUP_ID, 1, {
        kind: 'move',
        destinationMeters: VOICE_DRILL_DESTINATION,
      }),
    );
  }
  if (exercise === 'cancel') {
    commands.push(
      issue(10, 'cancel-the-call', VOICE_COMMANDER_GROUP_ID, 1, {
        kind: 'cancel-delivery',
        targetCommandId: 'voice-drill-move',
      }),
    );
  }
  if (exercise === 'interrupt') {
    commands.push(
      issue(10, 'turn-away-from-line', VOICE_COMMANDER_GROUP_ID, 1, {
        kind: 'form',
        formation: { filesPerRank: 1, facingRadians: 0 },
      }),
    );
  }
  return {
    schemaVersion: 1,
    battleId,
    scenario,
    commands,
    finalTick: exercise === 'approach' ? 510 : 210,
  };
}

const COURIER_YARD_EXERCISES = ['courier', 'compare'] as const;
type CourierYardExercise = (typeof COURIER_YARD_EXERCISES)[number];

export function courierYardRun(
  layout: CourierYardLayout,
  exercise: CourierYardExercise,
): HeadlessRun {
  const scenario = createCourierYardScenario(layout);
  const battleId = `${scenario.scenarioId}-${exercise}`;
  const issue = trainingCommander(battleId);
  const order = { kind: 'move', destinationMeters: COURIER_DRILL_DESTINATION } as const;
  const commands: NonNullable<HeadlessRun['commands']> = [];
  if (exercise === 'compare')
    commands.push(issue(0, 'gate-call', COURIER_RECEIVER_GROUP_ID, 1, order));
  const dispatch = issue(
    exercise === 'compare' ? 40 : 0,
    'gate-message',
    COURIER_RECEIVER_GROUP_ID,
    1,
    order,
  );
  commands.push({ ...dispatch, command: { ...dispatch.command, delivery: 'courier' } });
  return { schemaVersion: 1, battleId, scenario, commands, finalTick: 1_000 };
}

export function courierPursuitRun(): HeadlessRun {
  const scenario = createCourierPursuitScenario();
  const battleId = `${scenario.scenarioId}-drill`;
  const issue = trainingCommander(battleId);
  const march = issue(0, 'start-the-march', COURIER_RECEIVER_GROUP_ID, 1, {
    kind: 'move',
    destinationMeters: COURIER_PURSUIT_MARCH_DESTINATION,
  });
  const dispatch = issue(45, 'redirect-the-line', COURIER_RECEIVER_GROUP_ID, 1, {
    kind: 'move',
    destinationMeters: COURIER_PURSUIT_DELIVERY_DESTINATION,
  });
  return {
    schemaVersion: 1,
    battleId,
    scenario,
    commands: [march, { ...dispatch, command: { ...dispatch.command, delivery: 'courier' } }],
    finalTick: 1_000,
  };
}

const COURIER_LIFECYCLE_EXERCISES = ['return', 'recall'] as const;
type CourierLifecycleExercise = (typeof COURIER_LIFECYCLE_EXERCISES)[number];

export function courierLifecycleRun(exercise: CourierLifecycleExercise): HeadlessRun {
  const scenario = createCourierLifecycleScenario();
  const battleId = `${scenario.scenarioId}-${exercise}`;
  const issue = trainingCommander(battleId);
  const dispatch = (tick: Tick, id: Identifier, destinationMeters: GroundPointMeters) => {
    const item = issue(tick, id, COURIER_RECEIVER_GROUP_ID, 1, {
      kind: 'move',
      destinationMeters,
    });
    return { ...item, command: { ...item.command, delivery: 'courier' as const } };
  };
  const commands: NonNullable<HeadlessRun['commands']> = [
    dispatch(0, 'first-packet', COURIER_DRILL_DESTINATION),
  ];
  if (exercise === 'recall')
    commands.push(
      issue(120, 'recall-first-packet', COURIER_COMMANDER_GROUP_ID, 1, {
        kind: 'cancel-delivery',
        targetCommandId: 'first-packet',
      }),
    );
  commands.push(
    issue(
      exercise === 'recall' ? 140 : 310,
      'voice-during-return',
      COURIER_LIFECYCLE_RESERVE_GROUP_ID,
      1,
      {
        kind: 'form',
        formation: { filesPerRank: 1, facingRadians: 0 },
      },
    ),
    dispatch(600, 'second-packet', COURIER_REASSIGN_DESTINATION),
  );
  return { schemaVersion: 1, battleId, scenario, commands, finalTick: 1_500 };
}

const COURIER_REGROUP_EXERCISES = ['merge', 'split'] as const;
type CourierRegroupExercise = (typeof COURIER_REGROUP_EXERCISES)[number];

export function courierRegroupRun(exercise: CourierRegroupExercise): HeadlessRun {
  const scenario = createCourierRegroupScenario();
  const battleId = `${scenario.scenarioId}-${exercise}`;
  const issue = trainingCommander(battleId);
  const message = issue(
    0,
    exercise,
    COURIER_RECEIVER_GROUP_ID,
    1,
    exercise === 'merge'
      ? { kind: 'merge', sourceGroupId: COURIER_REGROUP_SOURCE_GROUP_ID, sourceGroupRevision: 1 }
      : {
          kind: 'split',
          memberIds: [COURIER_REGROUP_SPLIT_MEMBER_ID],
          newGroupId: COURIER_REGROUP_SPLIT_GROUP_ID,
        },
  );
  return {
    schemaVersion: 1,
    scenario,
    battleId,
    commands: [
      exercise === 'merge'
        ? { ...message, command: { ...message.command, delivery: 'courier' } }
        : message,
    ],
    finalTick: 500,
  };
}

export function courierSuccessionRun(): HeadlessRun {
  const scenario = createCourierSuccessionScenario();
  const battleId = `${scenario.scenarioId}-drill`;
  const issue = trainingCommander(battleId);
  const first = issue(0, 'old-commander-packet', COURIER_RECEIVER_GROUP_ID, 1, {
    kind: 'move',
    destinationMeters: COURIER_DRILL_DESTINATION,
  });
  const second = issue(760, 'successor-packet', COURIER_RECEIVER_GROUP_ID, 1, {
    kind: 'move',
    destinationMeters: COURIER_REASSIGN_DESTINATION,
  });
  return {
    schemaVersion: 1,
    scenario,
    battleId,
    commands: [
      { ...first, command: { ...first.command, delivery: 'courier' } },
      issue(1, 'enter-the-guard-station', COURIER_COMMANDER_GROUP_ID, 1, {
        kind: 'move',
        destinationMeters: COURIER_SUCCESSION_STATION,
      }),
      { ...second, command: { ...second.command, delivery: 'courier' } },
    ],
    finalTick: 1_500,
  };
}

export function courierCpuRun(layout: CourierCpuLayout): HeadlessRun {
  const scenario = createCourierCpuScenario(layout);
  return { schemaVersion: 1, battleId: scenario.scenarioId, scenario, finalTick: 750 };
}

export function shallowCrossingRun(layout: TerrainGateLayout): HeadlessRun {
  const scenario = createTerrainGateScenario(layout);
  const battleId = `${scenario.scenarioId}-exchange`;
  const issue = trainingCommander(battleId);
  return {
    schemaVersion: 1,
    battleId,
    scenario,
    commands: terrainGateOrders().map(({ groupId, destinationMeters }) =>
      issue(0, `cross-${groupId}`, groupId, 1, { kind: 'move', destinationMeters }),
    ),
    finalTick: 2_600,
  };
}

export function shiftingCrossingRun(layout: ShiftingCrossingLayout = 'shifting'): HeadlessRun {
  const scenario = createShiftingCrossingScenario(layout);
  const battleId = `${scenario.scenarioId}-exchange`;
  const issue = trainingCommander(battleId);
  return {
    schemaVersion: 1,
    battleId,
    scenario,
    commands: shiftingCrossingOrders(layout).map(({ groupId, destinationMeters }) =>
      issue(0, `cross-${groupId}`, groupId, 1, { kind: 'move', destinationMeters }),
    ),
    finalTick: 1_200,
  };
}

export function woodedGorgeRun(stage: 'defense' | GorgeApproach, seed?: number): HeadlessRun {
  const scenario = createWoodedGorgeScenario(stage === 'defense' ? 'defense' : 'survey', seed);
  const battleId = `${scenario.scenarioId}-${stage}`;
  const issue = trainingCommander(battleId);
  return {
    schemaVersion: 1,
    battleId,
    scenario,
    commands:
      stage === 'defense'
        ? [
            issue(40, 'defend-floor', GORGE_ROUTE_GROUP, 1, {
              kind: 'move',
              destinationMeters: GORGE_ROUTE_DESTINATIONS.floor,
            }),
            issue(1050, 'engage-gorge-wall', GORGE_ROUTE_GROUP, 1, { kind: 'engage' }),
          ]
        : [
            issue(0, `survey-${stage}`, GORGE_ROUTE_GROUP, 1, {
              kind: 'move',
              destinationMeters: GORGE_ROUTE_DESTINATIONS[stage],
            }),
          ],
    finalTick: stage === 'defense' ? scenario.skirmish!.timeLimitTicks : 1_800,
  };
}

export function mountedPassageRun(control: MountedPassageCase = 'south-first'): HeadlessRun {
  const scenario = createMountedPassageScenario(control);
  const battleId = `${scenario.scenarioId}-exchange`;
  const issue = trainingCommander(battleId);
  const riders =
    control === 'north-first' ? [...MOUNTED_PASSAGE_RIDERS].reverse() : MOUNTED_PASSAGE_RIDERS;
  const mounted = control !== 'on-foot';
  return {
    schemaVersion: 1,
    battleId,
    scenario,
    commands: [
      ...(mounted
        ? riders.map(({ groupId, riderId, horseId }) =>
            issue(0, `mount-${groupId}`, groupId, 1, {
              kind: 'mount',
              riderEntityId: riderId,
              horseEntityId: horseId,
            }),
          )
        : []),
      ...riders.map(({ groupId, destinationMeters }, index) =>
        issue(50 + index * 6, `cross-${groupId}`, groupId, 1, {
          kind: 'move',
          destinationMeters,
        }),
      ),
      ...(control === 'held'
        ? [
            issue(224, 'hold-mounted-lead', riders[0].groupId, 1, { kind: 'hold' }),
            issue(289, 'resume-mounted-lead', riders[0].groupId, 1, {
              kind: 'move',
              destinationMeters: riders[0].destinationMeters,
            }),
          ]
        : []),
    ],
    finalTick: 1_100,
  };
}

export function openingPassageRun(control: OpeningPassageCase = 'opening'): HeadlessRun {
  const scenario = createOpeningPassageScenario(control);
  const battleId = `${scenario.scenarioId}-exchange`;
  const issue = trainingCommander(battleId);
  const commands = OPENING_PASSAGE_ORDERS.map(({ groupId, destinationMeters, tick }) =>
    issue(tick, `cross-${groupId}`, groupId, 1, { kind: 'move', destinationMeters }),
  );
  if (control === 'held') {
    const lead = OPENING_PASSAGE_ORDERS[0];
    const waiter = OPENING_PASSAGE_ORDERS[2];
    commands.push(
      issue(130, 'hold-west-lead', lead.groupId, 1, { kind: 'hold' }),
      issue(155, 'hold-west-waiter', waiter.groupId, 1, { kind: 'hold' }),
      issue(220, 'resume-west-lead', lead.groupId, 1, {
        kind: 'move',
        destinationMeters: lead.destinationMeters,
      }),
      issue(550, 'resume-west-waiter', waiter.groupId, 1, {
        kind: 'move',
        destinationMeters: waiter.destinationMeters,
      }),
    );
  }
  return { schemaVersion: 1, battleId, scenario, commands, finalTick: 1_800 };
}

export function returnCrossingRun(routeAware = true, eastFirst = false): HeadlessRun {
  const scenario = createReturnCrossingScenario(routeAware);
  const battleId = `${scenario.scenarioId}-exchange`;
  const issue = trainingCommander(battleId);
  const orders = eastFirst ? [...RETURN_CROSSING_ORDERS].reverse() : RETURN_CROSSING_ORDERS;
  return {
    schemaVersion: 1,
    battleId,
    scenario,
    commands: orders.map(({ groupId, destinationMeters }, index) =>
      issue(index * 6, `return-${groupId}`, groupId, 1, { kind: 'move', destinationMeters }),
    ),
    finalTick: 3_600,
  };
}

export function shiftingTrafficRun(policy: ShiftingTrafficPolicy = 'tail'): HeadlessRun {
  const scenario = createShiftingTrafficScenario(policy);
  const battleId = `${scenario.scenarioId}-exchange`;
  const issue = trainingCommander(battleId);
  return {
    schemaVersion: 1,
    battleId,
    scenario,
    commands: shiftingTrafficOrders(policy).map(({ tick, groupId, destinationMeters }) =>
      issue(tick, `cross-${groupId}`, groupId, 1, { kind: 'move', destinationMeters }),
    ),
    finalTick: 2_400,
  };
}

export function winterMeadowRun(layout: WinterLayout): HeadlessRun {
  const scenario = createWinterScenario(layout);
  const battleId = `${scenario.scenarioId}-drill`;
  const issue = trainingCommander(battleId);
  return {
    schemaVersion: 1,
    battleId,
    scenario,
    commands: [
      issue(0, 'march-the-meadow', WINTER_MARCH_GROUP_ID, 1, {
        kind: 'move',
        destinationMeters: WINTER_MARCH_DESTINATION,
      }),
      issue(WINTER_SNOWFALL_TICK, 'shoot-across-the-meadow', WINTER_ARCHER_GROUP_ID, 1, {
        kind: 'shoot',
      }),
    ],
    finalTick: scenario.skirmish!.timeLimitTicks,
  };
}

export function raisedDeckRun(scenario = createRaisedDeckScenario()): HeadlessRun {
  const battleId = `${scenario.scenarioId}-drill`;
  const issue = trainingCommander(battleId);
  return {
    schemaVersion: 1,
    battleId,
    scenario,
    commands: [
      issue(0, 'stand-below-deck', RAISED_DECK_GROUND_WALKER_ID, 1, {
        kind: 'move',
        destinationMeters: RAISED_DECK_DESTINATION,
        destinationSurfaceId: RAISED_DECK_GROUND_ID,
      }),
      issue(0, 'climb-to-deck', RAISED_DECK_STAIR_WALKER_ID, 1, {
        kind: 'move',
        destinationMeters: RAISED_DECK_DESTINATION,
        destinationSurfaceId: RAISED_DECK_PLATFORM_ID,
      }),
    ],
    finalTick: 750,
  };
}

export function knightsTowerRun(
  variant: 'pair' | 'clear' | 'guarded-direct' | 'guarded-staged' | 'guarded-recovery' = 'pair',
): HeadlessRun {
  const direct = variant === 'guarded-direct';
  const staged = variant === 'guarded-staged';
  const recovery = variant === 'guarded-recovery';
  const scenario =
    variant === 'pair'
      ? createKnightsTowerScenario()
      : createKnightsTowerRankScenario(
          recovery ? 'recovery' : direct || staged ? 'guarded' : 'clear',
        );
  const battleId = `${scenario.scenarioId}-${recovery ? 'recovery' : direct ? 'direct' : 'round-trip'}`;
  const [courtyard, room, deck, returned] =
    variant !== 'pair' ? [182, 307, 4_511, 8_651] : [183, 308, 1_604, 2_873];
  const stagedAt = 4_540;
  const issue = trainingCommander(battleId);
  return {
    schemaVersion: 1,
    battleId,
    scenario,
    commands: [
      issue(0, 'enter-courtyard', KNIGHTS_TOWER_COMPANY_ID, 1, {
        kind: 'move',
        destinationMeters: KNIGHTS_TOWER_YARD_DESTINATION,
        destinationSurfaceId: RAISED_DECK_GROUND_ID,
      }),
      issue(courtyard, 'enter-tower-room', KNIGHTS_TOWER_COMPANY_ID, 1, {
        kind: 'move',
        destinationMeters: TOWER_INTERIOR_DESTINATION,
        destinationSurfaceId: RAISED_DECK_GROUND_ID,
      }),
      issue(room, 'climb-fighting-deck', KNIGHTS_TOWER_COMPANY_ID, 1, {
        kind: 'move',
        destinationMeters: TOWER_PLATFORM_DESTINATION,
        destinationSurfaceId: RAISED_DECK_PLATFORM_ID,
      }),
      ...(staged
        ? [
            issue(deck, 'stage-on-south-deck', KNIGHTS_TOWER_COMPANY_ID, 1, {
              kind: 'move',
              destinationMeters: KNIGHTS_TOWER_SOUTH_DECK_DESTINATION,
              destinationSurfaceId: RAISED_DECK_PLATFORM_ID,
            }),
          ]
        : []),
      issue(staged ? stagedAt : deck, 'return-to-courtyard', KNIGHTS_TOWER_COMPANY_ID, 1, {
        kind: 'move',
        destinationMeters: KNIGHTS_TOWER_YARD_DESTINATION,
        destinationSurfaceId: RAISED_DECK_GROUND_ID,
      }),
      ...(recovery
        ? [
            issue(4_792, 'recover-on-deck', KNIGHTS_TOWER_COMPANY_ID, 1, {
              kind: 'move',
              destinationMeters: KNIGHTS_TOWER_RECOVERY_DESTINATION,
              destinationSurfaceId: RAISED_DECK_PLATFORM_ID,
            }),
            issue(5_233, 'retry-courtyard', KNIGHTS_TOWER_COMPANY_ID, 1, {
              kind: 'move',
              destinationMeters: KNIGHTS_TOWER_YARD_DESTINATION,
              destinationSurfaceId: RAISED_DECK_GROUND_ID,
            }),
          ]
        : []),
    ],
    finalTick: recovery ? 9_394 : staged ? 8_593 : direct ? 9_511 : returned,
  };
}

export function raisedDeckGroupsRun(): HeadlessRun {
  const scenario = createRaisedDeckGroupsScenario();
  const battleId = `${scenario.scenarioId}-drill`;
  const issue = trainingCommander(battleId);
  return {
    schemaVersion: 1,
    battleId,
    scenario,
    commands: [
      issue(0, 'stand-below-deck', RAISED_DECK_GROUND_GROUP_ID, 1, {
        kind: 'move',
        destinationMeters: RAISED_DECK_DESTINATION,
        destinationSurfaceId: RAISED_DECK_GROUND_ID,
      }),
      issue(0, 'stand-on-deck', RAISED_DECK_PLATFORM_GROUP_ID, 1, {
        kind: 'move',
        destinationMeters: RAISED_DECK_DESTINATION,
        destinationSurfaceId: RAISED_DECK_PLATFORM_ID,
      }),
    ],
    finalTick: 120,
  };
}

export function raisedDeckStairGroupsRun(exchange = false): HeadlessRun {
  const scenario = createRaisedDeckStairGroupsScenario(exchange);
  const battleId = `${scenario.scenarioId}-drill`;
  const issue = trainingCommander(battleId);
  return {
    schemaVersion: 1,
    battleId,
    scenario,
    commands: [
      issue(0, 'file-upstairs', RAISED_DECK_GROUND_GROUP_ID, 1, {
        kind: 'move',
        destinationMeters: STAIR_GROUP_DECK_DESTINATION,
        destinationSurfaceId: RAISED_DECK_PLATFORM_ID,
      }),
      ...(exchange
        ? [
            issue(0, 'file-downstairs', RAISED_DECK_PLATFORM_GROUP_ID, 1, {
              kind: 'move',
              destinationMeters: STAIR_GROUP_GROUND_DESTINATION,
              destinationSurfaceId: RAISED_DECK_GROUND_ID,
            }),
          ]
        : []),
    ],
    finalTick: exchange ? 3400 : 2100,
  };
}

export function clearanceTrialRun(layout: ClearanceTrialLayout): HeadlessRun {
  const scenario = createClearanceTrialScenario(layout);
  const battleId = `${scenario.scenarioId}-drill`;
  const issue = trainingCommander(battleId);
  return {
    schemaVersion: 1,
    battleId,
    scenario,
    commands: CLEARANCE_STATIONS.map(({ kind, groupId }) =>
      issue(0, `engage-${kind}`, groupId, 1, { kind: 'engage' }),
    ),
    finalTick: scenario.skirmish!.timeLimitTicks,
  };
}

export function reorientationRun(): HeadlessRun {
  const scenario = createReorientationScenario();
  const battleId = `${scenario.scenarioId}-drill`;
  const issue = trainingCommander(battleId);
  return {
    schemaVersion: 1,
    battleId,
    scenario,
    commands: REORIENTATION_STATIONS.map(({ groupId, facingRadians }) =>
      issue(0, `turn-${groupId}`, groupId, 1, { kind: 'reorient', facingRadians }),
    ),
    finalTick: 150,
  };
}

export function formationContactRun(
  layout: FormationContactLayout,
  footwork = true,
  interrupt = false,
): HeadlessRun {
  const scenario = createFormationContactScenario(layout, footwork);
  const battleId = `${scenario.scenarioId}-${interrupt ? 'interrupted' : 'drill'}`;
  const issue = trainingCommander(battleId);
  const commands = [issue(0, 'engage-the-line', FORMATION_CONTACT_GROUP_ID, 1, { kind: 'engage' })];
  if (interrupt) {
    commands.push(issue(20, 'hold-the-line', FORMATION_CONTACT_GROUP_ID, 1, { kind: 'hold' }));
  }
  return {
    schemaVersion: 1,
    battleId,
    scenario,
    commands,
    finalTick: layout === 'dense' ? 360 : layout.startsWith('relief') ? 240 : 900,
  };
}

export function engagementStanceRun(
  stance: (typeof ENGAGEMENT_STANCES)[number],
  layout: EngagementStanceLayout,
): HeadlessRun {
  const scenario = createEngagementStanceScenario(stance, layout);
  return {
    schemaVersion: 1,
    battleId: `${scenario.scenarioId}-drill`,
    scenario,
    finalTick: 210,
  };
}

export function infantryChargeRun(layout: InfantryChargeLayout): HeadlessRun {
  const scenario = createInfantryChargeScenario(layout);
  const battleId = `${scenario.scenarioId}-drill`;
  const issue = trainingCommander(battleId);
  const walk = layout === 'walk-in';
  const commands = [
    issue(0, 'approach', INFANTRY_CHARGE_GROUP_ID, 1, {
      kind: 'move',
      destinationMeters: INFANTRY_CHARGE_DESTINATION,
      ...(walk ? {} : { style: 'charge' }),
    }),
  ];
  if (walk)
    commands.push(issue(105, 'walk-contact', INFANTRY_CHARGE_GROUP_ID, 1, { kind: 'engage' }));
  if (layout === 'interrupted')
    commands.push(issue(44, 'interrupt-approach', INFANTRY_CHARGE_GROUP_ID, 1, { kind: 'hold' }));
  return { schemaVersion: 1, battleId, scenario, commands, finalTick: 180 };
}

export function weaponLossRun(layout: WeaponLossLayout): HeadlessRun {
  const scenario = createWeaponLossScenario(layout);
  const battleId = `${scenario.scenarioId}-drill`;
  const issue = trainingCommander(battleId);
  return {
    schemaVersion: 1,
    battleId,
    scenario,
    commands:
      layout === 'grip'
        ? []
        : [
            issue(0, 'release-weapon', ENGAGEMENT_DEFENDER_GROUP_ID, 1, {
              kind: 'drop-weapon',
              entityId: ENGAGEMENT_DEFENDER_ID,
            }),
          ],
    finalTick: 150,
  };
}

export function woundTimingRun(timing: WoundTiming): HeadlessRun {
  const scenario = createWoundTimingScenario(timing);
  return {
    schemaVersion: 1,
    battleId: `${scenario.scenarioId}-drill`,
    scenario,
    finalTick: 60,
  };
}

export function shieldGripRun(mode: ShieldGripMode): HeadlessRun {
  const scenario = createShieldGripScenario(mode);
  return {
    schemaVersion: 1,
    battleId: `${scenario.scenarioId}-drill`,
    scenario,
    finalTick: 12,
  };
}

export function criticalImpactRun(mode: CriticalImpactMode): HeadlessRun {
  const scenario = createCriticalImpactScenario(mode);
  return {
    schemaVersion: 1,
    battleId: `${scenario.scenarioId}-drill`,
    scenario,
    finalTick: 14,
  };
}

export function woundResponseRun(mode: WoundResponseMode, expire = false): HeadlessRun {
  const scenario = createWoundResponseScenario(mode);
  const battleId = `${scenario.scenarioId}-drill`;
  const [openingTick, nextAttackTick] = WOUND_RESPONSE_CHECKPOINTS;
  return {
    schemaVersion: 1,
    battleId,
    scenario,
    ...(expire
      ? {
          commands: [
            {
              receivedTick: openingTick,
              boundFactionId: 'hill',
              command: {
                schemaVersion: 1 as const,
                battleId,
                commandId: 'hold-after-first-impact',
                issuerFactionId: 'hill',
                groupId: WOUND_RESPONSE_ATTACKER_GROUP_ID,
                groupRevision: 1,
                order: { kind: 'hold' as const },
              },
            },
          ],
        }
      : {}),
    finalTick: expire ? openingTick + WOUND_RESPONSE_DURATION_TICKS : nextAttackTick,
  };
}

export function arrowWoundResponseRun(mode: ArrowWoundResponseMode): HeadlessRun {
  const scenario = createArrowWoundResponseScenario(mode);
  const battleId = `${scenario.scenarioId}-drill`;
  const issue = trainingCommander(battleId);
  const [impactTick, , , finalTick] = ARROW_WOUND_RESPONSE_CHECKPOINTS;
  return {
    schemaVersion: 1,
    battleId,
    scenario,
    commands: [
      issue(impactTick, 'engage-after-arrow', ENGAGEMENT_DEFENDER_GROUP_ID, 1, { kind: 'engage' }),
    ],
    finalTick,
  };
}

export function combinedWoundRun(mode: 'wounds' | 'control' = 'wounds'): HeadlessRun {
  const scenario =
    mode === 'wounds' ? createCombinedWoundScenario() : createCombinedEngagementModeScenario();
  const battleId = `combined-wounds-${mode}`;
  const issue = trainingCommander(battleId);
  return {
    schemaVersion: 1,
    battleId,
    scenario,
    commands: [
      issue(0, 'mount', COMBINED_REED_RIDER_GROUP_ID, 1, {
        kind: 'mount',
        riderEntityId: COMBINED_REED_RIDER_ID,
        horseEntityId: COMBINED_REED_MOUNT_ID,
      }),
      issue(0, 'move', 'reed-line-1', 1, {
        kind: 'move',
        destinationMeters: { x: 5, z: -6 },
      }),
      issue(0, 'shoot', 'reed-bow-1', 1, { kind: 'shoot' }),
    ],
    finalTick: scenario.skirmish!.timeLimitTicks,
  };
}

export function weaponPickupRun(layout: WeaponPickupLayout): HeadlessRun {
  const scenario = createWeaponPickupScenario(layout);
  const battleId = `${scenario.scenarioId}-drill`;
  const issue = trainingCommander(battleId);
  const friendly = layout === 'friendly';
  const groupId = friendly ? ENGAGEMENT_DEFENDER_GROUP_ID : PICKUP_ENEMY_GROUP_ID;
  const entityId = friendly ? ENGAGEMENT_DEFENDER_ID : ENGAGEMENT_ATTACKER_ID;
  const release = issue(0, 'release-weapon', groupId, 1, { kind: 'drop-weapon', entityId });
  if (!friendly) {
    release.boundFactionId = 'hill';
    release.command.issuerFactionId = 'hill';
  }
  const weaponId = friendly ? 'battlefield-weapon-3' : 'battlefield-weapon-1';
  const reserveClaims = friendly || layout === 'contested';
  return {
    schemaVersion: 1,
    battleId,
    scenario,
    commands: [
      release,
      ...(!friendly
        ? [
            issue(1, 'recover-by-defender', ENGAGEMENT_DEFENDER_GROUP_ID, 1, {
              kind: 'pick-up-weapon',
              entityId: ENGAGEMENT_DEFENDER_ID,
              weaponId,
            }),
          ]
        : []),
      ...(reserveClaims
        ? [
            issue(1, 'recover-by-reserve', PICKUP_RESERVE_GROUP_ID, 1, {
              kind: 'pick-up-weapon',
              entityId: PICKUP_RESERVE_ID,
              weaponId,
            }),
          ]
        : []),
    ],
    finalTick: 150,
  };
}

export function shieldPickupRun(layout: ShieldPickupLayout): HeadlessRun {
  const scenario = createShieldPickupScenario(layout);
  const battleId = `${scenario.scenarioId}-drill`;
  const issue = trainingCommander(battleId);
  return {
    schemaVersion: 1,
    battleId,
    scenario,
    commands: [
      issue(SHIELD_PICKUP_OPENING_TICK, 'recover-shield', SHIELD_PICKUP_RESERVE_GROUP_ID, 1, {
        kind: 'pick-up-shield',
        entityId: SHIELD_PICKUP_RESERVE_ID,
        shieldId: 'battlefield-shield-3',
      }),
    ],
    finalTick: SHIELD_PICKUP_FINISH_TICK + 1,
  };
}

export function sidearmRun(loadout: SidearmLoadout): HeadlessRun {
  const scenario = createSidearmScenario(loadout);
  const battleId = `${scenario.scenarioId}-drill`;
  const issue = trainingCommander(battleId);
  return {
    schemaVersion: 1,
    battleId,
    scenario,
    commands: [
      issue(0, 'shoot-last-arrow', SIDEARM_ARCHER_GROUP_ID, 1, { kind: 'shoot' }),
      issue(170, 'approach-outer-mark', SIDEARM_ARCHER_GROUP_ID, 1, {
        kind: 'move',
        destinationMeters: SIDEARM_OUTER_POSITION,
      }),
      issue(300, 'engage-outer-mark', SIDEARM_ARCHER_GROUP_ID, 1, { kind: 'engage' }),
      issue(350, 'approach-inner-mark', SIDEARM_ARCHER_GROUP_ID, 1, {
        kind: 'move',
        destinationMeters: SIDEARM_INNER_POSITION,
      }),
      issue(390, 'engage-inner-mark', SIDEARM_ARCHER_GROUP_ID, 1, { kind: 'engage' }),
    ],
    finalTick: 450,
  };
}

export function volleyYardRun(layout: VolleyYardLayout = 'equal'): HeadlessRun {
  const scenario = createVolleyYardScenario(layout);
  const battleId = `${scenario.scenarioId}-drill`;
  const issue = trainingCommander(battleId);
  const commands =
    layout === 'cpu'
      ? []
      : [issue(0, 'shoot-volley', VOLLEY_ARCHER_GROUP_ID, 1, { kind: 'shoot' })];
  if (layout === 'loss') {
    const move = issue(61, 'move-behind-screen', VOLLEY_CENTER_GROUP_ID, 1, {
      kind: 'move',
      destinationMeters: VOLLEY_LOSS_DESTINATION,
    });
    commands.push({
      ...move,
      boundFactionId: 'hill',
      command: { ...move.command, issuerFactionId: 'hill' },
    });
  }
  return { schemaVersion: 1, battleId, scenario, commands, finalTick: 210 };
}

export function localGuardRun(layout: LocalGuardLayout): HeadlessRun {
  const scenario = createLocalGuardScenario(layout);
  return { schemaVersion: 1, battleId: `${scenario.scenarioId}-drill`, scenario, finalTick: 90 };
}

export function evasiveFootworkRun(
  layout: EvasionLayout,
  loadout: EvasionLoadout,
  baselineHold = false,
): HeadlessRun {
  const scenario = createEvasiveFootworkScenario(layout, loadout, baselineHold);
  return { schemaVersion: 1, battleId: `${scenario.scenarioId}-drill`, scenario, finalTick: 18 };
}

export function mountedChargeRun(
  layout: MountedChargeLayout,
  load: MountedChargeLoad,
): HeadlessRun {
  const scenario = createMountedChargeScenario(layout, load);
  const battleId = `${scenario.scenarioId}-drill`;
  const issue = trainingCommander(battleId);
  return {
    schemaVersion: 1,
    battleId,
    scenario,
    finalTick: 240,
    commands: [
      issue(0, 'mount-horse', MOUNTED_GROUP_ID, 1, {
        kind: 'mount',
        riderEntityId: MOUNTED_RIDER_ID,
        horseEntityId: MOUNTED_HORSE_ID,
      }),
      issue(30, 'charge-lane', MOUNTED_GROUP_ID, 1, {
        kind: 'move',
        destinationMeters: mountedChargeDestination(layout),
        style: 'charge',
      }),
    ],
  };
}

export function meleeCadenceRun(
  variant: MeleeCadenceVariant,
  files: 8 | 100 = 8,
  observeResolvedStrike = false,
): HeadlessRun {
  const scenario = createMeleeCadenceScenario(variant, files, observeResolvedStrike);
  return { schemaVersion: 1, battleId: `${scenario.scenarioId}-drill`, scenario, finalTick: 150 };
}

export function ridgeFenceRun(line: RidgeFenceLinePreset = 'intact'): HeadlessRun {
  const scenario = createRidgeFenceScenario(line);
  const battleId = `ridge-fence-${line}-battle`;
  const issue = trainingCommander(battleId);
  return {
    schemaVersion: 1,
    battleId,
    scenario,
    finalTick: scenario.skirmish!.timeLimitTicks,
    commands: [
      issue(0, 'hold-the-ridge', 'reed-wall', 1, { kind: 'engage' }),
      issue(0, 'shoot-from-cover', 'reed-reserve', 1, { kind: 'shoot' }),
    ],
  };
}

export function flankingOrders(approach: FlankingApproach) {
  return [
    {
      tick: 0,
      commandId: 'take-opening-approach',
      order: { kind: 'move', destinationMeters: FLANKING_WAYPOINTS[approach] },
    },
    {
      tick: 420,
      commandId: 'advance-to-contact-point',
      order: { kind: 'move', destinationMeters: FLANKING_CONTACT_POINT },
    },
  ] satisfies { tick: number; commandId: string; order: CommandOrder }[];
}

export function runFlankingTrial(
  approach: FlankingApproach,
  observeTick?: (reed: FactionObservation, hill: FactionObservation) => void,
): ReplayTrace {
  const scenario = createFlankingScenario(approach);
  const { timeLimitTicks } = scenario.skirmish!;
  const battleId = `flanking-trial-${approach}-battle`;
  const issue = trainingCommander(battleId);
  const pending = flankingOrders(approach);
  const approachOrder = pending[1];
  const wallMembers = new Set(
    scenario.groups.find(({ groupId }) => groupId === 'reed-wall')!.memberIds,
  );
  const battle = new BattleSession(battleId, scenario, createRapierSpatialQueries);
  let contactPhase: 'approach' | 'reforming' | 'engaged' = 'approach';
  try {
    while (battle.tick <= timeLimitTicks) {
      const { tick } = battle;
      const next = pending[0]?.tick === tick ? pending.shift() : undefined;
      const trackingContact = contactPhase !== 'engaged' && tick > approachOrder.tick;
      const reed = observeTick || next || trackingContact ? battle.observe('reed') : undefined;
      if (observeTick) observeTick(reed!, battle.observe('hill'));
      if (battle.battleFinished) return battle.exportTrace();
      const group = reed?.ownGroups.find(({ groupId }) => groupId === 'reed-wall');
      if (next && group) {
        const { command } = issue(tick, next.commandId, group.groupId, group.revision, next.order);
        battle.submit('reed', command);
      } else if (trackingContact && group) {
        const reachedContact =
          group.movement?.status === 'arrived' &&
          group.movement.commandId === approachOrder.commandId;
        const intercepted = reed?.meleeEvents?.some(
          ({ result, tick: strikeTick, targetId }) =>
            strikeTick > approachOrder.tick && result !== 'obstructed' && wallMembers.has(targetId),
        );
        if (
          contactPhase === 'reforming' &&
          group.movement?.status === 'arrived' &&
          group.movement.commandId === 'restore-line-facing'
        ) {
          const { command } = issue(tick, 'engage-on-contact', group.groupId, group.revision, {
            kind: 'engage',
          });
          if (battle.submit('reed', command).status === 'accepted') contactPhase = 'engaged';
        } else if (
          contactPhase === 'approach' &&
          group.formation &&
          (reachedContact || intercepted)
        ) {
          const { command } = issue(tick, 'restore-line-facing', group.groupId, group.revision, {
            kind: 'form',
            formation: {
              ...group.formation,
              filesPerRank: Math.min(group.formation.filesPerRank, group.memberIds.length),
            },
          });
          if (battle.submit('reed', command).status === 'accepted') contactPhase = 'reforming';
        }
      }
      battle.advanceTicks(1);
    }
    throw new Error(`${battleId} did not resolve within its time limit.`);
  } finally {
    battle.dispose();
  }
}

export function runCoverRouteTrial(
  scenario: Scenario,
  observeTick?: (hill: FactionObservation, reed: FactionObservation) => void,
): ReplayTrace {
  const timeLimit = scenario.skirmish?.timeLimitTicks;
  if (timeLimit === undefined) throw new Error('Cover route trials require a skirmish time limit.');
  const battle = new BattleSession(scenario.scenarioId, scenario, createRapierSpatialQueries);
  try {
    while (battle.tick <= timeLimit) {
      observeTick?.(battle.observe('hill'), battle.observe('reed'));
      if (battle.battleFinished) return battle.exportTrace();
      battle.advanceTicks(1);
    }
    throw new Error(`${scenario.scenarioId} did not resolve within its time limit.`);
  } finally {
    battle.dispose();
  }
}

function regroupExampleRun(): HeadlessRun {
  const battleId = 'regroup-battle';
  const detachmentId = 'detachment-0-scouts';
  const issue = trainingCommander(battleId);
  return {
    schemaVersion: 1,
    battleId,
    scenario: {
      ...createChokepointScenario(),
      scenarioId: 'regroup-12v12',
      rulesetId: DYNAMIC_GROUPS_RULESET_ID,
    },
    commands: [
      issue(0, 'advance-line', 'reed-line', 1, {
        kind: 'move',
        destinationMeters: { x: -7, z: -6 },
      }),
      issue(0, 'detach-scouts', 'reed-reserve', 1, {
        kind: 'split',
        memberIds: ['reed-9', 'reed-10'],
        newGroupId: detachmentId,
      }),
      issue(1, 'scouts-advance', detachmentId, 1, {
        kind: 'move',
        destinationMeters: { x: -7, z: 20 },
      }),
      issue(120, 'merge-scouts', 'reed-reserve', 2, {
        kind: 'merge',
        sourceGroupId: detachmentId,
        sourceGroupRevision: 1,
      }),
      issue(120, 'stale-scout-order', detachmentId, 1, {
        kind: 'move',
        destinationMeters: { x: -7, z: 24 },
      }),
    ],
    finalTick: 3_000,
  };
}

function formationExampleRun(): HeadlessRun {
  const battleId = 'formation-battle';
  const issue = trainingCommander(battleId);
  return {
    schemaVersion: 1,
    battleId,
    scenario: {
      ...createChokepointScenario(),
      scenarioId: 'formation-12v12',
      rulesetId: FORMATION_ORDERS_RULESET_ID,
    },
    commands: [
      issue(0, 'form-column', 'reed-line', 1, {
        kind: 'form',
        formation: { filesPerRank: 1, facingRadians: Math.PI },
      }),
      issue(180, 'advance-column', 'reed-line', 1, {
        kind: 'move',
        destinationMeters: { x: -7, z: -9 },
      }),
      issue(520, 'form-line', 'reed-line', 1, {
        kind: 'form',
        formation: { filesPerRank: 8, facingRadians: Math.PI },
      }),
      issue(720, 'face-east', 'reed-line', 1, {
        kind: 'form',
        formation: { filesPerRank: 8, facingRadians: Math.PI / 2 },
      }),
      issue(920, 'form-three-files', 'reed-line', 1, {
        kind: 'form',
        formation: { filesPerRank: 3, facingRadians: Math.PI / 4 },
      }),
    ],
    finalTick: 1_400,
  };
}

function trafficExampleRun(): HeadlessRun {
  const scenario = createTrafficScenario();
  const battleId = 'traffic-battle';
  return {
    schemaVersion: 1,
    battleId,
    scenario,
    commands: [
      { groupId: 'reed-line', z: -9 },
      { groupId: 'reed-reserve', z: 8 },
    ].map(({ groupId, z }) => ({
      receivedTick: 0,
      boundFactionId: 'reed',
      command: {
        schemaVersion: 1,
        battleId,
        commandId: `exchange-${groupId}`,
        issuerFactionId: 'reed',
        groupId,
        groupRevision: 1,
        order: { kind: 'move', destinationMeters: { x: -7, z } },
      },
    })),
    finalTick: 1600,
  };
}

function conditionExampleRun(): HeadlessRun {
  const scenario = createConditionScenario();
  const battleId = 'condition-battle';
  return {
    schemaVersion: 1,
    battleId,
    scenario,
    commands: [
      {
        receivedTick: 0,
        groupId: 'reed-line',
        commandId: 'advance-line',
        order: { kind: 'move', destinationMeters: { x: -7, z: -14 } } as const,
      },
      {
        receivedTick: 0,
        groupId: 'reed-reserve',
        commandId: 'advance-reserve',
        order: { kind: 'move', destinationMeters: { x: -5, z: 20 } } as const,
      },
      {
        receivedTick: 250,
        groupId: 'reed-reserve',
        commandId: 'rest-reserve',
        order: { kind: 'hold' } as const,
      },
    ].map(({ receivedTick, groupId, commandId, order }) => ({
      receivedTick,
      boundFactionId: 'reed',
      command: {
        schemaVersion: 1,
        battleId,
        commandId,
        issuerFactionId: 'reed',
        groupId,
        groupRevision: 1,
        order,
      },
    })),
    finalTick: 500,
  };
}

async function main(): Promise<void> {
  if (process.argv[2] === '--sandbox-settings') {
    const path = process.argv[3];
    const settings = path === undefined ? await readStdin() : await readFile(path, 'utf8');
    const scenario = createSandboxScenario(JSON.parse(settings));
    await initializeRapier();
    const run: HeadlessRun = {
      schemaVersion: 1,
      battleId: `${scenario.scenarioId}-battle`,
      scenario,
      finalTick: scenario.skirmish!.timeLimitTicks,
    };
    process.stdout.write(`${JSON.stringify(runHeadless(run, createRapierSpatialQueries))}\n`);
    return;
  }
  if (process.argv[2] === '--fire-lighting') {
    const requested = process.argv[3] ?? 'day';
    const preset = FIRE_LIGHTING_PRESETS.find((value) => value === requested);
    if (!preset)
      throw new Error(`Unknown ambient light. Choose ${FIRE_LIGHTING_PRESETS.join(', ')}.`);
    await initializeRapier();
    const scenario = createFireLightingScenario(preset);
    const run: HeadlessRun = {
      schemaVersion: 1,
      battleId: `${scenario.scenarioId}-battle`,
      scenario,
      finalTick: 180,
    };
    process.stdout.write(`${JSON.stringify(runHeadless(run, createRapierSpatialQueries))}\n`);
    return;
  }
  if (process.argv[2] === '--structures' || process.argv[2] === '--structures-wet') {
    await initializeRapier();
    const preset = process.argv[2] === '--structures-wet' ? 'wet' : 'dry';
    const battleId = `structures-${preset}-battle`;
    const orders = [
      { groupId: 'reed-crossing', order: { kind: 'move', destinationMeters: { x: -0.5, z: -9 } } },
      { groupId: 'reed-cover', order: { kind: 'shoot' } },
    ] as const;
    const run: HeadlessRun = {
      schemaVersion: 1,
      battleId,
      scenario: createStructureScenario(preset),
      commands: orders.map(({ groupId, order }) => ({
        receivedTick: 0,
        boundFactionId: 'reed',
        command: {
          schemaVersion: 1,
          battleId,
          commandId: `orders-${groupId}`,
          issuerFactionId: 'reed',
          groupId,
          groupRevision: 1,
          order,
        },
      })),
      finalTick: 3_650,
    };
    process.stdout.write(`${JSON.stringify(runHeadless(run, createRapierSpatialQueries))}\n`);
    return;
  }
  if (
    process.argv[2] === '--fire' ||
    process.argv[2] === '--fire-wet' ||
    process.argv[2] === '--fire-night'
  ) {
    await initializeRapier();
    const preset =
      process.argv[2] === '--fire-wet'
        ? 'wet'
        : process.argv[2] === '--fire-night'
          ? 'night'
          : 'dry';
    const run: HeadlessRun = {
      schemaVersion: 1,
      battleId: `fire-${preset}-battle`,
      scenario: createFireScenario(preset),
      finalTick: 1_100,
      commands: [],
    };
    process.stdout.write(`${JSON.stringify(runHeadless(run, createRapierSpatialQueries))}\n`);
    return;
  }
  if (process.argv[2] === '--weather' || process.argv[2] === '--weather-ford') {
    await initializeRapier();
    const ford = process.argv[2] === '--weather-ford';
    const battleId = ford ? 'weather-ford-battle' : 'weather-meadow-battle';
    const scenario = ford ? createWeatherFordScenario() : createWeatherScenario();
    const issue = trainingCommander(battleId);
    const run: HeadlessRun = {
      schemaVersion: 1,
      battleId,
      scenario,
      finalTick: ford ? scenario.skirmish!.timeLimitTicks : 1_100,
      commands: ford
        ? [
            issue(0, 'wall-to-wet-ford', 'reed-wall', 1, {
              kind: 'move',
              destinationMeters: { x: -8, z: -11 },
            }),
            issue(0, 'cover-wet-ford', 'reed-reserve', 1, { kind: 'shoot' }),
            issue(640, 'engage-wet-bank', 'reed-wall', 1, { kind: 'engage' }),
          ]
        : [issue(0, 'shoot-through-front', 'reed-archers', 1, { kind: 'shoot' })],
    };
    process.stdout.write(`${JSON.stringify(runHeadless(run, createRapierSpatialQueries))}\n`);
    return;
  }
  if (process.argv[2] === '--terrain-traffic') {
    await initializeRapier();
    const battleId = 'stone-gates-battle';
    const issue = trainingCommander(battleId);
    const run: HeadlessRun = {
      schemaVersion: 1,
      battleId,
      scenario: createTerrainTrafficScenario(),
      finalTick: 3_120,
      commands: terrainTrafficOrders().map(({ groupId, destinationMeters }, index) =>
        issue(0, `cross-stone-gates-${index}`, groupId, 1, { kind: 'move', destinationMeters }),
      ),
    };
    process.stdout.write(`${JSON.stringify(runHeadless(run, createRapierSpatialQueries))}\n`);
    return;
  }
  if (process.argv[2] === '--ridge-fence') {
    const requested = process.argv[3] ?? 'intact';
    const line = RIDGE_FENCE_LINE_PRESETS.find((preset) => preset === requested);
    if (!line)
      throw new Error(
        `Unknown Ridge and Fence line. Choose ${RIDGE_FENCE_LINE_PRESETS.join(', ')}.`,
      );
    await initializeRapier();
    process.stdout.write(
      `${JSON.stringify(runHeadless(ridgeFenceRun(line), createRapierSpatialQueries))}\n`,
    );
    return;
  }
  if (process.argv[2] === '--flanking-trial') {
    const requested = process.argv[3] ?? 'open';
    const approach = FLANKING_APPROACHES.find((preset) => preset === requested);
    if (!approach)
      throw new Error(`Unknown flanking approach. Choose ${FLANKING_APPROACHES.join(', ')}.`);
    await initializeRapier();
    process.stdout.write(`${JSON.stringify(runFlankingTrial(approach))}\n`);
    return;
  }
  if (process.argv[2] === '--cover-route') {
    const requested = process.argv[3] ?? 'visible';
    const archers = COVER_ROUTE_ARCHER_STATES.find((state) => state === requested);
    if (!archers)
      throw new Error(`Unknown archer state. Choose ${COVER_ROUTE_ARCHER_STATES.join(', ')}.`);
    const args = process.argv.slice(4);
    const seedArgument = args.find((argument) => argument !== '--baseline');
    const seed = seedArgument === undefined ? undefined : Number(seedArgument);
    const scenario = createCoverRouteScenario(archers, seed);
    if (args.includes('--baseline')) scenario.rulesetId = WEATHER_V2_RULESET_ID;
    await initializeRapier();
    process.stdout.write(`${JSON.stringify(runCoverRouteTrial(scenario))}\n`);
    return;
  }
  if (process.argv[2] === '--cliff-hamlet' || process.argv[2] === '--cliff-hamlet-skirmish') {
    await initializeRapier();
    const mode = process.argv[2] === '--cliff-hamlet' ? 'ascent' : 'skirmish';
    process.stdout.write(
      `${JSON.stringify(runHeadless(cliffHamletRun(mode), createRapierSpatialQueries))}\n`,
    );
    return;
  }
  if (process.argv[2] === '--cliff-hamlet-hillside') {
    const approach = process.argv[3] ?? 'switchback';
    if (approach !== 'switchback' && approach !== 'screened')
      throw new Error('Choose the switchback or screened route to Cliff Hamlet Hillside.');
    await initializeRapier();
    process.stdout.write(
      `${JSON.stringify(runHeadless(cliffHamletHillsideRun(approach), createRapierSpatialQueries))}\n`,
    );
    return;
  }
  if (process.argv[2] === '--hamlet-yard') {
    const approach = process.argv[3] ?? 'open';
    if (approach !== 'open' && approach !== 'yard')
      throw new Error('Choose the open or yard approach to Hamlet Yard.');
    await initializeRapier();
    process.stdout.write(
      `${JSON.stringify(runHeadless(hamletYardRun(approach), createRapierSpatialQueries))}\n`,
    );
    return;
  }
  if (process.argv[2] === '--crossroads-inn') {
    const approach = process.argv[3] ?? 'road';
    if (approach !== 'road' && approach !== 'yard')
      throw new Error('Choose the road or yard approach to Crossroads Inn.');
    await initializeRapier();
    process.stdout.write(
      `${JSON.stringify(runHeadless(crossroadsInnRun(approach), createRapierSpatialQueries))}\n`,
    );
    return;
  }
  if (process.argv[2] === '--bridge-and-ford') {
    const crossing = process.argv[3];
    if (crossing !== 'causeway' && crossing !== 'ford')
      throw new Error('Choose the causeway or ford crossing.');
    await initializeRapier();
    process.stdout.write(
      `${JSON.stringify(runHeadless(bridgeFordRun(crossing), createRapierSpatialQueries))}\n`,
    );
    return;
  }
  if (process.argv[2] === '--raised-bridge-company') {
    await initializeRapier();
    process.stdout.write(
      `${JSON.stringify(runHeadless(raisedBridgeCompanyRun(), createRapierSpatialQueries))}\n`,
    );
    return;
  }
  if (process.argv[2] === '--raised-bridge') {
    const crossing = process.argv[3];
    if (crossing !== 'bridge' && crossing !== 'ford') throw new Error('Choose the bridge or ford.');
    await initializeRapier();
    process.stdout.write(
      `${JSON.stringify(runHeadless(raisedBridgeRun(crossing), createRapierSpatialQueries))}\n`,
    );
    return;
  }
  if (process.argv[2] === '--marsh-basin' || process.argv[2] === '--marsh-basin-rank') {
    const crossing = process.argv[3];
    if (crossing !== 'firm' && crossing !== 'mud') throw new Error('Choose the firm or mud route.');
    await initializeRapier();
    const trace = runHeadless(
      marshBasinRun(crossing, process.argv[2] === '--marsh-basin-rank'),
      createRapierSpatialQueries,
    );
    process.stdout.write(`${JSON.stringify(trace)}\n`);
    return;
  }
  if (process.argv[2] === '--inhabited-village') {
    const approach = process.argv[3];
    if (approach !== 'south' && approach !== 'west')
      throw new Error('Choose the south or west route.');
    await initializeRapier();
    process.stdout.write(
      `${JSON.stringify(runHeadless(inhabitedVillageRun(approach), createRapierSpatialQueries))}\n`,
    );
    return;
  }
  if (process.argv[2] === '--old-cemetery') {
    const approach = process.argv[3];
    if (approach !== 'chapel' && approach !== 'graves')
      throw new Error('Choose the chapel or graves route.');
    await initializeRapier();
    process.stdout.write(
      `${JSON.stringify(runHeadless(oldCemeteryRun(approach), createRapierSpatialQueries))}\n`,
    );
    return;
  }
  if (process.argv[2] === '--abandoned-village') {
    const approach = process.argv[3];
    if (approach !== 'lane' && approach !== 'yard')
      throw new Error('Choose the lane or yard route.');
    await initializeRapier();
    process.stdout.write(
      `${JSON.stringify(runHeadless(abandonedVillageRun(approach), createRapierSpatialQueries))}\n`,
    );
    return;
  }
  if (process.argv[2] === '--frankish-estate' || process.argv[2] === '--frankish-archers') {
    const seed = process.argv[4] === undefined ? undefined : Number(process.argv[4]);
    if (seed !== undefined && (!Number.isInteger(seed) || seed < 0 || seed > 0xffff_ffff))
      throw new Error('Choose an integer seed from 0 to 4,294,967,295.');
    let run: HeadlessRun;
    if (process.argv[2] === '--frankish-archers') {
      const doctrine = process.argv[3] ?? 'bow-support';
      if (doctrine !== 'shared' && doctrine !== 'bow-support')
        throw new Error('Choose the shared or bow-support CPU doctrine.');
      run = frankishArchersRun(doctrine, seed);
    } else {
      const mode = process.argv[3] ?? 'opening';
      if (mode !== 'opening' && mode !== 'skirmish')
        throw new Error('Choose a Frankish Estate opening or skirmish.');
      run = frankishEstateRun(mode, seed);
    }
    await initializeRapier();
    process.stdout.write(`${JSON.stringify(runHeadless(run, createRapierSpatialQueries))}\n`);
    return;
  }
  if (process.argv[2] === '--free-animals' || process.argv[2] === '--free-animals-hazard') {
    await initializeRapier();
    const drill = process.argv[2] === '--free-animals-hazard' ? 'hazard' : 'yard';
    const scenario = createFreeAnimalScenario(drill);
    process.stdout.write(
      `${JSON.stringify(
        runHeadless(
          {
            schemaVersion: 1,
            battleId: `free-animals-${drill}-battle`,
            scenario,
            finalTick: 900,
          },
          createRapierSpatialQueries,
        ),
      )}\n`,
    );
    return;
  }
  if (process.argv[2] === '--dromedary') {
    const requested = process.argv[3] ?? 'narrow';
    const layout = DROMEDARY_LAYOUTS.find((value) => value === requested);
    if (!layout) throw new Error(`Unknown yard layout. Choose ${DROMEDARY_LAYOUTS.join(', ')}.`);
    await initializeRapier();
    const scenario = createDromedaryScenario(layout);
    process.stdout.write(
      `${JSON.stringify(
        runHeadless(
          {
            schemaVersion: 1,
            battleId: `${scenario.scenarioId}-battle`,
            scenario,
            finalTick: 1_300,
          },
          createRapierSpatialQueries,
        ),
      )}\n`,
    );
    return;
  }
  if (process.argv[2] === '--water-delivery') {
    const requested = process.argv[3] ?? 'narrow';
    const layout = PACK_DELIVERY_LAYOUTS.find((value) => value === requested);
    if (!layout)
      throw new Error(`Unknown water delivery layout. Choose ${PACK_DELIVERY_LAYOUTS.join(', ')}.`);
    await initializeRapier();
    process.stdout.write(
      `${JSON.stringify(runHeadless(packDeliveryRun(layout), createRapierSpatialQueries))}\n`,
    );
    return;
  }
  if (process.argv[2] === '--listening-yard') {
    const requested = process.argv[3] ?? 'quiet';
    const layout = LISTENING_YARD_LAYOUTS.find((value) => value === requested);
    if (!layout)
      throw new Error(`Unknown listening layout. Choose ${LISTENING_YARD_LAYOUTS.join(', ')}.`);
    const exercise = process.argv[4] ?? 'listen';
    if (exercise !== 'listen' && exercise !== 'approach' && exercise !== 'investigate')
      throw new Error('Choose a Listening Yard exercise: listen, approach, or investigate.');
    await initializeRapier();
    process.stdout.write(
      `${JSON.stringify(runHeadless(listeningYardRun(layout, exercise), createRapierSpatialQueries))}\n`,
    );
    return;
  }
  if (process.argv[2] === '--cpu-listening-post') {
    const requestedLayout = process.argv[3] ?? 'quiet';
    const layout = LISTENING_YARD_LAYOUTS.find((value) => value === requestedLayout);
    if (!layout)
      throw new Error(`Unknown listening layout. Choose ${LISTENING_YARD_LAYOUTS.join(', ')}.`);
    await initializeRapier();
    process.stdout.write(
      `${JSON.stringify(runHeadless(cpuListeningPostRun(layout), createRapierSpatialQueries))}\n`,
    );
    return;
  }
  if (process.argv[2] === '--listening-clashes') {
    const requestedLayout = process.argv[3] ?? 'quiet';
    const layout = LISTENING_YARD_LAYOUTS.find((value) => value === requestedLayout);
    if (!layout)
      throw new Error(`Unknown listening layout. Choose ${LISTENING_YARD_LAYOUTS.join(', ')}.`);
    const requestedExercise = process.argv[4] ?? 'listen';
    const exercise = LISTENING_CLASH_EXERCISES.find((value) => value === requestedExercise);
    if (!exercise)
      throw new Error(`Unknown clash exercise. Choose ${LISTENING_CLASH_EXERCISES.join(', ')}.`);
    await initializeRapier();
    process.stdout.write(
      `${JSON.stringify(runHeadless(listeningClashesRun(layout, exercise), createRapierSpatialQueries))}\n`,
    );
    return;
  }
  if (process.argv[2] === '--voice-yard') {
    const requested = process.argv[3] ?? 'clear';
    const layout = VOICE_YARD_LAYOUTS.find((value) => value === requested);
    if (!layout)
      throw new Error(`Unknown Voice Yard layout. Choose ${VOICE_YARD_LAYOUTS.join(', ')}.`);
    const requestedExercise = process.argv[4] ?? 'attempt';
    const exercise = VOICE_YARD_EXERCISES.find((value) => value === requestedExercise);
    if (!exercise)
      throw new Error(`Unknown Voice Yard exercise. Choose ${VOICE_YARD_EXERCISES.join(', ')}.`);
    await initializeRapier();
    process.stdout.write(
      `${JSON.stringify(runHeadless(voiceYardRun(layout, exercise), createRapierSpatialQueries))}\n`,
    );
    return;
  }
  if (process.argv[2] === '--messenger-gate') {
    const requested = process.argv[3] ?? 'clear';
    const layout = COURIER_YARD_LAYOUTS.find((value) => value === requested);
    if (!layout)
      throw new Error(`Unknown Messenger Gate layout. Choose ${COURIER_YARD_LAYOUTS.join(', ')}.`);
    const requestedExercise = process.argv[4] ?? 'courier';
    const exercise = COURIER_YARD_EXERCISES.find((value) => value === requestedExercise);
    if (!exercise)
      throw new Error(
        `Unknown Messenger Gate exercise. Choose ${COURIER_YARD_EXERCISES.join(', ')}.`,
      );
    await initializeRapier();
    process.stdout.write(
      `${JSON.stringify(runHeadless(courierYardRun(layout, exercise), createRapierSpatialQueries))}\n`,
    );
    return;
  }
  if (process.argv[2] === '--messenger-pursuit') {
    await initializeRapier();
    process.stdout.write(
      `${JSON.stringify(runHeadless(courierPursuitRun(), createRapierSpatialQueries))}\n`,
    );
    return;
  }
  if (process.argv[2] === '--messenger-lifecycle') {
    const requested = process.argv[3] ?? 'return';
    const exercise = COURIER_LIFECYCLE_EXERCISES.find((value) => value === requested);
    if (!exercise)
      throw new Error(
        `Unknown Messenger Lifecycle exercise. Choose ${COURIER_LIFECYCLE_EXERCISES.join(', ')}.`,
      );
    await initializeRapier();
    process.stdout.write(
      `${JSON.stringify(runHeadless(courierLifecycleRun(exercise), createRapierSpatialQueries))}\n`,
    );
    return;
  }
  if (process.argv[2] === '--messenger-regroup') {
    const requested = process.argv[3] ?? 'merge';
    const exercise = COURIER_REGROUP_EXERCISES.find((value) => value === requested);
    if (!exercise)
      throw new Error(
        `Unknown Messenger Regroup exercise. Choose ${COURIER_REGROUP_EXERCISES.join(', ')}.`,
      );
    await initializeRapier();
    process.stdout.write(
      `${JSON.stringify(runHeadless(courierRegroupRun(exercise), createRapierSpatialQueries))}\n`,
    );
    return;
  }
  if (process.argv[2] === '--messenger-succession') {
    await initializeRapier();
    process.stdout.write(
      `${JSON.stringify(runHeadless(courierSuccessionRun(), createRapierSpatialQueries))}\n`,
    );
    return;
  }
  if (process.argv[2] === '--messenger-cpu') {
    const requested = process.argv[3] ?? 'clear';
    const layout = COURIER_CPU_LAYOUTS.find((value) => value === requested);
    if (!layout)
      throw new Error(`Unknown Messenger CPU layout. Choose ${COURIER_CPU_LAYOUTS.join(', ')}.`);
    await initializeRapier();
    process.stdout.write(
      `${JSON.stringify(runHeadless(courierCpuRun(layout), createRapierSpatialQueries))}\n`,
    );
    return;
  }
  if (process.argv[2] === '--shallow-crossing') {
    const requested = process.argv[3] ?? 'narrow';
    const layout = TERRAIN_GATE_LAYOUTS.find((value) => value === requested);
    if (!layout)
      throw new Error(
        `Unknown Shallow Crossing layout. Choose ${TERRAIN_GATE_LAYOUTS.join(', ')}.`,
      );
    await initializeRapier();
    process.stdout.write(
      `${JSON.stringify(runHeadless(shallowCrossingRun(layout), createRapierSpatialQueries))}\n`,
    );
    return;
  }
  if (process.argv[2] === '--shifting-crossing') {
    const requested = process.argv[3] ?? 'shifting';
    const layout = SHIFTING_CROSSING_LAYOUTS.find((value) => value === requested);
    if (!layout)
      throw new Error(
        `Unknown Shifting Crossing layout. Choose ${SHIFTING_CROSSING_LAYOUTS.join(', ')}.`,
      );
    await initializeRapier();
    process.stdout.write(
      `${JSON.stringify(runHeadless(shiftingCrossingRun(layout), createRapierSpatialQueries))}\n`,
    );
    return;
  }
  if (process.argv[2] === '--wooded-gorge') {
    const requested = process.argv[3] ?? 'defense';
    const stage =
      requested === 'defense' ? requested : GORGE_APPROACHES.find((route) => route === requested);
    if (!stage) throw new Error('Unknown Wooded Gorge exercise. Choose defense, floor, or ridge.');
    const seed = process.argv[4] === undefined ? undefined : Number(process.argv[4]);
    await initializeRapier();
    process.stdout.write(
      `${JSON.stringify(runHeadless(woodedGorgeRun(stage, seed), createRapierSpatialQueries))}\n`,
    );
    return;
  }
  if (process.argv[2] === '--mounted-passage') {
    const request = process.argv[3] ?? 'south-first';
    const control = MOUNTED_PASSAGE_CASES.find((entry) => entry === request);
    if (!control)
      throw new Error(
        'Unknown Mounted Passage case. Choose south-first, north-first, deep, on-foot, or held.',
      );
    await initializeRapier();
    process.stdout.write(
      `${JSON.stringify(runHeadless(mountedPassageRun(control), createRapierSpatialQueries))}\n`,
    );
    return;
  }
  if (process.argv[2] === '--timber-ford') {
    const request = process.argv[3] ?? 'opening';
    const control = OPENING_PASSAGE_CASES.find((entry) => entry === request);
    if (!control) throw new Error('Unknown Timber Ford case. Choose opening, closed, or held.');
    await initializeRapier();
    process.stdout.write(
      `${JSON.stringify(runHeadless(openingPassageRun(control), createRapierSpatialQueries))}\n`,
    );
    return;
  }
  if (process.argv[2] === '--return-crossing') {
    const control = process.argv[3] ?? 'west-first';
    if (control !== 'west-first' && control !== 'east-first' && control !== 'v7')
      throw new Error('Unknown Return Crossing case. Choose west-first, east-first, or v7.');
    await initializeRapier();
    process.stdout.write(
      `${JSON.stringify(runHeadless(returnCrossingRun(control !== 'v7', control === 'east-first'), createRapierSpatialQueries))}\n`,
    );
    return;
  }
  if (process.argv[2] === '--shifting-traffic') {
    const requested = process.argv[3] ?? 'tail';
    const policy = SHIFTING_TRAFFIC_POLICIES.find((value) => value === requested);
    if (!policy)
      throw new Error(
        `Unknown Shifting Traffic policy. Choose ${SHIFTING_TRAFFIC_POLICIES.join(', ')}.`,
      );
    await initializeRapier();
    process.stdout.write(
      `${JSON.stringify(runHeadless(shiftingTrafficRun(policy), createRapierSpatialQueries))}\n`,
    );
    return;
  }
  if (process.argv[2] === '--turning-yard') {
    await initializeRapier();
    process.stdout.write(
      `${JSON.stringify(runHeadless(reorientationRun(), createRapierSpatialQueries))}\n`,
    );
    return;
  }
  if (process.argv[2] === '--winter-meadow') {
    const requested = process.argv[3] ?? 'falling';
    const layout = WINTER_LAYOUTS.find((value) => value === requested);
    if (!layout)
      throw new Error(`Unknown Winter Meadow layout. Choose ${WINTER_LAYOUTS.join(', ')}.`);
    await initializeRapier();
    process.stdout.write(
      `${JSON.stringify(runHeadless(winterMeadowRun(layout), createRapierSpatialQueries))}\n`,
    );
    return;
  }
  if (process.argv[2] === '--watchtower' || process.argv[2] === '--watchtower-companies') {
    const companies = process.argv[2] === '--watchtower-companies';
    const scenario = companies ? createTowerCompaniesScenario() : createTowerScenario();
    const battleId = `${scenario.scenarioId}-drill`;
    const issue = trainingCommander(battleId);
    process.stdout.write(
      `${JSON.stringify(
        runHeadless({
          schemaVersion: 1,
          battleId,
          scenario,
          commands: [
            issue(0, 'enter-watchtower', TOWER_VISITOR_ID, 1, {
              kind: 'move',
              destinationSurfaceId: RAISED_DECK_GROUND_ID,
              destinationMeters: TOWER_INTERIOR_DESTINATION,
            }),
            issue(220, 'climb-watchtower', TOWER_VISITOR_ID, 1, {
              kind: 'move',
              destinationSurfaceId: RAISED_DECK_PLATFORM_ID,
              destinationMeters: TOWER_PLATFORM_DESTINATION,
            }),
          ],
          finalTick: companies ? 2600 : 1500,
        }),
      )}\n`,
    );
    return;
  }
  if (process.argv[2] === '--raised-deck-combat') {
    const requested = process.argv[3] ?? 'deck';
    const layout = RAISED_DECK_COMBAT_LAYOUTS.find((candidate) => candidate === requested);
    if (!layout) throw new Error('Expected ground, deck, or screened for Raised Deck Combat.');
    const scenario = createRaisedDeckCombatScenario(layout);
    const battleId = `${scenario.scenarioId}-drill`;
    const issue = trainingCommander(battleId);
    process.stdout.write(
      `${JSON.stringify(
        runHeadless({
          schemaVersion: 1,
          battleId,
          scenario,
          commands: [
            issue(0, 'shoot-across-support', RAISED_DECK_COMBAT_REED_ID, 1, { kind: 'shoot' }),
          ],
          finalTick: 300,
        }),
      )}\n`,
    );
    return;
  }
  if (process.argv[2] === '--raised-deck-stair-groups') {
    const mode = process.argv[3] ?? 'climb';
    if (mode !== 'climb' && mode !== 'exchange')
      throw new Error('Expected the raised deck stair group mode to be climb or exchange.');
    process.stdout.write(
      `${JSON.stringify(runHeadless(raisedDeckStairGroupsRun(mode === 'exchange')))}\n`,
    );
    return;
  }
  if (process.argv[2] === '--raised-deck-groups') {
    process.stdout.write(`${JSON.stringify(runHeadless(raisedDeckGroupsRun()))}\n`);
    return;
  }
  if (process.argv[2] === '--split-rock-shelter') {
    const mode = process.argv[3] ?? 'covered';
    if (mode !== 'covered' && mode !== 'open') throw new Error('Expected covered or open.');
    const scenario = createRockShelterScenario();
    const run = raisedDeckRun(scenario);
    const issue = trainingCommander(run.battleId);
    run.commands![0] = issue(0, 'compare-lower-approach', RAISED_DECK_GROUND_WALKER_ID, 1, {
      kind: 'move',
      destinationSurfaceId: RAISED_DECK_GROUND_ID,
      destinationMeters:
        mode === 'covered' ? ROCK_SHELTER_COVER_DESTINATION : ROCK_SHELTER_OPEN_DESTINATION,
    });
    run.commands![1] = issue(0, 'climb-rock-shelf', RAISED_DECK_STAIR_WALKER_ID, 1, {
      kind: 'move',
      destinationSurfaceId: RAISED_DECK_PLATFORM_ID,
      destinationMeters: ROCK_SHELTER_COVER_DESTINATION,
    });
    process.stdout.write(`${JSON.stringify(runHeadless(run))}\n`);
    return;
  }
  if (process.argv[2] === '--raised-deck-ramp') {
    const layout = process.argv[3] ?? 'ramp';
    if (layout !== 'ramp' && layout !== 'stair') throw new Error('Expected ramp or stair.');
    process.stdout.write(
      `${JSON.stringify(runHeadless(raisedDeckRun(createRaisedDeckRampScenario(layout === 'ramp'))))}\n`,
    );
    return;
  }
  if (process.argv[2] === '--raised-deck') {
    process.stdout.write(`${JSON.stringify(runHeadless(raisedDeckRun()))}\n`);
    return;
  }
  if (
    process.argv[2] === '--knights-tower' ||
    process.argv[2] === '--knights-tower-rank' ||
    process.argv[2] === '--knights-tower-rank-guarded'
  ) {
    const option = process.argv[3] ?? 'staged';
    const variant =
      process.argv[2] === '--knights-tower'
        ? 'pair'
        : process.argv[2] === '--knights-tower-rank'
          ? 'clear'
          : option === 'direct'
            ? 'guarded-direct'
            : option === 'staged'
              ? 'guarded-staged'
              : option === 'recovery'
                ? 'guarded-recovery'
                : undefined;
    if (!variant)
      throw new Error('--knights-tower-rank-guarded expects staged, direct or recovery');
    await initializeRapier();
    process.stdout.write(
      `${JSON.stringify(runHeadless(knightsTowerRun(variant), createRapierSpatialQueries))}\n`,
    );
    return;
  }
  if (process.argv[2] === '--clearance-trial') {
    const requested = process.argv[3] ?? 'posts';
    const layout = CLEARANCE_TRIAL_LAYOUTS.find((value) => value === requested);
    if (!layout)
      throw new Error(
        `Unknown Clearance Trial layout. Choose ${CLEARANCE_TRIAL_LAYOUTS.join(', ')}.`,
      );
    await initializeRapier();
    process.stdout.write(
      `${JSON.stringify(runHeadless(clearanceTrialRun(layout), createRapierSpatialQueries))}\n`,
    );
    return;
  }
  if (process.argv[2] === '--formation-contact') {
    const requested = process.argv[3] ?? 'open';
    const layout = FORMATION_CONTACT_LAYOUTS.find((value) => value === requested);
    const movement = process.argv[4] ?? 'local';
    if (!layout || (movement !== 'local' && movement !== 'fixed' && movement !== 'interrupt'))
      throw new Error(
        `Choose ${FORMATION_CONTACT_LAYOUTS.join(', ')} and local, fixed, or interrupt.`,
      );
    await initializeRapier();
    const run = formationContactRun(layout, movement !== 'fixed', movement === 'interrupt');
    process.stdout.write(`${JSON.stringify(runHeadless(run, createRapierSpatialQueries))}\n`);
    return;
  }
  if (process.argv[2] === '--evasion-trial') {
    const layout = EVASION_LAYOUTS.find((value) => value === (process.argv[3] ?? 'open'));
    const loadout = EVASION_LOADOUTS.find((value) => value === (process.argv[4] ?? 'light'));
    if (!layout || !loadout)
      throw new Error(`Choose ${EVASION_LAYOUTS.join(', ')} and ${EVASION_LOADOUTS.join(', ')}.`);
    await initializeRapier();
    const run = evasiveFootworkRun(layout, loadout, process.argv[5] === 'hold');
    process.stdout.write(`${JSON.stringify(runHeadless(run, createRapierSpatialQueries))}\n`);
    return;
  }
  if (process.argv[2] === '--infantry-charge') {
    const requested = process.argv[3] ?? 'rested';
    const layout = INFANTRY_CHARGE_LAYOUTS.find((value) => value === requested);
    if (!layout)
      throw new Error(`Unknown Charge Trial layout. Choose ${INFANTRY_CHARGE_LAYOUTS.join(', ')}.`);
    await initializeRapier();
    process.stdout.write(
      `${JSON.stringify(runHeadless(infantryChargeRun(layout), createRapierSpatialQueries))}\n`,
    );
    return;
  }
  if (process.argv[2] === '--volley-yard') {
    const requested = process.argv[3] ?? 'equal';
    const layout = VOLLEY_YARD_LAYOUTS.find((value) => value === requested);
    if (!layout)
      throw new Error(`Unknown Volley Yard layout. Choose ${VOLLEY_YARD_LAYOUTS.join(', ')}.`);
    await initializeRapier();
    process.stdout.write(
      `${JSON.stringify(runHeadless(volleyYardRun(layout), createRapierSpatialQueries))}\n`,
    );
    return;
  }
  if (process.argv[2] === '--guard-trial') {
    const requested = process.argv[3] ?? 'side-lone';
    const layout = LOCAL_GUARD_LAYOUTS.find((value) => value === requested);
    if (!layout)
      throw new Error(`Unknown Guard Trial layout. Choose ${LOCAL_GUARD_LAYOUTS.join(', ')}.`);
    await initializeRapier();
    process.stdout.write(
      `${JSON.stringify(runHeadless(localGuardRun(layout), createRapierSpatialQueries))}\n`,
    );
    return;
  }
  if (process.argv[2] === '--melee-cadence' || process.argv[2] === '--melee-cadence-v2') {
    const requested = process.argv[3] ?? 'varied';
    const variant = MELEE_CADENCE_VARIANTS.find((value) => value === requested);
    if (!variant)
      throw new Error(
        `Unknown melee cadence variant. Choose ${MELEE_CADENCE_VARIANTS.join(', ')}.`,
      );
    const files = process.argv[4] === 'dense' ? 100 : 8;
    await initializeRapier();
    process.stdout.write(
      `${JSON.stringify(runHeadless(meleeCadenceRun(variant, files, process.argv[2] === '--melee-cadence-v2'), createRapierSpatialQueries))}\n`,
    );
    return;
  }
  if (process.argv[2] === '--engagement-stance') {
    const requestedStance = process.argv[3] ?? 'attack-when-engaged';
    const requestedLayout = process.argv[4] ?? 'front';
    const stance = ENGAGEMENT_STANCES.find((candidate) => candidate === requestedStance);
    const layout = ENGAGEMENT_STANCE_LAYOUTS.find((candidate) => candidate === requestedLayout);
    if (!stance || !layout) throw new Error('Choose a supported engagement stance and layout.');
    await initializeRapier();
    const run = engagementStanceRun(stance, layout);
    process.stdout.write(`${JSON.stringify(runHeadless(run, createRapierSpatialQueries))}\n`);
    return;
  }
  if (process.argv[2] === '--active-defense') {
    const requested = process.argv[3] ?? 'shield';
    const layout = ACTIVE_DEFENSE_LAYOUTS.find((candidate) => candidate === requested);
    if (!layout) throw new Error('Choose a supported active defense layout.');
    await initializeRapier();
    const scenario = createActiveDefenseScenario(layout, process.argv[4] !== 'fixed');
    const run: HeadlessRun = {
      schemaVersion: 1,
      scenario,
      battleId: `${scenario.scenarioId}-drill`,
      finalTick: 150,
    };
    process.stdout.write(`${JSON.stringify(runHeadless(run, createRapierSpatialQueries))}\n`);
    return;
  }
  if (process.argv[2] === '--mounted-charge') {
    const layout = MOUNTED_CHARGE_LAYOUTS.find((value) => value === (process.argv[3] ?? 'open'));
    const load = MOUNTED_CHARGE_LOADS.find((value) => value === (process.argv[4] ?? 'standard'));
    if (!layout || !load)
      throw new Error(
        `Choose ${MOUNTED_CHARGE_LAYOUTS.join(', ')} and ${MOUNTED_CHARGE_LOADS.join(', ')}.`,
      );
    await initializeRapier();
    process.stdout.write(
      `${JSON.stringify(runHeadless(mountedChargeRun(layout, load), createRapierSpatialQueries))}\n`,
    );
    return;
  }
  if (process.argv[2] === '--last-arrow') {
    const requested = process.argv[3] ?? 'knife';
    const loadout = SIDEARM_LOADOUTS.find((value) => value === requested);
    if (!loadout) throw new Error(`Choose ${SIDEARM_LOADOUTS.join(', ')}.`);
    await initializeRapier();
    process.stdout.write(
      `${JSON.stringify(runHeadless(sidearmRun(loadout), createRapierSpatialQueries))}\n`,
    );
    return;
  }
  if (process.argv[2] === '--weapon-loss') {
    const requested = process.argv[3] ?? 'spare';
    const layout = WEAPON_LOSS_LAYOUTS.find((candidate) => candidate === requested);
    if (!layout) throw new Error(`Choose ${WEAPON_LOSS_LAYOUTS.join(', ')}.`);
    await initializeRapier();
    const run = weaponLossRun(layout);
    process.stdout.write(`${JSON.stringify(runHeadless(run, createRapierSpatialQueries))}\n`);
    return;
  }
  if (process.argv[2] === '--weapon-pickup') {
    const requested = process.argv[3] ?? 'friendly';
    const layout = PICKUP_LAYOUTS.find((candidate) => candidate === requested);
    if (!layout) throw new Error(`Choose ${PICKUP_LAYOUTS.join(', ')}.`);
    await initializeRapier();
    const run = weaponPickupRun(layout);
    process.stdout.write(`${JSON.stringify(runHeadless(run, createRapierSpatialQueries))}\n`);
    return;
  }
  if (process.argv[2] === '--shield-pickup') {
    const requested = process.argv[3] ?? 'friendly';
    const layout = SHIELD_PICKUP_LAYOUTS.find((candidate) => candidate === requested);
    if (!layout) throw new Error(`Choose ${SHIELD_PICKUP_LAYOUTS.join(', ')}.`);
    await initializeRapier();
    const run = shieldPickupRun(layout);
    process.stdout.write(`${JSON.stringify(runHeadless(run, createRapierSpatialQueries))}\n`);
    return;
  }
  if (process.argv[2] === '--wound-timing') {
    const timing = WOUND_TIMINGS.find((candidate) => candidate === process.argv[3]);
    if (!timing) throw new Error(`Choose ${WOUND_TIMINGS.join(', ')}.`);
    await initializeRapier();
    process.stdout.write(
      `${JSON.stringify(runHeadless(woundTimingRun(timing), createRapierSpatialQueries))}\n`,
    );
    return;
  }
  if (process.argv[2] === '--shield-grip') {
    const mode = SHIELD_GRIP_MODES.find((candidate) => candidate === process.argv[3]);
    if (!mode) throw new Error(`Choose ${SHIELD_GRIP_MODES.join(', ')}.`);
    await initializeRapier();
    process.stdout.write(
      `${JSON.stringify(runHeadless(shieldGripRun(mode), createRapierSpatialQueries))}\n`,
    );
    return;
  }
  if (process.argv[2] === '--critical-impact') {
    const mode = CRITICAL_IMPACT_MODES.find((candidate) => candidate === process.argv[3]);
    if (!mode) throw new Error(`Choose ${CRITICAL_IMPACT_MODES.join(', ')}.`);
    await initializeRapier();
    process.stdout.write(
      `${JSON.stringify(runHeadless(criticalImpactRun(mode), createRapierSpatialQueries))}\n`,
    );
    return;
  }
  if (process.argv[2] === '--wound-response') {
    const mode = WOUND_RESPONSE_MODES.find((candidate) => candidate === process.argv[3]);
    if (!mode) throw new Error(`Choose ${WOUND_RESPONSE_MODES.join(', ')}.`);
    if (process.argv[4] !== undefined && process.argv[4] !== 'expire')
      throw new Error('Use expire to Hold after the first impact.');
    await initializeRapier();
    const run = woundResponseRun(mode, process.argv[4] === 'expire');
    process.stdout.write(`${JSON.stringify(runHeadless(run, createRapierSpatialQueries))}\n`);
    return;
  }
  if (process.argv[2] === '--arrow-wound-response') {
    const mode = ARROW_WOUND_RESPONSE_MODES.find((candidate) => candidate === process.argv[3]);
    if (!mode) throw new Error(`Choose ${ARROW_WOUND_RESPONSE_MODES.join(', ')}.`);
    await initializeRapier();
    const run = arrowWoundResponseRun(mode);
    process.stdout.write(`${JSON.stringify(runHeadless(run, createRapierSpatialQueries))}\n`);
    return;
  }
  if (process.argv[2] === '--combined-wounds') {
    const mode = process.argv[3] ?? 'wounds';
    if (mode !== 'wounds' && mode !== 'control') throw new Error('Choose wounds or control.');
    await initializeRapier();
    const run = combinedWoundRun(mode);
    process.stdout.write(`${JSON.stringify(runHeadless(run, createRapierSpatialQueries))}\n`);
    return;
  }
  if (process.argv[2] === '--mounted') {
    const requested = process.argv[3] ?? 'open';
    const layout = MOUNTED_LAYOUTS.find((value) => value === requested);
    if (!layout) throw new Error(`Unknown mounted layout. Choose ${MOUNTED_LAYOUTS.join(', ')}.`);
    await initializeRapier();
    const battleId = `mounted-horses-${layout}-battle`;
    const issue = trainingCommander(battleId);
    const run: HeadlessRun = {
      schemaVersion: 1,
      battleId,
      scenario: createMountedScenario(layout),
      finalTick: 600,
      commands: [
        issue(0, 'mount-horse', MOUNTED_GROUP_ID, 1, {
          kind: 'mount',
          riderEntityId: MOUNTED_RIDER_ID,
          horseEntityId: MOUNTED_HORSE_ID,
        }),
        issue(30, 'charge-target', MOUNTED_GROUP_ID, 1, {
          kind: 'move',
          destinationMeters: MOUNTED_TARGET,
          style: 'charge',
        }),
      ],
    };
    process.stdout.write(`${JSON.stringify(runHeadless(run, createRapierSpatialQueries))}\n`);
    return;
  }
  if (process.argv[2] === '--mounted-ford') {
    const approach = process.argv[3] ?? 'mounted';
    if (approach !== 'mounted' && approach !== 'foot')
      throw new Error('Choose a mounted or foot ford approach.');
    const requestedCurrent = process.argv[4] ?? 'still';
    const current = MOUNTED_FORD_CURRENT_PRESETS.find((preset) => preset === requestedCurrent);
    if (!current)
      throw new Error(
        `Unknown mounted ford current. Choose ${MOUNTED_FORD_CURRENT_PRESETS.join(', ')}.`,
      );
    await initializeRapier();
    const battleId =
      current === 'still'
        ? `mounted-ford-${approach}-battle`
        : `mounted-ford-${approach}-${current}-current-battle`;
    const issue = trainingCommander(battleId);
    const commands =
      approach === 'mounted'
        ? [
            issue(0, 'mount-horse', MOUNTED_GROUP_ID, 1, {
              kind: 'mount',
              riderEntityId: MOUNTED_RIDER_ID,
              horseEntityId: MOUNTED_HORSE_ID,
            }),
          ]
        : [];
    commands.push(
      issue(30, 'cross-ford', MOUNTED_GROUP_ID, 1, {
        kind: 'move',
        destinationMeters: MOUNTED_FORD_TARGET,
      }),
    );
    const run: HeadlessRun = {
      schemaVersion: 1,
      battleId,
      scenario: createMountedFordScenario(current),
      finalTick: 1_200,
      commands,
    };
    process.stdout.write(`${JSON.stringify(runHeadless(run, createRapierSpatialQueries))}\n`);
    return;
  }
  if (
    process.argv[2] === '--ferry' ||
    process.argv[2] === '--ferry-cargo' ||
    process.argv[2] === '--riverbank-port' ||
    process.argv[2] === '--ferry-fire'
  ) {
    const requested = process.argv[3] ?? 'clear';
    const layout = FERRY_LAYOUTS.find((value) => value === requested);
    if (!layout) throw new Error(`Unknown ferry layout. Choose ${FERRY_LAYOUTS.join(', ')}.`);
    await initializeRapier();
    const run =
      process.argv[2] === '--ferry'
        ? ferryRun(layout)
        : process.argv[2] === '--ferry-cargo'
          ? ferryCargoRun(layout)
          : process.argv[2] === '--riverbank-port'
            ? ferryCargoRun(layout, createRiverbankPortScenario(layout))
            : ferryFireRun(layout);
    process.stdout.write(`${JSON.stringify(runHeadless(run, createRapierSpatialQueries))}\n`);
    return;
  }
  if (process.argv[2] === '--ferry-route') {
    await initializeRapier();
    process.stdout.write(
      `${JSON.stringify(runHeadless(ferryRouteRun(), createRapierSpatialQueries))}\n`,
    );
    return;
  }
  if (process.argv[2] === '--ferry-rescue') {
    const requested = process.argv[3] ?? 'disabled';
    const layout = FERRY_RESCUE_LAYOUTS.find((value) => value === requested);
    if (!layout)
      throw new Error(`Unknown rescue layout. Choose ${FERRY_RESCUE_LAYOUTS.join(', ')}.`);
    await initializeRapier();
    process.stdout.write(
      `${JSON.stringify(runHeadless(ferryRescueRun(layout), createRapierSpatialQueries))}\n`,
    );
    return;
  }
  if (process.argv[2] === '--ferry-contested') {
    const requested = process.argv[3] ?? 'disabled';
    const layout = FERRY_CONTESTED_LAYOUTS.find((value) => value === requested);
    if (!layout)
      throw new Error(
        `Unknown contested crossing layout. Choose ${FERRY_CONTESTED_LAYOUTS.join(', ')}.`,
      );
    await initializeRapier();
    process.stdout.write(
      `${JSON.stringify(runHeadless(ferryContestedRun(layout), createRapierSpatialQueries))}\n`,
    );
    return;
  }
  if (process.argv[2] === '--war-dogs') {
    const requested = process.argv[3] ?? 'open';
    const layout = WAR_DOG_LAYOUTS.find((value) => value === requested);
    if (!layout) throw new Error(`Unknown war dog layout. Choose ${WAR_DOG_LAYOUTS.join(', ')}.`);
    await initializeRapier();
    const scenario = createWarDogScenario(layout);
    const battleId = `${scenario.scenarioId}-battle`;
    const issue = trainingCommander(battleId);
    const dog = {
      kind: 'war-dog',
      handlerEntityId: WAR_DOG_HANDLER_ID,
      dogEntityId: WAR_DOG_ID,
    } as const;
    const run: HeadlessRun = {
      schemaVersion: 1,
      battleId,
      scenario,
      finalTick: 300,
      commands: [
        issue(0, 'release-dog', WAR_DOG_GROUP_ID, 1, { ...dog, action: 'release' }),
        issue(150, 'recall-dog', WAR_DOG_GROUP_ID, 1, { ...dog, action: 'recall' }),
      ],
    };
    process.stdout.write(`${JSON.stringify(runHeadless(run, createRapierSpatialQueries))}\n`);
    return;
  }
  if (process.argv[2] === '--draft') {
    const [vehicle = 'cart', load = 'loaded', requestedLayout = 'lane'] = process.argv.slice(3);
    if (vehicle !== 'cart' && vehicle !== 'carriage')
      throw new Error('Unknown draft vehicle. Choose cart or carriage.');
    if (load !== 'empty' && load !== 'loaded')
      throw new Error('Unknown draft load. Choose empty or loaded.');
    const layout = DRAFT_LAYOUTS.find((value) => value === requestedLayout);
    if (!layout) throw new Error(`Unknown draft layout. Choose ${DRAFT_LAYOUTS.join(', ')}.`);
    await initializeRapier();
    const scenario = createDraftScenario(`${vehicle}-v1`, load === 'loaded', layout);
    const battleId = `${scenario.scenarioId}-battle`;
    const issue = trainingCommander(battleId);
    const commands = [
      issue(0, 'harness-horse', DRAFT_GROUP_ID, 1, {
        kind: 'harness',
        driverEntityId: DRAFT_DRIVER_ID,
        horseEntityId: DRAFT_HORSE_ID,
        vehicleId: DRAFT_VEHICLE_ID,
      }),
    ];
    if (layout !== 'fire')
      commands.push(
        issue(75, 'drive-to-marker', DRAFT_GROUP_ID, 1, {
          kind: 'move',
          destinationMeters: DRAFT_TARGET,
        }),
      );
    const run: HeadlessRun = {
      schemaVersion: 1,
      battleId,
      scenario,
      finalTick: layout === 'fire' ? 1_800 : layout === 'grade' ? 1_260 : 720,
      commands,
    };
    process.stdout.write(`${JSON.stringify(runHeadless(run, createRapierSpatialQueries))}\n`);
    return;
  }
  if (process.argv[2] === '--ford' || process.argv[2] === '--terrain-sight') {
    await initializeRapier();
    const ford = process.argv[2] === '--ford';
    const battleId = ford ? 'ford-battle' : 'terrain-sight-battle';
    const scenario = ford ? createFordScenario() : createTerrainSightScenario();
    const issue = trainingCommander(battleId);
    const south = { filesPerRank: 4, facingRadians: Math.PI };
    const run: HeadlessRun = {
      schemaVersion: 1,
      battleId,
      scenario,
      finalTick: ford ? scenario.skirmish!.timeLimitTicks : 900,
      commands: ford
        ? [
            issue(0, 'wall-to-ford', 'reed-wall', 1, {
              kind: 'move',
              destinationMeters: { x: -8, z: -11 },
            }),
            issue(0, 'cover-the-ford', 'reed-reserve', 1, { kind: 'shoot' }),
            issue(640, 'engage-north-bank', 'reed-wall', 1, { kind: 'engage' }),
          ]
        : [
            issue(0, 'circle-the-ridge', 'reed-archers', 1, {
              kind: 'move',
              destinationMeters: { x: -15, z: -7 },
            }),
            issue(440, 'face-the-ridge', 'reed-archers', 1, {
              kind: 'form',
              formation: south,
            }),
            issue(560, 'shoot-in-sight', 'reed-archers', 1, { kind: 'shoot' }),
            issue(740, 'turn-away', 'reed-archers', 1, {
              kind: 'form',
              formation: { ...south, facingRadians: 0 },
            }),
          ],
    };
    process.stdout.write(`${JSON.stringify(runHeadless(run, createRapierSpatialQueries))}\n`);
    return;
  }
  if (process.argv[2] === '--perception' || process.argv[2] === '--perception-skirmish') {
    await initializeRapier();
    const mixed = process.argv[2] === '--perception-skirmish';
    const battleId = mixed ? 'perception-skirmish-battle' : 'perception-drill-battle';
    const scenario = mixed ? createPerceptionSkirmishScenario() : createPerceptionScenario();
    const issue = trainingCommander(battleId);
    const facingSouth = { filesPerRank: 4, facingRadians: Math.PI };
    const run: HeadlessRun = {
      schemaVersion: 1,
      battleId,
      scenario,
      finalTick: mixed ? scenario.skirmish!.timeLimitTicks : 900,
      commands: mixed
        ? [
            issue(0, 'wall-to-flank', 'reed-wall', 1, {
              kind: 'move',
              destinationMeters: { x: -11, z: 5 },
            }),
            issue(0, 'reserve-to-flank', 'reed-reserve', 1, {
              kind: 'move',
              destinationMeters: { x: 14, z: 6 },
            }),
            issue(330, 'face-wall', 'reed-wall', 1, {
              kind: 'form',
              formation: { ...facingSouth, stance: 'shieldwall' },
            }),
            issue(330, 'face-reserve', 'reed-reserve', 1, {
              kind: 'form',
              formation: facingSouth,
            }),
            issue(450, 'engage-wall', 'reed-wall', 1, { kind: 'engage' }),
            issue(450, 'shoot-reserve', 'reed-reserve', 1, { kind: 'shoot' }),
          ]
        : [
            issue(0, 'circle-cover', 'reed-archers', 1, {
              kind: 'move',
              destinationMeters: { x: 13, z: 6 },
            }),
            issue(360, 'face-targets', 'reed-archers', 1, {
              kind: 'form',
              formation: facingSouth,
            }),
            issue(500, 'shoot-targets', 'reed-archers', 1, { kind: 'shoot' }),
            issue(720, 'hold-archers', 'reed-archers', 1, { kind: 'hold' }),
            issue(760, 'face-away', 'reed-archers', 1, {
              kind: 'form',
              formation: { filesPerRank: 4, facingRadians: 0 },
            }),
          ],
    };
    process.stdout.write(`${JSON.stringify(runHeadless(run, createRapierSpatialQueries))}\n`);
    return;
  }
  if (process.argv[2] === '--ranged' || process.argv[2] === '--ranged-skirmish') {
    await initializeRapier();
    const mixed = process.argv[2] === '--ranged-skirmish';
    const battleId = mixed ? 'ranged-skirmish-battle' : 'ranged-drill-battle';
    const scenario = mixed ? createRangedSkirmishScenario() : createRangedScenario();
    const issue = trainingCommander(battleId);
    const run: HeadlessRun = {
      schemaVersion: 1,
      battleId,
      scenario,
      finalTick: mixed ? scenario.skirmish!.timeLimitTicks : 420,
      commands: mixed
        ? [
            issue(0, 'engage-wall', 'reed-wall', 1, { kind: 'engage' }),
            issue(0, 'shoot-reserve', 'reed-reserve', 1, { kind: 'shoot' }),
          ]
        : [issue(0, 'shoot-archers', 'reed-archers', 1, { kind: 'shoot' })],
    };
    process.stdout.write(`${JSON.stringify(runHeadless(run, createRapierSpatialQueries))}\n`);
    return;
  }
  if (process.argv[2] === '--skirmish' || process.argv[2] === '--skirmish-large') {
    await initializeRapier();
    const scenario = createSkirmishScenario(process.argv[2] === '--skirmish-large' ? 40 : 12);
    const battleId = 'skirmish-battle';
    const issue = trainingCommander(battleId);
    const run: HeadlessRun = {
      schemaVersion: 1,
      battleId,
      scenario,
      finalTick: scenario.skirmish!.timeLimitTicks,
      commands: scenario.groups
        .filter((group) => group.factionId === 'reed')
        .map((group) => issue(0, `engage-${group.groupId}`, group.groupId, 1, { kind: 'engage' })),
    };
    process.stdout.write(`${JSON.stringify(runHeadless(run, createRapierSpatialQueries))}\n`);
    return;
  }
  if (process.argv[2] === '--morale') {
    await initializeRapier();
    const battleId = 'morale-battle';
    const orders: { receivedTick: number; commandId: string; order: CommandOrder }[] = [
      {
        receivedTick: 0,
        commandId: 'withdraw-line',
        order: { kind: 'move', destinationMeters: { x: 0, z: 6.5 }, style: 'withdraw' },
      },
      { receivedTick: 270, commandId: 'rally-line', order: { kind: 'rally' } },
    ];
    const run: HeadlessRun = {
      schemaVersion: 1,
      battleId,
      scenario: createMoraleScenario(),
      finalTick: 900,
      commands: orders.map(({ receivedTick, commandId, order }) => ({
        receivedTick,
        boundFactionId: 'reed',
        command: {
          schemaVersion: 1,
          battleId,
          commandId,
          issuerFactionId: 'reed',
          groupId: 'reed-wall',
          groupRevision: 1,
          order,
        },
      })),
    };
    process.stdout.write(`${JSON.stringify(runHeadless(run, createRapierSpatialQueries))}\n`);
    return;
  }
  if (process.argv[2] === '--shieldwall') {
    await initializeRapier();
    const battleId = 'shieldwall-battle';
    const commands: { tick: number; groupId: string; id: string; order: CommandOrder }[] = [
      { tick: 0, groupId: 'reed-wall', id: 'engage-wall', order: { kind: 'engage' } },
      {
        tick: 0,
        groupId: 'reed-reserve',
        id: 'form-reserve',
        order: {
          kind: 'form',
          formation: { filesPerRank: 4, facingRadians: Math.PI, stance: 'shieldwall' },
        },
      },
      {
        tick: 30,
        groupId: 'reed-wall',
        id: 'withdraw-wall',
        order: { kind: 'move', destinationMeters: { x: 0, z: 3.5 }, style: 'withdraw' },
      },
    ];
    const run: HeadlessRun = {
      schemaVersion: 1,
      battleId,
      scenario: createShieldwallScenario(),
      commands: commands.map(({ tick, groupId, id, order }) => ({
        receivedTick: tick,
        boundFactionId: 'reed',
        command: {
          schemaVersion: 1,
          battleId,
          commandId: id,
          issuerFactionId: 'reed',
          groupId,
          groupRevision: 1,
          order,
        },
      })),
      finalTick: 240,
    };
    process.stdout.write(`${JSON.stringify(runHeadless(run, createRapierSpatialQueries))}\n`);
    return;
  }
  if (process.argv[2] === '--duel') {
    await initializeRapier();
    const battleId = 'melee-duel-battle';
    const run: HeadlessRun = {
      schemaVersion: 1,
      battleId,
      scenario: createMeleeScenario(),
      commands: [
        {
          receivedTick: 0,
          boundFactionId: 'reed',
          command: {
            schemaVersion: 1,
            battleId,
            commandId: 'engage-duelist',
            issuerFactionId: 'reed',
            groupId: 'reed-duelist',
            groupRevision: 1,
            order: { kind: 'engage' },
          },
        },
      ],
      finalTick: 1200,
    };
    process.stdout.write(`${JSON.stringify(runHeadless(run, createRapierSpatialQueries))}\n`);
    return;
  }
  if (process.argv[2] === '--condition') {
    await initializeRapier();
    process.stdout.write(
      `${JSON.stringify(runHeadless(conditionExampleRun(), createRapierSpatialQueries))}\n`,
    );
    return;
  }
  if (process.argv[2] === '--traffic') {
    await initializeRapier();
    process.stdout.write(
      `${JSON.stringify(runHeadless(trafficExampleRun(), createRapierSpatialQueries))}\n`,
    );
    return;
  }
  if (process.argv[2] === '--spatial') {
    await initializeRapier();
    const formationRun = formationExampleRun();
    const spatialRun = {
      ...formationRun,
      scenario: {
        ...formationRun.scenario,
        scenarioId: 'spatial-12v12',
        rulesetId: RAPIER_SPATIAL_RULESET_ID,
      },
    };
    process.stdout.write(
      `${JSON.stringify(runHeadless(spatialRun, createRapierSpatialQueries))}\n`,
    );
    return;
  }
  if (process.argv[2] === '--formation') {
    process.stdout.write(`${JSON.stringify(runHeadless(formationExampleRun()))}\n`);
    return;
  }
  if (process.argv[2] === '--regroup') {
    process.stdout.write(`${JSON.stringify(runHeadless(regroupExampleRun()))}\n`);
    return;
  }
  if (process.argv[2] === '--chokepoint') {
    process.stdout.write(`${JSON.stringify(runHeadless(chokepointExampleRun()))}\n`);
    return;
  }
  if (process.argv[2] === '--tactical') {
    process.stdout.write(`${JSON.stringify(runHeadless(tacticalExampleRun()))}\n`);
    return;
  }
  const replayMode = process.argv[2] === '--replay';
  const inputPath = replayMode ? process.argv[3] : process.argv[2];
  const inputText = inputPath === undefined ? await readStdin() : await readFile(inputPath, 'utf8');
  const input = inputText.trim() === '' && !replayMode ? exampleRun() : JSON.parse(inputText);
  const scenario = replayMode
    ? parseReplayTrace(input).initialScenario
    : parseHeadlessRun(input).scenario;
  if (usesRapierSpatialQueries(scenario.rulesetId)) await initializeRapier();
  const spatialFactory = usesRapierSpatialQueries(scenario.rulesetId)
    ? createRapierSpatialQueries
    : undefined;
  let trace: ReplayTrace;
  if (replayMode) {
    const session = replayTrace(input, spatialFactory);
    try {
      trace = session.exportTrace();
    } finally {
      session.dispose();
    }
  } else {
    trace = runHeadless(input, spatialFactory);
  }
  process.stdout.write(`${JSON.stringify(trace)}\n`);
}

async function readStdin(): Promise<string> {
  process.stdin.setEncoding('utf8');
  let input = '';
  for await (const chunk of process.stdin) input += chunk;
  return input;
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error: unknown) => {
    const body =
      error instanceof ContractError
        ? { error: { name: error.name, code: error.code, details: error.details } }
        : {
            error: {
              name: 'Error',
              message: error instanceof Error ? error.message : String(error),
            },
          };
    process.stderr.write(`${JSON.stringify(body)}\n`);
    process.exitCode = 1;
  });
}
