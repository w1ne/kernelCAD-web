// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
/**
 * shell() fallback when every BRepOffsetAPI_MakeThickSolid join mode fails
 * (FIX-10). A box filleted on all edges and then shelled with its top open is
 * the canonical case: the thick-solid builder cannot close the offset where
 * the open face's boundary meets the blends, but offsetting the CLOSED solid
 * inward is easy (every face just shrinks by the wall).
 *
 *   inner   = BRepOffsetAPI_MakeOffsetShape(body, -t)  (closed, shrunk; the
 *             join returns a SHELL, promoted to a solid by ShapeFix_Solid)
 *   opening = prism of each removed face's inner offset, extruded 3·t outward
 *             (it shares that face with `inner`, so the fuse is clean)
 *   result  = body − (inner ∪ openings)
 *
 * With no removed face (`{ closed: true }`), the same inward offset is the
 * cavity: result = body − inner, leaving a sealed wall.
 *
 * An outward shell mirrors this: the body is the cavity and the wall grows
 * outside it.
 *
 *   outer   = BRepOffsetAPI_MakeOffsetShape(body, +t)
 *   opening = prism of each removed body face, extruded 3·t outward
 *   result  = outer − (body ∪ openings)
 *
 * Both booleans go through the history-aware path (with its fuzzy recovery,
 * which matters here: the opening prism's walls are tangent to the blends),
 * and the face history is composed so body faces keep their lineage: a body
 * face maps to its trimmed outer piece plus the inner wall offset from it.
 */

import { getOC } from 'replicad';
import type { FaceHash, EdgeHash } from '../../naming/evolutionRecord';
import { booleanShapesWithHistory, type BooleanHistoryResult } from './historyAwareBooleans';
import { accurateVolumeOf, isValidShape, volumeOf } from './booleanRecovery';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type OC = any;

const HASH_UPPER = 2147483647;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const hashOf = (s: unknown): string => (s as any).HashCode(HASH_UPPER).toString(16);

export interface ShellFallbackResult {
  shape: unknown;
  faceHistory: Map<FaceHash, FaceHash[]>;
  edgeHistory: Map<EdgeHash, EdgeHash[]>;
  deletedFaces: Set<FaceHash>;
  deletedEdges: Set<EdgeHash>;
}

/** A wall cut as `solid − cavity` (less any openings) holds at most
 *  V(solid) − V(cavity). More than that means the boolean dropped part of
 *  the cavity (a fuzzy recovery that kept a sliver of the body, say), so the
 *  result is not the requested wall. */
export function plausibleWallVolume(volume: number, solidVolume: number, cavityVolume: number): boolean {
  if (!(volume > 0) || !(cavityVolume > 0) || !(solidVolume > cavityVolume)) return false;
  return volume <= solidVolume - cavityVolume + solidVolume * 1e-6;
}

/** {@link plausibleWallVolume} for real shapes. The fixed-order
 *  {@link volumeOf} can be several percent off on B-spline faces, more than
 *  the margin an open wall leaves under the bound, so a failed cheap check
 *  is confirmed with adaptive integration before the wall is rejected. */
export function wallVolumeFits(
  oc: OC,
  wall: unknown,
  solid: { shape: unknown; volume: number },
  cavity: { shape: unknown; volume: number },
): boolean {
  if (plausibleWallVolume(volumeOf(oc, wall), solid.volume, cavity.volume)) return true;
  return plausibleWallVolume(accurateVolumeOf(oc, wall), accurateVolumeOf(oc, solid.shape), accurateVolumeOf(oc, cavity.shape));
}

/** Smallest bbox extent of `shape`. */
function minExtent(oc: OC, shape: unknown): number {
  const box = new oc.Bnd_Box_1();
  try {
    oc.BRepBndLib.Add(shape, box, false);
    const a = box.CornerMin();
    const b = box.CornerMax();
    const m = Math.min(b.X() - a.X(), b.Y() - a.Y(), b.Z() - a.Z());
    a.delete();
    b.delete();
    return m;
  } finally {
    box.delete();
  }
}

