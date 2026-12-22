// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { getOC } from 'replicad';
import { beforeAll, describe, expect, it } from 'vitest';
import { initOcct, type OcctBackend } from './occtBackend';
import { importPlyBytes, parsePlyMesh, PlyImportError } from './importPly';

const fixture = resolve(process.cwd(), 'examples/interoperability/ply-l-bracket/l-bracket.ply');
const blenderEdgeFixtures = [
  ['ASCII', resolve(process.cwd(), 'docs/demos/fromply-blender-edges/l-bracket.ply')],
  ['binary little-endian', resolve(process.cwd(), 'docs/demos/fromply-blender-edges/l-bracket-binary.ply')],
] as const;

function binaryFixture(littleEndian = true, textured = false): Uint8Array {
  const vertices: Array<[number, number, number]> = [
    [0, 0, 0], [40, 0, 0], [40, 10, 0], [10, 10, 0], [10, 30, 0], [0, 30, 0],
    [0, 0, 5], [40, 0, 5], [40, 10, 5], [10, 10, 5], [10, 30, 5], [0, 30, 5],
  ];
  const faces: number[][] = [
    [0, 5, 4, 3, 2, 1], [7, 8, 9, 10, 11, 6], [0, 1, 7, 6], [1, 2, 8, 7],
    [2, 3, 9, 8], [3, 4, 10, 9], [4, 5, 11, 10], [5, 0, 6, 11],
  ];
  const header = [
    'ply',
    `format binary_${littleEndian ? 'little' : 'big'}_endian 1.0`,
    'element vertex 12',
    'property float x', 'property float y', 'property float z',
    'property uchar red', 'property uchar green', 'property uchar blue',
    'element face 8',
    'property uchar material_index',
    ...(textured ? ['property list uchar float texcoord'] : []),
    'property list uchar int vertex_indices',
    'end_header',
    '',
  ].join('\n');
  const bodyBytes = vertices.length * 15 + faces.reduce((sum, face) => sum + 2 + face.length * 4 + (textured ? 1 + face.length * 8 : 0), 0);
  const body = Buffer.alloc(bodyBytes);
  let offset = 0;
  for (const [x, y, z] of vertices) {
    const writeFloat = littleEndian ? body.writeFloatLE.bind(body) : body.writeFloatBE.bind(body);
    writeFloat(x, offset); writeFloat(y, offset + 4); writeFloat(z, offset + 8);
    body[offset + 12] = 180; body[offset + 13] = 180; body[offset + 14] = 180;
    offset += 15;
  }
  for (const face of faces) {
    body.writeUInt8(0, offset++);
    if (textured) {
      body.writeUInt8(face.length * 2, offset++);
      for (let i = 0; i < face.length; i += 1) {
        if (littleEndian) { body.writeFloatLE(i / face.length, offset); body.writeFloatLE(1 - i / face.length, offset + 4); }
        else { body.writeFloatBE(i / face.length, offset); body.writeFloatBE(1 - i / face.length, offset + 4); }
        offset += 8;
      }
    }
    body.writeUInt8(face.length, offset++);
    for (const vertex of face) {
      if (littleEndian) body.writeInt32LE(vertex, offset);
      else body.writeInt32BE(vertex, offset);
      offset += 4;
    }
  }
  return Buffer.concat([Buffer.from(header, 'ascii'), body]);
}

function validBrep(backend: OcctBackend): boolean {
  const oc = getOC() as any;
  const analyzer = new oc.BRepCheck_Analyzer(backend.getReplicadShape().wrapped, false, false);
  try {
    return Boolean(analyzer.IsValid_2());
  } finally {
    analyzer.delete?.();
  }
}

function texturedAsciiFixture(): string {
  const [header, body] = readFileSync(fixture, 'utf8').split('end_header\n');
  const records = body!.trim().split('\n');
  const texturedFaces = records.slice(12).map((record) => {
    const fields = record.split(' ');
    const count = Number(fields[0]);
    const uv = Array.from({ length: count }, (_, index) => `${index / count} ${1 - index / count}`).join(' ');
    return [...fields.slice(0, count + 1), String(count * 2), uv, ...fields.slice(count + 1)].join(' ');
  });
  return header!.replace('property list uchar int vertex_indices',
    'property list uchar int vertex_indices\nproperty list uchar float texcoord')
    + `end_header\n${[...records.slice(0, 12), ...texturedFaces].join('\n')}\n`;
}

function importError(bytes: Uint8Array, options: Parameters<typeof importPlyBytes>[1] = {}): PlyImportError {
  try {
    importPlyBytes(bytes, options);
  } catch (error) {
    expect(error).toBeInstanceOf(PlyImportError);
    return error as PlyImportError;
  }
  throw new Error('expected PLY import to be refused');
}

