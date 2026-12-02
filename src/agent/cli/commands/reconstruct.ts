// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
// src/agent/cli/commands/reconstruct.ts
//
// `kernelcad reconstruct <mesh> [-o out.kcad.ts]` — the CLI face of the
// `mesh_to_features` MCP tool: STL / OBJ / 3MF / STEP → editable .kcad.ts
// feature tree, verified against the source (volume IoU + surface deviation).
//
// Exit codes: 0 on a reconstruction (any verdict), 1 when --strict and the
// verdict is not `faithful`, 2 on unreadable input or a script that never
// evaluated.

import { Command } from 'commander';
import { formatHuman } from '../../../shared/diagnostics/formatter';
import { meshToFeaturesTool, type MeshToFeaturesOutput } from '../../mcp/tools/meshToFeatures';
import type { AssemblySuccess } from '../../mcp/tools/meshToFeaturesAssembly';

export interface ReconstructCliInput {
  file: string;
  out?: string;
  json: boolean;
  strict: boolean;
  minIoU?: number;
  maxDeviationMm?: number;
  maxPasses?: number;
  solid?: number;
  assembly?: boolean;
}

function fitLine(fit: AssemblySuccess['fits'][number]): string {
  const hole = `${fit.holePart}.${fit.holeParam}`;
  const round = `${fit.roundPart}.${fit.roundParam}`;
  const [follower, leader] = fit.kind === 'hole-follows-round' ? [hole, round] : [round, hole];
  return `  fit ${fit.name}: ${follower} follows ${leader} (clearance ${fit.value} mm)`;
}

function printAssembly(r: AssemblySuccess): void {
  const f = r.fidelity;
  console.log(
    `assembly verdict: ${f.verdict}  parts: ${r.parts.length} (${f.parametricParts} parametric, ${f.meshFallbackParts} mesh-fallback)` +
      `  lowest volumeIoU=${f.volumeIoU.toFixed(4)} (${f.worstPart ?? 'none'})  largest maxDeviationMm=${f.maxDeviationMm.toFixed(3)} (${f.worstDeviationPart ?? 'none'})`,
  );
  for (const p of r.parts) {
    const fid = p.fidelity ? ` ${p.fidelity.verdict} IoU=${p.fidelity.volumeIoU.toFixed(4)} maxDev=${p.fidelity.maxDeviationMm.toFixed(3)}` : '';
    console.log(`  part ${p.name}: ${p.status}${fid}${p.reason ? ` — ${p.reason}` : ''}`);
  }
  for (const rel of r.relationships) {
    if (rel.kind === 'coaxial') console.log(`  coaxial ${rel.a}/${rel.b}: Ø${rel.diameterAMm} ${rel.surfaceA} / Ø${rel.diameterBMm} ${rel.surfaceB}${rel.radialClearanceMm !== undefined ? `, radial clearance ${rel.radialClearanceMm} mm` : ''}`);
    else if (rel.kind === 'planar-contact') console.log(`  planar-contact ${rel.a}/${rel.b}: gap ${rel.gapMm} mm, footprint ${rel.footprintOverlapMm2} mm²`);
    else console.log(`  clearance ${rel.a}/${rel.b}: ${rel.unmeasured ? `not measured (${rel.unmeasured})` : rel.interference ? `INTERFERENCE ${rel.overlapVolumeMm3} mm³` : `min distance ${rel.minDistanceMm} mm`}`);
  }
  for (const fit of r.fits) console.log(fitLine(fit));
  if (r.diagnostics.length > 0) console.log(formatHuman(r.diagnostics));
  if (r.written) console.log(`wrote ${r.written.script}\nwrote ${r.written.ledger}${r.written.parts.map((p) => `\nwrote ${p}`).join('')}`);
  else console.log(r.script);
}

