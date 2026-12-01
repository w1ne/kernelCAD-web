// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
// src/agent/mcp/tools/checkPhysics.ts
//
// MCP tool: verify({ check: 'physics' }). Runs the full mechanism-truth
// probe with the physics criteria enabled: static equilibrium and
// drop-on-release, plus the kinematic disconnect / interference / DOF checks.
// This is the agent-facing "is the assembly actually functional?" gate.

import { evaluateAndBuildScript, type EvaluateInput } from '../../cli/commands/evaluate';
import type { Assembly } from '../../../modeling/capture/assembly';
import {
  checkMechanismTruth,
  type MechanismCoverage,
} from '../../../modeling/runtime/mechanismTruth';
import { loadMujocoSession } from '../../../modeling/runtime/mujocoSession';
import { checkContactDynamics, type CheckContactDynamicsOutput } from './checkContactDynamics';
import type { ContactDynamicsStudyInput } from '../../../modeling/runtime/contactDynamics';
import { parseContactDynamicsToolInput } from './contactDynamicsInput';
import type { CompilerDiagnostic } from '../../../shared/diagnostics/diagnostic';

export interface CheckPhysicsInput extends EvaluateInput {
  /** Assembly name when the script defines more than one. */
  assembly?: string;
  /** Set false to run only the kinematic criteria (no physics engine). Default true. */
  physics?: boolean;
  /** Optional explicit forward-dynamics contact acceptance run. */
  dynamics?: unknown;
}

export type CheckPhysicsOutput =
  | CheckContactDynamicsOutput
  | {
      ok: boolean;
      source: 'local';
      mechanism: 'real' | 'broken' | 'unverified';
      failures: readonly CompilerDiagnostic[];
      coverage?: MechanismCoverage;
    }
  | { ok: false; source: 'local'; error: string; errorCode?: string };

function contactStudyInput(input: CheckPhysicsInput): ContactDynamicsStudyInput | undefined {
  if (input.dynamics === undefined) return undefined;
  if (input.physics === false) throw new Error('Dynamics requires physics enabled.');
  return parseContactDynamicsToolInput(input.dynamics);
}

/**
 * `verify({ check: 'physics' })` — full mechanism truth with physics.
 *
 * `ok` is true only when every sampled pose passes the kinematic criteria
 * AND the physics static-equilibrium and drop-on-release criteria pass. A
 * budget-limited run returns `mechanism: 'unverified'` with `ok: false` so
 * an agent can retry with simpler geometry or a narrower pose scope.
 */
export async function checkPhysicsTool(input: CheckPhysicsInput): Promise<CheckPhysicsOutput> {
  let dynamics: ContactDynamicsStudyInput | undefined;
  try {
    dynamics = contactStudyInput(input);
  } catch (error) {
    return { ok: false, source: 'local', mode: 'contact-dynamics', error: error instanceof Error ? error.message : String(error) };
  }
  const { evaluation, model } = await evaluateAndBuildScript(input);
  if (!model) {
    const first = evaluation.diagnostics.find(d => d.severity === 'error') ?? evaluation.diagnostics[0];
    return {
      ok: false,
      source: 'local',
      error: first?.message ?? 'Script evaluation failed.',
      errorCode: first?.code,
    };
  }
  // A script that built but captured no assembly (a plain part, or empty
  // source) is a caller error, not an evaluation failure (server#979).
  if (model.session.assemblies.size === 0) {
    return {
      ok: false,
      source: 'local',
      error: 'physics: no assembly captured by the script; the physics check needs a script that returns an assembly.',
      errorCode: 'feature.invalid-args',
    };
  }
  const assemblies = model.session.assemblies as Map<string, Assembly>;
  const arm = input.assembly !== undefined ? assemblies.get(input.assembly) : assemblies.values().next().value;
  if (!arm) {
    return {
      ok: false,
      source: 'local',
      error: input.assembly
        ? `physics: assembly '${input.assembly}' not found.`
        : 'physics: no assembly captured by the script.',
      errorCode: 'feature.invalid-args',
    };
  }
  if (dynamics !== undefined) return checkContactDynamics(arm, dynamics);
  const verdict = input.physics === false
    ? await checkMechanismTruth(arm)
    : await checkMechanismTruth(arm, { physicsCheck: true, physicsSessionFactory: loadMujocoSession });
  return {
    ok: verdict.mechanism === 'real' && !verdict.failures.some(failure => failure.severity === 'error'),
    source: 'local',
    mechanism: verdict.mechanism,
    failures: verdict.failures,
    ...(verdict.coverage !== undefined ? { coverage: verdict.coverage } : {}),
  };
}
