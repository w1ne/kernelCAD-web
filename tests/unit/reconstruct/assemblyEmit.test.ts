// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
// The assembly emitter carries names from untrusted files (OBJ / 3MF object
// names, STEP product names, file stems): none of them may end a comment or a
// string literal and run as code.
import { describe, expect, it } from 'vitest';
import { emitAssemblyScript, paramPrefixes } from '../../../src/agent/reconstruct/assemblyEmit';
import { commentText } from '../../../src/agent/reconstruct/emit';

const PART_SCRIPT = `// Reconstructed from x.
// banner

const length = param('length', 10, { min: 2.5, max: 40 });

const body = box(length, 5, 5);

return body;
`;

function emit(over: { sourceName?: string; assemblyName?: string; partSource?: string; stlPath?: string; note?: string }): string {
  return emitAssemblyScript({
    assemblyName: over.assemblyName ?? 'asm',
    sourceName: over.sourceName ?? 'asm.obj',
    verdictLine: '2 parts.',
    parts: [
      { status: 'parametric', name: 'lid', sourceName: over.partSource ?? 'Lid', script: PART_SCRIPT, note: 'extrude body.' },
      { status: 'mesh-fallback', name: 'grip', sourceName: 'Grip', stlPath: over.stlPath ?? './asm.parts/grip.stl', note: over.note ?? 'organic.' },
    ],
    fits: [],
    relationships: [],
    prefixes: paramPrefixes([{ name: 'lid', params: ['length'] }, { name: 'grip', params: [] }]),
  });
}

/** Lines of the script that are not comments or blank: the code that runs. */
const codeLines = (script: string) => script.split(/\r\n|\r|\n|\u2028|\u2029/).filter((l) => l.trim() !== '' && !l.trim().startsWith('//'));

describe('emitAssemblyScript escaping', () => {
  it('keeps a line break in a source object name, file name or reason inside its comment', () => {
    const payload = 'throw new Error("INJECTED")';
    for (const bad of [`Lid\n${payload}`, `Lid\r${payload}`, `Lid\u2028${payload}`, `Lid\r\n${payload}`]) {
      const script = emit({ partSource: bad, sourceName: `scene\n${payload}.obj`, note: `failed\n${payload}` });
      expect(codeLines(script).some((l) => l.includes('INJECTED'))).toBe(false);
    }
  });

  it('writes the assembly name and the STL path as JSON string literals', () => {
    const script = emit({ assemblyName: "john's bracket", stlPath: "./john's bracket.parts/grip.stl" });
    expect(script).toContain(`const asm = assembly("john's bracket");`);
    expect(script).toContain(`asm.part("grip", await lib.fromSTL("./john's bracket.parts/grip.stl"));`);
    const quoted = emit({ assemblyName: 'a"b\\c', stlPath: './a"b\\c.parts/grip.stl' });
    expect(quoted).toContain(`assembly(${JSON.stringify('a"b\\c')})`);
    expect(quoted).toContain(`lib.fromSTL(${JSON.stringify('./a"b\\c.parts/grip.stl')})`);
  });

  it('commentText replaces control characters and JS line terminators', () => {
    expect(commentText('a\nb\rc\u2028d\u2029e\u0000f\u0085g')).toBe('a b c d e f g');
    expect(commentText("Clevis.001 (john's)")).toBe("Clevis.001 (john's)");
  });
});

describe('emitAssemblyScript fits', () => {
  const part = (name: string, params: Array<[string, number]>) => ({
    status: 'parametric' as const,
    name,
    sourceName: name,
    script: `// banner\n\n${params.map(([p, v]) => `const ${p} = param('${p}', ${v}, { min: 0, max: 100 });`).join('\n')}\n\nreturn box(1, 1, 1);\n`,
    note: 'extrude body.',
  });
  const parts = [part('clevis', [['boreDiameter', 6.2]]), part('link', [['boreDiameter', 6.2]]), part('pin', [['radius', 3], ['height', 50]])];
  const prefixes = paramPrefixes(parts.map((p) => ({ name: p.name, params: p.name === 'pin' ? ['radius', 'height'] : ['boreDiameter'] })));
  const leader = { name: 'fit1Clearance', kind: 'round-follows-hole' as const, holePart: 'clevis', holeParam: 'boreDiameter', roundPart: 'pin', roundParam: 'radius', value: 0.1 };
  const follower = { name: 'fit2Clearance', kind: 'hole-follows-round' as const, holePart: 'link', holeParam: 'boreDiameter', roundPart: 'pin', roundParam: 'radius', value: 0.1 };

  it('drives a follower bore from the fit-driven pin radius and does not hoist its param', () => {
    const script = emitAssemblyScript({ assemblyName: 'asm', sourceName: 'asm.obj', verdictLine: '3 parts.', parts, fits: [leader, follower], relationships: [], prefixes });
    expect(script).toContain('  const boreDiameter = clevis_boreDiameter.divide(2).subtract(fit1Clearance).add(fit2Clearance).multiply(2); // fit2Clearance: follows pin.radius');
    expect(script).toContain('  const radius = clevis_boreDiameter.divide(2).subtract(fit1Clearance); // fit1Clearance: follows clevis.boreDiameter');
    expect(script).not.toMatch(/param\("link_boreDiameter"/);
    expect(script).not.toMatch(/param\("pin_radius"/);
    expect(script).toMatch(/param\("clevis_boreDiameter", 6\.2,/);
    expect(script).toContain('const fit2Clearance = param("fit2Clearance", 0.1, { min: 0, max: 1 }); // radial clearance of pin in link.boreDiameter, link.boreDiameter follows pin.radius');
  });

  it('drives a follower bore from a free round param when the round has no leader fit', () => {
    const script = emitAssemblyScript({ assemblyName: 'asm', sourceName: 'asm.obj', verdictLine: '3 parts.', parts, fits: [follower], relationships: [], prefixes });
    expect(script).toContain('  const boreDiameter = pin_radius.add(fit2Clearance).multiply(2); // fit2Clearance: follows pin.radius');
    expect(script).toMatch(/param\("pin_radius", 3,/);
  });
});
