// SPDX-License-Identifier: MIT
import { readFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { Matrix4, Ray, Vector3 } from 'three';
import { beforeAll, expect, it } from 'vitest';
import { initOcct } from '../../../src/kernel/backends/occt/occtBackend';
import { runAndExport } from '../../../src/agent/script-runtime/export';
import { sourceWithParamValues } from '../../../scripts/buildCatalogDownloads';
const file = resolve(process.env.KCAD_PINWHEEL_SOURCE ?? resolve(import.meta.dirname, '../../../catalog/kits/garden/garden-pinwheel.kcad.ts'));
const source = readFileSync(file, 'utf8');
beforeAll(async () => { await initOcct(); }, 120000);
async function verify(scale: number, palette: Record<string, string> = {}) {
  const code = sourceWithParamValues(source, { scale, ...palette }, file);
  const result = await runAndExport({code, fileName: basename(file), scriptDir: dirname(file), format: 'glb', options: {format:'glb',style:'lowpoly',lowpoly:{maxTriangles:220}}});
  expect(result.diagnostics.filter(d => d.severity === 'error')).toEqual([]);
  const root = (await new NodeIO().readBinary(result.bytes)).getRoot();
  const names = ['stake','center-hub','rear-spindle',...Array.from({length:4},(_,i)=>`blade-${i}`)];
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
  const rot=(x:number,z:number,i:number)=>{const a=i*Math.PI/2;return [x*Math.cos(a)+z*Math.sin(a),-x*Math.sin(a)+z*Math.cos(a)];};
  for(let i=0;i<4;i++){
    const name=`blade-${i}`;const vs=triangles(name).flat();
    const center=[0,1,2].map(axis=>(Math.min(...vs.map(v=>v.getComponent(axis)))+Math.max(...vs.map(v=>v.getComponent(axis))))/2);
    const [x,z]=rot(100,30,i);expect.soft(center[0]).toBeCloseTo(x!*scale/1000,5);expect.soft(center[1]).toBeCloseTo((1010+z!)*scale/1000,5);expect.soft(center[2]).toBeCloseTo(.038*scale,5);
    const [wx,wz]=rot(40,20,i);const witness=new Vector3(wx!/1000,(1010+wz!)/1000,.038).multiplyScalar(scale);
    expect.soft(inside(name,witness),name+' hub witness').toBe(true);expect.soft(inside('center-hub',witness)).toBe(true);
  }
  const spindle=new Vector3(0,1.010,.012).multiplyScalar(scale);expect.soft(inside('stake',spindle)).toBe(true);expect.soft(inside('rear-spindle',spindle)).toBe(true);
  const hubSpindle=new Vector3(0,1.010,.038).multiplyScalar(scale);expect.soft(inside('center-hub',hubSpindle)).toBe(true);expect.soft(inside('rear-spindle',hubSpindle)).toBe(true);
  const head=new DataView(result.bytes.buffer,result.bytes.byteOffset,result.bytes.byteLength);const meta=JSON.parse(new TextDecoder().decode(result.bytes.subarray(20,20+head.getUint32(12,true)))).asset.extras.kernelcad;
  expect(meta.stats.triangles).toBeLessThanOrEqual(220);expect(meta.stats.triangles).toBeGreaterThan(0);expect(meta.stats.minUpM).toBeCloseTo(0,6);expect(meta.stats.sizeM[0]).toBeCloseTo(.345*scale,5);expect(meta.stats.sizeM[1]).toBeCloseTo(1.1825*scale,5);expect(meta.stats.sizeM[2]).toBeCloseTo(.11807*scale,5);
  for (const [part,color] of [['blade-0',palette.blade],['center-hub',palette.hub],['stake',palette.pole]]) if(color)expect(meta.palette.find((z:{parts:string[]})=>z.parts.includes(part!))?.color.toLowerCase()).toBe(color.toLowerCase());
}
it.each([.65,1,1.35])('places four distinct connected blades at scale %s',async s=>verify(s),120000);
it('retains the two palettes with the repaired geometry',async()=>{await verify(1,{blade:'#d45439',hub:'#e6bd45'});await verify(1,{blade:'#4c8aa0',hub:'#e5d5b1'});},120000);
