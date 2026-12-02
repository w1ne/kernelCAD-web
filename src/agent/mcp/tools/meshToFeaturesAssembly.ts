// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
// src/agent/mcp/tools/meshToFeaturesAssembly.ts
//
// `mesh_to_features({ assembly: true })`: a multi-object OBJ / 3MF / STEP
// becomes ONE assembly script. Each object runs through the single-part
// pipeline unchanged; a faithful part keeps its feature tree (params prefixed
// with the part name), any other part is emitted as its own facets through
// `lib.fromSTL` with a `reconstruct.assembly.part-unsupported` diagnostic —
// no features are invented for it. Relationships between parts (coaxial,
// planar contact, clearance) are measured and reported, never turned into
// mates. A coaxial hole / round-body pair with positive clearance between two
// parametric parts gets one shared clearance param, so editing the hole
// diameter regenerates the round part. A further bore the same round part
// sits in (a pin through a clevis and a link) follows the round part with
// its own clearance param, so that one edit regenerates every bore on it.

import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { withNextActions, type CompilerDiagnostic } from '../../../shared/diagnostics/diagnostic';
import { NEXT_ACTIONS } from '../../../shared/diagnostics/registry';
import { runScript } from '../../../composition/runScript';
import { initOcct, OcctBackend, analysisBodyOf } from '../../../kernel/backends/occt/occtBackend';
import { minDistanceBetweenShapes } from '../../../kernel/backends/occt/brepDistance';
import { importStepAssembly } from '../../../kernel/import/stepAssemblyImport';
import { wrappedShape } from '../../../modeling/runtime/brepDistance';
import { detectInterferences } from '../../../modeling/runtime/detectInterferences';
import { lowerScriptScene } from '../../script-runtime/checkInterference';
import { MeshParseError, detectMeshFormat, isStepSource, type MeshFormat, type TriangleSoup } from '../../reconstruct/meshIO';
import { sanitizePartName, soupToBinaryStl, splitMeshObjects, type NamedSoup } from '../../reconstruct/meshObjects';
import { addTurnedSteps, cylinderOnAxis, measureRelationships, partGeometry, relationToleranceMm, type AssemblyRelationship, type ClearanceRelationship, type CoaxialRelationship, type PartGeometry } from '../../reconstruct/assemblyRelations';
import { emitAssemblyScript, paramPrefixes, partParamName, type AssemblyPartSource, type FitLink } from '../../reconstruct/assemblyEmit';
import { reconstructFromSoup, type PassSummary, type ReconstructEvaluator, type ReconstructSuccess } from '../../reconstruct/reconstruct';
import type { AssumptionFact, AssumptionLedger } from '../../vision/ledger';
import { stepBytesToSoup } from './stepSoup';

export interface AssemblyRunOptions {
  bytes: Uint8Array;
  fileName?: string;
  format?: MeshFormat | 'step';
  out?: string;
  minIoU?: number;
  maxDeviationMm?: number;
  maxPasses?: number;
  weldToleranceMm?: number;
  maxTriangles: number;
  evaluate: ReconstructEvaluator;
  /** Base64 budget for embedding fallback meshes when `out` is absent; default MAX_EMBEDDED_FALLBACK_BASE64_BYTES. */
  maxEmbeddedBase64Bytes?: number;
}

/**
 * Without `out`, mesh-fallback parts are embedded in the returned script as
 * `data:model/stl;base64,...` literals, up to this much base64 in total.
 * Above it the script keeps relative paths and says the files were not written.
 */
export const MAX_EMBEDDED_FALLBACK_BASE64_BYTES = 8 * 1024 * 1024;

export interface AssemblyPartFidelity {
  verdict: string;
  volumeIoU: number;
  maxDeviationMm: number;
  rmsMm: number;
  /** Volume of the part's source mesh, mm³. */
  meshVolumeMm3: number;
  /** Volume of the rebuilt feature tree, mm³. */
  reconstructedVolumeMm3: number;
}

export interface AssemblyPartResult {
  name: string;
  sourceName: string;
  status: 'parametric' | 'mesh-fallback';
  triangles: number;
  fidelity?: AssemblyPartFidelity;
  features?: ReconstructSuccess['features'];
  /** Why a part fell back to its facets. */
  reason?: string;
  /** mesh-fallback: the STL the script loads, relative to the script; absent when the mesh is embedded in the script. */
  stl?: string;
  diagnostics: CompilerDiagnostic[];
}

export interface AssemblyFidelity {
  /** `faithful` only when every part is parametric and faithful. */
  verdict: 'faithful' | 'partial';
  /** Lowest volume IoU and largest deviations over the parts that have a measurement. */
  volumeIoU: number;
  maxDeviationMm: number;
  rmsMm: number;
  /** Part with the lowest volume IoU. */
  worstPart?: string;
  /** Part with the largest max deviation. */
  worstDeviationPart?: string;
  parametricParts: number;
  meshFallbackParts: number;
  /** Parts with a fidelity measurement; 0 means volumeIoU, maxDeviationMm and rmsMm are 0 placeholders, not measurements. */
  measuredParts: number;
}

