// SPDX-License-Identifier: MIT
import { resolve } from 'node:path';
import { expect, it } from 'vitest';
import { buildModelFromFile } from '../../../src/modeling/buildModel';
import { checkGeometryQuality } from '../../../src/modeling/runtime/geometryQuality';

it('builds the showcase carousel drum without tiny engraving faces or short edges', async () => {
  const model = await buildModelFromFile({ file: resolve('examples/spice-dispenser-carousel.kcad.ts') });
  const part = model.records.find(record => record.kind === 'assemblyPart' && record.metadata?.partName === 'drum');
  const drum = part && model.shapes.get(part.id);
  if (!part || !drum) throw new Error('Showcase assembly did not build its drum');

  expect(checkGeometryQuality(drum, part.id)).toMatchObject({
    ok: true,
    tinyFaces: [],
    shortEdges: [],
  });
});
