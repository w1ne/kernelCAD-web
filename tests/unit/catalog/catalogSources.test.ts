// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { CatalogBuildError, listCatalogSources } from '../../../src/agent/catalog/buildCatalog';
import { catalogSourceId, catalogSourceLanguage, parseCatalogSourcePath } from '../../../src/shared/assets/catalogSource';

const repoRoot = resolve(import.meta.dirname, '../../..');

describe('catalog source paths', () => {
  it('reads the language and id of both source kinds', () => {
    expect(catalogSourceLanguage('park-bench.py')).toBe('build123d');
    expect(catalogSourceLanguage('park-bench.kcad.ts')).toBe('kcad');
    expect(catalogSourceLanguage('kit.json')).toBeUndefined();
    expect(catalogSourceId('park-bench.py')).toBe('park-bench');
    expect(catalogSourceId('park-bench.kcad.ts')).toBe('park-bench');
    expect(catalogSourceId('README.md')).toBeUndefined();
  });

  it('accepts only files directly under catalog/kits/<kit>/', () => {
    expect(parseCatalogSourcePath('catalog/kits/city-street/park-bench.py')).toEqual({
      kit: 'city-street', id: 'park-bench', language: 'build123d',
    });
    expect(parseCatalogSourcePath('catalog/kits/city-street/park-bench.kcad.ts')).toEqual({
      kit: 'city-street', id: 'park-bench', language: 'kcad',
    });
    expect(parseCatalogSourcePath('catalog/kits/standard-components/demo/check-static-pages.py')).toBeUndefined();
    expect(parseCatalogSourcePath('catalog/kits/city-street/kit.json')).toBeUndefined();
    expect(parseCatalogSourcePath('scripts/evalBuild123dCatalogAsset.py')).toBeUndefined();
  });
});

describe('listCatalogSources', () => {
  const root = mkdtempSync(join(tmpdir(), 'kcad-catalog-sources-'));
  afterAll(() => rmSync(root, { recursive: true, force: true }));
  const write = (path: string) => {
    mkdirSync(join(root, path, '..'), { recursive: true });
    writeFileSync(join(root, path), '');
  };

  it('finds .py and .kcad.ts sources at depth 2 and skips nested helper scripts', () => {
    for (const path of ['crate.py', 'bench.kcad.ts', 'kit.json', 'README.md', 'demo/check-static-pages.py', 'demo/extra.kcad.ts', 'previews/crate.png']) {
      write(`catalog/kits/demo-kit/${path}`);
    }
    expect(listCatalogSources(root, 'demo-kit')).toEqual([
      'catalog/kits/demo-kit/bench.kcad.ts',
      'catalog/kits/demo-kit/crate.py',
    ]);
  });

  it('refuses one asset id with both a .py and a .kcad.ts source', () => {
    write('catalog/kits/clash-kit/crate.py');
    write('catalog/kits/clash-kit/crate.kcad.ts');
    expect(() => listCatalogSources(root, 'clash-kit')).toThrow(CatalogBuildError);
  });

  it('does not list the nested check script of the real standard-components kit', () => {
    const sources = listCatalogSources(repoRoot, 'standard-components');
    expect(sources.length).toBeGreaterThan(0);
    expect(sources.every((source) => source.split('/').length === 4)).toBe(true);
    expect(sources).not.toContain('catalog/kits/standard-components/demo/check-static-pages.py');
  });
});
