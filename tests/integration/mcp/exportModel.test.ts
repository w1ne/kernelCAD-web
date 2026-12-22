// tests/integration/mcp/exportModel.test.ts
//
// Integration tests for the unified `export_model` MCP tool. One tool,
// format-dispatched — confirms the receipt carries `format`. The legacy
// `export_stl` shim was removed in C2; the STL path is exercised here via
// `format: 'stl'`.
import { describe, it, expect, afterEach, beforeAll, beforeEach } from 'vitest';
import { mkdtempSync, rmSync, existsSync, statSync, readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { NodeIO } from '@gltf-transform/core';
import { callMcpTool } from '../../../src/agent/mcp/toolRegistry';
import { exportModelTool } from '../../../src/agent/mcp/tools/exportModel';

const NAMED_GLB_ASSEMBLY = `
  const a = assembly('qa-glb-scale');
  a.part('red-plate', box(20, 30, 5).material({ name: 'anodized aluminium', baseColor: '#ff0000', metalness: 0.8, roughness: 0.3 }));
  a.part('blue-cube', box(10, 10, 10).translate(40, 0, 0).material({ name: 'blue polymer', baseColor: '#0000ff', metalness: 0, roughness: 0.4 }));
  return a.model();
`;

async function sortedGlbWorldExtents(path: string): Promise<number[]> {
  const doc = await new NodeIO().readBinary(new Uint8Array(readFileSync(path)));
  const bounds = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const matrix = node.getWorldMatrix();
    for (const primitive of mesh.listPrimitives()) {
      const positions = primitive.getAttribute('POSITION');
      if (!positions) continue;
      for (let i = 0; i < positions.getCount(); i++) {
        const [x, y, z] = positions.getElement(i, []);
        const world = [
          matrix[0]! * x! + matrix[4]! * y! + matrix[8]! * z! + matrix[12]!,
          matrix[1]! * x! + matrix[5]! * y! + matrix[9]! * z! + matrix[13]!,
          matrix[2]! * x! + matrix[6]! * y! + matrix[10]! * z! + matrix[14]!,
        ];
        for (let axis = 0; axis < 3; axis++) {
          bounds[0]![axis] = Math.min(bounds[0]![axis]!, world[axis]!);
          bounds[1]![axis] = Math.max(bounds[1]![axis]!, world[axis]!);
        }
      }
    }
  }
  return bounds[0]!.map((value, axis) => bounds[1]![axis]! - value).sort((a, b) => a - b);
}

beforeAll(async () => {
  const { initOcct } = await import('../../../src/kernel/backends/occt/occtBackend');
  await initOcct();
}, 60000);

let tmpDir: string;
beforeEach(() => {
  tmpDir = mkdtempSync(join(tmpdir(), 'kernelcad-export-model-'));
});
afterEach(() => {
  if (tmpDir && existsSync(tmpDir)) rmSync(tmpDir, { recursive: true, force: true });
});

