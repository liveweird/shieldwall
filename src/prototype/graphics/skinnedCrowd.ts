import {
  type AnimationGroup,
  type AssetContainer,
  type ArcRotateCamera,
  Mesh,
  type Node,
  SceneLoader,
  type ShadowGenerator,
  type Skeleton,
  TransformNode,
  Vector3,
  type Scene,
} from '@babylonjs/core';

import type { Population } from '../contract';

type Faction = 'raven' | 'ember';
type Role = 'spear' | 'melee' | 'archer';
type Weapon = Exclude<Role, 'melee'> | 'axe' | 'sword';
type Detail = 'high' | 'low';

interface CrowdAgent {
  readonly id: number;
  readonly faction: Faction;
  readonly role: Role;
  readonly weapon: Weapon;
  readonly phase: number;
  readonly rank: number;
  readonly column: number;
  high?: SkinnedFigure;
  readonly lowRoot: TransformNode;
  readonly lowBank: LowPoseBank;
  detail: Detail | null;
}

interface SkinnedFigure {
  readonly root: TransformNode;
  readonly animation: AnimationGroup;
  readonly animationGroups: readonly AnimationGroup[];
  readonly skeletons: readonly Skeleton[];
}

interface LowPoseBank {
  readonly source: SkinnedFigure;
  readonly members: CrowdAgent[];
  readonly phase: number;
  sourceAgent: CrowdAgent | null;
  active: boolean;
}

const MAX_POPULATION = 200;
const LOW_POSE_BUCKETS = 4;
// High-detail rigs are reserved for figures close enough to inspect. The old
// 26/30 m thresholds put 134 independent rigs in the fixed 9.5 m close view.
// This 12/16 m hysteresis band retains nearby detail without paying that cost
// across most of both formations.
const LOD_NEAR_DISTANCE = 12;
const LOD_FAR_DISTANCE = 16;
const EXPECTED_NODES = [
  'Body',
  'Shield',
  'Spear',
  'Sword',
  'Axe',
  'Bow',
  'Quiver',
  'StowedShield',
  'StowedSword',
  'LeaderCloak',
] as const;
const EXPECTED_CLIPS = ['Idle', 'March', 'Melee', 'Bow'] as const;
const CLIP_DURATION_SECONDS: Readonly<Record<Role, number>> = {
  spear: 1,
  melee: 1.35,
  archer: 1.8,
};

const WEAPON_KIT: Readonly<Record<Weapon, { suffix: string; nodes: readonly string[] }>> = {
  spear: { suffix: 'pike', nodes: ['Spear', 'Shield'] },
  axe: { suffix: 'axe', nodes: ['Axe', 'Shield'] },
  sword: { suffix: 'sword', nodes: ['Sword', 'Shield'] },
  archer: { suffix: 'bow', nodes: ['Bow', 'Quiver', 'StowedShield', 'StowedSword'] },
};
const WEAPONS = ['spear', 'axe', 'sword', 'archer'] as const satisfies readonly Weapon[];
const FACTIONS = ['raven', 'ember'] as const satisfies readonly Faction[];

function containerKey(faction: Faction, weapon: Weapon, detail: Detail): string {
  return `${faction}-${weapon}-${detail}`;
}

function sourceName(name: string): string {
  const separator = Math.max(name.lastIndexOf('-'), name.lastIndexOf('.'));
  return separator < 0 ? name : name.slice(separator + 1);
}

function descendants(rootNodes: readonly Node[]): Node[] {
  const nodes: Node[] = [];
  for (const root of rootNodes) nodes.push(root, ...root.getDescendants(false));
  return nodes;
}

function requiredAnimation(role: Role): string {
  if (role === 'archer') return 'Bow';
  if (role === 'melee') return 'Melee';
  return 'March';
}

