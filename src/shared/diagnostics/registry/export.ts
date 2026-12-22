// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors

import type { DiagnosticCodeSpec } from './types';

export const EXPORT_CODES = {
  'export.scene.requires-brep': {
    hintTemplate: 'Select B-rep parts explicitly or replace the named mesh parts with B-rep geometry, then export again.',
    nextAction: { kind: 'fix-arg', field: 'feature_id' },
    defaultSeverity: 'error',
    group: 'export',
    description: 'The requested scene export needs B-rep geometry for all selected parts.',
  },
  // Export (19)
  'export.feature-not-found': {
    hintTemplate:
      'The feature_id passed to export was not found. Use inspect({ of: \'features\' }) to see available IDs.',
    nextAction: { kind: 'call-tool', tool: 'inspect', args: { of: 'features' } },
    defaultSeverity: 'error',
    group: 'export',
    description: 'An export tool received a feature_id that does not match any feature in the recompute graph.',
  },
  'export.no-shape': {
    hintTemplate: 'The script did not return a shape. End the script with `return <shape>`.',
    nextAction: { kind: 'add-return' },
    defaultSeverity: 'error',
    group: 'export',
    description: 'The script produced no shape to export (no return value and no captured records).',
  },
  'export.options-format-mismatch': {
    hintTemplate:
      'options.format must equal the top-level format. Set options.format to the same value, or omit options.',
    nextAction: { kind: 'fix-arg', field: 'options.format' },
    defaultSeverity: 'error',
    group: 'export',
    description: 'The per-format options payload carried a discriminator that did not match the top-level format.',
  },
  'export.mesh.tolerance-invalid': {
    hintTemplate:
      'Set options.tolerance to a finite number of at least 0.001 mm. options.angularToleranceDeg, when supplied, must be greater than 0 and at most 180 degrees.',
    nextAction: { kind: 'fix-arg', field: 'options.tolerance' },
    defaultSeverity: 'error',
    group: 'export',
    description: 'An STL, 3MF, or OBJ export received an invalid mesh-tolerance option; refusal happens before the output file is written.',
  },
  'export.dxf.non-planar': {
    hintTemplate:
      'This is a 3D part, not a flat plate or panel. Use `options.section: { axis, at }` for a cross-section, `flatten_pattern` for sheet metal, or STEP/STL for the solid.',
    nextAction: { kind: 'fix-arg', field: 'options.section' },
    defaultSeverity: 'error',
    group: 'export',
    description: 'A DXF export was attempted on a 3D part that is not a flat plate or panel (not a constant-thickness plate or extruded profile) without options.section, or the section plane missed the part.',
  },
  'export.3mf.not-watertight': {
    hintTemplate:
      'The exported mesh has non-manifold edges (likely a self-intersecting cone tessellation or an open shell). Re-mesh via Manifold, raise OCCT mesh deflection, or re-author the offending surface via nurbsSurfaceLowerer; see the K1 mesher gap.',
    nextAction: { kind: 'rewrite-feature', guidance: 'remesh via Manifold, raise mesh deflection, or re-author the offending surface via nurbsSurfaceLowerer' },
    defaultSeverity: 'error',
    group: 'export',
    description: 'A 3MF part mesh has open or non-manifold edges after the heal pass. Within the shared defect budget the file is written with a warning; past it the export fails and names the counts.',
  },
  'export.stl.fuse-skipped': {
    hintTemplate:
      'The STL holds one closed shell per part instead of a fused solid, because fusing parts with many overlapping free-form faces (threads, dense lofts) takes minutes. Slicers union overlapping shells, so print as-is; for one fused solid, export the parts you need with `export({ format: "stl", feature_id })` or build a `Scene.toUnion()` yourself and accept the wait.',
    nextAction: { kind: 'rewrite-feature', guidance: 'print the multi-shell STL as-is, or fuse the parts explicitly with Scene.toUnion() when one solid is required' },
    defaultSeverity: 'warn',
    group: 'export',
    description: 'A multi-part Scene STL skipped the world-frame fuse because two overlapping parts carry more free-form face pairs than the fuse budget; each part is written as its own closed shell.',
  },
  'export.3mf.plate-overflow': {
    hintTemplate:
      'The file was written, but some parts sit past the bed edge. Pass options.printer with a larger bed, export fewer parts per plate (one export per plate), or split the parts across several 3MF files.',
    nextAction: { kind: 'fix-arg', field: 'options.printer' },
    defaultSeverity: 'warn',
    group: 'export',
    description: 'A 3MF export with arrange \'plate\' packed more parts than fit the printer bed; the overflowing parts were placed past the bed edge.',
  },
  'export.3mf.exceeds-bed': {
    hintTemplate:
      'The file was written, but the named parts cannot print on this bed. Pass options.printer with a larger bed or build height, reorient the part (options.orient), or split it into printable sub-parts.',
    nextAction: { kind: 'fix-arg', field: 'options.printer' },
    defaultSeverity: 'warn',
    group: 'export',
    description: 'A 3MF export with arrange \'plate\' or \'assembled\' holds a part (or assembled object) larger than the printer bed in X/Y or taller than its build height.',
  },
  'export.mesh.not-watertight': {
    hintTemplate:
      'The exported STL has open edges after the heal pass. Re-author the junctions at the reported crack-cluster locations with >=0.1 mm of overlap or offset instead of exact tangency/coincidence, then re-export. Use --no-verify only to inspect the broken mesh, never to ship it.',
    nextAction: { kind: 'rewrite-feature', guidance: 'add >=0.1 mm overlap/offset at the reported crack locations instead of exact tangency' },
    defaultSeverity: 'error',
    group: 'export',
    description: 'A finished STL export failed the post-export edge-adjacency watertight verify (open or over-shared mesh edges remain).',
  },
  'export.mesh.tolerance-not-met': {
    hintTemplate:
      'The sampled B-rep-to-triangle measurement exceeded the requested tolerance threshold. The file was kept for inspection. Try a finer options.tolerance and inspect the exported mesh; sampled measurements are not a certified global bound.',
    nextAction: { kind: 'fix-arg', field: 'options.tolerance' },
    defaultSeverity: 'error',
    group: 'export',
    description: 'The sampled maximum distance from exact B-rep surface samples to the exported triangles exceeded 1.05 times the requested mesh tolerance; the file remains available for inspection.',
  },
  'export.mesh.tolerance-unavailable': {
    hintTemplate:
      'Mesh tolerance needs an exact B-rep surface to compare with the exported triangles. This mesh solid has no B-rep source, so its existing triangles cannot be remeshed or measured against the requested tolerance.',
    nextAction: { kind: 'fix-arg', field: 'options.tolerance' },
    defaultSeverity: 'error',
    group: 'export',
    description: 'A mesh-solid STL/3MF/OBJ export requested a B-rep-based mesh tolerance, but only an input triangle mesh is available.',
  },
  'export.brep.invalid': {
    hintTemplate:
      'The exported solid fails the B-rep validity check (BRepCheck) — typically an unorientable face or broken topology left by a boolean on imported geometry. Rebuild the affected region as one clean boolean with well-formed operands (or re-import the source body and apply the change again with >=0.1 mm overlap), then re-export. Downstream tools and benchmark validity gates can reject a STEP that fails this check even when it renders correctly.',
    nextAction: { kind: 'rewrite-feature', guidance: 'rebuild the BRepCheck-invalid region with clean operands; do not ship invalid topology' },
    defaultSeverity: 'error',
    group: 'export',
    description: 'A STEP export produced a B-rep that fails BRepCheck (invalid topology such as unorientable faces), even though the build succeeded.',
  },
  'export.mesh.fused-seam-fallback': {
    hintTemplate:
      'The fused union of the assembly parts cracked when meshed at the named seams, so the STL carries each part as its own closed shell (watertight; slicers merge overlapping shells). To get one fused shell, give the parts >=0.1 mm of overlap or a clear gap at those seams instead of a few hundredths of a mm, or export per part.',
    nextAction: { kind: 'rewrite-feature', guidance: 'use >=0.1 mm overlap or a clear gap at the named part seams' },
    defaultSeverity: 'warn',
    group: 'export',
    description: 'A multi-part STL export fell back from the fused union mesh (not watertight at the part seams) to per-part closed shells.',
  },
  'export.part.not-found': {
    hintTemplate:
      'The requested part name is not in the solved assembly. Pick one of the valid names listed in the message, or call inspect({ of: \'part-stats\' }) to enumerate parts.',
    nextAction: { kind: 'fix-arg', field: 'part' },
    defaultSeverity: 'error',
    group: 'export',
    description: 'A per-part export referenced a part name that does not exist in the solved assembly scene.',
  },
  'export.glb.draco-glass-conflict': {
    hintTemplate:
      'Draco compression is reserved but not yet implemented. Pass options.draco: false or omit; the encoder ships in a follow-up slice. (The name nods at the most common collision: Draco encoders typically strip the `KHR_materials_transmission` extension on glass parts, which would silently break the GLB.)',
    nextAction: { kind: 'fix-arg', field: 'options.draco' },
    defaultSeverity: 'error',
    group: 'export',
    description: 'A GLB export requested Draco compression; the encoder is not yet implemented (reserved for a follow-up slice to avoid silently stripping KHR_materials_transmission on glass parts).',
  },
  'export.glb.triangle-budget': {
    hintTemplate:
      'The low-poly GLB has more triangles than options.lowpoly.maxTriangles. Raise options.lowpoly.angularDeg for fewer facets on curved faces, reduce segment or part counts in the model, or raise the budget.',
    nextAction: { kind: 'fix-arg', field: 'options.lowpoly.maxTriangles' },
    defaultSeverity: 'error',
    group: 'export',
    description: 'A style: lowpoly GLB export exceeded its triangle budget; no file was written.',
  },
  'export.glb.lowpoly-angle': {
    hintTemplate: 'options.lowpoly.angularDeg must be between 5 and 60 degrees (default 30, about 12 segments per circle).',
    nextAction: { kind: 'fix-arg', field: 'options.lowpoly.angularDeg' },
    defaultSeverity: 'error',
    group: 'export',
    description: 'A style: lowpoly GLB export was given an out-of-range facet angle.',
  },
  'export.glb.rig-invalid-limits': {
    hintTemplate:
      'Give every moving mate in the GLB rig two finite numeric limits (limitsDeg or limitsMm) and a finite pose, or omit the limits so the mate exports with the default range.',
    nextAction: { kind: 'inspect-message' },
    defaultSeverity: 'error',
    group: 'export',
    description: 'A GLB rig mate has unresolved or non-finite limits or rest pose; no file was written.',
  },
  'export.glb.rig-warning': {
    hintTemplate:
      'Inspect asset.extras.kernelcad.rigWarnings. Loop-closing mates remain outside the strict glTF node tree; unsupported ball, planar, and pin-slot mates are held fixed.',
    nextAction: { kind: 'inspect-message' },
    defaultSeverity: 'warn',
    group: 'export',
    description: 'A GLB rig contains a closed-loop mate or a mate type exported as fixed.',
  },
  'export.urdf.cylindrical-lossy': {
    hintTemplate:
      'URDF lacks a 2-DOF cylindrical joint; the mate was emitted as a single revolute and the prismatic DOF was dropped. Switch to format: \'sdf-gazebo\' if both DOFs are needed.',
    nextAction: { kind: 'fix-arg', field: 'format' },
    defaultSeverity: 'warn',
    group: 'export',
    description: 'A cylindrical mate was lowered to a URDF revolute joint; the prismatic DOF was lost.',
  },
  'export.urdf.pin-slot-lossy': {
    hintTemplate:
      'URDF lacks a pin-slot joint; the mate was emitted as a single revolute and the slot translation DOF was dropped. Switch to format: \'sdf-gazebo\' or restructure the mate graph if both DOFs are needed.',
    nextAction: { kind: 'fix-arg', field: 'format' },
    defaultSeverity: 'warn',
    group: 'export',
    description: 'A pin_slot mate was lowered to a URDF revolute joint; the slot translation DOF was lost.',
  },
  'export.urdf.ball-decomposed': {
    hintTemplate:
      'URDF lacks a spherical joint; the mate was decomposed into three chained revolute joints with two synthesised dummy intermediate links. Switch to format: \'sdf-gazebo\' for a native ball joint.',
    nextAction: { kind: 'fix-arg', field: 'format' },
    defaultSeverity: 'warn',
    group: 'export',
    description: 'A ball mate was decomposed into a 3-revolute chain for URDF compatibility.',
  },
  'export.urdf.closed-loop': {
    hintTemplate:
      'URDF requires a tree topology (one parent per link); the assembly has a closed kinematic loop. Switch to export with format: \'sdf-gazebo\' which supports closed loops natively, or restructure the mate graph to a spanning tree.',
    nextAction: { kind: 'fix-arg', field: 'format' },
    defaultSeverity: 'error',
    group: 'export',
    description: 'A URDF export was attempted on an assembly whose mate graph contains a closed kinematic loop.',
  },
  'export.urdf.inertia-density-declared': {
    hintTemplate:
      'Link inertia uses the default density 1000 kg/m^3 (water). Downstream dynamics simulations will be off by ~8x for steel or ~2.7x for aluminum unless you pass density on arm.part(name, shape, { density }).',
    nextAction: { kind: 'fix-arg', field: 'density' },
    defaultSeverity: 'warn',
    group: 'export',
    description: 'A link in the exported URDF inherited the default 1000 kg/m^3 density; the user did not declare a per-part value.',
  },
  'export.urdf.inertia-fallback': {
    hintTemplate:
      'Mass properties failed for this link, so the URDF inertial is the unit substitute (mass 1 kg, diagonal 1e-3 kg·m², centre of mass at the origin). Repair the solid and export again.',
    nextAction: { kind: 'fix-arg', field: 'shape' },
    defaultSeverity: 'warn',
    group: 'export',
    description: 'A URDF link substituted unit inertia because mass properties could not be computed.',
  },
  'export.srdf.acm-sparse-sampling': {
    hintTemplate:
      'ACM derivation used fewer than 4 samples per mate; interior collisions may be missed. Increase options.samplesPerMate on export({ target: \'model\', format: \'srdf\', ... }) or set combinatorial: true.',
    nextAction: { kind: 'fix-arg', field: 'samplesPerMate' },
    defaultSeverity: 'warn',
    group: 'export',
    description: 'SRDF ACM auto-derivation ran with sparser sampling than the recommended threshold.',
  },
  'export.srdf.planning-group-missing': {
    hintTemplate:
      'SRDF export requires at least one arm.planningGroup(...) declaration before export. Declare arm.planningGroup(name, { chain: { baseLink, tipLink } }) or arm.planningGroup(name, { joints: [...] }) in your .kcad.ts.',
    nextAction: { kind: 'add-return' },
    defaultSeverity: 'error',
    group: 'export',
    description: 'SRDF export attempted on an assembly with no planning-group declarations.',
  },
  'export.sdf-gazebo.cylindrical-lossy': {
    hintTemplate:
      'SDFormat lacks a 2-DOF cylindrical joint; the mate was emitted as a revolute and the prismatic DOF was dropped. Restructure the mate graph if both DOFs are required.',
    nextAction: { kind: 'rewrite-feature', guidance: 'split cylindrical into a revolute + prismatic chain' },
    defaultSeverity: 'warn',
    group: 'export',
    description: 'A cylindrical mate was lowered to an SDFormat revolute joint; the prismatic DOF was lost.',
  },
  'export.sdf-gazebo.pin-slot-lossy': {
    hintTemplate:
      'SDFormat lacks a pin-slot joint; the mate was emitted as a revolute and the slot translation DOF was dropped. Restructure the mate graph if both DOFs are required.',
    nextAction: { kind: 'rewrite-feature', guidance: 'split pin_slot into a revolute + prismatic chain' },
    defaultSeverity: 'warn',
    group: 'export',
    description: 'A pin_slot mate was lowered to an SDFormat revolute joint; the slot translation DOF was lost.',
  },
  'export.sdf-gazebo.coupling-dropped': {
    hintTemplate:
      'SDFormat 1.10 has no <mimic> joint; a coupleMates coupling was not carried, so the driven joint moves freely in the simulator. Enforce the ratio in the simulator controller, or export a format that carries joint couplings.',
    nextAction: { kind: 'inspect-message' },
    defaultSeverity: 'warn',
    group: 'export',
    description: 'A coupleMates coupling could not be represented in SDFormat 1.10; the driven joint was emitted as an independent joint.',
  },
  'export.sdf-gazebo.invalid-version': {
    hintTemplate:
      'SDFormat version attribute must be a recognised SDF spec version. The emitter writes <sdf version="1.10"> by default — the newest spec current simulator LTS releases parse; do not override.',
    nextAction: { kind: 'fix-arg', field: 'version' },
    defaultSeverity: 'error',
    group: 'export',
    description: 'The SDFormat emitter detected an unsupported version attribute.',
  },
  'export.sdf-gazebo.dangling-link-ref': {
    hintTemplate:
      'A <joint> in the emitted SDF references a <link> that is not declared in the model. Verify every part on the mate-graph is also declared via arm.part(...).',
    nextAction: { kind: 'call-tool', tool: 'inspect', args: { of: 'robot' } },
    defaultSeverity: 'error',
    group: 'export',
    description: 'SDFormat structural validation detected a joint referencing an undeclared link.',
  },
  'export.sdf-gazebo.pose-unsolved': {
    hintTemplate:
      'The mate graph could not be solved to per-link world poses, so every <link> was emitted at the model origin. The simulator will see overlapping links at spawn and joints will snap or explode. Run solve_mates to diagnose the unsolvable mate, fix the connector geometry, then re-export.',
    nextAction: { kind: 'call-introspection-tool', tool: 'solve_mates' },
    defaultSeverity: 'warn',
    group: 'export',
    description: 'SDFormat export fell back to identity link poses because the mate graph did not solve.',
  },
  // Print loop (2) — Slice B
  'export.gcode.slicer-unavailable': {
    hintTemplate:
      'No slicer CLI was found. Set KERNELCAD_SLICER to a slicer binary path, or install OrcaSlicer (or PrusaSlicer) and ensure orca-slicer/prusa-slicer/PrusaSlicer is on PATH.',
    nextAction: { kind: 'check-cli-args' },
    defaultSeverity: 'error',
    group: 'export',
    description: 'A gcode export was requested but no slicer CLI binary could be located (env var, or PATH lookup of orca-slicer/prusa-slicer/PrusaSlicer).',
  },
  'export.gcode.exceeds-bed': {
    hintTemplate:
      'The model bounding box exceeds the selected printer profile\'s bed size. Scale the part down, split it into printable sub-parts, or pass a printer profile with a larger bed.',
    nextAction: { kind: 'retry-with-smaller-param', param: 'scale', factor: 0.9 },
    defaultSeverity: 'error',
    group: 'export',
    description: 'A gcode export\'s bounding box (in any axis) exceeds the selected printer profile\'s bed size, checked before invoking the slicer.',
  },
  'export.usd.joint-unsupported': {
    hintTemplate:
      'The usd-isaac exporter only lowers fastened, revolute and prismatic mates to PhysicsFixedJoint / PhysicsRevoluteJoint / PhysicsPrismaticJoint. Restructure the mate graph to use one of those kinds, or export format: \'sdf-gazebo\' which supports the full mate vocabulary.',
    nextAction: { kind: 'fix-arg', field: 'format' },
    defaultSeverity: 'error',
    group: 'export',
    description: 'A mate kind with no PhysicsJoint equivalent (planar/cylindrical/pin_slot/ball) was found while lowering to a usd-isaac physics stage.',
  },
  'export.usd.coupling-dropped': {
    hintTemplate:
      'This usd-isaac export leaves the driven joint independent; the serializer does not author backend-specific mimic APIs. Enforce the ratio in the simulator controller, or export a format that preserves mate couplings.',
    nextAction: { kind: 'inspect-message' },
    defaultSeverity: 'warn',
    group: 'export',
    description: 'The usd-isaac serializer does not author a backend-specific mimic relation for a coupleMates coupling; the driven mate was emitted as an independent physics joint.',
  },
  'export.usd.pose-unsolved': {
    hintTemplate:
      'The mate graph could not be solved to per-link world poses, so every link was placed at the stage origin and the simulator will spawn them overlapping. Run solve_mates to find the unsolvable mate, fix the connector geometry, then re-export.',
    nextAction: { kind: 'call-introspection-tool', tool: 'solve_mates' },
    defaultSeverity: 'warn',
    group: 'export',
    description: 'A usd-isaac export could not solve the mate graph to per-link poses; links were emitted at the stage origin.',
  },
  'export.usd.mass-missing': {
    hintTemplate:
      'A link\'s mass-properties computation returned a non-finite or non-positive mass; the rigid body prim cannot carry a physical mass. Pass density on arm.part(name, shape, { density }), or check the part\'s shape is closed and manifold.',
    nextAction: { kind: 'fix-arg', field: 'density' },
    defaultSeverity: 'error',
    group: 'export',
    description: 'A link in a usd-isaac physics stage has a non-finite or non-positive mass and cannot be given a valid UsdPhysics MassAPI.',
  },
  'export.bend-table.no-tubes': {
    hintTemplate: 'Declare at least one tube() in the script before exporting a bend table.',
    nextAction: { kind: 'rewrite-feature', guidance: 'Add a tube(name, { from, to, via?, wall, bendRadius }) call, then re-export with format: \'bend-table\'.' },
    defaultSeverity: 'error',
    group: 'export',
    description: 'A bend-table export was requested for a script that declares no tube().',
  },
  'export.ply.invalid-options': {
    hintTemplate:
      "PLY options are { format: 'ply', encoding?: 'binary'|'ascii', normals?: boolean, colors?: 'vertex'|'face'|'none' }. Fix the named key or omit options for binary little-endian PLY with per-vertex normals and colours.",
    nextAction: { kind: 'fix-arg', field: 'options' },
    defaultSeverity: 'error',
    group: 'export',
    description: 'A PLY export received an unknown option key or an out-of-set encoding / normals / colors value; nothing was written.',
  },
  'export.geometry-quality.tiny-faces': {
    hintTemplate:
      'Snap near-coincident steps/offsets to an exact shared value (or make them >= the threshold), then re-export. qualityGate: "off" skips the gate; tiny_face_area_mm2 changes the threshold.',
    nextAction: { kind: 'rewrite-feature', guidance: 'snap near-coincident steps or offsets to an exact shared value so no sliver face remains, then re-export' },
    defaultSeverity: 'warn',
    group: 'export',
    description: 'The export-time geometry-quality gate found BREP faces below tiny_face_area_mm2 (default 0.01 mm²) on a solid body of an STL/STEP/3MF/OBJ/PLY/G-code export. Warning with qualityGate "warn" (default); an error that stops the export with "block".',
  },
  'export.geometry-quality.short-edges': {
    hintTemplate:
      'Merge or lengthen the reported short edges (snap near-equal dimensions, remove micro-steps), then re-export. qualityGate: "off" skips the gate; short_edge_length_mm changes the threshold.',
    nextAction: { kind: 'rewrite-feature', guidance: 'snap near-equal dimensions or remove micro-steps so no edge is shorter than the threshold, then re-export' },
    defaultSeverity: 'warn',
    group: 'export',
    description: 'The export-time geometry-quality gate found BREP edges below short_edge_length_mm (default 0.1 mm) on a solid body of an STL/STEP/3MF/OBJ/PLY/G-code export. Warning with qualityGate "warn" (default); an error that stops the export with "block".',
  },
  'export.geometry-quality.skipped': {
    hintTemplate:
      "The export geometry-quality gate did not screen this body (not a single solid, a mesh body, or over the face budget). Run verify({ check: 'geometry-quality', feature_id }) on it directly if it must be screened.",
    nextAction: { kind: 'call-tool', tool: 'verify', args: { check: 'geometry-quality' } },
    defaultSeverity: 'info',
    group: 'export',
    description: 'The export-time geometry-quality gate skipped a body: a shell/face/wire or mixed compound, a mesh (lattice) body, a measurement failure, or a body that would exceed the face budget.',
  },
} as const satisfies Record<`export.${string}`, DiagnosticCodeSpec>;
