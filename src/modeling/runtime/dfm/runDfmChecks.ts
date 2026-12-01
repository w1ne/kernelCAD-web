// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
// src/modeling/runtime/dfm/runDfmChecks.ts
//
// W3 Task 7 — DFM gate orchestrator. Binds the gates declared by the
// model's LAST `dfmSpec({...})` record to the built model's parts and runs
// the three enforcement primitives:
//
//   - `checkClearance` (Task 4): every unordered part pair of the resolved
//     assembly scene vs `minClearance`, with `ignore`d pairs and fastened
//     mate pairs (derived from `Assembly.__mates()`) exempt. Articulated
//     mates are also exempt unless the declaration opts into measuring them.
//     Runs ONLY for
//     assembly models — a single shape has no part pairs.
//   - `checkMinWall` (Task 5): per printed part, when `minWall` is set.
//   - `analyzeVoids` (Task 6): per printed part, ALWAYS — undeclared
//     sealed cavities must be caught even when nothing else is declared.
//     Mouth counting runs only for parts with a declared non-sealed
//     channel (analyzeVoids' zero-cost path otherwise).
//   - `checkFdmPrintability`: per printed part, when the spec declares
//     `process: 'fdm'` — overhangs/bridges, nozzle-relative walls and
//     features, bed contact, bed fit, and the orientation ranking, in the
//     part-local frame (the frame the part is printed in). Shares the part's
//     mesh + BVH with min-wall and voids.
//   - `checkMouldability`: per moulded part, when the spec declares
//     `process: 'moulding'` — draft and undercuts against the pull
//     direction, thin walls, the thickest section, and sharp internal
//     corners, in the part-local frame. Shares the same mesh + BVH.
//
// Part resolution: the LAST record whose lowered shape is a SceneBackend
// wins (assembly scripts); single-shape scripts fall back to
// `model.rootShape ?? model.tailShape` as one pseudo-part named 'shape' —
// the same name `dfmSpec.channels[].part` documents for them.
//
// Exclusion: `dfmSpec.exclude` entries (literal names or trailing-'*'
// prefix globs; shape guaranteed by capture-time validation) skip min-wall
// and void checks — those gates are about PRINTED geometry. Excluded parts
// still participate in clearance: a vendor part 0.2 mm from a printed part
// is a real assembly problem unless the pair is ignored or mated.
//
// Resilience: a kernel failure anywhere in one part's mesh / min-wall /
// void pipeline downgrades to a warn `feature.kernel-failed` diagnostic and
// the sweep continues — one broken part never hides findings on the others
// (the checkClearance stance). Pairs checkClearance could not measure
// (including pairs touching a part whose up-front clone/transform failed)
// keep their 'unknown' status in `clearance[]` and their warn diagnostics
// in `diagnostics` — they are never silently dropped. Contract: 'unknown'
// pairs and kernel-failed parts stay WARN severity — they surface in the
// report and the CLI summary but do NOT flip the gate's exit code; a
// --strict mode that fails on unknowns is a recorded follow-up.
//
// Frames: min-wall and void topology are COMPUTED on each part's
// local-frame mesh (correct and cheap — thickness and topology are
// rigid-motion invariant), but every location REPORTED in `diagnostics` is
// mapped through the part's FK worldTransform first, so all coordinates in
// the diagnostics array share one world frame with clearance. The raw
// `walls[]` / `voids[]` result structs keep part-LOCAL coordinates (see
// DfmCheckReport).
//
// Diagnostics: one per thin-wall cluster, one per violated clearance pair,
// one error `assembly.interference.overlap` per overlapping ('interfering')
// pair — the overlap ANALYSIS itself belongs to the interference gate, but
// the DFM gate must not pass silently over overlapping parts — one per
// undeclared sealed void, one per channel-openings mismatch (including
// over-declared sealed channels exposed by `detectedSealedVoidCount`).
// Severity, hint, and nextAction come from DIAGNOSTIC_REGISTRY (the dfm.*
// W3 gate codes plus the shared interference code). Per-phase wall time
// lands in `timings` as perf evidence for the CLI/MCP surfaces (Task 8).

