// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
// src/kernel/fea/types.ts
//
// Data shapes exchanged between the four stages of the FEA runner:
// gmsh mesher -> .inp writer -> CalculiX -> .frd/.dat parsers -> summary.
//
// Units throughout: mm, N, MPa. That triple is self-consistent for CalculiX
// (which is unit-agnostic), matches kernelCAD's mm geometry, and is why the
// material table stores MPa rather than Pa.

import type { FeaMaterialProps } from '../../shared/intent/feaStudyRecord';
import type { MotionPartLoadSample } from '../../shared/intent/motionLoadRecord';

/** One 10-node quadratic tetrahedron, node ids in GMSH local order. */
export interface FeaTet10 {
  id: number;
  /** Exactly 10 node ids, gmsh element-type-11 ordering. */
  nodes: readonly number[];
}

/** Element-quality statistics reported by gmsh, used for trust flags. */
export interface FeaMeshQuality {
  /** Minimum signed inverse condition number over all tets. <= 0 means an
   *  inverted element; below ~0.1 the stress field is not trustworthy. */
  minSICN: number;
  meanSICN: number;
  /** Count of tets below the low-quality threshold. */
  lowQualityCount: number;
  /** Threshold `lowQualityCount` was measured against. */
  lowQualityThreshold: number;
}

/** A geometric surface of the meshed solid, as gmsh sees it. `ref` is filled
 *  in when the surface matched a kernelCAD face (centroid + area), which is
 *  what turns a node-level stress peak into a named region. */
export interface FeaSurface {
  tag: number;
  centroid: [number, number, number];
  area: number;
  nodes: readonly number[];
  /** Corner-node triples of the surface mesh — the skin the heatmap renders. */
  tris: readonly (readonly [number, number, number])[];
  ref?: string;
}

export interface FeaMesh {
  /** node id -> [x, y, z] in mm. */
  nodes: ReadonlyMap<number, readonly [number, number, number]>;
  elements: readonly FeaTet10[];
  surfaces: readonly FeaSurface[];
  quality: FeaMeshQuality;
  /** Target element size actually used, mm. */
  meshSize: number;
}

/** A named node set written into the .inp — the resolved boundary conditions. */
export interface FeaNodeSet {
  name: string;
  nodes: readonly number[];
}

/** One applied load after face resolution: the total force spread over the
 *  node set. */
export interface FeaResolvedLoad {
  name: string;
  set: FeaNodeSet;
  /** Total force on the set, N. */
  force: readonly [number, number, number];
  /** Corner-node triangles of the loaded surfaces. When present the deck
   *  writer spreads the force as a consistent uniform traction (area-weighted,
   *  on the quadratic faces' mid-side nodes); when absent it falls back to an
   *  equal split over `set`. */
  tris?: readonly (readonly [number, number, number])[];
  /** Remote wrench this load came from, in the shape frame. */
  pointMm?: readonly [number, number, number];
  momentNmm?: readonly [number, number, number];
  /** Explicit rigid transfer changes patch stiffness and uses independent
   * reference/rotation nodes. Default distributed preserves only the wrench. */
  coupling?: 'distributed' | 'rigid';
  /** Explicit nodal forces from a remote wrench. When present the deck writer
   *  uses them instead of a uniform traction; the resultant is still `force`. */
  nodalForces?: readonly { readonly node: number; readonly force: readonly [number, number, number] }[];
  /** Motion-study provenance, echoed in the summary and the ledger. */
  fromMotion?: MotionPartLoadSample;
}

export interface FeaJobSpec {
  mesh: FeaMesh;
  material: FeaMaterialProps;
  fixed: FeaNodeSet;
  loads: readonly FeaResolvedLoad[];
}

/** Per-node solved fields. Arrays are parallel to `nodeIds`. */
export interface FeaFieldResult {
  nodeIds: readonly number[];
  /** [ux, uy, uz] mm per node. */
  displacement: readonly (readonly [number, number, number])[];
  /** Von Mises stress, MPa, per node. */
  vonMises: readonly number[];
  /** CalculiX's own nodal stress-error estimator, percent, per node.
   *  Empty when the solver did not emit an ERROR block. */
  stressErrorPercent: readonly number[];
}

/** Totals parsed out of the .dat file. */
export interface FeaDatResult {
  /** Total reaction force on the fixed set, N. Compared against the applied
   *  load as an equilibrium check — the cheapest proof the model solved the
   *  problem that was posed. */
  totalReactionForce?: readonly [number, number, number];
  /** Explicit NODE PRINT U records, including ideal-rigid reference DOFs. */
  nodeDisplacements?: readonly {
    node: number;
    displacement: readonly [number, number, number];
  }[];
}

/** One high-stress region of the part. */
export interface FeaHotSpot {
  /** `@kc[...]` face ref when the surface matched a kernelCAD face,
   *  otherwise `surface#<gmsh tag>`. */
  region: string;
  maxVonMisesMPa: number;
  /** Node the peak was measured at, and where it sits in mm. */
  nodeId: number;
  at: [number, number, number];
  safetyFactor: number;
}

