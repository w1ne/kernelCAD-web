// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import { genericSweep, getOC, type Face, type GenericSweepConfig, type Point, type Shape3D, type Wire } from 'replicad';
import { accurateVolumeOf, isValidShape } from './booleanRecovery';
import { countSolids } from './edgeFeatureValidity';
import type { Vec3 } from '../../../shared/intent/types';

/** Use one placement for every wire so eccentric openings keep their offsets. */
function placeAtSpineStart(spine: Wire, start: Vec3): (wire: Wire) => Wire {
  const tangent = spine.tangentAt(0).normalize();
  const [tx, ty, tz] = tangent.toTuple();
  tangent.delete();
  const angle = Math.acos(Math.min(1, Math.max(-1, tz))) * 180 / Math.PI;
  // The axis is +Z × tangent. For an antiparallel tangent +X also works.
  const axis: Point = Math.hypot(tx, ty) < 1e-12 ? [1, 0, 0] : [-ty, tx, 0];
  return (wire) => {
    const oriented = tz < 1 - 1e-12 ? wire.rotate(angle, [0, 0, 0], axis) : wire;
    return oriented.translate(start);
  };
}

/** Subtract a swept wire's whole volume. Refuse an incomplete or invalid cut. */
function subtractSweptOpening(outer: Shape3D, opening: Shape3D): Shape3D {
  const result = outer.cut(opening);
  const oc = getOC();
  const removed = accurateVolumeOf(oc, outer.wrapped) - accurateVolumeOf(oc, result.wrapped);
  const expected = accurateVolumeOf(oc, opening.wrapped);
  const fullOpening = removed > 0 && Math.abs(removed - expected) <= Math.max(1e-8, expected * 1e-4);
  if (fullOpening && countSolids(result.wrapped) === 1 && isValidShape(oc, result.wrapped)) return result;

  result.delete();
  throw new Error('sweep could not carry the full profile opening along the rail as one valid solid');
}

export function sweepFaceAlongSpine(
  profile: Face,
  spine: Wire,
  config: GenericSweepConfig,
  smoothStart?: Vec3,
): Shape3D {
  const place = smoothStart === undefined ? undefined : placeAtSpineStart(spine, smoothStart);
  const sweepWire = (wire: Wire) => {
    const placed = place?.(wire) ?? wire;
    try {
      // The correction keeps even a coplanar profile normal to the rail.
      return genericSweep(placed, spine, { ...config, forceProfileSpineOthogonality: true });
    } finally {
      placed.delete();
    }
  };

  // Replicad's wire accessors consume the face handle.
  const holes = profile.clone().innerWires();
  const outer = profile.outerWire();
  let swept: Shape3D | undefined;
  try {
    swept = sweepWire(outer);
    while (holes.length > 0) {
      const cutter = sweepWire(holes.shift()!);
      try {
        const hollow = subtractSweptOpening(swept, cutter);
        swept.delete();
        swept = hollow;
      } finally {
        cutter.delete();
      }
    }
    return swept;
  } catch (error) {
    swept?.delete();
    throw error;
  } finally {
    for (const hole of holes) hole.delete();
  }
}
