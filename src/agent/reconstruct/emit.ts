// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
// src/agent/reconstruct/emit.ts
//
// FeaturePlan → readable `.kcad.ts`: named params first, then the body
// (revolved profile or extruded blocks), then one chained feature per drilled
// hole group / cutout, boolean remainders last, and the rigid transform back
// into the mesh's own frame at the very end so face queries resolve in the
// frame the features were planned in.

import { arcMidpoint, type ProfilePrim } from './profileFit';
import { rotationToAxisAngle, type V3 } from './geom';
import type { CanonicalFrame } from './frame';
import type { FaceRef, FeaturePlan, LoopOut, Op, ProfileOut } from './plan';
import type { EdgeQueryOut } from './blends';
import { shift, type CornerExpr } from './profileParams';

export interface EmitContext {
  frame: CanonicalFrame;
  sourceName: string;
  /** Optional header lines (e.g. the measured fidelity) placed after the banner. */
  headerNotes?: string[];
  /**
   * Place each bore by a point from the profile origin (`hole(face, { at })`)
   * instead of `{ u, v }` from the entry-face centroid, with the entry-face
   * level written as the param that drives it. An outer-dimension edit then
   * keeps every bore where it was in the source frame. Assembly mode uses it
   * so bores stay on the axes they share with other parts.
   */
  anchorHoles?: boolean;
}

export function num(v: number): string {
  const r = Math.round(v * 1000) / 1000;
  if (Object.is(r, -0) || r === 0) return '0';
  return String(r);
}

/**
 * Text from the source file (object, file and STEP product names, error
 * reasons) made safe for a `//` comment: control characters and every JS
 * line terminator become a space, so nothing after them can run as code.
 */
export function commentText(s: string): string {
  let out = '';
  let gap = false;
  for (const ch of s) {
    const c = ch.charCodeAt(0);
    const unsafe = c <= 0x1f || (c >= 0x7f && c <= 0x9f) || c === 0x2028 || c === 0x2029;
    if (unsafe && !gap) out += ' ';
    else if (!unsafe) out += ch;
    gap = unsafe;
  }
  return out;
}

function point(p: readonly number[]): string {
  return `${num(p[0])}, ${num(p[1])}`;
}

function faceQuery(f: FaceRef): string {
  const at = f.byNormal.endsWith('Z') ? 'atZ' : f.byNormal.endsWith('X') ? 'atX' : 'atY';
  const near = f.near ? `, near: [${f.near.map(num).join(', ')}]` : '';
  return `{ byNormal: '${f.byNormal}', ${at}: ${num(f.level)}${near} }`;
}

function pathChain(prims: ProfilePrim[], indent: string): string {
  if (prims.length === 0) return 'path()';
  const lines = [`path()`, `${indent}.moveTo(${point(prims[0].a)})`];
  prims.forEach((p, i) => {
    const last = i === prims.length - 1;
    if (p.kind === 'line') {
      if (!last) lines.push(`${indent}.lineTo(${point(p.b)})`);
    } else {
      const m = arcMidpoint(p);
      lines.push(`${indent}.threePointsArc(${point(p.b)}, ${point(m)})`);
    }
  });
  lines.push(`${indent}.close()`);
  return lines.join('\n');
}

function circleChain(cx: number, cy: number, r: number, indent: string): string {
  return [
    'path()',
    `${indent}.moveTo(${num(cx + r)}, ${num(cy)})`,
    `${indent}.threePointsArc(${num(cx - r)}, ${num(cy)}, ${num(cx)}, ${num(cy + r)})`,
    `${indent}.threePointsArc(${num(cx + r)}, ${num(cy)}, ${num(cx)}, ${num(cy - r)})`,
    `${indent}.close()`,
  ].join('\n');
}

function loopChain(loop: LoopOut, indent: string): string {
  return loop.kind === 'circle' ? circleChain(loop.cx, loop.cy, loop.r, indent) : pathChain(loop.prims, indent);
}

/**
 * A param-driven outline. A rounded corner is a line stopping one radius short
 * of the corner and a tangent arc ending one radius past it, so the radius
 * param and the dimension params stay independent.
 */
