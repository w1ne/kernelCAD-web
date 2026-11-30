// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
//
// Binary DXF group/value decoder. Geometry interpretation remains in
// importDxf.ts so ASCII and binary inputs share one contour and unit path.

import { DxfParseError, type Pair } from './dxfPairs';

const SENTINEL = new TextEncoder().encode('AutoCAD Binary DXF\r\n\x1a\0');
const LATIN1 = new TextDecoder('latin1');

export interface BinaryDxfPairs {
  pairs: Pair[];
  /** Maps the parser's record index to the original byte address. */
  byteOffsetsByRecord: ReadonlyMap<number, number>;
}

export function isBinaryDxf(bytes: Uint8Array): boolean {
  if (bytes.length < SENTINEL.length) return false;
  return SENTINEL.every((value, index) => bytes[index] === value);
}

export function parseBinaryDxf(bytes: Uint8Array): BinaryDxfPairs {
  if (!isBinaryDxf(bytes)) {
    throw new DxfParseError('not-dxf', 'DXF payload is missing the binary DXF sentinel.');
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const usesTwoByteCodes = bytes[SENTINEL.length + 1] === 0;
  const pairs: Pair[] = [];
  const byteOffsetsByRecord = new Map<number, number>();
  let offset = SENTINEL.length;

  while (offset < bytes.length) {
    const recordOffset = offset;
    const code = readGroupCode(view, bytes.length, usesTwoByteCodes, () => offset, value => { offset = value; });
    const type = valueType(code);
    const value = readValue(view, bytes.length, type, code, () => offset, value => { offset = value; });
    const line = pairs.length + 1;
    pairs.push({ code, value, line });
    byteOffsetsByRecord.set(line, recordOffset);
  }

  if (pairs.length === 0) {
    throw new DxfParseError('not-dxf', 'Binary DXF payload contains no group-code/value pairs.');
  }
  return { pairs, byteOffsetsByRecord };
}

type ValueType = 'string' | 'double' | 'byte' | 'short' | 'long' | 'int64' | 'boolean' | 'binary';

type CodeRange = readonly [number, number];

const VALUE_TYPES: readonly { type: ValueType; ranges: readonly CodeRange[]; codes?: readonly number[] }[] = [
  { type: 'string', ranges: [[0, 9], [100, 102], [300, 309], [320, 369], [390, 399], [410, 419], [430, 439], [470, 481], [1000, 1003], [1005, 1009]], codes: [105, 999] },
  { type: 'binary', ranges: [[310, 319]], codes: [1004] },
  { type: 'double', ranges: [[10, 59], [110, 149], [210, 239], [460, 469], [1010, 1059]] },
  { type: 'byte', ranges: [[280, 289]] },
  { type: 'short', ranges: [[60, 79], [170, 179], [270, 279], [370, 389], [400, 409], [1060, 1070]] },
  { type: 'long', ranges: [[90, 99], [420, 429], [440, 459]], codes: [1071] },
  { type: 'int64', ranges: [[160, 169]] },
  { type: 'boolean', ranges: [[290, 299]] },
];

function valueType(code: number): ValueType {
  for (const group of VALUE_TYPES) {
    if (group.codes?.includes(code) || hasRange(code, group.ranges)) return group.type;
  }
  throw new DxfParseError('malformed-entity', `Binary DXF uses unclassified group code ${code}.`);
}

function hasRange(code: number, ranges: readonly CodeRange[]): boolean {
  for (const [min, max] of ranges) {
    if (inRange(code, min, max)) return true;
  }
  return false;
}

function readGroupCode(
  view: DataView,
  length: number,
  twoByte: boolean,
  offset: () => number,
  setOffset: (next: number) => void,
): number {
  const start = offset();
  const width = twoByte ? 2 : 1;
  ensureAvailable(start, width, length, 'group code');
  let code: number;
  if (twoByte) {
    code = view.getUint16(start, true);
  } else {
    code = view.getUint8(start);
    if (code === 255) {
      ensureAvailable(start, 3, length, 'extended group code');
      code = view.getUint16(start + 1, true);
      setOffset(start + 3);
      return code;
    }
  }
  setOffset(start + width);
  return code;
}

function readValue(
  view: DataView,
  length: number,
  type: ValueType,
  code: number,
  offset: () => number,
  setOffset: (next: number) => void,
): string {
  if (type === 'string') return readString(view, length, code, offset, setOffset);
  if (type === 'binary') return readBinaryChunk(view, length, code, offset, setOffset);
  return readScalar(view, length, type, code, offset, setOffset);
}

function readString(
  view: DataView,
  length: number,
  code: number,
  offset: () => number,
  setOffset: (next: number) => void,
): string {
  const start = offset();
  let end = start;
  while (end < length && view.getUint8(end) !== 0) end++;
  if (end === length) throw byteError(start, `group code ${code} string is missing its NUL terminator`);
  setOffset(end + 1);
  return LATIN1.decode(new Uint8Array(view.buffer, view.byteOffset + start, end - start));
}

function readBinaryChunk(
  view: DataView,
  length: number,
  code: number,
  offset: () => number,
  setOffset: (next: number) => void,
): string {
  const start = offset();
  ensureAvailable(start, 1, length, `group code ${code} chunk length`);
  const size = view.getUint8(start);
  ensureAvailable(start + 1, size, length, `group code ${code} binary chunk`);
  setOffset(start + 1 + size);
  return LATIN1.decode(new Uint8Array(view.buffer, view.byteOffset + start + 1, size));
}

function readScalar(
  view: DataView,
  length: number,
  type: Exclude<ValueType, 'string' | 'binary'>,
  code: number,
  offset: () => number,
  setOffset: (next: number) => void,
): string {
  const start = offset();
  const width = scalarWidth(type);
  ensureAvailable(start, width, length, `group code ${code} ${type}`);
  setOffset(start + width);
  return scalarText(view, start, type, code);
}

function scalarWidth(type: Exclude<ValueType, 'string' | 'binary'>): number {
  switch (type) {
    case 'byte':
    case 'boolean': return 1;
    case 'short': return 2;
    case 'long': return 4;
    case 'double':
    case 'int64': return 8;
  }
}

function scalarText(
  view: DataView,
  start: number,
  type: Exclude<ValueType, 'string' | 'binary'>,
  code: number,
): string {
  switch (type) {
    case 'byte': return String(view.getUint8(start));
    case 'boolean': return booleanText(view.getUint8(start), start, code);
    case 'short': return String(view.getInt16(start, true));
    case 'long': return String(view.getInt32(start, true));
    case 'int64': return view.getBigInt64(start, true).toString();
    case 'double': return String(view.getFloat64(start, true));
  }
}

function booleanText(value: number, start: number, code: number): string {
  if (value > 1) throw byteError(start, `group code ${code} boolean value must be 0 or 1, got ${value}`);
  return String(value);
}

function ensureAvailable(start: number, size: number, length: number, what: string): void {
  if (start + size > length) throw byteError(start, `truncated ${what}`);
}

function byteError(offset: number, message: string): DxfParseError {
  return new DxfParseError('malformed-entity', `Binary DXF byte offset ${offset}: ${message}.`);
}

function inRange(value: number, min: number, max: number): boolean {
  return value >= min && value <= max;
}
