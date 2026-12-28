import {
  Color3,
  Mesh,
  MeshBuilder,
  Scene,
  ShadowGenerator,
  StandardMaterial,
  TransformNode,
  Vector3,
} from '@babylonjs/core';
import type {
  FerryCargoContact,
  FerryContact,
  FerryCorridor,
  FerryLanding,
  FerryRescueObservation,
  PositionMeters,
} from '../../packages/contracts/src/index.js';
import { SHUTTLE_FERRY_PROFILE } from '../../packages/simulation/src/ferryProfiles.js';
import { ferryDeckEdgeToward } from '../../packages/simulation/src/ferryRescueGeometry.js';

interface FerryVisual {
  root: TransformNode;
  meshes: Mesh[];
}

function material(scene: Scene, name: string, color: Color3): StandardMaterial {
  const value = new StandardMaterial(name, scene);
  value.diffuseColor = color;
  value.specularColor = new Color3(0.025, 0.02, 0.015);
  value.roughness = 0.96;
  return value;
}

/** Observation-only ferry hull and authored transfer landmarks. */
export class FerryVisuals {
  private readonly root: TransformNode;
  private readonly vessels = new Map<string, FerryVisual>();
  private readonly cargo = new Map<string, FerryVisual>();
  private readonly landingMeshes: Mesh[] = [];
  private readonly channelMeshes: Mesh[] = [];
  private rescuePlank?: Mesh;
  private readonly timber: StandardMaterial;
  private readonly darkTimber: StandardMaterial;
  private readonly landing: StandardMaterial;
  private readonly remembered: StandardMaterial;
  private readonly damagedTimber: StandardMaterial;
  private readonly wreckTimber: StandardMaterial;
  private readonly cargoTimber: StandardMaterial;
  private readonly cargoBinding: StandardMaterial;
  private readonly channel: StandardMaterial;
  private landingKey = '';
  private channelKey = '';

  constructor(
    private readonly scene: Scene,
    private readonly shadows: ShadowGenerator,
  ) {
    this.root = new TransformNode('observed-ferries', scene);
    this.timber = material(scene, 'ferry-oak', new Color3(0.43, 0.25, 0.105));
    this.darkTimber = material(scene, 'ferry-dark-oak', new Color3(0.2, 0.11, 0.045));
    this.landing = material(scene, 'ferry-landing', new Color3(0.58, 0.43, 0.2));
    this.remembered = material(scene, 'ferry-last-seen', new Color3(0.77, 0.56, 0.24));
    this.remembered.emissiveColor = new Color3(0.16, 0.09, 0.02);
    this.damagedTimber = material(scene, 'ferry-scorched', new Color3(0.18, 0.12, 0.075));
    this.wreckTimber = material(scene, 'ferry-wreck', new Color3(0.075, 0.06, 0.05));
    this.cargoTimber = material(scene, 'ferry-cargo-timber', new Color3(0.52, 0.31, 0.12));
    this.cargoBinding = material(scene, 'ferry-cargo-binding', new Color3(0.12, 0.09, 0.065));
    this.channel = material(scene, 'ferry-channel', new Color3(0.66, 0.55, 0.27));
    this.channel.emissiveColor = new Color3(0.06, 0.045, 0.012);
  }