function cornersChain(corners: CornerExpr[], indent: string): string {
  const at = (c: CornerExpr, side: 'in' | 'out'): string => {
    if (c.r === undefined) return `${c.x}, ${c.y}`;
    const d = side === 'in' ? [-c.inDir[0], -c.inDir[1]] : c.outDir;
    return `${shift(c.x, c.r, d[0])}, ${shift(c.y, c.r, d[1])}`;
  };
  const lines = ['path()', `${indent}.moveTo(${at(corners[0], 'out')})`];
  const visit = (c: CornerExpr) => {
    lines.push(`${indent}.lineTo(${at(c, 'in')})`);
    if (c.r !== undefined) lines.push(`${indent}.tangentArc(${at(c, 'out')})`);
  };
  corners.slice(1).forEach(visit);
  if (corners[0].r !== undefined) visit(corners[0]);
  lines.push(`${indent}.close()`);
  return lines.join('\n');
}

/** One chain per closed outline of the profile (several for equal bosses). */
function profileChains(p: ProfileOut, indent: string): string[] {
  if (p.kind === 'corners') return [cornersChain(p.corners, indent)];
  return p.centers.map(({ cx, cy }) => [
    'path()',
    `${indent}.moveTo(${shift(cx, p.r, 1)}, ${cy})`,
    `${indent}.threePointsArc(${shift(cx, p.r, -1)}, ${cy}, ${cx}, ${shift(cy, p.r, 1)})`,
    `${indent}.threePointsArc(${shift(cx, p.r, 1)}, ${cy}, ${cx}, ${shift(cy, p.r, -1)})`,
    `${indent}.close()`,
  ].join('\n'));
}

function paramRange(v: number): string {
  const min = Math.max(0.001, Math.round(v * 250) / 1000);
  const max = Math.round(v * 4000) / 1000;
  return `{ min: ${num(min)}, max: ${num(max)} }`;
}

export function emitScript(plan: FeaturePlan, ctx: EmitContext): string {
  const out: string[] = [];
  out.push(`// Reconstructed from ${commentText(ctx.sourceName)} by mesh_to_features.`);
  out.push('// Every dimension was measured from the mesh. Values snapped to a round');
  out.push('// number are listed, with the measured value, in the assumption ledger.');
  out.push('// Face queries pin the measured levels: change a height param and its');
  out.push('// atZ/atX/atY together.');
  for (const note of ctx.headerNotes ?? []) out.push(`// ${commentText(note)}`);
  out.push('');

  for (const p of plan.params) {
    const shown = Math.round(p.measured * 1e4) / 1e4;
    const note = p.snapped && shown !== p.value ? ` // measured ${shown}` : '';
    out.push(`const ${p.name} = param('${p.name}', ${num(p.value)}, ${paramRange(p.value)});${note}`);
  }
  out.push('');

  const body = plan.body;
  if (body.kind === 'revolve') {
    const zNames: string[] = [];
    body.steps.forEach((s, k) => {
      if (k === 0) zNames.push(s.hParam);
      else {
        const zn = `z${k + 1}`;
        out.push(`const ${zn} = ${zNames[k - 1]}.add(${s.hParam});`);
        zNames.push(zn);
      }
    });
    const lines = ['const body = path()', '  .moveTo(0, 0)'];
    body.steps.forEach((s, k) => {
      const zBelow = k === 0 ? '0' : zNames[k - 1];
      lines.push(`  .lineTo(${s.rParam}, ${zBelow})`);
      lines.push(`  .lineTo(${s.rParam}, ${zNames[k]})`);
    });
    lines.push(`  .lineTo(0, ${zNames[zNames.length - 1]})`);
    lines.push('  .close()');
    lines.push('  .revolve();');
    out.push(`// Turned profile (radius, height) revolved about Z.`);
    out.push(...lines);
  } else {
    const zExpr: string[] = [];
    body.blocks.forEach((blk, k) => {
      if (k === 0) zExpr.push('');
      else if (blk.base) zExpr.push(blk.base);
      else if (k === 1) zExpr.push(body.blocks[0].hParam);
      else {
        const zn = `block${k + 1}Base`;
        out.push(`const ${zn} = ${zExpr[k - 1]}.add(${body.blocks[k - 1].hParam});`);
        zExpr.push(zn);
      }
      const varName = body.blocks.length === 1 ? 'body' : `block${k + 1}`;
      const solids = blk.profile
        ? profileChains(blk.profile, '  ').map((c) => `${c}\n  .extrude(${blk.hParam})`)
        : blk.loops.map((loop) => `${loopChain(loop, '  ')}\n  .extrude(${blk.hParam})`);
      const placed = solids.map((s) => (k === 0 ? s : `${s}\n  .translate(0, 0, ${zExpr[k]})`));
      const rounds = blk.rounds === 'arcs' ? ' with tangent corner rounds' : blk.rounds === 'fillet' ? ' (corner rounds are the fillet below)' : '';
      const what = blk.outline === 'literal' ? 'profile in measured coordinates' : `${blk.outline} profile`;
      out.push(`// Block ${k + 1}: ${what}${rounds}, extruded z ${num(blk.z0)} → ${num(blk.z1)}.`);
      if (placed.length === 1) out.push(`const ${varName} = ${placed[0]};`);
      else out.push(`const ${varName} = ${placed[0]}\n  .union(\n${placed.slice(1).map((s) => indentBlock(s, '    ')).join(',\n')},\n  );`);
    });
    if (body.blocks.length > 1) {
      out.push(`const body = block1.union(${body.blocks.slice(1).map((_, i) => `block${i + 2}`).join(', ')});`);
    }
  }
  out.push('');

  const chain: string[] = [];
  const levelOf = ctx.anchorHoles ? levelResolver(plan) : undefined;
  for (const op of plan.ops) chain.push(emitOp(op, levelOf));
  const transform = transformChain(plan, ctx.frame);
  if (chain.length === 0 && transform.length === 0) {
    out.push('return body;');
  } else {
    out.push('return body');
    for (const c of chain) out.push(c);
    for (const t of transform) out.push(t);
    out[out.length - 1] += ';';
  }
  return out.join('\n') + '\n';
}

