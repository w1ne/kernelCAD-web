// SPDX-License-Identifier: CC0-1.0
// Switchback industrial stair tower: four braced corner posts carry a mid landing and a top landing on
// girts and beams; two straight flights of open grating treads on plate stringers climb from grade to
// the mid landing and back to the top, each with handrails on both sides, and both landings are guarded.
meta({
  name: 'industrial-stair-tower',
  license: 'CC0-1.0',
  title: 'Industrial stair tower',
  description: 'Switchback stair tower on four braced corner posts: two flights of open grating treads on plate stringers climb from grade to a mid landing and back to a top landing, with handrails on both sides of each flight and guardrails round both landings. Controls: overall scale, steel, grating, safety paint.',
  tags: ['industrial plant', 'factory', 'process equipment', 'low poly', 'CC0'],
  kit: 'industrial-plant',
  category: 'structure',
  origin: 'base',
  compat: ['industrial-plant', 'factory', 'manufacturing', 'industrial-scene'],
  triangleBudget: 1800
});

const scale = param('scale', 1, { label: 'Overall scale', min: 0.65, max: 1.35, step: 0.05 });
const steel = param('steel', '#738087', { label: 'Structural steel' });
const grating = param('grating', '#a9b0b2', { label: 'Galvanized grating' });
const safetyPaint = param('safetyPaint', '#dfa747', { label: 'Safety paint' });
presets({
  weathered: { steel: '#575851', grating: '#7d7f78', safetyPaint: '#9e722f' },
  highVisibility: { safetyPaint: '#f5c640' },
});
const unite = (shapes) => shapes.reduce((all, shape) => all.union(shape));
// A square bar from (y0, z0) to (y1, z1) in the plane x.
const strut = (x, y0, z0, y1, z1, size) => box(size, Math.hypot(y1 - y0, z1 - z0), size, true)
  .rotate([1, 0, 0], (Math.atan2(z1 - z0, y1 - y0) * 180) / Math.PI).translate(x, (y0 + y1) / 2, (z0 + z1) / 2);

// Each flight has eight 57.5 mm risers over seven 60 mm goings; t runs along the flight from its first riser.
const rise = 57.5, going = 60, slope = rise / going, stair = 420, rail = 160, guard = 180, top = 920;
const p = assembly('industrial-stair-tower');

// Four corner posts on base plates, tied by side girts under both landings and X-braced in each bay.
[[-215, -360], [215, -360], [-215, 360], [215, 360]].forEach(([x, y], i) => {
  // The -Y posts rise past the top landing as its guard corners; the +Y posts stop at the top girts.
  const h = y < 0 ? top + guard : top;
  p.part(`post-${i}`, box(30, 30, h, true).translate(x, y, h / 2).scale(scale).color(steel));
  p.part(`base-plate-${i}`, box(60, 60, 10, true).translate(x, y, 5).scale(scale).color(steel));
});
[-215, 215].forEach((x, i) => {
  [440, 900].forEach((z, j) => {
    p.part(`girt-${i}-${j}`, box(12, 750, 40, true).translate(x, 0, z).scale(scale).color(steel));
  });
  [[30, 430], [450, 890]].forEach(([z0, z1], j) => {
    p.part(`side-brace-${i}-${j}`, unite([strut(x, -355, z0, 355, z1, 8), strut(x, 355, z0, -355, z1, 8)])
      .scale(scale).color(steel));
  });
});
p.part('end-brace', unite([
  strut(0, -210, 30, 210, 430, 8).rotate([0, 0, 1], -90), strut(0, 210, 30, -210, 430, 8).rotate([0, 0, 1], -90),
]).translate(0, 360, 0).scale(scale).color(steel));

// Landings: a grating deck on a front and a rear beam, mid landing on +Y, top landing on -Y.
[[1, 460], [-1, top]].forEach(([d, z], i) => {
  const name = i ? 'top' : 'mid';
  p.part(`${name}-landing`, box(430, 150, 10, true).translate(0, d * 285, z - 5).scale(scale).color(grating));
  p.part(`${name}-front-beam`, box(430, 12, 40, true).translate(0, d * 216, z - 20).scale(scale).color(steel));
  p.part(`${name}-rear-beam`, box(430, 12, 40, true).translate(0, d * 360, z - 20).scale(scale).color(steel));
});

// Flight A climbs +Y from grade on the -X side; flight B climbs -Y from the mid landing on the +X side.
[[-1, 1, 0], [1, -1, 460]].forEach(([side, d, z0], i) => {
  const name = i ? 'b' : 'a';
  const y = (t) => d * (t - 210);
  // 10 mm plate stringers 10-20 mm and 190-200 mm off the tower centreline: foot on grade or set 3 mm into
  // the mid landing, top end cut square against the landing front beam.
  const stringer = (x) => path().moveTo(-40 / slope, 0).lineTo(425, 425 * slope + 40).lineTo(425, 425 * slope - 20)
    .lineTo(0, 0).close().extrude(10).rotateX(90).rotateZ(d > 0 ? 90 : 270).translate(x, d * -210, z0 && z0 - 3);
  [20, 200].forEach((x, k) => {
    p.part(`stringer-${name}-${k}`, stringer(side * x)
      .scale(scale).color(steel));
  });
  for (let k = 1; k <= 7; k++) {
    p.part(`tread-${name}-${k}`, box(176, 64, 12, true).translate(side * 105, y((k - 0.5) * going), z0 + k * rise - 6)
      .scale(scale).color(grating));
  }
  // Handrail centrelines 160 mm above the nosing line on both stringers, each on three posts.
  [15, 195].forEach((x, k) => {
    p.part(`handrail-${name}-${k}`, unite([
      strut(side * x, y(-20), z0 + rise - 20 * slope + rail, y(stair + 10), z0 + rise + (stair + 10) * slope + rail, 8),
      ...[20, 210, 400].map((t) => box(8, 8, rail + rise - 6, true)
        .translate(side * x, y(t), z0 + t * slope + (rail + rise + 14) / 2)),
    ]).scale(scale).color(safetyPaint));
  });
});

// Guardrails: a top rail and a mid rail between posts round both landings, open only where flights meet them.
const guardRun = (x0, y0, x1, y1, z) => [z + guard - 4, z + guard / 2].map((h) =>
  box(Math.abs(x1 - x0) + 8, Math.abs(y1 - y0) + 8, 8, true).translate((x0 + x1) / 2, (y0 + y1) / 2, h));
const upright = (x, y, z) => box(8, 8, guard + 10, true).translate(x, y, z + guard / 2 - 5);
[[1, 460], [-1, top]].forEach(([d, z], i) => {
  const name = i ? 'top' : 'mid';
  p.part(`${name}-guard-rear`, unite([...guardRun(-200, d * 360, 200, d * 360, z), upright(0, d * 360, z)])
    .scale(scale).color(safetyPaint));
  [-215, 215].forEach((x, k) => {
    const parts = [...guardRun(x, d * 214, x, d * 345, z), upright(x, d * 214, z)];
    // The top landing edge over flight A also needs a guard.
    if (i && x < 0) parts.push(...guardRun(-215, -212, -4, -212, z), upright(-4, -212, z));
    p.part(`${name}-guard-${k}`, unite(parts).scale(scale).color(safetyPaint));
  });
});

return p.model();
