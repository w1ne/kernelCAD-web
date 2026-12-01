// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
// src/agent/script-runtime/bom.ts
//
// Bill-of-materials extraction — shared by `inspect({ of: 'bom' })` and
// `export({ format: 'bom-csv' | 'bom-json' })` so both surfaces report the
// same numbers from one computation.
//
// Reads `Assembly.__parts()` directly (authoring-time `AssemblyPartStored`),
// NOT the export-side `resolveWorldFrameScene` / `SceneBackend` path — that
// lowerer only carries `color` and PBR `material` per part (see
// `occtLowerer.ts`'s `assemblyModel` case); `density`, the named engineering
// `material`, and `catalogPart` provenance are capture-time-only fields that
// would be silently dropped. `part.originalShape.lower()` (same call
// `inspectAssembly.ts` makes) gives the per-part geometry directly, so no
// second lowerer / RecomputeEngine pass is needed.
//
// Grouping is by GEOMETRY IDENTITY, not by name: catalog purchased parts
// group by `catalogPart.id`; parts declared `process: 'purchased'` (COTS
// without a catalog record) and fabricated parts group by a position-invariant geometry
// fingerprint (volume + surface area + sorted bbox dimensions, rounded), plus
// the declared material/density — one row carries one density for all of its
// quantity, so identically-shaped parts with different declared densities
// split into separate rows instead of silently combining records.
// Quantity is the real count of `assembly.part(...)` instances that share a
// group, so a pattern loop that calls `.part()` N times with the same source
// shape (and N distinct names) collapses to one BOM row with quantity N.
// Sheet-metal parts whose chain roots at a `sheetMetal` record report the
// FLAT blank bbox (recovered outline + [0, thickness] z), not the folded body.

import type { Assembly, AssemblyPartStored } from '../../modeling/capture/assembly';
import type { CaptureSession } from '../../modeling/capture/captureSession';
import type { CatalogPartMetadata } from '../../shared/parts/types';
import type { CompilerDiagnostic } from '../../shared/diagnostics/diagnostic';
import type { FeatureRecord } from '../../shared/intent/featureRecord';
import type { FabProcess } from '../../shared/fab';
import { formatStockSpec, type StockSpec } from '../../shared/stock';
import { fastenerCallout, kindFromFamily } from '../../modeling/parts/fastenerDesignation';
import { tryResolveMaterial } from '../../modeling/properties/materialLibrary';
import { canonicalMaterialName, materialFamily } from '../../shared/materials/engineeringMaterials';
import { flattenPattern } from '../../kernel/backends/occt/flattenPattern';

export type BomKind = 'fabricated' | 'purchased';

export interface BomCatalogInfo {
  id: string;
  vendor: string | null;
  partNumber: string | null;
  source: string | null;
  license: string;
}

export interface BomBbox {
  min: [number, number, number];
  max: [number, number, number];
}

export interface BomRow {
  /** 1-based row ordinal, in first-seen instance order. */
  item: number;
  /** Name of the first instance in the group (representative). */
  name: string;
  quantity: number;
  kind: BomKind;
  /** Canonical engineering material name, when resolvable. Null (not
   *  omitted) so a consumer can distinguish "checked, unknown" from
   *  "field absent". */
  material: string | null;
  /** kg/m^3 actually used for mass, when a density source exists. */
  density: number | null;
  massGPerUnit: number | null;
  massGTotal: number | null;
  bboxMm: BomBbox;
  /** Fabricated rows only: declared (`processSource: 'declared'`) or
   *  heuristic (`'inferred'`) manufacturing process. `null` on purchased
   *  rows (checked, not applicable — never omitted). */
  process: FabProcess | null;
  /** Provenance of `process`: `declared` only when every instance in the group declared it, else `inferred`; `null` on purchased rows. */
  processSource: 'declared' | 'inferred' | null;
  /** Declared blank. Present only when the part declared `stock`. */
  stock?: StockSpec;
  catalog?: BomCatalogInfo;
  /** Every `assembly.part(name, ...)` name contributing to this group, in
   *  declaration order. Length always equals `quantity`. */
  instancePaths: string[];
  /** Set when the group is one named configuration of a part file. */
  configuration?: { source: string; name: string };
}

export interface BomTotals {
  partCount: number;
  uniquePartCount: number;
  totalMassG: number | null;
}