export interface AssemblySuccess {
  ok: true;
  mode: 'assembly';
  script: string;
  ledger: AssumptionLedger;
  fidelity: AssemblyFidelity;
  parts: AssemblyPartResult[];
  relationships: AssemblyRelationship[];
  /** Shared clearance params emitted for coaxial fits between parametric parts. */
  fits: Array<FitLink & { measuredClearanceMm: number }>;
  diagnostics: CompilerDiagnostic[];
  source?: { format: 'step'; solidCount: number };
  written?: { script: string; ledger: string; parts: string[] };
}

export interface AssemblyFailure {
  ok: false;
  mode: 'assembly';
  error: string;
  errorCode: string;
  parts?: AssemblyPartResult[];
  diagnostics: CompilerDiagnostic[];
}

export type AssemblyResult = AssemblySuccess | AssemblyFailure;

function failure(error: string, code: CompilerDiagnostic['code'], hint: string, parts?: AssemblyPartResult[]): AssemblyFailure {
  return {
    ok: false,
    mode: 'assembly',
    error,
    errorCode: code,
    ...(parts ? { parts } : {}),
    diagnostics: withNextActions([{ target: 'export-occt', code, severity: 'error', message: error, hint, nextAction: NEXT_ACTIONS[code] }]),
  };
}

type Loaded = { objects: NamedSoup[]; source?: AssemblySuccess['source'] } | { failure: AssemblyFailure };

/**
 * Most objects assembly mode accepts. Every object gets up to four rebuild
 * passes and every pair of parts a relationship scan plus kernel interference
 * and distance queries, so the work grows with the square of the count.
 */
export const MAX_ASSEMBLY_OBJECTS = 64;

function tooManyObjects(count: number, where: string): AssemblyFailure {
  return failure(
    `mesh_to_features: assembly mode found ${count} objects in ${where}, over the limit of ${MAX_ASSEMBLY_OBJECTS}.`,
    'reconstruct.assembly.too-many-objects',
    `Split the scene into assemblies of at most ${MAX_ASSEMBLY_OBJECTS} objects, or merge small parts that do not need their own feature tree.`,
  );
}

function overBudget(triangles: number, maxTriangles: number): AssemblyFailure {
  return failure(`mesh_to_features: the assembly has ${triangles} triangles, over the ${maxTriangles} budget. Decimate the parts or raise maxTriangles.`, 'cli.invalid-args', 'Decimate the parts or raise maxTriangles.');
}

function bboxOf(positions: Float64Array): { min: number[]; max: number[] } {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k], positions[i + k]);
      max[k] = Math.max(max[k], positions[i + k]);
    }
  }
  return { min, max };
}

/** STEP product names matched to solids by world bounding box; undefined where no single occurrence matches. */
async function stepSolidNames(bytes: Uint8Array, boxes: Array<{ min: number[]; max: number[] }>): Promise<Array<string | undefined>> {
  try {
    const snap = await importStepAssembly(bytes, 'assembly.step');
    const defs = new Map(snap.definitions.map((d) => [d.id, d]));
    const occ = snap.occurrences.flatMap((o) => {
      const d = defs.get(o.definitionId);
      if (!d || d.solidCount !== 1) return [];
      const m = o.transform;
      const min = [Infinity, Infinity, Infinity];
      const max = [-Infinity, -Infinity, -Infinity];
      for (let c = 0; c < 8; c++) {
        const p = [c & 1 ? d.boundsMm.max[0] : d.boundsMm.min[0], c & 2 ? d.boundsMm.max[1] : d.boundsMm.min[1], c & 4 ? d.boundsMm.max[2] : d.boundsMm.min[2]];
        for (let r = 0; r < 3; r++) {
          const w = m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r];
          min[r] = Math.min(min[r], w);
          max[r] = Math.max(max[r], w);
        }
      }
      return [{ name: o.name, min, max }];
    });
    return boxes.map((b) => {
      const tol = Math.max(0.05, 1e-3 * Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]));
      const hits = occ.filter((o) => [0, 1, 2].every((k) => Math.abs(o.min[k] - b.min[k]) <= tol && Math.abs(o.max[k] - b.max[k]) <= tol));
      return hits.length === 1 ? hits[0].name : undefined;
    });
  } catch {
    return boxes.map(() => undefined);
  }
}

async function loadStepObjects(bytes: Uint8Array, maxTriangles: number): Promise<Loaded> {
  const first = await stepBytesToSoup(bytes, { solid: 0 });
  if (!first.ok) {
    // A single-solid file refuses `solid: 0` only when it cannot be read at all.
    return { failure: failure(`mesh_to_features: ${first.error}`, 'cli.invalid-args', 'Pass a readable STEP file with one solid per part.') };
  }
  const count = first.source.solidCount;
  // Each further solid re-reads and tessellates the file: refuse before that work.
  if (count > MAX_ASSEMBLY_OBJECTS) return { failure: tooManyObjects(count, 'the STEP file') };
  const soups: TriangleSoup[] = [first.soup];
  let triangles = first.soup.positions.length / 9;
  for (let i = 1; i < count; i++) {
    if (triangles > maxTriangles) return { failure: overBudget(triangles, maxTriangles) };
    const s = await stepBytesToSoup(bytes, { solid: i });
    if (!s.ok) return { failure: failure(`mesh_to_features: STEP solid ${i}: ${s.error}`, 'cli.invalid-args', 'Re-export the STEP with closed solids.') };
    soups.push(s.soup);
    triangles += s.soup.positions.length / 9;
  }
  const names = count > 1 ? await stepSolidNames(bytes, soups.map((s) => bboxOf(s.positions))) : [undefined];
  const used = new Set<string>();
  const objects = soups.map((soup, i) => {
    const sourceName = names[i] ?? `solid${i}`;
    const base = sanitizePartName(sourceName);
    let name = base;
    for (let k = 2; used.has(name); k++) name = `${base}_${k}`;
    used.add(name);
    return { sourceName, name, soup };
  });
  return { objects, source: { format: 'step', solidCount: count } };
}