import type { BuiltModel } from '../../buildModel';
import type { FeatureRecord } from '../../../shared/intent/featureRecord';
import type { DfmFdmMetadata, DfmMouldingMetadata, DfmSpecMetadata } from '../../../shared/intent/dfmSpecRecord';
import type { CompilerDiagnostic, DiagnosticCode } from '../../../shared/diagnostics/diagnostic';
import { DIAGNOSTIC_REGISTRY } from '../../../shared/diagnostics/registry';
import { isSceneBackend, type SceneBackend } from '../../../kernel/backends/sceneBackend';
import { meshShapeForExport, type OcctBackend } from '../../../kernel/backends/occt/occtBackend';
import type { ShapeBackend } from '../../../kernel/backends/backend';
import type { Assembly } from '../../capture/assembly';
import { pairKey } from '../detectInterferences';
import { parseConnectorRef } from '../../mates/mate';
import { Transform } from '../../../shared/runtime/se3';
import { checkClearance, type ClearancePairReport } from './clearance';
import { checkMinWall, MAX_REPORTED_CLUSTERS, type MinWallResult } from './minWall';
import { analyzeVoids, type VoidTopologyResult } from './voidTopology';
import { TriangleBvh, type DfmMesh } from './meshBvh';
import { checkFdmPrintability, type FdmPartReport } from './fdmCheck';
import { checkMouldability, type MouldingPartReport } from './mouldingCheck';
import { checkIfLatticePart, type LatticeDfmResult } from './latticeCheck';
import { isMeshBackend } from '../../../kernel/backends/meshBackend';

export interface DfmCheckReport {
  /** Every part pair of the scene with its measured status — including
   *  'unknown' (kernel-failed) pairs, which must stay visible. Empty for
   *  single-shape models and when minClearance is not declared. Distances
   *  are world-frame (parts measured under their FK worldTransforms). */
  clearance: ClearancePairReport[];
  /** Min-wall results per printed (non-excluded) part; empty when minWall
   *  is not declared. Cluster locations are part-LOCAL — the frame the mesh
   *  was computed in; apply the part's worldTransform for world coords. The
   *  matching diagnostics already report the same spots in world frame. */
  walls: { part: string; result: MinWallResult }[];
  /** Void/channel topology per printed part — always populated (sealed-void
   *  detection is unconditional). Void/mouth/seed locations are part-LOCAL
   *  (same convention as `walls`); the matching diagnostics report them in
   *  world frame. */
  voids: { part: string; result: VoidTopologyResult }[];
  /** FDM printability per printed part; present only when the spec declares
   *  `process: 'fdm'`. Overhang bboxes, wall and feature locations are
   *  part-LOCAL (the print frame); the matching diagnostics report world
   *  frame. */
  fdm?: { part: string; result: FdmPartReport }[];
  /** Injection-moulding check per moulded part; present only when the spec
   *  declares `process: 'moulding'`. Face, wall, section and corner
   *  locations are part-LOCAL; the matching diagnostics report world frame. */
  moulding?: { part: string; result: MouldingPartReport }[];
  /** Lattice (mesh-solid) parts: measured wall vs the printable minimum.
   *  These parts skip the generic min-wall / void / FDM probes. */
  lattices?: LatticeDfmResult[];
  /** ALL locations embedded in diagnostic messages are WORLD-frame: each
   *  part's FK worldTransform is applied before formatting (identity for
   *  single-shape models), so they compose with clearance findings on
   *  transformed assemblies. */
  diagnostics: CompilerDiagnostic[];
  /** Per-phase wall time (ms): 'clearance', 'mesh', 'walls', 'voids', 'fdm', 'moulding'
   *  (each present only when the phase ran) and 'total'. Perf evidence, surfaced
   *  in --json by Task 8. */
  timings: Record<string, number>;
}

/** Resolve the dfmSpec metadata governing a record list: the LAST 'dfmSpec'
 *  record wins (same convention as setRenderEnvironment). */
