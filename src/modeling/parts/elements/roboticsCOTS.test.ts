// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors

import { beforeAll, describe, expect, it } from 'vitest';
import { initOcct } from '../../../kernel/backends/occt/occtBackend';
import { KernelError } from '../../../shared/intent/kernelError';
import { findPartHost } from '../findPart';
import { elementFamilySpecs, elementSolid, resolveElement, ROBOTICS_COTS_FAMILIES } from './registry';
import { searchElementLibrary } from './search';
import { elementRecord } from './types';

const HEX_Y = (acrossFlats: number) => (acrossFlats * 2) / Math.sqrt(3);

const CASES = [
  { family: 'robot-wheel', size: 'TT-65x24', box: [65, 65, 24],
    names: ['bore-front', 'bore-rear', 'rim-front', 'rim-rear', 'ground-contact'] },
  { family: 'robot-wheel', size: 'omni-60mm', box: [60, 60, 22],
    names: ['bore-front', 'bore-rear', 'rim-front', 'rim-rear', 'ground-contact'] },
  { family: 'ball-caster', size: 'pololu-3-8', box: [22, 13, 10],
    names: ['mount-flange', 'mount-hole-1', 'mount-hole-2', 'ball-bottom', 'ground-contact'] },
  { family: 'hex-standoff', size: 'M3-FF', lengthMm: 20, box: [5.5, HEX_Y(5.5), 20],
    names: ['top-face', 'bottom-face', 'top-thread', 'bottom-thread'] },
  { family: 'hex-standoff', size: 'M2.5-MF', lengthMm: 15, box: [5, HEX_Y(5), 21],
    names: ['top-face', 'bottom-face', 'top-thread', 'bottom-thread', 'stud-tip'] },
  { family: 'motor-bracket', size: 'NEMA17', box: [43, 40, 48],
    names: ['motor-mount-face', 'motor-hole-1', 'motor-hole-2', 'base-mount-face', 'base-hole-1', 'base-hole-2'] },
  { family: 'battery-holder', size: '18650-2S', box: [77, 41, 16],
    names: ['base-mount', 'mount-hole-1', 'mount-hole-2', 'wire-exit'] },
  { family: 'flanged-hub', size: 'TT', box: [20, 20, 9],
    names: ['flange-face', 'shaft-bore', 'mount-hole-1', 'mount-hole-2', 'mount-hole-3', 'mount-hole-4'] },
] as const;

