// Closed circular railway track loop. What makes it track and not two rings:
// two flat-bottom rails (foot, web, head) concentric about one centre at a
// 180 mm gauge, carried on concrete sleepers that lie ACROSS the rails. Each
// sleeper points at the loop centre, so it is square to both rails at once and
// reaches past each rail by the same amount; the gaps between sleepers (the
// cribs) widen towards the outside of the curve. The sleepers sit on a two-step
// ballast ring that is wider than they are long. The gauge matches turnout-track.
// Millimetres, Z up, ballast on z = 0.

meta({
  name: "curved-track",
  license: 'CC0-1.0',
  title: "Curved railway track loop",
  description: "Closed circular railway track loop: two flat-bottom rails concentric at a 180 mm gauge on 36 radial concrete sleepers that lie across the rails, over a two-step ballast ring. Editable material controls: track ballast, rail and running gear steel, concrete. Includes weathered and fresh service presets.",
  tags: ["curved track", "railway", "train", "station", "low poly", "CC0"],
  kit: 'railway',
  category: 'prop',
  origin: 'base',
  compat: ['railway', 'train', 'station', 'rail-yard', 'indoor'],
  triangleBudget: 3600,
});

const scale = param('scale', 1, { label: 'Overall scale', min: 0.65, max: 1.35, step: 0.05 });
const ballast = param('ballast', '#706b62', { label: 'Track ballast' });
const railSteel = param('railSteel', '#626b70', { label: 'Rail and running gear steel' });
const concrete = param('concrete', '#aaa79c', { label: 'Concrete' });
presets({
  weathered: { ballast: '#706a60', railSteel: '#666a6a', concrete: '#9a968a' },
  freshService: { ballast: '#797367', railSteel: '#56636a', concrete: '#b8b4a8' },
});

const R = 625;           // track centre-line radius
const G = 90;            // half gauge: rail centre line distance from the track centre line
const HEAD = 11;         // rail head half width
const WEB = 5;           // rail web half width
const FOOT = 15;         // rail foot half width
const SLEEPERS = 36;
const SLEEPER_HALF = 170; // sleeper half length, along the radius
const SLEEPER_W = 44;     // sleeper width, along the rails
const Z_SLEEPER = 30;     // sleeper underside, on the ballast shoulder
const Z_FOOT = 52;        // rail foot underside, on the sleepers
const Z_WEB = Z_FOOT + 8;
const Z_HEAD = Z_WEB + 24;
const Z_TOP = Z_HEAD + 14;

const RAIL_SEGMENTS = 48;   // plan facets per rail ring: 1.5 mm chord sag on the outer rail
const BALLAST_SEGMENTS = 36; // one facet per sleeper

// Flat ring between radii r0 and r1 with n plan facets, from z up over h.
// Built as two half rings (each a simple polygon) so the facet count is explicit.
const ring = (r0: number, r1: number, z: number, h: number, n: number) => {
  const half = (start: number) => {
    const angles = Array.from({ length: n / 2 + 1 }, (_, i) => start + (2 * Math.PI * i) / n);
    const at = (r: number, a: number): [number, number] => [r * Math.cos(a), r * Math.sin(a)];
    return extrudePolygon([...angles.map((a) => at(r1, a)), ...angles.reverse().map((a) => at(r0, a))], h);
  };
  return half(0).union(half(Math.PI)).translate(0, 0, z).scale(scale);
};
// Flat-bottom rail on the centre-line radius r.
const rail = (r: number) => ring(r - FOOT, r + FOOT, Z_FOOT, Z_WEB - Z_FOOT, RAIL_SEGMENTS)
  .union(ring(r - WEB, r + WEB, Z_WEB, Z_HEAD - Z_WEB, RAIL_SEGMENTS))
  .union(ring(r - HEAD, r + HEAD, Z_HEAD, Z_TOP - Z_HEAD, RAIL_SEGMENTS));

const p = assembly("curved-track");
p.part("ballast-ring", ring(R - 225, R + 225, 0, 20, BALLAST_SEGMENTS).color(ballast));
p.part("ballast-shoulder", ring(R - 200, R + 200, 20, Z_SLEEPER - 20, BALLAST_SEGMENTS).color(ballast));
// Each sleeper is built along +X at the track radius, then turned about the loop centre.
for (let i = 0; i < SLEEPERS; i++) {
  const angle = (360 * i) / SLEEPERS;
  p.part(`sleeper-${i + 1}`, box(2 * SLEEPER_HALF, SLEEPER_W, Z_FOOT - Z_SLEEPER, true)
    .translate(R, 0, (Z_SLEEPER + Z_FOOT) / 2).rotate([0, 0, 1], angle).scale(scale).color(concrete));
}
p.part("outer-rail", rail(R + G).color(railSteel));
p.part("inner-rail", rail(R - G).color(railSteel));

return p.model();
