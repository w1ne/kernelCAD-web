// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors

import type { DiagnosticCodeSpec } from './types';

export const DRAWING_CODES = {
  'drawing.review.incomplete': {
    hintTemplate: 'Inspect report.review requirements and decisions. Declared callout coverage does not certify manufacturing intent.',
    nextAction: { kind: 'fix-arg', field: 'options.reviewPlans' },
    defaultSeverity: 'warn', group: 'drawing',
    description: 'A declared drawing review has failed critical coverage or unresolved engineering decisions.',
  },
  'drawing.annotation.override-missing': {
    hintTemplate: 'An annotation override ID no longer exists in this drawing. Review the current drawing report and remove or replace the stale ID.',
    nextAction: { kind: 'fix-arg', field: 'options.annotationOverrides' },
    defaultSeverity: 'warn',
    group: 'drawing',
    description: 'An annotation override refers to a missing or changed drawing feature.',
  },
  // Drawings — GD&T + section-view annotation kinds (4). 'hole' / 'fillet' /
  // 'chamfer' reuse 'feature.selection.no-match' (same failure shape as the
  // existing radius/diameter/angular kinds); these four are for the parts of
  // the drawing surface with no existing analogue. plane-misses-body and
  // annotation.overlap are reserved for the not-yet-shipped section-view and
  // collision-solver work so a later slice doesn't need a second catalog bump.
  'drawing.datum.unresolved': {
    hintTemplate:
      "A 'datum' annotation's face query matched zero or more than one face. Inspect the model with inspect({ of: 'faces' }) / inspect({ of: 'face-labels' }), then tighten the query or add 'near'.",
    nextAction: { kind: 'call-tool', tool: 'inspect', args: { of: 'faces' } },
    defaultSeverity: 'error',
    group: 'drawing',
    description: "A drawing 'datum' annotation's face query could not be resolved to exactly one face.",
  },
  'drawing.tolerance.feature-unresolved': {
    hintTemplate:
      "An 'fcf' (feature control frame) annotation's edge/face query could not be resolved. Inspect the model with inspect({ of: 'edges' }) / inspect({ of: 'faces' }), then tighten the query or add 'near'.",
    nextAction: { kind: 'call-tool', tool: 'inspect', args: { of: 'edges' } },
    defaultSeverity: 'error',
    group: 'drawing',
    description: "A drawing 'fcf' annotation's referenced feature (edge or face) could not be resolved to exactly one match.",
  },
  'drawing.section.plane-misses-body': {
    hintTemplate:
      'The section cutting plane does not intersect the model bounding box. Move the plane origin so it passes through the body, or check the plane normal.',
    nextAction: { kind: 'fix-arg', field: 'options.sections[i].plane' },
    defaultSeverity: 'error',
    group: 'drawing',
    description: 'A drawing section-view cutting plane does not intersect the body being drawn.',
  },
  'drawing.style.architectural-suggested': {
    hintTemplate:
      "This looks like a building or room, so datums, flatness and ISO 2768 do not apply. Re-export with options.style: 'architectural' for a floor plan (section ~1 m above the base, wall / opening dimensions, room labels with area, scale bar, north arrow), or pass options.style: 'mechanical' to keep the part sheet.",
    nextAction: { kind: 'fix-arg', field: 'options.style' },
    defaultSeverity: 'warn',
    group: 'drawing',
    description: 'A building-sized model (footprint at least 2.5 m × 2.5 m, at least 2 m tall) was drawn with the default mechanical drawing style.',
  },
  'drawing.text.placement': {
    hintTemplate: 'An exported SVG/PDF drawing text label is clipped or overlaps another label or a reserved title-block region. Inspect the sheet, adjust annotation offsets, or increase options.sheet.',
    nextAction: { kind: 'fix-arg', field: 'options.annotationOverrides' },
    defaultSeverity: 'warn',
    group: 'drawing',
    description: 'Actual serialized drawing text has a PDF-font-bounds placement defect.',
  },
  'drawing.view.placement': {
    hintTemplate: 'A projected drawing view leaves the sheet frame or conflicts with another view or a reserved title-block region. Increase options.sheet (or use auto), re-export, and inspect the resulting drawing.',
    nextAction: { kind: 'fix-arg', field: 'options.sheet' },
    defaultSeverity: 'warn',
    group: 'drawing',
    description: 'A projected drawing view occupies invalid sheet space; this does not assess annotation glyphs or manufacturing tolerances.',
  },
  'drawing.annotation.overlap': {
    hintTemplate:
      'Two drawing annotations overlap on the sheet. Reorder the annotations array, pass a different `view`, or add `offset` to push one of them further out.',
    nextAction: { kind: 'rewrite-feature', guidance: 'reorder annotations, change view, or add offset to separate overlapping callouts' },
    defaultSeverity: 'warn',
    group: 'drawing',
    description: 'Two rendered drawing annotations occupy overlapping sheet-space text/leader regions.',
  },
  // Drawings — automatic dimensioning + GD&T (2). Both warn: the sheet still
  // exports with every annotation the rules could derive, and the diagnostic
  // names what the rules could not decide instead of dropping it silently.
  'drawing.auto.datum-ambiguous': {
    hintTemplate:
      "autoAnnotate could not establish one or more datums from the part's planar faces (A = largest planar face, B / C = largest planar faces orthogonal to it). Declare the missing datum with shape.datum('B', faceQuery) or options.autoAnnotate.datums, then re-export.",
    nextAction: { kind: 'call-tool', tool: 'inspect', args: { of: 'faces' } },
    defaultSeverity: 'warn',
    group: 'drawing',
    description: 'Automatic drawing annotation could not derive a datum reference frame (A/B/C) from the planar faces of the part.',
  },
  'drawing.auto.hole-unclassified': {
    hintTemplate:
      'autoAnnotate found a bore it cannot express as a simple, counterbored or countersunk hole (stacked bores, an internal duct, or an axis off the principal views), so it has no automatic callout. Dimension it with an options.annotations hole / diameter entry.',
    nextAction: { kind: 'rewrite-feature', guidance: 'add an options.annotations hole or diameter entry for the named bore' },
    defaultSeverity: 'warn',
    group: 'drawing',
    description: 'Automatic drawing annotation found a cylindrical bore that is not a simple, counterbored or countersunk hole along a principal view axis.',
  },
  'drawing.auto.mesh-facets-skipped': {
    hintTemplate:
      'autoAnnotate left the triangle facets of a mesh-derived part (lib.fromSTL / fromOBJ / fromPLY / from3MF) out of hole, radius, chamfer and planar-face recognition: facets are not designed features. Use lib.fromSTEP for a part that needs automatic callouts, or dimension it with options.annotations entries.',
    nextAction: { kind: 'rewrite-feature', guidance: 'import the part with lib.fromSTEP, or add options.annotations entries for its dimensions' },
    defaultSeverity: 'info',
    group: 'drawing',
    description: 'Automatic drawing annotation skipped the triangle facets of a mesh-derived (STL/OBJ/3MF) body.',
  },
  'drawing.balloons.bom-unavailable': {
    hintTemplate:
      'Balloons and the parts-list table are filled from inspect({ of: \'bom\' }). Return assembly.model() with named parts, or omit balloons/partsList.',
    nextAction: { kind: 'rewrite-feature', guidance: 'return assembly.model() so a BOM can be extracted, or omit balloons/partsList' },
    defaultSeverity: 'warn',
    group: 'drawing',
    description: 'svg-drawing balloons or partsList was requested but the script has no assembly, so no BOM rows exist to number balloons or fill the table.',
  },
  // Declared dimensions (shape.dimension()) in the 3D viewer (1). Warn: the
  // build and every other dimension still ship; only this one is skipped.
  'drawing.dimension.unresolved': {
    hintTemplate:
      "A shape.dimension() edge/face query matched zero or more than one entity, or a diameter/radius edge is not a circle, or an angular edge is not straight. Inspect the model with inspect({ of: 'edges' }) / inspect({ of: 'faces' }), then tighten the query or add 'near'.",
    nextAction: { kind: 'call-tool', tool: 'inspect', args: { of: 'edges' } },
    defaultSeverity: 'warn',
    group: 'drawing',
    description: 'A declared dimension (shape.dimension()) could not be resolved to its geometry, so the viewer skipped it.',
  },
} as const satisfies Record<`drawing.${string}`, DiagnosticCodeSpec>;
