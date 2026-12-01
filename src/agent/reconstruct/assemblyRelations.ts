// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
// src/agent/reconstruct/assemblyRelations.ts
//
// Measured relationships between the parts of a multi-object mesh, for the
// assembly mode of `mesh_to_features`. Every relationship here is read from
// the source triangles of the two parts — the cylinder and plane regions the
// segmenter fits — and is reported, never promoted to a mate: the mesh does
// not say which fits are designed and which are coincidence.
//
//  - coaxial: two cylinder regions (a bore or a round body) whose axes are
//    parallel within 0.5 deg and offset by less than max(0.05 mm, 1e-4 x the
//    assembly diagonal). A round body reports the radial clearance (negative
//    = interference fit) only against the hole it sits in: the coaxial,
//    axially overlapping hole of another part nearest its radius, among the
//    holes no more than max(tol, 10 % of the round radius) smaller than it.
//    A shaft in a bushing in a housing then pairs shaft/bushing bore and
//    bushing/housing bore, never the shaft with the housing bore or the
//    bushing bore with the housing outside.
//  - planar-contact: two opposite-facing plane regions at a gap within the
//    contact tolerance whose footprints overlap.
//
// The minimum distance and overlap volume between the evaluated solids need
// the kernel; the MCP layer adds them as `clearance` relationships.

import { cleanMesh } from './meshClean';
import { segmentMesh, type CylinderRegion, type PlaneRegion } from './segment';
import type { IndexedMesh } from './meshClean';
import type { TriangleSoup } from './meshIO';

type V3 = [number, number, number];

export interface PartCylinder {
  axis: V3;
  /** Point on the axis at t = 0 (t = dot(p, axis)). */
  origin: V3;
  radius: number;
  tMin: number;
  tMax: number;
  /** A hole wall (normals towards the axis) rather than a round body. */
  concave: boolean;
}

export interface PartPlane {
  normal: V3;
  offset: number;
  area: number;
  /** World points of the region, for the footprint overlap. */
  points: V3[];
}

export interface PartGeometry {
  name: string;
  cylinders: PartCylinder[];
  planes: PartPlane[];
  bbox: { min: V3; max: V3 };
}

export interface CoaxialRelationship {
  kind: 'coaxial';
  a: string;
  b: string;
  /** Diameters of the two cylinder regions (mm), in a / b order. */
  diameterAMm: number;
  diameterBMm: number;
  /** `hole` for a bore wall, `round` for a round body. */
  surfaceA: 'hole' | 'round';
  surfaceB: 'hole' | 'round';
  /** Angle between the axes, degrees. */
  axisAngleDeg: number;
  /** Distance between the axes, mm. */
  axisOffsetMm: number;
  /** Length along the axis where both cylinders exist (mm); 0 when they only line up. */
  axialOverlapMm: number;
  /** Hole radius minus round-body radius (mm), only on the hole the round body sits in (see the file header); negative = interference fit. */
  radialClearanceMm?: number;
  axis: V3;
  /** A point on the shared axis. */
  point: V3;
}

export interface PlanarContactRelationship {
  kind: 'planar-contact';
  a: string;
  b: string;
  /** Outward normal of a's face; b's face faces the other way. */
  normalA: V3;
  /** Signed gap along normalA from a's face to b's face, mm (negative = overlap). */
  gapMm: number;
  /** Overlap of the two faces' bounding rectangles in the plane, mm². */
  footprintOverlapMm2: number;
}

export interface ClearanceRelationship {
  kind: 'clearance';
  a: string;
  b: string;
  /** Exact minimum distance between the evaluated solids, mm (0 when they touch or overlap). */
  minDistanceMm?: number;
  interference: boolean;
  /** Common volume of the two solids, mm³, when they interfere. */
  overlapVolumeMm3?: number;
  /** Why the distance or overlap could not be measured. */
  unmeasured?: string;
}

export type AssemblyRelationship = CoaxialRelationship | PlanarContactRelationship | ClearanceRelationship;

const PARALLEL_DEG = 0.5;
/** A cylinder region must wrap at least half way round to count as a bore or a round body (not a corner round). */
const MIN_COVERAGE_RAD = Math.PI;

