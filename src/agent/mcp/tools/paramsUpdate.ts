// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import type { ShapeBackend } from '../../../kernel/backends/backend';
import { isKernelError } from '../../../shared/intent/kernelError';
import type { SoftWarning } from '../../../shared/runtime/softWarning';
import { getActiveMcpSession, setActiveMcpSession } from '../activeSession';

import { captureStepState, createStepEvidence, stepSnapshotsAvailable, type StepEvidence } from './stepEvidence';

export interface ParamsUpdateInput {
  edits: Array<{ name: string; value: number | boolean }>;
}

export interface SerializedShapePreview {
  featureId: string;
  volume: number;
  surfaceArea: number;
  bbox: { min: [number, number, number]; max: [number, number, number] };
}

export type ParamsUpdateOutput =
  | {
      ok: true;
      step: StepEvidence;
      shape: SerializedShapePreview;
      relowered: string[];
      skipped: string[];
      warnings: SoftWarning[];
    }
  | {
      ok: false;
      step?: StepEvidence;
      error: string;
      errorCode?: string;
      errorHint?: string;
    };

export async function paramsUpdateTool(input: ParamsUpdateInput): Promise<ParamsUpdateOutput> {
  const active = getActiveMcpSession();
  if (!active) {
    return {
      ok: false,
      error: 'No active kernelCAD session. Run evaluate_script successfully before calling kcad.params.update.',
      errorCode: 'feature.invalid-args',
      errorHint: 'invalid-args.session.no-active-session',
    };
  }

  const before = active.stepEvidenceSupported === false ? undefined : captureStepState(active.rootShape ?? active.tailShape, { brep: stepSnapshotsAvailable() });
  try {
    const result = await active.session.params.update(input.edits);
    const tailId = active.session.getRecords().at(-1)?.id ?? active.tailId ?? '<unknown>';
    // A param update never changes the record chain, so the root id carries
    // through; its shape is refreshed from the session cache the update
    // repopulated.
    const rootId = active.rootId;
    setActiveMcpSession({
      stepEvidenceSupported: active.stepEvidenceSupported,
      session: active.session,
      tailId,
      tailShape: result.shape,
      rootId,
      rootShape: rootId ? active.session.cachedShapes.get(rootId) : undefined,
    });
    return {
      ok: true,
      step: await createStepEvidence(before, active.stepEvidenceSupported === false ? undefined : captureStepState(getActiveMcpSession()?.rootShape ?? result.shape, { brep: stepSnapshotsAvailable() }), true, []),
      shape: serializeShapePreview(result.shape, tailId),
      relowered: result.relowered,
      skipped: result.skipped,
      warnings: result.warnings,
    };
  } catch (e) {
    return {
      ok: false,
      step: await createStepEvidence(before, undefined, false, []),
      error: e instanceof Error ? e.message : String(e),
      errorCode: isKernelError(e) ? e.code : undefined,
      errorHint: isKernelError(e) ? e.hint : undefined,
    };
  }
}

function serializeShapePreview(shape: ShapeBackend, featureId: string): SerializedShapePreview {
  const bbox = shape.boundingBox();
  return {
    featureId,
    volume: shape.volume(),
    surfaceArea: shape.surfaceArea(),
    bbox: { min: bbox.min, max: bbox.max },
  };
}
