// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import * as replicad from 'replicad';
import { getOC } from 'replicad';
import { OcctBackend } from './occtBackend';
import { countSolids, isTopologicallyValid } from './edgeFeatureValidity';
import { volumeOf } from './booleanRecovery';
import { buildNurbsSketchOnPlane } from './pathNurbsLowerer';
import { thickenPolyhedralShell } from './thickenPolyhedralShell';
import { thickenCreasedShell } from './thickenCreasedShell';
import { clampedUniformKnots, decomposeKnots } from './nurbsKnots';
import type { SketchCommand } from '../../../shared/capture/sketchCommand';
import type { Vec3 } from '../../../shared/intent/types';

// Knot helpers live in the `nurbsKnots` leaf so `pathNurbsLowerer` (and the
// verb bridge) can share them without importing this surface lowerer back.
export { clampedUniformKnots, decomposeKnots };

/**
 * Pure OCCT-direct constructors for NURBS surfaces, thicken, and shell-wrap.
 *
 * This module is path-agnostic: it exposes pure functions that take validated
 * inputs and return `replicad.Face` or `OcctBackend`. Both the Surface peer
 * path and the descoped Shape-returning path call into these helpers.
 *
 * Validation of caller-supplied `controls` / `degree` shapes lives at the
 * capture layer (`src/modules/api.ts`). The helpers below assume well-formed
 * inputs and propagate any OCCT failure as a thrown Error which the lowerer
 * maps to a diagnostic.
 */

export interface NurbsSurfaceInputs {
  /** Control points laid out [u][v] on a rectangular grid. */
  controls: Vec3[][];
  /** Optional rational weights, same grid shape as controls. */
  weights?: number[][];
  /** Degrees in U and V. */
  degree: { u: number; v: number };
  /** Optional explicit knot vectors. Missing => clamped uniform inferred. */
  knots?: { u: number[]; v: number[] };
  /** Optional periodic flags per parametric direction. Default { false, false }. */
  periodic?: { u: boolean; v: boolean };
}

/**
 * Construct a `Geom_BSplineSurface_1` via OCCT WASM and wrap it as a
 * `BRepBuilderAPI_MakeFace_8` face. Returns a `replicad.Face`.
 *
 * Plan-vs-API deviations encountered while implementing:
 *
 *  1. Knot arrays: the plan called for `IntTools_CArray1OfReal_2` — the WASM
 *     bindings expose this type as `TColStd_Array1OfReal_2` (concrete
 *     subclass). `IntTools_CArray1OfReal` is a type alias used in method
 *     signatures only, not an instantiable class.
 *
 *  2. `BRepBuilderAPI_MakeFace_8` expects the base `Handle_Geom_Surface`,
 *     not a `Handle_Geom_BSplineSurface`. We use `Handle_Geom_Surface_2`
 *     (the constructor taking a `Geom_Surface*`).
 *
 *  3. Rational weights: `TColStd_Array2OfReal` (required by
 *     `Geom_BSplineSurface_2`) is now exposed in the WASM exports
 *     (fork kcad-v0.23.2+). When `weights` are supplied, this builder
 *     constructs a **rational** `Geom_BSplineSurface_2`, so exact
 *     circles/cylinders/spheres/conics are representable. When `weights`
 *     are absent the non-rational `Geom_BSplineSurface_1` path is used
 *     unchanged.
 *
 *  4. `BRep_Builder` is not exposed; we use `TopoDS_Builder` (its
 *     concrete subclass) for the same `MakeShell` / `Add` API.
 */
