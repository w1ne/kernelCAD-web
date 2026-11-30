// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
//
// Off-the-shelf robotics and maker hardware. Each row carries mating datums
// (bores, hole patterns, contact points) and vendor-agnostic sourcing. Rows
// with a vendor SKU point at that listing; commodity rows point at a
// marketplace search because no single vendor owns the designation. All
// dimensions are nominal envelopes: check the vendor drawing before a tight fit.

import { axisConnector, frameConnector, resolveFromSpec, type ElementFamilySpec, type ElementRequest,
  type ElementSourcing, type ResolvedElement } from './types';

const LISTED = 'vendor listing checked 2026-11-30; nominal envelope, verify against vendor drawing';
const COMMODITY = 'generic commodity designation; marketplace search, no single-vendor SKU; nominal envelope';

function listed(vendor: string, buy_url: string, sku: string, moq = 1): ElementSourcing {
  return { vendor, buy_url, sku, mpn: sku, moq, provenance: LISTED };
}

function commodity(vendor: string, buy_url: string, mpn: string, moq = 1): ElementSourcing {
  return { vendor, buy_url, mpn, moq, provenance: COMMODITY };
}

const aliexpress = (terms: string) => `https://www.aliexpress.com/w/wholesale-${terms}.html`;
const amazon = (terms: string) => `https://www.amazon.com/s?k=${terms}`;
const pololu = (item: string) => `https://www.pololu.com/product/${item}`;

/** boreCode: 1 = TT double-D, 2 = single-D, 3 = round. */
function wheel(diameter: number, width: number, boreCode: number, bore: number, boreFlat: number,
  hub: number, rollers: number, sourcing: ElementSourcing) {
  return { dims: { diameterMm: diameter, widthMm: width, boreCode, boreMm: bore, boreFlatMm: boreFlat,
    hubDiameterMm: hub, rollerCount: rollers }, sourcing };
}

export const ROBOT_WHEELS: ElementFamilySpec = {
  family: 'robot-wheel', category: 'robotics', standard: 'hobby robot wheel envelope',
  sizes: {
    'TT-65x24': wheel(65, 24, 1, 5.4, 3.7, 12, 0,
      commodity('AliExpress', aliexpress('tt-motor-wheel-65mm'), 'TT gear motor wheel 65 mm', 4)),
    'N20-34x7': wheel(34, 7, 2, 3, 2.5, 8, 0,
      commodity('AliExpress', aliexpress('n20-motor-wheel-34mm'), 'N20 D-shaft wheel 34x7 mm', 2)),
    'N20-43x19': wheel(43, 19, 2, 3, 2.5, 10, 0,
      commodity('AliExpress', aliexpress('n20-motor-wheel-43mm'), 'N20 D-shaft wheel 43x19 mm', 2)),
    'omni-60mm': wheel(60, 22, 3, 6, 0, 14, 8,
      commodity('RobotShop', 'https://www.robotshop.com/search?q=60mm+omni+wheel', '60 mm omni wheel')),
  },
};

function caster(ball: number, height: number, flangeLength: number, flangeWidth: number,
  flangeThickness: number, housing: number, spacing: number, hole: number, sourcing: ElementSourcing) {
  return { dims: { ballDiameterMm: ball, heightMm: height, flangeLengthMm: flangeLength,
    flangeWidthMm: flangeWidth, flangeThicknessMm: flangeThickness, housingDiameterMm: housing,
    mountSpacingMm: spacing, mountHoleMm: hole }, sourcing };
}

export const BALL_CASTERS: ElementFamilySpec = {
  family: 'ball-caster', category: 'robotics', standard: 'ball caster envelope',
  sizes: {
    'metal-15mm': caster(15, 22, 38, 24, 3, 24, 30, 4.2,
      commodity('AliExpress', aliexpress('metal-ball-caster-15mm'), 'metal ball caster 15 mm ball', 2)),
    'metal-20mm': caster(20, 30, 48, 30, 3, 30, 38, 4.5,
      commodity('Amazon', amazon('metal+ball+caster+20mm'), 'metal ball caster 20 mm ball', 2)),
    'pololu-3-8': caster(9.525, 10, 22, 13, 2.5, 13, 15.2, 2.3,
      listed('Pololu', pololu('951'), '951')),
    'pololu-1-2': caster(12.7, 12.7, 30, 17, 3, 17, 22, 2.3,
      listed('Pololu', pololu('953'), '953')),
  },
};

