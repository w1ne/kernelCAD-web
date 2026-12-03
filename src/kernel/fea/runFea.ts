// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
// src/kernel/fea/runFea.ts
//
// The linear-static FEA runner: built shape + study declaration -> evidence.
//
// Pipeline, one stage per external dependency, each with its own wall-clock
// budget so no agent session can be wedged by a runaway solve:
//
//   OCCT shape -> BREP -> gmsh (quadratic tets, per-surface node sets,
//   element quality) -> CalculiX .inp -> ccx -> .frd/.dat -> summary
//
// Every failure mode that could be mistaken for a pass is an explicit error:
// a missing toolchain, an unresolved fixed face, an unresolved load face, an
// empty node set. A structural gate that cannot run must say so, never return
// "no problems found".

import { mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { CompilerDiagnostic, DiagnosticCode } from '../../shared/diagnostics/diagnostic';
import { withNextActions } from '../../shared/diagnostics/diagnostic';
import { HINT_TEMPLATES } from '../../shared/diagnostics/registry';
import type { FeatureRecord } from '../../shared/intent/featureRecord';
import type { FeaStudyMetadata } from '../../shared/intent/feaStudyRecord';
import type { MotionPartLoadSample } from '../../shared/intent/motionLoadRecord';
import type { OcctBackend } from '../backends/occt/occtBackend';
import { describeAllFaces, labelSurfaces, nodesForFaces, resolveSelector } from './faceBinding';
import { parseDat } from './datParser';
import { resolveFeaMaterial } from './feaMaterials';
import { parseFrd } from './frdParser';
import { maxOf } from './maxOf';
import { LOW_QUALITY_SICN, meshStep } from './gmshDriver';
import { writeInp } from './inpWriter';
import { equivalentRemoteLoad } from './remoteLoad';
import { resolveRigidLoadCouplings, rigidCouplingSummary } from './rigidCoupling';
import { resolveStudyParams } from './studyParams';
import { supportZone, type SupportZone } from './supportZone';
import { detectFeaToolchain, runBounded, type FeaToolchain } from './toolchain';
import type { ParamTable } from '../../shared/runtime/paramTable';
import type {
  FeaFieldResult,
  FeaHotSpot,
  FeaJobSpec,
  FeaMesh,
  FeaResolvedLoad,
  FeaSummary,
  FeaSurface,
  FeaTrust,
} from './types';

/** Default budgets. Both are wall-clock kills, not soft warnings. */
export const DEFAULT_MESH_TIMEOUT_MS = 120_000;
export const DEFAULT_SOLVE_TIMEOUT_MS = 300_000;
/** Hard ceiling on mesh size — a deck past this is a workstation job, not an
 *  in-loop agent check, and the study should be coarsened instead. */
export const MAX_ELEMENTS = 400_000;

/** The element ceiling this process enforces: `KERNELCAD_FEA_MAX_ELEMENTS`
 *  when it is a positive number, else MAX_ELEMENTS. A host whose solver
 *  memory is capped sets it (about 30000 quadratic tets fit in 1 GB), so an
 *  oversized mesh is refused before CalculiX is killed for memory, and
 *  auto-refinement plans its passes inside it. */
export function feaElementBudget(env: NodeJS.ProcessEnv = process.env): number {
  const v = Number(env.KERNELCAD_FEA_MAX_ELEMENTS);
  return Number.isFinite(v) && v > 0 ? Math.floor(v) : MAX_ELEMENTS;
}
/** Above this nodal stress-error estimate the stress field is mesh-limited. */
export const STRESS_ERROR_WARN_PERCENT = 25;
/** When more than this fraction of the solved nodes sits next to a fixed-face
 *  edge, excluding them would throw away most of the field, so the governing
 *  values fall back to the raw field (and a warning says so). */
export const MAX_SUPPORT_ADJACENT_FRACTION = 0.5;

export interface RunFeaOptions {
  /** Directory the .inp / .frd / mesh.json land in. Kept on success so an
   *  agent (or a human) can re-run the solve by hand. */
  outDir: string;
  meshTimeoutMs?: number;
  solveTimeoutMs?: number;
  /** Pre-probed toolchain; omit to probe. */
  toolchain?: FeaToolchain;
  /** Working directory for toolchain discovery (repo-local venv lookup). */
  cwd?: string;
  /** The model's param table, so `param()` references inside the study
   *  declaration resolve to their CURRENT values rather than the values they
   *  happened to hold at capture. */
  paramTable?: ParamTable;
}

export interface RunFeaResult {
  ok: boolean;
  summary?: FeaSummary;
  diagnostics: CompilerDiagnostic[];
  /** Absolute paths of the solver artifacts, for reproduction. */
  artifacts: { geometryPath?: string; inpPath?: string; frdPath?: string; meshPath?: string; summaryPath?: string };
  /** Mesh + solved fields, for callers that render the field (the heatmap
   *  builder). Present only on a completed solve. */
  raw?: {
    mesh: FeaMesh;
    fields: FeaFieldResult;
    /** Nodes in the support zone next to a fixed-face edge (supportZone.ts). */
    supportAdjacent: ReadonlySet<number>;
  };
}

function diag(
  code: DiagnosticCode,
  severity: CompilerDiagnostic['severity'],
  message: string,
  featureId?: string,
): CompilerDiagnostic {
  return {
    target: 'export-occt',
    code,
    severity,
    message,
    hint: HINT_TEMPLATES[code].template,
    ...(featureId !== undefined ? { featureId } : {}),
  };
}

/** Bounding-box diagonal of the mesh, used to scale match tolerances and to
 *  derive a default element size. */
function boundsOf(shape: OcctBackend): { min: [number, number, number]; max: [number, number, number] } {
  const bb = shape.boundingBox();
  return { min: [bb.min[0], bb.min[1], bb.min[2]], max: [bb.max[0], bb.max[1], bb.max[2]] };
}

/** Default element size: a twentieth of the bounding-box diagonal. Coarse
 *  enough to solve in seconds, fine enough that the displacement field (which
 *  converges far faster than stress) is already accurate; the trust flags say
 *  when the stress field needs a finer run. */
export function defaultMeshSize(min: readonly number[], max: readonly number[]): number {
  const diagonal = Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
  return Math.max(diagonal / 20, 1e-3);
}

/**
 * Decide whether the stress field deserves belief, and say why not when it
 * does not.
 *
 * Three signals, chosen so the flag keeps its meaning instead of firing on
 * every real part:
 *   - INVERTED elements (minSICN <= 0) invalidate the stiffness matrix
 *     outright, so they always break trust.
 *   - A single sliver does NOT. Every filleted part meshes with a few
 *     degenerate tets at tangency lines; that is reported in `quality` for
 *     inspection but only breaks trust once poor elements exceed 1% of the
 *     mesh, where they can plausibly govern.
 *   - CalculiX's own nodal stress-error estimate is the signal that actually
 *     tracks stress convergence, so a high peak breaks trust regardless of
 *     element shape.
 */
function trustFrom(
  quality: { minSICN: number; lowQualityCount: number },
  elementCount: number,
  maxErrorPercent: number | undefined,
): FeaTrust {
  const reasons: string[] = [];
  if (quality.minSICN <= 0) {
    reasons.push(`mesh contains inverted or degenerate elements (minSICN ${quality.minSICN.toFixed(3)})`);
  }
  if (quality.lowQualityCount > elementCount * 0.01) {
    reasons.push(
      `${quality.lowQualityCount} of ${elementCount} elements (${((quality.lowQualityCount / elementCount) * 100).toFixed(1)}%) are below the minSICN ${LOW_QUALITY_SICN} quality floor`,
    );
  }
  if (maxErrorPercent !== undefined && maxErrorPercent > STRESS_ERROR_WARN_PERCENT) {
    reasons.push(
      `the solver's own nodal stress-error estimate in the high-stress region peaks at ${maxErrorPercent.toFixed(1)}% (above ${STRESS_ERROR_WARN_PERCENT}%), so the peak stress is mesh-limited`,
    );
  }
  return { meshTrusted: reasons.length === 0, reasons };
}

/** True when element shape alone breaks trust (the first two signals of
 *  trustFrom): inverted elements, or poor elements past 1 % of the mesh. */
export function meshQualityLimited(
  quality: { minSICN: number; lowQualityCount: number },
  elementCount: number,
): boolean {
  return quality.minSICN <= 0 || quality.lowQualityCount > elementCount * 0.01;
}

/** Nearest labelled surface for a node, by membership first and proximity
 *  second — a mid-volume peak still gets attributed to the surface it is
 *  under, which is what an agent needs in order to act. */
function regionForNode(
  nodeId: number,
  at: readonly [number, number, number],
  surfaces: readonly FeaSurface[],
): string {
  for (const s of surfaces) {
    if (s.nodes.includes(nodeId)) return s.ref ?? `surface#${s.tag}`;
  }
  let best: FeaSurface | undefined;
  let bestD = Infinity;
  for (const s of surfaces) {
    const d = Math.hypot(s.centroid[0] - at[0], s.centroid[1] - at[1], s.centroid[2] - at[2]);
    if (d < bestD) { bestD = d; best = s; }
  }
  return best !== undefined ? (best.ref ?? `surface#${best.tag}`) : 'interior';
}

interface FeaRunContext {
  shape: OcctBackend;
  study: FeaStudyMetadata;
  owner: string;
  records: readonly FeatureRecord[] | undefined;
  opts: RunFeaOptions;
  diagnostics: CompilerDiagnostic[];
  artifacts: RunFeaResult['artifacts'];
}

type ResolvedFeaMaterial = Extract<ReturnType<typeof resolveFeaMaterial>, { ok: true }>;

/** Material resolution + toolchain probe, before any file work. Pushes the
 *  failing diagnostic and returns undefined when either cannot proceed. */
async function resolveStudyInputs(
  ctx: FeaRunContext,
): Promise<{ material: ResolvedFeaMaterial; toolchain: FeaToolchain } | undefined> {
  const { study, owner, opts, diagnostics } = ctx;
  const material = resolveFeaMaterial(study.material);
  if (!material.ok) {
    diagnostics.push(diag('feature.invalid-args', 'error', material.message, owner));
    return undefined;
  }

  const toolchain = opts.toolchain ?? (await detectFeaToolchain(opts.cwd));
  if (!toolchain.ok) {
    diagnostics.push(
      diag(
        'fea.solver.unavailable',
        'error',
        `feaStudy '${study.name}' could not run: missing ${toolchain.missing.join(' and ')}. No structural evidence was produced — this is not a pass.`,
        owner,
      ),
    );
    return undefined;
  }
  return { material, toolchain };
}

interface ResolvedLoadFace {
  name: string;
  force: readonly [number, number, number];
  faces: ReturnType<typeof resolveSelector>['faces'];
  pointMm?: readonly [number, number, number];
  momentNmm?: readonly [number, number, number];
  coupling?: 'distributed' | 'rigid';
  fromMotion?: MotionPartLoadSample;
}

/** BREP handoff + face-selector resolution. Returns undefined after pushing
 *  the failing diagnostic. */
async function writeBrepAndResolveFaces(
  ctx: FeaRunContext,
  jobDir: string,
): Promise<{
  brepPath: string;
  fixedFaces: ReturnType<typeof resolveSelector>;
  loadFaces: ResolvedLoadFace[];
} | undefined> {
  const { shape, study, owner, records, diagnostics, artifacts } = ctx;
  // 1. Geometry handoff as OCCT-native BREP. gmsh's geometry kernel IS OCC,
  //    so BREP crosses over with exact surfaces and topology and no schema
  //    translation — and, unlike the STEP writer, it prints no translator
  //    banner to stdout, which would corrupt `evaluate --json` output and the
  //    MCP stdio channel. A mesh handoff would discard the faces the study's
  //    selectors name.
  const brepPath = join(jobDir, 'part.brep');
  await writeFile(brepPath, shape.exportBREP());
  artifacts.geometryPath = brepPath;

  // 2. Face resolution, BEFORE meshing, so an unresolvable selector fails
  //    fast rather than after a two-minute mesh.
  const fixedFaces = resolveSelector(shape, study.fixed, { owner, ...(records ? { records } : {}) });
  if (!fixedFaces.ok) {
    diagnostics.push(
      diag('fea.study.fixed-unresolved', 'error', `feaStudy '${study.name}': ${fixedFaces.error}`, owner),
    );
    return undefined;
  }
  const loadFaces: ResolvedLoadFace[] = [];
  for (const load of study.loads) {
    const r = resolveSelector(shape, load.faces, { owner, ...(records ? { records } : {}) });
    if (!r.ok) {
      diagnostics.push(
        diag('fea.study.load-unresolved', 'error', `feaStudy '${study.name}', load '${load.name}': ${r.error}`, owner),
      );
      return undefined;
    }
    loadFaces.push({
      name: load.name,
      force: load.force,
      faces: r.faces,
      ...remoteFields(load),
    });
  }
  return { brepPath, fixedFaces, loadFaces };
}


type RemoteFields = Pick<FeaResolvedLoad, 'pointMm' | 'momentNmm' | 'fromMotion' | 'coupling'>;

function remoteFields(load: RemoteFields): RemoteFields {
  return {
    ...(load.pointMm !== undefined ? { pointMm: load.pointMm } : {}),
    ...(load.momentNmm !== undefined ? { momentNmm: load.momentNmm } : {}),
    ...(load.fromMotion !== undefined ? { fromMotion: load.fromMotion } : {}),
    ...(load.coupling !== undefined ? { coupling: load.coupling } : {}),
  };
}

/** Bind resolved load faces to meshed node sets and turn a remote wrench into
 *  equivalent nodal forces. Returns undefined after pushing a diagnostic. */
function bindResolvedLoads(
  ctx: FeaRunContext,
  meshed: Awaited<ReturnType<typeof meshStep>>,
  labelled: ReturnType<typeof labelSurfaces>,
  fixedBind: ReturnType<typeof nodesForFaces>,
  loadFaces: readonly ResolvedLoadFace[],
  scaleMm: number,
): FeaResolvedLoad[] | undefined {
  const { study, owner, diagnostics } = ctx;
  const loads: FeaResolvedLoad[] = [];
  for (const [i, l] of loadFaces.entries()) {
    const bind = nodesForFaces(labelled, l.faces, scaleMm);
    if (bind.nodes.length === 0) {
      diagnostics.push(
        diag(
          'fea.study.load-unresolved',
          'error',
          `feaStudy '${study.name}', load '${l.name}': face(s) ${l.faces.map(f => f.ref).join(', ')} matched no meshed surface, so the force would be applied to no node.`,
          owner,
        ),
      );
      return undefined;
    }
    // A load on faces the study also clamps goes straight into the support:
    // the solve is a silent zero (no stress, no reaction), not a pass.
    const held = new Set(fixedBind.nodes);
    if (bind.nodes.every(n => held.has(n))) {
      diagnostics.push(
        diag(
          'fea.study.load-unresolved',
          'error',
          `feaStudy '${study.name}', load '${l.name}': face(s) ${l.faces.map(f => f.ref).join(', ')} are all held by the fixed face(s), so the force would go straight into the support and nothing would be loaded. Select the load and fixed faces so they are different faces.`,
          owner,
        ),
      );
      return undefined;
    }
    const moment = l.momentNmm ?? [0, 0, 0];
    const nodalForces = l.pointMm === undefined || l.coupling === 'rigid'
      ? undefined
      : equivalentRemoteLoad(
          bind.nodes.map((id) => ({ id, at: meshed.mesh.nodes.get(id)! })),
          l.pointMm,
          l.force,
          moment,
        );
    if (l.pointMm !== undefined && l.coupling !== 'rigid' && nodalForces === undefined) {
      diagnostics.push(
        diag(
          'fea.study.load-unresolved',
          'error',
          `feaStudy '${study.name}', load '${l.name}': the face(s) ${l.faces.map(f => f.ref).join(', ')} are too degenerate to carry a remote wrench (their nodes are collinear or empty). Select a wider joint face.`,
          owner,
        ),
      );
      return undefined;
    }
    loads.push({
      name: l.name,
      force: l.force,
      set: { name: `NLOAD${i}`, nodes: bind.nodes },
      tris: bind.tris,
      ...remoteFields(l),
      ...(nodalForces !== undefined ? { nodalForces } : {}),
    });
  }
  try {
    resolveRigidLoadCouplings({ mesh: meshed.mesh, fixed: { name: 'NFIXED', nodes: fixedBind.nodes }, loads });
  } catch (e) {
    diagnostics.push(diag('fea.study.load-unresolved', 'error', (e as Error).message, owner));
    return undefined;
  }
  return loads;
}

/** Mesh the BREP, enforce the element ceiling, and bind fixed/load faces to
 *  meshed surfaces. Returns undefined after pushing the failing diagnostic. */
async function meshAndBindFaces(
  ctx: FeaRunContext,
  toolchain: FeaToolchain,
  jobDir: string,
  resolved: {
    brepPath: string;
    fixedFaces: ReturnType<typeof resolveSelector>;
    loadFaces: ResolvedLoadFace[];
  },
): Promise<{
  meshed: Awaited<ReturnType<typeof meshStep>>;
  labelled: ReturnType<typeof labelSurfaces>;
  fixedBind: ReturnType<typeof nodesForFaces>;
  loads: FeaResolvedLoad[];
  meshSize: number;
} | undefined> {
  const { shape, study, owner, opts, diagnostics, artifacts } = ctx;
  const { brepPath, fixedFaces, loadFaces } = resolved;

  // 3. Mesh.
  const { min, max } = boundsOf(shape);
  const scaleMm = Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
  const meshSize = study.meshSize ?? defaultMeshSize(min, max);
  let meshed;
  try {
    meshed = await meshStep({
      python: toolchain.python!,
      geometryPath: brepPath,
      jobDir,
      meshSize,
      timeoutMs: opts.meshTimeoutMs ?? DEFAULT_MESH_TIMEOUT_MS,
    });
  } catch (e) {
    const message = (e as Error).message;
    // A gmsh timeout means the mesh is too fine, not too coarse.
    const code = /mesh budget/.test(message) ? 'fea.mesh.too-large' : 'fea.mesh.quality-low';
    diagnostics.push(diag(code, 'error', `feaStudy '${study.name}': ${message}`, owner));
    return undefined;
  }
  artifacts.meshPath = join(jobDir, 'mesh.json');
  const ceiling = feaElementBudget();
  if (meshed.mesh.elements.length > ceiling) {
    diagnostics.push(
      diag(
        'fea.mesh.too-large',
        'error',
        `feaStudy '${study.name}': the mesh has ${meshed.mesh.elements.length} elements, past the ${ceiling}-element in-loop ceiling. Raise meshSize (currently ${meshSize.toFixed(3)} mm).`,
        owner,
      ),
    );
    return undefined;
  }

  // 4. Bind the resolved faces to meshed surfaces.
  const allFaces = describeAllFaces(shape, owner);
  const labelled = labelSurfaces(meshed.mesh.surfaces, allFaces, scaleMm);
  const fixedBind = nodesForFaces(labelled, fixedFaces.faces, scaleMm);
  if (fixedBind.nodes.length === 0) {
    diagnostics.push(
      diag(
        'fea.study.fixed-unresolved',
        'error',
        `feaStudy '${study.name}': the fixed face(s) ${fixedFaces.faces.map(f => f.ref).join(', ')} matched no meshed surface, so the part would be unconstrained.`,
        owner,
      ),
    );
    return undefined;
  }
  const loads = bindResolvedLoads(ctx, meshed, labelled, fixedBind, loadFaces, scaleMm);
  if (loads === undefined) return undefined;

  return { meshed, labelled, fixedBind, loads, meshSize };
}

function tailOf(out: string): string {
  const t = out.trim();
  return t === '' ? '(no output)' : t.split('\n').slice(-5).join(' | ');
}

/** Write the CalculiX deck and run the bounded solve. Returns undefined after
 *  pushing the failing diagnostic. */
async function solveFeaDeck(
  ctx: FeaRunContext,
  toolchain: FeaToolchain,
  jobDir: string,
  meshed: Awaited<ReturnType<typeof meshStep>>,
  material: ResolvedFeaMaterial,
  fixedBind: ReturnType<typeof nodesForFaces>,
  loads: readonly FeaResolvedLoad[],
): Promise<{ solveMs: number; frdPath: string } | undefined> {
  const { study, owner, opts, diagnostics, artifacts } = ctx;
  // 5. Deck + solve.
  const job: FeaJobSpec = {
    mesh: meshed.mesh,
    material: material.props,
    fixed: { name: 'NFIXED', nodes: fixedBind.nodes },
    loads,
  };
  const inpPath = join(jobDir, 'job.inp');
  await writeFile(inpPath, writeInp(job), 'utf8');
  artifacts.inpPath = inpPath;

  const solveStarted = Date.now();
  const run = await runBounded(toolchain.ccx!, ['job'], {
    cwd: jobDir,
    timeoutMs: opts.solveTimeoutMs ?? DEFAULT_SOLVE_TIMEOUT_MS,
  });
  const solveMs = Date.now() - solveStarted;
  const frdPath = join(jobDir, 'job.frd');
  if (run.timedOut) {
    diagnostics.push(
      diag(
        'fea.mesh.too-large',
        'error',
        `feaStudy '${study.name}': CalculiX exceeded its ${opts.solveTimeoutMs ?? DEFAULT_SOLVE_TIMEOUT_MS} ms budget on a ${meshed.mesh.elements.length}-element mesh. Raise meshSize.`,
        owner,
      ),
    );
    return undefined;
  }
  if (run.code !== 0) {
    // ccx writes the .frd header first, so a killed/OOM solve leaves a
    // partial file behind. Exit 255 with no message is the usual resource kill.
    diagnostics.push(
      diag(
        'fea.mesh.too-large',
        'error',
        `feaStudy '${study.name}': CalculiX failed on a ${meshed.mesh.elements.length}-element mesh (exit ${run.code}); this is usually a memory limit or crash from too fine a mesh. Raise meshSize (currently ${meshed.mesh.meshSize.toFixed(3)} mm). Solver output: ${tailOf(run.out)}`,
        owner,
      ),
    );
    return undefined;
  }
  if (!existsSync(frdPath)) {
    diagnostics.push(
      diag(
        'fea.solver.unavailable',
        'error',
        `feaStudy '${study.name}': CalculiX produced no result file (exit ${run.code}). Solver output: ${run.out.trim().split('\n').slice(-5).join(' | ')}`,
        owner,
      ),
    );
    return undefined;
  }
  artifacts.frdPath = frdPath;
  return { solveMs, frdPath };
}

/** Read the .frd fields and the optional .dat reaction table back. */
async function readFeaFields(
  jobDir: string,
  frdPath: string,
): Promise<{ fields: ReturnType<typeof parseFrd>; dat: ReturnType<typeof parseDat> }> {
  // 6. Read the fields back. Throws on an unparseable/partial .frd; the
  // caller turns that into a diagnostic.
  const fields = parseFrd(await readFile(frdPath, 'utf8'));
  const datPath = join(jobDir, 'job.dat');
  const dat = existsSync(datPath) ? parseDat(await readFile(datPath, 'utf8')) : {};
  return { fields, dat };
}

interface FeaSummaryComputation {
  summary: FeaSummary;
  trust: FeaTrust;
  maxVm: number;
  maxDisp: number;
  minSafetyFactor: number;
  yieldMPa: number;
  hotSpots: FeaHotSpot[];
  support: SupportSplit;
}

/** Global peaks: stress over the governing nodes (`include`), displacement
 *  over every node. The scan is strictly-greater, so equal peaks keep the
 *  first node, as the single-pass original did. */
function findGlobalPeaks(
  fields: ReturnType<typeof parseFrd>,
  include: (i: number) => boolean,
): { maxVm: number; maxVmNode: number; maxDisp: number; maxDispNode: number } {
  let maxVm = 0;
  let maxVmNode = fields.nodeIds[0] ?? 0;
  let maxDisp = 0;
  let maxDispNode = fields.nodeIds[0] ?? 0;
  for (let i = 0; i < fields.nodeIds.length; i++) {
    if (include(i) && fields.vonMises[i] > maxVm) { maxVm = fields.vonMises[i]; maxVmNode = fields.nodeIds[i]; }
    const d = Math.hypot(...fields.displacement[i]);
    if (d > maxDisp) { maxDisp = d; maxDispNode = fields.nodeIds[i]; }
  }
  return { maxVm, maxVmNode, maxDisp, maxDispNode };
}

/** Per-region peaks and their safety factors. A single global maximum hides
 *  the case where the declared load face is fine and an unrelated fillet is
 *  the real problem. */
function computeHotSpots(
  fields: ReturnType<typeof parseFrd>,
  labelled: ReturnType<typeof labelSurfaces>,
  coordOf: (id: number) => [number, number, number],
  yieldMPa: number,
  include: (i: number) => boolean,
): FeaHotSpot[] {
  const perRegion = new Map<string, { vm: number; node: number }>();
  for (let i = 0; i < fields.nodeIds.length; i++) {
    if (!include(i)) continue;
    const id = fields.nodeIds[i];
    const region = regionForNode(id, coordOf(id), labelled);
    const prev = perRegion.get(region);
    if (prev === undefined || fields.vonMises[i] > prev.vm) {
      perRegion.set(region, { vm: fields.vonMises[i], node: id });
    }
  }
  return [...perRegion.entries()]
    .map(([region, v]) => ({
      region,
      maxVonMisesMPa: v.vm,
      nodeId: v.node,
      at: coordOf(v.node),
      safetyFactor: v.vm > 0 ? yieldMPa / v.vm : Infinity,
    }))
    .sort((a, b) => b.maxVonMisesMPa - a.maxVonMisesMPa)
    .slice(0, 5);
}

/** The raw peak inside the support zone, reported beside the governing one. */
export interface FeaSupportPeak {
  maxVonMisesMPa: number;
  nodeId: number;
  at: [number, number, number];
  region: string;
  maxStressErrorPercent?: number;
}

/** How the solved nodes split into governing and support-adjacent. */
interface SupportSplit {
  /** 'none': no support zone (no fixed-face edge, or not computed);
   *  'away-from-supports': governing excludes the zone;
   *  'all-nodes': the zone covers too much of the part to exclude. */
  mode: 'none' | 'away-from-supports' | 'all-nodes';
  include: (i: number) => boolean;
  adjacentCount: number;
  peak?: FeaSupportPeak;
  radiusMm?: { min: number; max: number };
}

/** One pass over the solved nodes: which are in the zone, how many, the
 *  highest-stress one (index, or -1) and the worst error estimate there. */
function scanSupportZone(
  fields: ReturnType<typeof parseFrd>,
  adjacent: ReadonlySet<number>,
): { isAdjacent: boolean[]; count: number; best: number; worstErr: number | undefined } {
  const isAdjacent = fields.nodeIds.map(id => adjacent.has(id));
  let count = 0;
  let best = -1;
  let worstErr: number | undefined;
  isAdjacent.forEach((inZone, i) => {
    if (!inZone) return;
    count++;
    if (best < 0 || fields.vonMises[i] > fields.vonMises[best]) best = i;
    const e = fields.stressErrorPercent[i];
    if (e !== undefined && !(worstErr !== undefined && worstErr >= e)) worstErr = e;
  });
  return { isAdjacent, count, best, worstErr };
}

function splitBySupport(
  fields: ReturnType<typeof parseFrd>,
  zone: Pick<SupportZone, 'adjacent' | 'radiusMm'> | undefined,
  labelled: readonly FeaSurface[],
  coordOf: (id: number) => [number, number, number],
): SupportSplit {
  const all = () => true;
  const none: SupportSplit = { mode: 'none', include: all, adjacentCount: 0 };
  if (zone === undefined || zone.adjacent.size === 0) return none;
  const { isAdjacent, count, best, worstErr } = scanSupportZone(fields, zone.adjacent);
  if (best < 0) return none;
  const id = fields.nodeIds[best];
  const at = coordOf(id);
  const peak: FeaSupportPeak = {
    maxVonMisesMPa: fields.vonMises[best],
    nodeId: id,
    at,
    region: regionForNode(id, at, labelled),
    ...(worstErr !== undefined ? { maxStressErrorPercent: worstErr } : {}),
  };
  const common = { adjacentCount: count, peak, ...(zone.radiusMm !== undefined ? { radiusMm: zone.radiusMm } : {}) };
  if (count > fields.nodeIds.length * MAX_SUPPORT_ADJACENT_FRACTION) {
    return { mode: 'all-nodes', include: all, ...common };
  }
  return { mode: 'away-from-supports', include: i => !isAdjacent[i], ...common };
}

/** Nodes at or above this fraction of the governing peak form the
 *  high-stress region whose error estimate decides trust. */
export const ERROR_REGION_FRACTION = 0.5;

/**
 * Worst nodal error estimate in the HIGH-STRESS part of the governing field
 * (von Mises at least half the governing peak).
 *
 * CalculiX's estimator is relative to the local stress, so where the stress
 * is near zero (the neutral fibre of a bent section, a lightly loaded web) it
 * reads 40 % or more while describing a few MPa that can never govern. Over
 * the whole part it would flag every solve; over the high-stress region it
 * tracks whether the peak that sets the safety factor has converged.
 */
function governingError(
  fields: ReturnType<typeof parseFrd>,
  include: (i: number) => boolean,
  maxVm: number,
): number | undefined {
  if (fields.stressErrorPercent.length === 0) return undefined;
  const floor = maxVm * ERROR_REGION_FRACTION;
  let worst: number | undefined;
  for (let i = 0; i < fields.stressErrorPercent.length; i++) {
    if (!include(i) || !(fields.vonMises[i] >= floor)) continue;
    const e = fields.stressErrorPercent[i];
    if (worst === undefined || e > worst) worst = e;
  }
  return worst ?? maxOf(fields.stressErrorPercent);
}

/** Summary fields describing the support split; empty when there is none. */
function supportSummaryFields(split: SupportSplit): Partial<FeaSummary> {
  if (split.mode === 'none' || split.peak === undefined) return {};
  return {
    governingField: split.mode,
    supportAdjacentNodeCount: split.adjacentCount,
    ...(split.radiusMm !== undefined ? { supportZoneRadiusMm: split.radiusMm } : {}),
    peakAtSupportMPa: split.peak.maxVonMisesMPa,
    peakAtSupportAt: split.peak.at,
    peakAtSupportRegion: split.peak.region,
    ...(split.peak.maxStressErrorPercent !== undefined
      ? { maxStressErrorAtSupportPercent: split.peak.maxStressErrorPercent }
      : {}),
  };
}

/** Sum the applied force vectors and close the loop against the reaction
 *  table, when the solver reported one and the applied load is non-zero. */
function computeEquilibrium(
  loads: readonly FeaResolvedLoad[],
  dat: ReturnType<typeof parseDat>,
): {
  applied: [number, number, number];
  reaction: ReturnType<typeof parseDat>['totalReactionForce'];
  equilibriumResidual: number | undefined;
} {
  const applied: [number, number, number] = [0, 0, 0];
  for (const l of loads) for (let k = 0; k < 3; k++) applied[k] += l.force[k];
  const appliedMag = Math.hypot(...applied);
  const reaction = dat.totalReactionForce;
  const equilibriumResidual =
    reaction !== undefined && appliedMag > 0
      ? Math.hypot(reaction[0] + applied[0], reaction[1] + applied[1], reaction[2] + applied[2]) / appliedMag
      : undefined;
  return { applied, reaction, equilibriumResidual };
}

/** Global + per-region peaks, equilibrium residual and trust flags, folded
 *  into the summary object. No I/O and no diagnostics. Exported so the
 *  summary arithmetic can be pinned without a solver toolchain. */
export function computeFeaSummary(
  ctx: FeaRunContext,
  material: ResolvedFeaMaterial,
  meshed: Awaited<ReturnType<typeof meshStep>>,
  labelled: ReturnType<typeof labelSurfaces>,
  fields: ReturnType<typeof parseFrd>,
  dat: ReturnType<typeof parseDat>,
  loads: readonly FeaResolvedLoad[],
  meshSize: number,
  solveMs: number,
  /** Support zone next to the fixed-face edges (supportZone.ts). The
   *  governing peak, safety factor, hot spots and error estimate exclude it. */
  zone?: Pick<SupportZone, 'adjacent' | 'radiusMm'>,
): FeaSummaryComputation {
  const { study } = ctx;
  const coordOf = (id: number): [number, number, number] => {
    const c = meshed.mesh.nodes.get(id);
    return c !== undefined ? [c[0], c[1], c[2]] : [0, 0, 0];
  };
  const support = splitBySupport(fields, zone, labelled, coordOf);
  const { maxVm, maxVmNode, maxDisp, maxDispNode } = findGlobalPeaks(fields, support.include);

  const yieldMPa = material.props.yield;
  const hotSpots: FeaHotSpot[] = computeHotSpots(fields, labelled, coordOf, yieldMPa, support.include);

  const { applied, reaction, equilibriumResidual } = computeEquilibrium(loads, dat);
  const appliedMoment = loads.reduce<[number, number, number]>(
    (m, l) => (l.momentNmm === undefined ? m : [m[0] + l.momentNmm[0], m[1] + l.momentNmm[1], m[2] + l.momentNmm[2]]),
    [0, 0, 0],
  );
  const fromMotion = loads.find((l) => l.fromMotion !== undefined)?.fromMotion;
  const rigid = rigidCouplingSummary({ mesh: meshed.mesh, fixed: { name: 'NFIXED', nodes: [] }, loads }, dat);

  const maxErr = governingError(fields, support.include, maxVm);
  const trust = trustFrom(meshed.mesh.quality, meshed.mesh.elements.length, maxErr);
  const minSafetyFactor = maxVm > 0 ? yieldMPa / maxVm : Infinity;

  const summary: FeaSummary = {
    study: study.name,
    ...(rigid.length > 0 ? { rigidCouplings: rigid } : {}),
    material: { name: material.name, ...material.props },
    maxVonMisesMPa: maxVm,
    maxVonMisesAt: coordOf(maxVmNode),
    maxDisplacementMm: maxDisp,
    maxDisplacementAt: coordOf(maxDispNode),
    minSafetyFactor,
    ...(study.minSafetyFactor !== undefined ? { minSafetyFactorRequired: study.minSafetyFactor } : {}),
    nodeCount: meshed.mesh.nodes.size,
    elementCount: meshed.mesh.elements.length,
    meshSizeMm: meshSize,
    quality: meshed.mesh.quality,
    ...(maxErr !== undefined ? { maxStressErrorPercent: maxErr } : {}),
    trust,
    hotSpots,
    ...supportSummaryFields(support),
    appliedForceN: applied,
    ...(appliedMoment.some((v) => v !== 0) ? { appliedMomentNmm: appliedMoment } : {}),
    ...(fromMotion !== undefined ? { loadsFrom: fromMotion } : {}),
    ...(reaction !== undefined ? { reactionForceN: [reaction[0], reaction[1], reaction[2]] } : {}),
    ...(equilibriumResidual !== undefined ? { equilibriumResidual } : {}),
    solveMs,
    meshMs: meshed.meshMs,
  };

  return { summary, trust, maxVm, maxDisp, minSafetyFactor, yieldMPa, hotSpots, support };
}

const fmtAt = (p: readonly number[]): string => `[${p.map(v => Number(v.toFixed(2))).join(', ')}]`;

/** The support-singularity warning text, or undefined when the support peak
 *  does not exceed the governing one (nothing was hidden). */
function supportSingularityMessage(computed: FeaSummaryComputation, yieldMPa: number): string | undefined {
  const { support, maxVm, minSafetyFactor } = computed;
  const peak = support.peak;
  if (peak === undefined || support.mode === 'none') return undefined;
  const errNote = peak.maxStressErrorPercent !== undefined
    ? ` The solver's error estimate in that zone reaches ${peak.maxStressErrorPercent.toFixed(1)}%.`
    : '';
  if (support.mode === 'all-nodes') {
    return `${support.adjacentCount} solved nodes (over ${Math.round(MAX_SUPPORT_ADJACENT_FRACTION * 100)}% of the part) lie in the support zone next to a fixed-face edge, so the clamp-edge singularity could not be separated from the field. ` +
      `The peak (${maxVm.toFixed(1)} MPa) and safety factor (${minSafetyFactor.toFixed(2)}) use the RAW field, including the clamp edge, and are mesh-dependent.${errNote}`;
  }
  if (!(peak.maxVonMisesMPa > maxVm)) return undefined;
  return `the raw peak ${peak.maxVonMisesMPa.toFixed(1)} MPa (safety factor ${(yieldMPa / peak.maxVonMisesMPa).toFixed(2)}) sits at ${fmtAt(peak.at)} on ${peak.region}, next to the edge of a fixed face, where the rigid clamp makes the stress singular and mesh-dependent.${errNote} ` +
    `The governing peak away from the supports is ${maxVm.toFixed(1)} MPa (safety factor ${minSafetyFactor.toFixed(2)}); that is the value the safety factor and gate use.`;
}

/** Push the mesh-trust warning and the declared safety-factor error, in the
 *  same order as the original single-pass flow. */
function appendFeaSummaryDiagnostics(
  ctx: FeaRunContext,
  material: ResolvedFeaMaterial,
  computed: FeaSummaryComputation,
): void {
  const { study, owner, diagnostics } = ctx;
  const { trust, maxVm, maxDisp, minSafetyFactor, yieldMPa, hotSpots } = computed;
  const supportWarning = supportSingularityMessage(computed, yieldMPa);
  if (supportWarning !== undefined) {
    diagnostics.push(diag('fea.stress.support-singularity', 'warn', `feaStudy '${study.name}': ${supportWarning}`, owner));
  }
  if (!trust.meshTrusted) {
    diagnostics.push(
      diag(
        'fea.mesh.quality-low',
        'warn',
        `feaStudy '${study.name}': ${trust.reasons.join('; ')}. Displacement (${maxDisp.toFixed(4)} mm) is far less mesh-sensitive than the reported peak stress (${maxVm.toFixed(1)} MPa).`,
        owner,
      ),
    );
  }
  if (study.minSafetyFactor !== undefined && minSafetyFactor < study.minSafetyFactor) {
    const worst = hotSpots[0];
    diagnostics.push(
      diag(
        'fea.safety-factor.below-min',
        'error',
        `feaStudy '${study.name}': minimum safety factor ${minSafetyFactor.toFixed(2)} is below the declared ${study.minSafetyFactor} ` +
          `(peak von Mises ${maxVm.toFixed(1)} MPa vs ${yieldMPa} MPa yield for ${material.name}` +
          (worst !== undefined ? `, governing region ${worst.region}` : '') +
          `). Max displacement ${maxDisp.toFixed(4)} mm.`,
        owner,
      ),
    );
  }
}

/**
 * Run one declared study against a built shape.
 *
 * `shape` must already be lowered (the caller owns building the model);
 * `study` is the normalized record metadata; `owner` is the feature id the
 * study is bound to, used for `@kc[...]` ref formatting and diagnostics.
 */
export async function runFeaStudy(
  shape: OcctBackend,
  declared: FeaStudyMetadata,
  owner: string,
  records: readonly FeatureRecord[] | undefined,
  opts: RunFeaOptions,
): Promise<RunFeaResult> {
  const diagnostics: CompilerDiagnostic[] = [];
  const artifacts: RunFeaResult['artifacts'] = {};
  // Selectors, forces and meshSize stay symbolic on the record so the study
  // tracks its params; they become numbers here, once, for this run.
  const study =
    opts.paramTable !== undefined ? resolveStudyParams(declared, opts.paramTable) : declared;

  const ctx: FeaRunContext = { shape, study, owner, records, opts, diagnostics, artifacts };

  const inputs = await resolveStudyInputs(ctx);
  if (inputs === undefined) {
    return { ok: false, diagnostics: withNextActions(diagnostics), artifacts };
  }
  const { material, toolchain } = inputs;

  await mkdir(opts.outDir, { recursive: true });
  const jobDir = join(opts.outDir, 'solver');
  await mkdir(jobDir, { recursive: true });

  const resolved = await writeBrepAndResolveFaces(ctx, jobDir);
  if (resolved === undefined) {
    return { ok: false, diagnostics: withNextActions(diagnostics), artifacts };
  }

  const meshedPhase = await meshAndBindFaces(ctx, toolchain, jobDir, resolved);
  if (meshedPhase === undefined) {
    return { ok: false, diagnostics: withNextActions(diagnostics), artifacts };
  }
  const { meshed, labelled, fixedBind, loads, meshSize } = meshedPhase;

  const solved = await solveFeaDeck(ctx, toolchain, jobDir, meshed, material, fixedBind, loads);
  if (solved === undefined) {
    return { ok: false, diagnostics: withNextActions(diagnostics), artifacts };
  }
  const { solveMs, frdPath } = solved;

  let fieldsAndDat: Awaited<ReturnType<typeof readFeaFields>>;
  try {
    fieldsAndDat = await readFeaFields(jobDir, frdPath);
  } catch (e) {
    diagnostics.push(
      diag(
        'fea.mesh.too-large',
        'error',
        `feaStudy '${study.name}': CalculiX exited 0 but its result file is unusable (${(e as Error).message}). Raise meshSize (currently ${meshSize.toFixed(3)} mm) and retry.`,
        owner,
      ),
    );
    return { ok: false, diagnostics: withNextActions(diagnostics), artifacts };
  }
  const { fields, dat } = fieldsAndDat;
  try {
    rigidCouplingSummary({ mesh: meshed.mesh, fixed: { name: 'NFIXED', nodes: fixedBind.nodes }, loads }, dat);
  } catch (e) {
    diagnostics.push(diag('fea.study.load-unresolved', 'error', (e as Error).message, owner));
    return { ok: false, diagnostics: withNextActions(diagnostics), artifacts };
  }
  const zone = supportZone(
    { nodes: meshed.mesh.nodes, elements: meshed.mesh.elements, skinTris: labelled.flatMap(srf => srf.tris) },
    fixedBind.tris,
  );
  const computed = computeFeaSummary(
    ctx, material, meshed, labelled, fields, dat, loads, meshSize, solveMs, zone,
  );
  appendFeaSummaryDiagnostics(ctx, material, computed);

  artifacts.summaryPath = join(opts.outDir, 'fea-summary.json');
  await writeFile(artifacts.summaryPath, JSON.stringify(computed.summary, null, 2), 'utf8');
  return {
    ok: !diagnostics.some(d => d.severity === 'error'),
    summary: computed.summary,
    diagnostics: withNextActions(diagnostics),
    artifacts,
    raw: { mesh: { ...meshed.mesh, surfaces: labelled }, fields, supportAdjacent: zone.adjacent },
  };
}

/** Remove a job directory. Used by callers that only wanted the numbers. */
export async function cleanupJobDir(outDir: string): Promise<void> {
  await rm(outDir, { recursive: true, force: true });
}
