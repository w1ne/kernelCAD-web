// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
// src/kernel/backends/occt/meshCleanup.ts
//
// Geometry-preserving cleanup of a closed export mesh.
//
// OCCT's tessellation of a correct solid has two kinds of triangle that are
// valid in exact arithmetic but trip float-precision mesh checks such as the
// triangle-triangle test behind open3d's `is_watertight()`:
//
//  1. Rows of coplanar triangles. Cylinders, cones and other ruled faces are
//     often split along their straight rulings, so one flat strip between
//     two rulings holds several triangles that share no vertex. After the
//     float32 rounding of an STL their planes differ by rounding noise, and a
//     float intersection test reports the pair as crossing.
//  2. Caps: a triangle whose third vertex lies within a fraction of a micron
//     of its longest edge (common on B-spline and loft faces). A near-zero
//     normal makes every plane-side test round to zero, and the test then
//     treats the cap as coplanar with whatever its projection overlaps.
//
// This pass removes both without moving the surface by more than
// `tolerance`:
//
//  - collapse: a vertex is merged into a neighbour when that neighbour lies
//    in the plane of every triangle around the vertex (a vertex in the middle
//    of a straight ruling or inside a flat region). The surface is unchanged.
//  - flip: an edge shared by two triangles is flipped when the flip raises
//    the worse of the two triangle qualities and either (a) both triangles
//    lie in one plane, or (b) one is a cap whose apex projects inside the
//    shared edge, so the flip splits its partner and moves the surface by at
//    most the cap height (<= `tolerance`). A cap flip is undone if a new
//    triangle would cross a neighbour (two sheets of surface can be closer
//    than the cap height near a knife edge).
//
// The input must be a closed, edge-manifold mesh (every edge in exactly two
// triangles). Anything else is returned unchanged: the watertight verify
// reports it, and this pass must never turn a reportable defect into a
// silent one.

export interface CleanupMesh {
  vertices: number[];
  triangles: number[];
}

export interface MeshCleanupStats {
  /** False when the input was not a closed edge-manifold mesh and was left as is. */
  applied: boolean;
  collapsed: number;
  flipped: number;
  trianglesBefore: number;
  trianglesAfter: number;
}

/** Largest surface displacement the cleanup may cause, in model units (mm). */
export const MESH_CLEANUP_TOLERANCE_MM = 1e-3;

/** Collapses must be exact: a vertex moves only along a flat or straight
 *  region, so the allowed off-plane distance is just float noise. */
const COLLAPSE_PLANE_TOLERANCE_MM = 1e-6;

/** A cap's apex is closer to its long edge than this fraction of the edge. */
const CAP_RELATIVE_HEIGHT = 1e-2;

/** Safety stop for the flip queue (it terminates on its own: every flip
 *  strictly raises a local minimum quality). */
const MAX_FLIPS_PER_TRIANGLE = 16;

export function cleanupExportMesh(
  mesh: CleanupMesh,
  tolerance: number = MESH_CLEANUP_TOLERANCE_MM,
  /** Set after the caller has validated this exact triangle array. */
  manifoldAlreadyChecked = false,
): MeshCleanupStats {
  const trianglesBefore = mesh.triangles.length / 3;
  const stats: MeshCleanupStats = { applied: false, collapsed: 0, flipped: 0, trianglesBefore, trianglesAfter: trianglesBefore };
  if (trianglesBefore < 4 || (!manifoldAlreadyChecked && !isClosedEdgeManifold(mesh.triangles))) return stats;

  const state = new CleanupState(mesh);
  const collapseTolerance = Math.min(tolerance, COLLAPSE_PLANE_TOLERANCE_MM * Math.max(1, state.scale));
  stats.collapsed = state.collapseFlatVertices(collapseTolerance);
  stats.flipped = state.flipEdges(tolerance, collapseTolerance);
  if (stats.collapsed > 0) {
    // Collapsed vertices must be remapped; compact the existing arrays in place.
    state.writeBack(mesh);
  }
  stats.applied = true;
  stats.trianglesAfter = mesh.triangles.length / 3;
  return stats;
}

/** Every undirected edge is used by exactly two triangles, once in each direction.
 *  Use a sorted Float64Array instead of a JS Map containing 3 entries per
 *  triangle: on dense STL exports the Map consumes hundreds of MB. Pack an
 *  undirected edge into the high bits, and its direction into the low bit.
 *  Pairs must contain exactly one edge in each direction. */