export function findDfmSpec(records: readonly FeatureRecord[]): DfmSpecMetadata | undefined {
  for (let i = records.length - 1; i >= 0; i--) {
    if (records[i].kind === 'dfmSpec') {
      return records[i].metadata as unknown as DfmSpecMetadata;
    }
  }
  return undefined;
}

/**
 * Run every gate declared by the model's dfmSpec. Returns `undefined` when
 * the model declares no dfmSpec — the DFM gates are opt-in. See the module
 * header for part resolution, exclusion, and resilience semantics.
 */
export async function runDfmChecksOnModel(model: BuiltModel): Promise<DfmCheckReport | undefined> {
  const spec = findDfmSpec(model.records);
  if (spec === undefined) return undefined;

  const tStart = performance.now();
  const diagnostics: CompilerDiagnostic[] = [];
  const timings: Record<string, number> = {};
  const { scene, parts } = resolveParts(model);

  validateDeclaredNames(spec, parts.map(p => p.name), diagnostics);

  // --- Clearance (assembly scenes only) ------------------------------------
  let clearance: ClearancePairReport[] = [];
  if (scene !== undefined && spec.minClearance !== undefined) {
    const phase = runClearancePhase(model, spec, scene, spec.minClearance, diagnostics);
    clearance = phase.clearance;
    timings.clearance = phase.elapsedMs;
  }

  // --- Per printed part: mesh ONCE, share one BVH across wall + void -------
  const sweep = newPartSweep();
  const lattices: LatticeDfmResult[] = [];
  const excluded = excludeMatcher(spec.exclude);
  const purchased = declaredPurchasedParts(model, scene);
  for (const part of parts) {
    // Lattice (mesh-solid) parts have their own measured check and are built
    // FROM a display mesh, so they must be routed before the hardware skip.
    if (checkIfLatticePart(part.name, part.shape, spec, diagnostics, lattices)) continue;
    // Excluded parts are not printed. A display-mesh part is off-the-shelf
    // hardware (a KiCad PCB, sensor or relay), not a fabricated BRep solid;
    // it still participates in clearance above. A part declared
    // `process: 'purchased'` is bought, not printed, and is skipped the same way.
    if (excluded(part.name) || purchased.has(part.name) || isMeshBackend(part.shape)) continue;
    checkPrintedPart(part, spec, sweep, diagnostics);
  }
  Object.assign(timings, sweepTimings(spec, sweep));
  timings.total = performance.now() - tStart;

  return withLattices({
    clearance,
    walls: sweep.walls,
    voids: sweep.voids,
    ...(spec.fdm !== undefined ? { fdm: sweep.fdm } : {}),
    ...(spec.moulding !== undefined ? { moulding: sweep.moulding } : {}),
    diagnostics,
    timings,
  }, lattices);
}

/** Per-part results and phase wall time accumulated over the part sweep. */
interface PartSweep {
  walls: DfmCheckReport['walls'];
  voids: DfmCheckReport['voids'];
  fdm: NonNullable<DfmCheckReport['fdm']>;
  moulding: NonNullable<DfmCheckReport['moulding']>;
  ms: { mesh: number; walls: number; voids: number; fdm: number; moulding: number };
  meshedAny: boolean;
}

function newPartSweep(): PartSweep {
  return {
    walls: [], voids: [], fdm: [], moulding: [],
    ms: { mesh: 0, walls: 0, voids: 0, fdm: 0, moulding: 0 },
    meshedAny: false,
  };
}

/** Timing entries for the phases that ran (only when any part was meshed). */
function sweepTimings(spec: DfmSpecMetadata, sweep: PartSweep): Record<string, number> {
  if (!sweep.meshedAny) return {};
  const { ms } = sweep;
  return {
    mesh: ms.mesh,
    voids: ms.voids,
    ...(spec.minWall !== undefined ? { walls: ms.walls } : {}),
    ...(spec.fdm !== undefined ? { fdm: ms.fdm } : {}),
    ...(spec.moulding !== undefined ? { moulding: ms.moulding } : {}),
  };
}

