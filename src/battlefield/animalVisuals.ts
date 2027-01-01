import {
  Color3,
  Matrix,
  Mesh,
  MeshBuilder,
  Quaternion,
  Scene,
  ShadowGenerator,
  StandardMaterial,
  TransformNode,
  Vector3,
  type AbstractMesh,
  type AssetContainer,
  type InstantiatedEntries,
  type Observer,
  type Skeleton,
} from '@babylonjs/core';
import type { AnimalContact } from '../../packages/contracts/src/index.js';
import { ANIMAL_LOW_POSE_DROP_FRACTION } from '../../packages/simulation/src/animalProfiles.js';
import { bindDogLeadRing, type DogLeadRing } from './dogLead.js';
import { DogRig, DogStepCycle, dogRootPose } from './dogRig.js';
import { DromedaryRig, DromedaryStepCycle } from './dromedaryRig.js';
import type { DromedaryLeadRing } from './dromedaryLead.js';
import { HorseRig, HorseStepCycle } from './horseRig.js';
import { loadWarriorContainer } from './warriorRig.js';

export interface AnimalVisualTelemetry {
  visible: number;
  lastSeen: number;
  meshes: number;
  liveMeshes: number;
  markerMeshes: number;
  shadowCasters: number;
  pickableMeshes: number;
  horseDetail?: AnimalDetail | 'stock';
  horseTack?: AnimalDetail | 'stock' | 'none';
  draftHarness?: AnimalDetail | 'stock' | 'none';
  dromedaryDetail?: AnimalDetail | 'stock';
  first?: {
    entityId: string;
    species: AnimalContact['species'];
    gait: AnimalContact['gait'];
    activity: AnimalContact['activity'];
    observedTick: number;
    gaitPhase: number;
  };
}

type AnimalDetail = 'high' | 'low';
type FittedTackRole = 'riding' | 'draft';
export type HorseTackRole = FittedTackRole | 'none';
type DromedaryPackAsset = 'dromedaryHarness' | 'dromedaryWater';
type AnimalAsset = 'body' | 'dog' | 'dogCollar' | 'dromedary' | DromedaryPackAsset | FittedTackRole;

const ANIMAL_ASSETS = {
  body: { file: 'bare-horse', mesh: 'HorseBody' },
  dog: { file: 'bare-dog', mesh: 'DogBody' },
  dogCollar: { file: 'dog-collar', mesh: 'DogCollar' },
  dromedary: { file: 'bare-dromedary', mesh: 'DromedaryBody' },
  dromedaryHarness: { file: 'dromedary-harness', mesh: 'DromedaryHarness' },
  dromedaryWater: { file: 'dromedary-water', mesh: 'DromedaryWater' },
  riding: { file: 'riding-tack', mesh: 'RidingTack' },
  draft: { file: 'draft-harness', mesh: 'DraftHarness' },
} as const;

interface LoadedAnimalAsset {
  readonly detail: AnimalDetail;
  readonly container: AssetContainer;
  readonly mesh: Mesh;
}

interface FittedTack {
  readonly role: FittedTackRole;
  readonly detail: AnimalDetail;
  readonly instance: InstantiatedEntries;
  readonly mesh: Mesh;
  readonly adjustedJoints: readonly {
    readonly node: TransformNode;
    readonly rest: Vector3;
    readonly offset: Vector3;
    readonly mountedRotation: Quaternion;
  }[];
}

interface FittedHorse {
  readonly detail: AnimalDetail;
  readonly instance: InstantiatedEntries;
  readonly mesh: Mesh;
  readonly skeleton: Skeleton;
  readonly rig: HorseRig;
  tack?: FittedTack;
}

interface FittedAnimalMesh {
  readonly detail: AnimalDetail;
  readonly instance: InstantiatedEntries;
  readonly mesh: Mesh;
}

interface FittedDog extends FittedAnimalMesh {
  readonly skeleton: Skeleton;
  readonly rig: DogRig;
  collar?: FittedAnimalMesh & { readonly ring?: () => Vector3 };
}

interface FittedDromedary extends FittedAnimalMesh {
  readonly rig: DromedaryRig;
  readonly skeleton: Skeleton;
  readonly pack: Partial<Record<DromedaryPackAsset, FittedAnimalMesh>>;
}

interface AnimalVisual {
  root: TransformNode;
  meshes: Mesh[];
  tack: Mesh[];
  packLoad: Mesh[];
  legs: AnimalLeg[];
  head: TransformNode;
  tail: TransformNode;
  dog?: { steps: DogStepCycle; collared: boolean; fitted?: FittedDog };
  dromedary?: {
    stock: readonly Mesh[];
    steps: DromedaryStepCycle;
    fitted?: FittedDromedary;
  };
  horse?: {
    torso: Mesh;
    stock: readonly Mesh[];
    steps: HorseStepCycle;
    bobMeters: number;
    tackRole: HorseTackRole;
    draftCollar?: Mesh;
    seated: boolean;
    seatedRiderId?: string;
    fitted?: FittedHorse;
  };
}

interface AnimalLeg {
  hip: TransformNode;
  knee: TransformNode;
}

interface LastSeenVisual {
  root: TransformNode;
  meshes: Mesh[];
}

const TICK_HZ = 30;
const HORSE_INSPECTION_METERS = 12;
const HORSE_FORMATION_METERS = 15;
const DOG_INSPECTION_METERS = 8;
const DOG_FORMATION_METERS = 10;
const DROMEDARY_INSPECTION_METERS = 12;
const DROMEDARY_FORMATION_METERS = 15;
const SEATED_TACK_OFFSETS = [
  { name: 'Iron.L', x: 0.037, y: 0, z: 0.195, yaw: 1.38 },
  { name: 'Iron.R', x: -0.037, y: 0, z: 0.195, yaw: -1.38 },
  { name: 'Rein', x: -0.216, y: 0.1, z: 0.215, yaw: 0 },
  { name: 'Crest', x: 0, y: 0.48, z: -0.095, yaw: 0 },
] as const;

function animalMaterial(scene: Scene, name: string, color: Color3): StandardMaterial {
  const value = new StandardMaterial(name, scene);
  value.diffuseColor = color;
  value.specularColor = new Color3(0.035, 0.03, 0.025);
  value.roughness = 0.94;
  return value;
}

function configureMesh(
  mesh: Mesh,
  parent: TransformNode,
  material: StandardMaterial,
  shadows: ShadowGenerator,
): Mesh {
  mesh.parent = parent;
  mesh.material = material;
  mesh.isPickable = false;
  mesh.checkCollisions = false;
  mesh.receiveShadows = true;
  shadows.addShadowCaster(mesh, false);
  return mesh;
}

/** Observed animal presentation, including horse body geometry for explicit mount picks. */
export class AnimalVisuals {
  private readonly root: TransformNode;
  private readonly animals = new Map<string, AnimalVisual>();
  private readonly mountBodyIds = new WeakMap<AbstractMesh, string>();
  private readonly lastSeen = new Map<string, LastSeenVisual>();
  private readonly horseCoat: StandardMaterial;
  private readonly horseDark: StandardMaterial;
  private readonly horseTack: StandardMaterial;
  private readonly dogCoat: StandardMaterial;
  private readonly dogDark: StandardMaterial;
  private readonly dromedaryCoat: StandardMaterial;
  private readonly dromedaryDark: StandardMaterial;
  private readonly marker: StandardMaterial;
  private readonly animalAssets: Record<
    AnimalAsset,
    Map<AnimalDetail, LoadedAnimalAsset | undefined>
  > = {
    body: new Map(),
    dog: new Map(),
    dogCollar: new Map(),
    dromedary: new Map(),
    dromedaryHarness: new Map(),
    dromedaryWater: new Map(),
    riding: new Map(),
    draft: new Map(),
  };
  private readonly incompatibleAssets = new WeakSet<LoadedAnimalAsset>();
  private readonly assetRequest = new AbortController();
  private readonly beforeRender: Observer<Scene>;
  private latest: readonly AnimalContact[] = [];

