import {
  ArcRotateCamera,
  Color3,
  Color4,
  DirectionalLight,
  EngineInstrumentation,
  HemisphericLight,
  Matrix,
  Mesh,
  MeshBuilder,
  Quaternion,
  Scene,
  ShadowGenerator,
  StandardMaterial,
  TransformNode,
  Vector3,
  VertexBuffer,
  VertexData,
  type AbstractEngine,
  type Nullable,
} from '@babylonjs/core';

import type {
  CameraView,
  FrameSample,
  Population,
  PrototypeOptions,
  PrototypeScene,
} from '../contract';
import { SkinnedCrowd } from './skinnedCrowd';

type Backend = FrameSample['backend'];
type Faction = 'raven' | 'ember';
type Role = 'spear' | 'melee' | 'archer';

type ComponentKind =
  | 'torso'
  | 'skirt'
  | 'head'
  | 'helmet'
  | 'armLeft'
  | 'armRight'
  | 'legLeft'
  | 'legRight'
  | 'shield'
  | 'spearShaft'
  | 'spearHead'
  | 'axeShaft'
  | 'axeHead'
  | 'swordBlade'
  | 'swordHilt'
  | 'bowUpper'
  | 'bowLower';

interface RigNodes {
  readonly root: TransformNode;
  readonly torso: TransformNode;
  readonly skirt: TransformNode;
  readonly head: TransformNode;
  readonly helmet: TransformNode;
  readonly armLeftJoint: TransformNode;
  readonly armRightJoint: TransformNode;
  readonly legLeftJoint: TransformNode;
  readonly legRightJoint: TransformNode;
  readonly armLeft: TransformNode;
  readonly armRight: TransformNode;
  readonly legLeft: TransformNode;
  readonly legRight: TransformNode;
  readonly shield: TransformNode;
  readonly weaponRoot: TransformNode;
  readonly equipment: Partial<Record<ComponentKind, TransformNode>>;
}

interface Agent {
  readonly id: number;
  readonly faction: Faction;
  readonly role: Role;
  readonly phase: number;
  readonly rank: number;
  readonly column: number;
  readonly bank: RigBank;
  readonly slot: number;
  readonly rig: RigNodes;
}

const MAX_POPULATION = 200;
// Retain a full eight-second sweep even on unusually fast-refresh displays.
const FRAME_SAMPLE_CAPACITY = 4_096;
const METRICS_INTERVAL_MS = 1_000;
const METRICS_WARMUP_MS = 1_500;
const MIN_SAMPLE_DURATION_MS = 2_000;
const WATER_LEVEL = 0.05;
const ARENA_HALF_WIDTH = 46;
const ARENA_HALF_DEPTH = 34;

const COMPONENTS: readonly ComponentKind[] = [
  'torso',
  'skirt',
  'head',
  'helmet',
  'armLeft',
  'armRight',
  'legLeft',
  'legRight',
  'shield',
  'spearShaft',
  'spearHead',
  'axeShaft',
  'axeHead',
  'swordBlade',
  'swordHilt',
  'bowUpper',
  'bowLower',
];

const CAMERA_VIEWS: Readonly<
  Record<CameraView, readonly [number, number, number, number, number, number]>
> = {
  overview: [-Math.PI / 2, 0.69, 100, 0, 0, 0],
  tactical: [-Math.PI / 2, 1.12, 39, 0, 1.2, 0],
  close: [-1.12, 1.24, 9.5, 0, 1.35, -1.35],
  sweep: [-Math.PI / 2, 0.69, 100, 0, 0, 0],
};

function makeMaterial(
  scene: Scene,
  name: string,
  diffuse: Color3,
  specular = new Color3(0.08, 0.08, 0.08),
): StandardMaterial {
  const material = new StandardMaterial(name, scene);
  material.diffuseColor = diffuse;
  material.specularColor = specular;
  material.roughness = 0.86;
  return material;
}

function setTransform(
  node: TransformNode,
  position: readonly [number, number, number],
  scaling: readonly [number, number, number],
  rotation: readonly [number, number, number] = [0, 0, 0],
): void {
  node.position.set(position[0], position[1], position[2]);
  node.scaling.set(scaling[0], scaling[1], scaling[2]);
  node.rotation.set(rotation[0], rotation[1], rotation[2]);
}

function terrainHeight(x: number, z: number): number {
  const riverDistance = Math.abs(x);
  const bank = Math.min(1, Math.max(0, (riverDistance - 4.5) / 8));
  const broadSlope = 1.25 * bank + 0.018 * Math.abs(z);
  const rolling = Math.sin(x * 0.13) * 0.22 + Math.cos(z * 0.16) * 0.18;
  const ford = Math.exp(-(z * z) / 52) * Math.max(0, 1 - riverDistance / 8) * 0.58;
  return -0.72 + broadSlope + rolling + ford;
}

function percentile(sorted: readonly number[], proportion: number): number {
  if (sorted.length === 0) return 0;
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * proportion) - 1)] ?? 0;
}

class RigBank {
  readonly meshes = new Map<ComponentKind, Mesh>();
  readonly buffers = new Map<ComponentKind, Float32Array>();
  activeCount = 0;
  private nextSlot = 0;

