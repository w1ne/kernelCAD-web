// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
// Radial clearance is reported only between a round body and the hole it
// sits in, not between every coaxial hole / round pair.
import { describe, expect, it } from 'vitest';
import { measureRelationships, type CoaxialRelationship, type PartCylinder, type PartGeometry } from '../../../src/agent/reconstruct/assemblyRelations';

const cyl = (radius: number, concave: boolean, tMin: number, tMax: number): PartCylinder => ({ axis: [0, 0, 1], origin: [0, 0, 0], radius, tMin, tMax, concave });
const part = (name: string, cylinders: PartCylinder[], r: number, z0: number, z1: number): PartGeometry => ({
  name,
  cylinders,
  planes: [],
  bbox: { min: [-r, -r, z0], max: [r, r, z1] },
});

// Shaft Ø6 in a bushing (Ø6.2 bore, Ø10 outside) in a housing (Ø10.2 bore, Ø30 outside); the housing is the longest bore.
const SHAFT = part('shaft', [cyl(3, false, -20, 20)], 3, -20, 20);
const BUSHING = part('bushing', [cyl(3.1, true, -5, 5), cyl(5, false, -5, 5)], 5, -5, 5);
const HOUSING = part('housing', [cyl(5.1, true, -15, 15), cyl(15, false, -15, 15)], 15, -15, 15);

function coaxial(rels: ReturnType<typeof measureRelationships>): CoaxialRelationship[] {
  return rels.filter((r): r is CoaxialRelationship => r.kind === 'coaxial');
}

const clearanceOf = (rels: CoaxialRelationship[], a: string, b: string) => rels.filter((r) => r.a === a && r.b === b && r.radialClearanceMm !== undefined).map((r) => r.radialClearanceMm);

describe('measureRelationships radial clearance', () => {
  it('pairs a nested shaft / bushing / housing stack with the bore each body sits in', () => {
    const rels = coaxial(measureRelationships([SHAFT, BUSHING, HOUSING]));
    expect(clearanceOf(rels, 'shaft', 'bushing')).toEqual([0.1]);
    expect(clearanceOf(rels, 'bushing', 'housing')).toEqual([0.1]);
    // The shaft does not sit in the housing bore, and the bushing bore does not hold the housing.
    expect(clearanceOf(rels, 'shaft', 'housing')).toEqual([]);
    expect(rels.some((r) => (r.radialClearanceMm ?? 0) < -1)).toBe(false);
    // The coaxial readings themselves stay reported.
    expect(rels.filter((r) => r.a === 'shaft' && r.b === 'housing').length).toBeGreaterThan(0);
  });

  it('keeps an interference fit of the hole a pin sits in', () => {
    const plate = part('plate', [cyl(4, true, 0, 20)], 30, 0, 20);
    const pin = part('pin', [cyl(4.2, false, -5, 25)], 4.2, -5, 25);
    expect(clearanceOf(coaxial(measureRelationships([plate, pin])), 'plate', 'pin')).toEqual([-0.2]);
  });

  it('keeps the clearance in every part when a pin passes through equal bores of two parts', () => {
    const clevis = part('clevis', [cyl(3.1, true, -20, 20)], 15, -20, 20);
    const link = part('link', [cyl(3.1, true, -5, 5)], 8, -5, 5);
    const pin = part('pin', [cyl(3, false, -25, 25)], 3, -25, 25);
    const rels = coaxial(measureRelationships([clevis, link, pin]));
    expect(clearanceOf(rels, 'clevis', 'pin')).toEqual([0.1]);
    expect(clearanceOf(rels, 'link', 'pin')).toEqual([0.1]);
  });
});
