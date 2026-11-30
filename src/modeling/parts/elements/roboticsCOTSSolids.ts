// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors

import { OcctBackend } from '../../../kernel/backends/occt/occtBackend';
import { baseHoleY, hubBoltHoles, motorHoleZ } from './roboticsCOTS';
import type { ResolvedElement } from './types';

type Dims = Record<string, number>;

/** Through bore along +Z: round, single-D (boreCode 2) or double-D (boreCode 1). */
function shaftBore(bore: number, flat: number, code: number, length: number): OcctBackend {
  const round = OcctBackend.cylinder(length + 2, bore / 2).translate(0, 0, -1);
  if (code === 1) return round.intersect(OcctBackend.box(flat, bore + 1, length + 4, true).translate(0, 0, length / 2));
  if (code === 2) {
    return round.intersect(OcctBackend.box(flat, bore + 1, length + 4, true)
      .translate(flat / 2 - bore / 2, 0, length / 2));
  }
  return round;
}

export function robotWheelSolid(part: ResolvedElement): OcctBackend {
  const d = part.dims;
  const width = d.widthMm ?? 24;
  const radius = (d.diameterMm ?? 65) / 2;
  let wheel = OcctBackend.cylinder(width, radius);
  if (width >= 10) wheel = wheel.subtract(wheelSpokeRecess(width, radius, d.hubDiameterMm ?? 12));
  wheel = subtractRollerNotches(wheel, d.rollerCount ?? 0, width, radius);
  return wheel.subtract(wheelShaftBore(d, width));
}

function wheelShaftBore(d: Dims, width: number): OcctBackend {
  return shaftBore(d.boreMm ?? 5.4, d.boreFlatMm ?? 3.7, d.boreCode ?? 3, width);
}

/** Spoke recess on the front face leaves a hub and an outer rim. */
function wheelSpokeRecess(width: number, radius: number, hubDiameter: number): OcctBackend {
  return OcctBackend.cylinder(width * 0.3, radius * 0.7)
    .subtract(OcctBackend.cylinder(width, hubDiameter / 2).translate(0, 0, -1))
    .translate(0, 0, -0.01);
}

function subtractRollerNotches(wheel: OcctBackend, rollers: number, width: number, radius: number): OcctBackend {
  let result = wheel;
  for (let index = 0; index < rollers; index += 1) {
    // Gaps between omni rollers, offset half a pitch so the X/Y extremes stay on a roller.
    const notch = OcctBackend.box(6, 3, width + 2, true).translate(radius, 0, width / 2)
      .rotate([0, 0, 1], (index + 0.5) * 360 / rollers);
    result = result.subtract(notch);
  }
  return result;
}

export function ballCasterSolid(part: ResolvedElement): OcctBackend {
  const d = part.dims;
  const ballRadius = (d.ballDiameterMm ?? 15) / 2;
  const height = d.heightMm ?? 22;
  const flange = d.flangeThicknessMm ?? 3;
  const housingHeight = height - flange - ballRadius;
  let body = casterFlange(d, flange, height)
    .union(OcctBackend.cylinder(housingHeight + 0.01, (d.housingDiameterMm ?? 24) / 2).translate(0, 0, ballRadius));
  body = subtractMountHolePair(body, d.mountSpacingMm ?? 30, d.mountHoleMm ?? 4.2, flange, height - flange - 1);
  return body.union(OcctBackend.sphere(ballRadius).translate(0, 0, ballRadius));
}

/** Top mounting flange whose upper face sits at z = height. */
function casterFlange(d: Dims, flange: number, height: number): OcctBackend {
  return OcctBackend.box(d.flangeLengthMm ?? 38, d.flangeWidthMm ?? 24, flange, true)
    .translate(0, 0, height - flange / 2);
}