  constructor(
    private readonly scene: Scene,
    private readonly shadows: ShadowGenerator,
    onDetailChange?: (
      telemetry: AnimalVisualTelemetry,
      horseVerticalOffsetChanged: boolean,
    ) => void,
    private readonly ridingReinGrip?: (riderId: string) => Vector3 | undefined,
    private readonly horseGroundHeight?: (x: number, z: number) => number | undefined,
  ) {
    this.root = new TransformNode('observed-free-animals', scene);
    this.horseCoat = animalMaterial(scene, 'animal-horse-coat', new Color3(0.38, 0.28, 0.2));
    this.horseDark = animalMaterial(scene, 'animal-horse-dark', new Color3(0.16, 0.12, 0.095));
    this.horseTack = animalMaterial(scene, 'animal-horse-tack', new Color3(0.28, 0.12, 0.055));
    this.dogCoat = animalMaterial(scene, 'animal-dog-coat', new Color3(0.5, 0.43, 0.32));
    this.dogDark = animalMaterial(scene, 'animal-dog-dark', new Color3(0.2, 0.17, 0.13));
    this.dromedaryCoat = animalMaterial(
      scene,
      'animal-dromedary-coat',
      new Color3(0.58, 0.43, 0.27),
    );
    this.dromedaryDark = animalMaterial(
      scene,
      'animal-dromedary-dark',
      new Color3(0.24, 0.16, 0.1),
    );
    this.marker = animalMaterial(scene, 'animal-last-seen', new Color3(0.76, 0.54, 0.23));
    this.marker.emissiveColor = new Color3(0.18, 0.1, 0.025);
    this.beforeRender = this.scene.onBeforeRenderObservable.add(() => {
      const { changed: horseChanged, verticalOffsetChanged } = this.updateHorseDetails();
      const dogChanged = this.updateDogDetails();
      const dromedaryChanged = this.updateDromedaryDetails();
      if (horseChanged || dogChanged || dromedaryChanged) {
        this.shadows.getShadowMap()?.resetRefreshCounter();
        onDetailChange?.(this.telemetry(), verticalOffsetChanged);
      }
    });
  }

  update(
    contacts: readonly AnimalContact[],
    horseTackRoles?: ReadonlyMap<string, HorseTackRole>,
    seatedRiders?: ReadonlyMap<string, string>,
    collaredDogs?: ReadonlySet<string>,
  ): AnimalVisualTelemetry {
    this.latest = contacts;
    const expectedVisible = new Set<string>();
    const expectedLastSeen = new Set<string>();
    for (const contact of contacts) {
      if (contact.visibility === 'visible') {
        expectedVisible.add(contact.entityId);
        this.removeLastSeen(contact.entityId);
        let visual = this.animals.get(contact.entityId);
        if (!visual) {
          visual = this.createAnimal(contact);
          this.animals.set(contact.entityId, visual);
        }
        if (visual.dog) {
          visual.dog.collared = collaredDogs?.has(contact.entityId) ?? false;
          if (!visual.dog.collared && visual.dog.fitted) this.removeDogCollar(visual.dog.fitted);
        }
        if (visual.dromedary) this.updateDromedaryPackState(visual, contact);
        const horse = visual.horse;
        if (horse) {
          horse.tackRole =
            horseTackRoles?.get(contact.entityId) ??
            (contact.activity === 'ridden'
              ? 'riding'
              : contact.activity === 'pulling'
                ? 'draft'
                : 'none');
          horse.seatedRiderId = seatedRiders?.get(contact.entityId);
          horse.seated = contact.activity === 'ridden' || horse.seatedRiderId !== undefined;
          if (horse.tackRole === 'draft')
            horse.draftCollar ??= this.createDraftCollar(contact, visual);
          if (horse.fitted?.tack && horse.fitted.tack.role !== horse.tackRole)
            this.removeFittedTack(horse.fitted);
        }
        this.poseAnimal(visual, contact);
      } else {
        expectedLastSeen.add(contact.entityId);
        this.removeAnimal(contact.entityId);
        this.updateLastSeen(contact);
      }
    }
    for (const entityId of this.animals.keys()) {
      if (!expectedVisible.has(entityId)) this.removeAnimal(entityId);
    }
    for (const entityId of this.lastSeen.keys()) {
      if (!expectedLastSeen.has(entityId)) this.removeLastSeen(entityId);
    }
    return this.telemetry();
  }

  mountBodyId(mesh: AbstractMesh): string | undefined {
    return this.mountBodyIds.get(mesh);
  }

  horseTorsoCenter(entityId: string): Vector3 | undefined {
    const torso = this.animals.get(entityId)?.horse?.torso;
    torso?.computeWorldMatrix(true);
    return torso?.absolutePosition;
  }

  telemetry(): AnimalVisualTelemetry {
    const meshes = [...this.animals.values()].flatMap((visual) => {
      const dog = visual.dog?.fitted;
      if (dog) return dog.collar ? [dog.mesh, dog.collar.mesh] : [dog.mesh];
      const dromedary = visual.dromedary?.fitted;
      if (dromedary) {
        return [
          dromedary.mesh,
          ...Object.values(dromedary.pack).map((part) => part.mesh),
          ...visual.tack.filter((mesh) => mesh.isEnabled()),
          ...visual.packLoad.filter((mesh) => mesh.isEnabled()),
        ];
      }
      const fitted = visual.horse?.fitted;
      if (!fitted) return visual.meshes;
      if (fitted.tack) return [fitted.mesh, fitted.tack.mesh];
      const collar = visual.horse?.draftCollar;
      return [
        fitted.mesh,
        ...visual.tack.filter((mesh) => mesh.isEnabled()),
        ...(collar?.isEnabled() ? [collar] : []),
      ];
    });
    const markerMeshes = [...this.lastSeen.values()].flatMap((visual) => visual.meshes);
    const allMeshes = [...meshes, ...markerMeshes];
    const shadowList = this.shadows.getShadowMap()?.renderList ?? [];
    const firstContact = this.latest.find(({ visibility }) => visibility === 'visible');
    const firstVisual = firstContact && this.animals.get(firstContact.entityId);
    const firstHorse = this.latest.find(
      ({ species, visibility }) => species === 'horse' && visibility === 'visible',
    );
    const horse = firstHorse && this.animals.get(firstHorse.entityId)?.horse;
    const firstDromedary = this.latest.find(
      ({ species, visibility }) => species === 'dromedary' && visibility === 'visible',
    );
    const dromedary = firstDromedary && this.animals.get(firstDromedary.entityId)?.dromedary;
    return {
      visible: this.animals.size,
      lastSeen: this.lastSeen.size,
      meshes: allMeshes.length,
      liveMeshes: meshes.length,
      markerMeshes: markerMeshes.length,
      shadowCasters: meshes.filter((mesh) => shadowList.includes(mesh)).length,
      pickableMeshes: allMeshes.filter((mesh) => mesh.isPickable).length,
      ...(horse
        ? {
            horseDetail: horse.fitted?.detail ?? 'stock',
            horseTack:
              horse.tackRole === 'riding' ? (horse.fitted?.tack?.detail ?? 'stock') : 'none',
            draftHarness:
              horse.tackRole === 'draft' ? (horse.fitted?.tack?.detail ?? 'stock') : 'none',
          }
        : {}),
      ...(dromedary ? { dromedaryDetail: dromedary.fitted?.detail ?? 'stock' } : {}),
      ...(firstContact
        ? {
            first: {
              entityId: firstContact.entityId,
              species: firstContact.species,
              gait: firstContact.gait,
              activity: firstContact.activity,
              observedTick: firstContact.observedTick,
              gaitPhase:
                firstVisual?.horse?.steps.phase ??
                (firstVisual?.dromedary?.fitted ? firstVisual.dromedary.steps.phase : undefined) ??
                (firstVisual?.dog?.fitted
                  ? firstVisual.dog.steps.phase
                  : this.gaitPhase(firstContact)),
            },
          }
        : {}),
    };
  }

  dispose(): void {
    this.scene.onBeforeRenderObservable.remove(this.beforeRender);
    this.assetRequest.abort();
    for (const entityId of [...this.animals.keys()]) this.removeAnimal(entityId);
    for (const assets of Object.values(this.animalAssets)) {
      for (const asset of assets.values()) asset?.container.dispose();
      assets.clear();
    }
    for (const entityId of [...this.lastSeen.keys()]) this.removeLastSeen(entityId);
    this.root.dispose(false, false);
    for (const value of [
      this.horseCoat,
      this.horseDark,
      this.horseTack,
      this.dogCoat,
      this.dogDark,
      this.dromedaryCoat,
      this.dromedaryDark,
      this.marker,
    ])
      value.dispose();
  }

  horseBobMeters(entityId: string): number {
    return this.animals.get(entityId)?.horse?.bobMeters ?? 0;
  }

  hasFittedDraftHarness(entityId: string): boolean {
    return this.animals.get(entityId)?.horse?.fitted?.tack?.role === 'draft';
  }

  dogLeadRing(entityId: string): DogLeadRing | undefined {
    const animal = this.animals.get(entityId);
    const collar = animal?.dog?.fitted?.collar;
    if (!animal || !collar?.ring || !collar.mesh.isEnabled(true)) return undefined;
    return { point: collar.ring(), root: animal.root.computeWorldMatrix(true) };
  }

  dromedaryLeadRing(entityId: string): DromedaryLeadRing | undefined {
    const animal = this.animals.get(entityId);
    const harness = animal?.dromedary?.fitted?.pack.dromedaryHarness;
    if (!animal || !harness?.mesh.isEnabled(true)) return undefined;
    const head = harness.mesh.skeleton?.bones.find((bone) => bone.name === 'Head');
    const transform = head?.getTransformNode();
    if (!head || !transform) return undefined;
    // Both harness detail levels put the cheek ring at the same head-space datum.
    const local = Vector3.TransformCoordinates(
      new Vector3(0.127, 2.244, 1.389),
      head.getAbsoluteInverseBindMatrix(),
    );
    return {
      point: Vector3.TransformCoordinates(local, transform.computeWorldMatrix(true)),
      root: animal.root.computeWorldMatrix(true),
    };
  }