export function buildNurbsFace(opts: NurbsSurfaceInputs): replicad.Face {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const oc = getOC() as any;
  const nU = opts.controls.length;
  const nV = opts.controls[0]?.length ?? 0;
  if (nU < 2 || nV < 2) {
    throw new Error(`buildNurbsFace: control grid must be at least 2x2; got ${nU}x${nV}`);
  }
  const du = opts.degree.u;
  const dv = opts.degree.v;

  // 1-indexed (1..nU, 1..nV) per OCCT convention.
  const poles = new oc.TColgp_Array2OfPnt_2(1, nU, 1, nV);
  fillPoleGrid(poles, oc.gp_Pnt_3, opts.controls, nU, nV);

  const uK = resolveKnots(opts.knots?.u, nU, du);
  const vK = resolveKnots(opts.knots?.v, nV, dv);

  const uKnotsArr = new oc.TColStd_Array1OfReal_2(1, uK.knots.length);
  fillNumericArray(uKnotsArr, uK.knots);
  const vKnotsArr = new oc.TColStd_Array1OfReal_2(1, vK.knots.length);
  fillNumericArray(vKnotsArr, vK.knots);

  const uMultsArr = new oc.TColStd_Array1OfInteger_2(1, uK.mults.length);
  fillNumericArray(uMultsArr, uK.mults);
  const vMultsArr = new oc.TColStd_Array1OfInteger_2(1, vK.mults.length);
  fillNumericArray(vMultsArr, vK.mults);

  const uPeriodic = opts.periodic?.u ?? false;
  const vPeriodic = opts.periodic?.v ?? false;

  let surf: unknown;
  if (opts.weights) {
    // Rational path: weights bound as TColStd_Array2OfReal (fork
    // kcad-v0.23.2+ exposes TColStd_Array2OfReal_2(lowerRow, upperRow,
    // lowerCol, upperCol)). 1-indexed SetValue mirrors the poles array.
    const weightsArr = new oc.TColStd_Array2OfReal_2(1, nU, 1, nV);
    fillWeightGrid(weightsArr, opts.weights, nU, nV);
    surf = new oc.Geom_BSplineSurface_2(
      poles, weightsArr, uKnotsArr, vKnotsArr, uMultsArr, vMultsArr,
      du, dv, uPeriodic, vPeriodic,
    );
  } else {
    surf = new oc.Geom_BSplineSurface_1(
      poles, uKnotsArr, vKnotsArr, uMultsArr, vMultsArr,
      du, dv, uPeriodic, vPeriodic,
    );
  }

  // BRepBuilderAPI_MakeFace_8 wants Handle_Geom_Surface (base class), not the
  // specialized Handle_Geom_BSplineSurface. Use Handle_Geom_Surface_2.
  const handle = new oc.Handle_Geom_Surface_2(surf);
  const mkFace = new oc.BRepBuilderAPI_MakeFace_8(handle, 1e-6);
  if (!mkFace.IsDone()) {
    throw new Error('BRepBuilderAPI_MakeFace_8 failed to build NURBS face');
  }
  const topoFace = mkFace.Face();
  // Replicad's Face constructor takes a TopoDS_Face directly.
  return new replicad.Face(topoFace);
}

type OcPointConstructor = new (x: number, y: number, z: number) => unknown;

interface OcGridArray {
  SetValue(row: number, col: number, value: unknown): void;
}

interface OcNumericArray1 {
  SetValue(index: number, value: number): void;
}

function resolveKnots(
  raw: number[] | undefined,
  n: number,
  d: number,
): { knots: number[]; mults: number[] } {
  return raw ? decomposeKnots(raw) : clampedUniformKnots(n, d);
}

function fillPoleGrid(
  poles: OcGridArray,
  Pnt: OcPointConstructor,
  controls: Vec3[][],
  nU: number,
  nV: number,
): void {
  for (let i = 0; i < nU; i++) {
    if (controls[i].length !== nV) {
      throw new Error(
        `buildNurbsFace: control grid is jagged: row ${i} has ${controls[i].length} cols, expected ${nV}`,
      );
    }
    for (let j = 0; j < nV; j++) {
      const [x, y, z] = controls[i][j];
      poles.SetValue(i + 1, j + 1, new Pnt(x, y, z));
    }
  }
}

function fillWeightGrid(
  weightsArr: OcGridArray,
  weights: number[][],
  nU: number,
  nV: number,
): void {
  for (let i = 0; i < nU; i++) {
    if (weights[i].length !== nV) {
      throw new Error(
        `buildNurbsFace: weights grid is jagged: row ${i} has ` +
        `${weights[i].length} cols, expected ${nV}`,
      );
    }
    for (let j = 0; j < nV; j++) {
      weightsArr.SetValue(i + 1, j + 1, weights[i][j]);
    }
  }
}

function fillNumericArray(array: OcNumericArray1, values: number[]): void {
  for (let i = 0; i < values.length; i++) array.SetValue(i + 1, values[i]);
}

/**
 * Skin a NURBS surface through a sequence of section wires (lifted from
 * sketches). Calls `replicad.Sketch.loftWith(others, cfg, returnShell=true)`
 * so the result is a `TopoDS_Shell` — the full skinned surface, possibly
 * comprised of multiple lateral faces (for closed wires of N sections,
 * ThruSections produces 4 lateral faces tied together as a shell).
 *
 * Returns the underlying replicad shape so the consumer can thicken or
 * shell-wrap it; we do NOT collapse to a single face because that would
 * lose the full skinned surface bound to closed-wire sections.
 */