/** Segment a part's source triangles into the cylinder and plane regions relationships are read from. */
export function partGeometry(name: string, soup: TriangleSoup): PartGeometry {
  const { mesh } = cleanMesh(soup);
  const seg = segmentMesh(mesh);
  return {
    name,
    cylinders: seg.cylinders.filter((c) => c.coverageRad >= MIN_COVERAGE_RAD).map(toCylinder),
    planes: seg.planes.map((p) => toPlane(p, mesh)),
    bbox: { min: [...mesh.bbox.min] as V3, max: [...mesh.bbox.max] as V3 },
  };
}

function toCylinder(c: CylinderRegion): PartCylinder {
  return { axis: [...c.axis] as V3, origin: [...c.origin] as V3, radius: c.radius, tMin: c.tMin, tMax: c.tMax, concave: c.concave };
}

function toPlane(p: PlaneRegion, mesh: IndexedMesh): PartPlane {
  const seen = new Set<number>();
  const points: V3[] = [];
  for (const t of p.tris) {
    for (let k = 0; k < 3; k++) {
      const v = mesh.triangles[t * 3 + k];
      if (seen.has(v)) continue;
      seen.add(v);
      points.push([mesh.positions[v * 3], mesh.positions[v * 3 + 1], mesh.positions[v * 3 + 2]]);
    }
  }
  return { normal: [...p.normal] as V3, offset: p.offset, area: p.area, points };
}

/** One turned step of a rebuilt revolve body: measured radius and axial height, from the base up. */
export interface TurnedStep {
  radius: number;
  height: number;
}

/**
 * Round-body cylinders of a part the pipeline rebuilt as a revolve. A slender
 * faceted pin can carry no cylinder region (each long facet reads as a
 * plane), yet its revolve is measured; its steps sit on `axis` (the
 * extrusion axis, base at the lowest vertex along it) and the axis passes
 * through the surface-area centroid, which a closed body of revolution keeps
 * on its axis. Steps that the segmenter already found are not repeated.
 */
export function addTurnedSteps(geometry: PartGeometry, soup: TriangleSoup, axis: V3, steps: TurnedStep[]): void {
  const p = soup.positions;
  let area = 0;
  const c: V3 = [0, 0, 0];
  let tMin = Infinity;
  for (let t = 0; t < p.length; t += 9) {
    const e1: V3 = [p[t + 3] - p[t], p[t + 4] - p[t + 1], p[t + 5] - p[t + 2]];
    const e2: V3 = [p[t + 6] - p[t], p[t + 7] - p[t + 1], p[t + 8] - p[t + 2]];
    const a = len([e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]) / 2;
    area += a;
    for (let k = 0; k < 3; k++) c[k] += (a * (p[t + k] + p[t + 3 + k] + p[t + 6 + k])) / 3;
    for (let v = 0; v < 9; v += 3) tMin = Math.min(tMin, p[t + v] * axis[0] + p[t + v + 1] * axis[1] + p[t + v + 2] * axis[2]);
  }
  if (!(area > 0)) return;
  const centroid: V3 = [c[0] / area, c[1] / area, c[2] / area];
  const along = dot(centroid, axis);
  const origin: V3 = [centroid[0] - along * axis[0], centroid[1] - along * axis[1], centroid[2] - along * axis[2]];
  let t0 = tMin;
  for (const step of steps) {
    const cyl: PartCylinder = { axis: [...axis] as V3, origin, radius: step.radius, tMin: t0, tMax: t0 + step.height, concave: false };
    t0 += step.height;
    const known = geometry.cylinders.some(
      (k) => !k.concave && Math.abs(k.radius - cyl.radius) <= 0.01 * cyl.radius + 1e-3 && Math.abs(Math.abs(dot(k.axis, axis)) - 1) < 1e-4,
    );
    if (!known) geometry.cylinders.push(cyl);
  }
}

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const r6 = (v: number) => Math.round(v * 1e6) / 1e6;