/** Offset the closed solid by `offset` (negative shrinks it); tries the arc
 *  join, then the intersection join. Returns the offset solid plus a per-face
 *  map body-face-hash → offset-face-hashes, or undefined. */
function offsetClosed(
  oc: OC,
  bodyShape: unknown,
  offset: number,
  bodyVolume: number,
): { solid: unknown; volume: number; faceMap: Map<string, string[]> } | undefined {
  for (const intersection of [false, true]) {
    const builder = new oc.BRepOffsetAPI_MakeOffsetShape();
    const progress = new oc.Message_ProgressRange_1();
    try {
      builder.PerformByJoin(
        bodyShape, offset, 1e-3, oc.BRepOffset_Mode.BRepOffset_Skin, intersection, false,
        intersection ? oc.GeomAbs_JoinType.GeomAbs_Intersection : oc.GeomAbs_JoinType.GeomAbs_Arc,
        false, progress,
      );
      if (!builder.IsDone()) continue;
      const solid = asSolid(oc, builder.Shape());
      const v = volumeOf(oc, solid);
      const grew = offset > 0 ? v > bodyVolume : v < bodyVolume;
      if (!(v > 0) || !grew || !isValidShape(oc, solid)) continue;
      return { solid, volume: v, faceMap: offsetFaceMap(oc, bodyShape, builder) };
    } catch {
      // Raw OCCT exception: try the next join.
    } finally {
      builder.delete();
      progress.delete();
    }
  }
  return undefined;
}

/** The join offset of a closed solid comes back as a TopoDS_Shell, which the
 *  boolean algorithm rejects as an operand. Promote it to an oriented solid. */
function asSolid(oc: OC, shape: OC): unknown {
  if (shape.ShapeType() !== oc.TopAbs_ShapeEnum.TopAbs_SHELL) return shape;
  const fixer = new oc.ShapeFix_Solid_1();
  try {
    return fixer.SolidFromShell(oc.TopoDS.Shell_1(shape));
  } finally {
    fixer.delete();
  }
}

/** body face hash → hashes of the inner-offset faces built from it. The
 *  offset builder records these as Generated (not Modified). */
function offsetFaceMap(oc: OC, bodyShape: unknown, builder: OC): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const explorer = new oc.TopExp_Explorer_2(bodyShape, oc.TopAbs_ShapeEnum.TopAbs_FACE, oc.TopAbs_ShapeEnum.TopAbs_SHAPE);
  try {
    while (explorer.More()) {
      const face = explorer.Current();
      const list = builder.Generated(face);
      const hashes: string[] = [];
      const copy = new oc.TopTools_ListOfShape_3(list);
      while (!copy.IsEmpty()) {
        hashes.push(hashOf(copy.First_1()));
        copy.RemoveFirst();
      }
      copy.delete();
      list.delete();
      if (hashes.length > 0) out.set(hashOf(face), hashes);
      explorer.Next();
    }
  } finally {
    explorer.delete();
  }
  return out;
}

/** Outward normal of `face` at its UV mid-point (orientation-aware). */
function outwardNormal(oc: OC, face: unknown): [number, number, number] {
  const topoFace = oc.TopoDS.Face_1(face);
  const uMin = { current: 0 }, uMax = { current: 0 }, vMin = { current: 0 }, vMax = { current: 0 };
  oc.BRepTools.UVBounds_1(topoFace, uMin, uMax, vMin, vMax);
  const p = new oc.gp_Pnt_1();
  const n = new oc.gp_Vec_1();
  const props = new oc.BRepGProp_Face_2(topoFace, false);
  try {
    props.Normal(0.5 * (uMin.current + uMax.current), 0.5 * (vMin.current + vMax.current), p, n);
    const len = n.Magnitude();
    return [n.X() / len, n.Y() / len, n.Z() / len];
  } finally {
    for (const h of [p, n, props]) h.delete();
  }
}

