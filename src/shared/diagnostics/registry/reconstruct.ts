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
  'reconstruct.assembly.too-many-objects': {
    hintTemplate:
      'Assembly mode rebuilds every object and measures every pair of parts, so it refuses an input with more objects than its fixed limit (the message gives the count and the limit) before any rebuild starts. Split the scene into smaller assemblies, or merge small parts that do not need their own feature tree.',
    nextAction: { kind: 'fix-arg', field: 'data' },
    defaultSeverity: 'error',
    group: 'reconstruct',
    description: 'mesh_to_features was called with assembly: true on an input with more objects than assembly mode accepts.',
  },
  'reconstruct.assembly.fallback-not-written': {
    hintTemplate:
      'The assembly has mesh-fallback parts, no `out` path was given, and the meshes are too large to embed in the script, so their STL files lived only in a scratch directory for the evaluation and are deleted. The returned script loads files that do not exist. Locally, run again with `out` to write the script, the ledger and the part STLs together. On the hosted server, upload each part mesh (request_upload -> asset:<id>) and replace its lib.fromSTL literal with that asset:<id>.',
    nextAction: { kind: 'fix-arg', field: 'out' },
    defaultSeverity: 'warn',
    group: 'reconstruct',
    description: 'mesh_to_features assembly mode returned a script whose lib.fromSTL parts were not written, because no out path was given and the meshes were too large to embed.',
  },
  'reconstruct.assembly.fallback-embedded': {
    hintTemplate:
      'No `out` path was given, so each mesh-fallback part is embedded in the returned script as a data:model/stl;base64 literal and the script evaluates with no files beside it. Nothing to fix. Pass `out` to write the meshes as STL files beside the script instead.',
    nextAction: { kind: 'inspect-message' },
    defaultSeverity: 'info',
    group: 'reconstruct',
    description: 'mesh_to_features assembly mode embedded the mesh-fallback parts in the returned script as base64 data: URIs, because no out path was given.',
  },
} as const satisfies Record<`reconstruct.${string}`, DiagnosticCodeSpec>;
