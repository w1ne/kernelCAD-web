// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
// src/agent/catalog/buildCatalog.ts
//
// Build the asset catalog index from `catalog/kits/<kit>/<id>.py` (build123d,
// required for new assets) and `catalog/kits/<kit>/<id>.kcad.ts` (legacy):
// evaluate each source for its declared metadata, knobs and presets, export it
// as a low-poly GLB inside its triangle budget, and record what the file
// measures.

import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, join, relative } from 'node:path';
import { runScript } from '../../composition/runScript';
import { runAndExport } from '../script-runtime/export';
import { resetOcct } from '../../kernel/backends/occt/occtBackend';
import {
  CatalogAssetSchema,
  CatalogIndexSchema,
  CatalogKitFileSchema,
  type CatalogAsset,
  type CatalogIndex,
  type CatalogParam,
  type CatalogPaletteZone,
} from '../../shared/assets/catalogSchema';
import type { ParamEntry } from '../../shared/runtime/paramTable';
import { AssetMetadataInputSchema, type AssetMetadata, type AssetRig } from '../../shared/assets/assetSchema';
import { catalogSourceId, catalogSourceLanguage } from '../../shared/assets/catalogSource';
import { evalBuild123dCatalogAsset } from './build123dCatalogAsset';

interface GlbKernelcadExtras {
  stats: {
    triangles: number;
    sizeM: [number, number, number];
    minUpM: number;
    materials?: number;
    drawCalls?: number;
    parts?: number;
    hasRig?: boolean;
    hasIk?: boolean;
  };
  palette?: Array<{ name: string; color: string; parts: string[] }>;
  rig?: AssetRig;
}

export class CatalogBuildError extends Error {}

/** Every kit directory id under `<repoRoot>/catalog/kits`, sorted. */
export function listCatalogKitIds(repoRoot: string): string[] {
  const kitsDir = join(repoRoot, 'catalog', 'kits');
  return readdirSync(kitsDir).filter((name) => statSync(join(kitsDir, name)).isDirectory()).sort();
}

/**
 * Catalog sources of one kit, as sorted repo-relative paths: the `.py` and
 * `.kcad.ts` files directly inside `catalog/kits/<kit>/`. Files in deeper
 * folders (demo and check scripts) are not assets.
 */
export function listCatalogSources(repoRoot: string, kitId: string): string[] {
  const kitDir = join(repoRoot, 'catalog', 'kits', kitId);
  const files = readdirSync(kitDir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && catalogSourceId(entry.name) !== undefined)
    .map((entry) => entry.name)
    .sort();
  const ids = files.map((file) => catalogSourceId(file));
  const clash = ids.find((id, index) => ids.indexOf(id) !== index);
  if (clash !== undefined) {
    throw new CatalogBuildError(`catalog/kits/${kitId}: asset '${clash}' has both a .py and a .kcad.ts source; keep one.`);
  }
  return files.map((file) => relative(repoRoot, join(kitDir, file)));
}

/**
 * Build the kits under `<repoRoot>/catalog/kits`: all of them, or only
 * `onlyKits` (used to split the full-catalog freshness check across runners).
 */
export async function buildCatalogIndex(repoRoot: string, onlyKits?: readonly string[]): Promise<CatalogIndex> {
  const kitsDir = join(repoRoot, 'catalog', 'kits');
  const kitIds = listCatalogKitIds(repoRoot).filter((id) => onlyKits === undefined || onlyKits.includes(id));
  const kits: CatalogIndex['kits'] = [];
  const assets: CatalogAsset[] = [];
  for (const [kitIndex, kitId] of kitIds.entries()) {
    const kitDir = join(kitsDir, kitId);
    const kitFile = CatalogKitFileSchema.parse(JSON.parse(readFileSync(join(kitDir, 'kit.json'), 'utf8')));
    const kitAssets: CatalogAsset[] = [];
    for (const source of listCatalogSources(repoRoot, kitId)) {
      kitAssets.push(await buildCatalogAsset(repoRoot, source));
    }
    kits.push({ id: kitId, ...kitFile, assets: kitAssets.map((asset) => asset.id) });
    assets.push(...kitAssets);

    // Asset export allocates substantial native geometry state. The catalog
    // retains only serialized metadata and GLB-derived stats, so reset OCCT
    // between kits to keep full-catalog builds bounded as the library grows.
    if (kitIndex < kitIds.length - 1) await resetOcct();
  }
  const duplicate = assets.find((asset, index) => assets.findIndex((other) => other.id === asset.id) !== index);
  if (duplicate !== undefined) throw new CatalogBuildError(`duplicate catalog asset id '${duplicate.id}'.`);
  return CatalogIndexSchema.parse({ schemaVersion: 1, kits, assets });
}

