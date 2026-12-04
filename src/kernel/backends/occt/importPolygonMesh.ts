// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
//
// Shared polygon triangulation and validated faceted B-rep construction for
// polygon mesh importers. Parsing and source-format policy stay with callers.

import * as replicad from 'replicad';
import { getOC } from 'replicad';
import { OcctBackend } from './occtBackend';
import {
  buildManifoldShells,
  manifoldTopology,
  weldTriangles,
  type WeldedMesh,
} from './stlTopology';
import { multiShellGeometryIssue } from './import3mfShells';
import { promoteShellsWithCavities } from './stlCavities';
import { lowerSurfaceSew } from './surfaceSewLowerer';

export type Vec3 = [number, number, number];

export interface PolygonTriangleMesh {
  /** Nine coordinates per triangle, in mm. */
  positions: Float64Array;
  triangleCount: number;
  /** Polygon faces in the source file, before triangulation. */
  faceCount: number;
}

export class PolygonTriangulationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PolygonTriangulationError';
  }
}

export class PolygonMeshImportError extends Error {
  readonly reason = 'not-solid' as const;
  constructor(message: string) {
    super(message);
    this.name = 'PolygonMeshImportError';
  }
}

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Newell normal: robust for non-convex polygons. Its length is twice the area. */
function newellNormal(points: Vec3[]): Vec3 {
  const normal: Vec3 = [0, 0, 0];
  for (let i = 0; i < points.length; i++) {
    const a = points[i]!;
    const b = points[(i + 1) % points.length]!;
    normal[0] += (a[1] - b[1]) * (a[2] + b[2]);
    normal[1] += (a[2] - b[2]) * (a[0] + b[0]);
    normal[2] += (a[0] - b[0]) * (a[1] + b[1]);
  }
  return normal;
}

function cross2(o: [number, number], a: [number, number], b: [number, number]): number {
  return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
}

/**
 * Split one planar simple polygon into triangles that keep its winding.
 * `location` is included in any refusal so each file format can name the face.
 */