  update(
    contacts: readonly FerryContact[],
    landings: readonly FerryLanding[],
    cargoContacts: readonly FerryCargoContact[] = [],
    corridors: readonly FerryCorridor[] = [],
    rescue?: FerryRescueObservation,
  ): void {
    this.updateLandings(landings);
    this.updateChannels(landings, corridors, rescue);
    const observed = new Set<string>();
    for (const contact of contacts) {
      observed.add(contact.vesselId);
      let visual = this.vessels.get(contact.vesselId);
      if (!visual) {
        visual = this.createFerry(
          contact,
          contact.vesselId === rescue?.disabledVesselId ||
            contact.vesselId === rescue?.reliefVesselId,
        );
        this.vessels.set(contact.vesselId, visual);
      }
      visual.root.position.set(
        contact.positionMeters.x,
        contact.positionMeters.y,
        contact.positionMeters.z,
      );
      visual.root.rotation.y = contact.facingRadians;
      const ferryStatus = contact.status ?? contact.ownState?.status ?? 'intact';
      const damaged =
        ferryStatus === 'disabled' || (contact.ownState?.integrityFraction ?? 1) < 0.65;
      visual.root.rotation.z = ferryStatus === 'destroyed' ? 0.065 : 0;
      visual.root.scaling.y = ferryStatus === 'destroyed' ? 0.72 : 1;
      for (const [index, mesh] of visual.meshes.entries()) {
        mesh.material =
          ferryStatus === 'destroyed'
            ? this.wreckTimber
            : damaged
              ? this.damagedTimber
              : contact.visibility !== 'visible'
                ? this.remembered
                : index === 0 || index % 2 === 0
                  ? this.timber
                  : this.darkTimber;
        mesh.visibility = contact.visibility === 'visible' ? 1 : 0.42;
      }
    }
    for (const id of [...this.vessels.keys()]) {
      if (!observed.has(id)) this.removeFerry(id);
    }
    this.updateCargo(cargoContacts);
    this.updateRescuePlank(contacts, rescue);
  }

  dispose(): void {
    for (const id of [...this.vessels.keys()]) this.removeFerry(id);
    for (const id of [...this.cargo.keys()]) this.removeCargo(id);
    this.clearLandings();
    this.clearChannels();
    this.rescuePlank?.dispose(false, false);
    this.root.dispose(false, false);
    this.timber.dispose();
    this.darkTimber.dispose();
    this.landing.dispose();
    this.remembered.dispose();
    this.damagedTimber.dispose();
    this.wreckTimber.dispose();
    this.cargoTimber.dispose();
    this.cargoBinding.dispose();
    this.channel.dispose();
  }

  private updateRescuePlank(
    contacts: readonly FerryContact[],
    rescue: FerryRescueObservation | undefined,
  ): void {
    const disabled = contacts.find(({ vesselId }) => vesselId === rescue?.disabledVesselId);
    const relief = contacts.find(({ vesselId }) => vesselId === rescue?.reliefVesselId);
    const alongside =
      disabled?.visibility === 'visible' &&
      relief?.visibility === 'visible' &&
      relief.ownState?.phase === 'alongside';
    if (!alongside || !disabled || !relief) {
      this.rescuePlank?.setEnabled(false);
      return;
    }
    const disabledEdge = ferryDeckEdgeToward(
      disabled.positionMeters,
      disabled.facingRadians,
      SHUTTLE_FERRY_PROFILE,
      relief.positionMeters,
    );
    const reliefEdge = ferryDeckEdgeToward(
      relief.positionMeters,
      relief.facingRadians,
      SHUTTLE_FERRY_PROFILE,
      disabled.positionMeters,
    );
    const dx = reliefEdge.x - disabledEdge.x;
    const dz = reliefEdge.z - disabledEdge.z;
    if (!this.rescuePlank) {
      this.rescuePlank = this.configure(
        MeshBuilder.CreateBox(
          'ferry-rescue-plank',
          { width: 1, height: 0.1, depth: 0.68 },
          this.scene,
        ),
        this.root,
        this.landing,
      );
    }
    this.rescuePlank.setEnabled(true);
    this.rescuePlank.scaling.x = Math.hypot(dx, dz) + 0.1;
    this.rescuePlank.position.set(
      (disabledEdge.x + reliefEdge.x) / 2,
      (disabledEdge.y + reliefEdge.y) / 2 + 0.05,
      (disabledEdge.z + reliefEdge.z) / 2,
    );
    this.rescuePlank.rotation.y = -Math.atan2(dz, dx);
  }

