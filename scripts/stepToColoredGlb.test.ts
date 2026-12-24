// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { afterAll, describe, expect, it } from 'vitest';
import { stepToColoredGlb } from './stepToColoredGlb';

// A 10 x 6 x 1.6 mm board: the body is green (#027f3c) and only its top face is gold (#b49e01).
const pcbStep = resolve(__dirname, '../tests/fixtures/catalog/green-pcb-gold-top.step');
const dir = mkdtempSync(join(tmpdir(), 'kc-coloured-glb-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const sRgbHex = (linear: number[]) => '#' + linear.slice(0, 3).map((c) => {
  const s = c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055;
  return Math.round(s * 255).toString(16).padStart(2, '0');
}).join('');

describe('stepToColoredGlb', () => {
  it('gives uncoloured faces the body colour, and a board the served Y-up board frame', async () => {
    const out = join(dir, 'board.glb');
    await stepToColoredGlb(pcbStep, out, 'pcb-board');
    const root = (await new NodeIO().read(out)).getRoot();
    // Was grey for the five uncoloured faces: a green PCB rendered grey with gold pads.
    expect(root.listMaterials().map((m) => sRgbHex(m.getBaseColorFactor())).sort()).toEqual(['#027f3c', '#b49e01']);
    const [node] = root.listNodes();
    expect(node.getName()).toBe('pcb-board');
    expect(node.getRotation()).toEqual([-Math.SQRT1_2, 0, 0, Math.SQRT1_2]);
    expect(node.getScale()).toEqual([1, 1, 1]); // millimetres, like every served board GLB
    expect(root.getAsset().extras).toEqual({ kernelcad: { axisConvention: 'y-up' } });

    const part = join(dir, 'part.glb');
    await stepToColoredGlb(pcbStep, part, undefined, { '#027f3c': '#1b1b1b', '#ffffff': '#ff0000' });
    const partRoot = (await new NodeIO().read(part)).getRoot();
    expect(partRoot.listMaterials().map((m) => sRgbHex(m.getBaseColorFactor())).sort()).toEqual(['#1b1b1b', '#b49e01']);
    expect(partRoot.listNodes()[0].getRotation()).toEqual([0, 0, 0, 1]);
    expect(partRoot.getAsset().extras).toBeUndefined();
  }, 60_000);
});