function indentBlock(s: string, indent: string): string {
  return s
    .split('\n')
    .map((l) => indent + l)
    .join('\n');
}

type HolesOp = Extract<Op, { kind: 'holes' }>;
type CutoutOp = Extract<Op, { kind: 'cutout' }>;
type SubtractCylinderOp = Extract<Op, { kind: 'subtractCylinder' }>;
type FilletOp = Extract<Op, { kind: 'fillet' }>;
type SubtractPrismOp = Extract<Op, { kind: 'subtractPrism' }>;

/** Param expression of a face level, for the bore at `at`; undefined when no expression places that level. */
type LevelOf = (face: FaceRef, at: V3) => string | undefined;

function emitOp(op: Op, levelOf: LevelOf | undefined): string {
  switch (op.kind) {
    case 'holes':
      return levelOf ? emitAnchoredHolesOp(op, levelOf) : emitHolesOp(op);
    case 'cutout':
      return emitCutoutOp(op);
    case 'subtractCylinder':
      return emitSubtractCylinderOp(op);
    case 'fillet':
      return emitFilletOp(op);
    case 'subtractPrism':
      return emitSubtractPrismOp(op);
  }
}

function emitHolesOp(op: HolesOp): string {
  const depth = op.depth === 'through' ? `'through'` : op.depthParam ?? num(op.depth);
  const cb = op.counterbore ? `,\n    counterbore: { diameter: ${op.counterbore.diameterParam}, depth: ${op.counterbore.depthParam} }` : '';
  const where = op.positions.map((p) => `(${p.at.map(num).join(', ')})`).join(' ');
  if (op.positions.length === 1) {
    const p = op.positions[0];
    return [
      `  // ${op.name}: ${op.axis === 'Z' ? 'axial' : `cross (${op.axis})`} bore at ${where}; u/v are from the entry face centroid.`,
      `  .hole(${faceQuery(op.face)}, {`,
      `    u: ${num(p.u)},`,
      `    v: ${num(p.v)},`,
      `    diameter: ${op.diameterParam},`,
      `    depth: ${depth}${cb},`,
      `    name: '${op.name}',`,
      '  })',
    ].join('\n');
  }
  return [
    `  // ${op.name}: ${op.positions.length} ${op.axis === 'Z' ? 'axial' : `cross (${op.axis})`} bores at ${where}; u/v are from the entry face centroid.`,
    `  .holes(${faceQuery(op.face)}, {`,
    '    positions: [',
    ...op.positions.map((p) => `      { u: ${num(p.u)}, v: ${num(p.v)} },`),
    '    ],',
    `    diameter: ${op.diameterParam},`,
    `    depth: ${depth}${cb},`,
    `    name: '${op.name}',`,
    '  })',
  ].join('\n');
}