/** Mesh one printed part once and run every declared per-part gate on the
 *  shared mesh + BVH. One try/catch around the WHOLE pipeline: never abort
 *  the sweep on a kernel failure — surface it and keep checking the
 *  remaining parts (the checkClearance resilience stance). Kernel-failed
 *  parts stay warn severity. */
function checkPrintedPart(
  part: ResolvedPart,
  spec: DfmSpecMetadata,
  sweep: PartSweep,
  diagnostics: CompilerDiagnostic[],
): void {
  // Reported locations are world-frame: local mesh coords mapped through
  // the part's FK worldTransform (identity for single-shape models).
  const world = (p: readonly [number, number, number]): string =>
    xyz(part.worldTransform.point(p));
  const { ms } = sweep;
  try {
    const tMesh = performance.now();
    const mesh = meshShapeForExport((part.shape as OcctBackend).getReplicadShape());
    const bvh = new TriangleBvh(mesh);
    ms.mesh += performance.now() - tMesh;
    sweep.meshedAny = true;

    // Min-wall (only when declared).
    if (spec.minWall !== undefined) {
      const phase = checkPartMinWall(part, spec.minWall, mesh, bvh, world, diagnostics);
      ms.walls += phase.elapsedMs;
      sweep.walls.push({ part: part.name, result: phase.result });
    }

    // FDM printability (only when declared).
    if (spec.fdm !== undefined) {
      const phase = checkPartFdm(part, spec.fdm, mesh, bvh);
      ms.fdm += phase.elapsedMs;
      sweep.fdm.push({ part: part.name, result: phase.report });
      diagnostics.push(...phase.diagnostics);
    }

    // Injection-moulding check (only when declared).
    if (spec.moulding !== undefined) {
      const phase = checkPartMoulding(part, spec.moulding, mesh, bvh);
      ms.moulding += phase.elapsedMs;
      sweep.moulding.push({ part: part.name, result: phase.report });
      diagnostics.push(...phase.diagnostics);
    }

    // Void/channel topology (always — undeclared cavities must be caught).
    const voidPhase = checkPartVoids(part, spec, mesh, bvh, world, diagnostics);
    ms.voids += voidPhase.elapsedMs;
    sweep.voids.push({ part: part.name, result: voidPhase.result });
  } catch (e) {
    diagnostics.push({
      target: 'export-occt',
      code: 'feature.kernel-failed',
      severity: 'warn',
      message:
        `dfm: checking part '${part.name}' failed (${e instanceof Error ? e.message : String(e)}); ` +
        'min-wall, void, FDM, and moulding results for this part are incomplete.',
      hint:
        'The OCCT kernel could not process this part — check it for degenerate geometry with ' +
        'evaluate; the remaining parts were still checked.',
    });
  }
}

function withLattices(report: DfmCheckReport, lattices: LatticeDfmResult[]): DfmCheckReport {
  return lattices.length > 0 ? { ...report, lattices } : report;
}

// --- Per-phase runners ------------------------------------------------------

/** Clearance phase: measure every non-exempt part pair and emit the
 *  overlap/violation diagnostics. Returns the per-pair report and wall time. */
function runClearancePhase(
  model: BuiltModel,
  spec: DfmSpecMetadata,
  scene: SceneBackend,
  minClearance: number,
  diagnostics: CompilerDiagnostic[],
): { clearance: ClearancePairReport[]; elapsedMs: number } {
  const t0 = performance.now();
  const ignored = new Set(spec.ignore.map(([a, b]) => pairKey(a, b)));
  const mated = clearanceExemptMatedPairsFor(model, scene, spec.includeArticulatedMates);
  // checkClearance appends its own warn diagnostics for 'unknown' pairs.
  const clearance = checkClearance(scene, minClearance, ignored, mated, diagnostics);
  const elapsedMs = performance.now() - t0;
  for (const r of clearance) {
    if (r.status === 'interfering') {
      // Overlap must fail the gate (Task 8 derives exit from
      // error-severity presence in THIS report), but its analysis belongs
      // to the interference gate — emit the shared code and defer.
      diagnostics.push(emit(
        'assembly.interference.overlap',
        `dfm.clearance: parts '${r.a}' and '${r.b}' overlap (intersection volume not ` +
          'measured here); the interference gate owns overlap analysis — run the ' +
          'interference check for volume and resolution details.',
      ));
      continue;
    }
    if (r.status !== 'violated') continue;
    diagnostics.push(emit(
      'dfm.clearance.violated',
      `dfm.clearance: parts '${r.a}' and '${r.b}' are ${mm(r.distanceMm)} mm apart ` +
        `(< minClearance ${minClearance} mm).`,
    ));
  }
  return { clearance, elapsedMs };
}

