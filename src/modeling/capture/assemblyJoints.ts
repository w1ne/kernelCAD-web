// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import { KernelError } from '../../shared/intent/kernelError';
import { invalidArgs } from '../../shared/intent/invalidArgs';
import { formatScalarForError, isValidVec3 } from '../../shared/intent/types';
import { parseConnectorRef, type AdhesiveMateMetadata, type FastenerMateMetadata, type FitMateMetadata, type MateCapacity, type MateLimitInputRange, type MateLimitRange, type MateLoadLimit, type MatePose, type MateRecord } from '../mates/mate';
import { adhesiveRecordOf, fastenerRecordOf, fitRecordOf, validateAdhesiveMateMetadata, validateFastenerMateMetadata, type FastenerMateOptionsFields } from './assemblyMateFastener';
import type { Connector } from '../mates/connector';
import { isCompatiblePair, type MateType } from '../mates/mateTypes';
import {
  TENDON_DEFAULT_COIL_DIAMETER_MM,
  TENDON_DEFAULT_COIL_TURNS,
  TENDON_DEFAULT_VISUAL_DIAMETER_MM,
  TENDON_DEFAULT_VISUAL_STYLE,
  type TendonOptions,
  type TendonWrapRef,
} from '../mates/tendon';
import {
  normalizeTendonActuator,
  normalizeTendonProfile,
  resolveTendonVia,
} from './assemblyTendonRoute';
import { cleanPbrMaterial } from './proxyMaterial';
import { validateWorkspaceTargetOpts, type WorkspaceTargetOpts } from '../mates/workspaceTarget';
import { assertMateOptionKeys } from './assemblyMateOptionKeys';
import { assertCoupleMateOptionKeys } from './assemblyCoupleMateOptionKeys';
import type {
  AssemblyConnectorRef,
  AssemblyConnectRef,
  AssemblyJointRef,
  AssemblyPartRef,
  AssemblyPartStored,
  BallJointOpts,
  PrismaticJointOpts,
  RevoluteJointOpts,
} from './assemblyTypes';
import type { AssemblyState } from './assemblyState';
import { copyMateCapacity, extractLimitParams, maxLoadRecordOf, validateLimitRange, validateMateCapacityOptions } from './assemblyMateCapacity';

function isValidJointLimits(value: [number, number]): boolean {
  return (
    Array.isArray(value) &&
    value.length === 2 &&
    value.every((n) => typeof n === 'number' && Number.isFinite(n)) &&
    value[0] < value[1]
  );
}

const REVOLUTE_JOINT_OPTION_KEYS = ['axis', 'origin', 'limitsDeg', 'actuator'] as const satisfies readonly (keyof RevoluteJointOpts)[];

function assertRevoluteJointOptionKeys(opts: RevoluteJointOpts): void {
  const unknownKey = Object.keys(opts).find(
    (key) => !(REVOLUTE_JOINT_OPTION_KEYS as readonly string[]).includes(key),
  );
  if (unknownKey === undefined) return;
  invalidArgs({
    api: 'assembly.revolute(name, parent, child, opts)',
    path: `opts.${unknownKey}`,
    gotText: `an unknown option '${unknownKey}'`,
    requires: `one of ${REVOLUTE_JOINT_OPTION_KEYS.join(', ')}`,
    example: "arm.revolute('hinge', base, link, { axis: [0, 0, 1], origin: [0, 0, 0], limitsDeg: [-90, 90] })",
  });
}

const PRISMATIC_JOINT_OPTION_KEYS = ['axis', 'origin', 'limitsMm', 'actuator'] as const satisfies readonly (keyof PrismaticJointOpts)[];

function assertPrismaticJointOptionKeys(opts: PrismaticJointOpts): void {
  const unknownKey = Object.keys(opts).find(
    (key) => !(PRISMATIC_JOINT_OPTION_KEYS as readonly string[]).includes(key),
  );
  if (unknownKey === undefined) return;
  invalidArgs({
    api: 'assembly.prismatic(name, parent, child, opts)',
    path: `opts.${unknownKey}`,
    gotText: `an unknown option '${unknownKey}'`,
    requires: `one of ${PRISMATIC_JOINT_OPTION_KEYS.join(', ')}`,
    example: "arm.prismatic('slide', base, carriage, { axis: [1, 0, 0], origin: [0, 0, 0], limitsMm: [0, 120] })",
  });
}

function isScalarCouplingMate(type: MateType): boolean {
  return type === 'revolute'
    || type === 'prismatic'
    || type === 'cylindrical'
    || type === 'pin_slot';
}

function validateConnectorAssembly(assemblyName: string, connector: AssemblyConnectorRef): void {
  if (connector.assemblyName !== assemblyName) {
    invalidArgs({
      api: 'mate(name, aRef, bRef, type)',
      path: `connector ref '${connector.partName}.${connector.connector}'`,
      gotText: `a connector on assembly '${connector.assemblyName}'`,
      requires:
        `a connector on assembly '${assemblyName}' — the one this mate belongs to; mates cannot cross assemblies, so add the part to this assembly first`,
      example: "arm.mate('elbow', 'upper.pivot', 'lower.pivot', 'revolute')",
      featureId: connector.partId,
    });
  }
}

