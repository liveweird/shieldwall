import {
  ArcRotateCamera,
  AssetContainer,
  Color3,
  Color4,
  DirectionalLight,
  EngineInstrumentation,
  HemisphericLight,
  Mesh,
  MeshBuilder,
  Node,
  Quaternion,
  RenderTargetTexture,
  Scene,
  ShadowGenerator,
  StandardMaterial,
  TransformNode,
  Vector3,
  Viewport,
  Matrix,
  VertexBuffer,
  VertexData,
  type AbstractMesh,
  type AnimationGroup,
  type Ray,
  type Skeleton,
} from '@babylonjs/core';
import type {
  ArenaBoundsMeters,
  ArenaObstacle,
  EnemyContact,
  EquipmentLoadout,
  FacingRadians,
  FactionObservation,
  GroundPointMeters,
  LivingEntity,
  MeleeWeaponProfile,
  MoraleStatus,
  PositionMeters,
  Terrain,
  WeaponState,
} from '../../packages/contracts/src/index.js';
import {
  getArrowProfile,
  getBowProfile,
  getShieldProfile,
  getWeaponProfile,
} from '../../packages/simulation/src/equipment.js';
import { TerrainModel } from '../../packages/simulation/src/terrain.js';
import {
  FRANKISH_ARCHERS_RULESET_ID,
  FRANKISH_RULESET_ID,
  RAISED_DECK_WAYPOINTS_RULESET_ID,
  supportsRaisedBridgeRuleset,
  supportsMeleeCadence,
} from '../../packages/simulation/src/rulesets.js';
import { RIDGE_FENCE_OBSTACLE_ID } from '../../packages/simulation/src/ridgeFenceScenario.js';
import { WOUND_INTERRUPTION_SCENARIO_ID } from '../../packages/simulation/src/woundInterruptionScenario.js';
import { BOW_WOUND_INTERRUPTION_SCENARIO_ID } from '../../packages/simulation/src/bowWoundInterruptionScenario.js';
import { CLIFF_HAMLET_HILLSIDE_SCENARIO_ID } from '../../packages/simulation/src/cliffHamletHillsideScenario.js';
import { HAMLET_YARD_SCENARIO_ID } from '../../packages/simulation/src/hamletYardScenario.js';
import {
  CROSSROADS_INN_BUILDING_ID,
  CROSSROADS_INN_PIER_PREFIX,
  CROSSROADS_INN_SCENARIO_ID,
  CROSSROADS_INN_STABLE_ID,
  CROSSROADS_INN_WALL_PREFIX,
  CROSSROADS_INN_WELL_ID,
} from '../../packages/simulation/src/crossroadsInnScenario.js';
import {
  BRIDGE_FORD_CAUSEWAY_BOUNDS,
  BRIDGE_FORD_CAUSEWAY_ELEVATION,
  BRIDGE_FORD_PARAPET_PREFIX,
  BRIDGE_FORD_SCENARIO_ID,
} from '../../packages/simulation/src/bridgeFordScenario.js';
import {
  KNIGHTS_TOWER_PIER_PREFIX,
  isKnightsTowerScenario,
  KNIGHTS_TOWER_STOREHOUSE_ID,
  KNIGHTS_TOWER_WALL_PREFIX,
  KNIGHTS_TOWER_WELL_ID,
} from '../../packages/simulation/src/knightsTowerScenario.js';
import {
  MARSH_BASIN_RANK_SCENARIO_ID,
  MARSH_BASIN_SCENARIO_ID,
} from '../../packages/simulation/src/marshBasinScenario.js';
import {
  ABANDONED_VILLAGE_RUBBLE_PREFIX,
  ABANDONED_VILLAGE_SCENARIO_ID,
  ABANDONED_VILLAGE_WALL_PREFIX,
} from '../../packages/simulation/src/abandonedVillageScenario.js';
import {
  OLD_CEMETERY_CHAPEL_ID,
  OLD_CEMETERY_GRAVE_PREFIX,
  OLD_CEMETERY_PIER_PREFIX,
  OLD_CEMETERY_SCENARIO_ID,
  OLD_CEMETERY_WALL_PREFIX,
} from '../../packages/simulation/src/oldCemeteryScenario.js';
import {
  INHABITED_VILLAGE_BUILDING_PREFIX,
  INHABITED_VILLAGE_CHAPEL_ID,
  INHABITED_VILLAGE_COUNTER_ID,
  INHABITED_VILLAGE_PLOT_PREFIX,
  INHABITED_VILLAGE_SCENARIO_ID,
  INHABITED_VILLAGE_WALL_PREFIX,
  INHABITED_VILLAGE_WELL_PREFIX,
} from '../../packages/simulation/src/inhabitedVillageScenario.js';
import {
  FLANKING_BUILDING_ID,
  FLANKING_TREE_ID,
} from '../../packages/simulation/src/flankingScenario.js';
import {
  RIVERBANK_PORT_NORTH_WAREHOUSE_ID,
  RIVERBANK_PORT_SCENARIO_ID,
  RIVERBANK_PORT_SOUTH_WAREHOUSE_ID,
} from '../../packages/simulation/src/riverbankPortScenario.js';
import { GORGE_TRUNK_PREFIX } from '../../packages/simulation/src/woodedGorgeScenario.js';
import { COVER_ROUTE_BUILDING_ID } from '../../packages/simulation/src/coverRouteScenario.js';
import { BARRICADE_OBSTACLE_ID } from '../../packages/simulation/src/barricadeScenario.js';
import {
  arenaAppearance,
  createTerrainMeshes,
  SNOW_GROUND_COLOR,
  type ArenaArtKind,
} from './terrainMesh.js';
import { createCliffHamletArt, isCliffHamletObstacle } from './cliffHamletArt.js';
import {
  createCrossroadsInnArt,
  createFrankishEstateArt,
  createInhabitedVillageArt,
  createKnightsTowerStorehouseArt,
  createRiverbankWarehouseArt,
  isFrankishEstateObstacle,
} from './frankishEstateArt.js';
import { createFieldstoneWallArt } from './fieldstoneWallArt.js';
import { createOldCemeteryArt } from './oldCemeteryArt.js';
import { createRockShelterObstacleArt } from './rockShelterArt.js';
import { createTimberCausewayArt, createTimberCausewayParapetArt } from './bridgeFordArt.js';
import { createStoneWellArt, createTimberBarrierArt } from './arenaProps.js';
import { BattlefieldKeyboardCamera } from './keyboardCamera.js';
import { WeatherEffects, type WeatherVisualTelemetry } from './weatherEffects.js';
import { FireEffects, type FireVisualTelemetry } from './fireEffects.js';
import { TimberStructureVisuals, type StructureVisualTelemetry } from './timberStructureVisuals.js';
import { AnimalVisuals, type AnimalVisualTelemetry, type HorseTackRole } from './animalVisuals.js';
import { GroundPackVisuals } from './groundPackVisuals.js';
import { GroundShieldVisuals } from './groundShieldVisuals.js';
import { GroundWeaponVisuals } from './groundWeaponVisuals.js';
import { VehicleVisuals } from './vehicleVisuals.js';
import {
  CART_DRIVER_IDLE_CYCLE_TICKS,
  CART_REIN_SIDES,
  CartDrivingReins,
  applyHillDriverMantle,
  cartDriverPosition,
  cartReinPath,
  visibleCartDrivers,
  type CartDriverSeat,
} from './cartDriver.js';
import { FerryVisuals } from './ferryVisuals.js';
import {
  WalkableStructureVisuals,
  type WalkableStructureVisualTelemetry,
} from './walkableStructureVisuals.js';
import { applyWarriorAppearance } from './warriorAppearance.js';
import { adaptFittedWarriorGear, createStowedSpear } from './fittedWarriorGear.js';
import { loadWarriorContainer, WarriorRig, type WarriorRigSnapshot } from './warriorRig.js';
import { WoundVisuals, type FigureWoundMarks } from './woundVisuals.js';
import { WoundTrailVisuals } from './woundTrailVisuals.js';
import {
  initialWarriorPoseState,
  poseTransitionTick,
  showingMeleeContact,
  updateWarriorPose,
  type WarriorClip,
  type WarriorPoseInput,
  type WarriorPoseState,
} from './warriorPose.js';
export type { StructureVisualTelemetry } from './timberStructureVisuals.js';
export type { AnimalVisualTelemetry } from './animalVisuals.js';
export type { WalkableStructureVisualTelemetry } from './walkableStructureVisuals.js';
import type { RoutePreview, RoutePreviewPoint } from '../command/routePreview.js';
import { createGraphicsEngine } from '../graphics/engine.js';
import { RenderDiagnostics, type RenderQualificationSnapshot } from './renderDiagnostics.js';
import type { FoleyListener } from './foley/index.js';
import { RigidShieldBatches, type RigidShieldHandle } from './rigidShieldBatches.js';
import { DogLead, holdsDogLead } from './dogLead.js';
import {
  dromedaryHandlerArt,
  isDromedaryHandlerArt,
  type DromedaryHandlerArt,
} from './dromedaryHandlerArt.js';
import { DromedaryLead, observedDromedaryTeam, usesDromedaryHandlerArt } from './dromedaryLead.js';
import {
  type EstimateOverlayInput,
  SightOverlay,
  type SightOverlayTelemetry,
} from './sightOverlay.js';
export type { SightOverlayTelemetry } from './sightOverlay.js';
import { HeardSoundVisuals, type HeardSoundVisualTelemetry } from './heardSoundVisuals.js';
export type { HeardSoundVisualTelemetry } from './heardSoundVisuals.js';

const GUARD_OFFSET = -0.058;

function usesCliffHamletArt(scenarioId: string | undefined): boolean {
  return scenarioId === 'cliff-hamlet' || scenarioId === HAMLET_YARD_SCENARIO_ID;
}

/** Art assignments for built-in drills with a designated, initially unmounted horse. */
function hasAuthoredRidingTack(scenarioId: string, horseId: string): boolean {
  if (scenarioId.startsWith('m5-combined-skirmish-'))
    return horseId === 'reed-mount-1' || horseId === 'hill-mount-1';
  if (scenarioId.startsWith('mounted-passage-'))
    return horseId === 'reed-south-horse' || horseId === 'reed-north-horse';
  return (
    horseId === 'reed-mount-1' &&
    (scenarioId.startsWith('mounted-horses-') ||
      scenarioId.startsWith('mounted-charge-') ||
      scenarioId === 'mounted-ford' ||
      scenarioId.startsWith('mounted-ford-'))
  );
}

/** Draft horses keep their collar and traces between hitches. */
function hasAuthoredDraftHarness(scenarioId: string, horseId: string): boolean {
  if (scenarioId.startsWith('m5-combined-skirmish-'))
    return horseId === 'reed-cart-horse' || horseId === 'hill-carriage-horse';
  return scenarioId.startsWith('draft-') && horseId === 'draft-horse-1';
}

export type BattlefieldCameraPreset = 'overview' | 'focus' | 'close';
export interface BattlefieldCommandInput {
  readonly contextual: boolean;
  readonly selectedGroupIds: readonly string[];
  readonly canPlaceWaypoint: boolean;
  readonly unavailableMoveSupportIds: readonly string[];
  readonly canSetFacing: boolean;
  readonly canTargetEnemy: boolean;
  readonly canTargetMount: boolean;
  readonly availableMountIds: readonly string[];
}

const INSPECTION_INPUT: BattlefieldCommandInput = {
  contextual: false,
  selectedGroupIds: [],
  canPlaceWaypoint: false,
  unavailableMoveSupportIds: [],
  canSetFacing: false,
  canTargetEnemy: false,
  canTargetMount: false,
  availableMountIds: [],
};

interface BattlefieldCallbacks {
  onSelectEntity(entityId: string): void;
  onSelectEntities(entityIds: readonly string[]): void;
  onAttackEntity(entityId: string, clickedAt: number): void;
  onMountEntity(entityId: string): void;
  onMove(destination: BattlefieldMoveTarget, gesture?: BattlefieldMoveGesture): void;
  onRemoveWaypoint(index: number, preview: RoutePreview): void;
  onProjectedOwnEntity(projection: ProjectedOwnEntity | null): void;
  onProjectedMoveDestination(destination: BattlefieldMoveTarget | null): void;
  onRoutePreviewTelemetry(telemetry: RoutePreviewTelemetry | null): void;
  onVisibleCount(count: number): void;
  onContactVisual(telemetry: ContactVisualTelemetry): void;
  onTerrainVisual(telemetry: TerrainVisualTelemetry | null): void;
  onProjectileVisual(telemetry: ProjectileVisualTelemetry): void;
  onWeatherVisual(telemetry: WeatherVisualTelemetry | null): void;
  onFireVisual(telemetry: FireVisualTelemetry): void;
  onStructureVisual(telemetry: StructureVisualTelemetry): void;
  onWalkableStructureVisual(telemetry: WalkableStructureVisualTelemetry): void;
  onAnimalVisual(telemetry: AnimalVisualTelemetry): void;
  onSightVisual(telemetry: SightOverlayTelemetry): void;
  onHeardSoundVisual(telemetry: HeardSoundVisualTelemetry): void;
  onFoleyListener(listener: FoleyListener): void;
}

export interface BattlefieldMoveTarget extends GroundPointMeters {
  y?: number;
  surfaceId?: string;
}

export interface BattlefieldMoveGesture {
  readonly appendWaypoint?: boolean;
  readonly facingRadians?: FacingRadians;
}

interface WaypointHit {
  index: number;
  editKey: string;
  preview: RoutePreview;
}

interface PointerPress {
  x: number;
  y: number;
  button: number;
  id: number;
  dragged: boolean;
  appendWaypoint: boolean;
  plainLeft: boolean;
  shiftedGround: boolean;
  reserved: boolean;
  marquee: boolean;
  waypointHit?: WaypointHit;
  facingAnchor?: BattlefieldMoveTarget & { y: number };
}

type PointerTarget =
  | { kind: 'friendly' | 'enemy' | 'horse'; entityId: string }
  | { kind: 'waypoint'; waypoint: WaypointHit }
  | { kind: 'surface' }
  | { kind: 'blocked' };

export interface ProjectedOwnEntity {
  entityId: string;
  weaponKind: MeleeWeaponProfile['kind'] | 'bow';
  daggerMeshVisible?: boolean;
  warriorArt?: WarriorArt;
  xRatio: number;
  yRatio: number;
  cameraPosition: { x: number; y: number; z: number };
  pose?: { clip: string; progress: number; pitch: number; tick: number; detail: WarriorDetail };
}

export interface ProjectileVisualTelemetry {
  count: number;
  observedTick?: number;
  first?: { projectileId: string; x: number; y: number; z: number };
}

export interface ContactVisualTelemetry {
  lastSeen: number;
  enemyMeshes: number;
  enemyShadowCasters: number;
  pickableContacts: number;
  firstVisibleEnemy?: { entityId: string; xRatio: number; yRatio: number };
  inspectedHorse?: { entityId: string; xRatio: number; yRatio: number };
  friendlyCloaks: number;
  highDetailWarriors: number;
  lowDetailWarriors: number;
  fallenWarriors: number;
}

export interface TerrainVisualTelemetry {
  art: ArenaArtKind;
  groundVertices: number;
  waterTriangles: number;
  vegetationMeshes: number;
  snowCoverFraction?: number;
  estateBuildings?: number;
}

export interface RoutePreviewTelemetry {
  kind: RoutePreview['kind'];
  waypointCount: number;
  facingArrowCount: number;
  endpoint: RoutePreview['destination'];
}

type WarriorDetail = 'high' | 'low';
const DOG_HANDLER_ART = { reed: 'green-axe-handler', hill: 'red-axe-handler' } as const;
type DogHandlerArt = (typeof DOG_HANDLER_ART)[keyof typeof DOG_HANDLER_ART];
type WarriorArt =
  | 'green-pike'
  | 'mounted-green-pike'
  | 'green-axe'
  | DromedaryHandlerArt
  | DogHandlerArt
  | 'green-bow'
  | 'green-sword'
  | 'red-pike'
  | 'mounted-red-pike'
  | 'red-axe'
  | 'red-bow'
  | 'red-sword'
  | 'cart-driver';
type ImportedWarriorAsset = WarriorArt | `${WarriorArt}-low`;

const IMPORTED_WARRIOR_FALLBACK: Partial<Record<WarriorArt, WarriorArt>> = {
  'mounted-green-pike': 'green-pike',
  'mounted-red-pike': 'red-pike',
  'green-axe-handler': 'green-axe',
  'green-axe-dromedary': 'green-bow',
  'red-axe-dromedary': 'green-bow',
  'red-axe-handler': 'red-axe',
};
export type WarriorCulture = 'norse' | 'frankish';
type KitFaction = 'reed' | 'hill';
interface WarriorSkinSource {
  art: WarriorArt;
  detail: WarriorDetail;
  container: AssetContainer;
}
type WarriorDefaults = Record<KitFaction, WarriorSkinSource>;
type RenderQualificationHost = {
  reset?: () => void;
  snapshot?: () => RenderQualificationSnapshot;
};
type QualificationWindow = Window & {
  __shieldwallRenderQualification?: RenderQualificationHost;
};

interface FigureSkin {
  art: WarriorArt;
  detail: WarriorDetail;
  sourceContainer: AssetContainer;
  rootNodes: Node[];
  animations: AnimationGroup[];
  skeletons: Skeleton[];
  equipmentNodes: Node[];
  meshes: Mesh[];
  leaderCloakMeshes: Mesh[];
  rig: WarriorRig;
  nockedArrow?: Mesh;
  rigidShield?: RigidShieldHandle;
  reinGrip?: TransformNode;
  leadGrip?: TransformNode;
  woundMarks?: FigureWoundMarks;
}

function handlingPose(clip: WarriorClip): boolean {
  return clip === 'Idle' || clip === 'March';
}

function isDogHandlerArt(art: WarriorArt | undefined): boolean {
  return art === DOG_HANDLER_ART.reed || art === DOG_HANDLER_ART.hill;
}

function showsHandlerShield(clip: WarriorClip): boolean {
  return clip.startsWith('Guard') || clip === 'Melee' || clip === 'Thrust' || clip === 'Block';
}

function showsWarriorGear(
  art: WarriorArt | undefined,
  gear: ReadonlySet<string>,
  name: string,
  clip: WarriorClip = 'Idle',
): boolean {
  // The scripted Water Delivery costume includes a cosmetic axe.
  if (isDromedaryHandlerArt(art)) return name === 'Body' || name === 'Axe';
  return gear.has(name) && (!isDogHandlerArt(art) || name !== 'Shield' || showsHandlerShield(clip));
}

function setLeaderCloakVisibility(skin: FigureSkin, own: boolean, leader: boolean): void {
  const visible = own && leader;
  for (const mesh of skin.leaderCloakMeshes) {
    mesh.setEnabled(visible);
    mesh.isPickable = visible;
  }
}

interface Figure {
  entityId: string;
  root: TransformNode;
  skin: FigureSkin;
  own: boolean;
  kitFaction: KitFaction;
  equipmentKey: string;
  visibleGear: ReturnType<typeof visibleEquipment>;
  leader: boolean;
  stowedGear?: { shield: Mesh; sidearm: Mesh; bow: Mesh };
  pose: WarriorPoseState;
  poseTransition?: { from: WarriorRigSnapshot; tick: number; guardOffset?: number };
  lastPoseTick: number;
  mounted: boolean;
  ridingHorse: boolean;
  cartDriver?: CartDriverSeat;
  cartReins?: CartDrivingReins;
  leaderMarker?: Mesh;
  moraleMarker?: Mesh;
}

function isRiverbankPort(scenarioId: string | undefined): boolean {
  return (
    scenarioId === RIVERBANK_PORT_SCENARIO_ID ||
    scenarioId === `${RIVERBANK_PORT_SCENARIO_ID}-occupied`
  );
}

const FALLBACK_BOUNDS: ArenaBoundsMeters = { minX: -40, maxX: 40, minZ: -30, maxZ: 30 };
const DRAG_THRESHOLD_PIXELS = 6;
const ROUTE_HEIGHT_METERS = 0.11;
const WAYPOINT_DIAMETER_METERS = 1.15;
const WAYPOINT_RING_THICKNESS_METERS = 0.14;
const DESTINATION_MATCH_TOLERANCE_METERS = 0.01;
const ROUTE_POINT_EPSILON_SQUARED = 0.0025;
const FACING_ARROW_HEIGHT_METERS = 0.3;
const HIGH_DETAIL_ENTER_METERS = 18;
const HIGH_DETAIL_EXIT_METERS = 24;
const HIGH_DETAIL_WARRIOR_LIMIT = 24;
const DETAIL_CHANGES_PER_FRAME = 6;
const POSE_BLEND_TICKS = 4;
export function warriorCultureForRuleset(rulesetId?: string): WarriorCulture {
  return rulesetId === FRANKISH_RULESET_ID || rulesetId === FRANKISH_ARCHERS_RULESET_ID
    ? 'frankish'
    : 'norse';
}

export function warriorCultureForObservation(
  observation: Pick<FactionObservation, 'rulesetId'> | null,
): WarriorCulture | null {
  return observation ? warriorCultureForRuleset(observation.rulesetId) : null;
}

// Each side has a ready formation sculpt, including while its specialist kits stream.
// If a pike is unavailable, the faction's swordsman can carry substitute gear.
async function loadDefaultWarrior(
  scene: Scene,
  color: 'green' | 'red',
): Promise<WarriorSkinSource> {
  const load = async (art: WarriorArt): Promise<WarriorSkinSource> => {
    const response = await fetch(`/assets/${art}-low.glb`, { signal: AbortSignal.timeout(8000) });
    if (!response.ok) throw new Error(`Cannot load ${art} (${response.status})`);
    const container = await loadWarriorContainer(
      new Uint8Array(await response.arrayBuffer()),
      scene,
    );
    return { art, detail: 'low', container };
  };
  try {
    return await load(`${color}-pike`);
  } catch {
    return load(`${color}-sword`);
  }
}

