import {
  ArcRotateCamera,
  AssetContainer,
  Color3,
  Color4,
  DirectionalLight,
  HemisphericLight,
  Mesh,
  MeshBuilder,
  Node,
  Scene,
  SceneLoader,
  ShadowGenerator,
  StandardMaterial,
  TransformNode,
  Vector3,
  Viewport,
  Matrix,
  VertexBuffer,
  type AnimationGroup,
  type Skeleton,
} from '@babylonjs/core';
import type {
  ArenaBoundsMeters,
  ArenaObstacle,
  EnemyContact,
  EquipmentLoadout,
  FactionObservation,
  GroundPointMeters,
  LivingEntity,
  MeleeState,
  MoraleStatus,
} from '../../packages/contracts/src/index.js';
import { getShieldProfile, getWeaponProfile } from '../../packages/simulation/src/equipment.js';
import type { RoutePreview } from '../command/routePreview.js';
import { createGraphicsEngine } from '../graphics/engine.js';

export type BattlefieldCameraPreset = 'overview' | 'focus' | 'close';

interface BattlefieldCallbacks {
  onSelectEntity(entityId: string): void;
  onMove(destination: GroundPointMeters): void;
  onProjectedOwnEntity(projection: ProjectedOwnEntity | null): void;
  onProjectedMoveDestination(destination: GroundPointMeters | null): void;
  onRoutePreviewTelemetry(telemetry: RoutePreviewTelemetry | null): void;
  onVisibleCount(count: number): void;
}

export interface ProjectedOwnEntity {
  entityId: string;
  weaponKind: 'spear' | 'sword' | 'axe';
  xRatio: number;
  yRatio: number;
  cameraPosition: { x: number; y: number; z: number };
}

export interface RoutePreviewTelemetry {
  kind: RoutePreview['kind'];
  waypointCount: number;
  endpoint: GroundPointMeters;
}

interface Figure {
  root: TransformNode;
  animations: AnimationGroup[];
  skeletons: Skeleton[];
  own: boolean;
  equipmentKey: string;
  equipmentNodes: Node[];
  lastPosition: Vector3;
  lastTick: number;
  activeClip: string | null;
  leaderMarker?: Mesh;
  moraleMarker?: Mesh;
}

const FALLBACK_BOUNDS: ArenaBoundsMeters = { minX: -40, maxX: 40, minZ: -30, maxZ: 30 };
const DRAG_THRESHOLD_PIXELS = 6;
const ROUTE_HEIGHT_METERS = 0.11;
const ROUTE_POINT_EPSILON_SQUARED = 0.0025;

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

function visibleEquipment(equipment: EquipmentLoadout | undefined): {
  key: string;
  nodes: ReadonlySet<string>;
} {
  const weapon = equipment ? getWeaponProfile(equipment.weaponProfileId) : undefined;
  const shield = equipment ? getShieldProfile(equipment.shieldProfileId) : undefined;
  const weaponNode = weapon ? `${weapon.kind[0].toUpperCase()}${weapon.kind.slice(1)}` : 'Spear';
  return {
    key: `${weaponNode}|${shield ? 'Shield' : equipment ? 'NoShield' : 'Shield'}`,
    nodes: new Set(['Body', weaponNode, ...(shield || !equipment ? ['Shield'] : [])]),
  };
}

export class BattlefieldScene {
  private readonly engine: import('@babylonjs/core').AbstractEngine;
  private readonly scene: Scene;
  private readonly camera: ArcRotateCamera;
  private readonly ownContainer: AssetContainer;
  private readonly enemyContainer: AssetContainer;
  private readonly figures = new Map<string, Figure>();
  private readonly lastSeen = new Map<string, Mesh>();
  private readonly impactMarkers = new Map<string, Mesh>();
  private readonly selectionRings = new Map<string, Mesh>();
  private readonly arenaRoot: TransformNode;
  private readonly selectedMaterial: StandardMaterial;
  private readonly groupMaterial: StandardMaterial;
  private readonly routingMaterial: StandardMaterial;
  private readonly recoveryMaterial: StandardMaterial;
  private readonly destinationMarker: TransformNode;
  private readonly routeRoot: TransformNode;
  private readonly formationRouteMaterial: StandardMaterial;
  private readonly singleFileRouteMaterial: StandardMaterial;
  private readonly shadows: ShadowGenerator;
  private readonly resizeObserver: ResizeObserver;
  private observation: FactionObservation | null = null;
  private selectedGroupId = '';
  private selectedEntityId: string | null = null;
  private routePreview: RoutePreview | null = null;
  private routeGeometryKey = '';
  private terrain: Mesh | null = null;
  private currentArenaKey = '';
  private disposed = false;
  private pointerDown: { x: number; y: number; button: number } | null = null;
  private projectionPending = false;

