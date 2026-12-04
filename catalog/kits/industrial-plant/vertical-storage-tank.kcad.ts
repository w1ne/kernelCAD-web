// SPDX-License-Identifier: CC0-1.0
// Vertical atmospheric storage tank on four legs: a banded shell with a top curb angle, a cone roof
// with a breather vent, a side process nozzle, a bolted shell manway, and a caged access ladder
// bracketed to the shell that climbs from grade to a guarded roof-edge landing.
meta({
  name: 'vertical-storage-tank',
  license: 'CC0-1.0',
  title: 'Vertical storage tank',
  description: 'Vertical liquid storage tank on four legs with a cone roof and breather vent, side nozzle, shell manway, and a caged access ladder bracketed to the shell up to a guarded roof landing. Controls: overall scale, steel, safety paint.',
  tags: ['industrial plant', 'factory', 'process equipment', 'low poly', 'CC0'],
  kit: 'industrial-plant',
  category: 'prop',
  origin: 'base',
  compat: ['industrial-plant', 'factory', 'manufacturing', 'industrial-scene'],
  triangleBudget: 1800
});

const scale = param('scale', 1, { label: 'Overall scale', min: 0.65, max: 1.35, step: 0.05 });
const steel = param('steel', '#74828a', { label: 'Structural steel' });
const safetyPaint = param('safetyPaint', '#e6ad4e', { label: 'Safety paint' });
presets({
  weathered: { steel: '#575851', safetyPaint: '#9e722f' },
  highVisibility: { safetyPaint: '#f5c640' },
});
const unite = (shapes) => shapes.reduce((all, shape) => all.union(shape));

const p = assembly('vertical-storage-tank');
p.part('shell', cylinder(865, 300, 10).translate(0, 0, 55).scale(scale).color(steel));
p.part('roof-lip', cylinder(20, 312, 10).translate(0, 0, 900).scale(scale).color(safetyPaint));
// Low cone roof from the shell rim up to a central breather vent with a weather hood.
p.part('roof', path().moveTo(0, 915).lineTo(306, 915).lineTo(306, 926).lineTo(0, 996).close().revolve()
  .scale(scale).color(steel));
p.part('roof-vent', cylinder(56, 28).translate(0, 0, 980).scale(scale).color(steel));
p.part('vent-hood', cylinder(14, 46).translate(0, 0, 1032).scale(scale).color(safetyPaint));
p.part('stiffener-0', cylinder(14, 312, 10).translate(0, 0, 343.3).scale(scale).color(safetyPaint));
p.part('stiffener-1', cylinder(14, 312, 10).translate(0, 0, 631.7).scale(scale).color(safetyPaint));

// Four legs run from the feet up into the shell bottom.
[[216, 0], [0, 216], [-216, 0], [0, -216]].forEach(([x, y], i) => {
  p.part(`support-leg-${i}`, box(28, 28, 55, true).translate(x, y, 37.5).scale(scale).color(safetyPaint));
  p.part(`foot-${i}`, box(70, 56, 16, true).translate(x, y, 8).scale(scale).color(steel));
});

// Process nozzle on +X and a bolted manway low on the +Y side.
p.part('side-nozzle', cylinder(210, 42, 10).rotate([0, 1, 0], 90).translate(171, 0, 515.2).scale(scale).color(safetyPaint));
p.part('side-flange', cylinder(20, 72, 10).rotate([0, 1, 0], 90).translate(380, 0, 515.2).scale(scale).color(steel));
p.part('manway-neck', cylinder(80, 55).rotate([1, 0, 0], -90).translate(0, 250, 210).scale(scale).color(steel));
p.part('manway-cover', cylinder(14, 72).rotate([1, 0, 0], -90).translate(0, 328, 210).scale(scale).color(steel));

// Ladder on -Y from grade past the roof edge, held off the shell by three U-brackets.
const ladderY = -360;
const ladder = unite([
  ...[-45, 45].map((x) => box(8, 10, 1010, true).translate(x, ladderY, 505)),
  ...Array.from({ length: 9 }, (_, i) => box(98, 8, 8, true).translate(0, ladderY, 100 + i * 100)),
]);
p.part('ladder', ladder.scale(scale).color(safetyPaint));
[250, 550, 850].forEach((z, i) => {
  p.part(`ladder-bracket-${i}`, unite([
    ...[-45, 45].map((x) => box(10, 84, 10, true).translate(x, -320, z)),
    box(100, 10, 10, true).translate(0, -300, z),
  ])
    .scale(scale).color(steel));
});
// Safety cage up to just below the landing: half hoops set out behind the rungs, joined to the rails by
// flared side bars, and tied by three vertical straps.
const hoop = (z) => unite([
  cylinder(8, 70).subtract(cylinder(12, 62).translate(0, 0, -2)).subtract(box(160, 80, 12, true).translate(0, 40, 4))
    .translate(0, -25, 0),
  ...[-1, 1].flatMap((side) => [
    box(8, 26, 8, true).translate(66 * side, -12, 4),
    box(29, 8, 8, true).translate(55.5 * side, -1, 4),
  ]),
]).translate(0, ladderY, z);
const cage = unite([
  ...[430, 580, 730, 880].map(hoop),
  ...[-45, 0, 45].map((deg) => box(8, 8, 464, true)
    .translate(66 * Math.sin((deg * Math.PI) / 180), ladderY - 25 - 66 * Math.cos((deg * Math.PI) / 180), 656)),
]);
p.part('ladder-cage', cage.scale(scale).color(safetyPaint));
// Grating landing on the roof edge against the ladder rails, carried by two knee plates off the shell
// and curb; the rails rise past it as handholds.
p.part('top-landing', unite([
  box(120, 78, 10, true).translate(0, -319, 931),
  ...[-50, 50].map((x) => box(10, 70, 34, true).translate(x, -315, 913)),
]).scale(scale).color(steel));
[-56, 56].forEach((x, i) => {
  p.part(`landing-guard-${i}`, unite([
    ...[-346, -286].map((y) => box(6, 6, 90, true).translate(x, y, 976)),
    box(6, 66, 6, true).translate(x, -316, 1018),
  ]).scale(scale).color(safetyPaint));
});

return p.model();
