// SPDX-License-Identifier: MIT
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { glbTriangles, renderTrianglesPng } from '../../../scripts/lib/glbSoftwareRender';
import { buildCatalogAssetWithGlb, serializeCatalogIndex } from '../../../src/agent/catalog/buildCatalog';
import { runAndExport } from '../../../src/agent/script-runtime/export';
import { initOcct } from '../../../src/kernel/backends/occt/occtBackend';
const out=import.meta.dirname, root=resolve(out,'../../..');
const source='catalog/kits/lab-infrastructure/wet-lab-sink-bench.kcad.ts', file=join(root,source);
const base='7c53fcde29f116e93ab542461d0da7845c328396';
const before=execFileSync('git',['show',`${base}:${source}`],{cwd:root,encoding:'utf8'});
await initOcct();
const built=await buildCatalogAssetWithGlb(root,source);
const old=await runAndExport({code:before,fileName:basename(file),scriptDir:dirname(file),format:'glb',options:{format:'glb',style:'lowpoly',lowpoly:{maxTriangles:1800}}});
if(old.diagnostics.some(d=>d.severity==='error'))throw new Error(JSON.stringify(old.diagnostics));
for(const [name,bytes] of [['before',old.bytes],['after',built.glb]] as const){
 const triangles=await glbTriangles(bytes);const dir=join(out,`${name}-frames`);mkdirSync(dir,{recursive:true});
 writeFileSync(join(out,`${name}.png`),await renderTrianglesPng(triangles,{yawDeg:25,pitchDeg:35,frameHeightM:2.1,label:name==='before'?'Original: blocked basin and floating faucet':'Candidate: open basin and mounted faucet'}));
 for(let i=0;i<16;i++)writeFileSync(join(dir,`${String(i).padStart(3,'0')}.png`),await renderTrianglesPng(triangles,{yawDeg:25+i*22.5,pitchDeg:35,frameHeightM:2.1}));
 execFileSync('ffmpeg',['-y','-hide_banner','-loglevel','error','-framerate','4','-i',join(dir,'%03d.png'),'-threads','1','-c:v','libx264','-pix_fmt','yuv420p','-movflags','+faststart',join(out,`${name}.mp4`)]);
}
const indexPath=join(root,'catalog/index.json');const index=JSON.parse(readFileSync(indexPath,'utf8'));index.assets=index.assets.map((a:{kit:string;id:string})=>a.kit==='lab-infrastructure'&&a.id==='wet-lab-sink-bench'?built.asset:a);writeFileSync(indexPath,serializeCatalogIndex(index));
writeFileSync(join(root,'catalog/kits/lab-infrastructure/previews/wet-lab-sink-bench.png'),await renderTrianglesPng(await glbTriangles(built.glb),{label:`${built.asset.title} · ${built.asset.stats.triangles} tris`}));
console.log(JSON.stringify({sha:built.asset.sourceSha256,stats:built.asset.stats}));
