// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
//
// offsetFaces on a closed loop of prismatic walls: the planar and cylindrical
// faces of a rounded slot, an obround boss or a filleted pocket, all parallel
// to one direction and spanning one height. Offsetting a partial cylinder alone
// would break tangency with its neighbours; offsetting the whole loop is the
// same as offsetting its cross-section profile, so the edit is a prism ring
// between the profile and its 2D offset (arcs at the joins keep G1 walls).
// The boolean, its checks and the face history stay in faceEdit.ts.
import * as replicad from 'replicad';
import { getOC } from 'replicad';
import type { Edge, Face } from 'replicad';
import { offsetRadius, readCylinderAxis, readCylinderFace, type Sleeve } from './cylindricalFaceOffset';
import { FaceEditError } from './faceEditError';

type Vec3 = [number, number, number];

const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const vec = (v: { x: number; y: number; z: number }): Vec3 => [v.x, v.y, v.z];

function planeNormal(face: Face): Vec3 | undefined {
  if (face.geomType !== 'PLANE') return undefined;
  return vec(face.normalAt());
}

/** The common wall direction: the axis of the first selected cylinder. An
 *  all-planar selection never reaches here; planar faces slide one by one. */
function wallDirection(faces: readonly Face[]): Vec3 | undefined {
  for (const face of faces) {
    const axis = readCylinderAxis(face);
    if (axis) {
      const length = Math.hypot(...axis.dir);
      return [axis.dir[0] / length, axis.dir[1] / length, axis.dir[2] / length];
    }
  }
  return undefined;
}

function isWall(face: Face, dir: Vec3): boolean {
  const axis = readCylinderAxis(face);
  if (axis) return Math.abs(Math.abs(dot(axis.dir, dir)) / Math.hypot(...axis.dir) - 1) < 1e-6;
  const normal = planeNormal(face);
  return normal !== undefined && Math.abs(dot(normal, dir)) < 1e-6;
}

function heightRange(face: Face, dir: Vec3): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (const edge of face.edges) {
    for (const p of [edge.startPoint, edge.endPoint, edge.pointAt(0.5)]) {
      const h = dot(vec(p), dir);
      lo = Math.min(lo, h);
      hi = Math.max(hi, h);
    }
  }
  return [lo, hi];
}

const near = (a: Vec3, b: Vec3): boolean => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 1e-6;

/** The edges ordered end to start, or undefined when they are not one chain. */
function chain(edges: readonly Edge[]): Edge[] | undefined {
  const pending = edges.slice(1);
  const ordered = [edges[0]];
  let tip = vec(edges[0].endPoint);
  while (pending.length > 0) {
    const next = pending.findIndex((edge) => near(tip, vec(edge.startPoint)) || near(tip, vec(edge.endPoint)));
    if (next < 0) return undefined;
    const [edge] = pending.splice(next, 1);
    ordered.push(edge);
    tip = near(tip, vec(edge.startPoint)) ? vec(edge.endPoint) : vec(edge.startPoint);
  }
  return ordered;
}

/** Order edges into one closed wire, or undefined when they do not form one. */
function closedWire(edges: readonly Edge[]): replicad.Wire | undefined {
  const ordered = edges.length > 0 ? chain(edges) : undefined;
  if (!ordered) return undefined;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const oc = getOC() as any;
  const maker = new oc.BRepBuilderAPI_MakeWire_1();
  try {
    for (const edge of ordered) {
      maker.Add_1(edge.wrapped);
      if (!maker.IsDone()) return undefined;
    }
    const wire = new replicad.Wire(maker.Wire());
    return wire.isClosed ? wire : undefined;
  } finally {
    maker.delete();
  }
}

function planarFace(wire: replicad.Wire): Face | undefined {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const oc = getOC() as any;
  const maker = new oc.BRepBuilderAPI_MakeFace_15(wire.wrapped, true);
  try {
    return maker.IsDone() ? new replicad.Face(maker.Face()) : undefined;
  } finally {
    maker.delete();
  }
}

/** The profile offset by `by` mm in its plane (positive grows it). */
function offsetProfile(profile: Face, by: number): Face | undefined {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const oc = getOC() as any;
  const maker = new oc.BRepOffsetAPI_MakeOffset_2(profile.wrapped, oc.GeomAbs_JoinType.GeomAbs_Arc, false);
  const progress = new oc.Message_ProgressRange_1();
  try {
    maker.Perform(by, 0);
    if (!maker.IsDone()) return undefined;
    const shape = replicad.cast(maker.Shape());
    const wires = shape instanceof replicad.Wire ? [shape] : (shape as replicad.Shape3D).wires ?? [];
    return wires.length === 1 ? planarFace(wires[0] as replicad.Wire) : undefined;
  } catch {
    return undefined;
  } finally {
    progress.delete();
    maker.delete();
  }
}

function prism(face: Face, dir: Vec3, height: number): replicad.Shape3D {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const oc = getOC() as any;
  const v = new oc.gp_Vec_4(dir[0] * height, dir[1] * height, dir[2] * height);
  const maker = new oc.BRepPrimAPI_MakePrism_1(face.wrapped, v, true, true);
  try {
    return replicad.cast(maker.Shape()) as replicad.Shape3D;
  } finally {
    v.delete();
    maker.delete();
  }
}

