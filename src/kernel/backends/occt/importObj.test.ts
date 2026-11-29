// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { exportMeshObj } from '../../export/meshFormats';
import { initOcct } from './occtBackend';
import { importObjBytes, ObjImportError, parseObjMesh, triangulatePolygon } from './importObj';

const fixture = resolve(process.cwd(), 'examples/interoperability/obj-l-bracket/l-bracket.obj');
const encode = (text: string): Uint8Array => new TextEncoder().encode(text);

// Unit cube, outward counter-clockwise quads.
const CUBE_VERTICES = [
  'v 0 0 0', 'v 1 0 0', 'v 1 1 0', 'v 0 1 0',
  'v 0 0 1', 'v 1 0 1', 'v 1 1 1', 'v 0 1 1',
].join('\n');
const CUBE_FACES = ['f 1 4 3 2', 'f 5 6 7 8', 'f 1 2 6 5', 'f 2 3 7 6', 'f 3 4 8 7', 'f 4 1 5 8'];
const cube = (faces: string[] = CUBE_FACES, extra = ''): string => `${CUBE_VERTICES}\n${extra}${faces.join('\n')}\n`;

function signedArea(points: Array<[number, number, number]>, triangles: number[]): number[] {
  const areas: number[] = [];
  for (let t = 0; t < triangles.length; t += 3) {
    const [a, b, c] = [points[triangles[t]!]!, points[triangles[t + 1]!]!, points[triangles[t + 2]!]!];
    areas.push(((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2);
  }
  return areas;
}

function expectRefusal(text: string, reason: string, message: RegExp): void {
  let caught: unknown;
  try {
    importObjBytes(encode(text));
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(ObjImportError);
  expect((caught as ObjImportError).reason).toBe(reason);
  expect((caught as ObjImportError).message).toMatch(message);
}

describe('OBJ polygon triangulation', () => {
  it('ear-clips a non-convex L polygon from a corner where a fan would leave the profile', () => {
    // Starts at (40, 0): the fan triangle (40,0)-(10,10)-(10,30) lies outside the L.
    const points: Array<[number, number, number]> = [
      [40, 0, 0], [40, 10, 0], [10, 10, 0], [10, 30, 0], [0, 30, 0], [0, 0, 0],
    ];
    const triangles = triangulatePolygon(points, 1, 1e-6);
    const areas = signedArea(points, triangles);
    expect(areas).toHaveLength(4);
    expect(areas.every((area) => area > 0)).toBe(true);
    expect(areas.reduce((sum, area) => sum + area, 0)).toBeCloseTo(600, 9);
  });

  it('reads the fixture polygons, continuation lines and negative indices into 20 triangles', () => {
    const mesh = parseObjMesh(readFileSync(fixture, 'utf8'));
    expect(mesh).toMatchObject({ faceCount: 8, triangleCount: 20 });
    expect(mesh.positions).toHaveLength(20 * 9);
  });
});

describe('importObjBytes', () => {
  beforeAll(async () => {
    await initOcct();
  });

  it('round-trips a kernelCAD OBJ export with v//vn faces, objects and materials', () => {
    const vertices = [0, 0, 0, 20, 0, 0, 20, 10, 0, 0, 10, 0, 0, 0, 4, 20, 0, 4, 20, 10, 4, 0, 10, 4];
    const triangles = [
      0, 3, 2, 0, 2, 1, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4,
      1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7,
    ];
    const exported = exportMeshObj([{ name: 'plate', mesh: { vertices, triangles }, color: '#808080' }]);
    const result = importObjBytes(exported.obj);
    expect(result.triangleCount).toBe(12);
    expect(result.backend.volume()).toBeCloseTo(20 * 10 * 4, 9);
    expect(result.backend.boundingBox()).toEqual({ min: [0, 0, 0], max: [20, 10, 4] });
  });

  it('refuses a non-planar quad instead of choosing a diagonal', () => {
    const faces = [...CUBE_FACES];
    expectRefusal(cube(faces).replace('v 1 1 1', 'v 1 1 1.2'), 'parse', /not planar/);
  });

  it('refuses line elements instead of dropping them', () => {
    expectRefusal(cube(CUBE_FACES, 'l 1 7\n'), 'parse', /line 9: 'l'/);
  });

  it('refuses unrecognised statements', () => {
    expectRefusal(cube(CUBE_FACES, 'xyz 1 2 3\n'), 'parse', /unrecognised statement 'xyz'/);
  });

  it('refuses a face that references an undefined vertex', () => {
    expectRefusal(cube([...CUBE_FACES.slice(0, 5), 'f 4 1 5 9']), 'parse', /'9' references a vertex/);
  });

  it('refuses an open mesh', () => {
    expectRefusal(cube(CUBE_FACES.slice(0, 5)), 'not-solid', /open, non-manifold/);
  });

  it('refuses a mesh whose faces all point inward', () => {
    const inverted = CUBE_FACES.map((face) => `f ${face.slice(2).split(' ').reverse().join(' ')}`);
    expectRefusal(cube(inverted), 'not-solid', /point inward/);
  });

  it('refuses a file with no polygon faces', () => {
    expectRefusal(CUBE_VERTICES, 'parse', /no polygon faces/);
  });
});
