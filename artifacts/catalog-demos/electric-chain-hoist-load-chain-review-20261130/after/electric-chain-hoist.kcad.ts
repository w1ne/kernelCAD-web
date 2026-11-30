// SPDX-License-Identifier: CC0-1.0
// Compact electric chain hoist with a trolley, linked nickel-plated load chain,
// open-throat hook and suspension eye. Six alternating oval links stay visible
// between the painted hoist case and the separate hook block.
meta({
  name: 'electric-chain-hoist',
  license: 'CC0-1.0',
  title: 'Electric chain hoist',
  description: 'Compact electric chain hoist with trolley, six visible alternating load-chain links along the near side, hook block, open-throat load hook and suspension eye. Controls: overall scale, structural steel, safety paint and nickel-plated load chain.',
  tags: ['industrial plant', 'factory', 'process equipment', 'low poly', 'CC0'],
  kit: 'industrial-plant',
  category: 'prop',
  origin: 'base',
  compat: ['industrial-plant', 'factory', 'manufacturing', 'industrial-scene'],
  triangleBudget: 1800
});

const scale = param('scale', 1, { label: 'Overall scale', min: 0.65, max: 1.35, step: 0.05 });
const steel = param('steel', '#667780', { label: 'Structural steel' });
const safetyPaint = param('safetyPaint', '#e8a93e', { label: 'Safety paint' });
const loadChain = param('loadChain', '#b7c2c8', { label: 'Nickel-plated load chain' });
presets({
  weathered: { steel: '#575851', safetyPaint: '#9e722f', loadChain: '#6a7479' },
  highVisibility: { safetyPaint: '#f5c640', loadChain: '#e2e9ec' },
});
const p = assembly('electric-chain-hoist');
p.part('hoist-case', box(280, 250, 176.4, true).translate(0, 0, 268.8).translate(0, 0, -2).scale(scale).color(steel));
p.part('trolley-plate', box(448, 145, 32, true).translate(0, 0, 382.2).translate(0, 0, -2).scale(scale).color(safetyPaint));
p.part('trolley-wheel--1', cylinder(28, 44, 8).rotate([1, 0, 0], 90).translate(-162.4, 14, 399).translate(0, 0, -2).scale(scale).color(steel));
p.part('trolley-wheel-1', cylinder(28, 44, 8).rotate([1, 0, 0], 90).translate(162.4, 14, 399).translate(0, 0, -2).scale(scale).color(steel));
// Round-wire links overlap at their 16 mm pitch to read as a continuous chain.
// Alternating XZ and YZ planes keeps adjacent links visually distinct.
const chainFallX = -145;
for (let i = 0; i < 6; i += 1) {
  const chainLinkBlank = path().circle(8, 0, 1.4, 8).revolve();
  const verticalLink = i % 2 === 0
    ? chainLinkBlank.rotateX(90)
    : chainLinkBlank.rotateY(90);
  const link = verticalLink
    .translate(chainFallX, 0, 174.5 - i * 16)
    .scale(scale)
    .color(loadChain);
  p.part(`chain-link-${String(i + 1).padStart(2, '0')}`, link);
}
p.part('hook-block', box(58, 56, 64, true).translate(chainFallX, 0, 60).translate(0, 0, -2).scale(scale).color(steel));
const loadHookProfile = [
  [-15, 39], [18, 39], [18, 22.5], [15, 13.5], [9, 6], [-1.5, 0], [-12, 0], [-24, 6],
  [-33, 15], [-33, 25.5], [-28.5, 34.5], [-21, 39], [-13.5, 33], [-21, 27], [-22.5, 19.5],
  [-18, 13.5], [-10.5, 10.5], [-3, 12], [3, 18], [4.5, 25.5], [4.5, 31.5], [-15, 31.5],
];
const loadHook = extrudePolygon(loadHookProfile, 28).scale(1.35).rotateX(90).translate(chainFallX, -14, 0);
p.part('load-hook', loadHook.scale(scale).color(safetyPaint));
p.part('suspension-eye', box(65, 30, 65, true).translate(0, 0, 390.6).translate(0, 0, -2).scale(scale).color(steel));

return p.model();