export function buildSkinnedSurface(
  sectionShapes: OcctBackend[],
  planes: Array<{ plane: 'XY' | 'YZ' | 'XZ'; origin: [number, number, number] }>,
): SkinnedSurface {
  if (sectionShapes.length < 2) {
    throw new Error(
      `buildSkinnedSurface: need at least 2 sections (got ${sectionShapes.length})`,
    );
  }
  if (planes.length !== sectionShapes.length) {
    throw new Error(
      `buildSkinnedSurface: planes count ${planes.length} must equal sections count ${sectionShapes.length}`,
    );
  }
  // Lift each sketch onto its target plane. Mirrors OcctBackend.loftFromSketches'
  // section-prep pass but inlined here so we can request the shell variant.
  //
  // Two paths:
  //   - Pen-only sketches (`_drawing` populated): lift via
  //     `Drawing.sketchOnPlane(plane, origin)` exactly as before.
  //   - NURBS-bearing sketches (`_hasNurbs` set + `_commands` populated,
  //     `_drawing` null — Slice D Task 3 leaves the pen empty because it
  //     can't construct `spline` / `nurbsSegment` / `hermiteG2_2d` edges):
  //     build the section wire directly on the target plane via
  //     `buildNurbsSketchOnPlane`, which returns a `replicad.Sketch` whose
  //     `.loftWith(...)` works the same way as the pen-derived Sketch.
  //     The `origin` offset is NOT applied on this skinned-surface path yet
  //     — path coordinates must already encode their final position.
  //     (`OcctBackend.loftFromSketches` DOES apply `origin` for its NURBS
  //     branch as of v0.17.)
  const lifted: unknown[] = [];
  for (let i = 0; i < sectionShapes.length; i++) {
    const s = sectionShapes[i] as unknown as {
      kind?: string;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      _drawing?: any;
      _hasNurbs?: boolean;
      _commands?: SketchCommand[];
    };
    if (s.kind !== 'sketch' || (!s._drawing && !s._hasNurbs)) {
      throw new Error(`buildSkinnedSurface: input ${i} is not a sketch-tagged OcctBackend`);
    }
    const p = planes[i];
    if (s._hasNurbs && s._commands) {
      lifted.push(buildNurbsSketchOnPlane(s._commands, p.plane));
    } else {
      lifted.push(s._drawing!.sketchOnPlane(p.plane, p.origin));
    }
  }
  const [first, ...rest] = lifted;
  // returnShell=true → BRepOffsetAPI_ThruSections returns a TopoDS_Shell of
  // skinned faces. For closed-wire N-section input that's 4 lateral faces
  // sewn together — the consumer (thicken/toShape) treats the whole shell
  // as one surface.
  const shellShape = (first as {
    loftWith: (others: unknown[], cfg: object, returnShell: boolean) => unknown;
  }).loftWith(rest, { ruled: false }, true);
  return { kind: 'skinned', shape: shellShape };
}

/** Tagged variant of a built NURBS surface. The lowerer treats both kinds
 *  the same for thicken / toShape, but the shell variant skips the
 *  single-face wrap step (the shell already contains all lateral faces). */
export type BuiltSurface =
  | { kind: 'face'; face: replicad.Face }
  | SkinnedSurface;

export interface SkinnedSurface {
  kind: 'skinned';
  /** Replicad-wrapped TopoDS_Shell from ThruSections. */
  shape: unknown;
}

/**
 * Thicken a single-face shell (the NURBS face) into a closed solid via
 * `BRepOffsetAPI_MakeThickSolid.MakeThickSolidBySimple`.
 *
 * Inputs: `t` is the total thickness in mm and is passed directly (no `/2`
 * halving) as the offset distance. `MakeThickSolidBySimple` is the correct
 * OCCT entry point for "close an open shell into a solid by offsetting one
 * side" — the resulting solid has thickness ≈ `t` along the surface normal.
 * The alternative `MakeThickSolidByJoin` requires a solid input plus a list
 * of faces to remove (used for hollowing an existing solid, e.g. the `shell`
 * feature), which is the wrong shape for the slice-1 NURBS use case.
 */
export class ThickenedSolidError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ThickenedSolidError';
  }
}

/** Surface area of a raw TopoDS face/shell/compound in mm². */
function rawSurfaceArea(shape: unknown): number {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const oc = getOC() as any;
  const props = new oc.GProp_GProps_1();
  try {
    oc.BRepGProp.SurfaceProperties_1(shape, props, false, false);
    const area = props.Mass();
    return Number.isFinite(area) ? area : 0;
  } finally {
    props.delete?.();
  }
}

