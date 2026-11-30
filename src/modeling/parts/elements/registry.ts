// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors

import { invalidArgs } from '../../../shared/intent/invalidArgs';
import { aluminumExtrusionSolid, extrusionBracketSolid, extrusionTNutSolid } from './extrusionSolids';
import { ALUMINUM_EXTRUSIONS, EXTRUSION_BRACKETS, EXTRUSION_T_NUTS,
  resolveAluminumExtrusion, resolveExtrusionBracket, resolveExtrusionTNut } from './extrusions';
import { linearBearingSolid, leadscrewSolid } from './linearMotionSolids';
import { LEADSCREWS, LINEAR_BEARINGS, resolveLeadscrew, resolveLinearBearing } from './linearMotion';
import { linearCarriageSolid, linearRailSolid } from './linearRailSolids';
import { LINEAR_CARRIAGES, LINEAR_RAILS, resolveLinearCarriage, resolveLinearRail } from './linearRails';
import { BALL_CASTERS, BATTERY_HOLDERS, FLANGED_HUBS, HEX_STANDOFFS, MOTOR_BRACKETS, ROBOT_WHEELS,
  resolveBallCaster, resolveBatteryHolder, resolveFlangedHub, resolveHexStandoff, resolveMotorBracket,
  resolveRobotWheel } from './roboticsCOTS';
import { ballCasterSolid, batteryHolderSolid, flangedHubSolid, hexStandoffSolid, motorBracketSolid,
  robotWheelSolid } from './roboticsCOTSSolids';
import { leadscrewNutSolid, shaftCollarSolid, shaftCouplerSolid, shaftSupportSolid } from './shaftHardwareSolids';
import { LEADSCREW_NUTS, SHAFT_COLLARS, SHAFT_COUPLERS, SHAFT_SUPPORTS,
  resolveLeadscrewNut, resolveShaftCollar, resolveShaftCoupler, resolveShaftSupport } from './shaftHardware';
import { resolveTimingPulley, TIMING_PULLEYS, timingPulleySolid } from './timingPulleys';
import type { ElementFamilySpec, ElementRequest, ResolvedElement } from './types';

const SPECS: readonly ElementFamilySpec[] = [LINEAR_RAILS, LINEAR_CARRIAGES, ALUMINUM_EXTRUSIONS,
  EXTRUSION_BRACKETS, EXTRUSION_T_NUTS, LINEAR_BEARINGS, SHAFT_SUPPORTS, LEADSCREWS,
  LEADSCREW_NUTS, SHAFT_COLLARS, SHAFT_COUPLERS, TIMING_PULLEYS, ROBOT_WHEELS, BALL_CASTERS,
  HEX_STANDOFFS, MOTOR_BRACKETS, BATTERY_HOLDERS, FLANGED_HUBS];

/** Robotics and maker COTS families, in registry order. */
export const ROBOTICS_COTS_FAMILIES = ['robot-wheel', 'ball-caster', 'hex-standoff', 'motor-bracket',
  'battery-holder', 'flanged-hub'] as const;

export { BALL_CASTERS, BATTERY_HOLDERS, FLANGED_HUBS, HEX_STANDOFFS, MOTOR_BRACKETS, ROBOT_WHEELS };

type Resolver = (request: ElementRequest) => ResolvedElement;
type SolidBuilder = (part: ResolvedElement) => import('../../../kernel/backends/occt/occtBackend').OcctBackend;

const RESOLVERS: Record<string, Resolver> = {
  'linear-rail': resolveLinearRail, 'linear-carriage': resolveLinearCarriage,
  'aluminum-extrusion': resolveAluminumExtrusion, 'extrusion-bracket': resolveExtrusionBracket,
  'extrusion-t-nut': resolveExtrusionTNut, 'linear-bearing': resolveLinearBearing,
  'shaft-support': resolveShaftSupport, leadscrew: resolveLeadscrew,
  'leadscrew-nut': resolveLeadscrewNut, 'shaft-collar': resolveShaftCollar,
  'shaft-coupler': resolveShaftCoupler, 'timing-pulley': resolveTimingPulley,
  'robot-wheel': resolveRobotWheel, 'ball-caster': resolveBallCaster, 'hex-standoff': resolveHexStandoff,
  'motor-bracket': resolveMotorBracket, 'battery-holder': resolveBatteryHolder, 'flanged-hub': resolveFlangedHub,
};

