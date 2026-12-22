// Render a contrasting color-control example from the actual catalog source.
import { readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { sourceWithParamValues } from '../../../scripts/buildCatalogDownloads';
import { runAndExport } from '../../../src/agent/script-runtime/export';
import { initOcct } from '../../../src/kernel/backends/occt/occtBackend';
import { glbTriangles, renderTrianglesPng } from '../../../scripts/lib/glbSoftwareRender';

const file = resolve('catalog/kits/industrial-plant/air-compressor.kcad.ts');
await initOcct();
const code = sourceWithParamValues(readFileSync(file, 'utf8'), { motorPaint: '#2456cd', receiverSteel: '#ef3823' }, file);
const { bytes, diagnostics } = await runAndExport({ code, fileName: basename(file), scriptDir: dirname(file), format: 'glb', options: { format: 'glb', style: 'lowpoly', lowpoly: { maxTriangles: 5200 } } });
if (diagnostics.some(({ severity }) => severity === 'error')) throw new Error(JSON.stringify(diagnostics));
writeFileSync(resolve(import.meta.dirname, 'after/variant.png'), await renderTrianglesPng(await glbTriangles(bytes), { label: 'Local color controls · blue motor, red receiver' }));