function buildThickSolidRaw(shellTopo: unknown, t: number): unknown {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const oc = getOC() as any;
  const thicker = new oc.BRepOffsetAPI_MakeThickSolid();
  const progress = new oc.Message_ProgressRange_1();
  try {
    thicker.MakeThickSolidBySimple(shellTopo, t);
    thicker.Build(progress);
    if (!thicker.IsDone()) {
      throw new ThickenedSolidError('BRepOffsetAPI_MakeThickSolid failed (IsDone=false)');
    }
    return thicker.Shape();
  } finally {
    thicker.delete?.();
    progress.delete?.();
  }
}

/**
 * Why a thickened result is not trustworthy, or null when it is.
 *
 * OCCT can return `IsDone()=true` with a topologically valid solid whose
 * volume is physically impossible: a self-intersecting offset collapses the
 * wall (V << area·t) or balloons it (V >> area·t). Those are exactly the
 * solids that later make the interference checker report an overlap larger
 * than the source panel (~3.46e9 mm³ on a 2.0e6 mm³ fascia).
 */
function thickenedResultProblem(raw: unknown, area: number, t: number): string | null {
  if (!isTopologicallyValid(raw)) {
    return 'the result fails the BRep validity check (self-intersecting or open shell)';
  }
  const solids = countSolids(raw);
  if (solids === 0) return 'the result contains no closed solid';
  if (solids > 1) return `the offset split into ${solids} solids`;
  const volume = volumeOf(getOC(), raw);
  if (!Number.isFinite(volume) || volume <= 0) return 'the result has no measurable volume';
  const expected = area * t;
  if (!(expected > 0)) return 'the input surface has no measurable area';
  const ratio = volume / expected;
  if (ratio < 0.2) {
    return `the offset collapsed (volume ${volume.toFixed(1)} mm³ is ${(ratio * 100).toFixed(0)}% of area × t; the offset is larger than the local curvature radius)`;
  }
  if (ratio > 5) {
    return `the offset volume is implausible (${volume.toFixed(1)} mm³ is ${ratio.toFixed(1)}× area × t; self-intersecting offset)`;
  }
  return null;
}

/**
 * `MakeThickSolidBySimple` returns its solid inside-out (negative signed
 * volume) on every input tried, flat patch included. Booleans then treat the
 * part as the space outside it: a hole cut removes nothing and a union loses
 * material. Reverse it so the material lies inside the boundary.
 */
function outwardSolid(raw: unknown): unknown {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const oc = getOC() as any;
  const props = new oc.GProp_GProps_1();
  try {
    oc.BRepGProp.VolumeProperties_1(raw, props, false, false, false);
    return props.Mass() < 0 ? (raw as { Reversed: () => unknown }).Reversed() : raw;
  } finally {
    props.delete?.();
  }
}

/** The join-offset solid when it passes validation, else null. A rejected
 *  join offset must not hide the simple offset on the same side. */
function acceptedCreasedThicken(shellTopo: unknown, t: number, area: number): unknown | null {
  const raw = thickenCreasedShell(shellTopo, t);
  if (raw === null) return null;
  let problem: string | null = 'unchecked';
  try {
    problem = thickenedResultProblem(raw, area, t);
  } finally {
    if (problem !== null) (raw as { delete?: () => void }).delete?.();
  }
  return problem === null ? raw : null;
}

/** Build a validated thickened solid from an open shell (polyhedral shells
 *  via {@link thickenPolyhedralShell}, other multi-face shells via
 *  {@link thickenCreasedShell}), trying both
 *  orientations before failing. Throws {@link ThickenedSolidError}. */
function thickenShellRaw(shellTopo: unknown, t: number): OcctBackend {
  const area = rawSurfaceArea(shellTopo);
  const reasons: string[] = [];
  for (let pass = 0; pass < 2; pass++) {
    const reversed = pass === 1 ? (shellTopo as { Reversed: () => unknown }).Reversed() : null;
    const candidate = reversed ?? shellTopo;
    let raw: unknown = null;
    try {
      raw = thickenPolyhedralShell(candidate, t) ?? acceptedCreasedThicken(candidate, t, area);
      raw ??= buildThickSolidRaw(candidate, t);
      const problem = thickenedResultProblem(raw, area, t);
      if (problem === null) {
        const accepted = outwardSolid(raw);
        if (accepted === raw) raw = null;
        return new OcctBackend(replicad.cast(accepted) as replicad.Shape3D);
      }
      reasons.push(problem);
    } catch (e) {
      reasons.push(e instanceof Error ? e.message : String(e));
    } finally {
      (raw as { delete?: () => void } | null)?.delete?.();
      (reversed as { delete?: () => void } | null)?.delete?.();
    }
  }
  throw new ThickenedSolidError(`thicken rejected the result: ${reasons.join(' / ')}`);
}