/**
 * One `hole(face, { at })` per bore. `at` is measured from the profile origin,
 * and the frame transform after it is literal, so the bore keeps its place in
 * the source frame when an outer dimension changes. The face query names only
 * the normal: `at` picks the nearest face with that normal.
 */
function emitAnchoredHolesOp(op: HolesOp, levelOf: LevelOf): string {
  const depth = anchoredDepth(op, levelOf);
  const cb = op.counterbore ? `,\n    counterbore: { diameter: ${op.counterbore.diameterParam}, depth: ${op.counterbore.depthParam} }` : '';
  const k = op.axis === 'X' ? 0 : op.axis === 'Y' ? 1 : 2;
  const where = op.positions.map((p) => `(${p.at.map(num).join(', ')})`).join(' ');
  const what = op.positions.length === 1 ? 'bore' : `${op.positions.length} bores`;
  const lines = [`  // ${op.name}: ${op.axis === 'Z' ? 'axial' : `cross (${op.axis})`} ${what} at ${where}; \`at\` is from the profile origin, so outer-dimension edits keep the bore in place.`];
  op.positions.forEach((p, i) => {
    const at = p.at.map((c, j) => (j === k ? levelOf(op.face, p.at) ?? num(op.face.level) : num(c)));
    lines.push(
      `  .hole({ byNormal: '${op.face.byNormal}' }, {`,
      `    at: [${at.join(', ')}],`,
      `    diameter: ${op.diameterParam},`,
      `    depth: ${depth}${cb},`,
      `    name: '${op.positions.length === 1 ? op.name : `${op.name}_${i + 1}`}',`,
      '  })',
    );
  });
  return lines.join('\n');
}

/**
 * Depth of an anchored bore. A blind bore that ends on a face a param places
 * (a cross bore drilled to the far side of a clevis) runs from face to face:
 * the measured depth plus however far each of the two faces moved. Any other
 * blind bore keeps its depth from the entry face.
 */
function anchoredDepth(op: HolesOp, levelOf: LevelOf): string {
  if (op.depth === 'through') return `'through'`;
  const ends = boreEnds(op.face, op.positions[0].at, op.depth, levelOf);
  if (!ends) return op.depthParam ?? num(op.depth);
  return op.depthParam === undefined ? faceToFaceDepth(ends) : shiftedDepth(op.depthParam, ends);
}

/** Entry and floor of a blind bore that ends on a param-placed face; `entry` / `floor` only for a face a param moves. */
interface BoreEnds {
  /** Drilling direction along the axis: an entry face with outward normal +X drills towards -X. */
  down: 1 | -1;
  level: number;
  bottom: number;
  entry?: string;
  floor?: string;
}

const moving = (e: string | undefined): string | undefined => (e !== undefined && !/^-?\d/.test(e) ? e : undefined);

function boreEnds(face: FaceRef, at: V3, depth: number, levelOf: LevelOf): BoreEnds | undefined {
  const down = face.byNormal.startsWith('-') ? 1 : -1;
  const bottom = face.level + down * depth;
  const floor = levelOf({ byNormal: face.byNormal, level: bottom }, at);
  if (floor === undefined) return undefined;
  const ends: BoreEnds = { down, level: face.level, bottom, entry: moving(levelOf(face, at)), floor: moving(floor) };
  return ends.entry || ends.floor ? ends : undefined;
}

/** `+ (expr - measured)` along `sign`, as a param chain. */
const shiftBy = (expr: string, measured: number, sign: number) => (sign > 0 ? `.add(${expr}).subtract(${num(measured)})` : `.subtract(${expr}).add(${num(measured)})`);

