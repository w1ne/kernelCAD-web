// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import type { CompilerDiagnostic } from '../../../../shared/diagnostics/diagnostic';
import type { DraftHistoryResult } from '../../../../kernel/backends/occt/draftWithHistory';

/**
 * `feature.draft.tangent-propagated` when OCCT also tapered planar walls the
 * call did not select. BRepOffsetAPI_DraftAngle propagates a draft along
 * tangent edges, so one wall of a box with filleted vertical edges tapers the
 * whole wall loop. Blends between selected walls are expected and stay silent.
 */
export function draftPropagationDiagnostic(
  featureId: string,
  angleDeg: number,
  selectedFaces: number,
  res: Pick<DraftHistoryResult, 'propagatedFaces' | 'propagatedPlanarFaces'>,
): CompilerDiagnostic | undefined {
  if (res.propagatedPlanarFaces === 0) return undefined;
  return {
    target: 'export-occt',
    code: 'feature.draft.tangent-propagated',
    featureId,
    severity: 'warn',
    message:
      `draft(${angleDeg}): ${selectedFaces} selected face(s) are tangent to other faces, so the taper also ` +
      `drafted ${res.propagatedFaces} unselected face(s), ${res.propagatedPlanarFaces} of them planar walls.`,
    hint:
      'A draft follows tangent edges. To taper only the selected wall, draft before you fillet the edges that ' +
      'join it to its neighbours. To keep the whole loop drafted, select every wall in the tangent chain.',
    nextAction: { kind: 'inspect-message' },
    details: {
      selectedFaces,
      propagatedFaces: res.propagatedFaces,
      propagatedPlanarFaces: res.propagatedPlanarFaces,
    },
  };
}
