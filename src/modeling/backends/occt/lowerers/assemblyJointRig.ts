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

/** Rig payload for a solved assembly: the mate solve when it produced one,
 *  otherwise the joint tree.
 *
 *  `a.revolute(...)` / `a.prismatic(...)` record `assemblyJoint` features and
 *  no mate records, so the mate rig never ran for them. GLB export then saw
 *  `mates.length === 0` and baked a rig-less scene, silently dropping every
 *  authored `limitsDeg` / `limitsMm` (issue #1986). */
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
  if (mateRig !== undefined) return mateRig;
  return buildJointSceneRig(args.sceneParts, args.joints, args.numericPoses, args.partNameById);
}

/** One synthetic axis connector per joint end plus a rig mate carrying the
 *  authored limits, mirroring what the mate path produces. */
function buildJointSceneRig(
  sceneParts: readonly SceneBackendPart[],
  joints: readonly AssemblyJointStored[],
  poses: NumericPoses,
  partNameById: ReadonlyMap<FeatureId, string>,
): SolvedRigAssembly | undefined {
  const connectorsByPartName: Record<string, RigConnector[]> = Object.create(null) as Record<string, RigConnector[]>;
  const worldByName = new Map<string, readonly number[]>();
  for (const part of sceneParts) {
    connectorsByPartName[part.name] = [];
    worldByName.set(part.name, part.worldTransform.toMat4());
  }
  const rigMates: RigMate[] = [];
  for (const joint of joints) {
    if (joint.kind !== 'revolute' && joint.kind !== 'prismatic') continue;
    const parentName = partNameById.get(joint.parentPartId);
    const childName = partNameById.get(joint.childPartId);
    if (parentName === undefined || childName === undefined) continue;
    const parentConnectors = connectorsByPartName[parentName];
    const childConnectors = connectorsByPartName[childName];
    if (parentConnectors === undefined || childConnectors === undefined) continue;
    const connectorName = `__joint_${joint.name}`;
    const axis = (joint.axis ?? [0, 0, 1]) as Vec3;
    parentConnectors.push({ name: connectorName, type: 'axis', origin: joint.origin, axis });
    // Same physical pivot expressed in the child frame, so a reverse rig
    // traversal does not assume the two part frames coincide.
    const childOrigin = pivotInLocalFrame(
      worldByName.get(parentName), worldByName.get(childName), joint.origin,
    );
    if (childOrigin !== undefined) {
      childConnectors.push({ name: connectorName, type: 'axis', origin: childOrigin, axis });
    }
    const pose = poses[joint.name];
    rigMates.push({
      name: joint.name,
      type: joint.kind,
      a: `${parentName}.${connectorName}`,
      b: `${childName}.${connectorName}`,
      ...(typeof pose === 'number' ? { pose } : {}),
      ...(joint.limitsDeg !== undefined ? { limitsDeg: joint.limitsDeg } : {}),
      ...(joint.limitsMm !== undefined ? { limitsMm: joint.limitsMm } : {}),
    });
  }
  if (rigMates.length === 0) return undefined;
  return {
    groundedPart: sceneParts[0]!.name,
    parts: sceneParts.map((part) => ({ name: part.name, worldTransform: part.worldTransform.toMat4() })),
    mates: rigMates,
    connectorsByPartName,
  };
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
