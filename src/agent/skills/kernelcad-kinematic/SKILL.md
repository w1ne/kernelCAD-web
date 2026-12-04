---
name: kernelcad-kinematic
description: Use when verifying whether a moving assembly is buildable — sampled-pose collision sweeps across joint ranges, IK reachability for end-effector targets, mounting-hole fastener consistency, and static-load capacity on cantilever-shaped parts, and closed-loop linkages (four-bar, slider-crank, scissor, over-center latch) with branch-flip and lockup findings. Loads alongside kernelcad-authoring to gate design-time mechanism feasibility.
---

# kernelcad-kinematic — feasibility gates for moving assemblies

## Units (read this first)

Joint angles throughout the kinematic API are **degrees for revolute joints**
and **millimetres for prismatic joints**. This matches the unit convention
used by `arm.mate(..., 'revolute', { limitsDeg })`, `arm.mate(..., 'prismatic', { limitsMm })`,
and `arm.solvedModel({poses})` — there is no degree-vs-radian split anywhere
on the user-facing surface.

That includes the IK seed: `kinematic.checkReachable({ seed: { shoulder: 60 } })`
means 60 degrees, not 60 radians and not 60 of anything else. Authors porting
code from URDF / MoveIt / ROS — where radians are conventional — must convert
(`deg = rad * 180 / Math.PI`) before passing values to this API.

A small seed value like `0.3` is interpreted as 0.3°, which is effectively
zero — fine as a "near rest pose" hint, but not the ~17° you'd get if you
were thinking in radians.

## When to load

Load this skill whenever the user asks any of:

- "Will this arm hit itself?" / "Does this mechanism clear across its motion?"
- "Can this robot reach this point?" / "Is this target in the workspace?"
- "Will these mounting holes line up?" / "Are the bolt patterns compatible?"
- "Will this bracket hold this load?" / "What's the safety factor?"

Do NOT load this skill for static CAD authoring (use `kernelcad-authoring`) or
for visualization (use the renderer). This skill is feasibility-checking only.

## Entry points

These live under the `kinematic.*` namespace exposed to every `.kcad.ts`
script. The same surface is reachable from host code via `import * as kinematic from
'src/kinematic'`. Every entry returns a `Promise<…Result>` envelope carrying
`source: 'local'`.

| Call | Question answered | Key diagnostics |
|------|-------------------|-----------------|
| `kinematic.checkMountingHoleConsistency(arm)` | Do fastener holes match across all mates? | `kinematic.mounting-hole.diameter-mismatch` (K9) |
| `kinematic.checkSweptCollision(arm, opts)` | Are overlaps measured at the sampled positions of a joint range? Where are measured overlap transitions? | `kinematic.collision.swept` (K1), `kinematic.collision.swept.sample-density-warning` (K2), `kinematic.collision.swept.unmeasured`; `result.walks[]` gives the `collisionToleranceMm3` volume cutoff and per-pair overlap stretches bisected between samples (`opts.refineRounds`, integer 0–64, default 6 = step/64); each end's resolution is the remaining bracket width at that cutoff, not a bound on geometric slivers below it; reports also give the worst overlap volume, pose and a point on the exact common B-rep when available (`overlapBounds` is separate), and `unknown` positions (never read as clear); structurally rigid pairs with matching measurements are counted in `fixedPairs` and left to the static check; hybrid and connect-placed assemblies retain measured contacts |
| `kinematic.suggestJointRanges(arm, opts)` | Where should this revolute or prismatic stop so non-exempt parts keep the clearance? | no diagnostic code; the reported stop is the clear side of the bracket; `no-stop` means the sampled poses found no crossing, not a continuous proof; an unmeasured side is `unknown`, never `no-stop` |
| `kinematic.checkReachable(arm, opts)` | Can the end-effector reach this target? | `kinematic.unreachable` (K3, axis-discriminated), `kinematic.reachability.iteration-cap-hit` (K4), `kinematic.solver.unsupported-config` (K5, analytical IK on a chain that is not closed-form solvable) |
| `kinematic.checkLoadCapacity(arm, loads, opts)` | Will a beam exceed yield, or will a legacy mate limit be exceeded? | Beam: `kinematic.load-exceeds-yield` (K6), `kinematic.load.beam-not-applicable` (K7), `kinematic.no-material-declared` (K8); `mode: 'stub'`: `assembly.joint.load-exceeded`, `assembly.joint.load-unverified` |
| `kinematic.checkStaticHold(arm, opts)` | Can the declared actuator hold this joint against gravity? | `assembly.joint.static-hold.exceeded`, `assembly.joint.static-hold.margin-low`, `assembly.joint.static-hold.no-actuator`, `assembly.joint.static-hold.mass-unavailable`, `kinematic.static-hold.no-actuator-declared` |
| `kinematic.motionLoad(arm, opts)` | What wrench does each driven joint carry along the animation / joint range / named poses? | `mechanism.load.torque-exceeded`, `mechanism.load.torque-margin-low`, `mechanism.load.side-load-exceeded`, `mechanism.load.not-resolved` |
| `kinematic.sweepTolerance({ code\|file, params, gates, boundaryTolerance?, boundaryBudget? })` | Where does the design fail across a parameter range, and which ledger requirement is binding there? | `kinematic.sweep-tolerance.combo-cap-exceeded`, `kinematic.sweep-tolerance.boundary-budget-exhausted` (plus whatever the swept gates/requirements emit per combo) |

