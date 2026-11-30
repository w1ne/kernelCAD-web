// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
//
// Common-solid measurements live here so OcctBackend stays below the
// repository's source-size ratchet.

import { getOC } from 'replicad';
import type { Vec3 } from '../../../shared/intent/types';
import { optimalBoundsOf } from './backendBounds';

export interface IntersectionMetrics {
  volumeMm3: number;
  areaMm2: number;
  bounds?: { min: Vec3; max: Vec3 };
  witness?: Vec3;
}

/** Measure the common solid without the face-unification cost of `intersect`. */
export function measureIntersectionMetrics(
  a: { wrapped: object },
  b: { wrapped: object },
  includeSurfaceContact = false,
): IntersectionMetrics {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const oc = getOC() as any;
  const progress = new oc.Message_ProgressRange_1();
  const common = new oc.BRepAlgoAPI_Common_1();
  const args = new oc.TopTools_ListOfShape_1();
  const tools = new oc.TopTools_ListOfShape_1();
  args.Append_1(a.wrapped);
  tools.Append_1(b.wrapped);
  common.SetArguments(args);
  common.SetTools(tools);
  common.Build(progress);
  try {
    if (!common.IsDone() || common.HasErrors()) {
      throw new Error('OcctBackend.intersectionVolume: the common boolean reported a failure.');
    }
    const shape = common.Shape();
    try {
      const props = new oc.GProp_GProps_1();
      oc.BRepGProp.VolumeProperties_1(shape, props, false, false, false);
      const volumeMm3 = Math.abs(props.Mass());
      props.delete();
      if (!includeSurfaceContact && !(volumeMm3 > 0)) return { volumeMm3, areaMm2: 0 };
      const surface = new oc.GProp_GProps_1();
      oc.BRepGProp.SurfaceProperties_1(shape, surface, false, false);
      const areaMm2 = Math.abs(surface.Mass());
      surface.delete();
      const bounds = optimalBoundsOf(shape);
      let witness: Vec3 | undefined;
      try {
        witness = firstVertexPoint(shape);
      } catch {
        // A witness is supplementary; it must not turn a measured result into an unknown.
      }
      return {
        volumeMm3,
        areaMm2,
        ...(bounds !== undefined ? { bounds } : {}),
        ...(witness !== undefined ? { witness } : {}),
      };
    } finally {
      // Release the common solid's WASM handle after every probe.
      shape.delete();
    }
  } finally {
    common.delete();
    args.delete();
    tools.delete();
    progress.delete();
  }
}

/** Return a topological point on the common B-rep, when one is available. */
function firstVertexPoint(shape: unknown): Vec3 | undefined {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const oc = getOC() as any;
  const explorer = new oc.TopExp_Explorer_2(
    shape,
    oc.TopAbs_ShapeEnum.TopAbs_VERTEX,
    oc.TopAbs_ShapeEnum.TopAbs_SHAPE,
  );
  try {
    if (!explorer.More()) return undefined;
    const current = explorer.Current();
    try {
      const vertex = oc.TopoDS.Vertex_1(current);
      try {
        const point = oc.BRep_Tool.Pnt(vertex);
        try {
          return [point.X(), point.Y(), point.Z()];
        } finally {
          point.delete();
        }
      } finally {
        vertex.delete?.();
      }
    } finally {
      current.delete?.();
    }
  } finally {
    explorer.delete();
  }
}