export interface BomResult {
  rows: BomRow[];
  totals: BomTotals;
  diagnostics: CompilerDiagnostic[];
}

function round(n: number, dp = 3): number {
  const f = 10 ** dp;
  return Math.round(n * f) / f;
}

function fingerprint(volumeMm3: number, surfaceAreaMm2: number, bbox: BomBbox): string {
  const dims = [
    round(bbox.max[0] - bbox.min[0]),
    round(bbox.max[1] - bbox.min[1]),
    round(bbox.max[2] - bbox.min[2]),
  ].sort((a, b) => a - b);
  return `geom:${round(volumeMm3)}:${round(surfaceAreaMm2)}:${dims.join(',')}`;
}

/** Ordering designation. Prefer a stored callout; otherwise derive one from
 *  the standard, thread and length so a seed record without `attributes.designation`
 *  still reads `ISO 4762 M2x4 - 8.8`. The class is a nominal callout. */
function catalogPartNumber(catalogPart: CatalogPartMetadata): string {
  const stored = catalogPart.attributes.designation;
  if (typeof stored === 'string' && stored.length > 0) return stored;
  const thread = catalogPart.attributes.thread;
  const lengthMm = catalogPart.attributes.lengthMm;
  if (typeof thread === 'string' && catalogPart.standard !== undefined) {
    const callout = fastenerCallout({
      standard: catalogPart.standard,
      thread,
      ...(typeof lengthMm === 'number' ? { lengthMm } : {}),
      kind: kindFromFamily(catalogPart.family),
    });
    if (callout !== undefined) return callout;
  }
  return catalogPart.standard ?? catalogPart.id;
}

function catalogInfo(catalogPart: CatalogPartMetadata): BomCatalogInfo {
  const vendor = catalogPart.upstream?.repo ?? (catalogPart.standard !== undefined ? 'kernelCAD catalog' : null);
  const partNumber = catalogPartNumber(catalogPart);
  const source = catalogPart.stepUrl ?? catalogPart.glbUrl ?? catalogPart.upstream?.path ?? null;
  return { id: catalogPart.id, vendor, partNumber, source, license: catalogPart.license };
}

/** Walk `inputs.base` from a shape's record back to its `sheetMetal` root
 *  (the same lineage walk `flattenPattern` performs). Undefined when the
 *  chain does not root at a `sheetMetal` record. */
function sheetMetalRoot(records: readonly FeatureRecord[], startId: string): FeatureRecord | undefined {
  const byId = new Map(records.map((r) => [r.id, r]));
  let cur = byId.get(startId);
  for (let i = 0; cur && i <= records.length; i++) {
    if (cur.kind === 'sheetMetal') return cur;
    const baseRef = cur.inputs.base;
    if (!baseRef || baseRef.kind !== 'feature') return undefined;
    cur = byId.get(baseRef.id);
  }
  return undefined;
}

/** Flat-blank bbox for a sheet-metal part: the recovered Region outline in
 *  x/y plus [0, thickness] in z — the bbox the un-bent body would have.
 *  Best-effort: undefined when the chain isn't sheet metal or flattening
 *  fails (3+ bends, curved sketch), so callers fall back to the lowered
 *  (folded) bbox rather than losing the row. */
function flatSheetMetalBbox(records: readonly FeatureRecord[], part: AssemblyPartStored): BomBbox | undefined {
  const root = sheetMetalRoot(records, part.originalShape.id);
  if (!root) return undefined;
  const thickness = root.params.thickness?.evaluated;
  if (typeof thickness !== 'number' || !Number.isFinite(thickness) || thickness <= 0) return undefined;
  try {
    const { outer } = flattenPattern(records, part.originalShape.id);
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const [x, y] of outer) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    if (!Number.isFinite(minX) || !Number.isFinite(minY)) return undefined;
    return { min: [minX, minY, 0], max: [maxX, maxY, thickness] };
  } catch {
    return undefined;
  }
}

/** Key suffix keeping identically-shaped parts with different declared
 *  material/density/stock/effective-process in separate rows. Fabricated parts
 *  always carry the effective process in the key, so same geometry with a
 *  different process splits into two rows; purchased parts pass `null`
 *  (process is not applicable). */
