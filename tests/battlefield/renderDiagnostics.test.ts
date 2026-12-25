import { describe, expect, it } from 'vitest';
import { RenderDiagnostics } from '../../src/battlefield/renderDiagnostics.js';

describe('render qualification diagnostics', () => {
  it('counts shared targets within each observation batch', () => {
    const diagnostics = new RenderDiagnostics();
    diagnostics.beginPoseBatch();
    diagnostics.recordPoseSample('own', 'low', 'March', 0.25);
    diagnostics.recordPoseSample('own', 'low', 'March', 0.25);
    diagnostics.recordPoseSample('own', 'high', 'March', 0.25);
    diagnostics.recordPoseSample('enemy', 'low', 'March', 0.25);
    diagnostics.endPoseBatch();

    diagnostics.beginPoseBatch();
    diagnostics.recordPoseSample('own', 'low', 'March', 0.25);
    diagnostics.endPoseBatch();

    expect(diagnostics.snapshot().poseSamples).toEqual({ total: 5, unique: 4 });
  });

  it('resets the measurement window and preserves detached snapshots', () => {
    const diagnostics = new RenderDiagnostics();
    diagnostics.recordTiming('render', 2);
    diagnostics.recordTiming('render', 4);
    diagnostics.recordShadowMapRender();
    const counts = { activeMeshes: 30, drawCalls: 21, skeletons: 4, shadowCasters: 12 };
    diagnostics.setSceneCounts(counts);
    counts.drawCalls = 99;
    const previous = diagnostics.snapshot({ count: 2, meanMs: 1.5 });

    diagnostics.reset();
    diagnostics.recordTiming('render', 1);

    expect(previous.timings.render).toEqual({ count: 2, totalMs: 6, maxMs: 4 });
    expect(previous.shadowMapRenders).toBe(1);
    expect(previous.sceneCounts.drawCalls).toBe(21);
    expect(previous.gpuSpan).toEqual({ count: 2, meanMs: 1.5 });
    const current = diagnostics.snapshot();
    expect(current.timings.render).toEqual({ count: 1, totalMs: 1, maxMs: 1 });
    expect(current.shadowMapRenders).toBe(0);
    expect(current.sceneCounts.drawCalls).toBe(0);
    expect(current.gpuSpan).toBeUndefined();
  });
});