/** Evaluate and export one catalog source (path relative to the repo root). */
export async function buildCatalogAsset(repoRoot: string, source: string): Promise<CatalogAsset> {
  return (await buildCatalogAssetWithGlb(repoRoot, source)).asset;
}

/** As {@link buildCatalogAsset}, also returning the low-poly GLB bytes. */
export async function buildCatalogAssetWithGlb(
  repoRoot: string,
  source: string,
): Promise<{ asset: CatalogAsset; glb: Uint8Array }> {
  const absolute = join(repoRoot, source);
  const code = readFileSync(absolute, 'utf8');
  const fileName = basename(source);
  const scriptDir = dirname(absolute);
  const id = catalogSourceId(fileName);
  if (id === undefined) throw new CatalogBuildError(`${source}: a catalog source must end with .py or .kcad.ts.`);
  const kit = basename(scriptDir);
  const built = catalogSourceLanguage(fileName) === 'build123d'
    ? await evaluateBuild123d(repoRoot, source, id, kit)
    : await evaluateKcad(source, { code, fileName, scriptDir }, id, kit);
  const { meta, params } = built;

  const asset = CatalogAssetSchema.parse({
    id,
    kit,
    title: meta.title ?? id,
    description: meta.description ?? '',
    category: meta.category,
    origin: meta.origin ?? 'base',
    tags: meta.tags ?? [],
    compat: meta.compat ?? [],
    license: meta.license,
    source,
    sourceSha256: createHash('sha256').update(code).digest('hex'),
    triangleBudget: meta.triangleBudget,
    params,
    presets: built.presets,
    ...(built.rig === undefined ? {} : { rig: built.rig }),
    stats: built.stats,
    palette: built.palette.map((zone) => paletteZone(zone, params)),
    ...(existsSync(join(repoRoot, 'catalog', 'kits', kit, 'previews', `${id}.png`))
      ? { preview: `/assets/${kit}-${id}.png` }
      : {}),
  });
  return { asset, glb: built.glb };
}

/** What either source language yields for one catalog row. */
interface EvaluatedSource {
  meta: CatalogMeta;
  params: CatalogParam[];
  presets: Record<string, unknown>;
  rig?: AssetRig;
  stats: { triangles: number; sizeM: [number, number, number]; minUpM: number; materials: number };
  palette: Array<{ name: string; color: string; parts: string[] }>;
  glb: Uint8Array;
}

async function evaluateKcad(
  source: string,
  script: { code: string; fileName: string; scriptDir: string },
  id: string,
  kit: string,
): Promise<EvaluatedSource> {
  const run = await runScript(script);
  const meta = requireCatalogMeta(source, run.session.assetMetadata, id, kit);
  const glb = await exportLowPoly(source, script, meta.triangleBudget);
  return {
    meta,
    params: run.paramTable.list().map(catalogParam),
    presets: run.session.assetPresets ?? {},
    rig: glb.extras.rig,
    stats: {
      triangles: glb.extras.stats.triangles,
      sizeM: glb.extras.stats.sizeM,
      minUpM: glb.extras.stats.minUpM,
      materials: glb.materials,
    },
    palette: glb.extras.palette ?? [],
    glb: glb.bytes,
  };
}

async function evaluateBuild123d(repoRoot: string, source: string, id: string, kit: string): Promise<EvaluatedSource> {
  const output = await evalBuild123dCatalogAsset(repoRoot, source).catch((err: unknown) => {
    throw new CatalogBuildError(`${source}: ${err instanceof Error ? err.message : String(err)}`);
  });
  const { result } = output;
  const parsed = result.meta === null ? undefined : AssetMetadataInputSchema.safeParse(result.meta);
  if (parsed !== undefined && !parsed.success) {
    const detail = parsed.error.issues.map((issue) => `meta.${issue.path.join('.')}: ${issue.message}`).join('; ');
    throw new CatalogBuildError(`${source}: ${detail}.`);
  }
  const meta = requireCatalogMeta(source, parsed === undefined ? undefined : { schemaVersion: 1, ...parsed.data }, id, kit);
  if (result.stats.triangles > meta.triangleBudget) {
    throw new CatalogBuildError(
      `${source}: low-poly GLB has ${result.stats.triangles} triangles, above triangleBudget ${meta.triangleBudget}.`,
    );
  }
  return {
    meta,
    params: result.params,
    presets: result.presets,
    stats: {
      triangles: result.stats.triangles,
      sizeM: result.stats.sizeM,
      minUpM: result.stats.minUpM,
      materials: result.stats.materials,
    },
    palette: result.palette,
    glb: output.glb,
  };
}