function standoff(thread: number, acrossFlats: number, stud: number, sourcing: ElementSourcing) {
  return { dims: { threadMm: thread, acrossFlatsMm: acrossFlats, studLengthMm: stud }, sourcing };
}

export const HEX_STANDOFFS: ElementFamilySpec = {
  family: 'hex-standoff', category: 'fastener', standard: 'metric hex standoff envelope',
  lengthMm: { min: 3, max: 100, default: 10, exemplars: [5, 10, 15, 20, 25, 30] },
  sizes: {
    'M2-FF': standoff(2, 3.5, 0, commodity('Amazon', amazon('m2+hex+standoff+female'), 'M2 F-F hex standoff', 10)),
    'M2-MF': standoff(2, 3.5, 4, commodity('Amazon', amazon('m2+hex+standoff+male+female'), 'M2 M-F hex standoff', 10)),
    'M2.5-FF': standoff(2.5, 5, 0,
      commodity('AliExpress', aliexpress('m2.5-hex-standoff-female'), 'M2.5 F-F hex standoff', 10)),
    'M2.5-MF': standoff(2.5, 5, 6,
      commodity('AliExpress', aliexpress('m2.5-hex-standoff-male-female'), 'M2.5 M-F hex standoff', 10)),
    'M3-FF': standoff(3, 5.5, 0, commodity('McMaster-Carr', 'https://www.mcmaster.com/standoffs/', 'M3 F-F hex standoff', 1)),
    'M3-MF': standoff(3, 5.5, 6, commodity('McMaster-Carr', 'https://www.mcmaster.com/standoffs/', 'M3 M-F hex standoff', 1)),
  },
};

interface BracketShape {
  width: number; height: number; depth: number; thickness: number; axisHeight: number;
  holePitch: number; rowPitch: number; hole: number; bore: number;
  windowWidth: number; windowHeight: number; basePitch: number; baseHole: number;
}

function bracket(b: BracketShape, sourcing: ElementSourcing) {
  return { dims: { widthMm: b.width, plateHeightMm: b.height, baseDepthMm: b.depth, thicknessMm: b.thickness,
    axisHeightMm: b.axisHeight, motorHolePitchMm: b.holePitch, motorHoleRowPitchMm: b.rowPitch,
    motorHoleMm: b.hole, motorBoreMm: b.bore, windowWidthMm: b.windowWidth, windowHeightMm: b.windowHeight,
    baseHolePitchMm: b.basePitch, baseHoleMm: b.baseHole }, sourcing };
}

export const MOTOR_BRACKETS: ElementFamilySpec = {
  family: 'motor-bracket', category: 'robotics', standard: 'motor L-bracket envelope',
  sizes: {
    TT: bracket({ width: 30, height: 28, depth: 20, thickness: 2, axisHeight: 14, holePitch: 17.5, rowPitch: 0,
      hole: 3.2, bore: 7, windowWidth: 0, windowHeight: 0, basePitch: 20, baseHole: 3.4 },
    commodity('AliExpress', aliexpress('tt-motor-bracket'), 'TT gear motor bracket', 2)),
    N20: bracket({ width: 16, height: 16, depth: 14, thickness: 1.5, axisHeight: 7, holePitch: 9, rowPitch: 0,
      hole: 1.8, bore: 4, windowWidth: 0, windowHeight: 0, basePitch: 10, baseHole: 2.2 },
    commodity('AliExpress', aliexpress('n20-motor-bracket'), 'N20 gear motor L-bracket', 2)),
    NEMA17: bracket({ width: 43, height: 48, depth: 40, thickness: 3, axisHeight: 25, holePitch: 31, rowPitch: 31,
      hole: 3.4, bore: 22.5, windowWidth: 0, windowHeight: 0, basePitch: 25, baseHole: 4.4 },
    listed('Pololu', pololu('2266'), '2266')),
    SG90: bracket({ width: 36, height: 22, depth: 16, thickness: 2, axisHeight: 12, holePitch: 27.8, rowPitch: 0,
      hole: 2.2, bore: 0, windowWidth: 23.2, windowHeight: 12.8, basePitch: 26, baseHole: 3.4 },
    commodity('AliExpress', aliexpress('sg90-servo-bracket'), 'SG90 micro servo bracket', 2)),
    MG996R: bracket({ width: 60, height: 34, depth: 24, thickness: 2.5, axisHeight: 18, holePitch: 49.5, rowPitch: 10,
      hole: 4.2, bore: 0, windowWidth: 41, windowHeight: 20.5, basePitch: 40, baseHole: 4.4 },
    commodity('Amazon', amazon('mg996r+servo+bracket'), 'MG996R standard servo bracket', 2)),
  },
};