// arm.revoluteJoint(...) is the body-tree-FK API for a single-DOF rotational
// joint (restored per issue #535). It declares a drivable revolute directly
// on the joint graph that solve()/solvedModel() walk — no need to reach into
// `session.assemblyJoint(...)` + `joints.push(...)` internals. For mate-graph
// gated mechanisms prefer `arm.connector(...)` + `arm.mate(name, a, b,
// 'revolute', { ... })`; both surfaces coexist.
export function revoluteJoint(state: AssemblyState, name: string, a: AssemblyPartRef, b: AssemblyPartRef, opts: RevoluteJointOpts): AssemblyJointRef {
  assertRevoluteJointOptionKeys(opts);
  if (!isValidVec3(opts.axis)) {
    invalidArgs({
      api: 'revoluteJoint(name, parent, child, { axis })',
      path: 'opts.axis',
      got: opts.axis,
      showType: !Array.isArray(opts.axis),
      requires:
        'a 3-element array of finite numbers [x, y, z] in the PARENT part local frame — the rotation axis; it need not be normalised',
      example: "arm.revoluteJoint('elbow', 'upper', 'lower', { axis: [0, 0, 1], origin: [0, 0, 20], limitsDeg: [-90, 90] })",
    });
  }
  if (!isValidVec3(opts.origin)) {
    invalidArgs({
      api: 'revoluteJoint(name, parent, child, { origin })',
      path: 'opts.origin',
      got: opts.origin,
      showType: !Array.isArray(opts.origin),
      requires:
        'a 3-element array of finite numbers [x, y, z] in the PARENT part local frame, not world coordinates',
      unit: 'mm',
      example: "arm.revoluteJoint('elbow', 'upper', 'lower', { axis: [0, 0, 1], origin: [0, 0, 20], limitsDeg: [-90, 90] })",
    });
  }
  if (opts.limitsDeg !== undefined && !isValidJointLimits(opts.limitsDeg)) {
    invalidArgs({
      api: 'revoluteJoint(name, parent, child, { limitsDeg })',
      path: 'opts.limitsDeg',
      got: opts.limitsDeg,
      showType: !Array.isArray(opts.limitsDeg),
      requires:
        'exactly [minDeg, maxDeg], both finite, with minDeg < maxDeg — omit it for a free joint',
      unit: 'deg',
      example: "arm.revoluteJoint('elbow', 'upper', 'lower', { axis: [0, 0, 1], origin: [0, 0, 20], limitsDeg: [-90, 90] })",
    });
  }
  const record = state.session.assemblyJoint(state.name, name, 'revolute', a, b, {
    axis: opts.axis,
    origin: opts.origin,
    ...(opts.limitsDeg !== undefined ? { limitsDeg: opts.limitsDeg } : {}),
  });
  state.joints.push({
    id: record.id,
    name,
    kind: 'revolute',
    parentPartId: a.id,
    childPartId: b.id,
    axis: opts.axis,
    origin: opts.origin,
    ...(opts.limitsDeg !== undefined ? { limitsDeg: opts.limitsDeg } : {}),
    ...(opts.actuator !== undefined ? { actuator: opts.actuator } : {}),
  });
  return { id: record.id, name, kind: 'revolute' };
}

export function prismaticJoint(state: AssemblyState, name: string, a: AssemblyPartRef, b: AssemblyPartRef, opts: PrismaticJointOpts): AssemblyJointRef {
  assertPrismaticJointOptionKeys(opts);
  if (!isValidVec3(opts.axis)) {
    invalidArgs({
      api: 'prismaticJoint(name, parent, child, { axis })',
      path: 'opts.axis',
      got: opts.axis,
      showType: !Array.isArray(opts.axis),
      requires:
        'a 3-element array of finite numbers [x, y, z] in the PARENT part local frame — the slide axis; it need not be normalised',
      example: "arm.prismaticJoint('slide', 'base', 'carriage', { axis: [1, 0, 0], origin: [0, 0, 0], limitsMm: [0, 120] })",
    });
  }
  if (!isValidVec3(opts.origin)) {
    invalidArgs({
      api: 'prismaticJoint(name, parent, child, { origin })',
      path: 'opts.origin',
      got: opts.origin,
      showType: !Array.isArray(opts.origin),
      requires:
        'a 3-element array of finite numbers [x, y, z] in the PARENT part local frame, not world coordinates',
      unit: 'mm',
      example: "arm.prismaticJoint('slide', 'base', 'carriage', { axis: [1, 0, 0], origin: [0, 0, 0], limitsMm: [0, 120] })",
    });
  }
  if (opts.limitsMm !== undefined && !isValidJointLimits(opts.limitsMm)) {
    invalidArgs({
      api: 'prismaticJoint(name, parent, child, { limitsMm })',
      path: 'opts.limitsMm',
      got: opts.limitsMm,
      showType: !Array.isArray(opts.limitsMm),
      requires:
        'exactly [minMm, maxMm], both finite, with minMm < maxMm — the travel range along opts.axis; omit it for a free slide',
      unit: 'mm',
      example: "arm.prismaticJoint('slide', 'base', 'carriage', { axis: [1, 0, 0], origin: [0, 0, 0], limitsMm: [0, 120] })",
    });
  }
  const record = state.session.assemblyJoint(state.name, name, 'prismatic', a, b, {
    axis: opts.axis,
    origin: opts.origin,
    ...(opts.limitsMm !== undefined ? { limitsMm: opts.limitsMm } : {}),
  });
  state.joints.push({
    id: record.id,
    name,
    kind: 'prismatic',
    parentPartId: a.id,
    childPartId: b.id,
    axis: opts.axis,
    origin: opts.origin,
    ...(opts.limitsMm !== undefined ? { limitsMm: opts.limitsMm } : {}),
    ...(opts.actuator !== undefined ? { actuator: opts.actuator } : {}),
  });
  return { id: record.id, name, kind: 'prismatic' };
}

// arm.fixed(...) was the v0.5 body-tree-FK API for rigid (no-DOF) joints.
// Removed in G0 (2026-05-31, mechanism-delivery workstream) for the same
// reason as arm.revolute(...). Use `arm.connector(...)` +
// `arm.mate(name, a, b, 'fastened')` instead. See
// examples/robot-arm/desktop-3axis-mates.kcad.ts for the canonical pattern.

export function ballJoint(state: AssemblyState, name: string, a: AssemblyPartRef, b: AssemblyPartRef, opts: BallJointOpts): AssemblyJointRef {
  if (!isValidVec3(opts.origin)) {
    invalidArgs({
      api: 'ballJoint(name, parent, child, { origin })',
      path: 'opts.origin',
      got: opts.origin,
      showType: !Array.isArray(opts.origin),
      requires:
        'a 3-element array of finite numbers [x, y, z] in the PARENT part local frame, not world coordinates',
      unit: 'mm',
      example: "arm.ballJoint('wrist', 'forearm', 'hand', { origin: [0, 0, 40] })",
    });
  }
  if (opts.limitsDeg !== undefined) {
    for (let i = 0; i < 3; i++) {
      const pair = opts.limitsDeg[i];
      if (!isValidJointLimits(pair)) {
        invalidArgs({
          api: 'ballJoint(name, parent, child, { limitsDeg })',
          path: `opts.limitsDeg[${i}]`,
          got: pair,
          showType: !Array.isArray(pair),
          requires:
            'exactly [minDeg, maxDeg], both finite, with minDeg < maxDeg; limitsDeg is three such pairs in XYZ Euler order — [[xMin, xMax], [yMin, yMax], [zMin, zMax]] — or omit it entirely',
          unit: 'deg',
          example: "arm.ballJoint('wrist', 'forearm', 'hand', { origin: [0, 0, 40], limitsDeg: [[-30, 30], [-30, 30], [-180, 180]] })",
        });
      }
    }
  }
  const record = state.session.assemblyJoint(state.name, name, 'ball', a, b, {
    origin: opts.origin,
    ...(opts.limitsDeg !== undefined ? { ballLimitsDeg: opts.limitsDeg } : {}),
  });
  state.joints.push({
    id: record.id,
    name,
    kind: 'ball',
    parentPartId: a.id,
    childPartId: b.id,
    origin: opts.origin,
    ...(opts.limitsDeg !== undefined ? { ballLimitsDeg: opts.limitsDeg } : {}),
  });
  return { id: record.id, name, kind: 'ball' };
}

