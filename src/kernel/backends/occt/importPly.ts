// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
//
// ASCII and binary Stanford PLY polygon meshes as validated
// faceted B-rep solids. Elements other than vertex and face, such as
// Blender loose edges, are read and discarded. PLY has no unit declaration;
// coordinates are mm.

import { importPolygonMesh, importPolygonMeshAllowOpen, PolygonMeshImportError, PolygonTriangulationError, triangulatePolygon, type PolygonTriangleMesh, type Vec3 } from './importPolygonMesh';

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
  /** Sew a mesh with boundary edges into an open shell instead of refusing it. */
  allowOpen?: boolean;
}

export interface ImportPlyResult {
  backend: import('./occtBackend').OcctBackend;
  /** False only for an `allowOpen` import of a mesh with boundary edges. */
  isSolid: boolean;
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
  format: 'ascii' | 'binary_little_endian' | 'binary_big_endian';
  headerBytes: number;
  elements: PlyElement[];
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

const BINARY_READERS: Record<ScalarType, (view: DataView, offset: number, littleEndian: boolean) => number> = {
  char: (view, offset) => view.getInt8(offset), int8: (view, offset) => view.getInt8(offset),
  uchar: (view, offset) => view.getUint8(offset), uint8: (view, offset) => view.getUint8(offset),
  short: (view, offset, le) => view.getInt16(offset, le), int16: (view, offset, le) => view.getInt16(offset, le),
  ushort: (view, offset, le) => view.getUint16(offset, le), uint16: (view, offset, le) => view.getUint16(offset, le),
  int: (view, offset, le) => view.getInt32(offset, le), int32: (view, offset, le) => view.getInt32(offset, le),
  uint: (view, offset, le) => view.getUint32(offset, le), uint32: (view, offset, le) => view.getUint32(offset, le),
  float: (view, offset, le) => view.getFloat32(offset, le), float32: (view, offset, le) => view.getFloat32(offset, le),
  double: (view, offset, le) => view.getFloat64(offset, le), float64: (view, offset, le) => view.getFloat64(offset, le),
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

function headerLines(bytes: Uint8Array): { headerBytes: number; lines: string[] } {
  const headerBytes = findHeaderEnd(bytes);
  if (headerBytes < 0) throw new PlyImportError('parse', 'PLY header is missing an end_header line or exceeds 1 MiB.');
  const lines = new TextDecoder('latin1').decode(bytes.subarray(0, headerBytes))
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean);
  if (lines[0]?.replace(/^\uFEFF/, '') !== 'ply') throw new PlyImportError('parse', 'PLY must start with ply.');
  return { headerBytes, lines };
}

function parseFormat(parts: string[], current: PlyHeader['format'] | undefined): PlyHeader['format'] {
  if (current !== undefined) throw new PlyImportError('parse', 'PLY header has more than one format line.');
  if (parts.length !== 3 || parts[2] !== '1.0') {
    throw new PlyImportError('parse', `PLY format version "${parts[2] ?? ''}" is unsupported; expected 1.0.`);
  }
  if (parts[1] === 'ascii' || parts[1] === 'binary_little_endian' || parts[1] === 'binary_big_endian') return parts[1];
  throw new PlyImportError('parse', `PLY format "${parts[1] ?? ''}" is unsupported; use ascii, binary_little_endian or binary_big_endian.`);
}

function parseElement(parts: string[], line: string, elements: PlyElement[]): void {
  if (parts.length !== 3) throw new PlyImportError('parse', `PLY element declaration is malformed: ${line}`);
  const name = parts[1]!;
  if (elements.some(element => element.name === name)) throw new PlyImportError('parse', `PLY contains more than one ${name} element.`);
  elements.push({ name, count: parseElementCount(parts[2], name), properties: [] });
}

function parseProperty(parts: string[], line: string): PlyProperty {
  if (parts[1] === 'list') {
    if (parts.length !== 5 || !isScalarType(parts[2]!) || !isScalarType(parts[3]!) || !INTEGER_TYPES.has(parts[2]!)) {
      throw new PlyImportError('parse', `PLY list property declaration is unsupported: ${line}`);
    }
    return { kind: 'list', countType: parts[2] as IntegerType, itemType: parts[3] as ScalarType, name: parts[4]! };
  }
  if (parts.length !== 3 || !isScalarType(parts[1]!)) {
    throw new PlyImportError('parse', `PLY scalar property declaration is unsupported: ${line}`);
  }
  return { kind: 'scalar', type: parts[1], name: parts[2]! };
}

function appendProperty(parts: string[], line: string, elements: PlyElement[]): void {
  const element = elements.at(-1);
  if (!element) throw new PlyImportError('parse', `PLY property appears before an element: ${line}`);
  const property = parseProperty(parts, line);
  if (element.properties.some(candidate => candidate.name === property.name)) {
    throw new PlyImportError('parse', `PLY ${element.name} element repeats property ${property.name}.`);
  }
  element.properties.push(property);
}

function requiredElements(elements: PlyElement[]): [PlyElement, PlyElement] {
  const vertex = elements.find(element => element.name === 'vertex');
  const face = elements.find(element => element.name === 'face');
  if (!vertex || !face) throw new PlyImportError('parse', 'PLY solid import requires vertex and face elements.');
  if (vertex.count === 0) throw new PlyImportError('parse', 'PLY contains no vertices.');
  if (face.count === 0) throw new PlyImportError('parse', 'PLY contains no polygon faces.');
  return [vertex, face];
}

function vertexAxes(vertex: PlyElement): [number, number, number] {
  const axis = (name: string) => vertex.properties.findIndex(property => property.name === name);
  const axes = [axis('x'), axis('y'), axis('z')] as [number, number, number];
  if (axes.some(index => index < 0 || vertex.properties[index]?.kind !== 'scalar')) {
    throw new PlyImportError('parse', 'PLY vertices must provide scalar x, y, and z properties.');
  }
  if (vertex.properties.some(property => property.kind === 'list')) {
    throw new PlyImportError('parse', 'PLY list properties on vertices are unsupported.');
  }
  return axes;
}

function faceIndicesProperty(face: PlyElement): number {
  const indices = face.properties
    .map((property, index) => ({ property, index }))
    .filter(({ property }) => property.kind === 'list' && (property.name === 'vertex_indices' || property.name === 'vertex_index'));
  if (indices.length !== 1) throw new PlyImportError('parse', 'PLY face element must have one vertex_indices list property.');
  const unsupportedList = face.properties.some(property =>
    property.kind === 'list' && property.name !== 'vertex_indices' && property.name !== 'vertex_index' && property.name !== 'texcoord');
  if (unsupportedList) throw new PlyImportError('parse', 'PLY face elements may contain only vertex indices, texcoord, and scalar properties.');
  const index = indices[0]!.index;
  const property = face.properties[index]!;
  if (property.kind !== 'list' || !INTEGER_TYPES.has(property.itemType)) {
    throw new PlyImportError('parse', 'PLY face vertex indices must use an integer list type.');
  }
  return index;
}

function validateHeader(format: PlyHeader['format'] | undefined, elements: PlyElement[], headerBytes: number): PlyHeader {
  if (!format) throw new PlyImportError('parse', 'PLY header has no format line.');
  const [vertex, face] = requiredElements(elements);
  return { format, headerBytes, elements, vertex, face, vertexAxes: vertexAxes(vertex), faceIndicesProperty: faceIndicesProperty(face) };
}

function isHeaderComment(line: string): boolean {
  return line === 'end_header' || line === 'comment' || line.startsWith('comment ') || line === 'obj_info' || line.startsWith('obj_info ');
}

function parseHeader(bytes: Uint8Array): PlyHeader {
  const { headerBytes, lines } = headerLines(bytes);
  let format: PlyHeader['format'] | undefined;
  const elements: PlyElement[] = [];
  for (const line of lines.slice(1)) {
    if (isHeaderComment(line)) continue;
    const parts = line.split(/\s+/);
    if (parts[0] === 'format') format = parseFormat(parts, format);
    else if (parts[0] === 'element') parseElement(parts, line, elements);
    else if (parts[0] === 'property') appendProperty(parts, line, elements);
    else throw new PlyImportError('parse', `PLY header contains an unsupported declaration: ${line}`);
  }
  return validateHeader(format, elements, headerBytes);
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

function readBinaryScalar(view: DataView, cursor: { offset: number }, type: ScalarType, context: string, littleEndian: boolean): number {
  const width = SCALAR_WIDTH[type];
  if (cursor.offset + width > view.byteLength) throw new PlyImportError('parse', `Binary PLY ended while reading ${context}.`);
  const offset = cursor.offset;
  cursor.offset += width;
  const value = BINARY_READERS[type](view, offset, littleEndian);
  return validateScalar(value, type, context);
}

interface PlyRecordReader {
  read(type: ScalarType, context: string): number;
  assertConsumed(): void;
}

interface PlyFaceRecord {
  corners: number[];
  triangleCount: number;
}

function createRecordReader(bytes: Uint8Array, header: PlyHeader): PlyRecordReader {
  const cursor = { offset: header.headerBytes };
  const ascii = header.format === 'ascii' ? new TextDecoder('utf8').decode(bytes.subarray(header.headerBytes)) : undefined;
  const binaryView = ascii === undefined ? new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength) : undefined;
  const textCursor = { offset: 0 };
  return {
    read: (type, context) => ascii !== undefined
      ? asciiScalar(ascii, textCursor, type, context)
      : readBinaryScalar(binaryView!, cursor, type, context, header.format === 'binary_little_endian'),
    assertConsumed: () => assertRecordReaderConsumed(bytes, ascii, cursor, textCursor),
  };
}

function assertRecordReaderConsumed(
  bytes: Uint8Array,
  ascii: string | undefined,
  cursor: { offset: number },
  textCursor: { offset: number },
): void {
  if (ascii !== undefined) {
    if (ascii.slice(textCursor.offset).trim().length > 0) {
      throw new PlyImportError('parse', 'ASCII PLY has data after the declared elements.');
    }
    return;
  }
  if (cursor.offset !== bytes.byteLength) throw new PlyImportError('parse', 'Binary PLY has data after the declared elements.');
}

function readVertices(element: PlyElement, axes: [number, number, number], reader: PlyRecordReader): Float64Array {
  const vertices = new Float64Array(element.count * 3);
  for (let index = 0; index < element.count; index += 1) {
    for (let propertyIndex = 0; propertyIndex < element.properties.length; propertyIndex += 1) {
      const property = element.properties[propertyIndex]!;
      if (property.kind !== 'scalar') throw new PlyImportError('parse', 'PLY list properties on vertices are unsupported.');
      const value = reader.read(property.type, `vertex ${index} property ${property.name}`);
      const axis = axes.indexOf(propertyIndex);
      if (axis >= 0) vertices[index * 3 + axis] = value;
    }
  }
  return vertices;
}

/** Read and discard an element the solid import does not use, such as Blender's loose `edge` records. */
function skipElement(element: PlyElement, reader: PlyRecordReader): void {
  if (element.properties.length === 0) return;
  for (let index = 0; index < element.count; index += 1) {
    for (const property of element.properties) {
      const context = `${element.name} ${index} property ${property.name}`;
      if (property.kind === 'scalar') {
        reader.read(property.type, context);
        continue;
      }
      const count = reader.read(property.countType, `${context} count`);
      if (count < 0) throw new PlyImportError('parse', `PLY ${context} has a negative list count.`);
      for (let item = 0; item < count; item += 1) reader.read(property.itemType, context);
    }
  }
}

function readFaceCorners(
  property: Extract<PlyProperty, { kind: 'list' }>,
  faceIndex: number,
  vertexCount: number,
  maxTriangles: number,
  reader: PlyRecordReader,
): PlyFaceRecord {
  const count = reader.read(property.countType, `face ${faceIndex} ${property.name} count`);
  if (!Number.isSafeInteger(count) || count < 3) {
    throw new PlyImportError('parse', `PLY face ${faceIndex} must contain at least three vertex indices.`);
  }
  const triangleCount = count - 2;
  if (triangleCount > maxTriangles) {
    throw new PlyImportError('too-many-triangles', `PLY has more than ${maxTriangles} triangles after polygon triangulation, past the import budget.`);
  }
  const corners = new Array<number>(count);
  for (let corner = 0; corner < count; corner += 1) {
    const vertex = reader.read(property.itemType, `face ${faceIndex} vertex index ${corner}`);
    if (!Number.isSafeInteger(vertex) || vertex < 0 || vertex >= vertexCount) {
      throw new PlyImportError('parse', `PLY face ${faceIndex} vertex index ${vertex} is outside the declared vertex range.`);
    }
    corners[corner] = vertex;
  }
  return { corners, triangleCount };
}

function readFace(
  element: PlyElement,
  faceIndicesProperty: number,
  faceIndex: number,
  vertexCount: number,
  maxTriangles: number,
  reader: PlyRecordReader,
): PlyFaceRecord {
  let face: PlyFaceRecord | undefined;
  let textureCount: number | undefined;
  for (let propertyIndex = 0; propertyIndex < element.properties.length; propertyIndex += 1) {
    const property = element.properties[propertyIndex]!;
    if (property.kind === 'scalar') {
      reader.read(property.type, `face ${faceIndex} property ${property.name}`);
    } else if (property.name === 'texcoord') {
      const count = reader.read(property.countType, `face ${faceIndex} texcoord count`);
      if (!Number.isSafeInteger(count) || count < 0 || count > 2 * (maxTriangles + 2)) {
        throw new PlyImportError('parse', `PLY face ${faceIndex} texcoord count is invalid or exceeds the mesh import budget.`);
      }
      for (let i = 0; i < count; i += 1) reader.read(property.itemType, `face ${faceIndex} texcoord ${i}`);
      textureCount = count;
    } else {
      const record = readFaceCorners(property, faceIndex, vertexCount, maxTriangles, reader);
      if (propertyIndex === faceIndicesProperty) face = record;
    }
  }
  if (!face) throw new PlyImportError('parse', `PLY face ${faceIndex} has no vertex_indices list.`);
  if (textureCount !== undefined && textureCount !== 2 * face.corners.length) {
    throw new PlyImportError('parse', `PLY face ${faceIndex} texcoord must contain two values per vertex.`);
  }
  return face;
}

function triangulatePlyFace(face: number[], faceIndex: number, vertices: Float64Array, tolerance: number): number[] {
  const points = face.map((vertex): Vec3 => [vertices[vertex * 3]!, vertices[vertex * 3 + 1]!, vertices[vertex * 3 + 2]!]);
  try {
    return triangulatePolygon(points, `PLY face ${faceIndex}`, tolerance).flatMap(index => points[index]!);
  } catch (error) {
    if (error instanceof PolygonTriangulationError) throw new PlyImportError('parse', error.message);
    throw error;
  }
}

function triangulateFaces(faces: number[][], vertices: Float64Array, tolerance: number, triangleCount: number): Float64Array {
  const positions = new Float64Array(triangleCount * 9);
  let offset = 0;
  for (let faceIndex = 0; faceIndex < faces.length; faceIndex += 1) {
    const triangles = triangulatePlyFace(faces[faceIndex]!, faceIndex, vertices, tolerance);
    positions.set(triangles, offset);
    offset += triangles.length;
  }
  return positions;
}

function validateRecordBudget(header: PlyHeader, maxTriangles: number): void {
  if (header.vertex.count > Math.max(3, maxTriangles * 3)) {
    throw new PlyImportError('too-many-triangles', `PLY has ${header.vertex.count} vertices, above the mesh import budget.`);
  }
  if (header.face.count > maxTriangles) {
    throw new PlyImportError('too-many-triangles', `PLY has more than ${maxTriangles} polygon faces, past the triangle import budget.`);
  }
}

function parseRecords(bytes: Uint8Array, header: PlyHeader, maxTriangles: number, tolerance: number): PolygonTriangleMesh {
  validateRecordBudget(header, maxTriangles);
  const reader = createRecordReader(bytes, header);
  let vertices: Float64Array = new Float64Array();
  let faces: { corners: number[][]; triangleCount: number } = { corners: [], triangleCount: 0 };
  for (const element of header.elements) {
    if (element === header.vertex) vertices = readVertices(element, header.vertexAxes, reader);
    else if (element === header.face) faces = readFaces(header, maxTriangles, reader);
    else skipElement(element, reader);
  }
  reader.assertConsumed();
  const positions = triangulateFaces(faces.corners, vertices, tolerance, faces.triangleCount);
  return { positions, triangleCount: faces.triangleCount, faceCount: faces.corners.length };
}

function readFaces(header: PlyHeader, maxTriangles: number, reader: PlyRecordReader): { corners: number[][]; triangleCount: number } {
  const corners: number[][] = [];
  let triangleCount = 0;
  for (let faceIndex = 0; faceIndex < header.face.count; faceIndex += 1) {
    const face = readFace(header.face, header.faceIndicesProperty, faceIndex, header.vertex.count, maxTriangles - triangleCount, reader);
    corners.push(face.corners);
    triangleCount += face.triangleCount;
  }
  return { corners, triangleCount };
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
    return options.allowOpen ? importPolygonMeshAllowOpen(mesh, tolerance, 'PLY') : importPolygonMesh(mesh, tolerance, 'PLY');
  } catch (error) {
    if (error instanceof PolygonMeshImportError) throw new PlyImportError('not-solid', error.message);
    throw error;
  }
}
