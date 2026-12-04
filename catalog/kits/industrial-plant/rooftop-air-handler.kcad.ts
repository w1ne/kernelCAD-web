// SPDX-License-Identifier: CC0-1.0
// Packaged rooftop air handler with intake and filter sections, exhaust fans and raised service feet.
meta({
  name: 'rooftop-air-handler',
  license: 'CC0-1.0',
  title: 'Rooftop air handler',
  description: 'Packaged rooftop air handler with intake and filter sections, exhaust fans and raised service feet. Controls: overall scale, steel, safety paint, fan hardware.',
  tags: ['industrial plant', 'factory', 'process equipment', 'low poly', 'CC0'],
  kit: 'industrial-plant',
  category: 'prop',
  origin: 'base',
  compat: ['industrial-plant', 'factory', 'manufacturing', 'industrial-scene'],
  triangleBudget: 1400
});

const scale = param('scale', 1, { label: 'Overall scale', min: 0.65, max: 1.35, step: 0.05 });
const steel = param('steel', '#70818a', { label: 'Structural steel' });
const safetyPaint = param('safetyPaint', '#dfa843', { label: 'Safety paint' });
const fanHardware = param('fanHardware', '#30363a', { label: 'Fan hardware' });
presets({
  weathered: { steel: '#575851', safetyPaint: '#9e722f', fanHardware: '#252a2d' },
  highVisibility: { safetyPaint: '#f5c640' },
});
const p = assembly('rooftop-air-handler');
p.part('base-frame', box(840, 480, 35, true).translate(0, 0, 18).translate(0, 0, -0.5).scale(scale).color(safetyPaint));
p.part('main-casing', box(772.8, 432, 309.6, true).translate(0, 0, 172).translate(0, 0, -0.5).scale(scale).color(steel));
p.part('service-section-0', box(193.2, 446.4, 249.4, true).translate(-252, 0, 176.3).translate(0, 0, -0.5).scale(scale).color(steel));
p.part('inspection-door-0', box(109.2, 14, 129, true).translate(-252, -225.6, 172).translate(0, 0, -0.5).scale(scale).color(steel));
p.part('service-section-1', box(193.2, 446.4, 249.4, true).translate(0, 0, 176.3).translate(0, 0, -0.5).scale(scale).color(steel));
p.part('inspection-door-1', box(109.2, 14, 129, true).translate(0, -225.6, 172).translate(0, 0, -0.5).scale(scale).color(steel));
p.part('service-section-2', box(193.2, 446.4, 249.4, true).translate(252, 0, 176.3).translate(0, 0, -0.5).scale(scale).color(steel));
p.part('inspection-door-2', box(109.2, 14, 129, true).translate(252, -225.6, 172).translate(0, 0, -0.5).scale(scale).color(steel));
// Decorative, upward-facing fan faces: the casing remains solid beneath them.
const fanBlade = path().moveTo(6, -4).lineTo(17, -16).lineTo(49, -18)
  .lineTo(56, -7).lineTo(22, 4).close();
for (let fan = 0; fan < 3; fan++) {
  const x = (fan - 1) * 260.4;
  p.part('exhaust-fan-' + fan, cylinder(5, 57.6, 12).translate(x, 137.8, 325.8).scale(scale).color(fanHardware));
  p.part('fan-' + fan + '-hub', cylinder(8, 10, 12).translate(x, 137.8, 329.8).scale(scale).color(steel));
  for (let blade = 0; blade < 4; blade++) {
    p.part('fan-' + fan + '-blade-' + blade, fanBlade.extrude(4).rotateZ(blade * 90)
      .translate(x, 137.8, 330.8).scale(scale).color(steel));
  }
}
p.part('support-foot-0', box(55, 45, 85, true).translate(-327.6, -172.8, 44).translate(0, 0, -0.5).scale(scale).color(steel));
p.part('support-foot-1', box(55, 45, 85, true).translate(327.6, -172.8, 44).translate(0, 0, -0.5).scale(scale).color(steel));
p.part('support-foot-2', box(55, 45, 85, true).translate(-327.6, 172.8, 44).translate(0, 0, -0.5).scale(scale).color(steel));
p.part('support-foot-3', box(55, 45, 85, true).translate(327.6, 172.8, 44).translate(0, 0, -0.5).scale(scale).color(steel));
p.part('pipe-header', cylinder(268.8, 24, 10).rotate([0, 1, 0], 90).translate(100.8, 0, 81.7).translate(0, 0, -0.5).scale(scale).color(safetyPaint));

return p.model();