/** The depth param plus however far each param-placed end face moved. */
function shiftedDepth(param: string, e: BoreEnds): string {
  return param + (e.entry ? shiftBy(e.entry, e.level, -e.down) : '') + (e.floor ? shiftBy(e.floor, e.bottom, e.down) : '');
}

/** A literal depth: the distance between the two face expressions. */
function faceToFaceDepth(e: BoreEnds): string {
  const entry = e.entry ?? num(e.level);
  const floor = e.floor ?? num(e.bottom);
  const [far, near] = e.down < 0 ? [entry, floor] : [floor, entry];
  return moving(far) ? `${far}.subtract(${near})` : `${near}.negate().add(${far})`;
}

/**
 * Entry-face levels as the expressions that place those faces: a block's
 * base or top for a Z face, a profile corner coordinate for an X or Y face
 * (from the block whose height holds the bore). A level no expression
 * matches is undefined, and the caller writes it as a literal.
 */
function levelResolver(plan: FeaturePlan): LevelOf {
  const values = new Map(plan.params.map((p) => [p.name, p.value]));
  const zLevels: Array<{ expr: string; value: number }> = [];
  const body = plan.body;
  if (body.kind === 'revolve') {
    let top = 0;
    body.steps.forEach((s, k) => {
      top += values.get(s.hParam) ?? Number.NaN;
      zLevels.push({ expr: k === 0 ? s.hParam : `z${k + 1}`, value: top });
    });
  } else {
    let top = 0;
    body.blocks.forEach((b, k) => {
      const base = k === 0 ? undefined : b.base ?? (k === 1 ? body.blocks[0].hParam : `block${k + 1}Base`);
      top = (b.base ? exprValue(b.base, values) ?? Number.NaN : top) + (values.get(b.hParam) ?? Number.NaN);
      zLevels.push({ expr: base === undefined ? b.hParam : `${base}.add(${b.hParam})`, value: top });
    });
  }
  return (face, at) => {
    const near = (v: number | undefined) => v !== undefined && Math.abs(v - face.level) <= 1e-3;
    if (face.byNormal.endsWith('Z')) {
      if (near(0)) return '0';
      return zLevels.find((z) => near(z.value))?.expr;
    }
    if (body.kind === 'extrude') {
      const key = face.byNormal.endsWith('X') ? 'x' : 'y';
      for (const b of body.blocks) {
        if (b.profile?.kind !== 'corners' || at[2] < b.z0 - 1e-3 || at[2] > b.z1 + 1e-3) continue;
        const hit = b.profile.corners.find((c) => near(exprValue(c[key], values)));
        if (hit) return hit[key];
      }
    }
    return undefined;
  };
}

/** Value of a param expression `head(.add|subtract|multiply|divide(arg)|.negate())*`; undefined for any other form. */
function exprValue(expr: string, values: ReadonlyMap<string, number>): number | undefined {
  const term = (t: string) => (/^-?\d+(\.\d+)?$/.test(t) ? Number(t) : values.get(t));
  const m = /^([\w.-]+?)((?:\.\w+\([\w.-]*\))*)$/.exec(expr);
  if (!m) return undefined;
  let v = term(m[1]);
  for (const call of m[2].matchAll(/\.(\w+)\(([\w.-]*)\)/g)) {
    if (v === undefined) return undefined;
    const arg = call[2] === '' ? undefined : term(call[2]);
    if (call[1] === 'negate' && call[2] === '') v = -v;
    else if (arg === undefined) return undefined;
    else if (call[1] === 'add') v += arg;
    else if (call[1] === 'subtract') v -= arg;
    else if (call[1] === 'multiply') v *= arg;
    else if (call[1] === 'divide') v /= arg;
    else return undefined;
  }
  return v;
}

function emitCutoutOp(op: CutoutOp): string {
  return [
    `  // ${op.name}: pocket entering the face centred at (${op.at.map(num).join(', ')}); profile is face-centroid relative.`,
    `  .cutout(`,
    `    ${pathChain(op.prims, '      ')},`,
    `    { face: ${faceQuery(op.face)}, depth: ${op.depthParam}, name: '${op.name}' },`,
    '  )',
  ].join('\n');
}

