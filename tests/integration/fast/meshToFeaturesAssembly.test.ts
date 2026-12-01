// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
// mesh_to_features({ assembly: true }): a multi-object OBJ / STEP becomes one
// assembly script. Fixtures are built in the test: each part is a kernelCAD
// script exported to STL and written as one `o <name>` object of an OBJ, the
// way a Blender OBJ export lays out a scene.
import { describe, expect, it, vi } from 'vitest';
vi.setConfig({ hookTimeout: 60_000, testTimeout: 600_000 });
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { initOcct } from '../../../src/kernel/backends/occt/occtBackend';
import { OcctBackend } from '../../../src/kernel/backends/occt/occtBackend';
import { runAndExport } from '../../../src/agent/script-runtime/export';
import { runScript } from '../../../src/composition/runScript';
import { lowerScriptScene } from '../../../src/agent/script-runtime/checkInterference';
import { parseStl, type TriangleSoup } from '../../../src/agent/reconstruct/meshIO';
import { blobSoup } from '../../unit/reconstruct/testMeshes';

const init = initOcct();

// A 60 x 40 x 20 block with a Ø8 bore along Z at (15, 10) and a Ø6 bore along X at y 20, z 10.
const PLATE = `return box(60, 40, 20)
  .subtract(cylinder(80, 3).rotate([0, 1, 0], 90).translate(-10, 20, 10))
  .subtract(cylinder(30, 4).translate(15, 10, -5));`;
const pin = (radius: number) => `return cylinder(30, ${radius}).translate(15, 10, -5);`;

