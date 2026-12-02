// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
// mesh_to_features({ assembly: true }): a multi-object OBJ / STEP becomes one
// assembly script. Fixtures are built in the test: each part is a kernelCAD
// script exported to STL and written as one `o <name>` object of an OBJ, the
// way a Blender OBJ export lays out a scene.
import { describe, expect, it, vi } from 'vitest';
vi.setConfig({ hookTimeout: 60_000, testTimeout: 600_000 });
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strToU8, unzipSync, zipSync } from 'fflate';
import { getOC } from 'replicad';
import { isValidShape } from '../../../src/kernel/backends/occt/booleanRecovery';
import { initOcct } from '../../../src/kernel/backends/occt/occtBackend';
import { OcctBackend } from '../../../src/kernel/backends/occt/occtBackend';
import { OBJ_ZIP_ENTRY } from '../../../src/kernel/export/meshFormats';
import { runAndExport } from '../../../src/agent/script-runtime/export';
import { lowerScriptRun } from '../../../src/agent/script-runtime/lowerScriptRun';
import { resolveRootId } from '../../../src/composition/buildModel';
import { runScript } from '../../../src/composition/runScript';
import { lowerScriptScene } from '../../../src/agent/script-runtime/checkInterference';
import { parse3mf, parseStl, type TriangleSoup } from '../../../src/agent/reconstruct/meshIO';
import { blobSoup, boxSoup } from '../../unit/reconstruct/testMeshes';
import { detectInterferences } from '../../../src/modeling/runtime/detectInterferences';
import { detectCylindricalHoles } from '../../../src/kernel/backends/occt/holeDetection';
import { MAX_ASSEMBLY_OBJECTS, meshToFeaturesAssembly } from '../../../src/agent/mcp/tools/meshToFeaturesAssembly';
import { occtReconstructionEvaluator } from '../../../src/agent/mcp/tools/meshToFeatures';
import { soupToBinaryStl } from '../../../src/agent/reconstruct/meshObjects';
import { exportNamed3mfFixture, placedGuideTriangleBudget, withAlternate3mfPayload, withMixedAttributeQuotes, withPlacedGuideBuild, withProductionBuild } from '../../../docs/demos/mesh-assembly-reconstruct/3mf-names-fixture.mts';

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

/** A 3MF with one object and build item per part. */
function threeMfBytes(parts: Array<[string, TriangleSoup]>): Uint8Array {
  const objects = parts.map(([name, soup], i) => {
    const n = soup.positions.length / 3;
    const verts = Array.from({ length: n }, (_, k) => `<vertex x="${soup.positions[k * 3]}" y="${soup.positions[k * 3 + 1]}" z="${soup.positions[k * 3 + 2]}"/>`).join('');
    const tris = Array.from({ length: n / 3 }, (_, t) => `<triangle v1="${t * 3}" v2="${t * 3 + 1}" v3="${t * 3 + 2}"/>`).join('');
    return `<object id="${i + 1}" name="${name}" type="model"><mesh><vertices>${verts}</vertices><triangles>${tris}</triangles></mesh></object>`;
  });
  const items = parts.map((_, i) => `<item objectid="${i + 1}"/>`).join('');
  const model = `<?xml version="1.0"?><model unit="millimeter" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><resources>${objects.join('')}</resources><build>${items}</build></model>`;
  return zipSync({ '3D/3dmodel.model': strToU8(model) });
}