function declarationKey(part: AssemblyPartStored, proc: { process: FabProcess; declared: boolean } | null): string {
  const parts: string[] = [];
  if (part.material !== undefined) parts.push(`material:${part.material}`);
  if (part.density !== undefined) parts.push(`density:${part.density}`);
  if (part.stock !== undefined) parts.push(`stock:${formatStockSpec(part.stock)}`);
  if (proc !== null) parts.push(`process:${proc.process}`);
  return parts.length > 0 ? `|${parts.join('|')}` : '';
}

/** Best-effort fabrication-process inference from a shape's capture-graph
 *  chain and declared material. A heuristic, not a CAM decision: never blocks
 *  the row. Shared with the fab-pack single-shape BOM fallback and cost
 *  estimate so those surfaces agree.
 *
 *  A metal stock cannot be assumed printable: `mild-steel` and `aluminum-6061`
 *  infer `cnc` because the process vocabulary has no separate metal-forming
 *  path and a raw solid is subtractive stock. Polymer grades and an
 *  undeclared material keep the plain-solid `3d-print` default; sheet metal
 *  and imported solids keep their existing mappings. */
export function inferredProcess(
  records: readonly FeatureRecord[],
  shapeId: string,
  material?: string | null,
): FabProcess {
  if (sheetMetalRoot(records, shapeId) !== undefined) return 'sheet-cut';
  const record = records.find((r) => r.id === shapeId);
  const kind = record?.kind;
  if (kind === 'importedStep' || kind === 'importedBrep' || kind === 'importedStl' || kind === 'importedMesh') {
    return 'cnc';
  }
  const grade = canonicalMaterialName(material);
  if (grade !== undefined && materialFamily(grade) === 'metal') return 'cnc';
  return '3d-print';
}

/** A part is bought, not made, when it carries catalog provenance or its
 *  `assembly.part` declared `process: 'purchased'`. Fabrication-only
 *  consumers (BOM process, DFM review, cost estimate) skip such parts. */
export function isPurchasedPart(records: readonly FeatureRecord[], part: AssemblyPartStored): boolean {
  if (part.process === 'purchased') return true;
  return records.find((r) => r.id === part.originalShape.id)?.metadata?.catalogPart !== undefined;
}

/** Declared process wins; otherwise the capture-graph heuristic. `declared`
 *  records provenance so a mixed group can be conservatively downgraded.
 *  Null for a purchased part: no fabrication process applies. */
function effectiveProcess(
  records: readonly FeatureRecord[],
  part: AssemblyPartStored,
  kind: BomKind,
): { process: FabProcess; declared: boolean } | null {
  if (kind === 'purchased' || part.process === 'purchased') return null;
  if (part.process !== undefined) return { process: part.process, declared: true };
  return { process: inferredProcess(records, part.originalShape.id, part.material), declared: false };
}

interface PartMeasurement {
  catalogPart: CatalogPartMetadata | undefined;
  kind: BomKind;
  bbox: BomBbox;
  density: number | null;
  materialName: string | null;
  massGPerUnit: number | null;
  proc: { process: FabProcess; declared: boolean } | null;
  groupKey: string;
}

/** Catalog provenance or a declared `process: 'purchased'` makes a part bought, not made. */
function bomKindOf(part: AssemblyPartStored, catalogPart: CatalogPartMetadata | undefined): BomKind {
  return catalogPart !== undefined || part.process === 'purchased' ? 'purchased' : 'fabricated';
}

/** Grouping identity: configuration, else catalog id, else geometry. A
 *  declared-purchased instance never merges with a fabricated instance of
 *  the same geometry, so a mixed declaration stays two rows. */
function groupKeyFor(
  part: AssemblyPartStored,
  catalogPart: CatalogPartMetadata | undefined,
  kind: BomKind,
  geometryKey: string,
): string {
  if (part.configuration !== undefined) {
    return `config:${part.configuration.source}|${part.configuration.name}${kind === 'purchased' ? '|purchased' : ''}`;
  }
  if (catalogPart !== undefined) return `catalog:${catalogPart.id}`;
  return kind === 'purchased' ? `${geometryKey}|purchased` : geometryKey;
}