type CatalogMeta = AssetMetadata & { category: NonNullable<AssetMetadata['category']>; triangleBudget: number };

function requireCatalogMeta(source: string, meta: AssetMetadata | undefined, id: string, kit: string): CatalogMeta {
  const problems = meta === undefined
    ? ['declare meta({ ... }) with name, kit, category and triangleBudget']
    : [
      meta.name === id ? undefined : `meta.name '${String(meta.name)}' must equal the file name '${id}'`,
      meta.kit === kit ? undefined : `meta.kit '${String(meta.kit)}' must equal the kit folder '${kit}'`,
      meta.category === undefined ? 'meta.category is required' : undefined,
      meta.triangleBudget === undefined ? 'meta.triangleBudget is required' : undefined,
    ].filter((problem): problem is string => problem !== undefined);
  if (problems.length > 0) throw new CatalogBuildError(`${source}: ${problems.join('; ')}.`);
  return meta as CatalogMeta;
}

async function exportLowPoly(
  source: string,
  script: { code: string; fileName: string; scriptDir: string },
  maxTriangles: number,
): Promise<{ extras: GlbKernelcadExtras; materials: number; bytes: Uint8Array }> {
  const exported = await runAndExport({
    ...script,
    format: 'glb',
    options: { format: 'glb', style: 'lowpoly', lowpoly: { maxTriangles } },
  });
  const errors = exported.diagnostics.filter((d) => d.severity === 'error');
  if (errors.length > 0 || exported.bytes.byteLength === 0) {
    const detail = errors.map((d) => `${d.code}: ${d.message}`).join('; ') || 'no bytes';
    throw new CatalogBuildError(`${source}: low-poly GLB export failed: ${detail}`);
  }
  const gltf = readGlbJson(exported.bytes);
  const extras = gltf.asset?.extras?.kernelcad as GlbKernelcadExtras | undefined;
  if (extras === undefined) throw new CatalogBuildError(`${source}: GLB has no asset.extras.kernelcad block.`);
  return { extras, materials: gltf.materials?.length ?? 1, bytes: exported.bytes };
}

function catalogParam(entry: ParamEntry): CatalogParam {
  const meta = entry.meta ?? {};
  return {
    name: entry.name,
    type: entry.type,
    default: entry.defaultValue,
    ...(meta.label === undefined ? {} : { label: meta.label }),
    ...(meta.description === undefined ? {} : { description: meta.description }),
    ...(meta.unit === undefined ? {} : { unit: meta.unit }),
    ...(meta.min === undefined ? {} : { min: meta.min }),
    ...(meta.max === undefined ? {} : { max: meta.max }),
    ...(meta.step === undefined ? {} : { step: meta.step }),
    ...(meta.choices === undefined ? {} : { choices: [...meta.choices] }),
  };
}

/** Name a colour zone after the colour knob whose default produced it. */
function paletteZone(
  zone: { name: string; color: string; parts: string[] },
  params: readonly CatalogParam[],
): CatalogPaletteZone {
  const knob = params.find((param) => param.type === 'color' && String(param.default).toLowerCase() === zone.color);
  return knob === undefined
    ? { name: zone.name, color: zone.color, parts: zone.parts }
    : { name: knob.name, color: zone.color, parts: zone.parts, param: knob.name };
}

function readGlbJson(bytes: Uint8Array): {
  materials?: unknown[];
  asset?: { extras?: Record<string, unknown> };
} {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + view.getUint32(12, true))));
}

/** Canonical on-disk form of the index (stable key order, trailing newline). */
export function serializeCatalogIndex(index: CatalogIndex): string {
  return `${JSON.stringify(index, null, 2)}\n`;
}
