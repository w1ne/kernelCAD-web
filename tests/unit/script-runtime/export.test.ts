import { describe, it, expect, beforeAll, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { runAndExport, type ExportOptions } from '../../../src/agent/script-runtime/export';
import { initOcct, OcctBackend } from '../../../src/kernel/backends/occt/occtBackend';
import { exportSceneAssetPack } from '../../../src/agent/script-runtime/exportAssetPack';
import { exportSceneGlb } from '../../../src/agent/script-runtime/exportPhases';
import type { SceneBackend } from '../../../src/kernel/backends/sceneBackend';
import { Transform } from '../../../src/shared/runtime/se3';

function parseGlbJson(bytes: Uint8Array): { nodes?: Array<{ name?: string }>; asset?: { extras?: { kernelcad?: Record<string, unknown> } } } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const length = view.getUint32(12, true);
  return JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + length)));
}

describe('runAndExport', () => {
  beforeAll(async () => { await initOcct(); });

  it('exports STL for the demo script', async () => {
    const code = `
      const base = box(20, 20, 20);
      const hole = cylinder(20, 5).translate(10, 10, 0);
      return base.subtract(hole);
    `;
    const result = await runAndExport({ code, fileName: 'demo.kcad.ts', format: 'stl' });
    expect(result.bytes.length).toBeGreaterThan(84);
    expect(result.diagnostics.filter(d => d.severity === 'error')).toHaveLength(0);
  });

  it('STL verify failure returns the mesh bytes alongside export.mesh.not-watertight', async () => {
    // Write-then-fail contract: the broken mesh must still be exportable for
    // inspection, so the verify-failure branch carries the real STL bytes
    // next to the error diagnostic (consumers write the file, then fail).
    const fakeBytes = new Uint8Array(684).fill(7);
    const spy = vi.spyOn(OcctBackend.prototype, 'exportSTLWithReportAsync').mockResolvedValueOnce({
      bytes: fakeBytes,
      report: {
        ok: false,
        openEdgeCount: 3,
        clusters: [{ center: [1, 2, 3] as [number, number, number], edgeCount: 3 }],
      },
    });
    try {
      const result = await runAndExport({
        code: 'return box(10, 10, 10);',
        fileName: 'demo.kcad.ts',
        format: 'stl',
      });
      expect(result.diagnostics.find(d => d.code === 'export.mesh.not-watertight')).toBeDefined();
      expect(result.bytes).toBe(fakeBytes);
    } finally {
      spy.mockRestore();
    }
  });

  it('exports STEP for the demo script', async () => {
    const code = `
      const base = box(10, 10, 10);
      return base;
    `;
    const result = await runAndExport({ code, fileName: 'demo.kcad.ts', format: 'step' });
    const text = new TextDecoder().decode(result.bytes);
    expect(text).toContain('ISO-10303');
    expect(result.diagnostics.filter(d => d.severity === 'error')).toHaveLength(0);
  });

  it('rejects DXF export of a non-planar solid with export.dxf.non-planar', async () => {
    const code = 'return sphere(10);'; // 3D solid, not a flat part
    const result = await runAndExport({ code, fileName: 'demo.kcad.ts', format: 'dxf' });
    expect(result.bytes.length).toBe(0);
    expect(result.diagnostics.find(d => d.code === 'export.dxf.non-planar')).toBeDefined();
  });

  it('exports DXF for a bent sheet-metal Shape (lineage rooted at sheetMetal)', async () => {
    // The runtime walks the lineage from the returned Shape back to its
    // sheetMetal root and recomputes the flat-pattern Region in-runtime,
    // so the script can return the bent body directly.
    const code = `
      const s = path().moveTo(0, 0).lineTo(50, 0).lineTo(50, 25).lineTo(0, 25).close();
      const blank = sheetMetal(s, { thickness: 1.5, kFactor: 0.4 });
      return blank.bend({ atX: 25 }, 90, 1);
    `;
    const result = await runAndExport({ code, fileName: 'demo.kcad.ts', format: 'dxf' });
    expect(result.diagnostics.filter(d => d.severity === 'error')).toHaveLength(0);
    const text = new TextDecoder().decode(result.bytes);
    expect(text).toMatch(/LWPOLYLINE/);
    expect(text).toMatch(/\$INSUNITS\n\s*70\n\s*4/);
  });

  it('exports DXF for an unbent sheet-metal blank (zero-bend chain)', async () => {
    const code = `
      const s = path().moveTo(0, 0).lineTo(40, 0).lineTo(40, 20).lineTo(0, 20).close();
      return sheetMetal(s, { thickness: 1.0, kFactor: 0.4 });
    `;
    const result = await runAndExport({ code, fileName: 'demo.kcad.ts', format: 'dxf' });
    expect(result.diagnostics.filter(d => d.severity === 'error')).toHaveLength(0);
    const text = new TextDecoder().decode(result.bytes);
    expect(text).toMatch(/LWPOLYLINE/);
  });

  it('exports 3MF for a single-shape script (zip carries the model XML)', async () => {
    const code = 'return box(10, 10, 10);';
    const result = await runAndExport({ code, fileName: 'demo.kcad.ts', format: '3mf' });
    expect(result.diagnostics.filter(d => d.severity === 'error')).toHaveLength(0);
    expect(result.bytes.length).toBeGreaterThan(0);
    // GLB-vs-zip sanity: 3MF zips start with the PK\x03\x04 local-file-header
    // magic; quick byte check guarantees we're emitting a real zip.
    expect(result.bytes[0]).toBe(0x50);
    expect(result.bytes[1]).toBe(0x4b);
  });

  it('exports GLB for a single-shape script (binary starts with the glTF magic)', async () => {
    const code = 'return box(10, 10, 10);';
    const result = await runAndExport({ code, fileName: 'demo.kcad.ts', format: 'glb' });
    expect(result.diagnostics.filter(d => d.severity === 'error')).toHaveLength(0);
    expect(result.bytes.length).toBeGreaterThan(20);
    // GLB magic = 'glTF' (0x67 0x6C 0x54 0x46 little-endian).
    expect(result.bytes[0]).toBe(0x67);
    expect(result.bytes[1]).toBe(0x6C);
    expect(result.bytes[2]).toBe(0x54);
    expect(result.bytes[3]).toBe(0x46);
  });

  it('exports the resolved assembly mate as a pivot using the documented hinge example', async () => {
    const code = readFileSync('examples/assemblies/glb-rig-hinge.kcad.ts', 'utf8');
    const result = await runAndExport({ code, fileName: 'glb-rig.kcad.ts', format: 'glb' });
    const json = parseGlbJson(result.bytes);
    expect(json.nodes?.some((node) => node.name === 'pivot:lid')).toBe(true);
    expect(json.asset?.extras?.kernelcad?.rig).toMatchObject({
      lid: { type: 'rotate', axis: 'z', range: [-35, 75], node: 'pivot:lid' },
    });
    expect(result.diagnostics.filter((diagnostic) => diagnostic.severity === 'error')).toHaveLength(0);
  });

  it('surfaces a structured warning when a ball mate is exported as fastened', async () => {
    const code = `
      const arm = assembly('glb unsupported mate test');
      const base = arm.part('base', box(20, 20, 5));
      const lid = arm.part('lid', box(20, 30, 5));
      base.connector('ball', { type: 'ball', origin: { kind: 'vec3', value: [10, 0, 5] } });
      lid.connector('ball', { type: 'ball', origin: { kind: 'vec3', value: [0, 0, 0] } });
      arm.mate('ball-link', 'base.ball', 'lid.ball', 'ball');
      return arm.model();
    `;
    const result = await runAndExport({ code, fileName: 'glb-rig-warning.kcad.ts', format: 'glb' });
    expect(result.diagnostics.find((diagnostic) => diagnostic.code === 'export.glb.rig-warning')?.message)
      .toMatch(/ball-link.*exported as fastened/i);
    expect(parseGlbJson(result.bytes).asset?.extras?.kernelcad?.rigWarnings)
      .toEqual(expect.arrayContaining([expect.stringMatching(/ball-link.*exported as fastened/i)]));
  });

  it.each(['glb', 'asset-pack'] as const)('maps an unresolved GLB rig limit to export.glb.rig-invalid-limits for %s (#1986)', async (format) => {
    // Script mates reject non-finite limits at authoring time; this covers a
    // solved rig that reaches export without that check (e.g. after JSON).
    const hinge = { name: 'hinge', type: 'axis' as const, origin: [0, 0, 0] as const, axis: [0, 0, 1] as const };
    const parts = ['base', 'lid'].map((name) => ({ name, shape: OcctBackend.box(10, 10, 10), worldTransform: Transform.identity() }));
    const scene = {
      parts,
      rig: {
        groundedPart: 'base',
        parts: parts.map((p) => ({ name: p.name, worldTransform: p.worldTransform.toMat4() })),
        mates: [{ name: 'lid', type: 'revolute', a: 'base.hinge', b: 'lid.hinge', limitsDeg: [0, Number.NaN] }],
        connectorsByPartName: { base: [hinge], lid: [hinge] },
      },
    } as unknown as SceneBackend;
    const input = { code: '', fileName: 'rig.kcad.ts', format };
    const result = format === 'glb'
      ? await exportSceneGlb(input, scene, 'root', [], 2)
      : await exportSceneAssetPack(input, scene, 'root', {} as Parameters<typeof exportSceneAssetPack>[3], [], 2);
    expect(result.bytes.length).toBe(0);
    expect(result.diagnostics).toEqual([expect.objectContaining({
      code: 'export.glb.rig-invalid-limits',
      severity: 'error',
      message: "GLB rig mate 'lid' has invalid limitsDeg; resolve both finite numeric limits before export.",
      nextAction: { kind: 'inspect-message' },
    })]);
  });

  it('rejects GLB export with options.draco === true via export.glb.draco-glass-conflict', async () => {
    const code = 'return box(10, 10, 10);';
    const result = await runAndExport({
      code,
      fileName: 'demo.kcad.ts',
      format: 'glb',
      // Cast through `unknown` because the type narrows draco to false; the
      // runtime gate covers the case where a future slice widens the type.
      options: { format: 'glb', draco: true } as unknown as ExportOptions,
    });
    expect(result.bytes.length).toBe(0);
    expect(
      result.diagnostics.find(d => d.code === 'export.glb.draco-glass-conflict'),
    ).toBeDefined();
  });

  it('rejects urdf / srdf / sdf-gazebo with export.no-shape when the script returns a Shape (not an Assembly)', async () => {
    // Slice B-rest fills the URDF / SRDF / SDF format slots; a script that
    // returns a single `box(...)` (no assembly captured) now trips the
    // structured no-shape diagnostic instead of the per-format
    // not-implemented placeholders Slice A originally emitted.
    const src = 'return box(10, 10, 10);';
    for (const format of ['urdf', 'srdf', 'sdf-gazebo'] as const) {
      const result = await runAndExport({ code: src, fileName: 'demo.kcad.ts', format });
      expect(result.bytes.length).toBe(0);
      expect(result.diagnostics.find(d => d.code === 'export.no-shape')).toBeDefined();
    }
  });

  it('fires export.options-format-mismatch when options.format does not match top-level format', async () => {
    const code = 'return box(10, 10, 10);';
    const result = await runAndExport({
      code,
      fileName: 'demo.kcad.ts',
      format: 'stl',
      options: { format: 'glb' } as unknown as ExportOptions,
    });
    expect(result.diagnostics.find(d => d.code === 'export.options-format-mismatch')).toBeDefined();
  });
});
