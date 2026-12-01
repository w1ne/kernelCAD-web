// Double-sided platform clock on a pillar: a round case drum carries an enamel dial on each face,
// framed by a brass bezel, with tapered hour and minute hands on a centre boss and 12 hour marks.
// A saddle shaped to the drum seats it on the round post; a cap and brass finial close the top.
// What makes it a station clock and not a sign: two dials read from both ends of the platform, and
// the hands are set by real hour/minute controls (both faces show the same time).
// Millimetres, Z up, base on z = 0. Dial axis along Y; the front dial faces -Y.

meta({
  name: "station-clock",
  license: 'CC0-1.0',
  title: "Station clock",
  description: "Double-sided platform clock on a round pillar: case drum with an enamel dial, brass bezel, tapered hour and minute hands and 12 hour marks on each face, a saddle on the post and a capped brass finial. Editable controls: time (hour, minute), painted steel, railway enamel, brass. Includes weathered and fresh service presets.",
  tags: ["station clock", "railway", "train", "station", "low poly", "CC0"],
  kit: 'railway',
  category: 'prop',
  origin: 'base',
  compat: ['railway', 'train', 'station', 'rail-yard', 'indoor'],
  triangleBudget: 1800,
});

const scale = param('scale', 1, { label: 'Overall scale', min: 0.65, max: 1.35, step: 0.05 });
const hour = param('hour', 10, { label: 'Hour', min: 0, max: 11, step: 1 });
const minute = param('minute', 10, { label: 'Minute', min: 0, max: 55, step: 5 });
const paintedSteel = param('paintedSteel', '#6b6255', { label: 'Painted steel' });
const enamel = param('enamel', '#eee5cf', { label: 'Railway enamel' });
const brass = param('brass', '#c29b46', { label: 'Brass' });
presets({
  weathered: { paintedSteel: '#6c6356', enamel: '#ccc3af', brass: '#ac8d4b' },
  freshService: { paintedSteel: '#b74734', enamel: '#f6eddb', brass: '#d3aa4d' },
});

const cz = 700; // dial centre height
const caseR = 200; // case drum radius
const caseHalf = 60; // drum half depth along Y
const dialR = 176;
const dialT = 3;
const bezelT = 14;
const handT = 3;
const dialFront = -(caseHalf + dialT); // front surface of the front dial

const drum = () => cylinder(caseHalf * 2, caseR, 40).rotate([1, 0, 0], 90).translate(0, caseHalf, cz);
// A flat outline on the dial: polygon in (x, up), laid on the dial at depth y0..y0-t, turned clockwise by deg.
const onDial = (pts: [number, number][], t: number, y0: number, deg: number | ParamRef) =>
  extrudePolygon(pts, t).rotateZ(typeof deg === 'number' ? -deg : deg.negate()).rotate([1, 0, 0], 90).translate(0, y0, cz);

const p = assembly("station-clock");
const add = (name: string, shape: Shape) => p.part(name, shape.scale(scale));

add("base", box(220, 180, 50, true).translate(0, 0, 25).color(paintedSteel));
add("post", cylinder(cz - caseR - 30 - 50, 28, 24).translate(0, 0, 50).color(paintedSteel));
add("saddle", box(90, 110, 40, true).translate(0, 0, cz - caseR - 10).subtract(drum()).color(paintedSteel));
add("case", drum().color(paintedSteel));
add("top-cap", box(70, 90, 26, true).translate(0, 0, cz + caseR + 4).subtract(drum()).color(paintedSteel));
add("finial", cylinder(12, 9, 12).translate(0, 0, cz + caseR + 17).union(sphere(16).translate(0, 0, cz + caseR + 43)).color(brass));

const hourDeg = hour.multiply(30).add(minute.divide(2));
const minuteDeg = minute.multiply(6);
const markNames: Record<number, string> = { 0: 'top', 3: 'right', 6: 'bottom', 9: 'left' };
for (const side of ['', '-back']) {
  // The back face is the front face turned 180 degrees about the vertical axis, so it reads clockwise too.
  const turn = (s: Shape) => (side ? s.translate(0, 0, -cz).rotateZ(180).translate(0, 0, cz) : s);
  add(`face${side}`, turn(cylinder(dialT, dialR, 40).rotate([1, 0, 0], 90).translate(0, -caseHalf, cz)).color(enamel));
  add(`rim${side}`, turn(cylinder(bezelT, caseR, 40).subtract(cylinder(bezelT + 2, dialR, 40).translate(0, 0, -1))
    .rotate([1, 0, 0], 90).translate(0, -caseHalf, cz)).color(brass));
  for (let h = 0; h < 12; h++) {
    const major = h % 3 === 0;
    const w = major ? 10 : 6;
    const r0 = major ? 138 : 150;
    const mark: [number, number][] = [[-w / 2, r0], [w / 2, r0], [w / 2, 166], [-w / 2, 166]];
    add(`dial-mark-${markNames[h] ?? h}${side}`, turn(onDial(mark, 2, dialFront, h * 30)).color(paintedSteel));
  }
  add(`hour-hand${side}`, turn(onDial([[-8, -24], [8, -24], [7, 70], [0, 104], [-7, 70]], handT, dialFront, hourDeg)).color(paintedSteel));
  add(`minute-hand${side}`, turn(onDial([[-6, -32], [6, -32], [4, 130], [0, 156], [-4, 130]], handT, dialFront - handT, minuteDeg)).color(paintedSteel));
  // Cap nut on the arbor, seated on the minute hand.
  add(`centre-boss${side}`, turn(cylinder(4, 11, 16).rotate([1, 0, 0], 90).translate(0, dialFront - handT * 2, cz)).color(brass));
}

return p.model();