/** Min-wall phase for one printed part; emits thin-wall diagnostics in world frame. */
function checkPartMinWall(
  part: ResolvedPart,
  minWallMm: number,
  mesh: DfmMesh,
  bvh: TriangleBvh,
  world: (p: readonly [number, number, number]) => string,
  diagnostics: CompilerDiagnostic[],
): { result: MinWallResult; elapsedMs: number } {
  const t0 = performance.now();
  const result = checkMinWall(mesh, minWallMm, { bvh });
  const elapsedMs = performance.now() - t0;
  result.violations.forEach((v, i) => {
    const note = i === 0 && result.truncated
      ? ` More thin clusters exist; first ${MAX_REPORTED_CLUSTERS} shown.`
      : '';
    diagnostics.push(emit(
      'dfm.wall.too-thin',
      `dfm.minWall: part '${part.name}' has a ${mm(v.thicknessMm)} mm wall ` +
        `(< minWall ${minWallMm} mm) at ${world(v.location)}; ` +
        `cluster of ${v.sampleCount} sample(s).${note}`,
    ));
  });
  return { result, elapsedMs };
}

/** FDM printability phase for one printed part. */
function checkPartFdm(
  part: ResolvedPart,
  settings: DfmFdmMetadata,
  mesh: DfmMesh,
  bvh: TriangleBvh,
): { report: FdmPartReport; diagnostics: CompilerDiagnostic[]; elapsedMs: number } {
  const t0 = performance.now();
  const r = checkFdmPrintability(part.shape as OcctBackend, {
    settings,
    part: part.name,
    refOwner: part.refOwner,
    mesh,
    bvh,
    toWorld: p => part.worldTransform.point(p),
  });
  const elapsedMs = performance.now() - t0;
  return { report: r.report, diagnostics: r.diagnostics, elapsedMs };
}

/** Injection-moulding phase for one moulded part. */
function checkPartMoulding(
  part: ResolvedPart,
  settings: DfmMouldingMetadata,
  mesh: DfmMesh,
  bvh: TriangleBvh,
): { report: MouldingPartReport; diagnostics: CompilerDiagnostic[]; elapsedMs: number } {
  const t0 = performance.now();
  const r = checkMouldability(part.shape as OcctBackend, {
    settings,
    part: part.name,
    refOwner: part.refOwner,
    mesh,
    bvh,
    toWorld: p => part.worldTransform.point(p),
  });
  return { report: r.report, diagnostics: r.diagnostics, elapsedMs: performance.now() - t0 };
}

/** Void/channel topology phase for one printed part; always runs, and emits
 *  undeclared-void and channel-openings diagnostics. */