  constructor(
    private readonly scene: Scene,
    readonly faction: Faction,
    readonly role: Role,
    readonly capacity: number,
    materials: Readonly<
      Record<'cloth' | 'skin' | 'leather' | 'wood' | 'metal' | 'shield', StandardMaterial>
    >,
    shadows: ShadowGenerator,
  ) {
    for (const kind of COMPONENTS) {
      if (!this.uses(kind)) continue;
      const mesh = this.createComponent(kind);
      mesh.name = `${faction}-${role}-${kind}`;
      mesh.material = this.materialFor(kind, materials);
      mesh.isPickable = false;
      mesh.alwaysSelectAsActiveMesh = true;
      const buffer = new Float32Array(capacity * 16);
      mesh.thinInstanceSetBuffer('matrix', buffer, 16, false);
      mesh.thinInstanceCount = 0;
      this.meshes.set(kind, mesh);
      this.buffers.set(kind, buffer);
      if (kind !== 'spearHead' && kind !== 'axeHead' && kind !== 'swordHilt') {
        shadows.addShadowCaster(mesh);
      }
    }
  }

  allocateSlot(): number {
    const slot = this.nextSlot;
    this.nextSlot += 1;
    if (slot >= this.capacity)
      throw new Error(`Rig bank ${this.faction}/${this.role} exceeded capacity.`);
    return slot;
  }

  write(kind: ComponentKind, slot: number, matrix: Matrix): void {
    const buffer = this.buffers.get(kind);
    if (buffer) matrix.copyToArray(buffer, slot * 16);
  }

  commit(): void {
    for (const mesh of this.meshes.values()) {
      mesh.thinInstanceCount = this.activeCount;
      mesh.thinInstanceBufferUpdated('matrix');
    }
  }

  private uses(kind: ComponentKind): boolean {
    if (kind === 'shield') return this.role !== 'archer';
    if (kind.startsWith('spear')) return this.role === 'spear';
    if (kind.startsWith('axe') || kind.startsWith('sword')) return this.role === 'melee';
    if (kind.startsWith('bow')) return this.role === 'archer';
    return true;
  }

  private createComponent(kind: ComponentKind): Mesh {
    if (kind === 'head') {
      return MeshBuilder.CreateIcoSphere(
        'head-source',
        { radius: 0.5, subdivisions: 1 },
        this.scene,
      );
    }
    if (kind === 'helmet') {
      return MeshBuilder.CreateSphere(
        'helmet-source',
        { diameter: 1, segments: 8, slice: 0.5 },
        this.scene,
      );
    }
    if (kind === 'torso') {
      return MeshBuilder.CreateCylinder(
        'tunic-source',
        { height: 1, diameterTop: 1.07, diameterBottom: 0.85, tessellation: 8 },
        this.scene,
      );
    }
    if (kind === 'skirt') {
      return MeshBuilder.CreateCylinder(
        'skirt-source',
        { height: 1, diameterTop: 0.8, diameterBottom: 1.1, tessellation: 8 },
        this.scene,
      );
    }
    if (kind === 'shield') {
      return MeshBuilder.CreateCylinder(
        'shield-source',
        { height: 0.12, diameter: 1, tessellation: 16 },
        this.scene,
      );
    }
    if (kind === 'spearHead') {
      return MeshBuilder.CreateCylinder(
        'spear-head-source',
        { height: 1, diameterTop: 0, diameterBottom: 0.36, tessellation: 6 },
        this.scene,
      );
    }
    if (kind === 'axeHead') {
      return MeshBuilder.CreateBox(
        'axe-head-source',
        { width: 0.65, height: 0.55, depth: 0.12 },
        this.scene,
      );
    }
    if (kind === 'swordBlade') {
      return MeshBuilder.CreateBox(
        'blade-source',
        { width: 0.14, height: 1, depth: 0.055 },
        this.scene,
      );
    }
    if (kind === 'swordHilt') {
      return MeshBuilder.CreateBox(
        'hilt-source',
        { width: 0.65, height: 0.1, depth: 0.1 },
        this.scene,
      );
    }
    return MeshBuilder.CreateCylinder(
      `${kind}-source`,
      { height: 1, diameterTop: 0.96, diameterBottom: 0.78, tessellation: 8 },
      this.scene,
    );
  }

  private materialFor(
    kind: ComponentKind,
    materials: Readonly<
      Record<'cloth' | 'skin' | 'leather' | 'wood' | 'metal' | 'shield', StandardMaterial>
    >,
  ): StandardMaterial {
    if (kind === 'head' || kind.startsWith('arm')) return materials.skin;
    if (kind === 'shield') return materials.shield;
    if (kind === 'helmet') return materials.metal;
    if (kind.includes('Head') || kind.includes('Blade') || kind === 'swordHilt')
      return materials.metal;
    if (kind.includes('Shaft') || kind.startsWith('bow')) return materials.wood;
    if (kind.startsWith('leg')) return materials.leather;
    return materials.cloth;
  }
}