type Rel = { kind: string; a: string; b: string; radialClearanceMm?: number; interference?: boolean; overlapVolumeMm3?: number; minDistanceMm?: number; surfaceA?: string; diameterAMm?: number; diameterBMm?: number };
type Result = {
  ok: boolean;
  mode?: string;
  error?: string;
  errorCode?: string;
  script?: string;
  fidelity?: { verdict: string; volumeIoU: number; maxDeviationMm: number; rmsMm: number; parametricParts: number; meshFallbackParts: number; measuredParts: number };
  parts?: Array<{ name: string; sourceName: string; status: string; reason?: string; fidelity?: { verdict: string; meshVolumeMm3: number; reconstructedVolumeMm3: number; volumeIoU: number }; features?: { holes: Array<{ axis: string; diameterMm: number }> } }>;
  relationships?: Rel[];
  fits?: Array<{ name: string; kind?: string; holePart: string; holeParam: string; roundPart: string; roundParam: string; value: number }>;
  ledger?: { facts: Array<{ id: string; kind: string }> };
  diagnostics?: Array<{ code: string; message: string; severity?: string }>;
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
  it('rebuilds named Production 3MF build items in world coordinates', async () => {
    const bytes = withProductionBuild(await exportNamed3mfFixture());
    const rebuilt = await call({ data: b64(bytes), format: '3mf', assembly: true });
    expect(rebuilt.ok, rebuilt.error).toBe(true);
    expect(rebuilt.fidelity).toMatchObject({ verdict: 'faithful', parametricParts: 2 });
    expect(rebuilt.parts!.map(({ name, sourceName }) => [name, sourceName])).toEqual([
      ['guide_Seat', 'Guide & Seat'], ['pin_s_Tip_6_mm', "Pin's Tip <6 mm>"],
    ]);
    const run = await runScript({ code: rebuilt.script!, fileName: 'reconstructed.kcad.ts' });
    const { scene, diagnostics } = await lowerScriptScene(run);
    expect(diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    const round = (value: number) => Number(value.toFixed(3));
    const bounds = Object.fromEntries(scene!.parts.map((part) => {
      const body = (part.shape as OcctBackend).located(part.worldTransform);
      try {
        expect(isValidShape(getOC(), body.getReplicadShape().wrapped)).toBe(true);
        const { min, max } = body.boundingBox();
        return [part.name, [min.map(round), max.map(round)]];
      } finally {
        body.dispose();
      }
    }));
    expect(bounds).toEqual({
      guide_Seat: [[44, 30, 10], [80, 70, 40]],
      pin_s_Tip_6_mm: [[10, 27.1, 22.1], [26, 32.9, 27.9]],
    });
  });

  it('rebuilds the 3MF StartPart even when another build is stored at the canonical path first', async () => {
    const bytes = withAlternate3mfPayload(await exportNamed3mfFixture());
    const rebuilt = await call({ data: b64(bytes), format: '3mf', assembly: true });
    expect(rebuilt.ok, rebuilt.error).toBe(true);
    expect(rebuilt.fidelity?.verdict).toBe('faithful');
    expect(rebuilt.parts!.map(({ sourceName, status }) => [sourceName, status])).toEqual([
      ['Guide & Seat', 'parametric'],
      ["Pin's Tip <6 mm>", 'parametric'],
    ]);
    const volumes = await partVolumes(rebuilt.script!);
    expect(volumes.guide_Seat).toBeCloseTo(40 * 36 * 30 - Math.PI * 3 ** 2 * 10, 2);
  });

  it('reads the same primary mesh in the single-part 3MF path', async () => {
    const original = await exportNamed3mfFixture();
    const selected = parse3mf(withAlternate3mfPayload(original));
    expect(selected.unit).toBe('centimeter');
    expect(selected.positions).toEqual(parse3mf(original).positions);
  });

  it('rebuilds the placed 3MF guide when an unused pin exceeds the triangle budget', async () => {
    const source = await exportNamed3mfFixture({ finePin: true });
    const options = { format: '3mf', max_triangles: placedGuideTriangleBudget };
    const rebuilt = await call({ ...options, data: b64(withPlacedGuideBuild(source)) });
    expect(rebuilt.ok, rebuilt.error).toBe(true);
    const run = await runScript({ code: rebuilt.script!, fileName: 'guide.kcad.ts' });
    const { shapes, diagnostics } = await lowerScriptRun(run);
    expect(diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    const body = shapes.get(resolveRootId(run.returnValue, undefined)!);
    expect(body).toBeInstanceOf(OcctBackend);
    const bounds = (body as OcctBackend).boundingBox();
    const round = (value: number) => Number(value.toFixed(3));
    expect(bounds.min.map(round)).toEqual([44, 30, 10]);
    expect(bounds.max.map(round)).toEqual([80, 70, 40]);
    expect(rebuilt.fidelity?.verdict).toBe('faithful');
    const [bore] = detectCylindricalHoles(body as OcctBackend);
    expect([bore.kind, round(bore.diameterMm), round(bore.depthMm)]).toEqual(['blind', 6, 10]);
    expect(bore.axisOrigin.map(round)).toEqual([70, 70, 25]);
    const bothPlaced = await call({ ...options, data: b64(source) });
    expect(bothPlaced.ok).toBe(false);
    expect(bothPlaced.error).toContain(`object 2 exceeds the ${placedGuideTriangleBudget} triangle import budget`);
  });

  it('preserves labels and dimensions when a centimetre 3MF mixes attribute quotes', async () => {
    const bytes = withMixedAttributeQuotes(await exportNamed3mfFixture());
    const rebuilt = await call({ data: b64(bytes), format: '3mf', assembly: true });
    expect(rebuilt.ok, rebuilt.error).toBe(true);
    expect(rebuilt.parts!.map(({ sourceName, name, status }) => [sourceName, name, status])).toEqual([
      ["Guide & Seat > id='999'", 'guide_Seat_id_999', 'parametric'],
      ["Pin's Tip <6 mm>", 'pin_s_Tip_6_mm', 'parametric'],
    ]);

    const run = await runScript({ code: rebuilt.script!, fileName: 'assembly.kcad.ts' });
    const { scene, diagnostics } = await lowerScriptScene(run);
    expect(diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    const guide = scene!.parts.find((part) => part.name === 'guide_Seat_id_999')!;
    const { min, max } = (guide.shape as OcctBackend).boundingBox();
    expect(max.map((value, axis) => Math.round((value - min[axis]) * 1000) / 1000)).toEqual([40, 36, 30]);
  });

  it('round-trips 3MF object labels and emits an editable part ID from each decoded label', async () => {
    const bytes = await exportNamed3mfFixture();
    const rebuilt = await call({ data: b64(bytes), format: '3mf', assembly: true });
    expect(rebuilt.ok, rebuilt.error).toBe(true);
    expect(rebuilt.fidelity?.verdict).toBe('faithful');
    expect(rebuilt.parts!.map(({ name, sourceName }) => [name, sourceName])).toEqual([
      ['guide_Seat', 'Guide & Seat'],
      ['pin_s_Tip_6_mm', "Pin's Tip <6 mm>"],
    ]);
    const volumes = await partVolumes(rebuilt.script!);
    expect(volumes.guide_Seat).toBeCloseTo(40 * 36 * 30 - Math.PI * 3 ** 2 * 10, 2);
    expect(volumes.pin_s_Tip_6_mm).toBeCloseTo(Math.PI * 2.9 ** 2 * 16, 2);
  });

  it('keeps a blind bore seated against its pin when the entry face moves (#1887)', async () => {
    await init;
    const fileName = 'blind-bore-fixture.kcad.ts';
    const code = await readFile(join(__dirname, '../../../docs/demos/mesh-assembly-reconstruct', fileName), 'utf8');
    const exported = await runAndExport({ code, fileName, format: 'obj' });
    expect(exported.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    const obj = unzipSync(exported.bytes)[OBJ_ZIP_ENTRY];
    const rebuilt = await call({ data: b64(obj), format: 'obj', assembly: true });
    expect(rebuilt.ok, rebuilt.error).toBe(true);
    expect(rebuilt.fidelity?.verdict).toBe('faithful');
    expect(rebuilt.parts!.map((p) => [p.name, p.status])).toEqual([['block', 'parametric'], ['pin', 'parametric']]);

    const { callMcpTool } = await import('../../../src/agent/mcp/toolRegistry');
    const edited = (await callMcpTool('set_param', {
      code: rebuilt.script!, param_name: 'block_length', new_value: 45,
    })) as { new_code?: string; error?: string };
    expect(edited.new_code, edited.error).toBeDefined();
    for (const [script, mouthX] of [[rebuilt.script!, 40], [edited.new_code!, 45]] as const) {
      const { scene, diagnostics } = await lowerScriptScene(await runScript({ code: script, fileName }));
      expect(diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
      expect(detectInterferences(scene!, 0.01, new Set(), []).pairs).toEqual([]);
      const block = scene!.parts.find((part) => part.name === 'block')!;
      const [bore] = detectCylindricalHoles((block.shape as OcctBackend).located(block.worldTransform));
      expect(bore.kind).toBe('blind');
      expect(bore.axisOrigin[0]).toBeCloseTo(mouthX, 2);
      expect(bore.axisOrigin[0] + bore.axisDirection[0] * bore.depthMm).toBeCloseTo(30, 2);
    }
  });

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
    expect(r.script).toMatch(/param\("plate_hole1Diameter", 8,/);
    expect(r.fits).toEqual([expect.objectContaining({ name: 'fit1Clearance', holePart: 'plate', holeParam: 'hole1Diameter', roundPart: 'pin', roundParam: 'radius' })]);
    expect(r.fits![0].value).toBeCloseTo(0.1, 6);
    expect(r.script).not.toMatch(/param\("pin_radius"/);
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

  it('rebuilds a side-drilled L-bracket and a plate with bored standoffs as parametric holes and base + boss extrudes (#994)', async () => {
    // L-bracket: 5 mm base + 5 mm upright with a Ø12 pilot bore and 2 Ø3 holes drilled through the upright.
    const bracket = `return box(40, 30, 5)
  .union(box(40, 5, 30))
  .subtract(cylinder(20, 6).rotate([1, 0, 0], -90).translate(20, -5, 18))
  .subtract(cylinder(20, 1.5).rotate([1, 0, 0], -90).translate(8, -5, 18))
  .subtract(cylinder(20, 1.5).rotate([1, 0, 0], -90).translate(32, -5, 18));`;
    // Plate: 3 mm base with four Ø6 x 5 mm standoffs, each bored Ø2.5 through.
    const posts = [[6, 6], [44, 6], [6, 34], [44, 34]];
    const plate = `return box(50, 40, 3)${posts.map(([x, y]) => `\n  .union(cylinder(5, 3).translate(${x}, ${y}, 3))`).join('')}${posts.map(([x, y]) => `\n  .subtract(cylinder(12, 1.25).translate(${x}, ${y}, -2))`).join('')};`;
    const obj = objText([['Bracket', await scriptSoup(bracket)], ['Board', translated(await scriptSoup(plate), [80, 0, 0])]]);
    const r = await call({ data: b64(obj), format: 'obj', assembly: true });
    expect(r.ok, r.error).toBe(true);
    expect(r.parts!.map((p) => [p.name, p.status, p.reason])).toEqual([['bracket', 'parametric', undefined], ['board', 'parametric', undefined]]);
    expect(r.fidelity!.verdict).toBe('faithful');
    expect(r.script).not.toMatch(/base64/);
    // Side-drilled bores become side-face holes, not boolean cuts (Param `.subtract(n)` arithmetic is fine).
    expect(r.script).toMatch(/\.hole\(\{ byNormal: 'X' \}/);
    expect(r.script).not.toMatch(/\.subtract\((cylinder|box|prism|[a-z]\w*Shape)\(/);
  });

  it('rebuilds a plate with bosses of different radius and height as one param set per boss, editable independently (#996)', async () => {
    // 50 x 30 x 4 base; bosses (x, y, r, h, bore r): two equal ones share params, a taller wider one gets its own.
    const bosses = [[8, 8, 3, 6, 1.25], [42, 8, 3, 6, 1.25], [25, 22, 4.5, 10, 2]];
    const plate = `return box(50, 30, 4)${bosses.map(([x, y, r, h]) => `\n  .union(cylinder(${h}, ${r}).translate(${x}, ${y}, 4))`).join('')}${bosses.map(([x, y, , , b]) => `\n  .subtract(cylinder(30, ${b}).translate(${x}, ${y}, -5))`).join('')};`;
    const obj = objText([['Plate', await scriptSoup(plate)], ['Pin', translated(await scriptSoup(pin(3)), [80, 0, 0])]]);
    const r = await call({ data: b64(obj), format: 'obj', assembly: true });
    expect(r.ok, r.error).toBe(true);
    expect(r.parts!.map((p) => [p.name, p.status, p.reason])).toEqual([['plate', 'parametric', undefined], ['pin', 'parametric', undefined]]);
    expect(r.fidelity!.verdict).toBe('faithful');
    expect(r.script).not.toMatch(/base64/);
    const names = [...r.script!.matchAll(/param\("plate_(boss\d+(?:Radius|Height))", ([\d.]+)/g)].map((m) => [m[1], Number(m[2])]);
    expect(names.sort()).toEqual([['boss1Height', 6], ['boss1Radius', 3], ['boss2Height', 10], ['boss2Radius', 4.5]]);
    const before = await partVolumes(r.script!);
    const { callMcpTool } = await import('../../../src/agent/mcp/toolRegistry');
    const edited = (await callMcpTool('set_param', { code: r.script!, param_name: 'plate_boss2Height', new_value: 14 })) as { new_code?: string; error?: string };
    expect(edited.new_code, edited.error).toBeDefined();
    const after = await partVolumes(edited.new_code!);
    // Only the Ø9 boss (bore Ø4) grows 4 mm: π (4.5² − 2²) 4 ≈ 204 mm³.
    expect(after.plate - before.plate).toBeCloseTo(Math.PI * (4.5 ** 2 - 2 ** 2) * 4, -1);
  });

  // 90 x 56 x 3 base, five bosses (x, y, r, h, bore r) in four profiles: a boss top that sits below a taller
  // neighbour must stay a cap level, with or without a bore through it (#1000).
  const FIVE = [[10, 10, 3.5, 7, 1.6], [80, 10, 3.5, 7, 1.6], [45, 28, 4.5, 11, 2], [10, 46, 5.5, 5, 2.5], [78, 44, 2.75, 14, 1.1]];
  it.each([
    ['every boss bored', FIVE],
    ['the middle boss solid', FIVE.map((b, i) => (i === 2 ? [...b.slice(0, 4), 0] : b))],
  ])('rebuilds a plate with five bosses in four profiles, %s, as one param set per profile (#1000)', async (_label, bosses) => {
    const plate = `return box(90, 56, 3)${bosses.map(([x, y, r, h]) => `\n  .union(cylinder(${h}, ${r}).translate(${x}, ${y}, 3))`).join('')}${bosses
      .filter(([, , , , b]) => b > 0)
      .map(([x, y, , , b]) => `\n  .subtract(cylinder(40, ${b}).translate(${x}, ${y}, -5))`)
      .join('')};`;
    const obj = objText([['Plate', await scriptSoup(plate)], ['Pin', translated(await scriptSoup(pin(3)), [150, 0, 0])]]);
    const r = await call({ data: b64(obj), format: 'obj', assembly: true });
    expect(r.ok, r.error).toBe(true);
    expect(r.parts!.map((p) => [p.name, p.status, p.reason])).toEqual([['plate', 'parametric', undefined], ['pin', 'parametric', undefined]]);
    expect(r.fidelity!.verdict).toBe('faithful');
    expect(r.script).not.toMatch(/base64/);
    const profiles = [...r.script!.matchAll(/param\("plate_boss\d+Radius", ([\d.]+)/g)].map((m) => Number(m[1])).sort((a, b) => a - b);
    expect(profiles).toEqual([2.75, 3.5, 4.5, 5.5]);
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
      expect(r.script).toMatch(/asm\.part\("grip", await lib\.fromSTL\("\.\/grip\.parts\/grip\.stl"\)\)/);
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

  it('without out, embeds each mesh-fallback part as a data: URI so the returned script evaluates on its own', async () => {
    const gripSoup = translated(blobSoup(24, 12), [120, 20, 10]);
    const obj = objText([
      ['Plate', await scriptSoup(PLATE)],
      ['Pin', await scriptSoup(pin(3.9))],
      ['Grip', gripSoup],
    ]);
    const r = await call({ data: b64(obj), format: 'obj', assembly: true });
    expect(r.ok, r.error).toBe(true);
    expect(r.parts!.map((p) => [p.name, p.status])).toEqual([['plate', 'parametric'], ['pin', 'parametric'], ['grip', 'mesh-fallback']]);
    expect(r.script).toMatch(/asm\.part\("grip", await lib\.fromSTL\("data:model\/stl;base64,[A-Za-z0-9+/=]+"\)\); \/\/ faceted mesh, not editable features/);
    expect(r.script).not.toMatch(/\.\/[^"]*\.parts\//);
    expect(r.written).toBeUndefined();
    // The embedded bytes are the part's own facets.
    const embedded = /data:model\/stl;base64,([A-Za-z0-9+/=]+)/.exec(r.script!)![1];
    expect(Buffer.from(embedded, 'base64')).toEqual(Buffer.from(soupToBinaryStl(gripSoup)));
    // The returned script evaluates with the normal runtime and no files beside it.
    const volumes = await partVolumes(r.script!);
    expect(Object.keys(volumes).sort()).toEqual(['grip', 'pin', 'plate']);
    expect(volumes.grip).toBeGreaterThan(1000);
    const codes = r.diagnostics!.map((d) => d.code);
    expect(codes).toContain('reconstruct.assembly.part-unsupported');
    expect(codes).not.toContain('reconstruct.assembly.fallback-not-written');
    const info = r.diagnostics!.find((d) => d.code === 'reconstruct.assembly.fallback-embedded');
    expect(info?.severity).toBe('info');
    expect(info?.message).toMatch(/grip/);
    expect(info?.message).toMatch(/\d+ bytes/);
  });

  it('over the embed limit, keeps relative fallback paths and tells a hosted caller to upload the mesh', async () => {
    const obj = objText([['Pin', await scriptSoup(pin(3.9))], ['Grip', translated(blobSoup(24, 12), [120, 20, 10])]]);
    const r = await meshToFeaturesAssembly({
      bytes: new TextEncoder().encode(obj), fileName: 'big.obj', format: 'obj', maxPasses: 2,
      maxTriangles: 300_000, evaluate: occtReconstructionEvaluator, maxEmbeddedBase64Bytes: 16,
    });
    expect(r.ok, r.ok ? '' : r.error).toBe(true);
    if (!r.ok) return;
    expect(r.script).toContain('lib.fromSTL("./big.parts/grip.stl")');
    expect(r.script).not.toContain('data:');
    expect(r.diagnostics.some((d) => d.code === 'reconstruct.assembly.fallback-embedded')).toBe(false);
    const warn = r.diagnostics.find((d) => d.code === 'reconstruct.assembly.fallback-not-written');
    expect(warn?.severity).toBe('warn');
    expect(warn?.message).toMatch(/grip/);
    expect(warn?.hint).toMatch(/`out`/);
    expect(warn?.hint).toMatch(/request_upload/);
    expect(warn?.hint).toMatch(/asset:<id>/);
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
    // The STEP product names come back as the part names.
    expect(r.parts!.map((p) => p.name).sort()).toEqual(['pin', 'plate']);
    expect(r.parts!.every((p) => p.status === 'parametric')).toBe(true);
    // The rebuilt feature trees, not only the tessellated input, match the source volumes.
    for (const p of r.parts!) expect(Math.abs(p.fidelity!.reconstructedVolumeMm3 - expected[p.name]) / expected[p.name]).toBeLessThan(0.005);
    // And so does the evaluated assembly script.
    const rebuilt = await partVolumes(r.script!);
    for (const name of ['plate', 'pin']) expect(Math.abs(rebuilt[name] - expected[name]) / expected[name]).toBeLessThan(0.005);
    expect(coaxialOf(r)!.radialClearanceMm!).toBeCloseTo(0.1, 2);
  });

  it('refuses a single-object input in assembly mode with reconstruct.assembly.single-object', async () => {
    const obj = objText([['Pin', await scriptSoup(pin(3.9))]]);
    const r = await call({ data: b64(obj), format: 'obj', assembly: true });
    expect(r.ok).toBe(false);
    expect(r.errorCode).toBe('reconstruct.assembly.single-object');
    expect(r.diagnostics![0].code).toBe('reconstruct.assembly.single-object');
  });

  it('refuses more than MAX_ASSEMBLY_OBJECTS objects with reconstruct.assembly.too-many-objects before any rebuild', async () => {
    const boxes: Array<[string, TriangleSoup]> = Array.from({ length: MAX_ASSEMBLY_OBJECTS + 1 }, (_, i) => [`Box${i}`, boxSoup(1, 1, 1, [i * 2, 0, 0])]);
    const t0 = Date.now();
    const r = await call({ data: b64(objText(boxes)), format: 'obj', assembly: true });
    expect(r.ok).toBe(false);
    expect(r.errorCode).toBe('reconstruct.assembly.too-many-objects');
    expect(r.diagnostics![0].code).toBe('reconstruct.assembly.too-many-objects');
    expect(r.error).toContain(`${MAX_ASSEMBLY_OBJECTS + 1} objects`);
    // No part was rebuilt: a rebuild of 65 parts takes far longer than this.
    expect(Date.now() - t0).toBeLessThan(5_000);
  });

  it('a newline in a 3MF object name and a lone CR in an OBJ object name stay inside comments', async () => {
    const payload = "throw new Error('INJECTED')";
    const plate = await scriptSoup(PLATE);
    const pinSoup = await scriptSoup(pin(3.9));
    const viaThreeMf = await call({ data: b64(threeMfBytes([[`Plate\n${payload}`, plate], ['Pin', pinSoup]])), format: '3mf', assembly: true });
    const viaObj = await call({ data: b64(objText([[`Plate\r${payload}`, plate], ['Pin', pinSoup]])), format: 'obj', assembly: true });
    for (const r of [viaThreeMf, viaObj]) {
      expect(r.ok, r.error).toBe(true);
      expect(r.parts![0].sourceName).toContain(payload);
      // The payload text sits on comment lines only (the part name keeps a sanitized identifier); the script evaluated, so it did not run.
      const lines = r.script!.split(/\r\n|\r|\n|\u2028|\u2029/).filter((l) => l.includes(payload));
      expect(lines.length).toBeGreaterThan(0);
      expect(lines.every((l) => l.trimStart().startsWith('//'))).toBe(true);
      expect(r.parts!.map((p) => p.status)).toEqual(['parametric', 'parametric']);
      expect(Object.keys(await partVolumes(r.script!)).length).toBe(2);
    }
  });

  it("a file stem with an apostrophe (john's bracket) and a mesh-fallback part evaluates, with and without out", async () => {
    const dir = await mkdtemp(join(tmpdir(), 'kcad-asm-test-'));
    try {
      const obj = objText([['Pin', await scriptSoup(pin(3.9))], ['Grip', translated(blobSoup(24, 12), [120, 20, 10])]]);
      const out = join(dir, "john's bracket.kcad.ts");
      const written = await call({ data: b64(obj), fileName: "john's bracket.obj", assembly: true, out, maxPasses: 2 });
      expect(written.ok, written.error).toBe(true);
      expect(written.script).toContain(`assembly("john's bracket")`);
      expect(written.script).toContain(`lib.fromSTL("./john's bracket.parts/grip.stl")`);
      expect(written.diagnostics!.some((d) => d.code === 'reconstruct.assembly.fallback-not-written')).toBe(false);
      expect(Object.keys(await partVolumes(await readFile(out, 'utf8'), dir)).sort()).toEqual(['grip', 'pin']);

      // Without out the fallback mesh is embedded: the returned script evaluates on its own.
      const inline = await call({ data: b64(obj), fileName: "john's bracket.obj", assembly: true, maxPasses: 2 });
      expect(inline.ok, inline.error).toBe(true);
      expect(inline.script).toContain('lib.fromSTL("data:model/stl;base64,');
      expect(Object.keys(await partVolumes(inline.script!)).sort()).toEqual(['grip', 'pin']);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('keeps fidelity numbers finite when no part has a measurement', async () => {
    const { aggregateFidelity } = await import('../../../src/agent/mcp/tools/meshToFeaturesAssembly');
    const f = aggregateFidelity([
      { name: 'a', sourceName: 'A', status: 'mesh-fallback', triangles: 4, diagnostics: [] },
      { name: 'b', sourceName: 'B', status: 'mesh-fallback', triangles: 4, diagnostics: [] },
    ]);
    expect(f.measuredParts).toBe(0);
    for (const v of [f.volumeIoU, f.maxDeviationMm, f.rmsMm]) expect(Number.isFinite(v)).toBe(true);
    expect(JSON.parse(JSON.stringify(f)).maxDeviationMm).toBe(0);
  });

  it('links a nested shaft / bushing / housing to the bore each sits in, with no false interference fit', async () => {
    const tube = (h: number, ro: number, ri: number) => `return cylinder(${h}, ${ro}).subtract(cylinder(${h + 2}, ${ri}).translate(0, 0, -1)).translate(0, 0, ${-h / 2});`;
    const obj = objText([
      ['Shaft', await scriptSoup('return cylinder(40, 3).translate(0, 0, -20);')],
      ['Bushing', await scriptSoup(tube(10, 5, 3.1))],
      ['Housing', await scriptSoup(tube(30, 15, 5.1))],
    ]);
    const r = await call({ data: b64(obj), format: 'obj', assembly: true });
    expect(r.ok, r.error).toBe(true);
    expect(r.parts!.map((p) => [p.name, p.status])).toEqual([['shaft', 'parametric'], ['bushing', 'parametric'], ['housing', 'parametric']]);
    const withClearance = r.relationships!.filter((x) => x.kind === 'coaxial' && x.radialClearanceMm !== undefined);
    expect(withClearance.map((x) => [x.a, x.b, x.radialClearanceMm])).toEqual([['shaft', 'bushing', 0.1], ['bushing', 'housing', 0.1]].map(([a, b, c]) => [a, b, expect.closeTo(c as number, 2)]));
    expect(r.script).not.toMatch(/interference fit/);
    expect(r.fits!.map((f) => [f.roundPart, f.holePart]).sort()).toEqual([['bushing', 'housing'], ['shaft', 'bushing']]);
  });

  it('a pin through two bores drives both: editing the clevis bore regenerates the link bore with no interference (revolute joint)', async () => {
    const bytes = await readFile(join(__dirname, '../../../examples/reconstruct/blender-assembly/revolute_joint.obj'));
    const r = await call({ data: b64(bytes), format: 'obj', assembly: true });
    expect(r.ok, r.error).toBe(true);
    expect(r.fits).toEqual([
      expect.objectContaining({ name: 'fit1Clearance', kind: 'round-follows-hole', holePart: 'clevisBracket', holeParam: 'crossHole1Diameter', roundPart: 'pin', roundParam: 'radius' }),
      expect.objectContaining({ name: 'fit2Clearance', kind: 'hole-follows-round', holePart: 'link', holeParam: 'crossHole1Diameter', roundPart: 'pin', roundParam: 'radius' }),
    ]);
    expect(r.fits![1].value).toBeCloseTo(0.1, 6);
    expect(r.script).not.toMatch(/param\("link_crossHole1Diameter"/);
    expect(r.script).toContain('const crossHole1Diameter = clevisBracke_crossHole1Diameter.divide(2).subtract(fit1Clearance).add(fit2Clearance).multiply(2); // fit2Clearance: follows pin.radius');
    expect(r.ledger!.facts.find((f) => f.id === 'fit2Clearance')).toBeDefined();
    // Driven params are not set_param targets in the ledger.
    expect(r.ledger!.facts.find((f) => f.id === 'link_crossHole1Diameter')).toBeUndefined();
    expect(r.ledger!.facts.find((f) => f.id === 'link.crossHole1Diameter')).toBeDefined();

    const { verifyTool } = await import('../../../src/agent/mcp/tools/verify');
    const { clearActiveMcpSession } = await import('../../../src/agent/mcp/activeSession');
    const verifyAssembly = async (code: string) => {
      clearActiveMcpSession();
      return (await verifyTool({ check: 'assembly', code })) as { ok: boolean; diagnostics?: Array<{ code: string; partA?: string; partB?: string }> };
    };
    const overlaps = (v: Awaited<ReturnType<typeof verifyAssembly>>) => (v.diagnostics ?? []).filter((d) => d.code === 'assembly.interference.overlap');
    const setDefault = (code: string, name: string, value: number) => {
      const re = new RegExp(`param\\("${name}", [-\\d.]+,`);
      expect(re.test(code), name).toBe(true);
      return code.replace(re, `param("${name}", ${value},`);
    };

    const before = await partVolumes(r.script!);
    const grown = setDefault(r.script!, 'clevisBracke_crossHole1Diameter', 8);
    const after = await partVolumes(grown);
    // Link bore Ø6.2 -> Ø8 through 27 mm: π (4² - 3.1²) 27 ≈ 542 mm³ less link.
    expect(before.link - after.link).toBeCloseTo(Math.PI * (4 ** 2 - 3.1 ** 2) * 27, -1);
    expect(after.pin).toBeGreaterThan(before.pin + 100);
    const grownVerdict = await verifyAssembly(grown);
    expect(overlaps(grownVerdict)).toEqual([]);
    expect(grownVerdict.ok, JSON.stringify(grownVerdict.diagnostics)).toBe(true);
    const run = await runScript({ code: grown, fileName: 'grown.kcad.ts' });
    const { scene } = await lowerScriptScene(run);
    expect(detectInterferences(scene!, 0.01, new Set(), []).pairs).toEqual([]);

    // NEGATIVE CONTROL: a negative fit1 clearance (range widened, `min: 0` would clamp it) makes the pin
    // interfere with the clevis bore it follows; the link bore follows the pin, so it grows with it.
    const tight = setDefault(r.script!, 'fit1Clearance', -0.3).replace('param("fit1Clearance", -0.3, { min: 0,', 'param("fit1Clearance", -0.3, { min: -1,');
    const tightVerdict = await verifyAssembly(tight);
    expect(tightVerdict.ok).toBe(false);
    expect(overlaps(tightVerdict).map((d) => [d.partA, d.partB].sort().join('|'))).toEqual(['clevisBracket|pin']);
  });

  it('a bore param shared with an off-axis bore stays independent; a lone second bore follows the pin', async () => {
    // All bores Ø8: the pin follows the thicker lower plate (longer axial overlap); the upper plate's bores tie with it.
    const lower = 'return box(60, 40, 12).subtract(cylinder(30, 4).translate(15, 10, -5));';
    const upper = (bores: number[][]) => `return box(60, 40, 10)${bores.map(([x, y]) => `.subtract(cylinder(30, 4).translate(${x}, ${y}, -5))`).join('')}.translate(0, 0, 14);`;
    const pinSoup = await scriptSoup(pin(3.9));
    const lowerSoup = await scriptSoup(lower);
    const fitsOf = async (upperBores: number[][]) => {
      const r = await call({ data: b64(objText([['Lower', lowerSoup], ['Upper', await scriptSoup(upper(upperBores))], ['Pin', pinSoup]])), format: 'obj', assembly: true, maxPasses: 2 });
      expect(r.ok, r.error).toBe(true);
      expect(r.parts!.every((p) => p.status === 'parametric')).toBe(true);
      return r;
    };
    const shared = await fitsOf([[15, 10], [45, 10]]);
    expect(shared.fits!.map((f) => [f.kind, f.holePart, f.roundPart])).toEqual([['round-follows-hole', 'lower', 'pin']]);
    // The coaxial bore was measured with clearance: only the shared param kept it from following.
    expect(shared.relationships!.some((x) => x.kind === 'coaxial' && [x.a, x.b].sort().join('|') === 'pin|upper' && (x.radialClearanceMm ?? 0) > 0)).toBe(true);
    expect(shared.script).toMatch(/param\("upper_\w*Diameter", 8,/);
    const lone = await fitsOf([[15, 10]]);
    expect(lone.fits!.map((f) => [f.kind, f.holePart, f.roundPart])).toEqual([['round-follows-hole', 'lower', 'pin'], ['hole-follows-round', 'upper', 'pin']]);
    expect(lone.fits![1].value).toBeCloseTo(0.1, 6);
    expect(lone.script).not.toMatch(/param\("upper_\w*Diameter"/);
  });

  it('keeps bores on the shared pin axis when outer dimensions are edited (revolute joint)', async () => {
    const bytes = await readFile(join(__dirname, '../../../examples/reconstruct/blender-assembly/revolute_joint.obj'));
    const r = await call({ data: b64(bytes), format: 'obj', assembly: true });
    expect(r.ok, r.error).toBe(true);
    expect(r.parts!.map((p) => [p.name, p.status])).toEqual([['clevisBracket', 'parametric'], ['link', 'parametric'], ['pin', 'parametric']]);
    const { callMcpTool } = await import('../../../src/agent/mcp/toolRegistry');
    let code = r.script!;
    for (const [name, delta] of [['link_width', 8], ['clevisBracke_length', 8]] as const) {
      const m = new RegExp(`param\\(["']${name}["'], ([\\d.]+),`).exec(code);
      expect(m, name).not.toBeNull();
      const edited = (await callMcpTool('set_param', { code, param_name: name, new_value: Number(m![1]) + delta })) as { new_code?: string; error?: string };
      expect(edited.new_code, edited.error).toBeDefined();
      code = edited.new_code!;
    }
    const run = await runScript({ code, fileName: 'edited.kcad.ts' });
    const { scene, diagnostics } = await lowerScriptScene(run);
    expect(diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    const pairs = detectInterferences(scene!, 0.01, new Set(), []).pairs;
    expect(pairs.filter((p) => [p.a, p.b].sort().join('|') === 'link|pin')).toEqual([]);
    // The clevis cross bore runs to the far prong, so it still reaches it after the clevis grows.
    expect(pairs).toEqual([]);

    // The pin is a body of revolution: its axis runs through its bbox centre along the long side.
    const located = (name: string) => {
      const p = scene!.parts.find((x) => x.name === name)!;
      return (p.shape as OcctBackend).located(p.worldTransform);
    };
    const bb = located('pin').boundingBox();
    const size = [0, 1, 2].map((k) => bb.max[k] - bb.min[k]);
    const k = size.indexOf(Math.max(...size));
    const dir = [0, 1, 2].map((j) => (j === k ? 1 : 0));
    const centre = [0, 1, 2].map((j) => (bb.min[j] + bb.max[j]) / 2);
    const offsetFromPin = (o: number[]) => {
      const d = o.map((v, j) => v - centre[j]);
      const along = d[0] * dir[0] + d[1] * dir[1] + d[2] * dir[2];
      return Math.hypot(...d.map((v, j) => v - along * dir[j]));
    };
    for (const name of ['clevisBracket', 'link']) {
      const bores = detectCylindricalHoles(located(name)).filter((h) => Math.abs(h.diameterMm - 6.2) < 0.01);
      expect(bores.length, name).toBeGreaterThan(0);
      for (const h of bores) {
        expect(Math.abs(Math.abs(h.axisDirection[k]) - 1), name).toBeLessThan(1e-6);
        expect(offsetFromPin(h.axisOrigin), name).toBeLessThan(0.01);
      }
    }
  });
});