function checkPartVoids(
  part: ResolvedPart,
  spec: DfmSpecMetadata,
  mesh: DfmMesh,
  bvh: TriangleBvh,
  world: (p: readonly [number, number, number]) => string,
  diagnostics: CompilerDiagnostic[],
): { result: VoidTopologyResult; elapsedMs: number } {
  // Void/channel topology (always — undeclared cavities must be caught).
  const partChannels = spec.channels.filter(c => c.part === part.name);
  const nonSealed = partChannels.filter(c => !c.sealed);
  if (nonSealed.length > 1) {
    // analyzeVoids' documented scope limit: ONE non-sealed channel per
    // part; the mouth count binds to the first declaration.
    diagnostics.push(emit(
      'feature.invalid-args',
      `dfmSpec: part '${part.name}' declares ${nonSealed.length} non-sealed channels ` +
        `(${nonSealed.map(c => `'${c.name}'`).join(', ')}); only one non-sealed channel per ` +
        `part is supported — the mouth count binds to '${nonSealed[0].name}'. ` +
        'Merge the declarations or split the part.',
    ));
  }
  const tVoid = performance.now();
  const result = analyzeVoids(mesh, bvh, partChannels);
  const elapsedMs = performance.now() - tVoid;

  for (const v of result.sealedVoids) {
    diagnostics.push(emit(
      'dfm.void.undeclared',
      `dfm.voids: part '${part.name}' contains an undeclared sealed void of ` +
        `${v.volumeMm3.toFixed(1)} mm³ at ${world(v.location)}.`,
    ));
  }

  // Over-declared sealed channels: count-based consumption empties
  // sealedVoids, so the PRE-consumption count is the only signal that a
  // declared sealed channel has no matching cavity.
  const sealed = partChannels.filter(c => c.sealed);
  if (sealed.length > result.detectedSealedVoidCount) {
    diagnostics.push(emit(
      'dfm.channel.openings-mismatch',
      `dfm.channels: part '${part.name}' declares ${sealed.length} sealed channel(s) ` +
        `(${sealed.map(c => `'${c.name}'`).join(', ')}) but only ` +
        `${result.detectedSealedVoidCount} sealed cavities were detected — at least one ` +
        'declared sealed channel has no matching cavity in the geometry.',
    ));
  }

  // Mouth-count mismatch for the part's (first) non-sealed channel.
  const open = nonSealed[0];
  const co = result.channelOpenings;
  if (open !== undefined && co !== undefined && co.found !== open.openings) {
    const mouths = co.mouthLocations.length > 0
      ? ` Mouths at ${co.mouthLocations.map(world).join(', ')}.`
      : '';
    const seed = co.channelSeed !== undefined
      ? ` Channel interior near ${world(co.channelSeed)}.`
      : '';
    diagnostics.push(emit(
      'dfm.channel.openings-mismatch',
      `dfm.channels: channel '${open.name}' on part '${part.name}' has ${co.found} ` +
        `mouth opening(s); declared openings: ${open.openings}.${mouths}${seed}`,
    ));
  }
  return { result, elapsedMs };
}

// --- Resolution helpers -----------------------------------------------------

export interface ResolvedPart {
  name: string;
  /** LOCAL-frame shape (the SceneBackend convention). */
  shape: ShapeBackend;
  /** Owner segment of `@kc[...]` face refs: the part name for assemblies,
   *  the producing feature id for single-shape scripts (list_faces'
   *  convention). */
  refOwner: string;
  /** Part-local → world SE(3) from the scene's FK; identity for
   *  single-shape models. Every location REPORTED in diagnostics is mapped
   *  through this so the diagnostics array shares one world frame. */
  worldTransform: Transform;
}

/** Resolve the model's parts: the LAST record whose lowered shape is a
 *  SceneBackend wins; single-shape scripts fall back to
 *  `rootShape ?? tailShape` as one pseudo-part 'shape'.
 *
 *  TODO(stock-on-part): declared blank size lives on `AssemblyPartStored.stock`
 *  and on `assemblyPart` feature metadata (`stock`). These gates still measure
 *  the finished body only. `price_part` is not in this repository — supplier
 *  quotes stay private — so do not invent a partner quote API here. Offline
 *  order-of-magnitude cost is `estimate_cost` (shared/cost), labelled as a
 *  heuristic. A later check can compare the finished bbox with `part.stock`
 *  when it is present. */