function printSinglePart(r: Extract<MeshToFeaturesOutput, { ok: true; features: unknown }>): void {
  const f = r.fidelity;
  console.log(
    `verdict: ${f.verdict}  volumeIoU=${f.volumeIoU.toFixed(4)}  maxDeviationMm=${f.maxDeviationMm.toFixed(3)}  rmsMm=${f.rmsMm.toFixed(3)}` +
      `  (faithful needs IoU >= ${f.thresholds.minIoU}, max dev <= ${f.thresholds.maxDeviationMm} mm; pass ${f.pass})`,
  );
  const holes = r.features.holes.map((h) => `${h.name} ${h.count}x Ø${h.diameterMm} ${h.kind}${h.counterbore ? ` cb Ø${h.counterbore.diameterMm}x${h.counterbore.depthMm}` : ''}`);
  const fillets = r.features.fillets.map((f) => `R${f.radiusMm} x${f.edges} edges`);
  console.log(`body: ${r.features.body} (${r.features.bodyBlocks})  holes: ${holes.length > 0 ? holes.join(', ') : 'none'}  fillets: ${fillets.length > 0 ? fillets.join(', ') : 'none'}  cutouts: ${r.features.cutouts}  boolean remainders: ${r.features.booleanRemainders}`);
  console.log(`profile: ${r.features.profiles.map((p) => `block ${p.block} ${p.outline}${p.rounds === 'none' ? '' : `, rounds as ${p.rounds}`}`).join('; ')}`);
  console.log(`params: ${r.features.params.map((p) => `${p.name}=${p.value}`).join(', ')}`);
  if (r.source) console.log(`source: STEP solid ${r.source.solid} of ${r.source.solidCount}, tessellated at ${r.source.tessellation.linearMm} mm (${r.source.tessellation.triangles} triangles)`);
  console.log(`mesh: ${r.mesh.triangles} triangles, watertight=${r.mesh.watertight}; unmatched regions: ${r.unmatchedRegions.length}; open ledger facts: ${r.ledger.unresolvedCount}`);
  if (r.diagnostics.length > 0) console.log(formatHuman(r.diagnostics));
  if (r.written) console.log(`wrote ${r.written.script}\nwrote ${r.written.ledger}`);
  else console.log(r.script);
}

export async function runReconstructCli(input: ReconstructCliInput): Promise<{ exitCode: number }> {
  const r = await meshToFeaturesTool({
    file: input.file,
    out: input.out,
    minIoU: input.minIoU,
    maxDeviationMm: input.maxDeviationMm,
    maxPasses: input.maxPasses,
    ...(input.solid !== undefined ? { solid: input.solid } : {}),
    ...(input.assembly ? { assembly: true } : {}),
  });
  if (input.json) {
    console.log(JSON.stringify(r, null, 2));
  } else if (!r.ok) {
    console.error(r.error);
    if (r.diagnostics.length > 0) console.error(formatHuman(r.diagnostics));
  } else if ('mode' in r) {
    printAssembly(r);
  } else {
    printSinglePart(r);
  }
  if (!r.ok) return { exitCode: 2 };
  return { exitCode: input.strict && r.fidelity.verdict !== 'faithful' ? 1 : 0 };
}

export function reconstructCommand(): Command {
  return new Command('reconstruct')
    .description('Rebuild an editable .kcad.ts feature tree from an STL/OBJ/3MF mesh or a STEP solid and verify it against the source')
    .argument('<mesh>', 'path to a .stl, .obj, .3mf, .step or .stp file')
    .option('-o, --out <file>', 'write the script here (the ledger goes to the sibling .ledger.json); default prints the script')
    .option('--json', 'print the full result as JSON')
    .option('--strict', 'exit 1 unless the verdict is faithful')
    .option('--min-iou <n>', 'volume IoU a faithful verdict requires (default 0.98)', (v) => parseFloat(v))
    .option('--max-deviation <mm>', 'max surface deviation a faithful verdict allows', (v) => parseFloat(v))
    .option('--passes <n>', 'refinement passes, 1-4 (default 4)', (v) => parseInt(v, 10))
    .option('--solid <index>', 'STEP only: 0-based solid to rebuild from a multi-solid file', (v) => parseInt(v, 10))
    .option('--assembly', 'rebuild every named object (OBJ o/g, 3MF build item, STEP solid) into one assembly script')
    .action(async (mesh: string, opts: { out?: string; json?: boolean; strict?: boolean; minIou?: number; maxDeviation?: number; passes?: number; solid?: number; assembly?: boolean }) => {
      const r = await runReconstructCli({
        file: mesh,
        out: opts.out,
        json: opts.json ?? false,
        strict: opts.strict ?? false,
        minIoU: opts.minIou,
        maxDeviationMm: opts.maxDeviation,
        maxPasses: opts.passes,
        solid: opts.solid,
        assembly: opts.assembly ?? false,
      });
      process.exitCode = r.exitCode;
    });
}
