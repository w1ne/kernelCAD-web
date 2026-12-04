// SPDX-License-Identifier: CC0-1.0
// Vertical cartridge-filter vessel with a quick-access lid, inlet and outlet pipes, a bottom drain and a lid davit.
// The inlet and outlet nozzles are welded pressure parts, so they share the shell steel with
// their flanges; safety paint marks only the lid clamp ring, stiffener band, legs and lid davit.
meta({
  name: 'cartridge-filter-housing',
  license: 'CC0-1.0',
  title: 'Cartridge filter housing',
  description: 'Vertical cartridge-filter vessel with a quick-access lid, inlet and outlet pipes, a bottom drain and a lid davit. Controls: overall scale, steel, safety paint.',
  tags: ['industrial plant', 'factory', 'process equipment', 'low poly', 'CC0'],
  kit: 'industrial-plant',
  category: 'prop',
  origin: 'base',
  compat: ['industrial-plant', 'factory', 'manufacturing', 'industrial-scene'],
  triangleBudget: 1400
});

const scale = param('scale', 1, { label: 'Overall scale', min: 0.65, max: 1.35, step: 0.05 });
const steel = param('steel', '#71848a', { label: 'Structural steel' });
const safetyPaint = param('safetyPaint', '#e6b24f', { label: 'Safety paint' });
presets({
  weathered: { steel: '#575851', safetyPaint: '#9e722f' },
  highVisibility: { safetyPaint: '#f5c640' },
});
const p = assembly('cartridge-filter-housing');
p.part('shell', cylinder(565, 190, 10).translate(0, 0, 55).scale(scale).color(steel));
p.part('roof-lip', cylinder(24, 201.4, 10).translate(0, 0, 596).scale(scale).color(safetyPaint));
p.part('roof-cap', cylinder(36, 152, 10).translate(0, 0, 620).scale(scale).color(steel));
p.part('top-nozzle', cylinder(62, 26.6, 10).translate(0, 0, 648).scale(scale).color(steel));
p.part('stiffener-0', cylinder(14, 197.6, 10).translate(0, 0, 337.5).scale(scale).color(safetyPaint));
p.part('support-leg-0', box(28, 28, 55, true).translate(136.8, 0, 27.5).scale(scale).color(safetyPaint));
p.part('foot-0', box(70, 56, 16, true).translate(136.8, 0, 8).scale(scale).color(steel));
p.part('support-leg-1', box(28, 28, 55, true).translate(-68.4, 118.5, 27.5).scale(scale).color(safetyPaint));
p.part('foot-1', box(70, 56, 16, true).translate(-68.4, 118.5, 8).scale(scale).color(steel));
p.part('support-leg-2', box(28, 28, 55, true).translate(-68.4, -118.5, 27.5).scale(scale).color(safetyPaint));
p.part('foot-2', box(70, 56, 16, true).translate(-68.4, -118.5, 8).scale(scale).color(steel));
p.part('side-nozzle', cylinder(133, 26.6, 10).rotate([0, 1, 0], 90).translate(108.3, 0, 347.2).scale(scale).color(steel));
// Bottom drain: a drop from the shell's low point turns out under the davit side to a valve
// clear of the shell, where it can be reached and seen.
p.part('drain-pipe', cylinder(28, 12, 8).translate(0, 0, 30).scale(scale).color(steel));
p.part('drain-run', cylinder(230, 12, 8).rotate([1, 0, 0], 90).translate(0, 0, 30).scale(scale).color(steel));
p.part('drain-valve', box(30, 24, 34, true).translate(0, -215, 30).scale(scale).color(safetyPaint));
p.part('side-flange', cylinder(20, 45.6, 10).rotate([0, 1, 0], 90).translate(237, 0, 347.2).scale(scale).color(steel));
// Lid davit: a post on two shell brackets carries an arm and hook over the lid,
// so the quick-access lid can be lifted and swung clear for cartridge changes.
p.part('davit-bracket-0', box(30, 46, 20, true).translate(0, -199, 380).scale(scale).color(steel));
p.part('davit-bracket-1', box(30, 46, 20, true).translate(0, -199, 560).scale(scale).color(steel));
p.part('davit-post', cylinder(410, 14, 10).translate(0, -232, 360).scale(scale).color(safetyPaint));
p.part('davit-arm', box(24, 186, 24, true).translate(0, -153, 758).scale(scale).color(safetyPaint));
p.part('davit-hook', cylinder(100, 5, 8).translate(0, -90, 656).scale(scale).color(steel));
p.part('lid-lug', box(10, 30, 20, true).translate(0, -90, 664).scale(scale).color(steel));

return p.model();
