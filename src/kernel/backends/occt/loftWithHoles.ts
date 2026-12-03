// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
//
// Loft sections with holes. A kernelCAD sketch is one outer loop plus zero or
// more hole loops (the same command-list convention as `fromDXF` / `fromSVG`
// and the 2D sketch booleans). `replicad` lifts a multi-loop drawing to a
// `Sketches` array, not one `Sketch`, so the single-wire OCCT loft cannot take
// it. This module lofts the outer loops into the wall solid and each matching
// hole loop into a through-cutter, then subtracts the cutters.
//
// Sections carry the same number of loops: outer boundary first, then holes.
// A mismatched hole count is refused instead of silently pairing the wrong
// wires. Holes are matched by position across sections because the 2D boolean
// reader does not promise a stable hole order.

import { getOC } from 'replicad';
import type { SketchCommand } from '../../../shared/capture/sketchCommand';
import { invalidArgs } from '../../../shared/intent/invalidArgs';
import { KernelError } from '../../../shared/intent/kernelError';
import type { OcctBackend } from './occtBackend';
import { isValidShape } from './booleanRecovery';
import { buildNurbsSketchOnPlane, hasNurbsSegments } from './pathNurbsLowerer';
import { completeLoftFromLifted } from './polyhedralRuledLoft';
import { drawingFromCommands, splitSketchLoops } from './sketchToDrawing';

type LoftPlane = {
  plane: 'XY' | 'YZ' | 'XZ';
  origin: [number, number, number];
  rotationDeg?: number;
};

export interface HoledLoftOptions {
  ruled?: boolean;
  faceted?: boolean;
  startPoint?: [number, number, number];
  endPoint?: [number, number, number];
}

export interface HoledLoftRequest {
  sketches: readonly OcctBackend[];
  planes: readonly LoftPlane[];
  /** In-plane rotation center shared by every section (mm, section space). */
  cx: number;
  cy: number;
  opts: HoledLoftOptions;
  fromTriangleMesh: (vertices: Float32Array, indices: Uint32Array) => OcctBackend;
  wrap: (shape: unknown) => OcctBackend;
}

/**
 * Loft command-backed sections that carry holes. Returns `undefined` when no
 * section is holed, so the caller keeps its existing single-loop path.
 *
 * @throws {KernelError} `feature.invalid-args` for a section-loop mismatch or
 *   a holed section with a point termination.
 * @throws {KernelError} `feature.kernel-failed` when a hole cutter cannot be
 *   loomed, removes no material, or leaves an invalid solid.
 */
export function loftHoledSketches(req: HoledLoftRequest): OcctBackend | undefined {
  const loopSets = req.sketches.map((sketch) => {
    const commands = sketch.getSketchCommands();
    return commands ? splitSketchLoops(commands) : null;
  });
  if (!loopSets.some((loops) => loops !== null && loops.length > 1)) return undefined;

  const counts = loopSets.map((loops) => loops?.length ?? 1);
  const loopCount = counts[0];
  if (counts.some((count) => count !== loopCount)) {
    invalidArgs({
      api: 'Sketch.loft(other, opts)',
      path: 'sections',
      gotText: `closed-loop counts ${counts.join(', ')}`,
      requires: 'the same number of closed loops in every section (outer boundary first, then holes)',
      example: 'lower.loft(upper, { spacing: 40 })  // both sections: outer loop + one hole',
      hint: 'Each section is one outer boundary followed by its hole loops, and holes are matched by position between sections. Give every section the same outer loop and the same hole count, or remove the holes.',
    });
  }
  if (req.opts.startPoint !== undefined || req.opts.endPoint !== undefined) {
    invalidArgs({
      api: 'Sketch.loft(other, { startPoint | endPoint })',
      path: 'opts.startPoint / opts.endPoint',
      gotText: 'a point termination on a section with holes',
      requires: 'holed sections to end on a section plane, not a point',
      example: 'lower.loft(upper, { spacing: 40 })  // no startPoint/endPoint',
      hint: 'Loft the holed wall between sections without point terminations, or loft a solid profile and cut the bore afterwards.',
    });
  }

  const sections = orderSectionHoles(loopSets as SketchCommand[][][]);
  const build = (loops: SketchCommand[][]): OcctBackend => {
    const lifted = loops.map((loop, i) => liftLoop(req, loop, req.planes[i], i));
    return completeLoftFromLifted(
      lifted,
      req.opts,
      (vertices, indices) => req.fromTriangleMesh(vertices, indices),
      (shape) => req.wrap(shape),
    );
  };

  let result = build(sections.map((loops) => loops[0]));
  for (let hole = 1; hole < loopCount; hole += 1) {
    const cutter = build(sections.map((loops) => loops[hole]));
    result = subtractHole(result, cutter, hole);
  }
  return result;
}

