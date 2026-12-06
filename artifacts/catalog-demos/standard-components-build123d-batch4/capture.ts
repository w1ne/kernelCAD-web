// Reproduce with KERNELCAD_CAD_PYTHON set as documented in the handoff.
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import sharp from 'sharp';
import { evalBuild123dCatalogAsset } from '../../../src/agent/catalog/build123dCatalogAsset';
import { glbTriangles, renderTrianglesPng } from '../../../scripts/lib/glbSoftwareRender';

const root = process.cwd();
const out = resolve(root, 'artifacts/catalog-demos/standard-components-build123d-batch4');
const ids = ['shaft-collar', 'shaft-coupling', 'shim-pack', 'split-shaft-collar',
  'square-mounting-flange', 't-slot-angle-bracket', 't-slot-end-cap',
  'timing-belt-pulley', 'tube-clamp', 'tubular-spacer', 'v-belt-pulley'];
mkdirSync(`${out}/frames`, { recursive: true });
const intro = `<svg xmlns="http://www.w3.org/2000/svg" width="720" height="720"><rect width="720" height="720" fill="#eef3f8"/><text x="45" y="200" font-family="sans-serif" font-size="38" fill="#263a4d">Standard Components</text><text x="45" y="265" font-family="sans-serif" font-size="29" fill="#263a4d">Python source → build123d evaluator</text><text x="45" y="320" font-family="sans-serif" font-size="29" fill="#263a4d">→ exported GLB → local render</text><text x="45" y="420" font-family="sans-serif" font-size="24" fill="#263a4d">Eleven existing catalog assets</text><text x="45" y="470" font-family="sans-serif" font-size="24" fill="#263a4d">Local evaluation; no hardware acceptance</text></svg>`;
await sharp(Buffer.from(intro)).png().toFile(`${out}/frames/00.png`);
const evidence = [];
for (const [i, id] of ids.entries()) {
  const { glb, result } = await evalBuild123dCatalogAsset(root, `catalog/kits/standard-components/${id}.py`);
  const image = await renderTrianglesPng(await glbTriangles(glb), {
    size: 720, label: `${id}  |  build123d local evaluation`, yawDeg: 35, pitchDeg: 22,
  });
  writeFileSync(`${out}/frames/${String(i + 1).padStart(2, '0')}.png`, image);
  evidence.push({ id, stats: result.stats });
}
writeFileSync(`${out}/verification.json`, JSON.stringify(evidence, null, 2) + '\n');