function maxReferencedIndex(triangles: ArrayLike<number>): number {
  let maxIndex = 0;
  for (let i = 0; i < triangles.length; i++) {
    const value = triangles[i];
    if (!Number.isSafeInteger(value) || value < 0) return -1;
    if (value > maxIndex) maxIndex = value;
  }
  return maxIndex;
}

/** Packed, directed keys use 8 bytes per triangle corner, not one JS Map entry. */
function sortedDirectedEdges(triangles: ArrayLike<number>, stride: number): Float64Array | null {
  const edges = new Float64Array(triangles.length);
  let index = 0;
  for (let t = 0; t < triangles.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const a = triangles[t + k], b = triangles[t + ((k + 1) % 3)];
      if (a === b) return null;
      const lo = Math.min(a, b), hi = Math.max(a, b);
      edges[index++] = 2 * (lo * stride + hi) + (a > b ? 1 : 0);
    }
  }
  edges.sort();
  return edges;
}

export function isClosedEdgeManifold(triangles: ArrayLike<number>): boolean {
  const n = triangles.length;
  if (n % 3 !== 0) return false;
  const maxIndex = maxReferencedIndex(triangles);
  if (maxIndex < 0) return false;
  const stride = maxIndex + 1;
  // Packed keys must be exact numbers; no aliasing of distinct mesh edges.
  if (2 * (maxIndex * stride + maxIndex) + 1 > Number.MAX_SAFE_INTEGER) return false;
  const edges = sortedDirectedEdges(triangles, stride);
  if (edges === null) return false;
  for (let i = 0; i < n; i += 2) {
    if (i + 1 >= n) return false;
    // Consecutive even/odd keys represent the same edge in reverse.
    if (edges[i + 1] !== edges[i] + 1 || edges[i] % 2 !== 0) return false;
    // Reject edges with four or more uses, even if directions balance.
    if (i + 2 < n && Math.floor(edges[i + 2] / 2) === Math.floor(edges[i] / 2)) return false;
  }
  return true;
}

class CleanupState {
  /** Input vertices are read-only; snapshot only if a collapse compacts them. */
  readonly V: readonly number[];
  /** Topology edits are applied in place; no full second index buffer. */
  readonly T: number[];
  readonly alive: Uint8Array;
  /** Triangles around each vertex (may hold dead entries; filtered on read),
   *  in flat CSR form: vertex v owns starData[starStart[v], starStart[v + 1])
   *  and uses its first starLen[v] entries. A per-vertex `number[]` cost
   *  ~100 MB of heap on a 644k-triangle export (#1773). A vertex that
   *  outgrows its slot moves to `starOverflow` and gets starLen -1. */
  readonly starStart: Int32Array;
  readonly starLen: Int32Array;
  readonly starData: Int32Array;
  readonly starOverflow = new Map<number, number[]>();
  /** Reusable 1-ring storage avoids one short-lived Set per visited vertex. */
  readonly ringSeen: Uint32Array;
  readonly ringVertices: Int32Array;
  private ringGeneration = 0;
  readonly scale: number;
  /** Preserve the exact mesh envelope when merging vertices. */
  readonly min: Float64Array;
  readonly max: Float64Array;

  constructor(mesh: CleanupMesh) {
    this.V = mesh.vertices;
    this.T = mesh.triangles;
    const nt = this.T.length / 3;
    this.alive = new Uint8Array(nt).fill(1);
    const nv = this.V.length / 3;
    this.starStart = new Int32Array(nv + 1);
    this.starLen = new Int32Array(nv);
    this.starData = new Int32Array(this.T.length);
    this.ringSeen = new Uint32Array(nv);
    this.ringVertices = new Int32Array(nv);
    for (let i = 0; i < this.T.length; i++) this.starStart[this.T[i] + 1]++;
    for (let v = 0; v < nv; v++) this.starStart[v + 1] += this.starStart[v];
    for (let t = 0; t < nt; t++) {
      for (let k = 0; k < 3; k++) {
        const v = this.T[3 * t + k];
        this.starData[this.starStart[v] + this.starLen[v]++] = t;
      }
    }
    let s = 0;
    this.min = new Float64Array([Infinity, Infinity, Infinity]);
    this.max = new Float64Array([-Infinity, -Infinity, -Infinity]);
    for (let i = 0; i < this.V.length; i++) {
      const value = this.V[i];
      const axis = i % 3;
      s = Math.max(s, Math.abs(value));
      this.min[axis] = Math.min(this.min[axis], value);
      this.max[axis] = Math.max(this.max[axis], value);
    }
    this.scale = s;
  }