/** True when the selected face's outward side lies inside the loop (a pocket). */
function airInsideLoop(face: Face, profile: Face, dir: Vec3, base: number): boolean {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const oc = getOC() as any;
  // A curved face's centre of mass is off the surface; sample the surface itself.
  const center = vec(face.pointOnSurface(0.5, 0.5));
  const normal = vec(face.normalAt(center));
  const lift = dot(center, dir) - base;
  const step = 1e-3;
  const probe = new oc.gp_Pnt_3(
    center[0] - dir[0] * lift + normal[0] * step,
    center[1] - dir[1] * lift + normal[1] * step,
    center[2] - dir[2] * lift + normal[2] * step,
  );
  const vertex = new oc.BRepBuilderAPI_MakeVertex(probe);
  // The flag/algo constructor overloads need the Extrema_ExtFlag enum, which
  // the bindings do not export; the defaults (MINMAX, Grad) are fine.
  const extrema = new oc.BRepExtrema_DistShapeShape_1();
  const progress = new oc.Message_ProgressRange_1();
  try {
    extrema.LoadS1(vertex.Vertex());
    extrema.LoadS2(profile.wrapped);
    return extrema.Perform(progress) && extrema.IsDone() && extrema.Value() < step / 10;
  } finally {
    extrema.delete();
    progress.delete();
    vertex.delete();
    probe.delete();
  }
}

/** Every unselected face across a wall end edge is a plane square to the axis,
 *  so the ring meets it flush instead of leaving a step under a fillet or chamfer. */
function capsSquare(body: replicad.Shape3D, faces: readonly Face[], dir: Vec3, base: number, top: number): boolean {
  const selected = (face: Face) => faces.some((other) => other.wrapped.IsSame(face.wrapped));
  const ends = faces.flatMap((face) => face.edges.filter((edge) =>
    [base, top].some((h) => [edge.startPoint, edge.endPoint, edge.pointAt(0.5)]
      .every((p) => Math.abs(dot(vec(p), dir) - h) < 1e-6))));
  return body.faces.every((face) => {
    if (selected(face) || !face.edges.some((edge) => ends.some((end) => end.wrapped.IsSame(edge.wrapped)))) return true;
    const normal = planeNormal(face);
    return normal !== undefined && Math.abs(Math.abs(dot(normal, dir)) - 1) < 1e-6;
  });
}

function refuse(reason: string): never {
  throw new FaceEditError(
    'FACE_EDIT_INCONSISTENT',
    `offsetFaces: a set with a cylindrical face must be one closed loop of walls (a rounded slot or boss), ` +
      `but ${reason}. Select every wall of the loop, or offset a full bore or boss alone.`,
  );
}

/** The prism ring that offsets a closed wall loop by `distance` mm along the
 *  walls' outward normals; throws FaceEditError when the faces are not such a loop. */
export function wallLoopSleeve(body: replicad.Shape3D, faces: readonly Face[], distance: number): Sleeve {
  const dir = wallDirection(faces);
  if (!dir || !faces.every((face) => isWall(face, dir))) {
    return refuse('the faces are not all planes and cylinders parallel to one cylinder axis');
  }
  const [base, top] = heightRange(faces[0], dir);
  if (!faces.every((face) => {
    const [lo, hi] = heightRange(face, dir);
    return Math.abs(lo - base) < 1e-6 && Math.abs(hi - top) < 1e-6;
  })) {
    return refuse('the walls do not all span the same height along the axis');
  }
  const bottom = faces.flatMap((face) => face.edges.filter((edge) =>
    [edge.startPoint, edge.endPoint, edge.pointAt(0.5)].every((p) => Math.abs(dot(vec(p), dir) - base) < 1e-6)));
  if (!capsSquare(body, faces, dir, base, top)) {
    return refuse('a face that meets the walls at their ends is not flat and square to the axis (a fillet or chamfer); ' +
      'the ring would leave a step under it');
  }
  const wire = closedWire(bottom);
  const profile = wire && planarFace(wire);
  if (!profile) return refuse('the walls do not close into one loop');
  const pocket = airInsideLoop(faces[0], profile, dir, base);
  const grown = offsetProfile(profile, Math.abs(distance));
  const shrunk = offsetProfile(profile, -Math.abs(distance));
  // A pocket grows the solid inward; a boss grows it outward.
  const outer = pocket !== distance > 0;
  const inner = outer ? profile : shrunk;
  const outerFace = outer ? grown : profile;
  if (!inner || !outerFace) {
    return refuse(`the loop profile cannot be offset by ${Math.abs(distance)} mm without collapsing`);
  }
  const height = top - base;
  // Both profiles lie in the plane of the loop's bottom edges.
  const tool = prism(outerFace, dir, height).cut(prism(inner, dir, height));
  const cylinders = faces.flatMap((face) => {
    const wall = readCylinderFace(face);
    return wall ? [{ origin: wall.origin, dir: wall.dir, radius: offsetRadius(wall, distance) }] : [];
  });
  if (cylinders.some((cylinder) => !(cylinder.radius > 1e-6))) {
    return refuse(`distance ${distance} mm would collapse a cylindrical wall to a non-positive radius`);
  }
  return {
    tool: (tool as unknown as { wrapped: unknown }).wrapped,
    expectedDelta: Math.sign(distance) * (replicad.measureArea(outerFace) - replicad.measureArea(inner)) * height,
    cylinders,
  };
}
