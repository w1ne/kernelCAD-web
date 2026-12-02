// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { initOcct } from '../../../src/kernel/backends/occt/occtBackend';
import { dfmReviewTool } from '../../../src/agent/mcp/tools/dfmReview';
import { runAndExport } from '../../../src/agent/script-runtime/export';
import { buildRigMetadata, type SolvedRigAssembly } from '../../../src/kernel/export/rigHierarchy';
const out = new URL('./', import.meta.url);
const code = 'return box(20, 20, 1.15);';
await initOcct();
const defaults = await dfmReviewTool({ code, processes: ['fdm'], nozzle_mm: 0.4 });
const strict = await dfmReviewTool({ code, processes: ['fdm'], nozzle_mm: 0.4, min_wall_mm: 2 });
const plate = await runAndExport({ code, fileName: 'plate.kcad.ts', format: 'glb' });
writeFileSync(new URL('plate.glb', out), plate.bytes);
const hingeCode = readFileSync(new URL('../../../examples/assemblies/glb-rig-hinge.kcad.ts', import.meta.url), 'utf8');
const hinge = await runAndExport({ code: hingeCode, fileName: 'glb-rig-hinge.kcad.ts', format: 'glb' });
writeFileSync(new URL('hinge.glb', out), hinge.bytes);
const view = new DataView(hinge.bytes.buffer, hinge.bytes.byteOffset, hinge.bytes.byteLength);
const jsonLength = view.getUint32(12, true);
const doc = JSON.parse(new TextDecoder().decode(hinge.bytes.subarray(20, 20 + jsonLength)));
const identity = [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];
const invalidRig: SolvedRigAssembly = {
  groundedPart: 'base',
  parts: [{ name: 'base', worldTransform: identity }, { name: 'lid', worldTransform: identity }],
  connectorsByPartName: {
    base: [{ name: 'hinge', type: 'axis', origin: [0,0,0], axis: [0,0,1] }],
    lid: [{ name: 'hinge', type: 'axis', origin: [0,0,0], axis: [0,0,1] }],
  },
  mates: [{ name: 'lid', type: 'revolute', a: 'base.hinge', b: 'lid.hinge', limitsDeg: [NaN, 110] }],
};
let rejected = '';
try { buildRigMetadata(invalidRig); } catch (e) { rejected = String(e); }
if (!rejected.includes('invalid limitsDeg')) throw new Error('Unresolved limit was accepted');
const wall = (r: typeof strict) => r.checks.find(c => c.id === 'fdm.min-wall');
if (wall(defaults)?.status !== 'pass' || wall(strict)?.status !== 'fail' || wall(strict)?.limit !== 2) throw new Error('Wall requirement did not govern');
writeFileSync(new URL('verification.json', out), JSON.stringify({
  recordedAt: new Date().toISOString(),
  source: code,
  defaultInvocation: { processes: ['fdm'], nozzle_mm: 0.4 },
  strictInvocation: { processes: ['fdm'], nozzle_mm: 0.4, min_wall_mm: 2 },
  defaultWall: wall(defaults), strictWall: wall(strict),
  strictVerdict: strict.verdict,
  rig: doc.asset.extras.kernelcad.rig,
  invalidRigRejected: rejected,
  hashes: { plate: createHash('sha256').update(plate.bytes).digest('hex'), hinge: createHash('sha256').update(hinge.bytes).digest('hex') },
  scope: { localExecution: true, deployed: false, hardwareAcceptance: false, strengthAcceptance: false },
}, null, 2));
console.log('Recorded actual DFM calls, GLB export, and invalid-limit rejection.');
