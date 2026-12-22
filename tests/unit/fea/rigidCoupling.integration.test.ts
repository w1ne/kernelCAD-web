// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
//
// Public capture -> native meshing -> rigid MPC -> solver -> reference readout.
// The independent oracle combines tip-force and end-couple beam solutions.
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

describe('native rigid remote load', () => {
  it('solves offset force plus moment, preserves rigid kinematics and reports independent DOFs', async () => {
    const toolchain = await detectFeaToolchain();
    if (!toolchain.ok) {
      requireFeaToolchainIfDemanded(toolchain);
      console.warn(`[skipped] Rigid-coupling integration needs ${toolchain.missing.join(' and ')}.`);
      expect(toolchain.missing.length).toBeGreaterThan(0);
      return;
    }
    await initOcct();
    const run = await runScript({
      code: `
        const beam = box(100,10,10).translate([10,20,30]);
        beam.feaStudy({
          name:'rigid-offset-wrench', material:'mild-steel', fixed:{atX:10},
          loads:[{name:'rigid-tip',faces:{atX:110},force:[0,0,-100],
            pointMm:[125,25,35],momentNmm:[0,750,0],coupling:'rigid'}],
          meshSize:3
        });
        return beam;
      `, fileName: '<rigid-offset-wrench>',
    });
    const engine = new RecomputeEngine(createOcctLowerer(run.session));
    const lowered = await engine.run(run.records, { paramTable: run.paramTable });
    const study = findFeaStudies(run.records)[0];
    const outDir = await mkdtemp(join(tmpdir(), 'kernelcad-rigid-wrench-'));
    try {
      const result = await runFeaStudy(
        lowered.shapes.get(study.shapeId) as OcctBackend, study.metadata,
        study.shapeId, run.records, { outDir, toolchain, paramTable: run.paramTable },
      );
      expect(result.diagnostics.filter(d => d.severity === 'error')).toEqual([]);
      expect(result.ok).toBe(true);
      const summary = result.summary!, raw = result.raw!;
      expect(summary.rigidCouplings).toHaveLength(1);
      const c = summary.rigidCouplings![0];
      expect(c.pointMm).toEqual([125,25,35]);
      expect(c.assumption).toContain('Infinitely rigid');
      expect(summary.equilibriumResidual).toBeLessThan(1e-6);
      expect(raw.fields.nodeIds.every(n => raw.mesh.nodes.has(n))).toBe(true);
      expect(raw.fields.nodeIds).not.toContain(c.referenceNode);
      expect(raw.fields.nodeIds).not.toContain(c.rotationNode);
      const deck = await readFile(result.artifacts.inpPath!, 'utf8');
      const loads = deck.split('*CLOAD\n')[1].split('*NODE FILE')[0].trim().split('\n');
      expect(loads).toEqual([`${c.referenceNode}, 3, -100`, `${c.rotationNode}, 2, 750`]);
      // About the fixed-face centre, r x F + M = [0,12250,0] N mm.
      expect((c.pointMm[0] - 10) * 100 + 750).toBe(12250);
      const values = new Map(raw.fields.nodeIds.map((n,i) => [n,raw.fields.displacement[i]]));
      let maximumResidual = 0, count = 0;
      for (const [n,p] of raw.mesh.nodes) {
        if (Math.abs(p[0]-110) > 1e-6) continue;
        const r = p.map((v,k) => v-c.pointMm[k]), w = c.rotationRad;
        const rotation = [w[1]*r[2]-w[2]*r[1],w[2]*r[0]-w[0]*r[2],w[0]*r[1]-w[1]*r[0]];
        const residual = values.get(n)!.map((v,k) => v-c.referenceDisplacementMm[k]-rotation[k]);
        maximumResidual = Math.max(maximumResidual,Math.hypot(...residual)); count++;
      }
      expect(count).toBe(c.coupledNodeCount);
      expect(maximumResidual).toBeLessThan(2e-6);
      const E=200000, I=10*10**3/12, endMoment=1500+750;
      const tip=100*100**3/(3*E*I)+endMoment*100**2/(2*E*I);
      const rotation=100*100**2/(2*E*I)+endMoment*100/(E*I);
      expect(Math.abs(summary.maxDisplacementMm/tip-1)).toBeLessThan(.08);
      expect(Math.abs(c.rotationRad[1]/rotation-1)).toBeLessThan(.08);
      expect(Math.abs(c.referenceDisplacementMm[2]/(-tip-15*rotation)-1)).toBeLessThan(.08);
    } finally {
      await rm(outDir,{recursive:true,force:true});
    }
  },300000);
});
