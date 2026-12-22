// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { meshStep } from '../../../src/kernel/fea/gmshDriver';
import { detectFeaToolchain, requireFeaToolchainIfDemanded, runBounded } from '../../../src/kernel/fea/toolchain';

// A plain plate with one through bore and one counterbore. The old driver
// returned inverted curved C3D10 elements at this requested mesh size.
const MAKE_GEOMETRY = String.raw`
import gmsh, sys
gmsh.initialize()
try:
    gmsh.option.setNumber('General.Terminal', 0)
    gmsh.model.add('counterbored-plate')
    occ = gmsh.model.occ
    plate = occ.addBox(0, 0, 0, 18, 12, 4)
    hole = occ.addCylinder(5, 6, -1, 0, 0, 6, 1.25)
    recess = occ.addCylinder(13, 6, 2, 0, 0, 3, 2.4)
    bore = occ.addCylinder(13, 6, -1, 0, 0, 6, 1.25)
    occ.cut([(3, plate)], [(3, hole), (3, recess), (3, bore)])
    occ.synchronize()
    gmsh.write(sys.argv[1])
finally:
    gmsh.finalize()
`;

// Rebuild the saved mesh as discrete elements. This checks actual coordinates,
// including midside nodes, independently of the driver's reported quality.
const CHECK_MESH = String.raw`
import gmsh, json, sys
raw = json.load(open(sys.argv[1]))
gmsh.initialize()
try:
    gmsh.option.setNumber('General.Terminal', 0)
    gmsh.model.add('saved-mesh-audit')
    tag = gmsh.model.addDiscreteEntity(3)
    gmsh.model.mesh.addNodes(3, tag, [n[0] for n in raw['nodes']],
                            [v for n in raw['nodes'] for v in n[1:]])
    gmsh.model.mesh.addElementsByType(tag, 11, [e[0] for e in raw['elements']],
                                     [v for e in raw['elements'] for v in e[1:]])
    points, _ = gmsh.model.mesh.getIntegrationPoints(11, 'Gauss4')
    _, det, _ = gmsh.model.mesh.getJacobians(11, points)
    sj = gmsh.model.mesh.getElementQualities([e[0] for e in raw['elements']], 'minSJ')
    print(json.dumps({'samples': len(det), 'minJacobian': float(min(det)),
                      'minScaledJacobian': float(min(sj))}))
finally:
    gmsh.finalize()
`;

it('meshes a counterbored plate without inverted quadratic tetrahedra', async (ctx) => {
  const chain = await detectFeaToolchain();
  if (!chain.ok) {
    requireFeaToolchainIfDemanded(chain);
    ctx.skip(`FEA toolchain unavailable: ${chain.missing.join(', ')}`);
    return;
  }
  const dir = await mkdtemp(join(tmpdir(), 'kernelcad-curved-mesh-'));
  try {
    const geometryPath = join(dir, 'counterbored-plate.step');
    const create = await runBounded(chain.python!, ['-c', MAKE_GEOMETRY, geometryPath], { cwd: dir, timeoutMs: 30_000 });
    expect(create.code, create.out).toBe(0);
    const { mesh, volumeCount } = await meshStep({ python: chain.python!, geometryPath, jobDir: dir, meshSize: 3, timeoutMs: 60_000 });
    expect(volumeCount).toBe(1);
    expect(mesh.elements.length).toBeGreaterThan(0);
    const audit = await runBounded(chain.python!, ['-c', CHECK_MESH, join(dir, 'mesh.json')], { cwd: dir, timeoutMs: 30_000 });
    expect(audit.code, audit.out).toBe(0);
    const quality = JSON.parse(audit.out.trim()) as { samples: number; minJacobian: number; minScaledJacobian: number };
    expect(quality.samples).toBeGreaterThan(mesh.elements.length);
    expect(Number.isFinite(quality.minJacobian)).toBe(true);
    expect(Number.isFinite(quality.minScaledJacobian)).toBe(true);
    expect(quality.minJacobian).toBeGreaterThan(0);
    expect(quality.minScaledJacobian).toBeGreaterThan(0);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}, 120_000);
