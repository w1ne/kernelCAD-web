// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { lowerScriptScene } from '../../../src/agent/script-runtime/checkInterference';
import { runScript } from '../../../src/composition/runScript';
import { export3mfAsync } from '../../../src/kernel/backends/occt/export3mf';
import { initOcct, meshShapeForExport } from '../../../src/kernel/backends/occt/occtBackend';
import { releaseWorldFrameParts, sceneToWorldFrameParts } from '../../../src/kernel/backends/occt/sceneToWorldFrame';

export function withMixedAttributeQuotes(archive: Uint8Array): Uint8Array {
  const files = unzipSync(archive);
  const path = '3D/3dmodel.model';
  const xml = strFromU8(files[path]);
  const guideTag = /<object (id="\d+") type="model" name="Guide &amp; Seat"/;
  assert(xml.includes('unit="centimeter"'));
  assert(guideTag.test(xml));
  files[path] = strToU8(xml
    .replace('unit="centimeter"', `xmlns:example="urn:kernelcad:fixture" example:note="A > B" unit = 'centimeter'`)
    .replace(guideTag, `<object name="Guide &amp; Seat > id='999'" $1 type="model"`));
  return zipSync(files, { mtime: new Date(2000, 0, 1) });
}

export function withAlternate3mfPayload(archive: Uint8Array): Uint8Array {
  const files = unzipSync(archive);
  const canonicalPath = '3D/3dmodel.model';
  const primaryPath = '3D/primary.model';
  const primary = files[canonicalPath];
  const xml = strFromU8(primary);
  const relationships = strFromU8(files['_rels/.rels']);
  assert(xml.includes('unit="centimeter"') && xml.includes('name="Guide &amp; Seat"'));
  assert(relationships.includes(`Target="/${canonicalPath}"`));
  const alternate = xml.replace('unit="centimeter"', 'unit="millimeter"')
    .replaceAll('name="Guide &amp; Seat"', 'name="Alternate guide"');
  return zipSync({
    ...files,
    '_rels/.rels': strToU8(relationships.replace(`Target="/${canonicalPath}"`, `Target="/${primaryPath}"`)),
    [canonicalPath]: strToU8(alternate),
    [primaryPath]: primary,
  }, { mtime: new Date(2000, 0, 1) });
}

export const guideBuild = {
  componentTransform: '1 0 0 0 1 0 0 0 1 1 0 0',
  itemTransform: '0 1 0 -1 0 0 0 0 1 8 2 1',
};
export const placedGuideTriangleBudget = 1200;

/** Place the guide via a component and keep the pin as an unused resource. */
export function withPlacedGuideBuild(archive: Uint8Array): Uint8Array {
  const files = unzipSync(archive);
  const path = '3D/3dmodel.model';
  const xml = strFromU8(files[path]);
  const guideId = /<object id="(\d+)" type="model" name="Guide &amp; Seat"/.exec(xml)?.[1];
  assert(guideId && xml.includes('</resources>') && /<build>[\s\S]*?<\/build>/.test(xml));
  files[path] = strToU8(xml
    .replace('</resources>', `<object id="99" type="model"><components><component objectid="${guideId}" transform="${guideBuild.componentTransform}"/></components></object></resources>`)
    .replace(/<build>[\s\S]*?<\/build>/, `<build><item objectid="99" transform="${guideBuild.itemTransform}"/></build>`));
  return zipSync(files, { mtime: new Date(2000, 0, 1) });
}

export async function exportNamed3mfFixture({ finePin = false } = {}) {
  const fileName = 'blind-bore-fixture.kcad.ts';
  const code = await readFile(new URL(fileName, import.meta.url), 'utf8');
  await initOcct();
  const { scene, diagnostics } = await lowerScriptScene(await runScript({ code, fileName }));
  assert(scene, JSON.stringify(diagnostics));
  const labels = { Block: 'Guide & Seat', Pin: "Pin's Tip <6 mm>" };
  const parts = sceneToWorldFrameParts(scene);
  try {
    const namedParts = parts.map((part) => {
      assert(part.name === 'Block' || part.name === 'Pin', part.name);
      const named = { ...part, name: labels[part.name] };
      if (!finePin || part.name !== 'Pin') return named;
      const mesh = meshShapeForExport(part.shape.getReplicadShape(), {
        linear: 0.01, relative: true, angularRad: 0.025,
      });
      return { ...named, mesh };
    });
    return await export3mfAsync(namedParts, { format: '3mf', printUnit: 'cm' });
  } finally {
    releaseWorldFrameParts(parts);
  }
}