export function connectFixed(state: AssemblyState, name: string, a: AssemblyConnectorRef, b: AssemblyConnectorRef): AssemblyConnectRef {
  validateConnectorAssembly(state.name, a);
  validateConnectorAssembly(state.name, b);
  const record = state.session.assemblyConnect(state.name, name, a, b);
  return { id: record.id, name, kind: 'fixed' };
}

/**
 * Record a typed mate between two named connectors. Refs are
 * `"<partName>.<connectorName>"` strings naming v0.6 mate-style connectors
 * declared via `partRef.connector(name, opts)`. Compatibility between the
 * mate type and the two connector types is validated at capture time
 * (build123d-style early error), so authoring scripts surface bad pairs
 * immediately instead of at solve / lower time.
 *
 * Optional `opts.pose` articulates the mate's joint frame at solve time.
 * Per-type shape:
 *   - revolute / prismatic / cylindrical / pin_slot: `Editable<number>`
 *     (degrees / mm; cylindrical & pin_slot treat the scalar as rotation
 *     degrees and zero the secondary translation — v0.6 single-DOF surface).
 *   - ball: `[Editable<number>, Editable<number>, Editable<number>]` (XYZ
 *     Euler degrees, extrinsic — same shape as the v0.5 ball-joint pose).
 *   - fastened / planar: pose is rejected at capture time (zero
 *     articulation DOF on the v0.6 surface).
 *
 * Errors:
 *   - ref malformed (no dot, empty side)   → assembly.mate.connector-not-found
 *   - unknown part name                    → assembly.mate.connector-not-found
 *   - unknown connector on the part        → assembly.mate.connector-not-found
 *   - mate / connector-pair mismatch       → assembly.mate.type-mismatch
 *   - pose on fastened / planar            → assembly.mate-pose-on-zero-dof-mate
 *
 * The mate record itself is surfaced on `Scene.mates` returned by
 * `Assembly.model()` / `Assembly.solvedModel()`. Pose-driven articulation
 * is honored by the v0.6 Pattern A FK in `solveMates(arm, poses?)` and
 * piped into `Scene.parts[].worldTransform` by `Assembly.solvedModel`.
 */
export interface MateOptions extends FastenerMateOptionsFields {
  pose?: MatePose;
  limitsDeg?: MateLimitInputRange;
  limitsMm?: MateLimitInputRange;
  exposure?: 'exposed' | 'concealed';
  capacity?: MateCapacity;
  /** @deprecated legacy manual-load API */
  maxLoad?: MateLoadLimit;
  /** Revolute only: torsional spring N·mm/deg (>= 0). */
  stiffnessNmmPerDeg?: number;
  /** Revolute only: spring zero-torque angle (deg); may lie outside limitsDeg. */
  springRefDeg?: number;
  /** Revolute only: viscous damping N·mm·s/deg (>= 0). */
  dampingNmmsPerDeg?: number;
  /** Prismatic only: linear spring N/mm (>= 0). */
  stiffnessNPerMm?: number;
  /** Prismatic only: zero-force position (mm); may lie outside limitsMm. */
  springRefMm?: number;
  /** Prismatic only: viscous damping N·s/mm (>= 0). */
  dampingNsPerMm?: number;
  /** P2 helical fastener metadata. Only valid on a fastened mate. */
  fastener?: FastenerMateMetadata;
  /** P2 press/snap fit metadata. Only valid on a fastened mate. */
  fit?: FitMateMetadata;
  /** Planar adhesive interface on a rigid mate. Does not change placement. */
  adhesive?: AdhesiveMateMetadata;
}

const JOINT_DYNAMICS_FIELDS = [
  'stiffnessNmmPerDeg', 'springRefDeg', 'dampingNmmsPerDeg',
  'stiffnessNPerMm', 'springRefMm', 'dampingNsPerMm',
] as const;
const REVOLUTE_ONLY_FIELDS = new Set<string>(['stiffnessNmmPerDeg', 'springRefDeg', 'dampingNmmsPerDeg']);

/** Joint spring / damping options: revolute takes the Deg trio, prismatic the
 *  Mm trio; finite numbers, non-negative except the spring reference. */
function validateJointDynamics(name: string, type: MateType, opts: MateOptions | undefined): void {
  for (const field of JOINT_DYNAMICS_FIELDS) {
    const v = opts?.[field];
    if (v === undefined) continue;
    const expected = REVOLUTE_ONLY_FIELDS.has(field) ? 'revolute' : 'prismatic';
    if (type !== expected) {
      invalidArgs({
        api: `mate('${name}', aRef, bRef, '${type}', { ${field} })`,
        path: `opts.${field}`,
        gotText: `assembly.mate.joint-dynamics-type-mismatch: a ${expected}-only option on a '${type}' mate`,
        requires: 'stiffnessNmmPerDeg / springRefDeg / dampingNmmsPerDeg on revolute mates, stiffnessNPerMm / springRefMm / dampingNsPerMm on prismatic mates',
        hintSlug: 'invalid-args.assembly.mate-joint-dynamics-type-mismatch',
        example: "arm.mate('hinge', 'a.axis', 'b.axis', 'revolute', { stiffnessNmmPerDeg: 3, springRefDeg: -10 })",
      });
    }
    if (typeof v !== 'number' || !Number.isFinite(v) || (!field.startsWith('springRef') && v < 0)) {
      invalidArgs({
        api: `mate('${name}', aRef, bRef, '${type}', { ${field} })`,
        path: `opts.${field}`,
        gotText: `assembly.mate.invalid-joint-dynamics: ${formatScalarForError(v as number)}`,
        requires: field.startsWith('springRef') ? 'a finite number' : 'a finite number >= 0',
        hintSlug: 'invalid-args.assembly.mate-invalid-joint-dynamics',
        example: "arm.mate('hinge', 'a.axis', 'b.axis', 'revolute', { stiffnessNmmPerDeg: 3, dampingNmmsPerDeg: 0.1 })",
      });
    }
  }
}

