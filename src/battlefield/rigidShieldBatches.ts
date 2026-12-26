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
type RigidItemKind = 'shield' | 'spear';

interface RigidItemDescriptor {
  kind: RigidItemKind;
  sourceNode: 'Shield' | 'Spear';
  handBone: 'Hand.L' | 'Hand.R';
  primitiveCount: number;
}

const RIGID_ITEMS: readonly RigidItemDescriptor[] = [
  { kind: 'shield', sourceNode: 'Shield', handBone: 'Hand.L', primitiveCount: 4 },
  { kind: 'spear', sourceNode: 'Spear', handBone: 'Hand.R', primitiveCount: 2 },
];

export interface RigidShieldSkin {
  skeletons: Skeleton[];
  meshes: Mesh[];
}

interface RigidItemHandle {
  readonly descriptor: RigidItemDescriptor;
  readonly proxies: readonly Mesh[];
  readonly hand: TransformNode;
  readonly inverseBind: Matrix;
  readonly originalVisibility: readonly number[];
}

export interface RigidShieldHandle {
  readonly faction: Faction;
  readonly items: readonly RigidItemHandle[];
}

interface RigidItemBatchCounts {
  batchMeshes: number;
  instances: number;
  hiddenProxies: number;
}

export interface RigidShieldBatchSnapshot {
  mode: 'active' | 'fallback' | 'disabled';
  reason?: string;
  factions: number;
  batchMeshes: number;
  instances: number;
  hiddenProxies: number;
  items?: Record<RigidItemKind, RigidItemBatchCounts>;
  reconciliations: number;
}

type BatchGroup = {
  faction: Faction;
  descriptor: RigidItemDescriptor;
  meshes: Mesh[];
  signatures: string[];
  handles: Set<RigidItemHandle>;
  matrices: Float32Array;
  capacity: number;
  count: number;
};

const MATRIX_EPSILON = 1e-4;

function sourceName(name: string): string {
  const separator = Math.max(name.lastIndexOf('-'), name.lastIndexOf('.'));
  return separator < 0 ? name : name.slice(separator + 1);
}

function belongsToItem(node: Node, descriptor: RigidItemDescriptor): boolean {
  for (let current: Node | null = node; current; current = current.parent) {
    if (sourceName(current.name) === descriptor.sourceNode) return true;
  }
  return false;
}

function isBoneName(name: string, expected: string): boolean {
  return name === expected || name.endsWith(`-${expected}`);
}

function primitiveSignature(mesh: Mesh): string {
  return `${mesh.getTotalVertices()}:${mesh.getTotalIndices()}:${mesh.material?.name ?? ''}`;
}

function handleIsVisible(handle: RigidItemHandle): boolean {
  for (const proxy of handle.proxies) {
    if (proxy.isEnabled(true)) return true;
  }
  return false;
}

function matrixFromPalette(skeleton: Skeleton, mesh: Mesh, index: number, result: Matrix): void {
  Matrix.FromArrayToRef(skeleton.getTransformMatrices(mesh), index * 16, result);
}

function groupKey(faction: Faction, kind: RigidItemKind): string {
  return `${faction}:${kind}`;
}

function emptyItemCounts(): Record<RigidItemKind, RigidItemBatchCounts> {
  return {
    shield: { batchMeshes: 0, instances: 0, hiddenProxies: 0 },
    spear: { batchMeshes: 0, instances: 0, hiddenProxies: 0 },
  };
}

