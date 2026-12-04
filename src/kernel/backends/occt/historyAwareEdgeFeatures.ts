// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
/**
 * Direct-OCCT edge-feature helpers with history capture.
 * Same pattern as historyAwareBooleans: bypass Replicad to read
 * BRepFilletAPI_MakeFillet / BRepFilletAPI_MakeChamfer history before
 * the builder is discarded.
 *
 * Why not Replicad: Replicad's Shape3D.fillet/chamfer/shell discard
 * the underlying builder before history can be read. We reconstruct
 * the operation directly on the underlying TopoDS_Shape and read the
 * history before calling delete() on the builder.
 *
 * Pinned to replicad@0.20.5 — relies on `body.getReplicadShape()` to reach
 * the underlying TopoDS_Shape via its `.wrapped` accessor.
 */

import { getOC } from 'replicad';
import type { OcctBackend } from './occtBackend';
import type { FaceHash, EdgeHash, HistoryMap } from '../../naming/evolutionRecord';
import type { FilletContinuity } from '../../../shared/intent/filletContinuityRecord';
import { shellByOffsetSubtract } from './shellOffsetFallback';
import { isValidShape } from './booleanRecovery';

export interface EdgeFeatureHistoryResult {
  /** The result TopoDS_Shape, ready to wrap in a new OcctBackend. */
  shape: unknown;  // TopoDS_Shape — opaque OCCT handle
  /** For each input face hash: its corresponding output face hashes (1 = modified, >1 = split). */
  faceHistory: Map<FaceHash, FaceHash[]>;
  /** Same for edges. */
  edgeHistory: Map<EdgeHash, EdgeHash[]>;
  /** Input face hashes that were entirely removed by the operation. */
  deletedFaces: Set<FaceHash>;
  /** Input edge hashes that were entirely removed. */
  deletedEdges: Set<EdgeHash>;
  /** shell only: `offset-subtract` when every thick-solid join mode failed
   *  and the offset-and-subtract fallback built the wall; `closed-hollow`
   *  when no face was opened and the cavity was cut from the inward offset. */
  strategy?: 'thick-solid' | 'offset-subtract' | 'closed-hollow';
}

export interface EdgeRefForFilleting {
  /** Hash of the input edge (from `body.edgeHashes()`). */
  hash: EdgeHash;
}

const HASH_UPPER = 2147483647;  // INT32_MAX, safe upper bound for OCCT HashCode

/**
 * Internal helper: re-resolve an edge hash to its TopoDS_Edge subshape on a body.
 * Enumerates edges via TopExp_Explorer_2; returns the first match.
 * Cleans up the explorer via try/finally.
 */
function findEdgeByHash(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  oc: any,
  bodyShape: unknown,
  hash: EdgeHash,
): unknown {
  const explorer = new oc.TopExp_Explorer_2(
    bodyShape,
    oc.TopAbs_ShapeEnum.TopAbs_EDGE,
    oc.TopAbs_ShapeEnum.TopAbs_SHAPE,
  );
  let found: unknown = null;
  try {
    while (explorer.More()) {
      const e = explorer.Current();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      if ((e as any).HashCode(HASH_UPPER).toString(16) === hash) {
        // Downcast from TopoDS_Shape to TopoDS_Edge — required by BRepFilletAPI_MakeFillet::Add_2
        // and BRepFilletAPI_MakeChamfer::Add_2. TopExp_Explorer.Current() returns the generic
        // TopoDS_Shape base; OCCT's binding requires the concrete subtype.
        found = oc.TopoDS.Edge_1(e);
        break;
      }
      explorer.Next();
    }
  } finally {
    explorer.delete();
  }
  if (!found) throw new Error(`historyAwareEdgeFeatures: edge hash ${hash} not found on body`);
  return found;
}

