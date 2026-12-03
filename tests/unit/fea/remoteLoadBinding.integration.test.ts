// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
//
// The public study path must preserve a zero requested moment about an offset
// remote point. A correct helper alone is insufficient if face binding skips it.
import { describe, expect, it } from 'vitest';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { initOcct, OcctBackend } from '../../../src/kernel/backends/occt/occtBackend';
import { RecomputeEngine } from '../../../src/modeling/compute/recomputeEngine';
import { createOcctLowerer } from '../../../src/modeling/backends/occt/occtLowerer';
import { runScript } from '../../../src/modeling/runtime/runScript';
import { findFeaStudies } from '../../../src/modeling/runtime/fea/findFeaStudies';
import { runFeaStudy } from '../../../src/kernel/fea/runFea';
import { detectFeaToolchain, requireFeaToolchainIfDemanded } from '../../../src/kernel/fea/toolchain';

function deckWrench(deck: string, point: readonly number[]) {
  const nodes = new Map<number, number[]>();
  const force = [0, 0, 0], moment = [0, 0, 0];
  let mode = '';
  for (const line of deck.split('\n')) {
    if (line.startsWith('*')) {
      mode = line.startsWith('*NODE,') ? 'node' : line === '*CLOAD' ? 'load' : '';
      continue;
    }
    const a = line.split(',').map(Number);
    if (mode === 'node') nodes.set(a[0], a.slice(1));
    if (mode !== 'load') continue;
    const p = nodes.get(a[0]);
    expect(p, 'remote loads must be explicit nodal forces').toBeDefined();
    const f = [0, 0, 0]; f[a[1] - 1] = a[2];
    const r = p!.map((x, k) => x - point[k]);
    for (let k = 0; k < 3; k++) force[k] += f[k];
    moment[0] += r[1] * f[2] - r[2] * f[1];
    moment[1] += r[2] * f[0] - r[0] * f[2];
    moment[2] += r[0] * f[1] - r[1] * f[0];
  }
  return { force, moment };
}

describe('native remote load face binding', () => {
  it('preserves zero moment at a nonorigin point offset from the loaded face', async () => {
    const toolchain = await detectFeaToolchain();
    if (!toolchain.ok) {
      requireFeaToolchainIfDemanded(toolchain);
      console.warn(`[skipped] Remote-wrench integration needs ${toolchain.missing.join(' and ')}.`);
      expect(toolchain.missing.length).toBeGreaterThan(0);
      return;
    }
    await initOcct();
    const run = await runScript({
      code: `
        const beam = box(100, 10, 10).translate([10, 20, 30]);
        beam.feaStudy({
          name: 'offset-zero-moment', material: 'mild-steel',
          fixed: { atX: 10 },
          loads: [{ faces: { atX: 110 }, force: [0, 0, -100],
            pointMm: [125, 25, 35], momentNmm: [0, 0, 0] }],
          meshSize: 3
        });
        return beam;
      `,
      fileName: '<offset-zero-moment>',
    });
    const engine = new RecomputeEngine(createOcctLowerer(run.session));
    const lowered = await engine.run(run.records, { paramTable: run.paramTable });
    const study = findFeaStudies(run.records)[0];
    const outDir = await mkdtemp(join(tmpdir(), 'kernelcad-offset-wrench-'));
    try {
      const result = await runFeaStudy(
        lowered.shapes.get(study.shapeId) as OcctBackend, study.metadata,
        study.shapeId, run.records, { outDir, toolchain, paramTable: run.paramTable },
      );
      expect(result.ok).toBe(true);
      expect(result.summary!.equilibriumResidual).toBeLessThan(1e-6);
      const w = deckWrench(await readFile(result.artifacts.inpPath!, 'utf8'), [125, 25, 35]);
      expect(Math.hypot(w.force[0], w.force[1], w.force[2] + 100)).toBeLessThan(1e-6);
      expect(Math.hypot(...w.moment)).toBeLessThan(1e-4);
      // Euler-Bernoulli: tip force plus the 15 mm offset's additional end couple.
      const E = 200_000, I = 10 * 10 ** 3 / 12;
      const displacement = 100 * 100 ** 3 / (3 * E * I) + 1500 * 100 ** 2 / (2 * E * I);
      expect(Math.abs(result.summary!.maxDisplacementMm / displacement - 1)).toBeLessThan(0.08);
    } finally {
      await rm(outDir, { recursive: true, force: true });
    }
  }, 300_000);
});
