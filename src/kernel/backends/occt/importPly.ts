// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
//
// ASCII and binary_little_endian Stanford PLY polygon meshes as validated
// faceted B-rep solids. PLY has no unit declaration; coordinates are mm.

import { importPolygonMesh, PolygonMeshImportError, PolygonTriangulationError, triangulatePolygon, type PolygonTriangleMesh, type Vec3 } from './importPolygonMesh';

export type PlyImportFailure = 'parse' | 'too-many-triangles' | 'not-solid';

export class PlyImportError extends Error {
  readonly reason: PlyImportFailure;
  constructor(reason: PlyImportFailure, message: string) {
    super(message);
    this.reason = reason;
    this.name = 'PlyImportError';
  }
}

export interface ImportPlyOptions {
  /** Vertex-weld tolerance in mm (default 1e-6). */
  tolerance?: number;
  /** Maximum triangles after polygon triangulation (default 200000). */
  maxTriangles?: number;
}

export interface ImportPlyResult {
  backend: import('./occtBackend').OcctBackend;
  isSolid: true;
  triangleCount: number;
  faceCount: number;
}

type ScalarType = 'char' | 'int8' | 'uchar' | 'uint8' | 'short' | 'int16' | 'ushort' | 'uint16' |
  'int' | 'int32' | 'uint' | 'uint32' | 'float' | 'float32' | 'double' | 'float64';
type IntegerType = Exclude<ScalarType, 'float' | 'float32' | 'double' | 'float64'>;

type PlyProperty =
  | { kind: 'scalar'; type: ScalarType; name: string }
  | { kind: 'list'; countType: IntegerType; itemType: ScalarType; name: string };

interface PlyElement {
  name: string;
  count: number;
  properties: PlyProperty[];
}

interface PlyHeader {
  format: 'ascii' | 'binary_little_endian';
  headerBytes: number;
  vertex: PlyElement;
  face: PlyElement;
  vertexAxes: [number, number, number];
  faceIndicesProperty: number;
}

const SCALAR_WIDTH: Record<ScalarType, number> = {
  char: 1, int8: 1, uchar: 1, uint8: 1,
  short: 2, int16: 2, ushort: 2, uint16: 2,
  int: 4, int32: 4, uint: 4, uint32: 4,
  float: 4, float32: 4, double: 8, float64: 8,
};

const INTEGER_TYPES = new Set<ScalarType>([
  'char', 'int8', 'uchar', 'uint8', 'short', 'int16', 'ushort', 'uint16', 'int', 'int32', 'uint', 'uint32',
]);

const INTEGER_LIMITS: Partial<Record<ScalarType, readonly [number, number]>> = {
  char: [-128, 127], int8: [-128, 127], uchar: [0, 255], uint8: [0, 255],
  short: [-32768, 32767], int16: [-32768, 32767], ushort: [0, 65535], uint16: [0, 65535],
  int: [-2147483648, 2147483647], int32: [-2147483648, 2147483647],
  uint: [0, 4294967295], uint32: [0, 4294967295],
};

function isScalarType(type: string): type is ScalarType {
  return Object.hasOwn(SCALAR_WIDTH, type);
}

function parseElementCount(token: string | undefined, name: string): number {
  const count = Number(token);
  if (!Number.isSafeInteger(count) || count < 0) throw new PlyImportError('parse', `PLY element ${name} count must be a non-negative integer.`);
  return count;
}

function findHeaderEnd(bytes: Uint8Array): number {
  const prefix = new TextDecoder('latin1').decode(bytes.subarray(0, Math.min(bytes.length, 1_048_576)));
  const at = prefix.search(/^end_header[ \t]*\r?$/m);
  if (at < 0) return -1;
  const newline = prefix.indexOf('\n', at);
  return newline < 0 ? -1 : newline + 1;
}

