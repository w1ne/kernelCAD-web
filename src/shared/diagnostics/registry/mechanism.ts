// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors

import type { DiagnosticCodeSpec } from './types';

export const MECHANISM_CODES = {
  // Mechanism truth — pose-sweep grounded loop (4)
  //
  // The recompute pipeline runs sampled poses and refuses to certify a
  // mechanism unless physics agrees. See
  // `docs/specs/2026-06-01-physics-grounded-loop-design.md` and the P0
  // implementation in `src/modeling/runtime/mechanismTruth.ts`. These codes
  // are emitted only by that pipeline and never by the authoring-time
  // gates — they describe what a real physical assembly fails to satisfy
  // under motion (not what the agent wrote at capture time).
  'mechanism.disconnect': {
    hintTemplate:
      "A fastened mate isn't physically realized: the part declared as fastened drifts when another joint moves. Bind the fastened-mate connector to a topology feature (face center, edge, mounting hole) on the anchor part, or use joint.clevis(...) / a physical pin so the geometry actually rigidifies. See docs/specs/2026-06-01-physics-grounded-loop-design.md §criterion 1.",
    nextAction: { kind: 'fix-arg', field: 'mateConnectorOrigin' },
    defaultSeverity: 'error',
    group: 'mechanism',
    description: 'At a sampled pose the assembly has more disconnected solid components than the mate graph predicts — typically a fastened mate whose connector is a numeric vec3 origin fails to actually rigidify the parts under motion.',
  },
  'mechanism.interpenetration': {
    hintTemplate:
      "Two parts overlap at a sampled pose. The sweep moves each uncoupled mate on its own; if the two parts ride on mates that are geared or linked to move together, declare arm.coupleMates(driven, { source, ratio, offset? }) so every sample moves them together. Otherwise remove this pair from the solvedModel ignore list, then add clearance, reduce mate travel, or correct the geometry so every sampled pose stays collision-free. An ignore declaration does not waive the mechanism collision check.",
    nextAction: { kind: 'fix-arg', field: 'partGeometry' },
    defaultSeverity: 'error',
    group: 'mechanism',
    description: 'At a sampled pose, two parts overlap above the actionable interference thresholds. A mate or solvedModel ignore declaration does not exempt the pair from mechanism collision checking during joint travel.',
  },
  'mechanism.dof-mismatch': {
    hintTemplate:
      "A mate's declared kind doesn't match its geometric degrees of freedom under motion. Re-check the mate axis, the connector frames on both parts, and the mate type — micro-poses around the declared axis are changing the component count, which means the geometric constraint is not what was declared.",
    nextAction: { kind: 'fix-arg', field: 'mateType' },
    defaultSeverity: 'error',
    group: 'mechanism',
    description: 'A mate declares one geometric DoF (revolute axis / prismatic axis) but the geometry under micro-pose change behaves as if a different DoF were free.',
  },
  'mechanism.orphan-part': {
    hintTemplate:
      "Disconnected components in the assembly graph. Connect every orphan body with connectors + mates/joints: shafts/hinges/gears → partRef.connector(name, { type: 'axis', origin: { kind: 'vec3', value: [x,y,z] }, axis: [...] }) then arm.mate(name, 'a.conn', 'b.conn', 'revolute'); rigid mounts → type: 'frame' + mate(..., 'fastened'); or use arm.revolute/.prismatic/.ball/.fixed. Connector types are only frame|axis|planar|ball. Only a mechanism (an assembly with mates or joints) needs every part linked; if a part is deliberately free (a loose accessory, a display or print-layout part), do not invent a mate — pass { skipMechanismCheck: true } to evaluate_script.",
    nextAction: {
      kind: 'rewrite-feature',
      guidance:
        "connect disconnected bodies with axis+revolute (shafts/hinges/gears) or frame+fastened (rigid), or arm.revolute/.prismatic/.ball/.fixed joint primitives",
    },
    defaultSeverity: 'error',
    group: 'mechanism',
    description: 'A part declared on a mechanism (an assembly with at least one mate or joint) is not reachable from any other part via mate, joint-primitive, or connect edges — the assembly graph has disconnected components. Diagnostics list every disconnected body id and suggest connector types. A multi-part assembly with no mates and no joints is independent bodies, not a mechanism: the check does not run and nothing is emitted.',
  },
  // Physics-grounded loop — T3 slice (post-condition trust gate). Emitted by
  // `mechanismTruth.ts` when the BREP pose sweep is skipped because its work
  // estimate exceeds the budget or a caller forces a skip. Criteria 2/3/8
  // are SKIPPED. Criterion 7
  // (rest-pose joint-mesh continuity) still runs; a gap there is 'broken'.
  // Otherwise the verdict degrades to 'unverified'. Replaces the old silent
  // console.warn: the 'unverified' verdict now carries machine-readable
  // evidence (work estimate, budget, part count) so an agent can react
  // instead of mistaking it for a clean 'real'. Non-fatal (severity 'warn')
  // — "could not verify the pose sweep" is not "broken".
  // Motion intent vs joint type (capture-only, `motionIntent.ts`). Separate
  // from the solver / over-constraint / collision codes: the joints are
  // consistent, they are just the wrong kind for the motion the model claims.
  'mechanism.motion-on-fixed-joint': {
    hintTemplate:
      "The model animates or drives a joint that is fastened, so the motion is not real. Make that joint revolute (or prismatic) and pass the animated param as its pose: arm.mate(name, 'a.conn', 'b.conn', 'revolute', { pose: angleParam, limitsDeg: [min, max] }). Do not animate a transform of a fastened part's geometry with that param.",
    nextAction: { kind: 'fix-arg', field: 'mateType' },
    defaultSeverity: 'error',
    group: 'mechanism',
    description: 'The model declares motion (an animationView track that changes a param, a mechanicalJoint drive or a transmission) on a joint that is fastened, or an animated param moves a fastened part only through its geometry while no articulated joint takes that param as its pose.',
  },
  // Per-mate satisfaction along the sweep (`mateClosure.ts`). A loop that
  // does not close at rest keeps the solver's own codes; this one is for a
  // loop that closes at rest and comes apart when a joint moves.
  'mechanism.mate-unsatisfied': {
    hintTemplate:
      "A loop-closing mate comes apart when a joint moves: the joint cannot move on its own. Couple the joints that must move together (arm.coupleMates), or cut the loop into an open chain so each joint is free, and keep the mate connectors on the shared axis.",
    nextAction: { kind: 'fix-arg', field: 'mateConnectorOrigin' },
    defaultSeverity: 'error',
    group: 'mechanism',
    description: "At a swept pose a loop-closing mate's two connector origins sit more than 0.01 mm apart although they meet at rest: the declared motion breaks the mate.",
  },
  'mechanism.unverified-budget-exceeded': {
    hintTemplate:
      "The articulated collision/pose sweep was skipped, so the mechanism is 'unverified' (NOT certified collision-free). Read the diagnostic message for the skip reason. If the estimated work exceeds the configured budget, verify a tractable subset of the assembly, reduce the part/pose count, or pass a larger sweepBudget. The cheap criteria (orphan-part, fastened-rigidity) still ran.",
    nextAction: { kind: 'inspect-message' },
    defaultSeverity: 'warn',
    group: 'mechanism',
    description: 'The deterministic BREP pose sweep was skipped because its work estimate exceeded the configured budget or the caller forced a skip with a non-positive budget. Work counts exact confirms selected by the proxy pass, as the summed analysis-body face count of those pairs. The articulated overlap criteria were skipped and the mechanism verdict degraded to unverified.',
  },
  'mechanism.unverified-exact-probe': {
    hintTemplate:
      "An exact overlap boolean failed on a proxy candidate, so the pose sweep is unverified. A failed boolean is not clearance. Repair the named parts and run the mechanism check again.",
    nextAction: { kind: 'inspect-message' },
    defaultSeverity: 'warn',
    group: 'mechanism',
    description: 'A conservative pose-sweep proxy marked a part pair as a candidate, and the exact overlap boolean could not confirm it. The sweep is unverified. A failed boolean is not treated as no collision.',
  },
  'mechanism.physics-budget-exceeded': {
    hintTemplate:
      "Physics preparation was skipped because the lowered rest-scene mesh work exceeded the physics budget or could not be measured. The mechanism is unverified unless another criterion found a defect. Simplify the physics geometry or verify a smaller assembly.",
    nextAction: { kind: 'inspect-message' },
    defaultSeverity: 'warn',
    group: 'mechanism',
    description: 'The deterministic rest-scene physics mesh preflight could not certify that MJCF preparation fits its work budget, so physics was skipped and coverage records that it did not run.',
  },
  // Closed-loop mate graphs are rejected by the MJCF emitter before any
  // dynamics run. That is unsupported topology, not a failed simulation,
  // so the verdict stays 'unverified' (severity 'warn').
  'mechanism.physics-unsupported': {
    hintTemplate:
      "The physics gate could not represent the mate graph or an authored coupling, so native dynamics did not run and the mechanism stays unverified. Read the diagnostic for the unsupported mapping; use a supported scalar revolute/prismatic coupling or a tree-shaped mate graph before claiming physics verification.",
    nextAction: { kind: 'inspect-message' },
    defaultSeverity: 'warn',
    group: 'mechanism',
    description: 'The physics gate rejected a closed-loop mate graph or a scalar coupling mapping it cannot represent before simulation. Physics did not run, and the mechanism is unverified rather than broken.',
  },
  'mechanism.joint-mesh-gap': {
    hintTemplate:
      'Extend the parent body geometry so its OCCT solid reaches the joint origin at rest pose. Most commonly: increase the height of the column / boss that hosts the joint, or move the part-local connector origin onto an actual face/edge of the body. A pivot deliberately in open space (annular rim seat, spindle riding in the bore of a fastened block) passes when the mated rigid groups maintain bearing contact within tolerance somewhere away from the axis.',
    nextAction: { kind: 'fix-arg', field: 'partGeometry' },
    defaultSeverity: 'error',
    group: 'mechanism',
    description: 'At rest, a joint pivot is more than 1 mm (plus any declared clearance bore) from the material of one side, and the two sides have no bearing contact within 1 mm near the axis — the link is floating on the joint it pivots on. Each side is a rigid group: the mated part plus the parts fastened to it that touch it, so a servo on one link and its horn on the other carry a servo joint.',
  },
  'mechanism.joint-mesh-unverified': {
    hintTemplate:
      'The evaluator could not measure the rest-pose connection between this joint and one of its bodies, so the mechanism is unverified. Inspect or rebuild the affected solid and rerun the mechanism check; a completed collision sweep does not prove joint continuity.',
    nextAction: { kind: 'inspect-message' },
    defaultSeverity: 'warn',
    group: 'mechanism',
    description: 'The evaluator could not measure rest-pose joint continuity for at least one mated body. It reports explicit unknown evidence and keeps the mechanism unverified rather than treating the missing measurement as a pass.',
  },
  // Physics-grounded loop — P6 slice. The two physics criteria
  // (static-equilibrium + drop-on-release) emit these codes from
  // `src/modeling/runtime/mechanismTruth.ts` when `physicsCheck` is
  // enabled (CLI: `validate --include-physics`). The hints point at the
  // structural fix; in the v0.7 corpus single-body springs cannot pass
  // the drop-test (they produce zero restoring moment around the joints
  // they should brace) — the long-term fix is the closed-loop tendon /
  // spring API tracked in issue #361.
  'mechanism.unstable-under-gravity': {
    hintTemplate:
      "At a sampled pose, MuJoCo's inverse dynamics couldn't compute a finite holding torque — the mechanism has a singular configuration there. Verify that every part has a declared (or default) density, that joint axes pass through the parts' material, and that the chain doesn't have a redundant constraint. If a real joint actuator is intended (servo, motor), declare it via the planned `arm.mate(..., 'revolute', { capacityNm: <torque> })` API (TODO: capacity API).",
    nextAction: { kind: 'rewrite-feature', guidance: 'verify part density / joint axes / chain topology so the mechanism has a finite holding torque at every sampled pose' },
    defaultSeverity: 'error',
    group: 'mechanism',
    description: 'At a sampled pose the mechanism requires a non-finite (NaN / Infinity) joint torque to hold itself against gravity. Indicates a singular kinematic configuration, a degenerate inertia tensor, or a redundant constraint.',
  },
  'mechanism.drops-on-release': {
    hintTemplate:
      "Starting from rest, the mechanism drifted by more than 5° at a joint or 50 mm at a body during a 0.5 s gravity simulation. Add arm.tendon(...) crossing the drifting joint, declare the joint as actively driven via arm.mechanicalJoint(...), or restructure the chain so gravity doesn't open it. Single-body 'spring' parts fastened to one arm contribute zero restoring moment and cannot pass this gate.",
    nextAction: { kind: 'rewrite-feature', guidance: 'add arm.tendon(...) across the joint or arm.mechanicalJoint(...) to declare it actively driven; single-body springs contribute no joint moment' },
    defaultSeverity: 'error',
    group: 'mechanism',
    description: 'Starting from REST, the mechanism does not hold its declared pose under gravity: at least one joint drifts > 5° or one body translates > 50 mm in a 0.5 s passive simulation. Means the mechanism would visibly collapse on a desk without an actuator or closed-loop spring.',
  },
  'mechanism.coupling-residual': {
    hintTemplate:
      'Native release dynamics did not preserve an authored scalar mate coupling within its published coordinate tolerance. Check the signed coupleMates ratio and offset, the source and driven joint limits, and whether both mates are represented by supported scalar physics joints.',
    nextAction: { kind: 'rewrite-feature', guidance: 'correct the scalar coupling ratio or limits, then rerun native physics verification and inspect the reported residual across release integration observations' },
    defaultSeverity: 'error',
    group: 'mechanism',
    description: 'During the native gravity release integration, a coupled scalar mate coordinate exceeded the supported angular or linear residual tolerance.',
  },
  // Physics-loop P11 Slice 2 — static tendon-routing backstop. Emitted by
  // `mechanismTruth.ts` criterion 8 when a balance tendon's routed path
  // cuts through a body it is neither anchored to nor routing around. The
  // runtime counterpart is MuJoCo wrap-geom routing; this code is the
  // design-time gate that red-flags "the spring goes through the arm"
  // before MuJoCo is asked to spin up.
  'mechanism.tendon-body-intersect': {
    hintTemplate:
      "A tendon's routed path passes through (or within 0.5 mm of) a part it is not anchored to and does not route around. Declare a wrap geom on the offending part via part.wrapGeom(name, { axis, radius }) and add it to the tendon's wrapGeoms so the cable rides over the body, or relocate the tendon anchors so the straight line stays clear at every sampled pose.",
    nextAction: { kind: 'rewrite-feature', guidance: 'route the tendon around the body with a wrap geom, or relocate its anchors so the cable stays clear of non-anchor parts at every pose' },
    defaultSeverity: 'error',
    group: 'mechanism',
    description: 'A balance tendon\'s routed polyline passes through the solid interior of a part that is neither one of its anchor parts nor a wrap-geom rail it routes around, at some sampled pose. Means the spring would visibly cut through structure.',
  },
  // Rest-pose contact gate (`src/modeling/runtime/restPoseContact.ts`).
  // Runs on every mechanism even when the pose sweep is over budget, so
  // an assembly whose solids pass through each other as drawn, or whose
  // mated parts never touch, is 'broken' rather than 'unverified'.
  'mechanism.ignored-rest-overlap': {
    hintTemplate: 'An ignored pair shares solid volume at rest. Inspect the geometry or remove the overlap before claiming physical validity; an exclusion does not establish that the parts can occupy the same space.',
    nextAction: { kind: 'inspect-message' },
    defaultSeverity: 'warn',
    group: 'mechanism',
    description: 'A rest-pose overlap was explicitly ignored; the mechanism remains unverified rather than being certified physically valid.',
  },
  'mechanism.rest-interpenetration': {
    hintTemplate:
      "Two parts share solid volume at the rest pose, more than 0.01 mm³ in a region thicker than the 0.3 mm mesh noise floor (thinner is face contact; a small volume is never excused). Mated parts are not exempt by default: a seated joint is coincident faces or a pin in a clearance bore, both ~0 shared volume. Pocket the housing around the part it holds, shorten or move the overlapping feature, or re-place the part on its mate. For an intentional rest-pose overlap, pass `ignore: [['partA', 'partB']]` as the SECOND argument to solvedModel; mate-gap, joint-continuity and sampled motion checks still run.",
    nextAction: { kind: 'fix-arg', field: 'partGeometry' },
    defaultSeverity: 'error',
    group: 'mechanism',
    description: 'At the rest pose, two parts (mated, adjacent or unrelated) overlap by more than the uniform contact-noise volume cap, measured on their analysis meshes. Runs even when the articulated pose sweep is skipped for budget.',
  },
  'mechanism.mate-gap': {
    hintTemplate:
      "The two parts of a mate do not touch at the rest pose: their closest surfaces are farther apart than the 1 mm contact tolerance. Grow the geometry so the parts seat on each other (shaft into the link, flange onto the face), or move the part so the mate connectors sit on real contact surfaces.",
    nextAction: { kind: 'fix-arg', field: 'partGeometry' },
    defaultSeverity: 'error',
    group: 'mechanism',
    description: 'At the rest pose the two parts joined by a mate are separated by more than the 1 mm contact tolerance — the joint is declared but nothing physically seats one part on the other. A moving mate is measured between rigid groups (each mated part plus the parts fastened to it that touch it); a fastened mate between its own two parts.',
  },
  // Motion-load study (`src/kinematic/motionLoad.ts`, verify({ check: 'motion-load' })).
  'mechanism.load.torque-exceeded': {
    hintTemplate:
      "The peak joint torque along the motion is above the actuator's declared torqueNm (margin below 1x). Use a stronger actuator, lighten or shorten the links it moves, or slow the motion (lower accelerations).",
    nextAction: { kind: 'rewrite-feature', guidance: 'stronger actuator, lighter/shorter links, or slower motion' },
    defaultSeverity: 'error',
    group: 'mechanism',
    description: 'A mechanicalJoint with a torqueNm rating needs more torque than the rating at some sampled pose of the motion-load study (gravity, inertia and declared external loads).',
  },
  'mechanism.load.torque-margin-low': {
    hintTemplate:
      "The actuator holds the motion, but with less than a 2x torque margin. Real servos lose torque with voltage, temperature and wear; aim for 2x or more.",
    nextAction: { kind: 'rewrite-feature', guidance: 'raise the actuator torque or reduce the load to reach a 2x margin' },
    defaultSeverity: 'warn',
    group: 'mechanism',
    description: 'A mechanicalJoint torque margin (rated torqueNm / peak torque) is between 1x and 2x in the motion-load study.',
  },
  'mechanism.load.side-load-exceeded': {
    hintTemplate:
      "The radial or axial load on the actuator output shaft is above its declared radialLimitN / axialLimitN. Add a coaxial support (a bushing or bearing on the far side of the link) and list it in the mechanicalJoint supports, or reduce the overhung load.",
    nextAction: { kind: 'rewrite-feature', guidance: 'add a coaxial support and list it in mechanicalJoint supports' },
    defaultSeverity: 'error',
    group: 'mechanism',
    description: 'The motion-load study found a radial or axial actuator-shaft load above the rating declared on the mechanicalJoint.',
  },
  'mechanism.load.not-resolved': {
    hintTemplate:
      "The motion-load study could not split this joint's load: the mate is inside a closed loop, or the joint lists three or more supports (or two at the same axial station), which a rigid model cannot split. List at most two coaxial supports at different heights, or treat the numbers as not checked.",
    nextAction: { kind: 'fix-arg', field: 'supports' },
    defaultSeverity: 'warn',
    group: 'mechanism',
    description: 'A driven joint load could not be resolved over its supports in the motion-load study (closed loop or a statically indeterminate support set).',
  },
  'mechanism.contact-pair-excluded': {
    hintTemplate:
      'MJCF suppresses contacts within a rigid group and across a moving mate, so this requested pair cannot be measured. Model the stop or contact surface as a separate unconnected part with explicit collision pieces, then request that pair.',
    nextAction: { kind: 'rewrite-feature', guidance: 'move the contact surface to a separate unconnected part and declare explicit collision pieces' },
    defaultSeverity: 'error',
    group: 'mechanism',
    description: 'Contact dynamics refused a requested pair because the MJCF contact policy excludes contacts within the same rigid group or across a moving mate.',
  },
} as const satisfies Record<`mechanism.${string}`, DiagnosticCodeSpec>;