function holder(length: number, width: number, height: number, cellDiameter: number, cellLength: number,
  cells: number, spacing: number, hole: number, sourcing: ElementSourcing) {
  return { dims: { lengthMm: length, widthMm: width, heightMm: height, cellDiameterMm: cellDiameter,
    cellLengthMm: cellLength, cellCount: cells, floorMm: 1.5, mountSpacingMm: spacing, mountHoleMm: hole },
  sourcing };
}

export const BATTERY_HOLDERS: ElementFamilySpec = {
  family: 'battery-holder', category: 'robotics', standard: 'cylindrical cell holder envelope',
  sizes: {
    '18650-1S': holder(77, 22, 16, 18.6, 65, 1, 30, 3.2,
      commodity('AliExpress', aliexpress('18650-battery-holder-1-slot'), '18650 1-cell holder with leads', 2)),
    '18650-2S': holder(77, 41, 16, 18.6, 65, 2, 30, 3.2,
      commodity('AliExpress', aliexpress('18650-battery-holder-2-slot'), '18650 2-cell series holder', 2)),
    'AA-4S': holder(64, 62, 15, 14.5, 50.5, 4, 30, 3.2,
      listed('DigiKey', 'https://www.digikey.com/en/products/detail/keystone-electronics/2478/303823', '2478')),
  },
};

function hub(flange: number, flangeThickness: number, hubDiameter: number, hubLength: number, bore: number,
  boreFlat: number, boltCircle: number, boltHole: number, setScrew: number, sourcing: ElementSourcing) {
  return { dims: { flangeDiameterMm: flange, flangeThicknessMm: flangeThickness, hubDiameterMm: hubDiameter,
    hubLengthMm: hubLength, boreMm: bore, boreFlatMm: boreFlat, boltCircleMm: boltCircle,
    boltHoleMm: boltHole, setScrewMm: setScrew }, sourcing };
}

export const FLANGED_HUBS: ElementFamilySpec = {
  family: 'flanged-hub', category: 'robotics', standard: 'shaft mounting hub envelope',
  sizes: {
    '3mm': hub(17.5, 5, 0, 0, 3, 0, 12.7, 2.5, 2.5, listed('Pololu', pololu('1996'), '1996')),
    '4mm': hub(19, 5, 0, 0, 4, 0, 12.7, 2.5, 2.5, listed('Pololu', pololu('1997'), '1997')),
    '5mm': hub(19, 5, 0, 0, 5, 0, 12.7, 2.5, 2.5, listed('Pololu', pololu('1998'), '1998')),
    '6mm': hub(22, 5, 0, 0, 6, 0, 15.9, 2.5, 2.5, listed('Pololu', pololu('1999'), '1999')),
    TT: hub(20, 3, 10, 6, 5.4, 3.7, 14, 2.5, 0,
      commodity('AliExpress', aliexpress('tt-motor-coupling-hub'), 'TT gear motor flange coupling', 2)),
  },
};

const wheelConnectors = (_size: string, d: Record<string, number>) => [
  axisConnector('bore-front', [0, 0, 0], [0, 0, -1]),
  axisConnector('bore-rear', [0, 0, d.widthMm], [0, 0, 1]),
  frameConnector('rim-front', [0, 0, 0], [0, 0, -1]),
  frameConnector('rim-rear', [0, 0, d.widthMm], [0, 0, 1]),
  frameConnector('ground-contact', [0, -d.diameterMm / 2, d.widthMm / 2], [0, -1, 0]),
];

const casterConnectors = (_size: string, d: Record<string, number>) => [
  frameConnector('mount-flange', [0, 0, d.heightMm], [0, 0, 1]),
  axisConnector('mount-hole-1', [-d.mountSpacingMm / 2, 0, d.heightMm], [0, 0, 1]),
  axisConnector('mount-hole-2', [d.mountSpacingMm / 2, 0, d.heightMm], [0, 0, 1]),
  axisConnector('ball-bottom', [0, 0, 0], [0, 0, -1]),
  frameConnector('ground-contact', [0, 0, 0], [0, 0, -1]),
];