  private createAnimal(contact: AnimalContact): AnimalVisual {
    if (contact.species === 'horse') return this.createHorse(contact);
    if (contact.species === 'dromedary') return this.createDromedary(contact);
    return this.createDog(contact);
  }

  private createDromedary(contact: AnimalContact): AnimalVisual {
    const { body } = contact;
    const root = new TransformNode(`animal-${contact.entityId}`, this.scene);
    root.parent = this.root;
    const meshes: Mesh[] = [];
    const torso = configureMesh(
      MeshBuilder.CreateSphere(
        `dromedary-${contact.entityId}-torso`,
        { diameter: 1, segments: 12 },
        this.scene,
      ),
      root,
      this.dromedaryCoat,
      this.shadows,
    );
    torso.scaling.set(
      body.shoulderWidthMeters * 1.08,
      body.withersHeightMeters * 0.3,
      body.torsoLengthMeters * 0.86,
    );
    torso.position.y = body.withersHeightMeters * 0.85;
    meshes.push(torso);

    for (const [name, z, width] of [
      ['shoulders', body.torsoLengthMeters * 0.27, body.shoulderWidthMeters * 1.14],
      ['haunches', -body.torsoLengthMeters * 0.28, body.pelvisWidthMeters * 1.08],
    ] as const) {
      const mass = configureMesh(
        MeshBuilder.CreateSphere(
          `dromedary-${contact.entityId}-${name}`,
          { diameter: 1, segments: 10 },
          this.scene,
        ),
        root,
        this.dromedaryCoat,
        this.shadows,
      );
      mass.scaling.set(width, body.withersHeightMeters * 0.31, body.torsoLengthMeters * 0.42);
      mass.position.set(0, body.withersHeightMeters * 0.84, z);
      meshes.push(mass);
    }

    const hump = configureMesh(
      MeshBuilder.CreateSphere(
        `dromedary-${contact.entityId}-single-hump`,
        { diameter: 1, segments: 12 },
        this.scene,
      ),
      root,
      this.dromedaryCoat,
      this.shadows,
    );
    hump.scaling.set(
      body.shoulderWidthMeters * 1.05,
      body.withersHeightMeters * 0.36,
      body.torsoLengthMeters * 0.48,
    );
    hump.position.set(0, body.withersHeightMeters, -body.torsoLengthMeters * 0.08);
    meshes.push(hump);

    const head = new TransformNode(`dromedary-${contact.entityId}-neck-head`, this.scene);
    head.parent = root;
    head.position.set(0, body.withersHeightMeters * 0.69, body.torsoLengthMeters * 0.25);
    const neck = configureMesh(
      MeshBuilder.CreateTube(
        `dromedary-${contact.entityId}-neck`,
        {
          path: [
            new Vector3(0, 0.05, -0.04),
            new Vector3(0, 0.31, 0.02),
            new Vector3(0, 0.62, 0.17),
            new Vector3(0, 0.91, 0.34),
          ],
          radiusFunction: (index) => body.shoulderWidthMeters * (0.2 - index * 0.025),
          tessellation: 10,
          cap: Mesh.CAP_ALL,
        },
        this.scene,
      ),
      head,
      this.dromedaryCoat,
      this.shadows,
    );
    meshes.push(neck);
    const skull = configureMesh(
      MeshBuilder.CreateSphere(
        `dromedary-${contact.entityId}-skull`,
        { diameter: 1, segments: 10 },
        this.scene,
      ),
      head,
      this.dromedaryCoat,
      this.shadows,
    );
    skull.scaling.set(
      body.shoulderWidthMeters * 0.52,
      body.withersHeightMeters * 0.14,
      body.torsoLengthMeters * 0.22,
    );
    skull.position.set(0, body.withersHeightMeters * 0.61, body.torsoLengthMeters * 0.2);
    skull.rotation.x = -0.08;
    meshes.push(skull);
    const muzzle = configureMesh(
      MeshBuilder.CreateSphere(
        `dromedary-${contact.entityId}-muzzle`,
        { diameter: 1, segments: 8 },
        this.scene,
      ),
      head,
      this.dromedaryDark,
      this.shadows,
    );
    muzzle.scaling.set(
      body.shoulderWidthMeters * 0.48,
      body.withersHeightMeters * 0.11,
      body.torsoLengthMeters * 0.2,
    );
    muzzle.position.set(0, body.withersHeightMeters * 0.56, body.torsoLengthMeters * 0.36);
    meshes.push(muzzle);
    for (const side of [-1, 1]) {
      const eye = configureMesh(
        MeshBuilder.CreateSphere(
          `dromedary-${contact.entityId}-eye-${side}`,
          { diameter: 0.055, segments: 7 },
          this.scene,
        ),
        head,
        this.dromedaryDark,
        this.shadows,
      );
      eye.position.set(
        side * body.shoulderWidthMeters * 0.25,
        body.withersHeightMeters * 0.64,
        body.torsoLengthMeters * 0.25,
      );
      meshes.push(eye);
      const ear = configureMesh(
        MeshBuilder.CreateCylinder(
          `dromedary-${contact.entityId}-ear-${side}`,
          {
            height: 0.13,
            diameterTop: 0.025,
            diameterBottom: 0.075,
            tessellation: 6,
          },
          this.scene,
        ),
        head,
        this.dromedaryDark,
        this.shadows,
      );
      ear.position.set(
        side * body.shoulderWidthMeters * 0.22,
        body.withersHeightMeters * 0.65,
        body.torsoLengthMeters * 0.13,
      );
      ear.rotation.z = side * -0.18;
      meshes.push(ear);
    }

    const legs = this.createLegs(contact, root, meshes, this.dromedaryDark, 0.11, 0.15, {
      legLengthRatio: 0.78,
      footWidthMultiplier: 2.35,
      minimumFootWidth: 0.17,
      anchorRatio: 0.27,
      roundedFeet: true,
    });
    const tail = this.createTail(contact, root, meshes, this.dromedaryDark, 0.38, 0.45);
    const stock = [...meshes];
    return {
      root,
      meshes,
      tack: [],
      packLoad: [],
      legs,
      head,
      tail,
      dromedary: { stock, steps: new DromedaryStepCycle() },
    };
  }

  private updateDromedaryPackState(visual: AnimalVisual, contact: AnimalContact): void {
    const body = visual.dromedary?.fitted;
    if (body && !contact.packGear?.loaded) this.removeDromedaryPackPart(body, 'dromedaryWater');
    if (body && !contact.packGear) this.removeDromedaryPackPart(body, 'dromedaryHarness');
    if (contact.packGear && !visual.tack.length) this.createStockDromedaryPack(visual, contact);
  }

  private createStockDromedaryPack(
    { root, meshes, tack, packLoad }: AnimalVisual,
    { body, entityId }: AnimalContact,
  ): void {
    const saddle = configureMesh(
      MeshBuilder.CreateBox(
        `dromedary-${entityId}-pack-saddle`,
        {
          width: body.pelvisWidthMeters * 1.15,
          height: 0.16,
          depth: body.torsoLengthMeters * 0.58,
        },
        this.scene,
      ),
      root,
      this.horseTack,
      this.shadows,
    );
    saddle.position.set(0, body.withersHeightMeters * 1.02, -body.torsoLengthMeters * 0.08);
    meshes.push(saddle);
    tack.push(saddle);
    for (const side of [-1, 1]) {
      const pack = configureMesh(
        MeshBuilder.CreateBox(
          `dromedary-${entityId}-water-pack-${side}`,
          { width: 0.62, height: 0.72, depth: 0.88 },
          this.scene,
        ),
        root,
        this.horseTack,
        this.shadows,
      );
      pack.position.set(side * 0.64, body.withersHeightMeters * 0.84, -0.12);
      meshes.push(pack);
      packLoad.push(pack);
    }
  }

