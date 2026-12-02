// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
// Splitting multi-object meshes into named soups for mesh_to_features assembly mode.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { strToU8, zipSync } from 'fflate';
import { sanitizePartName, soupToBinaryStl, splitMeshObjects } from '../../../src/agent/reconstruct/meshObjects';
import { MeshParseError, parse3mf, parseStl } from '../../../src/agent/reconstruct/meshIO';
import { measureRelationships, partGeometry } from '../../../src/agent/reconstruct/assemblyRelations';
import { boxSoup } from './testMeshes';

const enc = (s: string) => new TextEncoder().encode(s);

const TWO_TRIS_OBJ = `# two objects, global vertex indices
o Clevis.001
v 0 0 0
v 1 0 0
v 0 1 0
f 1 2 3
o Link
v 5 0 0
v 6 0 0
v 5 1 0
v 6 1 0
f 4 5 7 6
`;

function bbox(p: Float64Array) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i++) {
    min[i % 3] = Math.min(min[i % 3], p[i]);
    max[i % 3] = Math.max(max[i % 3], p[i]);
  }
  return { min, max };
}

function threeMf(model: string): Uint8Array {
  return zipSync({ '3D/3dmodel.model': strToU8(model) });
}

describe('splitMeshObjects', () => {
  it('splits an OBJ on `o` statements, with global vertex indices and quads fanned', () => {
    const parts = splitMeshObjects(enc(TWO_TRIS_OBJ), 'obj');
    expect(parts.map((p) => [p.sourceName, p.name, p.soup.positions.length / 9])).toEqual([
      ['Clevis.001', 'clevis_001', 1],
      ['Link', 'link', 2],
    ]);
    expect(bbox(parts[1].soup.positions)).toEqual({ min: [5, 0, 0], max: [6, 1, 0] });
  });

  it('falls back to `g` groups when the OBJ has no `o`, and makes duplicate names unique', () => {
    const text = TWO_TRIS_OBJ.replace('o Clevis.001', 'g Screw').replace('o Link', 'g screw');
    expect(splitMeshObjects(enc(text), 'obj').map((p) => p.name)).toEqual(['screw', 'screw_2']);
  });

  it.each([false, true])('applies 3MF build-item and component transforms and the declared unit (single quotes: %s)', (singleQuotes) => {
    const tri = '<mesh><vertices><vertex x="0" y="0" z="0"/><vertex x="1" y="0" z="0"/><vertex x="0" y="1" z="0"/></vertices><triangles><triangle v1="0" v2="1" v3="2"/></triangles></mesh>';
    const model = `<?xml version="1.0"?><model xmlns:example="urn:kernelcad:fixture" example:note="A > B" unit="centimeter" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><resources>
      <object id="1" name="leaf" type="model">${tri}</object>
      <object id="2" name="Base" type="model">${tri}</object>
      <object id="3" name="Lid" type="model"><components><component objectid="1" transform="1 0 0 0 1 0 0 0 1 0 0 2"/></components></object>
    </resources><build>
      <item objectid="2" transform="1 0 0 0 1 0 0 0 1 10 0 0"/>
      <item objectid="3" transform="0 1 0 -1 0 0 0 0 1 0 0 0"/>
    </build></model>`;
    const xml = singleQuotes ? model.replaceAll(/="([^"]*)"/g, " = '$1'") : model;
    const bytes = threeMf(xml);
    const parts = splitMeshObjects(bytes, '3mf');
    expect(parts.map((p) => p.name)).toEqual(['base', 'lid']);
    expect(parts.map((p) => p.soup.unit)).toEqual(['centimeter', 'centimeter']);
    // Base: translated 10 cm in x -> 100 mm.
    expect(bbox(parts[0].soup.positions)).toEqual({ min: [100, 0, 0], max: [110, 10, 0] });
    // Lid: component lifted 2 cm, then the item turns it 90 deg about z: (1,0) -> (0,1), (0,1) -> (-1,0).
    expect(bbox(parts[1].soup.positions)).toEqual({ min: [-10, 0, 20], max: [0, 10, 20] });
    const whole = parse3mf(bytes);
    expect(whole.unit).toBe('centimeter');
    expect([...whole.positions]).toEqual(parts.flatMap(({ soup }) => [...soup.positions]));
  });

  it('decodes 3MF label references once and deduplicates the resulting part names', () => {
    const tri = '<mesh><vertices><vertex x="0" y="0" z="0"/><vertex x="1" y="0" z="0"/><vertex x="0" y="1" z="0"/></vertices><triangles><triangle v1="0" v2="1" v3="2"/></triangles></mesh>';
    const model = `<model><resources>
      <object id="1" name="&#71;uide &#x26; Seat &amp;lt; &quot;A&quot; &#x1F527;">${tri}</object>
      <object id="2" name="Guide &amp; Seat &amp;lt; &quot;A&quot; 🔧">${tri}</object>
    </resources><build><item objectid="1"/><item objectid="2"/></build></model>`;
    const parts = splitMeshObjects(threeMf(model), '3mf');
    expect(parts.map((p) => [p.sourceName, p.name])).toEqual([
      ['Guide & Seat &lt; "A" 🔧', 'guide_Seat_lt_A'],
      ['Guide & Seat &lt; "A" 🔧', 'guide_Seat_lt_A_2'],
    ]);
  });

  it('resolves external build items without root objects and budgets repeated placements', () => {
    const bytes = zipSync({
      '3D/3dmodel.model': strToU8(`<model xmlns:p="http://schemas.microsoft.com/3dmanufacturing/production/2015/06">
        <resources/><build>
          <item p:path="/3D/Objects/part.model" objectid="1"/>
          <item p:path="/3D/Objects/part.model" objectid="1" transform="-1 0 0 0 1 0 0 0 1 4 0 0"/>
        </build></model>`),
      '3D/Objects/part.model': strToU8(`<model><resources><object id="1" name="Plate">
        <mesh><vertices><vertex x="0" y="0" z="0"/><vertex x="1" y="0" z="0"/><vertex x="0" y="1" z="0"/></vertices>
        <triangles><triangle v1="0" v2="1" v3="2"/></triangles></mesh>
        </object></resources><build/></model>`),
    });
    const parts = splitMeshObjects(bytes, '3mf', 2);
    expect(parts.map(({ name }) => name)).toEqual(['plate', 'plate_2']);
    expect([...parts[1].soup.positions]).toEqual([4, 0, 0, 4, 1, 0, 3, 0, 0]);
    expect(() => splitMeshObjects(bytes, '3mf', 1)).toThrow('3MF build has 2 triangles, past the 1 import budget.');
  });

  it('keeps all component meshes in their named build item', () => {
    const bytes = readFileSync(new URL('../../../examples/interoperability/3mf-production/standoff-plate.3mf', import.meta.url));
    const [item, ...otherItems] = splitMeshObjects(bytes, '3mf');
    expect(otherItems).toEqual([]);
    expect(item.sourceName).toBe('standoff_plate');
    expect(item.soup.positions.length / 9).toBe(52);
    expect(bbox(item.soup.positions)).toEqual({ min: [0, 0, 0], max: [60, 40, 11] });
  });

  it.each([
    [`"Guide id='999'"`, "Guide id='999'"],
    [`'Guide id="999"'`, 'Guide id="999"'],
    [`"Guide > Seat id='999'"`, "Guide > Seat id='999'"],
    [`'Guide > Seat id="999"'`, 'Guide > Seat id="999"'],
  ])('keeps attribute-like text in the 3MF object label %s', (label, sourceName) => {
    const tri = '<mesh><vertices><vertex x="0" y="0" z="0"/><vertex x="1" y="0" z="0"/><vertex x="0" y="1" z="0"/></vertices><triangles><triangle v1="0" v2="1" v3="2"/></triangles></mesh>';
    const model = `<model><resources><object name=${label} id="1">${tri}</object></resources>
      <build><item objectid="1"/></build></model>`;
    expect(splitMeshObjects(threeMf(model), '3mf').map((part) => part.sourceName)).toEqual([sourceName]);
  });

  it('refuses STL, which has no objects', () => {
    expect(() => splitMeshObjects(new Uint8Array(84), 'stl')).toThrow(MeshParseError);
  });
});