describe('export_model MCP tool', () => {

  it('uses the outer format for an options bag without a discriminator', async () => {
    const output = join(tmpDir, 'box.pdf');
    const result = await callMcpTool('export', {
      target: 'model', code: 'return box(10, 10, 10);',
      output_path: output, format: 'pdf-drawing', options: { sheet: 'a3' },
    });
    expect(result).toMatchObject({ ok: true, format: 'pdf-drawing' });
    expect(readFileSync(output).subarray(0, 5).toString()).toBe('%PDF-');
  });

  it('reports conflicting explicitly supplied formats', async () => {
    const output = join(tmpDir, 'conflict.step');
    const result = await callMcpTool('export', {
      target: 'model', code: 'return box(10, 10, 10);',
      output_path: output, format: 'step', options: { format: 'stl' }, no_verify: true,
    });
    expect(result).toMatchObject({
      ok: false,
      diagnostics: expect.arrayContaining([expect.objectContaining({ code: 'export.options-format-mismatch' })]),
    });
    expect(existsSync(output)).toBe(false);
  });

  it('writes STL with format: "stl"', async () => {
    const out = join(tmpDir, 'box.stl');
    const r = await exportModelTool({
      code: 'return box(10, 10, 10);',
      output_path: out,
      format: 'stl',
    });
    expect(r.ok).toBe(true);
    expect(r.format).toBe('stl');
    expect(realpathSync(r.output_path!)).toBe(realpathSync(out));
    expect(statSync(out).size).toBeGreaterThan(84);
  }, 60000);

  it('writes STEP with format: "step"', async () => {
    const out = join(tmpDir, 'box.step');
    const r = await exportModelTool({
      code: 'return box(10, 10, 10);',
      output_path: out,
      format: 'step',
    });
    expect(r.ok).toBe(true);
    expect(r.format).toBe('step');
    expect(statSync(out).size).toBeGreaterThan(0);
  }, 60000);

  it('writes DXF with format: "dxf" for a flat-pattern sheet-metal Shape', async () => {
    const out = join(tmpDir, 'plate.dxf');
    const r = await exportModelTool({
      code: `
        const s = path().moveTo(0, 0).lineTo(50, 0).lineTo(50, 25).lineTo(0, 25).close();
        return sheetMetal(s, { thickness: 1.0, kFactor: 0.4 });
      `,
      output_path: out,
      format: 'dxf',
    });
    expect(r.ok).toBe(true);
    expect(r.format).toBe('dxf');
    expect(statSync(out).size).toBeGreaterThan(0);
  }, 60000);

  it('writes a combined sheet plus parts/<part>.dxf for a multi-part dxf export', async () => {
    const out = join(tmpDir, 'panels.dxf');
    const r = await exportModelTool({
      code: `
        const cab = assembly('cabinet');
        cab.part('side', box(18, 300, 500));
        cab.part('shelf', box(464, 300, 18), { at: [18, 0, 200] });
        return cab.model();
      `,
      output_path: out,
      format: 'dxf',
    });
    expect(r.ok).toBe(true);
    expect(r.part_files).toEqual([join(tmpDir, 'parts', 'side.dxf'), join(tmpDir, 'parts', 'shelf.dxf')]);
    expect(r.mesh_files).toBeUndefined();
    expect(readFileSync(out, 'utf8')).toContain('\nshelf\n');
    for (const f of r.part_files!) expect(readFileSync(f, 'utf8')).toContain('LWPOLYLINE');
  }, 60000);

  it('writes 3MF with format: "3mf"', async () => {
    const out = join(tmpDir, 'box.3mf');
    const r = await exportModelTool({
      code: 'return box(10, 10, 10);',
      output_path: out,
      format: '3mf',
    });
    expect(r.ok).toBe(true);
    expect(r.format).toBe('3mf');
    expect(statSync(out).size).toBeGreaterThan(0);
  }, 60000);

  it('writes metre-scaled GLB through export_model and keeps the part scene tree', async () => {
    const out = join(tmpDir, 'assembly.glb');
    const r = await exportModelTool({
      code: NAMED_GLB_ASSEMBLY,
      output_path: out,
      format: 'glb',
    });
    expect(r.ok).toBe(true);
    expect(r.format).toBe('glb');
    expect(statSync(out).size).toBeGreaterThan(0);

    const doc = await new NodeIO().readBinary(new Uint8Array(readFileSync(out)));
    const root = doc.getRoot().listScenes()[0]!.listChildren()[0]!;
    const extras = doc.getRoot().getAsset().extras!.kernelcad as { units: string };
    expect(extras.units).toBe('m');
    expect(root.getScale()).toEqual([0.001, 0.001, 0.001]);
    expect(root.listChildren().map((node) => node.getName())).toEqual(
      expect.arrayContaining(['red-plate', 'blue-cube']),
    );
    expect(doc.getRoot().listMaterials().map((material) => material.getName())).toEqual(
      expect.arrayContaining(['anodized aluminium', 'blue polymer']),
    );
    (await sortedGlbWorldExtents(out)).forEach((dimension, index) => {
      expect(dimension).toBeCloseTo([0.01, 0.03, 0.05][index]!, 6);
    });
  }, 60000);

  it('keeps explicit millimetre coordinates through the MCP file-writing path', async () => {
    const out = join(tmpDir, 'assembly-mm.glb');
    const r = await exportModelTool({
      code: NAMED_GLB_ASSEMBLY,
      output_path: out,
      format: 'glb',
      options: { format: 'glb', units: 'mm' },
    });
    expect(r.ok).toBe(true);

    const doc = await new NodeIO().readBinary(new Uint8Array(readFileSync(out)));
    const root = doc.getRoot().listScenes()[0]!.listChildren()[0]!;
    const extras = doc.getRoot().getAsset().extras!.kernelcad as { units: string };
    expect(extras.units).toBe('mm');
    expect(root.getScale()).toEqual([1, 1, 1]);
    (await sortedGlbWorldExtents(out)).forEach((dimension, index) => {
      expect(dimension).toBeCloseTo([10, 30, 50][index]!, 4);
    });
  }, 60000);

  it('writes the #1299 single-shape fixture as a metre-scaled GLB by default', async () => {
    const out = join(tmpDir, 'box1299.glb');
    const r = await exportModelTool({
      code: 'return box(55, 10, 30);',
      output_path: out,
      format: 'glb',
    });
    expect(r.ok).toBe(true);

    const doc = await new NodeIO().readBinary(new Uint8Array(readFileSync(out)));
    const extras = doc.getRoot().getAsset().extras!.kernelcad as { units: string };
    expect(extras.units).toBe('m');
    (await sortedGlbWorldExtents(out)).forEach((dimension, index) => {
      expect(dimension).toBeCloseTo([0.01, 0.03, 0.055][index]!, 6);
    });
  }, 60000);

  it('#1986: exports a revolute mate with authored limitsDeg as a rigged GLB', async () => {
    const out = join(tmpDir, 'pivot1986.glb');
    const r = await exportModelTool({
      code: `const a = assembly("t");
a.part("base", box(40, 40, 4, true)).connector("hub", { type: "axis", origin: { kind: "vec3", value: [0, 0, 2] }, axis: [0, 0, 1] });
a.part("arm", box(30, 8, 4, true)).connector("hub", { type: "axis", origin: { kind: "vec3", value: [0, 0, -2] }, axis: [0, 0, 1] });
a.mate("pivot", "base.hub", "arm.hub", "revolute", { limitsDeg: [-90, 90], pose: 0 });
return a.solvedModel({ pivot: 0 });`,
      output_path: out,
      format: 'glb',
    });
    expect(r.error).toBeUndefined();
    expect(r.ok).toBe(true);

    const doc = await new NodeIO().readBinary(new Uint8Array(readFileSync(out)));
    const extras = doc.getRoot().getAsset().extras!.kernelcad as { rig?: Record<string, { range: number[] }> };
    expect(extras.rig?.pivot?.range).toEqual([-90, 90]);
  }, 60000);

  it('rejects URDF / SRDF / SDF-Gazebo / USD with export.no-shape when the script returns a single Shape', async () => {
    // Slice B-rest fills the URDF / SRDF / SDF format slots; a script that
    // returns a raw `box(...)` (no assembly captured) now trips export.no-shape
    // because all three formats consume an Assembly, not a Shape.
    for (const format of ['urdf', 'srdf', 'sdf-gazebo', 'usd-isaac'] as const) {
      const out = join(tmpDir, `x.${format}`);
      const r = await exportModelTool({
        code: 'return box(10, 10, 10);',
        output_path: out,
        format,
      });
      expect(r.ok).toBe(false);
      expect(
        r.diagnostics?.find(d => d.code === 'export.no-shape'),
      ).toBeDefined();
      // No file should be written when the runtime rejects the format.
      expect(existsSync(out)).toBe(false);
    }
  }, 60000);

  it('writes a usd-isaac stage plus one .usda mesh layer per link, with declared drives', async () => {
    const out = join(tmpDir, 'robot', 'arm.usda');
    const r = await exportModelTool({
      code: `
        const arm = assembly('usd-arm');
        const base = arm.part('base', box(40, 40, 20, true).translate(0, 0, 10), { material: 'steel' });
        const link = arm.part('link', box(20, 20, 80, true).translate(0, 0, 40), { material: 'aluminum' });
        base.connector('hub', { type: 'axis', origin: { kind: 'vec3', value: [0, 0, 20] }, axis: [0, 0, 1] });
        link.connector('hub', { type: 'axis', origin: { kind: 'vec3', value: [0, 0, 0] }, axis: [0, 0, 1] });
        arm.mate('yaw', 'base.hub', 'link.hub', 'revolute', { limitsDeg: [-120, 120] });
        return arm.model();
      `,
      output_path: out,
      format: 'usd-isaac',
      options: { format: 'usd-isaac', drives: { yaw: { stiffness: 400, damping: 20 } } },
    });
    expect(r.diagnostics?.filter((d) => d.severity === 'error')).toEqual([]);
    expect(r.ok).toBe(true);
    expect(r.format).toBe('usd-isaac');
    const stage = readFileSync(out, 'utf8');
    expect(stage.startsWith('#usda 1.0')).toBe(true);
    expect(stage).toContain('uniform token physics:axis = "Z"');
    expect(stage).toContain('float drive:angular:physics:stiffness = 400.000000');
    expect(r.mesh_files?.map((f) => f.slice(tmpDir.length)).sort()).toEqual([
      join('/robot', 'meshes', 'base.usda'),
      join('/robot', 'meshes', 'link.usda'),
    ]);
    for (const mesh of r.mesh_files ?? []) {
      const layer = readFileSync(mesh, 'utf8');
      expect(layer.startsWith('#usda 1.0')).toBe(true);
      expect(layer).toMatch(/def Mesh "\w+"/);
      expect(stage).toContain(`@./meshes/${mesh.split('/').pop()}@`);
    }
  }, 120000);

  it('returns ok: false when output_path is missing', async () => {
    // @ts-expect-error testing runtime guard
    const r = await exportModelTool({ code: 'return box(10, 10, 10);', format: 'stl' });
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/output_path/);
  });

  it('returns ok: false when format is missing', async () => {
    // @ts-expect-error testing runtime guard
    const r = await exportModelTool({ code: 'return box(10, 10, 10);', output_path: join(tmpDir, 'x.stl') });
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/format/);
  });

  it('STL write produces a 684-byte binary file with 12 triangles for a unit cube', async () => {
    // Canonical STL receipt structure — kept after the `export_stl` shim was
    // deleted in C2 to preserve byte-level coverage on the format-dispatched
    // path.
    const out = join(tmpDir, 'cube.stl');
    const r = await exportModelTool({
      code: 'return box(10, 10, 10);',
      output_path: out,
      format: 'stl',
    });
    expect(r.ok).toBe(true);
    expect(r.format).toBe('stl');
    const buf = readFileSync(out);
    // 80-byte header + 4-byte uint32 triangle count + 50 bytes per triangle.
    // A box has 12 triangles → 80 + 4 + 12 × 50 = 684 bytes.
    expect(buf.length).toBe(684);
    expect(buf.readUInt32LE(80)).toBe(12);
    // Header must NOT start with "solid" (binary STL convention).
    expect(buf.subarray(0, 5).toString('ascii')).not.toBe('solid');
    // kernelCAD forensic stamp in the 80-byte header.
    expect(buf.subarray(0, 10).toString('ascii')).toBe('kernelCAD ');
    expect(buf.subarray(0, 80).toString('ascii')).toContain('(https://kernelcad.com)');
  }, 60000);
});