export function recordMate(
  state: AssemblyState,
  name: string,
  aRef: string,
  bRef: string,
  type: MateType,
  opts?: MateOptions,
): void {
  assertMateOptionKeys(name, opts);
  const a = resolveMateConnector(state, aRef);
  const b = resolveMateConnector(state, bRef);
  assertMateConnectorPair(name, type, aRef, bRef, a, b);
  validateMatePoseAllowed(name, type, opts);
  const resolvedLimits = validateMateLimits(name, type, opts, state.session.paramTable);
  validateJointDynamics(name, type, opts);
  validateMateCapacityOptions(name, type, opts);
  validateFastenerMateMetadata(name, type, aRef, bRef, opts);
  validateAdhesiveMateMetadata(type, opts?.adhesive);
  state.mates.push(buildMateRecord(name, aRef, bRef, type, opts, resolvedLimits));
  stampMateConfiguration(state);
}

function configurationRef(state: AssemblyState, ref: string): { source: string; name: string } | undefined {
  const part = state.parts.find((candidate) => candidate.name === parseConnectorRef(ref).partName);
  if (!part?.configuration) return undefined;
  return { source: part.configuration.source, name: part.configuration.name };
}

function stampMateConfiguration(state: AssemblyState): void {
  const index = state.mates.length - 1;
  const mate = state.mates[index];
  if (!mate) return;
  const aConfiguration = configurationRef(state, mate.a);
  const bConfiguration = configurationRef(state, mate.b);
  if (!aConfiguration && !bConfiguration) return;
  state.mates[index] = {
    ...mate,
    ...(aConfiguration ? { aConfiguration } : {}),
    ...(bConfiguration ? { bConfiguration } : {}),
  };
}

function assertMateConnectorPair(
  name: string,
  type: MateType,
  aRef: string,
  bRef: string,
  a: { connector: Connector },
  b: { connector: Connector },
): void {
  if (aRef === bRef) {
    invalidArgs({
      api: `mate('${name}', aRef, bRef, type)`,
      path: 'bRef',
      gotText: `the same connector as aRef ('${aRef}')`,
      requires:
        'two different connectors — a joint proposal that names one connector for both sides does not mate anything, and the assembly does not keep it',
      hintSlug: 'invalid-args.assembly.mate-same-connector',
      example: "arm.mate('elbow', 'upper.pivot', 'lower.pivot', 'revolute')",
    });
  }
  if (!isCompatiblePair(type, a.connector.type, b.connector.type)) {
    invalidArgs({
      api: `mate('${name}', aRef, bRef, type)`,
      path: 'type',
      got: type,
      requires:
        `a mate type compatible with the two connectors — '${aRef}' is a '${a.connector.type}' connector and '${bRef}' is a '${b.connector.type}' one; 'revolute' and 'cylindrical' need two 'axis' connectors, 'fastened' two 'frame', 'planar' two 'planar', 'ball' two 'ball' (full table in mateTypes.ts)`,
      hintSlug: 'invalid-args.assembly.mate-type-mismatch',
      example: "arm.mate('elbow', 'upper.pivot', 'lower.pivot', 'revolute')  // both connectors declared with type: 'axis'",
    });
  }
}

function validateMatePoseAllowed(name: string, type: MateType, opts: MateOptions | undefined): void {
  if (opts?.pose !== undefined && (type === 'fastened' || type === 'planar')) {
    invalidArgs({
      api: `mate('${name}', aRef, bRef, type, { pose })`,
      path: 'opts.pose',
      got: opts?.pose,
      requires:
        `no pose at all — a '${type}' mate fixes every articulation DOF, so there is nothing to pose; drop opts.pose, or use 'revolute' / 'prismatic' / 'cylindrical' / 'pin_slot' if the joint should move`,
      hintSlug: 'invalid-args.assembly.mate-pose-on-zero-dof-mate',
      example: "arm.mate('elbow', 'upper.pivot', 'lower.pivot', 'revolute', { pose: 45 })",
    });
  }
}

function jointDynamicsOf(opts: MateOptions | undefined): Partial<Record<typeof JOINT_DYNAMICS_FIELDS[number], number>> {
  const out: Partial<Record<typeof JOINT_DYNAMICS_FIELDS[number], number>> = {};
  for (const f of JOINT_DYNAMICS_FIELDS) if (opts?.[f] !== undefined) out[f] = opts[f];
  return out;
}

function buildMateRecord(
  name: string,
  aRef: string,
  bRef: string,
  type: MateType,
  opts: MateOptions = {},
  resolvedLimits: { limitsDeg?: MateLimitRange; limitsMm?: MateLimitRange } = {},
): MateRecord {
  const limitParams = extractLimitParams(opts);
  return {
    name,
    a: aRef,
    b: bRef,
    type,
    ...(opts.pose !== undefined ? { pose: opts.pose } : {}),
    ...resolvedLimits,
    ...(limitParams !== undefined ? { limitParams } : {}),
    ...(opts.exposure !== undefined ? { exposure: opts.exposure } : {}),
    ...jointDynamicsOf(opts),
    ...(opts.capacity !== undefined ? { capacity: copyMateCapacity(opts.capacity) } : {}),
    ...maxLoadRecordOf(opts.maxLoad),
    ...fastenerRecordOf(opts),
    ...fitRecordOf(opts),
    ...adhesiveRecordOf(opts.adhesive),
  };
}

/** A driven mate takes exactly one pose, ratio × source + offset. Reject a
 *  coupling that gives it no single pose: coupled to itself, already driven by
 *  another coupling, or closing a loop of couplings. Pose expansion would
 *  otherwise keep one equation and drop the other without a diagnostic. */