function parseHeader(bytes: Uint8Array): PlyHeader {
  const headerBytes = findHeaderEnd(bytes);
  if (headerBytes < 0) throw new PlyImportError('parse', 'PLY header is missing an end_header line or exceeds 1 MiB.');
  const lines = new TextDecoder('latin1').decode(bytes.subarray(0, headerBytes))
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean);
  if (lines[0]?.replace(/^\uFEFF/, '') !== 'ply') throw new PlyImportError('parse', 'PLY must start with ply.');

  let format: PlyHeader['format'] | undefined;
  const elements: PlyElement[] = [];
  for (const line of lines.slice(1)) {
    if (line === 'end_header' || line.startsWith('comment ') || line.startsWith('obj_info ')) continue;
    const parts = line.split(/\s+/);
    if (parts[0] === 'format') {
      if (format !== undefined) throw new PlyImportError('parse', 'PLY header has more than one format line.');
      if (parts[2] !== '1.0') throw new PlyImportError('parse', `PLY format version "${parts[2] ?? ''}" is unsupported; expected 1.0.`);
      if (parts[1] !== 'ascii' && parts[1] !== 'binary_little_endian') {
        throw new PlyImportError('parse', `PLY format "${parts[1] ?? ''}" is unsupported; use ascii or binary_little_endian.`);
      }
      format = parts[1];
      continue;
    }
    if (parts[0] === 'element') {
      if (parts.length !== 3) throw new PlyImportError('parse', `PLY element declaration is malformed: ${line}`);
      const name = parts[1]!;
      if (elements.some(element => element.name === name)) throw new PlyImportError('parse', `PLY contains more than one ${name} element.`);
      elements.push({ name, count: parseElementCount(parts[2], name), properties: [] });
      continue;
    }
    if (parts[0] === 'property') {
      const element = elements.at(-1);
      if (!element) throw new PlyImportError('parse', `PLY property appears before an element: ${line}`);
      let property: PlyProperty;
      if (parts[1] === 'list') {
        if (parts.length !== 5 || !isScalarType(parts[2]!) || !isScalarType(parts[3]!) || !INTEGER_TYPES.has(parts[2]!)) {
          throw new PlyImportError('parse', `PLY list property declaration is unsupported: ${line}`);
        }
        property = { kind: 'list', countType: parts[2] as IntegerType, itemType: parts[3] as ScalarType, name: parts[4]! };
      } else {
        if (parts.length !== 3 || !isScalarType(parts[1]!)) throw new PlyImportError('parse', `PLY scalar property declaration is unsupported: ${line}`);
        property = { kind: 'scalar', type: parts[1], name: parts[2]! };
      }
      if (element.properties.some(candidate => candidate.name === property.name)) {
        throw new PlyImportError('parse', `PLY ${element.name} element repeats property ${property.name}.`);
      }
      element.properties.push(property);
      continue;
    }
    throw new PlyImportError('parse', `PLY header contains an unsupported declaration: ${line}`);
  }

  if (!format) throw new PlyImportError('parse', 'PLY header has no format line.');
  if (elements.length !== 2 || elements[0]?.name !== 'vertex' || elements[1]?.name !== 'face') {
    throw new PlyImportError('parse', 'PLY solid import requires vertex followed by face elements; other elements are unsupported.');
  }
  const [vertex, face] = elements as [PlyElement, PlyElement];
  if (vertex.count === 0) throw new PlyImportError('parse', 'PLY contains no vertices.');
  if (face.count === 0) throw new PlyImportError('parse', 'PLY contains no polygon faces.');

  const axis = (name: string): number => vertex.properties.findIndex(property => property.name === name);
  const vertexAxes = [axis('x'), axis('y'), axis('z')] as [number, number, number];
  if (vertexAxes.some(index => index < 0 || vertex.properties[index]?.kind !== 'scalar')) {
    throw new PlyImportError('parse', 'PLY vertices must provide scalar x, y, and z properties.');
  }
  if (vertex.properties.some(property => property.kind === 'list')) {
    throw new PlyImportError('parse', 'PLY list properties on vertices are unsupported.');
  }

  const indexProperties = face.properties
    .map((property, index) => ({ property, index }))
    .filter(({ property }) => property.kind === 'list' && (property.name === 'vertex_indices' || property.name === 'vertex_index'));
  if (indexProperties.length !== 1) throw new PlyImportError('parse', 'PLY face element must have one vertex_indices list property.');
  if (face.properties.some(property => property.kind === 'list' && property.name !== 'vertex_indices' && property.name !== 'vertex_index')) {
    throw new PlyImportError('parse', 'PLY face elements may contain only the vertex index list and scalar properties.');
  }
  const faceIndicesProperty = indexProperties[0]!.index;
  const indexProperty = face.properties[faceIndicesProperty]!;
  if (indexProperty.kind !== 'list' || !INTEGER_TYPES.has(indexProperty.itemType)) {
    throw new PlyImportError('parse', 'PLY face vertex indices must use an integer list type.');
  }
  return { format, headerBytes, vertex, face, vertexAxes, faceIndicesProperty };
}

