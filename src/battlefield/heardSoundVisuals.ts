import { Color3, LinesMesh, MeshBuilder, Scene, TransformNode, Vector3 } from '@babylonjs/core';
import type { HeardSound } from '../../packages/contracts/src/index.js';

export interface HeardSoundVisualTelemetry {
  reports: number;
  meshes: number;
  first?: {
    heardId: string;
    soundClass: HeardSound['soundClass'];
    observedTick: number;
    expiresTick: number;
    bearingSector: number;
    listenerX: number;
    listenerZ: number;
  };
}

interface HeardGlyph {
  mesh: LinesMesh;
  geometryKey: string;
}

export const HEARD_BEARING_LABELS = [
  'North',
  'North-east',
  'East',
  'South-east',
  'South',
  'South-west',
  'West',
  'North-west',
] as const;

export function heardBearingLabel(sector: number): string {
  return HEARD_BEARING_LABELS[sector] ?? 'Unknown direction';
}

/** Short frozen listener-relative bearings; glyph length never represents source range. */
export class HeardSoundVisuals {
  private readonly root: TransformNode;
  private readonly glyphs = new Map<string, HeardGlyph>();

  constructor(private readonly scene: Scene) {
    this.root = new TransformNode('heard-footstep-bearings', scene);
  }

  update(reports: readonly HeardSound[], tick: number): HeardSoundVisualTelemetry {
    const active = reports
      .filter(({ expiresTick }) => expiresTick > tick)
      .sort((left, right) => right.observedTick - left.observedTick);
    const expected = new Set(active.map(({ heardId }) => heardId));
    for (const [heardId, glyph] of this.glyphs) {
      if (expected.has(heardId)) continue;
      glyph.mesh.dispose(false, false);
      this.glyphs.delete(heardId);
    }
    for (const report of active) this.updateGlyph(report, tick);
    const first = active[0];
    return {
      reports: active.length,
      meshes: this.glyphs.size,
      ...(first
        ? {
            first: {
              heardId: first.heardId,
              soundClass: first.soundClass,
              observedTick: first.observedTick,
              expiresTick: first.expiresTick,
              bearingSector: first.bearingSector,
              listenerX: first.listenerPositionMeters.x,
              listenerZ: first.listenerPositionMeters.z,
            },
          }
        : {}),
    };
  }

  dispose(): void {
    for (const { mesh } of this.glyphs.values()) mesh.dispose(false, false);
    this.glyphs.clear();
    this.root.dispose(false, false);
  }

  private updateGlyph(report: HeardSound, tick: number): void {
    const { x, y, z } = report.listenerPositionMeters;
    const geometryKey = `${x}:${y}:${z}:${report.bearingSector}:${report.soundClass}`;
    let glyph = this.glyphs.get(report.heardId);
    if (!glyph || glyph.geometryKey !== geometryKey) {
      glyph?.mesh.dispose(false, false);
      const angle = (report.bearingSector * Math.PI) / 4;
      const forward = new Vector3(Math.sin(angle), 0, Math.cos(angle));
      const side = new Vector3(forward.z, 0, -forward.x);
      const origin = new Vector3(x, y + 0.075, z);
      const tip = origin.add(forward.scale(1.15));
      const shoulder = origin.add(forward.scale(0.78));
      const left = shoulder.add(side.scale(0.24));
      const right = shoulder.subtract(side.scale(0.24));
      const lines = [
        [origin, tip],
        [left, tip, right],
      ];
      if (report.soundClass === 'melee-clash') {
        const crossbar = origin.add(forward.scale(0.47));
        lines.push([crossbar.add(side.scale(0.23)), crossbar.subtract(side.scale(0.23))]);
      }
      const mesh = MeshBuilder.CreateLineSystem(
        `heard-${report.soundClass}-${report.heardId}`,
        { lines },
        this.scene,
      );
      mesh.parent = this.root;
      mesh.color =
        report.soundClass === 'footsteps' ? new Color3(1, 0.67, 0.16) : new Color3(0.58, 0.84, 1);
      mesh.isPickable = false;
      mesh.checkCollisions = false;
      mesh.receiveShadows = false;
      glyph = { mesh, geometryKey };
      this.glyphs.set(report.heardId, glyph);
    }
    const lifetime = Math.max(1, report.expiresTick - report.observedTick);
    const ageFraction = Math.max(0, Math.min(1, (tick - report.observedTick) / lifetime));
    glyph.mesh.alpha = 0.9 - ageFraction * 0.5;
  }
}