async function loadObjects(opts: AssemblyRunOptions): Promise<Loaded> {
  const isStep = opts.format === 'step' || (opts.format === undefined && isStepSource(opts.fileName, opts.bytes));
  if (isStep) return loadStepObjects(opts.bytes, opts.maxTriangles);
  try {
    const format = (opts.format ?? detectMeshFormat(opts.fileName, opts.bytes)) as MeshFormat;
    return { objects: splitMeshObjects(opts.bytes, format, opts.maxTriangles) };
  } catch (e) {
    if (e instanceof MeshParseError) return { failure: failure(`mesh_to_features: ${e.message}`, 'cli.invalid-args', 'Pass an OBJ with one `o <name>` per part, a 3MF with one build item per part, or a multi-solid STEP.') };
    throw e;
  }
}

function fidelityOf(r: ReconstructSuccess): AssemblyPartFidelity {
  const f = r.fidelity;
  return { verdict: f.verdict, volumeIoU: f.volumeIoU, maxDeviationMm: f.maxDeviationMm, rmsMm: f.rmsMm, meshVolumeMm3: f.meshVolumeMm3, reconstructedVolumeMm3: f.reconstructedVolumeMm3 };
}

function fixed(v: number, d: number): string {
  return v.toFixed(d);
}

interface PartWork {
  result: AssemblyPartResult;
  object: NamedSoup;
  recon?: ReconstructSuccess;
}

async function reconstructPart(object: NamedSoup, opts: AssemblyRunOptions, label: string, stlRel: string): Promise<PartWork> {
  const triangles = object.soup.positions.length / 9;
  const r = await reconstructFromSoup(object.soup, opts.evaluate, {
    sourceName: `${label} object '${object.sourceName}'`,
    minIoU: opts.minIoU,
    maxDeviationMm: opts.maxDeviationMm,
    maxPasses: opts.maxPasses,
    weldToleranceMm: opts.weldToleranceMm,
    // Bores stay on the axes they share with other parts when an outer dimension is edited.
    anchorHoles: true,
  });
  if (r.ok && r.fidelity.verdict === 'faithful') {
    return {
      object,
      recon: r,
      result: { name: object.name, sourceName: object.sourceName, status: 'parametric', triangles, fidelity: fidelityOf(r), features: r.features, diagnostics: r.diagnostics },
    };
  }
  const reason = r.ok
    ? `the rebuilt feature tree is ${r.fidelity.verdict}: volume IoU ${fixed(r.fidelity.volumeIoU, 4)} (needs >= ${r.fidelity.thresholds.minIoU}), max deviation ${fixed(r.fidelity.maxDeviationMm, 3)} mm (needs <= ${fixed(r.fidelity.thresholds.maxDeviationMm, 3)} mm)${r.unmatchedRegions.length > 0 ? `, ${r.unmatchedRegions.length} unmatched surface region(s)` : ''}`
    : `no editable feature tree: ${r.error.replace(/^mesh_to_features: /, '').replace(/\.\s*Leave the mesh as lib\.fromSTL or lib\.fromSTEP\.?$/, '').replace(/\.$/, '')}${bestPassNote(r.passes)}`;
  const diag: CompilerDiagnostic = {
    target: 'export-occt',
    code: 'reconstruct.assembly.part-unsupported',
    severity: 'warn',
    message: `Part '${object.name}' is emitted as its source facets (lib.fromSTL), not as features: ${reason}.`,
    hint: 'The part keeps its exact mesh shape but has no editable params. Model it by hand, or replace it with a lib.fromSTEP vendor part, if it must be edited.',
    nextAction: NEXT_ACTIONS['reconstruct.assembly.part-unsupported'],
  };
  return {
    object,
    result: {
      name: object.name,
      sourceName: object.sourceName,
      status: 'mesh-fallback',
      triangles,
      ...(r.ok ? { fidelity: fidelityOf(r) } : {}),
      reason,
      stl: stlRel,
      diagnostics: [diag, ...r.diagnostics],
    },
  };
}

/** The best measured pass of a refused rebuild, so the reason still carries IoU and deviation. */
function bestPassNote(passes: PassSummary[] | undefined): string {
  const measured = (passes ?? []).filter((p) => p.volumeIoU !== undefined && p.maxDeviationMm !== undefined);
  if (measured.length === 0) return '';
  const best = measured.reduce((a, b) => (b.volumeIoU! > a.volumeIoU! ? b : a));
  return ` (best pass: ${best.verdict ?? 'unclassified'}, volume IoU ${fixed(best.volumeIoU!, 4)}, max deviation ${fixed(best.maxDeviationMm!, 3)} mm)`;
}