function readAsciiToken(text: string, cursor: { offset: number }, context: string): string {
  while (cursor.offset < text.length && /\s/.test(text[cursor.offset]!)) cursor.offset += 1;
  const start = cursor.offset;
  while (cursor.offset < text.length && !/\s/.test(text[cursor.offset]!)) cursor.offset += 1;
  if (start === cursor.offset) throw new PlyImportError('parse', `ASCII PLY ended while reading ${context}.`);
  return text.slice(start, cursor.offset);
}

function validateScalar(value: number, type: ScalarType, context: string): number {
  if (!Number.isFinite(value)) throw new PlyImportError('parse', `PLY ${context} is not finite.`);
  const limits = INTEGER_LIMITS[type];
  if (limits && (!Number.isInteger(value) || value < limits[0] || value > limits[1])) {
    throw new PlyImportError('parse', `PLY ${context} is outside the ${type} range.`);
  }
  return value;
}

function asciiScalar(text: string, cursor: { offset: number }, type: ScalarType, context: string): number {
  const token = readAsciiToken(text, cursor, context);
  return validateScalar(Number(token), type, context);
}

function readBinaryScalar(view: DataView, cursor: { offset: number }, type: ScalarType, context: string): number {
  const width = SCALAR_WIDTH[type];
  if (cursor.offset + width > view.byteLength) throw new PlyImportError('parse', `Binary PLY ended while reading ${context}.`);
  const offset = cursor.offset;
  cursor.offset += width;
  const value = (() => {
    switch (type) {
      case 'char': case 'int8': return view.getInt8(offset);
      case 'uchar': case 'uint8': return view.getUint8(offset);
      case 'short': case 'int16': return view.getInt16(offset, true);
      case 'ushort': case 'uint16': return view.getUint16(offset, true);
      case 'int': case 'int32': return view.getInt32(offset, true);
      case 'uint': case 'uint32': return view.getUint32(offset, true);
      case 'float': case 'float32': return view.getFloat32(offset, true);
      case 'double': case 'float64': return view.getFloat64(offset, true);
    }
  })();
  return validateScalar(value, type, context);
}

