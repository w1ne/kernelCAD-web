// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors

import type { DiagnosticCodeSpec } from './types';

export const FEATURE_CODES = {
  // Args & validation (1)
  'feature.invalid-args': {
    hintTemplate: 'Fix the named field on the call args; check type, sign, and units.',
    nextAction: { kind: 'fix-arg', field: 'see-message' },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'A feature call received a missing, malformed, or out-of-range argument.',
  },
  // Kernel op failed (1)
  'feature.kernel-failed': {
    hintTemplate:
      'OCCT rejected the operation. Retry with different params: smaller fillet/chamfer radius, translated mirror source, smaller sweep profile, etc. For shell(), do not just retry a thinner wall: compare the requested wall with the thinnest local feature, and author an explicit hollow (outer.subtract(inner)) if the offset cannot close.',
    nextAction: { kind: 'retry-with-smaller-param', param: 'op-radius-or-thickness', factor: 0.5 },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'The underlying OCCT kernel call failed at runtime for an op-specific reason.',
  },
  'feature.boolean.recovered': {
    hintTemplate:
      'No action needed: the exact boolean failed on coincident or tangent faces and a fuzzy-boolean retry produced a valid solid. To get an exact boolean, move the operands apart or overlap them clearly instead of making faces touch.',
    nextAction: { kind: 'inspect-message' },
    defaultSeverity: 'info',
    group: 'feature',
    description: 'The exact OCCT boolean failed or produced an invalid solid; a fuzzy/glue retry (with optional ShapeFix) succeeded.',
  },
  'feature.boolean.detached-material': {
    hintTemplate:
      'A subtract() cut clean through the only connection to a piece of material, so the remainder is a separate solid with nothing holding it. Extend the cutter so it removes the detached remnant (cut from the free end up to the target face, not a band across the middle), stop the cut before the pieces separate, or make the pieces assembly().part(...) parts.',
    nextAction: {
      kind: 'rewrite-feature',
      guidance: 'extend or stop the cut so the subtract leaves one connected body, and remove the detached remnant',
    },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'A subtract() result has more separate solids than the body it cut: the cut severed material and left a detached remnant.',
  },
  'feature.shell.boolean-fallback': {
    hintTemplate:
      'No action needed: every shell join mode failed, so the wall was built by offsetting the solid inward and subtracting it, then opening the selected face. Check the wall reads as intended.',
    nextAction: { kind: 'inspect-message' },
    defaultSeverity: 'info',
    group: 'feature',
    description: 'shell() fell back to offset-and-subtract after every BRepOffsetAPI_MakeThickSolid join mode failed.',
  },
  'feature.shell.unchanged': {
    hintTemplate:
      'A shell that leaves the volume and the face count alone did not hollow the body. The wall is thicker than the body can take, or the open face was not cut. The unshellled solid is not a successful shell.',
    nextAction: { kind: 'retry-with-smaller-param', param: 'thickness', factor: 0.5 },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'shell() returned a solid with the same volume and the same faces as its input.',
  },
  // Specific retries (2)
  'feature.revolve.crosses-axis': {
    hintTemplate:
      'A revolve profile must stay on one side of the rotation axis. Clamp all path coordinates to x >= 0.',
    nextAction: { kind: 'rewrite-feature', guidance: 'clamp all path coords to x >= 0' },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'A revolve profile crosses the rotation axis instead of staying on one side.',
  },
  'feature.sketch.degenerate-arc': {
    hintTemplate:
      'The arc segment is degenerate. Try a larger radius, different endpoints, or another arc constructor.',
    nextAction: { kind: 'retry-with-smaller-param', param: 'arc-radius-or-endpoints', factor: 0.5 },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'An arc segment in a sketch is degenerate (radius too small, collinear endpoints, etc.).',
  },
  'feature.section.plane-misses-body': {
    hintTemplate:
      'The section plane does not intersect the body. Move the plane offset/origin so it passes through the solid, or check the normal direction.',
    nextAction: { kind: 'fix-arg', field: 'sectionSketch.plane' },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'A shape.sectionSketch / inspect section plane produced no closed section loop because it misses the body.',
  },
  'feature.face-sketch.non-planar': {
    hintTemplate:
      'The selected face is not planar, so it cannot be unrolled to a 2D sketch. Select a planar face (add { ofSurfaceType: "PLANE" } to the query) or use sectionSketch on a curved body.',
    nextAction: { kind: 'fix-arg', field: 'faceSketch.face' },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'A shape.faceSketch target face is non-planar or produced no closed boundary loops.',
  },
  'feature.sketch-offset.collapsed': {
    hintTemplate:
      'The inward offset is at least half the narrowest width of the profile, so nothing is left. Use a smaller distance.',
    nextAction: { kind: 'retry-with-smaller-param', param: 'offset-distance', factor: 0.5 },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'A Sketch.offset distance removes the whole profile.',
  },
  'feature.sketch-offset.split': {
    hintTemplate:
      'The offset is not one profile: a neck or gap closes, or a hole reaches the boundary. Use a smaller distance, or offset each region as its own sketch.',
    nextAction: { kind: 'retry-with-smaller-param', param: 'offset-distance', factor: 0.5 },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'A Sketch.offset result is several separate regions, or touches itself at the requested distance, so it is not one outer loop with holes.',
  },
  'feature.sketch-offset.failed': {
    hintTemplate:
      "The kernel could not offset this profile. Try corners: 'round', a smaller distance, or a simpler profile.",
    nextAction: { kind: 'fix-arg', field: 'offset.distance' },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'A Sketch.offset source profile could not be built, or the kernel returned no closed offset curve.',
  },
  'feature.sketch-boolean.empty': {
    hintTemplate:
      'The sketch boolean leaves no profile: the subtracted profiles cover the whole sketch, or the intersected profiles do not overlap. Move or resize a profile.',
    nextAction: { kind: 'rewrite-feature', guidance: 'Move or resize a profile so that the result keeps some area.' },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'A Sketch.subtract or Sketch.intersect result has no area.',
  },
  'feature.sketch-boolean.split': {
    hintTemplate:
      'The sketch boolean is not one profile: the result is several separate regions, or it touches itself at a point. Overlap the profiles, or extrude each sketch and combine the solids.',
    nextAction: { kind: 'rewrite-feature', guidance: 'Overlap the profiles so that the result is one outline with holes, or extrude each sketch and combine the solids.' },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'A Sketch.union, Sketch.subtract or Sketch.intersect result is several separate regions, or touches itself at a point, so it is not one outer loop with holes.',
  },
  'feature.sketch-boolean.failed': {
    hintTemplate:
      'The kernel could not combine these profiles. Check that every sketch is one closed, non-self-intersecting profile, or extrude the sketches and combine the solids.',
    nextAction: { kind: 'inspect-message' },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'A sketch boolean operand could not be built, or the kernel returned no closed boundary.',
  },
  'feature.async-result.missing-await': {
    hintTemplate:
      'This method returns a Promise — chain it directly on the awaited value, e.g. `(await shape.sectionSketch(...)).extrude(...)`.',
    nextAction: { kind: 'rewrite-feature', guidance: 'await the async Shape method (sectionSketch/faceSketch/silhouette) before chaining a Sketch method on its result' },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'A Sketch/Shape method was accessed directly on the unresolved Promise returned by an async producer (sectionSketch/faceSketch/silhouette) instead of on the awaited value.',
  },
  // W3 face authoring — emboss text + project curve (5)
  'feature.emboss-text.face-too-small': {
    hintTemplate:
      'The text block does not fit on the target face. Lower size, pick a larger face, or use scaleMode "bounds" so the glyphs are normalised to the face extent.',
    nextAction: { kind: 'retry-with-smaller-param', param: 'size', factor: 0.5 },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'embossText: the rendered glyph block exceeds the target face bounds and cannot be wrapped.',
  },
  'feature.emboss-text.depth-zero': {
    hintTemplate:
      'embossText.depth must be non-zero. Use a positive value to emboss out of the face, a negative value to engrave into it.',
    nextAction: { kind: 'fix-arg', field: 'depth' },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'embossText was called with depth === 0; no fuse or cut would change the geometry.',
  },
  'feature.emboss-text.boolean-noop': {
    hintTemplate:
      'The emboss/engrave boolean left the body unchanged — the glyph tool never intersected it. Check the anchor places the text over solid material (not over a hole or off the face) and that the depth sign matches the intent (positive = emboss out, negative = engrave in).',
    nextAction: { kind: 'fix-arg', field: 'anchorU' },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'embossText boolean produced a result whose volume equals the parent volume; the feature had no effect.',
  },
  'feature.subtractive-noop': {
    hintTemplate:
      'A subtractive op (boolean difference, hole, or cutout) removed no material — the tool never intersected the body. Check the cutter/hole position overlaps the target solid, the depth reaches the material, and the operands are in the same coordinate frame.',
    nextAction: { kind: 'rewrite-feature', guidance: 'reposition or resize the cutting tool so it overlaps the target solid' },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'A boolean difference / hole / cutout produced a result whose volume equals the input volume; the cut had no effect.',
  },
  'feature.intersection-empty': {
    hintTemplate:
      'A boolean intersection produced an empty result — the two bodies do not overlap, so the requested common volume is empty. Check the operands share a region of space (same coordinate frame, overlapping positions) and that they intersect as a solid, not merely touch on a face or edge.',
    nextAction: { kind: 'rewrite-feature', guidance: 'reposition or resize the operands so their solids overlap before intersecting' },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'A boolean intersection produced an empty / zero-volume result; the operands do not share a common solid volume.',
  },
  'feature.empty-result': {
    hintTemplate:
      'A solid create (box, cylinder, sphere, extrude, revolve, loft, or sweep) produced an empty or zero-volume shape. Check the dimensions are positive and finite, the profile is a closed non-degenerate sketch, and the sweep/revolve path actually generates volume.',
    nextAction: { kind: 'rewrite-feature', guidance: 'give the create non-degenerate, positive dimensions or a valid closed profile so it produces a solid with volume' },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'A solid primitive or sweep-family create lowered to an empty or zero-volume shape; the result has no material.',
  },
  'feature.sweep.invalid-result': {
    hintTemplate:
      "A transitionMode: 'round' sweep returned a body whose shell is not closed, so no solid can be measured or exported. For a circular (or any closed) profile, pass bendRadius on the polyline sweep: it replaces each sharp corner with an exact tangent arc and builds one valid solid. Otherwise author the arc into the rail itself (or use spine: 'smooth' on a sampled rail) and sweep with transitionMode 'right'. The round corner sews only for some profiles — a polygonal profile builds, a circular one does not.",
    nextAction: { kind: 'rewrite-feature', guidance: 'pass bendRadius to the polyline sweep (exact tangent-arc corners, one valid solid), or put the bend radius into the rail, instead of a round corner on a sharp polyline' },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'A round-corner sweep returned a body that fails solid-level BRepCheck (unsewn tangent-arc corner faces); the invalid body is refused instead of measured or exported.',
  },
  'feature.result.absurd-geometry': {
    hintTemplate:
      'The kernel returned a result with a non-finite or runaway bounding box, a non-positive volume, or a shell larger than the solid it hollowed. Treat the feature as failed: change the operation (e.g. hollow with a boolean subtract of an inner body instead of shell()), simplify the input faces, or reduce the thickness/offset, then re-run.',
    nextAction: { kind: 'rewrite-feature', guidance: 'replace or simplify the feature so the kernel returns a bounded, positive-volume solid; for a failing shell(), subtract an inner offset body instead' },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'Post-feature sanity gate: the kernel returned geometry that cannot be right (non-finite / runaway bounding box, non-positive volume, or an inward shell that grew) without raising an error.',
  },
  'feature.project-curve.no-intersection': {
    hintTemplate:
      'projectCurve could not intersect the source curve with the target face. For open mode, move the source plane or reverse/adjust the world-space direction so the path reaches the selected face. For closed mode, ensure the curve overlaps the face bounds.',
    nextAction: { kind: 'rewrite-feature', guidance: 'move the open source plane or adjust its direction; for closed projection, shift the curve into the face bounds' },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'projectCurve found no intersection between the supplied source path and the selected face in the requested projection direction.',
  },
  'feature.project-curve.curve-empty': {
    hintTemplate:
      'projectCurve received an empty curve source. Build the sketch via path().moveTo(...).lineTo(...).close() so the wire has at least one segment.',
    nextAction: { kind: 'fix-arg', field: 'source.commands' },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'projectCurve.source.commands was empty so no projection could be built.',
  },
  'feature.face.invalid-uv-anchor': {
    hintTemplate:
      'UV anchors must lie in [0, 1] (0=umin/vmin, 0.5=face centre, 1=umax/vmax). Clamp the anchor or recompute against the face bounds.',
    nextAction: { kind: 'fix-arg', field: 'anchorU-or-anchorV' },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'A face-authoring feature received a UV anchor coordinate outside the [0, 1] parametric range.',
  },
  // Face-ref state (6)
  'feature.face-ref.not-resolvable': {
    hintTemplate:
      'The referenced face was not found on the current shape; lineage returned zero hits and the stored snapshot has no match within tolerance. Pick one of the nearest candidate refs printed in the message (or call inspect({ of: \'faces\' }) to enumerate every face that still exists), or apply this feature before the upstream op that removed the original.',
    nextAction: { kind: 'reorder-pipeline', guidance: 'apply this feature before any transform' },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'A face reference could not be resolved to a concrete topological face.',
  },
  'feature.face-ref.not-applicable': {
    hintTemplate:
      "That canonical face doesn't exist on this primitive (sphere has no canonical faces; cylinder has only top/bottom).",
    nextAction: { kind: 'rewrite-feature', guidance: 'use a different primitive or inline FaceQuery' },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'A canonical face name was requested on a primitive that does not expose that face.',
  },
  'feature.face-ref.not-supported': {
    hintTemplate:
      'Use a canonical face name, a label, or an inline FaceQuery / EdgeQuery instead.',
    nextAction: {
      kind: 'rewrite-feature',
      guidance: 'use a canonical face name, label, or inline FaceQuery / EdgeQuery',
    },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'A face-reference form was used that the current feature does not support.',
  },
  'feature.face-ref.ambiguous-after-split': {
    hintTemplate:
      'The referenced face was split into multiple surviving lineage descendants by an upstream op. Pick one of the candidate refs printed in the message, or label the desired piece explicitly via faceLabels({...}) before the splitting op runs.',
    nextAction: { kind: 'reorder-pipeline', guidance: 'apply this feature before the splitting boolean' },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'A named face was split into multiple faces by an upstream boolean and the ref is now ambiguous.',
  },
  'feature.face-ref.removed': {
    hintTemplate:
      'A named face was removed by an upstream boolean. Reference a face that still exists.',
    nextAction: { kind: 'rewrite-feature', guidance: 'reference a face that still exists' },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'A named face was removed by an upstream boolean and no longer exists in the resolved shape.',
  },
  'feature.face-ref.snapshot-fallback-used': {
    hintTemplate:
      'Lineage returned no hits; the entity was recovered by geometry snapshot. The resolution is provisional — re-emit inspect({ of: \'faces\' }) or inspect({ of: \'edges\' }) and update the ref to the lineage-stable form before further edits move the entity beyond tolerance.',
    nextAction: { kind: 'rename', guidance: 'update the ref to the lineage-stable form via inspect({ of: \'faces\' }) / inspect({ of: \'edges\' })' },
    defaultSeverity: 'info',
    group: 'feature',
    description: 'A topology ref resolved via the geometry-snapshot fallback because the lineage path returned zero hits.',
  },
  // Hole-specific target (1)
  'feature.hole.no-target-face': {
    hintTemplate:
      'The hole entry face matched, but no body sits along the bore axis to drill into. Pick an entry face on a different body, or verify the target body extends along the bore axis.',
    nextAction: { kind: 'rewrite-feature', guidance: 'pick an entry face on a body the bore axis enters' },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'A hole feature found its entry face but no solid body lies along the bore axis.',
  },
  'feature.hole.cut-missing': {
    hintTemplate:
      "One or more requested bores would not be cut where requested, so the hole feature failed instead of shipping a part with missing holes. (u, v) are mm offsets from the entry face's centre along world-aligned axes (top/bottom: u=+X, v=+Y; front/back: u=+X, v=+Z; left/right: u=+Y, v=+Z) — NOT world coordinates. Convert a world point: u = worldU - centreU, v = worldV - centreV, using the face centre and span printed in the message, and keep every bore centre inside that span.",
    nextAction: { kind: 'fix-arg', field: 'positions' },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'A hole / holes feature had a bore whose centre was off the entry face, whose depth was zero, or that left material on its axis after the cut.',
  },
  // Created-ref fallback (1, warning)
  'feature.created-ref.fallback-used': {
    hintTemplate:
      'Geometry-snapshot fallback used. Name the upstream feature with .name() and reference it by `<name>.<slot>` to lock the ref against future history edits.',
    nextAction: { kind: 'rename', guidance: 'name the upstream feature with .name() to lock the ref' },
    defaultSeverity: 'warn',
    group: 'feature',
    description: 'A created-ref was resolved via the geometry-snapshot fallback path instead of the topology-stable route.',
  },
  // Selection (2)
  'feature.selection.no-match': {
    hintTemplate:
      'The query matched no edges/faces. Use inspect({ of: \'edges\' }), inspect({ of: \'faces\' }), or inspect({ of: \'face-labels\' }) to inspect what exists, then relax the query.',
    nextAction: { kind: 'call-tool', tool: 'inspect', args: { of: 'edges' } },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'A face/edge query matched zero elements.',
  },
  'feature.selection.ambiguous': {
    hintTemplate:
      'Multiple edges/faces match. Use the plural selector for all matches, or tighten the query.',
    nextAction: { kind: 'rewrite-feature', guidance: 'use the plural selector or tighten the query' },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'A singular face/edge query matched more than one element.',
  },
  // Label state (5)
  'feature.label.unknown-name': {
    hintTemplate: 'Label not found. Call inspect({ of: \'face-labels\' }) to see available labels.',
    nextAction: { kind: 'call-tool', tool: 'inspect', args: { of: 'face-labels' } },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'A face/edge label was referenced that no upstream feature declares.',
  },
  'feature.label.no-upstream-sketch': {
    hintTemplate:
      'Labels work on shapes built from a path() sketch. For primitives or imported shapes, use an inline face/edge query instead.',
    nextAction: {
      kind: 'rewrite-feature',
      guidance: 'use an inline face/edge query for primitives or imported shapes',
    },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'A label was used on a shape that does not have an upstream sketch to attach labels to.',
  },
  'feature.label.unsupported-base': {
    hintTemplate:
      'Labels are supported for extrude only today. Use an inline query as a workaround.',
    nextAction: { kind: 'rewrite-feature', guidance: 'use an inline query as a workaround' },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'A label was used on a base operation that does not yet support labels.',
  },
  'feature.label.mixed-convexity': {
    hintTemplate:
      'The labeled segment matched a mix of convex and concave edges. Split the label across smaller segments, or refine with an EdgeQuery filtering by convexity.',
    nextAction: { kind: 'rewrite-feature', guidance: 'split the label or filter by convexity' },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'A label resolved to a mix of convex and concave edges, which the downstream op cannot accept.',
  },
  'feature.label.collision': {
    hintTemplate: 'Two upstream features declared the same faceLabels name. Rename one.',
    nextAction: {
      kind: 'rename',
      guidance: 'two upstream features declared the same label name; rename one',
    },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'Two upstream features declared the same label name, producing an ambiguous resolution.',
  },
  // Pattern (2) — W2.1
  'feature.pattern.source-not-found': {
    hintTemplate:
      "The pattern source feature was not found. Verify the variable receiving .patternLinear / .patternCircular / .patternGrid is bound from an earlier feature, that the source feature is not suppressed, and that the source FeatureId matches what inspect({ of: 'features' }) reports.",
    nextAction: { kind: 'call-tool', tool: 'inspect', args: { of: 'features' } },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'A pattern feature could not locate its source feature in the recompute graph.',
  },
  'feature.pattern.count-out-of-range': {
    hintTemplate:
      "Pattern count must be an integer >= 2. For grid patterns, both x.count and y.count must be >= 2. If count is a Param, set { min: 2 } on the Param declaration so updates can't lower it below the valid range.",
    nextAction: { kind: 'fix-arg', field: 'count' },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'A pattern feature received a count below the minimum (2) or otherwise out of range.',
  },
  // Sheet metal slice 1 (3) — W2.2
  'feature.sheetMetal.kfactor-invalid': {
    hintTemplate:
      'K-factor must be a finite number in [0, 1]; typical mild-steel/aluminum values are 0.33–0.45. Adjust the kFactor argument to sheetMetal().',
    nextAction: { kind: 'fix-arg', field: 'kFactor' },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'sheetMetal() received a K-factor outside the valid [0, 1] range.',
  },
  'feature.bend.edge-not-linear': {
    hintTemplate:
      '.bend() requires a linear edge; the resolved edge is a curved geometry. Pick an edge that lies on a straight perimeter of the sheet (use inspect({ of: \'edges\' }) to inspect).',
    nextAction: { kind: 'rewrite-feature', guidance: 'pick a linear edge on the sheet perimeter' },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'A .bend() call targeted an edge that is curved rather than linear.',
  },
  'feature.flattenPattern.multi-bend-unsupported': {
    hintTemplate:
      '.flattenPattern() supports at most 2 bends in slice 1. Flatten an upstream Shape with two or fewer bends, or wait for slice 2.',
    nextAction: {
      kind: 'rewrite-feature',
      guidance: 'flatten an upstream Shape with <= 2 bends (slice-1 limit)',
    },
    defaultSeverity: 'error',
    group: 'feature',
    description: '.flattenPattern() was called on a Shape with more than 2 bends, exceeding the slice-1 limit.',
  },
  'feature.flattenPattern.post-bend-geometry': {
    hintTemplate:
      'A cut or feature made after .bend() is not on the flat base plane, so its XY projection is not the flat pattern. Cut the flat blank before bending, keep post-bend cuts on the unbent base, or flatten an upstream blank Shape.',
    nextAction: {
      kind: 'rewrite-feature',
      guidance: 'move the post-bend cut onto the flat blank before .bend(), or cut only the unbent base',
    },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'A post-bend feature cannot be unfolded into the flat pattern and would otherwise be dropped silently.',
  },
  'feature.sheetMetal.crossing-bends': {
    hintTemplate:
      'An { atX } and an { atY } bend line cross (bend lines span the whole blank). Notch the blank outline at the corner (corner relief, at least one bend allowance past each line) so each flange folds on its own, or fold the flanges as separate parts.',
    nextAction: { kind: 'rewrite-feature', guidance: 'add corner relief to the blank outline where the two bend lines cross' },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'Two crossing .bend() lines meet at a corner that still holds material (no corner relief).',
  },
  'feature.sheetMetal.fold-invalid': {
    hintTemplate:
      'The folded sheet is not one closed solid with the conserved volume (input minus bend strip plus arc): flanges collide or the split took the wrong material. Check bend order, bend zones and corner relief.',
    nextAction: { kind: 'rewrite-feature', guidance: 'reorder or respace the bends so no flange folds into another' },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'A .bend() produced several solids, an invalid solid, or lost / overlapped material.',
  },
  'feature.sheetMetal.bead-out-of-bounds': {
    hintTemplate:
      'The stiffening bead footprint (segment expanded by width / 2) extends outside the sheet blank outline. Move from/to inward by at least width / 2 or narrow width.',
    nextAction: { kind: 'fix-arg', field: 'from' },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'A .bead() footprint extends beyond the sheet-metal blank outline.',
  },
  'feature.sheetMetal.bead-crosses-bend': {
    hintTemplate:
      'A stiffening bead overlaps a sheet-metal bend zone (bend line ± bendAllowance / 2). Shorten or shift the bead so its footprint clears every bend zone.',
    nextAction: { kind: 'fix-arg', field: 'from' },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'A .bead() footprint collides with or crosses a sheet-metal bend zone.',
  },
  // Draft (1) — Slice E Task 6/7
  'feature.face-edit.rejected': {
    hintTemplate:
      'moveFaces and offsetFaces on the OCCT kernel only slide a planar face along its normal. Read the message: it names the face and what to change. A sideways hole move or a cylindrical resize is a boolean, not this call.',
    nextAction: { kind: 'rewrite-feature', guidance: 'select a planar face and a displacement along its normal, or build the change as a boolean' },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'moveFaces or offsetFaces refused the request instead of returning a body that is not the one asked for.',
  },
  'feature.face-edit.skipped': {
    hintTemplate:
      'A multi-face edit moved the faces it could and left this one unchanged. Select the refused face on its own, or build that part of the change as a boolean.',
    nextAction: { kind: 'rewrite-feature', guidance: 'move the refused face on its own or build it as a boolean' },
    defaultSeverity: 'warn',
    group: 'feature',
    description: 'moveFaces or offsetFaces selected several faces; one could not slide and was left unchanged.',
  },
  'feature.draft.failed': {
    hintTemplate:
      'Draft failed on the selected face(s). Drafts need a planar neutral plane and a consistent pull direction; check that the face is planar and the angle is < 90°.',
    nextAction: { kind: 'fix-arg', field: 'face' },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'BRepOffsetAPI_DraftAngle could not taper the requested faces.',
  },
  'feature.extrude.taper-failed': {
    hintTemplate:
      'Reduce taperDeg or depth. An inward taper must not close the profile before the far end: depth × tan(taperDeg) must stay below the smallest half-width of the profile.',
    nextAction: { kind: 'fix-arg', field: 'taperDeg' },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'A tapered sketch extrude did not produce one valid frustum-like solid; the profile closed or OCCT could not draft the side faces (spline and Bézier segments give side faces OCCT does not draft).',
  },
  'feature.draft.unchanged': {
    hintTemplate:
      'A draft that leaves the volume and the face count alone did not taper the face. Pick a side face and a pull direction that is not parallel to that face.',
    nextAction: { kind: 'fix-arg', field: 'face' },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'draft() returned a solid with the same volume and the same faces as its input.',
  },
  'feature.draft.tangent-propagated': {
    hintTemplate:
      'A draft follows tangent edges. To taper only the selected wall, draft before you fillet the edges that join it to its neighbours. To keep the whole loop drafted, select every wall in the tangent chain.',
    nextAction: { kind: 'inspect-message' },
    defaultSeverity: 'warn',
    group: 'feature',
    description: 'draft() also tapered planar walls that were not selected, because they are tangent to a selected face through blends.',
  },
  'feature.draft.neutral-plane-derived': {
    hintTemplate:
      'A named neutralPlane different from the drafted face is not yet honored; the parting plane was derived from the face geometry. Full named-neutral-plane support lands in a later slice.',
    nextAction: { kind: 'fix-arg', field: 'neutralPlane' },
    defaultSeverity: 'warn',
    group: 'feature',
    description: 'A draft was given a named neutralPlane distinct from the drafted face; the plane was derived from face geometry instead of the named plane.',
  },
  // SDF (2) — W2.3
  'feature.sdf.field-undefined': {
    hintTemplate:
      'The SDF returned NaN/Infinity at a sample point. Check the field composition — smoothBlend with k <= 0 is undefined, and divide-by-zero inside a custom field produces NaN. Use evaluate_sdf to probe a point near the failure before retrying.',
    nextAction: { kind: 'call-introspection-tool', tool: 'evaluate_sdf' },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'An SDF field returned NaN or Infinity at a sample point during materialization.',
  },
  'feature.sdf.materialize-resolution-out-of-range': {
    hintTemplate:
      'sdf.materialize resolution must be an integer in [10, 200]. Use 30-60 for typical brackets; 80-120 for fine smooth-blends; <30 only when previewing. 200 is the cap to prevent OOM (200^3 = 8M voxels).',
    nextAction: { kind: 'fix-arg', field: 'resolution' },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'sdf.materialize received a resolution outside the supported [10, 200] range.',
  },
  // Reference image (4) — Slice A
  'feature.reference-image.path-not-found': {
    hintTemplate: 'Pass a path that exists relative to the .kcad.ts file.',
    nextAction: { kind: 'check-file-path' },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'referenceImage() was called with a path that does not resolve to a file on disk.',
  },
  'feature.reference-image.invalid-plane': {
    hintTemplate: "Plane must be 'xy', 'xz', 'yz', or { plane: <cardinal>, offset?: number }.",
    nextAction: { kind: 'fix-arg', field: 'plane' },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'referenceImage() was called with a plane argument that is not a recognized cardinal or offset form.',
  },
  'feature.reference-image.scale-out-of-range': {
    hintTemplate: "Pass a scale > 0 and ≤ 10000 mm, or use 'fit-bbox'.",
    nextAction: { kind: 'fix-arg', field: 'scale' },
    defaultSeverity: 'warn',
    group: 'feature',
    description: 'referenceImage() was called with a numeric scale outside the (0, 10000] mm range.',
  },
  'feature.reference-image.format-unsupported': {
    hintTemplate: 'Supported formats: .png, .jpg, .jpeg, .webp.',
    nextAction: { kind: 'fix-arg', field: 'path' },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'referenceImage() was called with a file extension outside the supported raster set.',
  },
  // Render environment (4) — W2 HDRI / IBL
  'feature.render-environment.conflicting-spec': {
    hintTemplate: 'setRenderEnvironment: pass either { preset } or { url }, not both.',
    nextAction: { kind: 'fix-arg', field: 'preset' },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'setRenderEnvironment() received both a preset key and a custom url; only one may be provided.',
  },
  'feature.render-environment.missing-spec': {
    hintTemplate: "setRenderEnvironment: pass a preset key (e.g. 'studio') or a custom { url: '/hdri/...hdr' }.",
    nextAction: { kind: 'fix-arg', field: 'preset' },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'setRenderEnvironment() was called with neither a preset key nor a custom url.',
  },
  'feature.render-environment.unknown-preset': {
    hintTemplate: "Valid presets: 'studio', 'softbox', 'neutral', 'outdoor', 'warehouse'.",
    nextAction: { kind: 'fix-arg', field: 'preset' },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'setRenderEnvironment() was called with a preset key that is not one of the bundled keys.',
  },
  'feature.render-environment.intensity-out-of-range': {
    hintTemplate: 'setRenderEnvironment: intensity must be in (0, 100].',
    nextAction: { kind: 'fix-arg', field: 'intensity' },
    defaultSeverity: 'warn',
    group: 'feature',
    description: 'setRenderEnvironment() received an intensity outside the (0, 100] range; the kernel clamped it to 1.',
  },
  // Camera target (2) — script-callable look-at override
  'feature.camera-target.non-finite-target': {
    hintTemplate: 'setCameraTarget: x, y, z must each be finite numbers (no NaN / Infinity).',
    nextAction: { kind: 'fix-arg', field: 'x' },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'setCameraTarget() received a NaN or non-finite coordinate; the kernel substitutes 0 for the bad axis.',
  },
  'feature.camera-target.invalid-distance': {
    hintTemplate: 'setCameraTarget: distance must be a positive finite number; omit to use auto-fit.',
    nextAction: { kind: 'fix-arg', field: 'distance' },
    defaultSeverity: 'warn',
    group: 'feature',
    description: 'setCameraTarget() received a non-positive or non-finite distance override; the kernel ignores the override and falls back to the auto-fit distance.',
  },
  // Material (3) — Slice A + per-face
  'feature.material.invalid-base-color': {
    hintTemplate: 'Pass a CSS color string or a registered role token to baseColor.',
    nextAction: { kind: 'fix-arg', field: 'baseColor' },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'Shape.material() received a baseColor that is neither a CSS color string nor a registered role token.',
  },
  'feature.material.value-clamped': {
    hintTemplate: 'Numeric PBR fields are clamped to [0, 1] (ior to [1.0, 2.5]).',
    nextAction: { kind: 'fix-arg', field: 'see-message' },
    defaultSeverity: 'warn',
    group: 'feature',
    description: 'Shape.material() received numeric PBR fields outside the canonical ranges; the kernel clamped them.',
  },
  'feature.material.face-label-no-match': {
    hintTemplate:
      "Shape.material({ face: '<label>', ... }) referenced a label that no upstream feature declares via faceLabels. The whole-shape default material is used for all faces. Declare the label on the creating op (e.g. box(..., { faceLabels: { <label>: 'top' } })) and ensure no transform strips the lineage between the creator and the .material() call. Inspect available labels with inspect({ of: 'face-labels' }).",
    nextAction: { kind: 'fix-arg', field: 'face' },
    defaultSeverity: 'warn',
    group: 'feature',
    description: 'Shape.material({ face }) referenced a face label that no upstream feature declares.',
  },
  // Material — W1 extension (glass / anisotropy / textures)
  'feature.material.thickness-negative': {
    hintTemplate: 'Shape.material.thickness is in mm and must be non-negative. Use 0 for a thin shell or omit the field.',
    nextAction: { kind: 'fix-arg', field: 'thickness' },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'Shape.material() received a negative thickness value; the kernel rejects it because Three.MeshPhysicalMaterial.thickness must be non-negative.',
  },
  'feature.material.attenuation-distance-invalid': {
    hintTemplate: 'Shape.material.attenuationDistance must be positive finite mm, or Infinity for no attenuation. Use a positive distance like 10 (mm) for typical glass volumes.',
    nextAction: { kind: 'fix-arg', field: 'attenuationDistance' },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'Shape.material() received a non-positive or non-finite attenuationDistance.',
  },
  'feature.material.anisotropy-rotation-normalized': {
    hintTemplate: 'anisotropyRotation is in degrees and was normalized to [0, 360). Adjust your call to a value in that range to avoid the soft warning.',
    nextAction: { kind: 'fix-arg', field: 'anisotropyRotation' },
    defaultSeverity: 'warn',
    group: 'feature',
    description: 'Shape.material() received an anisotropyRotation outside [0, 360); the kernel normalized the value into range.',
  },
  'feature.material.texture-not-found': {
    hintTemplate: 'Shape.material({ textures: { ...: { path } } }) referenced a path that the texture loader could not resolve. Check the path is correct (absolute, relative-to-script, or https URL) and the file exists.',
    nextAction: { kind: 'fix-arg', field: 'textures' },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'A TextureRef.path could not be resolved at load time.',
  },
  'feature.material.texture-unsupported-format': {
    hintTemplate: 'Supported texture formats are .png, .jpg, .jpeg, .webp. Convert the image to one of these and retry.',
    nextAction: { kind: 'fix-arg', field: 'textures' },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'A TextureRef.path used an extension outside the supported set (.png, .jpg, .jpeg, .webp).',
  },
  'feature.material.texture-oversize-warning': {
    hintTemplate: 'Texture dimensions exceed 2048 px on at least one axis; rendering still works but consider downscaling to keep GPU memory and load time bounded.',
    nextAction: { kind: 'fix-arg', field: 'textures' },
    defaultSeverity: 'warn',
    group: 'feature',
    description: 'A texture image was loaded with a dimension greater than 2048 px; emitted as a soft warning.',
  },
  'feature.material.texture-oversize-error': {
    hintTemplate: 'Texture dimensions exceed 8192 px on at least one axis. Downscale the image (8K is the hard cap) and retry.',
    nextAction: { kind: 'fix-arg', field: 'textures' },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'A texture image was loaded with a dimension greater than 8192 px; the kernel rejects it as oversized.',
  },
  'feature.color.unresolved': {
    hintTemplate: 'Shape.color() takes a role token (servo, gear, beam, shaft, plate, pin, frame, tool) or a #rrggbb hex. Use the hex for a CSS colour name, or .finish(name) for a material look.',
    nextAction: { kind: 'fix-arg', field: 'name' },
    defaultSeverity: 'warn',
    group: 'feature',
    description: 'Shape.color() received a string that is neither a role token nor a #hex colour; renders and exports fall back to the default colour.',
  },
  // Finish (1) — named-finish front door over raw .material()
  'feature.finish.unknown-token': {
    hintTemplate:
      'Shape.finish() was called with a name that is not in the finish table. Pass one of the named finishes (metals: aluminium, anodized-black, brass, copper, …; plastics: abs, pla, delrin, …; glass: glass, glass-tinted, acrylic; paints: paint-matte, paint-gloss), or drop to .material({...}) for raw PBR.',
    nextAction: { kind: 'fix-arg', field: 'name' },
    defaultSeverity: 'error',
    group: 'feature',
    description: 'Shape.finish() received a finish name that the curated finish table does not define; the kernel rejects it rather than silently substituting a default.',
  },
} as const satisfies Record<`feature.${string}`, DiagnosticCodeSpec>;
