// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
//
// Rebuild the small binary DXF geometry fixture used by fromVectorFormats.test.ts.
// This deliberately covers only the DXF group-code value types present in the
// fixture; it is not a product DXF writer.

import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const pairs = [
  [0, 'SECTION'], [2, 'HEADER'],
  [9, '$ACADVER'], [1, 'AC1027'],
  [9, '$INSUNITS'], [70, 4],
  [0, 'ENDSEC'],
  [0, 'SECTION'], [2, 'ENTITIES'],
  [0, 'LWPOLYLINE'], [90, 4], [70, 1],
  [10, 0], [20, 0],
  [10, 30], [20, 0],
  [10, 30], [20, 20],
  [10, 0], [20, 20],
  [0, 'CIRCLE'], [10, 15], [20, 10], [40, 3],
  [0, 'ENDSEC'], [0, 'EOF'],
];

function encodePair([code, value]) {
  const group = Buffer.alloc(2);
  group.writeUInt16LE(code);

  let payload;
  if ([0, 1, 2, 9].includes(code)) {
    payload = Buffer.from(`${value}\0`, 'ascii');
  } else if (code === 70) {
    payload = Buffer.alloc(2);
    payload.writeInt16LE(value);
  } else if (code === 90) {
    payload = Buffer.alloc(4);
    payload.writeInt32LE(value);
  } else if ([10, 20, 40].includes(code)) {
    payload = Buffer.alloc(8);
    payload.writeDoubleLE(value);
  } else {
    throw new Error(`fixture has no binary value encoder for group code ${code}`);
  }

  return Buffer.concat([group, payload]);
}

const sentinel = Buffer.from('AutoCAD Binary DXF\r\n\x1a\0', 'ascii');
const bytes = Buffer.concat([sentinel, ...pairs.map(encodePair)]);
await writeFile(fileURLToPath(new URL('./round-plate.dxf', import.meta.url)), bytes);