describe('sanitizePartName / soupToBinaryStl', () => {
  it('makes identifier-safe names', () => {
    expect(sanitizePartName('Clevis Bracket.002')).toBe('clevis_Bracket_002');
    expect(sanitizePartName('3-screw')).toBe('p3_screw');
    expect(sanitizePartName('***')).toBe('part');
  });

  it('writes a binary STL the STL reader reads back', () => {
    const soup = boxSoup(4, 3, 2, [1, 1, 1]);
    const back = parseStl(soupToBinaryStl(soup));
    expect(back.positions.length).toBe(soup.positions.length);
    expect(Array.from(back.positions)).toEqual(Array.from(soup.positions).map((v) => Math.fround(v)));
  });
});

describe('measureRelationships', () => {
  it('reports opposite-facing faces of two stacked boxes as planar contact, and no coaxial pair', () => {
    const base = partGeometry('base', boxSoup(40, 30, 10));
    const lid = partGeometry('lid', boxSoup(40, 30, 4, [0, 0, 10]));
    const rels = measureRelationships([base, lid]);
    const contact = rels.filter((r) => r.kind === 'planar-contact');
    expect(contact).toHaveLength(1);
    expect(contact[0]).toMatchObject({ a: 'base', b: 'lid', normalA: [0, 0, 1], gapMm: 0, footprintOverlapMm2: 1200 });
    expect(rels.some((r) => r.kind === 'coaxial')).toBe(false);
  });

  it('does not report contact between faces with a gap above tolerance', () => {
    const base = partGeometry('base', boxSoup(40, 30, 10));
    const lid = partGeometry('lid', boxSoup(40, 30, 4, [0, 0, 10.5]));
    expect(measureRelationships([base, lid]).filter((r) => r.kind === 'planar-contact')).toEqual([]);
  });
});
