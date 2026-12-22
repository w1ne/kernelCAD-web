// SPDX-License-Identifier: CC0-1.0
// Batch weigh hopper with an open receiving bin and a tapered cavity over a closed slide gate.
meta({
  name: 'weigh-hopper',
  license: 'CC0-1.0',
  title: 'Weigh hopper',
  description: 'Open-top batch weigh hopper with a tapered wear-lined cavity, four load-cell mounts and a closed discharge slide gate. Controls: overall scale, steel, safety paint, wear liner.',
  tags: ['industrial plant', 'factory', 'process equipment', 'low poly', 'CC0'],
  kit: 'industrial-plant',
  category: 'prop',
  origin: 'base',
  compat: ['industrial-plant', 'factory', 'manufacturing', 'industrial-scene'],
  triangleBudget: 1400
});

const scale = param('scale', 1, { label: 'Overall scale', min: 0.65, max: 1.35, step: 0.05 });
const steel = param('steel', '#748089', { label: 'Structural steel' });
const safetyPaint = param('safetyPaint', '#e0a747', { label: 'Safety paint' });
const liner = param('liner', '#50666b', { label: 'Wear liner' });
presets({
  weathered: { steel: '#575851', safetyPaint: '#9e722f', liner: '#3f5054' },
  highVisibility: { safetyPaint: '#f5c640' },
});
const chamferedRectangle = (width: number, depth: number, corner: number) => path()
  .moveTo(-width / 2 + corner, -depth / 2)
  .lineTo(width / 2 - corner, -depth / 2)
  .lineTo(width / 2, -depth / 2 + corner)
  .lineTo(width / 2, depth / 2 - corner)
  .lineTo(width / 2 - corner, depth / 2)
  .lineTo(-width / 2 + corner, depth / 2)
  .lineTo(-width / 2, depth / 2 - corner)
  .lineTo(-width / 2, -depth / 2 + corner)
  .close();
const bin = [520, 440, 34] as const;
const throat = [128, 98, 16] as const;
const wall = 8;
const insetProfile = (width: number, depth: number, corner: number, inset: number) =>
  chamferedRectangle(width - 2 * inset, depth - 2 * inset, corner - (2 - Math.SQRT2) * inset);
const sleeve = (
  outer: readonly [number, number, number],
  opening: readonly [number, number, number],
  z: number,
  height: number,
) => chamferedRectangle(...outer).extrude(height)
  .subtract(insetProfile(...opening, wall).extrude(height + 2).translate(0, 0, -1))
  .translate(0, 0, z);

const taperTop = 270;
const taperBottom = 94;
const taperHeight = taperTop - taperBottom;
const taperFractionAt = (z: number) => (z - taperBottom) / taperHeight;
const taperDepthAt = (z: number) => throat[1] + (bin[1] - throat[1]) * taperFractionAt(z);
const taper = (inset: number, runout: number) => {
  const section = (z: number) => {
    const fraction = taperFractionAt(z);
    return insetProfile(
      throat[0] + (bin[0] - throat[0]) * fraction,
      taperDepthAt(z),
      throat[2] + (bin[2] - throat[2]) * fraction,
      inset,
    );
  };
  const bottom = taperBottom - runout;
  const top = taperTop + runout;
  return section(bottom).loft(section(top), {
    planes: [
      { plane: 'XY', origin: [0, 0, bottom] },
      { plane: 'XY', origin: [0, 0, top] },
    ],
    ruled: true,
  });
};

const p = assembly('weigh-hopper');
const add = (name: string, shape: ReturnType<typeof box>) => p.part(name, shape.scale(scale));
add('upper-bin', sleeve(bin, bin, taperTop, 553.3 - taperTop).color(steel));
add('top-rim', sleeve([561.6, 475.2, 42], bin, 553.3, 28).color(safetyPaint));
add('hopper-transition', taper(0, 0).subtract(taper(wall, 1)).color(liner));

// The two open flanges straddle the closed blade. The outlet stands clear of the floor.
const gateFlange = [228.8, 154, 12] as const;
add('gate-upper-flange', sleeve(gateFlange, throat, 87, 7).color(safetyPaint));
add('gate-lower-flange', sleeve(gateFlange, throat, 74, 7).color(safetyPaint));
for (const side of [-1, 1]) {
  add(`gate-rail-${side}`, box(204, 14, 6, true).translate(0, side * 67, 84).color(safetyPaint));
}
add('slide-gate', box(197, 100, 6, true).translate(39, 0, 84).color(steel));
add('outlet', sleeve([138, 108, 18], throat, 46, 28).color(safetyPaint));

// The inner face of each support pad follows the slope of the hopper wall.
const mountBottom = 235;
const mountTop = 246;
for (const [i, [x, y]] of [[-156, -207], [-156, 207], [156, -207], [156, 207]].entries()) {
  const side = Math.sign(y);
  const mount = prismFront([
    [side * taperDepthAt(mountBottom) / 2, mountBottom],
    [side * 234, mountBottom],
    [side * 234, mountTop],
    [side * taperDepthAt(mountTop) / 2, mountTop],
  ], x - 27, x + 27);
  add(`foot-${i}`, box(84, 56, 18, true).translate(x, y, 9).color(safetyPaint));
  add(`support-leg-${i}`, box(30, 26, 192, true).translate(x, y, 114).color(steel));
  add(`load-cell-${i}`, box(42, 30, 25, true).translate(x, y, 222.5).color(steel));
  add(`hopper-mount-${i}`, mount.color(safetyPaint));
}

return p.model();
