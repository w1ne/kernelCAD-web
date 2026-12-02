// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
// src/agent/reconstruct/meshObjects.ts
//
// Split a multi-object mesh file into named triangle soups for the assembly
// mode of `mesh_to_features`. OBJ objects come from `o <name>` statements
// (what a Blender OBJ export writes), or from `g <name>` groups when the file
// has no `o`. 3MF objects come from the build items, with the item and
// component transforms applied, so every part keeps its placement in the
// build frame. Pure TypeScript, like `meshIO.ts`.

import { unzipSync } from 'fflate';
import { attribute, XML_TAG_ATTRIBUTES } from '../../kernel/backends/occt/import3mfPackage';
import { MeshParseError, type MeshFormat, type TriangleSoup } from './meshIO';

export interface NamedSoup {
  /** Object label from the source file. */
  sourceName: string;
  /** Identifier-safe, unique name used for the part and its param prefix. */
  name: string;
  soup: TriangleSoup;
}

/** Split OBJ or 3MF bytes into one soup per named object. STL has no objects, so it returns one. */
export function splitMeshObjects(bytes: Uint8Array, format: MeshFormat): NamedSoup[] {
  switch (format) {
    case 'obj':
      return nameAll(splitObj(new TextDecoder().decode(bytes)));
    case '3mf':
      return nameAll(split3mf(bytes));
    case 'stl':
      throw new MeshParseError('An STL file holds one unnamed triangle set; assembly mode needs an OBJ, a 3MF or a STEP file with named objects.');
  }
}

/** A JavaScript identifier made from a part name: `Clevis.001` -> `clevis_001`. */
export function sanitizePartName(raw: string): string {
  let s = raw.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  if (s === '') s = 'part';
  if (/^[0-9]/.test(s)) s = `p${s}`;
  return s.charAt(0).toLowerCase() + s.slice(1);
}

function nameAll(objects: Array<{ sourceName: string; soup: TriangleSoup }>): NamedSoup[] {
  const used = new Set<string>();
  return objects.map((o) => {
    const base = sanitizePartName(o.sourceName);
    let name = base;
    for (let k = 2; used.has(name); k++) name = `${base}_${k}`;
    used.add(name);
    return { ...o, name };
  });
}

/** Face vertex indices (0-based) of one `f` line; negative indices count back from the last vertex. */
function faceIndices(line: string, vertexCount: number): number[] {
  return line
    .split(/\s+/)
    .slice(1)
    .map((tok) => {
      const i = parseInt(tok.split('/')[0], 10);
      return i < 0 ? vertexCount + i : i - 1;
    });
}

/** Vertices and per-object fan-triangulated faces of an OBJ, split on `key` statements. */
function readObjObjects(lines: string[], key: 'o' | 'g'): { verts: number[]; faces: Map<string, number[]> } {
  const verts: number[] = [];
  const faces = new Map<string, number[]>();
  let current = 'object';
  for (const line of lines) {
    if (line.startsWith(`${key} `)) {
      current = line.slice(2).trim() || 'object';
    } else if (line.startsWith('v ')) {
      const p = line.split(/\s+/);
      verts.push(Number(p[1]), Number(p[2]), Number(p[3]));
    } else if (line.startsWith('f ')) {
      const idx = faceIndices(line, verts.length / 3);
      let tris = faces.get(current);
      if (!tris) faces.set(current, (tris = []));
      for (let k = 1; k + 1 < idx.length; k++) tris.push(idx[0], idx[k], idx[k + 1]);
    }
  }
  return { verts, faces };
}