/**
 * Thicken a single-face shell (the NURBS face) or a skinned shell into a
 * closed solid via `BRepOffsetAPI_MakeThickSolid.MakeThickSolidBySimple`.
 *
 * Inputs: `t` is the total thickness in mm and is passed directly (no `/2`
 * halving) as the offset distance. `MakeThickSolidBySimple` is the correct
 * OCCT entry point for "close an open shell into a solid by offsetting one
 * side" — the resulting solid has thickness ≈ `t` along the surface normal.
 * The alternative `MakeThickSolidByJoin` requires a solid input plus a list
 * of faces to remove (used for hollowing an existing solid, e.g. the `shell`
 * feature), which is the wrong shape for the slice-1 NURBS use case.
 *
 * The result is validated (BRepCheck, one solid, plausible volume). When the
 * first orientation is rejected, the reversed shell is retried; if both fail
 * the caller gets a {@link ThickenedSolidError} instead of a bad solid.
 */
export function thickenFace(surface: replicad.Face | BuiltSurface, t: number): OcctBackend {
  if (!(t > 0 && Number.isFinite(t))) {
    throw new Error(`thickenFace: t must be a positive finite number; got ${t}`);
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const oc = getOC() as any;

  // Discriminator: skinned shell (multi-face) → pass shell directly;
  // bare Face or 'face' wrapper → wrap as a single-face shell first.
  let shellTopo: unknown;
  if (typeof surface === 'object' && surface !== null && (surface as { kind?: string }).kind === 'skinned') {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    shellTopo = ((surface as SkinnedSurface).shape as any).wrapped;
  } else {
    // Either a bare Face or a { kind: 'face', face } wrapper.
    const face: replicad.Face =
      typeof surface === 'object' && surface !== null && (surface as { kind?: string }).kind === 'face'
        ? (surface as { kind: 'face'; face: replicad.Face }).face
        : (surface as replicad.Face);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const faceTopo = (face as any).wrapped;
    const builder = new oc.TopoDS_Builder();
    const shell = new oc.TopoDS_Shell();
    builder.MakeShell(shell);
    builder.Add(shell, faceTopo);
    shellTopo = shell;
  }

  return thickenShellRaw(shellTopo, t);
}

/**
 * `Shape.thicken(t)` kernel entry: thicken a sewn multi-patch shell (or a
 * `surfaceToShape()` shell) into a validated solid.
 *
 * Rejects already-solid input: a closed solid has no free surface to offset
 * from, and OCCT would treat the call as a hollowing join.
 */
export function thickenShell(shape: OcctBackend, t: number): OcctBackend {
  if (!(t > 0 && Number.isFinite(t))) {
    throw new Error(`thickenShell: t must be a positive finite number; got ${t}`);
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const raw = (shape.getReplicadShape() as any).wrapped;
  if (!raw) throw new Error('thickenShell: could not access .wrapped on the input shape');
  if (countSolids(raw) > 0) {
    throw new ThickenedSolidError('the input is a closed solid; .thicken(t) expects an open shell from sew() or surfaceToShape()');
  }
  return thickenShellRaw(raw, t);
}

/**
 * Wrap a NURBS face as a single-face Shape (zero-volume shell). The resulting
 * `OcctBackend` has no `kind` and no historyMap — it's a shell whose
 * `.boundingBox()` etc. still work. `.volume()` returns 0 (or near-zero).
 */
export function faceToShape(surface: replicad.Face | BuiltSurface): OcctBackend {
  // Skinned shell path: just rewrap the shell as a Shape3D.
  if (typeof surface === 'object' && surface !== null && (surface as { kind?: string }).kind === 'skinned') {
    return new OcctBackend((surface as SkinnedSurface).shape as replicad.Shape3D);
  }
  const face: replicad.Face =
    typeof surface === 'object' && surface !== null && (surface as { kind?: string }).kind === 'face'
      ? (surface as { kind: 'face'; face: replicad.Face }).face
      : (surface as replicad.Face);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const oc = getOC() as any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const faceTopo = (face as any).wrapped;
  const builder = new oc.TopoDS_Builder();
  const shell = new oc.TopoDS_Shell();
  builder.MakeShell(shell);
  builder.Add(shell, faceTopo);
  // Wrap via replicad.cast() so the resulting Shape3D has the proper
  // replicad wrapper around the OCCT TopoDS_Shell. Without this, measureVolume
  // etc. trip on undefined `$$` pointers.
  const wrapped = replicad.cast(shell) as replicad.Shape3D;
  return new OcctBackend(wrapped);
}