  liveStar(v: number): Star {
    // Prune stale triangle IDs in place. Mesh cleanup repeatedly visits
    // adjacent stars, and .filter() allocated millions of short arrays on
    // dense exports even when no vertex was eligible to collapse.
    const list = this.rawStar(v);
    let length = 0;
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      if (this.alive[t] === 1 && this.hasVertex(t, v)) list[length++] = t;
    }
    if (Array.isArray(list)) {
      list.length = length;
      return list;
    }
    this.starLen[v] = length;
    return list.subarray(0, length);
  }

  /** v's star entries, stale ones included. */
  rawStar(v: number): Star {
    const n = this.starLen[v];
    if (n < 0) return this.starOverflow.get(v)!;
    const start = this.starStart[v];
    return this.starData.subarray(start, start + n);
  }

  pushStar(v: number, t: number): void {
    const n = this.starLen[v];
    if (n < 0) {
      this.starOverflow.get(v)!.push(t);
    } else if (this.starStart[v] + n < this.starStart[v + 1]) {
      this.starData[this.starStart[v] + n] = t;
      this.starLen[v] = n + 1;
    } else {
      const list = Array.from(this.rawStar(v));
      list.push(t);
      this.starOverflow.set(v, list);
      this.starLen[v] = -1;
    }
  }

  clearStar(v: number): void {
    this.starOverflow.delete(v);
    this.starLen[v] = 0;
  }

  hasVertex(t: number, v: number): boolean {
    return this.T[3 * t] === v || this.T[3 * t + 1] === v || this.T[3 * t + 2] === v;
  }

  /** Unnormalised normal of triangle (a, b, c). */
  normal(a: number, b: number, c: number, out: Float64Array): Float64Array {
    const V = this.V;
    const ux = V[3 * b] - V[3 * a], uy = V[3 * b + 1] - V[3 * a + 1], uz = V[3 * b + 2] - V[3 * a + 2];
    const vx = V[3 * c] - V[3 * a], vy = V[3 * c + 1] - V[3 * a + 1], vz = V[3 * c + 2] - V[3 * a + 2];
    out[0] = uy * vz - uz * vy;
    out[1] = uz * vx - ux * vz;
    out[2] = ux * vy - uy * vx;
    return out;
  }

  /** Distance from point p to the plane of (a, b, c); Infinity for a degenerate triangle. */
  planeDistance(p: number, a: number, b: number, c: number): number {
    const n = this.normal(a, b, c, SCRATCH_N);
    const len = Math.hypot(n[0], n[1], n[2]);
    if (len === 0) return Infinity;
    const V = this.V;
    return Math.abs(n[0] * (V[3 * p] - V[3 * a]) + n[1] * (V[3 * p + 1] - V[3 * a + 1]) + n[2] * (V[3 * p + 2] - V[3 * a + 2])) / len;
  }

  /** Cheap proof that p is farther than `tolerance` from the plane of triangle t.
   *  Squared form of {@link planeDistance} on the same vectors, so REJECT_MARGIN
   *  covers its rounding; a borderline case returns false and gets the exact test. */
  clearlyOffPlane(p: number, t: number, tolerance: number): boolean {
    const V = this.V, a = 3 * this.T[3 * t];
    const n = this.normal(this.T[3 * t], this.T[3 * t + 1], this.T[3 * t + 2], SCRATCH_N);
    const d = n[0] * (V[3 * p] - V[a]) + n[1] * (V[3 * p + 1] - V[a + 1]) + n[2] * (V[3 * p + 2] - V[a + 2]);
    return d * d > tolerance * tolerance * (n[0] * n[0] + n[1] * n[1] + n[2] * n[2]) * REJECT_MARGIN;
  }

  /** Cheap proof that {@link flipPlane} returns null: the triangles are visibly
   *  not coplanar, and neither is a cap. Borderline cases get the exact test. */
  clearlyNotFlippable(a: number, b: number, c: number, q: number, tolerance: number): boolean {
    const m = this.normal(a, b, c, SCRATCH_A), n = this.normal(b, a, q, SCRATCH_B);
    const mm = m[0] * m[0] + m[1] * m[1] + m[2] * m[2], nn = n[0] * n[0] + n[1] * n[1] + n[2] * n[2];
    const L2 = this.dist2(a, b);
    // Cap height = |normal| / |ab|, for the flatter of the two triangles. The exact
    // test measures it from another corner, which rounds differently on long
    // edges, so only a cap twice the tolerance high is rejected here.
    if (!(Math.min(mm, nn) > 4 * tolerance * tolerance * L2)) return false;
    const mn = dot3(m, n);
    return mn < 0 || mn * mn * REJECT_MARGIN < FLAT_COS * FLAT_COS * mm * nn;
  }

  /** Triangle quality in [0, 1]: 4·sqrt(3)·area / sum of squared edge lengths. */
  quality(a: number, b: number, c: number): number {
    const n = this.normal(a, b, c, SCRATCH_N);
    const area2 = Math.hypot(n[0], n[1], n[2]);
    const sq = this.dist2(a, b) + this.dist2(b, c) + this.dist2(c, a);
    return sq === 0 ? 0 : (2 * Math.sqrt(3) * area2) / sq;
  }

  /** Unit normal of (a, b, c) into `out`, or null for a zero-area triangle. */
  unitNormal(a: number, b: number, c: number, out: Float64Array): Float64Array | null {
    this.normal(a, b, c, out);
    const len = Math.hypot(out[0], out[1], out[2]);
    if (len === 0) return null;
    out[0] /= len; out[1] /= len; out[2] /= len;
    return out;
  }

  /** Parameter of p's projection onto segment ab (0 at a, 1 at b). */
  projectOnEdge(p: number, a: number, b: number): number {
    const V = this.V;
    const L2 = this.dist2(a, b);
    if (L2 === 0) return 0;
    return ((V[3 * p] - V[3 * a]) * (V[3 * b] - V[3 * a]) + (V[3 * p + 1] - V[3 * a + 1]) * (V[3 * b + 1] - V[3 * a + 1]) + (V[3 * p + 2] - V[3 * a + 2]) * (V[3 * b + 2] - V[3 * a + 2])) / L2;
  }

  /** Distance from vertex p to the line through a and b. */
  edgeHeight(p: number, a: number, b: number): number {
    const n = this.normal(a, b, p, SCRATCH_N);
    const len = Math.sqrt(this.dist2(a, b));
    return len === 0 ? 0 : Math.hypot(n[0], n[1], n[2]) / len;
  }

  dist2(a: number, b: number): number {
    const V = this.V;
    const dx = V[3 * a] - V[3 * b], dy = V[3 * a + 1] - V[3 * b + 1], dz = V[3 * a + 2] - V[3 * b + 2];
    return dx * dx + dy * dy + dz * dz;
  }

  ring(v: number, star: Star): number {
    this.ringGeneration = (this.ringGeneration + 1) >>> 0;
    if (this.ringGeneration === 0) {
      this.ringSeen.fill(0);
      this.ringGeneration = 1;
    }
    const generation = this.ringGeneration;
    let count = 0;
    for (const t of star) {
      for (let k = 0; k < 3; k++) {
        const x = this.T[3 * t + k];
        if (x === v || this.ringSeen[x] === generation) continue;
        this.ringSeen[x] = generation;
        this.ringVertices[count++] = x;
      }
    }
    return count;
  }

  /**
   * Merge vertices into a neighbour when the neighbour lies in the plane of
   * every triangle around the vertex. The triangles that keep their area stay
   * in their planes, so the surface does not move.
   */
  collapseFlatVertices(planeTolerance: number): number {
    let collapsed = 0;
    const nv = this.V.length / 3;
    const queue = new Int32Array(nv);
    for (let v = 0; v < nv; v++) queue[v] = v;
    let queueLength = nv;
    const queued = new Uint8Array(nv).fill(1);
    const nOld = new Float64Array(3);
    const nNew = new Float64Array(3);
    while (queueLength > 0) {
      const v = queue[--queueLength];
      queued[v] = 0;
      const star = this.liveStar(v);
      if (star.length < 3) continue;
      const ringCount = this.ring(v, star);
      let target = -1;
      for (let i = 0; i < ringCount; i++) {
        const u = this.ringVertices[i];
        if (this.canCollapse(v, u, star, ringCount, planeTolerance, nOld, nNew)) { target = u; break; }
      }
      if (target < 0) continue;
      this.collapse(v, target, star);
      collapsed++;
      const targetRingCount = this.ring(target, this.liveStar(target));
      for (let i = 0; i < targetRingCount; i++) {
        const x = this.ringVertices[i];
        if (!queued[x]) { queued[x] = 1; queue[queueLength++] = x; }
      }
      if (!queued[target]) { queued[target] = 1; queue[queueLength++] = target; }
    }
    return collapsed;
  }

  canCollapse(
    v: number, u: number, star: Star, ringCount: number, planeTolerance: number,
    nOld: Float64Array, nNew: Float64Array,
  ): boolean {
    // A topological collapse must not erase an extreme tip and shrink the
    // part's envelope. This protects grounded CAD assets (boat-fender) and
    // hard dimensional interfaces even when all adjacent faces are planar.
    if (!this.preservesEnvelope(v, u)) return false;
    // Most vertices sit on curved surface: reject those before the link search.
    if (this.clearlyLeavesPlane(u, star, planeTolerance)) return false;
    if (!this.linkConditionHolds(u, ringCount)) return false;
    let removed = 0;
    for (const t of star) {
      const a = this.T[3 * t], b = this.T[3 * t + 1], c = this.T[3 * t + 2];
      if (a === u || b === u || c === u) {
        removed++;
        // The vertex opposite uv loses a triangle; keep it at degree >= 3.
        const w = a !== u && a !== v ? a : b !== u && b !== v ? b : c;
        if (this.liveStar(w).length <= 3) return false;
        continue;
      }
      if (!this.movedTriangleStays(v, u, a, b, c, planeTolerance, nOld, nNew)) return false;
    }
    return removed === 2;
  }

  /** Cheap proof that u is off the plane of a triangle that survives the collapse.
   *  Triangles holding u vanish in the collapse; a sliver's normal is noise. */
  clearlyLeavesPlane(u: number, star: Star, planeTolerance: number): boolean {
    for (const t of star) if (!this.hasVertex(t, u) && this.clearlyOffPlane(u, t, planeTolerance)) return true;
    return false;
  }

  preservesEnvelope(v: number, u: number): boolean {
    for (let axis = 0; axis < 3; axis++) {
      const original = this.V[3 * v + axis];
      const replacement = this.V[3 * u + axis];
      if ((original === this.min[axis] || original === this.max[axis]) && original !== replacement) return false;
    }
    return true;
  }

  /** v and u share exactly the two vertices opposite edge uv.
   *  Search the short incident-star list directly. Building a fresh Set for
   *  every candidate edge generated substantial garbage on dense meshes. */
  linkConditionHolds(u: number, ringCount: number): boolean {
    const starU = this.liveStar(u);
    let common = 0;
    for (let i = 0; i < ringCount; i++) {
      const x = this.ringVertices[i];
      if (x === u) continue; // ring(u) excludes the center vertex itself.
      for (let i = 0; i < starU.length; i++) {
        if (!this.hasVertex(starU[i], x)) continue;
        if (++common > 2) return false;
        break;
      }
    }
    return common === 2;
  }

  /**
   * Triangle (a, b, c) with v replaced by u stays in its plane, keeps its
   * orientation and some area, and does not become a cap.
   */
  movedTriangleStays(
    v: number, u: number, a: number, b: number, c: number, planeTolerance: number,
    nOld: Float64Array, nNew: Float64Array,
  ): boolean {
    if (this.planeDistance(u, a, b, c) > planeTolerance) return false;
    const na = a === v ? u : a, nb = b === v ? u : b, nc = c === v ? u : c;
    const oldN = this.unitNormal(a, b, c, nOld);
    const newN = this.unitNormal(na, nb, nc, nNew);
    if (oldN === null || newN === null || dot3(oldN, newN) < 1 - 1e-9) return false;
    const qNew = this.quality(na, nb, nc);
    return !(qNew < 1e-3 && qNew < this.quality(a, b, c));
  }

  collapse(v: number, u: number, star: Star): void {
    for (const t of star) {
      const i = 3 * t;
      if (this.T[i] === u || this.T[i + 1] === u || this.T[i + 2] === u) {
        this.alive[t] = 0;
        continue;
      }
      for (let k = 0; k < 3; k++) if (this.T[i + k] === v) this.T[i + k] = u;
      this.pushStar(u, t);
    }
    this.clearStar(v);
  }

  /** The live triangle holding the directed edge a→b, or -1 (at most one when manifold). */
  triangleWithEdge(a: number, b: number): number {
    const overflow = this.starLen[a] < 0 ? this.starOverflow.get(a)! : undefined;
    const start = overflow ? 0 : this.starStart[a], end = overflow ? overflow.length : start + this.starLen[a];
    const list = overflow ?? this.starData;
    for (let n = start; n < end; n++) {
      const t = list[n];
      if (!this.alive[t]) continue;
      const i = 3 * t;
      if ((this.T[i] === a && this.T[i + 1] === b) || (this.T[i + 1] === a && this.T[i + 2] === b) || (this.T[i + 2] === a && this.T[i] === b)) return t;
    }
    return -1;
  }

  /**
   * Quality-improving edge flips that move the surface by (almost) nothing:
   * inside a flat region (the quad's diagonals cross, within
   * `flatTolerance`), or across the long edge of a cap whose apex lies within
   * `tolerance` of that edge. Each flip strictly raises the worse of the two
   * triangle qualities, so the work queue runs dry.
   */
  flipEdges(tolerance: number, flatTolerance: number): number {
    let flipped = 0;
    const nt = this.T.length / 3;
    const queue = new Int32Array(nt);
    const queued = new Uint8Array(nt);
    let queueLength = 0;
    const enqueue = (x: number) => {
      if (x >= 0 && !queued[x]) {
        queued[x] = 1;
        queue[queueLength++] = x;
      }
    };
    for (let t = nt - 1; t >= 0; t--) if (this.alive[t]) enqueue(t);
    let budget = MAX_FLIPS_PER_TRIANGLE * nt;
    while (queueLength > 0 && budget > 0) {
      const t = queue[--queueLength];
      queued[t] = 0;
      if (!this.alive[t]) continue;
      for (let k = 0; k < 3; k++) {
        const touched = this.tryFlip(t, k, tolerance, flatTolerance);
        if (touched === null) continue;
        flipped++;
        budget--;
        for (const x of touched) enqueue(x);
        break;
      }
    }
    return flipped;
  }

  /**
   * Flip the edge of triangle t that starts at corner k, if allowed. Returns
   * the triangles whose edges changed, or null when nothing was flipped.
   */
  tryFlip(t: number, k: number, tolerance: number, flatTolerance: number): number[] | null {
    const i = 3 * t;
    const a = this.T[i + k], b = this.T[i + ((k + 1) % 3)], c = this.T[i + ((k + 2) % 3)];
    const s = this.triangleWithEdge(b, a);
    if (s < 0) return null;
    const j = 3 * s;
    const q = this.oppositeVertex(s, a, b);
    if (q === c) return null;
    if (this.clearlyNotFlippable(a, b, c, q, tolerance)) return null;
    const plane = this.flipPlane(a, b, c, q, tolerance, flatTolerance);
    if (plane === null || !this.flipImproves(a, b, c, q, plane)) return null;
    const oldT = [this.T[i], this.T[i + 1], this.T[i + 2]];
    const oldS = [this.T[j], this.T[j + 1], this.T[j + 2]];
    this.T[i] = c; this.T[i + 1] = a; this.T[i + 2] = q;
    this.T[j] = c; this.T[j + 1] = q; this.T[j + 2] = b;
    // A cap flip moves the surface by up to the cap height. Near a knife
    // edge (two faces meeting at a grazing angle) another sheet of the
    // surface can be closer than that, so check the neighbourhood.
    if (plane.cap && this.crossesNeighbourhood(t, s, [a, b, c, q])) {
      this.T[i] = oldT[0]; this.T[i + 1] = oldT[1]; this.T[i + 2] = oldT[2];
      this.T[j] = oldS[0]; this.T[j + 1] = oldS[1]; this.T[j + 2] = oldS[2];
      return null;
    }
    // Star bookkeeping: t gains q, s gains c (stale entries are skipped on read).
    this.pushStar(q, t);
    this.pushStar(c, s);
    return [t, s, this.triangleWithEdge(a, c), this.triangleWithEdge(c, b), this.triangleWithEdge(b, q), this.triangleWithEdge(q, a)];
  }

  /** The vertex of triangle s that is neither a nor b. */
  oppositeVertex(s: number, a: number, b: number): number {
    const j = 3 * s;
    for (let k = 0; k < 3; k++) {
      const x = this.T[j + k];
      if (x !== a && x !== b) return x;
    }
    return -1;
  }

  /**
   * Flipping ab to cq raises the worse triangle quality, does not duplicate
   * an existing edge c-q, and keeps both new triangles facing `plane.ref`.
   */
  flipImproves(a: number, b: number, c: number, q: number, plane: { ref: Float64Array; minCos: number }): boolean {
    const qualityBefore = Math.min(this.quality(a, b, c), this.quality(b, a, q));
    const qualityAfter = Math.min(this.quality(c, a, q), this.quality(c, q, b));
    if (!(qualityAfter > qualityBefore * (1 + 1e-6) + 1e-12)) return false;
    if (this.triangleWithEdge(c, q) >= 0 || this.triangleWithEdge(q, c) >= 0) return false;
    const m1 = this.unitNormal(c, a, q, SCRATCH_N1);
    const m2 = this.unitNormal(c, q, b, SCRATCH_N2);
    return m1 !== null && m2 !== null && dot3(m1, plane.ref) > plane.minCos && dot3(m2, plane.ref) > plane.minCos;
  }

  /**
   * The plane a flip of edge ab (quad a, c, b, q) must stay in, or null when
   * the flip could move the surface. Flat flip: both triangles already share
   * it. Cap flip: the cap's normal is noise, so the plane is its partner's;
   * the new triangles split the partner.
   */
  flipPlane(
    a: number, b: number, c: number, q: number, tolerance: number, flatTolerance: number,
  ): { ref: Float64Array; minCos: number; cap: boolean } | null {
    const diagonalGap = segmentDistance(this.V, a, b, c, q);
    const nA = this.unitNormal(a, b, c, SCRATCH_A);
    const nB = this.unitNormal(b, a, q, SCRATCH_B);
    if (diagonalGap <= flatTolerance && nA !== null && nB !== null && dot3(nA, nB) >= FLAT_COS) {
      return { ref: nA, minCos: FLAT_COS, cap: false };
    }
    const hc = this.edgeHeight(c, a, b), hq = this.edgeHeight(q, a, b);
    const capHeight = Math.min(hc, hq);
    if (capHeight > tolerance || capHeight > CAP_RELATIVE_HEIGHT * Math.sqrt(this.dist2(a, b))) return null;
    if (diagonalGap > capHeight * (1 + 1e-9) + flatTolerance) return null;
    // The apex must project strictly inside the long edge, else the flipped
    // pair overlaps instead of splitting the partner.
    const along = this.projectOnEdge(hc <= hq ? c : q, a, b);
    if (!(along > CAP_END_MARGIN && along < 1 - CAP_END_MARGIN)) return null;
    const partner = hc <= hq ? nB : nA;
    return partner === null ? null : { ref: partner, minCos: 0, cap: true };
  }

  /** True when triangle t or s crosses a live triangle within two rings of `seeds`. */
  crossesNeighbourhood(t: number, s: number, seeds: number[]): boolean {
    const verts = new Set<number>(seeds);
    for (const v of seeds) {
      const ringCount = this.ring(v, this.liveStar(v));
      for (let i = 0; i < ringCount; i++) verts.add(this.ringVertices[i]);
    }
    const tris = new Set<number>();
    for (const v of verts) for (const x of this.liveStar(v)) tris.add(x);
    tris.delete(t);
    tris.delete(s);
    for (const x of tris) {
      if (this.trianglesCross(t, x) || this.trianglesCross(s, x)) return true;
    }
    return false;
  }

  /**
   * Do two triangles intersect anywhere other than at the vertices or edge
   * they share? Plain double-precision orientation tests; a borderline case
   * counts as crossing, which only makes the caller more conservative.
   */
  trianglesCross(t: number, u: number): boolean {
    const A = [this.T[3 * t], this.T[3 * t + 1], this.T[3 * t + 2]];
    const B = [this.T[3 * u], this.T[3 * u + 1], this.T[3 * u + 2]];
    const shared = A.filter(v => B.includes(v));
    if (shared.length >= 2) return false;
    // Edges of one triangle that do not touch a shared vertex, against the
    // other triangle. Two non-coplanar triangles that share one vertex and
    // still cross must have such an edge piercing the other.
    for (const [P, Q] of [[A, B], [B, A]]) {
      for (let k = 0; k < 3; k++) {
        const e0 = P[k], e1 = P[(k + 1) % 3];
        if (shared.includes(e0) || shared.includes(e1)) continue;
        if (this.segmentHitsTriangle(e0, e1, Q[0], Q[1], Q[2])) return true;
      }
    }
    return false;
  }

  orient(a: number, b: number, c: number, d: number): number {
    const V = this.V;
    const ax = V[3 * a] - V[3 * d], ay = V[3 * a + 1] - V[3 * d + 1], az = V[3 * a + 2] - V[3 * d + 2];
    const bx = V[3 * b] - V[3 * d], by = V[3 * b + 1] - V[3 * d + 1], bz = V[3 * b + 2] - V[3 * d + 2];
    const cx = V[3 * c] - V[3 * d], cy = V[3 * c + 1] - V[3 * d + 1], cz = V[3 * c + 2] - V[3 * d + 2];
    return ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx);
  }

  /** Segment pq meets closed triangle abc (non-coplanar case). */
  segmentHitsTriangle(p: number, q: number, a: number, b: number, c: number): boolean {
    const op = Math.sign(this.orient(a, b, c, p)), oq = Math.sign(this.orient(a, b, c, q));
    if (op === oq) return false; // same side, or coplanar (flat flips never reach here)
    const s1 = Math.sign(this.orient(p, q, a, b)), s2 = Math.sign(this.orient(p, q, b, c)), s3 = Math.sign(this.orient(p, q, c, a));
    const nz = [s1, s2, s3].filter(x => x !== 0);
    return nz.every(x => x === nz[0]);
  }

  writeBack(mesh: CleanupMesh): void {
    const nt = this.T.length / 3;
    const used = new Int32Array(this.V.length / 3).fill(-1);
    // Snapshot geometry before writing compacted vertices into the
    // caller-owned array; the dense no-change path keeps this copy off-heap.
    const sourceVertices = Float64Array.from(this.V);
    // Reuse the input arrays. Topology edits already live in the caller-owned
    // triangle buffer, which can be compacted in place.
    const vertices = mesh.vertices;
    const triangles = mesh.triangles;
    let vertexCount = 0;
    let triangleIndexCount = 0;
    for (let t = 0; t < nt; t++) {
      if (!this.alive[t]) continue;
      for (let k = 0; k < 3; k++) {
        const v = this.T[3 * t + k];
        if (used[v] < 0) {
          used[v] = vertexCount / 3;
          vertices[vertexCount++] = sourceVertices[3 * v];
          vertices[vertexCount++] = sourceVertices[3 * v + 1];
          vertices[vertexCount++] = sourceVertices[3 * v + 2];
        }
        triangles[triangleIndexCount++] = used[v];
      }
    }
    vertices.length = vertexCount;
    triangles.length = triangleIndexCount;
  }
}

