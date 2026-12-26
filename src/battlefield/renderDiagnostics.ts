import type { RigidShieldBatchSnapshot } from './rigidShieldBatches.js';

export interface RenderTimingAggregate {
  count: number;
  totalMs: number;
  maxMs: number;
}

export type RenderTimingName = 'render' | 'observation' | 'pose' | 'lod' | 'projection';

export interface RenderQualificationSnapshot {
  timings: Record<RenderTimingName, RenderTimingAggregate>;
  shadowMapRenders: number;
  poseSamples: {
    total: number;
    /** Distinct unblended targets, summed independently for each observation batch. */
    unique: number;
  };
  sceneCounts: {
    activeMeshes: number;
    drawCalls: number;
    skeletons: number;
    shadowCasters: number;
  };
  rigidShields?: RigidShieldBatchSnapshot;
  /** GPU timestamps completed during the window. Their frames may have started earlier. */
  gpuSpan?: {
    count: number;
    meanMs: number;
  };
}

function emptyTiming(): RenderTimingAggregate {
  return { count: 0, totalMs: 0, maxMs: 0 };
}

function emptyTimings(): RenderQualificationSnapshot['timings'] {
  return {
    render: emptyTiming(),
    observation: emptyTiming(),
    pose: emptyTiming(),
    lod: emptyTiming(),
    projection: emptyTiming(),
  };
}

export class RenderDiagnostics {
  private timings = emptyTimings();
  private shadowMapRenders = 0;
  private poseSampleTotal = 0;
  private poseSampleUnique = 0;
  private readonly observationPoseSamples = new Set<string>();
  private sceneCounts: RenderQualificationSnapshot['sceneCounts'] = {
    activeMeshes: 0,
    drawCalls: 0,
    skeletons: 0,
    shadowCasters: 0,
  };

  reset(): void {
    this.timings = emptyTimings();
    this.shadowMapRenders = 0;
    this.poseSampleTotal = 0;
    this.poseSampleUnique = 0;
    this.observationPoseSamples.clear();
    this.sceneCounts = { activeMeshes: 0, drawCalls: 0, skeletons: 0, shadowCasters: 0 };
  }

  recordTiming(name: RenderTimingName, elapsedMs: number): void {
    const timing = this.timings[name];
    timing.count += 1;
    timing.totalMs += elapsedMs;
    timing.maxMs = Math.max(timing.maxMs, elapsedMs);
  }

  recordShadowMapRender(): void {
    this.shadowMapRenders += 1;
  }

  beginPoseBatch(): void {
    this.observationPoseSamples.clear();
  }

  recordPoseSample(
    faction: 'own' | 'enemy',
    detail: 'high' | 'low',
    clip: string,
    progress: number,
  ): void {
    this.poseSampleTotal += 1;
    this.observationPoseSamples.add(JSON.stringify([faction, detail, clip, progress]));
  }

  endPoseBatch(): void {
    this.poseSampleUnique += this.observationPoseSamples.size;
    this.observationPoseSamples.clear();
  }

  setSceneCounts(counts: RenderQualificationSnapshot['sceneCounts']): void {
    this.sceneCounts = { ...counts };
  }

  snapshot(gpuSpan?: RenderQualificationSnapshot['gpuSpan']): RenderQualificationSnapshot {
    return {
      timings: {
        render: { ...this.timings.render },
        observation: { ...this.timings.observation },
        pose: { ...this.timings.pose },
        lod: { ...this.timings.lod },
        projection: { ...this.timings.projection },
      },
      shadowMapRenders: this.shadowMapRenders,
      poseSamples: { total: this.poseSampleTotal, unique: this.poseSampleUnique },
      sceneCounts: { ...this.sceneCounts },
      ...(gpuSpan ? { gpuSpan: { ...gpuSpan } } : {}),
    };
  }
}
