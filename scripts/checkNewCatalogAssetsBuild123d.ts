// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
// New-asset format gate: every NEW Asset Library asset is build123d Python
// (catalog/kits/<kit>/<id>.py). Fails when a change ADDS a .kcad.ts file under
// catalog/kits/. Edits to the existing legacy .kcad.ts assets pass.
//   npx tsx scripts/checkNewCatalogAssetsBuild123d.ts --base <git-ref>
//   npx tsx scripts/checkNewCatalogAssetsBuild123d.ts --added-files <file|->
// --added-files reads one added repo path per line (`-` is stdin), for CI that
// already has the list. This file imports only Node built-ins so that CI can
// run it with plain `node` and no install.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const CATALOG_KITS = 'catalog/kits/';
const LEGACY_SUFFIX = '.kcad.ts';

/** The added paths that break the rule: new `.kcad.ts` files anywhere under `catalog/kits/`. */
export function newLegacyCatalogAssets(addedFiles: readonly string[]): string[] {
  return addedFiles
    .map((file) => file.trim().replaceAll('\\', '/'))
    .filter((file) => file.startsWith(CATALOG_KITS) && file.endsWith(LEGACY_SUFFIX))
    .sort();
}

/** Actionable failure text for the rejected paths. */
export function newLegacyCatalogAssetsMessage(rejected: readonly string[]): string {
  return [
    `New Asset Library assets must be build123d Python. This change adds ${rejected.length} new .kcad.ts catalog file(s):`,
    ...rejected.map((file) => `  ${file}  ->  author it as ${file.slice(0, -LEGACY_SUFFIX.length)}.py`),
    'Fix: write each new asset as catalog/kits/<kit>/<id>.py (contract and commands: catalog/AUTHORING.md),',
    'then check it with: npx tsx scripts/checkCatalogAsset.ts catalog/kits/<kit>/<id>.py',
    'Edits to .kcad.ts assets that already exist are still allowed.',
  ].join('\n');
}

/** Files that `<base>...HEAD` adds under `catalog/kits/`. */
export function addedCatalogFiles(repoRoot: string, base: string): string[] {
  const out = execFileSync(
    'git',
    ['diff', '--diff-filter=A', '--name-only', `${base}...HEAD`, '--', CATALOG_KITS],
    { cwd: repoRoot, maxBuffer: 1 << 28 },
  );
  return out.toString('utf8').split('\n').filter(Boolean);
}

function main(args: readonly string[]): number {
  const value = (name: string): string | undefined => {
    const i = args.indexOf(name);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const base = value('--base');
  const listed = value('--added-files');
  if ((base === undefined) === (listed === undefined)) {
    console.error('usage: npx tsx scripts/checkNewCatalogAssetsBuild123d.ts (--base <git-ref> | --added-files <file|->)');
    return 2;
  }
  const added = listed !== undefined
    ? readFileSync(listed === '-' ? 0 : listed, 'utf8').split('\n').filter(Boolean)
    : addedCatalogFiles(resolve(import.meta.dirname, '..'), base!);
  const rejected = newLegacyCatalogAssets(added);
  if (rejected.length > 0) {
    console.error(newLegacyCatalogAssetsMessage(rejected));
    return 1;
  }
  const python = added.filter((file) => file.startsWith(CATALOG_KITS) && file.endsWith('.py')).length;
  console.log(`catalog new-asset format gate: ok (${added.length} added file(s) checked, ${python} .py, 0 new .kcad.ts)`);
  return 0;
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === resolve(import.meta.filename)) {
  process.exit(main(process.argv.slice(2)));
}
