// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
// src/agent/reconstruct/assemblyEmit.ts
//
// Compose one `.kcad.ts` assembly from per-part reconstructions. Each
// parametric part's script becomes a function; its params move to the top
// of the file under a part-name prefix (`plate_hole1Diameter`) so names never
// collide, and the function body aliases them back to the names its
// features use. A mesh-fallback part is a faceted `lib.fromSTL` import. A
// recognised clearance fit replaces the round part's radius param with an
// expression of the hole's diameter param and a shared clearance param, so
// editing the hole regenerates the round part. A further bore the same round
// part sits in follows the round part instead: its diameter param becomes an
// expression of the round radius and its own clearance param, so one edit
// regenerates every bore on the pin.

import { commentText, num } from './emit';
import type { AssemblyRelationship } from './assemblyRelations';

export type AssemblyPartSource =
  | { status: 'parametric'; name: string; sourceName: string; script: string; note: string }
  | { status: 'mesh-fallback'; name: string; sourceName: string; stlPath: string; note: string };

/** A shared clearance param linking a hole diameter param to a round part's radius param. */
export interface FitLink {
  /** Param name, e.g. `fit1Clearance`. */
  name: string;
  /**
   * Which side follows: `round-follows-hole` drives the round radius from the
   * hole diameter; `hole-follows-round` drives a further bore's diameter from
   * the round radius (itself fit-driven when the round has a leader fit).
   */
  kind: 'round-follows-hole' | 'hole-follows-round';
  holePart: string;
  /** Unprefixed diameter param of the hole part. */
  holeParam: string;
  roundPart: string;
  /** Unprefixed radius param of the round part. */
  roundParam: string;
  /** hole diameter / 2 - round radius, from the two param values (mm). */
  value: number;
}

export interface AssemblyEmitInput {
  assemblyName: string;
  sourceName: string;
  verdictLine: string;
  parts: AssemblyPartSource[];
  fits: FitLink[];
  relationships: AssemblyRelationship[];
  /** Param prefix per part name, from `paramPrefixes`. */
  prefixes: ReadonlyMap<string, string>;
}

const PARAM_LINE = /^const (\w+) = param\('(\w+)', (.+)\);(.*)$/;

/** A JS string literal; every string the assembly script carries goes through here. */
const lit = (s: string): string => JSON.stringify(s);

/** Prefixed param name: `plate` + `hole1Diameter` -> `plate_hole1Diameter`. */
export function partParamName(prefix: string, param: string): string {
  return `${prefix}_${param}`;
}

/** `param()` names are at most 32 characters. */
const PARAM_NAME_MAX = 32;

/**
 * One param prefix per part: the part name, cut short when a prefixed param
 * would pass the 32-character param-name limit, and made unique; `p<n>` when
 * not even two characters of the name fit.
 */
export function paramPrefixes(parts: Array<{ name: string; params: string[] }>): Map<string, string> {
  const out = new Map<string, string>();
  const used = new Set<string>();
  parts.forEach((part, i) => {
    const longest = Math.max(0, ...part.params.map((p) => p.length));
    const room = PARAM_NAME_MAX - 1 - longest;
    let prefix = part.name.length <= room ? part.name : room >= 2 ? part.name.slice(0, room) : `p${i + 1}`;
    for (let k = 2; used.has(prefix); k++) {
      const tag = `${k}`;
      prefix = room >= 2 + tag.length ? `${part.name.slice(0, room - tag.length)}${tag}` : `p${i + 1}_${k}`;
    }
    used.add(prefix);
    out.set(part.name, prefix);
  });
  return out;
}

function shapeFn(part: string): string {
  return `${part}Shape`;
}

function fitRange(v: number): string {
  return `{ min: 0, max: ${num(Math.max(1, v * 10))} }`;
}

/** The expression a round part's radius takes in the assembly: fit-driven or its prefixed param. */
function roundRadiusExpr(part: string, param: string, fits: FitLink[], prefixes: ReadonlyMap<string, string>): string {
  const leader = fits.find((f) => f.kind === 'round-follows-hole' && f.roundPart === part && f.roundParam === param);
  return leader
    ? `${partParamName(prefixes.get(leader.holePart)!, leader.holeParam)}.divide(2).subtract(${leader.name})`
    : partParamName(prefixes.get(part)!, param);
}

