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

import { OcctBackend } from './occtBackend';
import {
  importPolygonMesh,
  importPolygonMeshAllowOpen,
  PolygonMeshImportError,
  PolygonTriangulationError,
  triangulatePolygon as triangulateMeshPolygon,
  type PolygonTriangleMesh,
  type Vec3,
} from './importPolygonMesh';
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
  /** Sew a mesh with boundary edges into an open shell instead of refusing it. */
  allowOpen?: boolean;
}

export interface ImportObjResult {
  backend: OcctBackend;
  /** False only for an `allowOpen` import of a mesh with boundary edges. */
  isSolid: boolean;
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

export type ObjPolygonMesh = PolygonTriangleMesh;

/** Preserve the original OBJ line-number API for callers and diagnostics. */
export function triangulatePolygon(points: Vec3[], line: number, tolerance: number): number[] {
  return triangulateMeshPolygon(points, `OBJ line ${line}`, tolerance);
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

function triangulateObjFace(points: Vec3[], line: number, tolerance: number): number[] {
  try {
    return triangulatePolygon(points, line, tolerance);
  } catch (error) {
    if (error instanceof PolygonTriangulationError) throw new ObjImportError('parse', error.message);
    throw error;
  }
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
    const cornersToTriangles = triangulateObjFace(points, line, tolerance);
    for (const corner of cornersToTriangles) {
      positions.set(points[corner]!, offset);
      offset += 3;
    }
  }
  return { positions, triangleCount, faceCount: faces.length };
}

/** Build validated faceted B-rep solids from OBJ polygon faces. */
export function importObjBytes(bytes: Uint8Array, options: ImportObjOptions = {}): ImportObjResult {
  const tolerance = options.tolerance ?? 1e-6;
  const mesh = parseObjMesh(new TextDecoder().decode(bytes), options.maxTriangles ?? STL_DEFAULT_MAX_TRIANGLES, tolerance);
  try {
    return options.allowOpen ? importPolygonMeshAllowOpen(mesh, tolerance, 'OBJ') : importPolygonMesh(mesh, tolerance, 'OBJ');
  } catch (error) {
    if (error instanceof PolygonMeshImportError) throw new ObjImportError('not-solid', error.message);
    throw error;
  }
}