async function scriptSoup(code: string): Promise<TriangleSoup> {
  await init;
  const ex = await runAndExport({ code, fileName: 'fixture.kcad.ts', format: 'stl' });
  expect(ex.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  return parseStl(ex.bytes);
}

/** One OBJ with an `o <name>` block per part; vertex indices are global, as Blender writes them. */
function objText(parts: Array<[string, TriangleSoup]>): string {
  const lines: string[] = [];
  let base = 0;
  for (const [name, soup] of parts) {
    lines.push(`o ${name}`);
    const n = soup.positions.length / 3;
    for (let i = 0; i < n; i++) lines.push(`v ${soup.positions[i * 3]} ${soup.positions[i * 3 + 1]} ${soup.positions[i * 3 + 2]}`);
    for (let t = 0; t < n / 3; t++) lines.push(`f ${base + t * 3 + 1} ${base + t * 3 + 2} ${base + t * 3 + 3}`);
    base += n;
  }
  return lines.join('\n') + '\n';
}

const b64 = (s: string | Uint8Array) => Buffer.from(s).toString('base64');

function translated(soup: TriangleSoup, d: [number, number, number]): TriangleSoup {
  const p = Float64Array.from(soup.positions);
  for (let i = 0; i < p.length; i++) p[i] += d[i % 3];
  return { ...soup, positions: p };
}

type Rel = { kind: string; a: string; b: string; radialClearanceMm?: number; interference?: boolean; overlapVolumeMm3?: number; minDistanceMm?: number; surfaceA?: string; diameterAMm?: number; diameterBMm?: number };
type Result = {
  ok: boolean;
  mode?: string;
  error?: string;
  errorCode?: string;
  script?: string;
  fidelity?: { verdict: string; volumeIoU: number; maxDeviationMm: number; parametricParts: number; meshFallbackParts: number };
  parts?: Array<{ name: string; status: string; reason?: string; fidelity?: { verdict: string; meshVolumeMm3: number; volumeIoU: number }; features?: { holes: Array<{ axis: string; diameterMm: number }> } }>;
  relationships?: Rel[];
  fits?: Array<{ name: string; holePart: string; holeParam: string; roundPart: string; roundParam: string; value: number }>;
  ledger?: { facts: Array<{ id: string; kind: string }> };
  diagnostics?: Array<{ code: string; message: string }>;
  written?: { script: string; ledger: string; parts: string[] };
};

async function call(args: Record<string, unknown>): Promise<Result> {
  const { callMcpTool } = await import('../../../src/agent/mcp/toolRegistry');
  return (await callMcpTool('mesh_to_features', args)) as Result;
}

/** Evaluate an assembly script and return each part's solid volume. */
async function partVolumes(code: string, scriptDir?: string): Promise<Record<string, number>> {
  const run = await runScript({ code, fileName: 'assembly.kcad.ts', ...(scriptDir ? { scriptDir } : {}) });
  const { scene, diagnostics } = await lowerScriptScene(run);
  expect(diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  expect(scene).toBeDefined();
  return Object.fromEntries(scene!.parts.map((p) => [p.name, (p.shape as OcctBackend).volume()]));
}

const coaxialOf = (r: Result) => r.relationships!.find((x) => x.kind === 'coaxial' && x.radialClearanceMm !== undefined);
const clearanceOf = (r: Result) => r.relationships!.find((x) => x.kind === 'clearance');

describe('mesh_to_features assembly mode', () => {
  it('rebuilds a drilled block and a pin with 0.1 mm clearance as two parametric parts, and a hole-diameter edit moves the pin', async () => {
    const obj = objText([['Plate', await scriptSoup(PLATE)], ['Pin', await scriptSoup(pin(3.9))]]);
    const r = await call({ data: b64(obj), format: 'obj', assembly: true });
    expect(r.ok, r.error).toBe(true);
    expect(r.mode).toBe('assembly');
    expect(r.parts!.map((p) => [p.name, p.status])).toEqual([['plate', 'parametric'], ['pin', 'parametric']]);
    expect(r.fidelity!.verdict).toBe('faithful');
    const holes = r.parts![0].features!.holes;
    expect(holes.map((h) => h.axis).sort()).toEqual(['X', 'Z']);

    const coax = coaxialOf(r)!;
    expect(coax).toBeDefined();
    expect(coax.radialClearanceMm!).toBeCloseTo(0.1, 2);
    const clear = clearanceOf(r)!;
    expect(clear.interference).toBe(false);
    expect(clear.minDistanceMm!).toBeCloseTo(0.1, 2);

    // Params are prefixed by part name; the fit links the pin radius to the hole diameter.
    expect(r.script).toMatch(/param\('plate_hole1Diameter', 8,/);
    expect(r.fits).toEqual([expect.objectContaining({ name: 'fit1Clearance', holePart: 'plate', holeParam: 'hole1Diameter', roundPart: 'pin', roundParam: 'radius' })]);
    expect(r.fits![0].value).toBeCloseTo(0.1, 6);
    expect(r.script).not.toMatch(/param\('pin_radius'/);
    expect(r.ledger!.facts.some((f) => f.kind === 'measured' && f.id.endsWith('.coaxial'))).toBe(true);
    expect(r.ledger!.facts.find((f) => f.id === 'plate_hole1Diameter')).toBeDefined();

    // (d) set_param on the namespaced hole diameter, re-evaluate: the block loses material and the pin grows with it.
    const before = await partVolumes(r.script!);
    const { callMcpTool } = await import('../../../src/agent/mcp/toolRegistry');
    const edited = (await callMcpTool('set_param', { code: r.script!, param_name: 'plate_hole1Diameter', new_value: 9 })) as { new_code?: string; ok?: boolean; error?: string };
    expect(edited.new_code, edited.error).toBeDefined();
    const after = await partVolumes(edited.new_code!);
    expect(after.plate).toBeLessThan(before.plate - 50);
    // Pin radius 3.9 -> 4.4 over 30 mm: π (4.4² - 3.9²) 30 ≈ 391 mm³.
    expect(after.pin - before.pin).toBeCloseTo(Math.PI * (4.4 ** 2 - 3.9 ** 2) * 30, -1);
  });

  it('NEGATIVE CONTROL: a pin larger than its hole reports interference with overlap volume and a negative coaxial clearance', async () => {
    const obj = objText([['Plate', await scriptSoup(PLATE)], ['Pin', await scriptSoup(pin(4.2))]]);
    const r = await call({ data: b64(obj), format: 'obj', assembly: true });
    expect(r.ok, r.error).toBe(true);
    const coax = coaxialOf(r)!;
    expect(coax.radialClearanceMm!).toBeCloseTo(-0.2, 2);
    const clear = clearanceOf(r)!;
    expect(clear.interference).toBe(true);
    expect(clear.overlapVolumeMm3!).toBeGreaterThan(0);
    expect(r.fits).toEqual([]);
  });

  it('emits an organic part as a lib.fromSTL mesh fallback with reconstruct.assembly.part-unsupported, keeping the other parts parametric', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'kcad-asm-test-'));
    try {
      const obj = objText([
        ['Plate', await scriptSoup(PLATE)],
        ['Pin', await scriptSoup(pin(3.9))],
        ['Grip', translated(blobSoup(24, 12), [120, 20, 10])],
      ]);
      const out = join(dir, 'grip.kcad.ts');
      const r = await call({ data: b64(obj), format: 'obj', assembly: true, out });
      expect(r.ok, r.error).toBe(true);
      expect(r.parts!.map((p) => [p.name, p.status])).toEqual([['plate', 'parametric'], ['pin', 'parametric'], ['grip', 'mesh-fallback']]);
      expect(r.fidelity!.verdict).toBe('partial');
      expect(r.fidelity!.meshFallbackParts).toBe(1);
      const diag = r.diagnostics!.find((d) => d.code === 'reconstruct.assembly.part-unsupported');
      expect(diag?.message).toMatch(/'grip'/);
      expect(r.script).toMatch(/asm\.part\('grip', await lib\.fromSTL\('\.\/grip\.parts\/grip\.stl'\)\)/);
      expect(r.written!.parts).toEqual([join(dir, 'grip.parts', 'grip.stl')]);
      expect(existsSync(r.written!.parts[0])).toBe(true);
      // The written script evaluates next to its mesh-fallback file.
      const volumes = await partVolumes(await readFile(out, 'utf8'), dir);
      expect(Object.keys(volumes).sort()).toEqual(['grip', 'pin', 'plate']);
      expect(volumes.grip).toBeGreaterThan(1000);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('round-trips through STEP: the evaluated assembly exported to STEP comes back with the same parts and volumes', async () => {
    const code = `const asm = assembly('fit');
asm.part('plate', (() => { ${PLATE} })());
asm.part('pin', (() => { ${pin(3.9)} })());
return asm.model();`;
    await init;
    const step = await runAndExport({ code, fileName: 'fit.kcad.ts', format: 'step' });
    expect(step.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    const expected = await partVolumes(code);
    const r = await call({ data: b64(step.bytes), format: 'step', assembly: true, maxPasses: 2 });
    expect(r.ok, r.error).toBe(true);
    expect(r.parts).toHaveLength(2);
    const got = r.parts!.map((p) => p.fidelity!.meshVolumeMm3).sort((a, b) => a - b);
    const want = Object.values(expected).sort((a, b) => a - b);
    got.forEach((v, i) => expect(Math.abs(v - want[i]) / want[i]).toBeLessThan(0.005));
    expect(r.parts!.every((p) => p.status === 'parametric')).toBe(true);
  });

  it('refuses a single-object input in assembly mode with reconstruct.assembly.single-object', async () => {
    const obj = objText([['Pin', await scriptSoup(pin(3.9))]]);
    const r = await call({ data: b64(obj), format: 'obj', assembly: true });
    expect(r.ok).toBe(false);
    expect(r.errorCode).toBe('reconstruct.assembly.single-object');
    expect(r.diagnostics![0].code).toBe('reconstruct.assembly.single-object');
  });
});
