// Level-crossing road signal on a round post: two red lamps side by side and a steady amber lamp
// centred below them, each lens under its own visor hood, on a black backboard with a high-visibility
// border. Two clamp brackets (`mount`, `mount-lower`) hold the backboard on the post; a cable
// junction box sits low on the back.
// What makes it a crossing signal and not a traffic light: the twin red lamps flash in turn
// ("wig-wag"), so they sit apart on one horizontal line, with the amber warning lamp below.
// Millimetres, Z up, base on z = 0. Lamps face -Y.

meta({
  name: "crossing-warning-light",
  license: 'CC0-1.0',
  title: "Rail crossing warning light",
  description: "Level-crossing road signal on a round post: twin red flashing lamps side by side and a steady amber lamp below, each under a visor hood, on a black backboard with a high-visibility border, clamped to the post, with a cable junction box. Editable material controls: galvanized steel, red signal glass, amber signal glass, high-visibility paint, backboard paint. Includes weathered and fresh service presets.",
  tags: ["crossing warning light", "railway", "train", "station", "low poly", "CC0"],
  kit: 'railway',
  category: 'prop',
  origin: 'base',
  compat: ['railway', 'train', 'station', 'rail-yard', 'indoor'],
  triangleBudget: 1800,
});

const scale = param('scale', 1, { label: 'Overall scale', min: 0.65, max: 1.35, step: 0.05 });
const galvanizedSteel = param('galvanizedSteel', '#929da0', { label: 'Galvanized steel' });
const signalRedGlass = param('signalRedGlass', '#cf4039', { label: 'Red signal glass' });
const signalAmberGlass = param('signalAmberGlass', '#efb438', { label: 'Amber signal glass' });
const safetyPaint = param('safetyPaint', '#e7b735', { label: 'High-visibility paint' });
const backboardPaint = param('backboardPaint', '#1e2022', { label: 'Backboard paint' });
presets({
  weathered: { galvanizedSteel: '#898e8d', signalRedGlass: '#bc483f', signalAmberGlass: '#d6a53f', safetyPaint: '#c7a13f', backboardPaint: '#34363a' },
  freshService: { galvanizedSteel: '#aab4b4', signalRedGlass: '#e0443a', signalAmberGlass: '#ffc12f', safetyPaint: '#f5c521', backboardPaint: '#141517' },
});

const postR = 22;
const postTop = 880;
const redX = 95; // red lamp centres at x = +/-95 (190 mm apart, lenses 96 mm across)
const redZ = 780;
const amberZ = 640;
const borderBack = -30; // back face of the border plate; the clamp pads touch it
const boardFront = -46; // front face of the backboard; lenses and hoods stand on it

const circle = (r: number, n = 24): [number, number][] => Array.from({ length: n }, (_, i) => {
  const a = (2 * Math.PI * i) / n;
  return [r * Math.cos(a), r * Math.sin(a)];
});
// Disc with its axis along Y, filling y0 - t .. y0, centred on (x, z).
const disc = (r: number, t: number, x: number, y0: number, z: number) =>
  extrudePolygon(circle(r), t).rotateX(90).translate(x, y0, z);
// Backboard outline grown by o: a stadium round the red pair and a lobe round the amber lamp.
const board = (o: number, t: number, y0: number) => disc(70 + o, t, -redX, y0, redZ)
  .union(disc(70 + o, t, redX, y0, redZ))
  .union(box(2 * redX, t, 140 + 2 * o, true).translate(0, y0 - t / 2, redZ))
  .union(disc(62 + o, t, 0, y0, amberZ))
  .union(box(72 + 2 * o, t, redZ - amberZ, true).translate(0, y0 - t / 2, (redZ + amberZ) / 2));
// Visor over the upper half of a lens: half annulus projecting forward from the backboard.
const hood = (rIn: number, rOut: number, len: number, x: number, z: number) => {
  const n = 12;
  const arc = (r: number) => Array.from({ length: n + 1 }, (_, i): [number, number] => [r * Math.cos((Math.PI * i) / n), r * Math.sin((Math.PI * i) / n)]);
  return extrudePolygon([...arc(rOut), ...arc(rIn).reverse()], len).rotateX(90).translate(x, boardFront, z);
};
// Clamp ring round the post with a flat pad that bears on the back of the border plate.
const clamp = (z: number) => extrudePolygon(circle(postR + 8), 40).subtract(extrudePolygon(circle(postR), 42).translate(0, 0, -1))
  .union(box(68, 4, 40, true).translate(0, borderBack + 2, 20))
  .translate(0, 0, z - 20);

const p = assembly("crossing-warning-light");
const add = (name: string, shape: Shape) => p.part(name, shape.scale(scale));

add("base", extrudePolygon(circle(75), 20).color(galvanizedSteel));
add("post", extrudePolygon(circle(postR), postTop - 20).translate(0, 0, 20).color(galvanizedSteel));
add("post-cap", extrudePolygon(circle(postR + 4), 10).translate(0, 0, postTop).color(galvanizedSteel));
add("mount", clamp(redZ + 20).color(galvanizedSteel));
add("mount-lower", clamp(amberZ + 20).color(galvanizedSteel));
add("junction-box", box(90, 70, 140, true).translate(0, postR + 35, 370).color(galvanizedSteel));
add("border", board(10, 4, borderBack).color(safetyPaint));
add("backplate", board(0, 12, borderBack - 4).color(backboardPaint));
add("lamp-left", disc(48, 12, -redX, boardFront, redZ).color(signalRedGlass));
add("lamp-right", disc(48, 12, redX, boardFront, redZ).color(signalRedGlass));
add("lamp-amber", disc(40, 12, 0, boardFront, amberZ).color(signalAmberGlass));
add("hood-left", hood(50, 55, 55, -redX, redZ).color(backboardPaint));
add("hood-right", hood(50, 55, 55, redX, redZ).color(backboardPaint));
add("hood-amber", hood(42, 47, 45, 0, amberZ).color(backboardPaint));

return p.model();
