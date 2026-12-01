// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
//
// Assembly mode of mesh_to_features: a multi-object mesh or STEP rebuilt as
// one assembly script.

import type { DiagnosticCodeSpec } from './types';

export const RECONSTRUCT_CODES = {
  'reconstruct.assembly.part-unsupported': {
    hintTemplate:
      'This part is emitted as its source facets through lib.fromSTL, not as editable features, because its rebuilt feature tree was not faithful or could not be built (the message gives the measured volume IoU, max deviation and reason). Model the part by hand or replace it with a lib.fromSTEP vendor part if it must be edited; the other parts stay parametric.',
    nextAction: { kind: 'rewrite-feature', guidance: 'model the named part by hand (or import its vendor STEP) and replace its lib.fromSTL line in the assembly script' },
    defaultSeverity: 'warn',
    group: 'reconstruct',
    description: 'mesh_to_features assembly mode could not rebuild one part as a faithful feature tree, so that part is a faceted mesh body in the assembly script.',
  },
  'reconstruct.assembly.single-object': {
    hintTemplate:
      'Assembly mode needs at least two named objects, and the input holds one. Drop `assembly` to rebuild the single part, or export each part as its own object (OBJ `o <name>`, one 3MF build item, or one STEP solid per part).',
    nextAction: { kind: 'fix-arg', field: 'assembly' },
    defaultSeverity: 'error',
    group: 'reconstruct',
    description: 'mesh_to_features was called with assembly: true on an input that holds only one object.',
  },
} as const satisfies Record<`reconstruct.${string}`, DiagnosticCodeSpec>;