/** Two vertical holes at x = +/-spacing/2, each `thickness + 2` tall starting at `z`. */
function subtractMountHolePair(
  body: OcctBackend, spacing: number, diameter: number, thickness: number, z: number,
): OcctBackend {
  let result = body;
  for (const x of [-spacing / 2, spacing / 2]) {
    result = result.subtract(OcctBackend.cylinder(thickness + 2, diameter / 2).translate(x, 0, z));
  }
  return result;
}

function hexagon(acrossFlats: number): [number, number][] {
  const r = acrossFlats / Math.sqrt(3);
  return Array.from({ length: 6 }, (_, index) => {
    const a = ((30 + index * 60) * Math.PI) / 180;
    return [r * Math.cos(a), r * Math.sin(a)];
  });
}

export function hexStandoffSolid(part: ResolvedElement): OcctBackend {
  const d = part.dims;
  const length = part.lengthMm ?? 10;
  const thread = d.threadMm ?? 3;
  const stud = d.studLengthMm ?? 0;
  const tapRadius = thread * 0.4;
  let body = OcctBackend.extrudePolygon(hexagon(d.acrossFlatsMm ?? 5.5), length);
  if (stud > 0) {
    const depth = Math.min(length - 1, thread * 2);
    body = body.subtract(OcctBackend.cylinder(depth + 1, tapRadius).translate(0, 0, length - depth));
    return body.union(OcctBackend.cylinder(stud + 0.01, thread / 2).translate(0, 0, -stud));
  }
  return body.subtract(OcctBackend.cylinder(length + 2, tapRadius).translate(0, 0, -1));
}

/** Cylinder along Y through a plate that spans y = 0..thickness. */
function plateHole(x: number, z: number, diameter: number, thickness: number): OcctBackend {
  return OcctBackend.cylinder(thickness + 2, diameter / 2).rotate([1, 0, 0], -90).translate(x, -1, z);
}

export function motorBracketSolid(part: ResolvedElement): OcctBackend {
  const d = part.dims;
  const t = d.thicknessMm ?? 2;
  let body = bracketPlates(d, t);
  body = subtractPlateCutouts(body, d, t);
  body = subtractMotorHoles(body, d, t);
  return subtractBaseHoles(body, d, t);
}

/** Base plate on z = 0 and upright plate on y = 0, both `t` thick. */
function bracketPlates(d: Dims, t: number): OcctBackend {
  const width = d.widthMm ?? 30;
  const height = d.plateHeightMm ?? 28;
  const depth = d.baseDepthMm ?? 20;
  return OcctBackend.box(width, depth, t, true).translate(0, depth / 2, t / 2)
    .union(OcctBackend.box(width, t, height, true).translate(0, t / 2, height / 2));
}

/** Optional motor shaft bore and gearbox window in the upright plate. */
function subtractPlateCutouts(body: OcctBackend, d: Dims, t: number): OcctBackend {
  const axisZ = d.axisHeightMm ?? 14;
  let result = body;
  if ((d.motorBoreMm ?? 0) > 0) result = result.subtract(plateHole(0, axisZ, d.motorBoreMm, t));
  if ((d.windowWidthMm ?? 0) > 0) {
    result = result.subtract(OcctBackend.box(d.windowWidthMm, t + 2, d.windowHeightMm ?? 10, true)
      .translate(0, t / 2, axisZ));
  }
  return result;
}

function subtractMotorHoles(body: OcctBackend, d: Dims, t: number): OcctBackend {
  const rows = (d.motorHoleRowPitchMm ?? 0) > 0 ? [0, d.motorHoleRowPitchMm] : [0];
  const pitch = (d.motorHolePitchMm ?? 17.5) / 2;
  const diameter = d.motorHoleMm ?? 3;
  let result = body;
  for (const row of rows) {
    for (const x of [-pitch, pitch]) result = result.subtract(plateHole(x, motorHoleZ(d) + row, diameter, t));
  }
  return result;
}