const RADIUS_PARAM = /^(radius|step\d+Radius|block\d+Radius)$/;
const DIAMETER_PARAM = /^(?!.*Counterbore).+Diameter$/;

/** The unique param of a part whose value matches a measured size, or undefined. */
function matchParam(work: PartWork, pattern: RegExp, value: number): string | undefined {
  const tol = Math.max(0.05, 0.01 * value);
  const hits = (work.recon?.features.params ?? []).filter((p) => pattern.test(p.name) && Math.abs(p.value - value) <= tol);
  return hits.length === 1 ? hits[0].name : undefined;
}

/**
 * Whether every bore of the hole part that the diameter param can drive lies
 * on the shared axis: a param shared by bores elsewhere (`crossHoles2Diameter`
 * for two parallel bores) must not follow a round part that sits in one.
 */
function allBoresOnAxis(geometry: PartGeometry | undefined, holeValue: number, r: CoaxialRelationship, tol: number): boolean {
  if (!geometry) return false;
  const dTol = Math.max(0.05, 0.01 * holeValue);
  const bores = geometry.cylinders.filter((c) => c.concave && Math.abs(2 * c.radius - holeValue) <= dTol);
  return bores.length > 0 && bores.every((c) => cylinderOnAxis(c, r.axis, r.point, tol));
}

function findFits(works: PartWork[], rels: AssemblyRelationship[], geometries: PartGeometry[]): Array<FitLink & { measuredClearanceMm: number }> {
  const byName = new Map(works.map((w) => [w.result.name, w]));
  const geometryOf = new Map(geometries.map((g) => [g.name, g]));
  const tol = relationToleranceMm(geometries);
  const fits: Array<FitLink & { measuredClearanceMm: number }> = [];
  const roundTaken = new Set<string>();
  const coaxial = rels
    .filter((r): r is CoaxialRelationship => r.kind === 'coaxial' && (r.radialClearanceMm ?? 0) > 0 && r.axialOverlapMm > 0)
    // The tightest fit first: a round body is linked to the hole it sits in, not to a looser coaxial bore.
    .sort((a, b) => a.radialClearanceMm! - b.radialClearanceMm! || b.axialOverlapMm - a.axialOverlapMm);
  const pairs = coaxial.flatMap((r) => {
    const holeIsA = r.surfaceA === 'hole';
    const hole = byName.get(holeIsA ? r.a : r.b);
    const round = byName.get(holeIsA ? r.b : r.a);
    if (!hole?.recon || !round?.recon) return [];
    const holeParam = matchParam(hole, DIAMETER_PARAM, holeIsA ? r.diameterAMm : r.diameterBMm);
    const roundParam = matchParam(round, RADIUS_PARAM, (holeIsA ? r.diameterBMm : r.diameterAMm) / 2);
    if (!holeParam || !roundParam) return [];
    const hv = hole.recon.features.params.find((p) => p.name === holeParam)!.value;
    const rv = round.recon.features.params.find((p) => p.name === roundParam)!.value;
    const value = Math.round((hv / 2 - rv) * 1e6) / 1e6;
    if (!(value > 0)) return [];
    return [{ r, hole, round, holeParam, roundParam, hv, value, holeKey: `${hole.result.name}.${holeParam}`, roundKey: `${round.result.name}.${roundParam}` }];
  });
  const push = (kind: FitLink['kind'], p: (typeof pairs)[number]) =>
    fits.push({
      name: `fit${fits.length + 1}Clearance`,
      kind,
      holePart: p.hole.result.name,
      holeParam: p.holeParam,
      roundPart: p.round.result.name,
      roundParam: p.roundParam,
      value: p.value,
      measuredClearanceMm: p.r.radialClearanceMm!,
    });
  // Leaders: each round part follows the tightest hole it sits in.
  const leaders = new Set<string>();
  for (const p of pairs) {
    if (roundTaken.has(p.roundKey)) continue;
    roundTaken.add(p.roundKey);
    leaders.add(p.holeKey);
    push('round-follows-hole', p);
  }
  // Followers: a further bore a driven round part sits in follows that round
  // part. A leader hole never follows (that would be a cycle) and a bore
  // follows at most one round part.
  const followers = new Set<string>();
  for (const p of pairs) {
    if (!roundTaken.has(p.roundKey) || leaders.has(p.holeKey) || followers.has(p.holeKey)) continue;
    if (!allBoresOnAxis(geometryOf.get(p.hole.result.name), p.hv, p.r, tol)) continue;
    followers.add(p.holeKey);
    push('hole-follows-round', p);
  }
  return fits;
}

