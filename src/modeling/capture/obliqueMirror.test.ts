// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { getOcctRuntime, initOcct, type OcctBackend } from '../../kernel/backends/occt/occtBackend';
import { isValidShape } from '../../kernel/backends/occt/booleanRecovery';
import { runScript } from '../runtime/runScript';

const OBLIQUE_MIRROR_FIXTURE = new URL(
  '../../../examples/cookbook-parity/oblique-plane-mirror.kcad.ts',
  import.meta.url,
);

describe('mirror across an oblique plane', () => {
  beforeAll(async () => { await initOcct(); }, 60_000);

  it('joins a real half-profile into one valid solid with the expected volume and bounds', async () => {
    const { returnValue } = await runScript({
      code: readFileSync(OBLIQUE_MIRROR_FIXTURE, 'utf8'),
      fileName: 'oblique-plane-mirror.kcad.ts',
    });
    const result = await (returnValue as { lower(): Promise<OcctBackend> }).lower();
    const shape = result.getReplicadShape();

    expect(isValidShape(getOcctRuntime(), shape.wrapped)).toBe(true);
    expect(result.solidComponents()).toHaveLength(1);
    expect(result.volume()).toBeCloseTo(4736, 6);
    const bounds = result.boundingBox();
    expect(bounds.min[0]).toBeCloseTo(-7, 8);
    expect(bounds.min[1]).toBeCloseTo(-20, 8);
    expect(bounds.min[2]).toBeCloseTo(0, 8);
    expect(bounds.max[0]).toBeCloseTo(21, 8);
    expect(bounds.max[1]).toBeCloseTo(8, 8);
    expect(bounds.max[2]).toBeCloseTo(8, 8);
  });

  it('preserves offset-cardinal mirror behavior and rejects a zero normal', async () => {
    const cardinal = await runScript({
      code: "return box(2, 4, 6).mirror({ plane: 'yz', offset: 2 });",
      fileName: 'cardinal-mirror.kcad.ts',
    });
    const cardinalResult = await (cardinal.returnValue as { lower(): Promise<OcctBackend> }).lower();
    expect(cardinalResult.volume()).toBeCloseTo(96, 6);
    expect(cardinalResult.boundingBox().min[0]).toBeCloseTo(0, 8);
    expect(cardinalResult.boundingBox().max[0]).toBeCloseTo(4, 8);

    await expect(runScript({
      code: 'return box(1, 1, 1).mirror({ origin: [0, 0, 0], normal: [0, 0, 0] });',
      fileName: 'invalid-oblique-mirror.kcad.ts',
    })).rejects.toMatchObject({
      code: 'feature.invalid-args',
      message: expect.stringContaining('non-zero Vec3'),
    });
  });
});