/** Distance tolerance for "on the same axis" and "in contact": max(0.05 mm, 1e-4 x the assembly diagonal). */
export function relationToleranceMm(parts: PartGeometry[]): number {
  const min: V3 = [Infinity, Infinity, Infinity];
  const max: V3 = [-Infinity, -Infinity, -Infinity];
  for (const p of parts) {
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k], p.bbox.min[k]);
      max[k] = Math.max(max[k], p.bbox.max[k]);
    }
  }
  return Math.max(0.05, 1e-4 * len(sub(max, min)));
}

function coaxialPair(a: PartGeometry, ca: PartCylinder, b: PartGeometry, cb: PartCylinder, tol: number): CoaxialRelationship | undefined {
  const cos = Math.abs(dot(ca.axis, cb.axis));
  const angle = (Math.acos(Math.min(1, cos)) * 180) / Math.PI;
  if (angle > PARALLEL_DEG) return undefined;
  // Distance of b's axis point from a's axis line.
  const d = sub(cb.origin, ca.origin);
  const along = dot(d, ca.axis);
  const offset = len(sub(d, [ca.axis[0] * along, ca.axis[1] * along, ca.axis[2] * along]));
  if (offset > tol) return undefined;
  // Axial ranges on a's axis parameter.
  const sign = dot(ca.axis, cb.axis) >= 0 ? 1 : -1;
  const bShift = dot(cb.origin, ca.axis) - sign * dot(cb.origin, cb.axis);
  const b0 = bShift + sign * cb.tMin;
  const b1 = bShift + sign * cb.tMax;
  const overlap = Math.max(0, Math.min(ca.tMax, Math.max(b0, b1)) - Math.max(ca.tMin, Math.min(b0, b1)));
  const rel: CoaxialRelationship = {
    kind: 'coaxial',
    a: a.name,
    b: b.name,
    diameterAMm: r6(2 * ca.radius),
    diameterBMm: r6(2 * cb.radius),
    surfaceA: ca.concave ? 'hole' : 'round',
    surfaceB: cb.concave ? 'hole' : 'round',
    axisAngleDeg: r6(angle),
    axisOffsetMm: r6(offset),
    axialOverlapMm: r6(overlap),
    axis: ca.axis.map(r6) as V3,
    point: ca.origin.map(r6) as V3,
  };
  return rel;
}

/** Whether a cylinder lies on the line through `point` along `axis` (unit), within `tol` mm. */
export function cylinderOnAxis(c: PartCylinder, axis: V3, point: V3, tol: number): boolean {
  const angle = (Math.acos(Math.min(1, Math.abs(dot(c.axis, axis)))) * 180) / Math.PI;
  if (angle > PARALLEL_DEG) return false;
  const d = sub(c.origin, point);
  const along = dot(d, axis);
  return len(sub(d, [axis[0] * along, axis[1] * along, axis[2] * along])) <= tol;
}

/** Interference a round body may have with the hole it sits in: beyond it the hole is a different, smaller bore. */
function interferenceLimit(round: PartCylinder, tol: number): number {
  return Math.max(tol, 0.1 * round.radius);
}

/**
 * Radial clearance on the coaxial pairs where a round body sits in a hole.
 * For each round cylinder, of the axially overlapping holes it fits in, the
 * nearest in radius wins; holes of the same size in other parts (a pin
 * through a clevis and a link) tie and all keep it.
 */
function assignClearances(found: Array<{ rel: CoaxialRelationship; ca: PartCylinder; cb: PartCylinder }>, tol: number): void {
  const byRound = new Map<PartCylinder, Array<{ rel: CoaxialRelationship; clearance: number }>>();
  for (const { rel, ca, cb } of found) {
    // A clearance only means something where the hole and the round body share axial length.
    if (ca.concave === cb.concave || rel.axialOverlapMm <= 0) continue;
    const hole = ca.concave ? ca : cb;
    const round = ca.concave ? cb : ca;
    const clearance = hole.radius - round.radius;
    if (clearance < -interferenceLimit(round, tol)) continue;
    const list = byRound.get(round) ?? [];
    list.push({ rel, clearance });
    byRound.set(round, list);
  }
  for (const list of byRound.values()) {
    const nearest = Math.min(...list.map((c) => Math.abs(c.clearance)));
    for (const c of list) {
      if (Math.abs(c.clearance) <= nearest + 1e-3) c.rel.radialClearanceMm = r6(c.clearance);
    }
  }
}

