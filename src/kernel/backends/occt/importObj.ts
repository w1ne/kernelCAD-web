// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
// src/kernel/backends/occt/importObj.ts
//
// Wavefront OBJ polygon meshes as validated faceted B-rep solids.
//
// OBJ stores shared vertices and polygon faces of any size. Each face is split
// into triangles here and then goes through the same weld, manifold, cavity and
// multi-shell checks as STL and 3MF import. A polygon with more than three
// corners must be planar and simple: it is ear-clipped in its own plane, so a
// non-convex cap (an L or U profile) keeps its shape. A non-planar polygon has
// no single triangulation, so it is refused instead of guessed.
//
// OBJ has no unit: coordinates are read as millimetres. Texture coordinates,
// normals, groups, smoothing and materials do not change the solid and are
// ignored. Point, line and free-form curve/surface statements are refused,
// because dropping them would silently omit geometry.

import * as replicad from 'replicad';
import { getOC } from 'replicad';
import { OcctBackend } from './occtBackend';
import {
  buildManifoldShells,
  manifoldTopology,
  weldTriangles,
  type ManifoldTopology,
  type WeldedMesh,
} from './stlTopology';
import { multiShellGeometryIssue } from './import3mfShells';
import { promoteShellsWithCavities } from './stlCavities';
import { STL_DEFAULT_MAX_TRIANGLES } from '../../../shared/mesh/stlInfo';

export type ObjImportFailure = 'parse' | 'too-many-triangles' | 'not-solid';

export class ObjImportError extends Error {
  readonly reason: ObjImportFailure;
  constructor(reason: ObjImportFailure, message: string) {
    super(message);
    this.reason = reason;
    this.name = 'ObjImportError';
  }
}

export interface ImportObjOptions {
  /** Vertex-weld tolerance in mm (default 1e-6). */
  tolerance?: number;
  /** Maximum triangles after polygon triangulation (default 200000). */
  maxTriangles?: number;
}

export interface ImportObjResult {
  backend: OcctBackend;
  isSolid: true;
  /** Triangles after each polygon is split; a quad counts as two. */
  triangleCount: number;
  /** Polygon faces read from the file. */
  faceCount: number;
}

/** Statements that carry no solid geometry. */
const IGNORED = new Set([
  'vt', 'vn', 'vp', 'o', 'g', 's', 'mg', 'usemtl', 'mtllib', 'usemap', 'maplib',
  'lod', 'bevel', 'c_interp', 'd_interp', 'shadow_obj', 'trace_obj',
]);
/** Statements that carry geometry this importer cannot represent as a polygon solid. */
const REFUSED = new Set([
  'p', 'l', 'curv', 'curv2', 'surf', 'cstype', 'deg', 'bmat', 'step', 'parm',
  'trim', 'hole', 'scrv', 'sp', 'end', 'con', 'call', 'csh',
]);

type Vec3 = [number, number, number];

export interface ObjPolygonMesh {
  /** Nine coordinates per triangle, in mm. */
  positions: Float64Array;
  triangleCount: number;
  faceCount: number;
}