  private createFerry(contact: FerryContact, openGangway: boolean): FerryVisual {
    const root = new TransformNode(`ferry-${contact.vesselId}`, this.scene);
    root.parent = this.root;
    const meshes: Mesh[] = [];
    const { body, deckElevationMeters } = SHUTTLE_FERRY_PROFILE;
    const deck = this.configure(
      MeshBuilder.CreateBox(
        `ferry-${contact.vesselId}-deck`,
        { width: body.widthMeters, height: 0.18, depth: body.lengthMeters },
        this.scene,
      ),
      root,
      contact.visibility === 'visible' ? this.timber : this.remembered,
    );
    deck.position.y = deckElevationMeters - 0.09;
    meshes.push(deck);
    for (const side of [-1, 1]) {
      const hull = this.configure(
        MeshBuilder.CreateBox(
          `ferry-${contact.vesselId}-hull-${side}`,
          { width: 0.22, height: 0.5, depth: body.lengthMeters + 0.1 },
          this.scene,
        ),
        root,
        this.darkTimber,
      );
      hull.position.set(side * (body.widthMeters / 2 - 0.12), 0, 0);
      meshes.push(hull);
      const railLength = body.lengthMeters - 0.2;
      const railSegments = openGangway
        ? [
            { z: -(railLength + 0.9) / 4, length: (railLength - 0.9) / 2 },
            { z: (railLength + 0.9) / 4, length: (railLength - 0.9) / 2 },
          ]
        : [{ z: 0, length: railLength }];
      for (const [index, segment] of railSegments.entries()) {
        const rail = this.configure(
          MeshBuilder.CreateBox(
            `ferry-${contact.vesselId}-rail-${side}-${index}`,
            { width: 0.09, height: 0.08, depth: segment.length },
            this.scene,
          ),
          root,
          this.timber,
        );
        rail.position.set(
          side * (body.widthMeters / 2 - 0.16),
          deckElevationMeters + 0.4,
          segment.z,
        );
        meshes.push(rail);
      }
    }
    return { root, meshes };
  }

  private updateCargo(contacts: readonly FerryCargoContact[]): void {
    const observed = new Set<string>();
    for (const contact of contacts) {
      observed.add(contact.cargoId);
      let visual = this.cargo.get(contact.cargoId);
      if (!visual) {
        visual = this.createCargo(contact.cargoId);
        this.cargo.set(contact.cargoId, visual);
      }
      // Cargo is placed only from the observation. In particular, aboard cargo is not
      // inferred from the locally rendered vessel pose.
      visual.root.position.set(
        contact.positionMeters.x,
        contact.positionMeters.y,
        contact.positionMeters.z,
      );
      const visible = contact.visibility === 'visible';
      for (const [index, mesh] of visual.meshes.entries()) {
        mesh.material = visible
          ? index === 0
            ? this.cargoTimber
            : this.cargoBinding
          : this.remembered;
        mesh.visibility = visible ? 1 : 0.42;
      }
    }
    for (const id of [...this.cargo.keys()]) {
      if (!observed.has(id)) this.removeCargo(id);
    }
  }

  private createCargo(cargoId: string): FerryVisual {
    const root = new TransformNode(`ferry-cargo-${cargoId}`, this.scene);
    root.parent = this.root;
    const crate = this.configure(
      MeshBuilder.CreateBox(
        `ferry-cargo-${cargoId}-crate`,
        { width: 0.92, height: 0.72, depth: 0.76 },
        this.scene,
      ),
      root,
      this.cargoTimber,
    );
    crate.position.y = 0.36;
    const binding = this.configure(
      MeshBuilder.CreateBox(
        `ferry-cargo-${cargoId}-binding`,
        { width: 0.98, height: 0.09, depth: 0.81 },
        this.scene,
      ),
      root,
      this.cargoBinding,
    );
    binding.position.y = 0.38;
    return { root, meshes: [crate, binding] };
  }

  private updateLandings(landings: readonly FerryLanding[]): void {
    const key = JSON.stringify(landings);
    if (key === this.landingKey) return;
    this.clearLandings();
    this.landingKey = key;
    for (const authored of landings) {
      const berth = MeshBuilder.CreateBox(
        `ferry-landing-${authored.landingId}`,
        { width: 2.8, height: 0.12, depth: 1.1 },
        this.scene,
      );
      berth.parent = this.root;
      berth.material = this.landing;
      berth.isPickable = false;
      berth.receiveShadows = true;
      berth.position.set(
        authored.berthPositionMeters.x,
        authored.berthPositionMeters.y + 0.08,
        authored.berthPositionMeters.z,
      );
      berth.rotation.y = authored.facingRadians;
      this.shadows.addShadowCaster(berth, false);
      this.landingMeshes.push(berth);
      for (const [index, slot] of authored.shoreSlotsMeters.entries()) {
        const marker = MeshBuilder.CreateTorus(
          `ferry-landing-${authored.landingId}-slot-${index}`,
          { diameter: 0.72, thickness: 0.045, tessellation: 20 },
          this.scene,
        );
        marker.parent = this.root;
        marker.material = this.landing;
        marker.isPickable = false;
        marker.position.set(slot.x, slot.y + 0.035, slot.z);
        marker.rotation.x = Math.PI / 2;
        this.landingMeshes.push(marker);
      }
    }
  }