  private createHorse(contact: AnimalContact): AnimalVisual {
    const { body } = contact;
    const root = new TransformNode(`animal-${contact.entityId}`, this.scene);
    root.parent = this.root;
    const meshes: Mesh[] = [];
    const bodyHeight = body.withersHeightMeters * 0.5;
    const torso = configureMesh(
      MeshBuilder.CreateSphere(
        `horse-${contact.entityId}-torso`,
        { diameter: 1, segments: 12 },
        this.scene,
      ),
      root,
      this.horseCoat,
      this.shadows,
    );
    torso.scaling.set(body.shoulderWidthMeters, bodyHeight, body.torsoLengthMeters);
    torso.position.y = body.withersHeightMeters * 0.77;
    meshes.push(torso);

    for (const [name, z, width] of [
      ['shoulders', body.torsoLengthMeters * 0.31, body.shoulderWidthMeters * 1.1],
      ['haunches', -body.torsoLengthMeters * 0.31, body.pelvisWidthMeters],
    ] as const) {
      const mass = configureMesh(
        MeshBuilder.CreateSphere(
          `horse-${contact.entityId}-${name}`,
          { diameter: 1, segments: 10 },
          this.scene,
        ),
        root,
        this.horseCoat,
        this.shadows,
      );
      mass.scaling.set(width, bodyHeight * 1.03, body.torsoLengthMeters * 0.48);
      mass.position.set(0, body.withersHeightMeters * 0.78, z);
      meshes.push(mass);
    }

    const head = new TransformNode(`horse-${contact.entityId}-head`, this.scene);
    head.parent = root;
    head.position.set(0, body.withersHeightMeters * 0.82, body.torsoLengthMeters * 0.37);
    const neck = configureMesh(
      MeshBuilder.CreateCylinder(
        `horse-${contact.entityId}-neck`,
        {
          height: body.withersHeightMeters * 0.42,
          diameterTop: body.shoulderWidthMeters * 0.57,
          diameterBottom: body.shoulderWidthMeters * 0.86,
          tessellation: 10,
        },
        this.scene,
      ),
      head,
      this.horseCoat,
      this.shadows,
    );
    neck.position.set(0, body.withersHeightMeters * 0.15, body.torsoLengthMeters * 0.1);
    neck.rotation.x = 0.56;
    meshes.push(neck);

    const skull = configureMesh(
      MeshBuilder.CreateSphere(
        `horse-${contact.entityId}-skull`,
        { diameter: 1, segments: 10 },
        this.scene,
      ),
      head,
      this.horseCoat,
      this.shadows,
    );
    skull.scaling.set(
      body.shoulderWidthMeters * 0.62,
      body.withersHeightMeters * 0.27,
      body.torsoLengthMeters * 0.24,
    );
    skull.position.set(0, body.withersHeightMeters * 0.29, body.torsoLengthMeters * 0.23);
    skull.rotation.x = 0.12;
    meshes.push(skull);
    const muzzle = configureMesh(
      MeshBuilder.CreateSphere(
        `horse-${contact.entityId}-muzzle`,
        { diameter: 1, segments: 8 },
        this.scene,
      ),
      head,
      this.horseDark,
      this.shadows,
    );
    muzzle.scaling.set(
      body.shoulderWidthMeters * 0.54,
      body.withersHeightMeters * 0.17,
      body.torsoLengthMeters * 0.23,
    );
    muzzle.position.set(0, body.withersHeightMeters * 0.23, body.torsoLengthMeters * 0.32);
    meshes.push(muzzle);
    for (const side of [-1, 1]) {
      const ear = configureMesh(
        MeshBuilder.CreateCylinder(
          `horse-${contact.entityId}-ear`,
          {
            height: body.withersHeightMeters * 0.19,
            diameterTop: 0,
            diameterBottom: body.shoulderWidthMeters * 0.13,
            tessellation: 6,
          },
          this.scene,
        ),
        head,
        this.horseDark,
        this.shadows,
      );
      ear.position.set(
        side * body.shoulderWidthMeters * 0.2,
        body.withersHeightMeters * 0.43,
        body.torsoLengthMeters * 0.18,
      );
      ear.rotation.z = side * -0.14;
      meshes.push(ear);
    }

    for (const [index, y, z] of [
      [0, 0.12, 0.015],
      [1, 0.22, 0.095],
      [2, 0.31, 0.17],
    ] as const) {
      const mane = configureMesh(
        MeshBuilder.CreateSphere(
          `horse-${contact.entityId}-mane-${index}`,
          { diameter: 1, segments: 7 },
          this.scene,
        ),
        head,
        this.horseDark,
        this.shadows,
      );
      mane.scaling.set(
        body.shoulderWidthMeters * 0.28,
        body.withersHeightMeters * 0.18,
        body.torsoLengthMeters * 0.14,
      );
      mane.position.set(0, body.withersHeightMeters * y, body.torsoLengthMeters * z);
      mane.rotation.x = 0.55;
      meshes.push(mane);
    }

    const legs = this.createLegs(contact, root, meshes, this.horseDark, 0.15, 0.16);
    const tail = this.createTail(contact, root, meshes, this.horseDark, 0.45, 0.84);
    const stock = [...meshes];
    for (const mesh of stock) this.mountBodyIds.set(mesh, contact.entityId);
    const tack = this.createHorseTack(contact, root, meshes);
    return {
      root,
      meshes,
      tack,
      packLoad: [],
      legs,
      head,
      tail,
      horse: {
        torso,
        stock,
        steps: new HorseStepCycle(),
        bobMeters: 0,
        tackRole: 'none',
        seated: false,
      },
    };
  }

  private async loadAnimalAsset(kind: AnimalAsset, detail: AnimalDetail): Promise<void> {
    const assets = this.animalAssets[kind];
    assets.set(detail, undefined);
    const signal = this.assetRequest.signal;
    const { file, mesh: expectedName } = ANIMAL_ASSETS[kind];
    try {
      const response = await fetch(`/assets/${file}${detail === 'low' ? '-low' : ''}.glb`, {
        signal,
      });
      if (!response.ok) return;
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (signal.aborted) return;
      const container = await loadWarriorContainer(bytes, this.scene);
      const meshes = container.meshes.filter((mesh) => mesh.getTotalVertices() > 0);
      const mesh = meshes[0];
      const skeleton = mesh?.skeleton;
      if (
        signal.aborted ||
        meshes.length !== 1 ||
        !(mesh instanceof Mesh) ||
        mesh.name !== expectedName ||
        !skeleton ||
        !this.hasAnimalRig(kind, skeleton) ||
        (kind === 'riding' &&
          SEATED_TACK_OFFSETS.some(
            ({ name }) =>
              !mesh.skeleton?.bones.find((bone) => bone.name === name)?.getTransformNode(),
          ))
      ) {
        container.dispose();
        return;
      }
      assets.set(detail, { detail, container, mesh });
    } catch {
      // Requests, textures and other parse failures leave the available body in place.
    }
  }

  private hasAnimalRig(kind: AnimalAsset, skeleton: Skeleton): boolean {
    if (kind === 'dromedary' || kind === 'dromedaryHarness' || kind === 'dromedaryWater')
      return skeleton.name === 'DromedaryRig' && DromedaryRig.bind(skeleton) !== undefined;
    if (kind === 'dog' || kind === 'dogCollar')
      return skeleton.name === 'DogRig' && DogRig.bind(skeleton) !== undefined;
    return skeleton.name === 'HorseRig' && HorseRig.bind(skeleton) !== undefined;
  }

  private animalAsset(kind: AnimalAsset, preferred: AnimalDetail) {
    const assets = this.animalAssets[kind];
    if (!assets.has(preferred)) void this.loadAnimalAsset(kind, preferred);
    const alternate = preferred === 'high' ? 'low' : 'high';
    const first = assets.get(preferred);
    if (first && !this.incompatibleAssets.has(first)) return first;
    const second = assets.get(alternate);
    return second && !this.incompatibleAssets.has(second) ? second : undefined;
  }

  private updateHorseDetails(): { changed: boolean; verticalOffsetChanged: boolean } {
    const camera = this.scene.activeCamera;
    if (!camera) return { changed: false, verticalOffsetChanged: false };
    let changed = false;
    let verticalOffsetChanged = false;
    for (const contact of this.latest) {
      if (contact.species !== 'horse' || contact.visibility !== 'visible') continue;
      const visual = this.animals.get(contact.entityId);
      const horse = visual?.horse;
      if (!visual || !horse) continue;
      const distance =
        horse.fitted?.detail === 'high' ? HORSE_FORMATION_METERS : HORSE_INSPECTION_METERS;
      const detail =
        Vector3.DistanceSquared(camera.globalPosition, visual.root.position) <= distance ** 2
          ? 'high'
          : 'low';
      const bodyAsset = this.animalAsset('body', detail);
      const tackRole = horse.tackRole;
      const bodyChanged =
        !!bodyAsset && bodyAsset.detail !== horse.fitted?.detail
          ? this.swapHorseBody(visual, horse, contact.entityId, bodyAsset)
          : false;
      let tackChanged = false;
      if (tackRole !== 'none') {
        const tackAsset = this.animalAsset(tackRole, detail);
        if (tackAsset && horse.fitted && horse.fitted.tack?.detail !== tackAsset.detail)
          tackChanged = this.attachFittedTack(
            visual.root,
            horse.fitted,
            contact.entityId,
            tackRole,
            tackAsset,
          );
      }
      if (bodyChanged || tackChanged) {
        const previousBob = horse.bobMeters;
        this.poseAnimal(visual, contact);
        changed = true;
        verticalOffsetChanged ||= horse.bobMeters !== previousBob;
      }
      this.updateRidingRein(horse);
    }
    return { changed, verticalOffsetChanged };
  }

