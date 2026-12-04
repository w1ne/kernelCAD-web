// SPDX-License-Identifier: CC0-1.0
// Self-supported elevated flare stack: a riser on a concrete plinth, braced at the base, fed by a side
// flare header, with a heat-darkened flare tip, three pilot lines up the riser to pilot nozzles at the
// tip, and a guarded service platform reached by a ladder bracketed to the stack.
meta({
  name: 'flare-stack',
  license: 'CC0-1.0',
  title: 'Flare stack',
  description: 'Braced elevated flare stack with a flare tip, three pilot burners, side flare header inlet and a guarded service platform reached by a stack-mounted ladder. Controls: overall scale, steel, safety paint, concrete, flare tip.',
  tags: ['industrial plant', 'factory', 'process equipment', 'low poly', 'CC0'],
  kit: 'industrial-plant',
  category: 'structure',
  origin: 'base',
  compat: ['industrial-plant', 'factory', 'manufacturing', 'industrial-scene'],
  triangleBudget: 2400
});

const scale = param('scale', 1, { label: 'Overall scale', min: 0.65, max: 1.35, step: 0.05 });
const steel = param('steel', '#697982', { label: 'Structural steel' });
const safetyPaint = param('safetyPaint', '#e7ac45', { label: 'Safety paint' });
const concrete = param('concrete', '#a8a59c', { label: 'Concrete plinth' });
const flareTip = param('flareTip', '#463a33', { label: 'Heat-darkened flare tip' });
presets({
  weathered: { steel: '#575851', safetyPaint: '#9e722f', concrete: '#8a857a', flareTip: '#2c2420' },
  highVisibility: { safetyPaint: '#f5c640' },
});

// Round bar from one point to another: tilt a +Z cylinder, then turn it to face the end point.
const strut = (from, to, r) => {
  const [dx, dy, dz] = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
  const length = Math.hypot(dx, dy, dz);
  return cylinder(length, r)
    .rotate([0, 1, 0], (Math.acos(dz / length) * 180) / Math.PI)
    .rotate([0, 0, 1], (Math.atan2(dy, dx) * 180) / Math.PI)
    .translate(from[0], from[1], from[2]);
};
const polar = (radius, deg, z) => [radius * Math.cos((deg * Math.PI) / 180), radius * Math.sin((deg * Math.PI) / 180), z];
const unite = (shapes) => shapes.reduce((all, shape) => all.union(shape));

const p = assembly('flare-stack');
p.part('foundation', cylinder(50, 190).scale(scale).color(concrete));
p.part('base-plate', cylinder(14, 115).translate(0, 0, 48).scale(scale).color(steel));
p.part('stack', cylinder(1150, 70).translate(0, 0, 60).scale(scale).color(steel));

// Flare header enters the riser low on the -X side and sits on a pipe stand on the plinth.
p.part('inlet-header', cylinder(250, 38).rotate([0, 1, 0], -90).translate(0, 0, 170).scale(scale).color(steel));
p.part('inlet-flange', cylinder(14, 56).rotate([0, 1, 0], -90).translate(-246, 0, 170).scale(scale).color(steel));
p.part('inlet-stand', box(30, 30, 92, true).translate(-165, 0, 94).scale(scale).color(steel));

// Four base braces from the plinth edge into the riser, clear of the header and the ladder.
[45, 135, 225, 315].forEach((deg, i) => {
  p.part(`brace-${i}`, strut(polar(172, deg, 44), polar(54, deg, 470), 9).scale(scale).color(safetyPaint));
});

// Flare tip: a reducer up to the wider heat-darkened tip barrel with a wind-shield band.
p.part('tip-reducer', cylinder(30, 80).translate(0, 0, 1205).scale(scale).color(flareTip));
p.part('tip', cylinder(110, 88).translate(0, 0, 1230).scale(scale).color(flareTip));
p.part('tip-windshield', cylinder(22, 99).translate(0, 0, 1298).scale(scale).color(flareTip));

// Three pilot gas lines run up the riser and through the tip to pilot nozzles above the rim.
[0, 120, 240].forEach((deg, i) => {
  const [x, y] = polar(71, deg, 0);
  p.part(`pilot-line-${i}`, cylinder(1290, 6).translate(x, y, 60).scale(scale).color(steel));
  p.part(`pilot-nozzle-${i}`, cylinder(28, 11).translate(x, y, 1336).scale(scale).color(steel));
});

// Octagonal service platform below the tip, with a ladder opening on the -Y side.
const a = 210, c = 87, gap = 45;
const deckOutline = [[a, -c], [a, c], [c, a], [-c, a], [-a, c], [-a, -c], [-c, -a], [-gap, -a], [-gap, -115], [gap, -115], [gap, -a], [c, -a]];
p.part('platform-deck', extrudePolygon(deckOutline, 16).subtract(cylinder(20, 64).translate(0, 0, -2))
  .translate(0, 0, 1004).scale(scale).color(steel));
[45, 135, 225, 315].forEach((deg, i) => {
  p.part(`deck-knee-${i}`, strut(polar(56, deg, 860), polar(190, deg, 1010), 8).scale(scale).color(steel));
});
const postRadius = 212;
const posts = [22.5, 67.5, 112.5, 157.5, 202.5, 247.5, 292.5, 337.5]
  .map((deg) => box(10, 10, 104, true).translate(...polar(postRadius, deg, 1068)));
const railApothem = postRadius * Math.cos(Math.PI / 8);
const railLength = 2 * postRadius * Math.sin(Math.PI / 8) + 10;
const rails = [0, 45, 90, 135, 180, 225, 315].flatMap((deg) => [1066, 1116].map((z) =>
  box(railLength, 8, 8, true).rotate([0, 0, 1], deg + 90).translate(...polar(railApothem, deg, z))));
p.part('guardrail', unite([...posts, ...rails]).scale(scale).color(safetyPaint));

// Ladder from the plinth up through the deck opening, held off the riser by three brackets.
const ladderY = -150;
const ladder = unite([
  ...[-26, 26].map((x) => box(8, 10, 1074, true).translate(x, ladderY, 582)),
  ...Array.from({ length: 9 }, (_, i) => box(60, 8, 8, true).translate(0, ladderY, 150 + i * 100)),
]);
p.part('ladder', ladder.scale(scale).color(safetyPaint));
[300, 600, 900].forEach((z, i) => {
  p.part(`ladder-bracket-${i}`, box(56, 100, 10, true).translate(0, -104, z).scale(scale).color(steel));
});

return p.model();
