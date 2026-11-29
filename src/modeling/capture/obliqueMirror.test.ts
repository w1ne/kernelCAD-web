// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { getOcctRuntime, initOcct, type OcctBackend } from '../../kernel/backends/occt/occtBackend';
import { isValidShape } from '../../kernel/backends/occt/booleanRecovery';
import { runScript } from '../runtime/runScript';

const OBLIQUE_MIRROR_FIXTURE = new URL(
  '../../../tests/fixtures/geometry/oblique-mirror-half.kcad.ts',
  import.meta.url,
);

describe('mirror across an oblique plane', () => {
  beforeAll(async () => { await initOcct(); }, 60_000);

  it('joins a real half-profile into one valid solid with the expected volume and bounds', async () => {
    const { returnValue } = await runScript({
      code: readFileSync(OBLIQUE_MIRROR_FIXTURE, 'utf8'),
      fileName: 'oblique-mirror-half.kcad.ts',
    });
    const result = await (returnValue as { lower(): Promise<OcctBackend> }).lower();
    const shape = result.getReplicadShape();

    expect(isValidShape(getOcctRuntime(), shape.wrapped)).toBe(true);
    expect(result.solidComponents()).toHaveLength(1);
    expect(result.volume()).toBeCloseTo(4096, 6);
    expect(result.boundingBox()).toEqual({ min: [-8, -20, 0], max: [20, 8, 8] });
  });
});
