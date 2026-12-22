// SPDX-License-Identifier: CC0-1.0
// Cyclone separator with a tangential side duct, axial outlet tube and tapered dust discharge.
meta({
  name: 'cyclone-separator',
  license: 'CC0-1.0',
  title: 'Cyclone separator',
  description: 'Cyclone separator with an open rectangular tangential inlet, a central outlet tube that extends into the chamber, and an open tapered dust discharge. Controls: overall scale, steel, safety paint.',
  tags: ['industrial plant', 'factory', 'process equipment', 'low poly', 'CC0'],
  kit: 'industrial-plant',
  category: 'prop',
  origin: 'base',
  compat: ['industrial-plant', 'factory', 'manufacturing', 'industrial-scene'],
  triangleBudget: 1400
});

const scale = param('scale', 1, { label: 'Overall scale', min: 0.65, max: 1.35, step: 0.05 });
const steel = param('steel', '#707e83', { label: 'Structural steel' });
const safetyPaint = param('safetyPaint', '#e0a648', { label: 'Safety paint' });
presets({
  weathered: { steel: '#575851', safetyPaint: '#9e722f' },
  highVisibility: { safetyPaint: '#f5c640' },
});
const barrelRadius = 250;
const barrelBase = 352.6;
const roofBase = 705.2;
const roofThickness = 20;
const dustOutletBase = 82;
const outletRadius = 60;

const vesselBlank = path().moveTo(0, dustOutletBase)
  .lineTo(85, dustOutletBase).lineTo(barrelRadius, barrelBase)
  .lineTo(barrelRadius, roofBase).lineTo(0, roofBase).close().revolve();
const vesselCavity = path().moveTo(0, dustOutletBase - 2)
  .lineTo(72, dustOutletBase - 2).lineTo(238, barrelBase)
  .lineTo(238, roofBase + 2).lineTo(0, roofBase + 2).close().revolve();

// The duct runs parallel to X along the near side of the barrel. Cutting the
// duct and vessel after fusing the blanks leaves an open junction at the wall.
const inletBlank = box(395, 118, 138, true).translate(-197.5, -190, 609);
const inletPassage = box(399, 90, 110, true).translate(-197.5, -190, 609);
const shell = vesselBlank.union(inletBlank).subtract(vesselCavity).subtract(inletPassage);
const lid = cylinder(roofThickness, barrelRadius, 16)
  .hole('top', { u: 0, v: 0, diameter: outletRadius * 2, depth: 'through' }).translate(0, 0, roofBase);
const flange = cylinder(roofThickness, 270, 16)
  .hole('top', { u: 0, v: 0, diameter: barrelRadius * 2, depth: 'through' }).translate(0, 0, roofBase);
const outletBase = 532;
const outletHeight = 1066 - outletBase;
const outlet = cylinder(outletHeight, outletRadius, 12)
  .hole('top', { u: 0, v: 0, diameter: 96, depth: 'through' }).translate(0, 0, outletBase);

const p = assembly('cyclone-separator');
p.part('vessel-and-inlet', shell.scale(scale).color(steel));
p.part('roof', lid.scale(scale).color(steel));
p.part('roof-flange', flange.scale(scale).color(safetyPaint));
p.part('outlet-stack', outlet.scale(scale).color(steel));

// Cope the leg tops to the barrel wall.
const legHeight = 405;
for (const angle of [0, 120, 240]) {
  const barrelSeat = cylinder(60, barrelRadius, 16).translate(0, 0, 348);
  const leg = box(28, 28, legHeight, true).translate(262, 0, legHeight / 2)
    .rotateZ(angle).subtract(barrelSeat);
  p.part(`leg-${angle}`, leg.scale(scale).color(steel));
}

return p.model();
