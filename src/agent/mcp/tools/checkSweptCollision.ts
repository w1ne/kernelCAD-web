// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
// src/agent/mcp/tools/checkSweptCollision.ts
//
// MCP tool: wraps the kc.kinematic.checkSweptCollision facade. Accepts a
// .kcad.ts source (either `file` or inline `code`) plus the sweep
// parameters; runs the script, locates the captured assembly, and
// dispatches the swept-collision check.

import { evaluateAndBuildScript, type EvaluateInput } from '../../cli/commands/evaluate';
import type { Assembly } from '../../../modeling/capture/assembly';
import { checkSweptCollision } from '../../../kinematic';
import { isKernelError } from '../../../shared/intent/kernelError';
import type {
  SweptCollidingPose,
  SweptCollisionOpts,
  SweptWalkReport,
  KinematicDiagnostic,
} from '../../../kinematic/types';

export interface CheckSweptCollisionInput extends EvaluateInput {
  /** Assembly name when the script defines more than one. */
  assembly?: string;
  /** Joint name to sweep; omit to sweep every declared joint. */
  joint?: string;
  /** Inclusive [start, end, step] in joint-native units (deg or mm). */
  range?: [number, number, number];
  /** Finite, nonnegative overlap volume cutoff in mm³ (default 0.01). */
  collision_tolerance_mm3?: number;
}

export type CheckSweptCollisionOutput =
  | {
      ok: boolean;
      source: 'local';
      posesSampled: number;
      collidingPoses: ReadonlyArray<SweptCollidingPose>;
      walks?: ReadonlyArray<SweptWalkReport>;
      diagnostics: ReadonlyArray<KinematicDiagnostic>;
    }
  | { ok: false; source: 'local'; error: string; errorCode?: string };

/**
 * `check_swept_collision` MCP tool. Sweeps the declared joint range(s) and
 * reports measured poses where a moving pair exceeds the configured overlap
 * cutoff, including the worst hit for pairs found only during refinement.
 * Structurally rigid pairs with consistent measurements are left to the static
 * check. Hybrid and connect-placed assemblies retain measured contacts. This
 * wrapper exposes ranges, not explicit samples. An equal-bound range checks
 * a single position and retains its measured contacts.
 * Overlap-walk boundaries expose the same cutoff. Local in-process compute;
 * no network round-trip.
 */
export async function checkSweptCollisionTool(
  input: CheckSweptCollisionInput,
): Promise<CheckSweptCollisionOutput> {
  const { evaluation, model } = await evaluateAndBuildScript(input);
  if (evaluation.exitCode !== 0 || !model) {
    return {
      ok: false,
      source: 'local',
      error: evaluation.diagnostics[0]?.message ?? 'Script evaluation failed.',
      errorCode: evaluation.diagnostics[0]?.code,
    };
  }
  const arm = selectAssembly(model.session.assemblies as Map<string, Assembly>, input.assembly);
  if (!arm) {
    return {
      ok: false,
      source: 'local',
      error: input.assembly
        ? `check_swept_collision: assembly '${input.assembly}' not found.`
        : 'check_swept_collision: no assembly captured by the script.',
      errorCode: 'feature.invalid-args',
    };
  }
  const opts: SweptCollisionOpts = {
    joint: input.joint,
    range: input.range,
    collisionToleranceMm3: input.collision_tolerance_mm3,
  };
  try {
    return await checkSweptCollision(arm, opts);
  } catch (error) {
    if (!isKernelError(error) || error.code !== 'feature.invalid-args') throw error;
    return { ok: false, source: 'local', error: error.message, errorCode: error.code };
  }
}

function selectAssembly(
  assemblies: Map<string, Assembly>,
  name: string | undefined,
): Assembly | undefined {
  if (name !== undefined) return assemblies.get(name);
  return assemblies.values().next().value;
}