/** In-plane basis for a unit normal. */
function basis(n: V3): [V3, V3] {
  const helper: V3 = Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  const u: V3 = [n[1] * helper[2] - n[2] * helper[1], n[2] * helper[0] - n[0] * helper[2], n[0] * helper[1] - n[1] * helper[0]];
  const ul = len(u);
  const uu: V3 = [u[0] / ul, u[1] / ul, u[2] / ul];
  const v: V3 = [n[1] * uu[2] - n[2] * uu[1], n[2] * uu[0] - n[0] * uu[2], n[0] * uu[1] - n[1] * uu[0]];
  return [uu, v];
}

function footprintOverlap(pa: PartPlane, pb: PartPlane): number {
  const [u, v] = basis(pa.normal);
  const rect = (pts: V3[]) => {
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const p of pts) {
      const pu = dot(p, u), pv = dot(p, v);
      u0 = Math.min(u0, pu); u1 = Math.max(u1, pu);
      v0 = Math.min(v0, pv); v1 = Math.max(v1, pv);
    }
    return { u0, u1, v0, v1 };
  };
  const ra = rect(pa.points);
  const rb = rect(pb.points);
  const du = Math.min(ra.u1, rb.u1) - Math.max(ra.u0, rb.u0);
  const dv = Math.min(ra.v1, rb.v1) - Math.max(ra.v0, rb.v0);
  return du > 0 && dv > 0 ? du * dv : 0;
}

function planarContacts(a: PartGeometry, b: PartGeometry, tol: number): PlanarContactRelationship[] {
  const out: PlanarContactRelationship[] = [];
  const antiparallel = -Math.cos((PARALLEL_DEG * Math.PI) / 180);
  for (const pa of a.planes) {
    for (const pb of b.planes) {
      if (dot(pa.normal, pb.normal) > antiparallel) continue;
      // a's face: n·p = oa; b's face: (-n)·p = ob, i.e. n·p = -ob.
      const gap = -pb.offset - pa.offset;
      if (Math.abs(gap) > tol) continue;
      const overlap = footprintOverlap(pa, pb);
      if (overlap <= 0) continue;
      out.push({ kind: 'planar-contact', a: a.name, b: b.name, normalA: pa.normal.map(r6) as V3, gapMm: r6(gap), footprintOverlapMm2: r6(overlap) });
    }
  }
  return out;
}

/**
 * Coaxial and planar-contact relationships between every pair of parts.
 * Duplicate coaxial readings of one bore (a bore split into several regions)
 * are reported once per diameter pair.
 */
export function measureRelationships(parts: PartGeometry[]): Array<CoaxialRelationship | PlanarContactRelationship> {
  const tol = relationToleranceMm(parts);
  const out: Array<CoaxialRelationship | PlanarContactRelationship> = [];
  const found: Array<{ rel: CoaxialRelationship; ca: PartCylinder; cb: PartCylinder }> = [];
  for (let i = 0; i < parts.length; i++) {
    for (let j = i + 1; j < parts.length; j++) {
      const a = parts[i], b = parts[j];
      const seen = new Map<string, { rel: CoaxialRelationship; ca: PartCylinder; cb: PartCylinder }>();
      for (const ca of a.cylinders) {
        for (const cb of b.cylinders) {
          const rel = coaxialPair(a, ca, b, cb, tol);
          if (!rel) continue;
          const key = `${rel.diameterAMm.toFixed(3)}|${rel.diameterBMm.toFixed(3)}|${rel.point.map((v) => v.toFixed(1)).join(',')}`;
          const prev = seen.get(key);
          if (!prev || rel.axialOverlapMm > prev.rel.axialOverlapMm) seen.set(key, { rel, ca, cb });
        }
      }
      found.push(...seen.values());
      out.push(...[...seen.values()].map((f) => f.rel));
      out.push(...planarContacts(a, b, tol));
    }
  }
  assignClearances(found, tol);
  return out;
}