function rejectConflictingCoupling(state: AssemblyState, driven: string, source: string): void {
  const example = "arm.coupleMates('output', { source: 'input', ratio: 3 })";
  if (driven === source) {
    invalidArgs({
      api: 'coupleMates(driven, { source })',
      path: 'opts.source',
      got: source,
      requires: `a mate other than the driven mate '${driven}' — a mate cannot drive its own pose`,
      hintSlug: 'invalid-args.assembly.coupled-mate-self',
      example,
    });
  }
  const sourceOf = new Map(state.mateCouplings.map((c) => [c.driven, c.source]));
  const existing = sourceOf.get(driven);
  if (existing !== undefined) {
    invalidArgs({
      api: 'coupleMates(driven, { source })',
      path: 'driven',
      got: driven,
      requires:
        `a mate that no other coupling drives — '${driven}' is already driven by '${existing}'; ` +
        `couple '${driven}' to one source only, or couple '${source}' to '${existing}' to build a chain`,
      hintSlug: 'invalid-args.assembly.coupled-mate-already-driven',
      example,
    });
  }
  const loop = [driven, source];
  for (let next = sourceOf.get(source); next !== undefined; next = sourceOf.get(next)) {
    loop.push(next);
    if (next !== driven) continue;
    invalidArgs({
      api: 'coupleMates(driven, { source })',
      path: 'opts.source',
      got: source,
      requires:
        `a source that does not lead back to '${driven}' — this coupling closes the loop ${loop.join(' <- ')}, ` +
        'so no mate in it has an independent pose; leave one mate in the chain uncoupled as the input',
      hintSlug: 'invalid-args.assembly.coupled-mate-cycle',
      example,
    });
  }
}

export function coupleMateRecords(
  state: AssemblyState,
  driven: string,
  opts: { source: string; ratio: number; offset?: number },
): void {
  assertCoupleMateOptionKeys(driven, opts);
  const source = state.mates.find((mate) => mate.name === opts.source);
  const drivenMate = state.mates.find((mate) => mate.name === driven);
  if (!source || !drivenMate) {
    const known = state.mates.map((mate) => mate.name).join(', ') || '(none)';
    invalidArgs({
      api: 'coupleMates(driven, { source })',
      path: !source ? 'opts.source' : 'driven',
      got: !source ? opts.source : driven,
      requires:
        `the name of a mate already declared on this assembly — declared mates: ${known}; call arm.mate(...) for both names before arm.coupleMates(...)`,
      hintSlug: 'invalid-args.assembly.coupled-mate-not-found',
      example: "arm.coupleMates('output', { source: 'input', ratio: 3 })",
    });
  }
  if (!isScalarCouplingMate(source.type) || !isScalarCouplingMate(drivenMate.type)) {
    invalidArgs({
      api: 'coupleMates(driven, { source })',
      path: 'driven + opts.source',
      gotText: `source '${source.name}' of type '${source.type}' and driven '${drivenMate.name}' of type '${drivenMate.type}'`,
      requires:
        "both mates to be single-scalar articulated mates — 'revolute', 'prismatic', 'cylindrical' or 'pin_slot'; a coupling drives one scalar DOF from another, so zero-DOF and multi-DOF mates cannot take part",
      hintSlug: 'invalid-args.assembly.coupled-mate-type',
      example: "arm.coupleMates('output', { source: 'input', ratio: 3 })",
    });
  }
  if (!Number.isFinite(opts.ratio) || (opts.offset !== undefined && !Number.isFinite(opts.offset))) {
    invalidArgs({
      api: 'coupleMates(driven, { ratio, offset })',
      path: Number.isFinite(opts.ratio) ? 'opts.offset' : 'opts.ratio',
      got: Number.isFinite(opts.ratio) ? opts.offset : opts.ratio,
      showType: typeof (Number.isFinite(opts.ratio) ? opts.offset : opts.ratio) !== 'number',
      requires:
        "a finite number — driven = ratio × source + offset, so ratio is unitless and offset is in the driven mate's own unit (mm or deg)",
      hintSlug: 'invalid-args.assembly.coupled-mate-invalid-scale',
      example: "arm.coupleMates('output', { source: 'input', ratio: 3, offset: 0 })",
    });
  }
  rejectConflictingCoupling(state, driven, opts.source);
  state.mateCouplings.push({
    driven,
    source: opts.source,
    ratio: opts.ratio,
    ...(opts.offset !== undefined ? { offset: opts.offset } : {}),
  });
}

/** Validate + normalize a tendon's coil-visual-style fields. Split out of
 *  `normalizeTendonFields` to keep each function's branching complexity
 *  under the quality-ratchet budget; no behavior change from the inline
 *  version it replaces. */
function normalizeTendonCoilFields(
  name: string,
  opts: TendonOptions,
  visualDiameter: number,
): { visualStyle: 'line' | 'coil'; coilTurns: number; coilDiameter: number } {
  // P10: coil-visual-style fields. `visualStyle: 'line'` (default)
  // ignores `coilTurns` / `coilDiameterMm`; `'coil'` validates both.
  const visualStyle = opts.visualStyle ?? TENDON_DEFAULT_VISUAL_STYLE;
  if (visualStyle !== 'line' && visualStyle !== 'coil') {
    throw new KernelError(
      'feature.invalid-args',
      `assembly.tendon.invalid-visual-style: tendon '${name}' visualStyle must be 'line' or 'coil'; got ${formatScalarForError(visualStyle as unknown as number)}.`,
      undefined,
      `invalid-args.assembly.tendon-invalid-visual-style — pass visualStyle: 'line' for a straight cylinder (default) or 'coil' for an Anglepoise-style helical spring; use profile for a swept tube or ribbon.`,
    );
  }
  const coilTurns = opts.coilTurns ?? TENDON_DEFAULT_COIL_TURNS;
  if (!Number.isFinite(coilTurns) || coilTurns < 1) {
    throw new KernelError(
      'feature.invalid-args',
      `assembly.tendon.invalid-coil-turns: tendon '${name}' coilTurns must be a finite number >= 1; got ${formatScalarForError(coilTurns)}.`,
      undefined,
      `invalid-args.assembly.tendon-invalid-coil-turns — pass coilTurns: <integer >= 1>, or omit it to default to ${TENDON_DEFAULT_COIL_TURNS}. Typical Anglepoise coil is 8-14 turns.`,
    );
  }
  const coilDiameter = opts.coilDiameterMm ?? TENDON_DEFAULT_COIL_DIAMETER_MM;
  if (!Number.isFinite(coilDiameter) || coilDiameter <= 0) {
    throw new KernelError(
      'feature.invalid-args',
      `assembly.tendon.invalid-coil-diameter: tendon '${name}' coilDiameterMm must be a positive finite number; got ${formatScalarForError(coilDiameter)}.`,
      undefined,
      `invalid-args.assembly.tendon-invalid-coil-diameter — pass coilDiameterMm: <positive mm>, or omit it to default to ${TENDON_DEFAULT_COIL_DIAMETER_MM} mm.`,
    );
  }
  if (visualStyle === 'coil' && coilDiameter <= 2 * visualDiameter) {
    throw new KernelError(
      'feature.invalid-args',
      `assembly.tendon.invalid-coil-diameter: tendon '${name}' coilDiameterMm (${formatScalarForError(coilDiameter)}) must be > 2 * visualDiameterMm (${formatScalarForError(2 * visualDiameter)}) so the helix WIRE (radius visualDiameterMm/2) fits inside the COIL (radius coilDiameterMm/2).`,
      undefined,
      `invalid-args.assembly.tendon-invalid-coil-diameter — either increase coilDiameterMm (typical Anglepoise: 5-10 mm) or decrease visualDiameterMm (typical wire: 1.0-1.4 mm).`,
    );
  }
  return { visualStyle, coilTurns, coilDiameter };
}

