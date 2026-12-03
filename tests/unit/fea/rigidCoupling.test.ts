// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import { describe, expect, it } from 'vitest';
import { writeInp } from '../../../src/kernel/fea/inpWriter';
import { parseDat } from '../../../src/kernel/fea/datParser';
import { resolveRigidLoadCouplings, rigidCouplingSummary } from '../../../src/kernel/fea/rigidCoupling';
import type { FeaJobSpec, FeaResolvedLoad } from '../../../src/kernel/fea/types';
import type { OcctBackend } from '../../../src/kernel/backends/occt/occtBackend';
import { solveInProcessFeaStudy } from '../../../src/kernel/fea/inProcess/solveInProcessFea';
import { runScript } from '../../../src/modeling/runtime/runScript';
import { findFeaStudies } from '../../../src/modeling/runtime/fea/findFeaStudies';

function job(): FeaJobSpec {
  return {
    mesh: {
      nodes: new Map([
        [1, [0, 0, 0]], [2, [1, 0, 0]], [3, [0, 1, 0]], [4, [0, 0, 1]],
        [5, [.5, 0, 0]], [6, [.5, .5, 0]], [7, [0, .5, 0]],
        [8, [0, 0, .5]], [9, [0, .5, .5]], [10, [.5, 0, .5]],
      ]),
      elements: [{ id: 1, nodes: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] }],
      surfaces: [], meshSize: 1,
      quality: { minSICN: .7, meanSICN: .8, lowQualityCount: 0, lowQualityThreshold: .1 },
    },
    material: { E: 200000, nu: .29, yield: 250 },
    fixed: { name: 'NFIXED', nodes: [1, 5, 7] },
    loads: [{
      name: 'fixture', set: { name: 'NLOAD0', nodes: [2, 3, 4] },
      pointMm: [2, 3, 4], force: [4, -5, 6], momentNmm: [7, 8, -9], coupling: 'rigid',
    }],
  };
}

function changed(load: Partial<FeaResolvedLoad>): FeaJobSpec {
  const j = job();
  return { ...j, loads: [{ ...j.loads[0], ...load }] };
}

