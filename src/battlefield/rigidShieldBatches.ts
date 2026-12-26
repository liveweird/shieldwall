import {
  Matrix,
  Mesh,
  VertexBuffer,
  type AbstractMesh,
  type Node,
  type RenderTargetTexture,
  type Skeleton,
  type TransformNode,
} from '@babylonjs/core';

type Faction = 'reed' | 'hill';

export interface RigidShieldSkin {
  skeletons: Skeleton[];
  meshes: Mesh[];
}

export interface RigidShieldHandle {
  readonly faction: Faction;
  readonly proxies: readonly Mesh[];
  readonly hand: TransformNode;
  readonly inverseBind: Matrix;
  readonly originalVisibility: readonly number[];
}

export interface RigidShieldBatchSnapshot {
  mode: 'active' | 'fallback' | 'disabled';
  reason?: string;
  factions: number;
  batchMeshes: number;
  instances: number;
  hiddenProxies: number;
  reconciliations: number;
}

type BatchGroup = {
  meshes: Mesh[];
  signatures: string[];
  handles: Set<RigidShieldHandle>;
  matrices: Float32Array;
  capacity: number;
  count: number;
};

const MATRIX_EPSILON = 1e-4;

function sourceName(name: string): string {
  const separator = Math.max(name.lastIndexOf('-'), name.lastIndexOf('.'));
  return separator < 0 ? name : name.slice(separator + 1);
}

function belongsToShield(node: Node): boolean {
  for (let current: Node | null = node; current; current = current.parent) {
    if (sourceName(current.name) === 'Shield') return true;
  }
  return false;
}

function isHandBoneName(name: string): boolean {
  return name === 'Hand.L' || name.endsWith('-Hand.L');
}

function primitiveSignature(mesh: Mesh): string {
  return `${mesh.getTotalVertices()}:${mesh.getTotalIndices()}:${mesh.material?.name ?? ''}`;
}

function handleIsVisible(handle: RigidShieldHandle): boolean {
  for (const proxy of handle.proxies) {
    if (proxy.isEnabled(true)) return true;
  }
  return false;
}

function matrixFromPalette(skeleton: Skeleton, mesh: Mesh, index: number, result: Matrix): void {
  Matrix.FromArrayToRef(skeleton.getTransformMatrices(mesh), index * 16, result);
}

export class RigidShieldBatches {
  private readonly groups = new Map<Faction, BatchGroup>();
  private readonly proxyPrimitive = new Map<Mesh, { group: BatchGroup; primitive: number }>();
  private readonly previousCustomRenderList;
  private readonly customRenderList;
  private readonly matrix = new Matrix();
  private readonly shadowRenderList: AbstractMesh[] = [];
  private readonly insertedShadowBatches = new Set<Mesh>();
  private mode: RigidShieldBatchSnapshot['mode'];
  private reason?: string;
  private disposed = false;
  private reconciliations = 0;

  constructor(
    isWebGPU: boolean,
    private readonly shadowMap: RenderTargetTexture | null,
  ) {
    this.mode = isWebGPU ? 'active' : 'disabled';
    if (!isWebGPU) this.reason = 'webgpu-only';
    this.previousCustomRenderList = shadowMap?.getCustomRenderList ?? null;
    this.customRenderList = (
      layerOrFace: number,
      renderList: readonly AbstractMesh[] | null,
      renderListLength: number,
    ): AbstractMesh[] | null => {
      const previous = this.previousCustomRenderList?.(layerOrFace, renderList, renderListLength);
      const source = previous ?? renderList;
      if (!source || this.mode !== 'active') return previous ?? null;
      const length = previous ? previous.length : renderListLength;
      const result = this.shadowRenderList;
      const inserted = this.insertedShadowBatches;
      result.length = 0;
      inserted.clear();
      for (let index = 0; index < length; index += 1) {
        const mesh = source[index];
        const replacement = mesh instanceof Mesh ? this.proxyPrimitive.get(mesh) : undefined;
        if (!replacement || replacement.group.count === 0) {
          result.push(mesh);
          continue;
        }
        const batch = replacement.group.meshes[replacement.primitive];
        if (!inserted.has(batch)) {
          result.push(batch);
          inserted.add(batch);
        }
      }
      return result;
    };
    if (this.mode === 'active' && shadowMap) shadowMap.getCustomRenderList = this.customRenderList;
  }

