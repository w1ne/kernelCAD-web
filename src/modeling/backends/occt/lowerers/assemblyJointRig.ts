// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import type { SceneBackendPart } from '../../../../kernel/backends/sceneBackend';
import {
  invertRigidMatrix,
  multiplyMatrices,
  type RigConnector,
  type RigMate,
  type SolvedRigAssembly,
} from '../../../../kernel/export/rigHierarchy';
import type { FeatureId, Vec3 } from '../../../../shared/intent/types';
import type { AssemblyJointStored } from '../../../capture/assembly';
import type { NumericPoses } from '../../../capture/forwardKinematics';
import type { MateCouplingRecord } from '../../../mates/coupledPoses';
import type { MateRecord } from '../../../mates/mate';
import type { ResolvedMatePart } from '../../../mates/solver';

/** Part names are author strings, so a connector index must never inherit
 *  `Object.prototype` keys (`constructor`, `toString`, `__proto__`, ...). */
function emptyConnectorIndex(): Record<string, RigConnector[]> {
  return Object.create(null) as Record<string, RigConnector[]>;
}

/** Preserve the exact connector frames and rest transforms used by mate FK. */
export function buildMateSceneRig(
  sceneParts: readonly SceneBackendPart[],
  resolvedParts: readonly ResolvedMatePart[] | undefined,
  mates: readonly MateRecord[] | undefined,
  poses: NumericPoses | undefined,
  couplings: readonly MateCouplingRecord[],
): SolvedRigAssembly | undefined {
  if (resolvedParts === undefined || mates === undefined) return undefined;
  const connectorsByPartName: Record<string, RigConnector[]> = Object.create(null) as Record<string, RigConnector[]>;
  for (const part of resolvedParts) {
    connectorsByPartName[part.name] = part.connectors.flatMap((connector) => {
      if (connector.origin.kind !== 'vec3') return [];
      return [{
        name: connector.name,
        type: connector.type,
        origin: connector.origin.value,
        ...(connector.axis !== undefined ? { axis: connector.axis } : {}),
        ...(connector.normal !== undefined ? { normal: connector.normal } : {}),
      }];
    });
  }
  const restPoses = poses ?? {};
  const couplingByDriven = new Map(couplings.map((coupling) => [coupling.driven, coupling]));
  const rigMates: RigMate[] = mates.map((mate) => {
    const coupling = couplingByDriven.get(mate.name);
    return {
      name: mate.name,
      type: mate.type,
      a: mate.a,
      b: mate.b,
      ...(typeof restPoses[mate.name] === 'number' ? { pose: restPoses[mate.name] as number } : {}),
      ...(mate.limitsDeg !== undefined ? { limitsDeg: mate.limitsDeg } : {}),
      ...(mate.limitsMm !== undefined ? { limitsMm: mate.limitsMm } : {}),
      ...(coupling !== undefined ? { coupling: { source: coupling.source, ratio: coupling.ratio } } : {}),
    };
  });
  return {
    groundedPart: resolvedParts[0]?.name ?? sceneParts[0]!.name,
    parts: sceneParts.map((part) => ({ name: part.name, worldTransform: part.worldTransform.toMat4() })),
    mates: rigMates,
    connectorsByPartName,
  };
}

/** Rig mate type for each stored joint kind.
 *
 *  `fixed` and `ball` joints have no scalar articulation, but they still
 *  define hierarchy: a chain `base -revolute-> arm -fixed-> gripper` must
 *  nest the gripper under the arm, otherwise the child is exported as an
 *  independent root that stops following its parent. Mapping them onto the
 *  nesting mate types keeps the tree intact — `rigHierarchy` already knows
 *  how to nest and how to warn for types glTF pivots cannot express. */
const JOINT_RIG_MATE_TYPE: Record<AssemblyJointStored['kind'], RigMate['type']> = {
  revolute: 'revolute',
  prismatic: 'prismatic',
  fixed: 'fastened',
  ball: 'ball',
};

