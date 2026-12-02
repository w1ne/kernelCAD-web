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

/** Move the exported meshes into Production model parts with independently scoped IDs. */
export function withProductionBuild(archive: Uint8Array): Uint8Array {
  const files = unzipSync(archive);
  const rootPath = '3D/3dmodel.model';
  const guidePath = '/3D/Objects/guide.model';
  const pinPath = '/3D/Objects/pin.model';
  const xml = strFromU8(files[rootPath]);
  const [guide, pin] = Array.from(xml.matchAll(/<object id="\d+"[^>]*>[\s\S]*?<\/object>/g), ([object]) => object);
  assert(guide?.includes('name="Guide &amp; Seat"') && pin?.includes('name="Pin&apos;s Tip &lt;6 mm&gt;"'));
  const core = 'http://schemas.microsoft.com/3dmanufacturing/core/2015/02';
  const production = 'http://schemas.microsoft.com/3dmanufacturing/production/2015/06';
  const relationship = 'http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel';
  const uuid = (id: number) => `00000000-0000-4000-8000-${String(id).padStart(12, '0')}`;
  const model = (body: string) => `<model unit="centimeter" xmlns="${core}" xmlns:prod="${production}" requiredextensions="prod">${body}</model>`;
  const child = (object: string, id: number) => model(`<resources>${object.replace(/id="\d+"/, `id="1" prod:UUID="${uuid(id)}"`)}</resources><build/>`);
  files[guidePath.slice(1)] = strToU8(child(guide, 1));
  files[pinPath.slice(1)] = strToU8(child(pin, 2));
  files[rootPath] = strToU8(model(`<resources>
    <object id="1" type="model" name="Guide &amp; Seat" prod:UUID="${uuid(3)}"><components>
      <component objectid="1" prod:path="${guidePath}" prod:UUID="${uuid(4)}" transform="${guideBuild.componentTransform}"/>
    </components></object></resources>
    <build prod:UUID="${uuid(5)}">
      <item objectid="1" prod:UUID="${uuid(6)}" transform="${guideBuild.itemTransform}"/>
      <item objectid="1" prod:path="${pinPath}" prod:UUID="${uuid(7)}" transform="1 0 0 0 1 0 0 0 1 -2 2 1"/>
    </build>`));
  files['3D/_rels/3dmodel.model.rels'] = strToU8(`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
    <Relationship Target="${guidePath}" Id="guide" Type="${relationship}"/>
    <Relationship Target="${pinPath}" Id="pin" Type="${relationship}"/>
  </Relationships>`);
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