/** Lower one part and resolve its grouping identity + density/material. */
async function measurePart(part: AssemblyPartStored, records: readonly FeatureRecord[]): Promise<PartMeasurement> {
  const record = records.find((r) => r.id === part.originalShape.id);
  const catalogPart = record?.metadata?.catalogPart;
  const lowered = await part.originalShape.lower();
  const bb = lowered.boundingBox({ exact: true });
  const loweredBbox: BomBbox = { min: [bb.min[0], bb.min[1], bb.min[2]], max: [bb.max[0], bb.max[1], bb.max[2]] };
  const volumeMm3 = lowered.volume();
  const surfaceAreaMm2 = lowered.surfaceArea();

  const kind = bomKindOf(part, catalogPart);
  // Sheet-metal fabricated parts report the flat blank bbox (stock size);
  // every other part reports the lowered body's bbox.
  const bbox = kind === 'fabricated'
    ? (flatSheetMetalBbox(records, part) ?? loweredBbox)
    : loweredBbox;
  const proc = effectiveProcess(records, part, kind);
  const groupKey = groupKeyFor(part, catalogPart, kind, fingerprint(volumeMm3, surfaceAreaMm2, bbox)) +
    declarationKey(part, proc);

  // Density resolution: explicit density wins, else the named material's
  // catalog density, else no guess (unlike inspect({ of: 'mass' }), which
  // defaults to water — a BOM total silently padded with water-weight
  // guesses is worse than an honest gap).
  let density: number | null = null;
  let materialName: string | null = null;
  if (part.density !== undefined) {
    density = part.density;
    materialName = part.material ?? null;
  } else if (part.material !== undefined) {
    const resolved = tryResolveMaterial(part.material);
    if (resolved.ok) {
      density = resolved.material.density;
      materialName = resolved.material.name;
    }
  }

  const massGPerUnit = density !== null ? round((volumeMm3 / 1e9) * density * 1000, 4) : null;

  return { catalogPart, kind, bbox, density, materialName, massGPerUnit, proc, groupKey };
}

/** Per-part BOM warnings, in the order they are emitted. */
function bomDiagnosticsFor(
  part: AssemblyPartStored,
  kind: BomKind,
  catalogPart: CatalogPartMetadata | undefined,
  density: number | null,
): CompilerDiagnostic[] {
  const diagnostics: CompilerDiagnostic[] = [];
  if (kind === 'fabricated' && density === null) {
    diagnostics.push({
      target: 'export-occt',
      code: 'bom.material.unassigned',
      featureId: part.originalShape.id,
      severity: 'warn',
      message: `BOM part '${part.name}' has no density source (no material, no explicit density); mass is omitted.`,
      hint: 'Pass opts.material or opts.density on assembly.part(name, shape, opts) so BOM mass totals are real, not guessed.',
    });
  }
  if (kind === 'purchased' && catalogPart !== undefined) {
    const info = catalogInfo(catalogPart);
    if (info.vendor === null) {
      diagnostics.push({
        target: 'export-occt',
        code: 'bom.purchased.catalog-metadata-missing',
        featureId: part.originalShape.id,
        severity: 'warn',
        message: `BOM part '${part.name}' is purchased (catalog id '${catalogPart.id}') but carries no standard/upstream provenance to derive a vendor from.`,
        hint: 'Re-fetch from a catalog record with `standard` or `upstream.repo` set, or accept catalog.vendor: null on this row.',
      });
    }
  }
  return diagnostics;
}

/** Fold another instance of the same group into an existing row. */
function mergeBomGroup(
  existing: BomRow & { __density: number | null },
  part: AssemblyPartStored,
  density: number | null,
  massGPerUnit: number | null,
  proc: { process: FabProcess; declared: boolean } | null,
): void {
  existing.quantity += 1;
  existing.instancePaths.push(part.name);
  if (existing.__density === null && density !== null) {
    existing.__density = density;
    existing.density = density;
    existing.massGPerUnit = massGPerUnit;
  }
  // Conservative provenance: a group is `declared` only if every instance
  // declared the same effective process; one inferred instance downgrades it.
  if (existing.processSource === 'declared' && proc !== null && !proc.declared) existing.processSource = 'inferred';
  existing.massGTotal = existing.massGPerUnit !== null ? round(existing.massGPerUnit * existing.quantity, 4) : null;
}

