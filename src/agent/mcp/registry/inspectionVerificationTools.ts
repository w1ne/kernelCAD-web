// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import { inspectTool } from '../tools/inspect';
import { queryTool } from '../tools/query';
import { verifyTool } from '../tools/verify';
import { whyDidThisFailTool } from '../tools/whyDidThisFail';
import { repairScriptTool } from '../tools/repairScript';
import type { ToolRegistryEntry } from './types';

const inspectToolEntry: ToolRegistryEntry = {
  definition: {
    name: 'inspect',
    description:
      'Use this when you need to read facts about a model. One reader, selected by `of`:\n' +
      "- 'assembly' — physical assembly inventory (parts, bboxes, connectors, mates, disconnected solids).\n" +
      "- 'robot' — URDF/SDFormat export preview (links, joints, planning groups, end-effectors, issues).\n" +
      "- 'step' — inspect an imported STEP file: solid tree, exact bbox/volume, cylindrical holes (breached bores flagged partial; holeDetection: 'exact' | 'heuristic').\n" +
      "- 'shape' — volume / surfaceArea / bbox for one feature ({ feature_id? }).\n" +
      "- 'mass' — mass, centre of mass, centroidal inertia tensor (inertia6 + 3x3 inertiaMatrix), principalMoments/principalAxes, symmetry flags, and optionally the radius of gyration about an arbitrary axis ({ feature_id?, density?, gyration_axis? }); density in kg/m^3, defaults to 1000 (water).\n" +
      "- 'features' — features captured by the script (kind, id, params, transforms, suppression).\n" +
      "- 'assemblies' — assembly intent (assemblies, parts, connectors, joints).\n" +
      "- 'topology' — canonical face names + edge count for a feature ({ feature_id? }).\n" +
      "- 'edges' — edges of a shape with optional EdgeQuery ({ feature_id?, query? }); returns @kc[...] refs.\n" +
      "- 'face-edges' — boundary edges of a named canonical face ({ feature_id?, face_name }).\n" +
      "- 'faces' — faces of a shape with optional FaceQuery ({ feature_id?, query? }); returns @kc[...] refs.\n" +
      "- 'face-labels' — user-applied labels visible in the script.\n" +
      "- 'mates' — mates captured by the script.\n" +
      "- 'constraints' — sketch constraints captured by the script.\n" +
      "- 'part-stats' — bundled parts-catalog statistics.\n" +
      "- 'bend-table' — sheet-metal bend table for a flattened pattern.\n" +
      "- 'params' — declared model parameters.\n" +
      "- 'part-categories' — top-level part-catalog categories available in the bundled (and configured remote) catalog.\n" +
      "- 'part-families' — part families within a category ({ category? }); count + exemplar ids per family.\n" +
      "- 'bom' — bill of materials ({ assembly? }): one row per distinct part (grouped by geometry/catalog identity, not name) with real instance quantity, kind ('fabricated'|'purchased'), material, density, per-unit and total mass, bbox, a fabrication process (`process` + `processSource`), declared `stock` (bar/plate/blank/filament, mm) when `asm.part` set it, catalog provenance for purchased parts, and totals; `bom.*` diagnostics flag rows with no density source or missing catalog vendor info instead of guessing.\n" +
      "- 'section' — numeric cross-section probe of a shape: area, perimeter, loop/hole counts, 2D bbox at a plane ({ feature_id?, plane | at+axis, stack?: { from, to, count, axis? } }). `stack` scans evenly spaced slices and returns `minAreaIndex`/`minAreaPosition` — use it to find the neck/thinnest cross-section along an axis.\n" +
      "- 'continuity' — G0/G1/G2 classification of shared edges ({ feature_id?, edges? }); position gap, normal jump, curvature difference, worst-sample XYZ.\n" +
      "- 'curvature' — per-face Gaussian and mean curvature min/max/mean, inflections, spikes ({ feature_id?, faces?, spike_factor? }).\n" +
      "- 'multi-material' — explicit material leaves shadowed by later attributed boolean descendants, with assembly-part rewrite templates; analyzes capture records and does not change mesh attribution.\n" +
      'All params except `of` are subject-specific and forwarded verbatim. Most subjects accept { file | code }.',
    inputSchema: {
      type: 'object',
      properties: {
        of: {
          type: 'string',
          enum: ['assembly', 'robot', 'step', 'shape', 'mass', 'features', 'assemblies', 'topology', 'edges', 'face-edges', 'faces', 'face-labels', 'mates', 'constraints', 'part-stats', 'bend-table', 'params', 'part-categories', 'part-families', 'bom', 'section', 'continuity', 'curvature', 'multi-material'],
          description: 'Which facts to read.',
        },
        file: { type: 'string', description: 'Path to a .kcad.ts script file.' },
        code: { type: 'string', description: 'Inline kernelCAD script source.' },
        assembly: { type: 'string', description: "of:'assembly'|'robot'|'bom' — assembly name; defaults to the first captured assembly." },
        feature_id: { type: 'string', description: "of:'shape'|'mass'|'topology'|'edges'|'faces'|'face-edges'|'face-labels' — FeatureId; defaults to the last returned shape." },
        density: { type: 'number', description: "of:'mass' — material density in kg/m^3 (steel 7850, aluminium 2700, ABS 1050). Defaults to 1000 (water); the response echoes the value used and flags when it was defaulted." },
        gyration_axis: {
          type: 'object',
          description: "of:'mass' — optional axis in shape-local mm to report the radius of gyration about. Omit for centroidal quantities only; the result is density-independent and returned in mm.",
          properties: {
            origin: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3, description: 'A point on the axis, shape-local mm.' },
            direction: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3, description: 'Axis direction; normalised internally, so it need not be a unit vector.' },
          },
          required: ['origin', 'direction'],
        },
        face_name: { type: 'string', enum: ['top', 'bottom', 'left', 'right', 'front', 'back'], description: "of:'face-edges' — canonical face name (required for that subject)." },
        query: { type: 'object', description: "of:'edges'|'faces' — optional EdgeQuery/FaceQuery filter." },
        category: { type: 'string', description: "of:'part-families' — optional top-level category to filter families by." },
        plane: { type: ['string', 'object'], description: "of:'section' — section plane. Either a cardinal name string 'xy'|'xz'|'yz', { plane: 'xy'|'xz'|'yz', offset? }, or { origin: [x,y,z], normal: [nx,ny,nz] }. Omit to use `at`+`axis`." },
        at: { type: 'number', description: "of:'section' — single slice position along `axis` (mm)." },
        axis: { type: 'string', enum: ['x', 'y', 'z'], description: "of:'section' — normal axis for `at` / `stack` (default 'z')." },
        stack: {
          type: 'object',
          description: "of:'section' — dense scan: `count` slices evenly spaced from `from` to `to` along `axis`; response reports minAreaIndex/minAreaPosition.",
          properties: {
            from: { type: 'number', description: 'Start position along the axis (mm).' },
            to: { type: 'number', description: 'End position along the axis (mm).' },
            count: { type: 'integer', description: 'Number of evenly spaced slices (>= 1).' },
            axis: { type: 'string', enum: ['x', 'y', 'z'], description: "Scan axis (default 'z')." },
          },
          required: ['from', 'to', 'count'],
        },
        edges: { type: ['object', 'array', 'string'], description: "of:'continuity' — optional EdgeQuery or @kc[...] ref(s) limiting which shared edges are sampled." },
        faces: { type: ['object', 'array', 'string'], description: "of:'curvature' — optional FaceQuery or @kc[...] ref(s) limiting which faces are sampled." },
        spike_factor: { type: 'number', description: "of:'curvature' — spike sensitivity as a multiple of the face's Gaussian stddev (default 6)." },
      },
      required: ['of'],
    },
  },
  handler: input => inspectTool(input as unknown as Parameters<typeof inspectTool>[0]),
};