/** A vertex's incident triangles: a view into the CSR buffer, or an overflow list. */
type Star = Int32Array | number[];

/** Relative slack of early-outs that use the same vectors as the exact test. */
const REJECT_MARGIN = 1 + 1e-9;

const SCRATCH_N = new Float64Array(3);
const SCRATCH_A = new Float64Array(3);
const SCRATCH_B = new Float64Array(3);
const SCRATCH_N1 = new Float64Array(3);
const SCRATCH_N2 = new Float64Array(3);

/** Flat flip: old and new normals agree to ~0.08 degrees. */
const FLAT_COS = 1 - 1e-6;
/** A cap apex must project at least this fraction away from either end of its long edge. */
const CAP_END_MARGIN = 1e-6;

function dot3(a: Float64Array, b: Float64Array): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

/** Distance between segments ab and cq (vertex indices into V). */
function segmentDistance(V: ArrayLike<number>, a: number, b: number, c: number, q: number): number {
  const px = V[3 * a], py = V[3 * a + 1], pz = V[3 * a + 2];
  const d1x = V[3 * b] - px, d1y = V[3 * b + 1] - py, d1z = V[3 * b + 2] - pz;
  const qx = V[3 * c], qy = V[3 * c + 1], qz = V[3 * c + 2];
  const d2x = V[3 * q] - qx, d2y = V[3 * q + 1] - qy, d2z = V[3 * q + 2] - qz;
  const rx = px - qx, ry = py - qy, rz = pz - qz;
  const A = d1x * d1x + d1y * d1y + d1z * d1z;
  const E = d2x * d2x + d2y * d2y + d2z * d2z;
  const F = d2x * rx + d2y * ry + d2z * rz;
  const C = d1x * rx + d1y * ry + d1z * rz;
  const B = d1x * d2x + d1y * d2y + d1z * d2z;
  const denom = A * E - B * B;
  let s = denom > 0 ? clamp01((B * F - C * E) / denom) : 0;
  let t = E > 0 ? (B * s + F) / E : 0;
  if (t < 0) { t = 0; s = A > 0 ? clamp01(-C / A) : 0; }
  else if (t > 1) { t = 1; s = A > 0 ? clamp01((B - C) / A) : 0; }
  const dx = rx + d1x * s - d2x * t, dy = ry + d1y * s - d2y * t, dz = rz + d1z * s - d2z * t;
  return Math.hypot(dx, dy, dz);
}

function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}
