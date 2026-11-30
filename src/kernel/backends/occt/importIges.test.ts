// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { initOcct } from './occtBackend';
import { importIgesBytes, IgesImportError } from './importIges';

const fixture = resolve(process.cwd(), 'examples/interoperability/iges-cube/cube-10x10mm.igs');
const bytes = () => new Uint8Array(readFileSync(fixture));

describe('importIgesBytes', () => {
  beforeAll(async () => {
    await initOcct();
  });

  it('translates the IGES cube into twelve validated triangles and a 1000 mm³ solid', async () => {
    const result = await importIgesBytes(bytes());
    expect(result).toMatchObject({
      isSolid: true,
      triangleCount: 12,
      faceCount: 6,
      linearDeflectionMm: 0.05,
      angularDeflectionRad: 0.5,
    });
    expect(result.backend.volume()).toBeCloseTo(1000, 6);
    expect(result.backend.surfaceArea()).toBeCloseTo(600, 6);
    expect(result.backend.boundingBox()).toEqual({ min: [-5, 0, -5], max: [5, 10, 5] });
  });

  it('rejects empty files and invalid tessellation options with stable reasons', async () => {
    await expect(importIgesBytes(new Uint8Array())).rejects.toMatchObject({
      name: 'IgesImportError', reason: 'parse',
    });
    await expect(importIgesBytes(bytes(), { angularDeflectionRad: 0 })).rejects.toBeInstanceOf(IgesImportError);
    await expect(importIgesBytes(bytes(), { angularDeflectionRad: 0 })).rejects.toMatchObject({
      reason: 'invalid-options',
    });
  });

  it('refuses to sew when the triangle limit is smaller than the translated mesh', async () => {
    await expect(importIgesBytes(bytes(), { maxTriangles: 11 })).rejects.toMatchObject({
      name: 'IgesImportError', reason: 'too-many-triangles',
    });
  });
});