describe('robotics and maker COTS element families', () => {
  beforeAll(async () => { await initOcct(); }, 60_000);

  it('resolves representative sizes to OCCT solids with nominal bounds and named connectors', () => {
    for (const testCase of CASES) {
      const part = resolveElement(testCase);
      const solid = elementSolid(part);
      expect(solid.volume(), part.id).toBeGreaterThan(0);
      const bounds = solid.boundingBox();
      for (let axis = 0; axis < 3; axis += 1) {
        expect(bounds.max[axis]! - bounds.min[axis]!, `${part.id} axis ${axis}`).toBeCloseTo(testCase.box[axis]!, 1);
      }
      expect(part.connectors.map((connector) => connector.name)).toEqual(testCase.names);
    }
  }, 120_000);

  it('keeps every stocked size of the six families a single connected positive-volume solid', () => {
    let checked = 0;
    for (const spec of elementFamilySpecs().filter((s) => (ROBOTICS_COTS_FAMILIES as readonly string[]).includes(s.family))) {
      for (const size of Object.keys(spec.sizes)) {
        const solid = elementSolid(resolveElement({ family: spec.family, size }));
        expect(solid.solidComponents().length, `${spec.family}:${size}`).toBe(1);
        expect(solid.volume(), `${spec.family}:${size}`).toBeGreaterThan(0);
        checked += 1;
      }
    }
    expect(checked).toBe(27);
  }, 120_000);

  it('places mate datums on the real interfaces', () => {
    const at = (family: string, size: string, name: string, lengthMm?: number) =>
      resolveElement({ family, size, ...(lengthMm === undefined ? {} : { lengthMm }) })
        .connectors.find((connector) => connector.name === name)!;
    expect(at('robot-wheel', 'TT-65x24', 'ground-contact')).toMatchObject({ origin: [0, -32.5, 12], normal: [0, -1, 0] });
    expect(at('robot-wheel', 'TT-65x24', 'bore-rear')).toMatchObject({ type: 'axis', origin: [0, 0, 24], axis: [0, 0, 1] });
    expect(at('ball-caster', 'pololu-1-2', 'mount-flange')).toMatchObject({ origin: [0, 0, 12.7], normal: [0, 0, 1] });
    expect(at('ball-caster', 'pololu-1-2', 'mount-hole-2')).toMatchObject({ origin: [11, 0, 12.7] });
    expect(at('hex-standoff', 'M3-MF', 'top-face', 25)).toMatchObject({ origin: [0, 0, 25], normal: [0, 0, 1] });
    expect(at('hex-standoff', 'M3-MF', 'stud-tip', 25)).toMatchObject({ origin: [0, 0, -6], normal: [0, 0, -1] });
    // NEMA 17: 31 mm square pattern centred on the motor axis.
    expect(at('motor-bracket', 'NEMA17', 'motor-hole-1')).toMatchObject({ origin: [-15.5, 0, 9.5], axis: [0, -1, 0] });
    expect(at('motor-bracket', 'NEMA17', 'motor-mount-face')).toMatchObject({ origin: [0, 0, 25], normal: [0, -1, 0] });
    expect(at('battery-holder', 'AA-4S', 'wire-exit')).toMatchObject({ origin: [32, 0, 7.5], normal: [1, 0, 0] });
    const hole = at('flanged-hub', '5mm', 'mount-hole-1');
    expect(Math.hypot(hole.origin[0], hole.origin[1])).toBeCloseTo(6.35, 3);
    expect(at('flanged-hub', '5mm', 'shaft-bore')).toMatchObject({ type: 'axis', axis: [0, 0, 1] });
  });

  it('copies complete vendor-agnostic sourcing onto every resolved PartRecord', () => {
    const vendors = new Set<string>();
    for (const family of ROBOTICS_COTS_FAMILIES) {
      const spec = elementFamilySpecs().find((s) => s.family === family)!;
      for (const size of Object.keys(spec.sizes)) {
        const { attributes } = elementRecord(resolveElement({ family, size }));
        expect(typeof attributes.vendor, `${family}:${size}`).toBe('string');
        expect(String(attributes.buy_url)).toMatch(/^https:\/\//);
        expect(attributes.moq).toBeGreaterThanOrEqual(1);
        expect(String(attributes.provenance).length).toBeGreaterThan(0);
        if (attributes.mpn !== undefined) {
          expect(String(attributes.mpn)).not.toMatch(/\s/);
        }
        vendors.add(String(attributes.vendor));
      }
    }
    expect([...vendors].sort()).toEqual(['AliExpress', 'Amazon', 'DigiKey', 'McMaster-Carr', 'Pololu', 'RobotShop']);
    expect(elementRecord(resolveElement({ family: 'ball-caster', size: 'pololu-3-8' })).attributes)
      .toMatchObject({ vendor: 'Pololu', sku: '951', mpn: '951', buy_url: 'https://www.pololu.com/product/951', moq: 1 });
    expect(elementRecord(resolveElement({ family: 'battery-holder', size: 'AA-4S' })).attributes)
      .toMatchObject({ vendor: 'DigiKey', sku: '36-2478-ND', mpn: '2478', moq: 1 });
    expect(elementRecord(resolveElement({ family: 'linear-bearing', size: 'LM8UU' })).attributes.vendor).toBeUndefined();
  });

  it('bounds standoff length and rejects unknown sizes as invalidArgs', () => {
    expect(resolveElement({ family: 'hex-standoff', size: 'M3-FF' }).lengthMm).toBe(10);
    for (const lengthMm of [2, 101]) {
      expect(() => resolveElement({ family: 'hex-standoff', size: 'M3-FF', lengthMm })).toThrow(KernelError);
    }
    expect(() => resolveElement({ family: 'motor-bracket', size: 'NEMA23' })).toThrow(KernelError);
    expect(() => resolveElement({ family: 'robot-wheel', size: 'TT-65x24', lengthMm: 10 })).toThrow(KernelError);
  });

  it('find_part resolves maker queries to the right family, size and length', async () => {
    const examples = [
      ['65x24 TT wheel', 'robot-wheel', 'TT-65x24', undefined],
      ['metal ball caster', 'ball-caster', 'metal-15mm', undefined],
      ['M3x20 standoff', 'hex-standoff', 'M3-FF', 20],
      ['M3 standoff 20', 'hex-standoff', 'M3-FF', 20],
      ['M3 female-female standoff 20mm', 'hex-standoff', 'M3-FF', 20],
      ['M2.5 standoff 15mm', 'hex-standoff', 'M2.5-FF', 15],
      ['M3 male-female standoff 12mm', 'hex-standoff', 'M3-MF', 12],
      ['N20 motor bracket', 'motor-bracket', 'N20', undefined],
      ['NEMA17 motor bracket hole pattern', 'motor-bracket', 'NEMA17', undefined],
      ['18650 battery holder', 'battery-holder', '18650-1S', undefined],
      ['5mm flanged hub', 'flanged-hub', '5mm', undefined],
    ] as const;
    for (const [query, family, size, lengthMm] of examples) {
      const result = await findPartHost(query, { source: 'local' });
      const match = result.results.find((record) => record.family === family);
      expect(match, query).toBeDefined();
      expect(match?.attributes.size, query).toBe(size);
      expect(typeof match?.attributes.vendor, query).toBe('string');
      if (lengthMm !== undefined) expect(match?.attributes.lengthMm, query).toBe(lengthMm);
    }
  });

  it('keeps generic size tokens and category filters from leaking robotics rows', () => {
    expect(searchElementLibrary('DIN 912 M5x16')).toEqual([]);
    expect(searchElementLibrary('5 mm').map((record) => record.family)).toEqual(['shaft-collar']);
    expect(searchElementLibrary('button head TT')).toEqual([]);
    expect(searchElementLibrary('M3x200 standoff')).toEqual([]);
    expect(searchElementLibrary('M4x20 standoff')).toEqual([]);
    expect(searchElementLibrary('flanged hub 15mm')).toEqual([]);
    expect(searchElementLibrary('flanged hub 13mm')).toEqual([]);
    expect(searchElementLibrary('M3x20 standoff', { category: 'fastener' })).toHaveLength(1);
    expect(searchElementLibrary('M3x20 standoff', { category: 'robotics' })).toEqual([]);
    expect(searchElementLibrary('omni wheel 60mm', { category: 'robotics' }).map((r) => r.attributes.size)).toEqual(['omni-60mm']);
  });
});