/** Evaluate the assembly script; clearance relationships from the exact solids. */
async function evaluateAssembly(
  script: string,
  scriptDir: string,
  names: string[],
): Promise<{ ok: true; clearances: ClearanceRelationship[] } | { ok: false; error: string; errorCode: string }> {
  await initOcct();
  let run;
  try {
    run = await runScript({ code: script, fileName: join(scriptDir, 'assembly.kcad.ts'), scriptDir });
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e), errorCode: 'cli.script-exception' };
  }
  const { scene, diagnostics } = await lowerScriptScene(run);
  const fatal = diagnostics.find((d) => d.severity === 'error');
  if (fatal) return { ok: false, error: `${fatal.code}: ${fatal.message}`, errorCode: fatal.code };
  if (!scene) return { ok: false, error: 'the assembly script did not return an assembly model.', errorCode: 'export.no-shape' };
  const interference = detectInterferences(scene, 0.01, new Set(), []);
  const parts = scene.parts.filter((p) => names.includes(p.name));
  const clearances: ClearanceRelationship[] = [];
  for (let i = 0; i < parts.length; i++) {
    for (let j = i + 1; j < parts.length; j++) {
      const a = parts[i], b = parts[j];
      const hit = interference.pairs.find((p) => (p.a === a.name && p.b === b.name) || (p.a === b.name && p.b === a.name));
      const rel: ClearanceRelationship = { kind: 'clearance', a: a.name, b: b.name, interference: hit !== undefined };
      if (hit) rel.overlapVolumeMm3 = Math.round(hit.volumeMm3 * 1e4) / 1e4;
      if (a.shape instanceof OcctBackend && b.shape instanceof OcctBackend) {
        const pa = (analysisBodyOf(a.shape) as OcctBackend).located(a.worldTransform);
        const pb = (analysisBodyOf(b.shape) as OcctBackend).located(b.worldTransform);
        try {
          const d = minDistanceBetweenShapes(wrappedShape(pa), wrappedShape(pb));
          if (d !== undefined && Number.isFinite(d)) rel.minDistanceMm = Math.round(d * 1e6) / 1e6;
          else rel.unmeasured = 'the kernel distance query did not converge';
        } finally {
          pa.dispose();
          pb.dispose();
        }
      } else {
        rel.unmeasured = 'a part has no B-rep';
      }
      if (interference.uncheckedPairs.some((p) => (p.a === a.name && p.b === b.name) || (p.a === b.name && p.b === a.name))) {
        rel.unmeasured = 'the overlap probe skipped this pair';
      }
      clearances.push(rel);
    }
  }
  return { ok: true, clearances };
}

function relationshipStatement(r: AssemblyRelationship): string {
  switch (r.kind) {
    case 'coaxial':
      return `${r.a} (${r.surfaceA} Ø${r.diameterAMm}) and ${r.b} (${r.surfaceB} Ø${r.diameterBMm}) share an axis: angle ${r.axisAngleDeg}°, offset ${r.axisOffsetMm} mm, axial overlap ${r.axialOverlapMm} mm${r.radialClearanceMm !== undefined ? `, radial clearance ${r.radialClearanceMm} mm` : ''}. Measured from the mesh; not a mate.`;
    case 'planar-contact':
      return `${r.a} and ${r.b} have opposite-facing planar faces ${r.gapMm} mm apart (normal [${r.normalA.join(', ')}]), footprint overlap ${r.footprintOverlapMm2} mm². Measured from the mesh; not a mate.`;
    case 'clearance':
      return r.unmeasured
        ? `${r.a} / ${r.b}: clearance not measured (${r.unmeasured}).`
        : r.interference
          ? `${r.a} and ${r.b} interfere: common volume ${r.overlapVolumeMm3} mm³ in the evaluated assembly.`
          : `${r.a} and ${r.b} are ${r.minDistanceMm} mm apart at the closest point in the evaluated assembly.`;
  }
}

