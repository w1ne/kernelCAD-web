import { beforeAll, describe, expect, it } from 'vitest';
import { buildModel } from '../../../src/modeling/buildModel';
import { initOcct, type OcctBackend } from '../../../src/kernel/backends/occt/occtBackend';
import { createModelingApi } from '../../../src/modeling/api';
import { CaptureSession } from '../../../src/modeling/capture/captureSession';
import { GLOBALS } from '../../../src/agent/mcp/tools/listApi';

function makeApi() {
  const session = new CaptureSession();
  return createModelingApi({ session });
}

describe('spring({ length, coilRadius, wireRadius, turns })', () => {
  beforeAll(async () => { await initOcct(); });

  it('builds a positive-volume helical wire along the requested axis', async () => {
    const m = await buildModel({
      fileName: 'spring-basic.kcad.ts',
      code: `return spring({ axis: 'X', length: 82, coilRadius: 4.6, wireRadius: 0.9, turns: 7 });`,
    });

    expect(m.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    expect(m.tailShape).toBeDefined();
    expect(m.tailShape!.volume()).toBeGreaterThan(450);
    const bb = m.tailShape!.boundingBox();
    expect(bb.max[0] - bb.min[0]).toBeGreaterThan(80);
    expect(bb.max[1] - bb.min[1]).toBeGreaterThan(8);
    expect(bb.max[2] - bb.min[2]).toBeGreaterThan(8);
  });

  it('uses a swept helix instead of many straight cylinder segments', async () => {
    const m = await buildModel({
      fileName: 'spring-sweep.kcad.ts',
      code: `return spring({ axis: 'X', length: 82, coilRadius: 4.6, wireRadius: 0.9, turns: 7, pointsPerTurn: 16 });`,
    });

    expect(m.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    const kinds = m.records.map((record) => record.kind);
    expect(kinds).toContain('sweep');
    expect(kinds.filter((kind) => kind === 'cylinder')).toHaveLength(0);
  });

  it('supports closed end bars without caller-authored stray hardware', async () => {
    const m = await buildModel({
      fileName: 'spring-closed-ends.kcad.ts',
      code: `return spring({ axis: 'Z', length: 40, coilRadius: 5, wireRadius: 1, turns: 4, endStyle: 'closed' });`,
    });

    expect(m.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    const bb = m.tailShape!.boundingBox();
    expect(bb.max[2] - bb.min[2]).toBeGreaterThan(39);
    expect(bb.max[0] - bb.min[0]).toBeLessThan(22);
    expect(bb.max[1] - bb.min[1]).toBeLessThan(22);
  });

  it('exports closed end bars as a watertight STL', async () => {
    // The bar caps used to sit flush with the coil OD, tangent to the wire's
    // outermost point; STL export then threw a bare OCCT pointer. 4.5 turns
    // puts the far end on the opposite side of the coil.
    const m = await buildModel({
      fileName: 'spring-closed-export.kcad.ts',
      code: `return spring({ axis: 'X', length: 40, coilRadius: 5, wireRadius: 1, turns: 4.5, endStyle: 'closed' });`,
    });
    expect(m.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    const { report } = await (m.tailShape as OcctBackend).exportSTLWithReportAsync();
    expect(report.openEdgeCount).toBe(0);
    expect(report.ok).toBe(true);
    // Two bars of radius 1 and length 11 add at most 2·π·11 mm³ to the coil,
    // less the wire they overlap.
    const coil = Math.PI * 4.5 * Math.hypot(2 * Math.PI * 5, 40 / 4.5);
    const v = m.tailShape!.volume();
    expect(v).toBeGreaterThan(coil + 50);
    expect(v).toBeLessThan(coil + 2 * Math.PI * 11);
    const bb = m.tailShape!.boundingBox();
    expect(bb.max[1] - bb.min[1]).toBeCloseTo(12, 1);
  });

  it('exports watertight at the analytic round-wire volume', async () => {
    const length = 16;
    const coilRadius = 8;
    const wireRadius = 1;
    const turns = 4;
    const m = await buildModel({
      fileName: 'spring-watertight.kcad.ts',
      code: `return spring({ length: ${length}, coilRadius: ${coilRadius}, wireRadius: ${wireRadius}, turns: ${turns} });`,
    });
    expect(m.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    // A round wire sweeps π·r² × helix arc length. The former 16-gon wire
    // came out 2.55 % under this.
    const helixLen = turns * Math.hypot(2 * Math.PI * coilRadius, length / turns);
    const analytic = Math.PI * wireRadius ** 2 * helixLen;
    expect(m.tailShape!.volume()).toBeCloseTo(analytic, 1);
    const bb = m.tailShape!.boundingBox();
    expect(bb.max[0]).toBeCloseTo(coilRadius + wireRadius, 3);
    expect(bb.min[1]).toBeCloseTo(-(coilRadius + wireRadius), 3);
    const { report } = await (m.tailShape as OcctBackend).exportSTLWithReportAsync();
    expect(report.openEdgeCount).toBe(0);
    expect(report.ok).toBe(true);
  });

  it('builds a close-wound ten-turn spring that the sampled spine refused', async () => {
    // Pitch 2 mm, wire Ø1 mm: a 1 mm gap between coils. The B-spline spine
    // threw a bare OCCT pointer ("OCCT sweep failed: 9790768").
    const m = await buildModel({
      fileName: 'spring-ten-turns.kcad.ts',
      code: 'return spring({ length: 20, coilRadius: 5, wireRadius: 0.5, turns: 10 });',
    });
    expect(m.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    const analytic = Math.PI * 0.25 * 10 * Math.hypot(2 * Math.PI * 5, 2);
    expect(m.tailShape!.volume()).toBeCloseTo(analytic, 1);
  });

  it('still builds a close-wound spring whose coils touch', async () => {
    // Pitch 2 mm = wire diameter: the exact screw sweep refuses a section as
    // tall as the pitch, so this keeps the sampled spine and builds as before.
    const m = await buildModel({
      fileName: 'spring-close-wound.kcad.ts',
      code: 'return spring({ length: 8, coilRadius: 5, wireRadius: 1, turns: 4 });',
    });
    expect(m.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    const v = m.tailShape!.volume();
    expect(v).toBeGreaterThan(380);
    expect(v).toBeLessThan(400);
  });

  it('builds a faceted wire inscribed in the round one when segments is set', async () => {
    const segments = 8;
    const m = await buildModel({
      fileName: 'spring-faceted.kcad.ts',
      code: `return spring({ axis: 'Y', length: 16, coilRadius: 8, wireRadius: 1, turns: 4, segments: ${segments} });`,
    });
    expect(m.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    const round = Math.PI * 4 * Math.hypot(2 * Math.PI * 8, 4);
    const ratio = (0.5 * segments * Math.sin((2 * Math.PI) / segments)) / Math.PI;
    expect(m.tailShape!.volume() / round).toBeCloseTo(ratio, 3);
    const bb = m.tailShape!.boundingBox();
    expect(bb.max[1] - bb.min[1]).toBeGreaterThan(16);
  });

  it('rejects invalid spring dimensions at capture time', () => {
    const api = makeApi();
    expect(() => api.spring({ length: 0, coilRadius: 5, wireRadius: 1, turns: 4 }))
      .toThrow(/spring\(length\): length/);
    expect(() => api.spring({ length: 40, coilRadius: 1, wireRadius: 1, turns: 4 }))
      .toThrow(/opts\.coilRadius — got .* requires coilRadius > wireRadius/);
    expect(() => api.spring({ length: 40, coilRadius: 5, wireRadius: 1, turns: 0 }))
      .toThrow(/turns/);
  });

  it('rejects unknown option keys instead of dropping them', () => {
    const api = makeApi();
    const base = { length: 30, coilRadius: 5, wireRadius: 1, turns: 8 };
    expect(() => api.spring({ ...base, ends: 'closed' } as never))
      .toThrow(/opts\.ends — got an unknown option 'ends'/);
    expect(() => api.spring({ ...base, endstyle: 'closed' } as never))
      .toThrow(/opts\.endstyle/);
    expect(() => api.spring({ ...base, pitch: 2 } as never))
      .toThrow(/opts\.pitch .*pitch is length \/ turns/);
    expect(() => api.spring({ ...base, axis: 'Y', endStyle: 'closed', pointsPerTurn: 12, segments: 8 }))
      .not.toThrow();
  });

  it('is advertised to agents as a top-level modeling primitive', () => {
    const entry = GLOBALS.find((g) => g.name === 'spring');
    expect(entry?.signature).toContain('length');
    expect(entry?.description).toContain('helical');
  });
});