/** Join `\` continuation lines and keep the first physical line number of each statement. */
function statements(text: string): Array<{ line: number; text: string }> {
  const out: Array<{ line: number; text: string }> = [];
  const lines = text.split(/\r\n|\r|\n/);
  let pending = '';
  let start = 0;
  lines.forEach((raw, index) => {
    const content = raw.replace(/#.*$/, '');
    if (pending === '') start = index + 1;
    if (/\\\s*$/.test(content)) {
      pending += content.replace(/\\\s*$/, ' ');
      return;
    }
    const joined = (pending + content).trim();
    pending = '';
    if (joined !== '') out.push({ line: start, text: joined });
  });
  if (pending.trim() !== '') out.push({ line: start, text: pending.trim() });
  return out;
}

function parseVertex(tokens: string[], line: number): Vec3 {
  if (tokens.length < 3) throw new ObjImportError('parse', `OBJ line ${line}: a vertex needs x, y and z.`);
  const xyz = tokens.slice(0, 3).map(Number) as Vec3;
  if (xyz.some((value) => !Number.isFinite(value))) {
    throw new ObjImportError('parse', `OBJ line ${line}: vertex coordinates must be finite numbers.`);
  }
  return xyz;
}

function faceIndex(token: string, vertexCount: number, line: number): number {
  const reference = token.split('/')[0] ?? '';
  if (!/^[-+]?\d+$/.test(reference)) {
    throw new ObjImportError('parse', `OBJ line ${line}: face vertex '${token}' is not an integer vertex reference.`);
  }
  const value = Number(reference);
  const index = value < 0 ? vertexCount + value : value - 1;
  if (value === 0 || index < 0 || index >= vertexCount) {
    throw new ObjImportError('parse', `OBJ line ${line}: face vertex '${token}' references a vertex that is not defined before it.`);
  }
  return index;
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
 * Returns corner positions within `points`, three per triangle.
 */
export function triangulatePolygon(points: Vec3[], line: number, tolerance: number): number[] {
  if (points.length === 3) return [0, 1, 2];
  const normal = newellNormal(points);
  const length = Math.hypot(...normal);
  if (!(length > 0)) throw new ObjImportError('parse', `OBJ line ${line}: polygon face has zero area.`);
  const unit: Vec3 = [normal[0] / length, normal[1] / length, normal[2] / length];
  let diagonal = 0;
  for (const a of points) for (const b of points) diagonal = Math.max(diagonal, Math.hypot(...sub(a, b)));
  const planeTolerance = tolerance + diagonal * 1e-6;
  const origin = points[0]!;
  for (const point of points) {
    if (Math.abs(dot(sub(point, origin), unit)) > planeTolerance) {
      throw new ObjImportError(
        'parse',
        `OBJ line ${line}: a ${points.length}-sided face is not planar, so its triangulation is ambiguous. ` +
          'Triangulate the mesh in the source tool before export.',
      );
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
    if (!clipped) {
      throw new ObjImportError(
        'parse',
        `OBJ line ${line}: a ${points.length}-sided face is self-intersecting or degenerate and cannot be triangulated.`,
      );
    }
  }
  const [a, b, c] = remaining as [number, number, number];
  if (cross2(flat[a]!, flat[b]!, flat[c]!) <= areaEpsilon) {
    throw new ObjImportError('parse', `OBJ line ${line}: polygon face has a degenerate corner.`);
  }
  triangles.push(a, b, c);
  return triangles;
}

/** Parse OBJ polygon faces into a triangle soup in mm. */
export function parseObjMesh(
  text: string,
  maxTriangles = STL_DEFAULT_MAX_TRIANGLES,
  tolerance = 1e-6,
): ObjPolygonMesh {
  const vertices: Vec3[] = [];
  const faces: Array<{ line: number; corners: number[] }> = [];
  let triangleCount = 0;
  for (const { line, text: statement } of statements(text)) {
    const [keyword, ...tokens] = statement.split(/\s+/) as [string, ...string[]];
    if (keyword === 'v') {
      vertices.push(parseVertex(tokens, line));
    } else if (keyword === 'f' || keyword === 'fo') {
      if (tokens.length < 3) throw new ObjImportError('parse', `OBJ line ${line}: a face needs at least three vertices.`);
      const corners = tokens.map((token) => faceIndex(token, vertices.length, line));
      triangleCount += corners.length - 2;
      if (triangleCount > maxTriangles) {
        throw new ObjImportError(
          'too-many-triangles',
          `OBJ has more than ${maxTriangles} triangles after polygon triangulation, past the import budget.`,
        );
      }
      faces.push({ line, corners });
    } else if (REFUSED.has(keyword)) {
      throw new ObjImportError(
        'parse',
        `OBJ line ${line}: '${keyword}' point, line or free-form geometry is not supported; only polygon faces become a solid.`,
      );
    } else if (!IGNORED.has(keyword)) {
      throw new ObjImportError('parse', `OBJ line ${line}: unrecognised statement '${keyword}'.`);
    }
  }
  if (faces.length === 0) throw new ObjImportError('parse', 'OBJ contains no polygon faces.');

  const positions = new Float64Array(triangleCount * 9);
  let offset = 0;
  for (const { line, corners } of faces) {
    const points = corners.map((index) => vertices[index]!);
    for (const corner of triangulatePolygon(points, line, tolerance)) {
      positions.set(points[corner]!, offset);
      offset += 3;
    }
  }
  return { positions, triangleCount, faceCount: faces.length };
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

/** Weld the triangles and check that they close into supported outward shells. */
function closedTopology(mesh: ObjPolygonMesh, tolerance: number): { welded: WeldedMesh; topology: ManifoldTopology } {
  const welded = weldTriangles(mesh.positions, tolerance);
  if (!welded || welded.triangles.length / 3 !== mesh.triangleCount) {
    throw new ObjImportError('not-solid', 'OBJ mesh has invalid or degenerate triangles.');
  }
  const topology = manifoldTopology(welded);
  if (!topology) {
    throw new ObjImportError('not-solid', 'OBJ mesh is open, non-manifold, or inconsistently oriented; a closed solid is required.');
  }
  const issue = shellIssue(welded);
  if (issue !== undefined) throw new ObjImportError('not-solid', `OBJ mesh ${issue}`);
  if (!(signedVolume(welded) > 0)) {
    throw new ObjImportError('not-solid', 'OBJ mesh faces point inward; face winding must be counter-clockwise seen from outside.');
  }
  return { welded, topology };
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

/** Build validated faceted B-rep solids from OBJ polygon faces. */
export function importObjBytes(bytes: Uint8Array, options: ImportObjOptions = {}): ImportObjResult {
  const tolerance = options.tolerance ?? 1e-6;
  const mesh = parseObjMesh(new TextDecoder().decode(bytes), options.maxTriangles ?? STL_DEFAULT_MAX_TRIANGLES, tolerance);
  const { welded, topology } = closedTopology(mesh, tolerance);
  const built = buildManifoldShells(welded, topology);
  if (!built) throw new ObjImportError('not-solid', 'OCCT could not construct all planar triangle faces from the OBJ mesh.');
  let solids: unknown[] | null;
  try {
    solids = promoteShellsWithCavities(welded, topology, built.shells);
  } finally {
    for (const shell of built.shells) (shell as { delete?: () => void }).delete?.();
  }
  if (solids === null) throw new ObjImportError('not-solid', 'OBJ mesh did not form BRepCheck-valid closed solids.');
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const wrapped = replicad.cast(compoundOf(solids) as any) as replicad.Shape3D;
  return { backend: new OcctBackend(wrapped), isSolid: true, triangleCount: mesh.triangleCount, faceCount: mesh.faceCount };
}