function subtractBaseHoles(body: OcctBackend, d: Dims, t: number): OcctBackend {
  const basePitch = (d.baseHolePitchMm ?? 20) / 2;
  const radius = (d.baseHoleMm ?? 3.4) / 2;
  let result = body;
  for (const x of [-basePitch, basePitch]) {
    result = result.subtract(OcctBackend.cylinder(t + 2, radius).translate(x, baseHoleY(d), -1));
  }
  return result;
}

export function batteryHolderSolid(part: ResolvedElement): OcctBackend {
  const d = part.dims;
  const length = d.lengthMm ?? 77;
  const width = d.widthMm ?? 22;
  const height = d.heightMm ?? 16;
  const floor = d.floorMm ?? 1.5;
  let body = OcctBackend.box(length, width, height, true).translate(0, 0, height / 2);
  body = subtractCellPockets(body, d, floor);
  return subtractMountHolePair(body, d.mountSpacingMm ?? 30, d.mountHoleMm ?? 3.2, floor, -1);
}

/** Side-by-side cylindrical cell pockets along X, resting `floor` above the base. */
function subtractCellPockets(body: OcctBackend, d: Dims, floor: number): OcctBackend {
  const cellRadius = (d.cellDiameterMm ?? 18.6) / 2;
  const cells = d.cellCount ?? 1;
  const pitch = cellRadius * 2 + 0.3;
  const cellLength = (d.cellLengthMm ?? 65) + 1;
  let result = body;
  for (let index = 0; index < cells; index += 1) {
    const y = (index - (cells - 1) / 2) * pitch;
    result = result.subtract(OcctBackend.cylinder(cellLength, cellRadius).rotate([0, 1, 0], 90)
      .translate(-cellLength / 2, y, floor + cellRadius));
  }
  return result;
}

export function flangedHubSolid(part: ResolvedElement): OcctBackend {
  const d = part.dims;
  const flange = d.flangeThicknessMm ?? 5;
  const hubLength = d.hubLengthMm ?? 0;
  let body = subtractHubBoltHoles(hubBody(d, flange, hubLength), d, flange);
  const boreFlat = d.boreFlatMm ?? 0;
  body = body.subtract(shaftBore(d.boreMm ?? 5, boreFlat, boreFlat > 0 ? 1 : 3, flange + hubLength));
  return subtractHubSetScrew(body, d, flange, hubLength);
}

/** Flange disc on z = 0 plus the optional hub boss above it. */
function hubBody(d: Dims, flange: number, hubLength: number): OcctBackend {
  const disc = OcctBackend.cylinder(flange, (d.flangeDiameterMm ?? 19) / 2);
  if (hubLength > 0) {
    return disc.union(OcctBackend.cylinder(hubLength + 0.01, (d.hubDiameterMm ?? 10) / 2).translate(0, 0, flange - 0.01));
  }
  return disc;
}

function subtractHubBoltHoles(body: OcctBackend, d: Dims, flange: number): OcctBackend {
  const radius = (d.boltHoleMm ?? 2.5) / 2;
  let result = body;
  for (const [x, y] of hubBoltHoles(d)) {
    result = result.subtract(OcctBackend.cylinder(flange + 2, radius).translate(x, y, -1));
  }
  return result;
}

/** Radial set screw through the hub boss, or through the flange when there is no boss. */
function subtractHubSetScrew(body: OcctBackend, d: Dims, flange: number, hubLength: number): OcctBackend {
  if (!((d.setScrewMm ?? 0) > 0)) return body;
  const hasHub = hubLength > 0;
  const outer = hasHub ? (d.hubDiameterMm ?? 10) / 2 : (d.flangeDiameterMm ?? 19) / 2;
  const z = hasHub ? flange + hubLength / 2 : flange / 2;
  return body.subtract(OcctBackend.cylinder(outer + 1, d.setScrewMm / 2).rotate([0, 1, 0], 90).translate(0, 0, z));
}
