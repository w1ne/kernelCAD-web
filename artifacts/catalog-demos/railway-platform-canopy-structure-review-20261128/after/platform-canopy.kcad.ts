// Railway platform canopy: a centre-column "umbrella" shelter. Two posts carry a ridge beam that
// runs along the platform (X); the roof falls both ways across the platform (Y) to a gutter on
// each eave, carried by cantilever rafters and knee braces at each post. A slatted timber bench
// sits between the posts, under the roof, facing the track side (-Y).
// Millimetres, Z up, base on z = 0. Material knobs map to the named components below.

meta({
  name: "platform-canopy",
  license: 'CC0-1.0',
  title: "Station platform canopy",
  description: "Centre-column railway platform canopy: two posts carry a ridge beam along the platform, the roof falls both ways to a gutter on each eave on cantilever rafters and knee braces, and a slatted timber bench sits sheltered between the posts. Editable material controls: galvanized steel, painted steel, timber. Includes weathered and fresh service presets.",
  tags: ["platform canopy", "railway", "train", "station", "low poly", "CC0"],
  kit: 'railway',
  category: 'prop',
  origin: 'base',
  compat: ['railway', 'train', 'station', 'rail-yard', 'indoor'],
  triangleBudget: 1800,
});

const scale = param('scale', 1, { label: 'Overall scale', min: 0.65, max: 1.35, step: 0.05 });
const galvanizedSteel = param('galvanizedSteel', '#929da0', { label: 'Galvanized steel' });
const paintedSteel = param('paintedSteel', '#53646c', { label: 'Painted steel' });
const timber = param('timber', '#8b6643', { label: 'Bench timber' });
presets({
  weathered: { galvanizedSteel: '#898e8d', paintedSteel: '#5b6567', timber: '#846649' },
  freshService: { galvanizedSteel: '#aab4b4', paintedSteel: '#b74734', timber: '#9b7146' },
});

const L = 1400;            // roof length along the platform (X)
const D = 340;             // roof half depth across the platform (Y), ridge to eave
const POST_X = 520;        // post centre lines
const POST = 50;           // square post section
const PLATE = 10;          // base plate thickness
const BEAM_W = 60;         // ridge beam width (Y)
const BEAM_BOTTOM = 700;   // ridge beam underside = post tops
const BEAM_TOP = 750;
const SLOPE = Math.tan((10 * Math.PI) / 180); // 10 degree roof pitch
const ROOF_T = 24;         // roof sheet thickness, measured vertically
// Roof underside height at distance |y| from the ridge line; it rests on the beam edges.
const roofUnder = (y: number) => BEAM_TOP + (BEAM_W / 2) * SLOPE - Math.abs(y) * SLOPE;
const RAFTER_TIP = D - 24;        // rafter tip stops short of the gutter inner wall (D - 18)
// Rafter underside: 50 mm deep at the beam face, tapering to 18 mm at the tip.
const rafterUnder = (y: number) => {
  const t = (Math.abs(y) - BEAM_W / 2) / (RAFTER_TIP - BEAM_W / 2);
  return roofUnder(y) - (50 + (18 - 50) * t);
};

// Extrude a profile drawn in the (y, z) plane along X from x0 to x1.
const alongX = (profile: Array<[number, number]>, x0: number, x1: number) =>
  extrudePolygon(profile.map(([y, z]) => [-z, y] as [number, number]), x1 - x0)
    .rotate([0, 1, 0], 90).translate(x0, 0, 0);
// Mirror a (y, z) profile to the other side of the ridge line, keeping its winding.
const mirrorY = (profile: Array<[number, number]>) =>
  profile.map(([y, z]) => [-y, z] as [number, number]).reverse();

const p = assembly("platform-canopy");

// Posts on base plates; each post top carries the ridge beam.
for (const [side, x] of [['left', -POST_X], ['right', POST_X]] as const) {
  p.part(`base-plate-${side}`, box(130, 130, PLATE, true).translate(x, 0, PLATE / 2).scale(scale).color(galvanizedSteel));
  p.part(`post-${side}`, box(POST, POST, BEAM_BOTTOM - PLATE, true)
    .translate(x, 0, (PLATE + BEAM_BOTTOM) / 2).scale(scale).color(paintedSteel));
}
p.part("ridge", box(L - 40, BEAM_W, BEAM_TOP - BEAM_BOTTOM, true)
  .translate(0, 0, (BEAM_BOTTOM + BEAM_TOP) / 2).scale(scale).color(paintedSteel));