const verifyToolEntry: ToolRegistryEntry = {
  definition: {
    name: 'verify',
    description:
      'Use this when you need to check a design against a rule set. One verifier, selected by `check`:\n' +
      "- 'assembly' — static assembly review ({ file | code }, or the session evaluate_script left): mate validator, default-pose interference, joint topology, mechanical plausibility. ok:false with `blocking[]` exactly when review_cad's blocking rules fire on these findings; review_cad also sweeps joint ranges and runs physics.\n" +
      "- 'urdf' — structural validity of a .urdf file ({ urdf_path }).\n" +
      "- 'dfm' — print-readiness gates declared by dfmSpec() ({ file | code }).\n" +
      "- 'assembly-path' — continuous straight-line removal of each assembly part along ±X/±Y/±Z and optional world-space directions. Returns valid directions, blocking parts and one of three states (removable / blocked / unknown); sequence peels the directional blocking graph and reverses it into a build sequence with a model stamp. Fastened-mate and fixed-connect clusters become subassemblies: each is planned recursively inside and installed as one unit at the top level (`Step.subassembly`). Remaining valid orders use deterministic heuristics (subassemblies first, outside-in, fewest reorientations, fewest tool changes); stuck sets get a budgeted blocking-reduction partition and a sampling fallback whose paths are labelled found-by-search, never proven. A fastener with a fastened-mate `fastener` declaration (axis, pitch, optional tool envelope) is tested along its helical path and reported `motion: helical`; a press/snap `fit` declaration becomes a `requires-force` step, never simulated. A modelled driver/socket/hex-key envelope swept along the approach axis adds `toolBlocked` { fastener, blockers } and a failing S2 ledger entry; unmodelled tools add nothing. Threaded fasteners without metadata stay unknown: non-straight-path. `stability: true` adds an approximate P3 support check at each build step: each part's mesh centre of mass must project inside the support polygon of its contacts with already-stable parts (declared or inferred base/fixture under `gravity`, default [0,0,-1]); unsupported parts become `needsHold` { part, reason, supports } and their steps carry `stability: 'needs-hold'`, while stable steps may carry `heldBy`. This is a projection, not gravity simulation, friction, tipping or fixture analysis. disassembly_order runs a deterministic greedy removal pass. Watertight mesh approximation, conservative contact, no rotation/mate/hardware certification.\n" +
      "- 'swept-collision' — sample joint range(s) for overlaps; matching sampled poses can misclassify moving pairs as fixed and omit measured collisions (#1965). Inspect individual positions using equal-bound ranges, and check static interference separately. Sampling does not prove clearance between positions.\n" +
      "- 'joint-range' — suggest revolute and prismatic mate limits from geometry. Each joint is swept alone from its authored pose, other mates held at their authored poses, until a non-exempt pair is within clearance_mm (default 0.3) or the finite search bound is reached. Exact BREP distance brackets the crossing and the reported stop is the clear side of that bracket, so the suggested limit keeps the requested clearance. Returns lower/upper stop, the limiting part pair, resolution, and status stop | no-stop | unknown. no-stop means no crossing was found at the sampled poses, not continuous proof that the interval is clear. Unknown (no finite bound, budget, or a failed measurement) is never reported as no-stop. The result includes a limits snippet to apply explicitly; the script is not rewritten. Mate neighbours and declared contact pairs are not stops.\n" +
      "- 'reachable' — inverse-kinematics reachability for an end-effector ({ tip_link, target_position, ... }).\n" +
      "- 'geometry-quality' — one solid body's BREP tiny faces and short edges (ids, locations, mm²/mm), plus sampled mirror symmetry about centroid XY/YZ/XZ and principal inertia planes ({ file | code, feature_id?, tiny_face_area_mm2?, tiny_face_relative?, short_edge_length_mm?, symmetry_tolerance_mm?, mesh_deflection_mm?, asserted_plane?: { origin, normal } }). Relative area is a fraction of total surface area; thresholds are ORed. Candidate planes are discovery; only an asserted plane gates symmetry. Approximate sampled tessellation, not exact BREP proof.\n" +
      "- 'fastener-installation' — measured explicit catalog-screw installation stations on lowered assembly BREP ({ file | code, fasteners:[{ part, against, engagement_part?, min_engagement_mm?, max_protrusion_mm? }], tolerance_mm?, angle_tolerance_deg? }). Reports annular bearing gap, bore axis/diameter/overlap and receiver geometric engagement/protrusion. Unknown or zero coverage cannot pass. Simplified threads do not certify torque, preload or strength.\n" +
      "- 'mounting-holes' — fastened mates: hole pairs one screw can use (equal, or clearance over a tap drill / hole({ thread }) of the same metric size; hole-free faces are a rigid bond) and fastener holes meeting at the contact face are coaxial. Sides it cannot resolve are info, never mismatches.\n" +
      "- 'load-capacity' — will it hold? Closed-form Euler-Bernoulli beam check ({ loads, materials, ... }), or mode:'fea' to solve the script's feaStudy (quadratic-tet FEA, CalculiX) — both return { ok, safetyFactor, elements[{ partName, stressPa, yieldPa, safetyFactor }], failures[], diagnostics }; fea adds the threshold, the stress regions as @kc[...] faces with their location, and fea { peakStressPa, maxDisplacementMm, meshTrusted, peakAtSupportPa, refinement }; it refines the mesh automatically until the stress is trusted (refine: false for one solve).\n" +
      "- 'static-hold' — gravitational holding torque/force at a sampled pose grid vs actuator capacities declared on arm.revolute / arm.prismatic joints ({ joint?, pose?, gravity?, min_torque_margin_pct?, range_samples? }). No actuator coverage returns ok:false with assembly.joint.static-hold.no-actuator; unavailable assembly mass properties return ok:false with assembly.joint.static-hold.mass-unavailable; mate-only mechanicalJoint chains are not evaluated; check their torqueNm ratings with 'motion-load' (quasi_static: true).\n" +
      "- 'motion-load' — loads on each driven joint (mechanicalJoint on a revolute mate) while the model moves: gravity, inertia from the animationView tracks (finite differences), optional external forces. Mass and inertia come from the solids and density/material, or a part's massKg. Returns per joint peak torque vs the mechanicalJoint torqueNm (margin; < 1x error, < 2x warning), axial / radial force and bending moment on the actuator shaft (checked only against radialLimitN / axialLimitN; without them 'no rating, not checked'), the radial load on each of up to two coaxial supports (each at its station on the shaft: the actuator at the joint origin, else the support's connector on the axis, else the middle of its material nearest the shaft; an ambiguous station is a mechanism.load.not-resolved warning, not a number), the worst pose, a torque-vs-time series, and `partLoads` (the worst wrench per part and side in that part's own frame, which `feaStudy({ loadsFrom })` consumes) ({ file | code, motion_mode?: 'tracks'|'range'|'poses', motion_poses?: [{ joint: value }], sample_ms?, range_samples?, quasi_static?, gravity?, motion_loads?: [{ part, point, force, from_ms?, to_ms? }], supports?: { joint: [parts] }, series_points? }). Pass supports to compare with and without a bushing. Rigid bodies, tree mate graphs, no friction.\n" +
      "- 'physics' — mechanism truth: rest-pose continuity, contact and interpenetration; budgeted joint-range collision/DOF sweep; and, when within the physics budget, static equilibrium and drop-on-release under gravity ({ file | code, assembly?, physics? }). Returns { ok, mechanism: 'real'|'broken'|'unverified', failures[], coverage }. A skipped sweep reports warning mechanism.unverified-budget-exceeded with coverage.sweep:false; a skipped physics pass reports warning mechanism.physics-budget-exceeded with coverage.physics:false. A closed-loop mate graph reports warning mechanism.physics-unsupported with coverage.physics:false and stays unverified: that rejection is unsupported topology, not a dynamics failure. Any of these skips leaves a clean mechanism unverified, but a completed rest-pose error still makes it broken. A physics budget skip occurs before MuJoCo runs. Pass dynamics to run applied-effort forward simulation instead, with per-step contact-load, penetration and onset gates.\n" +
      "- 'edge-radius' — general edge-break specification on final BREP ({ file | code, min_radius_mm?, max_radius_mm?, require_edge_break?: 'external'|'internal'|'all', feature_id?, assembly?, parts?, edges?, faces? }). Reports sharp convex/concave edges, analytic cylindrical/toroidal fillet radii and spherical junctions, and heuristic planar chamfer strips. Radius bounds apply only to fillets; selectors/points are part-local. Unknown/empty coverage cannot pass.\n" +
      "- 'clearance-range' — per mating pair, actual vs planned minimum clearance at rest and across the declared joint range ({ file | code, assembly?, min_clearance_mm?, samples_per_mate? }). Planned values come from solvedModel({}, { clearances }) and, for every movable (non-fastened) mate pair not declared there, from min_clearance_mm or dfmSpec({ minClearance }); ignored and declared-contact pairs are exempt. Poses are the pose-envelope samples (rest, each limited mate's min, interior and max, coupled mates driven through their source); distance is exact BREP. Each row { a, b, planned, plannedSource, at: rest|range, actual, worstSample, status: pass|fail|unknown, reason }. A movable mate with no limits, an unsolved pose or an unmeasured pair gives unknown, never pass; ok only when every row passes.\n" +
      'All params except `check` are check-specific and forwarded verbatim; each check fails closed on its own missing required params.',
    inputSchema: {
      type: 'object',
      properties: {
        check: {
          type: 'string',
          description: 'Which verification to run. Omit only when passing call-time `requirements`; then the requirements ledger is the verification.',
          enum: ['assembly', 'urdf', 'dfm', 'swept-collision', 'joint-range', 'reachable', 'mounting-holes', 'load-capacity', 'static-hold', 'motion-load', 'fastener-installation', 'geometry-quality', 'assembly-path', 'edge-radius', 'physics', 'clearance-range', 'requirements'],
        },
        requirements: {
          type: 'array',
          items: { type: 'object', additionalProperties: true },
          description:
            "Call-time external requirements ([{ name, predicate }]) measured in the same ledger as script require(), dfmSpec and feaStudy, tagged source: 'external' and never persisted. " +
            'The predicate is the serializable form of require(): { metric: clearance | distance | mass | volume | bbox | centerOfMass | count | innerLoops | angle | concentric | coplanar, a?, b?, op: gte | lte | eq | between | within, limit, tolerance?, density? }. ' +
            "Operands are { kind: body | faces | edges | part, ref: <feature id/name or part name>, query? }. With `check` omitted the ledger is the whole verification; check 'requirements' is the explicit form.",
        },
        file: { type: 'string', description: 'Path to a .kcad.ts script (assembly/dfm/swept-collision/joint-range/reachable/mounting-holes/load-capacity/static-hold/geometry-quality/edge-radius/requirements).' },
        code: { type: 'string', description: 'Inline kernelCAD script source (same checks as `file`).' },
        feature_id: { type: 'string', description: "check:'geometry-quality' — body feature to measure; defaults to script return. check:'edge-radius' — lowered feature; default the returned model." },
        tiny_face_area_mm2: { type: 'number', minimum: 0, default: 0.01, description: "check:'geometry-quality' — flag faces strictly below this absolute area; zero disables." },
        tiny_face_relative: { type: 'number', minimum: 0, maximum: 1, default: 0, description: "check:'geometry-quality' — fraction of total BREP surface area, ORed with absolute threshold." },
        short_edge_length_mm: { type: 'number', minimum: 0, default: 0.1, description: "check:'geometry-quality' — flag edges strictly below this length; zero disables." },
        symmetry_tolerance_mm: { type: 'number', minimum: 0.000001, default: 0.05, description: "check:'geometry-quality' — maximum sampled mirror-to-mesh distance, mm." },
        mesh_deflection_mm: { type: 'number', minimum: 0.0000001, description: "check:'geometry-quality' — absolute mesh deflection, defaults to tolerance/4; must be <= tolerance/2." },
        asserted_plane: {
          type: 'object', additionalProperties: false, required: ['origin','normal'],
          description: "check:'geometry-quality' — optional required mirror plane in model coordinates; normal is normalized and must be nonzero.",
          properties: {
            origin: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3 },
            normal: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3 },
          },
        },
        assembly: { type: 'string', description: 'Assembly name; defaults to the first captured assembly.' },
        dynamics: {
          type: 'object', additionalProperties: false,
          description: "check:'physics' — separate forward dynamics acceptance. Applied effort is N or N·m by CAD mate name. Contacts require explicit convex pieces. Does not certify geometry or physical hardware.",
          required: ['steps', 'dt_seconds', 'efforts', 'pairs'],
          properties: {
            steps: { type: 'integer', minimum: 1, maximum: 20000 },
            dt_seconds: { type: 'number', exclusiveMinimum: 0, maximum: 0.01 },
            efforts: { type: 'object', additionalProperties: { type: 'number' } },
            pairs: {
              type: 'array', minItems: 1, maxItems: 32,
              items: { type: 'object', additionalProperties: false, required: ['bodies', 'min_episodes', 'max_penetration_mm'], properties: {
                bodies: { type: 'array', minItems: 2, maxItems: 2, items: { type: 'string' } },
                min_episodes: { type: 'integer', minimum: 0 },
                max_penetration_mm: { type: 'number', minimum: 0 },
                max_normal_force_n: { type: 'number', minimum: 0 },
                min_normal_force_n: { type: 'number', minimum: 0 },
              } },
            },
            contact_model: { type: 'object', additionalProperties: false, required: ['friction', 'solref', 'solimp'], properties: {
              friction: { type: 'array', minItems: 3, maxItems: 3, items: { type: 'number', minimum: 0 } },
              solref: { type: 'array', minItems: 2, maxItems: 2, items: { type: 'number', exclusiveMinimum: 0 } },
              solimp: { type: 'array', minItems: 3, maxItems: 3, items: { type: 'number', exclusiveMinimum: 0 } },
            } },
            sequence: { type: 'object', additionalProperties: false, required: ['order', 'min_cycles'], properties: {
              order: { type: 'array', minItems: 2, maxItems: 32, items: { type: 'integer', minimum: 0 } },
              min_cycles: { type: 'integer', minimum: 1 },
            } },
          },
        },
        min_radius_mm: { type: 'number', minimum: 0, description: "check:'edge-radius' — minimum fillet radius in mm (does not imply sharp-edge prohibition)." },
        max_radius_mm: { type: 'number', minimum: 0, description: "check:'edge-radius' — maximum fillet radius in mm; must be >= min_radius_mm." },
        require_edge_break: { type: 'string', enum: ['external', 'internal', 'all'], description: "check:'edge-radius' — prohibit sharp convex/external, concave/internal, or all edges." },
        parts: { type: 'array', minItems: 1, uniqueItems: true, items: { type: 'string', minLength: 1 }, description: "check:'edge-radius' — explicit assembly part names (default all)." },
        edges: { type: ['object', 'array', 'string'], description: "check:'edge-radius' — EdgeQuery or @kc[...] edge ref(s); intersected with faces. Query near sorts, it does not filter." },
        faces: { type: ['object', 'array', 'string'], description: "check:'edge-radius' — FaceQuery or @kc[...] face ref(s); includes incident edges and fillets on selected faces." },
        fasteners: {
          type: 'array', description: "check:'fastener-installation' — explicit named stations; empty means no coverage.",
          items: { type: 'object', additionalProperties: false, properties: {
            part: { type: 'string', minLength: 1 },
            against: { type: 'array', minItems: 1, uniqueItems: true, items: { type: 'string', minLength: 1 } },
            engagement_part: { type: 'string', minLength: 1 },
            min_engagement_mm: { type: 'number', minimum: 0, description: 'Declared geometric axial overlap minimum; no thread-strength claim.' },
            max_protrusion_mm: { type: 'number', minimum: 0 },
          }, required: ['part', 'against'] },
        },
        tolerance_mm: { type: 'number', minimum: 0, description: "check:'fastener-installation' — linear tolerance, default .05 mm." },
        angle_tolerance_deg: { type: 'number', minimum: 0, maximum: 90, description: "check:'fastener-installation' — axis tilt tolerance, default 1 degree." },
        urdf_path: { type: 'string', description: "check:'urdf' — path to the .urdf file." },
        directions: { type: 'array', maxItems: 64, items: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3 }, description: "check:'assembly-path' — additional nonzero world-space removal vectors; normalized and deduplicated." },
        disassembly_order: { type: 'boolean', description: "check:'assembly-path' — iteratively remove freed parts and return removalOrder or stuckParts." },
        sequence: { type: 'boolean', description: "check:'assembly-path' — plan a build sequence { steps, model, unknown, search?, requiresForce?, toolBlocked?, needsHold? }. Fastened/fixed clusters become subassemblies planned inside and installed as one unit; steps carry the insertion direction (reverse removal), and may be motion: helical (declared fastener), requires-force (press/snap, not proven) or search. Stuck sets use a budgeted partition; non-straight paths found by sampling are labelled found-by-search and are not proven. Blocked and unknown parts are not reported as impossible." },
        threaded_fasteners: { type: 'array', items: { type: 'string' }, description: "check:'assembly-path' — part names that need a helical removal. Catalog screw/bolt/nut families are detected automatically; without a fastened-mate fastener declaration (axis/pitch) they remain unknown: non-straight-path. Declare the motion on arm.mate(..., 'fastened', { fastener: { part, axis, pitchMm, tool? }, fit?: { kind, part? } })." },
        stability: { type: 'boolean', description: "check:'assembly-path' — run the approximate P3 static-stability pass on the sequence. Each part's closed-mesh volume centroid (uniform density) must project inside the convex hull of its contacts with already-stable parts. Unsupported parts become needsHold { part, reason, supports } and ok:false; a stable step may carry heldBy. Not a physics simulation." },
        fixtures: { type: 'array', uniqueItems: true, items: { type: 'string', minLength: 1 }, description: "check:'assembly-path' with stability:true — declared base/fixture part names, stable from step 1. Default: the lowest part(s) along gravity." },
        contact_tolerance_mm: { type: 'number', minimum: 0, description: "check:'assembly-path' with stability:true — surface distance at or below which parts count as touching (default 0.05 mm)." },
        joint: { type: 'string', description: "check:'swept-collision' — joint to sweep; omit to sweep every declared joint. check:'joint-range' — revolute or prismatic joint to measure; omit to measure every one. check:'static-hold' — joint to evaluate; omit to evaluate every joint with a declared actuator." },
        range: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3, description: "check:'swept-collision' — inclusive [start, end, step] in degrees or mm. Use finite values and a nonzero step toward end." },
        collision_tolerance_mm3: { type: 'number', minimum: 0, description: "check:'swept-collision' — finite overlap volume cutoff in mm³ (default 0.01). Reports volumes strictly above the cutoff." },
        clearance_mm: { type: 'number', minimum: 0, description: "check:'joint-range' — surface clearance the suggested stop protects, mm (default 0.3)." },
        search: { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2, description: "check:'joint-range' — [min, max] search window in the joint's units. Overrides authored limits. A joint with no finite window is unknown, not clear." },
        step: { type: 'number', exclusiveMinimum: 0, description: "check:'joint-range' — coarse step in the joint's units (default 5 degrees or 2 mm). A contact thinner than one step can be missed. no-stop means those sampled poses found no crossing, not a continuous proof." },
        resolution: { type: 'number', exclusiveMinimum: 0, description: "check:'joint-range' — bisection tolerance in the joint's units (default 0.1 degrees or 0.05 mm). The reported stop is the clear side of the final bracket." },
        sweep_budget: { type: 'number', minimum: 0, description: "check:'joint-range' — face-weighted exact BREP distance budget (default 40000). 0, or a probe that would pass the budget, returns unknown. Never a clear range." },
        tip_link: { type: 'string', description: "check:'reachable' — end-effector part name (required for that check)." },
        target_position: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3, description: "check:'reachable' — target [x, y, z] mm (world frame)." },
        target_orientation: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3, description: "check:'reachable' — target XYZ Euler angles in radians." },
        position_tolerance_mm: { type: 'number', description: "check:'reachable' — position tolerance in mm." },
        orientation_tolerance_rad: { type: 'number', description: "check:'reachable' — orientation tolerance in radians." },
        prefer_solver: { type: 'string', enum: ['analytical', 'numeric', 'auto'], description: "check:'reachable' — force the IK path ('auto' default)." },
        max_iterations: { type: 'number', description: "check:'reachable' — numeric-path iteration cap." },
        seed: { type: 'object', description: "check:'reachable' — numeric IK seed pose (joint name -> deg/mm)." },
        loads: { type: 'object', description: "check:'load-capacity' — partName -> { force?: [Fx,Fy,Fz] N, torque?: [Tx,Ty,Tz] N*m }." },
        materials: { type: 'object', description: "check:'load-capacity' — partName -> material declaration." },
        mode: { type: 'string', enum: ['stub', 'beam', 'fea'], description: "check:'load-capacity' — 'beam' (default), 'stub', or 'fea' (solve the script's feaStudy: CalculiX + gmsh when installed, else the in-process voxel estimate)." },
        safety_factor_threshold: { type: 'number', description: "check:'load-capacity' — pass/fail safety-factor floor (default 1.5; mode 'fea': the study's minSafetyFactor when declared)." },
        study: { type: 'string', description: "check:'load-capacity' mode:'fea' — feaStudy name (default: the last declared one)." },
        mesh_size: { type: 'number', description: "check:'load-capacity' mode:'fea' — element size override, mm." },
        heatmaps: { type: 'boolean', description: "check:'load-capacity' mode:'fea' — also render stress heatmap PNGs (default false)." },
        refine: { type: 'boolean', description: "check:'load-capacity' mode:'fea' — one automatic finer pass (0.75x element size) when the stress is untrusted, inside the element budget (default true); false solves once at the study's meshSize." },
        pose: { type: ['object', 'array'], description: "check:'static-hold' — explicit pose (joint name -> deg/mm) or array of poses; omit to sample a grid across the evaluated joint's range." },
        gravity: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3, description: "check:'static-hold' — gravity vector, m/s^2, world frame (default [0, 0, -9.81]). check:'assembly-path' with stability:true — gravity direction, world frame, magnitude ignored (default [0, 0, -1])." },
        min_torque_margin_pct: { type: 'number', description: "check:'static-hold' — safety-margin floor as a percent of actuator capacity (default 20)." },
        min_clearance_mm: { type: 'number', minimum: 0, description: "check:'clearance-range' — planned clearance (mm) for movable mate pairs without a declared clearances entry; overrides dfmSpec minClearance." },
        samples_per_mate: { type: 'integer', minimum: 1, maximum: 64, description: "check:'clearance-range' — pose samples per limited mate: min, interior..., max (default 5)." },
        range_samples: { type: 'number', description: "check:'static-hold' — grid density per evaluated joint when `pose` is omitted (default 9). check:'motion-load' motion_mode:'range' — grid points per joint (default 5)." },
        motion_mode: { type: 'string', enum: ['tracks', 'range', 'poses'], description: "check:'motion-load' — 'tracks' (default): along the animationView timeline with inertia; 'range': quasi-static grid over each driven joint's limits; 'poses': exactly motion_poses (a user-named pose is one entry)." },
        motion_poses: { type: 'array', items: { type: 'object', additionalProperties: { type: 'number' } }, description: "check:'motion-load' motion_mode:'poses' — explicit mate poses, each an object of joint name -> value in degrees." },
        sample_ms: { type: 'number', description: "check:'motion-load' — timeline sample step, ms (default 20). Inertia peaks depend on it at keyframe velocity steps." },
        quasi_static: { type: 'boolean', description: "check:'motion-load' — drop velocity/acceleration terms (gravity and external loads only)." },
        motion_loads: {
          type: 'array',
          description: "check:'motion-load' — external forces: [{ part, point: [x,y,z] mm in the part's modeled frame, force: [Fx,Fy,Fz] N world, from_ms?, to_ms? }].",
          items: { type: 'object', required: ['part', 'point', 'force'], properties: {
            part: { type: 'string' },
            point: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3 },
            force: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3 },
            from_ms: { type: 'number' },
            to_ms: { type: 'number' },
          } },
        },
        supports: { type: 'object', description: "check:'motion-load' — mechanicalJoint name -> support part names to use instead of the declared supports (compare with / without a bushing)." },
        series_points: { type: 'number', description: "check:'motion-load' — max torque-vs-time points per joint in the result (default 120; 0 omits the series)." },
      },
      required: ['check'],
    },
  },
  handler: input => verifyTool(input as unknown as Parameters<typeof verifyTool>[0]),
};