  private constructor(
    private readonly canvas: HTMLCanvasElement,
    ownContainer: AssetContainer,
    enemyContainer: AssetContainer,
    private readonly callbacks: BattlefieldCallbacks,
  ) {
    this.engine = ownContainer.scene.getEngine();
    this.scene = ownContainer.scene;
    this.ownContainer = ownContainer;
    this.enemyContainer = enemyContainer;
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
    this.camera.lowerRadiusLimit = 5;
    this.camera.upperRadiusLimit = 180;
    this.camera.wheelDeltaPercentage = 0.012;
    this.camera.panningSensibility = 75;
    this.camera.panningAxis = new Vector3(1, 0, 1);
    this.scene.collisionsEnabled = true;
    this.camera.checkCollisions = true;
    this.camera.collisionRadius = new Vector3(0.25, 0.25, 0.25);
    this.camera.attachControl(canvas, false);
    this.camera.onViewMatrixChangedObservable.add(() => this.queueProjection());

    const ambient = new HemisphericLight('battlefield-sky', new Vector3(0, 1, 0), this.scene);
    ambient.intensity = 0.72;
    ambient.groundColor = new Color3(0.25, 0.28, 0.22);
    const sun = new DirectionalLight('battlefield-sun', new Vector3(-0.45, -1, 0.35), this.scene);
    sun.intensity = 0.86;
    sun.position = new Vector3(36, 80, -28);
    this.shadows = new ShadowGenerator(1024, sun);
    this.shadows.usePercentageCloserFiltering = true;
    this.shadows.filteringQuality = ShadowGenerator.QUALITY_MEDIUM;
    this.shadows.bias = 0.0015;
    this.shadows.normalBias = 0.025;
    this.shadows.setDarkness(0.32);

    this.arenaRoot = new TransformNode('arena-root', this.scene);
    this.selectedMaterial = material(this.scene, 'selected-ring', new Color3(1, 0.79, 0.12));
    this.selectedMaterial.emissiveColor = new Color3(0.65, 0.38, 0.02);
    this.groupMaterial = material(this.scene, 'group-ring', new Color3(0.32, 0.77, 1));
    this.groupMaterial.emissiveColor = new Color3(0.04, 0.26, 0.5);
    this.routingMaterial = material(this.scene, 'routing-marker', new Color3(0.96, 0.34, 0.12));
    this.routingMaterial.emissiveColor = new Color3(0.5, 0.12, 0.04);
    this.recoveryMaterial = material(this.scene, 'recovery-marker', new Color3(0.36, 0.8, 0.61));
    this.recoveryMaterial.emissiveColor = new Color3(0.1, 0.3, 0.18);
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

    this.installPointerControls();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.canvas);
    this.engine.runRenderLoop(() => this.scene.render());
  }

  static async create(
    canvas: HTMLCanvasElement,
    callbacks: BattlefieldCallbacks,
  ): Promise<BattlefieldScene> {
    const preference =
      new URLSearchParams(window.location.search).get('renderer') === 'webgl' ? 'webgl' : 'auto';
    const { engine } = await createGraphicsEngine(canvas, preference);
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    try {
      await import('@babylonjs/loaders/glTF');
      const [own, enemy] = await Promise.all([
        SceneLoader.LoadAssetContainerAsync('/assets/', 'warrior-reed-high.glb', scene),
        SceneLoader.LoadAssetContainerAsync('/assets/', 'warrior-hill-high.glb', scene),
      ]);
      const battlefield = new BattlefieldScene(canvas, own, enemy, callbacks);
      battlefield.resize();
      return battlefield;
    } catch (error) {
      scene.dispose();
      engine.dispose();
      throw error;
    }
  }

  setObservation(observation: FactionObservation | null): void {
    if (this.disposed) return;
    this.observation = observation;
    const bounds = observation?.arenaBoundsMeters ?? FALLBACK_BOUNDS;
    const obstacles = observation?.obstacles ?? [];
    this.updateArena(bounds, obstacles);

    const expectedFigures = new Set<string>();
    const expectedLastSeen = new Set<string>();
    for (const entity of observation?.ownEntities ?? []) {
      expectedFigures.add(entity.entityId);
      this.updateOwnFigure(entity);
    }
    for (const contact of observation?.enemyContacts ?? []) {
      if (contact.visibility === 'visible') {
        expectedFigures.add(contact.entityId);
        this.updateEnemyFigure(contact);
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
    this.updateSelectionRings();
    this.updateImpactMarkers(observation);
    this.queueProjection();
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
    for (const [key, marker] of this.impactMarkers) {
      if (active.has(key)) continue;
      marker.dispose(false, true);
      this.impactMarkers.delete(key);
    }
  }

  setSelection(groupId: string, entityId: string | null): void {
    this.selectedGroupId = groupId;
    this.selectedEntityId = entityId;
    this.updateSelectionRings();
    this.queueProjection();
  }

  setRoutePreview(preview: RoutePreview | null | undefined): void {
    if (this.disposed) return;
    this.routePreview = preview ?? null;
    this.updateRouteGeometry();
    this.callbacks.onRoutePreviewTelemetry(
      preview
        ? {
            kind: preview.kind,
            waypointCount: preview.points.length,
            endpoint: { ...preview.destination },
          }
        : null,
    );
  }

  setMoveDestination(destination: GroundPointMeters | null | undefined): void {
    if (this.disposed) return;
    if (!destination) {
      this.destinationMarker.setEnabled(false);
      this.callbacks.onProjectedMoveDestination(null);
      return;
    }
    this.destinationMarker.position.set(destination.x, 0.045, destination.z);
    this.destinationMarker.setEnabled(true);
    this.queueProjection();
  }

  setCameraPreset(preset: BattlefieldCameraPreset): void {
    this.camera.movement.resetZoomVelocity();
    this.camera.movement.resetRotationVelocity();
    this.camera.movement.resetPanVelocity();
    const bounds = this.observation?.arenaBoundsMeters ?? FALLBACK_BOUNDS;
    let target = new Vector3((bounds.minX + bounds.maxX) / 2, 0, (bounds.minZ + bounds.maxZ) / 2);
    if (preset === 'overview') {
      this.camera.setTarget(target);
      this.camera.radius = Math.max(
        50,
        Math.max(bounds.maxX - bounds.minX, bounds.maxZ - bounds.minZ) * 1.05,
      );
      this.camera.beta = 0.72;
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
            sum.addInPlaceFromFloats(entity.positionMeters.x, 0, entity.positionMeters.z),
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
      target.y = 0.9;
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
    if (preset === 'close' && this.observation?.scenarioId === 'melee-duel') {
      this.camera.alpha = 0.26;
      this.camera.beta = 0.96;
      this.camera.radius = 5.5;
    }
    if (
      this.observation?.scenarioId === 'shieldwall-12v12' ||
      this.observation?.scenarioId === 'morale-12v12' ||
      this.observation?.scenarioId.startsWith('skirmish-')
    ) {
      if (preset === 'focus') {
        this.camera.radius = Math.max(12, formationRadius * 5);
        this.camera.beta = 0.9;
      } else if (preset === 'close') {
        this.camera.alpha = 0.7;
        this.camera.beta = 0.92;
      }
    }
    this.queueProjection();
  }

  resize(): void {
    this.engine.resize();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.resizeObserver.disconnect();
    window.removeEventListener('resize', this.resizeHandler);
    this.canvas.removeEventListener('pointerdown', this.pointerDownHandler);
    this.canvas.removeEventListener('pointerup', this.pointerUpHandler);
    this.canvas.removeEventListener('contextmenu', this.contextMenuHandler);
    for (const figure of this.figures.values()) this.disposeFigure(figure);
    this.figures.clear();
    this.ownContainer.dispose();
    this.enemyContainer.dispose();
    this.shadows.dispose();
    this.scene.dispose();
    this.engine.dispose();
  }

  private readonly resizeHandler = () => this.resize();
  private readonly contextMenuHandler = (event: Event) => event.preventDefault();
  private readonly pointerDownHandler = (event: PointerEvent) => {
    this.pointerDown = { x: event.clientX, y: event.clientY, button: event.button };
  };
  private readonly pointerUpHandler = (event: PointerEvent) => {
    const down = this.pointerDown;
    this.pointerDown = null;
    if (!down || down.button !== event.button) return;
    if (Math.hypot(event.clientX - down.x, event.clientY - down.y) > DRAG_THRESHOLD_PIXELS) return;
    const pick = this.scene.pick(this.scene.pointerX, this.scene.pointerY);
    if (!pick?.hit || !pick.pickedMesh) return;
    if (event.button === 0) {
      const entityId = pick.pickedMesh.metadata?.ownEntityId as string | undefined;
      if (entityId) this.callbacks.onSelectEntity(entityId);
    } else if (event.button === 2 && pick.pickedMesh === this.terrain && pick.pickedPoint) {
      this.callbacks.onMove({ x: pick.pickedPoint.x, z: pick.pickedPoint.z });
    }
  };

  private installPointerControls(): void {
    window.addEventListener('resize', this.resizeHandler);
    this.canvas.addEventListener('pointerdown', this.pointerDownHandler);
    this.canvas.addEventListener('pointerup', this.pointerUpHandler);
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
    if (!preview || preview.kind === 'unreachable') return;

    const points = preview.points.reduce<Vector3[]>((route, point) => {
      const next = new Vector3(point.x, ROUTE_HEIGHT_METERS, point.z);
      const previous = route.at(-1);
      if (!previous || Vector3.DistanceSquared(previous, next) > ROUTE_POINT_EPSILON_SQUARED)
        route.push(next);
      return route;
    }, []);
    if (points.length < 2) return;

    if (preview.kind === 'formation') {
      this.createRouteTube('formation-route-line', points, 0.11, this.formationRouteMaterial);
    } else {
      this.createDashedRoute(points);
    }
    for (const [index, point] of points.slice(1, -1).entries()) {
      const waypoint = MeshBuilder.CreateCylinder(
        `route-waypoint-${index}`,
        {
          height: 0.075,
          diameter: preview.kind === 'single-file' ? 0.72 : 0.58,
          tessellation: preview.kind === 'single-file' ? 4 : 20,
        },
        this.scene,
      );
      waypoint.position.copyFrom(point);
      waypoint.position.y = ROUTE_HEIGHT_METERS;
      waypoint.rotation.y = preview.kind === 'single-file' ? Math.PI / 4 : 0;
      waypoint.material =
        preview.kind === 'single-file' ? this.singleFileRouteMaterial : this.formationRouteMaterial;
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

  private updateArena(bounds: ArenaBoundsMeters, obstacles: readonly ArenaObstacle[]): void {
    const key = boundsKey(bounds, obstacles);
    if (key === this.currentArenaKey) return;
    this.currentArenaKey = key;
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
    surroundings.position.set(centerX, -0.035, centerZ);
    surroundings.material = material(this.scene, 'surrounding-grass', new Color3(0.17, 0.23, 0.13));
    surroundings.parent = this.arenaRoot;
    surroundings.isPickable = false;
    surroundings.checkCollisions = true;
    surroundings.receiveShadows = true;
    const ground = MeshBuilder.CreateGround(
      'training-ground',
      { width, height: depth, subdivisions: 32 },
      this.scene,
    );
    ground.position.set(centerX, 0, centerZ);
    ground.material = material(this.scene, 'training-grass', new Color3(0.25, 0.33, 0.17));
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

    for (const obstacle of obstacles) {
      const obstacleWidth = obstacle.boundsMeters.maxX - obstacle.boundsMeters.minX;
      const obstacleDepth = obstacle.boundsMeters.maxZ - obstacle.boundsMeters.minZ;
      const rock = MeshBuilder.CreateBox(
        `obstacle-${obstacle.obstacleId}`,
        { width: obstacleWidth, depth: obstacleDepth, height: obstacle.heightMeters },
        this.scene,
      );
      rock.position.set(
        (obstacle.boundsMeters.minX + obstacle.boundsMeters.maxX) / 2,
        obstacle.heightMeters / 2,
        (obstacle.boundsMeters.minZ + obstacle.boundsMeters.maxZ) / 2,
      );
      rock.material = material(
        this.scene,
        `stone-${obstacle.obstacleId}`,
        new Color3(0.35, 0.34, 0.31),
      );
      rock.parent = this.arenaRoot;
      rock.isPickable = true;
      rock.checkCollisions = true;
      rock.receiveShadows = true;
      this.shadows.addShadowCaster(rock, false);
    }
  }

  private createFigure(
    entityId: string,
    own: boolean,
    equipment: EquipmentLoadout | undefined,
  ): Figure {
    const container = own ? this.ownContainer : this.enemyContainer;
    const instance = container.instantiateModelsToScene(
      (name) => `${own ? 'own' : 'contact'}-${entityId}-${name}`,
      false,
    );
    const root = new TransformNode(`figure-${entityId}`, this.scene);
    for (const node of instance.rootNodes) node.parent = root;
    const equipmentNodes = descendants(instance.rootNodes).filter((node) =>
      ['Body', 'Shield', 'Spear', 'Sword', 'Axe', 'Bow', 'Quiver'].includes(sourceName(node.name)),
    );
    const visible = visibleEquipment(equipment);
    for (const node of equipmentNodes) {
      const name = sourceName(node.name);
      node.setEnabled(visible.nodes.has(name));
    }
    const meshes = root.getChildMeshes(false);
    for (const mesh of meshes) {
      mesh.isPickable = own;
      mesh.metadata = own ? { ownEntityId: entityId } : null;
      if (mesh.isEnabled(true)) this.shadows.addShadowCaster(mesh, false);
    }
    const figure = {
      root,
      animations: instance.animationGroups,
      skeletons: instance.skeletons,
      own,
      equipmentKey: visible.key,
      equipmentNodes,
      lastPosition: new Vector3(Number.NaN, Number.NaN, Number.NaN),
      lastTick: -1,
      activeClip: null,
    };
    this.figures.set(entityId, figure);
    return figure;
  }

  private updateFigureEquipment(figure: Figure, equipment: EquipmentLoadout | undefined): void {
    const visible = visibleEquipment(equipment);
    if (figure.equipmentKey === visible.key) return;
    const meshes = figure.root.getChildMeshes(false);
    for (const mesh of meshes) this.shadows.removeShadowCaster(mesh, false);
    for (const node of figure.equipmentNodes)
      node.setEnabled(visible.nodes.has(sourceName(node.name)));
    for (const mesh of meshes) if (mesh.isEnabled(true)) this.shadows.addShadowCaster(mesh, false);
    figure.equipmentKey = visible.key;
  }

  private updateOwnFigure(entity: LivingEntity): void {
    let figure = this.figures.get(entity.entityId);
    if (!figure || !figure.own) {
      if (figure) this.disposeFigure(figure);
      figure = this.createFigure(entity.entityId, true, entity.equipment);
    }
    this.updateFigureEquipment(figure, entity.equipment);
    figure.root.position.set(
      entity.positionMeters.x,
      entity.positionMeters.y,
      entity.positionMeters.z,
    );
    figure.root.rotation.y = entity.facingRadians;
    this.seekObservedAnimation(
      figure,
      entity.positionMeters,
      this.observation?.tick ?? 0,
      entity.meleeState,
      entity.shieldBraced,
    );
    this.updateMoraleMarkers(
      figure,
      (entity.leadershipExpertise ?? 0) > 0,
      entity.moraleState?.status,
      entity.condition?.incapacitated === true,
    );
    this.removeLastSeen(entity.entityId);
  }

  private updateEnemyFigure(contact: EnemyContact): void {
    let figure = this.figures.get(contact.entityId);
    if (!figure || figure.own) {
      if (figure) this.disposeFigure(figure);
      figure = this.createFigure(contact.entityId, false, contact.equipment);
    }
    this.updateFigureEquipment(figure, contact.equipment);
    figure.root.position.set(
      contact.positionMeters.x,
      contact.positionMeters.y,
      contact.positionMeters.z,
    );
    figure.root.rotation.y = contact.facingRadians ?? 0;
    this.seekObservedAnimation(
      figure,
      contact.positionMeters,
      contact.observedTick,
      contact.meleeState,
      contact.shieldBraced,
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
    marker.position.set(contact.positionMeters.x, 0.04, contact.positionMeters.z);
  }

  private removeLastSeen(entityId: string): void {
    const marker = this.lastSeen.get(entityId);
    marker?.dispose(false, true);
    this.lastSeen.delete(entityId);
  }

  private disposeFigure(figure: Figure): void {
    for (const mesh of figure.root.getChildMeshes(false))
      this.shadows.removeShadowCaster(mesh, false);
    for (const animation of figure.animations) animation.dispose();
    for (const skeleton of figure.skeletons) skeleton.dispose();
    figure.root.dispose(false, false);
  }

  private seekObservedAnimation(
    figure: Figure,
    position: { x: number; y: number; z: number },
    tick: number,
    meleeState?: MeleeState,
    shieldBraced = false,
  ): void {
    const next = new Vector3(position.x, position.y, position.z);
    const incapacitated = meleeState?.phase === 'incapacitated';
    const fallProgress = incapacitated ? Math.min(1, (tick - meleeState.phaseStartedTick) / 12) : 0;
    figure.root.rotation.x = (-fallProgress * Math.PI) / 2;
    figure.root.position.y = position.y + fallProgress * 0.32;
    if (tick === figure.lastTick && Vector3.DistanceSquared(next, figure.lastPosition) <= 0.0001)
      return;
    const moved =
      figure.lastTick >= 0 &&
      tick > figure.lastTick &&
      Vector3.DistanceSquared(next, figure.lastPosition) > 0.0001;
    const striking = meleeState?.phase === 'wind-up' || meleeState?.phase === 'recovery';
    const clip =
      shieldBraced && !incapacitated
        ? striking
          ? 'GuardMelee'
          : moved
            ? 'GuardMarch'
            : 'Guard'
        : striking
          ? 'Melee'
          : moved
            ? 'March'
            : 'Idle';
    const animation = figure.animations.find((group) => sourceName(group.name) === clip);
    if (animation) {
      if (figure.activeClip !== clip) {
        const previous = figure.animations.find(
          (group) => sourceName(group.name) === figure.activeClip,
        );
        previous?.stop();
        animation.start(true, 1);
        animation.pause();
        figure.activeClip = clip;
      }
      const durationSeconds = moved ? 1 : 2.4;
      let progress = incapacitated ? 0 : ((tick / 30) % durationSeconds) / durationSeconds;
      if (striking) {
        const phaseProgress = Math.min(
          1,
          Math.max(
            0,
            (tick - meleeState.phaseStartedTick) /
              Math.max(1, meleeState.phaseEndsTick - meleeState.phaseStartedTick),
          ),
        );
        progress =
          meleeState.phase === 'wind-up' ? phaseProgress * 0.65 : 0.65 + phaseProgress * 0.35;
      }
      animation.goToFrame(animation.from + progress * Math.max(1, animation.to - animation.from));
    }
    figure.lastPosition.copyFrom(next);
    figure.lastTick = tick;
  }

  private updateSelectionRings(): void {
    const selectedMembers = new Set(
      this.observation?.ownGroups.find((group) => group.groupId === this.selectedGroupId)
        ?.memberIds ?? [],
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
      ring.position.set(entity.positionMeters.x, 0.055, entity.positionMeters.z);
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
      this.projectionPending = false;
      if (this.destinationMarker.isEnabled()) {
        const scale = Math.min(1.8, Math.max(0.8, this.camera.radius / 55));
        this.destinationMarker.scaling.setAll(scale);
        this.destinationMarker.rotation.y = this.camera.alpha + Math.PI / 2;
        this.callbacks.onProjectedMoveDestination({
          x: this.destinationMarker.position.x,
          z: this.destinationMarker.position.z,
        });
      } else {
        this.callbacks.onProjectedMoveDestination(null);
      }
      this.callbacks.onVisibleCount(this.figures.size);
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
        return;
      }
      const width = this.engine.getRenderWidth();
      const height = this.engine.getRenderHeight();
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
      this.callbacks.onProjectedOwnEntity({
        entityId: entity.entityId,
        weaponKind: getWeaponProfile(entity.equipment?.weaponProfileId ?? '')?.kind ?? 'spear',
        xRatio: projected.x / width,
        yRatio: projected.y / height,
        cameraPosition: {
          x: this.camera.position.x,
          y: this.camera.position.y,
          z: this.camera.position.z,
        },
      });
    });
  }
}