function copyRootTransform(source: TransformNode, target: TransformNode): void {
  target.position.copyFrom(source.position);
  target.scaling.copyFrom(source.scaling);
  if (source.rotationQuaternion) {
    target.rotationQuaternion ??= source.rotationQuaternion.clone();
    target.rotationQuaternion.copyFrom(source.rotationQuaternion);
  } else {
    target.rotationQuaternion = null;
    target.rotation.copyFrom(source.rotation);
  }
}

/**
 * Owns imported GLB figures independently from the procedural thin-instance
 * rig. High-detail agents keep independent skeletons. Low-detail agents use
 * hardware instances grouped around a shared, actually animated skeleton per
 * faction/role/phase/weapon bank.
 */
export class SkinnedCrowd {
  private readonly containers = new Map<string, AssetContainer>();
  private readonly requestedInspectionAssets = new Set<string>();
  private readonly lowBanks = new Map<string, LowPoseBank>();
  private readonly agents: CrowdAgent[] = [];
  private population: Population;
  private inspectionLoadInProgress = false;
  private disposed = false;

  private constructor(
    private readonly scene: Scene,
    private readonly camera: ArcRotateCamera,
    private readonly shadows: ShadowGenerator,
    population: Population,
    private readonly heightAt: (x: number, z: number) => number,
    private readonly waterLevel: number,
  ) {
    this.population = population;
  }

  static async create(
    scene: Scene,
    camera: ArcRotateCamera,
    shadows: ShadowGenerator,
    population: Population,
    heightAt: (x: number, z: number) => number,
    waterLevel: number,
  ): Promise<SkinnedCrowd> {
    const crowd = new SkinnedCrowd(scene, camera, shadows, population, heightAt, waterLevel);
    try {
      await import('@babylonjs/loaders/glTF');
      await Promise.all(
        FACTIONS.flatMap((faction) =>
          WEAPONS.map((weapon) => crowd.loadContainer(faction, weapon, 'low')),
        ),
      );
      crowd.ensurePopulation(population);
      crowd.update(0);
      return crowd;
    } catch (error) {
      crowd.dispose();
      throw error;
    }
  }

  get activeCount(): number {
    let count = 0;
    for (let index = 0; index < this.population; index += 1) {
      if (this.agents[index]?.detail) count += 1;
    }
    return count;
  }

  get highDetailCount(): number {
    let count = 0;
    for (let index = 0; index < this.population; index += 1) {
      if (this.agents[index]?.detail === 'high') count += 1;
    }
    return count;
  }

  get lowDetailCount(): number {
    let count = 0;
    for (let index = 0; index < this.population; index += 1) {
      if (this.agents[index]?.detail === 'low') count += 1;
    }
    return count;
  }

  setPopulation(population: Population): void {
    if (this.disposed || population === this.population) return;
    this.ensurePopulation(population);
    for (let index = population; index < this.population; index += 1) {
      const agent = this.agents[index];
      if (agent) this.activate(agent, null);
    }
    this.population = population;
  }

