// SPDX-License-Identifier: CC0-1.0
// A two-level timber honey bottling stand. The upper platform carries a lidded
// gravity pail, with the gate extended over an open jar on the lower shelf.

meta({
  name: 'bottling-stand',
  license: 'CC0-1.0',
  title: 'Honey bottling stand',
  description: 'Two-level timber honey bottling stand with a lidded stainless pail, a downward honey gate, and an open amber glass jar on the lower shelf. Overall scale, jar height and four material colors are editable. Includes bright stainless and warm harvest presets.',
  tags: ['apiary', 'beekeeping', 'honey', 'bottling', 'agriculture', 'low poly', 'scene prop'],
  kit: 'apiary',
  category: 'prop',
  origin: 'base',
  compat: ['apiary', 'beekeeping', 'agriculture', 'scene'],
  triangleBudget: 1800,
});

const scale = param('scale', 1, { min: 0.7, max: 1.3, step: 0.05, label: 'Overall scale' });
const timber = param('timber', '#b8874a', { label: 'Hive timber' });
const stainless = param('stainless', '#aeb9b7', { label: 'Stainless steel' });
const rubber = param('rubber', '#333a3b', { label: 'Rubber' });
const glass = param('glass', '#da8a24', { label: 'Amber glass' });
const jarHeight = param('jarHeight', 115, { min: 85, max: 135, step: 5, label: 'Jar height (mm)' });

presets({
  brightStainless: { timber: '#d4a462', stainless: '#d9dfdc', rubber: '#485152', glass: '#e8ab3c' },
  warmHarvest: { timber: '#68543d', stainless: '#788482', rubber: '#252b2c', glass: '#b76a1e' },
});

const stand = assembly('bottling-stand');
const add = (name: string, shape: Shape) => stand.part(name, shape.scale(scale));
const board = (w: number, d: number, h: number, x: number, y: number, z: number) =>
  box(w, d, h, true).translate(x, y, z + h / 2);

// Both shelves bear directly on legs. The runners link each row of legs and
// lift the platform clear of the counter on four rubber feet.
const jarShelfTop = 122;
const pailShelfTop = 282;
add('pail-platform', board(360, 300, 22, 0, 45, 260).color(timber));
add('jar-shelf', board(360, 138, 18, 0, -174, 104).color(timber));
for (const [side, x] of [['left', -145], ['right', 145]] as const) {
  add(`runner-${side}`, board(45, 444, 26, x, -15, 10).color(timber));
  for (const [end, y] of [['front', -211], ['rear', 178]] as const) {
    add(`foot-${side}-${end}`, board(42, 42, 10, x, y, 0).color(rubber));
  }
  for (const [end, y] of [['front', -88], ['rear', 178]] as const) {
    add(`pail-leg-${side}-${end}`, board(34, 34, 224, x, y, 36).color(timber));
  }
  for (const [end, y] of [['front', -219], ['rear', -127]] as const) {
    add(`jar-leg-${side}-${end}`, board(34, 34, 68, x, y, 36).color(timber));
  }
}

function loftRings(stations: Array<[number, number]>) {
  function ring(radius: number) {
    const facets = 16;
    const profile = path().moveTo(radius, 0);
    for (let i = 1; i < facets; i++) {
      const angle = 2 * Math.PI * i / facets;
      profile.lineTo(radius * Math.cos(angle), radius * Math.sin(angle));
    }
    return profile.close();
  }
  const profiles = stations.map(([, radius]) => ring(radius));
  return profiles[0].loft(profiles.slice(1), {
    planes: stations.map(([z]) => ({ plane: 'XY', origin: [0, 0, z] })),
    ruled: true,
  });
}

const pailY = 40;
const outletY = -181;
const portFaceY = -118;
const gateZ = 322;
const lidZ = pailShelfTop + 250;
const tubeY = (from: number, to: number, r: number) =>
  cylinder(from - to, r, 12).rotateX(90).translate(0, from, gateZ);
const pail = loftRings([[0, 130], [250, 146]]).translate(0, pailY, pailShelfTop)
  .union(tubeY(-84, portFaceY, 23))
  .subtract(loftRings([[4, 126], [252, 142]]).translate(0, pailY, pailShelfTop))
  .subtract(tubeY(-78, portFaceY - 2, 12));
add('bottling-pail', pail.color(stainless));
add('lid', cylinder(11, 150, 16).translate(0, pailY, lidZ).color(stainless));
const gripTop = lidZ + 11;
add('lid-grip', prismSideY([
  [-41, gripTop], [-41, gripTop + 18], [-33, gripTop + 25], [33, gripTop + 25],
  [41, gripTop + 18], [41, gripTop], [28, gripTop], [28, gripTop + 13],
  [-28, gripTop + 13], [-28, gripTop],
], pailY - 9, pailY + 9).color(rubber));

// A bored gate body turns the outlet down past the upper platform. The jar
// shares the nozzle centreline, so moving its height preserves alignment.
const spoutSeatZ = 300;
const spoutTipZ = 269;
const gate = tubeY(portFaceY, outletY, 20)
  .union(cylinder(gateZ + 21 - spoutSeatZ, 20, 12).translate(0, outletY, spoutSeatZ))
  .union(cylinder(17, 12, 12).translate(0, -155, 331))
  .subtract(tubeY(portFaceY + 2, outletY, 12))
  .subtract(cylinder(gateZ + 3 - spoutSeatZ, 12, 12).translate(0, outletY, spoutSeatZ - 1));
add('honey-gate', gate.color(stainless));
add('gate-lever', extrudeRoundedRect(60, 22, 5, 8).translate(20, -155, 348).color(rubber));
add('gate-spout', cylinder(spoutSeatZ - spoutTipZ, 18, 12)
  .subtract(cylinder(spoutSeatZ - spoutTipZ + 2, 12, 12).translate(0, 0, -1))
  .translate(0, outletY, spoutTipZ).color(stainless));

const jar = loftRings([[0, 36], [6, 41], [jarHeight - 29, 41], [jarHeight - 14, 32], [jarHeight, 32]])
  .subtract(loftRings([[6, 34], [10, 37], [jarHeight - 30, 37], [jarHeight - 14, 28], [jarHeight + 2, 28]]));
add('open-jar', jar.translate(0, outletY, jarShelfTop).color(glass));

return stand.model();
