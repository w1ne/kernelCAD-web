// tests/unit/mcp/tools/inspectBom.test.ts
//
// Unit tests for `inspect({ of: 'bom' })` — bill-of-materials extraction.
// Inline assembly: a patterned bracket (quantity from real instance
// counting), two catalog STEP fasteners of the same kind placed 4 times
// (quantity 4, purchased, grouped by catalog id not name), and one part with
// no declared material (honest gap, not a guessed mass).
import { describe, it, expect, beforeAll } from 'vitest';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inspectBomTool } from '../../../../src/agent/mcp/tools/inspectBom';
import { bomToCsv } from '../../../../src/agent/script-runtime/bom';

const BOM_EXAMPLE = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../../../examples/bom/panel-with-fasteners.kcad.ts',
);

const ASSEMBLY_CODE = `
const arm = assembly('demo');
for (let i = 0; i < 3; i++) {
  arm.part('bracket_' + i, box(10, 10, 4), { at: [i * 20, 0, 0], material: 'aluminum' });
}
arm.part('unmaterialed', box(5, 5, 5), { at: [0, 30, 0] });
for (let i = 0; i < 4; i++) {
  const screw = await lib.fetchPart('iso-4762-m2x4');
  arm.part('screw_' + i, screw, { at: [i * 5, 50, 0] });
}
return arm.model();
`;

beforeAll(async () => {
  const { initOcct } = await import('../../../../src/kernel/backends/occt/occtBackend');
  await initOcct();
}, 60000);