type ObservedReaction = NonNullable<WarriorPoseInput['reaction']>;

function observedReactions(
  observation: FactionObservation | null,
): ReadonlyMap<string, ObservedReaction> {
  const reactions = new Map<string, ObservedReaction>();
  const remember = (entityId: string, tick: number, kind: ObservedReaction['kind']) => {
    const previous = reactions.get(entityId);
    if (!previous || tick > previous.tick || (tick === previous.tick && kind === 'hit'))
      reactions.set(entityId, { tick, kind });
  };
  for (const event of observation?.meleeEvents ?? []) {
    if (event.result === 'hit') remember(event.targetId, event.tick, 'hit');
    if (event.result === 'shield-block' || event.result === 'shield-deflect')
      remember(event.targetId, event.tick, 'block');
  }
  for (const event of observation?.rangedEvents ?? []) {
    if (event.kind !== 'impact' || !event.targetId) continue;
    if (event.result === 'body-hit') remember(event.targetId, event.tick, 'hit');
    if (event.result === 'shield-block') remember(event.targetId, event.tick, 'block');
  }
  return reactions;
}

function material(scene: Scene, name: string, color: Color3): StandardMaterial {
  const value = new StandardMaterial(name, scene);
  value.diffuseColor = color;
  value.specularColor = new Color3(0.06, 0.06, 0.06);
  value.roughness = 0.9;
  return value;
}

function boundsKey(bounds: ArenaBoundsMeters, obstacles: readonly ArenaObstacle[]): string {
  return JSON.stringify([bounds, obstacles]);
}

function sourceName(name: string): string {
  const separator = Math.max(name.lastIndexOf('-'), name.lastIndexOf('.'));
  return separator < 0 ? name : name.slice(separator + 1);
}

function descendants(nodes: readonly Node[]): Node[] {
  return nodes.flatMap((node) => [node, ...node.getDescendants(false)]);
}

function belongsToSourceNode(node: Node, name: string): boolean {
  for (let current: Node | null = node; current; current = current.parent) {
    if (sourceName(current.name) === name) return true;
  }
  return false;
}

function visibleEquipment(
  equipment: EquipmentLoadout | undefined,
  weaponState?: WeaponState,
  drivingCart = false,
): {
  key: string;
  nodes: ReadonlySet<string>;
  stowMelee: boolean;
  stowBow: boolean;
  stowWeapon: boolean;
  shieldKit: boolean;
  weaponKind: MeleeWeaponProfile['kind'];
  drivingCart: boolean;
  arrowLength?: number;
} {
  if (drivingCart)
    return {
      key: 'cart-driver',
      nodes: new Set(['Body']),
      stowMelee: false,
      stowBow: false,
      stowWeapon: false,
      shieldKit: false,
      weaponKind: 'spear',
      drivingCart,
    };
  const weapon = equipment ? getWeaponProfile(equipment.weaponProfileId) : undefined;
  const shieldKit = !equipment || getShieldProfile(equipment.shieldProfileId) !== undefined;
  const shieldVisible = shieldKit && equipment?.shieldMissing !== true;
  const weaponNode = weapon ? `${weapon.kind[0].toUpperCase()}${weapon.kind.slice(1)}` : 'Spear';
  const ranged = equipment?.ranged !== undefined;
  const bowInHand = ranged && weaponState?.mode === 'bow';
  const switching = ranged && weaponState?.mode === 'switching';
  const stowMelee = bowInHand || switching;
  const stowBow = ranged && !bowInHand;
  const stowWeapon = stowMelee && equipment?.weaponMissing !== true;
  const nodes = new Set(['Body']);
  if (ranged) nodes.add('Quiver');
  if (bowInHand) nodes.add('Bow');
  if (stowMelee) {
    if (shieldVisible) nodes.add('StowedShield');
    if (stowWeapon && weapon?.kind === 'sword') nodes.add('StowedSword');
  } else {
    if (!equipment?.weaponMissing) nodes.add(weaponNode);
    if (shieldVisible) nodes.add('Shield');
  }
  return {
    key: [weaponNode, ...nodes, ...(equipment?.weaponMissing ? ['EmptyWeaponHand'] : [])].join('|'),
    nodes,
    stowMelee,
    stowBow,
    stowWeapon,
    shieldKit,
    weaponKind: weapon?.kind ?? 'spear',
    drivingCart,
    ...(equipment?.ranged
      ? { arrowLength: getArrowProfile(equipment.ranged.arrowProfileId)?.lengthMeters ?? 0.78 }
      : {}),
  };
}

export class BattlefieldScene {
  private readonly engine: import('@babylonjs/core').AbstractEngine;
  private readonly scene: Scene;
  private readonly camera: ArcRotateCamera;
  private readonly keyboardCamera: BattlefieldKeyboardCamera;
  private readonly figures = new Map<string, Figure>();
  private readonly dogLeads = new Map<string, DogLead>();
  private dromedaryLead?: DromedaryLead;
  private dromedaryTeam?: ReturnType<typeof observedDromedaryTeam>;
  private ownedDogHandlers = new Set<string>();
  private readonly lastSeen = new Map<string, Mesh>();
  private readonly impactMarkers = new Map<string, Mesh>();
  private readonly arrowMeshes = new Map<string, Mesh>();
  private readonly selectionRings = new Map<string, Mesh>();
  private readonly arenaRoot: TransformNode;
  private readonly obstacleRoot: TransformNode;
  private firelightWallCasters?: Mesh[];
  private readonly selectedMaterial: StandardMaterial;
  private readonly groupMaterial: StandardMaterial;
  private readonly hoverRing: Mesh;
  private readonly friendlyHoverMaterial: StandardMaterial;
  private readonly attackMaterial: StandardMaterial;
  private readonly routingMaterial: StandardMaterial;
  private readonly recoveryMaterial: StandardMaterial;
  private readonly gearWood: StandardMaterial;
  private readonly gearLeather: StandardMaterial;
  private leadLeather?: StandardMaterial;
  private readonly arrowMaterial: StandardMaterial;
  private readonly destinationMarker: TransformNode;
  private readonly routeRoot: TransformNode;
  private readonly formationRouteMaterial: StandardMaterial;
  private readonly singleFileRouteMaterial: StandardMaterial;
  private readonly blockedWaypointMaterial: StandardMaterial;
  private readonly facingArrow: Mesh;
  private readonly shadows: ShadowGenerator;
  private readonly rigidShieldBatches: RigidShieldBatches;
  private readonly woundVisuals: WoundVisuals;
  private readonly woundTrails: WoundTrailVisuals;
  private readonly weather: WeatherEffects;
  private readonly fire: FireEffects;
  private readonly structures: TimberStructureVisuals;
  private readonly walkableStructures: WalkableStructureVisuals;
  private readonly sightOverlay: SightOverlay;
  private readonly heardSounds: HeardSoundVisuals;
  private heardSoundsVisible = true;
  private tracksHeardSounds = false;
  private animals?: AnimalVisuals;
  private groundPacks?: GroundPackVisuals;
  private groundWeapons?: GroundWeaponVisuals;
  private groundShields?: GroundShieldVisuals;
  private vehicles?: VehicleVisuals;
  private ferries?: FerryVisuals;
  private readonly resizeObserver: ResizeObserver;
  private readonly renderDiagnostics?: RenderDiagnostics;
  private readonly engineInstrumentation?: EngineInstrumentation;
  private readonly qualificationHost?: RenderQualificationHost;
  private qualificationReset?: () => void;
  private qualificationSnapshot?: () => RenderQualificationSnapshot;
  private gpuCountAtReset = 0;
  private gpuTotalAtReset = 0;
  private observation: FactionObservation | null = null;
  private selectedGroupId = '';
  private selectedEntityId: string | null = null;
  private routePreview: RoutePreview | null = null;
  private moveDestination: BattlefieldMoveTarget | null = null;
  private projectileTelemetry: ProjectileVisualTelemetry = { count: 0 };
  private routeGeometryKey = '';
  private readonly waypointMarkers = new Map<AbstractMesh, number>();
  private terrain: Mesh | null = null;
  private terrainModel?: TerrainModel;
  private vegetationMeshes: readonly Mesh[] = [];
  private authoredCanopy: Mesh | null = null;
  private terrainVisual: TerrainVisualTelemetry | null = null;
  private updateTerrainSnowCover?: (snowDepthMillimeters: number | undefined) => number;
  private weatherVisual: WeatherVisualTelemetry | null = null;
  private fireVisual: FireVisualTelemetry = {
    effects: 0,
    flames: 0,
    smoke: 0,
    meshes: 0,
    warmLights: 0,
    phase: 0,
  };
  private structureVisual: StructureVisualTelemetry = {
    structures: 0,
    meshes: 0,
    pickableMeshes: 0,
    shadowCasters: 0,
    debrisMeshes: 0,
  };
  private walkableStructureVisual: WalkableStructureVisualTelemetry = {
    platforms: 0,
    stairs: 0,
    meshes: 0,
    pickableMeshes: 0,
    shadowCasters: 0,
  };
  private currentTerrainKey = '';
  private arenaArt: ArenaArtKind = 'meadow';
  private currentObstacleKey = '';
  private disposed = false;
  private readonly importedWarriorAssets = new Map<
    ImportedWarriorAsset,
    { request?: AbortController; container?: AssetContainer }
  >();
  private pointerDown: PointerPress | null = null;
  private commandInput = INSPECTION_INPUT;
  private readonly marquee: HTMLDivElement;
  private hoverPointer: { x: number; y: number; plain: boolean } | null = null;
  private inspectedAnimalId?: string;
  private hoverUpdatePending = false;
  private projectionPending = false;
  private figureDetailDirty = false;
  private foleyListenerDirty = true;
  private reducedEffects = false;
  private simplerDistantShadows = false;