  attach(faction: Faction, skin: RigidShieldSkin): RigidShieldHandle | undefined {
    if (this.mode !== 'active' || this.disposed) return undefined;
    try {
      const handle = this.validate(faction, skin);
      let group = this.groups.get(faction);
      if (!group) {
        group = this.createGroup(faction, handle.proxies);
        this.groups.set(faction, group);
      } else {
        const signatures = handle.proxies.map(primitiveSignature);
        if (signatures.some((signature, index) => signature !== group!.signatures[index])) {
          throw new Error('shield primitive layout changed between low-detail instances');
        }
      }
      group.handles.add(handle);
      handle.proxies.forEach((proxy, primitive) => {
        this.proxyPrimitive.set(proxy, { group: group!, primitive });
        proxy.visibility = 0;
      });
      return handle;
    } catch (error) {
      this.fallback(error instanceof Error ? error.message : String(error));
      return undefined;
    }
  }

  detach(handle: RigidShieldHandle | undefined): void {
    if (!handle) return;
    this.groups.get(handle.faction)?.handles.delete(handle);
    handle.proxies.forEach((proxy, index) => {
      this.proxyPrimitive.delete(proxy);
      if (!proxy.isDisposed()) proxy.visibility = handle.originalVisibility[index];
    });
  }

  update(): void {
    if (this.mode !== 'active' || this.disposed) return;
    try {
      for (const group of this.groups.values()) this.updateGroup(group);
      this.reconciliations += 1;
    } catch (error) {
      this.fallback(error instanceof Error ? error.message : String(error));
    }
  }

  contextRestored(): void {
    if (this.mode !== 'active' || this.disposed) return;
    try {
      for (const group of this.groups.values()) {
        if (group.capacity === 0) continue;
        for (const mesh of group.meshes) {
          mesh.thinInstanceSetBuffer('matrix', group.matrices, 16, false);
          mesh.thinInstanceCount = group.count;
        }
      }
    } catch (error) {
      this.fallback(error instanceof Error ? error.message : String(error));
    }
  }

  resetQualification(): void {
    this.reconciliations = 0;
  }

  snapshot(): RigidShieldBatchSnapshot {
    let batchMeshes = 0;
    let instances = 0;
    let hiddenProxies = 0;
    for (const group of this.groups.values()) {
      batchMeshes += group.meshes.length;
      instances += group.count;
      if (this.mode === 'active') hiddenProxies += group.handles.size * 4;
    }
    return {
      mode: this.mode,
      ...(this.reason ? { reason: this.reason } : {}),
      factions: this.groups.size,
      batchMeshes,
      instances,
      hiddenProxies,
      reconciliations: this.reconciliations,
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.shadowMap?.getCustomRenderList === this.customRenderList)
      this.shadowMap.getCustomRenderList = this.previousCustomRenderList;
    this.restoreProxies();
    for (const group of this.groups.values()) {
      for (const mesh of group.meshes) mesh.dispose(false, false);
    }
    this.groups.clear();
    this.proxyPrimitive.clear();
  }

  private validate(faction: Faction, skin: RigidShieldSkin): RigidShieldHandle {
    const proxies = skin.meshes.filter(belongsToShield);
    if (proxies.length !== 4)
      throw new Error(`expected 4 Shield primitives, found ${proxies.length}`);
    const originalVisibility = proxies.map((mesh) => mesh.visibility);
    let commonHand: TransformNode | null = null;
    let commonInverseBind: Matrix | null = null;
    const palette = new Matrix();
    const reference = new Matrix();
    const candidate = new Matrix();

    for (const mesh of proxies) {
      if (mesh.subMeshes.length !== 1) throw new Error(`${mesh.name} is not one primitive`);
      const material = mesh.material;
      if (
        !material ||
        !material.backFaceCulling ||
        material.needAlphaBlendingForMesh(mesh) ||
        material.needAlphaTestingForMesh(mesh)
      ) {
        throw new Error(`${mesh.name} is not opaque single-sided geometry`);
      }
      const skeleton = mesh.skeleton;
      if (!skeleton || !skin.skeletons.includes(skeleton))
        throw new Error(`${mesh.name} has no instance-local skeleton`);
      const handBone = skeleton.bones.find((bone) => isHandBoneName(bone.name));
      const hand = handBone?.getTransformNode();
      if (!handBone || !hand) throw new Error(`${mesh.name} has no linked Hand.L`);
      this.validateWeights(mesh, handBone.getIndex());
      const inverseBind = handBone.getAbsoluteInverseBindMatrix();
      if (commonHand && hand !== commonHand)
        throw new Error('Shield primitives use different Hand.L nodes');
      if (commonInverseBind && !inverseBind.equalsWithEpsilon(commonInverseBind, MATRIX_EPSILON))
        throw new Error('Shield primitives use different inverse bind matrices');
      commonHand = hand;
      commonInverseBind = inverseBind;

      hand.computeWorldMatrix(true);
      matrixFromPalette(skeleton, mesh, handBone.getIndex(), palette);
      palette.multiplyToRef(mesh.computeWorldMatrix(true), reference);
      inverseBind.multiplyToRef(hand.getWorldMatrix(), candidate);
      if (!candidate.equalsWithEpsilon(reference, MATRIX_EPSILON)) {
        throw new Error(`${mesh.name} linked-hand transform does not match Babylon's skin palette`);
      }
    }
    if (!commonHand || !commonInverseBind) throw new Error('Shield validation produced no Hand.L');
    return {
      faction,
      proxies,
      hand: commonHand,
      inverseBind: commonInverseBind.clone(),
      originalVisibility,
    };
  }