describe('native ideal-rigid remote coupling', () => {
  it('writes force once at the reference and all moments on rotation-node DOFs 1..3', () => {
    const deck = writeInp(job());
    expect(deck).toContain('*RIGID BODY, NSET=NLOAD0, REF NODE=11, ROT NODE=12');
    expect(deck).toContain('11, 2, 3, 4');
    expect(deck).toContain('12, 0, 0, 0');
    const cload = deck.split('*CLOAD\n')[1].split('*NODE FILE')[0].trim().split('\n');
    expect(cload).toEqual(['11, 1, 4', '11, 2, -5', '11, 3, 6', '12, 1, 7', '12, 2, 8', '12, 3, -9']);
    expect(deck).toContain('*NODE FILE, NSET=NALL');
    expect(deck).toContain('*NODE PRINT, NSET=KC_RIGID_REFS\nU');
  });

  it('keeps absent and explicit distributed coupling decks byte-identical', () => {
    const noOptIn = changed({ coupling: undefined });
    expect(writeInp(changed({ coupling: 'distributed' }))).toBe(writeInp(noOptIn));
    expect(writeInp(noOptIn)).not.toContain('*RIGID BODY');
    expect(writeInp(noOptIn)).not.toContain('KC_RIGID_REFS');
  });

  it('rejects a zero wrench and preserves sub-micrometre reference coordinates', () => {
    expect(() => writeInp(changed({ force: [0, 0, 0], momentNmm: [0, 0, 0] }))).toThrow(/zero wrench/);
    const deck = writeInp(changed({ pointMm: [0.000000123456789, 3, 4] }));
    expect(deck).toContain('11, 1.23456789e-7, 3, 4');
  });

  it('rejects an overlapping uniform traction that repeats the same resultant', () => {
    const j = changed({ pointMm: [1/3, 1/3, 1/3], force: [0, 0, -3], momentNmm: [0, 0, 0] });
    j.loads = [...j.loads, { name: 'duplicate-traction', set: { name: 'NLOAD1', nodes: [2, 3, 4] }, force: [0, 0, -3] }];
    expect(() => writeInp(j)).toThrow(/duplicate the same resultant/);
  });

  it('allocates independent node IDs beyond a sparse structural ID range', () => {
    const j = job();
    j.mesh = { ...j.mesh, nodes: new Map([...j.mesh.nodes, [500, [9, 9, 9] as const]]) };
    expect(resolveRigidLoadCouplings(j)[0]).toMatchObject({ referenceNode: 501, rotationNode: 502 });
  });

  it.each([
    ['missing point', { pointMm: undefined }, /finite pointMm/],
    ['nonfinite force', { force: [NaN, 0, 1] }, /finite pointMm/],
    ['nonfinite moment', { momentNmm: [0, Infinity, 0] }, /finite pointMm/],
    ['duplicate nodes', { set: { name: 'NLOAD0', nodes: [2, 3, 3] } }, /unique non-collinear/],
    ['collinear nodes', { set: { name: 'NLOAD0', nodes: [2, 5, 1] } }, /overlaps fixed/],
    ['fixed overlap', { set: { name: 'NLOAD0', nodes: [1, 3, 4] } }, /overlaps fixed/],
    ['nodal force duplication', { nodalForces: [{ node: 2, force: [4, -5, 6] }] }, /cannot also supply/],
  ] as const)('rejects %s', (_name, load, message) => {
    expect(() => writeInp(changed(load as Partial<FeaResolvedLoad>))).toThrow(message);
  });

  it('rejects collinear free nodes with an undefined rotation', () => {
    const j = changed({ set: { name: 'NLOAD0', nodes: [2, 5, 1] } });
    j.fixed = { name: 'NFIXED', nodes: [4] };
    expect(() => writeInp(j)).toThrow(/collinear or coincident/);
  });

  it('rejects conflicting rigid regions even with different loads', () => {
    const j = job();
    j.loads = [...j.loads, { ...j.loads[0], name: 'second', set: { name: 'NLOAD1', nodes: [2, 3, 6] }, force: [1, 2, 3] }];
    expect(() => writeInp(j)).toThrow(/rigid loads.*overlap/);
  });

  it('rejects the same overlapping resultant expressed about a different point', () => {
    const j = job();
    j.loads = [...j.loads, { ...j.loads[0], name: 'duplicate', set: { name: 'NLOAD1', nodes: [2, 3, 4] },
      coupling: 'distributed', pointMm: [3, 3, 4], momentNmm: [7, 14, -4] }];
    expect(() => writeInp(j)).toThrow(/duplicate the same resultant/);
  });

  it('allows a distinct additional physical load on a rigid patch as an additive load', () => {
    const j = job();
    j.loads = [...j.loads, { name: 'pressure', set: { name: 'NLOAD1', nodes: [2, 3, 4] }, force: [0, 0, -3] }];
    const deck = writeInp(j);
    expect(deck.match(/\*RIGID BODY/g)).toHaveLength(1);
    expect(deck).toContain('NLOAD1, 3, -1');
    expect(deck).toContain('11, 3, 6');
  });

  it('parses separate reference translation and rotation without treating rotation as a length', () => {
    const dat = parseDat(`
 total force (fx,fy,fz) for set NFIXED and time 1.0

 -4.000000E+00 5.000000E+00 -6.000000E+00

 displacements (vx,vy,vz) for set KC_RIGID_REFS and time 1.0

 11 1.0D-03 2.0E-03 -3.0E-03
 12 4.0E-04 -5.0E-04 6.0E-04
`);
    expect(dat.totalReactionForce).toEqual([-4, 5, -6]);
    expect(rigidCouplingSummary(job(), dat)[0]).toMatchObject({
      referenceDisplacementMm: [.001, .002, -.003], rotationRad: [.0004, -.0005, .0006],
      referenceNode: 11, rotationNode: 12, coupledNodeCount: 3,
    });
    expect(() => rigidCouplingSummary(job(), { nodeDisplacements: [{ node: 11, displacement: [0, 0, 0] }] }))
      .toThrow(/missing finite reference\/rotation output/);
  });

  it('refuses the voxel branch before accessing shape or silently removing rigidity', () => {
    const r = solveInProcessFeaStudy({} as OcctBackend, {
      name: 'rigid', material: 'mild-steel', fixed: { atX: 0 },
      loads: [{ name: 'case', faces: { atX: 10 }, force: [0, 0, -1], pointMm: [12, 5, 5], coupling: 'rigid' }],
      virtual: true,
    }, 'part', undefined, { targetElements: 10 });
    expect(r.ok).toBe(false);
    expect(r.summary).toBeUndefined();
    expect(r.diagnostics.some(d => d.code === 'fea.solver.unavailable' && d.message.includes('native CalculiX'))).toBe(true);
  });

  it('captures explicit coupling and rejects missing reference or unknown mode', async () => {
    const code = (extras: string) => `
      const b=box(10,10,10);
      b.feaStudy({material:'mild-steel',fixed:{atX:0},
        loads:[{faces:{atX:10},force:[0,0,-10],${extras}}]});
      return b;
    `;
    const run = await runScript({ code: code("pointMm:[12,5,5],coupling:'rigid'"), fileName: '<rigid-capture>' });
    expect(findFeaStudies(run.records)[0].metadata.loads[0].coupling).toBe('rigid');
    await expect(runScript({ code: code("coupling:'rigid'"), fileName: '<bad-rigid>' })).rejects.toThrow(/requires pointMm/);
    await expect(runScript({ code: code("pointMm:[12,5,5],coupling:'maybe'"), fileName: '<bad-mode>' })).rejects.toThrow(/distributed.*rigid/);
  });
});