  private updateDogDetails(): boolean {
    const camera = this.scene.activeCamera;
    if (!camera) return false;
    let changed = false;
    for (const contact of this.latest) {
      if (contact.species !== 'dog' || contact.visibility !== 'visible') continue;
      const visual = this.animals.get(contact.entityId);
      const dog = visual?.dog;
      if (!visual || !dog) continue;
      const distance = dog.fitted?.detail === 'high' ? DOG_FORMATION_METERS : DOG_INSPECTION_METERS;
      const detail =
        Vector3.DistanceSquared(camera.globalPosition, visual.root.position) <= distance ** 2
          ? 'high'
          : 'low';
      const asset = this.animalAsset('dog', detail);
      const bodyChanged =
        !!asset && asset.detail !== dog.fitted?.detail
          ? this.swapDogBody(visual, dog, contact.entityId, asset)
          : false;
      const collarAsset = dog.collared ? this.animalAsset('dogCollar', detail) : undefined;
      const collarChanged =
        !!dog.fitted &&
        !!collarAsset &&
        dog.fitted.collar?.detail !== collarAsset.detail &&
        this.attachDogCollar(visual.root, dog.fitted, contact.entityId, collarAsset);
      if (bodyChanged || collarChanged) {
        this.poseAnimal(visual, contact);
        changed = true;
      }
    }
    return changed;
  }

  private updateDromedaryDetails(): boolean {
    const camera = this.scene.activeCamera;
    if (!camera) return false;
    let changed = false;
    for (const contact of this.latest) {
      if (contact.species !== 'dromedary' || contact.visibility !== 'visible') continue;
      const visual = this.animals.get(contact.entityId);
      const dromedary = visual?.dromedary;
      if (!visual || !dromedary) continue;
      const distance =
        dromedary.fitted?.detail === 'high'
          ? DROMEDARY_FORMATION_METERS
          : DROMEDARY_INSPECTION_METERS;
      const detail =
        Vector3.DistanceSquared(camera.globalPosition, visual.root.position) <= distance ** 2
          ? 'high'
          : 'low';
      const asset = this.animalAsset('dromedary', detail);
      const harness = contact.packGear ? this.animalAsset('dromedaryHarness', detail) : undefined;
      const water = contact.packGear?.loaded
        ? this.animalAsset('dromedaryWater', detail)
        : undefined;
      const { entityId } = contact;
      const bodyChanged =
        !!asset &&
        dromedary.fitted?.detail !== asset.detail &&
        this.swapDromedaryBody(visual, dromedary, entityId, asset);
      const fitted = dromedary.fitted;
      if (!fitted) continue;
      const harnessChanged =
        !!harness &&
        fitted.pack.dromedaryHarness?.detail !== harness.detail &&
        this.attachDromedaryPackPart(visual.root, fitted, entityId, 'dromedaryHarness', harness);
      const waterChanged =
        !!water &&
        !!fitted.pack.dromedaryHarness &&
        fitted.pack.dromedaryWater?.detail !== water.detail &&
        this.attachDromedaryPackPart(visual.root, fitted, entityId, 'dromedaryWater', water);
      if (bodyChanged || harnessChanged || waterChanged) {
        this.poseAnimal(visual, contact);
        changed = true;
      }
    }
    return changed;
  }

  private instantiateDromedaryMesh(
    root: TransformNode,
    entityId: string,
    kind: 'dromedary' | DromedaryPackAsset,
    asset: LoadedAnimalAsset,
  ): (FittedAnimalMesh & { skeleton: Skeleton }) | undefined {
    const { detail, container } = asset;
    const prefix = `dromedary-${entityId}-${detail}-`;
    const meshName = ANIMAL_ASSETS[kind].mesh;
    const instance = container.instantiateModelsToScene((name) =>
      name === meshName || kind === 'dromedary' ? prefix + name : prefix + kind + '-' + name,
    );
    for (const node of instance.rootNodes) node.parent = root;
    const mesh = root.getChildMeshes().find((node) => node.name === prefix + meshName);
    if (!(mesh instanceof Mesh) || !mesh.skeleton) {
      instance.dispose();
      this.incompatibleAssets.add(asset);
      return;
    }
    return { detail, instance, mesh, skeleton: mesh.skeleton };
  }

  private swapDromedaryBody(
    visual: AnimalVisual,
    body: NonNullable<AnimalVisual['dromedary']>,
    entityId: string,
    asset: LoadedAnimalAsset,
  ): boolean {
    const model = this.instantiateDromedaryMesh(visual.root, entityId, 'dromedary', asset);
    if (!model) return false;
    const rig = DromedaryRig.bind(model.skeleton);
    if (!rig) {
      model.instance.dispose();
      this.incompatibleAssets.add(asset);
      return false;
    }
    if (body.fitted) this.disposeFittedDromedary(body.fitted);
    else {
      for (const stock of body.stock) {
        stock.setEnabled(false);
        this.shadows.removeShadowCaster(stock, false);
      }
    }
    this.configureFittedMesh(model.mesh);
    body.fitted = { ...model, rig, pack: {} };
    return true;
  }

  private attachDromedaryPackPart(
    root: TransformNode,
    body: FittedDromedary,
    entityId: string,
    kind: DromedaryPackAsset,
    asset: LoadedAnimalAsset,
  ): boolean {
    const bodyBones = body.skeleton.bones;
    const gearBones = asset.mesh.skeleton?.bones;
    if (
      !gearBones ||
      gearBones.length !== bodyBones.length ||
      bodyBones.some((bone, index) => {
        const other = gearBones[index];
        return (
          bone.name !== other.name ||
          bone.getIndex() !== other.getIndex() ||
          !bone.getBindMatrix().equalsWithEpsilon(other.getBindMatrix())
        );
      })
    ) {
      this.incompatibleAssets.add(asset);
      return false;
    }
    const model = this.instantiateDromedaryMesh(root, entityId, kind, asset);
    if (!model) return false;
    // The halter follows the same neck and head poses as the coat.
    for (const [index, bone] of bodyBones.entries())
      model.skeleton.bones[index].linkTransformNode(bone.getTransformNode());
    this.removeDromedaryPackPart(body, kind);
    this.configureFittedMesh(model.mesh);
    body.pack[kind] = model;
    return true;
  }

  private swapDogBody(
    visual: AnimalVisual,
    dog: NonNullable<AnimalVisual['dog']>,
    entityId: string,
    asset: LoadedAnimalAsset,
  ): boolean {
    const { detail, container } = asset;
    const prefix = `dog-${entityId}-${detail}-`;
    const instance = container.instantiateModelsToScene((name) => prefix + name);
    for (const node of instance.rootNodes) node.parent = visual.root;
    const mesh = visual.root.getChildMeshes().find((node) => node.name === prefix + 'DogBody');
    const skeleton = mesh?.skeleton;
    const rig = skeleton && DogRig.bind(skeleton);
    if (!(mesh instanceof Mesh) || !skeleton || !rig) {
      instance.dispose();
      this.incompatibleAssets.add(asset);
      return false;
    }
    if (dog.fitted) this.disposeFittedDog(dog.fitted);
    else {
      for (const stock of visual.meshes) {
        stock.setEnabled(false);
        this.shadows.removeShadowCaster(stock, false);
      }
    }
    this.configureFittedMesh(mesh);
    dog.fitted = { detail, instance, mesh, skeleton, rig };
    return true;
  }

  private attachDogCollar(
    root: TransformNode,
    body: FittedDog,
    entityId: string,
    asset: LoadedAnimalAsset,
  ): boolean {
    const { detail, container, mesh: source } = asset;
    const bodyBones = body.skeleton.bones;
    const collarBones = source.skeleton?.bones;
    if (
      !collarBones ||
      collarBones.length !== bodyBones.length ||
      bodyBones.some((bone, index) => {
        const other = collarBones[index];
        return (
          bone.name !== other.name ||
          bone.getIndex() !== other.getIndex() ||
          !bone.getBindMatrix().equalsWithEpsilon(other.getBindMatrix())
        );
      })
    ) {
      this.incompatibleAssets.add(asset);
      return false;
    }

    const prefix = `dog-${entityId}-${detail}-`;
    const meshName = ANIMAL_ASSETS.dogCollar.mesh;
    const instance = container.instantiateModelsToScene((name) =>
      name === meshName ? prefix + name : prefix + 'collar-' + name,
    );
    for (const node of instance.rootNodes) node.parent = root;
    const mesh = root.getChildMeshes().find((node) => node.name === prefix + meshName);
    if (!(mesh instanceof Mesh) || !mesh.skeleton) {
      instance.dispose();
      this.incompatibleAssets.add(asset);
      return false;
    }
    // Skin the collar with the same animated transforms as the neck and ruff.
    for (const [index, bone] of bodyBones.entries())
      mesh.skeleton.bones[index].linkTransformNode(bone.getTransformNode());
    this.removeDogCollar(body);
    this.configureFittedMesh(mesh);
    body.collar = { detail, instance, mesh, ring: bindDogLeadRing(mesh) };
    return true;
  }

