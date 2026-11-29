// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
//
// Public export regression for native OCCT BREP. The real geometry fixture is
// a two-hole motor-mount plate; the round trip must retain its exact solid,
// topology and analytic measures rather than only writing a non-empty file.

import { beforeAll, describe, expect, it } from 'vitest';
import { runAndExport, EXPORT_FORMATS, type ExportFormat } from '../../../src/agent/script-runtime/export';
import { isTopologicallyValid } from '../../../src/kernel/backends/occt/edgeFeatureValidity';
import { initOcct } from '../../../src/kernel/backends/occt/occtBackend';
import { importBrepBytes } from '../../../src/kernel/backends/occt/importBrep';
import type { OcctBackend } from '../../../src/kernel/backends/occt/occtBackend';

const MOTOR_MOUNT_PLATE = `
const blank = box(50, 40, 8);
const leftHole = cylinder(10, 1.7).translate(10, 20, -1);
const rightHole = cylinder(10, 1.7).translate(40, 20, -1);
return blank.subtract(leftHole, rightHole);
`;

function faceCount(shape: OcctBackend): number {
  let count = 0;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  for (const _face of (shape as any).shape.faces) count++;
  return count;
}

describe('native BREP export', () => {
  beforeAll(async () => { await initOcct(); }, 60_000);

  it('exports and re-imports a machined plate as a valid exact B-rep', async () => {
    expect(EXPORT_FORMATS).toContain('brep');

    const result = await runAndExport({
      code: MOTOR_MOUNT_PLATE,
      fileName: 'motor-mount-plate.kcad.ts',
      format: 'brep' as ExportFormat,
    });
    expect(result.diagnostics.filter((diagnostic) => diagnostic.severity === 'error')).toEqual([]);
    expect(result.bytes.length).toBeGreaterThan(0);
    expect(new TextDecoder().decode(result.bytes.slice(0, 32))).toContain('CASCADE Topology V');

    const imported = importBrepBytes(result.bytes);
    const wrapped = imported.getReplicadShape().wrapped;
    expect(isTopologicallyValid(wrapped)).toBe(true);
    expect(imported.volume()).toBeCloseTo(50 * 40 * 8 - 2 * Math.PI * 1.7 ** 2 * 8, 6);
    expect(imported.surfaceArea()).toBeCloseTo(2 * (50 * 40) + 2 * (50 * 8) + 2 * (40 * 8) - 4 * Math.PI * 1.7 ** 2 + 4 * Math.PI * 1.7 * 8, 6);
    expect(faceCount(imported)).toBe(8);
    expect(imported.boundingBox().min).toEqual([0, 0, 0]);
    expect(imported.boundingBox().max).toEqual([50, 40, 8]);
  }, 120_000);
});