  private updateChannels(
    landings: readonly FerryLanding[],
    corridors: readonly FerryCorridor[],
    rescue: FerryRescueObservation | undefined,
  ): void {
    const key = JSON.stringify({ landings, corridors, rescue });
    if (key === this.channelKey) return;
    this.clearChannels();
    this.channelKey = key;
    for (const corridor of corridors) {
      if (!corridor.waypointsMeters?.length) continue;
      const endpoints = corridor.landingIds.map((landingId) =>
        landings.find((landing) => landing.landingId === landingId),
      );
      if (!endpoints[0] || !endpoints[1]) continue;
      const authoredPath = [
        endpoints[0].berthPositionMeters,
        ...corridor.waypointsMeters,
        endpoints[1].berthPositionMeters,
      ];
      this.drawChannel(corridor.corridorId, authoredPath, corridor.waypointsMeters);
    }
    if (rescue) {
      const start = landings.find(({ landingId }) => landingId === rescue.reliefLandingId);
      if (!start) return;
      const markers = [...(rescue.approachWaypointsMeters ?? []), rescue.reliefPositionMeters];
      this.drawChannel('rescue-approach', [start.berthPositionMeters, ...markers], markers);
    }
  }

  private drawChannel(
    id: string,
    path: readonly PositionMeters[],
    markers: readonly PositionMeters[],
  ): void {
    const line = MeshBuilder.CreateTube(
      `ferry-channel-${id}`,
      {
        path: path.map(({ x, y, z }) => new Vector3(x, y + 0.06, z)),
        radius: 0.035,
        tessellation: 8,
        cap: Mesh.CAP_ALL,
      },
      this.scene,
    );
    line.parent = this.root;
    line.material = this.channel;
    line.isPickable = false;
    this.channelMeshes.push(line);
    for (const [index, waypoint] of markers.entries()) {
      const marker = MeshBuilder.CreateTorus(
        `ferry-channel-${id}-waypoint-${index + 1}`,
        { diameter: 0.5, thickness: 0.035, tessellation: 18 },
        this.scene,
      );
      marker.parent = this.root;
      marker.position.set(waypoint.x, waypoint.y + 0.065, waypoint.z);
      marker.rotation.x = Math.PI / 2;
      marker.material = this.channel;
      marker.isPickable = false;
      this.channelMeshes.push(marker);
    }
  }

  private configure(mesh: Mesh, parent: TransformNode, surface: StandardMaterial): Mesh {
    mesh.parent = parent;
    mesh.material = surface;
    mesh.isPickable = false;
    mesh.receiveShadows = true;
    this.shadows.addShadowCaster(mesh, false);
    return mesh;
  }

  private removeFerry(id: string): void {
    const visual = this.vessels.get(id);
    if (!visual) return;
    for (const mesh of visual.meshes) {
      this.shadows.removeShadowCaster(mesh);
      mesh.dispose(false, true);
    }
    visual.root.dispose(false, false);
    this.vessels.delete(id);
  }

  private removeCargo(id: string): void {
    const visual = this.cargo.get(id);
    if (!visual) return;
    for (const mesh of visual.meshes) {
      this.shadows.removeShadowCaster(mesh);
      mesh.dispose(false, true);
    }
    visual.root.dispose(false, false);
    this.cargo.delete(id);
  }

  private clearLandings(): void {
    for (const mesh of this.landingMeshes.splice(0)) {
      this.shadows.removeShadowCaster(mesh);
      mesh.dispose(false, true);
    }
    this.landingKey = '';
  }

  private clearChannels(): void {
    for (const mesh of this.channelMeshes.splice(0)) mesh.dispose(false, false);
    this.channelKey = '';
  }
}