  private updateRidingRein(horse: NonNullable<AnimalVisual['horse']>): void {
    if (!horse.seated || !this.ridingReinGrip) return;
    const tack = horse.fitted?.tack;
    if (tack?.role !== 'riding') return;
    const rein = tack.adjustedJoints.find(({ node }) => node.name.endsWith('-Rein'));
    if (!rein) return;
    const grip = horse.seatedRiderId ? this.ridingReinGrip(horse.seatedRiderId) : undefined;
    const parent = rein.node.parent;
    if (grip && parent instanceof TransformNode) {
      // The rider and horse are siblings. Match their positions after both
      // have been posed and after any tack change for the new camera distance.
      Vector3.TransformCoordinatesToRef(
        grip,
        Matrix.Invert(parent.computeWorldMatrix(true)),
        rein.node.position,
      );
    } else rein.rest.addToRef(rein.offset, rein.node.position);
  }

  private swapHorseBody(
    visual: AnimalVisual,
    horse: NonNullable<AnimalVisual['horse']>,
    entityId: string,
    { detail, container }: LoadedAnimalAsset,
  ): boolean {
    const prefix = `horse-${entityId}-${detail}-`;
    const instance = container.instantiateModelsToScene((name) => prefix + name);
    for (const node of instance.rootNodes) node.parent = visual.root;
    const mesh = visual.root.getChildMeshes().find((node) => node.name === prefix + 'HorseBody');
    const skeleton = mesh?.skeleton;
    const rig = skeleton && HorseRig.bind(skeleton);
    if (!(mesh instanceof Mesh) || !skeleton || !rig) {
      instance.dispose();
      return false;
    }
    if (horse.fitted) this.disposeFittedHorse(horse.fitted);
    else {
      for (const mesh of horse.stock) {
        mesh.setEnabled(false);
        this.shadows.removeShadowCaster(mesh, false);
      }
    }
    this.configureFittedMesh(mesh);
    this.mountBodyIds.set(mesh, entityId);
    horse.fitted = { detail, instance, mesh, skeleton, rig };
    return true;
  }

  private attachFittedTack(
    root: TransformNode,
    fitted: FittedHorse,
    entityId: string,
    role: FittedTackRole,
    asset: LoadedAnimalAsset,
  ): boolean {
    const { detail, container, mesh: source } = asset;
    const horseBones = fitted.skeleton.bones;
    const sourceBones = source.skeleton?.bones;
    const offsets = role === 'riding' ? SEATED_TACK_OFFSETS : [];
    if (
      !sourceBones ||
      sourceBones.length !== horseBones.length + offsets.length ||
      horseBones.some((bone, index) => {
        const other = sourceBones[index];
        return (
          bone.name !== other.name ||
          bone.getIndex() !== other.getIndex() ||
          !bone.getBindMatrix().equalsWithEpsilon(other.getBindMatrix())
        );
      })
    ) {
      this.incompatibleAssets.add(asset);
      return false;
    }

    const tackPrefix = role === 'riding' ? 'tack' : 'draft';
    const prefix = `horse-${entityId}-${detail}-${tackPrefix}-`;
    const instance = container.instantiateModelsToScene((name) => prefix + name);
    for (const node of instance.rootNodes) node.parent = root;
    const mesh = root
      .getChildMeshes()
      .find((node) => node.name === prefix + ANIMAL_ASSETS[role].mesh);
    const skeleton = mesh?.skeleton;
    if (!(mesh instanceof Mesh) || !skeleton) {
      instance.dispose();
      this.incompatibleAssets.add(asset);
      return false;
    }
    const adjustedJoints: FittedTack['adjustedJoints'][number][] = [];
    for (const { name, x, y, z, yaw } of offsets) {
      const node = skeleton.bones.find((bone) => bone.name === name)?.getTransformNode();
      if (!node) {
        instance.dispose();
        this.incompatibleAssets.add(asset);
        return false;
      }
      adjustedJoints.push({
        node,
        rest: node.position.clone(),
        offset: new Vector3(x, y, z),
        mountedRotation: Quaternion.RotationYawPitchRoll(yaw, 0, 0),
      });
    }
    this.configureFittedMesh(mesh);
    this.removeFittedTack(fitted);
    // Both tack roles share the body's bind pose. Drive their flexible leather
    // and bridle from the same animated joints as the coat.
    for (const [index, bone] of horseBones.entries())
      skeleton.bones[index].linkTransformNode(bone.getTransformNode());
    fitted.tack = { role, detail, instance, mesh, adjustedJoints };
    return true;
  }

  private configureFittedMesh(mesh: Mesh): void {
    mesh.isPickable = false;
    mesh.checkCollisions = false;
    mesh.receiveShadows = true;
    // Striding, folded legs and the bridle can extend past the rest bounds.
    mesh.alwaysSelectAsActiveMesh = true;
    this.shadows.addShadowCaster(mesh, false);
  }

  private removeFittedTack(fitted: FittedHorse): void {
    if (!fitted.tack) return;
    const { instance, mesh } = fitted.tack;
    this.shadows.removeShadowCaster(mesh, false);
    instance.dispose();
    fitted.tack = undefined;
  }

  private disposeFittedHorse(fitted: FittedHorse): void {
    this.removeFittedTack(fitted);
    this.disposeFittedMesh(fitted);
  }

  private removeDogCollar(fitted: FittedDog): void {
    if (!fitted.collar) return;
    const { instance, mesh } = fitted.collar;
    this.shadows.removeShadowCaster(mesh, false);
    instance.dispose();
    fitted.collar = undefined;
  }

  private disposeFittedDog(fitted: FittedDog): void {
    this.removeDogCollar(fitted);
    this.disposeFittedMesh(fitted);
  }

  private removeDromedaryPackPart(body: FittedDromedary, kind: DromedaryPackAsset): void {
    const part = body.pack[kind];
    if (!part) return;
    this.disposeFittedMesh(part);
    delete body.pack[kind];
  }

  private disposeFittedDromedary(body: FittedDromedary): void {
    this.removeDromedaryPackPart(body, 'dromedaryWater');
    this.removeDromedaryPackPart(body, 'dromedaryHarness');
    this.disposeFittedMesh(body);
  }

  private disposeFittedMesh(fitted: FittedAnimalMesh): void {
    this.shadows.removeShadowCaster(fitted.mesh, false);
    fitted.instance.dispose();
  }

  private createDog(contact: AnimalContact): AnimalVisual {
    const { body } = contact;
    const root = new TransformNode(`animal-${contact.entityId}`, this.scene);
    root.parent = this.root;
    const meshes: Mesh[] = [];
    const bodyHeight = body.withersHeightMeters * 0.52;
    const torso = configureMesh(
      MeshBuilder.CreateSphere(
        `dog-${contact.entityId}-torso`,
        { diameter: 1, segments: 10 },
        this.scene,
      ),
      root,
      this.dogCoat,
      this.shadows,
    );
    torso.scaling.set(body.shoulderWidthMeters, bodyHeight, body.torsoLengthMeters);
    torso.position.y = body.withersHeightMeters * 0.76;
    meshes.push(torso);

    for (const [name, z, width] of [
      ['shoulders', body.torsoLengthMeters * 0.29, body.shoulderWidthMeters * 1.04],
      ['haunches', -body.torsoLengthMeters * 0.29, body.pelvisWidthMeters * 1.08],
    ] as const) {
      const mass = configureMesh(
        MeshBuilder.CreateSphere(
          `dog-${contact.entityId}-${name}`,
          { diameter: 1, segments: 9 },
          this.scene,
        ),
        root,
        this.dogCoat,
        this.shadows,
      );
      mass.scaling.set(width, bodyHeight, body.torsoLengthMeters * 0.44);
      mass.position.set(0, body.withersHeightMeters * 0.77, z);
      meshes.push(mass);
    }

    const head = new TransformNode(`dog-${contact.entityId}-head`, this.scene);
    head.parent = root;
    head.position.set(0, body.withersHeightMeters * 0.83, body.torsoLengthMeters * 0.39);
    const neck = configureMesh(
      MeshBuilder.CreateSphere(
        `dog-${contact.entityId}-neck`,
        { diameter: 1, segments: 9 },
        this.scene,
      ),
      head,
      this.dogCoat,
      this.shadows,
    );
    neck.scaling.set(
      body.shoulderWidthMeters * 0.88,
      body.withersHeightMeters * 0.46,
      body.torsoLengthMeters * 0.4,
    );
    neck.position.set(0, body.withersHeightMeters * 0.05, body.torsoLengthMeters * 0.05);
    neck.rotation.x = 0.42;
    meshes.push(neck);
    const skull = configureMesh(
      MeshBuilder.CreateSphere(
        `dog-${contact.entityId}-skull`,
        { diameter: 1, segments: 10 },
        this.scene,
      ),
      head,
      this.dogCoat,
      this.shadows,
    );
    skull.scaling.set(
      body.shoulderWidthMeters * 0.72,
      body.withersHeightMeters * 0.46,
      body.torsoLengthMeters * 0.34,
    );
    skull.position.set(0, body.withersHeightMeters * 0.22, body.torsoLengthMeters * 0.19);
    meshes.push(skull);
    const muzzle = configureMesh(
      MeshBuilder.CreateSphere(
        `dog-${contact.entityId}-muzzle`,
        { diameter: 1, segments: 8 },
        this.scene,
      ),
      head,
      this.dogDark,
      this.shadows,
    );
    muzzle.scaling.set(
      body.shoulderWidthMeters * 0.48,
      body.withersHeightMeters * 0.25,
      body.torsoLengthMeters * 0.25,
    );
    muzzle.position.set(0, body.withersHeightMeters * 0.16, body.torsoLengthMeters * 0.33);
    meshes.push(muzzle);
    for (const side of [-1, 1]) {
      const ear = configureMesh(
        MeshBuilder.CreateCylinder(
          `dog-${contact.entityId}-ear`,
          {
            height: body.withersHeightMeters * 0.32,
            diameterTop: 0,
            diameterBottom: body.shoulderWidthMeters * 0.28,
            tessellation: 5,
          },
          this.scene,
        ),
        head,
        this.dogDark,
        this.shadows,
      );
      ear.position.set(
        side * body.shoulderWidthMeters * 0.28,
        body.withersHeightMeters * 0.39,
        body.torsoLengthMeters * 0.12,
      );
      ear.rotation.z = side * -0.24;
      meshes.push(ear);
    }
    const legs = this.createLegs(contact, root, meshes, this.dogDark, 0.19, 0.18);
    const tail = this.createTail(contact, root, meshes, this.dogCoat, 0.46, 1.02);
    return {
      root,
      meshes,
      tack: [],
      packLoad: [],
      legs,
      head,
      tail,
      dog: { steps: new DogStepCycle(), collared: false },
    };
  }