function splitObj(text: string): Array<{ sourceName: string; soup: TriangleSoup }> {
  const lines = text.split(/\r?\n/).map((l) => l.trim());
  // Blender writes `o` per object and `g` only for optional groups; split on
  // `o` when the file has any, else on `g`.
  const { verts, faces } = readObjObjects(lines, lines.some((l) => /^o\s/.test(l)) ? 'o' : 'g');
  const vCount = verts.length / 3;
  if (verts.some((c) => !Number.isFinite(c))) throw new MeshParseError('OBJ parse failed — a vertex has a non-numeric coordinate.');
  const out: Array<{ sourceName: string; soup: TriangleSoup }> = [];
  for (const [sourceName, tris] of faces) {
    if (tris.length === 0) continue;
    if (tris.some((i) => !(i >= 0 && i < vCount))) {
      throw new MeshParseError(`OBJ parse failed — object '${sourceName}' has a face that references a missing vertex.`);
    }
    const positions = new Float64Array(tris.length * 3);
    for (let i = 0; i < tris.length; i++) {
      for (let k = 0; k < 3; k++) positions[i * 3 + k] = verts[tris[i] * 3 + k];
    }
    out.push({ sourceName, soup: { positions, format: 'obj', unitDeclared: false } });
  }
  if (out.length === 0) throw new MeshParseError('OBJ parse failed — no faces.');
  return out;
}

const UNIT_TO_MM: Record<string, number> = {
  micron: 0.001,
  millimeter: 1,
  centimeter: 10,
  inch: 25.4,
  foot: 304.8,
  meter: 1000,
};

/** Row-vector affine transform as 3MF writes it: m00 m01 m02 m10 m11 m12 m20 m21 m22 m30 m31 m32. */
type Affine = number[];
const IDENTITY: Affine = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];

function parseAffine(attr: string): Affine {
  const value = attribute(attr, 'transform');
  if (value === undefined) return IDENTITY;
  const v = value.trim().split(/\s+/).map(Number);
  if (v.length !== 12 || v.some((x) => !Number.isFinite(x))) throw new MeshParseError('3MF parse failed — a transform is not 12 numbers.');
  return v;
}

/** `a` then `b` (row vectors: p · A · B). */
function compose(a: Affine, b: Affine): Affine {
  const r = (i: number, j: number, m: Affine) => m[i * 3 + j];
  const out: number[] = [];
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 3; j++) {
      let s = i === 3 ? r(3, j, b) : 0;
      for (let k = 0; k < 3; k++) s += r(i, k, a) * r(k, j, b);
      out.push(s);
    }
  }
  return out;
}

interface ObjectDef {
  name?: string;
  verts: number[];
  tris: number[];
  components: Array<{ id: string; transform: Affine }>;
}

const XML_ENTITIES: Record<string, string> = { amp: '&', apos: "'", gt: '>', lt: '<', quot: '"' };
const XML_CHAR = /^[\t\n\r -\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]$/u;

/** Decode the label once so an escaped literal such as `&amp;lt;` stays `&lt;`. */
function decode3mfName(value: string): string {
  return value.replace(/&(amp|apos|gt|lt|quot|#\d+|#x[\da-fA-F]+);/g, (reference, entity: string) => {
    if (!entity.startsWith('#')) return XML_ENTITIES[entity];
    const code = entity.startsWith('#x') ? parseInt(entity.slice(2), 16) : parseInt(entity.slice(1), 10);
    if (code > 0x10ffff) return reference;
    const char = String.fromCodePoint(code);
    return XML_CHAR.test(char) ? char : reference;
  });
}

function parseObjects(xml: string): Map<string, ObjectDef> {
  const defs = new Map<string, ObjectDef>();
  const objectRe = new RegExp(String.raw`<object\b(${XML_TAG_ATTRIBUTES})>([\s\S]*?)</object>`, 'g');
  let obj: RegExpExecArray | null;
  while ((obj = objectRe.exec(xml)) !== null) {
    const id = attribute(obj[1], 'id');
    if (id === undefined) continue;
    const body = obj[2];
    const verts: number[] = [];
    const tris: number[] = [];
    for (const v of body.matchAll(/<vertex\b([^>]*)\/?>/g)) {
      verts.push(Number(attribute(v[1], 'x')), Number(attribute(v[1], 'y')), Number(attribute(v[1], 'z')));
    }
    for (const t of body.matchAll(/<triangle\b([^>]*)\/?>/g)) {
      tris.push(Number(attribute(t[1], 'v1')), Number(attribute(t[1], 'v2')), Number(attribute(t[1], 'v3')));
    }
    const components: ObjectDef['components'] = [];
    for (const c of body.matchAll(/<component\b([^>]*)\/?>/g)) {
      if (attribute(c[1], 'p:path') !== undefined) throw new MeshParseError('3MF parse failed — components in other model parts (p:path) are not read in assembly mode.');
      const ref = attribute(c[1], 'objectid');
      if (ref !== undefined) components.push({ id: ref, transform: parseAffine(c[1]) });
    }
    const name = attribute(obj[1], 'name');
    defs.set(id, { ...(name ? { name: decode3mfName(name) } : {}), verts, tris, components });
  }
  return defs;
}

