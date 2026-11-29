// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
// expected: []
//
// Snippet 6 — over-center draw latch as a real closed loop (slider-crank):
// a handle pivots on the housing, a link joins the handle tip to a keeper
// that slides along the housing. Handle 30 mm, link 100 mm, keeper line
// offset 10 mm. The latch is modeled closed (handle at −20°), past its
// over-center point, which is what holds it shut.
//
//   1. checkReachable drives only the handle (the loop's independent joint)
//      to move the keeper to a target; the reached handle angle is checked
//      against the closed-form slider position.
//   2. loopMode pins the handle–link elbow to the latched side. Opening the
//      handle carries the elbow straight and over: checkSweptCollision stops
//      there with kinematic.loop.branch-flip — the over-center point, a
//      design finding. It must sit at asin(e / (r + l)) = 4.41°.

const r = 30;   // handle (crank)
const l = 100;  // link (rod)
const e = 10;   // keeper line offset
const handle0 = -20;
const rad = (d: number) => (d * Math.PI) / 180;
const deg = (v: number) => (v * 180) / Math.PI;
// Closed-form keeper position along its slide for a handle angle (deg).
const keeperX = (t: number) => r * Math.cos(rad(t)) + Math.sqrt(l * l - (r * Math.sin(rad(t)) - e) ** 2);

const arm = assembly('cookbook-over-center-latch');
const Y: [number, number, number] = [0, -1, 0]; // +angle turns +X toward +Z
const pin = (x: number) => ({ type: 'axis' as const, origin: { kind: 'vec3' as const, value: [x, 0, 0] as [number, number, number] }, axis: Y });
const track = (z: number) => ({ type: 'axis' as const, origin: { kind: 'vec3' as const, value: [0, 0, z] as [number, number, number] }, axis: [1, 0, 0] as [number, number, number] });

// Every joint frame lies on the y=0 pin plane. Mated parts occupy opposite
// half-spaces (housing and link at +Y, handle and keeper at −Y), so each
// pair shares a face at its joint and no volume.
const RAIL = 10; // keeper track height above the keeper pin line
// Housing: a post that carries the handle pivot, and a rail above the link
// sweep that gives the keeper a bearing face over its travel.
const housing = arm.part(
  'housing',
  box(16, 6, 27, true).translate(0, 3, 9.5)
    .union(box(158, 6, 6, true).translate(71, 3, e + RAIL)),
);
const handleBar = arm.part('handle', box(r, 6, 6, true).translate(r / 2, -3, 0));
const link = arm.part('link', box(l, 6, 6, true).translate(l / 2, 3, 0));
// The keeper bridges its pin on the link and the housing rail.
const keeper = arm.part('keeper', box(16, 6, 17, true).translate(0, -3, 4.5));

housing.connector('pivot', pin(0));
housing.connector('track', track(e + RAIL));
handleBar.connector('pivot', pin(0));
handleBar.connector('tip', pin(r));
link.connector('base', pin(0));
link.connector('tip', pin(l));
keeper.connector('track', track(RAIL));
keeper.connector('pin', pin(0));

// As-built (latched) pose: handle at −20°, link aimed at the keeper. The
// mate limits are the latched-side travel: every loop joint closes at both
// ends of it. Sweeps may run past the limits (step 2 does).
const handleRange: [number, number] = [-60, -10];
const linkAbs = (t: number) => deg(Math.asin((e - r * Math.sin(rad(t))) / l)); // link angle from +X
const linkAbs0 = linkAbs(handle0);
const B0 = [r * Math.cos(rad(handle0)), r * Math.sin(rad(handle0))]; // handle tip, latched
arm.mate('handle', 'housing.pivot', 'handle.pivot', 'revolute', { pose: handle0, limitsDeg: handleRange });
arm.mate('slide', 'housing.track', 'keeper.track', 'prismatic', { pose: keeperX(handle0), limitsMm: [keeperX(handleRange[0]), keeperX(handleRange[1])] });
arm.mate('link', 'handle.tip', 'link.base', 'revolute', { pose: linkAbs0 - handle0, limitsDeg: [linkAbs(handleRange[1]) - handleRange[1], linkAbs(handleRange[0]) - handleRange[0]] });
arm.mate('latch', 'link.tip', 'keeper.pin', 'revolute', { pose: -linkAbs0, limitsDeg: [-linkAbs(handleRange[0]), -linkAbs(handleRange[1])] });

// 1. Reach: draw the keeper in to where handle = −45° puts it (on the
//    latched side, so the IK does not have to cross over center).
const targetX = keeperX(-45);
const reach = await kinematic.checkReachable(arm, { tipLink: 'keeper', target: { position: [targetX, 0, e] }, preferSolver: 'numeric' });
if (!reach.ok || !reach.pose) throw new Error(`reach: expected ok; codes=${reach.diagnostics.map((d) => d.code).join(',')}`);
const reachedHandle = reach.pose.handle;
if (typeof reachedHandle !== 'number') throw new Error('reach: the IK should drive the handle');
if (Math.abs(keeperX(reachedHandle) - targetX) > 0.5) throw new Error(`reach: handle ${reachedHandle}° puts the keeper at ${keeperX(reachedHandle)}, not ${targetX}`);
const far = await kinematic.checkReachable(arm, { tipLink: 'keeper', target: { position: [200, 0, e] } });
if (far.ok || !far.diagnostics.some((d) => d.code === 'kinematic.unreachable')) throw new Error('far: expected kinematic.unreachable');

// 2. Pin the latched side of the handle–link elbow, then open the handle.
//    Elbow sign: turn from the handle to the link about the handle axis.
const u = B0;
const w = [keeperX(handle0) - B0[0], e - B0[1]];
const latchedSide = u[0] * w[1] - u[1] * w[0] > 0 ? '+' : '-';
arm.loopMode('latch', { joint: 'link', sign: latchedSide });
const STEP = 2;
const open = await kinematic.checkSweptCollision(arm, { joint: 'handle', range: [handle0, 120, STEP] });
const flip = open.diagnostics.find((d) => d.code === 'kinematic.loop.branch-flip');
if (!flip || !flip.poseContext) throw new Error(`expected the over-center branch flip; codes=${open.diagnostics.map((d) => d.code).join(',')}`);
const overCenter = deg(Math.asin(e / (r + l)));
const flipAt = flip.poseContext.handle;
if (!(flipAt > overCenter && flipAt - STEP <= overCenter)) throw new Error(`over-center at handle=${flipAt}°, closed form ${overCenter.toFixed(2)}°`);
if (open.collidingPoses.length !== 0) throw new Error('the latch should not collide before it goes over center');
const walk = open.walks?.find((item) => item.joint === 'handle');
if (!walk?.unknown.some((item) =>
  item.pose.handle === flipAt && item.reason === 'joint closure could not reach the sampled pose',
)) {
  throw new Error(`expected handle=${flipAt}° to be listed as an unknown swept pose`);
}
console.log(`[latch] over-center between handle=${flipAt - STEP}° and ${flipAt}° (closed form ${overCenter.toFixed(2)}°): ${flip.message}`);
console.log(`[latch] unmeasured handle=${flipAt}° is explicitly reported unknown`);

return arm.solvedModel({ handle: handle0 });
