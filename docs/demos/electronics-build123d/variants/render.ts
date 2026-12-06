import { readFileSync, writeFileSync } from 'node:fs';
import { glbTriangles, renderTrianglesPng } from '../../../../scripts/lib/glbSoftwareRender.ts';
async function main() {
  const png = await renderTrianglesPng(await glbTriangles(new Uint8Array(readFileSync(process.argv[2]))), { label: process.argv[3] });
  writeFileSync(process.argv[4], png);
}
void main();