const standoffConnectors = (_size: string, d: Record<string, number>, length?: number) => {
  const l = length ?? 10;
  const connectors = [
    frameConnector('top-face', [0, 0, l], [0, 0, 1]),
    frameConnector('bottom-face', [0, 0, 0], [0, 0, -1]),
    axisConnector('top-thread', [0, 0, l], [0, 0, 1]),
    axisConnector('bottom-thread', [0, 0, 0], [0, 0, -1]),
  ];
  if (d.studLengthMm > 0) connectors.push(frameConnector('stud-tip', [0, 0, -d.studLengthMm], [0, 0, -1]));
  return connectors;
};

/** First-row motor hole height; with a second row the pattern is centred on the axis. */
export function motorHoleZ(d: Record<string, number>): number {
  return d.axisHeightMm - d.motorHoleRowPitchMm / 2;
}

export function baseHoleY(d: Record<string, number>): number {
  return d.thicknessMm + (d.baseDepthMm - d.thicknessMm) / 2;
}

const bracketConnectors = (_size: string, d: Record<string, number>) => [
  frameConnector('motor-mount-face', [0, 0, d.axisHeightMm], [0, -1, 0]),
  axisConnector('motor-hole-1', [-d.motorHolePitchMm / 2, 0, motorHoleZ(d)], [0, -1, 0]),
  axisConnector('motor-hole-2', [d.motorHolePitchMm / 2, 0, motorHoleZ(d)], [0, -1, 0]),
  frameConnector('base-mount-face', [0, d.baseDepthMm / 2, 0], [0, 0, -1]),
  axisConnector('base-hole-1', [-d.baseHolePitchMm / 2, baseHoleY(d), 0], [0, 0, -1]),
  axisConnector('base-hole-2', [d.baseHolePitchMm / 2, baseHoleY(d), 0], [0, 0, -1]),
];

const holderConnectors = (_size: string, d: Record<string, number>) => [
  frameConnector('base-mount', [0, 0, 0], [0, 0, -1]),
  axisConnector('mount-hole-1', [-d.mountSpacingMm / 2, 0, 0], [0, 0, -1]),
  axisConnector('mount-hole-2', [d.mountSpacingMm / 2, 0, 0], [0, 0, -1]),
  frameConnector('wire-exit', [d.lengthMm / 2, 0, d.heightMm / 2], [1, 0, 0]),
];

/** Bolt holes sit on the 45° diagonals so the radial set screw on +X stays clear of them. */
export function hubBoltHoles(d: Record<string, number>): [number, number][] {
  const r = d.boltCircleMm / 2;
  return [45, 135, 225, 315].map((deg) => {
    const a = (deg * Math.PI) / 180;
    return [Number((r * Math.cos(a)).toFixed(4)), Number((r * Math.sin(a)).toFixed(4))];
  });
}

const hubConnectors = (_size: string, d: Record<string, number>) => [
  frameConnector('flange-face', [0, 0, 0], [0, 0, -1]),
  axisConnector('shaft-bore', [0, 0, 0], [0, 0, 1]),
  ...hubBoltHoles(d).map(([x, y], index) => axisConnector(`mount-hole-${index + 1}`, [x, y, 0], [0, 0, -1])),
];

export const resolveRobotWheel = (request: ElementRequest): ResolvedElement => resolveFromSpec(ROBOT_WHEELS, request, wheelConnectors);
export const resolveBallCaster = (request: ElementRequest): ResolvedElement => resolveFromSpec(BALL_CASTERS, request, casterConnectors);
export const resolveHexStandoff = (request: ElementRequest): ResolvedElement => resolveFromSpec(HEX_STANDOFFS, request, standoffConnectors);
export const resolveMotorBracket = (request: ElementRequest): ResolvedElement => resolveFromSpec(MOTOR_BRACKETS, request, bracketConnectors);
export const resolveBatteryHolder = (request: ElementRequest): ResolvedElement => resolveFromSpec(BATTERY_HOLDERS, request, holderConnectors);
export const resolveFlangedHub = (request: ElementRequest): ResolvedElement => resolveFromSpec(FLANGED_HUBS, request, hubConnectors);