/**
 * Read a TopTools_ListOfShape into an array of hex hash strings.
 *
 * The `begin()`/`end()` STL iterator approach is not bound in the WASM module
 * (the NCollection_StlIterator template instantiation for this list is unregistered).
 * Instead we copy the list and iterate destructively via `First_1()` + `RemoveFirst()`.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function listToHashStrings(oc: any, list: any): string[] {
  const result: string[] = [];
  const copy = new oc.TopTools_ListOfShape_3(list);
  try {
    while (!copy.IsEmpty()) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      result.push((copy.First_1() as any).HashCode(HASH_UPPER).toString(16));
      copy.RemoveFirst();
    }
  } finally {
    copy.delete();
  }
  return result;
}

/** Hashes of every sub-shape of `typeEnum` in `shape`. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function subShapeHashes(oc: any, shape: unknown, typeEnum: unknown): Set<string> {
  const hashes = new Set<string>();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const explorer = new oc.TopExp_Explorer_2(shape, typeEnum as any, oc.TopAbs_ShapeEnum.TopAbs_SHAPE);
  try {
    for (; explorer.More(); explorer.Next()) hashes.add(explorer.Current().HashCode(HASH_UPPER).toString(16));
  } finally {
    explorer.delete();
  }
  return hashes;
}

/**
 * Enumerate all faces (or edges) of `bodyShape`, query the builder for
 * Modified/IsDeleted, and populate the history/deleted maps.
 * Wraps the TopExp_Explorer_2 in try/finally to guarantee cleanup.
 *
 * `IsDeleted` is not trusted for a sub-shape the result still contains:
 * BRepFilletAPI_MakeChamfer/MakeFillet report the untouched edges of a
 * rebuilt face as deleted (`box.chamfer(0.5, { face: 'bottom' })` "deletes"
 * the four top edges although the result keeps them), which dropped their
 * `top-perimeter` labels.
 */
function enumerateAndRecord(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  oc: any,
  bodyShape: unknown,
  typeEnum: unknown,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  builder: any,
  history: Map<string, string[]>,
  deleted: Set<string>,
): void {
  const kept = subShapeHashes(oc, builder.Shape(), typeEnum);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const explorer = new oc.TopExp_Explorer_2(bodyShape, typeEnum as any, oc.TopAbs_ShapeEnum.TopAbs_SHAPE);
  try {
    while (explorer.More()) {
      const sub = explorer.Current();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const inputHash = (sub as any).HashCode(HASH_UPPER).toString(16);
      if (kept.has(inputHash)) {
        // Unchanged: no history entry, the hash carries over.
      } else if (builder.IsDeleted(sub)) {
        deleted.add(inputHash);
      } else {
        const modified = builder.Modified(sub);
        try {
          const modifiedHashes = listToHashStrings(oc, modified);
          if (modifiedHashes.length > 0) {
            history.set(inputHash, modifiedHashes);
          }
        } finally {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (modified as any).delete();
        }
      }
      explorer.Next();
    }
  } finally {
    explorer.delete();
  }
}

/**
 * Apply a fillet of `radius` to the specified edges of `body`, capturing
 * face/edge evolution history from BRepFilletAPI_MakeFillet.
 *
 * `continuity` (Slice C Task 6): `'G1'` (default) leaves the OCCT default
 * (`ChFi3d_Polynomial` / `GeomAbs_G1`). `'G2'` calls
 * `SetContinuity(GeomAbs_G2, 1e-4)` *before* adding edges so the internal
 * blend surface is curvature-continuous. The construction-time fillet form
 * stays `ChFi3d_Rational` (matches the historical default in this codebase).
 *
 * `endRadius` tapers each edge's round linearly from `radius` at the edge's
 * low end to `endRadius` at its high end (see `startsAtLowEnd`).
 *
 * @throws {Error} If any edge hash is not found on the body.
 * @throws {Error} If the fillet builder fails (IsDone() === false).
 */