/** Build the first row of a new group from a part's measurement. */
function createBomRow(
  item: number,
  part: AssemblyPartStored,
  measured: PartMeasurement,
): BomRow & { __density: number | null } {
  const { catalogPart, kind, bbox, density, materialName, massGPerUnit, proc } = measured;
  return {
    item,
    name: part.name,
    quantity: 1,
    kind,
    material: materialName,
    density,
    massGPerUnit,
    massGTotal: massGPerUnit,
    bboxMm: bbox,
    process: proc !== null ? proc.process : null,
    processSource: proc !== null ? (proc.declared ? 'declared' : 'inferred') : null,
    ...(part.stock !== undefined ? { stock: part.stock } : {}),
    ...(catalogPart !== undefined ? { catalog: catalogInfo(catalogPart) } : {}),
    ...(part.configuration !== undefined
      ? { configuration: { source: part.configuration.source, name: part.configuration.name } }
      : {}),
    instancePaths: [part.name],
    __density: density,
  };
}

/**
 * Compute BOM rows + totals + diagnostics for one Assembly. Pure over the
 * capture graph; each fabricated part is lowered once (`.lower()`) to read
 * its geometry.
 */
export async function computeBom(arm: Assembly, session: CaptureSession): Promise<BomResult> {
  const diagnostics: CompilerDiagnostic[] = [];
  const groups = new Map<string, BomRow & { __density: number | null }>();
  // Resolve `param(...)` refs against the live table: the sketch commands
  // stored on a sheet-metal root keep their authored ParamRefs, so the raw
  // records would flatten with `evaluated: 0` and report a zero-width blank
  // bbox while STEP/DXF use the true dimensions (#1789).
  const records = session.resolvedRecords();
  let item = 0;

  for (const part of arm.__parts()) {
    const measured = await measurePart(part, records);
    diagnostics.push(...bomDiagnosticsFor(part, measured.kind, measured.catalogPart, measured.density));

    const existing = groups.get(measured.groupKey);
    if (existing) {
      mergeBomGroup(existing, part, measured.density, measured.massGPerUnit, measured.proc);
      continue;
    }

    item += 1;
    groups.set(measured.groupKey, createBomRow(item, part, measured));
  }

  const rows: BomRow[] = Array.from(groups.values()).map((g) => {
    const { __density, ...row } = g;
    void __density;
    return row;
  });
  const partCount = rows.reduce((sum, r) => sum + r.quantity, 0);
  // Real, possibly-partial total: sums only rows with a known mass. `null`
  // only when NO row has a known mass — never silently zero-fills a gap.
  const massKnownTotal = rows.some((r) => r.massGTotal !== null)
    ? round(rows.reduce((sum, r) => sum + (r.massGTotal ?? 0), 0), 4)
    : null;

  return {
    rows,
    totals: { partCount, uniquePartCount: rows.length, totalMassG: massKnownTotal },
    diagnostics,
  };
}

const CSV_HEADER = [
  'item', 'name', 'quantity', 'kind', 'material', 'densityKgM3',
  'massGPerUnit', 'massGTotal',
  'bboxMinX', 'bboxMinY', 'bboxMinZ', 'bboxMaxX', 'bboxMaxY', 'bboxMaxZ',
  'process', 'stock', 'vendor', 'partNumber', 'license', 'source', 'instancePaths',
];

function csvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const s = String(value);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Same rows `computeBom` returns, serialized as CSV — the golden fixture
 *  for `export({ format: 'bom-csv' })`. */
export function bomToCsv(rows: readonly BomRow[]): string {
  const lines = [CSV_HEADER.join(',')];
  for (const r of rows) {
    lines.push([
      r.item, r.name, r.quantity, r.kind, r.material, r.density,
      r.massGPerUnit, r.massGTotal,
      r.bboxMm.min[0], r.bboxMm.min[1], r.bboxMm.min[2],
      r.bboxMm.max[0], r.bboxMm.max[1], r.bboxMm.max[2],
      r.process ?? '', r.stock !== undefined ? formatStockSpec(r.stock) : '',
      r.catalog?.vendor ?? '', r.catalog?.partNumber ?? '',
      r.catalog?.license ?? '', r.catalog?.source ?? '', r.instancePaths.join(';'),
    ].map(csvCell).join(','));
  }
  return `${lines.join('\n')}\n`;
}