describe("inspect({ of: 'bom' })", () => {
  it('groups the patterned bracket into one row with quantity 3', async () => {
    const r = await inspectBomTool({ code: ASSEMBLY_CODE });
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error('expected ok');
    const bracketRow = r.rows.find((row) => row.instancePaths.includes('bracket_0'));
    expect(bracketRow).toBeDefined();
    expect(bracketRow!.quantity).toBe(3);
    expect(bracketRow!.kind).toBe('fabricated');
    expect(bracketRow!.material).toBe('aluminum-6061');
    expect(bracketRow!.instancePaths).toEqual(['bracket_0', 'bracket_1', 'bracket_2']);
  }, 60000);

  it('accepts electronics and hardware grades in a multi-process BOM (issue #1794)', async () => {
    const code = `
      const arm = assembly('esp32-field-sensor-pod');
      arm.part('al_housing', box(80, 50, 20), { material: 'aluminum-6061' });
      arm.part('esp32_pcb', box(70, 44, 1.6).translate(0, 0, 8), { material: 'fr4' });
      arm.part('gasket', box(78, 48, 1.5), { material: 'tpu-95a' });
      arm.part('m3_screw', cylinder(8, 1.5), { material: 'stainless-304' });
      return arm.model();
    `;
    const r = await inspectBomTool({ code });
    if (!r.ok) throw new Error(r.error);
    expect(r.ok).toBe(true);
    const byName = new Map(r.rows.flatMap((row) =>
      row.instancePaths.map((path) => [path, row] as const),
    ));
    expect(byName.get('esp32_pcb')?.material).toBe('fr4');
    expect(byName.get('esp32_pcb')?.massGPerUnit).not.toBeNull();
    expect(byName.get('gasket')?.material).toBe('tpu-95a');
    expect(byName.get('gasket')?.process).toBe('3d-print');
    expect(byName.get('m3_screw')?.material).toBe('stainless-304');
    expect(byName.get('m3_screw')?.process).toBe('cnc');
    expect(byName.get('al_housing')?.process).toBe('cnc');
    // Every row has a real density source, so the total mass is complete.
    expect(r.diagnostics.some((d) => d.code === 'bom.material.unassigned')).toBe(false);
    expect(r.totals.totalMassG).not.toBeNull();
  }, 60000);

  it('groups the four catalog fasteners into one purchased row by catalog id, not name', async () => {
    const r = await inspectBomTool({ code: ASSEMBLY_CODE });
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error('expected ok');
    const screwRow = r.rows.find((row) => row.kind === 'purchased');
    expect(screwRow).toBeDefined();
    expect(screwRow!.quantity).toBe(4);
    expect(screwRow!.instancePaths).toEqual(['screw_0', 'screw_1', 'screw_2', 'screw_3']);
    expect(screwRow!.catalog?.id).toBe('iso-4762-m2x4');
    expect(screwRow!.catalog?.partNumber).toBe('ISO 4762 M2x4 - 8.8');
    expect(screwRow!.catalog?.license).toBe('MIT');
  }, 60000);

  it('leaves mass null (not water-guessed) for a part with no material/density, and flags it', async () => {
    const r = await inspectBomTool({ code: ASSEMBLY_CODE });
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error('expected ok');
    const row = r.rows.find((rw) => rw.instancePaths.includes('unmaterialed'));
    expect(row).toBeDefined();
    expect(row!.material).toBeNull();
    expect(row!.massGPerUnit).toBeNull();
    expect(row!.massGTotal).toBeNull();
    expect(r.diagnostics.some((d) => d.code === 'bom.material.unassigned')).toBe(true);
  }, 60000);

  it('reports totals: real partCount, unique row count, and a partial (never-guessed) mass total', async () => {
    const r = await inspectBomTool({ code: ASSEMBLY_CODE });
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error('expected ok');
    expect(r.totals.partCount).toBe(3 + 1 + 4);
    expect(r.totals.uniquePartCount).toBe(3);
    expect(r.totals.totalMassG).not.toBeNull();
    const bracketRow = r.rows.find((row) => row.instancePaths.includes('bracket_0'))!;
    expect(r.totals.totalMassG).toBeCloseTo(bracketRow.massGTotal!, 3);
  }, 60000);

  it('fails closed with error when no assembly was captured', async () => {
    const r = await inspectBomTool({ code: 'return box(10, 10, 10);' });
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('expected not ok');
    expect(r.error).toMatch(/no assembly/i);
  }, 60000);

  it('inspects examples/bom/panel-with-fasteners.kcad.ts using the local iso-4762-m2x4 catalog part', async () => {
    const r = await inspectBomTool({ file: BOM_EXAMPLE });
    if (!r.ok) throw new Error(r.error);
    expect(r.ok).toBe(true);
    const screwRow = r.rows.find((row) => row.kind === 'purchased');
    expect(screwRow).toBeDefined();
    expect(screwRow!.quantity).toBe(4);
    expect(screwRow!.catalog?.id).toBe('iso-4762-m2x4');
    expect(screwRow!.catalog?.partNumber).toBe('ISO 4762 M2x4 - 8.8');
    expect(screwRow!.catalog?.license).toBe('MIT');
    expect(r.totals.partCount).toBe(9);
    expect(r.totals.uniquePartCount).toBe(4);
  }, 60000);

  it('reports the flat blank bbox for a bent sheet-metal part, not the folded body', async () => {
    const code = `
      const s = path().moveTo(0, 0).lineTo(50, 0).lineTo(50, 25).lineTo(0, 25).close();
      const blank = sheetMetal(s, { thickness: 3.175, kFactor: 0.38 });
      const bent = blank.bend({ atX: 25 }, 90, 3);
      const arm = assembly('sheet');
      arm.part('panel', bent, { material: 'mild-steel' });
      return arm.model();
    `;
    const r = await inspectBomTool({ code });
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error('expected ok');
    const row = r.rows[0];
    expect(row.process).toBe('sheet-cut');
    expect(row.processSource).toBe('inferred');
    const [minX, minY, minZ] = row.bboxMm.min;
    const [maxX, maxY, maxZ] = row.bboxMm.max;
    expect(maxX - minX).toBeCloseTo(50, 3);
    expect(maxY - minY).toBeCloseTo(25, 3);
    expect(maxZ - minZ).toBeCloseTo(3.175, 3);
    expect(minZ).toBeCloseTo(0, 3);
  }, 60000);

  it('reports the evaluated param width for a parametric sheet-metal blank (#1789)', async () => {
    const code = `
      const w = param('width', 80, { min: 40, max: 140 });
      const p = path().moveTo(0, 0).lineTo(w, 0).lineTo(w, 30).lineTo(0, 30).close();
      const blank = sheetMetal(p, { thickness: 2, kFactor: 0.38 }).bend({ atX: w - 22 }, -90, 3);
      const arm = assembly('sm-repro');
      arm.part('bracket', blank, { material: 'mild-steel' });
      return arm.model();
    `;
    const r = await inspectBomTool({ code });
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error('expected ok');
    const row = r.rows.find((candidate) => candidate.name === 'bracket');
    expect(row).toBeDefined();
    expect(row!.bboxMm.max[0] - row!.bboxMm.min[0]).toBeCloseTo(80, 3);
    expect(row!.bboxMm.max[1] - row!.bboxMm.min[1]).toBeCloseTo(30, 3);
    expect(row!.bboxMm.max[2] - row!.bboxMm.min[2]).toBeCloseTo(2, 3);
  }, 60000);

  it('splits identical geometry into separate rows when the declared density differs', async () => {
    const code = `
      const arm = assembly('mix');
      arm.part('alu_a', box(10, 10, 4), { at: [0, 0, 0], material: 'aluminum' });
      arm.part('alu_b', box(10, 10, 4), { at: [20, 0, 0], material: 'aluminum' });
      arm.part('steel', box(10, 10, 4), { at: [40, 0, 0], density: 7850 });
      arm.part('bare', box(10, 10, 4), { at: [60, 0, 0] });
      return arm.model();
    `;
    const r = await inspectBomTool({ code });
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error('expected ok');
    expect(r.rows).toHaveLength(3);

    const alu = r.rows.find((row) => row.instancePaths.includes('alu_a'))!;
    expect(alu).toBeDefined();
    expect(alu.quantity).toBe(2);
    expect(alu.density).toBeCloseTo(2700, 6);
    expect(alu.instancePaths).toEqual(['alu_a', 'alu_b']);

    const steel = r.rows.find((row) => row.instancePaths.includes('steel'))!;
    expect(steel).toBeDefined();
    expect(steel.quantity).toBe(1);
    expect(steel.density).toBe(7850);
    // 10x10x4 mm = 0.4 cm^3; 0.4 * 7.85 g/cm^3 = 3.14 g
    expect(steel.massGPerUnit).toBeCloseTo(3.14, 3);

    const bare = r.rows.find((row) => row.instancePaths.includes('bare'))!;
    expect(bare).toBeDefined();
    expect(bare.quantity).toBe(1);
    expect(bare.massGPerUnit).toBeNull();
  }, 60000);

  it('flags a purchased part with no standard/upstream provenance', async () => {
    const code = `
      const arm = assembly('demo2');
      const part = await lib.fetchPart('heatset-m2-5-l3-8');
      arm.part('insert', part);
      return arm.model();
    `;
    const r = await inspectBomTool({ code });
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error('expected ok');
    expect(r.rows[0].catalog?.vendor).toBeNull();
    expect(r.diagnostics.some((d) => d.code === 'bom.purchased.catalog-metadata-missing')).toBe(true);
  }, 60000);

  it('declares process per row and splits same-shape parts by effective process', async () => {
    const script = `
      const arm = assembly('demo');
      arm.part('made_cnc', box(10, 10, 10), { process: 'cnc' });
      arm.part('made_print', box(10, 10, 10));
      return arm.model();
    `;
    const r = await inspectBomTool({ code: script });
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error('expected ok');
    const cnc = r.rows.find((row) => row.name === 'made_cnc');
    const printed = r.rows.find((row) => row.name === 'made_print');
    expect(cnc?.process).toBe('cnc');
    expect(cnc?.processSource).toBe('declared');
    expect(printed?.process).toBe('3d-print');
    expect(printed?.processSource).toBe('inferred');
    expect(r.rows).toHaveLength(2);
  }, 60000);

  it('infers cnc for metallic parts and 3d-print for polymers, unless process is declared', async () => {
    const script = `
      const arm = assembly('materials');
      arm.part('alu_plate', box(20, 20, 5), { material: 'aluminum-6061' });
      arm.part('steel_block', box(12, 12, 12), { material: 'mild-steel' });
      arm.part('petg_cover', box(30, 10, 3), { material: 'petg' });
      arm.part('bare_block', box(5, 5, 5));
      arm.part('printed_alu', box(8, 8, 8), { material: 'aluminum-6061', process: '3d-print' });
      return arm.model();
    `;
    const r = await inspectBomTool({ code: script });
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error('expected ok');

    const byName = new Map(r.rows.map((row) => [row.name, row]));
    expect(byName.get('alu_plate')).toMatchObject({ process: 'cnc', processSource: 'inferred' });
    expect(byName.get('steel_block')).toMatchObject({ process: 'cnc', processSource: 'inferred' });
    expect(byName.get('petg_cover')).toMatchObject({ process: '3d-print', processSource: 'inferred' });
    expect(byName.get('bare_block')).toMatchObject({ process: '3d-print', processSource: 'inferred' });
    // An explicit process still outranks the material heuristic.
    expect(byName.get('printed_alu')).toMatchObject({ process: '3d-print', processSource: 'declared' });
  }, 60000);

  it('keeps a group declared when every instance declares', async () => {
    const script = `
      const arm = assembly('demo');
      arm.part('a', box(10, 10, 10), { process: 'cnc' });
      arm.part('b', box(10, 10, 10), { process: 'cnc' });
      arm.part('c', box(10, 10, 10), { process: 'cnc' });
      return arm.model();
    `;
    const r = await inspectBomTool({ code: script });
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error('expected ok');
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0].quantity).toBe(3);
    expect(r.rows[0].processSource).toBe('declared');
  }, 60000);

  it('marks a group inferred when only some instances declare the same effective process', async () => {
    const script = `
      const arm = assembly('demo');
      arm.part('a', box(10, 10, 10), { process: '3d-print' });
      arm.part('b', box(10, 10, 10));
      return arm.model();
    `;
    const r = await inspectBomTool({ code: script });
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error('expected ok');
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0].quantity).toBe(2);
    expect(r.rows[0].process).toBe('3d-print');
    expect(r.rows[0].processSource).toBe('inferred');
  }, 60000);

  it('purchased rows carry process: null', async () => {
    const script = `
      const arm = assembly('demo');
      const screw = await lib.fetchPart('iso-4762-m2x4');
      arm.part('screw_0', screw, { at: [0, 0, 0] });
      return arm.model();
    `;
    const r = await inspectBomTool({ code: script });
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error('expected ok');
    const row = r.rows[0];
    expect(row.kind).toBe('purchased');
    expect(row.process).toBeNull();
    expect(row.processSource).toBeNull();
  }, 60000);

  describe("declared process: 'purchased' (kernelCAD-server#977)", () => {
    it('lists a declared COTS part as purchased with no process, grouped by geometry', async () => {
      const script = `
        const arm = assembly('demo');
        arm.part('motor_0', cylinder(20, 12), { process: 'purchased' });
        arm.part('motor_1', cylinder(20, 12), { at: [40, 0, 0], process: 'purchased' });
        arm.part('bracket', box(30, 30, 4), { at: [0, 40, 0], material: 'pla' });
        return arm.model();
      `;
      const r = await inspectBomTool({ code: script });
      if (!r.ok) throw new Error(r.error);
      const motor = r.rows.find((row) => row.instancePaths.includes('motor_0'));
      expect(motor).toMatchObject({
        kind: 'purchased', process: null, processSource: null, quantity: 2, instancePaths: ['motor_0', 'motor_1'],
      });
      expect(motor!.catalog).toBeUndefined();
      // A purchased part has no density source by design: no material warning.
      expect(r.diagnostics.some((d) => d.code === 'bom.material.unassigned')).toBe(false);
      const bracket = r.rows.find((row) => row.instancePaths.includes('bracket'));
      expect(bracket).toMatchObject({ kind: 'fabricated', process: '3d-print', processSource: 'inferred' });

      const csvLine = bomToCsv(r.rows).split('\n').find((line) => line.includes('motor_0;motor_1'));
      const cells = csvLine!.split(',');
      expect(cells[3]).toBe('purchased');
      // process column (index 14) is empty, never an assumed cnc / 3d-print.
      expect(cells[14]).toBe('');
    }, 60000);

    it('marks a catalog part and a declared COTS part both purchased', async () => {
      const script = `
        const arm = assembly('demo');
        const screw = await lib.fetchPart('iso-4762-m2x4');
        arm.part('screw_0', screw, { at: [0, 0, 0] });
        arm.part('oled', box(27, 27, 4), { at: [0, 30, 0], process: 'purchased' });
        return arm.model();
      `;
      const r = await inspectBomTool({ code: script });
      if (!r.ok) throw new Error(r.error);
      expect(r.rows).toHaveLength(2);
      for (const row of r.rows) {
        expect(row.kind).toBe('purchased');
        expect(row.process).toBeNull();
        expect(row.processSource).toBeNull();
      }
      expect(r.rows.find((row) => row.name === 'screw_0')?.catalog?.id).toBe('iso-4762-m2x4');
      expect(r.rows.find((row) => row.name === 'oled')?.catalog).toBeUndefined();
    }, 60000);

    it('keeps purchased and fabricated instances of one geometry as separate rows', async () => {
      const script = `
        const arm = assembly('demo');
        arm.part('bought', box(10, 10, 10), { process: 'purchased' });
        arm.part('made', box(10, 10, 10), { at: [20, 0, 0], process: 'cnc' });
        arm.part('guessed', box(10, 10, 10), { at: [40, 0, 0] });
        return arm.model();
      `;
      const r = await inspectBomTool({ code: script });
      if (!r.ok) throw new Error(r.error);
      const byName = new Map(r.rows.flatMap((row) => row.instancePaths.map((p) => [p, row] as const)));
      expect(byName.get('bought')).toMatchObject({ kind: 'purchased', quantity: 1, process: null });
      expect(byName.get('made')).toMatchObject({ kind: 'fabricated', process: 'cnc', processSource: 'declared' });
      expect(byName.get('guessed')).toMatchObject({ kind: 'fabricated', process: '3d-print', processSource: 'inferred' });
    }, 60000);
  });

  it('input errors carry feature.invalid-args, never an internal failure (#994)', async () => {
    const outOfRange = await inspectBomTool({
      code: "const c = param('clearance', -0.1, { min: 0, max: 1 }); const a = assembly('a'); a.part('p', box(10, 10, c.add(4))); return a.model();",
    });
    expect(outOfRange.ok).toBe(false);
    if (!outOfRange.ok) expect(outOfRange.errorCode).toBe('feature.invalid-args');
    const missing = await inspectBomTool({ code: ASSEMBLY_CODE, assembly: 'nope' });
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.errorCode).toBe('feature.invalid-args');
    const { checkGeometryQualityTool } = await import('../../../../src/agent/mcp/tools/checkGeometryQuality');
    const gq = await checkGeometryQualityTool({ code: "const a = assembly('a'); a.part('p', box(10, 10, 4)); a.part('q', box(5, 5, 5), { at: [20, 0, 0] }); return a.model();" });
    expect(gq.ok).toBe(false);
    expect((gq as { errorCode?: string }).errorCode).toBe('feature.invalid-args');
  }, 60000);
});