/** Validate the optional hard length limit. Undefined = no limit. */
function normalizeTendonMaxLength(_name: string, opts: TendonOptions): number | undefined {
  if (opts.maxLengthMm === undefined) return undefined;
  if (!Number.isFinite(opts.maxLengthMm) || opts.maxLengthMm <= 0) {
    invalidArgs({
      api: 'tendon(name, { maxLengthMm })',
      path: 'opts.maxLengthMm',
      got: opts.maxLengthMm,
      requires: 'a positive finite cable length, or omit it for an unlimited cable',
      example: "arm.tendon('strap', { from: 'a.topA', to: 'b.topB', maxLengthMm: 31 })",
      unit: 'mm',
      hintSlug: 'invalid-args.assembly.tendon-invalid-max-length',
    });
  }
  return opts.maxLengthMm;
}

/** Spring fields are optional for an actuator tendon (inextensible driven
 *  cable) and for a `maxLengthMm` strap, but validated when given. */
function validateTendonSpringFields(name: string, opts: TendonOptions): void {
  const springOptional = opts.actuator !== undefined || opts.maxLengthMm !== undefined;
  if (!(springOptional && opts.restLengthMm === undefined) && (!Number.isFinite(opts.restLengthMm) || (opts.restLengthMm as number) <= 0)) {
    throw new KernelError(
      'feature.invalid-args',
      `assembly.tendon.invalid-rest-length: tendon '${name}' restLengthMm must be a positive finite number; got ${formatScalarForError(opts.restLengthMm)}.`,
      undefined,
      `invalid-args.assembly.tendon-invalid-rest-length — pass restLengthMm: <positive mm>. Typical Anglepoise rest length is 25-50 mm depending on the joint.`,
    );
  }
  if (!(springOptional && opts.stiffnessNmm === undefined) && (!Number.isFinite(opts.stiffnessNmm) || (opts.stiffnessNmm as number) <= 0)) {
    throw new KernelError(
      'feature.invalid-args',
      `assembly.tendon.invalid-stiffness: tendon '${name}' stiffnessNmm must be a positive finite number; got ${formatScalarForError(opts.stiffnessNmm)}.`,
      undefined,
      `invalid-args.assembly.tendon-invalid-stiffness — pass stiffnessNmm: <positive N/mm>. Typical Anglepoise spring stiffness is 0.3-1.0 N/mm.`,
    );
  }
}

/** Validate + normalize a tendon's scalar/style fields (all of `opts` except
 *  the endpoint refs and wrap geoms). Split out of `recordTendon` to keep
 *  each function's branching complexity under the quality-ratchet budget;
 *  no behavior change from the inline version it replaces. */
function normalizeTendonFields(name: string, opts: TendonOptions): {
  damping: number;
  visualDiameter: number;
  visualStyle: 'line' | 'coil';
  coilTurns: number;
  coilDiameter: number;
} {
  validateTendonSpringFields(name, opts);
  const damping = opts.dampingNsmm ?? 0;
  if (!Number.isFinite(damping) || damping < 0) {
    throw new KernelError(
      'feature.invalid-args',
      `assembly.tendon.invalid-damping: tendon '${name}' dampingNsmm must be a non-negative finite number; got ${formatScalarForError(damping)}.`,
      undefined,
      `invalid-args.assembly.tendon-invalid-damping — pass dampingNsmm: <non-negative N·s/mm>, or omit it to default to 0.`,
    );
  }
  const visualDiameter = opts.visualDiameterMm ?? TENDON_DEFAULT_VISUAL_DIAMETER_MM;
  if (!Number.isFinite(visualDiameter) || visualDiameter <= 0) {
    throw new KernelError(
      'feature.invalid-args',
      `assembly.tendon.invalid-visual-diameter: tendon '${name}' visualDiameterMm must be a positive finite number; got ${formatScalarForError(visualDiameter)}.`,
      undefined,
      `invalid-args.assembly.tendon-invalid-visual-diameter — pass visualDiameterMm: <positive mm>, or omit it to default to ${TENDON_DEFAULT_VISUAL_DIAMETER_MM} mm.`,
    );
  }
  const { visualStyle, coilTurns, coilDiameter } = normalizeTendonCoilFields(name, opts, visualDiameter);
  return { damping, visualDiameter, visualStyle, coilTurns, coilDiameter };
}

/** Resolve + validate wrap-geom routing rails for a tendon. Split out of
 *  `recordTendon` for the same complexity-budget reason as
 *  `normalizeTendonFields`; no behavior change. */