const whyDidThisFailToolEntry: ToolRegistryEntry = {
  definition: {
    name: 'why_did_this_fail',
    description: "Use this when you need to trace why a feature failed. Walk the upstream chain of a failing feature. Returns the diagnostics of the requested feature plus the diagnostics of every upstream feature in topological order (the requested feature is the last entry). Per-code hints are inline on every diagnostic — call lookup_diagnostics for the full catalogue. Pass { file?, code?, feature_id? }.",
    inputSchema: {
      type: 'object',
      properties: {
        file: { type: 'string' },
        code: { type: 'string' },
        feature_id: { type: 'string' },
      },
    },
  },
  handler: input => whyDidThisFailTool(input as Parameters<typeof whyDidThisFailTool>[0]),
};

const repairScriptToolEntry: ToolRegistryEntry = {
  definition: {
    name: 'repair_script',
    description:
      'Use this when evaluate_script reported an error and you want the fix applied rather than described. ' +
      'Takes the candidates why_did_this_fail derives for a diagnostic, applies them one at a time, re-evaluates after each, ' +
      'and keeps the first that clears the diagnostic without introducing new errors. ' +
      'Never edits outside the repair region (failing feature statement + its input statements + the param() lines it reads) — an out-of-region patch is refused with tool.repair.out-of-region. ' +
      'Returns the repaired source in `new_code` (the caller persists it), a unified `diff`, and before/after health maps. ' +
      "Pass { file? | code?, diagnostic?: '<id>'|'first-error', strategy?: 'apply-first'|'try-all'|'dry-run', max_attempts?: number }.",
    inputSchema: {
      type: 'object',
      properties: {
        file: { type: 'string', description: 'Path to a .kcad.ts script file.' },
        code: { type: 'string', description: 'Inline kernelCAD script source.' },
        diagnostic: {
          type: 'string',
          description: "Diagnostic id from why_did_this_fail's `targetDiagnosticId` / `candidates[].diagnosticId`, or 'first-error' (default) for the first error-severity diagnostic.",
        },
        strategy: {
          type: 'string',
          enum: ['apply-first', 'try-all', 'dry-run'],
          description: "'try-all' (default) walks candidates until one clears the diagnostic; 'apply-first' applies only the top candidate and reports what it did; 'dry-run' previews every candidate patch without evaluating.",
        },
        max_attempts: {
          type: 'integer',
          minimum: 1,
          maximum: 10,
          description: 'Upper bound on candidates attempted (default 3). Ignored by apply-first and dry-run.',
        },
      },
    },
  },
  handler: input => repairScriptTool(input as Parameters<typeof repairScriptTool>[0]),
};

