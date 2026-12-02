// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
//
// Mesh / scan → editable feature tree. Its own registry family, composed at
// the TAIL of TOOL_REGISTRY: kernelCAD-server consumes the historical registry
// order as part of the public contract, so a new family is appended rather
// than slotted next to the reference-ingest tools — every existing index
// stays put.
import { meshToFeaturesTool } from '../tools/meshToFeatures';
import type { ToolRegistryEntry } from './types';

const meshToFeaturesToolEntry: ToolRegistryEntry = {
  definition: {
    name: 'mesh_to_features',
    description:
      'Use this when you are handed an STL, OBJ or 3MF of a mostly prismatic mechanical part (plate, ' +
      'bracket, spacer, flange, housing block) and need an EDITABLE kernelCAD model of it rather than ' +
      'a faceted lib.fromSTL import — or a STEP file whose solid you need as an editable feature tree ' +
      'rather than a dumb lib.fromSTEP body (one solid; pass solid for a multi-solid file; the exact ' +
      'B-rep is tessellated finely and `source` reports the deflection the fidelity is measured to). ' +
      'Deterministic, measured, self-verifying: it welds and checks the ' +
      'mesh, segments planes and cylinders, picks the extrusion axis, slices each band and fits exact ' +
      'lines / arcs / circles, snaps near-round values (each snap recorded), then emits a readable ' +
      '.kcad.ts with named param()s — a revolve for concentric round stacks, extruded profiles ' +
      'otherwise, .hole()/.holes() for through, blind and counterbored bores (axial and side-drilled), ' +
      '.cutout() for pockets, .fillet() for constant-radius edge blends (radius measured on the sharp ' +
      'edge, edges grouped by radius and picked with the shortest exact edge query), boolean ' +
      'subtractions for what no drilling feature can reach. It then ' +
      'EVALUATES that script and compares it with the mesh: volume IoU (column ray casting) and ' +
      'symmetric surface deviation (max + RMS), over up to 4 refinement passes. Returns { script, ' +
      'ledger, fidelity: { maxDeviationMm, rmsMm, volumeIoU, verdict: faithful | approximate | failed, ' +
      'thresholds }, unmatchedRegions, features, passes }. A fillet or sharp reading is kept by which ' +
      'measures better; variable-radius blends and chamfers are reported, not forced. The verdict is computed from the numbers — ' +
      'faithful needs IoU >= min_iou AND max deviation <= max_deviation_mm AND a watertight mesh AND no ' +
      'unmatched region. Freeform surfaces, tilted planes and side bosses are listed in ' +
      'unmatchedRegions (reference.mesh.freeform-region-unmatched), never silently dropped. The ledger ' +
      'uses fact ids equal to param names, so resolve_assumptions on the written ' +
      '<out>.ledger.json yields paramOverrides for set_param. Pass { out } to write the script and ' +
      'ledger; the mesh itself is never modified. Pass { assembly: true } for a multi-object export ' +
      '(OBJ o/g objects, 3MF build items with their transforms, every STEP solid): each object is ' +
      'rebuilt on its own and the result is ONE assembly() script with one named part per object at ' +
      'its source placement. A faithful part keeps its features with params prefixed by the part name ' +
      '(plate_hole1Diameter); any other part is loaded with lib.fromSTL from <out-stem>.parts/<name>.stl ' +
      '(with out) or from an embedded data:model/stl;base64 literal (without out), and flagged ' +
      'reconstruct.assembly.part-unsupported — no features are invented. ' +
      'Returns parts [{ name, sourceName, status: parametric | mesh-fallback, fidelity, features, reason }], ' +
      'where sourceName is the object label (decoded for 3MF) and name is its unique script identifier; ' +
      'relationships (coaxial, with radial clearance only between a round body and the hole it sits in; planar-contact; clearance with min distance, ' +
      'interference flag and overlap volume) — measured, never turned into mates — and fidelity ' +
      '{ verdict: faithful only when every part is parametric and faithful, else partial; worst-part ' +
      'IoU and deviation }. A coaxial hole/round fit with positive clearance between two parametric ' +
      'parts gets a shared fitNClearance param so editing the hole diameter regenerates the round part. ' +
      'A single-object input with assembly is refused with reconstruct.assembly.single-object, and an input with more than 64 objects with reconstruct.assembly.too-many-objects.',
    inputSchema: {
      type: 'object',
      properties: {
        file: { type: 'string', description: 'Path to a .stl (binary or ASCII), .obj or .3mf mesh, or a .step/.stp file. One of file / data is required.' },
        data: { type: 'string', description: 'Mesh or STEP bytes as base64 — use when the server cannot see your filesystem.' },
        format: { type: 'string', enum: ['stl', 'obj', '3mf', 'step'], description: 'Format override; default from the extension or the content (an ISO-10303-21 header is STEP).' },
        solid: { type: 'integer', minimum: 0, description: 'STEP only: 0-based solid to rebuild when the file holds more than one (inspect with of: "step" lists them). A multi-solid STEP without it is refused.' },
        out: {
          type: 'string',
          description: 'Write the emitted script to this .kcad.ts path and the assumption ledger to the sibling .ledger.json.',
        },
        min_iou: { type: 'number', description: 'Volume IoU a faithful verdict requires. Default 0.98.' },
        max_deviation_mm: {
          type: 'number',
          description: 'Max surface deviation (mm) a faithful verdict allows. Default max(0.25, 0.1 % of the bbox diagonal).',
        },
        max_passes: { type: 'number', description: 'Refinement passes, 1–4. Default 4; stops early at the first faithful pass.' },
        weld_tolerance_mm: { type: 'number', description: 'Vertex weld distance in mm. Default max(1e-4, 1e-6 × bbox diagonal).' },
        max_triangles: { type: 'number', description: 'Refuse meshes above this triangle count instead of stalling. Default 300000.' },
        assembly: {
          type: 'boolean',
          description:
            'Split a multi-object OBJ / 3MF / STEP into named parts and emit one assembly script (parametric parts plus lib.fromSTL fallbacks, measured relationships). Needs at least two and at most 64 objects. Default false.',
        },
      },
    },
  },
  handler: input => meshToFeaturesTool(input as Parameters<typeof meshToFeaturesTool>[0]),
};

export const meshReconstructToolEntries: ToolRegistryEntry[] = [meshToFeaturesToolEntry];
