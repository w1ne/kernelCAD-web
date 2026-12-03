// SPDX-License-Identifier: MIT
// Recorded native FEA helper demo. Run from repository root with tsx.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
import {meshStep} from '../../../src/kernel/fea/gmshDriver';
import {equivalentRemoteLoad} from '../../../src/kernel/fea/remoteLoad';
import {detectFeaToolchain,requireFeaToolchainIfDemanded} from '../../../src/kernel/fea/toolchain';
const base='cd5f071d0d22fd63bf69c761047efaf22fcd4880';
const out=resolve(process.argv[2]??'docs/demos/fea-wrench-mesh-safety/output');mkdirSync(out,{recursive:true});
const chain=await detectFeaToolchain();requireFeaToolchainIfDemanded(chain);if(!chain.python)throw Error('Gmsh Python required');
const hash=(b:string|Buffer)=>createHash('sha256').update(b).digest('hex');
const nodes=[{id:1,at:[-1,-1,0] as const},{id:2,at:[1,-1,0] as const},{id:3,at:[1,1,0] as const},{id:4,at:[-1,1,0] as const}];
const point=[0,0,10] as const,force=[10,0,0] as const,moment=[0,0,0] as const;
const oldRemote=execFileSync('git',['show',base+':src/kernel/fea/remoteLoad.ts'],{encoding:'utf8'});writeFileSync(join(out,'remoteLoad.before.ts'),oldRemote);
const before=(await import(join(out,'remoteLoad.before.ts'))).equivalentRemoteLoad(nodes,point,force,moment);
const after=equivalentRemoteLoad(nodes,point,force,moment);
function resultant(values:any[]){const total=[0,0,0,0,0,0];for(const v of values){const n=nodes.find(n=>n.id===v.node)!,r=n.at.map((x,i)=>x-point[i]);for(let i=0;i<3;i++)total[i]+=v.force[i];total[3]+=r[1]*v.force[2]-r[2]*v.force[1];total[4]+=r[2]*v.force[0]-r[0]*v.force[2];total[5]+=r[0]*v.force[1]-r[1]*v.force[0];}return total;}
// Use the same generic counterbored-plate and independent saved-mesh audit as
// the integration test. This records the actual native helper outputs.
const test=readFileSync('tests/unit/fea/curvedMesh.integration.test.ts','utf8');
const block=(name:string)=>test.split('const '+name+' = String.raw`')[1].split('`;')[0];
const step=join(out,'counterbored-plate.step');execFileSync(chain.python,['-c',block('MAKE_GEOMETRY'),step]);
const oldDriver=execFileSync('git',['show',base+':src/kernel/fea/gmshDriver.ts'],{encoding:'utf8'}).split('const DRIVER_PY = String.raw`')[1].split('`;')[0];
const beforeDir=join(out,'before'),afterDir=join(out,'after');mkdirSync(beforeDir,{recursive:true});mkdirSync(afterDir,{recursive:true});
writeFileSync(join(beforeDir,'mesh_driver.py'),oldDriver);execFileSync(chain.python,[join(beforeDir,'mesh_driver.py'),step,join(beforeDir,'mesh.json'),'3','.75','.1']);
await meshStep({python:chain.python,geometryPath:step,jobDir:afterDir,meshSize:3,timeoutMs:60000});
const audit=(dir:string)=>JSON.parse(execFileSync(chain.python!,['-c',block('CHECK_MESH'),join(dir,'mesh.json')],{encoding:'utf8'}).trim());
const receipt={scope:'Recorded local native helper validation; no deployment or hardware claim',baselineCommit:base,node:process.version,gmshVersion:chain.gmshVersion,inputStepSha256:hash(readFileSync(step)),remoteForce:{nodes,pointMm:point,forceN:force,momentNmm:moment,before:{loads:before,resultant:resultant(before)},after:{loads:after,resultant:resultant(after!)}},quadraticMesh:{requestedSizeMm:3,before:audit(beforeDir),after:audit(afterDir)},sourceSha256:{remoteLoad:hash(readFileSync('src/kernel/fea/remoteLoad.ts')),gmshDriver:hash(readFileSync('src/kernel/fea/gmshDriver.ts'))}};
writeFileSync(join(out,'receipt.json'),JSON.stringify(receipt,null,2)+'\n');console.log(JSON.stringify(receipt));
