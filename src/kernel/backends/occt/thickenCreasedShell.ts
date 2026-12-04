// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
//
// Thicken an open multi-face shell with curved faces (a sewn NURBS shell)
// into a closed solid that stays exact across creases.
//
// `MakeThickSolidBySimple` offsets each face on its own. Where two faces meet
// at a crease their offsets do not meet: OCCT covers the gap with edge
// tolerance (2.83 mm for a plane and quarter cylinder at a 90 degree crease,
// t = 2) and the solid passes BRepCheck with a wrong volume and bounding box.
// Here the offset skin comes from the join offset (`GeomAbs_Arc`): offset
// faces are trimmed where they cross at a concave crease, and a rolling-arc
// face fills a convex crease, so every point of the skin is `t` from the
// source. The solid is the source faces, the skin, one ruled wall per free
// boundary edge, and one planar sector per boundary vertex that the join
// turned into an arc, sewn together.

import { getOC } from 'replicad';
import { forEachSubShape } from './subShapeWalk';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type OC = any;

/** Offset and sewing tolerance, mm. The join offset meets at 1e-5 mm. */
const TOLERANCE = 1e-4;
const HASH_UPPER = 2147483647;

/** Edges of `shell` that belong to exactly one face, each once. */
function freeEdges(oc: OC, shell: unknown): unknown[] {
  const buckets = new Map<number, { edge: OC; uses: number }[]>();
  forEachSubShape(oc, shell, 'FACE', (face) => {
    forEachSubShape(oc, face, 'EDGE', (edge) => {
      const e = edge as OC;
      const bucket = buckets.get(e.HashCode(HASH_UPPER)) ?? [];
      const seen = bucket.find(entry => entry.edge.IsSame(e));
      if (seen) seen.uses++;
      else bucket.push({ edge: oc.TopoDS.Edge_1(e), uses: 1 });
      buckets.set(e.HashCode(HASH_UPPER), bucket);
    });
  });
  return [...buckets.values()].flat().filter(entry => entry.uses === 1).map(entry => entry.edge);
}

/** Vertices of the given edges, each once. */
function edgeVertices(oc: OC, edges: unknown[]): unknown[] {
  const out: OC[] = [];
  for (const edge of edges) {
    forEachSubShape(oc, edge, 'VERTEX', (vertex) => {
      if (!out.some(v => v.IsSame(vertex))) out.push(oc.TopoDS.Vertex_1(vertex));
    });
  }
  return out;
}

/** The single shape `builder` generated from `source`, or null. */
function generatedFrom(oc: OC, builder: OC, source: unknown): OC | null {
  const list = builder.Generated(source);
  const copy = new oc.TopTools_ListOfShape_3(list);
  try {
    if (copy.IsEmpty()) return null;
    const first = copy.First_1();
    copy.RemoveFirst();
    if (!copy.IsEmpty()) throw new Error('a boundary item has more than one offset image');
    return first;
  } finally {
    copy.delete();
    list.delete();
  }
}

/** Ruled surface between two sections (a single-edge wire or a vertex). */
function ruled(oc: OC, sections: unknown[]): unknown {
  const loft = new oc.BRepOffsetAPI_ThruSections(false, true, 1e-6);
  const progress = new oc.Message_ProgressRange_1();
  try {
    for (const section of sections) {
      const s = section as OC;
      if (s.ShapeType() === oc.TopAbs_ShapeEnum.TopAbs_VERTEX) {
        loft.AddVertex(oc.TopoDS.Vertex_1(s));
      } else {
        const wire = new oc.BRepBuilderAPI_MakeWire_2(oc.TopoDS.Edge_1(s));
        loft.AddWire(wire.Wire());
        wire.delete();
      }
    }
    loft.Build(progress);
    if (!loft.IsDone()) throw new Error('a boundary wall could not be built');
    return loft.Shape();
  } finally {
    loft.delete();
    progress.delete();
  }
}

function faceCount(oc: OC, shape: unknown): number {
  let faces = 0;
  forEachSubShape(oc, shape, 'FACE', () => { faces++; });
  return faces;
}

/**
 * Thicken a multi-face open shell by `t` along its face normals with exact
 * creases. Returns the raw OCCT solid, or `null` when the shell has a single
 * face or the join offset cannot close it (the caller then uses
 * `MakeThickSolidBySimple`). The caller validates the result.
 */
export function thickenCreasedShell(shell: unknown, t: number): unknown | null {
  const oc = getOC() as OC;
  if (faceCount(oc, shell) < 2) return null;
  const offset = new oc.BRepOffsetAPI_MakeOffsetShape();
  const progress = new oc.Message_ProgressRange_1();
  const sewing = new oc.BRepBuilderAPI_Sewing(TOLERANCE, true, true, true, false);
  // Edge and vertex copies made inside the untracked sub-shape walk.
  const owned: OC[] = [];
  try {
    offset.PerformByJoin(shell, t, TOLERANCE, oc.BRepOffset_Mode.BRepOffset_Skin, false, false, oc.GeomAbs_JoinType.GeomAbs_Arc, false, progress);
    if (!offset.IsDone()) return null;
    sewing.Add(shell);
    sewing.Add(offset.Shape());
    const boundary = freeEdges(oc, shell);
    owned.push(...boundary);
    const corners = edgeVertices(oc, boundary);
    owned.push(...corners);
    for (const edge of boundary) {
      const image = generatedFrom(oc, offset, edge);
      if (image === null || image.ShapeType() !== oc.TopAbs_ShapeEnum.TopAbs_EDGE) return null;
      sewing.Add(ruled(oc, [edge, image]));
    }
    for (const vertex of corners) {
      const image = generatedFrom(oc, offset, vertex);
      if (image !== null && image.ShapeType() === oc.TopAbs_ShapeEnum.TopAbs_EDGE) sewing.Add(ruled(oc, [vertex, image]));
    }
    sewing.Perform(progress);
    if (sewing.NbFreeEdges() !== 0) return null;
    const sewn = sewing.SewedShape();
    if (sewn.ShapeType() !== oc.TopAbs_ShapeEnum.TopAbs_SHELL) return null;
    const fixer = new oc.ShapeFix_Solid_1();
    try {
      return fixer.SolidFromShell(oc.TopoDS.Shell_1(sewn));
    } finally {
      fixer.delete();
    }
  } catch {
    // Raw OCCT exception from the join offset or a wall: use the simple offset.
    return null;
  } finally {
    offset.delete();
    progress.delete();
    sewing.delete();
    for (const handle of owned) handle.delete();
  }
}
