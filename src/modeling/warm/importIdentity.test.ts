// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import { describe, expect, it } from 'vitest';
import { __setHostFsForTest, type HostFs } from '../../shared/runtime/hostFs';
import { importIdentity } from './importIdentity';

describe('warm import identity', () => {
  it.each([
    ['lib.from3MF', "return await lib.from3MF('mesh.3mf');"],
    ['lib.fromOBJ', "return await lib.fromOBJ('mesh.obj');"],
    ['lib.fromPLY', "return await lib.fromPLY('mesh.ply');"],
    ['lib.fromIGES', "return await lib.fromIGES('part.iges');"],
  ])('includes bytes read by %s', async (_name, code) => {
    let content = 1;
    const hostFs: HostFs = {
      fileExists: () => true,
      imageDimensions: () => ({ width: 0, height: 0 }),
      resolveScriptRelative: (_scriptDir, path) => `/workspace/${path}`,
      readFileBytes: () => new Uint8Array([content]),
    };
    const previous = __setHostFsForTest(hostFs);
    try {
      const before = await importIdentity(code, '/workspace');
      content = 2;
      const after = await importIdentity(code, '/workspace');
      expect(before).not.toBe(after);
    } finally {
      __setHostFsForTest(previous);
    }
  });
});