/** Split a single-part script into hoisted (prefixed) param lines and the aliased function body. */
function splitPartScript(part: string, script: string, fits: FitLink[], prefixes: ReadonlyMap<string, string>): { params: string[]; body: string[] } {
  const lines = script.replace(/\n+$/, '').split('\n');
  // Drop the single-part banner: the comment block before the first blank line.
  let start = 0;
  while (start < lines.length && lines[start].startsWith('//')) start++;
  const params: string[] = [];
  const body: string[] = [];
  for (const line of lines.slice(start)) {
    const m = PARAM_LINE.exec(line);
    if (!m) {
      body.push(line);
      continue;
    }
    const [, local, , args, trailing] = m;
    const fit = fits.find((f) => f.kind === 'round-follows-hole' && f.roundPart === part && f.roundParam === local);
    if (fit) {
      body.push(`const ${local} = ${partParamName(prefixes.get(fit.holePart)!, fit.holeParam)}.divide(2).subtract(${fit.name}); // ${fit.name}: follows ${fit.holePart}.${fit.holeParam}`);
      continue;
    }
    const follower = fits.find((f) => f.kind === 'hole-follows-round' && f.holePart === part && f.holeParam === local);
    if (follower) {
      const radius = roundRadiusExpr(follower.roundPart, follower.roundParam, fits, prefixes);
      body.push(`const ${local} = ${radius}.add(${follower.name}).multiply(2); // ${follower.name}: follows ${follower.roundPart}.${follower.roundParam}`);
      continue;
    }
    const prefixed = partParamName(prefixes.get(part)!, local);
    params.push(`const ${prefixed} = param(${lit(prefixed)}, ${args});${trailing}`);
    body.push(`const ${local} = ${prefixed};`);
  }
  while (body.length > 0 && body[0].trim() === '') body.shift();
  return { params, body };
}

function relationshipComment(r: AssemblyRelationship): string {
  switch (r.kind) {
    case 'coaxial': {
      const fit = r.radialClearanceMm === undefined ? '' : `, radial clearance ${num(r.radialClearanceMm)} mm${r.radialClearanceMm < 0 ? ' (interference fit)' : ''}`;
      return `coaxial ${r.a} (${r.surfaceA} Ø${num(r.diameterAMm)}) / ${r.b} (${r.surfaceB} Ø${num(r.diameterBMm)}): axis offset ${num(r.axisOffsetMm)} mm, axial overlap ${num(r.axialOverlapMm)} mm${fit}.`;
    }
    case 'planar-contact':
      return `planar-contact ${r.a} / ${r.b}: normal [${r.normalA.map(num).join(', ')}], gap ${num(r.gapMm)} mm, footprint overlap ${num(r.footprintOverlapMm2)} mm².`;
    case 'clearance':
      if (r.unmeasured) return `clearance ${r.a} / ${r.b}: not measured (${r.unmeasured}).`;
      return r.interference
        ? `clearance ${r.a} / ${r.b}: INTERFERENCE, overlap volume ${num(r.overlapVolumeMm3 ?? 0)} mm³.`
        : `clearance ${r.a} / ${r.b}: min distance ${num(r.minDistanceMm ?? 0)} mm.`;
  }
}

export function emitAssemblyScript(input: AssemblyEmitInput): string {
  const out: string[] = [];
  out.push(`// Assembly reconstructed from ${commentText(input.sourceName)} by mesh_to_features (assembly mode).`);
  out.push(`// ${commentText(input.verdictLine)}`);
  out.push('// Every part keeps the source frame: a parametric part ends with the transform');
  out.push('// back into it, a mesh-fallback part is the source facets. Params are prefixed');
  out.push('// with the part name. The relationships at the end are MEASURED, not mates:');
  out.push('// add connectors and mates where the design needs them.');
  out.push('');
  const fns: string[] = [];
  for (const part of input.parts) {
    out.push(`// ${part.name}${part.sourceName !== part.name ? ` (source object '${commentText(part.sourceName)}')` : ''}: ${part.status} — ${commentText(part.note)}`);
    if (part.status === 'parametric') {
      const { params, body } = splitPartScript(part.name, part.script, input.fits, input.prefixes);
      out.push(...params);
      fns.push(`function ${shapeFn(part.name)}() {`, ...body.map((l) => (l === '' ? '' : `  ${l}`)), '}', '');
    }
  }
  for (const fit of input.fits) {
    out.push(
      `const ${fit.name} = param(${lit(fit.name)}, ${num(fit.value)}, ${fitRange(fit.value)}); // radial clearance of ${fit.roundPart} in ${fit.holePart}.${fit.holeParam}${fit.kind === 'hole-follows-round' ? `, ${fit.holePart}.${fit.holeParam} follows ${fit.roundPart}.${fit.roundParam}` : ''}`,
    );
  }
  out.push('');
  out.push(...fns);
  out.push(`const asm = assembly(${lit(input.assemblyName)});`);
  for (const part of input.parts) {
    if (part.status === 'parametric') out.push(`asm.part(${lit(part.name)}, ${shapeFn(part.name)}());`);
    else out.push(`asm.part(${lit(part.name)}, await lib.fromSTL(${lit(part.stlPath)})); // faceted mesh, not editable features`);
  }
  if (input.relationships.length > 0) {
    out.push('');
    out.push('// Measured relationships (not mates):');
    for (const r of input.relationships) out.push(`// - ${commentText(relationshipComment(r))}`);
  }
  out.push('');
  out.push('return asm.model();');
  return out.join('\n') + '\n';
}