/** Mate types whose rest pose / limits are scalar and need connector frames. */
function isArticulatedRigMate(type: RigMate['type']): boolean {
  return type === 'revolute' || type === 'prismatic' || type === 'cylindrical';
}

/** Rig payload for a solved assembly, built from both authoring surfaces.
 *
 *  `a.mate(...)` produces mate records; `a.revolute(...)` / `a.prismatic(...)`
 *  record `assemblyJoint` features and no mates at all, so the mate rig never
 *  ran for them and GLB export baked a rig-less scene, silently dropping every
 *  authored `limitsDeg` / `limitsMm` (issue #1986). The rig is the union of
 *  both surfaces: every mate edge and every joint edge is appended, and mate
 *  edges come first only because they are laid into the BFS adjacency first.
 *  A pair covered by both surfaces therefore closes a loop and the rig builder
 *  reports it, so a hybrid assembly keeps both its mate poses and its joint
 *  limits. */
export function resolveSceneRig(args: {
  readonly sceneParts: readonly SceneBackendPart[];
  readonly resolvedMateParts: readonly ResolvedMatePart[] | undefined;
  readonly resolvedMates: readonly MateRecord[] | undefined;
  readonly resolvedMatePoses: NumericPoses | undefined;
  readonly mateCouplings: readonly MateCouplingRecord[];
  readonly joints: readonly AssemblyJointStored[];
  readonly numericPoses: NumericPoses;
  readonly partNameById: ReadonlyMap<FeatureId, string>;
}): SolvedRigAssembly | undefined {
  const mateRig = buildMateSceneRig(
    args.sceneParts, args.resolvedMateParts, args.resolvedMates, args.resolvedMatePoses, args.mateCouplings,
  );
  const jointRig = collectJointRigEdges(args.sceneParts, args.joints, args.numericPoses, args.partNameById);
  if (jointRig === undefined) return mateRig;
  const groundedPart = mateRig?.groundedPart ?? args.sceneParts[0]!.name;
  const connectorsByPartName = emptyConnectorIndex();
  for (const [partName, connectors] of Object.entries(mateRig?.connectorsByPartName ?? {})) {
    connectorsByPartName[partName] = [...connectors];
  }
  for (const [partName, connectors] of Object.entries(jointRig.connectorsByPartName)) {
    connectorsByPartName[partName] = [...(connectorsByPartName[partName] ?? []), ...connectors];
  }
  return {
    groundedPart,
    parts: args.sceneParts.map((part) => ({ name: part.name, worldTransform: part.worldTransform.toMat4() })),
    mates: [...(mateRig?.mates ?? []), ...jointRig.mates],
    connectorsByPartName,
  };
}

/** One synthetic axis connector per articulated joint end plus a rig mate
 *  carrying the authored limits, mirroring what the mate path produces. */
function collectJointRigEdges(
  sceneParts: readonly SceneBackendPart[],
  joints: readonly AssemblyJointStored[],
  poses: NumericPoses,
  partNameById: ReadonlyMap<FeatureId, string>,
): { mates: RigMate[]; connectorsByPartName: Record<string, RigConnector[]> } | undefined {
  const connectorsByPartName = emptyConnectorIndex();
  const worldByName = new Map<string, readonly number[]>();
  for (const part of sceneParts) worldByName.set(part.name, part.worldTransform.toMat4());
  const rigMates: RigMate[] = [];
  for (const joint of joints) {
    const edge = jointRigEdge(joint, poses[joint.name], worldByName, partNameById);
    if (edge === undefined) continue;
    for (const [partName, connector] of edge.connectors) (connectorsByPartName[partName] ??= []).push(connector);
    rigMates.push(edge.mate);
  }
  if (rigMates.length === 0) return undefined;
  return { mates: rigMates, connectorsByPartName };
}

/** Rig mate for one stored joint plus the connectors its pivot needs, or
 *  `undefined` when the joint's parts are not both in the exported scene. */