function buildLedger(works: PartWork[], rels: AssemblyRelationship[], fits: AssemblySuccess['fits'], prefixes: ReadonlyMap<string, string>): AssumptionLedger {
  const facts: AssumptionFact[] = [];
  for (const w of works) {
    if (!w.recon) {
      facts.push({
        id: `${w.result.name}.mesh-fallback`,
        statement: `Part '${w.result.name}' is its source facets (lib.fromSTL): ${w.result.reason}.`,
        kind: 'missing',
        evidence: { source: 'mesh' },
        confidence: 0,
        resolution: 'open',
      });
      continue;
    }
    const params = new Set(w.recon.features.params.map((p) => p.name));
    for (const f of w.recon.ledger.facts) {
      // A fit-driven param has no param() of its own: its fact is not a set_param target.
      const driver = fits.find((x) => (x.kind === 'round-follows-hole' ? x.roundPart === w.result.name && x.roundParam === f.id : x.holePart === w.result.name && x.holeParam === f.id));
      if (driver) {
        facts.push({ ...f, id: `${w.result.name}.${f.id}`, statement: `[${w.result.name}] ${f.statement} Driven by ${driver.name} in the assembly; it has no param of its own.` });
        continue;
      }
      // Param facts keep the param name, so resolve_assumptions still yields set_param overrides.
      const id = params.has(f.id) ? partParamName(prefixes.get(w.result.name)!, f.id) : `${w.result.name}.${f.id}`;
      facts.push({ ...f, id, statement: `[${w.result.name}] ${f.statement}` });
    }
  }
  rels.forEach((r, i) => {
    facts.push({
      id: `relationship.${i + 1}.${r.kind}`,
      statement: relationshipStatement(r),
      kind: 'measured',
      evidence: { source: 'mesh' },
      value: r,
      confidence: 1,
      resolution: 'open',
    });
  });
  for (const f of fits) {
    const leader = fits.find((x) => x.kind === 'round-follows-hole' && x.roundPart === f.roundPart && x.roundParam === f.roundParam);
    const editPoint = leader ? `${leader.holePart}.${leader.holeParam} (which ${f.roundPart}.${f.roundParam} follows through ${leader.name})` : `${f.roundPart}.${f.roundParam}`;
    const statement = f.kind === 'round-follows-hole'
      ? `Derived relationship: ${f.roundPart}.${f.roundParam} = ${f.holePart}.${f.holeParam} / 2 - ${f.name}. Param values give ${f.value} mm; the mesh cylinders measure ${f.measuredClearanceMm} mm radial clearance. Editing the hole diameter regenerates ${f.roundPart}.`
      : `Derived relationship: ${f.holePart}.${f.holeParam} = 2 * (${f.roundPart}.${f.roundParam} + ${f.name}). Param values give ${f.value} mm; the mesh cylinders measure ${f.measuredClearanceMm} mm radial clearance. ${f.holePart}.${f.holeParam} has no param of its own: editing ${editPoint} regenerates the ${f.holePart} bore.`;
    facts.push({
      id: f.name,
      statement,
      kind: 'inferred',
      evidence: { source: 'mesh' },
      value: f.value,
      confidence: 1,
      resolution: 'open',
    });
  }
  return { facts, unresolvedCount: facts.filter((f) => f.resolution === 'open').length };
}

export function aggregateFidelity(parts: AssemblyPartResult[]): AssemblyFidelity {
  const measured = parts.filter((p) => p.fidelity);
  const pick = (better: (a: AssemblyPartFidelity, b: AssemblyPartFidelity) => boolean) =>
    measured.reduce<AssemblyPartResult | undefined>((w, p) => (!w || better(p.fidelity!, w.fidelity!) ? p : w), undefined);
  const byIoU = pick((a, b) => a.volumeIoU < b.volumeIoU);
  const byDev = pick((a, b) => a.maxDeviationMm > b.maxDeviationMm);
  const parametric = parts.filter((p) => p.status === 'parametric').length;
  // With no measured part the three values are 0 placeholders (measuredParts 0), finite so the JSON keeps numbers.
  return {
    verdict: parametric === parts.length ? 'faithful' : 'partial',
    volumeIoU: byIoU ? byIoU.fidelity!.volumeIoU : 0,
    maxDeviationMm: byDev ? byDev.fidelity!.maxDeviationMm : 0,
    rmsMm: measured.length > 0 ? Math.max(...measured.map((p) => p.fidelity!.rmsMm)) : 0,
    ...(byIoU ? { worstPart: byIoU.name } : {}),
    ...(byDev ? { worstDeviationPart: byDev.name } : {}),
    parametricParts: parametric,
    meshFallbackParts: parts.length - parametric,
    measuredParts: measured.length,
  };
}

function stemOf(out: string | undefined, fileName: string | undefined): string {
  // basename on both: a caller-supplied fileName must not steer the fallback STL directory.
  const from = basename(out ?? fileName ?? 'assembly');
  return from.replace(/(\.kcad)?\.ts$/, '').replace(/\.(obj|3mf|step|stp|stl)$/i, '') || 'assembly';
}

/** Measured cylinders and planes of a part; a rebuilt revolve adds its turned steps as round bodies. */
function geometryOf(w: PartWork): PartGeometry {
  const g = partGeometry(w.object.name, w.object.soup);
  const f = w.recon?.features;
  if (f?.body === 'revolve') {
    const measured = new Map(f.params.map((p) => [p.name, p.measured]));
    const steps = f.bodyBlocks === 1
      ? [{ radius: measured.get('radius'), height: measured.get('height') }]
      : Array.from({ length: f.bodyBlocks }, (_, k) => ({ radius: measured.get(`step${k + 1}Radius`), height: measured.get(`step${k + 1}Height`) }));
    if (steps.every((s) => s.radius !== undefined && s.height !== undefined)) {
      addTurnedSteps(g, w.object.soup, f.extrusionAxis, steps as Array<{ radius: number; height: number }>);
    }
  }
  return g;
}

function refuseObjects(objects: NamedSoup[], opts: AssemblyRunOptions): AssemblyFailure | undefined {
  if (objects.length < 2) {
    return failure(
      `mesh_to_features: assembly mode found ${objects.length} object in ${opts.fileName ?? 'the input'}${objects[0] ? ` ('${objects[0].sourceName}')` : ''}; an assembly needs at least two named objects.`,
      'reconstruct.assembly.single-object',
      'Drop `assembly` to rebuild the single part, or export each part as its own object (OBJ `o <name>`, one 3MF build item, or one STEP solid per part).',
    );
  }
  if (objects.length > MAX_ASSEMBLY_OBJECTS) return tooManyObjects(objects.length, opts.fileName ?? 'the input');
  const triangles = objects.reduce((n, o) => n + o.soup.positions.length / 9, 0);
  if (triangles > opts.maxTriangles) return overBudget(triangles, opts.maxTriangles);
  return undefined;
}