  update(time: number): void {
    if (this.disposed) return;
    for (let index = 0; index < this.population; index += 1) {
      const agent = this.agents[index];
      if (!agent) continue;
      this.placeAgent(agent, time);
      const distance = Vector3.Distance(this.camera.position, agent.lowRoot.position);
      const nextDetail =
        agent.detail === 'high'
          ? distance > LOD_FAR_DISTANCE
            ? 'low'
            : 'high'
          : agent.detail === 'low'
            ? distance < LOD_NEAR_DISTANCE
              ? 'high'
              : 'low'
            : distance <= (LOD_NEAR_DISTANCE + LOD_FAR_DISTANCE) / 2
              ? 'high'
              : 'low';
      if (nextDetail === 'high' && !agent.high) this.prepareHighDetail(agent);
      const detail = nextDetail === 'high' && !agent.high ? 'low' : nextDetail;
      this.activate(agent, detail);
      if (detail === 'high' && agent.high) {
        copyRootTransform(agent.lowRoot, agent.high.root);
        // Both LODs sample the same phase so switching detail does not jump in time.
        this.seekAnimation(agent.high.animation, agent.role, agent.lowBank.phase, time);
      }
    }
    for (const bank of this.lowBanks.values()) this.updateLowBank(bank, time);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const agent of this.agents) {
      if (agent.high) this.disposeFigure(agent.high);
      agent.lowRoot.dispose(false, false);
    }
    this.agents.length = 0;
    for (const bank of this.lowBanks.values()) this.disposeFigure(bank.source);
    this.lowBanks.clear();
    for (const container of this.containers.values()) container.dispose();
    this.containers.clear();
  }

  private async loadContainer(faction: Faction, weapon: Weapon, detail: Detail): Promise<void> {
    const color = faction === 'raven' ? 'green' : 'red';
    const suffix = detail === 'low' ? '-low' : '';
    const fileName = `${color}-${WEAPON_KIT[weapon].suffix}${suffix}.glb`;
    const container = await SceneLoader.LoadAssetContainerAsync('/assets/', fileName, this.scene);
    if (this.disposed) {
      container.dispose();
      return;
    }
    try {
      this.validateContainer(container, fileName, weapon);
      this.containers.set(containerKey(faction, weapon, detail), container);
    } catch (error) {
      container.dispose();
      throw error;
    }
  }

  private prepareHighDetail(agent: CrowdAgent): void {
    const { faction, weapon, role, id } = agent;
    const key = containerKey(faction, weapon, 'high');
    if (this.containers.has(key)) {
      agent.high = this.instantiateFigure(faction, 'high', role, weapon, id);
    } else if (!this.inspectionLoadInProgress && !this.requestedInspectionAssets.has(key)) {
      // Keep formation detail visible and let the scene render between inspection imports.
      this.requestedInspectionAssets.add(key);
      this.inspectionLoadInProgress = true;
      void this.loadContainer(faction, weapon, 'high')
        .catch((error: unknown) => {
          if (!this.disposed) console.warn('Could not load warrior inspection detail.', error);
        })
        .finally(() => {
          this.inspectionLoadInProgress = false;
        });
    }
  }

  private validateContainer(container: AssetContainer, fileName: string, weapon: Weapon): void {
    const nodeNames = new Set(
      [...container.transformNodes, ...container.meshes].map((node) => node.name),
    );
    const clipNames = new Set(container.animationGroups.map((group) => group.name));
    for (const name of ['Body', ...WEAPON_KIT[weapon].nodes]) {
      if (!nodeNames.has(name))
        throw new Error(`${fileName} is missing the required ${name} node.`);
    }
    for (const name of EXPECTED_CLIPS) {
      if (!clipNames.has(name))
        throw new Error(`${fileName} is missing the required ${name} animation clip.`);
    }
    if (container.skeletons.length === 0)
      throw new Error(`${fileName} does not contain a skinned skeleton.`);
  }

  private ensurePopulation(population: Population): void {
    const target = Math.min(MAX_POPULATION, population);
    while (this.agents.length < target) this.agents.push(this.createAgent(this.agents.length));
  }

  private createAgent(id: number): CrowdAgent {
    const faction: Faction = id % 2 === 0 ? 'raven' : 'ember';
    const sideIndex = Math.floor(id / 2);
    const role: Role =
      sideIndex % 7 === 5 || sideIndex % 7 === 6
        ? 'archer'
        : sideIndex % 3 === 0
          ? 'melee'
          : 'spear';
    const phase = (sideIndex * 1.618 + (faction === 'raven' ? 0 : 0.7)) % (Math.PI * 2);
    const phaseBucket = Math.floor((phase / (Math.PI * 2)) * LOW_POSE_BUCKETS);
    const weapon = role === 'melee' ? (sideIndex % 2 === 0 ? 'axe' : 'sword') : role;
    const bankKey = `${faction}-${weapon}-${phaseBucket}`;
    const lowBank = this.getOrCreateLowBank(bankKey, faction, role, weapon, id, phaseBucket);
    const lowRoot = this.instantiateLowHierarchy(lowBank.source.root, `${faction}-${id}-low`);
    const agent: CrowdAgent = {
      id,
      faction,
      role,
      weapon,
      phase,
      rank: Math.floor(sideIndex / 20),
      column: sideIndex % 20,
      lowRoot,
      lowBank,
      detail: null,
    };
    lowBank.members.push(agent);
    return agent;
  }

  private getOrCreateLowBank(
    key: string,
    faction: Faction,
    role: Role,
    weapon: Weapon,
    equipmentId: number,
    phaseBucket: number,
  ): LowPoseBank {
    const existing = this.lowBanks.get(key);
    if (existing) return existing;
    const source = this.instantiateFigure(faction, 'low', role, weapon, equipmentId, `bank-${key}`);
    const bank: LowPoseBank = {
      source,
      members: [],
      phase: ((phaseBucket + 0.5) / LOW_POSE_BUCKETS) * Math.PI * 2,
      sourceAgent: null,
      active: false,
    };
    this.lowBanks.set(key, bank);
    return bank;
  }

  private instantiateFigure(
    faction: Faction,
    detail: Detail,
    role: Role,
    weapon: Weapon,
    id: number,
    label = `${faction}-${id}-${detail}`,
  ): SkinnedFigure {
    const container = this.containers.get(containerKey(faction, weapon, detail));
    if (!container) throw new Error(`Missing ${faction}/${weapon}/${detail} asset container.`);
    const instance = container.instantiateModelsToScene((name) => `${label}-${name}`, false);
    const root = new TransformNode(`${label}-fixture-root`, this.scene);
    try {
      for (const node of instance.rootNodes) node.parent = root;
      if (instance.skeletons.length === 0)
        throw new Error(`${label} did not instantiate an independent skeleton.`);
      const nodes = descendants(instance.rootNodes);
      const equipment = new Set(['Body', ...WEAPON_KIT[weapon].nodes]);
      for (const node of nodes) {
        const name = sourceName(node.name);
        if ((EXPECTED_NODES as readonly string[]).includes(name))
          node.setEnabled(equipment.has(name));
      }
      for (const mesh of root.getChildMeshes(false)) {
        mesh.isPickable = false;
        this.shadows.addShadowCaster(mesh);
      }
      const clipName = requiredAnimation(role);
      const animation = instance.animationGroups.find(
        (group) => sourceName(group.name) === clipName,
      );
      if (!animation) throw new Error(`${label} did not instantiate the ${clipName} clip.`);
      for (const group of instance.animationGroups) group.stop();
      root.setEnabled(false);
      return {
        root,
        animation,
        animationGroups: instance.animationGroups,
        skeletons: instance.skeletons,
      };
    } catch (error) {
      for (const group of instance.animationGroups) group.dispose();
      for (const skeleton of instance.skeletons) skeleton.dispose();
      root.dispose(false, false);
      throw error;
    }
  }

  private instantiateLowHierarchy(sourceRoot: TransformNode, name: string): TransformNode {
    const root = new TransformNode(`${name}-fixture-root`, this.scene);
    const cloneChildren = (sourceParent: Node, targetParent: TransformNode): void => {
      for (const child of sourceParent.getChildren()) {
        let clone: TransformNode;
        if (child instanceof Mesh) {
          if (child.geometry) {
            const instance = child.createInstance(`${name}-${sourceName(child.name)}`);
            instance.isPickable = false;
            this.shadows.addShadowCaster(instance, false);
            clone = instance;
          } else {
            clone = new TransformNode(`${name}-${sourceName(child.name)}`, this.scene);
            copyRootTransform(child, clone);
          }
        } else if (child instanceof TransformNode) {
          const transformClone = child.clone(`${name}-${sourceName(child.name)}`, null, true);
          if (!transformClone) throw new Error(`Could not clone low-detail node ${child.name}.`);
          clone = transformClone;
        } else {
          throw new Error(`Unsupported low-detail node ${child.name} (${child.getClassName()}).`);
        }
        clone.parent = targetParent;
        clone.setEnabled(child.isEnabled(false));
        cloneChildren(child, clone);
      }
    };
    try {
      cloneChildren(sourceRoot, root);
      root.setEnabled(false);
      return root;
    } catch (error) {
      root.dispose(false, false);
      throw error;
    }
  }

  private placeAgent(agent: CrowdAgent, time: number): void {
    const side = agent.faction === 'raven' ? -1 : 1;
    const centeredColumn = agent.column - 9.5;
    const isFrontPair = agent.rank === 0 && Math.abs(centeredColumn) < 1.1;
    const attackCycle = Math.max(0, Math.sin(time * 1.45 + agent.phase * 0.47));
    const lineX =
      side * (isFrontPair ? 1.65 : 6.2 + agent.rank * 3.25 + (agent.role === 'archer' ? 4.2 : 0));
    const pressure = isFrontPair ? attackCycle * 0.55 : Math.sin(time * 0.42 + agent.phase) * 0.32;
    const x = lineX - side * pressure;
    const z = centeredColumn * 2.75 + Math.sin(agent.rank * 1.7 + agent.phase) * 0.18;
    const y = Math.max(this.waterLevel + 0.08, this.heightAt(x, z)) + 0.02;
    const scale = 0.91 + (agent.id % 7) * 0.018;
    agent.lowRoot.position.set(x, y, z);
    agent.lowRoot.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2;
    agent.lowRoot.scaling.setAll(scale);
  }

  private activate(agent: CrowdAgent, detail: Detail | null): void {
    if (agent.detail === detail) return;
    agent.high?.root.setEnabled(detail === 'high');
    agent.lowRoot.setEnabled(detail === 'low');
    agent.high?.animation.stop();
    if (detail === 'high' && agent.high) {
      agent.high.animation.start(true, 1);
      agent.high.animation.pause();
    }
    agent.detail = detail;
  }

  private updateLowBank(bank: LowPoseBank, time: number): void {
    let sourceAgent: CrowdAgent | undefined;
    for (const member of bank.members) {
      if (member.id < this.population && member.detail === 'low') {
        sourceAgent = member;
        break;
      }
    }
    if (!sourceAgent) {
      bank.source.root.setEnabled(false);
      if (bank.active) bank.source.animation.stop();
      bank.sourceAgent = null;
      bank.active = false;
      return;
    }

    if (!bank.active) {
      bank.source.animation.start(true, 1);
      bank.source.animation.pause();
      bank.active = true;
    }
    if (bank.sourceAgent !== sourceAgent) {
      if (bank.sourceAgent?.detail === 'low' && bank.sourceAgent.id < this.population) {
        bank.sourceAgent.lowRoot.setEnabled(true);
      }
      sourceAgent.lowRoot.setEnabled(false);
      bank.sourceAgent = sourceAgent;
    }
    copyRootTransform(sourceAgent.lowRoot, bank.source.root);
    bank.source.root.setEnabled(true);
    this.seekAnimation(bank.source.animation, sourceAgent.role, bank.phase, time);
  }

  private seekAnimation(animation: AnimationGroup, role: Role, phase: number, time: number): void {
    const frameRange = Math.max(1, animation.to - animation.from);
    const duration = CLIP_DURATION_SECONDS[role];
    const phaseTime = (phase / (Math.PI * 2)) * duration;
    const normalizedTime = ((time + phaseTime) % duration) / duration;
    animation.goToFrame(animation.from + normalizedTime * frameRange);
  }

  private disposeFigure(figure: SkinnedFigure): void {
    for (const group of figure.animationGroups) group.dispose();
    for (const skeleton of figure.skeletons) skeleton.dispose();
    figure.root.dispose(false, false);
  }
}