/** Prism through the wall at one removed face: the cavity-side face (the
 *  removed face's inner offset, or the removed face itself for an outward
 *  wall), extruded 3·t along the removed face's outward normal, so it starts
 *  on the cavity and exits beyond the outer skin. */
function openingPrism(oc: OC, cavityFace: unknown, normal: [number, number, number], thickness: number): unknown {
  const depth = 3 * thickness;
  const dir = new oc.gp_Vec_4(normal[0] * depth, normal[1] * depth, normal[2] * depth);
  const prism = new oc.BRepPrimAPI_MakePrism_1(oc.TopoDS.Face_1(cavityFace), dir, true, true);
  try {
    return prism.Shape();
  } finally {
    dir.delete();
    prism.delete();
  }
}

/** Inner-offset faces (as sub-shapes of `inner`) generated from `removed`. */
function innerFacesOf(oc: OC, inner: unknown, generatedHashes: readonly string[]): unknown[] {
  const want = new Set(generatedHashes);
  const out: unknown[] = [];
  const explorer = new oc.TopExp_Explorer_2(inner, oc.TopAbs_ShapeEnum.TopAbs_FACE, oc.TopAbs_ShapeEnum.TopAbs_SHAPE);
  try {
    for (; explorer.More(); explorer.Next()) {
      const f = explorer.Current();
      if (want.has(hashOf(f))) out.push(f);
    }
  } finally {
    explorer.delete();
  }
  return out;
}

/** Follow `hashes` through one boolean's face history (absent = unchanged). */
function follow(hashes: readonly string[], step: BooleanHistoryResult): string[] {
  const out: string[] = [];
  for (const h of hashes) {
    if (step.deletedFaces.has(h)) continue;
    out.push(...(step.faceHistory.get(h) ?? [h]));
  }
  return out;
}

/**
 * Hollow `bodyShape` by offset-and-subtract, or wrap it in an outward wall
 * when `outward` is set. Returns undefined when the fallback cannot produce
 * a plausible thin-walled solid (the caller then reports the original
 * failure).
 */
export function shellByOffsetSubtract(
  bodyShape: unknown,
  removedFaces: readonly unknown[],
  thickness: number,
  outward = false,
): ShellFallbackResult | undefined {
  const oc = getOC() as OC;
  if (!(thickness > 0)) return undefined;
  if (outward) return wrapOutward(oc, bodyShape, removedFaces, thickness);
  // A wall at least half the thinnest extent leaves no cavity.
  if (thickness * 2 >= minExtent(oc, bodyShape)) return undefined;
  const bodyVolume = volumeOf(oc, bodyShape);
  const offset = offsetClosed(oc, bodyShape, -thickness, bodyVolume);
  if (!offset) return undefined;
  try {
    // No removed face: leave the outer skin untouched and cut the inward
    // offset out of it, producing a solid with a sealed internal cavity.
    if (removedFaces.length === 0) {
      return cutClosedCavity(oc, bodyShape, offset, bodyVolume);
    }
    const prisms: unknown[] = [];
    for (const removed of removedFaces) {
      const innerFaces = innerFacesOf(oc, offset.solid, offset.faceMap.get(hashOf(removed)) ?? []);
      if (innerFaces.length === 0) return undefined;
      const normal = outwardNormal(oc, removed);
      for (const f of innerFaces) prisms.push(openingPrism(oc, f, normal, thickness));
    }
    const cutter = booleanShapesWithHistory(offset.solid, prisms, 'fuse');
    const cut = booleanShapesWithHistory(bodyShape, [cutter.shape], 'cut');
    if (!wallVolumeFits(oc, cut.shape, { shape: bodyShape, volume: bodyVolume }, { shape: offset.solid, volume: offset.volume }) || !isValidShape(oc, cut.shape)) return undefined;
    return composeHistory(faceHashesOf(oc, bodyShape), cut, cutter, offset.faceMap, removedFaces.map(hashOf));
  } catch {
    return undefined;
  }
}

/** Outward wall: the outward offset less the body and an opening prism on
 *  each removed body face. Body faces map to the cavity faces they leave
 *  plus the outer skin offset from them. */