export class GraphicsPrototypeScene implements PrototypeScene {
  private readonly scene: Scene;
  private readonly camera: ArcRotateCamera;
  private readonly instrumentation: EngineInstrumentation;
  private readonly hostDocument: Document;
  private readonly shadows: ShadowGenerator;
  private readonly agents: Agent[] = [];
  private readonly banks: RigBank[] = [];
  private readonly frameSamples = new Float32Array(FRAME_SAMPLE_CAPACITY);
  private readonly cpuSamples = new Float32Array(FRAME_SAMPLE_CAPACITY);
  private readonly cameraDistanceSamples = new Float32Array(FRAME_SAMPLE_CAPACITY);
  private readonly cameraClearanceSamples = new Float32Array(FRAME_SAMPLE_CAPACITY);
  private readonly highDetailSamples = new Uint16Array(FRAME_SAMPLE_CAPACITY);
  private skinnedCrowd: SkinnedCrowd | null = null;
  private population: Population;
  private paused = false;
  private view: CameraView = 'overview';
  private speed: 1 | 2 | 4 = 1;
  private animationTime = 0;
  private lastFrameAt = performance.now();
  private lastMetricsAt = this.lastFrameAt;
  private frameSampleCount = 0;
  private frameSampleCursor = 0;
  private warmupUntil = 0;
  private sampleStartedAt = 0;
  private sweepStartedAt = 0;
  private gpuCountAtReset = 0;
  private disposed = false;

  private readonly handleVisibilityChange = (): void => {
    // Hidden-tab throttling is not representative of renderer feasibility.
    // Reset on both edges so no pre/post visibility samples share a window.
    this.lastFrameAt = performance.now();
    this.resetMetricsWindow();
  };