export function triangulatePolygon(points: Vec3[], location: string, tolerance: number): number[] {
  const fail = (reason: string): never => { throw new PolygonTriangulationError(`${location}: ${reason}`); };
  if (points.length < 3) fail('polygon face needs at least three vertices.');
  if (points.length === 3) return [0, 1, 2];
  const normal = newellNormal(points);
  const length = Math.hypot(...normal);
  if (!(length > 0)) fail('polygon face has zero area.');
  const unit: Vec3 = [normal[0] / length, normal[1] / length, normal[2] / length];
  let diagonal = 0;
  for (const a of points) for (const b of points) diagonal = Math.max(diagonal, Math.hypot(...sub(a, b)));
  const planeTolerance = tolerance + diagonal * 1e-6;
  const origin = points[0]!;
  for (const point of points) {
    if (Math.abs(dot(sub(point, origin), unit)) > planeTolerance) {
      fail(`a ${points.length}-sided face is not planar, so its triangulation is ambiguous. Triangulate it in the source tool.`);
    }
  }

  // Project into the plane, counter-clockwise about the face normal.
  const helper: Vec3 = Math.abs(unit[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  const u: Vec3 = [
    helper[1] * unit[2] - helper[2] * unit[1],
    helper[2] * unit[0] - helper[0] * unit[2],
    helper[0] * unit[1] - helper[1] * unit[0],
  ];
  const uLength = Math.hypot(...u);
  u[0] /= uLength; u[1] /= uLength; u[2] /= uLength;
  const v: Vec3 = [
    unit[1] * u[2] - unit[2] * u[1],
    unit[2] * u[0] - unit[0] * u[2],
    unit[0] * u[1] - unit[1] * u[0],
  ];
  const flat = points.map((point): [number, number] => [dot(sub(point, origin), u), dot(sub(point, origin), v)]);
  const areaEpsilon = diagonal * diagonal * 1e-12;

  const remaining = points.map((_point, index) => index);
  const triangles: number[] = [];
  while (remaining.length > 3) {
    let clipped = false;
    for (let k = 0; k < remaining.length; k++) {
      const ia = remaining[(k + remaining.length - 1) % remaining.length]!;
      const ib = remaining[k]!;
      const ic = remaining[(k + 1) % remaining.length]!;
      const a = flat[ia]!; const b = flat[ib]!; const c = flat[ic]!;
      if (cross2(a, b, c) <= areaEpsilon) continue;
      const blocked = remaining.some((index) => {
        if (index === ia || index === ib || index === ic) return false;
        const p = flat[index]!;
        return cross2(a, b, p) >= -areaEpsilon && cross2(b, c, p) >= -areaEpsilon && cross2(c, a, p) >= -areaEpsilon;
      });
      if (blocked) continue;
      triangles.push(ia, ib, ic);
      remaining.splice(k, 1);
      clipped = true;
      break;
    }
    if (!clipped) fail(`a ${points.length}-sided face is self-intersecting or degenerate and cannot be triangulated.`);
  }
  const [a, b, c] = remaining as [number, number, number];
  if (cross2(flat[a]!, flat[b]!, flat[c]!) <= areaEpsilon) fail('polygon face has a degenerate corner.');
  triangles.push(a, b, c);
  return triangles;
}

function signedVolume(mesh: WeldedMesh): number {
  const { points, triangles } = mesh;
  let volume = 0;
  for (let t = 0; t < triangles.length; t += 3) {
    const a = triangles[t]! * 3; const b = triangles[t + 1]! * 3; const c = triangles[t + 2]! * 3;
    volume += (
      points[a]! * (points[b + 1]! * points[c + 2]! - points[b + 2]! * points[c + 1]!) +
      points[a + 1]! * (points[b + 2]! * points[c]! - points[b]! * points[c + 2]!) +
      points[a + 2]! * (points[b]! * points[c + 1]! - points[b + 1]! * points[c]!)
    ) / 6;
  }
  return volume;
}

function shellIssue(mesh: WeldedMesh): string | undefined {
  const vertices = Array.from(mesh.points);
  const triangles: Array<[number, number, number]> = [];
  for (let t = 0; t < mesh.triangles.length; t += 3) {
    triangles.push([mesh.triangles[t]!, mesh.triangles[t + 1]!, mesh.triangles[t + 2]!]);
  }
  return multiShellGeometryIssue(vertices, triangles);
}

function compoundOf(solids: unknown[]): unknown {
  if (solids.length === 1) return solids[0];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const oc = getOC() as any;
  const compound = new oc.TopoDS_Compound();
  const builder = new oc.TopoDS_Builder();
  builder.MakeCompound(compound);
  for (const solid of solids) builder.Add(compound, solid);
  builder.delete?.();
  return compound;
}

/** Weld, validate and build a faceted B-rep from triangulated polygon faces. */
export function importPolygonMesh(
  mesh: PolygonTriangleMesh,
  tolerance: number,
  format: 'IGES' | 'OBJ' | 'PLY' | 'thickened shell',
): { backend: OcctBackend; isSolid: true; triangleCount: number; faceCount: number } {
  const welded = weldTriangles(mesh.positions, tolerance);
  if (!welded || welded.triangles.length / 3 !== mesh.triangleCount) {
    throw new PolygonMeshImportError(`${format} mesh has invalid or degenerate triangles.`);
  }
  const topology = manifoldTopology(welded);
  if (!topology) {
    throw new PolygonMeshImportError(`${format} mesh is open, non-manifold, or inconsistently oriented; a closed solid is required.`);
  }
  const issue = shellIssue(welded);
  if (issue !== undefined) throw new PolygonMeshImportError(`${format} mesh ${issue}`);
  if (!(signedVolume(welded) > 0)) {
    throw new PolygonMeshImportError(`${format} mesh faces point inward; face winding must be counter-clockwise seen from outside.`);
  }
  const built = buildManifoldShells(welded, topology);
  if (!built) throw new PolygonMeshImportError(`OCCT could not construct all planar triangle faces from the ${format} mesh.`);
  let solids: unknown[] | null;
  try {
    solids = promoteShellsWithCavities(welded, topology, built.shells);
  } finally {
    for (const shell of built.shells) (shell as { delete?: () => void }).delete?.();
  }
  if (solids === null) throw new PolygonMeshImportError(`${format} mesh did not form BRepCheck-valid closed solids.`);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const wrapped = replicad.cast(compoundOf(solids) as any) as replicad.Shape3D;
  return { backend: new OcctBackend(wrapped), isSolid: true, triangleCount: mesh.triangleCount, faceCount: mesh.faceCount };
}

/** True when some undirected edge of the welded mesh belongs to only one triangle. */
function hasBoundaryEdge(mesh: WeldedMesh): boolean {
  const pointCount = mesh.points.length / 3;
  const uses = new Map<number, number>();
  for (let t = 0; t < mesh.triangles.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const a = mesh.triangles[t + k]!;
      const b = mesh.triangles[t + ((k + 1) % 3)]!;
      const key = Math.min(a, b) * pointCount + Math.max(a, b);
      uses.set(key, (uses.get(key) ?? 0) + 1);
    }
  }
  for (const count of uses.values()) if (count === 1) return true;
  return false;
}

/**
 * Like `importPolygonMesh`, but a mesh with boundary edges (a scan patch, an
 * uncapped tube) is sewn into an open shell instead of being refused. The
 * result then has `isSolid: false`: its volume is undefined, but area, bounds
 * and display tessellation work. A mesh without boundary edges must still pass every
 * closed-solid check, so non-manifold or inward-facing closed meshes are refused.
 */
export function importPolygonMeshAllowOpen(
  mesh: PolygonTriangleMesh,
  tolerance: number,
  format: 'OBJ' | 'PLY',
): { backend: OcctBackend; isSolid: boolean; triangleCount: number; faceCount: number } {
  try {
    return importPolygonMesh(mesh, tolerance, format);
  } catch (error) {
    if (!(error instanceof PolygonMeshImportError)) throw error;
    const welded = weldTriangles(mesh.positions, tolerance);
    if (!welded || welded.triangles.length / 3 !== mesh.triangleCount || !hasBoundaryEdge(welded)) throw error;
    const { points, triangles } = welded;
    const corner = (i: number): [number, number, number] => [points[i * 3]!, points[i * 3 + 1]!, points[i * 3 + 2]!];
    const faces: replicad.Face[] = [];
    try {
      for (let t = 0; t < triangles.length; t += 3) {
        faces.push(replicad.makePolygon([corner(triangles[t]!), corner(triangles[t + 1]!), corner(triangles[t + 2]!)]));
      }
      const sewn = lowerSurfaceSew(faces, { tolerance });
      return { backend: sewn.backend, isSolid: false, triangleCount: mesh.triangleCount, faceCount: mesh.faceCount };
    } finally {
      for (const face of faces) face.delete();
    }
  }
}
