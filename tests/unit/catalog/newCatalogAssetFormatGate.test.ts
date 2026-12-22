// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  addedCatalogFiles, newLegacyCatalogAssets, newLegacyCatalogAssetsMessage,
} from '../../../scripts/checkNewCatalogAssetsBuild123d';

describe('newLegacyCatalogAssets', () => {
  it('rejects a newly added catalog/kits/<kit>/<id>.kcad.ts', () => {
    expect(newLegacyCatalogAssets(['catalog/kits/city-street/new-bench.kcad.ts'])).toEqual([
      'catalog/kits/city-street/new-bench.kcad.ts',
    ]);
  });

  it('rejects a new .kcad.ts at any depth under catalog/kits/', () => {
    expect(newLegacyCatalogAssets(['catalog/kits/city-street/parts/helper.kcad.ts'])).toHaveLength(1);
  });

  it('allows a newly added catalog/kits/<kit>/<id>.py and its preview', () => {
    expect(newLegacyCatalogAssets([
      'catalog/kits/city-street/new-bench.py',
      'catalog/kits/city-street/previews/new-bench.png',
    ])).toEqual([]);
  });

  it('ignores .kcad.ts files outside catalog/kits/', () => {
    expect(newLegacyCatalogAssets(['examples/bracket.kcad.ts', 'tests/fixtures/catalog/kits/x/y.kcad.ts'])).toEqual([]);
  });

  it('names every rejected file and the .py path to use instead', () => {
    const message = newLegacyCatalogAssetsMessage(['catalog/kits/city-street/new-bench.kcad.ts']);
    expect(message).toContain('catalog/kits/city-street/new-bench.kcad.ts');
    expect(message).toContain('catalog/kits/city-street/new-bench.py');
    expect(message).toContain('catalog/AUTHORING.md');
  });
});

describe('addedCatalogFiles against a git base', () => {
  const repo = mkdtempSync(join(tmpdir(), 'kcad-format-gate-'));
  afterAll(() => rmSync(repo, { recursive: true, force: true }));
  const git = (...args: string[]) => execFileSync('git', args, { cwd: repo, stdio: 'pipe' });
  const write = (path: string, text: string) => {
    mkdirSync(dirname(join(repo, path)), { recursive: true });
    writeFileSync(join(repo, path), text);
  };
  const commit = (message: string) => {
    git('add', '-A');
    git('-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', message);
  };

  it('allows an edit of a legacy .kcad.ts and a new .py, and rejects a new .kcad.ts', () => {
    git('init', '-q', '-b', 'base');
    write('catalog/kits/demo/legacy.kcad.ts', 'return box(1, 1, 1);\n');
    commit('base');
    git('checkout', '-q', '-b', 'work');
    write('catalog/kits/demo/legacy.kcad.ts', 'return box(2, 2, 2);\n');
    write('catalog/kits/demo/fresh.py', 'from build123d import *\n');
    commit('edit legacy, add py');
    expect(addedCatalogFiles(repo, 'base')).toEqual(['catalog/kits/demo/fresh.py']);
    expect(newLegacyCatalogAssets(addedCatalogFiles(repo, 'base'))).toEqual([]);

    write('catalog/kits/demo/another.kcad.ts', 'return sphere(1);\n');
    commit('add legacy');
    expect(newLegacyCatalogAssets(addedCatalogFiles(repo, 'base'))).toEqual(['catalog/kits/demo/another.kcad.ts']);
  });
});