function partSource(w: PartWork, embedded: ReadonlyMap<string, string> | undefined): AssemblyPartSource {
  const { name, sourceName } = w.result;
  if (!w.recon) return { status: 'mesh-fallback', name, sourceName, stlPath: embedded?.get(name) ?? w.result.stl!, note: `${w.result.reason}.` };
  const f = w.recon.fidelity;
  return { status: 'parametric', name, sourceName, script: w.recon.script, note: `${w.recon.features.body} body, volume IoU ${fixed(f.volumeIoU, 4)}, max deviation ${fixed(f.maxDeviationMm, 3)} mm.` };
}

/**
 * Per-part fallback warnings, plus how the returned script reaches the
 * fallback meshes: written beside `out` (nothing more), embedded, or not
 * written at all.
 */
function assemblyDiagnostics(works: PartWork[], written: boolean, stls: ReadonlyMap<string, Uint8Array>, embedded: boolean): CompilerDiagnostic[] {
  const parts = works.flatMap((w) => w.result.diagnostics.filter((d) => d.code === 'reconstruct.assembly.part-unsupported'));
  if (written) return withNextActions(parts);
  return withNextActions([...parts, ...(embedded ? fallbackEmbedded(stls) : fallbackNotWritten(works))]);
}

/** The fallback meshes are inside the returned script: it evaluates with no files beside it. */
function fallbackEmbedded(stls: ReadonlyMap<string, Uint8Array>): CompilerDiagnostic[] {
  if (stls.size === 0) return [];
  const names = [...stls.keys()];
  const bytes = [...stls.values()].reduce((n, b) => n + base64Length(b.byteLength), 0);
  return [{
    target: 'export-occt',
    code: 'reconstruct.assembly.fallback-embedded',
    severity: 'info',
    message: `The returned script embeds ${names.length} mesh-fallback part(s) (${names.join(', ')}) as data:model/stl;base64 literals, ${bytes} bytes of base64 in total: no \`out\` path was given, so the script carries the meshes and evaluates on its own.`,
    hint: 'Nothing to fix. Pass `out` to write the meshes as STL files beside the script instead, or replace a literal with lib.fromSTEP / a hand-modelled part.',
    nextAction: NEXT_ACTIONS['reconstruct.assembly.fallback-embedded'],
  }];
}

/** The fallback STLs lived only for the evaluation: the returned script cannot load them. */
function fallbackNotWritten(works: PartWork[]): CompilerDiagnostic[] {
  const names = works.filter((w) => !w.recon).map((w) => w.result.name);
  if (names.length === 0) return [];
  return [{
    target: 'export-occt',
    code: 'reconstruct.assembly.fallback-not-written',
    severity: 'warn',
    message: `The returned script loads ${names.length} mesh-fallback part(s) (${names.join(', ')}) from STL files that were not written: no \`out\` path was given, and the meshes are too large to embed in the script, so they lived only in a scratch directory for the evaluation.`,
    hint: 'Locally, run again with `out` to write the script, the ledger and the part STLs together. On the hosted server, upload each part mesh (request_upload -> asset:<id>) and replace its lib.fromSTL literal with that asset:<id>.',
    nextAction: NEXT_ACTIONS['reconstruct.assembly.fallback-not-written'],
  }];
}

const base64Length = (bytes: number): number => 4 * Math.ceil(bytes / 3);

/** Binary STL of each mesh-fallback part, by part name: the one source of the bytes written or embedded. */
function fallbackStls(works: PartWork[]): Map<string, Uint8Array> {
  return new Map(works.filter((w) => !w.recon).map((w) => [w.result.name, soupToBinaryStl(w.object.soup)]));
}

/** `data:` URI per fallback part, or undefined when their base64 together exceeds `limit`. */
function embedStls(stls: ReadonlyMap<string, Uint8Array>, limit: number): Map<string, string> | undefined {
  const total = [...stls.values()].reduce((n, b) => n + base64Length(b.byteLength), 0);
  if (total > limit) return undefined;
  return new Map([...stls].map(([name, b]) => [name, `data:model/stl;base64,${Buffer.from(b).toString('base64')}`]));
}

interface FallbackMeshes {
  /** Binary STL per fallback part. */
  stls: Map<string, Uint8Array>;
  /** `data:` URI per fallback part, when the meshes are embedded in the script. */
  embedded?: Map<string, string>;
  /** The STLs the script loads from disk: all of them, or none when embedded. */
  onDisk: Map<string, Uint8Array>;
}

/**
 * The fallback meshes and, without `out` and within the embed limit, their
 * `data:` URIs; an embedded part then reports no `stl` path.
 */
function fallbackMeshes(works: PartWork[], opts: AssemblyRunOptions): FallbackMeshes {
  const stls = fallbackStls(works);
  if (opts.out !== undefined) return { stls, onDisk: stls };
  const embedded = embedStls(stls, opts.maxEmbeddedBase64Bytes ?? MAX_EMBEDDED_FALLBACK_BASE64_BYTES);
  if (!embedded) return { stls, onDisk: stls };
  for (const w of works) delete w.result.stl;
  return { stls, embedded, onDisk: new Map() };
}

