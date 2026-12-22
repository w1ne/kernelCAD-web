// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
//
// Catalog source files: `catalog/kits/<kit>/<id>.py` (build123d, required for
// every new asset) and `catalog/kits/<kit>/<id>.kcad.ts` (legacy, kept for the
// assets that already exist). Pure path logic, no filesystem access.

export const CATALOG_KCAD_SUFFIX = '.kcad.ts';
export const CATALOG_BUILD123D_SUFFIX = '.py';

export type CatalogSourceLanguage = 'kcad' | 'build123d';

export interface CatalogSourceRef {
  kit: string;
  id: string;
  language: CatalogSourceLanguage;
}

/** Language of a catalog source by its file name, or undefined for any other file. */
export function catalogSourceLanguage(path: string): CatalogSourceLanguage | undefined {
  if (path.endsWith(CATALOG_KCAD_SUFFIX)) return 'kcad';
  if (path.endsWith(CATALOG_BUILD123D_SUFFIX)) return 'build123d';
  return undefined;
}

/** Asset id of a catalog source file name (`park-bench.py` gives `park-bench`). */
export function catalogSourceId(fileName: string): string | undefined {
  const language = catalogSourceLanguage(fileName);
  if (language === undefined) return undefined;
  const suffix = language === 'kcad' ? CATALOG_KCAD_SUFFIX : CATALOG_BUILD123D_SUFFIX;
  const id = fileName.slice(0, -suffix.length);
  return id.length > 0 ? id : undefined;
}

/**
 * Parse a repo-relative path as a catalog source. Only a file directly under
 * `catalog/kits/<kit>/` is a source: helper scripts in deeper folders (for
 * example `catalog/kits/<kit>/demo/check.py`) are not assets.
 */
export function parseCatalogSourcePath(path: string): CatalogSourceRef | undefined {
  const parts = path.split('/');
  if (parts.length !== 4 || parts[0] !== 'catalog' || parts[1] !== 'kits') return undefined;
  const language = catalogSourceLanguage(parts[3]!);
  const id = catalogSourceId(parts[3]!);
  if (language === undefined || id === undefined || parts[2] === '') return undefined;
  return { kit: parts[2]!, id, language };
}