function resolveTendonWrapGeoms(state: AssemblyState, name: string, opts: TendonOptions): TendonWrapRef[] {
  // P11 Slice 2 — resolve + validate wrap-geom routing rails. Each entry
  // must name a part that exists and a `WrapGeomRecord` already declared
  // on that part via `part.wrapGeom(...)` (declare wrap geoms BEFORE the
  // tendon, same ordering rule as connectors before mates).
  const wrapGeoms: TendonWrapRef[] = [];
  if (opts.wrapGeoms !== undefined) {
    for (const w of opts.wrapGeoms) {
      const part = state.parts.find((p) => p.name === w.partName);
      if (part === undefined) {
        throw new KernelError(
          'feature.invalid-args',
          `assembly.tendon.unknown-wrap-part: tendon '${name}' references wrap geom on part '${w.partName}', which is not declared on assembly '${state.name}'.`,
          undefined,
          `invalid-args.assembly.tendon-unknown-wrap-part — the wrap geom's partName must be a part added via arm.part(...). Check for a typo against the declared part names.`,
        );
      }
      const wg = part.wrapGeoms.find((g) => g.name === w.wrapName);
      if (wg === undefined) {
        throw new KernelError(
          'feature.invalid-args',
          `assembly.tendon.unknown-wrap-geom: tendon '${name}' references wrap geom '${w.wrapName}' on part '${w.partName}', but that part has no such wrap geom. Declared: [${part.wrapGeoms.map((g) => g.name).join(', ') || '(none)'}].`,
          undefined,
          `invalid-args.assembly.tendon-unknown-wrap-geom — declare it first with arm.part('${w.partName}', ...).wrapGeom('${w.wrapName}', { axis, radius }), then reference it here.`,
        );
      }
      wrapGeoms.push({
        partName: w.partName,
        wrapName: w.wrapName,
        ...(w.sidesite !== undefined
          ? { sidesite: [w.sidesite[0], w.sidesite[1], w.sidesite[2]] as const }
          : {}),
      });
    }
  }
  return wrapGeoms;
}

/**
 * P7 — declare a passive balance spring (tendon) spanning two connectors
 * on different parts. The tendon applies a restoring force
 * `F = stiffness·(L − restLength) + damping·dL/dt` whenever the
 * endpoint-to-endpoint distance L differs from the rest length, where
 * L is recomputed each MuJoCo step from the live world positions of
 * the two referenced connectors.
 *
 * Unlike `mate(...)`, a tendon is NOT a kinematic constraint — it
 * doesn't add or remove DOFs. kernelCAD's spanning-tree FK ignores
 * tendons entirely; they only fire under `validate --include-physics`,
 * which feeds the assembly to MuJoCo via `mjcfExport`.
 *
 * Both endpoints must reference connectors already declared on parts
 * already added to this assembly. The two connectors must be on
 * DIFFERENT parts — mounting both ends to the same body produces zero
 * net moment, which is the bug pattern that motivated P7 in the first
 * place.
 *
 * Errors:
 *   - duplicate tendon name                → feature.invalid-args
 *   - malformed ref / unknown part / unknown connector
 *                                          → assembly.tendon.connector-not-found
 *   - both endpoints on same part          → assembly.tendon.same-body-endpoints
 *   - restLengthMm <= 0 or non-finite      → assembly.tendon.invalid-rest-length
 *   - stiffnessNmm <= 0 or non-finite      → assembly.tendon.invalid-stiffness
 *   - maxLengthMm <= 0 or non-finite       → assembly.tendon.invalid-max-length
 *   - dampingNsmm < 0 or non-finite        → assembly.tendon.invalid-damping
 *   - visualDiameterMm <= 0 or non-finite  → assembly.tendon.invalid-visual-diameter
 *
 * Surfaced via `__tendons()` for the MJCF exporter and Studio renderer.
 */
export function recordTendon(state: AssemblyState, name: string, opts: TendonOptions): void {
  if (state.tendons.some((t) => t.name === name)) {
    throw new KernelError(
      'feature.invalid-args',
      `assembly.tendon.duplicate-name: tendon '${name}' is already declared on assembly '${state.name}'.`,
      undefined,
      `invalid-args.assembly.tendon-duplicate-name — pick a unique tendon name, or remove the earlier arm.tendon('${name}', ...) call.`,
    );
  }
  // Resolve both endpoints. Reuse the same "<part>.<connector>" grammar
  // as mates so the agent surface is consistent.
  const fromRes = resolveTendonEndpoint(state, name, 'from', opts.from);
  const toRes = resolveTendonEndpoint(state, name, 'to', opts.to);
  if (fromRes.partName === toRes.partName) {
    throw new KernelError(
      'feature.invalid-args',
      `assembly.tendon.same-body-endpoints: tendon '${name}' has both endpoints on part '${fromRes.partName}'. A tendon must span TWO different parts to produce a restoring moment around the joint between them.`,
      undefined,
      `invalid-args.assembly.tendon-same-body-endpoints — pick connectors on DIFFERENT parts. The canonical pattern is one connector on the parent arm and one on the child arm of the joint the spring spans.`,
    );
  }
  const { damping, visualDiameter, visualStyle, coilTurns, coilDiameter } = normalizeTendonFields(name, opts);
  const maxLength = normalizeTendonMaxLength(name, opts);
  const via = resolveTendonVia(state, name, opts);
  const wrapGeoms = resolveTendonWrapGeoms(state, name, opts);
  const actuator = normalizeTendonActuator(name, opts);
  const profile = normalizeTendonProfile(name, opts);
  const material = opts.material !== undefined ? cleanPbrMaterial(opts.material, `tendon '${name}'`, state.session.warnings) : undefined;
  state.tendons.push({
    name,
    from: opts.from,
    to: opts.to,
    ...(opts.restLengthMm !== undefined ? { restLengthMm: opts.restLengthMm } : {}),
    ...(opts.stiffnessNmm !== undefined ? { stiffnessNmm: opts.stiffnessNmm } : {}),
    ...(maxLength !== undefined ? { maxLengthMm: maxLength } : {}),
    dampingNsmm: damping,
    visualDiameterMm: visualDiameter,
    visualStyle,
    coilTurns,
    coilDiameterMm: coilDiameter,
    wrapGeoms,
    via,
    ...(actuator !== undefined ? { actuator } : {}),
    ...(profile !== undefined ? { profile } : {}),
    ...(material !== undefined ? { material } : {}),
  });
}

/**
 * v0.7 Slice 1 — declarative workspace-reachability targets.
 *
 * Persists "this connector MUST be able to reach these world-frame points
 * across the mechanism's declared mate-limit range". The check itself runs
 * at validate-time when `solvedModel({}, { validate: 'error', posesGate:
 * 'envelope' })` produces a sampled `ConnectorWorkspace`; if a declared
 * target falls outside the sampled AABB (minus `toleranceMm`), the
 * validator emits a single `assembly.workspace.unreachable` diagnostic.
 *
 * No kernel call at capture time — `arm.workspace(...)` only records the
 * intent. The connector ref's existence is verified by the validator pass
 * (lets sub-assembly imports defer connector materialisation past the
 * workspace declaration).
 *
 *   arm.workspace('elbow_tip', {
 *     reachable: [[200, 0, 100], [0, 200, 100], [-200, 0, 100]],
 *     toleranceMm: 5,   // optional, default 5
 *   });
 *
 * AABB-only containment (no convex-hull) in v0.7 Slice 1; the precision
 * floor is documented in the emitted diagnostic. Slice 2 will switch to a
 * convex-hull check.
 */