  private readonly renderFrame = (): void => {
    const now = performance.now();
    const wallDeltaMs = Math.max(0.01, now - this.lastFrameAt);
    this.lastFrameAt = now;
    const animationDeltaMs = Math.min(250, wallDeltaMs);
    if (!this.paused) this.animationTime += (animationDeltaMs / 1_000) * this.speed;
    this.updateSweepCamera(now);
    this.camera.target.x = Math.min(
      ARENA_HALF_WIDTH,
      Math.max(-ARENA_HALF_WIDTH, this.camera.target.x),
    );
    this.camera.target.z = Math.min(
      ARENA_HALF_DEPTH,
      Math.max(-ARENA_HALF_DEPTH, this.camera.target.z),
    );
    this.camera.target.y = Math.min(3.5, Math.max(0.8, this.camera.target.y));
    this.updateAgents(this.animationTime);
    this.scene.render();
    if (!this.hostDocument.hidden) this.recordFrame(wallDeltaMs, performance.now() - now, now);
  };

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly engine: AbstractEngine,
    private readonly backend: Backend,
    private readonly options: PrototypeOptions,
  ) {
    this.population = options.population;
    this.hostDocument = canvas.ownerDocument;
    this.scene = new Scene(engine);
    this.scene.clearColor = new Color4(0.64, 0.73, 0.76, 1);
    this.scene.ambientColor = new Color3(0.17, 0.19, 0.18);
    this.scene.fogMode = Scene.FOGMODE_EXP2;
    this.scene.fogDensity = 0.0058;
    this.scene.fogColor = new Color3(0.64, 0.73, 0.76);

    this.instrumentation = new EngineInstrumentation(engine);
    this.instrumentation.captureGPUFrameTime = true;
    if (backend === 'WebGL 2') {
      engine.onContextLostObservable.add(() => {
        // Babylon retains its pending WebGL timer query after context loss.
        // The restored context cannot use that handle.
        this.instrumentation.captureGPUFrameTime = false;
      });
    }
    engine.onContextRestoredObservable.add(() => {
      this.lastFrameAt = performance.now();
      this.resetMetricsWindow();
    });
    this.camera = this.createCamera();
    this.shadows = this.createLighting();
    this.createTerrain();
    this.createScenery();
    this.hostDocument.addEventListener('visibilitychange', this.handleVisibilityChange);
  }

  async initialize(): Promise<void> {
    if (this.options.quality === 'skinned-lod') {
      this.skinnedCrowd = await SkinnedCrowd.create(
        this.scene,
        this.camera,
        this.shadows,
        this.population,
        terrainHeight,
        WATER_LEVEL,
      );
    } else {
      this.createAgents(this.shadows);
      this.applyPopulation();
      this.updateAgents(0);
    }
  }

  start(): void {
    this.lastFrameAt = performance.now();
    this.resetMetricsWindow();
    this.engine.runRenderLoop(this.renderFrame);
  }

  setPopulation(population: Population): void {
    this.population = population;
    this.resetMetricsWindow();
    if (this.skinnedCrowd) this.skinnedCrowd.setPopulation(population);
    else this.applyPopulation();
    this.updateAgents(this.animationTime);
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    this.lastFrameAt = performance.now();
    this.resetMetricsWindow();
  }

  setSpeed(speed: 1 | 2 | 4): void {
    this.speed = speed;
    this.resetMetricsWindow();
  }

  setView(view: CameraView): void {
    this.view = view;
    const [alpha, beta, radius, x, y, z] = CAMERA_VIEWS[view];
    // setTarget rebuilds ArcRotate's orbital angles from the old position.
    this.camera.setTarget(new Vector3(x, y, z));
    this.camera.alpha = alpha;
    this.camera.beta = beta;
    this.camera.radius = radius;
    this.camera.inertialAlphaOffset = 0;
    this.camera.inertialBetaOffset = 0;
    this.camera.inertialRadiusOffset = 0;
    this.camera.inertialPanningX = 0;
    this.camera.inertialPanningY = 0;
    this.resetMetricsWindow();
  }

  reset(): void {
    this.animationTime = 0;
    this.lastFrameAt = performance.now();
    this.setView('overview');
    this.updateAgents(0);
  }

  resize(): void {
    if (!this.disposed) this.engine.resize();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.hostDocument.removeEventListener('visibilitychange', this.handleVisibilityChange);
    this.engine.stopRenderLoop(this.renderFrame);
    this.camera.detachControl();
    this.instrumentation.dispose();
    this.skinnedCrowd?.dispose();
    this.skinnedCrowd = null;
    this.scene.dispose();
    this.engine.dispose();
  }

  private createCamera(): ArcRotateCamera {
    const camera = new ArcRotateCamera(
      'tactical-camera',
      -Math.PI / 2,
      0.93,
      73,
      Vector3.Zero(),
      this.scene,
    );
    camera.attachControl(this.canvas, true);
    camera.lowerBetaLimit = 0.32;
    camera.upperBetaLimit = 1.35;
    camera.lowerRadiusLimit = 5.5;
    camera.upperRadiusLimit = 140;
    camera.wheelDeltaPercentage = 0.012;
    camera.pinchDeltaPercentage = 0.006;
    // Babylon's default ArcRotate pointer input keeps right-drag and
    // Ctrl/Cmd-left-drag panning enabled; panningSensibility tunes that input.
    camera.panningSensibility = 115;
    camera.angularSensibilityX = 880;
    camera.angularSensibilityY = 880;
    camera.inertia = 0.82;
    camera.minZ = 0.12;
    camera.maxZ = 260;
    return camera;
  }

  private createLighting(): ShadowGenerator {
    const sky = new HemisphericLight('cool-sky', new Vector3(-0.2, 1, 0.25), this.scene);
    sky.intensity = 0.76;
    sky.diffuse = new Color3(0.78, 0.86, 0.9);
    sky.groundColor = new Color3(0.26, 0.3, 0.24);

    const sun = new DirectionalLight('low-sun', new Vector3(0.52, -1, 0.38), this.scene);
    sun.position.set(-32, 54, -28);
    sun.intensity = 1.65;

    const shadows = new ShadowGenerator(2048, sun);
    shadows.usePercentageCloserFiltering = true;
    shadows.filteringQuality = ShadowGenerator.QUALITY_MEDIUM;
    shadows.bias = 0.0015;
    shadows.normalBias = 0.025;
    shadows.setDarkness(0.32);
    return shadows;
  }

  private createTerrain(): void {
    const ground = MeshBuilder.CreateGround(
      'sculpted-arena',
      {
        width: ARENA_HALF_WIDTH * 2,
        height: ARENA_HALF_DEPTH * 2,
        subdivisions: 72,
        updatable: true,
      },
      this.scene,
    );
    const positions = ground.getVerticesData(VertexBuffer.PositionKind);
    const indices = ground.getIndices();
    if (!positions || !indices) throw new Error('Babylon did not create terrain vertex data.');
    for (let index = 0; index < positions.length; index += 3) {
      const x = positions[index] ?? 0;
      const z = positions[index + 2] ?? 0;
      positions[index + 1] = terrainHeight(x, z);
    }
    const normals = new Array<number>(positions.length).fill(0);
    VertexData.ComputeNormals(positions, indices, normals);
    ground.updateVerticesData(VertexBuffer.PositionKind, positions);
    ground.updateVerticesData(VertexBuffer.NormalKind, normals);
    ground.material = makeMaterial(this.scene, 'moss-and-heather', new Color3(0.31, 0.39, 0.25));
    ground.receiveShadows = true;
    ground.isPickable = false;

    const water = MeshBuilder.CreateGround(
      'river',
      { width: 9.5, height: ARENA_HALF_DEPTH * 2.2, subdivisions: 1 },
      this.scene,
    );
    water.position.y = WATER_LEVEL;
    const waterMaterial = makeMaterial(
      this.scene,
      'cold-river-water',
      new Color3(0.16, 0.34, 0.39),
      new Color3(0.42, 0.57, 0.59),
    );
    waterMaterial.alpha = 0.73;
    waterMaterial.backFaceCulling = false;
    water.material = waterMaterial;
    water.isPickable = false;

    const ford = MeshBuilder.CreateBox(
      'ford-stones',
      { width: 10.2, height: 0.16, depth: 5.4 },
      this.scene,
    );
    ford.position.set(0, WATER_LEVEL - 0.125, 0);
    ford.material = makeMaterial(this.scene, 'submerged-stone', new Color3(0.36, 0.38, 0.32));
    ford.receiveShadows = true;
  }

  private createScenery(): void {
    const rockMaterial = makeMaterial(this.scene, 'lichen-rock', new Color3(0.31, 0.32, 0.29));
    const rock = MeshBuilder.CreateIcoSphere(
      'rock-field',
      { radius: 1, subdivisions: 1 },
      this.scene,
    );
    rock.material = rockMaterial;
    const rockMatrices = new Float32Array(26 * 16);
    const matrix = new Matrix();
    const rotation = new Quaternion();
    const scale = new Vector3();
    const position = new Vector3();
    for (let index = 0; index < 26; index += 1) {
      const side = index % 2 === 0 ? -1 : 1;
      const z = -31 + ((index * 17) % 61);
      const x = side * (13 + ((index * 11) % 28));
      position.set(x, terrainHeight(x, z) + 0.35, z);
      scale.set(0.45 + (index % 4) * 0.22, 0.3 + (index % 3) * 0.18, 0.5 + ((index + 2) % 4) * 0.2);
      Quaternion.RotationYawPitchRollToRef(index * 0.7, index * 0.21, 0, rotation);
      Matrix.ComposeToRef(scale, rotation, position, matrix);
      matrix.copyToArray(rockMatrices, index * 16);
    }
    rock.thinInstanceSetBuffer('matrix', rockMatrices, 16, true);
    rock.receiveShadows = true;

    const trunk = MeshBuilder.CreateCylinder(
      'pine-trunks',
      { height: 1, diameter: 1, tessellation: 7 },
      this.scene,
    );
    const crown = MeshBuilder.CreateCylinder(
      'pine-crowns',
      { height: 1, diameterTop: 0, diameterBottom: 1, tessellation: 7 },
      this.scene,
    );
    trunk.material = makeMaterial(this.scene, 'pine-bark', new Color3(0.25, 0.18, 0.12));
    crown.material = makeMaterial(this.scene, 'pine-needles', new Color3(0.14, 0.27, 0.19));
    const trunkMatrices = new Float32Array(34 * 16);
    const crownMatrices = new Float32Array(34 * 16);
    for (let index = 0; index < 34; index += 1) {
      const side = index % 2 === 0 ? -1 : 1;
      const x = side * (27 + ((index * 7) % 16));
      const z = -31 + ((index * 19) % 62);
      const height = 3.2 + (index % 5) * 0.42;
      position.set(x, terrainHeight(x, z) + height * 0.28, z);
      scale.set(0.34, height * 0.56, 0.34);
      Matrix.ComposeToRef(scale, Quaternion.Identity(), position, matrix);
      matrix.copyToArray(trunkMatrices, index * 16);
      position.y = terrainHeight(x, z) + height * 0.72;
      scale.set(1.25 + (index % 3) * 0.16, height * 0.62, 1.25 + (index % 3) * 0.16);
      Matrix.ComposeToRef(scale, Quaternion.Identity(), position, matrix);
      matrix.copyToArray(crownMatrices, index * 16);
    }
    trunk.thinInstanceSetBuffer('matrix', trunkMatrices, 16, true);
    crown.thinInstanceSetBuffer('matrix', crownMatrices, 16, true);
  }

  private createAgents(shadows: ShadowGenerator): void {
    const skin = makeMaterial(this.scene, 'weathered-skin', new Color3(0.61, 0.43, 0.32));
    const leather = makeMaterial(this.scene, 'dark-leather', new Color3(0.18, 0.13, 0.1));
    const wood = makeMaterial(this.scene, 'ash-wood', new Color3(0.34, 0.22, 0.11));
    const metal = makeMaterial(
      this.scene,
      'iron',
      new Color3(0.48, 0.52, 0.51),
      new Color3(0.65, 0.68, 0.66),
    );
    const palettes = {
      raven: {
        cloth: makeMaterial(this.scene, 'raven-blue-wool', new Color3(0.15, 0.28, 0.37)),
        shield: makeMaterial(this.scene, 'raven-shields', new Color3(0.73, 0.67, 0.43)),
      },
      ember: {
        cloth: makeMaterial(this.scene, 'ember-red-wool', new Color3(0.48, 0.17, 0.12)),
        shield: makeMaterial(this.scene, 'ember-shields', new Color3(0.19, 0.24, 0.25)),
      },
    } as const;

    for (const faction of ['raven', 'ember'] as const) {
      for (const role of ['spear', 'melee', 'archer'] as const) {
        const materials = { skin, leather, wood, metal, ...palettes[faction] };
        // Spear is the most common role (up to 48 per side at population 200).
        this.banks.push(new RigBank(this.scene, faction, role, 56, materials, shadows));
      }
    }

    for (let id = 0; id < MAX_POPULATION; id += 1) {
      const faction: Faction = id % 2 === 0 ? 'raven' : 'ember';
      const sideIndex = Math.floor(id / 2);
      const role: Role =
        sideIndex % 7 === 5 || sideIndex % 7 === 6
          ? 'archer'
          : sideIndex % 3 === 0
            ? 'melee'
            : 'spear';
      const bank = this.banks.find(
        (candidate) => candidate.faction === faction && candidate.role === role,
      );
      if (!bank) throw new Error(`Missing rig bank for ${faction}/${role}.`);
      const slot = bank.allocateSlot();
      const column = sideIndex % 20;
      const rank = Math.floor(sideIndex / 20);
      this.agents.push({
        id,
        faction,
        role,
        phase: (sideIndex * 1.618 + (faction === 'raven' ? 0 : 0.7)) % (Math.PI * 2),
        rank,
        column,
        bank,
        slot,
        rig: this.createRig(`${faction}-${sideIndex}`, role),
      });
    }
  }

  private createRig(name: string, role: Role): RigNodes {
    const root = new TransformNode(`${name}-root`, this.scene);
    const create = (suffix: string, parent: TransformNode): TransformNode => {
      const node = new TransformNode(`${name}-${suffix}`, this.scene);
      node.parent = parent;
      return node;
    };
    const torso = create('torso', root);
    const skirt = create('skirt', root);
    const head = create('head', root);
    const helmet = create('helmet', root);
    // Keep unit-scale joints separate from the scaled mesh geometry.
    const armLeftJoint = create('left-shoulder', root);
    const armRightJoint = create('right-shoulder', root);
    const legLeftJoint = create('left-hip', root);
    const legRightJoint = create('right-hip', root);
    const armLeft = create('left-arm', armLeftJoint);
    const armRight = create('right-arm', armRightJoint);
    const legLeft = create('left-leg', legLeftJoint);
    const legRight = create('right-leg', legRightJoint);
    const shield = create('shield', armLeftJoint);
    const weaponRoot = create('weapon', armRightJoint);

    setTransform(torso, [0, 1.4, 0], [0.74, 0.9, 0.48]);
    setTransform(skirt, [0, 0.9, 0], [0.73, 0.74, 0.58]);
    setTransform(head, [0, 1.98, 0], [0.44, 0.48, 0.43]);
    setTransform(helmet, [0, 2.0, 0], [0.51, 0.47, 0.49]);
    setTransform(armLeftJoint, [-0.35, 1.75, 0], [1, 1, 1]);
    setTransform(armRightJoint, [0.35, 1.75, 0], [1, 1, 1]);
    setTransform(legLeftJoint, [-0.23, 0.8, 0], [1, 1, 1]);
    setTransform(legRightJoint, [0.23, 0.8, 0], [1, 1, 1]);
    setTransform(armLeft, [0, -0.32, 0], [0.26, 0.72, 0.25]);
    setTransform(armRight, [0, -0.32, 0], [0.26, 0.72, 0.25]);
    setTransform(legLeft, [0, -0.4, 0], [0.3, 0.8, 0.32]);
    setTransform(legRight, [0, -0.4, 0], [0.3, 0.8, 0.32]);
    setTransform(shield, [-0.13, -0.4, 0.23], [0.91, 0.55, 0.91], [Math.PI / 2, 0, 0]);
    setTransform(weaponRoot, [0, -0.66, 0], [1, 1, 1]);

    const equipment: Partial<Record<ComponentKind, TransformNode>> = {};
    if (role === 'spear') {
      const shaft = create('spear-shaft', weaponRoot);
      const spearHead = create('spear-head', weaponRoot);
      setTransform(shaft, [0, 0.46, 0], [0.075, 2.55, 0.075]);
      setTransform(spearHead, [0, 1.78, 0], [0.3, 0.35, 0.3]);
      equipment.spearShaft = shaft;
      equipment.spearHead = spearHead;
    } else if (role === 'melee') {
      const axeShaft = create('axe-shaft', weaponRoot);
      const axeHead = create('axe-head', weaponRoot);
      const swordBlade = create('sword-blade', weaponRoot);
      const swordHilt = create('sword-hilt', weaponRoot);
      setTransform(axeShaft, [0, 0.15, 0], [0.07, 1.35, 0.07], [0, 0, -0.2]);
      setTransform(axeHead, [-0.14, 0.82, 0], [0.7, 0.64, 0.8], [0, 0, -0.2]);
      setTransform(swordBlade, [0, 0.42, 0], [0.75, 1.25, 0.75], [0, 0, 0.16]);
      setTransform(swordHilt, [0, -0.24, 0], [0.75, 0.75, 0.75], [0, 0, 0.16]);
      // Alternating silhouettes retain both authored primitives but hide one set by scale.
      const useAxe = Number(name.split('-').at(-1) ?? '0') % 2 === 0;
      if (useAxe) {
        swordBlade.scaling.setAll(0);
        swordHilt.scaling.setAll(0);
      } else {
        axeShaft.scaling.setAll(0);
        axeHead.scaling.setAll(0);
      }
      equipment.axeShaft = axeShaft;
      equipment.axeHead = axeHead;
      equipment.swordBlade = swordBlade;
      equipment.swordHilt = swordHilt;
    } else {
      const bowUpper = create('bow-upper', weaponRoot);
      const bowLower = create('bow-lower', weaponRoot);
      setTransform(bowUpper, [0, 0.34, 0], [0.07, 1.25, 0.07], [0, 0, -0.44]);
      setTransform(bowLower, [0, -0.34, 0], [0.07, 1.25, 0.07], [0, 0, 0.44]);
      equipment.bowUpper = bowUpper;
      equipment.bowLower = bowLower;
    }

    return {
      root,
      torso,
      skirt,
      head,
      helmet,
      armLeftJoint,
      armRightJoint,
      legLeftJoint,
      legRightJoint,
      armLeft,
      armRight,
      legLeft,
      legRight,
      shield,
      weaponRoot,
      equipment,
    };
  }

  private applyPopulation(): void {
    for (const bank of this.banks) bank.activeCount = 0;
    for (let index = 0; index < this.population; index += 1) {
      const agent = this.agents[index];
      if (agent) agent.bank.activeCount += 1;
    }
  }

  private updateAgents(time: number): void {
    if (this.skinnedCrowd) {
      this.skinnedCrowd.update(time);
      return;
    }
    for (let index = 0; index < this.population; index += 1) {
      const agent = this.agents[index];
      if (!agent) continue;
      this.poseAgent(agent, time);
      this.writeAgent(agent);
    }
    for (const bank of this.banks) bank.commit();
  }

  private poseAgent(agent: Agent, time: number): void {
    const {
      root,
      torso,
      head,
      helmet,
      armLeftJoint: armLeft,
      armRightJoint: armRight,
      legLeftJoint: legLeft,
      legRightJoint: legRight,
      shield,
      weaponRoot,
    } = agent.rig;
    const side = agent.faction === 'raven' ? -1 : 1;
    const centeredColumn = agent.column - 9.5;
    const isFrontPair = agent.rank === 0 && Math.abs(centeredColumn) < 1.1;
    const wave = time * 2.1 + agent.phase;
    const march = Math.sin(wave);
    const attackCycle = Math.max(0, Math.sin(time * 1.45 + agent.phase * 0.47));
    const lineX =
      side * (isFrontPair ? 1.65 : 6.2 + agent.rank * 3.25 + (agent.role === 'archer' ? 4.2 : 0));
    const pressure = isFrontPair ? attackCycle * 0.55 : Math.sin(time * 0.42 + agent.phase) * 0.32;
    const x = lineX - side * pressure;
    const z = centeredColumn * 2.75 + Math.sin(agent.rank * 1.7 + agent.phase) * 0.18;
    const y = Math.max(WATER_LEVEL + 0.08, terrainHeight(x, z)) + 0.02;

    root.position.set(x, y + Math.abs(march) * 0.045, z);
    root.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2;
    root.scaling.setAll(0.91 + (agent.id % 7) * 0.018);
    torso.rotation.z = march * 0.025;
    torso.rotation.x = attackCycle * 0.05;
    head.rotation.y = Math.sin(time * 0.6 + agent.phase) * 0.16;
    helmet.rotation.y = head.rotation.y;
    legLeft.rotation.x = march * 0.42;
    legRight.rotation.x = -march * 0.42;
    armLeft.rotation.x = -march * 0.18;
    shield.rotation.y = Math.sin(time * 0.8 + agent.phase) * 0.08;
    armLeft.rotation.z = -0.1;

    if (agent.role === 'spear') {
      armRight.rotation.x = -0.72 - attackCycle * 0.6;
      armRight.rotation.z = 0.22;
      weaponRoot.rotation.x = 1.2 - attackCycle * 0.3;
      weaponRoot.position.z = 0;
    } else if (agent.role === 'melee') {
      armRight.rotation.x = -0.55 - attackCycle * 1.35;
      armRight.rotation.z = 0.18 + attackCycle * 0.28;
      weaponRoot.rotation.x = 0.4;
      weaponRoot.rotation.z = -0.2 - attackCycle * 0.9;
      weaponRoot.position.z = 0;
    } else {
      const draw = 0.5 + 0.5 * Math.sin(time * 1.15 + agent.phase);
      armLeft.rotation.x = -1.05;
      armLeft.rotation.z = -0.34;
      armRight.rotation.x = -0.72 - draw * 0.42;
      armRight.rotation.z = 0.32 + draw * 0.36;
      weaponRoot.rotation.x = -0.92;
      weaponRoot.rotation.z = -0.12;
      weaponRoot.position.z = 0;
    }
  }

  private writeAgent(agent: Agent): void {
    const rig = agent.rig;
    this.writeNode(agent, 'torso', rig.torso);
    this.writeNode(agent, 'skirt', rig.skirt);
    this.writeNode(agent, 'head', rig.head);
    this.writeNode(agent, 'helmet', rig.helmet);
    this.writeNode(agent, 'armLeft', rig.armLeft);
    this.writeNode(agent, 'armRight', rig.armRight);
    this.writeNode(agent, 'legLeft', rig.legLeft);
    this.writeNode(agent, 'legRight', rig.legRight);
    if (agent.role !== 'archer') this.writeNode(agent, 'shield', rig.shield);

    if (agent.role === 'spear') {
      this.writeNode(agent, 'spearShaft', rig.equipment.spearShaft);
      this.writeNode(agent, 'spearHead', rig.equipment.spearHead);
    } else if (agent.role === 'melee') {
      this.writeNode(agent, 'axeShaft', rig.equipment.axeShaft);
      this.writeNode(agent, 'axeHead', rig.equipment.axeHead);
      this.writeNode(agent, 'swordBlade', rig.equipment.swordBlade);
      this.writeNode(agent, 'swordHilt', rig.equipment.swordHilt);
    } else {
      this.writeNode(agent, 'bowUpper', rig.equipment.bowUpper);
      this.writeNode(agent, 'bowLower', rig.equipment.bowLower);
    }
  }

  private writeNode(
    agent: Agent,
    kind: ComponentKind,
    node: Nullable<TransformNode> | undefined,
  ): void {
    if (node) agent.bank.write(kind, agent.slot, node.computeWorldMatrix(true));
  }

  private recordFrame(frameTimeMs: number, cpuTimeMs: number, now: number): void {
    // Exclude the frame straddling warm-up. The retained interval begins at
    // the previous callback, so benchmark duration covers only measured time.
    if (now - frameTimeMs < this.warmupUntil) return;
    if (this.sampleStartedAt === 0) this.sampleStartedAt = now - frameTimeMs;
    this.frameSamples[this.frameSampleCursor] = frameTimeMs;
    this.cpuSamples[this.frameSampleCursor] = cpuTimeMs;
    this.cameraDistanceSamples[this.frameSampleCursor] = this.camera.radius;
    this.cameraClearanceSamples[this.frameSampleCursor] =
      this.camera.position.y - terrainHeight(this.camera.position.x, this.camera.position.z);
    this.highDetailSamples[this.frameSampleCursor] = this.skinnedCrowd?.highDetailCount ?? 0;
    this.frameSampleCursor = (this.frameSampleCursor + 1) % FRAME_SAMPLE_CAPACITY;
    this.frameSampleCount = Math.min(FRAME_SAMPLE_CAPACITY, this.frameSampleCount + 1);
    if (
      now - this.lastMetricsAt < METRICS_INTERVAL_MS ||
      now - this.sampleStartedAt < MIN_SAMPLE_DURATION_MS ||
      this.frameSampleCount < 2
    )
      return;
    this.lastMetricsAt = now;

    const samples = Array.from(this.frameSamples.subarray(0, this.frameSampleCount));
    samples.sort((left, right) => left - right);
    let total = 0;
    for (const sample of samples) total += sample;
    let cpuTotal = 0;
    for (const sample of this.cpuSamples.subarray(0, this.frameSampleCount)) cpuTotal += sample;
    let minCameraDistance = Number.POSITIVE_INFINITY;
    let maxCameraDistance = Number.NEGATIVE_INFINITY;
    let minCameraGroundClearance = Number.POSITIVE_INFINITY;
    let maxHighDetailFigures = 0;
    for (let index = 0; index < this.frameSampleCount; index += 1) {
      minCameraDistance = Math.min(
        minCameraDistance,
        this.cameraDistanceSamples[index] ?? minCameraDistance,
      );
      maxCameraDistance = Math.max(
        maxCameraDistance,
        this.cameraDistanceSamples[index] ?? maxCameraDistance,
      );
      minCameraGroundClearance = Math.min(
        minCameraGroundClearance,
        this.cameraClearanceSamples[index] ?? minCameraGroundClearance,
      );
      maxHighDetailFigures = Math.max(maxHighDetailFigures, this.highDetailSamples[index] ?? 0);
    }
    const mean = total / samples.length;
    const gpuCounter = this.instrumentation.gpuFrameTimeCounter;
    const gpuFrameTimeMs =
      this.instrumentation.captureGPUFrameTime &&
      gpuCounter.count > this.gpuCountAtReset &&
      gpuCounter.current > 0
        ? gpuCounter.current / 1_000_000
        : null;
    this.options.onMetrics({
      backend: this.backend,
      population: this.population,
      activeFigures:
        this.skinnedCrowd?.activeCount ??
        this.banks.reduce((count, bank) => count + bank.activeCount, 0),
      quality: this.options.quality,
      highDetailFigures: this.skinnedCrowd?.highDetailCount,
      lowDetailFigures: this.skinnedCrowd?.lowDetailCount,
      view: this.view,
      paused: this.paused,
      speed: this.speed,
      fps: 1_000 / mean,
      frameTimeMs: mean,
      p95FrameTimeMs: percentile(samples, 0.95),
      p99FrameTimeMs: percentile(samples, 0.99),
      sampleCount: samples.length,
      sampleDurationMs: total,
      warmupMs: METRICS_WARMUP_MS,
      cpuFrameTimeMs: cpuTotal / samples.length,
      gpuFrameTimeMs,
      cameraDistance: this.camera.radius,
      cameraGroundClearance:
        this.camera.position.y - terrainHeight(this.camera.position.x, this.camera.position.z),
      minCameraDistance,
      maxCameraDistance,
      minCameraGroundClearance,
      maxHighDetailFigures: this.skinnedCrowd ? maxHighDetailFigures : undefined,
      width: this.engine.getRenderWidth(),
      height: this.engine.getRenderHeight(),
    });
  }

  private resetMetricsWindow(): void {
    this.frameSampleCount = 0;
    this.frameSampleCursor = 0;
    this.lastMetricsAt = performance.now();
    this.warmupUntil = this.lastMetricsAt + METRICS_WARMUP_MS;
    if (this.view === 'sweep') this.sweepStartedAt = this.warmupUntil;
    this.sampleStartedAt = 0;
    this.gpuCountAtReset = this.instrumentation.gpuFrameTimeCounter.count;
  }

  private updateSweepCamera(now: number): void {
    if (this.view !== 'sweep') return;
    const elapsed = Math.max(0, now - this.sweepStartedAt);
    const cycle = (elapsed % 8_000) / 8_000;
    const triangular = cycle <= 0.5 ? cycle * 2 : (1 - cycle) * 2;
    const blend = triangular * triangular * (3 - 2 * triangular);
    const overview = CAMERA_VIEWS.overview;
    const close = CAMERA_VIEWS.close;
    const interpolate = (index: number): number => {
      const from = overview[index] ?? 0;
      return from + ((close[index] ?? 0) - from) * blend;
    };
    this.camera.setTarget(new Vector3(interpolate(3), interpolate(4), interpolate(5)));
    this.camera.alpha = interpolate(0);
    this.camera.beta = interpolate(1);
    this.camera.radius = interpolate(2);
    this.camera.inertialAlphaOffset = 0;
    this.camera.inertialBetaOffset = 0;
    this.camera.inertialRadiusOffset = 0;
    this.camera.inertialPanningX = 0;
    this.camera.inertialPanningY = 0;
  }
}