function parseRecords(
  bytes: Uint8Array,
  header: PlyHeader,
  maxTriangles: number,
  tolerance: number,
): PolygonTriangleMesh {
  if (header.vertex.count > Math.max(3, maxTriangles * 3)) {
    throw new PlyImportError('too-many-triangles', `PLY has ${header.vertex.count} vertices, above the mesh import budget.`);
  }
  if (header.face.count > maxTriangles) {
    throw new PlyImportError('too-many-triangles', `PLY has more than ${maxTriangles} polygon faces, past the triangle import budget.`);
  }
  const vertices = new Float64Array(header.vertex.count * 3);
  const faces: number[][] = [];
  let triangleCount = 0;
  const cursor = { offset: header.headerBytes };
  const ascii = header.format === 'ascii' ? new TextDecoder('utf8').decode(bytes.subarray(header.headerBytes)) : undefined;
  const binaryView = ascii === undefined ? new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength) : undefined;
  const textCursor = { offset: 0 };

  const scalar = (type: ScalarType, context: string): number => ascii !== undefined
    ? asciiScalar(ascii, textCursor, type, context)
    : readBinaryScalar(binaryView!, cursor, type, context);

  for (let index = 0; index < header.vertex.count; index += 1) {
    for (let propertyIndex = 0; propertyIndex < header.vertex.properties.length; propertyIndex += 1) {
      const property = header.vertex.properties[propertyIndex]!;
      if (property.kind !== 'scalar') throw new PlyImportError('parse', 'PLY list properties on vertices are unsupported.');
      const value = scalar(property.type, `vertex ${index} property ${property.name}`);
      const axis = header.vertexAxes.indexOf(propertyIndex);
      if (axis >= 0) vertices[index * 3 + axis] = value;
    }
  }

  for (let faceIndex = 0; faceIndex < header.face.count; faceIndex += 1) {
    let corners: number[] | undefined;
    for (let propertyIndex = 0; propertyIndex < header.face.properties.length; propertyIndex += 1) {
      const property = header.face.properties[propertyIndex]!;
      if (property.kind === 'scalar') {
        scalar(property.type, `face ${faceIndex} property ${property.name}`);
        continue;
      }
      const count = scalar(property.countType, `face ${faceIndex} ${property.name} count`);
      if (!Number.isSafeInteger(count) || count < 3) {
        throw new PlyImportError('parse', `PLY face ${faceIndex} must contain at least three vertex indices.`);
      }
      triangleCount += count - 2;
      if (triangleCount > maxTriangles) {
        throw new PlyImportError('too-many-triangles', `PLY has more than ${maxTriangles} triangles after polygon triangulation, past the import budget.`);
      }
      const values = new Array<number>(count);
      for (let corner = 0; corner < count; corner += 1) {
        const vertex = scalar(property.itemType, `face ${faceIndex} vertex index ${corner}`);
        if (!Number.isSafeInteger(vertex) || vertex < 0 || vertex >= header.vertex.count) {
          throw new PlyImportError('parse', `PLY face ${faceIndex} vertex index ${vertex} is outside the declared vertex range.`);
        }
        values[corner] = vertex;
      }
      if (propertyIndex === header.faceIndicesProperty) corners = values;
    }
    if (!corners) throw new PlyImportError('parse', `PLY face ${faceIndex} has no vertex_indices list.`);
    faces.push(corners);
  }

  if (ascii !== undefined) {
    if (ascii.slice(textCursor.offset).trim().length > 0) {
      throw new PlyImportError('parse', 'ASCII PLY has data after the declared vertices and faces.');
    }
  } else if (cursor.offset !== bytes.byteLength) {
    throw new PlyImportError('parse', 'Binary PLY has data after the declared vertices and faces.');
  }

  const positions = new Float64Array(triangleCount * 9);
  let offset = 0;
  for (let faceIndex = 0; faceIndex < faces.length; faceIndex += 1) {
    const face = faces[faceIndex]!;
    const points = face.map((vertex): Vec3 => [vertices[vertex * 3]!, vertices[vertex * 3 + 1]!, vertices[vertex * 3 + 2]!]);
    let triangulated: number[];
    try {
      triangulated = triangulatePolygon(points, `PLY face ${faceIndex}`, tolerance);
    } catch (error) {
      if (error instanceof PolygonTriangulationError) throw new PlyImportError('parse', error.message);
      throw error;
    }
    for (const corner of triangulated) {
      positions.set(points[corner]!, offset);
      offset += 3;
    }
  }
  return { positions, triangleCount, faceCount: faces.length };
}

/** Parse a PLY polygon mesh into triangle corners in mm. */
export function parsePlyMesh(
  bytes: Uint8Array,
  maxTriangles = 200_000,
  tolerance = 1e-6,
): PolygonTriangleMesh {
  if (!Number.isSafeInteger(maxTriangles) || maxTriangles < 1) {
    throw new PlyImportError('parse', 'maxTriangles must be a positive integer.');
  }
  if (!Number.isFinite(tolerance) || tolerance < 0) {
    throw new PlyImportError('parse', 'tolerance must be a finite non-negative number in millimetres.');
  }
  const header = parseHeader(bytes);
  return parseRecords(bytes, header, maxTriangles, tolerance);
}

/** Parse, weld and validate a PLY polygon mesh as B-rep solids. */
export function importPlyBytes(bytes: Uint8Array, options: ImportPlyOptions = {}): ImportPlyResult {
  const tolerance = options.tolerance ?? 1e-6;
  const mesh = parsePlyMesh(bytes, options.maxTriangles ?? 200_000, tolerance);
  try {
    return importPolygonMesh(mesh, tolerance, 'PLY');
  } catch (error) {
    if (error instanceof PolygonMeshImportError) throw new PlyImportError('not-solid', error.message);
    throw error;
  }
}
