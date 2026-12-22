// SPDX-License-Identifier: MIT
// A geometric regression: color/preview transport checks cannot detect when a
// helical coupling has been replaced with four decorative axial slots.
import { describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { evalBuild123dCatalogAsset, build123dPython } from '../../../src/agent/catalog/build123dCatalogAsset';

const root = resolve(import.meta.dirname, '../../..');
const sourceFile = resolve(root, 'catalog/kits/standard-components/beam-coupling.py');
const source = readFileSync(sourceFile, 'utf8');

async function build(size: 'compact' | 'standard' | 'large' = 'standard', omit?: 'helix' | 'set-screws') {
  let code = source;
  if (omit === 'helix') code = code.replace('coupling = coupling - helical_slot', '# negative control, remove helical cut');
  if (omit === 'set-screws') code = code.replace('for z in (2.5,27.5):', 'for z in ():');
  const dir = mkdtempSync(join(tmpdir(), 'beam-coupling-fidelity-'));
  try {
    const path = join(dir, 'beam-coupling.py');
    writeFileSync(path, code);
    const evaluated = await evalBuild123dCatalogAsset(root, relative(root, path), { params: { size }, maxTriangles: 1000, step: true });
    expect(evaluated.glb.byteLength).toBeGreaterThan(1000);
    const step = join(dir, 'model.step');
    writeFileSync(step, evaluated.step!);
    const script = `import json, sys
from build123d import import_step
s = import_step(sys.argv[1])
b = s.bounding_box()
print(json.dumps(dict(volume=s.volume, size=[b.size.X,b.size.Y,b.size.Z], valid=s.is_valid)))`;
    return JSON.parse(execFileSync(build123dPython(), ['-I', '-c', script, step], {encoding: 'utf8'})) as {volume: number; size: number[]; valid: boolean};
  } finally { rmSync(dir, {recursive: true, force: true}); }
}

describe('CC0 beam coupling representation', () => {

  it('builds one valid 18×18×30 mm solid and preserves all three size choices', async () => {
    const reference = await build('standard');
    expect(reference.valid).toBe(true);
    expect(reference.size[0]).toBeCloseTo(18, 1);
    expect(reference.size[1]).toBeCloseTo(18, 1);
    expect(reference.size[2]).toBeCloseTo(30, 1);
    for (const [choice, scale] of [['compact', 0.75], ['large', 1.25]] as const) {
      const model = await build(choice);
      expect(model.valid).toBe(true);
      for (let axis = 0; axis < 3; axis++) {
        expect(model.size[axis]).toBeCloseTo(reference.size[axis]! * scale, 1);
      }
      expect(model.volume / reference.volume).toBeCloseTo(scale ** 3, 2);
    }
  }, 90000);

  it('has a material-removing helix and two real radial hub bores', async () => {
    expect(source).toContain('sweep(profile,spiral');
    const real = await build('standard');
    const noHelix = await build('standard', 'helix');
    const noSetScrews = await build('standard', 'set-screws');
    expect(real.valid && noHelix.valid && noSetScrews.valid).toBe(true);
    expect(noHelix.volume - real.volume).toBeGreaterThan(180); // actual ~249 mm³
    expect(noSetScrews.volume - real.volume).toBeGreaterThan(35); // actual ~53 mm³
  }, 90000);
});