const SOLIDS: Record<string, SolidBuilder> = {
  'linear-rail': linearRailSolid, 'linear-carriage': linearCarriageSolid,
  'aluminum-extrusion': aluminumExtrusionSolid, 'extrusion-bracket': extrusionBracketSolid,
  'extrusion-t-nut': extrusionTNutSolid, 'linear-bearing': linearBearingSolid,
  'shaft-support': shaftSupportSolid, leadscrew: leadscrewSolid,
  'leadscrew-nut': leadscrewNutSolid, 'shaft-collar': shaftCollarSolid,
  'shaft-coupler': shaftCouplerSolid, 'timing-pulley': timingPulleySolid,
  'robot-wheel': robotWheelSolid, 'ball-caster': ballCasterSolid, 'hex-standoff': hexStandoffSolid,
  'motor-bracket': motorBracketSolid, 'battery-holder': batteryHolderSolid, 'flanged-hub': flangedHubSolid,
};

export type ElementCatalogSeedEntry = ElementRequest;

export function isElementFamily(family: string): boolean {
  return Object.hasOwn(RESOLVERS, family);
}

export function resolveElement(request: ElementRequest): ResolvedElement {
  const resolver = RESOLVERS[request.family];
  if (resolver !== undefined) return resolver(request);
  invalidArgs({ api: 'lib.part({ family, size, lengthMm })', path: 'family', got: request.family,
    requires: `one of: ${Object.keys(RESOLVERS).join(', ')}`,
    example: "lib.part({ family: 'linear-rail', size: 'MGN12', lengthMm: 300 })" });
}

export function elementSolid(part: ResolvedElement) {
  const builder = SOLIDS[part.family];
  if (builder === undefined) {
    invalidArgs({ api: 'elementSolid(resolved)', path: 'family', got: part.family,
      requires: 'a resolved element family', example: "lib.part({ family: 'linear-rail', size: 'MGN12' })" });
  }
  return builder(part);
}

export function listElementCatalogSeedEntries(): ElementCatalogSeedEntry[] {
  return [
    ...seedSizes('linear-rail', LINEAR_RAILS, 300), ...seedSizes('linear-carriage', LINEAR_CARRIAGES),
    ...seedSizes('aluminum-extrusion', ALUMINUM_EXTRUSIONS, 400),
    ...seedSizes('extrusion-bracket', EXTRUSION_BRACKETS), ...seedSizes('extrusion-t-nut', EXTRUSION_T_NUTS),
    ...seedSizes('linear-bearing', LINEAR_BEARINGS), ...seedSizes('shaft-support', SHAFT_SUPPORTS),
    ...seedSizes('leadscrew', LEADSCREWS, 300), ...seedSizes('leadscrew-nut', LEADSCREW_NUTS),
    ...seedSizes('shaft-collar', SHAFT_COLLARS), ...seedSizes('shaft-coupler', SHAFT_COUPLERS),
    ...seedSizes('timing-pulley', TIMING_PULLEYS), ...seedSizes('robot-wheel', ROBOT_WHEELS),
    ...seedSizes('ball-caster', BALL_CASTERS), ...seedSizes('hex-standoff', HEX_STANDOFFS, 10),
    ...seedSizes('motor-bracket', MOTOR_BRACKETS), ...seedSizes('battery-holder', BATTERY_HOLDERS),
    ...seedSizes('flanged-hub', FLANGED_HUBS),
  ];
}

function seedSizes(family: string, spec: ElementFamilySpec, lengthMm?: number): ElementCatalogSeedEntry[] {
  return Object.keys(spec.sizes).map((size) => ({ family, size, ...(lengthMm === undefined ? {} : { lengthMm }) }));
}

export function elementFamilySpecs(): readonly ElementFamilySpec[] {
  return SPECS;
}