  private createHorseTack(contact: AnimalContact, root: TransformNode, meshes: Mesh[]): Mesh[] {
    const { body } = contact;
    const saddle = configureMesh(
      MeshBuilder.CreateBox(
        `horse-${contact.entityId}-saddle`,
        {
          width: body.pelvisWidthMeters * 0.92,
          height: body.withersHeightMeters * 0.075,
          depth: body.torsoLengthMeters * 0.38,
        },
        this.scene,
      ),
      root,
      this.horseTack,
      this.shadows,
    );
    saddle.position.set(0, body.withersHeightMeters * 1.01, -body.torsoLengthMeters * 0.03);
    const girth = configureMesh(
      MeshBuilder.CreateTorus(
        `horse-${contact.entityId}-girth`,
        {
          diameter: body.shoulderWidthMeters * 1.18,
          thickness: Math.max(0.025, body.shoulderWidthMeters * 0.075),
          tessellation: 18,
        },
        this.scene,
      ),
      root,
      this.horseTack,
      this.shadows,
    );
    girth.position.set(0, body.withersHeightMeters * 0.75, body.torsoLengthMeters * 0.05);
    girth.rotation.x = Math.PI / 2;
    girth.scaling.z = 1.38;
    meshes.push(saddle, girth);
    return [saddle, girth];
  }

  private createDraftCollar(contact: AnimalContact, visual: AnimalVisual): Mesh {
    const { body } = contact;
    const collar = configureMesh(
      MeshBuilder.CreateTorus(
        `horse-${contact.entityId}-draft-collar`,
        { diameter: body.shoulderWidthMeters * 1.12, thickness: 0.075, tessellation: 18 },
        this.scene,
      ),
      visual.root,
      this.horseTack,
      this.shadows,
    );
    collar.position.set(0, body.withersHeightMeters * 0.77, body.torsoLengthMeters * 0.37);
    collar.rotation.x = 1.1;
    collar.scaling.z = 1.65;
    visual.meshes.push(collar);
    return collar;
  }

  private createLegs(
    contact: AnimalContact,
    root: TransformNode,
    meshes: Mesh[],
    legMaterial: StandardMaterial,
    diameterRatio: number,
    footLengthRatio: number,
    options: {
      legLengthRatio?: number;
      footWidthMultiplier?: number;
      minimumFootWidth?: number;
      anchorRatio?: number;
      roundedFeet?: boolean;
    } = {},
  ): AnimalLeg[] {
    const { body } = contact;
    const legLength = body.withersHeightMeters * (options.legLengthRatio ?? 0.7);
    const upperLength = legLength * 0.52;
    const lowerLength = legLength * 0.5;
    const footHeight = Math.max(0.055, body.withersHeightMeters * 0.075);
    const jointHeight = legLength - body.withersHeightMeters * 0.025 + footHeight / 2;
    const legs: AnimalLeg[] = [];
    for (const [index, [x, z]] of [
      [-body.shoulderWidthMeters * 0.36, body.torsoLengthMeters * (options.anchorRatio ?? 0.32)],
      [body.shoulderWidthMeters * 0.36, body.torsoLengthMeters * (options.anchorRatio ?? 0.32)],
      [-body.pelvisWidthMeters * 0.36, -body.torsoLengthMeters * (options.anchorRatio ?? 0.32)],
      [body.pelvisWidthMeters * 0.36, -body.torsoLengthMeters * (options.anchorRatio ?? 0.32)],
    ].entries()) {
      const hip = new TransformNode(`animal-${contact.entityId}-hip-${index}`, this.scene);
      hip.parent = root;
      hip.position.set(x, jointHeight, z);
      const knee = new TransformNode(`animal-${contact.entityId}-knee-${index}`, this.scene);
      knee.parent = hip;
      knee.position.y = -upperLength + body.withersHeightMeters * 0.025;
      const upperLeg = configureMesh(
        MeshBuilder.CreateCylinder(
          `animal-${contact.entityId}-upper-leg-${index}`,
          {
            height: upperLength,
            diameterTop: Math.max(0.06, body.shoulderWidthMeters * diameterRatio * 1.22),
            diameterBottom: Math.max(0.05, body.shoulderWidthMeters * diameterRatio),
            tessellation: 7,
          },
          this.scene,
        ),
        hip,
        legMaterial,
        this.shadows,
      );
      upperLeg.position.y = -upperLength / 2;
      upperLeg.rotation.x = index < 2 ? -0.06 : 0.07;
      meshes.push(upperLeg);
      const lowerLeg = configureMesh(
        MeshBuilder.CreateCylinder(
          `animal-${contact.entityId}-lower-leg-${index}`,
          {
            height: lowerLength,
            diameterTop: Math.max(0.05, body.shoulderWidthMeters * diameterRatio),
            diameterBottom: Math.max(0.042, body.shoulderWidthMeters * diameterRatio * 0.78),
            tessellation: 7,
          },
          this.scene,
        ),
        knee,
        legMaterial,
        this.shadows,
      );
      lowerLeg.position.set(
        0,
        -lowerLength / 2,
        index < 2 ? body.torsoLengthMeters * 0.025 : -body.torsoLengthMeters * 0.025,
      );
      lowerLeg.rotation.x = index < 2 ? 0.055 : -0.065;
      meshes.push(lowerLeg);
      const footWidth = Math.max(
        options.minimumFootWidth ?? 0.075,
        body.shoulderWidthMeters * diameterRatio * (options.footWidthMultiplier ?? 1.45),
      );
      const footDepth = body.torsoLengthMeters * footLengthRatio;
      const footMesh = options.roundedFeet
        ? MeshBuilder.CreateSphere(
            `animal-${contact.entityId}-foot-${index}`,
            { diameter: 1, segments: 8 },
            this.scene,
          )
        : MeshBuilder.CreateBox(
            `animal-${contact.entityId}-foot-${index}`,
            { width: footWidth, height: footHeight, depth: footDepth },
            this.scene,
          );
      if (options.roundedFeet) footMesh.scaling.set(footWidth, footHeight, footDepth);
      const foot = configureMesh(footMesh, knee, legMaterial, this.shadows);
      foot.position.set(
        0,
        upperLength - legLength,
        body.torsoLengthMeters * (index < 2 ? 0.045 : -0.025),
      );
      meshes.push(foot);
      legs.push({ hip, knee });
    }
    return legs;
  }