// Cantilever rafters (tapered brackets) and knee braces, both sides of each post.
const rafter: Array<[number, number]> = [
  [-RAFTER_TIP, rafterUnder(RAFTER_TIP)], [-BEAM_W / 2, rafterUnder(BEAM_W / 2)],
  [-BEAM_W / 2, roofUnder(BEAM_W / 2)], [-RAFTER_TIP, roofUnder(RAFTER_TIP)],
];
// Brace from the post face (z 500-530) up to the rafter underside (y 170-200).
const brace: Array<[number, number]> = [
  [-POST / 2, 500], [-200, rafterUnder(200)], [-170, rafterUnder(170)], [-POST / 2, 530],
];
for (const [side, x] of [['left', -POST_X], ['right', POST_X]] as const) {
  for (const [face, profile] of [['front', (q: Array<[number, number]>) => q], ['back', mirrorY]] as const) {
    p.part(`rafter-${side}-${face}`, alongX(profile(rafter), x - 15, x + 15).scale(scale).color(paintedSteel));
    p.part(`brace-${side}-${face}`, alongX(profile(brace), x - 10, x + 10).scale(scale).color(paintedSteel));
  }
}

// Roof sheets: each falls from the ridge line to its eave; vertical end cuts meet at y = 0.
const roofFront: Array<[number, number]> = [
  [-D, roofUnder(D)], [0, roofUnder(0)], [0, roofUnder(0) + ROOF_T], [-D, roofUnder(D) + ROOF_T],
];
p.part("roof-front", alongX(roofFront, -L / 2, L / 2).scale(scale).color(galvanizedSteel));
p.part("roof-back", alongX(mirrorY(roofFront), -L / 2, L / 2).scale(scale).color(galvanizedSteel));
// Ridge cap flashing over the joint, following both slopes.
const capTop = roofUnder(0) + ROOF_T;
p.part("ridge-cap", alongX([
  [-45, capTop - 45 * SLOPE], [0, capTop], [45, capTop - 45 * SLOPE],
  [45, capTop - 45 * SLOPE + 8], [0, capTop + 8], [-45, capTop - 45 * SLOPE + 8],
], -L / 2 - 10, L / 2 + 10).scale(scale).color(galvanizedSteel));
// Box gutters under both eaves: open U channels the roof edge overhangs.
const gutterTop = roofUnder(D) - 2;
const gutterFront: Array<[number, number]> = [
  [-D - 22, gutterTop], [-D - 22, gutterTop - 30], [-D + 18, gutterTop - 30], [-D + 18, gutterTop],
  [-D + 12, gutterTop], [-D + 12, gutterTop - 24], [-D - 16, gutterTop - 24], [-D - 16, gutterTop],
];
p.part("gutter-front", alongX(gutterFront, -L / 2, L / 2).scale(scale).color(galvanizedSteel));
p.part("gutter-back", alongX(mirrorY(gutterFront), -L / 2, L / 2).scale(scale).color(galvanizedSteel));

// Bench between the posts: two painted end frames (front leg, seat rail, reclined back upright),
// three timber seat slats and two timber back slats laid on the upright.
const SEAT = 248;
const benchFrame: Array<[number, number]> = [
  [-150, 0], [-122, 0], [-122, SEAT - 28], [-30, SEAT - 28], [-30, 0], [-2, 0],
  [12, 470], [-16, 470], [-30, SEAT], [-150, SEAT],
];
for (const [side, x] of [['left', -250], ['right', 250]] as const) {
  p.part(`bench-frame-${side}`, alongX(benchFrame, x - 15, x + 15).scale(scale).color(paintedSteel));
}
[-132, -90, -48].forEach((y, i) => {
  p.part(`bench-seat-slat-${i + 1}`, box(560, 34, 22, true).translate(0, y, SEAT + 11).scale(scale).color(timber));
});
// Upright front face runs from (-30, SEAT) to (-16, 470).
const uprightFront = (z: number) => -30 + (14 * (z - SEAT)) / (470 - SEAT);
[[300, 360], [390, 450]].forEach(([z0, z1], i) => {
  p.part(`bench-back-slat-${i + 1}`, alongX([
    [uprightFront(z0!) - 20, z0!], [uprightFront(z0!), z0!], [uprightFront(z1!), z1!], [uprightFront(z1!) - 20, z1!],
  ], -280, 280).scale(scale).color(timber));
});

return p.model();