function emitSubtractCylinderOp(op: SubtractCylinderOp): string {
  const orient = op.axis === 'Z' ? '' : op.axis === 'X' ? '.rotate([0, 1, 0], 90)' : '.rotate([1, 0, 0], -90)';
  return [
    `  // ${op.name}: bore that no drilling feature can reach, cut as a boolean.`,
    `  .subtract(cylinder(${num(op.length)}, ${num(op.radius)})${orient}.translate(${op.base.map(num).join(', ')}))`,
  ].join('\n');
}

function emitFilletOp(op: FilletOp): string {
  const edgesTotal = op.groups.reduce((n, g) => n + g.edgeCount, 0);
  const head = `  // Constant-radius edge blends measured on the mesh: ${edgesTotal} edge(s) in ${op.groups.length} radius group(s).`;
  if (op.groups.length === 1 && op.groups[0].selectors.length === 1) {
    const g = op.groups[0];
    const sel = g.selectors[0];
    return [head, sel === undefined ? `  .fillet(${g.radiusParam})` : `  .fillet(${g.radiusParam}, ${edgeQuery(sel)})`].join('\n');
  }
  const entries = op.groups.flatMap((g) => g.selectors.map((sel) => `    { edges: ${sel === undefined ? '{}' : edgeQuery(sel)}, radius: ${g.radiusParam} },`));
  return [head, '  .fillet([', ...entries, '  ])'].join('\n');
}

function emitSubtractPrismOp(op: SubtractPrismOp): string {
  return [
    `  // ${op.name}: pocket whose opening is covered by material, cut as a boolean.`,
    `  .subtract(`,
    `    ${pathChain(op.prims, '      ')}`,
    `      .extrude(${num(op.length)})`,
    `      .translate(0, 0, ${num(op.z0)}),`,
    '  )',
  ].join('\n');
}

function edgeQuery(q: EdgeQueryOut): string {
  const parts: string[] = [];
  const vec = (v: readonly number[]) => `[${v.map(num).join(', ')}]`;
  if (q.atZ !== undefined) parts.push(`atZ: ${num(q.atZ)}`);
  if (q.atX !== undefined) parts.push(`atX: ${num(q.atX)}`);
  if (q.atY !== undefined) parts.push(`atY: ${num(q.atY)}`);
  if (q.within) {
    const w = q.within;
    parts.push(
      `within: { xMin: ${num(w.xMin)}, xMax: ${num(w.xMax)}, yMin: ${num(w.yMin)}, yMax: ${num(w.yMax)}, zMin: ${num(w.zMin)}, zMax: ${num(w.zMax)} }`,
    );
  }
  if (q.parallel) parts.push(`parallel: ${vec(q.parallel)}`);
  if (q.perpendicular) parts.push(`perpendicular: ${vec(q.perpendicular)}`);
  if (q.ofCurveType) parts.push(`ofCurveType: '${q.ofCurveType}'`);
  if (q.convex !== undefined) parts.push(`convex: ${q.convex}`);
  if (q.concave !== undefined) parts.push(`concave: ${q.concave}`);
  if (q.tolerance !== undefined) parts.push(`tolerance: ${num(q.tolerance)}`);
  return `{ ${parts.join(', ')} }`;
}

function transformChain(plan: FeaturePlan, frame: CanonicalFrame): string[] {
  const out: string[] = [];
  const o = plan.origin;
  if (o.some((v) => Math.abs(v) >= 5e-4)) {
    out.push(`  // Back into the mesh's frame.`);
    out.push(`  .translate(${o.map(num).join(', ')})`);
  }
  const { axis, degrees } = rotationToAxisAngle([frame.e1, frame.e2, frame.axis]);
  if (Math.abs(degrees) >= 1e-6) {
    const ax = axis.map((v) => Math.round(v * 1e6) / 1e6) as V3;
    if (out.length === 0) out.push(`  // Back into the mesh's frame.`);
    out.push(`  .rotate([${ax.map(num6).join(', ')}], ${num6(degrees)})`);
  }
  return out;
}

function num6(v: number): string {
  const r = Math.round(v * 1e6) / 1e6;
  return Object.is(r, -0) || r === 0 ? '0' : String(r);
}
