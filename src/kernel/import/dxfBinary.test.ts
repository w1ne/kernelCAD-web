// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors

import { describe, expect, it } from 'vitest';
import { parseBinaryDxf } from './dxfBinary';
import { importDxfBytes } from './importDxf';

const SENTINEL = Buffer.from('AutoCAD Binary DXF\r\n\x1a\0', 'ascii');

function pair(code: number, value: string | number): Uint8Array {
  const codeBytes = Buffer.alloc(2);
  codeBytes.writeUInt16LE(code);
  if (typeof value === 'string') return Buffer.concat([codeBytes, Buffer.from(`${value}\0`, 'ascii')]);
  const double = Buffer.alloc(8);
  double.writeDoubleLE(value);
  return Buffer.concat([codeBytes, double]);
}

describe('binary DXF group/value decoding', () => {
  it('reads pre-R13 one-byte group codes and their extended-code escape', () => {
    const bytes = Buffer.concat([
      SENTINEL,
      Buffer.from([0]), Buffer.from('SECTION\0', 'ascii'),
      Buffer.from([2]), Buffer.from('ENTITIES\0', 'ascii'),
      Buffer.from([255, 0x2f, 0x04]), // escaped group code 1071
      Buffer.from([0x2a, 0, 0, 0]), // signed 32-bit value 42
    ]);

    const result = parseBinaryDxf(bytes);
    expect(result.pairs).toEqual([
      { code: 0, value: 'SECTION', line: 1 },
      { code: 2, value: 'ENTITIES', line: 2 },
      { code: 1071, value: '42', line: 3 },
    ]);
    expect(result.byteOffsetsByRecord.get(3)).toBe(41);
  });

  it('decodes 16-bit integer, boolean and binary-chunk value classes in the modern form', () => {
    const group = (code: number, value: Uint8Array): Uint8Array => {
      const codeBytes = Buffer.alloc(2);
      codeBytes.writeUInt16LE(code);
      return Buffer.concat([codeBytes, value]);
    };
    const short = (value: number): Uint8Array => {
      const bytes = Buffer.alloc(2);
      bytes.writeInt16LE(value);
      return bytes;
    };
    const bytes = Buffer.concat([
      SENTINEL,
      group(0, Buffer.from('SECTION\0', 'ascii')),
      group(2, Buffer.from('ENTITIES\0', 'ascii')),
      group(280, short(255)),
      group(281, short(-128)),
      group(290, Buffer.from([1])),
      group(1004, Buffer.from([3, 0xde, 0xad, 0xbe])),
    ]);

    expect(parseBinaryDxf(bytes).pairs.slice(2).map(({ code, value }) => [code, value])).toEqual([
      [280, '255'],
      [281, '-128'],
      [290, '1'],
      [1004, '\u00de\u00ad\u00be'],
    ]);
  });

  it('reports truncated values at the source byte offset', () => {
    const code = Buffer.alloc(2);
    code.writeUInt16LE(10);
    const bytes = Buffer.concat([SENTINEL, code, Buffer.from([0, 0])]);

    expect(() => parseBinaryDxf(bytes)).toThrow(/Binary DXF byte offset 24: truncated group code 10 double/);
  });

  it('maps geometry diagnostics back to the original binary byte offset', () => {
    const bytes = Buffer.concat([
      SENTINEL,
      pair(0, 'SECTION'), pair(2, 'ENTITIES'), pair(0, 'HELIX'),
      pair(0, 'ENDSEC'), pair(0, 'EOF'),
    ]);

    expect(() => importDxfBytes(bytes)).toThrow(/HELIX at byte offset 43: unsupported DXF entity/);
  });

  it('reads the circle radius outside application data and reports its original byte offset', () => {
    const bytes = Buffer.concat([
      SENTINEL, pair(0, 'SECTION'), pair(2, 'ENTITIES'), pair(0, 'CIRCLE'),
      pair(102, '{NOTE'), pair(40, 2), pair(102, '}'),
      pair(10, 5), pair(20, 6), pair(40, -1), pair(0, 'ENDSEC'), pair(0, 'EOF'),
    ]);

    expect(() => importDxfBytes(bytes)).toThrow(/CIRCLE at byte offset 43: radius must be > 0, got -1/);
  });

  it('reports an unclosed application group before the next binary entity', () => {
    const bytes = Buffer.concat([
      SENTINEL, pair(0, 'SECTION'), pair(2, 'ENTITIES'), pair(0, 'CIRCLE'),
      pair(102, '{NOTE'), pair(40, 2),
      pair(0, 'CIRCLE'), pair(10, 5), pair(20, 6), pair(40, 1), pair(0, 'ENDSEC'), pair(0, 'EOF'),
    ]);

    expect(() => importDxfBytes(bytes)).toThrow(/CIRCLE at byte offset 52: unclosed group 102 application data/);
  });
});
