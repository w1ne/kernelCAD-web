// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
//
// Explicit ideal-rigid remote-load coupling for the native CalculiX path.
// This changes patch stiffness; the default distributed wrench does not.
import type { FeaDatResult, FeaJobSpec, FeaResolvedLoad, FeaRigidCouplingSummary } from './types';

type Vec3 = readonly [number, number, number];
type CouplingJob = Pick<FeaJobSpec, 'mesh' | 'fixed' | 'loads'>;

export interface FeaRigidLoadCoupling {
  loadIndex: number;
  referenceNode: number;
  rotationNode: number;
  pointMm: Vec3;
}

const finiteVec = (v: unknown): v is Vec3 =>
  Array.isArray(v) && v.length === 3 && v.every(x => typeof x === 'number' && Number.isFinite(x));
const cross = (a: Vec3, b: Vec3): [number, number, number] =>
  [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const sub = (a: Vec3, b: Vec3): [number, number, number] => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const near = (a: readonly number[], b: readonly number[]): boolean =>
  a.every((v, i) => Math.abs(v - b[i]) <= 1e-9 * (1 + Math.max(Math.abs(v), Math.abs(b[i]))));

function nodePosition(job: CouplingJob, id: number): Vec3 {
  const p = job.mesh.nodes.get(id);
  if (!Number.isSafeInteger(id) || id <= 0 || !finiteVec(p)) {
    throw new Error(`writeInp: rigid coupling references invalid node ${id}.`);
  }
  return p;
}

function checkRigidSet(job: CouplingJob, load: FeaResolvedLoad): void {
  if (!finiteVec(load.pointMm) || !finiteVec(load.force) || (load.momentNmm !== undefined && !finiteVec(load.momentNmm))) {
    throw new Error(`writeInp: rigid load '${load.name}' needs finite pointMm, force and momentNmm.`);
  }
  if (Math.hypot(...load.force) + Math.hypot(...(load.momentNmm ?? [0, 0, 0])) === 0) {
    throw new Error(`writeInp: rigid load '${load.name}' is an unloaded zero wrench.`);
  }
  if (load.nodalForces !== undefined) {
    throw new Error(`writeInp: rigid load '${load.name}' cannot also supply distributed nodalForces.`);
  }
  const ids = load.set.nodes;
  if (ids.length < 3 || new Set(ids).size !== ids.length) {
    throw new Error(`writeInp: rigid load '${load.name}' needs at least three unique non-collinear nodes.`);
  }
  const held = new Set(job.fixed.nodes);
  if (ids.some(n => held.has(n))) {
    throw new Error(`writeInp: rigid load '${load.name}' overlaps fixed nodes; its independent DOFs would conflict with the clamp.`);
  }
  const p = ids.map(n => nodePosition(job, n));
  const offsets = p.map(v => sub(v, p[0]));
  const far = offsets.reduce((a, b) => Math.hypot(...a) > Math.hypot(...b) ? a : b);
  const scale2 = Math.hypot(...far) ** 2;
  const area = offsets.reduce((m, v) => Math.max(m, Math.hypot(...cross(far, v))), 0);
  if (!(area > 1e-10 * scale2)) {
    throw new Error(`writeInp: rigid load '${load.name}' has collinear or coincident nodes; rotation is not defined.`);
  }
}

/** Centroid of a uniform traction (quadratic midsides and linear fallback have
 * the same resultant). Used only to identify duplicate overlapping wrenches. */
function tractionPoint(job: CouplingJob, load: FeaResolvedLoad): Vec3 {
  let area = 0;
  const weighted = [0, 0, 0];
  for (const tri of load.tris ?? []) {
    const [a, b, c] = tri.map(n => nodePosition(job, n));
    const w = Math.hypot(...cross(sub(b, a), sub(c, a))) / 2;
    area += w;
    for (let k = 0; k < 3; k++) weighted[k] += w * (a[k] + b[k] + c[k]) / 3;
  }
  if (area > 0) return weighted.map(v => v / area) as [number, number, number];
  const points = load.set.nodes.map(n => nodePosition(job, n));
  return [0, 1, 2].map(k => points.reduce((s, p) => s + p[k], 0) / points.length) as [number, number, number];
}

/** Resultant about the global origin, including the force-offset moment. */
function appliedWrench(job: CouplingJob, load: FeaResolvedLoad): { force: Vec3; moment: Vec3 } {
  if (load.nodalForces !== undefined) {
    const force = [0, 0, 0], moment = [0, 0, 0];
    for (const f of load.nodalForces) {
      const m = cross(nodePosition(job, f.node), f.force);
      for (let k = 0; k < 3; k++) { force[k] += f.force[k]; moment[k] += m[k]; }
    }
    return { force: force as [number, number, number], moment: moment as [number, number, number] };
  }
  const point = load.pointMm ?? tractionPoint(job, load);
  const offset = cross(point, load.force), m = load.momentNmm ?? [0, 0, 0];
  return { force: load.force, moment: [offset[0] + m[0], offset[1] + m[1], offset[2] + m[2]] };
}

function checkOverlaps(job: CouplingJob, index: number): void {
  const load = job.loads[index], ids = new Set(load.set.nodes);
  for (const [i, other] of job.loads.entries()) {
    if (i === index || !other.set.nodes.some(n => ids.has(n))) continue;
    if (other.coupling === 'rigid') {
      throw new Error(`writeInp: rigid loads '${load.name}' and '${other.name}' overlap; combine their wrenches in one rigid region.`);
    }
    const a = appliedWrench(job, load), b = appliedWrench(job, other);
    if (near(a.force, b.force) && near(a.moment, b.moment)) {
      throw new Error(`writeInp: overlapping loads '${load.name}' and '${other.name}' duplicate the same resultant; combine an intentional repeated load explicitly.`);
    }
  }
}

/** Deterministic IDs outside the structural mesh. No changes without opt-in. */
export function resolveRigidLoadCouplings(job: CouplingJob): FeaRigidLoadCoupling[] {
  for (const load of job.loads) {
    if (load.coupling !== undefined && load.coupling !== 'distributed' && load.coupling !== 'rigid') {
      throw new Error(`writeInp: unknown coupling for load '${load.name}'.`);
    }
  }
  if (!job.loads.some(l => l.coupling === 'rigid')) return [];
  const names = [job.fixed.name, ...job.loads.map(l => l.set.name)];
  if (new Set(names.map(n => n.toUpperCase())).size !== names.length ||
      names.some(n => !/^[A-Za-z][A-Za-z0-9_]{0,60}$/.test(n) || ['NALL', 'KC_RIGID_REFS'].includes(n.toUpperCase()))) {
    throw new Error('writeInp: rigid coupling needs unique valid node-set names distinct from NALL and KC_RIGID_REFS.');
  }
  let last = 0;
  for (const id of job.mesh.nodes.keys()) {
    nodePosition(job, id);
    last = Math.max(last, id);
  }
  const out: FeaRigidLoadCoupling[] = [];
  for (const [loadIndex, load] of job.loads.entries()) {
    if (load.coupling !== 'rigid') continue;
    checkRigidSet(job, load);
    checkOverlaps(job, loadIndex);
    if (!Number.isSafeInteger(last + 2)) throw new Error('writeInp: no safe node IDs remain for rigid coupling.');
    out.push({ loadIndex, referenceNode: ++last, rotationNode: ++last, pointMm: load.pointMm! });
  }
  return out;
}

/** Reference translation and rotation are separate CalculiX node-U records.
 * Missing readout is a failed native result, not an assumed zero response. */
export function rigidCouplingSummary(job: CouplingJob, dat: FeaDatResult): FeaRigidCouplingSummary[] {
  const values = new Map((dat.nodeDisplacements ?? []).map(v => [v.node, v.displacement]));
  return resolveRigidLoadCouplings(job).map(c => {
    const referenceDisplacementMm = values.get(c.referenceNode), rotationRad = values.get(c.rotationNode);
    if (!finiteVec(referenceDisplacementMm) || !finiteVec(rotationRad)) {
      throw new Error(`Rigid load '${job.loads[c.loadIndex].name}' is missing finite reference/rotation output.`);
    }
    return {
      load: job.loads[c.loadIndex].name, pointMm: c.pointMm,
      coupledNodeCount: job.loads[c.loadIndex].set.nodes.length,
      referenceNode: c.referenceNode, rotationNode: c.rotationNode,
      referenceDisplacementMm, rotationRad,
      assumption: 'Infinitely rigid selected faces with perfect load transfer; not a calibrated interface.',
    };
  });
}