export class RigidShieldBatches {
  private readonly groups = new Map<string, BatchGroup>();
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
      const items = RIGID_ITEMS.map((descriptor) => this.validateItem(descriptor, skin));
      const groups = items.map((item) => {
        const key = groupKey(faction, item.descriptor.kind);
        let group = this.groups.get(key);
        if (!group) {
          group = this.createGroup(faction, item);
          this.groups.set(key, group);
        } else {
          const signatures = item.proxies.map(primitiveSignature);
          const expected = group.signatures;
          if (signatures.some((signature, index) => signature !== expected[index])) {
            throw new Error(
              `${item.descriptor.sourceNode} primitive layout changed between instances`,
            );
          }
        }
        return group;
      });
      items.forEach((item, itemIndex) => {
        const group = groups[itemIndex];
        group.handles.add(item);
        item.proxies.forEach((proxy, primitive) => {
          this.proxyPrimitive.set(proxy, { group, primitive });
          proxy.visibility = 0;
        });
      });
      return { faction, items };
    } catch (error) {
      this.fallback(error instanceof Error ? error.message : String(error));
      return undefined;
    }
  }

  detach(handle: RigidShieldHandle | undefined): void {
    if (!handle) return;
    for (const item of handle.items) {
      this.groups.get(groupKey(handle.faction, item.descriptor.kind))?.handles.delete(item);
      item.proxies.forEach((proxy, index) => {
        this.proxyPrimitive.delete(proxy);
        if (!proxy.isDisposed()) proxy.visibility = item.originalVisibility[index];
      });
    }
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
    const items = emptyItemCounts();
    const shieldFactions = new Set<Faction>();
    for (const group of this.groups.values()) {
      if (group.descriptor.kind === 'shield') shieldFactions.add(group.faction);
      const counts = items[group.descriptor.kind];
      counts.batchMeshes += group.meshes.length;
      counts.instances += group.count;
      if (this.mode === 'active')
        counts.hiddenProxies += group.handles.size * group.descriptor.primitiveCount;
    }
    return {
      mode: this.mode,
      ...(this.reason ? { reason: this.reason } : {}),
      factions: shieldFactions.size,
      batchMeshes: items.shield.batchMeshes,
      instances: items.shield.instances,
      hiddenProxies: items.shield.hiddenProxies,
      ...(this.mode === 'active' ? { items } : {}),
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

  private validateItem(descriptor: RigidItemDescriptor, skin: RigidShieldSkin): RigidItemHandle {
    const proxies = skin.meshes.filter((mesh) => belongsToItem(mesh, descriptor));
    if (proxies.length !== descriptor.primitiveCount) {
      throw new Error(
        `expected ${descriptor.primitiveCount} ${descriptor.sourceNode} primitives, found ${proxies.length}`,
      );
    }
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
      const handBone = skeleton.bones.find((bone) => isBoneName(bone.name, descriptor.handBone));
      const hand = handBone?.getTransformNode();
      if (!handBone || !hand) throw new Error(`${mesh.name} has no linked ${descriptor.handBone}`);
      this.validateWeights(mesh, handBone.getIndex(), descriptor.handBone);
      const inverseBind = handBone.getAbsoluteInverseBindMatrix();
      if (commonHand && hand !== commonHand) {
        throw new Error(
          `${descriptor.sourceNode} primitives use different ${descriptor.handBone} nodes`,
        );
      }
      if (commonInverseBind && !inverseBind.equalsWithEpsilon(commonInverseBind, MATRIX_EPSILON)) {
        throw new Error(`${descriptor.sourceNode} primitives use different inverse bind matrices`);
      }
      commonHand = hand;
      commonInverseBind = inverseBind;

      hand.computeWorldMatrix(true);
      matrixFromPalette(skeleton, mesh, handBone.getIndex(), palette);
      palette.multiplyToRef(mesh.computeWorldMatrix(true), reference);
      inverseBind.multiplyToRef(hand.getWorldMatrix(), candidate);
      if (!candidate.equalsWithEpsilon(reference, MATRIX_EPSILON)) {
        throw new Error(
          `${mesh.name} linked-${descriptor.handBone} transform does not match Babylon's skin palette`,
        );
      }
    }
    if (!commonHand || !commonInverseBind) {
      throw new Error(`${descriptor.sourceNode} validation produced no ${descriptor.handBone}`);
    }
    return {
      descriptor,
      proxies,
      hand: commonHand,
      inverseBind: commonInverseBind.clone(),
      originalVisibility,
    };
  }

  private validateWeights(mesh: Mesh, handIndex: number, handBone: string): void {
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
        throw new Error(`${mesh.name} is not weighted exactly 1.0 to ${handBone}`);
    }
    if (extraWeights?.some((weight) => weight !== 0))
      throw new Error(`${mesh.name} has extra skin influences`);
  }

  private createGroup(faction: Faction, handle: RigidItemHandle): BatchGroup {
    const meshes: Mesh[] = [];
    try {
      for (let primitive = 0; primitive < handle.proxies.length; primitive += 1) {
        const mesh = handle.proxies[primitive].clone(
          `${faction}-rigid-${handle.descriptor.kind}-batch-${primitive}`,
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
        faction,
        descriptor: handle.descriptor,
        meshes,
        signatures: handle.proxies.map(primitiveSignature),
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
