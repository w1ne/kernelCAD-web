// SPDX-License-Identifier: MIT
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { glbTriangles, renderTrianglesPng } from '../../../scripts/lib/glbSoftwareRender';
import { buildCatalogAssetWithGlb, serializeCatalogIndex } from '../../../src/agent/catalog/buildCatalog';
import { runAndExport } from '../../../src/agent/script-runtime/export';
import { initOcct } from '../../../src/kernel/backends/occt/occtBackend';
const out=import.meta.dirname, root=resolve(out,'../../..');
const source='catalog/kits/garden/oscillating-sprinkler.kcad.ts', file=join(root,source);
const base='a4341678d62b034d3fb211f6497968c275afb440';
const before=execFileSync('git',['show',`${base}:${source}`],{cwd:root,encoding:'utf8'});
await initOcct();
const built=await buildCatalogAssetWithGlb(root,source);
const old=await runAndExport({code:before,fileName:basename(file),scriptDir:dirname(file),format:'glb',options:{format:'glb',style:'lowpoly',lowpoly:{maxTriangles:300}}});
if(old.diagnostics.some(d=>d.severity==='error'))throw new Error(JSON.stringify(old.diagnostics));
for(const [name,bytes] of [['before',old.bytes],['after',built.glb]] as const){
 const triangles=await glbTriangles(bytes);const dir=join(out,`${name}-frames`);mkdirSync(dir,{recursive:true});
 writeFileSync(join(out,`${name}.png`),await renderTrianglesPng(triangles,{yawDeg:25,pitchDeg:12,frameHeightM:1.15,label:name==='before'?'Original: detached base and inlet':'Candidate: connected base and inlet'}));
 for(let i=0;i<16;i++)writeFileSync(join(dir,`${String(i).padStart(3,'0')}.png`),await renderTrianglesPng(triangles,{yawDeg:25+i*22.5,pitchDeg:12,frameHeightM:1.15}));
 execFileSync('ffmpeg',['-y','-hide_banner','-loglevel','error','-framerate','4','-i',join(dir,'%03d.png'),'-threads','1','-c:v','libx264','-pix_fmt','yuv420p','-movflags','+faststart',join(out,`${name}.mp4`)]);
}
const indexPath=join(root,'catalog/index.json');const index=JSON.parse(readFileSync(indexPath,'utf8'));index.assets=index.assets.map((a:{kit:string;id:string})=>a.kit==='garden'&&a.id==='oscillating-sprinkler'?built.asset:a);writeFileSync(indexPath,serializeCatalogIndex(index));
writeFileSync(join(root,'catalog/kits/garden/previews/oscillating-sprinkler.png'),await renderTrianglesPng(await glbTriangles(built.glb),{label:`${built.asset.title} · ${built.asset.stats.triangles} tris`}));
console.log(JSON.stringify({sha:built.asset.sourceSha256,stats:built.asset.stats}));
