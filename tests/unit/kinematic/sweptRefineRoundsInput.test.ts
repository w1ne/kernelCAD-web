// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors

import { describe, expect, it } from 'vitest';
import { CaptureSession } from '../../../src/modeling/capture/captureSession';
import { createModelingApi } from '../../../src/modeling/api';
import { checkSweptCollision } from '../../../src/kinematic/checkSweptCollision';

function emptyAssembly() {
  return createModelingApi({ session: new CaptureSession() }).assembly('empty');
}

describe('swept collision refinement count', () => {
  it.each([NaN, Infinity, -Infinity, -1, 1.5, 65, null, '6'])(
    'rejects invalid refinement count %s before sampling', async (refineRounds) => {
      await expect(checkSweptCollision(emptyAssembly(), { refineRounds: refineRounds as number }))
        .rejects.toMatchObject({
          code: 'feature.invalid-args',
          message: expect.stringContaining('opts.refineRounds'),
        });
    },
  );

  it.each([0, 6, 64])('accepts refinement count %s', async (refineRounds) => {
    await expect(checkSweptCollision(emptyAssembly(), { refineRounds }))
      .resolves.toMatchObject({ ok: true, posesSampled: 0 });
  });
});
