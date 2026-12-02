// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { lowerScriptScene } from '../../../src/agent/script-runtime/checkInterference';
import { runScript } from '../../../src/composition/runScript';
import { export3mfAsync } from '../../../src/kernel/backends/occt/export3mf';
import { initOcct } from '../../../src/kernel/backends/occt/occtBackend';
import { releaseWorldFrameParts, sceneToWorldFrameParts } from '../../../src/kernel/backends/occt/sceneToWorldFrame';

export async function exportNamed3mfFixture() {
  const fileName = 'blind-bore-fixture.kcad.ts';
  const code = await readFile(new URL(fileName, import.meta.url), 'utf8');
  await initOcct();
  const { scene, diagnostics } = await lowerScriptScene(await runScript({ code, fileName }));
  assert(scene, JSON.stringify(diagnostics));
  const labels = { Block: 'Guide & Seat', Pin: "Pin's Tip <6 mm>" };
  const parts = sceneToWorldFrameParts(scene).map((part) => {
    assert(part.name === 'Block' || part.name === 'Pin', part.name);
    return { ...part, name: labels[part.name] };
  });
  try {
    return await export3mfAsync(parts, { format: '3mf', printUnit: 'cm' });
  } finally {
    releaseWorldFrameParts(parts);
  }
}