function flatten(defs: Map<string, ObjectDef>, id: string, transform: Affine, out: number[], depth: number): void {
  const def = defs.get(id);
  if (!def) throw new MeshParseError(`3MF parse failed — the build references a missing object id ${id}.`);
  if (depth > 16) throw new MeshParseError('3MF parse failed — components nest more than 16 levels.');
  const vCount = def.verts.length / 3;
  for (const i of def.tris) {
    if (!(i >= 0 && i < vCount)) throw new MeshParseError('3MF parse failed — a triangle references a missing vertex.');
    const x = def.verts[i * 3], y = def.verts[i * 3 + 1], z = def.verts[i * 3 + 2];
    for (let j = 0; j < 3; j++) out.push(x * transform[j] + y * transform[3 + j] + z * transform[6 + j] + transform[9 + j]);
  }
  for (const c of def.components) flatten(defs, c.id, compose(c.transform, transform), out, depth + 1);
}

function split3mf(bytes: Uint8Array): Array<{ sourceName: string; soup: TriangleSoup }> {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes);
  } catch {
    throw new MeshParseError('3MF parse failed — the file is not a valid zip archive.');
  }
  const modelName = Object.keys(files).find((n) => n.toLowerCase().endsWith('.model'));
  if (!modelName) throw new MeshParseError('3MF parse failed — no 3D/*.model part in the archive.');
  const xml = new TextDecoder().decode(files[modelName]);
  const modelTag = new RegExp(String.raw`<model\b(${XML_TAG_ATTRIBUTES})>`, 'i').exec(xml)?.[1] ?? '';
  const unit = attribute(modelTag, 'unit') ?? 'millimeter';
  const scale = UNIT_TO_MM[unit] ?? 1;
  const unitScale: Affine = [scale, 0, 0, 0, scale, 0, 0, 0, scale, 0, 0, 0];
  const defs = parseObjects(xml);
  const items = [...xml.matchAll(/<item\b([^>]*)\/?>/g)].map((m) => ({ id: attribute(m[1], 'objectid'), transform: parseAffine(m[1]) }));
  const out: Array<{ sourceName: string; soup: TriangleSoup }> = [];
  for (const item of items) {
    if (item.id === undefined) continue;
    const coords: number[] = [];
    flatten(defs, item.id, compose(item.transform, unitScale), coords, 0);
    if (coords.length === 0) continue;
    if (coords.some((c) => !Number.isFinite(c))) throw new MeshParseError('3MF parse failed — a vertex has a non-numeric coordinate.');
    out.push({
      sourceName: defs.get(item.id)?.name ?? `object${item.id}`,
      soup: { positions: Float64Array.from(coords), format: '3mf', unitDeclared: true, unit },
    });
  }
  if (out.length === 0) throw new MeshParseError('3MF parse failed — the build holds no mesh triangles.');
  return out;
}

/** Binary STL bytes for a soup (float32, zero normals): the mesh-fallback part file. */
export function soupToBinaryStl(soup: TriangleSoup): Uint8Array {
  const n = soup.positions.length / 9;
  const buf = new Uint8Array(84 + n * 50);
  const view = new DataView(buf.buffer);
  const header = 'kernelCAD mesh_to_features assembly mesh-fallback part';
  for (let i = 0; i < header.length; i++) buf[i] = header.charCodeAt(i);
  view.setUint32(80, n, true);
  for (let t = 0; t < n; t++) {
    const base = 84 + t * 50 + 12;
    for (let k = 0; k < 9; k++) view.setFloat32(base + k * 4, soup.positions[t * 9 + k], true);
  }
  return buf;
}
