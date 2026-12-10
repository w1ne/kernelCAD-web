// SPDX-License-Identifier: MIT
import { readFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { Matrix4, Ray, Vector3 } from 'three';
import { beforeAll, expect, it } from 'vitest';
import { initOcct } from '../../../src/kernel/backends/occt/occtBackend';
import { runAndExport } from '../../../src/agent/script-runtime/export';
import { sourceWithParamValues } from '../../../scripts/buildCatalogDownloads';
const file = resolve(process.env.KCAD_WET_LAB_SINK_SOURCE ?? resolve(import.meta.dirname, '../../../catalog/kits/lab-infrastructure/wet-lab-sink-bench.kcad.ts'));
const source = readFileSync(file, 'utf8');
beforeAll(async () => { await initOcct(); }, 120000);

async function verify(scale: number, palette: Record<string, string> = {}) {
  const code = sourceWithParamValues(source, { scale, ...palette }, file);
  const result = await runAndExport({code, fileName: basename(file), scriptDir: dirname(file), format: 'glb', options: {format:'glb',style:'lowpoly',lowpoly:{maxTriangles:1800}}});
  expect(result.diagnostics.filter(d => d.severity === 'error')).toEqual([]);
  const root = (await new NodeIO().readBinary(result.bytes)).getRoot();
  const names = ['worktop','cabinet-kick-plinth','base-carcass-0','base-door-0','door-pull-0','base-carcass-1','base-door-1','door-pull-1','splashback','sink-basin','faucet-riser','faucet-spout'];
  const meshes = root.listNodes().filter(n=>n.getMesh());
  expect.soft(meshes.map(n=>n.getName()).sort()).toEqual(names.sort());
  const triangles = (name:string) => {
    const n=meshes.find(x=>x.getName()===name)!;const m=new Matrix4().fromArray(n.getWorldMatrix());
    const out: Vector3[][]=[];
    for (const p of n.getMesh()!.listPrimitives()) {
      const a=p.getAttribute('POSITION')!;const ix=p.getIndices()?.getArray();
      for(let i=0;i<(ix?.length??a.getCount());i+=3)out.push([0,1,2].map(j=>new Vector3().fromArray(a.getElement(ix?.[i+j]??(i+j),[])).applyMatrix4(m)));
    }return out;
  };
  const inside = (name:string,p:Vector3) => {
    const ray=new Ray(p,new Vector3(1,.371,.217).normalize());
    const d=triangles(name).flatMap(t=>{const h=ray.intersectTriangle(t[0]!,t[1]!,t[2]!,false,new Vector3());return h?[h.distanceTo(p)]:[];}).sort((a,b)=>a-b);
    return d.filter((v,i)=>i===0||v-d[i-1]!>1e-8).length%2===1;
  };


  // Actual native mesh interior checks in world metres. The cavity must be empty
  // through the worktop and down to the bowl floor, not merely a different color.
  const pt=(x:number,y:number,z:number)=>new Vector3(x*scale/1000,z*scale/1000,-y*scale/1000);
  for (const z of [800,820,850,880,895]) {
    for (const name of meshes.map(n=>n.getName())) {
      expect.soft(inside(name,pt(330,0,z)),name+' obstructs bowl at '+z).toBe(false);
    }
  }
  expect.soft(inside('sink-basin',pt(330,0,788)),'bowl floor').toBe(true);
  expect.soft(inside('sink-basin',pt(577,0,840)),'bowl wall').toBe(true);
  expect.soft(inside('worktop',pt(580,0,885)),'counter rim').toBe(true);
  expect.soft(inside('sink-basin',pt(580,0,885)),'bowl mounted at rim').toBe(true);
  for (const [name,x,y,z] of [['worktop',330,196,899.5],['faucet-riser',330,196,899.5],['faucet-riser',330,196,1082],['faucet-spout',330,196,1082]] as const) {
    expect.soft(inside(name,pt(x,y,z)),name+' connection').toBe(true);
  }
  // All remaining visible fixed parts must attach to their intended support.
  for (const [a,b,x,y,z] of [
    ['worktop','base-carcass-0',-330,0,868.5],
    ['worktop','base-carcass-1',330,230,868.5],
    ['worktop','splashback',0,322,899.5],
    ['base-door-0','door-pull-0',-148.368,-288.5,523],
    ['base-door-1','door-pull-1',511.632,-288.5,523],
  ] as const) {
    expect.soft(inside(a,pt(x,y,z)),a+' mount').toBe(true);
    expect.soft(inside(b,pt(x,y,z)),b+' mount').toBe(true);
  }
  const head=new DataView(result.bytes.buffer,result.bytes.byteOffset,result.bytes.byteLength);
  const meta=JSON.parse(new TextDecoder().decode(result.bytes.subarray(20,20+head.getUint32(12,true)))).asset.extras.kernelcad;
  expect(meta.stats.triangles).toBeGreaterThan(0);
  expect(meta.stats.triangles).toBeLessThanOrEqual(1800);
  expect(meta.stats.sizeM[0]).toBeCloseTo(1.5*scale,5);
  expect(meta.stats.sizeM[1]).toBeCloseTo(1.275*scale,5);
  expect(meta.stats.sizeM[2]).toBeCloseTo(.7*scale,5);
  expect(meta.stats.minUpM).toBeCloseTo(0,6);
}
it.each([.7,1,1.3])('opens bowl and mounts faucet at scale %s',async scale=>verify(scale),120000);
it('preserves geometry across both palettes',async()=>{await verify(1,{enamel:'#e7f0ed',polymer:'#23a5a2',stainless:'#d0d9d8',steel:'#75888d'});await verify(1,{enamel:'#f0f2e8',polymer:'#ffe000',stainless:'#6f8488',steel:'#33464d'});},120000);
