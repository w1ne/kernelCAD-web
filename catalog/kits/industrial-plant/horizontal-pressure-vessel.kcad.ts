// SPDX-License-Identifier: CC0-1.0
// Horizontal pressure vessel on saddles with end flanges, top nozzles and a
// side-mounted dial gauge. Its external steel case, light dial and glass rim
// keep the instrument distinct from the pressure shell.
meta({
  name: 'horizontal-pressure-vessel',
  license: 'CC0-1.0',
  title: 'Horizontal pressure vessel',
  description: 'Horizontal pressure vessel on saddle supports with end flanges, top nozzles and an externally mounted dial gauge with a steel case, light dial and glass rim. Controls: overall scale, vessel steel, safety paint, gauge case and gauge glass.',
  tags: ['industrial plant', 'factory', 'process equipment', 'low poly', 'CC0'],
  kit: 'industrial-plant',
  category: 'prop',
  origin: 'base',
  compat: ['industrial-plant', 'factory', 'manufacturing', 'industrial-scene'],
  triangleBudget: 1400
});

const scale = param('scale', 1, { label: 'Overall scale', min: 0.65, max: 1.35, step: 0.05 });
const steel = param('steel', '#607986', { label: 'Structural steel' });
const safetyPaint = param('safetyPaint', '#e2a849', { label: 'Safety paint' });
const gaugeCase = param('gaugeCase', '#68747a', { label: 'Gauge case steel' });
const gaugeGlass = param('gaugeGlass', '#91c6c8', { label: 'Gauge glass rim' });
presets({
  weathered: { steel: '#575851', safetyPaint: '#9e722f', gaugeCase: '#555b5e', gaugeGlass: '#78989b' },
  highVisibility: { safetyPaint: '#f5c640', gaugeCase: '#c0c6c7' },
});
const p = assembly('horizontal-pressure-vessel');
p.part('pressure-shell', cylinder(1050, 220, 10).rotate([0, 1, 0], 90).translate(-525, 0, 350).translate(0, 0, -0.5).scale(scale).color(steel));
// The heads and nozzle necks are part of the carbon-steel pressure boundary.
p.part('left-head', cylinder(28, 233.2, 10).rotate([0, 1, 0], 90).translate(-547, 0, 350).translate(0, 0, -0.5).scale(scale).color(steel));
p.part('right-head', cylinder(28, 233.2, 10).rotate([0, 1, 0], 90).translate(519, 0, 350).translate(0, 0, -0.5).scale(scale).color(steel));
p.part('skid-rail-left', box(945, 30, 35, true).translate(0, -132, 18).translate(0, 0, -0.5).scale(scale).color(safetyPaint));
p.part('skid-rail-right', box(945, 30, 35, true).translate(0, 132, 18).translate(0, 0, -0.5).scale(scale).color(safetyPaint));
p.part('saddle-0', box(95, 517, 90, true).translate(-294, 0, 118.8).translate(0, 0, -0.5).scale(scale).color(safetyPaint));
p.part('saddle-foot-0', box(130, 561, 18, true).translate(-294, 0, 10).translate(0, 0, -0.5).scale(scale).color(steel));
p.part('saddle-1', box(95, 517, 90, true).translate(294, 0, 118.8).translate(0, 0, -0.5).scale(scale).color(safetyPaint));
p.part('saddle-foot-1', box(130, 561, 18, true).translate(294, 0, 10).translate(0, 0, -0.5).scale(scale).color(steel));
p.part('top-port-0', cylinder(78, 30.8, 10).translate(-294, 0, 566).translate(0, 0, -0.5).scale(scale).color(steel));
p.part('port-flange-0', cylinder(16, 46.2, 10).translate(-294, 0, 623).translate(0, 0, -0.5).scale(scale).color(steel));
p.part('top-port-1', cylinder(78, 30.8, 10).translate(294, 0, 566).translate(0, 0, -0.5).scale(scale).color(steel));
p.part('port-flange-1', cylinder(16, 46.2, 10).translate(294, 0, 623).translate(0, 0, -0.5).scale(scale).color(steel));
// The dial faces outward from the vessel shell. A short carbon-steel stem
// reaches the shell; the case, dial and glass rim remain separate materials.
const gaugeX = 147;
const gaugeZ = 429.2;
p.part('gauge-stem', cylinder(24, 12, 10).rotateX(90).translate(gaugeX, -197, gaugeZ).translate(0, 0, -0.5).scale(scale).color(steel));
p.part('pressure-gauge-case', cylinder(28, 43, 12).rotateX(90).translate(gaugeX, -220, gaugeZ).translate(0, 0, -0.5).scale(scale).color(gaugeCase));
p.part('pressure-gauge-dial', cylinder(2, 36, 12).rotateX(90).translate(gaugeX, -247, gaugeZ).translate(0, 0, -0.5).scale(scale).color('#f2f1ea'));
p.part('pressure-gauge-glass-rim', cylinder(4.2, 40, 12).subtract(cylinder(4.4, 36.8, 12)).rotateX(90).translate(gaugeX, -247, gaugeZ).translate(0, 0, -0.5).scale(scale).color(gaugeGlass));
p.part('pressure-gauge-needle', box(3, 2, 22, true).translate(gaugeX, -250, gaugeZ + 9).translate(0, 0, -0.5).scale(scale).color('#bd4738'));
p.part('pressure-gauge-hub', sphere(4).translate(gaugeX, -251, gaugeZ).translate(0, 0, -0.5).scale(scale).color(gaugeCase));
p.part('drain', cylinder(62, 19.8, 10).translate(0, 0, 18).translate(0, 0, -0.5).scale(scale).color(safetyPaint));

return p.model();
