// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
//
// Thicken an open polyhedral shell (planar faces, straight edges: an imported
// scan or STL patch) into a closed faceted solid.
//
// `MakeThickSolidBySimple` offsets each face along its own normal and keeps
// the source pcurves. Where two facets meet at a crease, their offsets do not
// meet: OCCT covers the gap with edge tolerance (0.39 mm for a 32-sided tube
// at t = 2) and the solid passes BRepCheck but measures 36 % low. Here every
// shared vertex moves to the least-squares meet of its adjacent offset
// planes, so adjacent offset facets share their corners. The offset side, the
// source side and one wall per boundary edge then go through the validated
// closed-mesh builder used by the mesh importers.

import * as replicad from 'replicad';
import { getOC } from 'replicad';
import { forEachSubShape } from './subShapeWalk';
import { importPolygonMesh, type Vec3 } from './importPolygonMesh';
import { weldTriangles } from './stlTopology';

/** Corner weld distance, mm. Shared vertices of a sewn shell coincide exactly. */
const WELD_TOLERANCE = 1e-4;
/** A crease miter longer than this many thicknesses is refused. */
const MAX_MITER = 10;

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
const unit = (a: Vec3): Vec3 => scale(a, 1 / Math.hypot(a[0], a[1], a[2]));

/** True when the shell has more than one face, every face is planar and every edge is a line. */
function isPolyhedralShell(shell: unknown): boolean {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const oc = getOC() as any;
  let faces = 0;
  let polyhedral = true;
  forEachSubShape(oc, shell, 'FACE', (face) => {
    faces++;
    const surface = new oc.BRepAdaptor_Surface_2(face, false);
    try {
      polyhedral = surface.GetType() === oc.GeomAbs_SurfaceType.GeomAbs_Plane;
    } finally {
      surface.delete();
    }
    return polyhedral;
  });
  if (!polyhedral || faces < 2) return false;
  forEachSubShape(oc, shell, 'EDGE', (edge) => {
    const curve = new oc.BRepAdaptor_Curve_2(edge);
    try {
      polyhedral = curve.GetType() === oc.GeomAbs_CurveType.GeomAbs_Line;
    } finally {
      curve.delete();
    }
    return polyhedral;
  });
  return polyhedral;
}

/** Solve the k x k system `a x = b` by Gaussian elimination with partial pivoting. */
function solve(a: number[][], b: number[]): number[] {
  const k = b.length;
  for (let col = 0; col < k; col++) {
    let pivot = col;
    for (let row = col + 1; row < k; row++) if (Math.abs(a[row]![col]!) > Math.abs(a[pivot]![col]!)) pivot = row;
    [a[col], a[pivot]] = [a[pivot]!, a[col]!];
    [b[col], b[pivot]] = [b[pivot]!, b[col]!];
    for (let row = col + 1; row < k; row++) {
      const f = a[row]![col]! / a[col]![col]!;
      for (let c = col; c < k; c++) a[row]![c]! -= f * a[col]![c]!;
      b[row]! -= f * b[col]!;
    }
  }
  const x = new Array<number>(k).fill(0);
  for (let row = k - 1; row >= 0; row--) {
    let s = b[row]!;
    for (let c = row + 1; c < k; c++) s -= a[row]![c]! * x[c]!;
    x[row] = s / a[row]![row]!;
  }
  return x;
}

/**
 * Offset that puts a vertex at distance `t` from every distinct adjacent
 * facet plane (least squares when more than three planes disagree), with no
 * component outside the span of their normals.
 */
function vertexOffset(normals: Vec3[], t: number): Vec3 {
  const distinct: Vec3[] = [];
  for (const n of normals) if (distinct.every(d => dot(d, n) < 1 - 1e-9)) distinct.push(n);
  const basis: Vec3[] = [];
  for (const n of distinct) {
    let r = n;
    for (const u of basis) r = sub(r, scale(u, dot(r, u)));
    if (Math.hypot(r[0], r[1], r[2]) > 1e-6) basis.push(unit(r));
  }
  const a = basis.map(u => basis.map(v => distinct.reduce((s, n) => s + dot(n, u) * dot(n, v), 0)));
  const b = basis.map(u => distinct.reduce((s, n) => s + t * dot(n, u), 0));
  const c = solve(a, b);
  return basis.reduce<Vec3>((acc, u, i) => [acc[0] + u[0] * c[i]!, acc[1] + u[1] * c[i]!, acc[2] + u[2] * c[i]!], [0, 0, 0]);
}