  private constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly warriorDefaults: WarriorDefaults,
    private readonly callbacks: BattlefieldCallbacks,
    private readonly warriorCulture: WarriorCulture,
    private readonly spearmanArtPreview: boolean,
    private readonly dromedaryHandlerArt: DromedaryHandlerArt,
    qualificationHost?: RenderQualificationHost,
  ) {
    this.scene = warriorDefaults.reed.container.scene;
    this.woundVisuals = new WoundVisuals(this.scene);
    this.woundTrails = new WoundTrailVisuals(this.scene);
    for (const { art, container } of Object.values(warriorDefaults)) {
      this.importedWarriorAssets.set(`${art}-low`, { container });
    }
    this.engine = this.scene.getEngine();
    this.scene.doNotHandleCursors = true;
    this.scene.skipPointerMovePicking = true;
    if (qualificationHost) {
      this.qualificationHost = qualificationHost;
      this.renderDiagnostics = new RenderDiagnostics();
      this.engineInstrumentation = new EngineInstrumentation(this.engine);
      this.engineInstrumentation.captureGPUFrameTime = true;
    }
    this.scene.clearColor = new Color4(0.54, 0.66, 0.71, 1);

    this.camera = new ArcRotateCamera(
      'battlefield-camera',
      -Math.PI / 2,
      0.82,
      72,
      Vector3.Zero(),
      this.scene,
    );
    this.camera.lowerBetaLimit = 0.18;
    this.camera.upperBetaLimit = 1.38;
    this.camera.lowerRadiusLimit = spearmanArtPreview ? 0.48 : 5;
    if (spearmanArtPreview) this.camera.minZ = 0.04;
    this.camera.upperRadiusLimit = 180;
    this.camera.wheelDeltaPercentage = 0.012;
    this.camera.panningSensibility = 75;
    this.camera.panningAxis = new Vector3(1, 0, 1);
    this.scene.collisionsEnabled = true;
    this.camera.checkCollisions = true;
    this.camera.collisionRadius = new Vector3(0.25, 0.25, 0.25);
    this.camera.attachControl(canvas, false);

    const ambient = new HemisphericLight('battlefield-sky', new Vector3(0, 1, 0), this.scene);
    ambient.intensity = 0.72;
    ambient.groundColor = new Color3(0.25, 0.28, 0.22);
    const sun = new DirectionalLight('battlefield-sun', new Vector3(-0.45, -1, 0.35), this.scene);
    sun.intensity = 0.86;
    sun.position = new Vector3(36, 80, -28);
    this.shadows = new ShadowGenerator(1024, sun);
    this.shadows.usePercentageCloserFiltering = true;
    this.shadows.filteringQuality = ShadowGenerator.QUALITY_MEDIUM;
    this.shadows.bias = spearmanArtPreview ? 0.00015 : 0.0015;
    this.shadows.normalBias = spearmanArtPreview ? 0.009 : 0.025;
    this.shadows.setDarkness(0.32);
    const shadowMap = this.shadows.getShadowMap();
    if (shadowMap) {
      shadowMap.refreshRate = RenderTargetTexture.REFRESHRATE_RENDER_ONCE;
      // Fit to the current casters when drawing the map and reuse that fit when sampling it.
      sun.autoUpdateExtends = false;
      shadowMap.onBeforeBindObservable.add(() => {
        sun.autoUpdateExtends = true;
      });
      shadowMap.onAfterUnbindObservable.add(() => {
        sun.autoUpdateExtends = false;
      });
      // Fall back to automatic fitting if Babylon replaces this target.
      shadowMap.onDisposeObservable.add(() => {
        sun.autoUpdateExtends = true;
      });
      shadowMap.onAfterRenderObservable.add(() => this.renderDiagnostics?.recordShadowMapRender());
    }
    this.rigidShieldBatches = new RigidShieldBatches(this.engine.isWebGPU, shadowMap);
    if (this.renderDiagnostics) this.resetRenderDiagnostics();
    this.weather = new WeatherEffects(this.scene, ambient, sun);
    this.fire = new FireEffects(this.scene);
    this.structures = new TimberStructureVisuals(this.scene, this.shadows);
    this.walkableStructures = new WalkableStructureVisuals(this.scene, this.shadows);
    this.sightOverlay = new SightOverlay(this.scene);
    this.heardSounds = new HeardSoundVisuals(this.scene);
    this.camera.onViewMatrixChangedObservable.add(() => {
      this.figureDetailDirty = true;
      this.foleyListenerDirty = true;
      this.weatherVisual = this.weather.adaptToCamera(this.cameraClearanceMeters());
      this.fireVisual = this.fire.adaptToCamera(this.camera.radius);
      this.queueHoverUpdate();
      this.queueProjection();
    });
    this.engine.onContextRestoredObservable.add(() => {
      this.rigidShieldBatches.contextRestored();
      this.invalidateShadows();
    });

    this.arenaRoot = new TransformNode('arena-root', this.scene);
    this.obstacleRoot = new TransformNode('obstacle-root', this.scene);
    this.selectedMaterial = material(this.scene, 'selected-ring', new Color3(1, 0.79, 0.12));
    this.selectedMaterial.emissiveColor = new Color3(0.65, 0.38, 0.02);
    this.groupMaterial = material(this.scene, 'group-ring', new Color3(0.32, 0.77, 1));
    this.groupMaterial.emissiveColor = new Color3(0.04, 0.26, 0.5);
    this.hoverRing = MeshBuilder.CreateTorus(
      'hovered-warrior-ring',
      { diameter: 1.67, thickness: 0.12, tessellation: 24 },
      this.scene,
    );
    const hoverMaterial = material(this.scene, 'hover-ring', new Color3(1, 0.98, 0.78));
    hoverMaterial.disableLighting = true;
    hoverMaterial.emissiveColor = new Color3(1, 0.98, 0.78);
    this.friendlyHoverMaterial = hoverMaterial;
    this.attackMaterial = material(this.scene, 'attack-marker', new Color3(1, 0.43, 0.32));
    this.attackMaterial.disableLighting = true;
    this.attackMaterial.emissiveColor = new Color3(1, 0.43, 0.32);
    this.hoverRing.material = hoverMaterial;
    this.hoverRing.isPickable = false;
    this.hoverRing.setEnabled(false);
    this.routingMaterial = material(this.scene, 'routing-marker', new Color3(0.96, 0.34, 0.12));
    this.routingMaterial.emissiveColor = new Color3(0.5, 0.12, 0.04);
    this.recoveryMaterial = material(this.scene, 'recovery-marker', new Color3(0.36, 0.8, 0.61));
    this.recoveryMaterial.emissiveColor = new Color3(0.1, 0.3, 0.18);
    this.gearWood = material(this.scene, 'stowed-wood', new Color3(0.38, 0.24, 0.12));
    this.gearLeather = material(this.scene, 'stowed-leather', new Color3(0.24, 0.16, 0.1));
    this.arrowMaterial = material(this.scene, 'arrow-shaft', new Color3(0.85, 0.72, 0.45));
    this.arrowMaterial.emissiveColor = new Color3(0.18, 0.12, 0.05);
    this.destinationMarker = this.createDestinationMarker();
    this.routeRoot = new TransformNode('route-preview', this.scene);
    this.formationRouteMaterial = material(
      this.scene,
      'formation-route-material',
      new Color3(1, 0.72, 0.12),
    );
    this.formationRouteMaterial.emissiveColor = new Color3(0.58, 0.28, 0.01);
    this.singleFileRouteMaterial = material(
      this.scene,
      'single-file-route-material',
      new Color3(0.22, 0.9, 1),
    );
    this.singleFileRouteMaterial.emissiveColor = new Color3(0.03, 0.42, 0.55);
    this.blockedWaypointMaterial = material(
      this.scene,
      'blocked-waypoint',
      new Color3(1, 0.24, 0.14),
    );
    this.blockedWaypointMaterial.emissiveColor = new Color3(0.6, 0.09, 0.03);
    this.facingArrow = this.createFacingArrow('move-facing-gesture', hoverMaterial);
    this.facingArrow.setEnabled(false);

    this.keyboardCamera = new BattlefieldKeyboardCamera(this.canvas, this.camera);
    this.marquee = document.createElement('div');
    this.marquee.className = 'shieldwall-battlefield__marquee';
    this.marquee.hidden = true;
    this.marquee.setAttribute('aria-hidden', 'true');
    this.canvas.after(this.marquee);
    this.installPointerControls();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.canvas);
    this.scene.onBeforeRenderObservable.add(() => this.refreshCartReins());
    this.scene.onBeforeActiveMeshesEvaluationObservable.add(() => {
      this.refreshDogLeads();
      this.refreshDromedaryLead();
    });
    this.engine.runRenderLoop(() => {
      this.keyboardCamera.update(this.engine.getDeltaTime());
      const diagnostics = this.renderDiagnostics;
      if (!diagnostics) {
        this.updateFigureDetails();
        this.rigidShieldBatches.update();
        this.scene.render();
        this.publishFoleyListener();
        return;
      }
      let startedAt = performance.now();
      this.updateFigureDetails();
      this.rigidShieldBatches.update();
      diagnostics.recordTiming('lod', performance.now() - startedAt);
      const drawsBeforeRender = this.engine._drawCalls.current;
      startedAt = performance.now();
      this.scene.render();
      diagnostics.recordTiming('render', performance.now() - startedAt);
      const drawsAfterRender = this.engine._drawCalls.current;
      diagnostics.setSceneCounts({
        activeMeshes: this.scene.getActiveMeshes().length,
        drawCalls:
          drawsAfterRender >= drawsBeforeRender
            ? drawsAfterRender - drawsBeforeRender
            : drawsAfterRender,
        skeletons: this.scene.skeletons.length,
        shadowCasters: this.shadows.getShadowMap()?.renderList?.length ?? 0,
      });
      this.publishFoleyListener();
    });
  }

  static async create(
    canvas: HTMLCanvasElement,
    callbacks: BattlefieldCallbacks,
    culture: WarriorCulture,
    spearmanArtPreview = false,
  ): Promise<BattlefieldScene> {
    const qualificationHost = (window as QualificationWindow).__shieldwallRenderQualification;
    const query = new URLSearchParams(window.location.search);
    const preference = query.get('renderer') === 'webgl' ? 'webgl' : 'auto';
    const { engine } = await createGraphicsEngine(canvas, preference);
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    try {
      const [reed, hill] = await Promise.all([
        loadDefaultWarrior(scene, 'green'),
        loadDefaultWarrior(scene, 'red'),
      ]);
      const battlefield = new BattlefieldScene(
        canvas,
        { reed, hill },
        callbacks,
        culture,
        spearmanArtPreview,
        dromedaryHandlerArt(query),
        qualificationHost,
      );
      battlefield.resize();
      battlefield.publishRenderDiagnostics();
      return battlefield;
    } catch (error) {
      scene.dispose();
      engine.dispose();
      throw error;
    }
  }

  setObservation(observation: FactionObservation | null): void {
    if (this.disposed) return;
    const diagnostics = this.renderDiagnostics;
    const startedAt = diagnostics ? performance.now() : 0;
    diagnostics?.beginPoseBatch();
    if (observation?.battleId !== this.observation?.battleId) {
      this.dromedaryLead?.dispose();
      this.dromedaryLead = undefined;
      for (const figure of this.figures.values()) this.disposeFigure(figure);
      this.figures.clear();
      this.animals?.dispose();
      this.animals = undefined;
      this.groundPacks?.dispose();
      this.groundPacks = undefined;
      this.groundWeapons?.dispose();
      this.groundWeapons = undefined;
      this.groundShields?.dispose();
      this.groundShields = undefined;
      this.vehicles?.dispose();
      this.vehicles = undefined;
      this.ferries?.dispose();
      this.ferries = undefined;
    }
    this.observation = observation;
    this.dromedaryTeam = observedDromedaryTeam(observation);
    this.ownedDogHandlers = new Set(
      observation?.warDogs?.map(({ handlerEntityId }) => handlerEntityId),
    );
    this.figureDetailDirty = true;
    const bounds = observation?.arenaBoundsMeters ?? FALLBACK_BOUNDS;
    const obstacles = observation?.obstacles ?? [];
    const observedStructures = observation?.structures ?? [];
    this.updateArena(
      bounds,
      obstacles,
      observedStructures.map(({ obstacle }) => obstacle.obstacleId),
      observation?.terrain,
      observation?.battleId,
      observation?.scenarioId,
    );
    if (this.updateTerrainSnowCover && this.terrainVisual) {
      this.terrainVisual = {
        ...this.terrainVisual,
        snowCoverFraction: this.updateTerrainSnowCover(
          observation?.environment?.snowDepthMillimeters,
        ),
      };
    }
    this.structureVisual = this.structures.update(observedStructures, obstacles);
    this.walkableStructureVisual = this.walkableStructures.update(
      observation?.walkableStructure,
      bounds,
      observation?.scenarioId === 'split-rock-shelter',
      supportsRaisedBridgeRuleset(observation?.rulesetId) ? this.terrainModel : undefined,
    );
    this.updateHeardSounds();
    if (observation?.animalContacts !== undefined) {
      const tackRoles = new Map<string, HorseTackRole>();
      const seatedRiders = new Map<string, string>();
      for (const { entityId, species, visibility, activity } of observation.animalContacts) {
        if (species !== 'horse' || visibility !== 'visible') continue;
        if (activity === 'ridden') tackRoles.set(entityId, 'riding');
        else if (activity === 'pulling') tackRoles.set(entityId, 'draft');
        else if (hasAuthoredRidingTack(observation.scenarioId, entityId))
          tackRoles.set(entityId, 'riding');
        else if (hasAuthoredDraftHarness(observation.scenarioId, entityId))
          tackRoles.set(entityId, 'draft');
      }
      for (const { horseEntityId, riderEntityId, phase } of observation.mounts ?? []) {
        tackRoles.set(horseEntityId, 'riding');
        if (phase === 'mounted' || phase === 'dismounting')
          seatedRiders.set(horseEntityId, riderEntityId);
      }
      for (const { horseEntityId, phase } of observation.harnesses ?? [])
        if (phase !== 'awaiting-landing') tackRoles.set(horseEntityId, 'draft');
      const collaredDogs =
        observation.warDogs && new Set(observation.warDogs.map(({ dogEntityId }) => dogEntityId));
      this.animals ??= new AnimalVisuals(
        this.scene,
        this.shadows,
        (telemetry, horseVerticalOffsetChanged) => {
          this.callbacks.onAnimalVisual(telemetry);
          if (horseVerticalOffsetChanged) {
            // Fitted footing can settle a horse while paused. Reposition its rider and shafts.
            queueMicrotask(() => this.setObservation(this.observation));
          }
        },
        (riderId) =>
          this.figures.get(riderId)?.skin.reinGrip?.computeWorldMatrix(true).getTranslation(),
        (x, z) => this.terrainModel?.sample({ x, z })?.heightMeters,
      );
      this.callbacks.onAnimalVisual(
        this.animals.update(observation.animalContacts, tackRoles, seatedRiders, collaredDogs),
      );
    }
    if (observation?.groundPackContacts !== undefined) {
      this.groundPacks ??= new GroundPackVisuals(this.scene, this.shadows);
      this.groundPacks.update(observation.groundPackContacts);
    }
    if (observation?.groundWeapons !== undefined) {
      this.groundWeapons ??= new GroundWeaponVisuals(this.scene);
      this.groundWeapons.update(observation.groundWeapons);
    }
    if (observation?.groundShields?.length) {
      this.groundShields ??= new GroundShieldVisuals(this.scene, this.shadows);
    }
    this.groundShields?.update(observation?.groundShields);
    if (observation?.vehicleContacts !== undefined) {
      this.vehicles ??= new VehicleVisuals(this.scene, this.shadows, () => {
        queueMicrotask(() => this.setObservation(this.observation));
      });
      this.vehicles.update(
        observation.vehicleContacts,
        observation.animalContacts ?? [],
        observation.harnesses ?? [],
        (id) => this.animals?.horseBobMeters(id) ?? 0,
      );
    }
    if (observation?.ferryContacts !== undefined) {
      this.ferries ??= new FerryVisuals(this.scene, this.shadows);
      this.ferries.update(
        observation.ferryContacts,
        observation.ferryLandings ?? [],
        observation.ferryCargoContacts ?? [],
        observation.ferryCorridors ?? [],
        observation.ferryRescue,
      );
    }
    const effectTick =
      observation?.battleOutcome && observation.battleOutcome.status !== 'ongoing'
        ? observation.battleOutcome.resolvedTick
        : (observation?.tick ?? 0);
    this.woundTrails.update(observation?.ownBloodMarks, effectTick, this.terrainModel);
    this.weatherVisual = this.weather.update(
      effectTick,
      observation?.environment,
      bounds,
      this.cameraClearanceMeters(),
      this.reducedEffects,
    );
    this.fireVisual = this.fire.update(
      observation?.fireEffects ?? [],
      effectTick,
      this.reducedEffects,
      this.firelightWallCasters && [
        ...this.firelightWallCasters,
        ...this.structures.visibleSolidCasters(),
      ],
    );

    const reactions = observedReactions(observation);
    const observedStrikes =
      observation &&
      (supportsMeleeCadence(observation.rulesetId) ||
        observation.scenarioId.startsWith(`${WOUND_INTERRUPTION_SCENARIO_ID}-`))
        ? new Map(observation.meleeEvents?.map(({ attackerId, tick }) => [attackerId, tick]))
        : undefined;
    const observedArrowReleases = observation?.scenarioId.startsWith(
      `${BOW_WOUND_INTERRUPTION_SCENARIO_ID}-`,
    )
      ? new Map(
          observation.rangedEvents?.flatMap((event) =>
            event.kind === 'release' && event.shooterId
              ? [[event.shooterId, event.tick] as const]
              : [],
          ),
        )
      : undefined;
    const horseRiderIds = new Set(
      (observation?.mounts ?? [])
        .filter(({ phase }) => phase === 'mounted' || phase === 'dismounting')
        .map(({ riderEntityId }) => riderEntityId),
    );
    const mountedRiderIds = new Set(horseRiderIds);
    for (const { driverEntityId, phase } of observation?.harnesses ?? []) {
      if (phase === 'harnessed' || phase === 'unharnessing' || phase === 'awaiting-landing')
        mountedRiderIds.add(driverEntityId);
    }
    const mountedRiderBob = new Map(
      (observation?.mounts ?? []).flatMap(({ riderEntityId, horseEntityId, phase }) => {
        if (phase !== 'mounted' && phase !== 'dismounting') return [];
        const bob = this.animals?.horseBobMeters(horseEntityId) ?? 0;
        return bob ? [[riderEntityId, bob] as const] : [];
      }),
    );
    const cartDrivers = visibleCartDrivers(
      observation,
      (id) => this.vehicles?.hasFittedCart(id) === true,
    );
    const settled =
      observation?.battleOutcome !== undefined && observation.battleOutcome.status !== 'ongoing';
    const expectedFigures = new Set<string>();
    const expectedLastSeen = new Set<string>();
    for (const entity of observation?.ownEntities ?? []) {
      expectedFigures.add(entity.entityId);
      this.updateOwnFigure(
        entity,
        reactions.get(entity.entityId),
        settled,
        mountedRiderIds.has(entity.entityId),
        horseRiderIds.has(entity.entityId),
        mountedRiderBob.get(entity.entityId) ?? 0,
        cartDrivers.get(entity.entityId),
        observedStrikes,
        observedArrowReleases,
      );
    }
    for (const contact of observation?.enemyContacts ?? []) {
      if (contact.visibility === 'visible') {
        expectedFigures.add(contact.entityId);
        this.updateEnemyFigure(
          contact,
          reactions.get(contact.entityId),
          settled,
          mountedRiderIds.has(contact.entityId),
          horseRiderIds.has(contact.entityId),
          mountedRiderBob.get(contact.entityId) ?? 0,
          cartDrivers.get(contact.entityId),
          observedStrikes,
          observedArrowReleases,
        );
      } else {
        expectedLastSeen.add(contact.entityId);
        this.updateLastSeen(contact);
      }
    }
    for (const [entityId, figure] of this.figures) {
      if (!expectedFigures.has(entityId)) {
        this.disposeFigure(figure);
        this.figures.delete(entityId);
      }
    }
    for (const [entityId, marker] of this.lastSeen) {
      if (!expectedLastSeen.has(entityId)) {
        marker.dispose(false, true);
        this.lastSeen.delete(entityId);
      }
    }
    this.refreshDogLeads();
    this.refreshDromedaryLead();
    this.updateSelectionRings();
    this.queueHoverUpdate();
    this.updateImpactMarkers(observation);
    this.updateProjectiles(observation);
    this.invalidateShadows();
    this.queueProjection();
    diagnostics?.endPoseBatch();
    diagnostics?.recordTiming('observation', performance.now() - startedAt);
  }

  private updateImpactMarkers(observation: FactionObservation | null): void {
    const active = new Set<string>();
    for (const event of observation?.meleeEvents ?? []) {
      if (!event.contactPositionMeters || (observation?.tick ?? 0) - event.tick > 12) continue;
      const key = `${event.tick}:${event.attackerId}`;
      active.add(key);
      if (this.impactMarkers.has(key)) continue;
      const marker = MeshBuilder.CreateSphere(
        `impact-${key}`,
        { diameter: 0.13, segments: 8 },
        this.scene,
      );
      marker.material = material(
        this.scene,
        `impact-material-${key}`,
        event.result === 'hit' ? new Color3(0.9, 0.22, 0.14) : new Color3(0.95, 0.78, 0.3),
      );
      marker.position.copyFromFloats(
        event.contactPositionMeters.x,
        event.contactPositionMeters.y,
        event.contactPositionMeters.z,
      );
      marker.isPickable = false;
      this.impactMarkers.set(key, marker);
    }
    for (const event of observation?.rangedEvents ?? []) {
      if (event.kind !== 'impact' || (observation?.tick ?? 0) - event.tick > 12) continue;
      const key = event.eventId;
      active.add(key);
      if (this.impactMarkers.has(key)) continue;
      const marker = MeshBuilder.CreateSphere(
        `impact-${key}`,
        { diameter: 0.13, segments: 8 },
        this.scene,
      );
      marker.material = material(
        this.scene,
        `impact-material-${key}`,
        event.result === 'body-hit' ? new Color3(0.9, 0.22, 0.14) : new Color3(0.95, 0.78, 0.3),
      );
      marker.position.copyFromFloats(
        event.positionMeters.x,
        event.positionMeters.y,
        event.positionMeters.z,
      );
      marker.isPickable = false;
      this.impactMarkers.set(key, marker);
    }
    for (const [key, marker] of this.impactMarkers) {
      if (active.has(key)) continue;
      marker.dispose(false, true);
      this.impactMarkers.delete(key);
    }
  }

  private updateProjectiles(observation: FactionObservation | null): void {
    const active = new Set<string>();
    let first: ProjectileVisualTelemetry['first'];
    for (const arrow of observation?.projectiles ?? []) {
      active.add(arrow.projectileId);
      const length = getArrowProfile(arrow.arrowProfileId)?.lengthMeters ?? 0.78;
      let mesh = this.arrowMeshes.get(arrow.projectileId);
      if (!mesh) {
        mesh = MeshBuilder.CreateCylinder(
          `arrow-${arrow.projectileId}`,
          { height: length, diameter: 0.035, tessellation: 6 },
          this.scene,
        );
        mesh.material = this.arrowMaterial;
        mesh.isPickable = false;
        this.arrowMeshes.set(arrow.projectileId, mesh);
      }
      const direction = new Vector3(
        arrow.velocityMetersPerSecond.x,
        arrow.velocityMetersPerSecond.y,
        arrow.velocityMetersPerSecond.z,
      );
      if (direction.lengthSquared() > 0) {
        direction.normalize();
        const axis = Vector3.Cross(Vector3.Up(), direction);
        const dot = Math.max(-1, Math.min(1, Vector3.Dot(Vector3.Up(), direction)));
        mesh.rotationQuaternion =
          axis.lengthSquared() > 1e-10
            ? Quaternion.RotationAxis(axis.normalize(), Math.acos(dot))
            : Quaternion.RotationAxis(Vector3.Right(), dot < 0 ? Math.PI : 0);
      }
      mesh.position.copyFromFloats(
        arrow.positionMeters.x - (direction.x * length) / 2,
        arrow.positionMeters.y - (direction.y * length) / 2,
        arrow.positionMeters.z - (direction.z * length) / 2,
      );
      first ??= {
        projectileId: arrow.projectileId,
        x: mesh.position.x,
        y: mesh.position.y,
        z: mesh.position.z,
      };
    }
    for (const [id, mesh] of this.arrowMeshes) {
      if (active.has(id)) continue;
      mesh.dispose();
      this.arrowMeshes.delete(id);
    }
    this.projectileTelemetry = {
      count: this.arrowMeshes.size,
      ...(first && observation ? { first, observedTick: observation.tick } : {}),
    };
  }

  setHeardSoundsVisible(visible: boolean): void {
    if (this.disposed || this.heardSoundsVisible === visible) return;
    this.heardSoundsVisible = visible;
    this.updateHeardSounds();
  }

  private updateHeardSounds(): void {
    const observation = this.observation;
    const reports = observation?.heardSounds;
    if (reports === undefined && !this.tracksHeardSounds) return;
    this.tracksHeardSounds = reports !== undefined;
    const visibleReports = this.heardSoundsVisible ? (reports ?? []) : [];
    this.callbacks.onHeardSoundVisual(
      this.heardSounds.update(visibleReports, observation?.tick ?? 0),
    );
  }

  setSelection(groupId: string, entityId: string | null): void {
    if (groupId !== this.selectedGroupId) this.cancelPointerPress();
    this.selectedGroupId = groupId;
    this.selectedEntityId = entityId;
    this.figureDetailDirty = true;
    this.updateSelectionRings();
    this.queueProjection();
  }

  setSightEstimate(estimate?: EstimateOverlayInput): void {
    if (this.disposed) return;
    this.callbacks.onSightVisual(this.sightOverlay.update(estimate));
    this.queueProjection();
  }

  setRoutePreview(preview: RoutePreview | null | undefined): void {
    if (this.disposed) return;
    this.routePreview = preview ?? null;
    this.updateRouteGeometry();
    this.queueHoverUpdate();
    this.queueProjection();
  }

  setCommandInput(input: BattlefieldCommandInput): void {
    const previous = this.commandInput;
    const selectionChanged =
      input.selectedGroupIds.length !== previous.selectedGroupIds.length ||
      input.selectedGroupIds.some((id, index) => id !== previous.selectedGroupIds[index]);
    if (
      selectionChanged ||
      input.contextual !== previous.contextual ||
      input.canPlaceWaypoint !== previous.canPlaceWaypoint ||
      input.canSetFacing !== previous.canSetFacing ||
      input.canTargetEnemy !== previous.canTargetEnemy ||
      input.canTargetMount !== previous.canTargetMount
    ) {
      this.cancelPointerPress();
      this.commandInput = input;
      if (selectionChanged || input.contextual !== previous.contextual) this.updateSelectionRings();
      if (input.contextual !== previous.contextual) this.queueProjection();
      this.queueHoverUpdate();
    } else if (
      input.availableMountIds.length !== previous.availableMountIds.length ||
      input.availableMountIds.some((id, index) => id !== previous.availableMountIds[index]) ||
      input.unavailableMoveSupportIds.length !== previous.unavailableMoveSupportIds.length ||
      input.unavailableMoveSupportIds.some(
        (id, index) => id !== previous.unavailableMoveSupportIds[index],
      )
    ) {
      this.commandInput = input;
      this.queueHoverUpdate();
    }
  }

  setMoveDestination(destination: BattlefieldMoveTarget | null | undefined): void {
    if (this.disposed) return;
    this.moveDestination = destination ?? null;
    if (!destination) {
      this.destinationMarker.setEnabled(false);
      this.queueHoverUpdate();
      this.queueProjection();
      return;
    }
    const elevation = this.supportMarkerHeight(destination);
    this.destinationMarker.position.set(destination.x, elevation + 0.045, destination.z);
    this.destinationMarker.setEnabled(true);
    this.queueHoverUpdate();
    this.queueProjection();
  }

  inspectWarrior(view: string): void {
    const entity = this.observation?.ownEntities.find(
      (candidate) => candidate.entityId === this.selectedEntityId,
    );
    if (!entity) return;
    const angles = new Map([
      ['front', 0],
      ['three-quarter', 0.42],
      ['spear', 1.31],
      ['shield', -0.58],
      ['back', 2.92],
      ['grip', 0.19],
      ['face', 0.32],
    ]);
    const angle = angles.get(view);
    if (angle === undefined) return;
    this.setCameraPreset('close');
    this.camera.lowerRadiusLimit = 0.48;
    this.camera.minZ = 0.04;
    // Leave room above the archer for the upper limb throughout the draw.
    const figure = this.figures.get(entity.entityId);
    const frameBow =
      (view === 'three-quarter' || view === 'spear') && figure?.visibleGear.nodes.has('Bow');
    const height = view === 'front' ? 1.32 : frameBow ? 1.2 : 1.1;
    this.camera.setTarget(
      new Vector3(
        entity.positionMeters.x,
        entity.positionMeters.y + height,
        entity.positionMeters.z,
      ),
    );
    this.camera.radius = view === 'front' ? 3.89 : frameBow ? 3.68 : 3.12;
    if (view === 'grip' || view === 'face') {
      const portrait = view === 'face';
      const jointName = portrait
        ? 'Head'
        : figure?.visibleGear.nodes.has('Bow')
          ? 'Hand.L'
          : 'Hand.R';
      const joint = figure?.skin.skeletons[0]?.bones
        .find((bone) => bone.name.endsWith(jointName))
        ?.getTransformNode();
      if (joint) {
        const offset = portrait ? new Vector3(0, 0.008, 0.11) : Vector3.Zero();
        this.camera.setTarget(Vector3.TransformCoordinates(offset, joint.computeWorldMatrix(true)));
        this.camera.radius = portrait ? 0.89 : 0.77;
      }
    }
    this.camera.alpha = Math.PI / 2 - entity.facingRadians - angle;
    this.camera.beta = view === 'face' ? 1.22 : view === 'grip' ? 1.26 : 1.36;
    this.queueProjection();
  }

  setCameraPreset(preset: BattlefieldCameraPreset): void {
    this.camera.movement.resetZoomVelocity();
    this.camera.movement.resetRotationVelocity();
    this.camera.movement.resetPanVelocity();
    if (!this.spearmanArtPreview) {
      this.camera.lowerRadiusLimit = 5;
      this.camera.minZ = 1;
    }
    const bounds = this.observation?.arenaBoundsMeters ?? FALLBACK_BOUNDS;
    const center = { x: (bounds.minX + bounds.maxX) / 2, z: (bounds.minZ + bounds.maxZ) / 2 };
    let target = new Vector3(center.x, this.terrainMarkerHeight(center), center.z);
    if (preset === 'overview') {
      const cliffHamlet = usesCliffHamletArt(this.observation?.scenarioId);
      const hillside = this.observation?.scenarioId === CLIFF_HAMLET_HILLSIDE_SCENARIO_ID;
      this.camera.setTarget(target);
      this.camera.radius = Math.max(
        50,
        Math.max(bounds.maxX - bounds.minX, bounds.maxZ - bounds.minZ) *
          (cliffHamlet ? 1.45 : hillside ? 1.28 : 1.05),
      );
      this.camera.beta = cliffHamlet ? 0.68 : hillside ? 0.61 : 0.72;
      if (cliffHamlet) {
        target.z -= 3;
        this.camera.setTarget(target);
      }
      this.queueProjection();
      return;
    }
    const group = this.observation?.ownGroups.find(
      (candidate) => candidate.groupId === this.selectedGroupId,
    );
    const members = group
      ? this.observation?.ownEntities.filter((entity) => group.memberIds.includes(entity.entityId))
      : [];
    if (members?.length) {
      target = members
        .reduce(
          (sum, entity) =>
            sum.addInPlaceFromFloats(
              entity.positionMeters.x,
              entity.positionMeters.y,
              entity.positionMeters.z,
            ),
          Vector3.Zero(),
        )
        .scale(1 / members.length);
    }
    if (preset === 'close' && this.selectedEntityId) {
      const selected = this.observation?.ownEntities.find(
        (entity) => entity.entityId === this.selectedEntityId,
      );
      if (selected)
        target.set(
          selected.positionMeters.x,
          selected.positionMeters.y + 0.9,
          selected.positionMeters.z,
        );
    } else if (preset === 'close') {
      target.y += 0.9;
    }
    this.camera.setTarget(target);
    const formationRadius =
      members?.reduce(
        (radius, entity) =>
          Math.max(
            radius,
            Math.hypot(entity.positionMeters.x - target.x, entity.positionMeters.z - target.z),
          ),
        0,
      ) ?? 0;
    this.camera.radius =
      preset === 'focus' ? Math.min(180, Math.max(24, formationRadius * 3.2)) : 9;
    this.camera.beta = preset === 'focus' ? 0.96 : 1.17;
    const stair = this.observation?.walkableStructure?.stairs[0];
    if (preset === 'close' && stair) {
      this.camera.alpha =
        stair.lowerLandingMeters.x === stair.upperLandingMeters.x ? 0 : Math.PI / 2;
      this.camera.beta = 1.37;
      this.camera.radius = 5.5;
    }
    if (preset === 'close' && this.observation?.scenarioId === 'split-rock-shelter') {
      const rock = this.observation.walkableStructure?.platforms[0];
      if (rock && target.y < rock.elevationMeters) {
        this.camera.alpha = Math.PI / 2;
        this.camera.radius = Math.max(4, rock.boundsMeters.maxZ - target.z + 1.2);
        this.camera.beta = Math.acos(0.7 / this.camera.radius);
      }
    }
    if (preset === 'close' && this.observation?.scenarioId === 'melee-duel') {
      this.camera.alpha = 0.26;
      this.camera.beta = 0.96;
      this.camera.radius = 5.5;
    }
    if (
      this.observation?.scenarioId === 'shieldwall-12v12' ||
      this.observation?.scenarioId === 'morale-12v12' ||
      this.observation?.scenarioId.startsWith('skirmish-') ||
      this.observation?.scenarioId.startsWith('ranged-')
    ) {
      if (preset === 'focus') {
        this.camera.radius = Math.max(12, formationRadius * 5);
        this.camera.beta = 0.9;
      } else if (preset === 'close') {
        this.camera.alpha = 0.7;
        this.camera.beta = 0.92;
      }
    }
    if (preset === 'close' && this.spearmanArtPreview && this.selectedEntityId === 'reed-wall-1') {
      const selected = this.observation?.ownEntities.find(
        (entity) => entity.entityId === this.selectedEntityId,
      );
      if (selected) {
        this.camera.setTarget(
          new Vector3(
            selected.positionMeters.x,
            selected.positionMeters.y + 1.12,
            selected.positionMeters.z,
          ),
        );
        const drill = this.observation?.scenarioId === 'shieldwall-12v12';
        this.camera.alpha = Math.PI / 2 - selected.facingRadians - (drill ? 0.86 : 0.48);
        this.camera.beta = drill ? 1.26 : 1.36;
        this.camera.radius = drill ? 3.65 : 3.1;
      }
    }
    this.queueProjection();
  }

  inspectVisibleAnimal(entityId: string): void {
    const contact = this.observation?.animalContacts?.find(
      (animal) => animal.entityId === entityId && animal.visibility === 'visible',
    );
    if (!contact) return;
    this.inspectedAnimalId = entityId;
    this.camera.movement.resetZoomVelocity();
    this.camera.movement.resetRotationVelocity();
    this.camera.movement.resetPanVelocity();
    const { x, y, z } = contact.positionMeters;
    const dog = contact.species === 'dog';
    const camel = contact.species === 'dromedary';
    const height = contact.body.withersHeightMeters * (dog || camel ? 0.69 : 0.6);
    const handler =
      this.dromedaryTeam?.animal.entityId === entityId ? this.dromedaryTeam.handler : undefined;
    // Leave room for the long neck on the near side of the three-quarter view.
    const forward = camel ? 0.26 : 0;
    this.camera.setTarget(
      new Vector3(
        handler
          ? (x + handler.positionMeters.x) / 2
          : x + forward * Math.sin(contact.facingRadians),
        y + height - (handler ? 0.16 : 0),
        handler
          ? (z + handler.positionMeters.z) / 2 + 0.23 * Math.cos(contact.facingRadians)
          : z + forward * Math.cos(contact.facingRadians),
      ),
    );
    if (dog) {
      // The standard five-metre zoom limit leaves a dog too small to inspect.
      this.camera.lowerRadiusLimit = 0.65;
      this.camera.minZ = 0.06;
      this.camera.radius = Math.max(1.55, 1.55 / this.engine.getAspectRatio(this.camera));
      this.camera.alpha = Math.PI / 2 - contact.facingRadians - 0.72;
      this.camera.beta = 1.38;
    } else if (camel) {
      this.camera.lowerRadiusLimit = 1;
      this.camera.minZ = 0.06;
      const aspect = this.engine.getAspectRatio(this.camera);
      this.camera.radius = handler ? Math.max(6.7, 8.3 / aspect) : Math.max(4.35, 4.5 / aspect);
      this.camera.alpha = Math.PI / 2 - contact.facingRadians - (handler ? 1.42 : 1.08);
      this.camera.beta = 1.38;
    } else {
      this.camera.lowerRadiusLimit = this.spearmanArtPreview ? 0.48 : 5;
      this.camera.minZ = this.spearmanArtPreview ? 0.04 : 1;
      this.camera.radius = Math.max(5, contact.body.torsoLengthMeters * 4.1);
      this.camera.beta = 1.08;
    }
    this.queueProjection();
  }

  resize(): void {
    this.engine.resize();
    this.invalidateShadows();
    this.queueHoverUpdate();
    this.queueProjection();
  }

  private invalidateShadows(): void {
    // The directional map uses caster bounds and the battlefield camera's fixed clip planes.
    this.shadows.getShadowMap()?.resetRefreshCounter();
  }

  setReducedEffects(reduced: boolean): void {
    if (reduced === this.reducedEffects) return;
    this.reducedEffects = reduced;
    this.setObservation(this.observation);
  }

  setSimplerDistantShadows(simpler: boolean): void {
    if (this.disposed || simpler === this.simplerDistantShadows) return;
    this.simplerDistantShadows = simpler;
    for (const figure of this.figures.values()) {
      if (figure.skin.detail === 'low') this.syncFigureShadowCasters(figure);
    }
    this.invalidateShadows();
    this.queueProjection();
  }

  private resetRenderDiagnostics(): void {
    this.renderDiagnostics?.reset();
    this.rigidShieldBatches.resetQualification();
    const gpuCounter = this.engineInstrumentation?.gpuFrameTimeCounter;
    this.gpuCountAtReset = gpuCounter?.count ?? 0;
    this.gpuTotalAtReset = gpuCounter?.total ?? 0;
  }

  private snapshotRenderDiagnostics(): RenderQualificationSnapshot {
    const gpuCounter = this.engineInstrumentation?.gpuFrameTimeCounter;
    const gpuCount = gpuCounter ? gpuCounter.count - this.gpuCountAtReset : 0;
    const gpuTotal = gpuCounter ? gpuCounter.total - this.gpuTotalAtReset : 0;
    const snapshot = this.renderDiagnostics!.snapshot(
      gpuCount > 0 && gpuTotal > 0
        ? { count: gpuCount, meanMs: gpuTotal / gpuCount / 1_000_000 }
        : undefined,
    );
    return { ...snapshot, rigidShields: this.rigidShieldBatches.snapshot() };
  }

  private publishRenderDiagnostics(): void {
    if (!this.qualificationHost || !this.renderDiagnostics) return;
    this.qualificationReset = () => this.resetRenderDiagnostics();
    this.qualificationSnapshot = () => this.snapshotRenderDiagnostics();
    this.qualificationHost.reset = this.qualificationReset;
    this.qualificationHost.snapshot = this.qualificationSnapshot;
  }

  private unpublishRenderDiagnostics(): void {
    if (!this.qualificationHost) return;
    if (this.qualificationHost.reset === this.qualificationReset)
      delete this.qualificationHost.reset;
    if (this.qualificationHost.snapshot === this.qualificationSnapshot)
      delete this.qualificationHost.snapshot;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const { request } of this.importedWarriorAssets.values()) request?.abort();
    this.unpublishRenderDiagnostics();
    this.resizeObserver.disconnect();
    this.keyboardCamera.dispose();
    window.removeEventListener('resize', this.resizeHandler);
    window.removeEventListener('blur', this.cancelPointerPress);
    this.canvas.removeEventListener('blur', this.cancelPointerPress);
    this.canvas.removeEventListener('pointerdown', this.pointerDownHandler, true);
    this.canvas.removeEventListener('pointermove', this.pointerMoveHandler, true);
    this.canvas.removeEventListener('pointerup', this.pointerUpHandler, true);
    this.canvas.removeEventListener('pointerleave', this.pointerLeaveHandler);
    this.canvas.removeEventListener('pointercancel', this.pointerCancelHandler);
    this.canvas.removeEventListener('lostpointercapture', this.lostPointerCaptureHandler);
    this.cancelPointerPress();
    this.clearHover();
    this.marquee.remove();
    this.canvas.removeEventListener('contextmenu', this.contextMenuHandler);
    for (const figure of this.figures.values()) this.disposeFigure(figure);
    this.figures.clear();
    for (const lead of this.dogLeads.values()) lead.dispose();
    this.dogLeads.clear();
    this.dromedaryLead?.dispose();
    this.rigidShieldBatches.dispose();
    this.woundVisuals.dispose();
    this.woundTrails.dispose();
    for (const { container } of this.importedWarriorAssets.values()) container?.dispose();
    this.importedWarriorAssets.clear();
    this.weather.dispose();
    this.fire.dispose();
    this.structures.dispose();
    this.walkableStructures.dispose();
    this.sightOverlay.dispose();
    this.heardSounds.dispose();
    this.animals?.dispose();
    this.groundPacks?.dispose();
    this.groundWeapons?.dispose();
    this.groundShields?.dispose();
    this.vehicles?.dispose();
    this.ferries?.dispose();
    this.shadows.dispose();
    this.engineInstrumentation?.dispose();
    this.scene.dispose();
    this.engine.dispose();
  }

  private publishFoleyListener(): void {
    if (!this.foleyListenerDirty || this.disposed) return;
    this.foleyListenerDirty = false;
    const position = this.camera.globalPosition;
    const screenRight = this.camera.getDirection(Vector3.Right());
    screenRight.y = 0;
    if (screenRight.lengthSquared() > 0) screenRight.normalize();
    const listenerPosition: PositionMeters = {
      x: position.x,
      y: position.y,
      z: position.z,
    };
    this.callbacks.onFoleyListener({
      position: listenerPosition,
      right: { x: screenRight.x, z: screenRight.z },
    });
  }

  private readonly resizeHandler = () => this.resize();
  private readonly contextMenuHandler = (event: Event) => event.preventDefault();
  private get hasCommandSelection(): boolean {
    return this.commandInput.contextual && this.commandInput.selectedGroupIds.length > 0;
  }

  private readonly pointerDownHandler = (event: PointerEvent) => {
    if (!event.isPrimary) {
      if (event.pointerType === 'touch') this.cancelPointerPress();
      return;
    }
    if (event.button !== 0 && event.button !== 2) return;
    this.cancelPointerPress();
    const plainLeft = event.button === 0 && !this.hasOrderModifier(event);
    const shiftedLeft =
      this.hasCommandSelection &&
      event.button === 0 &&
      event.shiftKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey;
    const legacyFacing = event.button === 2 && event.ctrlKey;
    const down: PointerPress = {
      x: event.clientX,
      y: event.clientY,
      button: event.button,
      id: event.pointerId,
      dragged: false,
      plainLeft,
      shiftedGround: false,
      appendWaypoint: shiftedLeft || (event.button === 2 && event.shiftKey),
      reserved:
        this.commandInput.contextual && event.pointerType !== 'touch' && (plainLeft || shiftedLeft),
      marquee:
        this.commandInput.contextual &&
        event.pointerType !== 'touch' &&
        !this.hasCommandSelection &&
        plainLeft,
    };
    if (
      (plainLeft && this.hasCommandSelection && this.waypointMarkers.size) ||
      (shiftedLeft && this.commandInput.canPlaceWaypoint) ||
      (legacyFacing && this.commandInput.canSetFacing)
    ) {
      const ray = this.pointerRay(down.x, down.y);
      if (ray) {
        const target = legacyFacing ? undefined : this.pickPointerTarget(ray);
        if (plainLeft && target?.kind === 'waypoint') down.waypointHit = target.waypoint;
        if ((shiftedLeft && target?.kind === 'surface') || legacyFacing) {
          const destination = this.pickMoveDestination(ray, true);
          if (destination?.surfaceId === 'ground' && destination.y !== undefined) {
            down.shiftedGround = shiftedLeft;
            if (this.commandInput.canSetFacing) {
              down.facingAnchor = { ...destination, y: destination.y };
              down.reserved = true;
            }
          }
        }
      }
    }
    this.pointerDown = down;
    this.clearHover();
    if (down.reserved) {
      // Keep Babylon from starting a concurrent camera gesture.
      event.stopImmediatePropagation();
      event.preventDefault();
      this.canvas.focus({ preventScroll: true });
      if (event.isTrusted) this.canvas.setPointerCapture(event.pointerId);
      this.camera.movement.resetPanVelocity();
      this.camera.movement.resetRotationVelocity();
    }
  };

  private readonly pointerMoveHandler = (event: PointerEvent) => {
    const down = this.pointerDown;
    if (down?.id === event.pointerId) {
      down.dragged ||= this.exceedsDragThreshold(event, down);
      if (down.reserved) {
        event.stopImmediatePropagation();
        const pressedButton = down.button === 0 ? 1 : 2;
        if (!(event.buttons & pressedButton)) {
          this.cancelPointerPress();
        } else if (down.dragged && down.marquee) {
          this.showMarquee(this.marqueeBounds(event, down));
        } else if (down.dragged && down.facingAnchor) {
          const facing = this.facingFromPointer(event, down.facingAnchor);
          if (facing !== undefined)
            this.positionFacingArrow(this.facingArrow, down.facingAnchor, facing);
          this.setFacingArrowVisible(facing !== undefined);
        }
        return;
      }
    }
    this.trackHover(event);
  };

  private readonly pointerUpHandler = (event: PointerEvent) => {
    const down = this.pointerDown;
    if (down?.id !== event.pointerId || down.button !== event.button) return;
    this.cancelPointerPress();
    this.trackHover(event);
    if (down.reserved) event.stopImmediatePropagation();
    const dragged = down.dragged || this.exceedsDragThreshold(event, down);
    if (dragged) {
      if (down.marquee) {
        this.selectMarquee(this.marqueeBounds(event, down));
      } else if (down.facingAnchor) {
        const facing = this.facingFromPointer(event, down.facingAnchor);
        if (facing !== undefined) {
          this.callbacks.onMove(down.facingAnchor, {
            ...(down.appendWaypoint ? { appendWaypoint: true } : {}),
            facingRadians: facing,
          });
        }
      }
      return;
    }
    const ray = this.pointerRay(event.clientX, event.clientY);
    if (!ray) return;
    if (event.button === 2) {
      const destination = this.pickMoveDestination(ray);
      if (destination)
        this.callbacks.onMove(
          destination,
          down.appendWaypoint ? { appendWaypoint: true } : undefined,
        );
      return;
    }
    if (!down.shiftedGround && (!down.plainLeft || this.hasOrderModifier(event))) return;
    const target = this.pickPointerTarget(ray, !down.shiftedGround);
    if (down.shiftedGround) {
      if (target.kind !== 'surface' || !this.commandInput.canPlaceWaypoint) return;
      const destination = this.pickMoveDestination(ray);
      if (destination?.surfaceId === 'ground') {
        this.callbacks.onMove(destination, { appendWaypoint: true });
      }
      return;
    }
    if (down.waypointHit) {
      if (target.kind === 'waypoint' && target.waypoint.editKey === down.waypointHit.editKey) {
        this.callbacks.onRemoveWaypoint(target.waypoint.index, target.waypoint.preview);
      }
      return;
    }
    if (target.kind === 'friendly') {
      this.callbacks.onSelectEntity(target.entityId);
    } else if (target.kind === 'enemy' && this.commandInput.canTargetEnemy) {
      this.callbacks.onAttackEntity(target.entityId, event.timeStamp);
    } else if (target.kind === 'horse') {
      this.callbacks.onMountEntity(target.entityId);
    } else if (
      target.kind === 'surface' &&
      this.hasCommandSelection &&
      this.commandInput.canPlaceWaypoint
    ) {
      const destination = this.pickMoveDestination(ray);
      if (destination) this.callbacks.onMove(destination, { appendWaypoint: true });
    }
  };

  private marqueeBounds(event: PointerEvent, down: PointerPress) {
    const canvas = this.canvas.getBoundingClientRect();
    const clampX = (x: number) => Math.min(canvas.width, Math.max(0, x - canvas.left));
    const clampY = (y: number) => Math.min(canvas.height, Math.max(0, y - canvas.top));
    const startX = clampX(down.x);
    const startY = clampY(down.y);
    const endX = clampX(event.clientX);
    const endY = clampY(event.clientY);
    return {
      canvas,
      left: Math.min(startX, endX),
      top: Math.min(startY, endY),
      right: Math.max(startX, endX),
      bottom: Math.max(startY, endY),
    };
  }

  private showMarquee({
    left,
    top,
    right,
    bottom,
  }: ReturnType<BattlefieldScene['marqueeBounds']>): void {
    this.marquee.style.left = `${left}px`;
    this.marquee.style.top = `${top}px`;
    this.marquee.style.width = `${right - left}px`;
    this.marquee.style.height = `${bottom - top}px`;
    this.marquee.hidden = false;
  }

  private selectMarquee({
    canvas,
    left,
    top,
    right,
    bottom,
  }: ReturnType<BattlefieldScene['marqueeBounds']>): void {
    const renderWidth = this.engine.getRenderWidth();
    const renderHeight = this.engine.getRenderHeight();
    const viewport = this.camera.viewport.toGlobal(renderWidth, renderHeight);
    const transform = this.scene.getTransformMatrix();
    const memberIds = new Set(this.observation?.ownGroups.flatMap((group) => group.memberIds));
    const selected: string[] = [];
    for (const entity of this.observation?.ownEntities ?? []) {
      if (!memberIds.has(entity.entityId) || entity.condition?.incapacitated) continue;
      const position = this.figures.get(entity.entityId)?.root.position;
      if (!position) continue;
      const center = position.add(new Vector3(0, 0.9, 0));
      const projected = Vector3.Project(center, Matrix.IdentityReadOnly, transform, viewport);
      const x = (projected.x / renderWidth) * canvas.width;
      const y = (projected.y / renderHeight) * canvas.height;
      if (projected.z < 0 || projected.z > 1 || x < left || x > right || y < top || y > bottom)
        continue;
      const ray = this.pointerRay(canvas.left + x, canvas.top + y);
      if (!ray) continue;
      const occluder = this.scene.pickWithRay(ray, this.isMovePickMesh);
      if (occluder?.hit && occluder.distance < Vector3.Distance(ray.origin, center)) continue;
      selected.push(entity.entityId);
    }
    if (selected.length) this.callbacks.onSelectEntities(selected);
  }

  private readonly pointerLeaveHandler = (event: PointerEvent) => {
    const down = this.pointerDown;
    if (
      down?.id === event.pointerId &&
      down.reserved &&
      !this.canvas.hasPointerCapture(event.pointerId)
    ) {
      this.cancelPointerPress();
    }
    this.clearHover();
  };

  private readonly pointerCancelHandler = (event: PointerEvent) => {
    if (this.pointerDown?.id === event.pointerId) this.cancelPointerPress();
    this.clearHover();
  };

  private readonly lostPointerCaptureHandler = (event: PointerEvent) => {
    if (this.pointerDown?.id === event.pointerId) this.pointerCancelHandler(event);
  };

  private readonly cancelPointerPress = () => {
    const down = this.pointerDown;
    if (!down) return;
    this.pointerDown = null;
    this.setFacingArrowVisible(false);
    this.marquee.hidden = true;
    if (down.reserved && this.canvas.hasPointerCapture(down.id)) {
      this.canvas.releasePointerCapture(down.id);
    }
  };

  private hasOrderModifier(event: PointerEvent): boolean {
    return event.shiftKey || event.ctrlKey || event.metaKey || event.altKey;
  }

  private setFacingArrowVisible(visible: boolean): void {
    if (this.facingArrow.isEnabled() === visible) return;
    this.facingArrow.setEnabled(visible);
    this.canvas.toggleAttribute('data-facing-gesture', visible);
  }

  private facingFromPointer(
    event: PointerEvent,
    anchor: GroundPointMeters & { y: number },
  ): FacingRadians | undefined {
    const ray = this.pointerRay(event.clientX, event.clientY);
    if (!ray || Math.abs(ray.direction.y) < 1e-8) return undefined;
    const distance = (anchor.y - ray.origin.y) / ray.direction.y;
    if (distance <= 0) return undefined;
    const x = ray.origin.x + ray.direction.x * distance - anchor.x;
    const z = ray.origin.z + ray.direction.z * distance - anchor.z;
    if (Math.hypot(x, z) < 1e-6) return undefined;
    return (Math.atan2(x, z) + 2 * Math.PI) % (2 * Math.PI);
  }

  private exceedsDragThreshold(event: PointerEvent, down: { x: number; y: number }): boolean {
    return Math.hypot(event.clientX - down.x, event.clientY - down.y) > DRAG_THRESHOLD_PIXELS;
  }

  private pointerRay(clientX: number, clientY: number): Ray | null {
    const bounds = this.canvas.getBoundingClientRect();
    const x = clientX - bounds.left;
    const y = clientY - bounds.top;
    if (x < 0 || y < 0 || x >= bounds.width || y >= bounds.height) return null;
    // Babylon applies hardware scaling inside createPickingRay. Supply its input
    // coordinates using the actual render size, including any fractional CSS resize.
    const scale = this.engine.getHardwareScalingLevel();
    return this.scene.createPickingRay(
      (x / bounds.width) * this.engine.getRenderWidth() * scale,
      (y / bounds.height) * this.engine.getRenderHeight() * scale,
      null,
      this.camera,
    );
  }

  private pickPointerTarget(ray: Ray, allowMount = false): PointerTarget {
    const pick = this.scene.pickWithRay(
      ray,
      (mesh) =>
        mesh.isEnabled() &&
        mesh.isVisible &&
        (mesh.isPickable ||
          (this.hasCommandSelection && mesh.metadata?.contactEntityId !== undefined)),
    );
    const waypoint = this.hasCommandSelection
      ? this.pickWaypointMarker(ray, pick?.hit ? pick.distance : Infinity)
      : undefined;
    if (waypoint) return { kind: 'waypoint', waypoint };
    const friendlyId = pick?.pickedMesh?.metadata?.ownEntityId as string | undefined;
    if (
      friendlyId &&
      this.figures.get(friendlyId)?.own &&
      this.observation?.ownGroups.some(({ memberIds }) => memberIds.includes(friendlyId))
    ) {
      return { kind: 'friendly', entityId: friendlyId };
    }
    const enemyId = pick?.pickedMesh?.metadata?.contactEntityId as string | undefined;
    if (
      enemyId &&
      this.observation?.enemyContacts.some(
        ({ entityId, visibility, meleeState }) =>
          entityId === enemyId && visibility === 'visible' && meleeState?.phase !== 'incapacitated',
      )
    ) {
      return { kind: 'enemy', entityId: enemyId };
    }
    if (friendlyId || enemyId) return { kind: 'blocked' };
    if (
      allowMount &&
      this.hasCommandSelection &&
      this.commandInput.canTargetMount &&
      this.animals
    ) {
      const horse = this.scene.pickWithRay(
        ray,
        (mesh) =>
          mesh.isEnabled() && mesh.isVisible && this.animals?.mountBodyId(mesh) !== undefined,
      );
      const horseId = horse?.pickedMesh && this.animals.mountBodyId(horse.pickedMesh);
      if (
        horseId &&
        (!pick?.hit || horse.distance < pick.distance) &&
        this.observation?.animalContacts?.some(
          ({ entityId, species, visibility }) =>
            entityId === horseId && species === 'horse' && visibility === 'visible',
        )
      ) {
        return { kind: 'horse', entityId: horseId };
      }
    }
    return { kind: 'surface' };
  }

  private pickWaypointMarker(ray: Ray, occluderDistance: number): WaypointHit | undefined {
    const preview = this.routePreview;
    if (!preview || !this.waypointMarkers.size) return undefined;
    const destinationIndex = this.editableDestinationIndex(preview);
    const marker = this.scene.pickWithRay(
      ray,
      (mesh) =>
        this.waypointMarkers.has(mesh) ||
        (destinationIndex !== undefined &&
          mesh.parent === this.destinationMarker &&
          mesh.isVisible &&
          mesh.isEnabled()),
    );
    if (!marker?.pickedMesh || occluderDistance < marker.distance) return undefined;
    const index = this.waypointMarkers.get(marker.pickedMesh) ?? destinationIndex;
    if (index === undefined) return undefined;
    const editKey = preview.waypointEditKeys?.[index];
    return editKey === undefined ? undefined : { index, editKey, preview };
  }

  private editableDestinationIndex(preview: RoutePreview): number | undefined {
    const destination = this.moveDestination;
    if (!destination) return;
    const supportId = destination.surfaceId ?? 'ground';
    const rulesetId = this.observation?.rulesetId;
    if (
      supportId !== 'ground' &&
      !supportsRaisedBridgeRuleset(rulesetId) &&
      rulesetId !== RAISED_DECK_WAYPOINTS_RULESET_ID
    )
      return;
    const candidates = preview.stops?.flatMap((stop, index) => {
      const tolerance = DESTINATION_MATCH_TOLERANCE_METERS;
      return preview.waypointEditKeys?.[index] !== undefined &&
        (stop.surfaceId ?? 'ground') === supportId &&
        Math.abs(stop.x - destination.x) <= tolerance &&
        Math.abs(stop.z - destination.z) <= tolerance &&
        (destination.y === undefined ||
          Math.abs(destination.y - this.supportMarkerHeight(stop)) <= tolerance)
        ? [index]
        : [];
    });
    return candidates?.length === 1 ? candidates[0] : undefined;
  }

  private readonly isMovePickMesh = (mesh: AbstractMesh): boolean =>
    mesh.metadata?.ownEntityId === undefined &&
    mesh.isEnabled() &&
    mesh.isVisible &&
    mesh.isPickable;

  private pickMoveDestination(
    ray: Ray,
    includeGroundElevation = false,
  ): BattlefieldMoveTarget | undefined {
    const pick = this.scene.pickWithRay(ray, this.isMovePickMesh);
    const point = pick?.pickedPoint;
    const surfaceId = pick?.pickedMesh?.metadata?.moveSurfaceId as string | undefined;
    if (point && surfaceId) {
      return {
        x: point.x,
        y:
          (pick?.pickedMesh?.metadata?.moveSurfaceElevationMeters as number | undefined) ?? point.y,
        z: point.z,
        surfaceId,
      };
    }

    // Some raised supports have a shaped render mesh. Fall back to the
    // authored top when the pointer ray reaches it before the ground.
    let nearestDistance = point ? Vector3.Distance(ray.origin, point) : ray.length;
    let raised: BattlefieldMoveTarget | undefined;
    if (Math.abs(ray.direction.y) >= 1e-8) {
      for (const platform of this.observation?.walkableStructure?.platforms ?? []) {
        const distance = (platform.elevationMeters - ray.origin.y) / ray.direction.y;
        if (distance < 0 || distance >= nearestDistance) continue;
        const top = ray.origin.add(ray.direction.scale(distance));
        const bounds = platform.boundsMeters;
        if (
          top.x < bounds.minX ||
          top.x > bounds.maxX ||
          top.z < bounds.minZ ||
          top.z > bounds.maxZ
        )
          continue;
        nearestDistance = distance;
        raised = { x: top.x, y: platform.elevationMeters, z: top.z, surfaceId: platform.surfaceId };
      }
    }
    return (
      raised ??
      (point && pick?.pickedMesh === this.terrain
        ? {
            x: point.x,
            z: point.z,
            surfaceId: 'ground',
            ...(includeGroundElevation ? { y: point.y } : {}),
          }
        : undefined)
    );
  }

  private trackHover(event: PointerEvent): void {
    if (event.pointerType === 'touch' || event.buttons !== 0) return;
    this.hoverPointer = {
      x: event.clientX,
      y: event.clientY,
      plain: !this.hasOrderModifier(event),
    };
    this.queueHoverUpdate();
  }

  private queueHoverUpdate(): void {
    if (!this.hoverPointer || this.hoverUpdatePending) return;
    this.hoverUpdatePending = true;
    this.scene.onAfterRenderObservable.addOnce(() => {
      this.hoverUpdatePending = false;
      const pointer = this.hoverPointer;
      if (!pointer) return;
      const ray = this.pointerRay(pointer.x, pointer.y);
      const target = ray ? this.pickPointerTarget(ray, pointer.plain) : undefined;
      const attacking = target?.kind === 'enemy' && this.commandInput.canTargetEnemy;
      const entity =
        target?.kind === 'friendly' || attacking ? this.figures.get(target.entityId) : undefined;
      this.hoverRing.setEnabled(entity !== undefined);
      if (entity) {
        const position = entity.root.position;
        const height =
          this.observation?.ownEntities.find((candidate) => candidate.entityId === entity.entityId)
            ?.positionMeters.y ?? position.y;
        this.hoverRing.position.set(position.x, height + 0.095, position.z);
        this.hoverRing.material = attacking ? this.attackMaterial : this.friendlyHoverMaterial;
      }
      let action:
        | 'select'
        | 'remove-waypoint'
        | 'attack'
        | 'waypoint'
        | 'waypoint-unavailable'
        | 'mount'
        | 'mount-unavailable'
        | undefined;
      if (target?.kind === 'friendly') action = 'select';
      else if (target?.kind === 'waypoint') action = 'remove-waypoint';
      else if (attacking) action = 'attack';
      else if (target?.kind === 'horse') {
        action = this.commandInput.availableMountIds.includes(target.entityId)
          ? 'mount'
          : 'mount-unavailable';
      } else if (
        target?.kind === 'surface' &&
        ray &&
        this.hasCommandSelection &&
        this.commandInput.canPlaceWaypoint
      ) {
        const destination = this.pickMoveDestination(ray);
        if (destination) {
          action = this.commandInput.unavailableMoveSupportIds.includes(
            destination.surfaceId ?? 'ground',
          )
            ? 'waypoint-unavailable'
            : 'waypoint';
        }
      }
      if (action) this.canvas.dataset.pointerAction = action;
      else this.canvas.removeAttribute('data-pointer-action');
      if (target?.kind === 'horse') this.canvas.dataset.mountTargetId = target.entityId;
      else this.canvas.removeAttribute('data-mount-target-id');
    });
  }

  private clearHover(): void {
    this.hoverPointer = null;
    this.hoverRing.setEnabled(false);
    this.canvas.removeAttribute('data-pointer-action');
    this.canvas.removeAttribute('data-mount-target-id');
  }

  private installPointerControls(): void {
    window.addEventListener('resize', this.resizeHandler);
    window.addEventListener('blur', this.cancelPointerPress);
    this.canvas.addEventListener('blur', this.cancelPointerPress);
    this.canvas.addEventListener('pointerdown', this.pointerDownHandler, true);
    this.canvas.addEventListener('pointermove', this.pointerMoveHandler, true);
    this.canvas.addEventListener('pointerup', this.pointerUpHandler, true);
    this.canvas.addEventListener('pointerleave', this.pointerLeaveHandler);
    this.canvas.addEventListener('pointercancel', this.pointerCancelHandler);
    this.canvas.addEventListener('lostpointercapture', this.lostPointerCaptureHandler);
    this.canvas.addEventListener('contextmenu', this.contextMenuHandler);
  }

  private createDestinationMarker(): TransformNode {
    const root = new TransformNode('move-destination', this.scene);
    const markerMaterial = material(
      this.scene,
      'move-destination-material',
      new Color3(1, 0.69, 0.08),
    );
    markerMaterial.emissiveColor = new Color3(0.72, 0.32, 0.01);
    markerMaterial.backFaceCulling = false;

    const ring = MeshBuilder.CreateTorus(
      'move-destination-ring',
      { diameter: 3.2, thickness: 0.18, tessellation: 32 },
      this.scene,
    );
    const pole = MeshBuilder.CreateCylinder(
      'move-destination-pole',
      { height: 3.5, diameter: 0.12, tessellation: 12 },
      this.scene,
    );
    pole.position.y = 1.75;
    const flag = MeshBuilder.CreatePlane(
      'move-destination-flag',
      { width: 1.65, height: 0.85, sideOrientation: Mesh.DOUBLESIDE },
      this.scene,
    );
    flag.position.set(0.83, 3.05, 0);
    for (const mesh of [ring, pole, flag]) {
      mesh.parent = root;
      mesh.material = markerMaterial;
      mesh.isPickable = false;
      mesh.checkCollisions = false;
    }
    root.setEnabled(false);
    return root;
  }

  private updateRouteGeometry(): void {
    const preview = this.routePreview;
    const geometryKey = JSON.stringify(preview);
    if (geometryKey === this.routeGeometryKey) return;
    this.routeGeometryKey = geometryKey;
    for (const child of this.routeRoot.getChildren()) child.dispose(false, false);
    this.waypointMarkers.clear();
    if (!preview) return;
    if (preview.legs && preview.stops) {
      for (const leg of preview.legs) {
        this.drawRouteLeg(
          leg.points,
          leg.kind,
          leg.points.some(({ supportId }) => !!supportId),
          false,
        );
      }
      for (const [index, stop] of preview.stops.entries()) {
        const attack = preview.waypointKinds?.[index] === 'attack';
        const marker = MeshBuilder.CreateTorus(
          `planned-${attack ? 'attack' : 'waypoint'}-${index}`,
          {
            diameter: WAYPOINT_DIAMETER_METERS,
            thickness: WAYPOINT_RING_THICKNESS_METERS,
            tessellation: attack ? 4 : 24,
          },
          this.scene,
        );
        marker.position.set(stop.x, this.supportMarkerHeight(stop) + ROUTE_HEIGHT_METERS, stop.z);
        if (attack) marker.rotation.y = Math.PI / 4;
        const markerMaterial =
          index === preview.blockedWaypointIndex
            ? this.blockedWaypointMaterial
            : attack
              ? this.attackMaterial
              : this.formationRouteMaterial;
        marker.material = markerMaterial;
        this.configureRouteMesh(marker);
        if (preview.waypointEditKeys?.[index] !== undefined) {
          this.waypointMarkers.set(marker, index);
          // Make the ring center clickable only for waypoint edits.
          const hitDisc = MeshBuilder.CreateDisc(
            `planned-waypoint-hit-${index}`,
            { radius: (WAYPOINT_DIAMETER_METERS + WAYPOINT_RING_THICKNESS_METERS) / 2 },
            this.scene,
          );
          hitDisc.position.copyFrom(marker.position);
          hitDisc.rotation.x = Math.PI / 2;
          hitDisc.isVisible = false;
          this.configureRouteMesh(hitDisc);
          this.waypointMarkers.set(hitDisc, index);
        }
        if (stop.facingRadians !== undefined) {
          const arrow = this.createFacingArrow(`planned-waypoint-facing-${index}`, markerMaterial);
          this.positionFacingArrow(arrow, stop, stop.facingRadians);
          this.configureRouteMesh(arrow);
          if (preview.waypointEditKeys?.[index] !== undefined)
            this.waypointMarkers.set(arrow, index);
        }
      }
    } else if (preview.kind !== 'unreachable') {
      this.drawRouteLeg(preview.points, preview.kind, Boolean(preview.destinationSurfaceId), true);
    }
  }

  private createFacingArrow(name: string, arrowMaterial: StandardMaterial): Mesh {
    const arrow = new Mesh(name, this.scene);
    const shape = new VertexData();
    const points = [
      [-0.15, 0],
      [0.15, 0],
      [-0.15, 1.85],
      [0.15, 1.85],
      [-0.48, 1.85],
      [0.48, 1.85],
      [0, 2.55],
    ];
    shape.positions = points.flatMap(([x, z]) => [x, 0, z]);
    shape.indices = [0, 1, 2, 1, 3, 2, 4, 5, 6];
    shape.normals = [];
    VertexData.ComputeNormals(shape.positions, shape.indices, shape.normals);
    shape.applyToMesh(arrow);
    arrow.material = arrowMaterial;
    arrow.isPickable = false;
    return arrow;
  }

  private positionFacingArrow(arrow: Mesh, point: GroundPointMeters, facing: FacingRadians): void {
    arrow.position.set(
      point.x,
      this.terrainMarkerHeight(point) + FACING_ARROW_HEIGHT_METERS,
      point.z,
    );
    arrow.rotation.y = facing;
  }

  private drawRouteLeg(
    route: readonly RoutePreviewPoint[],
    kind: 'formation' | 'single-file',
    hasSurface: boolean,
    showDetourMarkers: boolean,
  ): void {
    const terrain = this.terrainModel;
    const bridge = supportsRaisedBridgeRuleset(this.observation?.rulesetId);
    const displayPoints: readonly RoutePreviewPoint[] =
      terrain && (!hasSurface || bridge)
        ? route.slice(1).flatMap<RoutePreviewPoint>((to, index) => {
            const from = route[index];
            if (hasSurface && (from.supportId !== 'ground' || to.supportId !== 'ground'))
              return [from, to];
            const points = terrain.splitGroundSegment({ from, to });
            return bridge
              ? points.map((point) => ({ ...point, y: this.terrainMarkerHeight(point) }))
              : points;
          })
        : route;
    const points = displayPoints.reduce<Vector3[]>((route, point) => {
      const next = new Vector3(
        point.x,
        (point.y ?? this.terrainMarkerHeight(point)) + ROUTE_HEIGHT_METERS,
        point.z,
      );
      const previous = route.at(-1);
      if (!previous || Vector3.DistanceSquared(previous, next) > ROUTE_POINT_EPSILON_SQUARED)
        route.push(next);
      return route;
    }, []);
    if (points.length < 2) return;

    if (kind === 'formation') {
      this.createRouteTube('formation-route-line', points, 0.11, this.formationRouteMaterial);
    } else {
      this.createDashedRoute(points);
    }
    if (!showDetourMarkers) return;
    const waypointPoints = terrain && (!hasSurface || bridge) ? route : points;
    for (const [index, point] of waypointPoints.slice(1, -1).entries()) {
      const waypoint = MeshBuilder.CreateCylinder(
        `route-waypoint-${index}`,
        {
          height: 0.075,
          diameter: kind === 'single-file' ? 0.72 : 0.58,
          tessellation: kind === 'single-file' ? 4 : 20,
        },
        this.scene,
      );
      const elevation =
        bridge && 'supportId' in point && point.supportId === 'ground'
          ? this.terrainMarkerHeight(point)
          : (point.y ?? this.terrainMarkerHeight(point));
      waypoint.position.set(point.x, elevation + ROUTE_HEIGHT_METERS, point.z);
      waypoint.rotation.y = kind === 'single-file' ? Math.PI / 4 : 0;
      waypoint.material =
        kind === 'single-file' ? this.singleFileRouteMaterial : this.formationRouteMaterial;
      this.configureRouteMesh(waypoint);
    }
  }

  private createDashedRoute(points: readonly Vector3[]): void {
    const dashLength = 0.9;
    const gapLength = 0.5;
    for (let segment = 1; segment < points.length; segment += 1) {
      const start = points[segment - 1];
      const end = points[segment];
      const length = Vector3.Distance(start, end);
      if (length <= 0) continue;
      const direction = end.subtract(start).scale(1 / length);
      for (let offset = 0; offset < length; offset += dashLength + gapLength) {
        const dashEnd = Math.min(length, offset + dashLength);
        this.createRouteTube(
          `single-file-route-dash-${segment}-${offset}`,
          [start.add(direction.scale(offset)), start.add(direction.scale(dashEnd))],
          0.095,
          this.singleFileRouteMaterial,
        );
      }
    }
  }

  private createRouteTube(
    name: string,
    path: Vector3[],
    radius: number,
    routeMaterial: StandardMaterial,
  ): void {
    const tube = MeshBuilder.CreateTube(
      name,
      { path, radius, tessellation: 8, cap: Mesh.CAP_ALL },
      this.scene,
    );
    tube.material = routeMaterial;
    this.configureRouteMesh(tube);
  }

  private configureRouteMesh(mesh: Mesh): void {
    mesh.parent = this.routeRoot;
    mesh.isPickable = false;
    mesh.checkCollisions = false;
    mesh.receiveShadows = false;
  }

  private supportMarkerHeight(point: RoutePreviewPoint & { surfaceId?: string }): number {
    const supportId = point.supportId ?? point.surfaceId;
    const rulesetId = this.observation?.rulesetId;
    if (supportsRaisedBridgeRuleset(rulesetId) || rulesetId === RAISED_DECK_WAYPOINTS_RULESET_ID) {
      if (supportId === 'ground') return this.terrainMarkerHeight(point);
      if (point.y === undefined && supportId) {
        const platform = this.observation?.walkableStructure?.platforms.find(
          ({ surfaceId }) => surfaceId === supportId,
        );
        if (platform) return platform.elevationMeters;
      }
    }
    return point.y ?? this.terrainMarkerHeight(point);
  }

  private terrainMarkerHeight(point: GroundPointMeters): number {
    const sample = this.terrainModel?.sample(point);
    return sample
      ? Math.max(sample.heightMeters, sample.waterSurfaceMeters ?? sample.heightMeters)
      : 0;
  }

  private cameraClearanceMeters(): number {
    return Math.max(
      0,
      this.camera.position.y -
        this.terrainMarkerHeight({ x: this.camera.position.x, z: this.camera.position.z }),
    );
  }

  private updateArena(
    bounds: ArenaBoundsMeters,
    obstacles: readonly ArenaObstacle[],
    structureIds: readonly string[],
    specification?: Terrain,
    battleId?: string,
    scenarioId?: string,
  ): void {
    const cliffHamlet = usesCliffHamletArt(scenarioId);
    const hillside = scenarioId === CLIFF_HAMLET_HILLSIDE_SCENARIO_ID;
    const hamletBuildings = cliffHamlet || hillside;
    const terrainKey = JSON.stringify([battleId, scenarioId, bounds, specification !== undefined]);
    if (terrainKey !== this.currentTerrainKey) {
      const enteringCliffHamlet = cliffHamlet && this.arenaArt !== 'cliff-hamlet';
      const enteringHillside = hillside && this.arenaArt !== 'cliff-hamlet-hillside';
      this.currentTerrainKey = terrainKey;
      this.arenaArt = isRiverbankPort(scenarioId)
        ? 'riverbank-port'
        : scenarioId?.startsWith('wooded-gorge-') || scenarioId === 'split-rock-shelter'
          ? 'wooded-gorge'
          : scenarioId === MARSH_BASIN_SCENARIO_ID || scenarioId === MARSH_BASIN_RANK_SCENARIO_ID
            ? 'marsh'
            : scenarioId === INHABITED_VILLAGE_SCENARIO_ID
              ? 'inhabited-village'
              : scenarioId === OLD_CEMETERY_SCENARIO_ID
                ? 'old-cemetery'
                : scenarioId === ABANDONED_VILLAGE_SCENARIO_ID
                  ? 'abandoned-village'
                  : scenarioId === 'frankish-estate'
                    ? 'frankish-estate'
                    : cliffHamlet
                      ? 'cliff-hamlet'
                      : hillside
                        ? 'cliff-hamlet-hillside'
                        : scenarioId === 'barricade-trial-open' ||
                            scenarioId === 'barricade-trial-barricaded'
                          ? 'barricade-trial'
                          : structureIds.length > 0
                            ? 'timber'
                            : specification?.cells.some(
                                  ({ waterSurfaceMeters }) => waterSurfaceMeters !== undefined,
                                )
                              ? 'ford'
                              : 'meadow';
      if (enteringCliffHamlet) this.camera.alpha = -1.08;
      if (enteringHillside) this.camera.alpha = -1.22;
      this.terrainModel = specification ? new TerrainModel(bounds, specification) : undefined;
      this.vegetationMeshes = [];
      this.terrainVisual = null;
      this.updateTerrainSnowCover = undefined;
      for (const child of this.arenaRoot.getChildren()) {
        if (child instanceof Mesh) this.shadows.removeShadowCaster(child, false);
        child.dispose(false, true);
      }
      const width = bounds.maxX - bounds.minX;
      const depth = bounds.maxZ - bounds.minZ;
      const centerX = (bounds.minX + bounds.maxX) / 2;
      const centerZ = (bounds.minZ + bounds.maxZ) / 2;
      const surroundings = MeshBuilder.CreateGround(
        'arena-surroundings',
        { width: width + 42, height: depth + 42 },
        this.scene,
      );
      surroundings.position.set(
        centerX,
        (specification ? Math.min(0, ...specification.heightsMeters) : 0) - 0.035,
        centerZ,
      );
      const appearance = arenaAppearance(this.arenaArt);
      const drySurroundings = appearance.ground.grass.scale(0.55);
      const surroundingsMaterial = material(this.scene, 'surrounding-grass', drySurroundings);
      surroundings.material = surroundingsMaterial;
      surroundings.onDisposeObservable.add(() => {
        if (surroundings.material !== surroundingsMaterial) surroundingsMaterial.dispose();
      });
      surroundings.parent = this.arenaRoot;
      surroundings.isPickable = false;
      surroundings.checkCollisions = true;
      surroundings.receiveShadows = true;
      if (this.terrainModel && specification) {
        const suppressedVegetationPoints = obstacles
          .filter(
            ({ obstacleId }) =>
              obstacleId === FLANKING_TREE_ID || obstacleId.startsWith(GORGE_TRUNK_PREFIX),
          )
          .map(({ boundsMeters }) => ({
            x: (boundsMeters.minX + boundsMeters.maxX) / 2,
            z: (boundsMeters.minZ + boundsMeters.maxZ) / 2,
          }));
        const meshes = createTerrainMeshes(
          this.scene,
          this.arenaRoot,
          this.terrainModel,
          specification,
          this.arenaArt,
          { suppressedVegetationPoints },
        );
        this.terrain = meshes.ground;
        if (scenarioId === BRIDGE_FORD_SCENARIO_ID) {
          createTimberCausewayArt(this.scene, this.arenaRoot, {
            boundsMeters: BRIDGE_FORD_CAUSEWAY_BOUNDS,
            elevationMeters: BRIDGE_FORD_CAUSEWAY_ELEVATION,
          });
        }
        if (isRiverbankPort(scenarioId)) {
          for (const [minZ, maxZ] of [
            [-9, -7],
            [7, 9],
          ]) {
            createTimberCausewayArt(this.scene, this.arenaRoot, {
              boundsMeters: { minX: -3, maxX: 3, minZ, maxZ },
              elevationMeters: 0.25,
            });
          }
        }
        let surroundingsCover = 0;
        const surroundingsTint = drySurroundings.clone();
        let surroundingsColors: Float32Array | undefined;
        this.updateTerrainSnowCover = (snowDepthMillimeters) => {
          const cover = meshes.updateSnowCover(snowDepthMillimeters);
          if (cover === surroundingsCover) return cover;
          surroundingsCover = cover;
          if (cover === 0) {
            surroundings.removeVerticesData(VertexBuffer.ColorKind);
            surroundingsColors = undefined;
            surroundings.material = surroundingsMaterial;
            return cover;
          }
          Color3.LerpToRef(drySurroundings, SNOW_GROUND_COLOR, cover, surroundingsTint);
          const colors =
            surroundingsColors ?? new Float32Array(surroundings.getTotalVertices() * 4);
          for (let offset = 0; offset < colors.length; offset += 4) {
            colors[offset] = surroundingsTint.r;
            colors[offset + 1] = surroundingsTint.g;
            colors[offset + 2] = surroundingsTint.b;
            colors[offset + 3] = 1;
          }
          if (surroundingsColors)
            surroundings.updateVerticesData(VertexBuffer.ColorKind, colors, false, false);
          else surroundings.setVerticesData(VertexBuffer.ColorKind, colors, true, 4);
          surroundingsColors = colors;
          surroundings.material = meshes.ground.material;
          return cover;
        };
        this.vegetationMeshes = meshes.vegetation;
        for (const mesh of meshes.vegetation) this.shadows.addShadowCaster(mesh, false);
        this.terrainVisual = {
          art: this.arenaArt,
          groundVertices: meshes.ground.getTotalVertices(),
          waterTriangles: meshes.waterTriangles,
          vegetationMeshes: meshes.vegetation.length,
        };
      } else {
        this.createFlatGround(width, depth, centerX, centerZ);
      }
    }

    const structureIdSet = new Set(structureIds);
    const observedObstacles = obstacles.filter(({ obstacleId }) => !structureIdSet.has(obstacleId));
    const obstacleKey = `${battleId}:${scenarioId}:${boundsKey(bounds, observedObstacles)}`;
    if (obstacleKey === this.currentObstacleKey) return;
    this.currentObstacleKey = obstacleKey;
    this.firelightWallCasters = /^timber-gate-lighting-(?:day|dusk|night)$/.test(scenarioId ?? '')
      ? []
      : undefined;
    this.authoredCanopy = null;
    for (const child of this.obstacleRoot.getChildren()) {
      if (child instanceof Mesh) this.shadows.removeShadowCaster(child, false);
      child.dispose(false, true);
    }
    const estateObstacles =
      scenarioId === 'frankish-estate'
        ? observedObstacles.filter(({ obstacleId }) =>
            isFrankishEstateObstacle(scenarioId, obstacleId),
          )
        : [];
    if (estateObstacles.length > 0) {
      createFrankishEstateArt(this.scene, this.obstacleRoot, estateObstacles, this.shadows);
      if (this.terrainVisual)
        this.terrainVisual = { ...this.terrainVisual, estateBuildings: estateObstacles.length };
    }
    const cliffHamletObstacles = hamletBuildings
      ? observedObstacles.filter(({ obstacleId }) => isCliffHamletObstacle(obstacleId))
      : [];
    if (cliffHamletObstacles.length > 0) {
      const hamlet = createCliffHamletArt(this.scene, this.obstacleRoot, cliffHamletObstacles);
      for (const mesh of hamlet.decoration) this.shadows.addShadowCaster(mesh, false);
    }
    const crossroadsInn = scenarioId === CROSSROADS_INN_SCENARIO_ID;
    const crossroadsBuildings = crossroadsInn
      ? observedObstacles.filter(
          ({ obstacleId }) =>
            obstacleId === CROSSROADS_INN_BUILDING_ID || obstacleId === CROSSROADS_INN_STABLE_ID,
        )
      : [];
    if (crossroadsBuildings.length > 0)
      createCrossroadsInnArt(this.scene, this.obstacleRoot, crossroadsBuildings, this.shadows);
    const warehouses = isRiverbankPort(scenarioId)
      ? observedObstacles.filter(
          ({ obstacleId }) =>
            obstacleId === RIVERBANK_PORT_NORTH_WAREHOUSE_ID ||
            obstacleId === RIVERBANK_PORT_SOUTH_WAREHOUSE_ID,
        )
      : [];
    if (warehouses.length > 0)
      createRiverbankWarehouseArt(this.scene, this.obstacleRoot, warehouses, this.shadows);
    const oldCemetery = scenarioId === OLD_CEMETERY_SCENARIO_ID;
    if (oldCemetery) {
      const chapel = observedObstacles.find(
        ({ obstacleId }) => obstacleId === OLD_CEMETERY_CHAPEL_ID,
      );
      const graves = observedObstacles.filter(({ obstacleId }) =>
        obstacleId.startsWith(OLD_CEMETERY_GRAVE_PREFIX),
      );
      createOldCemeteryArt(this.scene, this.obstacleRoot, chapel, graves, this.shadows);
    }
    const inhabitedVillage = scenarioId === INHABITED_VILLAGE_SCENARIO_ID;
    if (inhabitedVillage) {
      const chapel = observedObstacles.find(
        ({ obstacleId }) => obstacleId === INHABITED_VILLAGE_CHAPEL_ID,
      );
      createOldCemeteryArt(this.scene, this.obstacleRoot, chapel, [], this.shadows);
      createInhabitedVillageArt(this.scene, this.obstacleRoot, observedObstacles, this.shadows);
    }
    const ordinaryObstacles = observedObstacles.filter(
      ({ obstacleId }) =>
        !isFrankishEstateObstacle(scenarioId, obstacleId) &&
        (!hamletBuildings || !isCliffHamletObstacle(obstacleId)),
    );
    const hamletYard = hillside || scenarioId === HAMLET_YARD_SCENARIO_ID;
    const knightsTower = isKnightsTowerScenario(scenarioId);
    const abandonedVillage = scenarioId === ABANDONED_VILLAGE_SCENARIO_ID;
    for (const obstacle of ordinaryObstacles) {
      if (scenarioId === 'split-rock-shelter') {
        const art = createRockShelterObstacleArt(this.scene, this.obstacleRoot, obstacle);
        if (art) {
          this.shadows.addShadowCaster(art.rock, false);
          continue;
        }
      }
      const isRidgeFence = obstacle.obstacleId === RIDGE_FENCE_OBSTACLE_ID;
      const isBarricade = obstacle.obstacleId === BARRICADE_OBSTACLE_ID;
      if (crossroadsBuildings.includes(obstacle) || warehouses.includes(obstacle)) continue;
      if (inhabitedVillage) {
        const { obstacleId } = obstacle;
        if (obstacleId.startsWith(INHABITED_VILLAGE_BUILDING_PREFIX)) continue;
        const perimeter = obstacleId.startsWith(INHABITED_VILLAGE_WALL_PREFIX);
        if (
          perimeter ||
          obstacleId.startsWith(INHABITED_VILLAGE_PLOT_PREFIX) ||
          obstacleId === INHABITED_VILLAGE_COUNTER_ID
        ) {
          const wall = createTimberBarrierArt(
            this.scene,
            this.obstacleRoot,
            obstacle,
            perimeter ? 'palisade' : 'fence',
          );
          this.shadows.addShadowCaster(wall, false);
          continue;
        }
      }
      if (oldCemetery) {
        const { obstacleId } = obstacle;
        if (
          obstacleId === OLD_CEMETERY_CHAPEL_ID ||
          obstacleId.startsWith(OLD_CEMETERY_GRAVE_PREFIX)
        )
          continue;
        const pier = obstacleId.startsWith(OLD_CEMETERY_PIER_PREFIX);
        if (pier || obstacleId.startsWith(OLD_CEMETERY_WALL_PREFIX)) {
          const wall = createFieldstoneWallArt(
            this.scene,
            this.obstacleRoot,
            obstacle,
            pier ? 'pier' : 'wall',
          );
          this.shadows.addShadowCaster(wall, false);
          continue;
        }
      }
      if (abandonedVillage) {
        const rubble = obstacle.obstacleId.startsWith(ABANDONED_VILLAGE_RUBBLE_PREFIX);
        if (rubble || obstacle.obstacleId.startsWith(ABANDONED_VILLAGE_WALL_PREFIX)) {
          const ruin = createFieldstoneWallArt(
            this.scene,
            this.obstacleRoot,
            obstacle,
            rubble ? 'rubble' : 'wall',
          );
          this.shadows.addShadowCaster(ruin, false);
          continue;
        }
      }
      if (knightsTower && obstacle.obstacleId === KNIGHTS_TOWER_STOREHOUSE_ID) {
        createKnightsTowerStorehouseArt(this.scene, this.obstacleRoot, obstacle, this.shadows);
        continue;
      }
      if (
        scenarioId === BRIDGE_FORD_SCENARIO_ID &&
        obstacle.obstacleId.startsWith(BRIDGE_FORD_PARAPET_PREFIX)
      ) {
        const parapet = createTimberCausewayParapetArt(this.scene, this.obstacleRoot, obstacle);
        this.shadows.addShadowCaster(parapet, false);
        continue;
      }
      const isCoveredWell =
        (inhabitedVillage && obstacle.obstacleId.startsWith(INHABITED_VILLAGE_WELL_PREFIX)) ||
        (hamletYard && obstacle.obstacleId === 'hamlet-yard-well') ||
        (knightsTower && obstacle.obstacleId === KNIGHTS_TOWER_WELL_ID) ||
        (crossroadsInn && obstacle.obstacleId === CROSSROADS_INN_WELL_ID);
      if (isCoveredWell) {
        const { decoration } = createStoneWellArt(
          this.scene,
          this.obstacleRoot,
          obstacle,
          'closed',
        );
        this.shadows.addShadowCaster(decoration, false);
        continue;
      }
      if (crossroadsInn || knightsTower) {
        const pier = obstacle.obstacleId.startsWith(
          knightsTower ? KNIGHTS_TOWER_PIER_PREFIX : CROSSROADS_INN_PIER_PREFIX,
        );
        const stoneWall = knightsTower
          ? obstacle.obstacleId.startsWith(KNIGHTS_TOWER_WALL_PREFIX) ||
            obstacle.obstacleId.startsWith('tower-')
          : obstacle.obstacleId.startsWith(CROSSROADS_INN_WALL_PREFIX);
        if (pier || stoneWall) {
          const wall = createFieldstoneWallArt(
            this.scene,
            this.obstacleRoot,
            obstacle,
            pier ? 'pier' : 'wall',
          );
          this.shadows.addShadowCaster(wall, false);
          continue;
        }
      }
      const isYardFence = hamletYard && obstacle.obstacleId.startsWith('hamlet-yard-fence-');
      const isYardGatePost = hamletYard && obstacle.obstacleId.startsWith('hamlet-yard-gate-');
      if (isRidgeFence || isBarricade || isYardFence || isYardGatePost) {
        const barrier = createTimberBarrierArt(
          this.scene,
          this.obstacleRoot,
          obstacle,
          isYardGatePost ? 'gate' : isBarricade ? 'barricade' : 'fence',
        );
        this.shadows.addShadowCaster(barrier, false);
        continue;
      }
      const obstacleWidth = obstacle.boundsMeters.maxX - obstacle.boundsMeters.minX;
      const obstacleDepth = obstacle.boundsMeters.maxZ - obstacle.boundsMeters.minZ;
      const isFlankingTree = obstacle.obstacleId === FLANKING_TREE_ID;
      const isGorgeTrunk = obstacle.obstacleId.startsWith(GORGE_TRUNK_PREFIX);
      const isTree = isFlankingTree || isGorgeTrunk;
      const isFlankingBuilding =
        obstacle.obstacleId === FLANKING_BUILDING_ID ||
        obstacle.obstacleId === COVER_ROUTE_BUILDING_ID;
      const centerX = (obstacle.boundsMeters.minX + obstacle.boundsMeters.maxX) / 2;
      const centerZ = (obstacle.boundsMeters.minZ + obstacle.boundsMeters.maxZ) / 2;
      const baseElevation = obstacle.baseElevationMeters ?? 0;
      const roofHeight = isFlankingBuilding ? Math.min(0.45, obstacle.heightMeters * 0.12) : 0;
      const obstacleBodyHeight = obstacle.heightMeters - roofHeight;
      const rock = MeshBuilder.CreateBox(
        `obstacle-${obstacle.obstacleId}`,
        { width: obstacleWidth, depth: obstacleDepth, height: obstacleBodyHeight },
        this.scene,
      );
      rock.position.set(centerX, baseElevation + obstacleBodyHeight / 2, centerZ);
      const obstacleMaterial = material(
        this.scene,
        `${isTree ? 'timber' : isFlankingBuilding ? 'plaster' : 'stone'}-${obstacle.obstacleId}`,
        isTree
          ? new Color3(0.3, 0.18, 0.08)
          : isFlankingBuilding
            ? new Color3(0.52, 0.45, 0.33)
            : arenaAppearance(this.arenaArt).stoneDetail.scale(0.78),
      );
      rock.material = obstacleMaterial;
      rock.parent = this.obstacleRoot;
      rock.isPickable = true;
      rock.checkCollisions = true;
      rock.receiveShadows = true;
      this.shadows.addShadowCaster(rock, false);
      if (
        obstacle.obstacleId === 'western-stone-wall' ||
        obstacle.obstacleId === 'eastern-stone-wall'
      )
        this.firelightWallCasters?.push(rock);

      if (isTree) {
        const canopy = MeshBuilder.CreateSphere(
          `incidental-canopy-${obstacle.obstacleId}`,
          {
            diameter: Math.max(obstacleWidth, obstacleDepth) * (isGorgeTrunk ? 3.2 : 2.1),
            segments: 10,
          },
          this.scene,
        );
        canopy.position.set(
          centerX,
          baseElevation + obstacle.heightMeters * (isGorgeTrunk ? 0.98 : 0.82),
          centerZ,
        );
        canopy.scaling.y = 0.72;
        const canopyMaterial = material(
          this.scene,
          `incidental-canopy-material-${obstacle.obstacleId}`,
          new Color3(0.19, 0.34, 0.12),
        );
        canopyMaterial.alpha = 0.82;
        canopy.material = canopyMaterial;
        canopy.parent = this.obstacleRoot;
        canopy.isPickable = false;
        canopy.checkCollisions = false;
        canopy.receiveShadows = false;
        if (isFlankingTree) this.authoredCanopy = canopy;
      }

      if (isFlankingBuilding) {
        const roof = MeshBuilder.CreateBox(
          `roof-${obstacle.obstacleId}`,
          { width: obstacleWidth, depth: obstacleDepth, height: roofHeight },
          this.scene,
        );
        roof.position.set(centerX, baseElevation + obstacleBodyHeight + roofHeight / 2, centerZ);
        roof.material = material(
          this.scene,
          `roof-material-${obstacle.obstacleId}`,
          new Color3(0.22, 0.14, 0.08),
        );
        roof.parent = this.obstacleRoot;
        roof.isPickable = true;
        roof.checkCollisions = true;
        roof.receiveShadows = true;
        this.shadows.addShadowCaster(roof, false);
      }
    }
  }

  private createFlatGround(width: number, depth: number, centerX: number, centerZ: number): void {
    const ground = MeshBuilder.CreateGround(
      'training-ground',
      { width, height: depth, subdivisions: 32 },
      this.scene,
    );
    ground.position.set(centerX, 0, centerZ);
    ground.material = material(
      this.scene,
      'training-grass',
      arenaAppearance(this.arenaArt).ground.grass,
    );
    const positions = ground.getVerticesData(VertexBuffer.PositionKind);
    if (positions) {
      const colors = new Float32Array((positions.length / 3) * 4);
      for (let vertex = 0; vertex < positions.length / 3; vertex += 1) {
        const x = positions[vertex * 3];
        const z = positions[vertex * 3 + 2];
        const shade =
          0.9 + 0.06 * Math.sin(x * 0.39 + z * 0.61) + 0.04 * Math.cos(x * 1.27 - z * 0.83);
        colors.set([shade, shade, shade * 0.97, 1], vertex * 4);
      }
      ground.setVerticesData(VertexBuffer.ColorKind, colors, false, 4);
    }
    ground.parent = this.arenaRoot;
    ground.isPickable = true;
    ground.checkCollisions = true;
    ground.receiveShadows = true;
    this.terrain = ground;
  }

  private createFigure(
    entityId: string,
    own: boolean,
    equipment: EquipmentLoadout | undefined,
    weaponState?: WeaponState,
    leader = false,
    mounted = false,
    drivingCart = false,
    ridingHorse = false,
  ): Figure {
    const root = new TransformNode(`figure-${entityId}`, this.scene);
    const reedKit = this.observation?.factionId === 'hill' ? !own : own;
    const kitFaction = reedKit ? 'reed' : 'hill';
    const visible = visibleEquipment(equipment, weaponState, drivingCart);
    const stowedGear = equipment?.ranged ? this.createStowedGear(root, equipment) : undefined;
    if (stowedGear)
      for (const mesh of Object.values(stowedGear)) this.setupWarriorMesh(mesh, entityId, own);
    const figure: Figure = {
      entityId,
      root,
      skin: this.createFigureSkin(
        root,
        entityId,
        own,
        kitFaction,
        leader,
        'low',
        visible,
        mounted,
        ridingHorse,
      ),
      own,
      kitFaction,
      leader,
      equipmentKey: visible.key,
      visibleGear: visible,
      ...(stowedGear ? { stowedGear } : {}),
      pose: initialWarriorPoseState(),
      lastPoseTick: -1,
      mounted,
      ridingHorse,
    };
    this.setStowedGear(figure);
    this.syncFigureShadowCasters(figure);
    this.figures.set(entityId, figure);
    return figure;
  }

  private async loadWarriorArt(filename: ImportedWarriorAsset): Promise<void> {
    const request = new AbortController();
    const asset: { request?: AbortController; container?: AssetContainer } = { request };
    this.importedWarriorAssets.set(filename, asset);
    try {
      const response = await fetch(`/assets/${filename}.glb`, { signal: request.signal });
      if (!response.ok) return;
      const bytes = await response.arrayBuffer();
      if (this.disposed) return;
      const container = await loadWarriorContainer(new Uint8Array(bytes), this.scene);
      if (this.disposed) {
        container.dispose();
        return;
      }
      asset.container = container;
      this.figureDetailDirty = true;
    } catch {
      // The figure keeps an available skin when this asset cannot load.
    }
  }

  private warriorArtContainer(art: WarriorArt, detail: WarriorDetail) {
    const filename: ImportedWarriorAsset = detail === 'low' ? `${art}-low` : art;
    if (!this.importedWarriorAssets.has(filename)) void this.loadWarriorArt(filename);
    return this.importedWarriorAssets.get(filename)?.container;
  }

  private availableWarriorSkin(
    art: WarriorArt,
    detail: WarriorDetail,
    faction: KitFaction,
  ): WarriorSkinSource {
    const fallback = IMPORTED_WARRIOR_FALLBACK[art];
    const candidates = fallback ? [art, fallback] : [art];
    for (const candidate of candidates) {
      const container = this.warriorArtContainer(candidate, detail);
      if (container) return { art: candidate, detail, container };
      if (detail === 'high') {
        // Keep a fitted silhouette while the inspection asset loads.
        const low = this.warriorArtContainer(candidate, 'low');
        if (low) return { art: candidate, detail: 'low' as const, container: low };
      }
    }
    return this.warriorDefaults[faction];
  }

  private importedWarriorArtFor(
    entityId: string,
    own: boolean,
    kitFaction: KitFaction,
    visible: Figure['visibleGear'],
    mounted: boolean,
    ridingHorse: boolean,
  ): WarriorArt {
    if (visible.drivingCart) return 'cart-driver';
    if (own && !mounted && !ridingHorse) {
      if (kitFaction === 'reed' && usesDromedaryHandlerArt(this.observation?.scenarioId, entityId))
        return this.dromedaryHandlerArt;
      if (
        visible.weaponKind === 'axe' &&
        !visible.nodes.has('Quiver') &&
        this.ownedDogHandlers.has(entityId)
      )
        return DOG_HANDLER_ART[kitFaction];
    }
    // A quiver identifies the archer even during a swap. Losing a weapon or
    // stowing the shield must never change the warrior's body.
    const color = kitFaction === 'reed' ? 'green' : 'red';
    if (visible.nodes.has('Quiver')) return `${color}-bow`;
    switch (visible.weaponKind) {
      case 'spear':
        return ridingHorse ? `mounted-${color}-pike` : `${color}-pike`;
      case 'axe':
        return `${color}-axe`;
      case 'dagger':
      case 'sword':
        return `${color}-sword`;
    }
  }

  private createFigureSkin(
    root: TransformNode,
    entityId: string,
    own: boolean,
    kitFaction: KitFaction,
    leader: boolean,
    detail: WarriorDetail,
    visible: Figure['visibleGear'],
    mounted = false,
    ridingHorse = false,
  ): FigureSkin {
    const art = this.importedWarriorArtFor(
      entityId,
      own,
      kitFaction,
      visible,
      mounted,
      ridingHorse,
    );
    const imported = this.availableWarriorSkin(art, detail, kitFaction);
    detail = imported.detail;
    const { container } = imported;
    const prefix = `${own ? 'own' : 'contact'}-${entityId}-${detail}-`;
    const instance = container.instantiateModelsToScene((name) => `${prefix}${name}`, false);
    for (const node of instance.rootNodes) node.parent = root;
    if (!visible.drivingCart && !isDromedaryHandlerArt(imported.art)) {
      adaptFittedWarriorGear({
        rootNodes: instance.rootNodes,
        prefix,
        culture: this.warriorCulture,
        weaponKind: visible.weaponKind,
        faction: kitFaction,
        ranged: visible.nodes.has('Quiver'),
        // Keep the fitted nodes available for detail changes; the observed equipment set controls enablement.
        shield: visible.shieldKit,
      });
    }
    const nodes = descendants(instance.rootNodes);
    const equipmentNodes = nodes.filter((node) =>
      [
        'Body',
        'Shield',
        'Spear',
        'Sword',
        'Axe',
        'Bow',
        'Quiver',
        'Dagger',
        'StowedShield',
        'StowedSword',
      ].includes(sourceName(node.name)),
    );
    for (const node of equipmentNodes) {
      const name = sourceName(node.name);
      node.setEnabled(showsWarriorGear(imported.art, visible.nodes, name));
    }
    const meshes = nodes.filter((node): node is Mesh => node instanceof Mesh);
    const dromedaryHandler = isDromedaryHandlerArt(imported.art);
    // The quiver stays equipped when an archer draws his sword.
    applyWarriorAppearance(
      container,
      meshes,
      entityId,
      dromedaryHandler
        ? 'axe'
        : visible.nodes.has('Quiver')
          ? 'archer'
          : visible.nodes.has('Axe')
            ? 'axe'
            : 'infantry',
    );
    for (const mesh of meshes) {
      if (
        imported.art === 'cart-driver' &&
        kitFaction === 'hill' &&
        sourceName(mesh.name) === 'Body'
      )
        applyHillDriverMantle(mesh);
      this.setupWarriorMesh(mesh, entityId, own);
      if (detail === 'high') {
        mesh.receiveShadows = true;
        // A held weapon can leave its bind-pose bounds in a close view.
        if (
          belongsToSourceNode(mesh, 'Spear') ||
          belongsToSourceNode(mesh, 'Axe') ||
          belongsToSourceNode(mesh, 'Bow') ||
          belongsToSourceNode(mesh, 'Sword')
        )
          mesh.alwaysSelectAsActiveMesh = true;
      }
    }
    const leaderCloakMeshes = meshes.filter((mesh) => belongsToSourceNode(mesh, 'LeaderCloak'));
    const leftHand = nodes.find(
      (node): node is TransformNode =>
        node instanceof TransformNode && node.name === prefix + 'Hand.L',
    );
    // A spearman can mount while the seated sculpt is still unavailable.
    const reinGrip =
      visible.weaponKind === 'spear' && !visible.nodes.has('Quiver') ? leftHand : undefined;
    const skin: FigureSkin = {
      art: imported.art,
      detail,
      sourceContainer: container,
      rootNodes: instance.rootNodes,
      animations: instance.animationGroups,
      skeletons: instance.skeletons,
      equipmentNodes,
      meshes,
      leaderCloakMeshes,
      rig: new WarriorRig(instance.animationGroups, prefix, imported.art),
      ...(reinGrip ? { reinGrip } : {}),
      ...((isDogHandlerArt(imported.art) || dromedaryHandler) && leftHand
        ? { leadGrip: leftHand }
        : {}),
    };
    if (detail === 'high' && visible.arrowLength && !dromedaryHandler) {
      // Parent the display shaft to the skinned string. Flight belongs to
      // observed projectiles and starts after this shaft disappears.
      const nock = nodes.find((node) => node.name === prefix + 'BowNock');
      if (nock) {
        const length = visible.arrowLength;
        const arrow = MeshBuilder.CreateLathe(
          'nocked-arrow',
          {
            shape: [
              [0, 0],
              [0.009, 0],
              [0.009, length - 0.085],
              [0.022, length - 0.085],
              [0, length],
            ].map(([r, y]) => new Vector3(r, y, 0)),
            tessellation: 6,
            sideOrientation: Mesh.DOUBLESIDE,
          },
          this.scene,
        );
        arrow.parent = nock;
        arrow.rotation.z = Math.PI / 2;
        arrow.material = this.arrowMaterial;
        arrow.isPickable = false;
        arrow.setEnabled(false);
        skin.nockedArrow = arrow;
      }
    }
    setLeaderCloakVisibility(skin, own, leader);
    if (detail === 'low' && (skin.art === 'green-pike' || skin.art === 'red-pike')) {
      const rigidShield = this.rigidShieldBatches.attach(kitFaction, skin);
      if (rigidShield) skin.rigidShield = rigidShield;
    }
    return skin;
  }

  private setupWarriorMesh(mesh: Mesh, entityId: string, own: boolean): void {
    mesh.isPickable = own;
    mesh.metadata = own ? { ownEntityId: entityId } : { contactEntityId: entityId };
  }

  private syncFigureShadowCasters(figure: Figure): void {
    const meshes = [...figure.skin.meshes, ...Object.values(figure.stowedGear ?? {})];
    for (const mesh of meshes) {
      if (
        mesh.isEnabled(true) &&
        (!this.simplerDistantShadows ||
          figure.skin.detail === 'high' ||
          belongsToSourceNode(mesh, 'Body'))
      ) {
        this.shadows.addShadowCaster(mesh, false);
      } else {
        this.shadows.removeShadowCaster(mesh, false);
      }
    }
  }

  private updateFigureDetails(): void {
    if (!this.figureDetailDirty) return;
    this.figureDetailDirty = false;
    const candidates: { figure: Figure; distance: number }[] = [];
    for (const figure of this.figures.values()) {
      const distance = Vector3.DistanceSquared(this.camera.position, figure.root.position);
      const threshold =
        figure.skin.detail === 'high' ? HIGH_DETAIL_EXIT_METERS : HIGH_DETAIL_ENTER_METERS;
      if (distance <= threshold * threshold) candidates.push({ figure, distance });
    }
    candidates.sort((a, b) => {
      const aSelected = a.figure.entityId === this.selectedEntityId;
      const bSelected = b.figure.entityId === this.selectedEntityId;
      return Number(bSelected) - Number(aSelected) || a.distance - b.distance;
    });
    const close = new Set(
      candidates.slice(0, HIGH_DETAIL_WARRIOR_LIMIT).map(({ figure }) => figure),
    );
    const changes: { figure: Figure; detail: WarriorDetail }[] = [];
    const queueChange = (figure: Figure, detail: WarriorDetail) => {
      const art = this.importedWarriorArtFor(
        figure.entityId,
        figure.own,
        figure.kitFaction,
        figure.visibleGear,
        figure.mounted,
        figure.ridingHorse,
      );
      const imported = this.availableWarriorSkin(art, detail, figure.kitFaction);
      if (figure.skin.detail !== imported.detail || figure.skin.art !== imported.art)
        changes.push({ figure, detail });
    };
    for (const figure of this.figures.values()) {
      if (figure.skin.detail === 'high' && !close.has(figure)) queueChange(figure, 'low');
    }
    for (const figure of close) queueChange(figure, 'high');
    for (const figure of this.figures.values()) {
      if (figure.skin.detail === 'low' && !close.has(figure)) queueChange(figure, 'low');
    }
    this.figureDetailDirty = changes.length > DETAIL_CHANGES_PER_FRAME;
    for (const { figure, detail } of changes.slice(0, DETAIL_CHANGES_PER_FRAME))
      this.replaceFigureSkin(figure, detail);
    if (changes.length > 0) {
      this.invalidateShadows();
      this.queueProjection();
    }
  }

  private replaceFigureSkin(
    figure: Figure,
    detail: WarriorDetail,
    mounted = figure.mounted,
    ridingHorse = figure.ridingHorse,
  ): void {
    const previous = figure.skin;
    figure.skin = this.createFigureSkin(
      figure.root,
      figure.entityId,
      figure.own,
      figure.kitFaction,
      figure.leader,
      detail,
      figure.visibleGear,
      mounted,
      ridingHorse,
    );
    // Only blend poses sampled from the same sculpt's bind landmarks.
    if (figure.skin.art !== previous.art) delete figure.poseTransition;
    this.setStowedGear(figure);
    this.applyFigurePose(figure, figure.lastPoseTick);
    if (previous.woundMarks) {
      const owner = this.observation?.ownEntities.find(
        ({ entityId }) => entityId === figure.entityId,
      );
      if (owner) this.updateWoundMarks(figure, owner);
    }
    this.disposeFigureSkin(previous);
    this.syncFigureShadowCasters(figure);
  }

  private createStowedGear(
    root: TransformNode,
    equipment: EquipmentLoadout,
  ): NonNullable<Figure['stowedGear']> {
    const shieldProfile = getShieldProfile(equipment.shieldProfileId);
    const sidearmProfile = getWeaponProfile(equipment.weaponProfileId);
    const sidearmLength = sidearmProfile?.lengthMeters ?? 0.96;
    const shortSidearm = sidearmProfile?.kind === 'dagger';
    const bowHalfLength =
      (getBowProfile(equipment.ranged!.bowProfileId)?.lengthMeters ?? 1.915) / 2;
    const shield = MeshBuilder.CreateCylinder(
      'stowed-round-shield',
      {
        diameter: shieldProfile?.diameterMeters ?? 0.9,
        height: shieldProfile?.boardThicknessMeters ?? 0.0085,
        tessellation: 24,
      },
      this.scene,
    );
    shield.rotation.x = Math.PI / 2;
    shield.position.set(0, 1.16, -0.4);
    shield.material = this.gearWood;
    shield.parent = root;
    let sidearm: Mesh;
    if (sidearmProfile?.kind === 'spear') {
      sidearm = createStowedSpear(root, this.warriorCulture);
    } else {
      sidearm = MeshBuilder.CreateBox(
        'stowed-sidearm',
        {
          width: shortSidearm ? 0.075 : 0.12,
          height: sidearmLength,
          depth: shortSidearm ? 0.05 : 0.08,
        },
        this.scene,
      );
      sidearm.position.set(0.34, shortSidearm ? 0.86 : 0.72, -0.07);
      sidearm.rotation.z = -0.18;
      sidearm.material = this.gearLeather;
      sidearm.parent = root;
    }
    const bow = MeshBuilder.CreateTube(
      'stowed-self-bow',
      {
        path: [
          new Vector3(-0.26, 1.05 - bowHalfLength, -0.2),
          new Vector3(-0.26, 1.05 - bowHalfLength * 0.62, -0.35),
          new Vector3(-0.26, 1.05, -0.42),
          new Vector3(-0.26, 1.05 + bowHalfLength * 0.62, -0.35),
          new Vector3(-0.26, 1.05 + bowHalfLength, -0.2),
        ],
        radius: 0.025,
        tessellation: 6,
      },
      this.scene,
    );
    bow.material = this.gearWood;
    bow.parent = root;
    return { shield, sidearm, bow };
  }

  private setStowedGear(figure: Figure): void {
    const gear = figure.stowedGear;
    if (!gear) return;
    const { visibleGear: visible, skin } = figure;
    if (isDromedaryHandlerArt(skin.art)) {
      for (const mesh of Object.values(gear)) mesh.setEnabled(false);
      return;
    }
    const hasFittedGear = (name: string) =>
      visible.nodes.has(name) && skin.equipmentNodes.some((node) => sourceName(node.name) === name);
    gear.shield.setEnabled(visible.nodes.has('StowedShield') && !hasFittedGear('StowedShield'));
    gear.sidearm.setEnabled(visible.stowWeapon && !hasFittedGear('StowedSword'));
    gear.bow.setEnabled(visible.stowBow);
  }

  private updateFigureEquipment(
    figure: Figure,
    equipment: EquipmentLoadout | undefined,
    weaponState: WeaponState | undefined,
    mounted: boolean,
    ridingHorse: boolean,
    drivingCart = false,
  ): void {
    const visible = visibleEquipment(equipment, weaponState, drivingCart);
    if (
      figure.equipmentKey === visible.key &&
      figure.mounted === mounted &&
      figure.ridingHorse === ridingHorse
    )
      return;
    const art = this.importedWarriorArtFor(
      figure.entityId,
      figure.own,
      figure.kitFaction,
      visible,
      mounted,
      ridingHorse,
    );
    const imported = this.availableWarriorSkin(art, figure.skin.detail, figure.kitFaction);
    const changeKit =
      figure.visibleGear.weaponKind !== visible.weaponKind ||
      figure.visibleGear.nodes.has('Quiver') !== visible.nodes.has('Quiver');
    if (changeKit) {
      for (const mesh of Object.values(figure.stowedGear ?? {})) {
        this.shadows.removeShadowCaster(mesh, false);
        mesh.dispose();
      }
      delete figure.stowedGear;
      if (equipment?.ranged && !drivingCart) {
        figure.stowedGear = this.createStowedGear(figure.root, equipment);
        for (const mesh of Object.values(figure.stowedGear))
          this.setupWarriorMesh(mesh, figure.entityId, figure.own);
      }
    }
    const rebuild =
      changeKit ||
      figure.skin.art !== imported.art ||
      figure.visibleGear.drivingCart !== visible.drivingCart;
    figure.equipmentKey = visible.key;
    figure.visibleGear = visible;
    if (rebuild) {
      this.replaceFigureSkin(figure, figure.skin.detail, mounted, ridingHorse);
      return;
    }
    for (const node of figure.skin.equipmentNodes) {
      const name = sourceName(node.name);
      node.setEnabled(
        showsWarriorGear(figure.skin.art, visible.nodes, name, figure.pose.pose.clip),
      );
    }
    this.setStowedGear(figure);
    this.syncFigureShadowCasters(figure);
  }

  private updateOwnFigure(
    entity: LivingEntity,
    reaction: ObservedReaction | undefined,
    settled: boolean,
    mounted: boolean,
    ridingHorse: boolean,
    mountedBobMeters: number,
    cartDriver: CartDriverSeat | undefined,
    observedStrikes?: ReadonlyMap<string, number>,
    observedArrowReleases?: ReadonlyMap<string, number>,
  ): void {
    const leader = (entity.leadershipExpertise ?? 0) > 0;
    if (
      entity.condition?.incapacitated ||
      entity.meleeState?.phase === 'incapacitated' ||
      entity.rangedState?.phase === 'incapacitated'
    )
      cartDriver = undefined;
    let figure = this.figures.get(entity.entityId);
    if (!figure || !figure.own) {
      if (figure) this.disposeFigure(figure);
      figure = this.createFigure(
        entity.entityId,
        true,
        entity.equipment,
        entity.weaponState,
        leader,
        mounted,
        !!cartDriver,
        ridingHorse,
      );
    }
    if (figure.leader !== leader) {
      setLeaderCloakVisibility(figure.skin, figure.own, leader);
      figure.leader = leader;
      this.syncFigureShadowCasters(figure);
      this.invalidateShadows();
    }
    this.updateFigureEquipment(
      figure,
      entity.equipment,
      entity.weaponState,
      mounted,
      ridingHorse,
      !!cartDriver,
    );
    figure.root.position.set(
      entity.positionMeters.x,
      entity.positionMeters.y,
      entity.positionMeters.z,
    );
    figure.root.rotation.y = entity.facingRadians;
    this.updateObservedPose(
      figure,
      {
        positionMeters: entity.positionMeters,
        facingRadians: entity.facingRadians,
        tick: this.observation?.tick ?? 0,
        weaponKind: getWeaponProfile(entity.equipment?.weaponProfileId ?? '')?.kind ?? 'spear',
        ...(entity.meleeState ? { meleeState: entity.meleeState } : {}),
        ...(entity.weaponState ? { weaponState: entity.weaponState } : {}),
        ...(entity.rangedState ? { rangedState: entity.rangedState } : {}),
        shieldBraced: entity.shieldBraced === true,
        incapacitated: entity.condition?.incapacitated === true,
        ...(reaction ? { reaction } : {}),
        ...(observedStrikes
          ? { preserveMeleeMotion: true, observedStrikeTick: observedStrikes.get(entity.entityId) }
          : {}),
        ...(observedArrowReleases
          ? { observedArrowReleaseTick: observedArrowReleases.get(entity.entityId) }
          : {}),
        mounted,
        ridingHorse,
        mountedBobMeters,
        settled,
      },
      cartDriver,
    );
    this.updateMoraleMarkers(
      figure,
      leader,
      entity.moraleState?.status,
      entity.condition?.incapacitated === true,
    );
    this.updateWoundMarks(figure, entity);
    this.removeLastSeen(entity.entityId);
  }

  private updateWoundMarks(figure: Figure, entity: LivingEntity): void {
    const { skin } = figure;
    if (
      !skin.woundMarks &&
      skin.skeletons[0] &&
      entity.condition?.wounds.some(({ kind }) => kind === 'cut' || kind === 'puncture')
    ) {
      const sourceSkeleton = skin.sourceContainer.skeletons[0];
      const source = sourceSkeleton
        ? {
            skeleton: sourceSkeleton,
            body: skin.sourceContainer.meshes.filter(
              (mesh) => mesh.getTotalVertices() > 0 && belongsToSourceNode(mesh, 'Body'),
            ),
          }
        : undefined;
      skin.woundMarks = this.woundVisuals.bind(figure.entityId, skin.skeletons[0], source);
    }
    skin.woundMarks?.update(entity.condition, entity.meleeState);
  }

  private updateEnemyFigure(
    contact: EnemyContact,
    reaction: ObservedReaction | undefined,
    settled: boolean,
    mounted: boolean,
    ridingHorse: boolean,
    mountedBobMeters: number,
    cartDriver: CartDriverSeat | undefined,
    observedStrikes?: ReadonlyMap<string, number>,
    observedArrowReleases?: ReadonlyMap<string, number>,
  ): void {
    if (
      contact.meleeState?.phase === 'incapacitated' ||
      contact.rangedState?.phase === 'incapacitated'
    )
      cartDriver = undefined;
    let figure = this.figures.get(contact.entityId);
    if (!figure || figure.own) {
      if (figure) this.disposeFigure(figure);
      figure = this.createFigure(
        contact.entityId,
        false,
        contact.equipment,
        contact.weaponState,
        false,
        mounted,
        !!cartDriver,
        ridingHorse,
      );
    }
    this.updateFigureEquipment(
      figure,
      contact.equipment,
      contact.weaponState,
      mounted,
      ridingHorse,
      !!cartDriver,
    );
    figure.root.position.set(
      contact.positionMeters.x,
      contact.positionMeters.y,
      contact.positionMeters.z,
    );
    figure.root.rotation.y = contact.facingRadians ?? 0;
    this.updateObservedPose(
      figure,
      {
        positionMeters: contact.positionMeters,
        facingRadians: contact.facingRadians,
        tick: contact.observedTick,
        weaponKind: getWeaponProfile(contact.equipment?.weaponProfileId ?? '')?.kind ?? 'spear',
        ...(contact.meleeState ? { meleeState: contact.meleeState } : {}),
        ...(contact.weaponState ? { weaponState: contact.weaponState } : {}),
        ...(contact.rangedState ? { rangedState: contact.rangedState } : {}),
        shieldBraced: contact.shieldBraced === true,
        ...(reaction ? { reaction } : {}),
        ...(observedStrikes
          ? { preserveMeleeMotion: true, observedStrikeTick: observedStrikes.get(contact.entityId) }
          : {}),
        ...(observedArrowReleases
          ? { observedArrowReleaseTick: observedArrowReleases.get(contact.entityId) }
          : {}),
        mounted,
        ridingHorse,
        mountedBobMeters,
        settled,
      },
      cartDriver,
    );
    this.updateMoraleMarkers(
      figure,
      false,
      contact.moraleStatus,
      contact.meleeState?.phase === 'incapacitated',
    );
    this.removeLastSeen(contact.entityId);
  }

  private updateMoraleMarkers(
    figure: Figure,
    leader: boolean,
    status: MoraleStatus | undefined,
    incapacitated: boolean,
  ): void {
    if (leader && !figure.leaderMarker) {
      const marker = MeshBuilder.CreatePolyhedron(
        'leader-marker',
        { type: 1, size: 0.13 },
        this.scene,
      );
      marker.parent = figure.root;
      marker.position.y = 2.19;
      marker.material = this.selectedMaterial;
      marker.isPickable = false;
      figure.leaderMarker = marker;
    }
    figure.leaderMarker?.setEnabled(leader && !incapacitated);
    const showMorale = !incapacitated && (status === 'routing' || status === 'recovering');
    if (showMorale && !figure.moraleMarker) {
      const marker = MeshBuilder.CreateSphere(
        'morale-marker',
        { diameter: 0.19, segments: 8 },
        this.scene,
      );
      marker.parent = figure.root;
      marker.isPickable = false;
      figure.moraleMarker = marker;
    }
    if (figure.moraleMarker) {
      figure.moraleMarker.position.y = leader ? 2.42 : 2.16;
      figure.moraleMarker.material =
        status === 'routing' ? this.routingMaterial : this.recoveryMaterial;
      figure.moraleMarker.setEnabled(showMorale);
    }
  }

  private updateLastSeen(contact: EnemyContact): void {
    const visibleFigure = this.figures.get(contact.entityId);
    if (visibleFigure) {
      this.disposeFigure(visibleFigure);
      this.figures.delete(contact.entityId);
    }
    let marker = this.lastSeen.get(contact.entityId);
    if (!marker) {
      marker = MeshBuilder.CreateTorus(
        `last-seen-${contact.entityId}`,
        { diameter: 1.35, thickness: 0.13, tessellation: 24 },
        this.scene,
      );
      marker.material = material(
        this.scene,
        `last-seen-material-${contact.entityId}`,
        new Color3(0.68, 0.2, 0.16),
      );
      marker.visibility = 0.65;
      marker.isPickable = false;
      this.lastSeen.set(contact.entityId, marker);
    }
    marker.position.set(
      contact.positionMeters.x,
      this.terrainMarkerHeight(contact.positionMeters) + 0.04,
      contact.positionMeters.z,
    );
  }

  private removeLastSeen(entityId: string): void {
    const marker = this.lastSeen.get(entityId);
    marker?.dispose(false, true);
    this.lastSeen.delete(entityId);
  }

  private disposeFigure(figure: Figure): void {
    figure.cartReins?.dispose();
    this.disposeFigureSkin(figure.skin);
    for (const mesh of Object.values(figure.stowedGear ?? {}))
      this.shadows.removeShadowCaster(mesh, false);
    figure.root.dispose(false, false);
  }

  private disposeFigureSkin(skin: FigureSkin): void {
    skin.woundMarks?.dispose();
    this.rigidShieldBatches.detach(skin.rigidShield);
    for (const mesh of skin.meshes) this.shadows.removeShadowCaster(mesh, false);
    for (const animation of skin.animations) animation.dispose();
    for (const skeleton of skin.skeletons) skeleton.dispose();
    for (const root of skin.rootNodes) root.dispose(false, false);
  }

  private updateObservedPose(
    figure: Figure,
    input: WarriorPoseInput,
    cartDriver?: CartDriverSeat,
  ): void {
    const diagnostics = this.renderDiagnostics;
    const startedAt = diagnostics ? performance.now() : 0;
    const previous = figure.pose.pose;
    const showingContact = showingMeleeContact(figure.pose, input);
    figure.pose = updateWarriorPose(figure.pose, input);
    const { pose } = figure.pose;
    figure.root.rotation.x = pose.fallPitchRadians;
    figure.root.position.y =
      input.positionMeters.y + pose.heightMeters + (input.mountedBobMeters ?? 0);
    const mounted = input.mounted === true;
    const ridingHorse = input.ridingHorse === true;
    const cartSeatChanged = !!figure.cartDriver !== !!cartDriver;
    const ridingChanged = figure.ridingHorse !== ridingHorse;
    const mountedChanged = figure.mounted !== mounted || ridingChanged;
    if (
      figure.lastPoseTick >= 0 &&
      !cartSeatChanged &&
      !cartDriver &&
      !ridingChanged &&
      (previous.clip !== pose.clip || mountedChanged)
    ) {
      figure.poseTransition = {
        from: figure.skin.rig.capture(),
        ...(!figure.mounted && previous.clip === 'Guard' ? { guardOffset: GUARD_OFFSET } : {}),
        tick: poseTransitionTick(figure.pose, input),
      };
    }
    figure.mounted = mounted;
    figure.ridingHorse = ridingHorse;
    if (cartDriver) {
      figure.cartDriver = cartDriver;
      const { vehicle } = cartDriver;
      figure.root.position.copyFrom(cartDriverPosition(vehicle));
      figure.root.rotation.set(0, vehicle.facingRadians, 0);
    } else delete figure.cartDriver;
    // At the seating tick the figure jumps to its new origin and may also
    // switch rigs. Mixing the old leg pose here can pull boots through the horse.
    if (cartSeatChanged || cartDriver || ridingChanged) delete figure.poseTransition;
    if (showingContact || (input.settled && pose.clip === 'Fall')) delete figure.poseTransition;
    if (
      input.tick !== figure.lastPoseTick ||
      mountedChanged ||
      cartSeatChanged ||
      previous.clip !== pose.clip ||
      previous.progress !== pose.progress ||
      previous.defenseYawRadians !== pose.defenseYawRadians
    ) {
      this.applyFigurePose(figure, input.tick);
      figure.lastPoseTick = input.tick;
      diagnostics?.recordPoseSample(
        figure.own ? 'own' : 'enemy',
        figure.skin.detail,
        pose.clip,
        pose.progress,
      );
    }
    diagnostics?.recordTiming('pose', performance.now() - startedAt);
  }

  private applyFigurePose(figure: Figure, tick: number): void {
    const { clip, progress, defenseYawRadians } = figure.pose.pose;
    const transition = figure.poseTransition;
    const part = transition
      ? Math.max(0, Math.min(1, (tick - transition.tick) / POSE_BLEND_TICKS))
      : 1;
    const mix = part * part * (3 - 2 * part);
    if (part === 1) delete figure.poseTransition;
    const gear = figure.visibleGear;
    const drivingCart = figure.cartDriver !== undefined;
    const fittedDriver = drivingCart && figure.skin.art === 'cart-driver';
    const dromedaryHandler = isDromedaryHandlerArt(figure.skin.art);
    // Relax the arms as soon as the sword and shield are put away.
    const carryBow =
      !dromedaryHandler && (gear.nodes.has('Bow') || (gear.stowMelee && gear.stowBow));
    figure.skin.rig.apply(
      fittedDriver ? 'Idle' : clip,
      fittedDriver
        ? (Math.max(0, tick) % CART_DRIVER_IDLE_CYCLE_TICKS) / CART_DRIVER_IDLE_CYCLE_TICKS
        : progress,
      mix,
      transition?.from,
      figure.mounted,
      carryBow,
      defenseYawRadians,
      figure.ridingHorse,
      drivingCart,
      dromedaryHandler && !this.dromedaryTeam?.showLead,
    );
    figure.skin.nockedArrow?.setEnabled(
      gear.nodes.has('Bow') && clip === 'Bow' && progress >= 0.215 && progress < 0.72,
    );
    if (isDogHandlerArt(figure.skin.art)) {
      const showShield = gear.nodes.has('Shield') && showsHandlerShield(clip);
      let changed = false;
      for (const node of figure.skin.equipmentNodes) {
        if (sourceName(node.name) !== 'Shield' || node.isEnabled(false) === showShield) continue;
        node.setEnabled(showShield);
        changed = true;
      }
      if (changed) {
        this.syncFigureShadowCasters(figure);
        this.invalidateShadows();
      }
    }
    // The guard flexes both knees. Lower the visual rig by the
    // lost leg height while the feet are planted, leaving world state alone.
    const crouch = clip === 'Guard' && !figure.mounted && !drivingCart ? GUARD_OFFSET : 0;
    for (const root of figure.skin.rootNodes) {
      if (root instanceof TransformNode)
        root.position.y = crouch * mix + (transition?.guardOffset ?? 0) * (1 - mix);
    }
  }

  private refreshCartReins(): void {
    for (const figure of this.figures.values()) {
      if (!figure.cartDriver && !figure.cartReins) continue;
      const horse = figure.cartDriver?.horse;
      if (!horse || !this.animals?.hasFittedDraftHarness(horse.entityId)) {
        figure.cartReins?.dispose();
        delete figure.cartReins;
        continue;
      }
      figure.cartReins ??= new CartDrivingReins(this.scene, this.gearLeather, figure.entityId);
      const bob = this.animals.horseBobMeters(horse.entityId);
      for (const side of CART_REIN_SIDES) {
        const grip = figure.skin.rig.cartReinGrip(side);
        if (grip) figure.cartReins.update(side, cartReinPath(horse, bob, side, grip));
      }
    }
  }

  private refreshDogLeads(): void {
    const dogs = this.observation?.warDogs;
    if (!dogs?.length && !this.dogLeads.size) return;
    const stillAttached = new Set<string>();
    for (const dog of dogs ?? []) {
      if (!holdsDogLead(dog)) continue;
      const figure = this.figures.get(dog.handlerEntityId);
      const grip = figure?.skin.leadGrip;
      if (!figure || !grip || !grip.isEnabled(true) || !handlingPose(figure.pose.pose.clip))
        continue;
      const ring = this.animals?.dogLeadRing(dog.dogEntityId);
      if (!ring) continue;
      let lead = this.dogLeads.get(dog.dogEntityId);
      if (!lead) {
        lead = new DogLead(this.scene, this.getLeadLeather(), dog.handlerEntityId);
        this.dogLeads.set(dog.dogEntityId, lead);
      }
      const hand = grip.computeWorldMatrix(true).getTranslation();
      const side = Vector3.TransformNormal(
        Vector3.Right(),
        figure.root.computeWorldMatrix(true),
      ).normalize();
      lead.update(hand, side, ring, (point) => this.terrainMarkerHeight(point));
      stillAttached.add(dog.dogEntityId);
    }
    for (const [id, lead] of this.dogLeads) {
      if (stillAttached.has(id)) continue;
      lead.dispose();
      this.dogLeads.delete(id);
    }
  }

  private refreshDromedaryLead(): void {
    const team = this.dromedaryTeam;
    const figure = team?.showLead ? this.figures.get(team.handler.entityId) : undefined;
    const grip = figure?.skin.leadGrip;
    const ring = team?.showLead ? this.animals?.dromedaryLeadRing(team.animal.entityId) : undefined;
    if (!figure?.own || !grip?.isEnabled(true) || !ring || !handlingPose(figure.pose.pose.clip)) {
      this.dromedaryLead?.dispose();
      this.dromedaryLead = undefined;
      return;
    }
    this.dromedaryLead ??= new DromedaryLead(this.scene, this.getLeadLeather(), figure.entityId);
    const side = Vector3.TransformNormal(
      Vector3.Right(),
      figure.root.computeWorldMatrix(true),
    ).normalize();
    this.dromedaryLead.update(grip.computeWorldMatrix(true).getTranslation(), side, ring, (point) =>
      this.terrainMarkerHeight(point),
    );
  }

  private getLeadLeather(): StandardMaterial {
    if (!this.leadLeather) {
      this.leadLeather = material(this.scene, 'animal-lead-leather', new Color3(0.43, 0.23, 0.12));
      this.leadLeather.emissiveColor.set(0.035, 0.014, 0.005);
    }
    return this.leadLeather;
  }

  private updateSelectionRings(): void {
    const selectedMembers = new Set(
      this.observation?.ownGroups
        .filter((group) =>
          this.commandInput.contextual
            ? this.commandInput.selectedGroupIds.includes(group.groupId)
            : group.groupId === this.selectedGroupId,
        )
        .flatMap((group) => group.memberIds),
    );
    const expected = new Set<string>();
    for (const entity of this.observation?.ownEntities ?? []) {
      const isSelected = entity.entityId === this.selectedEntityId;
      if (!isSelected && !selectedMembers.has(entity.entityId)) continue;
      expected.add(entity.entityId);
      let ring = this.selectionRings.get(entity.entityId);
      if (!ring) {
        ring = MeshBuilder.CreateTorus(
          `selection-${entity.entityId}`,
          { diameter: 1.45, thickness: 0.09, tessellation: 24 },
          this.scene,
        );
        ring.isPickable = false;
        this.selectionRings.set(entity.entityId, ring);
      }
      ring.position.set(
        entity.positionMeters.x,
        entity.positionMeters.y + 0.055,
        entity.positionMeters.z,
      );
      if (this.spearmanArtPreview) ring.visibility = isSelected ? 0.28 : 0.1;
      ring.material = isSelected ? this.selectedMaterial : this.groupMaterial;
    }
    for (const [entityId, ring] of this.selectionRings) {
      if (!expected.has(entityId)) {
        ring.dispose(false, false);
        this.selectionRings.delete(entityId);
      }
    }
  }

  private queueProjection(): void {
    if (this.projectionPending) return;
    this.projectionPending = true;
    this.scene.onAfterRenderObservable.addOnce(() => {
      const diagnostics = this.renderDiagnostics;
      const startedAt = diagnostics ? performance.now() : 0;
      this.projectionPending = false;
      this.callbacks.onTerrainVisual(this.terrainVisual);
      this.callbacks.onWeatherVisual(this.weatherVisual);
      this.callbacks.onFireVisual(this.fireVisual);
      this.callbacks.onStructureVisual(this.structureVisual);
      const raisedPlatform = this.observation?.walkableStructure?.platforms.find(
        ({ surfaceId }) => surfaceId === this.walkableStructureVisual.raisedSurfaceId,
      );
      if (raisedPlatform) {
        const projectedPlatform = Vector3.Project(
          new Vector3(
            (raisedPlatform.boundsMeters.minX + raisedPlatform.boundsMeters.maxX) / 2,
            raisedPlatform.elevationMeters + 0.01,
            (raisedPlatform.boundsMeters.minZ + raisedPlatform.boundsMeters.maxZ) / 2,
          ),
          Matrix.IdentityReadOnly,
          this.scene.getTransformMatrix(),
          new Viewport(0, 0, this.engine.getRenderWidth(), this.engine.getRenderHeight()),
        );
        this.callbacks.onWalkableStructureVisual({
          ...this.walkableStructureVisual,
          raisedXRatio: projectedPlatform.x / this.engine.getRenderWidth(),
          raisedYRatio: projectedPlatform.y / this.engine.getRenderHeight(),
        });
      } else {
        this.callbacks.onWalkableStructureVisual(this.walkableStructureVisual);
      }
      const foliageOpacity = this.camera.radius < 13 ? 0.48 : 1;
      if (this.authoredCanopy && this.authoredCanopy.visibility !== foliageOpacity) {
        this.authoredCanopy.visibility = foliageOpacity;
      }
      if (this.vegetationMeshes.some((mesh) => mesh.visibility !== foliageOpacity)) {
        for (const mesh of this.vegetationMeshes) mesh.visibility = foliageOpacity;
        this.invalidateShadows();
      }
      this.callbacks.onProjectileVisual(this.projectileTelemetry);
      const preview = this.routePreview;
      this.callbacks.onRoutePreviewTelemetry(
        preview
          ? {
              kind: preview.kind,
              waypointCount: preview.points.length,
              facingArrowCount:
                preview.stops?.filter((stop) => stop.facingRadians !== undefined).length ?? 0,
              endpoint: { ...preview.destination },
            }
          : null,
      );
      if (this.destinationMarker.isEnabled()) {
        const scale = Math.min(1.8, Math.max(0.8, this.camera.radius / 55));
        this.destinationMarker.scaling.setAll(scale);
        this.destinationMarker.rotation.y = this.camera.alpha + Math.PI / 2;
        this.callbacks.onProjectedMoveDestination({
          x: this.destinationMarker.position.x,
          y: this.destinationMarker.position.y - 0.045,
          z: this.destinationMarker.position.z,
          ...(this.moveDestination?.surfaceId ? { surfaceId: this.moveDestination.surfaceId } : {}),
        });
      } else {
        this.callbacks.onProjectedMoveDestination(null);
      }
      const width = this.engine.getRenderWidth();
      const height = this.engine.getRenderHeight();
      this.callbacks.onVisibleCount(this.figures.size);
      if (this.observation) {
        const contactMeshes = this.scene.meshes.filter((mesh) => mesh.metadata?.contactEntityId);
        const shadowCasters = this.shadows.getShadowMap()?.renderList ?? [];
        let friendlyCloaks = 0;
        let highDetailWarriors = 0;
        let fallenWarriors = 0;
        for (const { own, skin, pose } of this.figures.values()) {
          if (own && skin.leaderCloakMeshes.some((mesh) => mesh.isEnabled(true))) friendlyCloaks++;
          if (skin.detail === 'high') highDetailWarriors++;
          if (pose.pose.clip === 'Fall') fallenWarriors++;
        }
        const visibleEnemy = this.commandInput.contextual
          ? this.observation.enemyContacts.find(({ visibility }) => visibility === 'visible')
          : undefined;
        const enemyProjection = visibleEnemy
          ? Vector3.Project(
              new Vector3(
                visibleEnemy.positionMeters.x,
                visibleEnemy.positionMeters.y + 1.15,
                visibleEnemy.positionMeters.z,
              ),
              Matrix.IdentityReadOnly,
              this.scene.getTransformMatrix(),
              new Viewport(0, 0, width, height),
            )
          : undefined;
        const horseId = this.commandInput.contextual ? this.inspectedAnimalId : undefined;
        const horseCenter = horseId ? this.animals?.horseTorsoCenter(horseId) : undefined;
        const horseProjection = horseCenter
          ? Vector3.Project(
              horseCenter,
              Matrix.IdentityReadOnly,
              this.scene.getTransformMatrix(),
              new Viewport(0, 0, width, height),
            )
          : undefined;
        this.callbacks.onContactVisual({
          ...(visibleEnemy && enemyProjection
            ? {
                firstVisibleEnemy: {
                  entityId: visibleEnemy.entityId,
                  xRatio: enemyProjection.x / width,
                  yRatio: enemyProjection.y / height,
                },
              }
            : {}),
          ...(horseId && horseProjection
            ? {
                inspectedHorse: {
                  entityId: horseId,
                  xRatio: horseProjection.x / width,
                  yRatio: horseProjection.y / height,
                },
              }
            : {}),
          lastSeen: this.lastSeen.size,
          enemyMeshes: contactMeshes.length,
          enemyShadowCasters: shadowCasters.filter((mesh) => mesh.metadata?.contactEntityId).length,
          pickableContacts:
            contactMeshes.filter((mesh) => mesh.isPickable).length +
            [...this.lastSeen.values()].filter((marker) => marker.isPickable).length,
          friendlyCloaks,
          highDetailWarriors,
          lowDetailWarriors: this.figures.size - highDetailWarriors,
          fallenWarriors,
        });
      }
      const group = this.observation?.ownGroups.find(
        (candidate) => candidate.groupId === this.selectedGroupId,
      );
      const entity = this.observation?.ownEntities.find(
        (candidate) =>
          candidate.entityId === this.selectedEntityId ||
          (this.selectedEntityId === null && group?.memberIds.includes(candidate.entityId)),
      );
      if (!entity) {
        this.callbacks.onProjectedOwnEntity(null);
        diagnostics?.recordTiming('projection', performance.now() - startedAt);
        return;
      }
      const figure = this.figures.get(entity.entityId);
      const projected = Vector3.Project(
        new Vector3(
          entity.positionMeters.x,
          entity.positionMeters.y + 1.15,
          entity.positionMeters.z,
        ),
        Matrix.IdentityReadOnly,
        this.scene.getTransformMatrix(),
        new Viewport(0, 0, width, height),
      );
      const sidearmKind =
        getWeaponProfile(entity.equipment?.weaponProfileId ?? '')?.kind ?? 'spear';
      this.callbacks.onProjectedOwnEntity({
        entityId: entity.entityId,
        warriorArt: figure?.skin.art,
        weaponKind: entity.weaponState?.mode === 'bow' ? 'bow' : sidearmKind,
        ...(sidearmKind === 'dagger'
          ? {
              daggerMeshVisible:
                figure?.skin.meshes.some(
                  (mesh) =>
                    belongsToSourceNode(mesh, 'Dagger') &&
                    mesh.isEnabled() &&
                    mesh.getTotalVertices() > 0,
                ) ?? false,
            }
          : {}),
        xRatio: projected.x / width,
        yRatio: projected.y / height,
        cameraPosition: {
          x: this.camera.position.x,
          y: this.camera.position.y,
          z: this.camera.position.z,
        },
        ...(figure
          ? {
              pose: {
                clip: figure.pose.pose.clip,
                progress: figure.pose.pose.progress,
                pitch: figure.pose.pose.fallPitchRadians,
                tick: figure.lastPoseTick,
                detail: figure.skin.detail,
              },
            }
          : {}),
      });
      diagnostics?.recordTiming('projection', performance.now() - startedAt);
    });
  }
}
