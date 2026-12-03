// SPDX-License-Identifier: CC0-1.0
// Portable axial fan with an open duct, recessed impeller and square carry frame.
// Millimetres, Z up, with the grille facing -Y.
meta({
  name: 'portable-ventilation-fan',
  license: 'CC0-1.0',
  title: 'Portable ventilation fan',
  description: 'Portable axial fan with an open circular duct, four pitched aluminum blades recessed between two grilles, a rear motor, and a square carry frame with rubber feet and a raised handle. Edit the overall scale, frame paint, grille steel and impeller aluminum, or choose fresh-coat and weathered-yard presets.',
  tags: ['shipyard', 'shipbuilding', 'drydock', 'refit', 'low poly', 'CC0', 'portable', 'ventilation', 'fan'],
  kit: 'shipyard',
  category: 'prop',
  origin: 'base',
  compat: ['shipyard', 'marine', 'drydock', 'ship-repair'],
  triangleBudget: 1800,
});

const scale = param('scale', 1, { label: 'Overall scale', min: 0.65, max: 1.35, step: 0.05 });
const yardPaint = param('yardPaint', '#708984', { label: 'Frame and shroud paint' });
const structuralSteel = param('structuralSteel', '#52636a', { label: 'Grille and structural steel' });
const impellerAluminum = param('impellerAluminum', '#e3b769', { label: 'Impeller aluminum' });

presets({
  'fresh-coat': { yardPaint: '#8a9e9a', structuralSteel: '#414f56', impellerAluminum: '#bac9d0' },
  'weathered-yard': { yardPaint: '#5d726e', structuralSteel: '#828d91', impellerAluminum: '#ae8a56' },
});

const p = assembly('portable-ventilation-fan');
const add = (name: string, shape: Shape) => p.part(name, shape.scale(scale));
const axisHeight = 270;
const ductRadius = 216;
const frameDepth = 102;

// Disks have an axis along +Y and start at the given face station.
const disk = (radius: number, length: number, y: number, sides = 24) => {
  const profile = path().moveTo(radius, 0);
  for (let i = 1; i < sides; i++) {
    const angle = 2 * Math.PI * i / sides;
    profile.lineTo(radius * Math.cos(angle), radius * Math.sin(angle));
  }
  return profile.close().extrude(length).rotateX(-90).translate(0, y, axisHeight);
};

// Fuse the two end plates to the duct wall, then cut one continuous bore.
const plate = (y: number) => box(490, 18, 490, true).translate(0, y, axisHeight);
const shroud = disk(230, 198, -99)
  .union(plate(-frameDepth), plate(frameDepth))
  .subtract(disk(ductRadius, 224, -112));
add('fan-shroud', shroud.color(yardPaint));
for (const [face, y] of [['front', -frameDepth], ['rear', frameDepth]] as const) {
  // Sparse concentric grilles preserve the low-poly view of the rotor.
  const grilleY = y + Math.sign(y) * 10;
  for (const radius of [92, 142, 189]) {
    const wire = disk(radius + 2, 4, grilleY - 2, 16)
      .subtract(disk(radius - 2, 6, grilleY - 3, 16));
    add(`${face}-grille-ring-${radius}`, wire.color(structuralSteel));
  }
  for (const angle of [45, 135, 225, 315]) {
    const spoke = box(146, 6, 5, true).translate(150, 0, 0)
      .rotateY(angle).translate(0, grilleY - Math.sign(y), axisHeight);
    add(`${face}-grille-spoke-${angle}`, spoke.color(structuralSteel));
  }
}

add('fan-hub', disk(57, 55, -34, 16).color(structuralSteel));
add('motor-shaft', disk(16, 20, 17, 12).color(structuralSteel));
add('rear-motor', disk(63, 70, 32, 16).color(yardPaint));
for (const angle of [45, 135, 225, 315]) {
  const bracket = box(172, 20, 13, true).translate(137, 0, 0)
    .rotateY(angle).translate(0, 81, axisHeight);
  add(`motor-bracket-${angle}`, bracket.color(structuralSteel));
}

const blade = () => path().moveTo(43, -17).lineTo(167, -45).lineTo(200, -29)
  .lineTo(207, 18).lineTo(154, 44).lineTo(48, 22).close()
  .extrude(5).translate(0, 0, -2.5).rotateX(72);
for (let i = 0; i < 4; i++) {
  add(`fan-blade-${i}`, blade().rotateY(90 * i).translate(0, 0, axisHeight).color(impellerAluminum));
}

for (const x of [-185, 185]) {
  add(`skid-${x}`, box(38, 274, 21, true).translate(x, 0, 22.5).color(yardPaint));
  for (const y of [-112, 112]) {
    add(`foot-${x}-${y}`, box(40, 45, 13, true).translate(x, y, 6.5).color('#252c2e'));
  }
}
for (const x of [-75, 75]) {
  add(`upper-brace-${x}`, box(24, 222, 14, true).translate(x, 0, 516).color(yardPaint));
  add(`handle-post-${x}`, box(19, 24, 38, true).translate(x, 0, 539).color(structuralSteel));
}
add('carry-handle', box(178, 25, 16, true).translate(0, 0, 558).color(structuralSteel));

return p.model();