describe('PLY polygon mesh import', () => {
  beforeAll(async () => { await initOcct(); });

  it('triangulates the retained non-convex L-bracket polygons', () => {
    const mesh = parsePlyMesh(readFileSync(fixture));
    expect(mesh).toMatchObject({ faceCount: 8, triangleCount: 20 });
    expect(mesh.positions).toHaveLength(20 * 9);
  });

  it('imports ASCII polygons as a valid faceted solid with measured geometry', () => {
    const result = importPlyBytes(readFileSync(fixture));
    expect(result).toMatchObject({ isSolid: true, triangleCount: 20, faceCount: 8 });
    expect(result.backend.volume()).toBeCloseTo(3000, 6);
    expect(result.backend.surfaceArea()).toBeCloseTo(1900, 6);
    expect(result.backend.boundingBox()).toEqual({ min: [0, 0, 0], max: [40, 30, 5] });
    expect(validBrep(result.backend)).toBe(true);
    result.backend.dispose();
  });

  it('imports a closed polygon mesh with per-face texture coordinates as a valid solid', () => {
    const result = importPlyBytes(new TextEncoder().encode(texturedAsciiFixture()));
    expect(result).toMatchObject({ isSolid: true, triangleCount: 20, faceCount: 8 });
    expect(result.backend.volume()).toBeCloseTo(3000, 6);
    expect(result.backend.surfaceArea()).toBeCloseTo(1900, 6);
    expect(result.backend.boundingBox()).toEqual({ min: [0, 0, 0], max: [40, 30, 5] });
    expect(validBrep(result.backend)).toBe(true);
    result.backend.dispose();
  });

  it.each(blenderEdgeFixtures)('skips the loose-edge element in a Blender %s export', (_format, path) => {
    const result = importPlyBytes(readFileSync(path));
    expect(result).toMatchObject({ isSolid: true, triangleCount: 20, faceCount: 8 });
    expect(result.backend.volume()).toBeCloseTo(3000, 6);
    expect(result.backend.surfaceArea()).toBeCloseTo(1900, 6);
    expect(result.backend.boundingBox()).toEqual({ min: [0, 0, 0], max: [40, 30, 5] });
    expect(validBrep(result.backend)).toBe(true);
    result.backend.dispose();
  });

  it('reads extra elements in declaration order and still refuses truncated or trailing data', () => {
    const text = readFileSync(blenderEdgeFixtures[0][1], 'utf8');
    const leading = text.replace('element vertex 14', 'element material 1\nproperty list uchar float diffuse\nelement vertex 14')
      .replace('end_header\n', 'end_header\n3 0.5 0.5 0.5\n');
    expect(parsePlyMesh(new TextEncoder().encode(leading))).toMatchObject({ faceCount: 8, triangleCount: 20 });
    expect(importError(new TextEncoder().encode(text.replace(/12 13\n$/, '12\n'))).message)
      .toMatch(/ended while reading edge 0 property vertex2/);
    expect(importError(new TextEncoder().encode(`${text}0 1\n`)).message).toMatch(/after the declared elements/);
    expect(importError(new TextEncoder().encode(text.replace('element edge 1', 'element face 1'))).message)
      .toMatch(/more than one face element/);
  });

  it('refuses malformed or unsupported face lists instead of silently consuming them', () => {
    const textured = texturedAsciiFixture();
    const prefix = '6 0 5 4 3 2 1 12';
    const firstFace = textured.split('\n').find(line => line.startsWith(prefix))!.split(' ');
    firstFace[7] = '11';
    firstFace.splice(-2, 1);
    expect(importError(Buffer.from(textured.replace(/^6 0 5 4 3 2 1 12 .*$/m, firstFace.join(' ')))).message)
      .toMatch(/two values per vertex/);
    expect(importError(Buffer.from(textured.replace(prefix, '6 0 5 4 3 2 1 255')), { maxTriangles: 20 }).message)
      .toMatch(/texcoord count.*budget/);
    expect(importError(Buffer.from(textured.replace('float texcoord', 'float other_data'))).message)
      .toMatch(/may contain only/);
    expect(importError(Buffer.from(textured.replace(`${prefix} 0 1`, `${prefix} NaN 1`))).message)
      .toMatch(/not finite/);
  });

  it('accepts CRLF-delimited ASCII headers', () => {
    const bytes = new TextEncoder().encode(readFileSync(fixture, 'utf8').replaceAll('\n', '\r\n'));
    const result = importPlyBytes(bytes);
    expect(result.backend.volume()).toBeCloseTo(3000, 6);
    expect(validBrep(result.backend)).toBe(true);
    result.backend.dispose();
  });

  it('imports binary little-endian polygons and ignores scalar color properties', () => {
    const result = importPlyBytes(binaryFixture());
    expect(result).toMatchObject({ isSolid: true, triangleCount: 20, faceCount: 8 });
    expect(result.backend.volume()).toBeCloseTo(3000, 6);
    expect(result.backend.boundingBox()).toEqual({ min: [0, 0, 0], max: [40, 30, 5] });
    expect(validBrep(result.backend)).toBe(true);
    result.backend.dispose();
  });

  it('imports binary big-endian polygons as the same valid L-bracket solid', () => {
    const result = importPlyBytes(binaryFixture(false));
    expect(result).toMatchObject({ isSolid: true, triangleCount: 20, faceCount: 8 });
    expect(result.backend.volume()).toBeCloseTo(3000, 6);
    expect(result.backend.surfaceArea()).toBeCloseTo(1900, 6);
    expect(result.backend.boundingBox()).toEqual({ min: [0, 0, 0], max: [40, 30, 5] });
    expect(validBrep(result.backend)).toBe(true);
    result.backend.dispose();
  });

  it.each([true, false])('imports binary face texture coordinates (little endian: %s)', (littleEndian) => {
    const bytes = binaryFixture(littleEndian, true);
    const result = importPlyBytes(bytes);
    expect(result).toMatchObject({ isSolid: true, triangleCount: 20, faceCount: 8 });
    expect(result.backend.volume()).toBeCloseTo(3000, 6);
    expect(result.backend.surfaceArea()).toBeCloseTo(1900, 6);
    expect(result.backend.boundingBox()).toEqual({ min: [0, 0, 0], max: [40, 30, 5] });
    expect(validBrep(result.backend)).toBe(true);
    result.backend.dispose();
    expect(importError(bytes.subarray(0, -1)).message).toMatch(/ended while reading/);
  });

  it('reads big-endian double coordinates and 16-bit list counts and indices', () => {
    const header = Buffer.from([
      'ply', 'format binary_big_endian 1.0', 'element vertex 4',
      'property double x', 'property double y', 'property double z',
      'element face 4', 'property list ushort ushort vertex_indices', 'end_header', '',
    ].join('\n'));
    const vertices = [[0, 0, 0], [10, 0, 0], [0, 10, 0], [0, 0, 10]];
    const faces = [[0, 2, 1], [0, 1, 3], [0, 3, 2], [1, 2, 3]];
    const body = Buffer.alloc(vertices.length * 24 + faces.length * 8);
    let offset = 0;
    for (const vertex of vertices) for (const value of vertex) { body.writeDoubleBE(value, offset); offset += 8; }
    for (const face of faces) {
      body.writeUInt16BE(face.length, offset); offset += 2;
      for (const index of face) { body.writeUInt16BE(index, offset); offset += 2; }
    }
    const bytes = Buffer.concat([header, body]);
    const result = importPlyBytes(bytes);
    expect(result.backend.volume()).toBeCloseTo(1000 / 6, 6);
    expect(result.backend.boundingBox()).toEqual({ min: [0, 0, 0], max: [10, 10, 10] });
    expect(validBrep(result.backend)).toBe(true);
    result.backend.dispose();
    expect(importError(bytes.subarray(0, -1)).message).toMatch(/ended while reading/);
  });

  it('refuses an open shell and reports a triangle-budget refusal', () => {
    const text = readFileSync(fixture, 'utf8');
    const open = text.replace('element face 8', 'element face 7').split('\n').slice(0, -2).concat(text.split('\n').slice(-1)).join('\n');
    expect(importError(new TextEncoder().encode(open)).reason).toBe('not-solid');
    expect(importError(readFileSync(fixture), { maxTriangles: 19 }).reason).toBe('too-many-triangles');
  });

  it('names unsupported formats and malformed face indices', () => {
    const text = readFileSync(fixture, 'utf8');
    expect(importError(new TextEncoder().encode(text.replace('format ascii', 'format unknown'))).message)
      .toMatch(/PLY format "unknown" is unsupported/);
    expect(importError(new TextEncoder().encode(text.replace('4 4 5 11 10 0', '4 4 5 11 99 0'))).message)
      .toMatch(/outside the declared vertex range/);
  });

  it('refuses trailing undeclared ASCII data', () => {
    const text = `${readFileSync(fixture, 'utf8')}99 98 97\n`;
    expect(importError(new TextEncoder().encode(text)).message)
      .toMatch(/after the declared elements/);
  });
});
