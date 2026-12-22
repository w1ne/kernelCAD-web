// SPDX-License-Identifier: MIT
import { readFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { Matrix4, Ray, Vector3 } from 'three';
import { beforeAll, expect, it } from 'vitest';
import { initOcct } from '../../../src/kernel/backends/occt/occtBackend';
import { runAndExport } from '../../../src/agent/script-runtime/export';
import { sourceWithParamValues } from '../../../scripts/buildCatalogDownloads';
const file = resolve(process.env.KCAD_OSCILLATING_SPRINKLER_SOURCE ?? resolve(import.meta.dirname, '../../../catalog/kits/garden/oscillating-sprinkler.kcad.ts'));
const source = readFileSync(file, 'utf8');
beforeAll(async () => { await initOcct(); }, 120000);

async function verify(length: string, palette: Record<string, string> = {}) {
  const L = Number(length);
  const code = sourceWithParamValues(source, { length, ...palette }, file);
  const result = await runAndExport({code, fileName: basename(file), scriptDir: dirname(file), format: 'glb', options: {format:'glb',style:'lowpoly',lowpoly:{maxTriangles:300}}});
  expect(result.diagnostics.filter(d => d.severity === 'error')).toEqual([]);
  const root = (await new NodeIO().readBinary(result.bytes)).getRoot();
  const names = ['base','pivot-left','pivot-right','spray-bar','inlet',...Array.from({length:9},(_,i)=>`nozzle-${i}`)];
  const meshes = root.listNodes().filter(n=>n.getMesh());
  expect(meshes.map(n=>n.getName()).sort()).toEqual(names.sort());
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

  // Native GLB coordinates are metres, Y up. Test interior points
  // shared by both bodies, not only overlap of axis-aligned bounds.
  const joint = (a: string,b: string,x: number,y: number,z: number) => {
    const p = new Vector3(x/1000,z/1000,-y/1000);
    expect.soft(inside(a,p),a+' / '+b+' witness').toBe(true);
    expect.soft(inside(b,p),b+' / '+a+' witness').toBe(true);
  };
  for (const [name,x] of [['pivot-left',-L/2+70],['pivot-right',L/2-160]] as const) {
    joint('base',name,x,0,62);
    joint(name,'spray-bar',x,0,180);
  }
  joint('base','inlet',0,-105,40);
  for(let i=0;i<9;i++)joint('spray-bar',`nozzle-${i}`,-L*.42+i*L*.105,0,210);
  const head=new DataView(result.bytes.buffer,result.bytes.byteOffset,result.bytes.byteLength);
  const meta=JSON.parse(new TextDecoder().decode(result.bytes.subarray(20,20+head.getUint32(12,true)))).asset.extras.kernelcad;
  expect(meta.stats.triangles).toBeLessThanOrEqual(300);
  expect(meta.stats.triangles).toBeGreaterThan(0);
  expect(meta.stats.minUpM).toBeCloseTo(0,6);
  expect(meta.stats.sizeM[0]).toBeCloseTo((L+120)/1000,5);
  expect(meta.stats.sizeM[1]).toBeCloseTo(.2425,5);
  expect(meta.stats.sizeM[2]).toBeCloseTo(.375,5);
}
it.each(['650','900','1150'])('connects the sprinkler base, supports and inlet for length %s',async length=>verify(length),120000);
it('keeps connections in both authored palettes',async()=>{await verify('900',{body:'#4a6847',bar:'#bdc8bb'});await verify('900',{nozzle:'#c6a343'});},120000);