const queryToolEntry: ToolRegistryEntry = {
  definition: {
    name: 'query',
    description:
      "Use this when you need to resolve or inspect topology against a script's lowered geometry. " +
      "Pass the script as `code` (inline; works on a hosted server) or `file`. Selected by `mode` (default 'evaluate'):\n" +
      "- 'evaluate' — list the faces a Query matches ({ query }). Pass expect:'unique' to assert exactly-one.\n" +
      "- 'resolve' — resolve one ref to one face ({ ref }).\n" +
      "- 'lineage' — the creating/modifying history of a face ({ ref }; feature_id defaults to the last feature).\n" +
      'Query forms (faces only; edge/vertex kinds return query.unsupported-entity-type):\n' +
      "- a bare face label: 'top', 'bottom', 'left', 'right', 'front', 'back', or a hole/cutout slot like 'wall'.\n" +
      "- @kc[<feature-id>/face/<label>] — feature ids are the ones refs print, e.g. '@kc[box_1/face/top]', '@kc[hole_1/face/wall]'.\n" +
      '- @kcq[face(<filter>, ...)] — filters AND together: createdBy("box_1"), withLabel("top"), geometryType(PLANE|CYLINDER|CONE|SPHERE|TORUS|BSPLINE_SURFACE), ' +
      'closestTo([x,y,z]) or closestTo([x,y,z], k), containsPoint([x,y,z]); combine with union(a, b), intersection(a, b), subtraction(a, b). ' +
      "Example: '@kcq[face(geometryType(CYLINDER), closestTo([0,0,10]))]'.\n" +
      'Each matched face comes back with its canonical @kc ref, centroid, normal and area.',
    inputSchema: {
      type: 'object',
      properties: {
        mode: { type: 'string', enum: ['evaluate', 'resolve', 'lineage'], description: "Resolution mode (default 'evaluate')." },
        file: { type: 'string', description: 'Path to a .kcad.ts script file.' },
        code: { type: 'string', description: 'Inline kernelCAD script source.' },
        query: { type: ['string', 'object'], description: "mode:'evaluate' — Query: a bare face label ('top'), an @kc[<feature-id>/face/<label>] ref, an @kcq[face(...)] expression, or { ast }." },
        ref: { type: 'string', description: "mode:'resolve'|'lineage' — one face: '@kc[box_1/face/top]', '@kcq[...]', or '<feature-id>.<label>' (lineage)." },
        expect: { type: 'string', enum: ['any', 'unique'], description: "mode:'evaluate' — 'unique' asserts exactly-one." },
        feature_id: { type: 'string', description: 'Optional FeatureId; defaults to the last lowered shape (use "auto" for lineage).' },
      },
    },
  },
  handler: input => queryTool(input as unknown as Parameters<typeof queryTool>[0]),
};

export const inspectionVerificationPreludeToolEntries: ToolRegistryEntry[] = [
  inspectToolEntry,
  verifyToolEntry,
  whyDidThisFailToolEntry,
];

export const inspectionVerificationQueryToolEntries: ToolRegistryEntry[] = [queryToolEntry];

/** Appended at the tail of the public registry: kernelCAD-server pins the
 *  historical tool ORDER as part of the registry contract, so a new tool joins
 *  at the end rather than next to its family. */
export const inspectionVerificationRepairToolEntries: ToolRegistryEntry[] = [repairScriptToolEntry];

// Aggregate export for tests and family-level audits. Production composition
// intentionally splits these entries to preserve the historical public order.
export const inspectionVerificationToolEntries: ToolRegistryEntry[] = [
  ...inspectionVerificationPreludeToolEntries,
  ...inspectionVerificationQueryToolEntries,
  ...inspectionVerificationRepairToolEntries,
];

// Tail family. Not part of the historical inspect/query/repair slices.
export { stepInspectViewsToolEntries } from './stepInspectViewsTools';