function wrapOutward(
  oc: OC,
  bodyShape: unknown,
  removedFaces: readonly unknown[],
  thickness: number,
): ShellFallbackResult | undefined {
  const bodyVolume = volumeOf(oc, bodyShape);
  const offset = offsetClosed(oc, bodyShape, thickness, bodyVolume);
  if (!offset) return undefined;
  try {
    const prisms = removedFaces.map((removed) => openingPrism(oc, removed, outwardNormal(oc, removed), thickness));
    const cutter = booleanShapesWithHistory(bodyShape, prisms, 'fuse');
    const cut = booleanShapesWithHistory(offset.solid, [cutter.shape], 'cut');
    if (!wallVolumeFits(oc, cut.shape, { shape: offset.solid, volume: offset.volume }, { shape: bodyShape, volume: bodyVolume }) || !isValidShape(oc, cut.shape)) return undefined;
    return composeHistory(faceHashesOf(oc, bodyShape), cut, cutter, offset.faceMap, removedFaces.map(hashOf), true);
  } catch {
    return undefined;
  }
}

/** A boolean-history pass-through for a shape that was not fused with
 *  anything, so closed-shell inner faces still follow the final cut. */
function identityBoolean(shape: unknown): BooleanHistoryResult {
  return {
    shape,
    faceHistory: new Map(),
    edgeHistory: new Map(),
    deletedFaces: new Set(),
    deletedEdges: new Set(),
  };
}

/** Body minus its inward offset: a sealed wall with no opening. The outer
 *  skin keeps its body-face lineage; the cavity faces are new and unnamed. */
function cutClosedCavity(
  oc: OC,
  bodyShape: unknown,
  inner: { solid: unknown; volume: number },
  bodyVolume: number,
): ShellFallbackResult | undefined {
  const cut = booleanShapesWithHistory(bodyShape, [inner.solid], 'cut');
  if (!wallVolumeFits(oc, cut.shape, { shape: bodyShape, volume: bodyVolume }, { shape: inner.solid, volume: inner.volume }) || !isValidShape(oc, cut.shape)) return undefined;
  return composeHistory(faceHashesOf(oc, bodyShape), cut, identityBoolean(inner.solid), new Map(), []);
}

function faceHashesOf(oc: OC, shape: unknown): string[] {
  const out: string[] = [];
  const explorer = new oc.TopExp_Explorer_2(shape, oc.TopAbs_ShapeEnum.TopAbs_FACE, oc.TopAbs_ShapeEnum.TopAbs_SHAPE);
  try {
    for (; explorer.More(); explorer.Next()) out.push(hashOf(explorer.Current()));
  } finally {
    explorer.delete();
  }
  return out;
}

function composeHistory(
  bodyFaces: readonly string[],
  cut: BooleanHistoryResult,
  cutter: BooleanHistoryResult,
  offsetFaces: Map<string, string[]>,
  removed: readonly string[],
  outward = false,
): ShellFallbackResult {
  const faceHistory = new Map<FaceHash, FaceHash[]>();
  const deletedFaces = new Set<FaceHash>(removed);
  // Inward, the body is the cut object and its offset rides in the cutter;
  // outward, the offset is the cut object and the body rides in the cutter.
  const viaCutter = (hashes: readonly string[]): string[] => follow(follow(hashes, cutter), cut);
  for (const face of bodyFaces) {
    if (deletedFaces.has(face)) continue;
    const offsetChildren = offsetFaces.get(face) ?? [];
    const own = outward ? viaCutter([face]) : follow([face], cut);
    const offsetFace = outward ? follow(offsetChildren, cut) : viaCutter(offsetChildren);
    const children = [...new Set([...own, ...offsetFace])];
    if (children.length === 0) deletedFaces.add(face);
    else if (!(children.length === 1 && children[0] === face)) faceHistory.set(face, children);
  }
  return {
    shape: cut.shape,
    faceHistory,
    edgeHistory: cut.edgeHistory,
    deletedFaces,
    deletedEdges: cut.deletedEdges,
  };
}