  private createTail(
    contact: AnimalContact,
    root: TransformNode,
    meshes: Mesh[],
    tailMaterial: StandardMaterial,
    lengthRatio: number,
    angle: number,
  ): TransformNode {
    const { body } = contact;
    const tail = new TransformNode(`animal-${contact.entityId}-tail`, this.scene);
    tail.parent = root;
    tail.position.set(0, body.withersHeightMeters * 0.79, -body.torsoLengthMeters * 0.45);
    const length = body.torsoLengthMeters * lengthRatio;
    const tailMesh = configureMesh(
      MeshBuilder.CreateCylinder(
        `animal-${contact.entityId}-tail-mesh`,
        {
          height: length,
          diameterTop: Math.max(0.045, body.pelvisWidthMeters * 0.2),
          diameterBottom: 0.025,
          tessellation: 7,
        },
        this.scene,
      ),
      tail,
      tailMaterial,
      this.shadows,
    );
    tailMesh.position.y = -length / 2;
    meshes.push(tailMesh);
    tail.rotation.x = angle;
    return tail;
  }

  private poseAnimal(visual: AnimalVisual, contact: AnimalContact): void {
    const incapacitated = contact.activity === 'incapacitated';
    const attacking = contact.activity === 'attacking';
    const dogPhase = visual.dog?.steps.sample(contact) ?? 0;
    const dromedaryPose = visual.dromedary?.steps.sample(contact);
    const fittedDog = visual.dog?.fitted;
    if (fittedDog) {
      const { offsetY, roll } = dogRootPose(contact, dogPhase);
      this.placeAnimal(visual.root, contact, offsetY, roll);
      fittedDog.rig.apply(contact, dogPhase, offsetY);
      return;
    }
    const gaitPhase = visual.horse?.steps.sample(contact) ?? this.gaitPhase(contact);
    const phase = gaitPhase * Math.PI * 2;
    const moving =
      visual.horse?.steps.stepping ??
      (contact.gait !== 'stand' && contact.speedMetersPerSecond > 0.01);
    const activeMotion = moving || attacking;
    const rawStride = activeMotion
      ? attacking
        ? 0.72
        : contact.gait === 'canter'
          ? 0.76
          : contact.gait === 'pace'
            ? 0.46
            : contact.gait === 'trot'
              ? 0.58
              : 0.34
      : 0;
    const stride = contact.species === 'dromedary' ? Math.min(rawStride, 0.46) : rawStride;
    const packGear = contact.packGear;
    const horse = visual.horse;
    const dromedary = visual.dromedary?.fitted;
    const stockTack = horse
      ? horse.tackRole === 'riding' && !horse.fitted?.tack
      : !!packGear && !dromedary?.pack.dromedaryHarness;
    for (const mesh of visual.tack) mesh.setEnabled(stockTack);
    horse?.draftCollar?.setEnabled(horse.tackRole === 'draft' && !horse.fitted?.tack);
    for (const mesh of visual.packLoad)
      mesh.setEnabled(packGear?.loaded === true && !dromedary?.pack.dromedaryWater);
    if (dromedary && dromedaryPose) {
      this.placeAnimal(visual.root, contact, dromedaryPose.offsetY, 0);
      dromedary.rig.apply(contact, dromedaryPose);
      return;
    }
    // Drop the body to the ground as the legs fold under the torso.
    const bodyDrop = contact.body.withersHeightMeters * ANIMAL_LOW_POSE_DROP_FRACTION;
    const kneeling = packGear?.posture === 'kneeling';
    let rootOffsetY =
      incapacitated || kneeling
        ? -bodyDrop
        : attacking
          ? Math.max(0, Math.sin(phase)) * contact.body.withersHeightMeters * 0.08
          : moving
            ? Math.abs(Math.sin(phase * 2)) * 0.025
            : 0;
    const fittedHorse = horse?.fitted;
    if (fittedHorse) {
      rootOffsetY = fittedHorse.rig.apply(
        contact,
        gaitPhase,
        rootOffsetY,
        this.horseGroundHeight,
        horse?.steps,
      );
    }
    this.placeAnimal(visual.root, contact, rootOffsetY, incapacitated ? 0.1 : 0);
    if (visual.horse) visual.horse.bobMeters = incapacitated ? 0 : rootOffsetY;
    if (fittedHorse) {
      for (const { node, rest, offset, mountedRotation } of fittedHorse.tack?.adjustedJoints ??
        []) {
        node.position.copyFrom(rest);
        const rotation = (node.rotationQuaternion ??= Quaternion.Identity());
        if (horse?.seated) {
          node.position.addInPlace(offset);
          rotation.copyFrom(mountedRotation);
        } else rotation.set(0, 0, 0, 1);
      }
      return;
    }
    for (const [index, { hip, knee }] of visual.legs.entries()) {
      const diagonal =
        contact.species === 'dromedary'
          ? index === 0 || index === 2
            ? 1
            : -1
          : index === 0 || index === 3
            ? 1
            : -1;
      const fold = index < 2 ? 1 : -1;
      hip.rotation.x =
        incapacitated || kneeling ? fold * 1.55 : Math.sin(phase) * stride * diagonal;
      knee.rotation.x = incapacitated || kneeling ? -fold * 2.65 : 0;
    }
    visual.head.rotation.x = incapacitated
      ? 0.35
      : attacking
        ? -0.22 + Math.sin(phase) * 0.12
        : contact.activity === 'resting'
          ? 0.28
          : Math.sin(phase * 2) * stride * 0.08;
    visual.tail.rotation.z = incapacitated
      ? 0
      : attacking
        ? Math.sin(phase + 0.7) * 0.06
        : Math.sin(phase + 0.7) * (moving ? 0.24 : 0.08);
  }

  private placeAnimal(root: TransformNode, contact: AnimalContact, offsetY: number, roll: number) {
    const { x, y, z } = contact.positionMeters;
    root.position.set(x, y + offsetY, z);
    root.rotation.y = contact.facingRadians;
    root.rotation.z = roll;
  }

  private gaitPhase(contact: AnimalContact): number {
    if (
      contact.activity !== 'attacking' &&
      (contact.gait === 'stand' || contact.speedMetersPerSecond <= 0.01)
    )
      return 0;
    if (contact.activity === 'attacking') return ((contact.observedTick / TICK_HZ) * 2.8) % 1;
    const cadence =
      contact.gait === 'canter'
        ? 2.25
        : contact.gait === 'pace'
          ? 1.7
          : contact.gait === 'trot'
            ? 1.9
            : 1.15;
    const speedFactor = Math.max(0.55, Math.min(1.7, contact.speedMetersPerSecond));
    return ((contact.observedTick / TICK_HZ) * cadence * speedFactor) % 1;
  }

  private updateLastSeen(contact: AnimalContact): void {
    let visual = this.lastSeen.get(contact.entityId);
    if (!visual) {
      const root = new TransformNode(`animal-last-seen-${contact.entityId}`, this.scene);
      root.parent = this.root;
      const ring = MeshBuilder.CreateTorus(
        `animal-last-seen-ring-${contact.entityId}`,
        {
          diameter: Math.max(0.65, contact.body.clearanceRadiusMeters * 2),
          thickness: 0.08,
          tessellation: 24,
        },
        this.scene,
      );
      ring.parent = root;
      ring.material = this.marker;
      ring.visibility = 0.72;
      ring.isPickable = false;
      ring.checkCollisions = false;
      const speciesMark = MeshBuilder.CreateDisc(
        `animal-last-seen-mark-${contact.entityId}`,
        {
          radius:
            contact.species === 'dromedary' ? 0.22 : contact.species === 'horse' ? 0.18 : 0.12,
          tessellation: contact.species === 'dromedary' ? 6 : contact.species === 'horse' ? 4 : 3,
          sideOrientation: Mesh.DOUBLESIDE,
        },
        this.scene,
      );
      speciesMark.parent = root;
      speciesMark.position.y = 0.035;
      speciesMark.rotation.x = Math.PI / 2;
      speciesMark.material = this.marker;
      speciesMark.visibility = 0.8;
      speciesMark.isPickable = false;
      speciesMark.checkCollisions = false;
      visual = { root, meshes: [ring, speciesMark] };
      this.lastSeen.set(contact.entityId, visual);
    }
    visual.root.position.set(
      contact.positionMeters.x,
      contact.positionMeters.y + 0.055,
      contact.positionMeters.z,
    );
    visual.root.rotation.y = contact.facingRadians;
  }

  private removeAnimal(entityId: string): void {
    const visual = this.animals.get(entityId);
    if (!visual) return;
    if (visual.horse?.fitted) this.disposeFittedHorse(visual.horse.fitted);
    if (visual.dog?.fitted) this.disposeFittedDog(visual.dog.fitted);
    if (visual.dromedary?.fitted) this.disposeFittedDromedary(visual.dromedary.fitted);
    for (const mesh of visual.meshes) this.shadows.removeShadowCaster(mesh, false);
    visual.root.dispose(false, false);
    this.animals.delete(entityId);
  }

  private removeLastSeen(entityId: string): void {
    const visual = this.lastSeen.get(entityId);
    if (!visual) return;
    visual.root.dispose(false, false);
    this.lastSeen.delete(entityId);
  }
}