function jointRigEdge(
  joint: AssemblyJointStored,
  pose: NumericPoses[string] | undefined,
  worldByName: ReadonlyMap<string, readonly number[]>,
  partNameById: ReadonlyMap<FeatureId, string>,
): { mate: RigMate; connectors: Array<[string, RigConnector]> } | undefined {
  const parentName = partNameById.get(joint.parentPartId);
  const childName = partNameById.get(joint.childPartId);
  if (parentName === undefined || childName === undefined) return undefined;
  const parentWorld = worldByName.get(parentName);
  const childWorld = worldByName.get(childName);
  if (parentWorld === undefined || childWorld === undefined) return undefined;
  const type = JOINT_RIG_MATE_TYPE[joint.kind];
  const connectorName = `__joint_${joint.name}`;
  const pair = isArticulatedRigMate(type)
    ? jointConnectorPair(connectorName, joint, parentWorld, childWorld)
    : undefined;
  // An articulated joint with no invertible child frame has no resolvable
  // connector pair; emitting the mate alone would throw "has no resolved
  // connector" inside rigHierarchy, so drop the edge instead.
  if (isArticulatedRigMate(type) && pair === undefined) return undefined;
  const mate = buildJointRigMate(joint, type, pose, `${parentName}.${connectorName}`, `${childName}.${connectorName}`);
  const connectors: Array<[string, RigConnector]> =
    pair === undefined ? [] : [[parentName, pair[0]], [childName, pair[1]]];
  return { mate, connectors };
}

/** Rig mate payload; per-kind gating keeps scalar fields off non-scalar mates. */
function buildJointRigMate(
  joint: AssemblyJointStored,
  type: RigMate['type'],
  pose: NumericPoses[string] | undefined,
  a: string,
  b: string,
): RigMate {
  return {
    name: joint.name,
    type,
    a,
    b,
    ...(isArticulatedRigMate(type) && typeof pose === 'number' ? { pose } : {}),
    ...(joint.limitsDeg !== undefined && type === 'revolute' ? { limitsDeg: joint.limitsDeg } : {}),
    ...(joint.limitsMm !== undefined && type === 'prismatic' ? { limitsMm: joint.limitsMm } : {}),
  };
}

/** The parent-frame and child-frame connector for one articulated joint, or
 *  `undefined` when the child frame cannot be inverted. */
function jointConnectorPair(
  connectorName: string,
  joint: AssemblyJointStored,
  parentWorld: readonly number[],
  childWorld: readonly number[],
): [RigConnector, RigConnector] | undefined {
  const axis = (joint.axis ?? [0, 0, 1]) as Vec3;
  // Same physical pivot expressed in the child frame, so a reverse rig
  // traversal does not assume the two part frames coincide.
  const childOrigin = pivotInLocalFrame(parentWorld, childWorld, joint.origin);
  if (childOrigin === undefined) return undefined;
  // FK builds the child frame as parent·T(origin)·R(axis, θ) (or
  // parent·T(origin)·T(d·axis)), neither of which rotates the axis, so the
  // child connector legitimately reuses the parent-frame axis vector.
  return [
    { name: connectorName, type: 'axis', origin: joint.origin, axis },
    { name: connectorName, type: 'axis', origin: childOrigin, axis },
  ];
}

/** Express a point authored in the parent frame inside the child frame. */
function pivotInLocalFrame(
  parentWorld: readonly number[] | undefined,
  childWorld: readonly number[] | undefined,
  point: Vec3,
): Vec3 | undefined {
  if (parentWorld === undefined || childWorld === undefined) return undefined;
  const worldPoint = multiplyMatrices(parentWorld, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, point[0], point[1], point[2], 1]);
  const inv = invertRigidMatrix(childWorld);
  const x = worldPoint[12]!;
  const y = worldPoint[13]!;
  const z = worldPoint[14]!;
  return [
    inv[0]! * x + inv[4]! * y + inv[8]! * z + inv[12]!,
    inv[1]! * x + inv[5]! * y + inv[9]! * z + inv[13]!,
    inv[2]! * x + inv[6]! * y + inv[10]! * z + inv[14]!,
  ];
}
