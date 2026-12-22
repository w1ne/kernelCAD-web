// Evaluate edited negative-control sources with the same build123d catalog evaluator.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { evalBuild123dCatalogAsset } from '../../../src/agent/catalog/build123dCatalogAsset';

export async function exportPythonVariant(root: string, code: string): Promise<{ bytes: Uint8Array; diagnostics: { severity: string; code: string }[] }> {
  const dir = mkdtempSync(join(tmpdir(), 'kcad-fidelity-'));
  try {
    const source = join(dir, 'variant.py');
    writeFileSync(source, code);
    const output = await evalBuild123dCatalogAsset(root, relative(root, source));
    return { bytes: output.glb, diagnostics: [] };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