/** Write each mesh-fallback part's facets to `<dir>/<stem>.parts/<name>.stl`. */
async function writeFallbackStls(stls: ReadonlyMap<string, Uint8Array>, dir: string, stem: string): Promise<string[]> {
  if (stls.size > 0) await mkdir(join(dir, `${stem}.parts`), { recursive: true });
  const paths: string[] = [];
  for (const [name, bytes] of stls) {
    const p = join(dir, `${stem}.parts`, `${name}.stl`);
    await writeFile(p, bytes);
    paths.push(p);
  }
  return paths;
}

async function writeScriptAndLedger(scriptPath: string, script: string, ledger: AssumptionLedger): Promise<{ ledger: string } | AssemblyFailure> {
  const ledgerPath = scriptPath.replace(/(\.kcad)?\.ts$/, '') + '.ledger.json';
  try {
    await writeFile(scriptPath, script, 'utf8');
    await writeFile(ledgerPath, JSON.stringify(ledger, null, 2) + '\n', 'utf8');
  } catch (e) {
    return failure(`mesh_to_features: could not write ${scriptPath}: ${e instanceof Error ? e.message : String(e)}`, 'cli.file-write', 'Check that the output directory is writable.');
  }
  return { ledger: ledgerPath };
}

export async function meshToFeaturesAssembly(opts: AssemblyRunOptions): Promise<AssemblyResult> {
  const loaded = await loadObjects(opts);
  if ('failure' in loaded) return loaded.failure;
  const { objects, source } = loaded;
  const refused = refuseObjects(objects, opts);
  if (refused) return refused;
  const stem = stemOf(opts.out, opts.fileName);
  const label = opts.fileName ?? 'inline data';
  const works: PartWork[] = [];
  for (const o of objects) works.push(await reconstructPart(o, opts, label, `./${stem}.parts/${o.name}.stl`));
  const geometries = works.map(geometryOf);
  const measured = measureRelationships(geometries);
  const fits = findFits(works, measured, geometries);
  const parts = works.map((w) => w.result);
  const fidelity = aggregateFidelity(parts);
  const verdictLine = `${parts.length} parts: ${fidelity.parametricParts} parametric, ${fidelity.meshFallbackParts} mesh-fallback; assembly verdict ${fidelity.verdict} (lowest volume IoU ${fixed(fidelity.volumeIoU, 4)} on ${fidelity.worstPart ?? 'none'}, largest max deviation ${fixed(fidelity.maxDeviationMm, 3)} mm on ${fidelity.worstDeviationPart ?? 'none'}).`;
  const prefixes = paramPrefixes(works.map((w) => ({ name: w.result.name, params: (w.recon?.features.params ?? []).map((p) => p.name) })));

  // Mesh-fallback parts are STL files written beside `out`. Without `out`
  // they are embedded as data: URIs so the returned script is
  // self-contained; over the size limit they go to a scratch directory that
  // only lives for the evaluation. Either way the script evaluated below is
  // the script returned (bar the relationship comments), with the same
  // bytes, so the measured relationships describe the returned geometry.
  const scriptPath = opts.out !== undefined ? resolve(opts.out) : undefined;
  const { stls, embedded, onDisk } = fallbackMeshes(works, opts);
  const emitInput = { assemblyName: stem, sourceName: label, verdictLine, parts: works.map((w) => partSource(w, embedded)), fits, prefixes };
  const scratch = scriptPath === undefined ? await mkdtemp(join(tmpdir(), 'kcad-mesh-assembly-')) : undefined;
  try {
    const scriptDir = scriptPath !== undefined ? dirname(scriptPath) : scratch!;
    const stlPaths = await writeFallbackStls(onDisk, scriptDir, stem);
    const evaluated = await evaluateAssembly(emitAssemblyScript({ ...emitInput, relationships: measured }), scriptDir, parts.map((p) => p.name));
    if (!evaluated.ok) {
      return failure(`mesh_to_features: the emitted assembly script does not evaluate: ${evaluated.error}`, 'cli.script-exception', 'Report this: every part script evaluated on its own, so the composition is at fault.', parts);
    }
    const relationships: AssemblyRelationship[] = [...measured, ...evaluated.clearances];
    const script = emitAssemblyScript({ ...emitInput, relationships });
    const ledger = buildLedger(works, relationships, fits, prefixes);
    const diagnostics = assemblyDiagnostics(works, scriptPath !== undefined, stls, embedded !== undefined);
    const result: AssemblySuccess = { ok: true, mode: 'assembly', script, ledger, fidelity, parts, relationships, fits, diagnostics, ...(source ? { source } : {}) };
    if (scriptPath === undefined) return result;
    const written = await writeScriptAndLedger(scriptPath, script, ledger);
    if ('ok' in written) return written;
    result.written = { script: scriptPath, ledger: written.ledger, parts: stlPaths };
    return result;
  } finally {
    if (scratch) await rm(scratch, { recursive: true, force: true });
  }
}