/**
 * Thicken a polyhedral open shell by `t` along its face normals. Returns the
 * raw OCCT solid, or `null` when the shell is not polyhedral (the caller then
 * uses `MakeThickSolidBySimple`). Throws when the offset cannot form a solid.
 */
export function thickenPolyhedralShell(shell: unknown, t: number): unknown | null {
  if (!isPolyhedralShell(shell)) return null;
  const shape = replicad.cast(shell) as replicad.Shape3D;
  shape.mesh({ tolerance: 1, angularTolerance: 1 });
  const soup: number[] = [];
  for (const face of shape.faces) {
    const tri = face.triangulation(0);
    if (!tri) throw new Error('a planar face has no triangulation');
    for (const index of tri.trianglesIndexes) soup.push(tri.vertices[index * 3]!, tri.vertices[index * 3 + 1]!, tri.vertices[index * 3 + 2]!);
  }
  const welded = weldTriangles(new Float64Array(soup), WELD_TOLERANCE);
  if (!welded || welded.triangles.length !== soup.length / 3) throw new Error('the shell has degenerate facets');
  const { points, triangles } = welded;
  const pointCount = points.length / 3;
  const point = (i: number): Vec3 => [points[i * 3]!, points[i * 3 + 1]!, points[i * 3 + 2]!];

  const normals: Vec3[][] = Array.from({ length: pointCount }, () => []);
  const edgeUses = new Map<number, number>();
  for (let i = 0; i < triangles.length; i += 3) {
    const corners = [triangles[i]!, triangles[i + 1]!, triangles[i + 2]!];
    const n = unit(cross(sub(point(corners[1]!), point(corners[0]!)), sub(point(corners[2]!), point(corners[0]!))));
    for (let k = 0; k < 3; k++) {
      normals[corners[k]!]!.push(n);
      const from = corners[k]!;
      const to = corners[(k + 1) % 3]!;
      const key = Math.min(from, to) * pointCount + Math.max(from, to);
      edgeUses.set(key, (edgeUses.get(key) ?? 0) + 1);
    }
  }
  const offset = normals.map((ns, i) => {
    const delta = vertexOffset(ns, t);
    if (Math.hypot(delta[0], delta[1], delta[2]) > MAX_MITER * t) {
      throw new Error(`the crease at (${point(i).map(c => c.toFixed(2)).join(', ')}) is too sharp to offset by ${t} mm`);
    }
    const p = point(i);
    return [p[0] + delta[0], p[1] + delta[1], p[2] + delta[2]] as Vec3;
  });

  const out: number[] = [];
  const emit = (...corners: Vec3[]): void => { for (const c of corners) out.push(c[0], c[1], c[2]); };
  for (let i = 0; i < triangles.length; i += 3) {
    const [a, b, c] = [triangles[i]!, triangles[i + 1]!, triangles[i + 2]!];
    emit(point(a), point(c), point(b));
    emit(offset[a]!, offset[b]!, offset[c]!);
    for (const [from, to] of [[a, b], [b, c], [c, a]] as const) {
      if (edgeUses.get(Math.min(from, to) * pointCount + Math.max(from, to)) !== 1) continue;
      emit(point(from), point(to), offset[to]!);
      emit(point(from), offset[to]!, offset[from]!);
    }
  }
  const triangleCount = out.length / 9;
  const built = importPolygonMesh({ positions: new Float64Array(out), triangleCount, faceCount: triangleCount }, WELD_TOLERANCE, 'thickened shell');
  return built.backend.getReplicadShape().wrapped;
}
