// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
// Run: node --import tsx docs/demos/fea-rigid-coupling/run-native.mts /tmp/rigid-demo
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { initOcct, OcctBackend } from '../../../src/kernel/backends/occt/occtBackend';
import { RecomputeEngine } from '../../../src/modeling/compute/recomputeEngine';
import { createOcctLowerer } from '../../../src/modeling/backends/occt/occtLowerer';
import { runScript } from '../../../src/modeling/runtime/runScript';
import { findFeaStudies } from '../../../src/modeling/runtime/fea/findFeaStudies';
import { runFeaStudy } from '../../../src/kernel/fea/runFea';
import { detectFeaToolchain } from '../../../src/kernel/fea/toolchain';
const out=resolve(process.argv[2] ?? '/tmp/kernelcad-rigid-demo');
await mkdir(out,{recursive:true});
const source=await readFile('examples/fea/rigid-load-fixture.kcad.ts','utf8');
const sha=(s:string)=>createHash('sha256').update(s).digest('hex');
const toolchain=await detectFeaToolchain();
if(!toolchain.ok)throw Error(toolchain.hint);
await initOcct();
const proof:Record<string,unknown>={scope:'Local native FEA; no hosted or hardware acceptance',sourceCommit:spawnSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).stdout.trim(),sourceSha256:sha(source),ccxVersion:spawnSync(toolchain.ccx!,['-v'],{encoding:'utf8'}).stdout.trim(),gmshVersion:toolchain.gmshVersion,cases:{}};
for(const coupling of ['distributed','rigid'] as const){
 const code=source.replace("coupling: 'rigid'","coupling: '"+coupling+"'");
 const run=await runScript({code,fileName:'<native-rigid-demo>'});
 const engine=new RecomputeEngine(createOcctLowerer(run.session));
 const lower=await engine.run(run.records,{paramTable:run.paramTable});
 const study=findFeaStudies(run.records)[0],shape=lower.shapes.get(study.shapeId) as OcctBackend;
 const dir=join(out,coupling);await mkdir(dir,{recursive:true});await writeFile(join(dir,'model.kcad.ts'),code);
 const r=await runFeaStudy(shape,study.metadata,study.shapeId,run.records,{outDir:dir,toolchain,paramTable:run.paramTable});
 if(!r.ok||!r.summary||!r.raw)throw Error(JSON.stringify(r.diagnostics));
 const raw={nodes:[...r.raw.mesh.nodes],surfaces:r.raw.mesh.surfaces,fields:r.raw.fields};
 await writeFile(join(dir,'raw-render-input.json'),JSON.stringify(raw));
 (proof.cases as Record<string,unknown>)[coupling]={modelSha256:sha(code),deckSha256:sha(await readFile(r.artifacts.inpPath!,'utf8')),summary:r.summary,diagnostics:r.diagnostics,bounds:shape.boundingBox()};
}
await writeFile(join(out,'native-proof.json'),JSON.stringify(proof,null,2)+'\n');
console.log(JSON.stringify(proof,null,2));