  private validateWeights(mesh: Mesh, handIndex: number): void {
    const indices = mesh.getVerticesData(VertexBuffer.MatricesIndicesKind);
    const weights = mesh.getVerticesData(VertexBuffer.MatricesWeightsKind);
    const extraWeights = mesh.getVerticesData(VertexBuffer.MatricesWeightsExtraKind);
    if (!indices || !weights || indices.length !== weights.length)
      throw new Error(`${mesh.name} has incomplete skin weights`);
    for (let offset = 0; offset < weights.length; offset += 4) {
      let handWeight = 0;
      let total = 0;
      for (let lane = 0; lane < 4; lane += 1) {
        const weight = weights[offset + lane];
        total += weight;
        if (indices[offset + lane] === handIndex) handWeight += weight;
      }
      if (total !== 1 || handWeight !== 1)
        throw new Error(`${mesh.name} is not weighted exactly 1.0 to Hand.L`);
    }
    if (extraWeights?.some((weight) => weight !== 0))
      throw new Error(`${mesh.name} has extra skin influences`);
  }

  private createGroup(faction: Faction, proxies: readonly Mesh[]): BatchGroup {
    const meshes: Mesh[] = [];
    try {
      for (let primitive = 0; primitive < proxies.length; primitive += 1) {
        const mesh = proxies[primitive].clone(
          `${faction}-rigid-shield-batch-${primitive}`,
          null,
          true,
          false,
        );
        mesh.parent = null;
        mesh.position.setAll(0);
        mesh.rotation.setAll(0);
        mesh.rotationQuaternion = null;
        mesh.scaling.setAll(1);
        mesh.setPreTransformMatrix(Matrix.Identity());
        mesh.skeleton = null;
        mesh.numBoneInfluencers = 0;
        mesh.metadata = null;
        mesh.isPickable = false;
        mesh.isVisible = false;
        mesh.alwaysSelectAsActiveMesh = false;
        mesh.doNotSyncBoundingInfo = true;
        meshes.push(mesh);
      }
      return {
        meshes,
        signatures: proxies.map(primitiveSignature),
        handles: new Set(),
        matrices: new Float32Array(0),
        capacity: 0,
        count: 0,
      };
    } catch (error) {
      for (const mesh of meshes) mesh.dispose(false, false);
      throw error;
    }
  }

  private updateGroup(group: BatchGroup): void {
    let count = 0;
    for (const handle of group.handles) {
      if (handleIsVisible(handle)) count += 1;
    }
    if (count > group.capacity) {
      group.capacity = Math.max(16, 2 ** Math.ceil(Math.log2(count)));
      group.matrices = new Float32Array(group.capacity * 16);
      for (const mesh of group.meshes)
        mesh.thinInstanceSetBuffer('matrix', group.matrices, 16, false);
    }
    let index = 0;
    for (const handle of group.handles) {
      if (!handleIsVisible(handle)) continue;
      handle.hand.computeWorldMatrix(true);
      handle.inverseBind.multiplyToRef(handle.hand.getWorldMatrix(), this.matrix);
      this.matrix.copyToArray(group.matrices, index * 16);
      index += 1;
    }
    group.count = count;
    for (const mesh of group.meshes) {
      mesh.thinInstanceCount = count;
      mesh.isVisible = count > 0;
      if (count > 0) {
        mesh.thinInstanceBufferUpdated('matrix');
        mesh.thinInstanceRefreshBoundingInfo(false);
      }
    }
  }

  private fallback(reason: string): void {
    if (this.mode !== 'active') return;
    this.mode = 'fallback';
    this.reason = reason;
    this.restoreProxies();
    for (const group of this.groups.values()) {
      group.count = 0;
      for (const mesh of group.meshes) {
        mesh.thinInstanceCount = 0;
        mesh.isVisible = false;
      }
    }
    if (this.shadowMap?.getCustomRenderList === this.customRenderList) {
      this.shadowMap.getCustomRenderList = this.previousCustomRenderList;
      this.shadowMap.resetRefreshCounter();
    }
  }

  private restoreProxies(): void {
    for (const group of this.groups.values()) {
      for (const handle of group.handles) {
        handle.proxies.forEach((proxy, index) => {
          if (!proxy.isDisposed()) proxy.visibility = handle.originalVisibility[index];
        });
      }
    }
  }
}