export function recordWorkspaceTarget(state: AssemblyState, connectorRef: string, opts: WorkspaceTargetOpts): void {
  state.workspaceTargets.push(validateWorkspaceTargetOpts(connectorRef, opts));
}

function validateMateLimits(
  name: string,
  type: MateType,
  opts: { limitsDeg?: MateLimitInputRange; limitsMm?: MateLimitInputRange } | undefined,
  paramTable: AssemblyState['session']['paramTable'],
): { limitsDeg?: MateLimitRange; limitsMm?: MateLimitRange } {
  let limitsDeg: MateLimitRange | undefined;
  let limitsMm: MateLimitRange | undefined;
  if (opts?.limitsDeg !== undefined) {
    limitsDeg = validateLimitRange(name, 'limitsDeg', opts.limitsDeg, paramTable);
    if (type !== 'revolute' && type !== 'cylindrical' && type !== 'pin_slot') {
      throw new KernelError(
        'feature.invalid-args',
        `assembly.mate.limit-type-mismatch: mate '${name}' type '${type}' does not accept limitsDeg.`,
        undefined,
        'invalid-args.assembly.mate-limit-type-mismatch — limitsDeg applies to revolute, cylindrical, and pin_slot mates.',
      );
    }
  }
  if (opts?.limitsMm !== undefined) {
    limitsMm = validateLimitRange(name, 'limitsMm', opts.limitsMm, paramTable);
    if (type !== 'prismatic') {
      throw new KernelError(
        'feature.invalid-args',
        `assembly.mate.limit-type-mismatch: mate '${name}' type '${type}' does not accept limitsMm.`,
        undefined,
        'invalid-args.assembly.mate-limit-type-mismatch — limitsMm applies to prismatic mates.',
      );
    }
  }
  return {
    ...(limitsDeg !== undefined ? { limitsDeg } : {}),
    ...(limitsMm !== undefined ? { limitsMm } : {}),
  };
}

/** Resolve `"<partName>.<connectorName>"` to its part + connector. Throws
 *  `assembly.mate.connector-not-found` on malformed ref, unknown part, or
 *  unknown connector. Internal — keeps the diagnostic hint colocated with
 *  `mate()` so callers don't need to interpret the `parseConnectorRef`
 *  Error subclass. */
function resolveMateConnector(state: AssemblyState, ref: string): { part: AssemblyPartStored; connector: Connector } {
  let parsed: { partName: string; connectorName: string };
  try {
    parsed = parseConnectorRef(ref);
  } catch {
    throw new KernelError(
      'feature.invalid-args',
      `assembly.mate.connector-not-found: '${ref}' is not a 'partName.connectorName' reference.`,
      undefined,
      `invalid-args.assembly.mate-connector-not-found — pass refs of the form '<partName>.<connectorName>' where both names are declared on this assembly.`,
    );
  }
  const part = state.parts.find((p) => p.name === parsed.partName);
  if (!part) {
    throw new KernelError(
      'feature.invalid-args',
      `assembly.mate.connector-not-found: part '${parsed.partName}' (from ref '${ref}') is not declared on assembly '${state.name}'.`,
      undefined,
      `invalid-args.assembly.mate-connector-not-found — declare the part via arm.part('${parsed.partName}', ...) before referencing it in a mate.`,
    );
  }
  const connector = part.mateConnectors.find((c) => c.name === parsed.connectorName);
  if (!connector) {
    throw new KernelError(
      'feature.invalid-args',
      `assembly.mate.connector-not-found: connector '${parsed.connectorName}' is not declared on part '${parsed.partName}' (ref '${ref}').`,
      part.id,
      `invalid-args.assembly.mate-connector-not-found — register the connector via partRef.connector('${parsed.connectorName}', { type, origin, ... }) before referencing it in a mate.`,
    );
  }
  return { part, connector };
}

/**
 * Resolve a tendon endpoint ref. Mirrors `resolveMateConnector` but
 * emits tendon-flavored diagnostics so authoring scripts get advice
 * about `arm.tendon(...)` specifically rather than mate connectors.
 * The connector type is intentionally NOT constrained — any connector
 * (frame/axis/planar/ball) is a valid tendon anchor.
 */
function resolveTendonEndpoint(
  state: AssemblyState,
  tendonName: string,
  side: 'from' | 'to',
  ref: string,
): { partName: string; connectorName: string } {
  let parsed: { partName: string; connectorName: string };
  try {
    parsed = parseConnectorRef(ref);
  } catch {
    throw new KernelError(
      'feature.invalid-args',
      `assembly.tendon.connector-not-found: tendon '${tendonName}' ${side}: '${ref}' is not a 'partName.connectorName' reference.`,
      undefined,
      `invalid-args.assembly.tendon-connector-not-found — pass ${side}: '<partName>.<connectorName>' where both names are declared on this assembly.`,
    );
  }
  const part = state.parts.find((p) => p.name === parsed.partName);
  if (!part) {
    throw new KernelError(
      'feature.invalid-args',
      `assembly.tendon.connector-not-found: tendon '${tendonName}' ${side}: part '${parsed.partName}' is not declared on assembly '${state.name}'.`,
      undefined,
      `invalid-args.assembly.tendon-connector-not-found — declare the part via arm.part('${parsed.partName}', ...) before referencing it in a tendon.`,
    );
  }
  const connector = part.mateConnectors.find((c) => c.name === parsed.connectorName);
  if (!connector) {
    throw new KernelError(
      'feature.invalid-args',
      `assembly.tendon.connector-not-found: tendon '${tendonName}' ${side}: connector '${parsed.connectorName}' is not declared on part '${parsed.partName}'.`,
      part.id,
      `invalid-args.assembly.tendon-connector-not-found — register the connector via partRef.connector('${parsed.connectorName}', { type, origin, ... }) before referencing it in a tendon.`,
    );
  }
  return parsed;
}
