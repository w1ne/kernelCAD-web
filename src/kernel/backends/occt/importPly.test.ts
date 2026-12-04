// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { getOC } from 'replicad';
import { beforeAll, describe, expect, it } from 'vitest';
import { initOcct, type OcctBackend } from './occtBackend';
import { importPlyBytes, parsePlyMesh, PlyImportError } from './importPly';

const fixture = resolve(process.cwd(), 'examples/interoperability/ply-l-bracket/l-bracket.ply');

function binaryFixture(littleEndian = true): Uint8Array {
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
    'property list uchar int vertex_indices',
    'end_header',
    '',
  ].join('\n');
  const bodyBytes = vertices.length * 15 + faces.reduce((sum, face) => sum + 2 + face.length * 4, 0);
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

  it('refuses an open shell and reports a triangle-budget refusal', () => {
    const text = readFileSync(fixture, 'utf8');
    const open = text.replace('element face 8', 'element face 7').split('\n').slice(0, -2).concat(text.split('\n').slice(-1)).join('\n');
    expect(importError(new TextEncoder().encode(open)).reason).toBe('not-solid');
    expect(importError(readFileSync(fixture), { maxTriangles: 19 }).reason).toBe('too-many-triangles');
  });

  it('names unsupported big-endian and malformed face indices', () => {
    const text = readFileSync(fixture, 'utf8');
    expect(importError(new TextEncoder().encode(text.replace('format ascii', 'format binary_big_endian'))).message)
      .toMatch(/binary_little_endian/);
    expect(importError(new TextEncoder().encode(text.replace('4 4 5 11 10 0', '4 4 5 11 99 0'))).message)
      .toMatch(/outside the declared vertex range/);
  });

  it('refuses trailing undeclared ASCII data', () => {
    const text = `${readFileSync(fixture, 'utf8')}99 98 97\n`;
    expect(importError(new TextEncoder().encode(text)).message)
      .toMatch(/after the declared vertices and faces/);
  });
});
