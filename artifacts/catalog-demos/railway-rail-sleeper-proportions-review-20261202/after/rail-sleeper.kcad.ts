// Prestressed concrete monobloc railway sleeper (B70 type) with its rail fastenings fitted.
// What makes it a sleeper: a long, narrow beam laid across the track (2,600 mm long, 300 mm
// wide at the base) with a tapered cross-section, full depth (214 mm) under the two rail seats
// and a shallower waist (175 mm) at mid-length. Each rail seat sits on standard gauge (about
// 1,500 mm between rail centres) and carries a rail pad, two cast-in iron shoulders with an
// eye for the clip, an insulator against the rail foot and a spring clip in each shoulder.
// Generic visualization geometry at about real size, millimetres, Z up, base on z = 0,
// sleeper along X (rails would run along Y), clips facing -Y.

meta({
  name: "rail-sleeper",
  license: 'CC0-1.0',
  title: "Railway sleeper",
  description: "Prestressed concrete monobloc railway sleeper at about real size (2,600 mm long, 300 mm wide, 214 mm deep at the rail seats, 175 mm at the waist) with two standard-gauge rail seats, each fitted with a rail pad, two cast-in iron shoulders, insulators and spring clips. Editable material controls: concrete, shoulder iron, clip steel, rail pad. Includes weathered and fresh service presets.",
  tags: ["rail sleeper", "railroad tie", "concrete sleeper", "rail fastening", "railway", "train", "track", "low poly", "CC0"],
  kit: 'railway',
  category: 'prop',
  origin: 'base',
  compat: ['railway', 'train', 'station', 'rail-yard', 'indoor'],
  triangleBudget: 1800,
});

const scale = param('scale', 1, { label: 'Overall scale', min: 0.65, max: 1.35, step: 0.05 });
const concrete = param('concrete', '#aaa79c', { label: 'Concrete' });
const shoulderIron = param('shoulderIron', '#4f5559', { label: 'Cast-in shoulders (ductile iron)' });
const clipSteel = param('clipSteel', '#7c8a92', { label: 'Spring clips (steel)' });
const railPad = param('railPad', '#26292b', { label: 'Rail pads and insulators (polymer)' });
presets({
  weathered: { concrete: '#9a968a', shoulderIron: '#6b4f3c', clipSteel: '#6a625a', railPad: '#34322f' },
  freshService: { concrete: '#b8b4a8', shoulderIron: '#3f4549', clipSteel: '#8fa0a8', railPad: '#1f2224' },
});

const p = assembly("rail-sleeper");
const add = (name: string, shape: Shape) => p.part(name, shape.scale(scale));

const L = 2600 / 2; // half length
const SEAT_Z = 214; // depth at the rail seats
const WAIST_Z = 175; // depth at mid-length
const SEAT_X = 750; // rail centre line, standard gauge (1,435 mm) plus a rail head

// Side elevation (x, z): full depth over the seats, falling to the waist and to the ends.
const elevation: Array<[number, number]> = [
  [-L, 0], [L, 0], [L, 195], [1000, SEAT_Z], [530, SEAT_Z], [330, WAIST_Z],
  [-330, WAIST_Z], [-530, SEAT_Z], [-1000, SEAT_Z], [-L, 195],
];
// Cross-section (y, z): 300 mm base tapering to about 220 mm at the seat.
const section: Array<[number, number]> = [[-150, 0], [150, 0], [110, 230], [-110, 230]];
add("beam", prismSideY(elevation, -150, 150).intersect(prismFront(section, -L, L)).color(concrete));

const PAD_T = 8;
const SH_W = 36; // shoulder width across the sleeper
const SH_H = 46; // shoulder block height above the seat
const EYE_R = 18;
const EYE_Z = SEAT_Z + SH_H;
// A round bar along Y, centred on (x, z), from y0 to y1.
const barY = (x: number, z: number, y0: number, y1: number, r: number, seg: number) =>
  cylinder(y1 - y0, r, seg).rotateX(-90).translate(x, y0, z);

for (const [side, sx] of [['left', -SEAT_X], ['right', SEAT_X]] as const) {
  add(`pad-${side}`, box(150, 190, PAD_T, true).translate(sx, 0, SEAT_Z + PAD_T / 2).color(railPad));
  for (const [end, d] of [['a', -1], ['b', 1]] as const) {
    const xs = sx + d * 100; // shoulder centre, 100 mm either side of the rail
    const shoulder = box(SH_W, 80, SH_H, true).translate(xs, 0, SEAT_Z + SH_H / 2)
      .union(barY(xs, EYE_Z, -40, 40, EYE_R, 10))
      .subtract(barY(xs, EYE_Z, -45, 45, 9, 8));
    add(`shoulder-${side}-${end}`, shoulder.color(shoulderIron));
    // Insulator between the shoulder face and the rail foot, resting on the pad.
    const xi = sx + d * 68;
    add(`insulator-${side}-${end}`, box(14, 100, 14, true).translate(xi, 0, SEAT_Z + PAD_T + 7).color(railPad));
    // Spring clip: centre leg driven into the shoulder eye; the loop lies in front of the
    // shoulder and tilts down toward the rail so its toe bears on the insulator.
    const clip = barY(xs, EYE_Z, -76, -10, 7, 8)
      .union(torus(26, 7, 8).rotateY(-d * 20).translate(sx + d * 84, -76, EYE_Z - 8));
    add(`clip-${side}-${end}`, clip.color(clipSteel));
  }
}

return p.model();
