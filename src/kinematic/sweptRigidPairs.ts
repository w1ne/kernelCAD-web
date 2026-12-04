// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors

import type { Assembly } from '../modeling/capture/assembly';
import { parseConnectorRef } from '../modeling/mates/mate';
import { solverGroundedParts } from '../modeling/mates/solverRoot';
import { pairKey } from './sweptOverlapRefine';

/** Pairs structurally fixed in the solver's spanning forest. Hybrid and
 * connect-placed models return no candidates: their placement inheritance
 * differs from the mate/joint forest. */
export function sweptRigidPairs(arm: Assembly): Set<string> {
  const parts = arm.__parts();
  const mates = arm.__mates();
  const joints = arm.__joints();
  if ((mates.length && joints.length) || parts.some((part) => part.connectParentId !== undefined)) return new Set();
  const names = parts.map((p) => p.name);
  const parent = new Map(names.map((name) => [name, name]));
  const root = (name: string): string => {
    let node = name;
    while (parent.get(node) !== node) node = parent.get(node)!;
    return node;
  };
  const join = (a: string, b: string): void => { parent.set(root(a), root(b)); };
  const roots = mates.length ? mateRoots(arm, names, join) : jointRoots(arm, names, join);
  if (roots === undefined) return new Set();
  for (const name of roots.slice(1)) join(roots[0], name);
  const pairs = new Set<string>();
  for (let i = 0; i < names.length; i++) {
    for (let j = i + 1; j < names.length; j++) {
      if (root(names[i]) === root(names[j])) pairs.add(pairKey(names[i], names[j]));
    }
  }
  return pairs;
}

type Join = (a: string, b: string) => void;
type MateEdge = { other: string; name: string; rigid: boolean };

/** Follow the same breadth-first spanning forest as the mate solver. */
function mateRoots(arm: Assembly, names: string[], join: Join): string[] | undefined {
  const graph = new Map(names.map((name) => [name, [] as MateEdge[]]));
  for (const mate of arm.__mates()) {
    const a = parseConnectorRef(mate.a).partName;
    const b = parseConnectorRef(mate.b).partName;
    if (!graph.has(a) || !graph.has(b)) return undefined;
    graph.get(a)!.push({ other: b, name: mate.name, rigid: mate.type === 'fastened' });
    graph.get(b)!.push({ other: a, name: mate.name, rigid: mate.type === 'fastened' });
  }
  const roots: string[] = [];
  const seen = new Set<string>();
  const edges = new Set<string>();
  let next = solverGroundedParts(arm.__parts(), arm.__virtualJoints()).map((p) => p.name);
  while (next.length) {
    const queue = [...next];
    for (const name of next) { roots.push(name); seen.add(name); }
    for (let i = 0; i < queue.length; i++) {
      const name = queue[i];
      for (const edge of graph.get(name)!) {
        if (edges.has(edge.name)) continue;
        edges.add(edge.name);
        if (seen.has(edge.other)) continue; // loop closure, not part of the solver tree
        seen.add(edge.other);
        queue.push(edge.other);
        if (edge.rigid) join(name, edge.other);
      }
    }
    const unvisited = names.find((name) => !seen.has(name));
    next = unvisited === undefined ? [] : [unvisited];
  }
  return roots;
}

/** The joint solver selects the first parent joint for each child. */
function jointRoots(arm: Assembly, names: string[], join: Join): string[] | undefined {
  const byId = new Map(arm.__parts().map((p) => [p.id, p.name]));
  const children = new Set<string>();
  for (const joint of arm.__joints()) {
    const a = byId.get(joint.parentPartId);
    const b = byId.get(joint.childPartId);
    if (a === undefined || b === undefined) return undefined;
    if (children.has(b)) continue; // loop-closure joint
    children.add(b);
    if (joint.kind === 'fixed') join(a, b);
  }
  const roots = names.filter((name) => !children.has(name));
  return names.length && !roots.length ? undefined : roots;
}
