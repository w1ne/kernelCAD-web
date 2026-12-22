// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import type { Param, ScriptLocation, Vec3, FeatureId, FeatureRef } from './types';

/**
 * Stable per-session identifier for a captured NURBS surface. Parallel to
 * `FeatureId` but minted by a separate counter so the two id streams cannot
 * collide (surface_1 vs box_1 etc.). Surfaces never enter `FeatureRecord` —
 * they live in their own `SurfaceRecord` list on the `CaptureSession`.
 */
export type SurfaceId = string;

/**
 * Data payload for a `nurbsSurface(...)` call captured in the session. The
 * lowerer reads this directly via `CaptureSession.getSurfaceRecord(id)`
 * before resolving the per-record `surface` FeatureRef into a Replicad
 * `Face` cached on the OcctLowerer.
 *
 * Weights are honored: when supplied, the lowerer builds a rational surface
 * (OCCT `Geom_BSplineSurface_2`), so exact circles/cylinders/spheres/conics
 * are representable. See `src/kernel/backends/occt/nurbsSurfaceLowerer.ts`.
 */
export interface NurbsSurfaceData {
  kind: 'nurbsSurface';
  controls: Vec3[][];
  weights?: number[][];
  degree: { u: number; v: number };
  knots?: { u: number[]; v: number[] };
  periodic?: { u: boolean; v: boolean };
}

/**
 * Data payload for `surfaceFromCurves(sections)`. Sections are referenced
 * by the underlying FeatureId of each `Sketch` so the lowerer can pull the
 * lifted face wires from the session's record list at lower time.
 */
export interface SurfaceFromCurvesData {
  kind: 'surfaceFromCurves';
  sectionIds: FeatureId[];
}

/** One continuity grade per boundary edge, in loop order. */
export type BoundaryContinuity = 'C0' | 'C1' | 'C2';

/**
 * Data payload for `surfaceFromBoundary(curves)` — a filled surface closing
 * the interior of a loop of 3 or more boundary curves. Lowers to OCCT's
 * `BRepOffsetAPI_MakeFilling` (audited 2026-05-18; the plan's
 * `BRepFill_Filling` name is not exposed in this bundle, but
 * `BRepOffsetAPI_MakeFilling` is the same algorithm under a different name).
 *
 * `curveIds` are in walk order. The capture-time corner-coincidence check
 * requires `curve[i].end ≈ curve[(i+1)%N].start` within 1e-6 mm for an
 * N-curve loop, and `continuity` carries one grade per curve.
 */
export interface CoonsPatchData {
  kind: 'coonsPatch';
  /** At least 3 boundary curves, in loop (walk) order. */
  curveIds: FeatureId[];
  /** Per-edge continuity flag, in the same order as `curveIds`. Maps to
   *  `GeomAbs_C0 | GeomAbs_C1 | GeomAbs_C2` at lower time. */
  continuity: BoundaryContinuity[];
  /** Sampling density per boundary curve (NbPtsOnCur on
   *  `BRepOffsetAPI_MakeFilling`). Defaults to 15 when absent. */
  sampling?: number;
}

/**
 * Data payload for `surface.trimTo(by)` / `surface.split(by)`. Produced at
 * capture time only — no geometry is computed here. The lowerer (Task 3) reads
 * `surfaceId`, resolves the cutter via `byRef`, runs OCCT BRepAlgoAPI_Section,
 * and returns the trimmed/split result. `op: 'trim'` keeps the portion chosen
 * by the keep-side heuristic (the larger surviving piece).
 *
 * `op: 'split'` records one requested output piece from the imprinted split.
 * `surface.split(by)` creates two records with `piece: 0` and `piece: 1` and
 * returns both `SurfaceProxy`s as a tuple.
 */
export interface SurfaceTrimData {
  kind: 'surfaceTrim';
  surfaceId: SurfaceId;
  byRef: { surfaceId: SurfaceId } | { featureRef: FeatureRef };
  op: 'trim' | 'split';
  piece?: 0 | 1;
}

/**
 * Data payload for `surface.offset(distance)`. The base surface is resolved
 * through the same `SurfaceId` recursion as `surfaceTrim`; the signed
 * distance lives on `SurfaceRecord.params.distance` so a ParamRef is
 * resolved against the run's param table at lower time.
 *
 * Positive distance offsets along the base face normal; negative offsets
 * against it. Offset surfaces are untrimmed in parameter space and keep the
 * base face's boundary, matching OCCT's `BRepOffsetAPI_MakeOffsetShape`.
 */
export interface SurfaceOffsetData {
  kind: 'surfaceOffset';
  surfaceId: SurfaceId;
}

/**
 * Capture-time record for a Surface. Parallel to `FeatureRecord` but lives
 * on `CaptureSession.surfaceRecords`. Carries enough data for the lowerer
 * to rebuild the surface from session state alone.
 */
export interface SurfaceRecord {
  id: SurfaceId;
  kind: 'nurbsSurface' | 'surfaceFromCurves' | 'coonsPatch' | 'surfaceTrim' | 'surfaceOffset';
  params: Record<string, Param>;
  data: NurbsSurfaceData | SurfaceFromCurvesData | CoonsPatchData | SurfaceTrimData | SurfaceOffsetData;
  scriptLocation?: ScriptLocation;
  /** Optional structured diagnostics from capture-time validation. */
  diagnostics?: import('../diagnostics/diagnostic').CompilerDiagnostic[];
}