export function resolveParts(model: BuiltModel): { scene?: SceneBackend; parts: ResolvedPart[] } {
  for (let i = model.records.length - 1; i >= 0; i--) {
    const s = model.shapes.get(model.records[i].id);
    if (isSceneBackend(s)) {
      return {
        scene: s,
        parts: s.parts.map(p => ({
          name: p.name,
          shape: p.shape,
          refOwner: p.name,
          worldTransform: p.worldTransform,
        })),
      };
    }
  }
  const single = model.rootShape ?? model.tailShape;
  if (single !== undefined) {
    const producer = [...model.records].reverse().find(r => model.shapes.get(r.id) === single);
    return {
      parts: [{
        name: 'shape',
        shape: single,
        refOwner: producer?.id ?? 'shape',
        worldTransform: Transform.identity(),
      }],
    };
  }
  return { parts: [] };
}

/** Names of assembly parts declared `process: 'purchased'` (COTS). */
function declaredPurchasedParts(model: BuiltModel, scene: SceneBackend | undefined): Set<string> {
  if (scene === undefined) return new Set();
  const assemblies = Array.from(model.session.assemblies.values()) as Assembly[];
  const arm = assemblies.find(a => a.name === scene.assemblyName);
  return new Set((arm?.__parts() ?? []).filter(p => p.process === 'purchased').map(p => p.name));
}

/** pairKey()-encoded part pairs joined by a mate that is intentionally exempt
 *  from the rest-pose clearance gate. Fastened mates are always exempt: their
 *  contact is checked by mechanical plausibility. A declaration can request
 *  that every non-fastened mate be measured instead. */
function clearanceExemptMatedPairsFor(
  model: BuiltModel,
  scene: SceneBackend,
  includeArticulatedMates: boolean,
): Set<string> {
  const pairs = new Set<string>();
  const assemblies = Array.from(model.session.assemblies.values()) as Assembly[];
  const arm = assemblies.find(a => a.name === scene.assemblyName);
  for (const m of arm?.__mates() ?? []) {
    if (includeArticulatedMates && m.type !== 'fastened') continue;
    const a = parseConnectorRef(m.a).partName;
    const b = parseConnectorRef(m.b).partName;
    if (a !== b) pairs.add(pairKey(a, b));
  }
  return pairs;
}

/** Predicate over `dfmSpec.exclude` entries: literal match, or prefix match
 *  for trailing-'*' globs (the only glob shape capture validation admits). */
function excludeMatcher(exclude: readonly string[]): (name: string) => boolean {
  return (name: string) =>
    exclude.some(e => (e.endsWith('*') ? name.startsWith(e.slice(0, -1)) : name === e));
}

/** Every channels[].part, ignore-pair name, and non-glob exclude literal
 *  must name a real part — emit one feature.invalid-args listing the valid
 *  names otherwise (the W2 unknown-part convention from part-mode export). */
function validateDeclaredNames(
  spec: DfmSpecMetadata,
  partNames: readonly string[],
  diagnostics: CompilerDiagnostic[],
): void {
  const known = new Set(partNames);
  const unknown: string[] = [];
  const flag = (n: string): void => {
    if (!known.has(n) && !unknown.includes(n)) unknown.push(n);
  };
  for (const c of spec.channels) flag(c.part);
  for (const [a, b] of spec.ignore) {
    flag(a);
    flag(b);
  }
  for (const e of spec.exclude) {
    if (!e.endsWith('*')) flag(e);
  }
  if (unknown.length > 0) {
    diagnostics.push(emit(
      'feature.invalid-args',
      `dfmSpec: unknown part name(s): ${unknown.join(', ')}. ` +
        `Valid names: ${partNames.join(', ')}.`,
    ));
  }
}

// --- Formatting / emission helpers -------------------------------------------

function emit(code: DiagnosticCode, message: string): CompilerDiagnostic {
  const entry = DIAGNOSTIC_REGISTRY[code];
  return {
    target: 'export-occt',
    code,
    severity: entry.defaultSeverity,
    message,
    hint: entry.hintTemplate,
    nextAction: entry.nextAction,
  };
}

function mm(v: number): string {
  return v.toFixed(3);
}

function xyz(p: readonly [number, number, number]): string {
  return `(${p.map(c => c.toFixed(1)).join(', ')})`;
}