export function filletWithHistory(
  body: OcctBackend,
  edges: readonly EdgeRefForFilleting[],
  radius: number,
  continuity: FilletContinuity = 'G1',
  endRadius?: number,
): EdgeFeatureHistoryResult {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const oc = getOC() as any;
  // Access the underlying TopoDS_Shape via the public getReplicadShape() accessor,
  // then read the .wrapped property which is the OCCT TopoDS_Shape handle.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const bodyShape = (body.getReplicadShape() as any).wrapped;
  if (!bodyShape) {
    throw new Error('historyAwareEdgeFeatures: could not access .wrapped on body shape');
  }

  const builder = new oc.BRepFilletAPI_MakeFillet(bodyShape, oc.ChFi3d_FilletShape.ChFi3d_Rational);
  if (continuity === 'G2') {
    // Internal blend surface curvature-continuity. 1e-4 angular tolerance
    // matches the OCCT default for G2 internal continuity (`BRepFilletAPI`
    // accepts any angle tol > 0; the audit recommends 1e-4 for sub-mm builds).
    builder.SetContinuity(oc.GeomAbs_Shape.GeomAbs_G2, 1e-4);
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const progress = new (oc as any).Message_ProgressRange_1();
  try {
    for (const e of edges) {
      const edgeShape = findEdgeByHash(oc, bodyShape, e.hash);
      if (endRadius === undefined) builder.Add_2(radius, edgeShape);
      else if (startsAtLowEnd(oc, edgeShape)) builder.Add_3(radius, endRadius, edgeShape);
      else builder.Add_3(endRadius, radius, edgeShape);
    }
    builder.Build(progress);
    if (!builder.IsDone()) {
      throw new Error(
        `filletWithHistory: BRepFilletAPI_MakeFillet failed (radius ${radius}${endRadius === undefined ? '' : ` to ${endRadius}`}, ${edges.length} edges, continuity ${continuity})`,
      );
    }
    const resultShape = builder.Shape();

    const faceHistory = new Map<FaceHash, FaceHash[]>();
    const edgeHistory = new Map<EdgeHash, EdgeHash[]>();
    const deletedFaces = new Set<FaceHash>();
    const deletedEdges = new Set<EdgeHash>();

    enumerateAndRecord(oc, bodyShape, oc.TopAbs_ShapeEnum.TopAbs_FACE, builder, faceHistory, deletedFaces);
    enumerateAndRecord(oc, bodyShape, oc.TopAbs_ShapeEnum.TopAbs_EDGE, builder, edgeHistory, deletedEdges);

    return { shape: resultShape, faceHistory, edgeHistory, deletedFaces, deletedEdges };
  } finally {
    builder.delete();
    progress.delete();
  }
}

/**
 * Whether the start of `edge`'s parameter range (the end `Add_3` gives `R1`) is the
 * edge's low end: the lower coordinate on the axis the edge spans most.
 * A tapered fillet puts `radius` at the low end and `endRadius` at the high
 * end, independent of how the kernel happens to orient the edge.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function startsAtLowEnd(oc: any, edge: unknown): boolean {
  const curve = new oc.BRepAdaptor_Curve_2(edge);
  const first = curve.Value(curve.FirstParameter());
  const last = curve.Value(curve.LastParameter());
  const d = [last.X() - first.X(), last.Y() - first.Y(), last.Z() - first.Z()];
  for (const handle of [curve, first, last]) handle.delete();
  const axis = d.reduce((best, v, i) => (Math.abs(v) > Math.abs(d[best]) ? i : best), 0);
  return d[axis] >= 0;
}

/**
 * Second leg of an asymmetric chamfer. `distance` is measured on `face`
 * (the TopoDS_Face of the body that borders every chamfered edge); the other
 * leg is `distance2` on the opposite face, or follows from `angleDeg`, the
 * angle between the bevel and `face`.
 */
export interface ChamferLegs {
  face: unknown;
  distance2?: number;
  angleDeg?: number;
}

/** Hashes of the `edges` that do not border `face`. */
export function edgesNotOnFace(face: unknown, edges: readonly EdgeRefForFilleting[]): EdgeHash[] {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const oc = getOC() as any;
  const onFace = new Set<EdgeHash>();
  const explorer = new oc.TopExp_Explorer_2(face, oc.TopAbs_ShapeEnum.TopAbs_EDGE, oc.TopAbs_ShapeEnum.TopAbs_SHAPE);
  try {
    for (; explorer.More(); explorer.Next()) {
      onFace.add(explorer.Current().HashCode(HASH_UPPER).toString(16));
    }
  } finally {
    explorer.delete();
  }
  return edges.map((e) => e.hash).filter((hash) => !onFace.has(hash));
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function addChamferEdge(oc: any, builder: any, distance: number, edgeShape: unknown, legs?: ChamferLegs): void {
  if (!legs) {
    builder.Add_2(distance, edgeShape);
    return;
  }
  const face = oc.TopoDS.Face_1(legs.face);
  if (legs.angleDeg !== undefined) builder.AddDA(distance, (legs.angleDeg * Math.PI) / 180, edgeShape, face);
  else builder.Add_3(distance, legs.distance2, edgeShape, face);
}

/**
 * Apply a chamfer of `distance` to the specified edges of `body`, capturing
 * face/edge evolution history from BRepFilletAPI_MakeChamfer. `legs` makes
 * the bevel asymmetric (two distances, or distance and angle).
 *
 * @throws {Error} If any edge hash is not found on the body.
 * @throws {Error} If the chamfer builder fails (IsDone() === false).
 */
export function chamferWithHistory(
  body: OcctBackend,
  edges: readonly EdgeRefForFilleting[],
  distance: number,
  legs?: ChamferLegs,
): EdgeFeatureHistoryResult {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const oc = getOC() as any;
  // Access the underlying TopoDS_Shape via the public getReplicadShape() accessor,
  // then read the .wrapped property which is the OCCT TopoDS_Shape handle.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const bodyShape = (body.getReplicadShape() as any).wrapped;
  if (!bodyShape) {
    throw new Error('historyAwareEdgeFeatures: could not access .wrapped on body shape');
  }

  const builder = new oc.BRepFilletAPI_MakeChamfer(bodyShape);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const progress = new (oc as any).Message_ProgressRange_1();
  try {
    for (const e of edges) {
      const edgeShape = findEdgeByHash(oc, bodyShape, e.hash);
      addChamferEdge(oc, builder, distance, edgeShape, legs);
    }
    builder.Build(progress);
    if (!builder.IsDone()) {
      throw new Error(
        `chamferWithHistory: BRepFilletAPI_MakeChamfer failed (distance ${distance}, ${edges.length} edges)`,
      );
    }
    const resultShape = builder.Shape();

    const faceHistory = new Map<FaceHash, FaceHash[]>();
    const edgeHistory = new Map<EdgeHash, EdgeHash[]>();
    const deletedFaces = new Set<FaceHash>();
    const deletedEdges = new Set<EdgeHash>();

    enumerateAndRecord(oc, bodyShape, oc.TopAbs_ShapeEnum.TopAbs_FACE, builder, faceHistory, deletedFaces);
    enumerateAndRecord(oc, bodyShape, oc.TopAbs_ShapeEnum.TopAbs_EDGE, builder, edgeHistory, deletedEdges);

    return { shape: resultShape, faceHistory, edgeHistory, deletedFaces, deletedEdges };
  } finally {
    builder.delete();
    progress.delete();
  }
}

/** Free a TopoDS_Shape handle nobody will reference (a rejected attempt or
 *  a probe result). Never call it on a shape that is returned. */
export function discardOcctShape(shape: unknown): void {
  try {
    (shape as { delete?: () => void } | undefined)?.delete?.();
  } catch {
    // already freed, or the heap is poisoned: nothing to release
  }
}

/**
 * Create a shelled (hollow) version of `body` by removing `facesToRemove` and
 * offsetting all remaining faces inward by `thickness`, or outward when
 * `outward` is set (the body itself is then the cavity). Captures face/edge
 * evolution history from BRepOffsetAPI_MakeThickSolid.
 *
 * @throws {Error} If any face hash is not found on the body.
 * @throws {Error} If the shell builder fails (IsDone() === false).
 */
export function shellWithHistory(
  body: OcctBackend,
  facesToRemove: readonly { hash: FaceHash }[],
  thickness: number,
  outward = false,
): EdgeFeatureHistoryResult {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const oc = getOC() as any;
  // Access the underlying TopoDS_Shape via the public getReplicadShape() accessor,
  // then read the .wrapped property which is the OCCT TopoDS_Shape handle.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const bodyShape = (body.getReplicadShape() as any).wrapped;
  if (!bodyShape) {
    throw new Error('historyAwareEdgeFeatures: could not access .wrapped on body shape');
  }

  // Build the TopTools_ListOfShape of faces to remove by enumerating body faces
  // and matching by hash.
  const facesToRemoveList = new oc.TopTools_ListOfShape_1();
  const removedFaces: unknown[] = [];
  const hashSet = new Set(facesToRemove.map(f => f.hash));
  const faceExplorer = new oc.TopExp_Explorer_2(
    bodyShape,
    oc.TopAbs_ShapeEnum.TopAbs_FACE,
    oc.TopAbs_ShapeEnum.TopAbs_SHAPE,
  );
  try {
    while (faceExplorer.More()) {
      const f = faceExplorer.Current();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      if (hashSet.has((f as any).HashCode(HASH_UPPER).toString(16))) {
        facesToRemoveList.Append_1(f);
        removedFaces.push(f);
      }
      faceExplorer.Next();
    }
  } finally {
    faceExplorer.delete();
  }

  // Join strategies, tried in order until one builds. The first is the
  // historical call (arc join, no self-intersection pass) so every shell that
  // built before builds identically. The retries rescue bodies whose curved
  // faces meet at sharp, non-tangent edges — a multi-station variableSweep,
  // a ruled loft, a union of stacked lofts — where the arc join cannot close
  // the offset: arc join with the intersection pass, then intersection join.
  const strategies = shellJoinStrategies(oc, outward);
  const offset = outward ? thickness : -thickness;
  // A closed shell keeps every face. MakeThickSolidByJoin with an empty
  // removal list returns the inward-offset solid alone (the cavity), not the
  // wall, so build the wall as body − inner offset instead.
  if (facesToRemove.length === 0) {
    const closed = shellByOffsetSubtract(bodyShape, [], thickness);
    if (closed) return { ...closed, strategy: 'closed-hollow' };
    throw new Error(
      `shellWithHistory: closed shell with thickness ${thickness} could not build an inner cavity; ` +
        'the wall is thicker than the thinnest body extent, or the inward offset could not close',
    );
  }
  // A strategy can also "finish" with a broken solid (runaway offset
  // surfaces, a hollow larger than the body). Reject those and try the next.
  const bodyVolume = shapeVolume(oc, bodyShape);
  try {
    for (const strategy of strategies) {
      const built = buildThickSolid(oc, bodyShape, facesToRemoveList, offset, strategy);
      if (built === undefined) continue;
      const { builder, progress } = built;
      try {
        const resultShape = builder.Shape();
        // MakeThickSolid can report IsDone with a solid BRepCheck rejects
        // (cylinder(30, 20).fillet(4).shell(1.5, top): bad wire at the
        // blend seam). An invalid solid is a failed join mode, not a result.
        if (!plausibleShellVolume(shapeVolume(oc, resultShape), bodyVolume, offset) || !isValidShape(oc, resultShape)) {
          discardOcctShape(resultShape);
          continue;
        }

        const faceHistory = new Map<FaceHash, FaceHash[]>();
        const edgeHistory = new Map<EdgeHash, EdgeHash[]>();
        const deletedFaces = new Set<FaceHash>();
        const deletedEdges = new Set<EdgeHash>();

        enumerateAndRecord(oc, bodyShape, oc.TopAbs_ShapeEnum.TopAbs_FACE, builder, faceHistory, deletedFaces);
        enumerateAndRecord(oc, bodyShape, oc.TopAbs_ShapeEnum.TopAbs_EDGE, builder, edgeHistory, deletedEdges);

        return { shape: resultShape, faceHistory, edgeHistory, deletedFaces, deletedEdges, strategy: 'thick-solid' };
      } finally {
        builder.delete();
        progress.delete();
      }
    }
    if (outward) {
      throw new Error(
        `shellWithHistory: BRepOffsetAPI_MakeThickSolid failed (thickness ${thickness}, outward); ` +
          'intersection join, arc join, and arc join with intersection all failed to close the offset, ' +
          'and an outward shell has no offset-and-subtract fallback',
      );
    }
    // Every join mode failed: hollow by offset-and-subtract instead.
    const fallback = shellByOffsetSubtract(bodyShape, removedFaces, thickness);
    if (fallback) return { ...fallback, strategy: 'offset-subtract' };
    throw new Error(
      `shellWithHistory: BRepOffsetAPI_MakeThickSolid failed (thickness ${thickness}); ` +
        'arc join, arc join with intersection, and intersection join all failed to close the offset, ' +
        'and the offset-and-subtract fallback could not build a valid wall',
    );
  } finally {
    facesToRemoveList.delete();
  }
}

/**
 * MakeThickSolid join modes in the order shellWithHistory tries them. An
 * outward shell tries the intersection join first: it extends each face by
 * the wall, so a sharp body edge stays a sharp outer edge, the mirror of the
 * inward cavity's sharp corners. The arc join rounds every convex edge.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function shellJoinStrategies(oc: any, outward: boolean): ReadonlyArray<{ intersection: boolean; join: unknown }> {
  const arc = { intersection: false, join: oc.GeomAbs_JoinType.GeomAbs_Arc };
  const arcWithPass = { intersection: true, join: oc.GeomAbs_JoinType.GeomAbs_Arc };
  const intersection = { intersection: true, join: oc.GeomAbs_JoinType.GeomAbs_Intersection };
  return outward ? [intersection, arc, arcWithPass] : [arc, arcWithPass, intersection];
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function shapeVolume(oc: any, shape: unknown): number {
  const props = new oc.GProp_GProps_1();
  try {
    oc.BRepGProp.VolumeProperties_1(shape, props, false, false, false);
    return Math.abs(props.Mass());
  } catch {
    return Number.NaN;
  } finally {
    props.delete();
  }
}

/** A shell result must be a finite, positive-volume solid; an inward shell
 *  (offset < 0) can only remove material. */
function plausibleShellVolume(volume: number, bodyVolume: number, offset: number): boolean {
  if (!Number.isFinite(volume) || volume <= 0) return false;
  if (offset < 0 && Number.isFinite(bodyVolume) && volume > bodyVolume * (1 + 1e-6)) return false;
  // OCCT 8 can report IsDone and hand back the input unchanged when the offset
  // does not close (7.6 raised or left IsDone false); that is not a shell.
  if (Number.isFinite(bodyVolume) && Math.abs(volume - bodyVolume) <= bodyVolume * 1e-9) return false;
  return true;
}

/** One `MakeThickSolidByJoin` attempt. Returns the built builder (caller
 *  deletes it), or `undefined` when OCCT did not finish the offset. */
function buildThickSolid(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  oc: any,
  bodyShape: unknown,
  facesToRemoveList: unknown,
  offset: number,
  strategy: { intersection: boolean; join: unknown },
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
): { builder: any; progress: any } | undefined {
  const builder = new oc.BRepOffsetAPI_MakeThickSolid();
  const progress = new oc.Message_ProgressRange_1();
  try {
    builder.MakeThickSolidByJoin(
      bodyShape,
      facesToRemoveList,
      offset,  // OCCT convention: negative offset = inward (hollow); mirrors Replicad's own shell() impl
      1e-3,
      oc.BRepOffset_Mode.BRepOffset_Skin,
      strategy.intersection,
      false,
      strategy.join,
      false,
      progress,  // theRange — required 10th argument for BRepOffsetAPI_MakeThickSolid::MakeThickSolidByJoin
    );
    builder.Build(progress);
    if (builder.IsDone()) return { builder, progress };
  } catch {
    // A raw OCCT exception from one join strategy: try the next one.
  }
  builder.delete();
  progress.delete();
  return undefined;
}

/**
 * Merge the history from a single-input edge feature (fillet, chamfer, shell)
 * into a new HistoryMap. Edge features modify exactly one body; there is no
 * tool operand, so this is the single-input variant of mergeBooleanHistory.
 *
 * For each input face tracked in `bodyMap`:
 *   - If the face was deleted by the operation, drop it.
 *   - If the operation produced child faces for it, map each child hash to the
 *     same lineage entry (1-to-many mapping for split/modified faces).
 *   - Otherwise the face is unchanged; retain its hash and lineage.
 */
export function mergeEdgeFeatureHistory(
  bodyMap: HistoryMap | undefined,
  result: EdgeFeatureHistoryResult,
): HistoryMap {
  if (!bodyMap) return new Map();
  const out: HistoryMap = new Map();
  for (const [inputHash, lineage] of bodyMap.entries()) {
    if (result.deletedFaces.has(inputHash)) continue;
    const children = result.faceHistory.get(inputHash);
    if (children && children.length > 0) {
      for (const childHash of children) {
        if (!out.has(childHash)) out.set(childHash, lineage);
      }
    } else {
      // No history entry → face unchanged → same hash in output
      if (!out.has(inputHash)) out.set(inputHash, lineage);
    }
  }
  return out;
}