/** Bounding-box centre of a loop, used only to pair holes across sections. */
function loopCenter(loop: readonly SketchCommand[]): [number, number] {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  const include = (x: number, y: number) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  };
  for (const command of loop) {
    if ('x' in command && 'y' in command) include(command.x.evaluated, command.y.evaluated);
    if ('midX' in command && 'midY' in command) include(command.midX.evaluated, command.midY.evaluated);
  }
  if (!Number.isFinite(minX)) return [0, 0];
  return [(minX + maxX) / 2, (minY + maxY) / 2];
}

/**
 * Reorder each section's holes to follow the previous section's order.
 *
 * `extractLoops` does not promise a stable hole order between sketches — two
 * equal holes can come back left/right in one section and right/left in the
 * next. Pairing by raw loop order would then loft each hole to the wrong one
 * (and can collapse the second cutter inside the first). Match each reference
 * hole to the nearest unused hole instead; the first section is ordered
 * canonically by centre so the reference is deterministic.
 */
function orderSectionHoles(sections: SketchCommand[][][]): SketchCommand[][][] {
  if (sections.length === 0) return sections;
  const ordered = sections.map((loops) => loops.slice());
  ordered[0].splice(
    1,
    ordered[0].length - 1,
    ...ordered[0].slice(1).sort((a, b) => {
      const [ax, ay] = loopCenter(a);
      const [bx, by] = loopCenter(b);
      return ax === bx ? ay - by : ax - bx;
    }),
  );
  for (let i = 1; i < ordered.length; i += 1) {
    const references = ordered[i - 1].slice(1).map(loopCenter);
    const remaining = ordered[i].slice(1).map((loop, index) => ({ loop, index }));
    const matched: SketchCommand[][] = [ordered[i][0]];
    for (const [rx, ry] of references) {
      let best = 0;
      let bestDistance = Infinity;
      for (let j = 0; j < remaining.length; j += 1) {
        const [hx, hy] = loopCenter(remaining[j].loop);
        const distance = (hx - rx) ** 2 + (hy - ry) ** 2;
        if (distance < bestDistance) {
          bestDistance = distance;
          best = j;
        }
      }
      matched.push(remaining[best].loop);
      remaining.splice(best, 1);
    }
    ordered[i].splice(0, ordered[i].length, ...matched);
  }
  return ordered;
}

/** Lift one loop onto its section plane, applying the shared in-plane rotation. */
function liftLoop(
  req: HoledLoftRequest,
  loop: readonly SketchCommand[],
  plane: LoftPlane,
  index: number,
): unknown {
  const rotationDeg = plane.rotationDeg ?? 0;
  if (!Number.isFinite(rotationDeg)) {
    throw new Error(`loft: planes[${index}].rotationDeg must be finite (got ${rotationDeg}).`);
  }
  if (hasNurbsSegments(loop as SketchCommand[])) {
    return buildNurbsSketchOnPlane(loop as SketchCommand[], plane.plane, {
      origin: plane.origin,
      rotationDeg,
      rotationCenter: [req.cx, req.cy],
    });
  }
  const drawing = drawingFromCommands(loop);
  const turned = rotationDeg === 0 && req.cx === 0 && req.cy === 0
    ? drawing
    : drawing.rotate(rotationDeg, [req.cx, req.cy]);
  return turned.sketchOnPlane(plane.plane, plane.origin as never);
}

/** Cut one lofted hole and verify it removed material without breaking the solid. */
function subtractHole(outer: OcctBackend, cutter: OcctBackend, hole: number): OcctBackend {
  const before = outer.volume();
  const cutterVolume = cutter.volume();
  if (!(cutterVolume > 0) || !Number.isFinite(cutterVolume)) {
    throw new KernelError(
      'feature.kernel-failed',
      `Sketch.loft: hole ${hole} collapsed to a zero-volume cutter.`,
      undefined,
      'Give the hole loop a non-zero area in every section.',
    );
  }
  let result: OcctBackend;
  try {
    result = outer.subtract(cutter);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new KernelError(
      'feature.kernel-failed',
      `Sketch.loft: hole ${hole} cut failed: ${detail}`,
      undefined,
      'Check that each hole stays inside the outer boundary in every section and does not touch the wall.',
    );
  }
  const after = result.volume();
  if (!(after > 0) || after >= before - 1e-6 * Math.max(1, before)) {
    throw new KernelError(
      'feature.kernel-failed',
      `Sketch.loft: hole ${hole} removed no material from the lofted wall.`,
      undefined,
      'The hole loop must lie inside the outer boundary in every section. Check that the loop order is outer first, then holes.',
    );
  }
  const raw = (result.getReplicadShape() as unknown as { wrapped?: unknown }).wrapped;
  if (!isValidShape(getOC(), raw)) {
    throw new KernelError(
      'feature.kernel-failed',
      `Sketch.loft: subtracting hole ${hole} left an invalid solid.`,
      undefined,
      'Check that each hole stays inside the outer boundary in every section and does not touch the wall.',
    );
  }
  return result;
}