`checkLoadCapacity` defaults to the closed-form beam check. Its deprecated
`mode: 'stub'` compatibility path compares manually supplied per-part loads
against a mate's deprecated `maxLoad`; for a mated assembly, connector and
part-frame origins use the solved mate placements. This is a lever-arm sanity
check, not reaction propagation, FEA, or hardware acceptance. A warning with
`assembly.joint.load-unverified` means a connector origin could not be resolved
by this synchronous path, or a declared load rating is unsupported (the legacy
checker does not compare torque ratings on ball mates), so that capacity
comparison did not run. See the [Gate 3 solved-frame replay bundle](../../../../docs/demos/issue-917-gate3-solved-frame/README.md),
the [topology-origin unverified replay bundle](../../../../docs/demos/joint-load-unverified-topology-1272/README.md),
and the [ball-joint torque replay bundle](../../../../docs/demos/joint-load-ball-torque-1272/README.md).

### `checkStaticHold` — gravitational holding torque vs actuator capacity

Per actuated joint (revolute/prismatic with a declared `actuator: { torqueNm
| forceN }` on `arm.revolute(...)`/`arm.prismatic(...)`), samples a pose grid
(or an explicit `opts.pose`) and computes the gravitational torque/force the
actuator must supply to hold the downstream mass still, using real mass
properties (volume and center of mass from the part's declared `density`/`material`,
same substrate as `inspect({ of: 'mass' })`). Reports the worst pose,
required torque/force, declared capacity, and margin percent.
Coverage is limited to actuated `arm.revolute(...)` and `arm.prismatic(...)`
joints. Mate-only `mechanicalJoint` chains are not evaluated. When no
actuated body-tree joint is selected, the result is `ok: false` with an
`assembly.joint.static-hold.no-actuator` warning, naming moving mates when
available; this result has no holding-capacity coverage. If the assembly
cannot be lowered to measure part mass, the result is `ok: false` with
`assembly.joint.static-hold.mass-unavailable`; an unavailable load measurement
cannot pass. Demo and replay bundle: [Issue #1270 static-hold coverage](../../../../docs/demos/issue-1270-static-hold/README.md) · [mass-unavailable regression](../../../../docs/demos/static-hold-mass-unavailable/README.md).
`opts.minTorqueMarginPct` (default 20) is a floor, not a hard pass/fail — a
joint that clears capacity but misses the margin still returns `ok: true`
with a `margin-low` warn diagnostic; an exceeded capacity or missing actuator
coverage returns `ok: false`. v1 assumes rigid links and a single uniform
gravity vector; pair with `checkLoadCapacity` for applied external loads.

### `sweepTolerance` — range proofs over the requirements ledger

Declares one or more `param()` names as `{ values: [...] }` or `{ min, max,
steps }`, expands the cartesian product (capped at 64 combos —
`kinematic.sweep-tolerance.combo-cap-exceeded` fires and truncates past the
cap), and re-evaluates the script per combo via the same `set_param` +
`evaluate_script` path an agent would use manually. Per combo it measures
**every requirement in the S2 ledger** — script `require()` declarations,
`dfmSpec` gates, gated `feaStudy.minSafetyFactor` and mechanical intent —
plus `interference` + `mountingHoles` + `jointAxis` (all default on, fold out
of one `validateAssemblyWithMates` call) and `reachable` when
`gates.reachable: { tipLink, targetPosition, targetOrientation? }` is
declared. A `not-evaluated` ledger entry never counts as green.

After the coarse grid, each numeric pass/fail transition is bisected down to
`boundaryTolerance` (default 0.001, absolute parameter units) and reported in
`boundaries[]`: the parameter, direction, pass/fail values, the failing side,
and `bindingRequirements` / `bindingGates` naming what actually flips. The
message reads like "`wall` fails below 1.840 Wall; binding: `wall`". Each
boundary consumes `boundaryBudget` evaluations (default 64; 0 disables
bisection); an exhausted budget emits
`kinematic.sweep-tolerance.boundary-budget-exhausted` and reports the final
bracket as an interval, never a proven edge. Choice/string params are swept as
discrete points and are not bisected.

Returns `results[]` (one row per combo: `{ combo, gates, requirements,
verdict, diagnostics }`), `firstFailure[gateName]`,
`firstRequirementFailure[requirementName]`, `boundaries[]`, and a
`coverage` block whose statement is "checked at N points plus boundaries;
sampled, not a proof". Hole diameters bound through a ParamRef
(`.hole({ diameter: someParam })`) resolve to the combo's evaluated value, so
sweeping that diameter produces a real pass/fail envelope.

## MCP tools (one per facade entry)

Every facade entry has a paired MCP tool that accepts the same shape from an
agent context. The tools load the `.kcad.ts` source, run it, capture the
named assembly off the script's session, and dispatch to the facade.

- `verify({ check: 'mounting-holes' })` — wraps the facade; accepts `file` or `code`
- `verify({ check: 'assembly-path', file|code, assembly?, directions?, disassemblyOrder?, sequence?, threadedFasteners?, stability?, gravity?, fixtures?, contactToleranceMm? })` — continuous mesh straight-removal check along six world axes plus explicit vectors; per-part valid directions/blockers and three-way states (removable / blocked / unknown), optional greedy order/stuck set, and a `sequence: true` build plan with a model stamp. Fastened/fixed clusters become subassemblies planned recursively inside and installed as one unit; deterministic heuristics order valid steps; stuck sets use a budgeted partition and a sampling fallback labelled found-by-search, never proven. Threaded fasteners are `unknown: non-straight-path` until P2. `stability: true` adds the approximate P3 centre-of-mass/support-polygon check (`needsHold`, `Step.heldBy`, `model.stability`) under a declared `gravity`/`fixtures`; it is not a physics simulation. Contact is conservative; no rotation, inferred axes or hardware certification.
- `verify({ check: 'swept-collision' })` — wraps the facade; accepts `file|code`, `joint`, `range`, `collision_tolerance_mm3`
- `verify({ check: 'joint-range' })` — wraps `suggestJointRanges`; accepts `file|code`, `assembly`, `joint`, `search`, `clearance_mm` (default 0.3), `step`, `resolution`. Passing `{ sweep_budget }` sets the face-weighted exact BREP distance budget. Each revolute or prismatic joint is walked alone from its authored pose while other mates stay at their authored poses. Exact BREP distance brackets the first non-exempt pair inside the clearance, and the reported stop is the clear side of that bracket so the suggested limit keeps the requested clearance. Returns the stop, the limiting part pair, the resolution, and `stop` | `no-stop` | `unknown`. `no-stop` means no crossing was found at the sampled poses, not continuous proof that the interval is clear. A missing finite bound, the sweep budget, or a failed measurement is `unknown`, never a clear side. The `limitsSnippet` is for the caller to apply; the script is not rewritten. Mate neighbours, declared contact pairs, and `disableCollision` pairs are not stops. A contact thinner than the coarse step can be missed. Demo: `docs/demos/joint-range-suggestion/README.md`.
- `verify({ check: 'reachable' })` — wraps the facade; accepts `file|code`, `tip_link`, `target_position`, `target_orientation`, `prefer_solver`, `max_iterations`, `seed`
- `verify({ check: 'load-capacity' })` — wraps the facade; accepts `file|code`, `loads`, `materials`, `mode`, `safety_factor_threshold`
- `verify({ check: 'static-hold' })` — wraps the facade; accepts `file|code`, `joint`, `pose`, `gravity`, `min_torque_margin_pct`, `range_samples`
- `verify({ check: 'physics' })` — full mechanism truth with physics engine: kinematic disconnect / interference / DOF checks plus static equilibrium and drop-on-release under gravity. Scalar `coupleMates` outputs are derived from sampled source mates, represented by native joint equality constraints, and checked at every release integration observation (`mechanism.coupling-residual` if the relation exceeds tolerance). Accepts `file|code`, `assembly`, `physics: false` to skip physics engine. Returns `{ ok, mechanism, failures, coverage }`. A closed-loop mate graph or unmappable coupling returns `mechanism: 'unverified'` with warning `mechanism.physics-unsupported` (coverage.physics false). This is unsupported physics mapping, not a dynamics failure, and it is not a verified build. A ratio check does not simulate involute tooth contact or certify a gear mesh.
- `verify({ check: 'motion-load' })` — mate assemblies: loads on every `mechanicalJoint` along the animationView tracks (gravity + inertia + external forces passed as motion_loads), or quasi-static over the joint limits (motion_mode: 'range'). Reports peak torque vs `torqueNm` (margin < 1x error, < 2x warning), actuator-shaft axial / radial / bending loads (checked only against `radialLimitN` / `axialLimitN`), the radial load per support (up to two coaxial supports, each at the station where it bears on the shaft: its connector on the joint axis, else the middle of its material nearest the shaft; an ambiguous station is a warning, not a number), the worst pose, a torque-vs-time series, and `partLoads` (the worst wrench per part and side in that part's frame). The script-level `kinematic.motionLoad` returns the same envelope; feed `partLoads` to `feaStudy({ loadsFrom: { motion, part } })` to solve a structural safety factor at that pose with no hand-typed load. Use `supports: { '<joint>': ['servo'] }` to see the shaft side load without a bushing. Declare a purchased part's mass with `arm.part(name, shape, { massKg })`.
- `sweep_tolerance` — standalone tool (not a `verify` check — it surveys an envelope rather than gating one state); accepts `file|code`, `params`, `gates`, `boundaryTolerance`, `boundaryBudget`
- `verify({ check: 'assembly' })` (extended) — composes the four `verify`-routed checks when called with `gates: ['kinematic']`

## Recovery loop — code → nextAction → repair

Every emitted diagnostic carries a structured `nextAction` field describing
the smallest repair likely to clear the gate. Use the table below to pick a
repair, edit the `.kcad.ts` source, then re-run the same `kinematic.check*`
call to confirm.

| Code | `nextAction.kind` | Typical recovery |
|------|------|----|
| K1 `kinematic.collision.swept` | `rewrite-feature` | Inspect `result.collidingPoses[]`; narrow joint limits OR reshape the colliding part OR insert clearance |
| K2 `kinematic.collision.swept.sample-density-warning` | `fix-arg` (`opts.range`) | Halve the step size OR widen the range |
| `kinematic.collision.swept.unmeasured` | `rewrite-feature` | A sampled pose was not lowered, loop closure stopped before it, or its exact boolean failed; see `result.walks[].unknown`, simplify the named parts or change the step, and re-run. With `posesSampled: 0` (error) or as a `warn` beside walked joints, the named mates declare no limits and were skipped (the `warn` leaves `ok` true): pass `opts.joint` with `opts.range` or declare limits |
| K3 `kinematic.unreachable` | conditional by `axis` | `axis: 'position' \| 'both'` → restructure (lengthen link, add DOF, move target). `axis: 'orientation'` → relax orientation tolerance or drop the orientation constraint |
| K4 `kinematic.reachability.iteration-cap-hit` | `fix-arg` (`opts.maxIterations`) | Bump iterations OR relax tolerances; inspect `closestApproach` to choose |
| K5 `kinematic.solver.unsupported-config` | `rewrite-feature` | Switch `preferSolver: 'numeric'`: the closed-form solver takes serial spherical-wrist chains only (closed loops go through the numeric path) |
| `kinematic.loop.lockup` | `rewrite-feature` | The loop cannot close past the named pose (dead point / range limit). Limit the driven range to the last closed pose, or change link lengths |
| `kinematic.loop.branch-flip` | `rewrite-feature` | The loop went over center (or a `loopMode` pin could not hold). If intended, that pose IS the over-center point; else narrow the range or pin the branch |
| `kinematic.loop.mobility-mismatch` | `fix-arg` (`poses`) | Drive exactly as many loop joints as `mobility` reports (`solve_mates` → `loop.mobility[].independent` lists a valid set) |
| `kinematic.loop.branch-ambiguous` | `rewrite-feature` | The loop is modeled flat/straight; add `arm.loopMode(loop, { joint, sign })` or model it away from the singular pose |
| K6 `kinematic.load-exceeds-yield` | `rewrite-feature` | Thicken the cross-section, change material, shorten the moment arm |
| K7 `kinematic.load.beam-not-applicable` | `fix-arg` (`crossSection`) | Add the part's `crossSection` declaration; only beam-shaped parts qualify for the closed-form path |
| K8 `kinematic.no-material-declared` | `fix-arg` (`opts.materials`) | Add `materials: { partName: { material: 'steel' \| 'aluminum' \| 'pla' \| 'abs' \| 'pet' } }` for every loaded part |
| K9 `kinematic.mounting-hole.diameter-mismatch` | `fix-arg` | Set both connectors' hole diameter to the same value |
| `assembly.joint.static-hold.exceeded` | `rewrite-feature` | Increase the actuator torque/force to the value named in the message, or shorten/lighten the downstream link |
| `assembly.joint.static-hold.margin-low` | `rewrite-feature` | Increase the actuator torque/force for the requested margin, or shorten/lighten the downstream link |
| `assembly.joint.static-hold.no-actuator` | `rewrite-feature` | Declare `actuator: { torqueNm }` on `arm.revolute(...)` or `actuator: { forceN }` on `arm.prismatic(...)`; mate-only `mechanicalJoint` chains are not covered; check their `torqueNm` ratings with `verify({ check: 'motion-load', quasi_static: true })` |
| `assembly.joint.static-hold.mass-unavailable` | `rewrite-feature` | Repair the assembly geometry or lowering failure so static-hold can measure part mass properties |
| `kinematic.static-hold.no-actuator-declared` | `fix-arg` (`actuator`) | Add `actuator: { torqueNm }` (revolute) / `{ forceN }` (prismatic) to the joint declaration |
| `mechanism.load.torque-exceeded` / `mechanism.load.torque-margin-low` | `rewrite-feature` | Stronger actuator, lighter/shorter links, or slower motion (aim for 2x) |
| `mechanism.load.side-load-exceeded` | `rewrite-feature` | Add a coaxial bushing/bearing and list it in the mechanicalJoint `supports` |
| `mechanism.load.not-resolved` | `fix-arg` (`supports`) | At most two coaxial supports at different heights; no closed loop through the joint; a support that touches the shaft at two stations or not at all: name the part that bears (the bushing), or add a connector on the joint axis where it bears |
| `kinematic.sweep-tolerance.combo-cap-exceeded` | `fix-arg` (`params`) | Narrow the swept ranges/values, or split the sweep into multiple calls |

## Trade-off note on K2 sparse-sampling

K2 is a signal, not a hard cap. The sweep still ran end-to-end; the warning is
that the (range, step) you supplied falls below the safe floor (36 samples for
revolute, 25 for prismatic) and the sweep may have stepped over a narrow
collision window. Agents can ignore K2 for fast-prototyping iteration; for a
production design review, never ignore K2 — re-run with a tighter step.

## Boundary

This skill is feasibility-checking. CAD authoring stays on
`kernelcad-authoring`. Visualization stays on the renderer. To *fix* a flagged
mechanism, return to `kernelcad-authoring` to edit the `.kcad.ts` source, then
re-run the relevant `kinematic.check*` to confirm.

## Range-based vs timeline-based motion verification

Two interference checks cover motion, answering different questions — pick by
what you are validating:

- **Range-based swept collision (this skill)** —
  `kinematic.checkSweptCollision(arm, opts)` / the `verify({ check: 'swept-collision' })` MCP
  tool sample ONE joint across its `range` to look for collisions. It does not
  check every pose, timing, easing, or how multiple joints move together.
  Structurally rigid pairs with matching relative poses at two or more
  sampled and refined positions and no failed measurement are left to the
  static interference check. Hybrid and connect-placed assemblies retain all
  measured contacts, including fixed overlaps. The
  in-process API accepts explicit `samples`; MCP `verify` does not. In MCP,
  inspect each position with an equal-bound range such as `[45, 45, 1]` and
  the joint name. These single-position checks retain measured fixed-pair
  contacts too; they do not prove clearance between positions. Check static
  interference separately.
  Any pose or pair that could not be measured remains unknown, not clear.

- **Timeline-based animation verification (`kernelcad-authoring`)** —
  `kernelcad animate` / the `capture_animation` MCP tool verify the specific
  multi-track poses an `animationView({...})` timeline actually visits
  (keyframe times + segment midpoints, eases and dwells included), then capture
  the MP4/frames. Use it to confirm a particular authored MOTION (several joints
  moving on a shared timeline) stays clear and to produce the motion artifact.

The range check uses an overlap-volume cutoff (`collisionToleranceMm3`, default
0.01 mm³) and does not apply `solvedModel({ ignore })` pairs. Timeline verification
applies the mechanism-validity thickness rule and the model's ignored pairs.
Their results can therefore differ at the same pose. Neither sampled check proves
every intermediate pose is clear; the timeline check also renders the authored motion.

## Non-robotics mechanism coverage

These four calls work on any moving assembly, not just robot arms:

- **Linkages** — 4-bar, slider-crank, scissor jacks, toggle clamps: author
  the real closed loop with mates and drive only the input joint (see
  "Closed loops" below; `09-four-bar-loop-swept`)
- **Latches** — over-center, pawl-ratchet (`checkSweptCollision` over the
  latch handle reports the over-center point; `checkReachable` for the
  locking-pin engagement target — `06-over-center-latch-reachable`)
- **Hinges** — laptop clamshell, butterfly knife (`checkSweptCollision` over
  the hinge angle)
- **Gear trains and escapements** — tooth clearance, pawl engagement
  (`checkSweptCollision` over the driven-wheel rotation; `checkLoadCapacity`
  for the spring torque)
- **Scissor jacks** — the true closed loop (two crossed links, two sliders)
  swept over the lift angle (`04-scissor-jack-swept`); do not invent
  `joint.scissorLift`

## Closed loops

Closed mate loops are solved, not refused. The solver builds a spanning tree
from the grounded (first) part; every mate the tree leaves out closes one
loop, and **the loop is named after that mate**. Closure of the cut mate is a
residual (revolute: pivots meet and axes align; prismatic: no rotation, no
off-axis offset; ball: pivots meet; fastened: all six), solved by damped least
squares.

- **Drive only the input.** Pose values you pass (`solvedModel(poses)`,
  sweep joint, IK) are driven; the other loop mates are solved. Drive as many
  joints as the loop's mobility (rank of the closure Jacobian) — `solve_mates`
  reports `loop.mobility[]` with `mobility`, the spatial Grübler count,
  `drivenDof` and `independent` (a valid set of joints to drive). Over-driven
  loops whose values disagree fail with `kinematic.loop.mobility-mismatch`.
- **Author the as-built pose closed** (mate `pose` values or connector
  origins that already assemble), away from a flat or straight pose. Capture-
  time poses are the seed, never driven.
- **Continuation.** A solve far from the as-built pose marches there in ≤ 5°
  steps; sweeps (`checkSweptCollision`, `motion-load`, IK) seed each pose from
  the previous one. The mechanism stays in the assembly mode it was modeled
  in. Crossing a singular configuration stops the sweep with
  `kinematic.loop.branch-flip` (joint + pose) — it never switches silently.
  A pose the loop cannot reach stops it with `kinematic.loop.lockup`.
- **Pin a branch** with `arm.loopMode(loopName, { joint, sign: '+' | '-' })`
  for a loop modeled flat, or to make "goes over center" a finding: the elbow
  at `joint` (a revolute mate on that loop) must keep its side. `'+'` = the
  turn from the link on the joint's `a` side to the link on its `b` side is
  counter-clockwise about the `a` connector's axis. A sweep that carries the
  elbow straight and over reports `kinematic.loop.branch-flip` at that pose —
  for an over-center latch that pose is the design's over-center point.
- Loads on a joint inside a loop are statically indeterminate: `motion-load`
  poses the loop but reports that joint `mechanism.load.not-resolved`.
- The joint graph (`arm.revolute/.prismatic/.ball`) closes loops too: a part
  with a second parent joint. Child frames sit at their joint, so author the
  links in the assembled configuration (every joint at 0 closes).

## Mechanism delivery — non-bypassable

A mechanism build is **not deliverable** if any of these fail. No `ignore[]` workarounds for joint pairs; no shipping with a render that looks right while the assembly is broken.

1. `kernelcad validate --include-interference` returns CLEAN (this flag also **auto-enables the physics gate**, item 5 — so a deliverable mechanism must hold under gravity too; run `--include-interference --no-include-physics` to assert the kinematic gate alone: interference + disconnect + joint-mesh). `ignore[]` is reserved for true intra-part design contacts (a spring "bolted" to a beam, a captured washer); joint-pair contacts (the parts on either side of a `revolute` / `prismatic` mate) **may not be ignored** — they are the test signal for whether the mechanism is physically realized.
2. Every declared mate passes Gate 6 (mate physical realization): the pin/equivalent feature actually constrains the two parts, the pin stays in both holes at every pose in the mate's limits, and bearing surfaces align. Surfaces an advisory `assembly.mate.not-physically-realized` (`info` severity) only for revolute mates built with `joint.clevis(...)` whose `clevis.structural` is attached as `capacity: { structure }` on the mate; its pin, plate and knuckle dimensions come from that record. Other mates are not evaluated. The merge gates under the physics-grounded loop are `mechanism.disconnect` and `mechanism.interpenetration`, which fire under motion at validate-time. `joint.clevis(...)` passes by construction only when its returned geometry and connectors are actually used.
3. Every revolute joint passes Gate 4 (visual exposure) when it opts in with `exposure: 'exposed'` on the mate: the hinge mechanism reads as a hinge (fork daylight + pin stickout). Mates without the declaration are not checked.
4. The render-inspect loop is followed: a `kernelcad render inspect` pass after every geometry change, with visible issues called out.
5. (Opt-in) `kernelcad validate --include-interference --include-physics` exercises the physics-based gate (criteria 5+6). Adds `mechanism.unstable-under-gravity` (non-finite required torque at a sampled pose → singular kinematic configuration), `mechanism.drops-on-release` (any joint drifts > 5° or any body translates > 50 mm in a 0.5 s drop-test from rest), and `mechanism.coupling-residual` when a supported scalar coupling departs by more than 5° or 0.01 mm during native integration. Scalar coupled outputs are derived from source input samples; they are not independent DOFs. Bare revolutes without a closed-loop spring / actuator fail the hold gate by construction — single-body "spring" parts fastened to one arm produce zero restoring moment around the joint they should brace. A closed-loop mate graph or coupling the backend cannot map produces warning `mechanism.physics-unsupported`, leaves `coverage.physics` false, and the mechanism stays unverified. Do not treat that warning as a broken build or as a verified one.

If any of these fail, iterate the design until they pass. Do not widen `ignore[]`. Do not ship.

### Use `joint.clevis(...)` for revolute joints — do not hand-roll forks

A clevis joint is the canonical revolute-joint hardware: two fork plates on the parent, one tongue on the child, a pin drilled through both knuckles. Hand-rolling these from `box`/`cylinder`/`union` is the leading cause of "every gate green, mechanism falls apart" failures (knuckle alignment drifts, through-hole misaligned across plates, bridge tabs land in the tongue's swing volume).

Use the primitive instead:

```ts
import { joint } from 'kernelcad';

const shoulder = joint.clevis({
  parentBody: basePart.shape,
  childBody: lowerArmPart.shape,
  axis: [0, -1, 0],
  pivotParent: [0, 0, COLUMN_TOP_Z],
  pivotChild: [0, 0, 0],
  limitsDeg: [-10, 110],
  style: { knuckleR: 14, forkGapY: 18, tongueY: 14, plateT: 4, pinR: 3.5 },
});

basePart.connector('shoulder', {
  type: 'axis',
  origin: { kind: 'vec3', value: shoulder.parentConnector.origin },
  axis: shoulder.parentConnector.axis,
  jointClearanceRadius: shoulder.parentConnector.clearanceRadius,
});
lowerArmPart.connector('shoulder', {
  type: 'axis',
  origin: { kind: 'vec3', value: shoulder.childConnector.origin },
  axis: shoulder.childConnector.axis,
  jointClearanceRadius: shoulder.childConnector.clearanceRadius,
});

arm.mate('shoulder', 'base.shoulder', 'lower-arm.shoulder', 'revolute', {
  pose: shoulderDeg,
  limitsDeg: [-10, 110],
});
```

The primitive returns the parent/child geometry to assign back to each part's `Shape` AND the connectors to bind the mate to. Do not pick `origin: [x, y, z]` by hand — bind to the returned connectors, which are kinematically consistent with the pin axis and the tongue/fork through-hole. Pass each connector's `clearanceRadius` through as `jointClearanceRadius`: the pin clearance bore is drilled through BOTH knuckles (an ISO 286 running fit — the pin floats in air, so pin-in-tongue shared volume is ~0), which means the joint-mesh-gap gate must know the pivot sits in a clearance bore rather than in solid. Omit it and the gate will false-flag the drilled knuckle as a `mechanism.joint-mesh-gap`.

Authoring discipline that PAIRS with the primitive:

- Author each part body so the user-supplied `pivotParent` (or the child's part-local origin) sits on (or just below) the body's surface, with clearance for the tongue's rotational sweep. For a vertical revolute axis, the parent body should terminate at least `knuckleR` below the pivot; for a horizontal beam-end joint, the beam should end `knuckleR + body_half_thickness` short of the pivot.
- Set `style.forkGapY > ARM_W` (the child's beam width) so the beam slips through the fork plates' gap without rubbing the inner faces.
- Set `style.tongueY ≈ ARM_W` so the tongue's plate thickness matches the beam — the tongue + beam form a continuous solid.
- For wider swing ranges, the primitive automatically lifts the pivot by `knuckleR · max(|sin|) + 1 mm`; you can opt out with `liftPivot: false` and lift manually.

Worked example: `examples/kinematic/luxo-lamp.kcad.ts` (a three-revolute arm) ships with `joint.clevis(...)` at all three revolute joints (joint-a, joint-b, joint-c) and validates clean under the **kinematic gate** — interference + disconnect + joint-mesh — with zero `ignore[]` entries. It does **not** pass the physics drop-test: the example's bare revolutes are braced only by single-body springs (zero joint moment), so the first joint drifts ~5° under gravity and `mechanism.drops-on-release` fires (the closed-loop tendon fix is #361 — see item 5 above). Caveat on the invocation: the bare `kernelcad validate --include-interference` CLI flag **auto-enables `--include-physics`** (validate.ts defaults the physics tier on whenever interference is on), so that exact command returns `mechanism: broken` / exit 2 on this example. To run the kinematic gate alone — the gate this example clears — use `kernelcad validate --include-interference --no-include-physics` (verdict `mechanism: real`, exit 0).

## Cookbook

Nine runnable snippets live in `cookbook/`. Each begins with a `// expected:`
header listing the diagnostic codes the run should emit. Snippets are
self-contained `.kcad.ts` files that build their own fixture, run one or two
`kinematic.check*` calls, and assert the expected outcome in-script with
`throw new Error(...)` so a regression fails fast under `kernelcad evaluate`.

1. `01-swept-collision-shoulder.kcad.ts` — 2-DOF arm seated on a pedestal;
   a sweep past the mate limit finds the colliding band (K1), and a sweep
   across the limit proves the declared travel clear
2. `02-reachable-with-seed.kcad.ts` — 6-DOF spherical-wrist arm, seated
   face to face at each joint, reaching a nearby target with a seed-pose
   hint (mate-graph numeric solver)
3. `03-cantilever-beam-stress.kcad.ts` — steel-vs-PLA cantilever beam stress
   (steel passes; PLA fires K6)
4. `04-scissor-jack-swept.kcad.ts` — closed-loop scissor jack (two loops,
   mobility 1) swept over the lift angle; platform height checked against
   `L·sin(lift)`
5. `05-clamshell-hinge-swept.kcad.ts` — laptop-clamshell hinge, lid seated
   between two hinge ears; a sweep past closed finds the K1 band
   ([-15°, -1°], lid into base and table), then the [0°, 135°] limits
   sweep clean
6. `06-over-center-latch-reachable.kcad.ts` — over-center draw latch as a
   closed slider-crank, mated parts sharing a face on the pin plane and the
   mate limits set to the latched-side travel: IK drives only the handle; a
   `loopMode` pin makes the over-center point (4.41°) a
   `kinematic.loop.branch-flip` finding in a sweep run past the limits
7. `07-static-hold-servo-arm.kcad.ts` — servo-driven shoulder joint, beam
   lapped on the bracket side face with the joint origin on that face;
   generous actuator passes, undersized actuator fires
   `assembly.joint.static-hold.exceeded`; the same script feeds the worst
   motion pose into `feaStudy({ loadsFrom })` and reports the bracket safety
   factor with no hand-typed load
8. `08-sweep-tolerance-clearance.kcad.ts` — swept clearance-gap param;
   the interference gate flips pass→fail past the closing threshold
9. `09-four-bar-loop-swept.kcad.ts` — closed-loop four-bar driven by the
   crank only, mated parts sharing a face on the pin plane and the mate
   limits set to the crank travel short of the test block; the sweep reports
   the rocker’s bounded overlap stretch with both ends refined to step/64,
   matching closed-form motion