export interface FeaRigidCouplingSummary {
  load: string;
  pointMm: readonly [number, number, number];
  coupledNodeCount: number;
  referenceNode: number;
  rotationNode: number;
  referenceDisplacementMm: readonly [number, number, number];
  rotationRad: readonly [number, number, number];
  assumption: string;
}

export interface FeaSummary {
  /** Opt-in ideal rigid interfaces; absent for the default distributed path. */
  rigidCouplings?: readonly FeaRigidCouplingSummary[];
  study: string;
  /** Which solver produced the numbers: CalculiX on a gmsh tet mesh (absent
   *  on older summaries), or the in-process voxel solver used when that
   *  toolchain is not installed (always `trust.meshTrusted: false`). */
  solver?: 'calculix' | 'in-process-voxel';
  material: { name: string } & FeaMaterialProps;
  maxVonMisesMPa: number;
  maxVonMisesAt: [number, number, number];
  maxDisplacementMm: number;
  maxDisplacementAt: [number, number, number];
  minSafetyFactor: number;
  minSafetyFactorRequired?: number;
  nodeCount: number;
  elementCount: number;
  meshSizeMm: number;
  quality: FeaMeshQuality;
  /** Worst nodal stress-error estimate in percent over the high-stress part
   *  of the governing field (von Mises >= half the governing peak), or
   *  undefined when the solver emitted no error block. */
  maxStressErrorPercent?: number;
  /** Trust flags an agent must read before believing the numbers. */
  trust: FeaTrust;
  hotSpots: readonly FeaHotSpot[];
  /** Which nodes the governing values above (maxVonMises*, minSafetyFactor,
   *  hotSpots, maxStressErrorPercent, trust) were taken over.
   *  'away-from-supports': nodes within 0.4 x the local wall thickness of a
   *  fixed-face edge (the support zone) are excluded, because a rigid clamp makes the stress there singular and
   *  mesh-dependent. 'all-nodes': the support zone covered too much of the
   *  part to exclude, so the raw field governs. Absent when the fixed region
   *  has no edge. */
  governingField?: 'away-from-supports' | 'all-nodes';
  /** Solved nodes in the support zone. */
  supportAdjacentNodeCount?: number;
  /** Range of the support-zone radius over the fixed-face edges, mm. */
  supportZoneRadiusMm?: { min: number; max: number };
  /** Raw peak von Mises inside that support zone, MPa, and where it is. A
   *  clamp idealisation value: it grows as the mesh is refined, and real bolt
   *  clamping spreads it. */
  peakAtSupportMPa?: number;
  peakAtSupportAt?: [number, number, number];
  peakAtSupportRegion?: string;
  /** Worst solver error estimate inside the support zone, percent. */
  maxStressErrorAtSupportPercent?: number;
  /** Automatic mesh refinement record (autoRefine.ts). Present when the run
   *  was allowed to refine; the summary's own numbers are from the LAST
   *  (finest) pass listed here. */
  refinement?: FeaRefinement;
  appliedForceN: [number, number, number];
  /** Applied moment about the remote load point, N·mm, when the load was a
   *  remote wrench. */
  appliedMomentNmm?: [number, number, number];
  reactionForceN?: [number, number, number];
  /** Relative equilibrium residual |R + F| / |F|. Near 0 is healthy. */
  equilibriumResidual?: number;
  /** Provenance of a motion-derived load. The ledger names this pose. */
  loadsFrom?: MotionPartLoadSample;
  solveMs: number;
  meshMs: number;
}

export interface FeaTrust {
  /** false when mesh quality or the solver's own error estimate says the
   *  stress field should not be believed as-is. */
  meshTrusted: boolean;
  reasons: readonly string[];
}

/** One solve of an auto-refined run. */
export interface FeaRefinementPass {
  meshSizeMm: number;
  elementCount: number;
  /** Governing peak von Mises (away from the supports), MPa. */
  governingPeakMPa: number;
  maxStressErrorPercent?: number;
  /** The per-mesh trust check of this pass on its own. */
  meshTrusted: boolean;
}

/** Why auto-refinement stopped where it did. */
export type FeaRefinementStop =
  /** The last pass passed the per-mesh trust check. */
  | 'trusted'
  /** Untrusted for element quality only (slivers / inverted elements),
   *  which a smaller element size does not reliably fix. */
  | 'quality-limited'
  /** The solver emitted no error estimate to refine against. */
  | 'no-error-estimate'
  /** The finer pass would exceed the element budget. */
  | 'element-budget'
  /** The finer pass failed (mesh or solve); the first pass stands. */
  | 'pass-failed'
  /** The finer pass solved and is still untrusted. */
  | 'still-untrusted';

export interface FeaRefinement {
  /** Every solve in order, coarsest first; the summary is the last one. */
  passes: readonly FeaRefinementPass[];
  stoppedBy: FeaRefinementStop;
  /** Why it stopped, in words (budget numbers, the failed pass's error). */
  note?: string;
}
