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
